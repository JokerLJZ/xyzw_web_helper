import {
  getBlessingLotteryItemId,
  getBlessingPassItemId,
  getBlessingStock,
  isBlessingLastDay,
} from "@/utils/blessingLottery";
import { extractRolePatch, mergeRoleSnapshot } from "@/utils/roleSnapshot";
import {
  loadXuanwuActivityConfig,
  getClaimableXuanwuMissions,
  getBlessingPassTiers,
} from "@/utils/xuanwuActivityConfig";
import { mapGet } from "@/utils/rechargeActivity";
/**
 * 赐福活动（通行证 + 抽奖）批量任务
 * 顺序执行：任务领取 -> 通行证奖励（先判断）-> 免费珍宝 -> 点卯 -> 抽奖 -> 累抽奖励 -> 抽奖后补领
 *
 * - 非活动最后一天：库存够十连就抽一次十连，不够就逐次单抽到用完，完成通行证「抽奖N次」日任务，不进入多轮循环。
 * - 活动最后一天：抽到活动道具用完为止，最多 MAX_FULL_ROUNDS 轮，收尾以服务器库存核对。
 * - 所有指令统一走限流保护：出现 200400 等待后重试，连续 MAX_RATE_LIMIT_ROUNDS 轮仍限流则跳过该账号。
 */

import { getXuanwuActBase } from "@/utils/towerActId";
import { createLotteryCumulativeClaimer } from "@/utils/xuanwuLotteryRewards";
import {
  getXuanwuPetCookieExchangeIds,
  getXuanwuPetCookieExchangeQuantity,
} from "@/utils/xuanwuPetCookieExchange";

// 活动ID后缀（前缀为当天日期 YYMMDD）
const WAR_ORDER_SUFFIX = "1";
const SIGN_SUFFIX = "5";
const GOODS_SUFFIX = "41";

// 平日每天抽奖次数上限：与客户端十连一致，一次十连抽满 10 次
const DAILY_DRAW_TIMES = 10;

// 最后一天全量抽奖的轮数上限（每轮含抽奖、累抽领奖与补领）
const MAX_FULL_ROUNDS = 15;

// 通行证奖励按判定领取的最大轮数；判定无可领时一次请求都不发
const MAX_PASS_CLAIM_ROUNDS = 3;

// 限流保护：出现 200400 等待 30 秒重试，连续 3 轮仍限流则跳过
const RATE_LIMIT_WAIT_MS = 30000;
const MAX_RATE_LIMIT_ROUNDS = 3;

// 抽奖后库存连续未减少的次数上限，防止异常响应导致空转
const MAX_STAGNANT_DRAWS = 3;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatReward = (reward = []) =>
  reward
    .map((r) => {
      if (r.type === 2) return `金砖x${r.value}`;
      if (r.type === 3) return `道具${r.itemId}x${r.value}`;
      return `类型${r.type}x${r.value}`;
    })
    .join(", ");

const isRateLimited = (error) => {
  const message = String(error?.message ?? error ?? "");
  return (
    message.includes("200400") ||
    message.includes("操作太快") ||
    message.includes("操作过快")
  );
};

class RateLimitSkipError extends Error {
  constructor(step) {
    super(`${step}连续${MAX_RATE_LIMIT_ROUNDS}轮限流，已跳过该账号`);
    this.name = "RateLimitSkipError";
    this.rateLimited = true;
  }
}

class BatchStoppedError extends Error {
  constructor() {
    super("批量任务已停止");
    this.name = "BatchStoppedError";
    this.stopped = true;
  }
}

const isControlError = (error) => Boolean(error?.rateLimited || error?.stopped);

const writeQuantity = (role, itemId, quantity) => {
  if (!role.items || typeof role.items !== "object") role.items = {};
  const items = role.items;
  const entry = mapGet(items, itemId);
  if (entry && typeof entry === "object") {
    entry.quantity = quantity;
    return;
  }
  if (items instanceof Map) {
    items.set(itemId, { quantity });
    return;
  }
  items[itemId] = { quantity };
};

const patchQuantity = (patch, itemId) => {
  const item = mapGet(patch?.items, itemId);
  if (item === undefined || item === null) return null;
  const value = Number(item?.quantity ?? item?.count ?? item);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/**
 * 把一次响应合并进本轮角色快照：
 * - 响应带 role 增量时以服务器库存为准，缺少的消耗项按本次消耗扣减；
 * - 否则按本次消耗扣减，再累加响应奖励里的道具数量。
 */
const applyResponse = (role, res, consumed = {}) => {
  const patch = extractRolePatch(res);
  if (patch) {
    mergeRoleSnapshot(role, patch);
    for (const [itemId, count] of Object.entries(consumed)) {
      if (patchQuantity(patch, Number(itemId)) === null) {
        writeQuantity(role, Number(itemId), Math.max(0, getBlessingStock(role, Number(itemId)) - count));
      }
    }
    return;
  }
  for (const [itemId, count] of Object.entries(consumed)) {
    writeQuantity(role, Number(itemId), Math.max(0, getBlessingStock(role, Number(itemId)) - count));
  }
  for (const reward of res?.reward || []) {
    if (Number(reward?.type) !== 3) continue;
    const itemId = Number(reward.itemId);
    const value = Number(reward.value);
    if (!Number.isSafeInteger(itemId) || !Number.isFinite(value) || value <= 0) continue;
    writeQuantity(role, itemId, getBlessingStock(role, itemId) + value);
  }
};

const readPassState = (info) => {
  if (!info || typeof info !== "object" || Array.isArray(info)) return null;
  const claimed = info.rewardClaimed;
  if (claimed !== undefined && (claimed === null || typeof claimed !== "object")) return null;
  if (info.purchased !== undefined && typeof info.purchased !== "boolean") return null;
  return { claimed: claimed ?? {}, purchased: info.purchased === true };
};

/** 与客户端一致：达标且未领的免费档，或已购买且未领的付费档。 */
const evaluatePass = (tiers, state, progress) => {
  let unknown = false;
  const claimable = tiers.some((tier) => {
    const status = Number(mapGet(state.claimed, tier.id) ?? 0);
    if (![0, 1, 2].includes(status)) {
      unknown = true;
      return false;
    }
    if (!(progress >= tier.exp)) return false;
    return (
      (status === 0 && tier.freeReward.length > 0) ||
      (status <= 1 && state.purchased && tier.payReward.length > 0)
    );
  });
  return { claimable, unknown };
};

/**
 * 创建赐福批量任务执行器
 * @param {Object} deps - 依赖项
 * @returns {Object} 任务函数集合
 */
export function createTasksXuanwuBlessing(deps) {
  const {
    selectedTokens,
    tokens,
    tokenStatus,
    isRunning,
    shouldStop,
    ensureConnection,
    releaseConnectionSlot,
    tokenStore,
    addLog,
    message,
    currentRunningTokenId,
    delayConfig,
  } = deps;

  const commandDelay = delayConfig?.command || delayConfig?.action || 300;
  const rateLimitWait = Number.isFinite(deps.rateLimitWaitMs)
    ? deps.rateLimitWaitMs
    : RATE_LIMIT_WAIT_MS;

  const log = (msg, type = "info") =>
    addLog({ time: new Date().toLocaleTimeString(), message: msg, type });

  /** 单账号指令封装：统一限流等待与停止检查 */
  const createAccountContext = (tokenId, tokenName) => {
    const wait = () => delay(commandDelay);
    const guard = (step) => {
      if (shouldStop.value) throw new BatchStoppedError();
      return step;
    };
    const retryOrSkip = (error, step, round) => {
      if (!isRateLimited(error)) throw error;
      if (round >= MAX_RATE_LIMIT_ROUNDS) throw new RateLimitSkipError(step);
      log(
        `${tokenName} ${step}触发限流（200400），等待${Math.round(rateLimitWait / 1000)}秒后进行第${round + 1}轮重试`,
        "warning",
      );
    };
    const send = async (cmd, params = {}, step = cmd) => {
      for (let round = 0; ; round += 1) {
        guard(step);
        try {
          return await tokenStore.sendMessageWithPromise(tokenId, cmd, params, 8000);
        } catch (error) {
          retryOrSkip(error, step, round);
          await delay(rateLimitWait);
        }
      }
    };
    const readRole = async () => {
      for (let round = 0; ; round += 1) {
        guard("角色信息查询");
        try {
          const role = extractRolePatch(await tokenStore.sendGetRoleInfo(tokenId));
          if (!role?.items) throw new Error("未取得当前账号道具库存");
          return role;
        } catch (error) {
          retryOrSkip(error, "角色信息查询", round);
          await delay(rateLimitWait);
        }
      }
    };
    return { tokenId, tokenName, send, readRole, wait, role: null };
  };

  /** 拉取通行证活动信息 */
  const fetchWarOrder = async (ctx, actId) => {
    try {
      const res = await ctx.send("activity_warorderget", { actId }, "通行证状态查询");
      return res?.activity?.warOrderActivityInfo?.[actId] || null;
    } catch (error) {
      if (isControlError(error)) throw error;
      return null;
    }
  };

  /** 解析当前活动ID：优先用计划窗口传入的抽奖活动ID，否则按日期逐天回退探测 */
  const resolveWarOrder = async (ctx, plannedLotteryId) => {
    if (Number.isSafeInteger(plannedLotteryId)) {
      const actId = Math.floor(plannedLotteryId / 10) * 10 + 1;
      const info = await fetchWarOrder(ctx, actId);
      if (info) return { actId, info };
    }
    const now = new Date();
    for (let i = 0; i < 7; i += 1) {
      const date = new Date(now);
      date.setDate(date.getDate() - i);
      const actId = Number(getXuanwuActBase(date) + WAR_ORDER_SUFFIX);
      const info = await fetchWarOrder(ctx, actId);
      if (info) return { actId, info };
    }
    return null;
  };

  /** 领取通行证任务（每日/每周/本期），返回领取/跳过数 */
  const claimTasks = async (ctx, actId, info, config, reportIssue) => {
    const claimedMap = info?.taskClaimed || {};
    let claimed = 0;
    let skipped = 0;

    for (const mission of getClaimableXuanwuMissions(config, actId, info)) {
      if (shouldStop.value) break;
      const missionId = Number(mission.id);

      try {
        const res = await ctx.send(
          "activity_warordertaskclaim",
          { actId, missionId },
          "通行证任务领取",
        );
        applyResponse(ctx.role, res);
        const latest = res?.activity?.warOrderActivityInfo?.[actId]?.taskClaimed;
        if (latest) Object.assign(claimedMap, latest);

        if (res?.reward?.length) {
          log(`${ctx.tokenName} 任务${missionId}领取: ${formatReward(res.reward)}`, "success");
          claimed++;
        } else {
          skipped++;
        }
      } catch (error) {
        if (isControlError(error)) throw error;
        skipped++;
        reportIssue(`任务${missionId}领取失败: ${error?.message || "未知错误"}`);
      }
      await ctx.wait();
    }

    if (claimed > 0 || skipped > 0) {
      log(
        `${ctx.tokenName} 通行证任务: 领取 ${claimed}, 跳过 ${skipped}`,
        claimed > 0 ? "success" : "info",
      );
    }
    return { claimed, skipped };
  };

  /** 通行证奖励：先按服务器状态与进度道具判断，有可领档位才发请求 */
  const claimPassRewards = async (ctx, actId, config, info, reportIssue) => {
    const tiers = getBlessingPassTiers(config, actId);
    const progressItemId = getBlessingPassItemId(config, actId);
    let state = info;
    let claimed = 0;

    for (let round = 0; round < MAX_PASS_CLAIM_ROUNDS; round += 1) {
      const passState = readPassState(state);
      if (!passState) {
        reportIssue("通行证奖励状态不完整，本次不领取");
        break;
      }
      const progress = getBlessingStock(ctx.role, progressItemId);
      const { claimable, unknown } = evaluatePass(tiers, passState, progress);
      if (unknown) {
        reportIssue("通行证档位领取状态异常，本次不领取");
        break;
      }
      if (!claimable) break;

      let res;
      try {
        res = await ctx.send("activity_warorderrewardclaim", { actId }, "通行证奖励领取");
      } catch (error) {
        if (isControlError(error)) throw error;
        reportIssue(`通行证奖励领取失败: ${error?.message || "未知错误"}`);
        break;
      }
      applyResponse(ctx.role, res);
      if (!res?.reward?.length) break;
      log(`${ctx.tokenName} 通行证奖励领取: ${formatReward(res.reward)}`, "success");
      claimed += 1;

      const latest = res?.activity?.warOrderActivityInfo?.[actId];
      state = latest ? { ...state, ...latest } : await fetchWarOrder(ctx, actId);
      if (!state) break;
      await ctx.wait();
    }

    if (claimed > 0) {
      log(`${ctx.tokenName} 通行证奖励: 领取 ${claimed} 次`, "success");
    }
    return claimed;
  };

  /** 免费珍宝购买（产出抽奖券） */
  const buyFreeGoods = async (ctx, goodsId) => {
    try {
      const res = await ctx.send("activity_commonbuygoods", { goodsId }, "免费珍宝购买");
      applyResponse(ctx.role, res);
      log(
        `${ctx.tokenName} 免费珍宝购买成功${res?.reward?.length ? `: ${formatReward(res.reward)}` : ""}`,
        "success",
      );
      return true;
    } catch (error) {
      if (isControlError(error)) throw error;
      log(`${ctx.tokenName} 免费珍宝今日已购买或不可购买`);
      return false;
    }
  };

  /** 点卯：只领当天免费奖励，不做消耗道具的漏签补领 */
  const claimTodaySign = async (ctx, signActivityId) => {
    try {
      const res = await ctx.send(
        "activity_claimsignreward",
        { activityId: signActivityId, patchDay: 0 },
        "点卯领取",
      );
      applyResponse(ctx.role, res);
      if (res?.reward?.length) {
        log(`${ctx.tokenName} 点卯今日领取: ${formatReward(res.reward)}`, "success");
        return 1;
      }
      log(`${ctx.tokenName} 点卯今日已领取或不可领取`);
      return 0;
    } catch (error) {
      if (isControlError(error)) throw error;
      log(`${ctx.tokenName} 点卯今日已领取或不可领取`);
      return 0;
    }
  };

  /** 批量执行赐福活动 */
  const batchXuanwuBlessing = async (plannedLotteryId) => {
    if (selectedTokens.value.length === 0) return;
    isRunning.value = true;
    shouldStop.value = false;

    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      tokenStatus.value[tokenId] = "running";
      const token = tokens.value.find((t) => t.id === tokenId);
      const tokenName = token?.name || tokenId;
      const issues = [];
      const reportIssue = (text) => {
        issues.push(text);
        log(`${tokenName} ${text}`, "warning");
      };

      try {
        log(`=== 开始玄武赐福: ${tokenName} ===`);
        await ensureConnection(tokenId);
        if (shouldStop.value) return;

        const ctx = createAccountContext(tokenId, tokenName);
        const resolved = await resolveWarOrder(ctx, plannedLotteryId);
        if (!resolved) {
          throw new Error("未找到玄武赐福活动，请确认活动是否开启");
        }
        const { actId } = resolved;
        let info = resolved.info;

        const config = await loadXuanwuActivityConfig((cmd, params) =>
          ctx.send(cmd, params, cmd),
        );
        const base = String(actId).slice(0, 6);
        const lotteryActId = Number(base + "2");
        const lotteryItemId = getBlessingLotteryItemId(config, lotteryActId);
        const lastDay = isBlessingLastDay(config, lotteryActId, Date.now());
        const signActivityId = Number(base + SIGN_SUFFIX);
        const goodsId = Number(base + GOODS_SUFFIX);

        ctx.role = await ctx.readRole();

        const claimLotteryRewards = createLotteryCumulativeClaimer({
          send: async (cmd, params) => {
            const res = await ctx.send(cmd, params, cmd);
            applyResponse(ctx.role, res);
            return res;
          },
          actId: lotteryActId,
          config,
          wait: () => ctx.wait(),
          shouldStop: () => shouldStop.value,
          onSkip: (id) => log(`${tokenName} 寻宝累抽奖励${id}已领取，跳过`, "info"),
          onClaim: (id, reward) =>
            log(`${tokenName} 寻宝累抽奖励${id}已确认领取: ${formatReward(reward)}`, "success"),
          onError: (error) =>
            reportIssue(`寻宝累抽奖励领取失败，本次任务不再重试: ${error?.message || "未知错误"}`),
        });

        // 1. 任务领取 + 通行证奖励（先判断再领）
        const first = await claimTasks(ctx, actId, info, config, reportIssue);
        let passRewards = await claimPassRewards(ctx, actId, config, info, reportIssue);

        // 2. 免费珍宝购买（产出抽奖券）
        await buyFreeGoods(ctx, goodsId);
        await ctx.wait();

        // 3. 点卯：只领当天免费
        const signCnt = await claimTodaySign(ctx, signActivityId);

        let lotteryCnt = 0;
        let lotteryRewards = 0;
        let secondClaimed = 0;
        let lotteryInfo;

        const draw = async (times) => {
          const res = await ctx.send("activity_lottery", { times }, "抽奖");
          applyResponse(ctx.role, res, { [lotteryItemId]: times });
          lotteryInfo = res?.lotteryInfo ?? lotteryInfo;
          return res;
        };

        /**
         * 写请求失败后只查一次库存确认是否已消耗，确认未消耗才允许降级重抽。
         * 库存状态查不到时按未知处理，不再重发写请求，避免重复消耗。
         */
        const confirmStock = async (before, error) => {
          try {
            const role = await ctx.readRole();
            ctx.role = role;
            return { known: true, used: Math.max(0, before - getBlessingStock(role, lotteryItemId)) };
          } catch (stateError) {
            if (isControlError(stateError)) throw stateError;
            reportIssue(`抽奖请求失败且库存无法确认: ${error?.message || "未知错误"}`);
            return { known: false, used: 0 };
          }
        };

        /**
         * 平日抽奖：库存够十连就一次十连抽满，不够就逐次单抽到用完。
         * 全程复用同一份库存快照，正常路径不额外查询；写请求失败才查一次库存确认。
         */
        const drawDaily = async (stock) => {
          if (stock >= DAILY_DRAW_TIMES) {
            try {
              const res = await draw(DAILY_DRAW_TIMES);
              return { drawn: DAILY_DRAW_TIMES, reward: res?.reward || [] };
            } catch (error) {
              if (isControlError(error)) throw error;
              const state = await confirmStock(stock, error);
              if (!state.known) return { drawn: 0, reward: [] };
              if (state.used > 0) {
                log(`${tokenName} 十连请求失败但库存已减少${state.used}个，按已抽${state.used}次处理`, "warning");
                return { drawn: state.used, reward: [] };
              }
              log(`${tokenName} 十连请求失败(${error?.message || "未知错误"})，降级为逐次单抽`, "warning");
            }
          }
          // 逐次单抽到用完，次数仍受每天上限约束
          let drawn = 0;
          const reward = [];
          while (drawn < DAILY_DRAW_TIMES && getBlessingStock(ctx.role, lotteryItemId) >= 1) {
            try {
              const res = await draw(1);
              drawn += 1;
              if (res?.reward?.length) reward.push(...res.reward);
            } catch (error) {
              if (isControlError(error)) throw error;
              reportIssue(`抽奖失败: ${error?.message || "未知错误"}`);
              break;
            }
            await ctx.wait();
          }
          return { drawn, reward };
        };

        // 抽奖后补领一轮：任务进度可能因抽奖推进
        const claimRound = async () => {
          const latestInfo = await fetchWarOrder(ctx, actId);
          if (!latestInfo) {
            reportIssue("刷新通行证状态失败");
            return { tasks: 0, pass: 0 };
          }
          info = latestInfo;
          const second = await claimTasks(ctx, actId, info, config, reportIssue);
          const pass = await claimPassRewards(ctx, actId, config, info, reportIssue);
          return { tasks: second.claimed, pass };
        };

        if (!lastDay) {
          // 非最后一天：库存够十连就抽一次十连，不够就逐次单抽到用完，完成通行证「抽奖N次」日任务
          const stock = getBlessingStock(ctx.role, lotteryItemId);
          if (stock < 1) {
            log(`${tokenName} 当前活动道具${lotteryItemId}库存为0，跳过抽奖`);
          } else {
            const { drawn, reward } = await drawDaily(stock);
            lotteryCnt += drawn;
            if (drawn > 0) {
              const mode = drawn >= DAILY_DRAW_TIMES ? "（十连）" : "";
              log(
                `${tokenName} 平日抽奖${drawn}次${mode}: ${formatReward(reward) || "无奖励"}`,
                "success",
              );
            }
            await ctx.wait();
          }
          lotteryRewards += await claimLotteryRewards(lotteryInfo);
          lotteryInfo = undefined;
          const after = await claimRound();
          secondClaimed += after.tasks;
          passRewards += after.pass;
        } else {
          // 最后一天：抽到活动道具用完为止，最多 MAX_FULL_ROUNDS 轮
          let rounds = 0;
          let remaining = getBlessingStock(ctx.role, lotteryItemId);
          for (; rounds < MAX_FULL_ROUNDS; rounds += 1) {
            let roundDrawn = 0;
            let stagnant = 0;
            for (;;) {
              if (shouldStop.value) throw new BatchStoppedError();
              const before = getBlessingStock(ctx.role, lotteryItemId);
              if (before <= 0) break;
              const times = before >= 10 ? 10 : 1;
              const res = await draw(times);
              roundDrawn += times;
              lotteryCnt += times;
              log(
                `${tokenName} 本次${times}连抽，累计${lotteryCnt}次: ${formatReward(res?.reward || []) || "无奖励"}`,
                "success",
              );
              await ctx.wait();
              const after = getBlessingStock(ctx.role, lotteryItemId);
              stagnant = after >= before ? stagnant + 1 : 0;
              if (stagnant >= MAX_STAGNANT_DRAWS) {
                reportIssue("抽奖后活动道具库存未减少，停止本轮抽奖");
                break;
              }
            }

            const roundLottery = await claimLotteryRewards(lotteryInfo);
            lotteryInfo = undefined;
            const after = await claimRound();
            lotteryRewards += roundLottery;
            secondClaimed += after.tasks;
            passRewards += after.pass;

            const idle =
              roundDrawn === 0 && roundLottery === 0 && after.tasks === 0 && after.pass === 0;
            if (!idle) continue;
            // 本轮看似结束：以服务器库存为准再核对一次
            ctx.role = await ctx.readRole();
            remaining = getBlessingStock(ctx.role, lotteryItemId);
            if (remaining > 0) continue;
            break;
          }
          if (rounds >= MAX_FULL_ROUNDS) {
            ctx.role = await ctx.readRole();
            remaining = getBlessingStock(ctx.role, lotteryItemId);
          }
          if (remaining > 0) {
            reportIssue(`本次抽奖已达${MAX_FULL_ROUNDS}轮上限，仍有${remaining}个活动道具未使用`);
          }
        }

        log(
          `${tokenName} 玄武赐福${lastDay ? "（最后一天全量）" : "（平日抽奖）"}${shouldStop.value ? "已停止" : issues.length ? "部分完成" : "完成"}: 任务${first.claimed + secondClaimed}, 通行证奖励${passRewards}, 点卯${signCnt}, 抽奖${lotteryCnt}, 累抽奖励${lotteryRewards}档`,
          shouldStop.value || issues.length ? "warning" : "success",
        );

        tokenStatus.value[tokenId] =
          shouldStop.value || issues.length ? "failed" : "completed";
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        if (error?.rateLimited) {
          log(`${tokenName} 玄武赐福${error.message}`, "warning");
        } else if (error?.stopped || shouldStop.value) {
          log(`${tokenName} 玄武赐福已停止`, "warning");
        } else {
          log(`${tokenName} 玄武赐福失败: ${error?.message || "未知错误"}`, "error");
        }
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        log(`${tokenName} 连接已关闭`);
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量玄武赐福结束");
  };

  /** 小号任务：只查询一次库存，用全部可兑换道具换取宠物饼干。 */
  const batchExchangeXuanwuPetCookies = async () => {
    if (selectedTokens.value.length === 0) return;
    isRunning.value = true;
    shouldStop.value = false;

    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      tokenStatus.value[tokenId] = "running";
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;

      try {
        log(`=== 开始玄武活动兑换宠物饼干: ${tokenName} ===`);
        await ensureConnection(tokenId);
        if (shouldStop.value) return;

        const ctx = createAccountContext(tokenId, tokenName);
        const resolved = await resolveWarOrder(ctx);
        if (!resolved) {
          throw new Error("未找到玄武赐福活动，请确认活动是否开启");
        }

        ctx.role = await ctx.readRole();
        const exchange = getXuanwuPetCookieExchangeQuantity(ctx.role);
        if (exchange.exchangeQuantity <= 0) {
          log(
            `${tokenName} 玄武活动道具${exchange.itemId}现有${exchange.itemQuantity}个，不足${exchange.unitCost}个，跳过兑换`,
          );
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        const activityBase = String(resolved.actId).slice(0, 6);
        const { activityId, goodsId } = getXuanwuPetCookieExchangeIds(activityBase);

        log(
          `${tokenName} 玄武活动道具${exchange.itemId}现有${exchange.itemQuantity}个，计划兑换宠物饼干${exchange.exchangeQuantity}份，预计剩余${exchange.itemQuantity - exchange.exchangeQuantity * exchange.unitCost}个`,
        );
        const cookieResult = await ctx.send(
          "activity_exchange",
          { activityId, goodsId, quantity: exchange.exchangeQuantity },
          "宠物饼干兑换",
        );
        log(
          `${tokenName} 宠物饼干兑换${exchange.exchangeQuantity}份成功${cookieResult?.reward?.length ? `：${formatReward(cookieResult.reward)}` : ""}`,
          "success",
        );
        tokenStatus.value[tokenId] = "completed";
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        log(
          `${tokenName} 玄武活动兑换宠物饼干失败: ${error?.message || "未知错误"}`,
          error?.rateLimited ? "warning" : "error",
        );
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        log(`${tokenName} 连接已关闭`);
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("玄武活动兑换宠物饼干任务结束");
  };

  return {
    batchXuanwuBlessing,
    batchExchangeXuanwuPetCookies,
  };
}
