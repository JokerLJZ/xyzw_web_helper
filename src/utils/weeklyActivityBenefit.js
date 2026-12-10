// 领取当前周活动商店的免费福利。
// 招募周使用“限时商店”(activityId=6)，宝箱周使用活动商店(activityId=7)；
// 黑市周从实际开放的“金砖商店”查找免费商品“金砖回馈”。
import { getErrorMessage } from "@/utils/helperTaskRunner";

export const WEEK_ACTIVITY_INFO_IDS = {
  招募周: 1,
  宝箱周: 2,
  黑市周: 11,
};
export const WEEK_ACTIVITY_FREE_SHOPS = {
  招募周: { activityId: 6, goodsIndex: 0, shopName: "限时商店" },
  宝箱周: { activityId: 7, goodsIndex: 0, shopName: "活动商店" },
  黑市周: { activityId: 9, goodsIndex: 0, shopName: "金砖商店" },
};
const RATE_LIMIT_RETRY_DELAY_MS = 6000;
const MAX_RATE_LIMIT_RETRIES = 3;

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
const isRateLimitError = (error) =>
  /200400|操作太快|操作过快/.test(getErrorMessage(error));
const isConnectionError = (error) =>
  /timeout|超时|连接|disconnected|websocket/i.test(getErrorMessage(error));

/**
 * 领取当前周活动商店的免费福利。
 *
 * 返回 { status, message }：completed 表示已领取或本就无需领取，
 * failed 表示领取失败（调用方按需记录错误）。
 */
export async function claimWeeklyActivityBenefit({
  send,
  weekName,
  name = "",
  log = () => {},
  stopped = () => false,
  wait,
}) {
  const sleep = wait || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const runWithRateLimitRetry = async (operationName, operation) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (!isRateLimitError(error) || attempt >= MAX_RATE_LIMIT_RETRIES) {
          throw error;
        }
        log(`${name} ${operationName}触发200400，等待6秒后进行第${attempt + 1}次重试`, "warning");
        await sleep(RATE_LIMIT_RETRY_DELAY_MS);
      }
    }
  };

  const weeklyInfoId = WEEK_ACTIVITY_INFO_IDS[weekName];
  let freeShop = WEEK_ACTIVITY_FREE_SHOPS[weekName];
  const activityResult = await runWithRateLimitRetry(
    "查询周活动状态",
    () => send("activity_get", {}),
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
      log(`${name} 金砖商店金砖回馈已领取，跳过`, "info");
      return { status: "completed", message: "金砖回馈已领取" };
    }
    freeShop = { ...freeShop, shopName: "金砖商店金砖回馈" };
  }
  const weeklyInfo =
    weeklyInfoId == null
      ? null
      : activity?.myTotalInfo?.[weeklyInfoId] ??
        activity?.myTotalInfo?.[String(weeklyInfoId)];

  if (!weekName || (!weeklyInfo && !Array.isArray(shops)) || !freeShop) {
    log(`${name} 当前未检测到开放中的周活动福利，跳过领取`, "info");
    return { status: "completed", message: "当前未检测到开放中的周活动福利" };
  }

  log(`=== ${name} 开始领取${weekName}${freeShop.shopName}免费福利（活动${freeShop.activityId}/商品${freeShop.goodsIndex}） ===`, "info");
  try {
    const claimResult = await runWithRateLimitRetry(
      `领取${weekName}活动福利`,
      () =>
        send("activity_buystoregoods", {
          activityId: freeShop.activityId,
          goodsIndex: freeShop.goodsIndex,
          buyNum: 1,
        }),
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
    log(`${name} ${weekName}${freeShop.shopName}福利领取成功${rewardText ? `：${rewardText}` : ""}`, "success");
    return { status: "completed", message: `${weekName}${freeShop.shopName}福利领取成功` };
  } catch (claimError) {
    if (
      isRateLimitError(claimError) ||
      isConnectionError(claimError) ||
      !/已领取|已购买|购买次数|购买上限|不可购买|未开放/.test(getErrorMessage(claimError))
    ) {
      throw claimError;
    }
    // 免费商品只能领取一次。已领取、商店未开放或商品不可购买均按正常跳过处理。
    log(`${name} ${weekName}${freeShop.shopName}福利已领取或当前不可领取，跳过：${getErrorMessage(claimError)}`, "info");
    return { status: "completed", message: "福利已领取或当前不可领取" };
  }
}
