import {
  LEGION_TECH_NAME,
  LEGION_TECH_TYPE_MAP,
  LEGION_TECH_TYPE_NAME,
} from "../HeroList.js";
import { mapGet } from "../rechargeActivity.js";
import { quantity } from "./resources.js";
import { ORDER, heroName } from "./rules.js";

const ATTACK = { type: 1, lockFrom: 1, name: "攻击" };
const REDUCTION = { type: 6, lockFrom: 41, name: "减伤" };
const MAX_LEVEL = 60;
const targetFor = (id) => (id === 107 ? ATTACK : REDUCTION);
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const getHero = (role, heroId) => mapGet(role?.heroes, heroId);

function inWindow(row, now) {
  return (
    Number.isFinite(now) &&
    Number.isSafeInteger(row?.openTime) &&
    Number.isSafeInteger(row?.endTime) &&
    row.openTime > 0 &&
    row.openTime <= now &&
    now < row.endTime
  );
}

// ActivityTimeModule 使用 EMActivityType。12 是金砖达标，1、2 是招募和宝箱。
async function marketWindow(ctx) {
  if (ctx.stop()) return null;
  let rows;
  try {
    rows = (await ctx.read("activity_get", {}))?.activity?.activity;
  } catch (error) {
    if (ctx.stop() || error?.connectionLost) throw error;
    return null;
  }
  if (!Array.isArray(rows)) return null;
  const now = ctx.now();
  const current = rows.filter(
    (row) => [1, 2, 12].includes(row?.type) && inWindow(row, now),
  );
  return current.length === 1 && current[0].type === 12 ? current[0] : null;
}

export async function blackMarketOpen(ctx) {
  return Boolean(await marketWindow(ctx));
}

export function estimateLockCost(role, config, heroId) {
  const hero = getHero(role, heroId);
  if (!hero || !(hero.level >= config.ConstantConf?.trumpUnlock)) return null;
  const level =
    hero.trumpId === undefined || hero.trumpId === 0
      ? 1
      : config.TrumpConf?.[hero.trumpId]?.trumpLevel;
  if (!positive(level) || level > MAX_LEVEL) return null;
  let cost = 0;
  for (
    let i = Math.max(level, targetFor(heroId).lockFrom);
    i < MAX_LEVEL;
    i++
  ) {
    const price = config.TrumpCostConf?.[i]?.lockCost;
    if (!positive(price)) return null;
    cost += price;
  }
  return cost;
}

function isTarget(row, target) {
  if (row?.trumpType !== target.type) return false;
  const has = (type) =>
    row.trumpAttr?.some((attr) => attr.type === type && attr.value > 0);
  return target === ATTACK
    ? has(1) && (row.trumpLevel < 18 || has(5))
    : has(56);
}

async function trainCrystal(ctx, heroId, budget, guard) {
  const { config, options } = ctx;
  const target = targetFor(heroId);
  const name = heroName(heroId);
  const crystal = (id) => config.TrumpConf?.[id];
  const active = (role) => crystal(getHero(role, heroId)?.trumpId);
  const unlock = config.ConstantConf?.trumpUnlock;
  if (
    !positive(unlock) ||
    config.TrumpTypeConf?.[target.type]?.maxLevel !== MAX_LEVEL
  )
    return "水晶配置不完整";
  const initial = getHero(ctx.role, heroId);
  if (!(initial?.level >= unlock)) return `水晶需要武将达到 ${unlock} 级`;

  if (initial.trumpId === undefined || initial.trumpId === 0) {
    await ctx.write(
      "trump_upgrade",
      { heroId, isLocked: false, isTrans: false },
      (after) => active(after)?.trumpLevel === 1,
      guard,
    );
  }
  let rolls = 0;
  while (!ctx.stop()) {
    const hero = getHero(ctx.role, heroId);
    const current = active(ctx.role);
    const level = current?.trumpLevel;
    if (!positive(level) || level > MAX_LEVEL || !positive(current.trumpType))
      return "无法确认水晶等级或种类";
    if (
      current.trumpType === target.type &&
      level >= target.lockFrom &&
      !isTarget(current, target)
    )
      return "当前水晶属性与配置不符，保留现有水晶";
    const isLocked = isTarget(current, target) && level >= target.lockFrom;
    if (level === MAX_LEVEL && isLocked) {
      ctx.log(
        `${name}已达 ${level} 级${target.name}水晶，本次转换 ${rolls} 次`,
      );
      return;
    }
    const isTrans = level >= target.lockFrom && !isLocked;
    const pending = crystal(hero.transTrumpId);
    // 转换生成候选，只有点保存才会替换当前水晶。中断后优先保存已命中的候选。
    if (isTrans && pending?.trumpLevel === level && isTarget(pending, target)) {
      await ctx.write(
        "trump_transsave",
        { heroId },
        (after) => getHero(after, heroId)?.trumpId === hero.transTrumpId,
        guard,
      );
      continue;
    }
    if (isTrans && rolls >= options.transformLimit)
      return `${level} 级水晶已达转换上限 ${rolls} 次`;

    const row = config.TrumpCostConf?.[level];
    const gold = isTrans ? row?.transCoinCost : row?.upCoinCost;
    const itemId = isTrans ? row?.transItemId : row?.upItemId;
    const stones = isTrans ? row?.transItemCost : row?.upItemCost;
    const diamonds = isLocked ? row?.lockCost : 0;
    if (
      itemId !== 1016 ||
      !positive(gold) ||
      !positive(stones) ||
      (isLocked && !positive(diamonds))
    )
      return `${level} 级水晶消耗配置异常`;
    if (
      !(budget.left >= diamonds) ||
      (isLocked && !(ctx.role.diamond >= diamonds))
    )
      return `${level} 级锁定需要 ${diamonds} 金砖，金砖或剩余预算不足`;
    if (!(ctx.role.gold >= gold) || !(quantity(ctx.role, itemId) >= stones))
      return `${level} 级水晶需要金币 ${gold}、晶石 ${stones}，资源不足`;

    await ctx.write(
      "trump_upgrade",
      { heroId, isLocked, isTrans },
      (after, before) => {
        if (quantity(before, itemId) - quantity(after, itemId) !== stones)
          return false;
        const next = active(after);
        if (isTrans) {
          const candidate = crystal(getHero(after, heroId)?.transTrumpId);
          return (
            getHero(after, heroId)?.trumpId === hero.trumpId &&
            candidate?.trumpLevel === level
          );
        }
        return (
          next?.trumpLevel === level + 1 &&
          (!isLocked ||
            (isTarget(next, target) &&
              before.diamond - after.diamond === diamonds))
        );
      },
      guard,
    );
    if (isTrans) rolls++;
    budget.left -= diamonds;
    if (isTrans || level % 10 === 9)
      ctx.log(
        `${name}水晶${isTrans ? "第" + rolls + "次转换" : "升至" + (level + 1) + "级"}，剩余锁定预算 ${budget.left} 金砖`,
      );
  }
}

export async function upgradeCrystals(ctx) {
  const { diamondBudget, transformLimit } = ctx.options;
  if (
    ![diamondBudget, transformLimit].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    throw new Error("水晶预算或转换次数无效");
  const budget = { left: diamondBudget };
  for (const heroId of ORDER) {
    if (ctx.stop()) return;
    const current = ctx.config.TrumpConf?.[getHero(ctx.role, heroId)?.trumpId];
    if (
      current?.trumpLevel === MAX_LEVEL &&
      isTarget(current, targetFor(heroId))
    )
      continue;
    const window = await marketWindow(ctx);
    if (!window) return ctx.log("非黑市周或无法确认金砖达标时段，跳过水晶");
    const closed = new Error("黑市周已结束或服务器时间不可用，停止水晶操作");
    const guard = () => {
      if (!inWindow(window, ctx.now())) throw closed;
    };
    try {
      const reason = await trainCrystal(ctx, heroId, budget, guard);
      if (reason) return ctx.partial(`${heroName(heroId)}${reason}`);
    } catch (error) {
      if (error !== closed) throw error;
      return ctx.log(closed.message);
    }
  }
}

function affordableLevel(role, researchId, level, max, prices) {
  let gold = role.gold;
  let coins = quantity(role, 1014);
  while (level < max) {
    const cost = prices.get(`${researchId}:${level + 1}`);
    if (!positive(cost?.researchCoinCost) || !positive(cost?.researchCost))
      return null;
    if (!(gold >= cost.researchCoinCost && coins >= cost.researchCost)) break;
    gold -= cost.researchCoinCost;
    coins -= cost.researchCost;
    level++;
  }
  return { target: level, remainingCoins: coins };
}

export async function upgradeResearch(ctx) {
  const { config } = ctx;
  const { legionId } = ctx.role;
  if (
    !(typeof legionId === "number"
      ? Number.isSafeInteger(legionId) && legionId !== 0
      : typeof legionId === "string" && /^-?[1-9]\d*$/.test(legionId))
  )
    return ctx.partial("未加入俱乐部，跳过科技", { optional: true });
  const works = [...new Set(ORDER.map((id) => config.HeroConf?.[id]?.work))];
  if (works.join(",") !== "1,4,6" || config.ConstantConf?.legionCoin !== 1014)
    return ctx.partial("职业或科技消耗配置不匹配");
  const prices = new Map(
    Object.values(config.LegionResearchConf ?? {}).map((row) => [
      `${row.researchID}:${row.researchLv}`,
      row,
    ]),
  );

  // 职业编号 1、4、6 对应科技分组 1、2、3。每项满级才进入下一项，基础全部满级后再点抵抗。
  for (const [index, work] of works.entries()) {
    const group = index + 1;
    for (const researchId of LEGION_TECH_TYPE_MAP[group]) {
      if (ctx.stop()) return;
      const label = `${LEGION_TECH_TYPE_NAME[group]}科技 ${researchId} ${LEGION_TECH_NAME[researchId]}`;
      const row = config.ResearchConf?.[researchId];
      const max = row?.researchMaxLevel;
      const level = mapGet(ctx.role.legionResearch, researchId) ?? 0;
      if (
        row?.work !== work ||
        !positive(max) ||
        !Number.isSafeInteger(level) ||
        level < 0 ||
        level > max
      )
        return ctx.partial(`${label} 配置或等级异常`);
      if (level === max) continue;
      const plan = affordableLevel(ctx.role, researchId, level, max, prices);
      if (plan === null) return ctx.partial(`${label} 消耗配置不完整`);
      const { target, remainingCoins } = plan;
      if (target > level) {
        await ctx.write(
          "legion_research",
          { researchId, isMax: true },
          (after) =>
            String(after.legionId) === String(legionId) &&
            mapGet(after.legionResearch, researchId) === target &&
            quantity(after, 1014) === remainingCoins,
        );
        ctx.log(`${label} 从 ${level} 升至 ${target} 级`);
      }
      if (target < max)
        return ctx.partial(
          `${label} 当前 ${target}/${max} 级，金币或军团币不足`,
        );
    }
  }
}
