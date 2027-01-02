import { mapEntries, mapGet } from "../rechargeActivity.js";
import { classifyWarehouseActivityItem } from "../warehouseActivityItems.js";
import { ORDER, heroName } from "./rules.js";

const RED = 3201,
  ORANGE = 3302,
  DIAOCHAN = 210;
// 同为礼包类型的世界喇叭、恢复药和高级宠物蛋另有用途，不能按类型全开。
const GIFT_PACKS = new Set([
  3002, 3005, 3006, 3007, 3008, 3009, 3010, 3011, 3012, 3020, 3021, 3501, 3502,
  3503, 3504, 3507, 3508, 20004, 20021, 20022, 35011, 36001, 37005, 38001,
  39501, 41010,
]);

export function quantity(role, id) {
  if (!role?.items || typeof role.items !== "object")
    throw new Error("仓库库存不完整");
  const item = mapGet(role.items, Number(id));
  if (item === undefined) return 0;
  const value = item?.quantity ?? item?.count ?? item;
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`仓库物品${id}数量异常`);
  return value;
}

function packReason(itemId, role, config, now) {
  const item = mapGet(config.ItemConf, itemId);
  if (mapGet(config.HeroConf, itemId)?.heroFragmentId === itemId)
    return "留给武将合成与升星";
  if ([37011, 37012, 37013].includes(itemId)) return "留给宠物合成";
  if ([1003, 1014, 1016].includes(itemId)) return "留给进阶、科技或水晶升级";
  if (!item) return "未识别道具";
  if (
    itemId === 3001 &&
    item.type === 5 &&
    item.params?.[0] === 0 &&
    item.params[1] > 0
  )
    return null;
  const activityItem =
    (itemId >= 5000 && itemId < 10000) || item.changePackTime > 0;
  if ([5054, 5095, 6001, 9003, 9005].includes(itemId))
    return "保留活动专用物品";
  if (item.type === 5 && [2, 4].includes(item.params?.[0]))
    return "自选礼包需手动选择";
  if (!activityItem && (!GIFT_PACKS.has(itemId) || item.type !== 5))
    return "保留非直接使用的道具";
  if (item.params?.[0] !== 1 || !mapGet(config.PackConf, item.params[1]))
    return "未确认直接开包配置";
  if (!activityItem) return null;
  if (!Number.isFinite(now) || now <= 0 || !config.ActFestivalConf)
    return "活动时间或配置无法确认";
  const decision = classifyWarehouseActivityItem({ itemId, role, config, now });
  return decision.status === "ready" ? null : decision.reason;
}

function heroRules(config, id) {
  const hero = mapGet(config.HeroConf, id);
  const costs = mapGet(config.HeroStarSpend, hero?.color)?.starSpend;
  if (
    hero?.heroFragmentId !== id ||
    (hero.id != null && hero.id !== id) ||
    !Number.isSafeInteger(hero.heroFragmentNumber) ||
    hero.heroFragmentNumber < 1 ||
    !Array.isArray(costs) ||
    !costs.length ||
    hero.star !== costs.length ||
    costs.some((cost) => !Number.isSafeInteger(cost) || cost < 1)
  )
    throw new Error(`${heroName(id)}合成或升星配置不完整`);
  return { cost: hero.heroFragmentNumber, costs };
}

function starOf(role, id) {
  const hero = mapGet(role?.heroes, id);
  if (hero === undefined) return null;
  if (!hero || typeof hero !== "object")
    throw new Error(`${heroName(id)}武将数据异常`);
  const star = hero.star ?? 0;
  if (
    !Number.isSafeInteger(star) ||
    star < 0 ||
    (hero.heroId != null && hero.heroId !== id)
  )
    throw new Error(`${heroName(id)}星级数据异常`);
  return star;
}

export function inspectResources(role, config, now = NaN) {
  if (!role?.heroes || typeof role.heroes !== "object" || !config?.ItemConf)
    throw new Error("武将或仓库配置不完整");
  const red = quantity(role, RED),
    orange = quantity(role, ORANGE);
  const packs = [],
    skipped = [];
  for (const [key] of mapEntries(role.items)) {
    const itemId = Number(key);
    if (
      !Number.isSafeInteger(itemId) ||
      itemId <= 0 ||
      itemId === RED ||
      itemId === ORANGE
    )
      continue;
    const count = quantity(role, itemId);
    if (!count) continue;
    const reason = packReason(itemId, role, config, now);
    const entry = { itemId, quantity: count };
    if (reason) skipped.push({ ...entry, reason });
    else packs.push(entry);
  }
  let missing = 0;
  for (const id of ORDER) {
    const { cost, costs } = heroRules(config, id);
    const star = starOf(role, id);
    if (star !== null) {
      if (star > costs.length) throw new Error(`${heroName(id)}星级不匹配`);
      continue;
    }
    const need = Math.max(0, cost - quantity(role, id));
    if (need && red) pickFragment(config, RED, id);
    missing += need;
  }
  return { missing, red, orange, packs, skipped };
}

function packLimit(config) {
  const limit = config.ConstantConf?.openPackNumUplimit;
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error("缺少单次开包数量上限");
  return limit;
}

function pickFragment(config, itemId, id) {
  const item = mapGet(config.ItemConf, itemId);
  const rewards = mapGet(
    config.PackConf,
    item?.params?.[1],
  )?.diamondPackRewardWeight;
  const match = (reward) => reward?.type === 3 && reward.itemId === id;
  const index = Array.isArray(rewards) ? rewards.findIndex(match) : -1;
  if (
    item?.type !== 5 ||
    item.params?.[0] !== 2 ||
    index < 0 ||
    rewards[index].value !== 1 ||
    rewards.filter(match).length !== 1
  )
    throw new Error(`无法确认${heroName(id)}的万能碎片奖励`);
  return index;
}

async function topUp(ctx, id, cost, universal) {
  let need = cost - quantity(ctx.role, id);
  if (need <= 0) return true;
  if (!universal || quantity(ctx.role, universal) < need) return false;
  const index = pickFragment(ctx.config, universal, id);
  while (need > 0) {
    const number = Math.min(need, packLimit(ctx.config));
    await ctx.write(
      "item_openpack",
      { itemId: universal, number, index },
      (after, before) =>
        quantity(before, universal) - quantity(after, universal) === number &&
        quantity(after, id) - quantity(before, id) === number &&
        starOf(after, id) === starOf(before, id),
    );
    ctx.log(
      `使用${number}片万能${universal === RED ? "红" : "橙"}碎兑换${heroName(id)}碎片`,
    );
    need = cost - quantity(ctx.role, id);
  }
  return true;
}

async function recruit(ctx, id, universal) {
  if (starOf(ctx.role, id) !== null) return true;
  const { cost } = heroRules(ctx.config, id);
  if (!(await topUp(ctx, id, cost, universal))) return false;
  await ctx.write(
    "hero_synthetic",
    { itemId: id },
    (after, before) =>
      starOf(after, id) !== null &&
      quantity(before, id) - quantity(after, id) === cost,
  );
  ctx.log(`已合成${heroName(id)}`);
  return true;
}

export async function openAndRecruit(ctx) {
  const seen = new Set();
  while (true) {
    const { packs, missing, red } = inspectResources(
      ctx.role,
      ctx.config,
      ctx.now(),
    );
    if (!packs.length) {
      if (red < missing) {
        ctx.partial(
          `凑齐五将还缺${missing - red}片万能红碎，保留原阵容和现有碎片`,
        );
        return false;
      }
      break;
    }
    const state = JSON.stringify(packs);
    if (seen.has(state)) throw new Error("仓库礼包循环出现，停止开包");
    seen.add(state);
    const { itemId, quantity: count } = packs[0];
    const number = Math.min(count, packLimit(ctx.config));
    await ctx.write(
      "item_openpack",
      { itemId, number, index: 0 },
      (after, before) =>
        quantity(before, itemId) - quantity(after, itemId) === number,
      () => {
        const reason = packReason(itemId, ctx.role, ctx.config, ctx.now());
        if (reason) throw new Error(`开包前物品${itemId}状态变化，${reason}`);
      },
    );
    ctx.log(`仓库礼包${itemId}已开${number}个`);
  }
  for (const id of ORDER) {
    if (!(await recruit(ctx, id, RED))) throw new Error("合成期间碎片余额变化");
  }
  return true;
}

async function promoteHero(ctx, id, universal) {
  const { costs } = heroRules(ctx.config, id);
  let star = starOf(ctx.role, id);
  if (star === null || star > costs.length)
    throw new Error(`${heroName(id)}星级不匹配`);
  while (star < costs.length) {
    const cost = costs[star];
    if (!(await topUp(ctx, id, cost, universal))) return false;
    await ctx.write(
      "hero_heroupgradestar",
      { heroId: id },
      (after, before) =>
        starOf(after, id) === star + 1 &&
        quantity(before, id) - quantity(after, id) === cost,
    );
    star += 1;
    ctx.log(`${heroName(id)}已升至${star}星`);
  }
  return true;
}

export async function promote(ctx) {
  let red = RED;
  for (const id of ORDER) {
    const full = await promoteHero(ctx, id, red);
    if (!full && red) {
      ctx.partial(`${heroName(id)}碎片不足，后续武将仅使用专属碎片`);
      red = null;
    }
  }
  if (
    !(await recruit(ctx, DIAOCHAN, ORANGE)) ||
    !(await promoteHero(ctx, DIAOCHAN, ORANGE))
  )
    ctx.partial("貂蝉碎片不足，保留剩余万能橙碎");
}

export async function promoteRemaining(ctx) {
  for (const [key] of mapEntries(ctx.config.HeroConf)) {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0 || !quantity(ctx.role, id))
      continue;
    if (await recruit(ctx, id, null)) await promoteHero(ctx, id, null);
  }
}
