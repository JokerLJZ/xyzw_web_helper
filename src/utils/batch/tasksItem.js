import { claimMailRewards } from "../claimMailRewards.js";
import { loadEmptyFormationConfig, runEmptyFormation } from "../emptyFormation.js";
import { loadGenieSweepConfig, readGenieRole, sweepAltAccountGenie } from "../altAccountGenieSweep.js";
import { claimSkinBookRewards } from "../skinBookRewards.js";
import { classifyWarehouseActivityItem } from "../warehouseActivityItems.js";
import { loadRechargeConfig } from "../rechargeActivity.js";
import { formatWarehouseItem, loadWarehouseItemConfig } from "../warehouseItemNames.js";
import { createFormationRequestGate } from "./formationRequestGate.js";
import { extractRolePatch, mergeRoleSnapshot } from "../roleSnapshot.js";
import { createPetTasks } from "./tasksPet.js";
import { createWeeklyRewardMap } from "@/utils/weeklyReward.js";
import { getJianghuBlackMarketPurchasePlan, JIANGHU_BLACK_MARKET_GOODS } from "@/utils/jianghuBlackMarketWeekly.js";
import { FishMap, HERO_DICT, LEGION_TECH_NAME } from "@/utils/HeroList";
import { PEACH_TASKS } from "@/utils/PeachTaskIds";
import {
  HELPER_COMMAND_TIMEOUT_MS,
  getErrorMessage,
  getItemQuantity,
  runInventoryVerifiedGameCommand,
} from "@/utils/helperTaskRunner";
import {
  LEVEL_UPGRADE_STEPS,
  getAffordableUpgradeStep,
  getHeroLevelCost,
  getHeroOrderCost,
  getLordLevelCost,
  getLordOrderCost,
  getTrumpTransformCost,
  getTrumpUpgradeCost,
  getWarriorResearchCost,
  isAttackTrump,
} from "@/utils/upgradeResourcePlanner";
import { getClaimableAchievementIds } from "@/utils/achievementRewards";
import {
  HERO_STAR_FRAGMENT_COSTS,
  getHeroSynthesisFragmentCost,
  planHeroStarUpgrade,
} from "@/utils/heroStarPlanner";
import {
  planFishArtifactUpgrades,
  planFishBookUpgrades,
} from "@/utils/fishArtifactPlanner";
import { selectBestFishArtifact } from "@/utils/fishArtifactReplacement";
import {
  getHeroFromAwakeningRole,
  isHeroAwakeSlot,
  planHeroAwakenings,
} from "@/utils/heroAwakeningPlanner";
import { loadShoeToyConfig, runShoeToyUpgrade } from "../shoeToyRunner.js";
import {
  GENIE_FACTION_GROUP,
  GENIE_FACTION_LINEUPS,
  GENIE_FACTION_NAMES,
  GROUP_GENIE_LINEUP,
  buildAutoFactionGenieParams,
  buildGroupGenieBattleParams,
  didGenieProgress,
  didGroupGenieProgress,
  getRemainingGenieChallenges,
  selectHighestLevelPet,
} from "@/utils/genieChallengePlanner";
import {
  GENIE_MIN_MAIN_LEVEL,
  isGenieMainLevelUnlocked,
} from "@/utils/dailyFeatureEligibility";

const wait = (delayMs) =>
  new Promise((resolve) => setTimeout(resolve, Math.max(0, delayMs)));

/**
 * 升级类写操作可能返回临时错误，但服务端仍有机会已经执行成功。
 * 每次失败后先查询真实状态，只在确认未生效时才重试，避免重复消耗。
 */
export async function runUpgradeCommandWithReconciliation({
  execute,
  queryState,
  hasApplied,
  isTransientError,
  onRetry,
  actionDelayMs = 1500,
  retryDelayMs = 6000,
  maxRetries = 3,
  sleep = wait,
}) {
  let lastCheckedState = null;
  for (let attempt = 0; ; attempt += 1) {
    await sleep(actionDelayMs);
    try {
      const result = await execute({ attempt, state: lastCheckedState });
      return { result, reconciledState: null, reconciled: false };
    } catch (error) {
      if (!isTransientError(error)) throw error;

      const willRetry = attempt < maxRetries;
      await onRetry?.({
        error,
        attempt: attempt + 1,
        maxRetries,
        willRetry,
      });
      await sleep(retryDelayMs);
      const state = await queryState();
      if (hasApplied(state)) {
        return { result: null, reconciledState: state, reconciled: true };
      }
      lastCheckedState = state;
      if (!willRetry) throw error;
    }
  }
}

// EquipmentLvConf.lvSpend，区间表示装备从当前等级继续升级所需的精铁。
const EQUIPMENT_IRON_COST_RANGES = [
  [1, 199, 1], [200, 200, 200], [201, 999, 1], [1000, 1000, 1000],
  [1001, 1841, 4], [1842, 1947, 5], [1948, 1999, 6], [2000, 2000, 2700],
  [2001, 2037, 6], [2038, 2117, 7], [2118, 2189, 8], [2190, 2254, 9],
  [2255, 2314, 10], [2315, 2370, 11], [2371, 2422, 12], [2423, 2471, 13],
  [2472, 2517, 14], [2518, 2560, 15], [2561, 2602, 16], [2603, 2642, 17],
  [2643, 2680, 18], [2681, 2716, 19], [2717, 2751, 20], [2752, 2785, 21],
  [2786, 2817, 22], [2818, 2849, 23], [2850, 2879, 24], [2880, 2908, 25],
  [2909, 2937, 26], [2938, 2965, 27], [2966, 2992, 28], [2993, 2999, 29],
  [3000, 3000, 8000], [3001, 3018, 29], [3019, 3044, 30], [3045, 3069, 31],
  [3070, 3093, 32], [3094, 3117, 33], [3118, 3140, 34], [3141, 3163, 35],
  [3164, 3186, 36], [3187, 3207, 37], [3208, 3229, 38], [3230, 3250, 39],
  [3251, 3270, 40], [3271, 3291, 41], [3292, 3311, 42], [3312, 3330, 43],
  [3331, 3349, 44], [3350, 3368, 45], [3369, 3387, 46], [3388, 3405, 47],
  [3406, 3423, 48], [3424, 3440, 49], [3441, 3458, 50], [3459, 3475, 51],
  [3476, 3492, 52], [3493, 3508, 53], [3509, 3525, 54], [3526, 3541, 55],
  [3542, 3557, 56], [3558, 3573, 57], [3574, 3588, 58], [3589, 3604, 59],
  [3605, 3619, 60], [3620, 3634, 61], [3635, 3649, 62], [3650, 3663, 63],
  [3664, 3678, 64], [3679, 3692, 65], [3693, 3706, 66], [3707, 3720, 67],
  [3721, 3734, 68], [3735, 3747, 69], [3748, 3761, 70], [3762, 3774, 71],
  [3775, 3787, 72], [3788, 3800, 73], [3801, 3813, 74], [3814, 3826, 75],
  [3827, 3839, 76], [3840, 3851, 77], [3852, 3864, 78], [3865, 3876, 79],
  [3877, 3888, 80], [3889, 3900, 81], [3901, 3912, 82], [3913, 3924, 83],
  [3925, 3936, 84], [3937, 3948, 85], [3949, 3959, 86], [3960, 3971, 87],
  [3972, 3982, 88], [3983, 3993, 89], [3994, 3999, 90], [4000, 4000, 100],
];

const getEquipmentIronCost = (level) => {
  const currentLevel = Math.max(1, Number(level) || 1);
  if (currentLevel >= 4000) return null;
  return EQUIPMENT_IRON_COST_RANGES.find(
    ([start, end]) => currentLevel >= start && currentLevel <= end,
  )?.[2] ?? null;
};

const FORMATION_UNIVERSAL_FRAGMENT_EXCLUDED_HERO_IDS = new Set([223]);

/** 返回阵容准备可使用的万能碎片；蔡文姬只能消耗专属碎片。 */
export function getFormationUniversalFragment(heroId) {
  const normalizedHeroId = Number(heroId);
  if (FORMATION_UNIVERSAL_FRAGMENT_EXCLUDED_HERO_IDS.has(normalizedHeroId)) {
    return null;
  }
  if (normalizedHeroId >= 101 && normalizedHeroId < 200) {
    return {
      itemId: 3201,
      index: normalizedHeroId - 101,
      name: "万能红碎",
    };
  }
  if (normalizedHeroId >= 201 && normalizedHeroId < 300) {
    return {
      itemId: 3302,
      index: normalizedHeroId - 201,
      name: "万能橙碎",
    };
  }
  return null;
}

/**
 * 开箱、钓鱼、招募类任务
 * 包含: batchOpenBox, batchSmartBoxWeekly, batchClaimBoxPointReward, batchFish, batchRecruit
 */

/**
 * 创建物品类任务执行器
 * @param {Object} deps - 依赖项
 * @returns {Object} 任务函数集合
 */
export function createTasksItem(deps) {
  const {
    selectedTokens,
    tokens,
    tokenStatus,
    isRunning,
    shouldStop,
    ensureConnection,
    releaseConnectionSlot,
    connectionQueue,
    batchSettings,
    tokenStore,
    addLog,
    message,
    currentRunningTokenId,
    helperSettings,
    delayConfig,
    activityWeek,
  } = deps;

  const claimPreparedMail = tokenId => claimMailRewards({
    send: (cmd, params) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, HELPER_COMMAND_TIMEOUT_MS),
    stopped: () => shouldStop.value,
    wait: () => new Promise(resolve => setTimeout(resolve, delayConfig.action ?? 500)),
    log: (text, type = "info") => addLog({ time: new Date().toLocaleTimeString(),
      message: `${tokens.value.find(token => token.id === tokenId)?.name || tokenId} ${text}`, type }),
  });

  const boxNames = {
    2001: "木质宝箱",
    2002: "青铜宝箱",
    2003: "黄金宝箱",
    2004: "铂金宝箱",
  };

  const fishNames = { 1: "普通鱼竿", 2: "黄金鱼竿" };
  const isNoClaimableMailError = (error) => {
    if (error.mailStage && error.mailStage !== "附件领取") return false;
    const errorMessage = getErrorMessage(error);
    return (
      errorMessage.includes("3500020") ||
      errorMessage.includes("没有可领取") ||
      errorMessage.includes("无可领取") ||
      errorMessage.includes("无附件")
    );
  };

  /** 收取所有系统邮件附件。 */
  const batchClaimMailAttachments = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;

      try {
        tokenStatus.value[tokenId] = "running";
        await ensureConnection(tokenId);

        const result = await claimPreparedMail(tokenId);
        const rewardCount = Array.isArray(result?.reward)
          ? result.reward.length
          : 0;
        const mailCount = Array.isArray(result?.list)
          ? result.list.filter((mail) => mail?.haveAttachments).length
          : 0;

        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message:
            rewardCount > 0 || mailCount > 0
              ? `${tokenName} 邮件附件领取完成：处理${mailCount || "若干"}封邮件，获得${rewardCount}项奖励`
              : `${tokenName} 当前没有可领取的邮件附件`,
          type: rewardCount > 0 || mailCount > 0 ? "success" : "info",
        });
      } catch (error) {
        const errorMessage = getErrorMessage(error);
        const noReward = isNoClaimableMailError(error);
        tokenStatus.value[tokenId] = noReward ? "completed" : "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: noReward
            ? `${tokenName} 当前没有可领取的邮件附件`
            : `${tokenName} 收取邮件失败：${errorMessage}`,
          type: noReward ? "info" : "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.success("收取邮件任务结束");
  };

  /**
   * 领取当前周活动商店的免费福利。
   * 招募周使用“限时商店”(activityId=6)，宝箱周使用活动商店(activityId=7)；
   * 黑市周从实际开放的“金砖商店”查找免费商品“金砖回馈”。
   */
  const batchClaimWeeklyActivityBenefit = async () => {
    if (selectedTokens.value.length === 0) return;

    const WEEK_ACTIVITY_INFO_IDS = {
      招募周: 1,
      宝箱周: 2,
      黑市周: 11,
    };
    const WEEK_ACTIVITY_FREE_SHOPS = {
      招募周: { activityId: 6, goodsIndex: 0, shopName: "限时商店" },
      宝箱周: { activityId: 7, goodsIndex: 0, shopName: "活动商店" },
      黑市周: { activityId: 9, goodsIndex: 0, shopName: "金砖商店" },
    };
    const RATE_LIMIT_RETRY_DELAY_MS = 6000;
    const MAX_RATE_LIMIT_RETRIES = 3;
    const wait = (delayMs) =>
      new Promise((resolve) => setTimeout(resolve, delayMs));
    const isRateLimitError = (error) =>
      /200400|操作太快|操作过快/.test(getErrorMessage(error));
    const isConnectionError = (error) =>
      /timeout|超时|连接|disconnected|websocket/i.test(
        getErrorMessage(error),
      );
    const getActivity = (result) =>
      result?.activity ||
      result?.data?.activity ||
      result?.body?.activity ||
      result?.data?.body?.activity ||
      null;
    const getRewards = (result) =>
      result?.reward ||
      result?.body?.reward ||
      result?.data?.reward ||
      result?.data?.body?.reward ||
      [];

    const runWithRateLimitRetry = async (
      tokenName,
      operationName,
      operation,
    ) => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await operation();
        } catch (error) {
          if (
            !isRateLimitError(error) ||
            attempt >= MAX_RATE_LIMIT_RETRIES
          ) {
            throw error;
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${operationName}触发200400，等待6秒后进行第${attempt + 1}次重试`,
            type: "warning",
          });
          await wait(RATE_LIMIT_RETRY_DELAY_MS);
        }
      }
    };

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      const weekName = activityWeek?.value;
      const weeklyInfoId = WEEK_ACTIVITY_INFO_IDS[weekName];
      let freeShop = WEEK_ACTIVITY_FREE_SHOPS[weekName];

      try {
        tokenStatus.value[tokenId] = "running";
        await ensureConnection(tokenId);

        const activityResult = await runWithRateLimitRetry(
          tokenName,
          "查询周活动状态",
          () =>
            tokenStore.sendMessageWithPromise(
              tokenId,
              "activity_get",
              {},
              HELPER_COMMAND_TIMEOUT_MS,
            ),
        );
        const activity = getActivity(activityResult);
        // activity_get 返回实际开放的商店与价格，避免周轮换后使用过期活动编号。
        // 黑市周以商品标题定位金砖回馈，不依赖奖励数量或固定商品下标。
        const shops = activity?.activity;
        if (Array.isArray(shops) && freeShop) {
          const shop = shops.find((entry) =>
            Number(entry?.type) === 4 &&
            (entry.name === freeShop.shopName ||
              (weekName !== "黑市周" && Number(entry.id) === freeShop.activityId)),
          );
          const goodsIndex = shop?.data?.goodsList?.findIndex((goods) =>
            Number(goods.price) === 0 &&
            Array.isArray(goods.rewardList) && goods.rewardList.some((reward) =>
              weekName === "招募周"
                ? Number(reward.itemId) === 1001 && Number(reward.value) === 5
                : weekName === "黑市周"
                  ? goods.title === "金砖回馈" && Number(reward.value) > 0
                  : Number(reward.value) > 0,
            ),
          );
          freeShop = shop && goodsIndex >= 0
            ? { activityId: shop.id, goodsIndex, shopName: shop.name }
            : null;
        }
        // 黑市周必须由当前账号返回的商店和商品确认，禁止退回固定商品0。
        if (weekName === "黑市周" && !Array.isArray(shops)) freeShop = null;
        if (weekName === "黑市周" && freeShop) {
          const shop = shops.find((entry) => entry.id === freeShop.activityId);
          const goods = shop.data.goodsList[freeShop.goodsIndex];
          const purchased = activity?.myStoreInfo?.[freeShop.activityId]?.complete?.[freeShop.goodsIndex] ?? 0;
          if (Number(goods.limit ?? 1) > 0 && Number(purchased) >= Number(goods.limit ?? 1)) {
            tokenStatus.value[tokenId] = "completed";
            addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} 金砖商店金砖回馈已领取，跳过`, type: "info" });
            return;
          }
          freeShop = { ...freeShop, shopName: "金砖商店金砖回馈" };
        }
        const weeklyInfo =
          weeklyInfoId == null
            ? null
            : activity?.myTotalInfo?.[weeklyInfoId] ??
              activity?.myTotalInfo?.[String(weeklyInfoId)];

        if (!weekName || (!weeklyInfo && !Array.isArray(shops)) || !freeShop) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 当前未检测到开放中的周活动福利，跳过领取`,
            type: "info",
          });
          return;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${tokenName} 开始领取${weekName}${freeShop.shopName}免费福利（活动${freeShop.activityId}/商品${freeShop.goodsIndex}） ===`,
          type: "info",
        });

        try {
          const claimResult = await runWithRateLimitRetry(
            tokenName,
            `领取${weekName}活动福利`,
            () =>
              tokenStore.sendMessageWithPromise(
                tokenId,
                "activity_buystoregoods",
                {
                  activityId: freeShop.activityId,
                  goodsIndex: freeShop.goodsIndex,
                  buyNum: 1,
                },
                HELPER_COMMAND_TIMEOUT_MS,
              ),
          );
          const rewards = getRewards(claimResult);
          const rewardText = Array.isArray(rewards)
            ? rewards
                .map(
                  (reward) =>
                    `道具${reward?.itemId ?? reward?.type ?? "未知"}x${reward?.value ?? reward?.quantity ?? 0}`,
                )
                .join("、")
            : "";

          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${weekName}${freeShop.shopName}福利领取成功${rewardText ? `：${rewardText}` : ""}`,
            type: "success",
          });
        } catch (claimError) {
          if (isRateLimitError(claimError) || isConnectionError(claimError) ||
              !/已领取|已购买|购买次数|购买上限|不可购买|未开放/.test(getErrorMessage(claimError))) {
            throw claimError;
          }
          // 免费商品只能领取一次。已领取、商店未开放或商品不可购买均按正常跳过处理。
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${weekName}${freeShop.shopName}福利已领取或当前不可领取，跳过：${getErrorMessage(claimError)}`,
            type: "info",
          });
        }
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 领取周活动福利失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.success("领取周活动福利任务结束");
  };

  /** 领取玩具界面礼包，按上阵星级开放被动，升级后恢复推图默认阵容。 */
  const batchUpgradeShoeToy = async () => {
    if (selectedTokens.value.length === 0) return;
    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => { tokenStatus.value[id] = "waiting"; });
    await Promise.all(selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) { tokenStatus.value[tokenId] = "stopped"; return; }
      const tokenName = tokens.value.find((item) => item.id === tokenId)?.name || tokenId;
      const log = (text, type = "info") => addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} ${text}`, type });
      try {
        tokenStatus.value[tokenId] = "running";
        await ensureConnection(tokenId);
        if (shouldStop.value) { tokenStatus.value[tokenId] = "stopped"; return; }
        const send = (command, params) => gateFormationRequest(tokenId, () => {
          if (shouldStop.value) throw Object.assign(new Error("任务已停止"), { stopped: true });
          return tokenStore.sendMessageWithPromise(tokenId, command, params, HELPER_COMMAND_TIMEOUT_MS);
        });
        const config = await loadShoeToyConfig(send);
        const result = await runShoeToyUpgrade({
          send,
          queryRole: () => queryFormationRole(tokenId, tokenName),
          config,
          shouldStop: () => shouldStop.value,
          log,
          applyFormation: (targetHeroes) => applyTargetFormation({
            tokenId, tokenName, targetHeroes, formationName: "皮鞋被动激活高星阵容",
            checkStop: () => {
              if (shouldStop.value) throw Object.assign(new Error("任务已停止"), { stopped: true });
            },
          }),
          restoreFormation: () => adjustMainLevelFormation(tokenId, tokenName),
        });
        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        if (result?.skipped) log("皮鞋玩具任务已跳过", "warning");
        else log(`皮鞋玩具升级完成：主动升级${result.activeUpgraded}次，当前${result.finalLevel}级；${result.openedPassiveCount}个被动已开放，共升级${result.passiveUpgraded}次`, "success");
      } catch (error) {
        tokenStatus.value[tokenId] = error.stopped ? "stopped" : "failed";
        log(`皮鞋玩具任务${error.stopped ? "已停止" : "失败"}：${getErrorMessage(error)}`, error.stopped ? "warning" : "error");
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    }));
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.info("皮鞋玩具任务结束，请查看各账号结果");
  };

  /** 查询角色成就进度，并领取所有当前已经达成的奖励。 */
  const batchClaimAchievementRewards = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      let claimed = 0;

      try {
        tokenStatus.value[tokenId] = "running";
        await ensureConnection(tokenId);
        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const role =
          roleInfo?.role ||
          roleInfo?.data?.role ||
          roleInfo?.body?.role ||
          roleInfo?.data?.body?.role ||
          {};
        const claimableIds = getClaimableAchievementIds(
          role.achievement || {},
        );

        if (claimableIds.length === 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 当前没有可领取的成就奖励`,
            type: "info",
          });
          return;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 检测到${claimableIds.length}个可领取的成就奖励`,
          type: "info",
        });

        for (const achievementId of claimableIds) {
          if (shouldStop.value) break;
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 正在领取成就类别${achievementId}的当前阶段奖励`,
            type: "info",
          });
          await tokenStore.sendMessageWithPromise(
            tokenId,
            "task_claimachievement",
            { achievementId },
            HELPER_COMMAND_TIMEOUT_MS,
          );
          claimed += 1;
          await new Promise((resolve) =>
            setTimeout(resolve, delayConfig.command),
          );
        }

        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 成就奖励领取完成，共领取${claimed}个`,
          type: claimed > 0 ? "success" : "warning",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 成就奖励领取失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.success("成就奖励领取任务结束");
  };

  /** 使用精铁一键升级指定武将的全部装备。 */
  const batchUpgradeEquipment = async () => {
    if (selectedTokens.value.length === 0) return;

    const heroId = Number(batchSettings.equipmentUpgradeHeroId || 107);
    if (!Number.isSafeInteger(heroId) || !HERO_DICT[heroId]) {
      message.warning("请先在全局任务设置中选择装备升级武将");
      return;
    }

    const heroName = HERO_DICT[heroId].name;
    const ironItemId = 1006;
    const getRole = (result) =>
      result?.role ||
      result?.data?.role ||
      result?.body?.role ||
      result?.data?.body?.role ||
      {};
    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        await ensureConnection(tokenId);
        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const ironQuantity = getItemQuantity(roleInfo, ironItemId);
        const role = getRole(roleInfo);
        const heroes = role.heroes || {};
        const hero = heroes[heroId] ?? heroes[String(heroId)];

        if (!hero) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 尚未拥有${heroName}，跳过装备升级`,
            type: "warning",
          });
          return;
        }

        const equipment = hero?.equipment || {};
        const parts = [1, 2, 3, 4]
          .map((position) => equipment[position] ?? equipment[String(position)])
          .filter(Boolean);

        if (parts.length !== 4) {
          throw new Error(`未获取到${heroName}的完整四件装备信息`);
        }

        const lordLevel = Number(role.lord?.level);
        const equipmentLevels = parts.map((part) => Number(part.level));
        if (
          !Number.isSafeInteger(lordLevel) || lordLevel < 1 ||
          equipmentLevels.some((level) => !Number.isSafeInteger(level) || level < 1)
        ) {
          throw new Error("主公等级或装备等级信息缺失或无效");
        }

        // 官方 canOneLevelUp 先检查最低装备等级；阶段上限仍允许突破。
        const minimumEquipmentLevel = Math.min(...equipmentLevels);
        if (minimumEquipmentLevel >= lordLevel) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}最低装备等级${minimumEquipmentLevel}已达到主公等级${lordLevel}，当前没有可升级的装备，跳过升级`,
            type: "info",
          });
          return;
        }

        const upgradeCosts = parts
          .map((part) => getEquipmentIronCost(part.level))
          .filter((cost) => Number.isFinite(cost));
        if (upgradeCosts.length === 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}的四件装备均已满级，跳过升级`,
            type: "warning",
          });
          return;
        }

        const minimumIronCost = Math.min(...upgradeCosts);
        if (ironQuantity < minimumIronCost) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 当前精铁${ironQuantity}个，四件装备中最低升级需要${minimumIronCost}个，跳过${heroName}装备升级`,
            type: "warning",
          });
          return;
        }

        await tokenStore.sendMessageWithPromise(
          tokenId,
          "equipment_batchupgradelevel",
          { heroId },
          HELPER_COMMAND_TIMEOUT_MS,
        );
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 当前精铁${ironQuantity}个，最低升级消耗${minimumIronCost}个，已一键升级${heroName}装备`,
          type: "success",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 精铁一键升级${heroName}装备失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("精铁一键升级装备任务结束");
  };

  /** 小号任务：为指定武将换上当前账号拥有的最优普通鱼灵。 */
  const batchReplaceBestFishArtifact = async () => {
    if (selectedTokens.value.length === 0) return;

    const targetHeroId = Number(batchSettings.fishReplacementHeroId || 107);
    if (!Number.isSafeInteger(targetHeroId) || !HERO_DICT[targetHeroId]) {
      message.warning("请先在任务设置中选择鱼灵替换武将");
      return;
    }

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
      const heroName = HERO_DICT[targetHeroId]?.name || targetHeroId;

      try {
        await ensureConnection(tokenId);
        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const role =
          roleInfo?.role ||
          roleInfo?.data?.role ||
          roleInfo?.body?.role ||
          {};
        const targetHero =
          role?.heroes?.[targetHeroId] ||
          role?.heroes?.[String(targetHeroId)];
        if (!targetHero) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 未拥有${heroName}，跳过鱼灵替换`,
            type: "warning",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        const selectedFish = selectBestFishArtifact(roleInfo, targetHeroId);
        if (!selectedFish) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 没有可替换的红、橙、紫或蓝色鱼灵`,
            type: "info",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        const fishName =
          FishMap[selectedFish.fishId]?.name || `鱼灵${selectedFish.fishId}`;
        if (Number(targetHero.artifactId) === selectedFish.itemId) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}已装备最优鱼灵${fishName}${selectedFish.star}星，无需替换`,
            type: "success",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        if (
          selectedFish.holderHeroId > 0 &&
          selectedFish.holderHeroId !== targetHeroId
        ) {
          await tokenStore.sendMessageWithPromise(
            tokenId,
            "artifact_unload",
            { heroId: selectedFish.holderHeroId },
            HELPER_COMMAND_TIMEOUT_MS,
          );
          await new Promise((resolve) =>
            setTimeout(resolve, delayConfig.action),
          );
        }

        await tokenStore.sendMessageWithPromise(
          tokenId,
          "artifact_load",
          {
            heroId: targetHeroId,
            itemId: selectedFish.itemId,
            targetHeroId: -1,
            pearlId: Number(targetHero.pearlId) || 0,
          },
          HELPER_COMMAND_TIMEOUT_MS,
        );
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 已为${heroName}替换${fishName}${selectedFish.star}星`,
          type: "success",
        });
        tokenStatus.value[tokenId] = "completed";
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 为${heroName}替换鱼灵失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("一键替换鱼灵任务结束");
  };

  /** 升级指定武将的梦魇水晶，直到资源不足或服务器拒绝继续升级。 */
  const batchUpgradeCrystal = async () => {
    if (selectedTokens.value.length === 0) return;

    const heroId = Number(batchSettings.crystalHeroId);
    if (!Number.isSafeInteger(heroId) || !HERO_DICT[heroId]) {
      message.warning("请先在任务设置中选择水晶所属武将");
      return;
    }

    const heroName = HERO_DICT[heroId].name;
    const isLocked = batchSettings.crystalLockAttribute !== false;
    const maxUpgradeAttempts = 10000;
    const crystalActionDelay = 3000;
    const crystalRateLimitDelay = 6000;
    const maxCrystalRateLimitRetries = 3;

    const isCrystalRateLimitError = (error) => {
      const errorText = [
        getErrorMessage(error),
        error?.code,
        error?.body?.code,
        error?.data?.code,
        error?.response?.code,
      ].join(" ");
      return errorText.includes("200400") || errorText.includes("操作太快");
    };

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
      let upgraded = 0;
      let stopReason = "";

      const executeCrystalOperation = async (operationName, operation) => {
        for (
          let attempt = 0;
          attempt <= maxCrystalRateLimitRetries;
          attempt += 1
        ) {
          try {
            return await operation();
          } catch (error) {
            if (
              !isCrystalRateLimitError(error) ||
              attempt >= maxCrystalRateLimitRetries
            ) {
              throw error;
            }
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${operationName}触发200400，等待6秒后进行第${attempt + 1}次重试`,
              type: "warning",
            });
            await new Promise((resolve) =>
              setTimeout(resolve, crystalRateLimitDelay),
            );
          }
        }
        return null;
      };

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${tokenName} 开始升级${heroName}水晶（${isLocked ? "锁定当前属性" : "不锁定属性"}） ===`,
          type: "info",
        });
        await ensureConnection(tokenId);

        let roleInfo = await executeCrystalOperation(
          "查询水晶状态",
          () => tokenStore.sendGetRoleInfo(tokenId),
        );
        let role = roleInfo?.role || {};
        let hero = getHeroFromRoleInfo(roleInfo, heroId);
        if (!hero) {
          stopReason = `尚未拥有${heroName}`;
        }
        const heroLevel = Number(hero?.level) || 0;
        if (!stopReason && heroLevel < 701) {
          stopReason = `${heroName}当前${heroLevel}级，未达到水晶升级所需的701级`;
        }
        let trumpId = Number(hero?.trumpId) || 0;
        let gold = Math.max(0, Number(role.gold) || 0);
        let diamonds = Math.max(0, Number(role.diamond) || 0);
        let crystalItems = getItemQuantity(roleInfo, 1016);
        if (!stopReason && trumpId <= 0) {
          stopReason = `${heroName}尚未解锁水晶`;
        }

        let transformed = 0;
        const maxTransformAttempts = 100;
        if (!stopReason && !isAttackTrump(trumpId)) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}当前水晶ID为${trumpId}，不是攻击水晶，开始转换`,
            type: "info",
          });
        }
        while (
          !stopReason &&
          !shouldStop.value &&
          !isAttackTrump(trumpId) &&
          transformed < maxTransformAttempts
        ) {
          const transformCost = getTrumpTransformCost(trumpId);
          if (
            !transformCost ||
            gold < transformCost.gold ||
            crystalItems < transformCost.items
          ) {
            stopReason = `转换攻击水晶资源不足（金币${gold}/${transformCost?.gold ?? "未知"}，水晶材料${crystalItems}/${transformCost?.items ?? "未知"}）`;
            break;
          }

          const transformResult = await executeCrystalOperation(
            "转换攻击水晶",
            () => tokenStore.sendMessageWithPromise(
              tokenId,
              "trump_upgrade",
              { heroId, isLocked: false, isTrans: true },
              10000,
            ),
          );
          transformed += 1;
          await new Promise((resolve) =>
            setTimeout(resolve, crystalActionDelay),
          );

          roleInfo = transformResult?.role
            ? transformResult
            : await executeCrystalOperation(
              "查询转换后的水晶状态",
              () => tokenStore.sendGetRoleInfo(tokenId),
            );
          role = roleInfo?.role || {};
          hero = getHeroFromRoleInfo(roleInfo, heroId);
          if (!hero) {
            stopReason = `转换后未获取到${heroName}信息`;
            break;
          }
          trumpId = Number(hero.trumpId) || 0;
          gold = Math.max(0, Number(role.gold) || 0);
          diamonds = Math.max(0, Number(role.diamond) || 0);
          crystalItems = getItemQuantity(roleInfo, 1016);
        }

        if (
          !stopReason &&
          !isAttackTrump(trumpId) &&
          transformed >= maxTransformAttempts
        ) {
          stopReason = `转换攻击水晶达到安全上限${maxTransformAttempts}次`;
        }
        if (!stopReason && transformed > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}已转换为攻击水晶，共转换${transformed}次，开始锁定升级`,
            type: "success",
          });
        }
        const lockUpgrade = isLocked || transformed > 0;

        while (
          !stopReason &&
          !shouldStop.value &&
          upgraded < maxUpgradeAttempts
        ) {
          const cost = getTrumpUpgradeCost(trumpId, lockUpgrade);
          if (!cost) {
            stopReason = "水晶已达到最高等级";
            break;
          }
          if (
            gold < cost.gold ||
            crystalItems < cost.items ||
            diamonds < cost.diamonds
          ) {
            stopReason = `资源不足（金币${gold}/${cost.gold}，水晶材料${crystalItems}/${cost.items}${lockUpgrade ? `，金砖${diamonds}/${cost.diamonds}` : ""}）`;
            break;
          }

          try {
            const result = await executeCrystalOperation(
              "升级水晶",
              () => tokenStore.sendMessageWithPromise(
                tokenId,
                "trump_upgrade",
                { heroId, isLocked: lockUpgrade, isTrans: false },
                10000,
              ),
            );
            const resultMessage = result?.msg || result?.message || result?.error || "";
            if (result?.error || (result?.code !== undefined && result.code !== 0)) {
              throw new Error(resultMessage || `服务器返回错误码 ${result.code}`);
            }
            upgraded += 1;
            const updatedRole = result?.role;
            const updatedHero = getHeroFromRoleInfo(result, heroId);
            trumpId = Number(updatedHero?.trumpId) || trumpId + 1;
            gold = Number.isFinite(Number(updatedRole?.gold))
              ? Math.max(0, Number(updatedRole.gold))
              : gold - cost.gold;
            crystalItems = updatedRole?.items
              ? getItemQuantity(result, 1016)
              : crystalItems - cost.items;
            diamonds = Number.isFinite(Number(updatedRole?.diamond))
              ? Math.max(0, Number(updatedRole.diamond))
              : diamonds - cost.diamonds;

            if (upgraded % 10 === 0) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${heroName}水晶已连续升级 ${upgraded} 次`,
                type: "info",
              });
            }

            await new Promise((resolve) =>
              setTimeout(resolve, crystalActionDelay),
            );
          } catch (error) {
            stopReason = getErrorMessage(error) || "升级接口执行失败";
            break;
          }
        }

        if (shouldStop.value) stopReason = "用户停止任务";
        if (upgraded >= maxUpgradeAttempts) {
          stopReason = `达到安全上限 ${maxUpgradeAttempts} 次`;
        }

        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${heroName}水晶升级结束：成功${upgraded}次，停止原因：${stopReason || "无法继续升级"}`,
          type: upgraded > 0 ? "success" : "warning",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${heroName}水晶升级失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.success("批量水晶升级任务结束");
  };

  /** 按编号顺序将战士俱乐部科技逐项提升到资源允许的最高等级。 */
  const batchMaxWarriorLegionTech = async () => {
    if (selectedTokens.value.length === 0) return;

    const researchIds = Array.from({ length: 14 }, (_, index) => 101 + index);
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
      let completed = 0;
      let stopReason = "";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${tokenName} 开始按顺序升级战士俱乐部科技 ===`,
          type: "info",
        });
        await ensureConnection(tokenId);

        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const role = roleInfo?.role || {};
        if (!role.legionId) {
          stopReason = "尚未加入俱乐部";
        }
        let gold = Math.max(0, Number(role.gold) || 0);
        const currentResearch = role.legionResearch || {};
        // 俱乐部科技消耗的是角色背包中的军团币（物品 1014）。
        // legion_getinfo 的成员 custom 数据不保证包含该字段，曾导致有币时仍被判定为 0。
        let legionCoins = Math.max(0, getItemQuantity(roleInfo, 1014));

        for (const researchId of researchIds) {
          if (stopReason || shouldStop.value) {
            if (shouldStop.value) stopReason = "用户停止任务";
            break;
          }

          const techName = LEGION_TECH_NAME[researchId] || `科技${researchId}`;
          const currentLevel =
            Number(
              currentResearch[researchId] ??
                currentResearch[String(researchId)] ??
                0,
            ) || 0;
          let plannedLevel = currentLevel;
          let plannedGold = 0;
          let plannedLegionCoins = 0;
          for (let level = currentLevel + 1; ; level += 1) {
            const cost = getWarriorResearchCost(researchId, level);
            if (!cost) break;
            if (
              plannedGold + cost.gold > gold ||
              plannedLegionCoins + cost.legionCoins > legionCoins
            ) {
              break;
            }
            plannedGold += cost.gold;
            plannedLegionCoins += cost.legionCoins;
            plannedLevel = level;
          }

          const nextCost = getWarriorResearchCost(
            researchId,
            currentLevel + 1,
          );
          if (!nextCost) {
            completed += 1;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${techName}（${researchId}）已经满级，继续下一项`,
              type: "info",
            });
            continue;
          }
          if (plannedLevel === currentLevel) {
            stopReason = `${techName}（${researchId}）资源不足：金币${gold}/${nextCost.gold}，科技点${legionCoins}/${nextCost.legionCoins}`;
            break;
          }

          try {
            const result = await tokenStore.sendMessageWithPromise(
              tokenId,
              "legion_research",
              { researchId, isMax: true },
              10000,
            );
            const resultMessage = result?.msg || result?.message || result?.error || "";
            if (result?.error || (result?.code !== undefined && result.code !== 0)) {
              throw new Error(resultMessage || `服务器返回错误码 ${result.code}`);
            }

            completed += 1;
            gold -= plannedGold;
            legionCoins -= plannedLegionCoins;
            currentResearch[researchId] = plannedLevel;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${techName}（${researchId}）已从${currentLevel}级升级至${plannedLevel}级，消耗金币${plannedGold}、科技点${plannedLegionCoins}`,
              type: "success",
            });
          } catch (error) {
            const errorMessage = getErrorMessage(error);
            if (errorMessage.includes("满级") || errorMessage.includes("最高等级")) {
              completed += 1;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${techName}（${researchId}）已经满级，继续下一项`,
                type: "info",
              });
            } else {
              stopReason = `${techName}（${researchId}）：${errorMessage}`;
              break;
            }
          }

          await new Promise((resolve) =>
            setTimeout(resolve, delayConfig.command),
          );
        }

        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message:
            completed === researchIds.length
              ? `${tokenName} 战士俱乐部科技已全部处理完成`
              : `${tokenName} 战士科技升级停止：已处理${completed}/${researchIds.length}项，${stopReason || "资源不足或无法继续升级"}`,
          type: completed === researchIds.length ? "success" : "warning",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 战士科技升级失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    shouldStop.value = false;
    message.success("批量战士科技升级任务结束");
  };

  const smartBoxDefinitions = [
    { id: 2001, name: "木质宝箱", points: 1, batchSize: 10, reserve: 200 },
    { id: 2002, name: "青铜宝箱", points: 10, batchSize: 10 },
    { id: 2003, name: "黄金宝箱", points: 20, batchSize: 10 },
    { id: 2004, name: "铂金宝箱", points: 50, batchSize: 10 },
  ];

  const getSmartBoxInventory = (roleInfo) => {
    const items =
      roleInfo?.role?.items ||
      roleInfo?.data?.role?.items ||
      roleInfo?.items ||
      roleInfo?.data?.items ||
      {};

    return Object.fromEntries(
      smartBoxDefinitions.map((box) => {
        const item = items[box.id] ?? items[String(box.id)] ?? 0;
        const quantity =
          item && typeof item === "object"
            ? (item.quantity ?? item.count ?? 0)
            : item;
        return [box.id, Number(quantity) || 0];
      }),
    );
  };

  const getSmartBoxAvailableCount = (inventory, box) => {
    const inventoryCount = Math.max(
      0,
      Math.trunc(inventory[box.id] || 0),
    );
    const availableCount = Math.max(
      0,
      inventoryCount - (box.reserve || 0),
    );

    // 有保留量时不能用不足10个的尾数，否则发起请求时实际库存仍大于10个。
    return box.reserve
      ? Math.floor(availableCount / box.batchSize) * box.batchSize
      : availableCount;
  };

  const getSmartBoxPoints = (inventory, selectedTypes) =>
    smartBoxDefinitions
      .filter((box) => selectedTypes.includes(box.id))
      .reduce(
        (total, box) =>
          total + getSmartBoxAvailableCount(inventory, box) * box.points,
        0,
      );

  const getSmartBoxCandidates = (inventory, selectedTypes) =>
    smartBoxDefinitions
      .filter((box) => selectedTypes.includes(box.id))
      .map((box) => ({
        ...box,
        availableCount: getSmartBoxAvailableCount(inventory, box),
      }))
      .filter((box) => box.availableCount > 0)
      .sort((left, right) => right.points - left.points);

  // 库存大于等于10个时只能按10个整批开启；只有把库存开到不足10个后，
  // 才能按实际余量开启。为完成8000分，允许规划结果最多超过目标300分。
  const buildSmartBoxRefillPlan = (
    inventory,
    selectedTypes,
    targetPoints,
  ) => {
    const candidates = getSmartBoxCandidates(inventory, selectedTypes);
    if (candidates.length === 0) return null;

    const safeTarget = Math.max(0, Math.trunc(Number(targetPoints) || 0));
    const availablePoints = candidates.reduce(
      (total, box) => total + box.availableCount * box.points,
      0,
    );
    const maxOvershootPoints = 300;
    const maxPlanPoints = safeTarget + maxOvershootPoints;

    if (availablePoints <= safeTarget) {
      const boxes = candidates.map((box) => ({
        ...box,
        count: box.availableCount,
      }));
      return { boxes, points: availablePoints };
    }

    let plansByPoints = new Map([[0, []]]);

    candidates.forEach((box) => {
      const options = [{ count: 0, points: 0 }];
      const maxRegularCount = Math.floor(box.availableCount / 10) * 10;
      const cappedRegularCount = Math.min(
        maxRegularCount,
        Math.floor(maxPlanPoints / box.points / 10) * 10,
      );

      for (let count = 10; count <= cappedRegularCount; count += 10) {
        options.push({ count, points: count * box.points });
      }

      const isPartialInventory = box.availableCount < 10;
      const hasTail = box.availableCount % 10 !== 0;
      const fullInventoryPoints = box.availableCount * box.points;
      if (
        (isPartialInventory || hasTail) &&
        fullInventoryPoints <= maxPlanPoints &&
        !options.some((option) => option.count === box.availableCount)
      ) {
        options.push({
          count: box.availableCount,
          points: fullInventoryPoints,
        });
      }

      const nextPlansByPoints = new Map();
      plansByPoints.forEach((plannedBoxes, plannedPoints) => {
        options.forEach((option) => {
          const nextPoints = plannedPoints + option.points;
          if (nextPoints > maxPlanPoints || nextPlansByPoints.has(nextPoints)) {
            return;
          }
          nextPlansByPoints.set(
            nextPoints,
            option.count > 0
              ? [...plannedBoxes, { ...box, count: option.count }]
              : plannedBoxes,
          );
        });
      });
      plansByPoints = nextPlansByPoints;
    });

    const reachablePoints = [...plansByPoints.keys()].filter(
      (points) => points > 0,
    );
    const completionPoints = reachablePoints.filter(
      (points) => points >= safeTarget,
    );
    const points =
      completionPoints.length > 0
        ? Math.min(...completionPoints)
        : Math.max(0, ...reachablePoints.filter((value) => value < safeTarget));
    if (points <= 0) return null;

    return {
      boxes: plansByPoints.get(points),
      points,
    };
  };

  const heroIds = Object.keys(HERO_DICT).map(Number);
  const starFragmentCosts = HERO_STAR_FRAGMENT_COSTS;
  const HERO_STAR_ACTION_DELAY_MS = 1500;
  const HERO_STAR_RATE_LIMIT_DELAY_MS = 6000;
  const HERO_STAR_MAX_RATE_LIMIT_RETRIES = 4;
  const lastStarBookActionAt = new Map();
  const waitForStarBookActionInterval = async (tokenId) => {
    const lastActionAt = lastStarBookActionAt.get(tokenId) || 0;
    const waitMs = Math.max(
      0,
      HERO_STAR_ACTION_DELAY_MS - (Date.now() - lastActionAt),
    );
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastStarBookActionAt.set(tokenId, Date.now());
  };
  const waitForHeroStarInterval = waitForStarBookActionInterval;
  const waitForBookActionInterval = waitForStarBookActionInterval;

  const heroLevelOrderThresholds = [
    { level: 100, order: 1 },
    { level: 200, order: 2 },
    { level: 300, order: 3 },
    { level: 500, order: 4 },
    { level: 700, order: 5 },
    { level: 900, order: 6 },
    { level: 1100, order: 7 },
    { level: 1300, order: 8 },
    { level: 1500, order: 9 },
    { level: 1800, order: 10 },
    { level: 2100, order: 11 },
    { level: 2400, order: 12 },
    { level: 2800, order: 13 },
    { level: 3200, order: 14 },
    { level: 3600, order: 15 },
    { level: 4000, order: 16 },
    { level: 4500, order: 17 },
    { level: 5000, order: 18 },
    { level: 5500, order: 19 },
    { level: 6000, order: 20 },
  ];

  const getHeroFromRoleInfo = (roleInfo, heroId) => {
    const heroes = roleInfo?.role?.heroes;
    if (!heroes) return null;

    if (Array.isArray(heroes)) {
      return heroes.find((hero) => Number(hero?.heroId) === Number(heroId));
    }

    return heroes[heroId] || heroes[String(heroId)] || null;
  };

  const getUpgradeableHeroIds = (roleInfo) =>
    heroIds.filter((heroId) => {
      const currentStar =
        Number(getHeroFromRoleInfo(roleInfo, heroId)?.star) || 0;
      const fragmentCost = Number(starFragmentCosts[currentStar]) || 0;
      return (
        currentStar < 30 &&
        fragmentCost > 0 &&
        getItemQuantity(roleInfo, heroId) >= fragmentCost
      );
    });

  const getHeroStarUpgradeCount = (roleInfo, heroId) => {
    const hero = getHeroFromRoleInfo(roleInfo, heroId);
    return planHeroStarUpgrade({
      heroId,
      hero,
      fragmentQuantity: getItemQuantity(roleInfo, heroId),
    });
  };

  const getBookUpgradePlan = (roleInfo) =>
    heroIds
      .map((heroId) => {
        const hero = getHeroFromRoleInfo(roleInfo, heroId);
        const star = Number(hero?.star) || 0;
        const bookStar = Number(hero?.bookStar) || 0;
        return { heroId, star, bookStar, upgradeCount: star - bookStar };
      })
      .filter(({ upgradeCount }) => upgradeCount > 0);

  const isSuccessfulBookCommand = (result) =>
    Boolean(
      result &&
        (result.role?.heroes ||
          result.role?.book ||
          result.role?.artifactBooks ||
          result.code === 0 ||
          result.success === true ||
          result.result === 0),
    );

  const isSuccessfulHeroCommand = (result) =>
    Boolean(
      result &&
        (result.role?.heroes ||
          result.code === 0 ||
          result.success === true ||
          result.result === 0),
    );

  const isHeroStarRateLimitError = (error) => {
    const text = [
      getErrorMessage(error),
      error?.code,
      error?.body?.code,
      error?.data?.code,
      error?.response?.code,
    ].join(" ");
    return text.includes("200400") || text.includes("操作太快");
  };

  const isHeroSynthesisRetryableError = (error) => {
    const text = [
      getErrorMessage(error),
      error?.code,
      error?.body?.code,
      error?.data?.code,
      error?.response?.code,
    ].join(" ");
    return (
      isHeroStarRateLimitError(error) ||
      text.includes("200020") ||
      text.includes("200050") ||
      text.includes("-10006") ||
      text.includes("超时") ||
      text.toLowerCase().includes("timeout")
    );
  };

  const isFormationUpgradeTransientError = (error) =>
    /20002|200020|200050|200400|操作太快|操作过快|未知错误|重启游戏|超时|timeout/i.test(
      getErrorMessage(error),
    );

  const getNextSmallerUpgradeMaximum = (count) => {
    const currentIndex = LEVEL_UPGRADE_STEPS.indexOf(Number(count));
    return LEVEL_UPGRADE_STEPS[currentIndex + 1] || 1;
  };

  const gateFormationRequest = createFormationRequestGate({
    isRateLimitError: isHeroStarRateLimitError,
  });
  const queryFormationRole = async (tokenId, tokenName) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await gateFormationRequest(tokenId, () =>
          // 禁用 store 内部一秒重试，由此处统一处理限速。
          tokenStore.sendGetRoleInfo(tokenId, {}, 2),
        ).then((state) => {
          if (!state?.role?.heroes) throw new Error("未返回完整武将状态");
          return state;
        });
      } catch (error) {
        if (!isHeroStarRateLimitError(error) || attempt >= 3) {
          throw new Error(`状态查询失败：${getErrorMessage(error)}`, { cause: error });
        }
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 状态查询触发限速，冷却6秒后重试（${attempt + 1}/3）`,
          type: "warning",
        });
      }
    }
  };

  const runFormationUpgradeCommand = async ({
    tokenId,
    tokenName,
    command,
    params,
    getParams,
    operationName,
    hasApplied,
  }) =>
    runUpgradeCommandWithReconciliation({
      execute: (context) =>
        gateFormationRequest(tokenId, () =>
          tokenStore.sendMessageWithPromise(
            tokenId,
            command,
            getParams ? getParams(context) : params,
            HELPER_COMMAND_TIMEOUT_MS,
          ),
        ),
      queryState: () => queryFormationRole(tokenId, tokenName),
      hasApplied,
      isTransientError: isFormationUpgradeTransientError,
      maxRetries: 1,
      onRetry: ({ error, attempt, maxRetries, willRetry }) => {
        const currentOperationName =
          typeof operationName === "function" ? operationName() : operationName;
        addLog({
          time: new Date().toLocaleTimeString(),
          message: willRetry
            ? `${tokenName} ${currentOperationName}触发临时错误，等待6秒后核对服务器状态；若未生效将重新规划合法升级档位后进行第${attempt}/${maxRetries}次重试：${getErrorMessage(error)}`
            : `${tokenName} ${currentOperationName}重试后仍返回临时错误，等待6秒进行最后一次服务器状态核对：${getErrorMessage(error)}`,
          type: "warning",
        });
      },
    });

  const getRoleInfoWithStarRateLimitRetry = async (
    tokenId,
    tokenName,
    operationName,
  ) => {
    for (
      let attempt = 0;
      attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
      attempt += 1
    ) {
      try {
        await waitForStarBookActionInterval(tokenId);
        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        // 查询响应后重新计时，避免下一条升星或图鉴指令紧接着发出。
        lastStarBookActionAt.set(tokenId, Date.now());
        return roleInfo;
      } catch (error) {
        if (
          !isHeroStarRateLimitError(error) ||
          attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
        ) {
          throw error;
        }
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${operationName}触发200400，等待6秒后进行第${attempt + 1}次重试`,
          type: "warning",
        });
        await new Promise((resolve) =>
          setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
        );
      }
    }
    return null;
  };

  /** 武将升星完成后，继续同步图鉴星级并领取全部可领取奖励。 */
  const batchAutoStarBook = async () => {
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

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始自动升星图鉴: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);
        let roleInfo = await getRoleInfoWithStarRateLimitRetry(
          tokenId,
          token.name,
          "开始任务前查询状态",
        );
        const starUpgradePlan = heroIds
          .map((heroId) => getHeroStarUpgradeCount(roleInfo, heroId))
          .filter(({ upgradeCount, needsSynthesis }) =>
            needsSynthesis || upgradeCount > 0,
          );
        const synthesisCount = starUpgradePlan.filter(
          ({ needsSynthesis }) => needsSynthesis,
        ).length;
        addLog({
          time: new Date().toLocaleTimeString(),
          message:
            starUpgradePlan.length > 0
              ? `${token.name} 检测到${starUpgradePlan.length}名可处理武将${synthesisCount > 0 ? `，其中${synthesisCount}名需要先合成` : ""}，共计划升星${starUpgradePlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次：${starUpgradePlan.map(({ heroId, upgradeCount, needsSynthesis }) => `${HERO_DICT[heroId]?.name || heroId}${needsSynthesis ? "合成后" : ""}${upgradeCount}次`).join("、")}`
              : `${token.name} 当前没有可升星武将`,
          type: "info",
        });

        for (const { heroId, upgradeCount, needsSynthesis } of starUpgradePlan) {
          if (shouldStop.value) break;
          const heroName = HERO_DICT[heroId]?.name || `英雄ID:${heroId}`;
          if (needsSynthesis) {
            let synthesized = false;
            for (
              let attempt = 0;
              attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
              attempt += 1
            ) {
              try {
                await waitForHeroStarInterval(tokenId);
                await tokenStore.sendMessageWithPromise(
                  tokenId,
                  "hero_synthetic",
                  { itemId: heroId },
                  HELPER_COMMAND_TIMEOUT_MS,
                );
                synthesized = true;
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${token.name} ${heroName}合成成功`,
                  type: "success",
                });
                break;
              } catch (error) {
                if (
                  !isHeroSynthesisRetryableError(error) ||
                  attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                ) {
                  addLog({
                    time: new Date().toLocaleTimeString(),
                    message: `${token.name} ${heroName}合成失败，已跳过升星：${getErrorMessage(error)}`,
                    type: "warning",
                  });
                  break;
                }
                await new Promise((resolve) =>
                  setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                );
              }
            }
            if (!synthesized) continue;
          }
          for (let index = 0; index < upgradeCount && !shouldStop.value; index += 1) {
            let commandCompleted = false;
            for (
              let attempt = 0;
              attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
              attempt += 1
            ) {
              try {
                await waitForHeroStarInterval(tokenId);
                await tokenStore.sendMessageWithPromise(
                  tokenId,
                  "hero_heroupgradestar",
                  { heroId },
                  HELPER_COMMAND_TIMEOUT_MS,
                );
                commandCompleted = true;
                break;
              } catch (error) {
                const errorMessage = getErrorMessage(error);
                const isRateLimited = isHeroStarRateLimitError(error);
                if (
                  !isRateLimited ||
                  attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                ) {
                  addLog({
                    time: new Date().toLocaleTimeString(),
                    message: `${token.name} ${heroName}升星失败，已跳过：${errorMessage}`,
                    type: "warning",
                  });
                  break;
                }
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${token.name} ${heroName}升星触发200400，等待6秒后进行第${attempt + 1}次重试`,
                  type: "warning",
                });
                await new Promise((resolve) =>
                  setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                );
              }
            }

            if (!commandCompleted) break;
          }
        }

        if (starUpgradePlan.length > 0 && !shouldStop.value) {
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          roleInfo = await getRoleInfoWithStarRateLimitRetry(
            tokenId,
            token.name,
            "武将升星完成后查询状态",
          );

          let synthesisReconciled = false;
          for (const { heroId, needsSynthesis } of starUpgradePlan) {
            if (!needsSynthesis || shouldStop.value) continue;
            if (getHeroFromRoleInfo(roleInfo, heroId)) continue;
            const latestPlan = getHeroStarUpgradeCount(roleInfo, heroId);
            if (!latestPlan.needsSynthesis) continue;

            const heroName = HERO_DICT[heroId]?.name || `英雄ID:${heroId}`;
            try {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} ${heroName}首次合成未生效，等待6秒后补发合成`,
                type: "warning",
              });
              await new Promise((resolve) =>
                setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
              );
              await waitForHeroStarInterval(tokenId);
              await tokenStore.sendMessageWithPromise(
                tokenId,
                "hero_synthetic",
                { itemId: heroId },
                HELPER_COMMAND_TIMEOUT_MS,
              );
              synthesisReconciled = true;
            } catch (error) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} ${heroName}补发合成仍失败：${getErrorMessage(error)}`,
                type: "warning",
              });
            }
          }

          if (synthesisReconciled && !shouldStop.value) {
            await new Promise((resolve) =>
              setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
            );
            roleInfo = await getRoleInfoWithStarRateLimitRetry(
              tokenId,
              token.name,
              "补发合成后查询状态",
            );
          }

          for (const { heroId, currentStar, upgradeCount, needsSynthesis } of starUpgradePlan) {
            const latestHero = getHeroFromRoleInfo(roleInfo, heroId);
            const latestStar = Number(latestHero?.star) || 0;
            addLog({
              time: new Date().toLocaleTimeString(),
              message:
                latestHero && latestStar >= currentStar + upgradeCount
                  ? `${token.name} ${HERO_DICT[heroId]?.name || heroId}：${currentStar}星 → ${latestStar}星`
                  : `${token.name} ${HERO_DICT[heroId]?.name || heroId}${needsSynthesis ? "计划先合成并" : "计划"}升星${upgradeCount}次，实际${latestHero ? `${currentStar}星 → ${latestStar}星` : "未合成"}`,
              type:
                latestHero && latestStar >= currentStar + upgradeCount
                  ? "success"
                  : "warning",
            });
          }
        }

        if (!shouldStop.value) {
          const fishUpgradePlan = planFishArtifactUpgrades(roleInfo);
          addLog({
            time: new Date().toLocaleTimeString(),
            message:
              fishUpgradePlan.length > 0
                ? `${token.name} 开始自动合成鱼灵：共计划${fishUpgradePlan.length}次（优先处理高星鱼灵）`
                : `${token.name} 当前没有可合成的鱼灵`,
            type: "info",
          });

          let fishUpgraded = 0;
          const failedFishIds = new Set();
          for (const operation of fishUpgradePlan) {
            if (shouldStop.value) break;
            if (failedFishIds.has(operation.fishId)) continue;
            const fishName = FishMap[operation.fishId]?.name || `鱼灵${operation.fishId}`;
            let completed = false;
            for (
              let attempt = 0;
              attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
              attempt += 1
            ) {
              try {
                await waitForHeroStarInterval(tokenId);
                await tokenStore.sendMessageWithPromise(
                  tokenId,
                  "artifact_upgradestar",
                  { heroId: operation.heroId, itemId: operation.itemId },
                  HELPER_COMMAND_TIMEOUT_MS,
                );
                completed = true;
                fishUpgraded += 1;
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${token.name} ${fishName}：${operation.star}星 → ${operation.star + 1}星`,
                  type: "success",
                });
                break;
              } catch (error) {
                if (
                  !isHeroStarRateLimitError(error) ||
                  attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                ) {
                  addLog({
                    time: new Date().toLocaleTimeString(),
                    message: `${token.name} ${fishName}${operation.star}星合成失败，已跳过：${getErrorMessage(error)}`,
                    type: "warning",
                  });
                  break;
                }
                await new Promise((resolve) =>
                  setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                );
              }
            }
            if (!completed) {
              failedFishIds.add(operation.fishId);
            }
          }

          if (fishUpgradePlan.length > 0 && !shouldStop.value) {
            await new Promise((resolve) =>
              setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
            );
            roleInfo = await getRoleInfoWithStarRateLimitRetry(
              tokenId,
              token.name,
              "鱼灵升星完成后查询状态",
            );
          }

          const fishBookPlan = planFishBookUpgrades(roleInfo);
          let fishBookUpgraded = 0;
          if (fishBookPlan.length > 0) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 开始鱼灵图鉴升星：${fishBookPlan.length}种鱼灵，共${fishBookPlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次`,
              type: "info",
            });
          }
          for (const { fishId, upgradeCount } of fishBookPlan) {
            if (shouldStop.value) break;
            for (
              let upgradeIndex = 0;
              upgradeIndex < upgradeCount;
              upgradeIndex += 1
            ) {
              if (shouldStop.value) break;
              let completed = false;
              for (
                let attempt = 0;
                attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
                attempt += 1
              ) {
                try {
                  await waitForBookActionInterval(tokenId);
                  const result = await tokenStore.sendMessageWithPromise(
                    tokenId,
                    "book_upgradeartifact",
                    { artifactId: fishId },
                    HELPER_COMMAND_TIMEOUT_MS,
                  );
                  if (!isSuccessfulBookCommand(result)) {
                    throw new Error(`鱼灵${fishId}图鉴升星响应未确认成功`);
                  }
                  completed = true;
                  fishBookUpgraded += 1;
                  break;
                } catch (error) {
                  if (
                    !isHeroStarRateLimitError(error) ||
                    attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                  ) {
                    addLog({
                      time: new Date().toLocaleTimeString(),
                      message: `${token.name} ${FishMap[fishId]?.name || `鱼灵${fishId}`}图鉴升星失败，已跳过：${getErrorMessage(error)}`,
                      type: "warning",
                    });
                    break;
                  }
                  await new Promise((resolve) =>
                    setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                  );
                }
              }
              if (!completed) break;
            }
          }

          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 鱼灵合成${fishUpgraded}次，鱼灵图鉴升星${fishBookUpgraded}次`,
            type: "success",
          });
        }

        if (!shouldStop.value) {
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          roleInfo = await getRoleInfoWithStarRateLimitRetry(
            tokenId,
            token.name,
            "武将图鉴开始前查询状态",
          );
          const bookUpgradePlan = getBookUpgradePlan(roleInfo);
          addLog({
            time: new Date().toLocaleTimeString(),
            message:
              bookUpgradePlan.length > 0
                ? `${token.name} 开始图鉴升星：${bookUpgradePlan.length}名武将，共${bookUpgradePlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次`
                : `${token.name} 当前没有需要图鉴升星的武将`,
            type: "info",
          });

          let bookUpgraded = 0;
          for (const { heroId, upgradeCount } of bookUpgradePlan) {
            if (shouldStop.value) break;
            for (
              let index = 0;
              index < upgradeCount && !shouldStop.value;
              index += 1
            ) {
              for (
                let attempt = 0;
                attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
                attempt += 1
              ) {
                try {
                  await waitForBookActionInterval(tokenId);
                  const result = await tokenStore.sendMessageWithPromise(
                    tokenId,
                    "book_upgrade",
                    { heroId },
                    HELPER_COMMAND_TIMEOUT_MS,
                  );
                  if (!isSuccessfulBookCommand(result)) {
                    throw new Error("图鉴升星响应未确认成功");
                  }
                  bookUpgraded += 1;
                  break;
                } catch (error) {
                  if (
                    !isHeroStarRateLimitError(error) ||
                    attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                  ) {
                    throw error;
                  }
                  await new Promise((resolve) =>
                    setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                  );
                }
              }
            }
          }

          if (bookUpgradePlan.length > 0 && !shouldStop.value) {
            await new Promise((resolve) =>
              setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
            );
            roleInfo = await getRoleInfoWithStarRateLimitRetry(
              tokenId,
              token.name,
              "武将图鉴完成后校验状态",
            );
            const remainingBookPlan = getBookUpgradePlan(roleInfo);
            if (remainingBookPlan.length > 0) {
              throw new Error(
                `图鉴升星校验失败，仍有${remainingBookPlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次未完成`,
              );
            }
          }

          if (!shouldStop.value) {
            const config = await (deps.loadSkinBookConfig || loadRechargeConfig)(
              (cmd, params) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, HELPER_COMMAND_TIMEOUT_MS),
            );
            const skinResult = await claimSkinBookRewards({
              config,
              getRole: () => getRoleInfoWithStarRateLimitRetry(tokenId, token.name, "核对皮肤图鉴领取状态"),
              send: (cmd, params) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, HELPER_COMMAND_TIMEOUT_MS),
              wait: () => waitForBookActionInterval(tokenId),
              stopped: () => shouldStop.value,
              log: text => addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} ${text}`, type: "success" }),
            });
            roleInfo = skinResult.role;
            addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 皮肤图鉴领取${skinResult.claimed}项`, type: "info" });
          }

          let claimedRewards = 0;
          for (
            let attempt = 0;
            attempt < 10 && !shouldStop.value;
            attempt += 1
          ) {
            try {
              await waitForBookActionInterval(tokenId);
              const result = await tokenStore.sendMessageWithPromise(
                tokenId,
                "book_claimpointreward",
                {},
                HELPER_COMMAND_TIMEOUT_MS,
              );
              if (!isSuccessfulBookCommand(result)) break;
              claimedRewards += 1;
            } catch (_error) {
              // 没有更多可领取奖励时，服务端以失败响应结束领取循环。
              break;
            }
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 图鉴升星${bookUpgraded}次，领取图鉴奖励${claimedRewards}次`,
            type: "success",
          });
        }

        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 自动升星图鉴完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `自动升星图鉴失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("自动升星图鉴任务结束");
  };

  /** 小号任务：按全局配置为已满足条件的红将觉醒技能。 */
  const batchAwakenHeroSkills = async () => {
    if (selectedTokens.value.length === 0) return;

    const selectedHeroIds = [
      ...new Set((batchSettings.awakeningHeroIds || []).map(Number)),
    ].filter(
      (heroId) =>
        Number.isSafeInteger(heroId) &&
        heroId >= 101 &&
        heroId < 200 &&
        HERO_DICT[heroId],
    );
    if (selectedHeroIds.length === 0) {
      message.warning("请先在全局任务设置中选择需要觉醒的红色武将");
      return;
    }

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";
      const completedPlan = [];

      try {
        await ensureConnection(tokenId);
        let roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const awakeningPlan = planHeroAwakenings(roleInfo, selectedHeroIds);

        if (awakeningPlan.length === 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 所选红将当前没有满足条件的可觉醒技能`,
            type: "info",
          });
          return;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 已确认${awakeningPlan.length}个可觉醒技能：${awakeningPlan.map(({ heroId, index }) => `${HERO_DICT[heroId]?.name || heroId}第${index + 2}技能`).join("、")}`,
          type: "info",
        });

        for (const operation of awakeningPlan) {
          if (shouldStop.value) break;
          const heroName = HERO_DICT[operation.heroId]?.name || operation.heroId;
          let completed = false;
          for (
            let attempt = 0;
            attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
            attempt += 1
          ) {
            try {
              await waitForHeroStarInterval(tokenId);
              await tokenStore.sendMessageWithPromise(
                tokenId,
                "hero_skillawake",
                { heroId: operation.heroId, index: operation.index },
                HELPER_COMMAND_TIMEOUT_MS,
              );
              completed = true;
              completedPlan.push(operation);
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${heroName}第${operation.index + 2}技能觉醒指令执行成功`,
                type: "success",
              });
              break;
            } catch (error) {
              if (
                !isHeroStarRateLimitError(error) ||
                attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
              ) {
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${tokenName} ${heroName}第${operation.index + 2}技能觉醒失败，已跳过：${getErrorMessage(error)}`,
                  type: "warning",
                });
                break;
              }
              await new Promise((resolve) =>
                setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
              );
            }
          }
          if (!completed) continue;
        }

        if (completedPlan.length > 0 && !shouldStop.value) {
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        }

        const verifiedCount = completedPlan.filter(({ heroId, index }) =>
          isHeroAwakeSlot(getHeroFromAwakeningRole(roleInfo, heroId), index),
        ).length;
        tokenStatus.value[tokenId] =
          verifiedCount === awakeningPlan.length ? "completed" : "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 技能觉醒任务结束：计划${awakeningPlan.length}个，指令成功${completedPlan.length}个，复查确认${verifiedCount}个`,
          type:
            verifiedCount === awakeningPlan.length ? "success" : "warning",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 自动技能觉醒失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    currentRunningTokenId.value = null;
    isRunning.value = false;
    message.success("自动技能觉醒任务结束");
  };

  /**
   * 将单个武将升级并自动进阶到目标等级。
   */
  const upgradeSingleHero = async (
    tokenId,
    tokenName,
    heroId,
    targetLevel,
    initialRoleInfo = null,
  ) => {
    const heroName = HERO_DICT[heroId]?.name || `英雄ID:${heroId}`;
    let roleInfo =
      initialRoleInfo || (await queryFormationRole(tokenId, tokenName));
    let hero = getHeroFromRoleInfo(roleInfo, heroId);

    if (!hero) {
      throw new Error(`账号中未找到${heroName}`);
    }

    let currentLevel = Number(hero.level) || 0;
    let currentOrder = Number(hero.order) || 0;
    let remainingGold = Math.max(0, Number(roleInfo?.role?.gold) || 0);
    let remainingStones = getItemQuantity(roleInfo, 1003);
    let performedActions = 0;
    let stopReason = "";

    if (currentLevel >= targetLevel) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} ${heroName}当前${currentLevel}级，已达到目标，跳过操作`,
        type: "info",
      });
      return {
        reachedTarget: true,
        currentLevel,
        currentOrder,
        stopReason: "",
        roleInfo,
      };
    }

    while (!shouldStop.value) {
      const nextOrder = heroLevelOrderThresholds.find(
        (item) => item.order > currentOrder,
      );

      if (nextOrder && currentLevel >= nextOrder.level) {
        const orderCost = getHeroOrderCost(currentOrder);
        if (!orderCost || remainingStones < orderCost.stones) {
          stopReason = `进阶石不足：当前${remainingStones}个，进阶需要${orderCost?.stones ?? "未知"}个`;
          break;
        }
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${heroName}${currentLevel}级/${currentOrder}阶，准备进阶至${currentOrder + 1}阶，需要${orderCost.stones}进阶石，当前${remainingStones}个`,
          type: "info",
        });
        const previousOrder = currentOrder;
        const commandResult = await runFormationUpgradeCommand({
          tokenId,
          tokenName,
          command: "hero_heroupgradeorder",
          params: { heroId },
          operationName: `${heroName}${currentLevel}级/${currentOrder}阶进阶`,
          hasApplied: (latestRoleInfo) =>
            Number(getHeroFromRoleInfo(latestRoleInfo, heroId)?.order) >
            previousOrder,
        });

        if (
          !commandResult.reconciled &&
          !isSuccessfulHeroCommand(commandResult.result)
        ) {
          throw new Error(`进阶失败（当前${currentLevel}级）`);
        }

        if (commandResult.reconciled) {
          hero = getHeroFromRoleInfo(commandResult.reconciledState, heroId);
          currentLevel = Number(hero?.level) || currentLevel;
          currentOrder = Number(hero?.order) || currentOrder;
          remainingStones = getItemQuantity(
            commandResult.reconciledState,
            1003,
          );
          remainingGold = Math.max(
            0,
            Number(commandResult.reconciledState?.role?.gold) || 0,
          );
        } else {
          remainingStones -= orderCost.stones;
          currentOrder += 1;
        }
        performedActions += 1;
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${heroName}已自动进阶至${currentOrder}阶（${currentLevel}级）`,
          type: "success",
        });
        continue;
      }

      if (currentLevel >= targetLevel) {
        break;
      }

      const levelBoundary = Math.min(
        targetLevel,
        nextOrder?.level || targetLevel,
      );
      let commandLevel = currentLevel;
      let commandOrder = currentOrder;
      let commandGold = remainingGold;
      let commandStones = remainingStones;
      let maximumCount = 50;
      let upgradePlan = getAffordableUpgradeStep({
        currentLevel: commandLevel,
        maximumLevel: levelBoundary,
        maximumCount,
        gold: commandGold,
        getCost: getHeroLevelCost,
      });
      const upgradeNum = upgradePlan.count;

      if (upgradeNum <= 0) {
        const nextCost = getHeroLevelCost(currentLevel);
        stopReason = `金币不足：当前${remainingGold}，升至下一级需要${nextCost ?? "未知"}`;
        break;
      }

      const previousLevel = currentLevel;
      const commandResult = await runFormationUpgradeCommand({
        tokenId,
        tokenName,
        command: "hero_heroupgradelevel",
        getParams: ({ attempt, state }) => {
          if (state) {
            const latestHero = getHeroFromRoleInfo(state, heroId);
            commandLevel = Number(latestHero?.level) || commandLevel;
            commandOrder = Number(latestHero?.order) || commandOrder;
            commandGold = Math.max(0, Number(state?.role?.gold) || 0);
            commandStones = getItemQuantity(state, 1003);
          }
          if (attempt > 0) {
            maximumCount = getNextSmallerUpgradeMaximum(upgradePlan.count);
          }
          upgradePlan = getAffordableUpgradeStep({
            currentLevel: commandLevel,
            maximumLevel: levelBoundary,
            maximumCount,
            gold: commandGold,
            getCost: getHeroLevelCost,
          });
          if (upgradePlan.count <= 0) {
            throw new Error("核对服务器状态后金币不足，停止升级");
          }
          return { heroId, upgradeNum: upgradePlan.count };
        },
        operationName: () =>
          `${heroName}${commandLevel}级升级${upgradePlan.count}级`,
        hasApplied: (latestRoleInfo) =>
          Number(getHeroFromRoleInfo(latestRoleInfo, heroId)?.level) >
          previousLevel,
      });

      if (
        !commandResult.reconciled &&
        !isSuccessfulHeroCommand(commandResult.result)
      ) {
        throw new Error(
          `升级${upgradePlan.count}级失败（当前${commandLevel}级）`,
        );
      }

      if (commandResult.reconciled) {
        hero = getHeroFromRoleInfo(commandResult.reconciledState, heroId);
        currentLevel = Number(hero?.level) || currentLevel;
        currentOrder = Number(hero?.order) || currentOrder;
        remainingGold = Math.max(
          0,
          Number(commandResult.reconciledState?.role?.gold) || 0,
        );
        remainingStones = getItemQuantity(
          commandResult.reconciledState,
          1003,
        );
      } else {
        remainingGold = commandGold - upgradePlan.goldCost;
        remainingStones = commandStones;
        currentLevel = commandLevel + upgradePlan.count;
        currentOrder = commandOrder;
      }
      performedActions += 1;
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} ${heroName}升级至${currentLevel}级`,
        type: "success",
      });
    }

    if (performedActions > 0 && !shouldStop.value) {
      const latestRoleInfo = await queryFormationRole(tokenId, tokenName);
      roleInfo = latestRoleInfo;
      const latestHero = getHeroFromRoleInfo(latestRoleInfo, heroId);
      if (latestHero) {
        currentLevel = Number(latestHero.level) || currentLevel;
        currentOrder = Number(latestHero.order) || currentOrder;
      }
    }

    addLog({
      time: new Date().toLocaleTimeString(),
      message: shouldStop.value
        ? `${tokenName} ${heroName}升级任务已停止，当前${currentLevel}级`
        : stopReason
          ? `${tokenName} ${heroName}升级停止：${stopReason}，当前${currentLevel}级/${currentOrder}阶`
          : `${tokenName} ${heroName}已完成至${currentLevel}级`,
      type: shouldStop.value ? "warning" : stopReason ? "info" : "success",
    });
    return {
      reachedTarget: currentLevel >= targetLevel,
      currentLevel,
      currentOrder,
      stopReason,
      roleInfo,
    };
  };

  const upgradeLordToLevel = async (
    tokenId,
    tokenName,
    targetLevel,
    initialRoleInfo = null,
  ) => {
    let roleInfo =
      initialRoleInfo || (await queryFormationRole(tokenId, tokenName));
    let lord = roleInfo?.role?.lord;
    if (!lord) throw new Error("未获取到主公信息");

    let currentLevel = Number(lord.level) || 0;
    let currentOrder = Number(lord.order) || 0;
    let remainingGold = Math.max(0, Number(roleInfo?.role?.gold) || 0);
    let remainingStones = getItemQuantity(roleInfo, 1003);
    let performedActions = 0;
    let stopReason = "";
    while (!shouldStop.value && currentLevel < targetLevel) {
      const nextOrder = heroLevelOrderThresholds.find(
        (item) => item.order > currentOrder,
      );

      if (nextOrder && currentLevel >= nextOrder.level) {
        const orderCost = getLordOrderCost(currentOrder);
        if (!orderCost || remainingStones < orderCost.stones) {
          stopReason = `进阶石不足：当前${remainingStones}个，主公进阶需要${orderCost?.stones ?? "未知"}个`;
          break;
        }
        const previousOrder = currentOrder;
        const commandResult = await runFormationUpgradeCommand({
          tokenId,
          tokenName,
          command: "hero_lordupgradeorder",
          params: {},
          operationName: `主公${currentLevel}级/${currentOrder}阶进阶`,
          hasApplied: (latestRoleInfo) =>
            Number(latestRoleInfo?.role?.lord?.order) > previousOrder,
        });
        if (commandResult.reconciled) {
          lord = commandResult.reconciledState?.role?.lord;
          currentLevel = Number(lord?.level) || currentLevel;
          currentOrder = Number(lord?.order) || currentOrder;
          remainingStones = getItemQuantity(
            commandResult.reconciledState,
            1003,
          );
          remainingGold = Math.max(
            0,
            Number(commandResult.reconciledState?.role?.gold) || 0,
          );
        } else {
          remainingStones -= orderCost.stones;
          currentOrder += 1;
        }
        performedActions += 1;
      } else {
        const levelBoundary = Math.min(
          targetLevel,
          nextOrder?.level || targetLevel,
        );
        let commandLevel = currentLevel;
        let commandOrder = currentOrder;
        let commandGold = remainingGold;
        let commandStones = remainingStones;
        let maximumCount = 50;
        let upgradePlan = getAffordableUpgradeStep({
          currentLevel: commandLevel,
          maximumLevel: levelBoundary,
          maximumCount,
          gold: commandGold,
          getCost: getLordLevelCost,
        });
        const upgradeNum = upgradePlan.count;
        if (upgradeNum <= 0) {
          const nextCost = getLordLevelCost(currentLevel);
          stopReason = `金币不足：当前${remainingGold}，主公升至下一级需要${nextCost ?? "未知"}`;
          break;
        }
        const previousLevel = currentLevel;
        const commandResult = await runFormationUpgradeCommand({
          tokenId,
          tokenName,
          command: "hero_lordupgradelevel",
          getParams: ({ attempt, state }) => {
            if (state) {
              const latestLord = state?.role?.lord;
              commandLevel = Number(latestLord?.level) || commandLevel;
              commandOrder = Number(latestLord?.order) || commandOrder;
              commandGold = Math.max(0, Number(state?.role?.gold) || 0);
              commandStones = getItemQuantity(state, 1003);
            }
            if (attempt > 0) {
              maximumCount = getNextSmallerUpgradeMaximum(upgradePlan.count);
            }
            upgradePlan = getAffordableUpgradeStep({
              currentLevel: commandLevel,
              maximumLevel: levelBoundary,
              maximumCount,
              gold: commandGold,
              getCost: getLordLevelCost,
            });
            if (upgradePlan.count <= 0) {
              throw new Error("核对服务器状态后金币不足，停止主公升级");
            }
            return { upgradeNum: upgradePlan.count };
          },
          operationName: () =>
            `主公${commandLevel}级升级${upgradePlan.count}级`,
          hasApplied: (latestRoleInfo) =>
            Number(latestRoleInfo?.role?.lord?.level) > previousLevel,
        });
        if (commandResult.reconciled) {
          lord = commandResult.reconciledState?.role?.lord;
          currentLevel = Number(lord?.level) || currentLevel;
          currentOrder = Number(lord?.order) || currentOrder;
          remainingGold = Math.max(
            0,
            Number(commandResult.reconciledState?.role?.gold) || 0,
          );
          remainingStones = getItemQuantity(
            commandResult.reconciledState,
            1003,
          );
        } else {
          remainingGold = commandGold - upgradePlan.goldCost;
          remainingStones = commandStones;
          currentLevel = commandLevel + upgradePlan.count;
          currentOrder = commandOrder;
        }
        performedActions += 1;
      }
    }

    if (performedActions > 0 && !shouldStop.value) {
      const latestRoleInfo = await queryFormationRole(tokenId, tokenName);
      roleInfo = latestRoleInfo;
      lord = latestRoleInfo?.role?.lord;
      currentLevel = Number(lord?.level) || currentLevel;
      currentOrder = Number(lord?.order) || currentOrder;
    }

    addLog({
      time: new Date().toLocaleTimeString(),
      message: stopReason
        ? `${tokenName} 主公升级停止：${stopReason}，当前${currentLevel}级（${currentOrder}阶）`
        : `${tokenName} 主公已升级至${currentLevel}级（${currentOrder}阶）`,
      type: stopReason ? "info" : "success",
    });
    return {
      reachedTarget: currentLevel >= targetLevel,
      currentLevel,
      currentOrder,
      stopReason,
      roleInfo,
    };
  };

  const upgradeLordAndLuBu = async (tokenId, tokenName, initialRoleInfo = null) => {
    const LU_BU_ID = 107;
    const MAX_BALANCE_ROUNDS = 100;
    let roleInfo = initialRoleInfo || await queryFormationRole(tokenId, tokenName);
    let stopReason = "";

    for (let round = 0; round < MAX_BALANCE_ROUNDS; round += 1) {
      if (shouldStop.value) break;
      const lord = roleInfo?.role?.lord;
      const luBu = getHeroFromRoleInfo(roleInfo, LU_BU_ID);
      if (!lord || !luBu) throw new Error("未获取到主公或吕布信息");

      const lordLevel = Number(lord.level) || 0;
      const lordOrder = Number(lord.order) || 0;
      const luBuLevel = Number(luBu.level) || 0;
      const luBuOrder = Number(luBu.order) || 0;
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} 当前主公${lordLevel}级/${lordOrder}阶，吕布${luBuLevel}级/${luBuOrder}阶`,
        type: "info",
      });

      // 同阶时升级主公；主公领先一阶后升级吕布，二者按阶数交替培养。
      if (lordOrder > luBuOrder) {
        if (luBuLevel >= lordLevel && luBuOrder < lordOrder) {
          const orderCost = getHeroOrderCost(luBuOrder);
          const stones = getItemQuantity(roleInfo, 1003);
          if (!orderCost || stones < orderCost.stones) {
            stopReason = "吕布进阶石不足";
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 吕布进阶石不足：当前${stones}个，需要${orderCost?.stones ?? "未知"}个，停止主公和吕布升级`,
              type: "info",
            });
            break;
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 吕布${luBuLevel}级/${luBuOrder}阶，准备进阶至${luBuOrder + 1}阶，需要${orderCost.stones}进阶石，当前${stones}个`,
            type: "info",
          });
          await runFormationUpgradeCommand({
            tokenId,
            tokenName,
            command: "hero_heroupgradeorder",
            params: { heroId: LU_BU_ID },
            operationName: `吕布${luBuLevel}级/${luBuOrder}阶进阶`,
            hasApplied: (latestRoleInfo) =>
              Number(
                getHeroFromRoleInfo(latestRoleInfo, LU_BU_ID)?.order,
              ) > luBuOrder,
          });
          roleInfo = await queryFormationRole(tokenId, tokenName);
          continue;
        }
        const upgradeResult = await upgradeSingleHero(
          tokenId,
          tokenName,
          LU_BU_ID,
          lordLevel,
          roleInfo,
        );
        roleInfo = upgradeResult.roleInfo;
        if (upgradeResult.stopReason) {
          stopReason = upgradeResult.stopReason;
          break;
        }
        continue;
      }

      const nextLordLevel = heroLevelOrderThresholds.find(
        (item) => item.level > lordLevel,
      )?.level;
      if (!nextLordLevel) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 主公已达到当前自动升级上限，主公和吕布升级结束`,
          type: "info",
        });
        break;
      }
      const upgradeResult = await upgradeLordToLevel(
        tokenId,
        tokenName,
        nextLordLevel,
        roleInfo,
      );
      roleInfo = upgradeResult.roleInfo;
      if (upgradeResult.stopReason) {
        stopReason = upgradeResult.stopReason;
        break;
      }
    }
    return { roleInfo, stopReason };
  };

  const sendFormationPreparationCommand = async (
    tokenId, tokenName, command, params, operationName, hasApplied,
  ) => runFormationUpgradeCommand({
    tokenId, tokenName, command, params, operationName, hasApplied,
  });

  /** 培养阵容前先确认武将；碎片不足时仅在万能碎片足够补齐时转换并合成。 */
  const ensureFormationHeroOwned = async (
    tokenId,
    tokenName,
    heroId,
    initialRoleInfo = null,
  ) => {
    let roleInfo =
      initialRoleInfo || (await queryFormationRole(tokenId, tokenName));
    if (getHeroFromRoleInfo(roleInfo, heroId)) {
      return { owned: true, roleInfo };
    }

    const heroName = HERO_DICT[heroId]?.name || `英雄ID:${heroId}`;
    const synthesisCost = getHeroSynthesisFragmentCost(heroId);
    const fragmentQuantity = getItemQuantity(roleInfo, heroId);
    const missingQuantity = Math.max(0, synthesisCost - fragmentQuantity);
    const universal = getFormationUniversalFragment(heroId);
    const universalQuantity = universal
      ? getItemQuantity(roleInfo, universal.itemId)
      : 0;

    if (
      fragmentQuantity + universalQuantity < synthesisCost ||
      (missingQuantity > 0 && !universal)
    ) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} 未拥有${heroName}，合成需要${synthesisCost}个碎片；当前专属${fragmentQuantity}个${universal ? `、${universal.name}${universalQuantity}个` : ""}，资源不足，跳过`,
        type: "info",
      });
      return { owned: false, roleInfo };
    }

    if (missingQuantity > 0) {
      await sendFormationPreparationCommand(
        tokenId,
        tokenName,
        "item_openpack",
        {
          itemId: universal.itemId,
          number: missingQuantity,
          index: universal.index,
        },
        `转换${heroName}碎片`,
        (state) => getItemQuantity(state, heroId) >= fragmentQuantity + missingQuantity,
      );
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} 使用${missingQuantity}个${universal.name}补足${heroName}合成碎片`,
        type: "success",
      });
    }

    await sendFormationPreparationCommand(
      tokenId,
      tokenName,
      "hero_synthetic",
      { itemId: heroId },
      `合成${heroName}`,
      (state) => Boolean(getHeroFromRoleInfo(state, heroId)),
    );
    await new Promise((resolve) =>
      setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
    );
    roleInfo = await queryFormationRole(tokenId, tokenName);
    const owned = Boolean(getHeroFromRoleInfo(roleInfo, heroId));
    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${tokenName} ${heroName}${owned ? "合成成功" : "合成后未在武将列表中确认"}`,
      type: owned ? "success" : "warning",
    });
    return { owned, roleInfo };
  };

  /** 小号任务：将所选账号的主公直接升级至6000级。 */
  const batchUpgradeLordTo6000 = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((tokenId) => {
      tokenStatus.value[tokenId] = "waiting";
    });

    // 主公升级请求较密集，多账号串行处理，避免同一时间连续触发服务器限频。
    for (const tokenId of selectedTokens.value) {
      if (shouldStop.value) break;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始主公升级至6000级: ${tokenName} ===`,
          type: "info",
        });
        await ensureConnection(tokenId);
        const upgradeResult = await upgradeLordToLevel(
          tokenId,
          tokenName,
          6000,
        );
        tokenStatus.value[tokenId] = shouldStop.value
          ? "stopped"
          : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: shouldStop.value
            ? `${tokenName} 主公升级任务已停止`
            : upgradeResult.reachedTarget
              ? `${tokenName} 主公升级至6000级任务完成`
              : `${tokenName} 主公升级已跳过后续操作：${upgradeResult.stopReason || `当前${upgradeResult.currentLevel}级，资源不足`}`,
          type:
            shouldStop.value || !upgradeResult.reachedTarget
              ? "warning"
              : "success",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 主公升级至6000级失败：${error.message || "未知错误"}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    }
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("所选小号的主公升级任务已结束");
  };

  /**
   * 批量将多个指定武将升级并自动进阶到目标等级。
   * 目标等级必须由页面限制为50的整数倍；每次升级最多发送50级，避免跨过进阶阈值。
   */
  const batchHeroLevelUpgrade = async (heroIdsToUpgrade, targetLevel) => {
    if (selectedTokens.value.length === 0) return;

    const normalizedHeroIds = [
      ...new Set(
        (Array.isArray(heroIdsToUpgrade)
          ? heroIdsToUpgrade
          : [heroIdsToUpgrade]
        ).map(Number),
      ),
    ];
    const normalizedTargetLevel = Number(targetLevel);

    if (
      normalizedHeroIds.length === 0 ||
      normalizedHeroIds.some((heroId) => !HERO_DICT[heroId]) ||
      !Number.isInteger(normalizedTargetLevel) ||
      normalizedTargetLevel < 50 ||
      normalizedTargetLevel > 6000 ||
      normalizedTargetLevel % 50 !== 0
    ) {
      message.warning("请选择有效武将，目标等级必须是50的整数倍（50-6000）");
      return;
    }

    const heroNames = normalizedHeroIds.map((heroId) => HERO_DICT[heroId].name);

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
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始批量升级武将至${normalizedTargetLevel}级: ${tokenName} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);
        let hasError = false;
        for (const heroId of normalizedHeroIds) {
          if (shouldStop.value) break;

          try {
            await upgradeSingleHero(
              tokenId,
              tokenName,
              heroId,
              normalizedTargetLevel,
            );
          } catch (error) {
            hasError = true;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${HERO_DICT[heroId].name}升级失败: ${error.message}，继续处理其他武将`,
              type: "error",
            });
          }
        }

        tokenStatus.value[tokenId] = hasError ? "failed" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: shouldStop.value
            ? `${tokenName} 批量武将升级任务已停止`
            : `${tokenName} 批量武将升级完成（目标：${normalizedTargetLevel}级）`,
          type: hasError ? "warning" : shouldStop.value ? "warning" : "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 批量武将升级失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success(`批量升级${heroNames.join("、")}结束`);
  };

  const getRoleTeamHeroes = (roleInfoResult) => {
    const role =
      roleInfoResult?.role ||
      roleInfoResult?.data?.role ||
      roleInfoResult?.body?.role ||
      {};
    return Object.entries(role.heroes || {})
      .map(([key, hero]) => ({
        heroId: Number(hero?.heroId ?? hero?.id ?? key),
        slot: Number(hero?.battleTeamSlot),
        level: Number(hero?.level) || 1,
        order: Number(hero?.order) || 0,
      }))
      .filter(
        (hero) =>
          Number.isFinite(hero.heroId) &&
          Number.isFinite(hero.slot) &&
          hero.slot >= 0,
      );
  };

  const runFormationCommand = async (tokenId, tokenName, command, params, actionName) => {
    if (command === "role_getroleinfo") return queryFormationRole(tokenId, tokenName);
    const hasApplied = (state) => {
      const heroes = getRoleTeamHeroes(state);
      if (command === "hero_gobackbattle") return !heroes.some((hero) => hero.slot === params.slot);
      if (command === "hero_gointobattle") return heroes.some((hero) => hero.heroId === params.heroId && hero.slot === params.slot);
      if (command === "hero_exchange") return heroes.some((hero) => hero.heroId === params.targetHeroId) && !heroes.some((hero) => hero.heroId === params.heroId);
      if (command === "hero_rebirth") {
        const hero = getHeroFromRoleInfo(state, params.heroId);
        return hero && Number(hero.level) === 1 && Number(hero.order) === 0;
      }
      return false;
    };
    const result = await runFormationUpgradeCommand({
      tokenId, tokenName, command, params, operationName: actionName, hasApplied,
    });
    return result.reconciledState || result.result;
  };

  const applyTargetFormation = async ({
    tokenId,
    tokenName,
    targetHeroes,
    formationName,
    recycleSlots = new Set(),
    initialRoleInfo = null,
    checkStop = () => {},
  }) => {
    checkStop();
    const currentRoleInfo = initialRoleInfo || await runFormationCommand(
      tokenId,
      tokenName,
      "role_getroleinfo",
      {},
      "查询当前战斗阵容",
    );
    const currentHeroes = getRoleTeamHeroes(currentRoleInfo);

    for (const target of targetHeroes) {
      checkStop();
      const targetCurrent = currentHeroes.find(
        (hero) => hero.heroId === target.heroId,
      );
      if (targetCurrent?.slot === target.slot) continue;

      if (targetCurrent) {
        checkStop();
        await runFormationCommand(
          tokenId,
          tokenName,
          "hero_gobackbattle",
          { slot: targetCurrent.slot },
          `${HERO_DICT[target.heroId]?.name || target.heroId}从${targetCurrent.slot + 1}号位下阵`,
        );
        currentHeroes.splice(currentHeroes.indexOf(targetCurrent), 1);
        await new Promise((resolve) => setTimeout(resolve, delayConfig.action));
      }

      const currentAtTargetSlot = currentHeroes.find(
        (hero) => hero.slot === target.slot,
      );
      if (currentAtTargetSlot) {
        checkStop();
        await runFormationCommand(
          tokenId,
          tokenName,
          "hero_exchange",
          {
            heroId: currentAtTargetSlot.heroId,
            targetHeroId: target.heroId,
          },
          `${HERO_DICT[currentAtTargetSlot.heroId]?.name || currentAtTargetSlot.heroId}更换为${HERO_DICT[target.heroId]?.name || target.heroId}`,
        );
        currentAtTargetSlot.heroId = target.heroId;
      } else {
        checkStop();
        await runFormationCommand(
          tokenId,
          tokenName,
          "hero_gointobattle",
          { heroId: target.heroId, slot: target.slot },
          `${HERO_DICT[target.heroId]?.name || target.heroId}上阵`,
        );
        currentHeroes.push({ heroId: target.heroId, slot: target.slot });
      }
      await new Promise((resolve) => setTimeout(resolve, delayConfig.action));
    }

    const targetHeroIds = new Set(targetHeroes.map((hero) => hero.heroId));
    for (const hero of [...currentHeroes]) {
      if (targetHeroIds.has(hero.heroId)) continue;
      checkStop();
      await runFormationCommand(
        tokenId,
        tokenName,
        "hero_gobackbattle",
        { slot: hero.slot },
        `${hero.slot + 1}号位多余武将下阵`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayConfig.action));
      if (
        recycleSlots.has(hero.slot) &&
        (hero.level > 1 || hero.order > 0)
      ) {
        checkStop();
        await runFormationCommand(
          tokenId,
          tokenName,
          "hero_rebirth",
          { heroId: hero.heroId },
          `${HERO_DICT[hero.heroId]?.name || hero.heroId}资源回收`,
        );
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 已回收${hero.slot + 1}号位${HERO_DICT[hero.heroId]?.name || hero.heroId}的培养资源`,
          type: "success",
        });
        await new Promise((resolve) => setTimeout(resolve, delayConfig.action));
      }
    }

    await new Promise((resolve) => setTimeout(resolve, delayConfig.action));
    const verifiedRoleInfo = await runFormationCommand(
      tokenId,
      tokenName,
      "role_getroleinfo",
      {},
      `校验${formationName}`,
    );
    const verifiedHeroes = getRoleTeamHeroes(verifiedRoleInfo);
    const invalidTarget = targetHeroes.find(
      (target) =>
        !verifiedHeroes.some(
          (hero) =>
            hero.heroId === target.heroId && hero.slot === target.slot,
        ),
    );
    if (invalidTarget) {
      throw new Error(
        `${HERO_DICT[invalidTarget.heroId]?.name || invalidTarget.heroId}未处于${invalidTarget.slot + 1}号位`,
      );
    }
    const wrongLevel = targetHeroes.find(
      (target) => target.requiredLevel != null &&
        Number(getHeroFromRoleInfo(verifiedRoleInfo, target.heroId)?.level) !== target.requiredLevel,
    );
    if (wrongLevel) {
      throw new Error(`${HERO_DICT[wrongLevel.heroId]?.name}未确认达到${wrongLevel.requiredLevel}级`);
    }
    const extraHero = verifiedHeroes.find(
      (hero) => !targetHeroIds.has(hero.heroId),
    );
    if (extraHero) {
      throw new Error(
        `${extraHero.slot + 1}号位仍有多余武将${HERO_DICT[extraHero.heroId]?.name || extraHero.heroId}`,
      );
    }

    addLog({
      time: new Date().toLocaleTimeString(),
      message: `${tokenName} ${formationName}已调整：${targetHeroes
        .map((hero) => `${hero.slot + 1}号位${HERO_DICT[hero.heroId]?.name}`)
        .join("、")}`,
      type: "success",
    });
  };

  const adjustMainLevelFormation = async (tokenId, tokenName, initialRoleInfo = null, diaochanBoss = false) => {
    const roleInfo = initialRoleInfo || await queryFormationRole(tokenId, tokenName);
    const ownedHeroIds = new Set(
      Object.values(roleInfo?.role?.heroes || {}).map((hero) =>
        Number(hero?.heroId ?? hero?.id),
      ),
    );
    const targetHeroes = [
      { heroId: 107, slot: 0 },
      diaochanBoss ? { heroId: 210, slot: 1, requiredLevel: 250 } : { heroId: 110, slot: 1 },
      { heroId: 104, slot: 2 },
      { heroId: 106, slot: 3 },
      { heroId: ownedHeroIds.has(223) ? 223 : 204, slot: 4 },
    ].filter((target) => ownedHeroIds.has(target.heroId));
    await applyTargetFormation({
      tokenId,
      tokenName,
      targetHeroes,
      formationName: diaochanBoss ? "貂蝉Boss阵容" : "推图默认阵容",
      initialRoleInfo: roleInfo,
    });
  };

  const resetDiaochanForBoss = async (tokenId, tokenName, roleInfo) => {
    const heroId = 210;
    const team = getRoleTeamHeroes(roleInfo);
    const diaochan = team.find((hero) => hero.heroId === heroId);
    if (diaochan) {
      if (team.length === 1) throw new Error("貂蝉是唯一上阵咸将，无法下阵重置");
      if (shouldStop.value) throw new Error("任务已停止");
      await runFormationCommand(tokenId, tokenName, "hero_gobackbattle", { slot: diaochan.slot }, "貂蝉下阵");
      roleInfo = await queryFormationRole(tokenId, tokenName);
    }
    const slot = getHeroFromRoleInfo(roleInfo, heroId)?.battleTeamSlot;
    if (slot == null || !(Number(slot) < 0)) throw new Error("貂蝉下阵未确认");
    if (shouldStop.value) throw new Error("任务已停止");
    await runFormationCommand(tokenId, tokenName, "hero_rebirth", { heroId }, "重置貂蝉等级");
    const resetRoleInfo = await queryFormationRole(tokenId, tokenName);
    const resetHero = getHeroFromRoleInfo(resetRoleInfo, heroId);
    if (Number(resetHero?.level) !== 1 || Number(resetHero?.order) !== 0) {
      throw new Error("貂蝉重置未确认恢复至1级0阶");
    }
    return resetRoleInfo;
  };

  const adjustEarlyMainLevelFormation = async (
    tokenId,
    tokenName,
    ownedHeroIds,
    initialRoleInfo = null,
  ) => {
    const supportHeroId = ownedHeroIds.has(223) ? 223 : 204;
    const targetHeroes = [
      { heroId: 107, slot: 0 },
      { heroId: supportHeroId, slot: 2 },
      { heroId: 106, slot: 3 },
    ].filter((target) => ownedHeroIds.has(target.heroId));
    await applyTargetFormation({
      tokenId,
      tokenName,
      targetHeroes,
      formationName: "前期推图阵容",
      initialRoleInfo,
      recycleSlots: new Set([1, 4]),
    });
  };

  /** 小号前期推图：吕布必需，优先培养蔡文姬，否则培养张飞，并搭配太史慈。 */
  const batchAdjustEarlyMainLevelFormation = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始前期推图阵容调整: ${tokenName} ===`,
          type: "info",
        });
        await ensureConnection(tokenId);
        let roleInfo = await queryFormationRole(tokenId, tokenName);
        let cultivationIncomplete = false;
        let cultivationFailed = false;
        const luBuResult = await ensureFormationHeroOwned(
          tokenId,
          tokenName,
          107,
          roleInfo,
        );
        roleInfo = luBuResult.roleInfo;
        if (!luBuResult.owned) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 吕布无法合成，前期推图培养及阵容均不调整`,
            type: "info",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        const caiWenJiResult = await ensureFormationHeroOwned(
          tokenId,
          tokenName,
          223,
          roleInfo,
        );
        roleInfo = caiWenJiResult.roleInfo;
        let supportHeroId = 223;
        if (!caiWenJiResult.owned) {
          const zhangFeiResult = await ensureFormationHeroOwned(
            tokenId,
            tokenName,
            204,
            roleInfo,
          );
          roleInfo = zhangFeiResult.roleInfo;
          supportHeroId = zhangFeiResult.owned ? 204 : null;
        }
        const taiShiCiResult = await ensureFormationHeroOwned(
          tokenId,
          tokenName,
          106,
          roleInfo,
        );
        roleInfo = taiShiCiResult.roleInfo;
        const ownedHeroIds = new Set(
          Object.values(roleInfo?.role?.heroes || {}).map((hero) =>
            Number(hero?.heroId ?? hero?.id),
          ),
        );

        for (const heroId of [supportHeroId, 106]) {
          if (shouldStop.value) break;
          if (!heroId || !ownedHeroIds.has(heroId)) continue;
          try {
            const result = await upgradeSingleHero(tokenId, tokenName, heroId, 750, roleInfo);
            roleInfo = result.roleInfo;
            if (!result.reachedTarget) cultivationIncomplete = true;
          } catch (error) {
            cultivationFailed = true;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${HERO_DICT[heroId].name}升级至750级停止：${error.message}`,
              type: "warning",
            });
            roleInfo = await queryFormationRole(tokenId, tokenName);
            // 培养失败后服务器可能仍处于短暂忙碌状态，冷却后再调整阵容。
            await new Promise((resolve) => setTimeout(resolve, 6000));
          }
        }

        if (!shouldStop.value) {
          try {
            const result = await upgradeLordAndLuBu(tokenId, tokenName, roleInfo);
            roleInfo = result.roleInfo;
            if (result.stopReason) cultivationIncomplete = true;
          } catch (error) {
            cultivationFailed = true;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 主公和吕布升级停止：${error.message || "资源不足或未知错误"}`,
              type: "warning",
            });
            roleInfo = await queryFormationRole(tokenId, tokenName);
            // 进阶材料不足等失败后先等待服务器状态稳定，再切换阵容。
            await new Promise((resolve) => setTimeout(resolve, 6000));
          }
        }

        if (!shouldStop.value) {
          // 即使资源预判后没有发送升级指令，也与后续阵容查询保持间隔。
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          await adjustEarlyMainLevelFormation(
            tokenId,
            tokenName,
            ownedHeroIds,
            roleInfo,
          );
        }
        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : cultivationFailed ? "failed" : "completed";
        if ((cultivationIncomplete || cultivationFailed) && !shouldStop.value) addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 推图准备部分完成：阵容已调整，部分培养未完成`,
          type: "info",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 前期推图阵容调整失败：${error.message || "未知错误"}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.info("小号前期推图阵容任务结束，请查看各账号结果");
  };

  const batchEmptyFormation = async () => {
    if (isRunning.value || !selectedTokens.value.length) return;
    isRunning.value = true;
    shouldStop.value = false;
    try {
      await Promise.all([...selectedTokens.value].map(async tokenId => {
        const tokenName = tokens.value.find(t => t.id === tokenId)?.name || tokenId;
        tokenStatus.value[tokenId] = "waiting";
        let connected = false;
        try {
          if (shouldStop.value) return;
          await ensureConnection(tokenId);
          connected = true;
          tokenStatus.value[tokenId] = "running";
          const send = (cmd, params) => gateFormationRequest(tokenId, () => {
            if (shouldStop.value) throw new Error("任务已停止");
            return tokenStore.sendMessageWithPromise(tokenId, cmd, params, HELPER_COMMAND_TIMEOUT_MS);
          });
          const config = await loadEmptyFormationConfig(send);
          const hero = await runEmptyFormation({ config, send, stopped: () => shouldStop.value,
            getRole: async () => (await queryFormationRole(tokenId, tokenName)).role,
            applyFormation: heroId => applyTargetFormation({tokenId, tokenName, targetHeroes:[{heroId,slot:0}], formationName:"无将阵容",
              checkStop: () => { if (shouldStop.value) throw new Error("任务已停止"); } }),
          });
          tokenStatus.value[tokenId] = "completed";
          addLog({ time:new Date().toLocaleTimeString(),message:`${tokenName} 无将阵容完成：1号位${HERO_DICT[hero.heroId]?.name || hero.heroId}，星级${hero.star}，等级${hero.level}；玩具和宠物已卸下`,type:"success" });
        } catch (error) {
          tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "failed";
          addLog({time:new Date().toLocaleTimeString(),message:`${tokenName} 无将阵容调整失败：${error.message}`,type:"error"});
        } finally {
          if (connected) { tokenStore.closeWebSocketConnection(tokenId); releaseConnectionSlot(); }
        }
      }));
    } finally {
      isRunning.value = false;
      currentRunningTokenId.value = null;
    }
    message.info("无将阵容处理结束，请查看各账号结果");
  };

  /** 小号推图准备：按拥有情况升级武将并设置默认推图阵容。 */
  const batchAdjustBeginnerFormation = () => batchAdjustMainLevelFormation(true);

  const batchAdjustDiaochanBossFormation = () => batchAdjustMainLevelFormation(false, true);

  const batchAdjustMainLevelFormation = async (beginner = false, diaochanBoss = false) => {
    beginner = beginner === true;
    if (selectedTokens.value.length === 0) return;

    const upgradeGroups = diaochanBoss ? [{ targetLevel: 250, heroIds: [210] }] : beginner ? [
      { targetLevel: 2400, heroIds: [107] },
      { targetLevel: 750, heroIds: [117, 110, 202, 101] },
    ] : [
      {
        targetLevel: 900,
        heroIds: [223, 202, 204, 110, 104, 106, 116, 112, 312],
      },
      { targetLevel: 250, heroIds: [210, 217] },
    ];

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始${beginner ? "入门阵容" : "小号推图准备"}: ${tokenName} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);
        let roleInfo = await queryFormationRole(tokenId, tokenName);
        let cultivationIncomplete = false;
        let cultivationFailed = false;

        for (const group of upgradeGroups) {
          for (const heroId of group.heroIds) {
            if (shouldStop.value) break;
            const ownershipResult = await ensureFormationHeroOwned(
              tokenId,
              tokenName,
              heroId,
              roleInfo,
            );
            roleInfo = ownershipResult.roleInfo;
            if (!ownershipResult.owned) {
              if (diaochanBoss) throw new Error("貂蝉未获得，无法调整Boss阵容");
              continue;
            }

            try {
              if (diaochanBoss && Number(getHeroFromRoleInfo(roleInfo, heroId)?.level) > group.targetLevel) {
                roleInfo = await resetDiaochanForBoss(tokenId, tokenName, roleInfo);
              }
              const result = await upgradeSingleHero(
                tokenId,
                tokenName,
                heroId,
                group.targetLevel,
                roleInfo,
              );
              roleInfo = result.roleInfo;
              if (diaochanBoss && !shouldStop.value &&
                  Number(getHeroFromRoleInfo(roleInfo, heroId)?.level) !== group.targetLevel) {
                throw new Error(`貂蝉未确认达到${group.targetLevel}级${result.stopReason ? `（${result.stopReason}）` : ""}`);
              }
              if (!result.reachedTarget) cultivationIncomplete = true;
            } catch (error) {
              if (diaochanBoss) throw error;
              cultivationFailed = true;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${HERO_DICT[heroId].name}升级失败: ${error.message}`,
                type: "warning",
              });
              roleInfo = await queryFormationRole(tokenId, tokenName);
            }
          }
        }

        const luBuResult = await ensureFormationHeroOwned(
          tokenId,
          tokenName,
          107,
          roleInfo,
        );
        roleInfo = luBuResult.roleInfo;
        if (!beginner && !shouldStop.value && luBuResult.owned) {
          try {
            const result = await upgradeLordAndLuBu(tokenId, tokenName, roleInfo);
            roleInfo = result.roleInfo;
            if (result.stopReason) cultivationIncomplete = true;
          } catch (error) {
            cultivationFailed = true;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 主公和吕布升级停止：${error.message || "资源不足或未知错误"}`,
              type: "warning",
            });
            roleInfo = await queryFormationRole(tokenId, tokenName);
          }
        }

        if (!shouldStop.value) {
          // 主公/吕布资源不足时升级会直接结束；等待后再查询并调整阵容。
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          if (beginner) {
            await applyTargetFormation({ tokenId, tokenName, initialRoleInfo: roleInfo,
              formationName: "入门阵容",
              targetHeroes: [107, 117, 110, 202, 101].map((heroId, slot) => ({ heroId, slot })),
            });
            if (shouldStop.value) throw new Error("任务已停止");
            let refreshed = await queryFormationRole(tokenId, tokenName);
            if (refreshed.role.lordWeaponId == null) throw new Error("缺少玩具状态，无法确认卸下");
            if (Number(refreshed.role.lordWeaponId) !== 0) {
              await gateFormationRequest(tokenId, () => {
                if (shouldStop.value) throw new Error("任务已停止");
                return tokenStore.sendMessageWithPromise(tokenId, "lordweapon_changedefaultweapon", { weaponId: 0 }, HELPER_COMMAND_TIMEOUT_MS);
              });
              refreshed = await queryFormationRole(tokenId, tokenName);
              if (Number(refreshed.role?.lordWeaponId) !== 0) throw new Error("玩具卸下未确认");
            }
          } else await adjustMainLevelFormation(tokenId, tokenName, roleInfo, diaochanBoss);
        }
        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : (cultivationFailed || (diaochanBoss && cultivationIncomplete)) ? "failed" : "completed";
        if ((cultivationIncomplete || cultivationFailed) && !shouldStop.value) addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${beginner ? "入门阵容" : "推图准备"}部分完成：阵容已调整，部分培养未完成`,
          type: "info",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = diaochanBoss && shouldStop.value ? "stopped" : "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} ${diaochanBoss ? "貂蝉Boss阵容" : beginner ? "入门阵容" : "小号推图准备"}${diaochanBoss && shouldStop.value ? "已停止" : `失败：${error.message || "未知错误"}`}`,
          type: diaochanBoss && shouldStop.value ? "info" : "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.info(`${diaochanBoss ? "貂蝉Boss阵容" : beginner ? "入门阵容" : "小号推图默认阵容"}任务结束，请查看各账号结果`);
  };

  /**
   * 批量图鉴升星
   */
  const batchBookUpgrade = async () => {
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

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始图鉴升星: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);
        const roleInfo = await tokenStore.sendGetRoleInfo(tokenId);
        const upgradePlan = getBookUpgradePlan(roleInfo);
        addLog({
          time: new Date().toLocaleTimeString(),
          message:
            upgradePlan.length > 0
              ? `${token.name} 检测到${upgradePlan.length}名武将需要图鉴升星，共${upgradePlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次`
              : `${token.name} 当前没有需要图鉴升星的武将`,
          type: "info",
        });

        for (const { heroId, upgradeCount } of upgradePlan) {
          const heroName = HERO_DICT[heroId]?.name || `英雄ID:${heroId}`;
          let completed = 0;
          for (let i = 0; i < upgradeCount && !shouldStop.value; i += 1) {
            for (
              let attempt = 0;
              attempt <= HERO_STAR_MAX_RATE_LIMIT_RETRIES;
              attempt += 1
            ) {
              try {
                await waitForBookActionInterval(tokenId);
                const result = await tokenStore.sendMessageWithPromise(
                  tokenId,
                  "book_upgrade",
                  { heroId },
                  HELPER_COMMAND_TIMEOUT_MS,
                );
                if (!isSuccessfulBookCommand(result)) {
                  throw new Error("图鉴升星响应未确认成功");
                }
                completed += 1;
                break;
              } catch (error) {
                const errorMessage = getErrorMessage(error);
                const rateLimited =
                  errorMessage.includes("200400") ||
                  errorMessage.includes("操作太快");
                if (
                  !rateLimited ||
                  attempt >= HERO_STAR_MAX_RATE_LIMIT_RETRIES
                ) {
                  throw error;
                }
                await new Promise((resolve) =>
                  setTimeout(resolve, HERO_STAR_RATE_LIMIT_DELAY_MS),
                );
              }
            }
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} ${heroName}图鉴升星完成：${completed}次`,
            type: "success",
          });
        }

        if (upgradePlan.length > 0 && !shouldStop.value) {
          // 完整计划执行期间不查询，最后一次操作后留出间隔再统一校验。
          await new Promise((resolve) =>
            setTimeout(resolve, HERO_STAR_ACTION_DELAY_MS),
          );
          const latestRoleInfo = await tokenStore.sendGetRoleInfo(tokenId);
          const remainingPlan = getBookUpgradePlan(latestRoleInfo);
          if (remainingPlan.length > 0) {
            throw new Error(
              `仍有${remainingPlan.reduce((sum, item) => sum + item.upgradeCount, 0)}次图鉴升星未完成`,
            );
          }
        }

        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 图鉴升星完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `图鉴升星失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量图鉴升星结束");
  };

  /**
   * 批量领取图鉴奖励
   */
  const batchClaimStarRewards = async () => {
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

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始领取图鉴奖励: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);

        for (let i = 1; i <= 10; i++) {
          if (shouldStop.value) break;
          try {
            const res = await tokenStore.sendMessageWithPromise(
              tokenId,
              "book_claimpointreward",
              {},
              5000,
            );
            const ok =
              res && (res.code === 0 || res.success === true || res.result === 0);

            if (ok) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 领取图鉴奖励成功`,
                type: "success",
              });
            } else {
              // 如果领取失败（比如没有奖励可领了），停止尝试
              throw new Error("领取奖励失败");
            }
          } catch (err) {
            // 失败则停止尝试
            break;
          }
          await new Promise((r) => setTimeout(r, delayConfig.action));
        }

        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 领取图鉴奖励完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `领取图鉴奖励失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量领取图鉴奖励结束");
  };

  /**
   * 领取宝箱积分
   */
  const batchClaimBoxPointReward = async () => {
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

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始领取宝箱积分: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);

        await tokenStore.sendMessageWithPromise(
          tokenId,
          "item_batchclaimboxpointreward",
          {},
          5000,
        );
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 宝箱积分领取成功`,
          type: "success",
        });

        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 领取完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `领取失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量领取宝箱积分结束");
  };

  /**
   * 批量领取蟠桃园任务
   */
  const batchClaimPeachTasks = async () => {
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

      let ownsSlot = tokenStore.getWebSocketStatus?.(tokenId) !== "connected";
      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始领取蟠桃园任务奖励: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId, 2, owned => { if (typeof owned === "boolean") ownsSlot = owned; });


        const res = await tokenStore.sendMessageWithPromise(
          tokenId,
          "legion_getpayloadtask",
          {},
          5000
        );

        const payloadTask = res?.payloadTask || res?.data?.payloadTask;

        if (payloadTask && payloadTask.taskMap) {
          const taskMap = payloadTask.taskMap;
          const tasks = [];
          Object.values(taskMap).forEach((item) => {
            const availableTasks = PEACH_TASKS.filter(
              (t) =>
                t.type === item.typ &&
                item.progress >= t.target &&
                item.claimedProgress < t.target,
            );
            tasks.push(...availableTasks);
          });

          let claimedCount = 0;

          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 获取到 ${tasks.length} 个任务奖励`,
            type: "info",
          });

          for (const task of tasks) {
            if (shouldStop.value) break;
            // status not reliable or not present, try claim all
            try {
              const claimRes = await tokenStore.sendMessageWithPromise(
                tokenId,
                "legion_claimpayloadtask",
                { taskId: task.id },
                5000
              );
              const ok = claimRes && claimRes.payloadTask;
              if (ok) {
                claimedCount++;
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${token.name} 领取${task.desc}任务奖励成功`,
                  type: "success",
                });
              }

            } catch (err) {
              // ignore
            }
            await new Promise((r) => setTimeout(r, delayConfig.action));
          }

          // Check and claim point rewards (Moved out of loop to ensure execution)
          try {
            const progressMapres = await tokenStore.sendMessageWithPromise(
              tokenId,
              "legion_getpayloadtask",
              {},
              5000
            );
            
            if (progressMapres && progressMapres.payloadTask) {
                const legionPoint = progressMapres.payloadTask.legionPoint || 0;
                const selfPoint = progressMapres.payloadTask.selfPoint || 0;
                // progressMap key might be string or number, handle both safely
                const progressMap = progressMapres.payloadTask.progressMap || {};
                const taskGroupprogressMap = progressMap[1] || progressMap["1"] || 0;
                const selfPointprogressMap = progressMap[2] || progressMap["2"] || 0;

                // Club Rewards - Claim all if progress is greater than claimed progress
                if (legionPoint > taskGroupprogressMap) {
                  try {
                    await tokenStore.sendMessageWithPromise(
                      tokenId,
                      "legion_claimpayloadtaskprogress",
                      { taskGroup: 1 },
                      5000
                    );
                    addLog({
                      time: new Date().toLocaleTimeString(),
                      message: `${token.name} 领取俱乐部任务奖励 (当前积分: ${legionPoint})`,
                      type: "success",
                    });
                    await new Promise((r) => setTimeout(r, 1000));
                  } catch (e) {
                    addLog({
                      time: new Date().toLocaleTimeString(),
                      message: `${token.name} 领取俱乐部任务奖励失败: ${e.message}`,
                      type: "error",
                    });
                  }
                }

                // Personal Rewards - Claim all if progress is greater than claimed progress
                if (selfPoint > selfPointprogressMap) {
                  try {
                    await tokenStore.sendMessageWithPromise(
                      tokenId,
                      "legion_claimpayloadtaskprogress",
                      { taskGroup: 2 },
                      5000
                    );
                    addLog({
                      time: new Date().toLocaleTimeString(),
                      message: `${token.name} 领取个人任务奖励 (当前积分: ${selfPoint})`,
                      type: "success",
                    });
                    await new Promise((r) => setTimeout(r, 1000));
                  } catch (e) {
                    addLog({
                      time: new Date().toLocaleTimeString(),
                      message: `${token.name} 领取个人任务奖励失败: ${e.message}`,
                      type: "error",
                    });
                  }
                }
            }
          } catch (err) {
             console.error("领取蟠桃园积分奖励异常:", err);
             addLog({
               time: new Date().toLocaleTimeString(),
               message: `${token.name} 领取积分奖励异常: ${err.message}`,
               type: "error",
             });
          }

          if (claimedCount === 0) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 没有可领取的任务奖励`,
              type: "info",
            });
          }

        } else {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 未获取到任务奖励列表`,
            type: "warning",
          });
        }

        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 领取蟠桃园任务奖励完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 领取蟠桃园任务奖励失败: ${error.message}`,
          type: "error",
        });
      } finally {
        const keepScheduled = deps.isScheduledSession?.(tokenId);
        if (ownsSlot && !keepScheduled) {
          tokenStore.closeWebSocketConnection(tokenId);
          releaseConnectionSlot();
        }
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} ${ownsSlot && !keepScheduled ? "连接已关闭" : "保留已有连接"} (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量领取蟠桃园任务奖励结束");
  };

  // 灯神每轮包含战力和战斗两条命令，不能只在两轮之间限速。
  const genieSleep = deps.genieSleep || ((ms) => new Promise(resolve => setTimeout(resolve, ms)));
  const waitForGenieCommand = () => genieSleep(Math.max(1000, Number(delayConfig.command) || 0));
  const waitForGenieAction = () => genieSleep(Math.max(1500, Number(delayConfig.action) || 0));

  /** 使用固定群雄阵容连续挑战灯神，失败或今日次数耗尽时停止。 */
  const batchChallengeGroupGenie = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    for (const tokenId of selectedTokens.value) {
      if (shouldStop.value) break;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始自动挑战群雄灯神: ${tokenName} ===`,
          type: "info",
        });
        await ensureConnection(tokenId);
        let roleInfo = await (deps.getGenieRoleInfo?.(tokenId) ?? tokenStore.sendGetRoleInfo(tokenId, {}, 2));
        let role = roleInfo?.role || {};

        if (!isGenieMainLevelUnlocked(role)) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 当前主线关卡${Number(role.levelId) || 0}，未达到灯神开启条件${GENIE_MIN_MAIN_LEVEL}关，跳过`,
            type: "info",
          });
          tokenStatus.value[tokenId] = "completed";
          continue;
        }

        if (getRemainingGenieChallenges(role) <= 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} 今日灯神挑战次数已用完，跳过群雄准备与挑战`, type: "info" });
          continue;
        }

        let allHeroesOwned = true;
        for (const target of GROUP_GENIE_LINEUP) {
          const ownership = await ensureFormationHeroOwned(
            tokenId,
            tokenName,
            target.heroId,
            roleInfo,
          );
          roleInfo = ownership.roleInfo;
          deps.onGenieRoleInfo?.(tokenId, roleInfo);
          if (!ownership.owned) {
            allHeroesOwned = false;
            break;
          }
        }
        if (!allHeroesOwned) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 群雄灯神阵容不完整且无法合成，停止挑战`,
            type: "warning",
          });
          tokenStatus.value[tokenId] = "completed";
          continue;
        }

        for (const target of GROUP_GENIE_LINEUP) {
          if (shouldStop.value || target.minLevel <= 1) continue;
          const result = await upgradeSingleHero(
            tokenId,
            tokenName,
            target.heroId,
            target.minLevel,
            roleInfo,
          );
          roleInfo = result.roleInfo;
          deps.onGenieRoleInfo?.(tokenId, roleInfo);
          if (!result.reachedTarget) break;
        }
        if (shouldStop.value) break;

        role = roleInfo?.role || {};
        const underLevelHero = GROUP_GENIE_LINEUP.find((target) =>
          Number(getHeroFromRoleInfo(roleInfo, target.heroId)?.level || 0)
            < target.minLevel,
        );
        if (underLevelHero) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${HERO_DICT[underLevelHero.heroId].name}未达到${underLevelHero.minLevel}级，停止群雄灯神挑战`,
            type: "warning",
          });
          tokenStatus.value[tokenId] = "completed";
          continue;
        }


        const params = buildGroupGenieBattleParams(role, false);
        const pet = selectHighestLevelPet(role);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 群雄灯神每次明确发送完整阵容：1号公孙瓒、2号吕布、3号邢道荣、4号貂蝉、5号贾诩；玩具${params.lordWeaponId ? "皮鞋" : "空"}；宠物${pet ? `等级${pet.level}` : "空"}`,
          type: "info",
        });

        let previousProgress = Number(role.genie?.[GENIE_FACTION_GROUP] ?? -1);
        const remainingChallenges = getRemainingGenieChallenges(role);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 查询到今日剩余灯神挑战次数${remainingChallenges}次，将全部使用`,
          type: "info",
        });
        let wins = 0;
        for (let attempt = 0; attempt < remainingChallenges; attempt++) {
          if (shouldStop.value || getRemainingGenieChallenges(role) <= 0) break;
          // 抓包中每次 startGenie 前先以相同阵容和玩具计算战力。
          // 不用空 battleTeam 猜测服务端将复用哪个阵容。
          const { genieId, ...powerParams } = params;
          await tokenStore.sendMessageWithPromise(
            tokenId, "hero_calcpowerbyteam", powerParams, 15000,
          );
          await waitForGenieCommand();
          if (shouldStop.value) break;
          addLog({
              time: new Date().toLocaleTimeString(),
            message: `${tokenName} 发起群雄灯神第${attempt + 1}/${remainingChallenges}次挑战，服务端进度${previousProgress}，阵营${genieId}`,
            type: "info",
          });
          const response = await tokenStore.sendMessageWithPromise(
            tokenId, "fight_startgenie", params, 15000,
          );
          mergeRoleSnapshot(role, extractRolePatch(response));
          deps.onGenieRoleInfo?.(tokenId, roleInfo);
          if (!didGroupGenieProgress(response, previousProgress)) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 群雄灯神第${attempt + 1}/${remainingChallenges}次挑战未通关，继续使用剩余次数`,
              type: "info",
            });
          } else {
            previousProgress = Number(extractRolePatch(response).genie[GENIE_FACTION_GROUP]);
            wins += 1;
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 群雄灯神挑战成功，当前已通过第${previousProgress + 1}层`,
              type: "success",
            });
          }

          if (attempt + 1 < remainingChallenges) {
            await waitForGenieAction();
          }
        }
        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 群雄灯神自动挑战结束，本次通关${wins}层`,
          type: shouldStop.value ? "warning" : "success",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 群雄灯神自动挑战失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    }

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("自动挑战群雄灯神任务结束");
  };

  /** 魏蜀吴武将升至750级后，以最高等级玩具和宠物轮流挑战。 */
  const batchChallengeThreeKingdomsGenie = async () => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    for (const tokenId of selectedTokens.value) {
      if (shouldStop.value) break;
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始自动挑战魏蜀吴灯神: ${tokenName} ===`,
          type: "info",
        });
        await ensureConnection(tokenId);
        let roleInfo = await (deps.getGenieRoleInfo?.(tokenId) ?? tokenStore.sendGetRoleInfo(tokenId, {}, 2));
        let role = roleInfo?.role || {};
        if (!isGenieMainLevelUnlocked(role)) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 当前主线关卡${Number(role.levelId) || 0}，未达到灯神开启条件${GENIE_MIN_MAIN_LEVEL}关，跳过`,
            type: "info",
          });
          tokenStatus.value[tokenId] = "completed";
          continue;
        }

        let completed = 0;
        const availableChallenges = getRemainingGenieChallenges(role);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 查询到今日剩余灯神挑战次数${availableChallenges}次，${deps.genieThreeKingdomsOnce ? "魏蜀吴各挑战一次，剩余次数留给群雄" : "魏蜀吴轮流使用"}`,
          type: "info",
        });
        const prepared = new Set();
        const unavailable = new Set();
        const maxTurns = deps.genieThreeKingdomsOnce ? 3 : availableChallenges * 3;
        for (let turn = 0; turn < maxTurns && completed < availableChallenges; turn++) {
          const genieId = [1, 2, 3][turn % 3];
          if (unavailable.has(genieId)) continue;
          if (shouldStop.value) break;
          if (completed >= availableChallenges) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 今日灯神挑战次数已用完，停止后续阵营`,
              type: "info",
            });
            break;
          }
          const name = GENIE_FACTION_NAMES[genieId];
          let allHeroesOwned = true;
          if (!prepared.has(genieId)) {
          for (const heroId of GENIE_FACTION_LINEUPS[genieId]) {
            const ownership = await ensureFormationHeroOwned(
              tokenId,
              tokenName,
              heroId,
              roleInfo,
            );
            roleInfo = ownership.roleInfo;
            deps.onGenieRoleInfo?.(tokenId, roleInfo);
            if (!ownership.owned) {
              allHeroesOwned = false;
              break;
            }
          }
          if (!allHeroesOwned) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${name}灯神阵容不完整且无法合成，跳过该阵营`,
              type: "warning",
            });
            unavailable.add(genieId);
            continue;
          }
          for (const heroId of GENIE_FACTION_LINEUPS[genieId]) {
            if (shouldStop.value) break;
            const upgrade = await upgradeSingleHero(tokenId, tokenName, heroId, 750, roleInfo);
            roleInfo = upgrade.roleInfo;
            deps.onGenieRoleInfo?.(tokenId, roleInfo);
            if (!upgrade.reachedTarget) { allHeroesOwned = false; break; }
          }
          if (shouldStop.value) break;
          if (!allHeroesOwned || GENIE_FACTION_LINEUPS[genieId].some(
            (heroId) => Number(getHeroFromRoleInfo(roleInfo, heroId)?.level || 0) < 750,
          )) {
            unavailable.add(genieId);
            addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} ${name}上阵武将未全部达到750级，跳过该阵营`, type: "warning" });
            continue;
          }
          prepared.add(genieId);
          }
          role = roleInfo?.role || {};
          if (getRemainingGenieChallenges(role) <= 0) break;
          const params = buildAutoFactionGenieParams(role, genieId);
          addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} ${name}灯神使用完整750级以上阵容，玩具${params.lordWeaponId || "空"}，宠物${params.petUId || "空"}`, type: "info" });
          const { genieId: _faction, ...powerParams } = params;
          await tokenStore.sendMessageWithPromise(tokenId, "hero_calcpowerbyteam", powerParams, 15000);
          await waitForGenieCommand();
          if (shouldStop.value) break;
          const previousProgress = Number(role.genie?.[genieId] ?? -1);
          const response = await tokenStore.sendMessageWithPromise(
            tokenId,
            "fight_startgenie",
            params,
            15000,
          );
          const won = didGenieProgress(response, genieId, previousProgress);
          mergeRoleSnapshot(role, extractRolePatch(response));
          deps.onGenieRoleInfo?.(tokenId, roleInfo);
          completed += 1;
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${name}灯神已挑战一次${won ? "并通关" : "，本次未通关"}`,
            type: won ? "success" : "info",
          });
          if (completed < availableChallenges) {
            await waitForGenieAction();
          }
        }

        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 魏蜀吴灯神挑战结束，共执行${completed}次`,
          type: shouldStop.value ? "warning" : "success",
        });
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 魏蜀吴灯神挑战失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    }

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("魏蜀吴灯神挑战任务结束");
  };

  /**
   * 一键灯神扫荡
   */
  const batchAltGenieSweep = () => batchGenieSweep(true);

  const batchGenieSweep = async (requireLayer11 = false) => {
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

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始灯神扫荡: ${token.name} ===`,
          type: "info",
        });

        await ensureConnection(tokenId);

        if (requireLayer11 === true) {
          await sweepAltAccountGenie({
            loadConfig: () => loadGenieSweepConfig((cmd, params) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, 8000)),
            queryRole: async () => readGenieRole(await tokenStore.sendMessageWithPromise(tokenId, "role_getroleinfo", {}, 5000)),
            sendSweep: (params) => tokenStore.sendMessageWithPromise(tokenId, "genie_sweep", params, 5000),
            shouldStop: () => shouldStop.value,
            sleep: () => wait(delayConfig.action),
            log: (text) => addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} ${text}`, type: "info" }),
          });
          tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
          return;
        }

        // 获取最新角色信息
        const roleInfoRes = await tokenStore.sendMessageWithPromise(
          tokenId,
          "role_getroleinfo",
          {},
          5000
        );
        
        // 解析灯神进度和扫荡券
        const role = roleInfoRes?.role || roleInfoRes?.data?.role || {};
        const genieData = role.genie || {};
        // 扫荡券 ID 1021
        const sweepTicketCount = role.items?.[1021]?.quantity || 0;

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 当前扫荡券数量: ${sweepTicketCount}`,
          type: "info",
        });

        if (sweepTicketCount <= 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 扫荡券不足，停止扫荡`,
            type: "warning",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        // 计算最高层数
        // 1-4: 魏蜀吴群 (0-16 -> 1-17层)
        // 5: 深海 (0-9 -> 1-10层)
        let maxLayer = -1;
        let bestGenieId = -1;

        // 检查魏蜀吴群 (1-4)
        for (let i = 1; i <= 4; i++) {
          if (genieData[i] !== undefined) {
            // 数据值 0 代表 1 层? 用户说 0-16 代表 1-17 层
            // 假设 genieData[i] 是已通过的层数索引
            const currentLayer = genieData[i] + 1;
            if (currentLayer > maxLayer) {
              maxLayer = currentLayer;
              bestGenieId = i;
            }
          }
        }

        if (bestGenieId === -1) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 未找到可扫荡的灯神关卡`,
            type: "warning",
          });
          tokenStatus.value[tokenId] = "completed";
          return;
        }

        const genieNames = { 1: "魏国", 2: "蜀国", 3: "吴国", 4: "群雄", 5: "深海" };
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 扫荡: ${genieNames[bestGenieId]}灯神 (第${maxLayer}层)`,
          type: "info",
        });

        // 开始扫荡
        let remainingTickets = sweepTicketCount;
        
        while (remainingTickets > 0 && !shouldStop.value) {
          const sweepCnt = Math.min(remainingTickets, 20);
          
          try {
            const res = await tokenStore.sendMessageWithPromise(
              tokenId,
              "genie_sweep",
              { 
                genieId: bestGenieId,
                sweepCnt: sweepCnt 
              },
              5000
            );

            const ok = res && (res.role || res.role.items);
            
            if (ok) {
               addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 扫荡成功 ${sweepCnt} 次`,
                type: "success",
              });
              remainingTickets = res.role.items?.[1021]?.quantity || 0;
            } else {
               addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 扫荡失败: ${res.hint || "未知错误"}`,
                type: "error",
              });
              break; // 失败则停止
            }
          } catch (err) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 扫荡请求异常: ${err.message}`,
              type: "error",
            });
            break;
          }

          if (remainingTickets > 0) {
             await new Promise((r) => setTimeout(r, delayConfig.action));
          }
        }

        // 刷新信息
        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === 灯神扫荡完成 ===`,
          type: "success",
        });

      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `灯神扫荡失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("一键灯神扫荡结束");
  };

  const batchOpenBox = async (isScheduledTask = false) => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;

    const boxType = isScheduledTask
      ? batchSettings.defaultBoxType
      : helperSettings.boxType;
    const totalCount = isScheduledTask
      ? batchSettings.boxCount
      : helperSettings.count;

    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      tokenStatus.value[tokenId] = "running";

      const token = tokens.value.find((t) => t.id === tokenId);

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始批量开箱: ${token.name} ===`,
          type: "info",
        });
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 宝箱类型: ${boxNames[boxType]}, 数量: ${totalCount}`,
          type: "info",
        });

        await ensureConnection(tokenId);

        await runInventoryVerifiedGameCommand({
          tokenStore,
          tokenId,
          cmd: "item_openbox",
          itemId: boxType,
          total: totalCount,
          timeout: HELPER_COMMAND_TIMEOUT_MS,
          delayMs: delayConfig.action,
          createParams: (amount) => ({ itemId: boxType, number: amount }),
          queryInventory: () => tokenStore.sendGetRoleInfo(tokenId),
          onProgress: (progress) => {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 开箱进度: ${progress.completed}/${totalCount}`,
              type: "info",
            });
          },
        });

        await tokenStore.sendMessageWithPromise(
          tokenId,
          "item_batchclaimboxpointreward",
        );
        await new Promise((r) => setTimeout(r, delayConfig.action));
        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${token.name} 开箱完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `开箱失败: ${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量开箱结束");
  };

  /**
   * 批量钓鱼
   */
  const batchFish = async (isScheduledTask = false) => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;

    const fishType = isScheduledTask
      ? batchSettings.defaultFishType
      : helperSettings.fishType;
    const totalCount = isScheduledTask
      ? batchSettings.fishCount
      : helperSettings.count;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      tokenStatus.value[tokenId] = "running";

      const token = tokens.value.find((t) => t.id === tokenId);

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始批量钓鱼: ${token.name} ===`,
          type: "info",
        });
        
        await ensureConnection(tokenId);

        // 并发任务必须查询当前 token，不能读取共享 gameData 中另一账号的角色。
        let role = extractRolePatch(await tokenStore.sendGetRoleInfo(tokenId));
        if (!role) throw new Error("未获取到当前账号的角色信息");
        role = structuredClone(role);
        const rodId = Number(fishType) === 1 ? 1011 : 1012;
        const rodCount = getItemQuantity(role, rodId);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        // ArtifactModule.todayFreeLotteryTimes 按 statisticsTime 判断每日重置。
        const freeUsed = Number(role.statisticsTime?.["ar:normal:lo:cnt"] || 0) * 1000 >= today.getTime()
          ? Number(role.statistics?.["ar:normal:lo:cnt"] || 0)
          : 0;
        const freeCount = Number(fishType) === 1 ? Math.max(0, 3 - freeUsed) : 0;
        const availableCount = Math.min(Number(totalCount), rodCount + freeCount);
        let completedCount = 0;
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 鱼竿类型: ${fishNames[fishType]}, 目标数量: ${totalCount}, 当前库存: ${rodCount}, 剩余免费次数: ${freeCount}`,
          type: "info",
        });
        if (availableCount < totalCount) {
          addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 可用次数不足，将执行 ${availableCount} 次钓鱼`, type: "warning" });
        }
        const fish = async (count) => {
          const result = await tokenStore.sendMessageWithPromise(
            tokenId, "artifact_lottery",
            { type: Number(fishType), lotteryNumber: count, newFree: true }, 5000,
          );
          mergeRoleSnapshot(role, extractRolePatch(result));
          completedCount += count;
          addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 钓鱼进度: ${completedCount}/${availableCount}`, type: "info" });
          await wait(delayConfig.action);
        };
        // 游戏 _onBtnOne 在有免费次数时仅发送一次，领完后才打开批量选择。
        for (let i = 0; i < Math.min(freeCount, availableCount) && !shouldStop.value; i++) {
          await fish(1);
        }
        let paidBatches = 0;
        while (completedCount < availableCount && !shouldStop.value) {
          if (paidBatches % 5 === 0) {
            const freshRole = extractRolePatch(await tokenStore.sendGetRoleInfo(tokenId));
            if (!freshRole) throw new Error("刷新鱼竿库存失败");
            role = structuredClone(freshRole);
          }
          const count = Math.min(10, availableCount - completedCount, getItemQuantity(role, rodId));
          if (count <= 0) {
            addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 鱼竿已耗尽，停止后续钓鱼`, type: "warning" });
            break;
          }
          const before = getItemQuantity(role, rodId);
          await fish(count);
          // 响应未附带库存时也扣除本轮消耗，避免用旧库存继续发送。
          if (getItemQuantity(role, rodId) === before) role.items[rodId].quantity = before - count;
          paidBatches++;
        }
        // 自动领取鱼竿累计奖励
        if (!shouldStop.value) try {
           const roleRes = await tokenStore.sendMessageWithPromise(
             tokenId,
             "role_getroleinfo",
             {},
             5000,
           );
           const currentRole = extractRolePatch(roleRes);
           if (currentRole) {
              const points = currentRole.statistics?.["artifact:point"] || 0;
              const exchangeCount = Math.floor(points / 20);
              
              if (exchangeCount > 0) {
                 addLog({
                    time: new Date().toLocaleTimeString(),
                    message: `${token.name} 检测到鱼竿累计使用 ${points}，开始领取 ${exchangeCount} 次累计奖励`,
                    type: "info",
                 });
                 
                 for (let k = 0; k < exchangeCount && !shouldStop.value; k++) {
                    try {
                       await tokenStore.sendMessageWithPromise(
                         tokenId,
                         "artifact_exchange",
                         {},
                         3000
                       );
                       // 稍微延迟，避免请求过快
                       await new Promise((r) => setTimeout(r, 500)); 
                    } catch (err) {
                       addLog({
                          time: new Date().toLocaleTimeString(),
                          message: `${token.name} 领取累计奖励失败 (第${k+1}次): ${err.message}`,
                          type: "warning",
                       });
                       break; // 如果出错可能是不满足条件，停止领取
                    }
                 }
                 addLog({
                    time: new Date().toLocaleTimeString(),
                    message: `${token.name} 累计奖励领取结束`,
                    type: "success",
                 });
              }
           }
        } catch (e) {
           addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 检查累计奖励失败: ${e.message}`,
              type: "warning",
           });
        }

        tokenStatus.value[tokenId] = shouldStop.value ? "stopped" : "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} === ${shouldStop.value ? "钓鱼已停止" : "钓鱼结束"}，实际完成 ${completedCount}/${totalCount} 次 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 钓鱼失败: ${error.message}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量钓鱼结束");
  };

  /**
   * 批量招募
   */
  const batchRecruit = async (isScheduledTask = false) => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;

    const totalCount = isScheduledTask
      ? batchSettings.recruitCount
      : helperSettings.count;

    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      tokenStatus.value[tokenId] = "running";

      const token = tokens.value.find((t) => t.id === tokenId);

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始批量招募: ${token.name} ===`,
          type: "info",
        });
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 招募数量: ${totalCount}`,
          type: "info",
        });

        await ensureConnection(tokenId);

        await runInventoryVerifiedGameCommand({
          tokenStore,
          tokenId,
          cmd: "hero_recruit",
          itemId: 1001,
          total: totalCount,
          timeout: HELPER_COMMAND_TIMEOUT_MS,
          delayMs: delayConfig.action,
          createParams: (amount) => ({ recruitType: 1, recruitNumber: amount }),
          queryInventory: () => tokenStore.sendGetRoleInfo(tokenId),
          onProgress: (progress) => {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 招募进度: ${progress.completed}/${totalCount}`,
              type: "info",
            });
          },
        });

        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${token.name} 招募完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `招募失败: ${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("批量招募结束");
  };

  /**
   * 智能招募周任务：活动累计最多四轮；每轮招募400次后领取万能红自选奖励。
   */
  const batchSmartRecruitWeekly = async (taskConfig = {}) => {
    if (selectedTokens.value.length === 0) return;

    const startCount = Math.max(
      1,
      Math.trunc(Number(taskConfig.startCount) || 360),
    );
    const totalCount = Math.max(
      startCount,
      Math.trunc(Number(taskConfig.totalCount) || 400),
    );
    const requestedRoundCount = Math.min(
      4,
      Math.max(1, Math.trunc(Number(taskConfig.roundCount) || 1)),
    );

    const getRecruitWeekState = (activityResult) => {
      const activity =
        activityResult?.activity ||
        activityResult?.data?.activity ||
        activityResult?.body?.activity;
      const info = activity?.myTotalInfo?.["1"];
      if (!info) return { completedRounds: 0, currentProgress: 0 };

      const complete = info.complete || {};
      const recruitActivity = activity.activity?.find(
        (item) => Number(item?.id) === 1,
      );
      const rewardCount = recruitActivity?.data?.rewards?.length || 5;
      const finalRewardIndex = rewardCount - 1;
      const completedByFinalReward =
        Number(complete[String(finalRewardIndex)]) || 0;
      const completedByCurrentRound = Math.max(
        0,
        (Number(info.rounds) || 1) - 1,
      );

      return {
        completedRounds: Math.min(
          4,
          Math.max(completedByFinalReward, completedByCurrentRound),
        ),
        currentProgress: Math.min(
          totalCount,
          Math.max(0, Number(info.num) || 0),
        ),
      };
    };

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const runRecruitBatch = async (
      tokenId,
      token,
      count,
      progressOffset,
      roundIndex,
      roundCount,
    ) => {
      const runRecruitPart = async (partCount, partOffset, batchSize) => {
        if (partCount <= 0) return;

        await runInventoryVerifiedGameCommand({
          tokenStore,
          tokenId,
          cmd: "hero_recruit",
          itemId: 1001,
          total: partCount,
          batchSize,
          timeout: HELPER_COMMAND_TIMEOUT_MS,
          delayMs: delayConfig.action,
          createParams: (amount) => ({
            recruitType: 1,
            recruitNumber: amount,
          }),
          queryInventory: () => tokenStore.sendGetRoleInfo(tokenId),
          onProgress: (progress) => {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 招募周第${roundIndex}/${roundCount}轮进度：${progressOffset + partOffset + progress.completed}/${totalCount}`,
              type: "info",
            });
          },
        });
      };

      // 服务端批量招募只稳定支持10次；免费招募会让周进度偏移1，
      // 因此余数不能一次发送9次，需要拆成多个单次招募请求。
      const fullBatchCount = Math.floor(count / 10) * 10;
      const remainder = count - fullBatchCount;
      await runRecruitPart(fullBatchCount, 0, 10);
      await runRecruitPart(remainder, fullBatchCount, 1);
    };

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((item) => item.id === tokenId);
      tokenStatus.value[tokenId] = "running";

      try {
        if (activityWeek?.value && activityWeek.value !== "招募周") {
          tokenStatus.value[tokenId] = "skipped";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 当前为${activityWeek.value}，跳过智能招募周任务`,
            type: "warning",
          });
          return;
        }

        await ensureConnection(tokenId);

        let activityResult = await tokenStore.sendMessageWithPromise(
          tokenId,
          "activity_get",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        );
        let recruitWeekState = getRecruitWeekState(activityResult);
        const completedRounds = recruitWeekState.completedRounds;
        const remainingRounds = Math.max(0, 4 - completedRounds);
        const roundCount = Math.min(requestedRoundCount, remainingRounds);

        if (roundCount === 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 招募周已完成4/4轮，无需继续执行`,
            type: "success",
          });
          return;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始智能招募周任务：${token.name}，本周已完成${completedRounds}/4轮，本次执行${roundCount}轮，每轮${totalCount}次 ===`,
          type: "info",
        });

        for (let roundIndex = 1; roundIndex <= roundCount; roundIndex += 1) {
          if (shouldStop.value) return;

          if (roundIndex > 1) {
            activityResult = await tokenStore.sendMessageWithPromise(
              tokenId,
              "activity_get",
              {},
              HELPER_COMMAND_TIMEOUT_MS,
            );
            recruitWeekState = getRecruitWeekState(activityResult);
          }

          const currentProgress = recruitWeekState.currentProgress;
          const beforeMailCount = Math.max(0, startCount - currentProgress);
          const progressAfterFirstStage = currentProgress + beforeMailCount;
          const afterMailCount = Math.max(
            0,
            totalCount - progressAfterFirstStage,
          );
          const actualRecruitCount = beforeMailCount + afterMailCount;

          const initialRoleInfo = await tokenStore.sendGetRoleInfo(tokenId);
          const initialRecruitCount = getItemQuantity(initialRoleInfo, 1001);
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 招募周第${roundIndex}/${roundCount}轮当前进度${currentProgress}/${totalCount}，还需招募${actualRecruitCount}次，现有招募道具${initialRecruitCount}个`,
            type: "info",
          });

          if (initialRecruitCount < beforeMailCount) {
            tokenStatus.value[tokenId] = "skipped";
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 招募周第${roundIndex}轮招募道具不足，补到${startCount}进度需要${beforeMailCount}个，当前仅${initialRecruitCount}个，跳过后续任务`,
              type: "warning",
            });
            return;
          }

          if (beforeMailCount > 0) {
            await runRecruitBatch(
              tokenId,
              token,
              beforeMailCount,
              currentProgress,
              roundIndex,
              roundCount,
            );
          }

          if (currentProgress < totalCount) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 招募周第${roundIndex}轮已达到${progressAfterFirstStage}进度，开始领取邮件附件`,
              type: "info",
            });
            await claimPreparedMail(tokenId);
            await new Promise((resolve) =>
              setTimeout(resolve, delayConfig.action),
            );
          }

          if (afterMailCount > 0) {
            await runRecruitBatch(
              tokenId,
              token,
              afterMailCount,
              progressAfterFirstStage,
              roundIndex,
              roundCount,
            );
          }

          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 招募周第${roundIndex}/${roundCount}轮完成：${totalCount}/${totalCount}次`,
            type: "success",
          });

          await tokenStore.sendMessageWithPromise(
            tokenId,
            "activity_claimweekactreward",
            {
              selectRewardsMap: createWeeklyRewardMap(1, taskConfig.rewardChoice ?? batchSettings.weeklyRewardChoices?.recruit),
              typ: 1,
            },
            HELPER_COMMAND_TIMEOUT_MS,
          );
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 招募周第${roundIndex}/${roundCount}轮自选大奖领取成功`,
            type: "success",
          });
          await claimPreparedMail(tokenId);
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 招募周第${roundIndex}/${roundCount}轮完成后邮件附件领取成功`,
            type: "success",
          });
          recruitWeekState = {
            completedRounds: Math.min(4, completedRounds + roundIndex),
            currentProgress: 0,
          };
        }

        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${token.name} 智能招募周任务完成：${roundCount}/${roundCount}轮 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 智能招募周任务失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("智能招募周任务结束");
  };

  /**
   * 小号黑市周任务：购买江湖黑市指定礼包，并在金砖达标完成后领取万能红。
   * 江湖黑市使用 activityId=9；按配置逐次采购。
   */
  const batchSmartBlackMarketWeekly = async (taskConfig = {}) => {
    if (selectedTokens.value.length === 0) return;

    const goodsIndices = getJianghuBlackMarketPurchasePlan(
      taskConfig.purchases ?? batchSettings.jianghuBlackMarketPurchases,
    );
    const getGoldWeekProgress = (activityResult) => {
      const activity =
        activityResult?.activity ||
        activityResult?.data?.activity ||
        activityResult?.body?.activity;
      const info = activity?.myTotalInfo?.["11"];
      return Math.max(0, Number(info?.num) || 0);
    };

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((item) => item.id === tokenId);
      tokenStatus.value[tokenId] = "running";

      try {
        if (activityWeek?.value && activityWeek.value !== "黑市周") {
          tokenStatus.value[tokenId] = "skipped";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 当前为${activityWeek.value}，跳过江湖黑市周任务`,
            type: "warning",
          });
          return;
        }

        await ensureConnection(tokenId);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始江湖黑市周任务：${token.name} ===`,
          type: "info",
        });

        for (const goodsIndex of goodsIndices) {
          if (shouldStop.value) return;

          try {
            await tokenStore.sendMessageWithPromise(
              tokenId,
              "activity_buystoregoods",
              { activityId: 9, goodsIndex, buyNum: 1 },
              HELPER_COMMAND_TIMEOUT_MS,
            );
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 江湖黑市${JIANGHU_BLACK_MARKET_GOODS[goodsIndex].label}购买成功`,
              type: "success",
            });
          } catch (error) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 江湖黑市${JIANGHU_BLACK_MARKET_GOODS[goodsIndex].label}购买失败，继续后续采购：${getErrorMessage(error)}`,
              type: "warning",
            });
          }

          if (delayConfig.action > 0) {
            await new Promise((resolve) =>
              setTimeout(resolve, delayConfig.action),
            );
          }
        }

        const activityResult = await tokenStore.sendMessageWithPromise(
          tokenId,
          "activity_get",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        );
        const progress = getGoldWeekProgress(activityResult);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 金砖达标当前进度：${progress}/100000`,
          type: "info",
        });

        // 客户端按本期角色统计计算已领取轮数，消费进度本身不会在领奖后清零。
        const roleResult = await tokenStore.sendMessageWithPromise(
          tokenId, "role_getroleinfo", {}, HELPER_COMMAND_TIMEOUT_MS,
        );
        const role = roleResult?.role || roleResult?.data?.role || roleResult?.body?.role;
        const activity = activityResult?.activity || activityResult?.data?.activity || activityResult?.body?.activity;
        const window = activity?.activity?.find((item) => Number(item.id) === 11);
        const key = "week:act:cr:cnt:12";
        let claimed = Math.max(0, Number(role?.statistics?.[key]) || 0);
        let stamp = Number(role?.statisticsTime?.[key]);
        if (stamp > 1e12) stamp = Math.floor(stamp / 1000);
        if (Number(window?.openTime) > 0 && Number(window?.endTime) >= Number(window.openTime) && stamp > 0 &&
          (stamp < Math.floor(window.openTime / 1000) || stamp > Math.floor(window.endTime / 1000))) claimed = 0;
        if (progress >= 100000 && !role?.statistics) {
          addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 缺少领奖统计，本次跳过领取`, type: "warning" });
        } else if (progress >= 100000 && claimed >= 1) {
          addLog({ time: new Date().toLocaleTimeString(), message: `${token.name} 金砖达标自选大奖已领取，本次跳过领取`, type: "info" });
        } else if (progress >= 100000) {
          await tokenStore.sendMessageWithPromise(
            tokenId,
            "activity_claimweekactreward",
            { selectRewardsMap: createWeeklyRewardMap(12, taskConfig.rewardChoice ?? batchSettings.weeklyRewardChoices?.blackMarket), typ: 12 },
            HELPER_COMMAND_TIMEOUT_MS,
          );
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 金砖达标完成，自选大奖领取成功`,
            type: "success",
          });
        } else {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 金砖达标尚未完成，暂不领取自选奖励`,
            type: "warning",
          });
        }

        tokenStatus.value[tokenId] = "completed";
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 江湖黑市周任务失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("江湖黑市周任务结束");
  };

  /** 小号任务：按规则消耗仓库内可使用物品。 */
  const batchUseWarehouseItems = async () => {
    if (selectedTokens.value.length === 0) return;

    const itemConfigs = new Map();
    const itemLabel = (tokenId, itemId) => formatWarehouseItem(itemId, itemConfigs.get(tokenId));
    const MAX_USE_PER_REQUEST = 999;
    const MIN_ACTION_DELAY_MS = 2000;
    const ITEM_COOLDOWN_MS = 5000;
    const RATE_LIMIT_RETRY_DELAY_MS = 6000;
    const MAX_RATE_LIMIT_RETRIES = 4;
    const COIN_BAG_ITEM_ID = 3001;
    const UNIVERSAL_RED_ITEM_ID = 3201;
    const UNIVERSAL_ORANGE_ITEM_ID = 3302;
    const OPEN_PACK_ITEM_IDS = [
      3001, 3002, 3005, 3006, 3007, 3008, 3009, 3010, 3011, 3012, 35011, 37005,
    ];
    const EXCLUDED_ACTIVITY_ITEM_IDS = new Set([5054, 5095]);
    const useUniversalRed = batchSettings.useUniversalRed !== false;
    const useUniversalOrange = batchSettings.useUniversalOrange !== false;
    const redPrimaryHeroId = Number(
      batchSettings.universalRedPrimaryHeroId || 107,
    );
    const redSecondaryHeroId = Number(
      batchSettings.universalRedSecondaryHeroId || 106,
    );
    const orangeHeroId = Number(batchSettings.universalOrangeHeroId || 210);
    const actionDelayMs = Math.max(
      MIN_ACTION_DELAY_MS,
      Number(delayConfig.action) || 0,
    );
    const getRole = (result) =>
      result?.role || result?.data?.role || result?.body?.role || result?.data?.body?.role || {};
    const getItems = (result) => getRole(result).items || {};
    const getHeroes = (result) => getRole(result).heroes || {};
    const getQuantity = (items, itemId) => {
      const item = items[itemId] ?? items[String(itemId)];
      return Math.max(0, Number(item?.quantity ?? item?.count ?? item ?? 0) || 0);
    };
    const setQuantity = (roleInfo, itemId, quantity) => {
      const items = getItems(roleInfo);
      const key = Object.hasOwn(items, itemId) ? itemId : String(itemId);
      const current = items[key];
      const nextQuantity = Math.max(0, Number(quantity) || 0);

      if (current && typeof current === "object") {
        current.quantity = nextQuantity;
      } else {
        items[key] = { quantity: nextQuantity };
      }
    };
    const getActivityPackItemIds = (items) =>
      Object.entries(items)
        .map(([key, item]) => ({ itemId: Number(key), item }))
        .filter(({ itemId, item }) => {
          if (!Number.isFinite(itemId) || getQuantity(items, itemId) <= 0) {
            return false;
          }
          const hasActivityExpiry = Boolean(
            item?.ext?.expireTime || item?.ext?.claimTime,
          );
          return (itemId >= 5000 && itemId < 10000) || hasActivityExpiry;
        })
        .map(({ itemId }) => itemId)
        .filter((itemId) => !OPEN_PACK_ITEM_IDS.includes(itemId))
        .filter((itemId) => !EXCLUDED_ACTIVITY_ITEM_IDS.has(itemId))
        .sort((left, right) => left - right);
    const getMainLevel = (result) =>
      Number(getRole(result).levelId ?? result?.levelId ?? 0) || 0;
    const getHeroStar = (heroes, heroId) => {
      const hero = heroes[heroId] ?? heroes[String(heroId)];
      return Number(hero?.star ?? 0) || 0;
    };
    const sleep = deps.warehousePause || ((delayMs) =>
      new Promise((resolve) => setTimeout(resolve, delayMs)));
    const isRateLimitError = (error) =>
      isHeroStarRateLimitError(error);
    const getRoleInfoWithRetry = async (tokenId, tokenName) => {
      for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt += 1) {
        try {
          return await tokenStore.sendGetRoleInfo(tokenId);
        } catch (error) {
          if (!isRateLimitError(error) || attempt >= MAX_RATE_LIMIT_RETRIES) {
            throw error;
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 查询仓库/武将状态触发200400，等待6秒后进行第${attempt + 1}次重试`,
            type: "warning",
          });
          await sleep(RATE_LIMIT_RETRY_DELAY_MS);
        }
      }
      throw new Error("查询角色状态重试次数已用尽");
    };
    const useInBatches = async ({
      tokenId,
      itemId,
      quantity,
      index = 0,
      tokenName,
      command = "item_openpack",
      knownBeforeQuantity = null,
    }) => {
      let remaining = Math.max(0, Math.trunc(quantity));
      let used = 0;
      let trackedQuantity = Number.isFinite(Number(knownBeforeQuantity))
        ? Math.max(0, Number(knownBeforeQuantity))
        : null;
      while (remaining > 0 && !shouldStop.value) {
        const amount = Math.min(MAX_USE_PER_REQUEST, remaining);
        let beforeQuantity = trackedQuantity;
        if (beforeQuantity === null) {
          const beforeInfo = await getRoleInfoWithRetry(tokenId, tokenName);
          beforeQuantity = getQuantity(getItems(beforeInfo), itemId);
        }
        let consumedAmount = 0;

        for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt += 1) {
          try {
            await tokenStore.sendMessageWithPromise(
              tokenId,
              command,
              command === "item_consume"
                ? { itemId, quantity: amount }
                : { itemId, number: amount, index },
              HELPER_COMMAND_TIMEOUT_MS,
            );
            consumedAmount = amount;
            break;
          } catch (error) {
            if (isRateLimitError(error)) {
              if (attempt >= MAX_RATE_LIMIT_RETRIES) throw error;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} 使用${itemLabel(tokenId, itemId)}触发200400，等待6秒后进行第${attempt + 1}次重试`,
                type: "warning",
              });
              await sleep(RATE_LIMIT_RETRY_DELAY_MS);
              continue;
            }
            // 请求超时或异常时先对账，防止服务器已成功却重复使用。
            const afterInfo = await getRoleInfoWithRetry(tokenId, tokenName);
            const afterQuantity = getQuantity(getItems(afterInfo), itemId);
            consumedAmount = Math.max(0, beforeQuantity - afterQuantity);
            trackedQuantity = afterQuantity;
            if (consumedAmount > 0) break;
            throw error;
          }
        }

        used += consumedAmount;
        remaining -= consumedAmount;
        if (trackedQuantity !== null && consumedAmount > 0) {
          trackedQuantity = Math.max(0, beforeQuantity - consumedAmount);
        }
        await sleep(actionDelayMs);
      }
      if (used > 0) {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 使用${itemLabel(tokenId, itemId)}：${used}个${command === "item_openpack" ? `，目标序号${index}` : ""}`,
          type: "success",
        });
      }
      return used;
    };
    const getUniversalAmountForImmediateUpgrades = (
      roleInfo,
      heroId,
      universalQuantity,
    ) => {
      const heroes = getHeroes(roleInfo);
      const items = getItems(roleInfo);
      const currentStar = getHeroStar(heroes, heroId);
      let fragments = getQuantity(items, heroId);
      let amount = 0;
      const limit = Math.min(MAX_USE_PER_REQUEST, universalQuantity);

      for (let star = currentStar; star < 30; star += 1) {
        const cost = Number(starFragmentCosts[star]) || 0;
        if (cost <= 0) break;
        const missing = Math.max(0, cost - fragments);
        if (amount + missing > limit) break;
        amount += missing;
        fragments = fragments + missing - cost;
      }

      return amount;
    };
    const executeHeroStarPlan = async (tokenId, tokenName, plan) => {
      for (const { heroId, upgradeCount, needsSynthesis } of plan) {
        const heroName = HERO_DICT[heroId]?.name || `武将${heroId}`;
        if (needsSynthesis) {
          let synthesized = false;
          for (
            let attempt = 0;
            attempt <= MAX_RATE_LIMIT_RETRIES;
            attempt += 1
          ) {
            try {
              await waitForHeroStarInterval(tokenId);
              await tokenStore.sendMessageWithPromise(
                tokenId,
                "hero_synthetic",
                { itemId: heroId },
                HELPER_COMMAND_TIMEOUT_MS,
              );
              synthesized = true;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${heroName}碎片已合成为武将`,
                type: "success",
              });
              break;
            } catch (error) {
              if (
                !isRateLimitError(error) ||
                attempt >= MAX_RATE_LIMIT_RETRIES
              ) {
                addLog({
                  time: new Date().toLocaleTimeString(),
                  message: `${tokenName} ${heroName}合成失败，跳过该武将升星：${getErrorMessage(error)}`,
                  type: "warning",
                });
                break;
              }
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${heroName}合成触发200400，等待6秒后进行第${attempt + 1}次重试`,
                type: "warning",
              });
              await sleep(RATE_LIMIT_RETRY_DELAY_MS);
            }
          }
          if (!synthesized) continue;
        }
        for (
          let index = 0;
          index < upgradeCount && !shouldStop.value;
          index += 1
        ) {
          for (
            let attempt = 0;
            attempt <= MAX_RATE_LIMIT_RETRIES;
            attempt += 1
          ) {
            try {
              await waitForHeroStarInterval(tokenId);
              await tokenStore.sendMessageWithPromise(
                tokenId,
                "hero_heroupgradestar",
                { heroId },
                HELPER_COMMAND_TIMEOUT_MS,
              );
              break;
            } catch (error) {
              if (
                !isRateLimitError(error) ||
                attempt >= MAX_RATE_LIMIT_RETRIES
              ) {
                throw error;
              }
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${tokenName} ${heroName}升星触发200400，等待6秒后进行第${attempt + 1}次重试`,
                type: "warning",
              });
              await sleep(RATE_LIMIT_RETRY_DELAY_MS);
            }
          }
        }
      }
    };
    const upgradeHeroStars = async (
      tokenId,
      heroId,
      tokenName,
      roleInfo,
    ) => {
      const planItem = getHeroStarUpgradeCount(roleInfo, heroId);
      if (!planItem.needsSynthesis && planItem.upgradeCount <= 0) {
        return { upgraded: 0, roleInfo };
      }

      await executeHeroStarPlan(tokenId, tokenName, [planItem]);
      await sleep(HERO_STAR_ACTION_DELAY_MS);
      const latestRoleInfo = await getRoleInfoWithRetry(tokenId, tokenName);
      const latestStar = getHeroStar(getHeroes(latestRoleInfo), heroId);
      const upgraded = Math.max(0, latestStar - planItem.currentStar);
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${tokenName} ${HERO_DICT[heroId]?.name || heroId}计划升星${planItem.upgradeCount}次，实际${planItem.currentStar}星 → ${latestStar}星`,
        type: upgraded >= planItem.upgradeCount ? "success" : "warning",
      });
      return { upgraded, roleInfo: latestRoleInfo };
    };
    const useUniversalFragments = async ({
      tokenId,
      universalItemId,
      resolveTargetHeroId,
      tokenName,
      initialRoleInfo,
    }) => {
      let roleInfo = initialRoleInfo;
      while (!shouldStop.value) {
        const targetHeroId = resolveTargetHeroId(roleInfo);
        if (getHeroStar(getHeroes(roleInfo), targetHeroId) >= 30) break;

        const universalQuantity = getQuantity(
          getItems(roleInfo),
          universalItemId,
        );
        const amount = getUniversalAmountForImmediateUpgrades(
          roleInfo,
          targetHeroId,
          universalQuantity,
        );
        let usedAmount = 0;
        if (amount > 0) {
          const index =
            universalItemId === UNIVERSAL_RED_ITEM_ID
              ? targetHeroId - 101
              : targetHeroId - 201;
          usedAmount = await useInBatches({
            tokenId,
            itemId: universalItemId,
            quantity: amount,
            index,
            tokenName,
            knownBeforeQuantity: universalQuantity,
          });
          if (usedAmount <= 0 || shouldStop.value) break;
          setQuantity(
            roleInfo,
            universalItemId,
            universalQuantity - usedAmount,
          );
          setQuantity(
            roleInfo,
            targetHeroId,
            getQuantity(getItems(roleInfo), targetHeroId) + usedAmount,
          );
        }

        // 已有专属碎片与本轮转换所得碎片合并规划，一次升完后再查询确认。
        const fragmentUpgrade = await upgradeHeroStars(
          tokenId,
          targetHeroId,
          tokenName,
          roleInfo,
        );
        roleInfo = fragmentUpgrade.roleInfo;
        if (usedAmount > 0 && fragmentUpgrade.upgraded <= 0) {
          throw new Error(
            `${HERO_DICT[targetHeroId]?.name || targetHeroId}使用万能碎片后未能升星`,
          );
        }
        if (fragmentUpgrade.upgraded > 0) continue;

        if (universalQuantity > 0) {
          const heroName = HERO_DICT[targetHeroId]?.name || targetHeroId;
          const currentStar = getHeroStar(getHeroes(roleInfo), targetHeroId);
          const fragmentCount = getQuantity(getItems(roleInfo), targetHeroId);
          const nextCost = Number(starFragmentCosts[currentStar]) || 0;
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${heroName}升星还需${Math.max(0, nextCost - fragmentCount)}个碎片，当前万能碎片${universalQuantity}个，不转换以避免碎片闲置`,
            type: "info",
          });
        }
        break;
      }
      return roleInfo;
    };

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => (tokenStatus.value[id] = "waiting"));

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      const token = tokens.value.find((item) => item.id === tokenId);
      const tokenName = token?.name || tokenId;
      tokenStatus.value[tokenId] = "running";
      try {
        await ensureConnection(tokenId);
        let roleInfo = await getRoleInfoWithRetry(tokenId, tokenName);
        try {
          const config = await (deps.loadWarehouseItemConfig || loadWarehouseItemConfig)(
            (cmd, params) => tokenStore.sendMessageWithPromise(tokenId, cmd, params, HELPER_COMMAND_TIMEOUT_MS),
          );
          itemConfigs.set(tokenId, config);
        } catch (error) {
          addLog({ time: new Date().toLocaleTimeString(), message: `${tokenName} 道具配置读取失败：${error.message}；使用已知道具名称，依赖配置的道具跳过`, type: "warning" });
        }
        const excluded = [...EXCLUDED_ACTIVITY_ITEM_IDS].filter(id => getQuantity(getItems(roleInfo), id) > 0);
        if (excluded.length) addLog({ time: new Date().toLocaleTimeString(),
          message: `${tokenName} 仓库自动打开排除道具（当前持有）：${excluded.map(id => `${itemLabel(tokenId, id)}×${getQuantity(getItems(roleInfo), id)}`).join("、")}`,
          type: "info" });
        const mainLevel = getMainLevel(roleInfo);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 当前主线关卡${mainLevel}，开始使用仓库物品`,
          type: "info",
        });

        const redQuantity = getQuantity(getItems(roleInfo), UNIVERSAL_RED_ITEM_ID);
        if (useUniversalRed && redQuantity > 0) {
          roleInfo = await useUniversalFragments({
            tokenId,
            universalItemId: UNIVERSAL_RED_ITEM_ID,
            resolveTargetHeroId: (latestRoleInfo) =>
              getHeroStar(getHeroes(latestRoleInfo), redPrimaryHeroId) < 30
                ? redPrimaryHeroId
                : redSecondaryHeroId,
            tokenName,
            initialRoleInfo: roleInfo,
          });
        } else if (!useUniversalRed && redQuantity > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 已关闭自动使用万能红碎，跳过${redQuantity}个`,
            type: "info",
          });
        }

        const orangeQuantity = getQuantity(
          getItems(roleInfo),
          UNIVERSAL_ORANGE_ITEM_ID,
        );
        if (useUniversalOrange && orangeQuantity > 0) {
          roleInfo = await useUniversalFragments({
            tokenId,
            universalItemId: UNIVERSAL_ORANGE_ITEM_ID,
            resolveTargetHeroId: () => orangeHeroId,
            tokenName,
            initialRoleInfo: roleInfo,
          });
        } else if (!useUniversalOrange && orangeQuantity > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 已关闭自动使用万能橙碎，跳过${orangeQuantity}个`,
            type: "info",
          });
        }

        if (mainLevel >= 7200) {
          const coinBagQuantity = getQuantity(
            getItems(roleInfo),
            COIN_BAG_ITEM_ID,
          );
          if (coinBagQuantity > 0) {
            await useInBatches({
              tokenId,
              itemId: COIN_BAG_ITEM_ID,
              quantity: coinBagQuantity,
              tokenName,
            });
          }
        } else if (getQuantity(getItems(roleInfo), COIN_BAG_ITEM_ID) > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 主线未达到7200，跳过金币袋使用`,
            type: "warning",
          });
        }

        for (const itemId of OPEN_PACK_ITEM_IDS) {
          if (itemId === COIN_BAG_ITEM_ID || shouldStop.value) continue;
          const quantity = getQuantity(getItems(roleInfo), itemId);
          if (quantity <= 0) continue;
          try {
            await useInBatches({ tokenId, itemId, quantity, tokenName });
          } catch (error) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${itemLabel(tokenId, itemId)}无法直接使用，已跳过：${getErrorMessage(error)}`,
              type: "warning",
            });
          }
          await sleep(ITEM_COOLDOWN_MS);
        }

        roleInfo = await getRoleInfoWithRetry(tokenId, tokenName);
        const latestItems = getItems(roleInfo);
        const activityItemIds = getActivityPackItemIds(latestItems);
        if (activityItemIds.length > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} 检测到活动道具：${activityItemIds.map(id => itemLabel(tokenId, id)).join("、")}`,
            type: "info",
          });
        }
        for (const itemId of activityItemIds) {
          if (shouldStop.value) break;
          const decision = classifyWarehouseActivityItem({
            itemId, config: itemConfigs.get(tokenId), role: getRole(roleInfo),
            now: deps.warehouseNow ? deps.warehouseNow() : (tokenStore.getWebSocketClient?.(tokenId)?.getServerTime?.() ?? Date.now()),
          });
          if (decision.status !== "ready") {
            addLog({ time: new Date().toLocaleTimeString(),
              message: `${tokenName} ${itemLabel(tokenId, itemId)}：${decision.reason}，正常跳过`, type: "info" });
            continue;
          }
          const quantity = getQuantity(latestItems, itemId);
          try {
            await useInBatches({ tokenId, itemId, quantity, tokenName, command: decision.command, index: decision.index });
          } catch (error) {
            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${tokenName} 活动道具${itemLabel(tokenId, itemId)}不支持直接开启或使用失败，已跳过：${getErrorMessage(error)}`,
              type: "warning",
            });
          }
          await sleep(ITEM_COOLDOWN_MS);
        }

        roleInfo = await getRoleInfoWithRetry(tokenId, tokenName);
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 仓库物品使用任务完成，剩余物品已重新查询`,
          type: "success",
        });
        tokenStatus.value[tokenId] = "completed";
      } catch (error) {
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${tokenName} 使用仓库物品失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
      }
    });

    await Promise.all(taskPromises);
    const shouldRunAutoStarBook = !shouldStop.value;
    isRunning.value = false;
    currentRunningTokenId.value = null;
    if (shouldRunAutoStarBook) {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: "仓库物品处理完成，开始调用统一的自动升星图鉴任务",
        type: "info",
      });
      await batchAutoStarBook();
    }
    message.success("仓库物品使用任务结束");
  };

  const batchSmartBoxWeekly = async (taskConfig = {}) => {
    if (selectedTokens.value.length === 0) return;

    const selectedTypes = Array.from(
      new Set(
        (Array.isArray(taskConfig.smartBoxTypes)
          ? taskConfig.smartBoxTypes
          : [2002, 2003, 2004]
        )
          .map(Number)
          .filter((id) => smartBoxDefinitions.some((box) => box.id === id)),
      ),
    );
    const requestedGroupCount = Math.min(
      4,
      Math.max(1, Math.trunc(Number(taskConfig.smartBoxGroupCount) || 1)),
    );
    // 奖励领取后可能只补回少量宝箱，需要多轮补开才能凑出8000分。
    // 同时设置上限，避免奖励接口异常时任务无限循环。
    const maxCyclesPerGroup = 20;
    const configuredSmartBoxDelay = Number(taskConfig.smartBoxActionDelayMs);
    const smartBoxActionDelayMs = Number.isFinite(configuredSmartBoxDelay)
      ? Math.max(0, configuredSmartBoxDelay)
      : Math.max(2000, Number(delayConfig.action) || 0);
    const smartBoxRateLimitDelayMs = 6000;
    const smartBoxMaxRateLimitRetries = 3;
    const waitForSmartBoxAction = () =>
      new Promise((resolve) => setTimeout(resolve, smartBoxActionDelayMs));
    const isSmartBoxRateLimitError = (error) =>
      /200400|操作太快|操作过快/.test(getErrorMessage(error));

    const runSmartBoxOperation = async (
      tokenName,
      operationName,
      operation,
    ) => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await operation();
        } catch (error) {
          if (
            !isSmartBoxRateLimitError(error) ||
            attempt >= smartBoxMaxRateLimitRetries
          ) {
            throw error;
          }
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${tokenName} ${operationName}触发200400，等待6秒后进行第${attempt + 1}次重试`,
            type: "warning",
          });
          await new Promise((resolve) =>
            setTimeout(resolve, smartBoxRateLimitDelayMs),
          );
        }
      }
    };

    const boxWeekClaimStatisticKey = "week:act:cr:cnt:2";
    const getBoxWeekClaimStats = (roleResult, activityResult) => {
      const role =
        roleResult?.role ||
        roleResult?.data?.role ||
        roleResult?.body?.role ||
        roleResult?._raw?.body?.role ||
        roleResult?.rawData?.role ||
        {};
      const claimedRounds = Math.max(
        0,
        Number(role?.statistics?.[boxWeekClaimStatisticKey]) || 0,
      );
      const rawStatisticsTime =
        role?.statisticsTime?.[boxWeekClaimStatisticKey];
      const statisticsTime = Number(rawStatisticsTime);
      const hasStatisticsTime =
        rawStatisticsTime !== undefined &&
        rawStatisticsTime !== null &&
        Number.isFinite(statisticsTime) &&
        statisticsTime > 0;
      const normalizedStatisticsTime =
        statisticsTime > 1e12
          ? Math.floor(statisticsTime / 1000)
          : statisticsTime;
      const activity = activityResult?.activity || activityResult?.data?.activity || activityResult?.body?.activity;
      const boxActivity = activity?.activity?.find((item) => Number(item?.id) === 2);
      // 与客户端 getWeekActRoundInfo 一致，按该账号活动起止时间核对。
      // 缺少活动时间时保留服务端计数，不能凭本机周五时间制造漏领奖励。
      const openTime = Number(boxActivity?.openTime);
      const endTime = Number(boxActivity?.endTime);
      const hasActivityWindow = Number.isFinite(openTime) && openTime > 0 &&
        Number.isFinite(endTime) && endTime >= openTime;
      const isStale =
        claimedRounds > 0 &&
        hasStatisticsTime &&
        hasActivityWindow &&
        (normalizedStatisticsTime < Math.floor(openTime / 1000) ||
          normalizedStatisticsTime > Math.floor(endTime / 1000));

      return {
        claimedRounds: isStale ? 0 : claimedRounds,
        rawClaimedRounds: claimedRounds,
        isStale,
      };
    };

    const getBoxWeekClaimedRounds = (roleResult, activityResult) =>
      getBoxWeekClaimStats(roleResult, activityResult).claimedRounds;

    const getBoxWeekState = (activityResult, claimedRoundsOverride = null) => {
      const activity =
        activityResult?.activity ||
        activityResult?.data?.activity ||
        activityResult?.body?.activity;
      const info = activity?.myTotalInfo?.["2"];
      if (!info) {
        return {
          completedRounds: 0,
          currentProgress: 0,
          pendingGrandRewardCount: 0,
          hasCurrentGrandReward: false,
          totalRounds: 4,
        };
      }

      const complete = info.complete || {};
      const boxActivity = activity.activity?.find(
        (item) => Number(item?.id) === 2,
      );
      const rewardCount = boxActivity?.data?.rewards?.length || 5;
      const finalRewardIndex = rewardCount - 1;
      const finalRewardTarget =
        Number(boxActivity?.data?.rewards?.[finalRewardIndex]?.num) || 8000;
      const completedByFinalReward =
        Number(complete[String(finalRewardIndex)]) || 0;
      const currentRound = Math.max(1, Number(info.rounds) || 1);
      const totalRounds = Math.max(
        1,
        Number(boxActivity?.data?.rounds) || 4,
      );
      const currentProgress = Math.min(
        finalRewardTarget,
        Math.max(0, Number(info.num) || 0),
      );
      const previousRoundCount = Math.min(
        totalRounds,
        Math.max(0, currentRound - 1),
      );
      const earnedRounds = Math.min(
        totalRounds,
        Math.max(
          completedByFinalReward,
          previousRoundCount,
          currentProgress >= finalRewardTarget ? currentRound : 0,
        ),
      );
      const claimedRounds = Math.min(
        totalRounds,
        Math.max(
          0,
          claimedRoundsOverride === null
            ? completedByFinalReward
            : Number(claimedRoundsOverride) || 0,
        ),
      );
      const pendingGrandRewardCount = Math.max(
        0,
        earnedRounds - claimedRounds,
      );
      const hasCurrentGrandReward =
        currentProgress >= finalRewardTarget && pendingGrandRewardCount > 0;

      return {
        completedRounds: claimedRounds,
        earnedRounds,
        currentProgress,
        pendingGrandRewardCount,
        hasCurrentGrandReward,
        totalRounds,
      };
    };

    isRunning.value = true;
    shouldStop.value = false;
    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const fetchRoleInfo = async (tokenId, tokenName, waitBefore = false) => {
      if (waitBefore) await waitForSmartBoxAction();
      return runSmartBoxOperation(tokenName, "查询宝箱库存", () =>
        tokenStore.sendMessageWithPromise(
          tokenId,
          "role_getroleinfo",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        ),
      );
    };

    const fetchBoxActivity = async (
      tokenId,
      tokenName,
      waitBefore = false,
    ) => {
      if (waitBefore) await waitForSmartBoxAction();
      return runSmartBoxOperation(tokenName, "查询宝箱周进度", () =>
        tokenStore.sendMessageWithPromise(
          tokenId,
          "activity_get",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        ),
      );
    };

    const openSmartBoxes = async (
      tokenId,
      token,
      boxes,
      phase,
      initialRoleInfo,
    ) => {
      let openedPoints = 0;
      let latestRoleInfo = initialRoleInfo;

      for (const box of boxes) {
        if (shouldStop.value) break;

        const count = Math.max(0, Math.trunc(Number(box.count) || 0));
        if (count <= 0) continue;

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} ${phase}：${box.name} ${count}个（${count * box.points}分）`,
          type: "info",
        });

        await waitForSmartBoxAction();
        const tailCount = count % box.batchSize;
        const openingStages =
          count > box.batchSize && tailCount > 0
            ? [count - tailCount, tailCount]
            : [count];
        let completedForBox = 0;

        for (const stageCount of openingStages) {
          const openResult = await runInventoryVerifiedGameCommand({
            tokenStore,
            tokenId,
            cmd: "item_openbox",
            itemId: box.id,
            total: stageCount,
            batchSize: box.batchSize,
            timeout: HELPER_COMMAND_TIMEOUT_MS,
            delayMs: smartBoxActionDelayMs,
            retryDelayMs: smartBoxRateLimitDelayMs,
            maxRetries: smartBoxMaxRateLimitRetries,
            createParams: (amount) => ({ itemId: box.id, number: amount }),
            queryInventory: () => fetchRoleInfo(tokenId, token.name, true),
            initialRoleInfo: latestRoleInfo,
            onProgress: (progress) => {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} ${box.name}进度：${completedForBox + progress.completed}/${count}`,
                type: "info",
              });
            },
          });
          latestRoleInfo = openResult.lastRoleInfo;
          completedForBox += stageCount;
        }
        openedPoints += count * box.points;
      }

      return { openedPoints, lastRoleInfo: latestRoleInfo };
    };

    const claimPointsAndMail = async (tokenId, token) => {
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${token.name} 本轮开箱完成，开始领取宝箱积分和邮件附件`,
        type: "info",
      });
      await runSmartBoxOperation(
        token.name,
        "领取宝箱积分",
        () =>
          tokenStore.sendMessageWithPromise(
            tokenId,
            "item_batchclaimboxpointreward",
            {},
            HELPER_COMMAND_TIMEOUT_MS,
          ),
      );
      await waitForSmartBoxAction();
      try {
        await runSmartBoxOperation(token.name, "领取邮件附件", () =>
          claimPreparedMail(tokenId),
        );
      } catch (mailError) {
        if (!isNoClaimableMailError(mailError)) throw mailError;
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 当前没有可领取的邮件附件，继续核对宝箱周进度`,
          type: "info",
        });
      }
      await waitForSmartBoxAction();
    };

    const claimBoxGrandReward = async (tokenId, token, description) => {
      await waitForSmartBoxAction();
      const claimResult = await runSmartBoxOperation(
        token.name,
        "领取宝箱周自选大奖",
        () =>
          tokenStore.sendMessageWithPromise(
            tokenId,
            "activity_claimweekactreward",
            {
              // 原游戏接口使用 Map<number, number>；普通对象会把0编码为字符串键。
              selectRewardsMap: createWeeklyRewardMap(2, taskConfig.rewardChoice ?? batchSettings.weeklyRewardChoices?.box),
              typ: 2,
            },
            HELPER_COMMAND_TIMEOUT_MS,
          ),
      );
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${token.name} ${description}自选大奖领取成功`,
        type: "success",
      });
      await waitForSmartBoxAction();
      try {
        await runSmartBoxOperation(
          token.name,
          "领取宝箱周完成邮件",
          () =>
            claimPreparedMail(tokenId),
        );
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} ${description}完成邮件附件领取成功`,
          type: "success",
        });
      } catch (mailError) {
        if (!isNoClaimableMailError(mailError)) throw mailError;
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} ${description}完成后没有可领取的邮件附件`,
          type: "info",
        });
      }
      await waitForSmartBoxAction();
      await runSmartBoxOperation(
        token.name,
        "领取宝箱周完成后的宝箱积分",
        () => tokenStore.sendMessageWithPromise(
          tokenId,
          "item_batchclaimboxpointreward",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        ),
      );
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${token.name} ${description}完成后宝箱积分领取成功`,
        type: "success",
      });
      return claimResult;
    };

    const claimAndVerifyBoxGrandReward = async (
      tokenId,
      token,
      description,
      previousState,
    ) => {
      const claimedBefore = previousState.completedRounds;
      const claimResult = await claimBoxGrandReward(
        tokenId,
        token,
        description,
      );
      const responseClaimedRounds = getBoxWeekClaimedRounds(claimResult);
      const maxVerificationAttempts = 5;
      let activityResult;
      let boxWeekState = previousState;

      for (let attempt = 1; attempt <= maxVerificationAttempts; attempt += 1) {
        await waitForSmartBoxAction();
        const roleInfo =
          attempt === 1 && responseClaimedRounds > claimedBefore
            ? claimResult
            : await fetchRoleInfo(tokenId, token.name);
        activityResult = await fetchBoxActivity(tokenId, token.name);
        const claimedRounds = getBoxWeekClaimedRounds(roleInfo, activityResult);
        boxWeekState = getBoxWeekState(activityResult, claimedRounds);
        if (boxWeekState.completedRounds > claimedBefore) {
          return { activityResult, boxWeekState };
        }

        if (attempt < maxVerificationAttempts) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 自选大奖已领取，服务器轮次状态尚未同步，等待后进行第${attempt + 1}/${maxVerificationAttempts}次核对`,
            type: "info",
          });
        }
      }

      throw new Error("宝箱周自选大奖请求已返回，但服务器轮次状态持续未更新");
    };

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      const token = tokens.value.find((item) => item.id === tokenId);
      tokenStatus.value[tokenId] = "running";

      try {
        if (activityWeek?.value && activityWeek.value !== "宝箱周") {
          tokenStatus.value[tokenId] = "skipped";
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 当前为${activityWeek.value}，跳过智能宝箱周任务`,
            type: "warning",
          });
          return;
        }

        if (selectedTypes.length === 0) {
          throw new Error("至少选择一种宝箱类型");
        }

        await ensureConnection(tokenId);

        let activityResult = await fetchBoxActivity(tokenId, token.name);
        const initialRoleInfo = await fetchRoleInfo(tokenId, token.name, true);
        const initialClaimStats = getBoxWeekClaimStats(initialRoleInfo, activityResult);
        if (initialClaimStats.isStale) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 检测到上期宝箱周领奖统计${initialClaimStats.rawClaimedRounds}轮，本期按0轮重新计算`,
            type: "info",
          });
        }
        let boxWeekState = getBoxWeekState(
          activityResult,
          initialClaimStats.claimedRounds,
        );
        let recoveredRewardCount = 0;

        while (
          boxWeekState.pendingGrandRewardCount > 0 &&
          recoveredRewardCount < boxWeekState.totalRounds &&
          !shouldStop.value
        ) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 检测到${boxWeekState.pendingGrandRewardCount}轮自选大奖尚未领取，开始补领`,
            type: "info",
          });
          if (boxWeekState.hasCurrentGrandReward) {
            await claimPointsAndMail(tokenId, token);
          }
          const claimedResult = await claimAndVerifyBoxGrandReward(
            tokenId,
            token,
            `历史漏领第${recoveredRewardCount + 1}轮`,
            boxWeekState,
          );
          recoveredRewardCount += 1;
          activityResult = claimedResult.activityResult;
          boxWeekState = claimedResult.boxWeekState;
        }

        const completedRounds = boxWeekState.completedRounds;
        const remainingRounds = Math.max(
          0,
          boxWeekState.totalRounds - completedRounds,
        );
        const groupCount = Math.min(
          Math.max(0, requestedGroupCount - recoveredRewardCount),
          remainingRounds,
        );

        if (groupCount === 0) {
          tokenStatus.value[tokenId] = "completed";
          addLog({
            time: new Date().toLocaleTimeString(),
            message:
              recoveredRewardCount > 0
                ? `${token.name} 已补领${recoveredRewardCount}轮自选大奖，无需继续开箱`
                : `${token.name} 宝箱周已完成${boxWeekState.totalRounds}/${boxWeekState.totalRounds}轮，无需继续执行`,
            type: "success",
          });
          return;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始智能宝箱周任务：${token.name}，本周已领取${completedRounds}/${boxWeekState.totalRounds}轮大奖，本次继续执行${groupCount}轮 ===`,
          type: "info",
        });

        let completedGroups = 0;

        for (let groupIndex = 1; groupIndex <= groupCount; groupIndex += 1) {
          if (shouldStop.value) return;

          if (groupIndex > 1) {
            activityResult = await fetchBoxActivity(
              tokenId,
              token.name,
              true,
            );
            boxWeekState = getBoxWeekState(
              activityResult,
              boxWeekState.completedRounds,
            );
          }

          let currentProgress = boxWeekState.currentProgress;
          let cyclesForCurrentGroup = 0;
          let cachedRoleInfo = null;
          let grandRewardClaimedForGroup = false;

          const claimCurrentGroupGrandReward = async () => {
            const claimedResult = await claimAndVerifyBoxGrandReward(
              tokenId,
              token,
              `宝箱周第${groupIndex}/${groupCount}轮`,
              boxWeekState,
            );
            activityResult = claimedResult.activityResult;
            boxWeekState = claimedResult.boxWeekState;
            currentProgress = boxWeekState.currentProgress;
            completedGroups += 1;
            grandRewardClaimedForGroup = true;
          };

          while (
            currentProgress < 8000 &&
            cyclesForCurrentGroup < maxCyclesPerGroup &&
            !shouldStop.value
          ) {
            cyclesForCurrentGroup += 1;
            const roleInfo =
              cachedRoleInfo ||
              (await fetchRoleInfo(tokenId, token.name, true));
            cachedRoleInfo = null;
            const inventory = getSmartBoxInventory(roleInfo);
            const selectedPoints = getSmartBoxPoints(inventory, selectedTypes);
            const remainingPoints = 8000 - currentProgress;
            const requiredStartPoints = Math.ceil(remainingPoints / 2);

            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 第${groupIndex}/${groupCount}轮当前进度${currentProgress}/8000，选中宝箱积分${selectedPoints}`,
              type: "info",
            });

            if (
              cyclesForCurrentGroup === 1 &&
              selectedPoints < requiredStartPoints
            ) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 第${groupIndex}轮距离8000分还差${remainingPoints}分，启动门槛为${requiredStartPoints}分，当前可用宝箱积分仅${selectedPoints}分，跳过后续任务`,
                type: "warning",
              });
              break;
            }

            const plan = buildSmartBoxRefillPlan(
              inventory,
              selectedTypes,
              remainingPoints,
            );

            if (!plan) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 当前没有可用宝箱，停止任务`,
                type: "warning",
              });
              break;
            }

            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 第${groupIndex}/${groupCount}轮本次开箱${plan.points}分，预计进度${Math.min(8000, currentProgress + plan.points)}/8000`,
              type: "info",
            });
            const openResult = await openSmartBoxes(
              tokenId,
              token,
              plan.boxes,
              "累计开箱",
              roleInfo,
            );
            if (openResult.openedPoints <= 0) break;

            activityResult = await fetchBoxActivity(
              tokenId,
              token.name,
              true,
            );
            boxWeekState = getBoxWeekState(
              activityResult,
              boxWeekState.completedRounds,
            );
            currentProgress = boxWeekState.currentProgress;

            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 第${groupIndex}/${groupCount}轮服务器进度${currentProgress}/8000`,
              type: "info",
            });

            if (boxWeekState.pendingGrandRewardCount > 0) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 检测到本轮已完成且自选大奖待领取，立即领取并结束本轮`,
                type: "info",
              });
              await claimCurrentGroupGrandReward();
              break;
            }

            if (currentProgress >= 8000) break;

            const inventoryAfterOpening = getSmartBoxInventory(
              openResult.lastRoleInfo,
            );
            const pointsAfterOpening = getSmartBoxPoints(
              inventoryAfterOpening,
              selectedTypes,
            );
            const progressBeforeClaim = currentProgress;

            await claimPointsAndMail(tokenId, token);

            activityResult = await fetchBoxActivity(tokenId, token.name);
            boxWeekState = getBoxWeekState(
              activityResult,
              boxWeekState.completedRounds,
            );
            const refreshedProgress = boxWeekState.currentProgress;

            addLog({
              time: new Date().toLocaleTimeString(),
              message: `${token.name} 第${groupIndex}/${groupCount}轮服务器进度${refreshedProgress}/8000`,
              type: "info",
            });
            currentProgress = refreshedProgress;

            if (boxWeekState.pendingGrandRewardCount > 0) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 检测到本轮已完成且自选大奖待领取，立即领取并结束本轮`,
                type: "info",
              });
              await claimCurrentGroupGrandReward();
              break;
            }

            const refreshedRoleInfo = await fetchRoleInfo(
              tokenId,
              token.name,
              true,
            );
            const refreshedInventory =
              getSmartBoxInventory(refreshedRoleInfo);
            const refreshedPoints = getSmartBoxPoints(
              refreshedInventory,
              selectedTypes,
            );
            cachedRoleInfo = refreshedRoleInfo;

            if (currentProgress >= 8000) break;

            if (
              refreshedPoints <= pointsAfterOpening &&
              currentProgress <= progressBeforeClaim
            ) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 领取积分和邮件后宝箱库存及活动进度均未增加，停止任务避免重复执行`,
                type: "warning",
              });
              break;
            }
          }

          if (grandRewardClaimedForGroup) continue;

          if (currentProgress < 8000) {
            if (cyclesForCurrentGroup >= maxCyclesPerGroup) {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 累计开箱达到${maxCyclesPerGroup}轮仍未凑够8000分，停止任务`,
                type: "warning",
              });
            }
            break;
          }

          await claimCurrentGroupGrandReward();
        }

        tokenStatus.value[tokenId] =
          completedGroups > 0 ? "completed" : "skipped";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${token.name} 智能宝箱周任务结束：完成${completedGroups}/${groupCount}组 ===`,
          type: completedGroups === groupCount ? "success" : "warning",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 智能宝箱周任务失败：${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);
    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("智能宝箱周任务结束");
  };

  const batchOpenBoxByPoints = async (isScheduledTask = false) => {
    if (selectedTokens.value.length === 0) return;

    isRunning.value = true;
    shouldStop.value = false;

    const targetPoints = isScheduledTask
      ? batchSettings.targetBoxPoints
      : helperSettings.targetPoints;

    const boxPriority = [
      { id: 2002, name: "青铜宝箱", points: 10, reserve: 0 },
      { id: 2003, name: "黄金宝箱", points: 20, reserve: 0 },
      { id: 2004, name: "铂金宝箱", points: 50, reserve: 0 },
    ];

    selectedTokens.value.forEach((id) => {
      tokenStatus.value[id] = "waiting";
    });

    const taskPromises = selectedTokens.value.map(async (tokenId) => {
      if (shouldStop.value) return;

      tokenStatus.value[tokenId] = "running";
      const token = tokens.value.find((t) => t.id === tokenId);

      try {
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== 开始按积分开箱: ${token.name} ===`,
          type: "info",
        });
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 目标积分: ${targetPoints}`,
          type: "info",
        });

        await ensureConnection(tokenId);

        const roleInfoRes = await tokenStore.sendMessageWithPromise(
          tokenId,
          "role_getroleinfo",
          {},
          5000,
        );
        const role = roleInfoRes?.role || roleInfoRes?.data?.role || {};
        const items = role.items || {};

        const boxInventory = {};
        let totalAvailablePoints = 0;

        for (const box of boxPriority) {
          const count = items[box.id]?.quantity || 0;
          boxInventory[box.id] = count;
          totalAvailablePoints += count * box.points;
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 可用于积分开箱的库存: 青铜=${boxInventory[2002]}, 黄金=${boxInventory[2003]}, 铂金=${boxInventory[2004]}（木质宝箱不使用）`,
          type: "info",
        });
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 可获得总积分: ${totalAvailablePoints}`,
          type: "info",
        });

        if (totalAvailablePoints < targetPoints) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 积分不足! 需要 ${targetPoints}, 可获得 ${totalAvailablePoints}`,
            type: "error",
          });
          tokenStatus.value[tokenId] = "failed";
          return;
        }

        const boxToOpen = {};
        let remainingPoints = targetPoints;

        if (remainingPoints > 0) {
          const bronzeAvailable = Math.floor(boxInventory[2002] / 10) * 10;
          const goldAvailable = Math.floor(boxInventory[2003] / 10) * 10;
          const platinumAvailable = Math.floor(boxInventory[2004] / 10) * 10;

          let bestResult = null;
          let minWaste = Infinity;

          for (let bronze = 0; bronze <= bronzeAvailable; bronze += 10) {
            const bronzePoints = bronze * 10;
            if (bronzePoints > remainingPoints) break;
            
            for (let gold = 0; gold <= goldAvailable; gold += 10) {
              const goldPoints = gold * 20;
              if (bronzePoints + goldPoints > remainingPoints) break;
              
              const afterBronzeGold = remainingPoints - bronzePoints - goldPoints;
              
              for (let platinum = 0; platinum <= platinumAvailable; platinum += 10) {
                const platinumPoints = platinum * 50;
                if (platinumPoints > afterBronzeGold) break;

                const totalPoints = bronzePoints + goldPoints + platinumPoints;
                const waste = totalPoints - targetPoints;

                if (waste >= 0 && waste < minWaste) {
                  minWaste = waste;
                  bestResult = { bronze, gold, platinum, totalPoints };
                  if (waste === 0) break;
                }
              }
              if (minWaste === 0) break;
            }
            if (minWaste === 0) break;
          }

          if (bestResult) {
            if (bestResult.bronze > 0) {
              boxToOpen[2002] = bestResult.bronze;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 计划开 青铜宝箱: ${bestResult.bronze} 个 (积分: ${bestResult.bronze * 10})`,
                type: "info",
              });
            }
            if (bestResult.gold > 0) {
              boxToOpen[2003] = bestResult.gold;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 计划开 黄金宝箱: ${bestResult.gold} 个 (积分: ${bestResult.gold * 20})`,
                type: "info",
              });
            }
            if (bestResult.platinum > 0) {
              boxToOpen[2004] = bestResult.platinum;
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} 计划开 铂金宝箱: ${bestResult.platinum} 个 (积分: ${bestResult.platinum * 50})`,
                type: "info",
              });
            }
            remainingPoints = 0;
          }
        }

        if (remainingPoints > 0) {
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 无法在不使用木质宝箱的前提下凑够 ${targetPoints} 积分，已停止`,
            type: "error",
          });
          tokenStatus.value[tokenId] = "failed";
          return;
        }

        for (const box of boxPriority) {
          if (shouldStop.value) break;

          const count = boxToOpen[box.id] || 0;
          if (count <= 0) continue;

          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 开始开 ${box.name}: ${count} 个`,
            type: "info",
          });

          await runInventoryVerifiedGameCommand({
            tokenStore,
            tokenId,
            cmd: "item_openbox",
            itemId: box.id,
            total: count,
            timeout: HELPER_COMMAND_TIMEOUT_MS,
            delayMs: delayConfig.action,
            createParams: (amount) => ({ itemId: box.id, number: amount }),
            queryInventory: () => tokenStore.sendGetRoleInfo(tokenId),
            onProgress: (progress) => {
              addLog({
                time: new Date().toLocaleTimeString(),
                message: `${token.name} ${box.name} 开箱进度: ${progress.completed}/${count}`,
                type: "info",
              });
            },
          });
        }

        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 按积分开箱完成，开始领取宝箱积分和邮件附件`,
          type: "info",
        });
        await tokenStore.sendMessageWithPromise(
          tokenId,
          "item_batchclaimboxpointreward",
          {},
          HELPER_COMMAND_TIMEOUT_MS,
        );
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 宝箱积分领取成功`,
          type: "success",
        });
        await new Promise((resolve) =>
          setTimeout(resolve, delayConfig.action),
        );
        try {
          await claimPreparedMail(tokenId);
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 邮件附件领取成功`,
            type: "success",
          });
        } catch (mailError) {
          if (!isNoClaimableMailError(mailError)) throw mailError;
          addLog({
            time: new Date().toLocaleTimeString(),
            message: `${token.name} 当前没有可领取的邮件附件`,
            type: "info",
          });
        }

        await tokenStore.sendMessage(tokenId, "role_getroleinfo");
        tokenStatus.value[tokenId] = "completed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `=== ${token.name} 按积分开箱完成 ===`,
          type: "success",
        });
      } catch (error) {
        console.error(error);
        tokenStatus.value[tokenId] = "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `按积分开箱失败: ${getErrorMessage(error)}`,
          type: "error",
        });
      } finally {
        tokenStore.closeWebSocketConnection(tokenId);
        releaseConnectionSlot();
        addLog({
          time: new Date().toLocaleTimeString(),
          message: `${token.name} 连接已关闭  (队列: ${connectionQueue.active}/${batchSettings.maxActive})`,
          type: "info",
        });
      }
    });

    await Promise.all(taskPromises);

    isRunning.value = false;
    currentRunningTokenId.value = null;
    message.success("按积分开箱结束");
  };

  return {
    batchClaimMailAttachments,
    batchClaimWeeklyActivityBenefit,
    ...createPetTasks(deps),
    batchUpgradeShoeToy,
    batchClaimAchievementRewards,
    batchMaxWarriorLegionTech,
    batchUpgradeCrystal,
    batchUpgradeEquipment,
    batchReplaceBestFishArtifact,
    batchOpenBox,
    batchOpenBoxByPoints,
    batchClaimBoxPointReward,
    batchSmartBoxWeekly,
    batchSmartRecruitWeekly,
    batchSmartBlackMarketWeekly,
    batchUseWarehouseItems,
    batchFish,
    batchRecruit,
    batchAutoStarBook,
    batchAwakenHeroSkills,
    batchHeroLevelUpgrade,
    batchUpgradeLordTo6000,
    batchAdjustEarlyMainLevelFormation,
    batchAdjustMainLevelFormation,
    batchAdjustBeginnerFormation,
    batchAdjustDiaochanBossFormation,
    batchEmptyFormation,
    batchBookUpgrade,
    batchClaimStarRewards,
    batchClaimPeachTasks,
    batchChallengeGroupGenie,
    batchChallengeThreeKingdomsGenie,
    batchGenieSweep,
    batchAltGenieSweep,
  };
}
