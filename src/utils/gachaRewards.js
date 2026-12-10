// 官方 GachaAccumRewardConf；ResidentGachaRewardDialog._canClaimStageReward。
export const GACHA_REWARD_STAGES = [
  {
    "id": 1,
    "num": 10
  },
  {
    "id": 2,
    "num": 20
  },
  {
    "id": 3,
    "num": 30
  },
  {
    "id": 4,
    "num": 40
  },
  {
    "id": 5,
    "num": 50
  },
  {
    "id": 6,
    "num": 60
  },
  {
    "id": 7,
    "num": 70
  },
  {
    "id": 8,
    "num": 80
  },
  {
    "id": 9,
    "num": 90
  },
  {
    "id": 10,
    "num": 100
  }
];

export const gachaBody = result => result?._raw?.body ?? result?.body ?? result;

export function getClaimableGachaStages(state) {
  const count = state?.stageGachaCnt;
  if (!Number.isSafeInteger(count) || count < 0 || (state?.claimedStageIdMap != null && (typeof state.claimedStageIdMap !== "object" || Array.isArray(state.claimedStageIdMap)))) {
    throw new Error("未获取到完整扭蛋次数和领取状态");
  }
  return GACHA_REWARD_STAGES.filter(stage => count >= stage.num && !state.claimedStageIdMap?.[stage.id]);
}

/**
 * 领取本轮扭蛋已达标的累计奖励。
 * 逐个阶段领取，并用响应里的增量领取标记确认成功。
 */
export async function claimGachaRewards({ send, log = () => {}, shouldStop = () => false, wait }) {
  const sleep = wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const info = gachaBody(await send("gacha_getinfo", {}));
  const stages = getClaimableGachaStages(info?.roleGacha);
  const state = { ...info.roleGacha, claimedStageIdMap: { ...info.roleGacha.claimedStageIdMap } };
  if (!stages.length) log(`本轮扭蛋${state.stageGachaCnt}次，没有可领取的累计奖励`);
  let failures = 0;
  for (const { id: stageId, num } of stages) {
    if (shouldStop()) break;
    if (!getClaimableGachaStages(state).some((s) => s.id === stageId)) continue;
    try {
      const response = gachaBody(await send("gacha_claimstagereward", { stageId }));
      if (response?.roleGacha?.claimedStageIdMap?.[stageId] !== true) throw new Error("响应未确认领取成功");
      Object.assign(state, response.roleGacha, { claimedStageIdMap: { ...state.claimedStageIdMap, ...response.roleGacha.claimedStageIdMap } });
      log(`扭蛋阶段${stageId}（${num}次）奖励领取成功`, "success");
    } catch (error) {
      failures++;
      log(`扭蛋阶段${stageId}未领取：${error.message}`, "warning");
    }
    await sleep(500);
  }
  return { claimed: stages.length - failures, failures };
}
