import { cleanFriends, connectFriends, readFriends, removeAllFriends } from "../altFriends.js";
import { collectBottles, prepareBottles, restoreBottles } from "../altBottles.js";
import { extractRolePatch } from "../roleSnapshot.js";
import { loadSignupCheerConfig } from "./tasksSignupCheer.js";
import { createFormationRequestGate } from "./formationRequestGate.js";

export const socialTasks = {
  mutualOnly: {
    title: "选中账号全部互加好友",
    min: 2,
    description: "仅在选中的账号之间两两互加，自动通过组内申请。保留全部已有好友，不处理组外申请。",
  },
  mutual: {
    title: "清理 7 天未活跃好友并互加",
    min: 2,
    description:
      "删除离线满 7 天的组外好友，再互加并通过组内申请。已是好友的账号保留，组外申请不处理。删除无法撤销。",
  },
  silver: {
    title: "互清银罐和铜罐",
    min: 2,
    description:
      "停止并删除全部自动盐罐（含自动金罐），仅互占所选好友的银、铜罐并立即领取。会消耗精力和金砖，每个银罐约 210 金砖、铜罐约 180 金砖。精力不足时换号，不购买精力。结束后恢复原来运行的自动盐罐。",
  },
  gold: {
    title: "主号收取好友金罐",
    min: 1,
    description:
      "停止全部自动盐罐，删除自动金罐，放弃原有金罐。循环争夺全部好友的金罐并立即领取，每罐约 300 金砖。自动补足精力（约 5 金砖/点），直到没有金罐或无法继续。未设金砖总额上限。结束后恢复原来运行的自动盐罐。",
  },
  power: {
    title: "删除战力不足 90 亿的好友",
    min: 1,
    description:
      "删除战力严格低于 90 亿的所有好友，包括本次选中的其他账号。战力数据缺失或等于 90 亿时保留。删除无法撤销。",
  },
  removeAll: {
    title: "删除全部好友",
    min: 1,
    description: "将删除所选账号的全部好友，包括在线好友和其他选中账号，不限战力或离线时长。删除无法撤销。",
  },
};

function readRole(response, expected) {
  const role = extractRolePatch(response) ?? response;
  if (!Number.isSafeInteger(role?.roleId) || role.roleId <= 0 || (expected && expected !== role.roleId)) {
    throw new Error("角色身份缺失或已变化");
  }
  return role;
}

export function createAltSocialTasks(deps, dialog) {
  const {
    selectedTokens,
    tokens,
    tokenStatus,
    isRunning,
    shouldStop,
    currentRunningTokenId,
    tokenStore,
    ensureConnection,
    releaseConnectionSlot,
    message,
    addLog,
  } = deps;
  const log = (text, type = "info") => addLog({ time: new Date().toLocaleTimeString(), message: text, type });

  async function run(kind, accounts) {
    if (isRunning.value) return;
    const gate = createFormationRequestGate({
      intervalMs: Math.max(500, Number(deps.delayConfig?.command) || 0),
      sleep: deps.sleep,
    });
    const live = () => {
      if (shouldStop.value) throw new Error("用户已停止");
    };
    const failed = new Set();
    const restoreFailures = [];
    async function visit(account, action, restoringBottles = false) {
      const check = restoringBottles ? () => {} : live;
      const { id, name } = account;
      let owned = false;
      currentRunningTokenId.value = id;
      tokenStatus.value[id] = "running";
      const request = (cmd, params = {}, timeout = 15000) =>
        gate(id, async () => {
          check();
          if (tokenStore.getWebSocketStatus(id) !== "connected") throw new Error("连接已断开");
          const result = await tokenStore.sendMessageWithPromise(id, cmd, params, timeout);
          const body = result?.data ?? result?.rawData ?? result?._raw?.body ?? result?.body ?? result;
          if (!body || result.code || body.code) throw new Error(`${cmd} 响应异常`);
          return body;
        });
      const send = async (...args) => {
        try {
          return await request(...args);
        } catch (error) {
          // 只重试被限流的只读角色快照，等待由请求队列的冷却时间控制。
          if (args[0] !== "role_getroleinfo" || Number(error.code) !== 200400) throw error;
          return request(...args);
        }
      };
      try {
        const initial = await ensureConnection(
          id,
          2,
          (value) => {
            owned = value;
          },
          {
            readOnly: true,
            restoringBottles,
            beforeConnect: check,
            request: send,
          },
        );
        check();
        const role = readRole(initial, account.roleId);
        account.roleId = role.roleId;
        await action({
          role,
          send,
          recovery: account.recovery,
          now: () => tokenStore.getWebSocketClient(id)?.getServerTime?.() ?? Date.now(),
          refresh: async () => readRole(await send("role_getroleinfo"), account.roleId),
          log: (text, type) => log(`${name}：${text}`, type),
        });
        tokenStatus.value[id] = "waiting";
      } catch (error) {
        if (restoringBottles || !shouldStop.value) {
          if (restoringBottles) restoreFailures.push(name);
          failed.add(id);
          tokenStatus.value[id] = "failed";
          log(`${name}：${restoringBottles ? "恢复自动盐罐失败，" : ""}${error.message}`, "error");
        }
      } finally {
        if (owned) {
          try {
            if (tokenStore.closeWebSocketConnectionAsync) await tokenStore.closeWebSocketConnectionAsync(id);
            else tokenStore.closeWebSocketConnection(id);
          } catch {
            log(`${name}：关闭连接失败`, "warning");
          } finally {
            releaseConnectionSlot();
          }
        }
      }
    }
    async function phase(action) {
      for (const account of accounts) {
        if (shouldStop.value) break;
        if (!failed.has(account.id)) await visit(account, (ctx) => action(ctx, account));
      }
    }
    const configFor = deps.loadConfig || loadSignupCheerConfig;
    isRunning.value = true;
    shouldStop.value = false;
    for (const { id } of accounts) tokenStatus.value[id] = "waiting";
    try {
      if (kind === "removeAll") {
        await phase(removeAllFriends);
      } else if (kind === "power") {
        await phase((ctx) => cleanFriends(ctx, true));
      } else if (kind === "gold") {
        await phase(async (ctx) => {
          const config = await configFor(ctx.send);
          await prepareBottles(ctx, true);
          await collectBottles(ctx, config);
        });
      } else {
        // 先确定整组的真实角色 ID，不能用 token ID 代替；每次只占一个连接槽。
        const targets = new Set();
        await phase(async (ctx, account) => {
          if (kind === "mutualOnly") {
            account.friends = await readFriends(ctx.send);
            account.pending = await readFriends(ctx.send, "friend_applylist");
          } else if (kind === "silver") {
            account.config = await configFor(ctx.send);
            await prepareBottles(ctx, false);
            const { bottle } = await ctx.send("hall_getinfo");
            if (
              !bottle ||
              (bottle.roleId && bottle.roleId !== account.roleId) ||
              ![0, 1, 2, 3].includes(bottle.bottleType)
            ) {
              throw new Error("未确认自己的盐罐状态");
            }
            if ([1, 2].includes(bottle.bottleType)) targets.add(account.roleId);
          }
        });
        live();
        const ids = new Set(accounts.map((account) => account.roleId));
        if (failed.size || ids.size !== accounts.length)
          throw new Error("账号准备失败或角色重复，停止组内操作");
        if (kind === "mutual") {
          await phase(async (ctx, account) => {
            account.friends = await cleanFriends(ctx, false, ids);
            account.pending = await readFriends(ctx.send, "friend_applylist");
          });
        }
        if (kind === "mutual" || kind === "mutualOnly") {
          const group = accounts.filter((account) => !failed.has(account.id));
          await phase((ctx) => connectFriends(ctx, group));
        } else {
          await phase(async (ctx, account) => {
            if (targets.size) await collectBottles(ctx, account.config, targets);
          });
          if (targets.size && !shouldStop.value) {
            for (const account of accounts) if (targets.has(account.roleId)) failed.add(account.id);
            log(
              `未确认清理的银铜罐（请检查好友关系、精力及战斗结果）：${[...targets].join("、")}`,
              "warning",
            );
          }
        }
      }
    } catch (error) {
      if (!shouldStop.value) {
        accounts.forEach(({ id }) => failed.add(id));
        log(error.message, "error");
      }
    } finally {
      // 即使中途停止也只做恢复，不再申请、争夺、领奖或购买精力。
      for (const account of accounts) {
        if (account.recovery.types.length) await visit(account, restoreBottles, true);
      }
      if (restoreFailures.length) message.error(`请检查自动盐罐：${restoreFailures.join("、")}`);
      for (const { id } of accounts) {
        tokenStatus.value[id] = failed.has(id) ? "failed" : shouldStop.value ? "stopped" : "completed";
      }
      currentRunningTokenId.value = null;
      isRunning.value = false;
    }
    const status = shouldStop.value
      ? "已停止"
      : failed.size
        ? `${failed.size} 个账号未完成，请查看日志`
        : "已完成";
    message.info(`${socialTasks[kind].title}：${status}`);
  }

  return (kind) => {
    if (isRunning.value) return;
    const task = socialTasks[kind];
    const accounts = [...new Set(selectedTokens.value)].map((id) => ({
      id,
      recovery: { types: [], targets: new Map() },
      name: tokens.value.find((token) => token.id === id)?.name,
    }));
    if (
      accounts.length < task.min ||
      (kind === "gold" && accounts.length !== 1) ||
      accounts.some((a) => !a.name)
    ) {
      return message.warning(kind === "gold" ? "请只选择一个主号" : "请检查所选账号");
    }
    dialog.warning({
      title: task.title,
      content: `对 ${accounts.length} 个账号（${accounts.map((a) => a.name).join("、")}）执行。${task.description}`,
      positiveText: kind === "removeAll" ? "确认删除全部好友" : "确认执行",
      positiveButtonProps: kind === "removeAll" ? { type: "error" } : undefined,
      negativeText: "取消",
      maskClosable: false,
      onPositiveClick: () => {
        void run(kind, accounts);
      },
    });
  };
}
