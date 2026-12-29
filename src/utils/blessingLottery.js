import { mapGet } from './rechargeActivity.js';

const DAY = 86400000;
const dayStart = (time) => Math.floor((time + 8 * 3600000) / DAY) * DAY - 8 * 3600000;

export function getBlessingLotteryItemId(config, actId) {
  const activity = mapGet(config.ActFestivalConf, actId);
  if (!activity || Number(activity.actType) !== 35 || !Number.isSafeInteger(activity.itemId) || activity.itemId <= 0) throw new Error('未取得当前赐福抽奖道具配置');
  return activity.itemId;
}

/** 通行证进度道具：客户端用它在 ActFestivalConf 的 itemId 库存比对档位 exp。 */
export function getBlessingPassItemId(config, actId) {
  const activity = mapGet(config.ActFestivalConf, actId);
  if (!activity || !Number.isSafeInteger(activity.itemId) || activity.itemId <= 0) throw new Error('未取得当前赐福通行证进度道具配置');
  return activity.itemId;
}

/** 活动最后一个开放日（北京时间），按抽奖主活动的结束时间判定；商店延期不延长抽奖窗口。 */
export function isBlessingLastDay(config, actId, now = Date.now()) {
  const end = Number(mapGet(config.ActFestivalConf, actId)?.end);
  if (!Number.isFinite(end) || end <= 0) throw new Error('未取得当前赐福抽奖活动结束时间');
  return dayStart(now) === dayStart(end * 1000 - 1);
}

export function getBlessingStock(role, itemId) {
  if (!role?.items) throw new Error('未取得当前账号道具库存');
  const item = mapGet(role.items, itemId);
  const stock = Number(item?.quantity ?? item?.count ?? item ?? 0);
  if (!Number.isSafeInteger(stock) || stock < 0) throw new Error('活动道具库存异常');
  return stock;
}

export function getBlessingDrawTimes(role, itemId, remaining) {
  const stock = getBlessingStock(role, itemId);
  if (remaining <= 0 || stock === 0) return 0;
  return stock >= 10 && remaining >= 10 ? 10 : 1;
}
