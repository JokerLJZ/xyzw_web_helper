import { mapEntries, mapGet } from "../rechargeActivity.js";
import {
  getAffordableUpgradeStep,
  getHeroLevelCost,
  getHeroOrderCost,
} from "../upgradeResourcePlanner.js";
import { heroName, LEVEL_ORDER, SLOTS } from "./rules.js";

const LUBU = 107;
const FLOOR = 750;
const MAX_LEVEL = 6000;
const hero = (role, id) => mapGet(role.heroes, id);

function count(value, label) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`${label}无效`);
  return value;
}

// GDEquip 正反面分别计数。免费次数只有账号汇总，无法还原每位武将实付白玉。
export function inspectQuench(role, config) {
  let winner = LUBU;
  let times = 0;
  const heroes = mapEntries(role?.heroes);
  if (!heroes.length) throw new Error("缺少武将信息");
  for (const [key, current] of heroes) {
    const id = Number(key);
    if (
      !current ||
      typeof current !== "object" ||
      !Number.isSafeInteger(id) ||
      id < 1 ||
      (current.heroId != null && current.heroId !== id)
    ) {
      throw new Error("武将身份不一致");
    }
    const { equipment = {} } = current;
    if (!equipment || typeof equipment !== "object")
      throw new Error("武将装备数据异常");
    let total = 0;
    for (const [, equip] of mapEntries(equipment)) {
      if (!equip || typeof equip !== "object")
        throw new Error("装备信息不完整");
      const { quenchTimes = 0, quenchTimes2 = 0 } = equip;
      total +=
        count(quenchTimes, "淬炼次数") + count(quenchTimes2, "反面淬炼次数");
    }
    if (
      total > times ||
      (total === times && (id === LUBU || (winner !== LUBU && id < winner)))
    ) {
      times = total;
      winner = id;
    }
  }
  if (!times) return { sourceId: 0, times: 0, jade: 0 };
  const { quenchCostId, quenchCostNum } = config?.ConstantConf ?? {};
  if (
    quenchCostId !== 1022 ||
    !Number.isSafeInteger(quenchCostNum) ||
    quenchCostNum < 1
  ) {
    throw new Error("无法核实淬炼白玉消耗配置");
  }
  return {
    sourceId: winner === LUBU ? 0 : winner,
    times,
    jade: count(times * quenchCostNum, "折算白玉"),
  };
}

export function slotsOf(role) {
  const slots = Array.from({ length: SLOTS.length }).fill(0);
  const team = role.battleTeam;
  const rows = team
    ? mapEntries(team).map(([slot, member]) => [Number(slot), member?.heroId])
    : mapEntries(role.heroes).map(([id, member]) => [
        member.battleTeamSlot,
        Number(id),
      ]);
  for (const [slot, id] of rows) {
    if (!team && slot === -1) continue;
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= slots.length ||
      slots[slot] ||
      slots.includes(id) ||
      !hero(role, id)
    ) {
      throw new Error("出战位置或武将数据异常");
    }
    slots[slot] = id;
  }
  if (team) {
    for (const [key, member] of mapEntries(role.heroes)) {
      if (
        member.battleTeamSlot != null &&
        member.battleTeamSlot !== slots.indexOf(Number(key))
      ) {
        throw new Error("出战列表与武将站位不一致");
      }
    }
  }
  return slots;
}

function attributes(rows) {
  return mapEntries(rows)
    .map(([key, stat]) => [
      String(key),
      stat.attrId,
      stat.colorId,
      stat.attrNum,
      stat.allAttrNum,
      stat.isLocked,
    ])
    .sort(([a], [b]) => Number(a) - Number(b));
}

export function resources(current) {
  const parts = mapEntries(current.equipment)
    .map(([part, equip]) => [
      String(part),
      equip.equipId,
      equip.level,
      equip.forge,
      equip.quenchTimes ?? 0,
      equip.quenchTimes2 ?? 0,
      equip.curQuenchId ?? 0,
      attributes(equip.quenches),
      attributes(equip.quenches2),
    ])
    .sort(([a], [b]) => Number(a) - Number(b));
  return JSON.stringify([
    current.level,
    current.order ?? 0,
    current.trumpId ?? 0,
    current.trumpId2 ?? 0,
    parts,
  ]);
}

async function putHero(ctx, id, slot) {
  const slots = slotsOf(ctx.role);
  const old = slots[slot];
  const previous = slots.indexOf(id);
  if (old === id) return;
  // 拖动场上武将可以直接换位。场下武将只能放入空位，不能用无损换将代替调位。
  if (old && previous < 0) {
    if (slots.filter(Boolean).length === 1)
      throw new Error("不能移除唯一上阵武将");
    await ctx.write(
      "hero_gobackbattle",
      { slot },
      (after, before) =>
        !slotsOf(after)[slot] &&
        resources(hero(after, old)) === resources(hero(before, old)),
    );
  }
  await ctx.write(
    "hero_gointobattle",
    { heroId: id, slot },
    (after, before) => {
      const actual = slotsOf(after);
      return (
        actual[slot] === id &&
        (previous < 0 || actual[previous] === old) &&
        resources(hero(after, id)) === resources(hero(before, id)) &&
        (!old || resources(hero(after, old)) === resources(hero(before, old)))
      );
    },
  );
}

export function verifyLineup(role, config) {
  if (
    !slotsOf(role).every((id, i) => id === SLOTS[i]) ||
    inspectQuench(role, config).sourceId
  )
    throw new Error("最终站位或吕布淬炼归属未确认");
}

export async function arrange(ctx) {
  if (!SLOTS.every((id) => hero(ctx.role, id)))
    throw new Error("五将未齐，保持原阵");
  const { sourceId, jade, times } = inspectQuench(ctx.role, ctx.config);
  if (sourceId) {
    const lordLevel = count(ctx.role.lord?.level, "主公等级");
    for (const id of [sourceId, LUBU]) {
      const { level } = hero(ctx.role, id);
      if (
        !Number.isSafeInteger(level) ||
        level < 1 ||
        level > Math.min(MAX_LEVEL, lordLevel)
      ) {
        throw new Error("换将可能截断等级，停止调整");
      }
    }
    const slots = slotsOf(ctx.role);
    if (!slots.includes(sourceId)) {
      const free = slots.indexOf(0);
      const slot =
        free >= 0 ? free : slots.findIndex((id) => !SLOTS.includes(id));
      await putHero(ctx, sourceId, slot < 0 ? 0 : slot);
      const latest = inspectQuench(ctx.role, ctx.config);
      if (latest.sourceId !== sourceId || latest.times !== times)
        throw new Error("淬炼来源发生变化，停止换将");
    }
    ctx.log(
      `${heroName(sourceId)}淬炼${times}次，折算白玉${jade}（含免费次数），无损换给吕布`,
    );
    await ctx.write(
      "hero_exchange",
      { heroId: sourceId, targetHeroId: LUBU },
      (after, before) => {
        const initial = slotsOf(before);
        const actual = slotsOf(after);
        return (
          actual.indexOf(LUBU) === initial.indexOf(sourceId) &&
          actual.indexOf(sourceId) === initial.indexOf(LUBU) &&
          resources(hero(after, LUBU)) === resources(hero(before, sourceId)) &&
          resources(hero(after, sourceId)) === resources(hero(before, LUBU))
        );
      },
    );
  }
  for (let i = 0; i < SLOTS.length; i++) {
    const slots = slotsOf(ctx.role);
    let slot = slots.indexOf(0);
    if (slot < 0) slot = slots.findIndex((id) => !SLOTS.includes(id));
    if (slot < 0) slot = slots.findIndex((id, j) => id !== SLOTS[j]);
    if (slot < 0) break;
    await putHero(ctx, SLOTS[slot], slot);
  }
  verifyLineup(ctx.role, ctx.config);
  ctx.log("已核对五将站位和淬炼归属");
}

function orderCost(config, order) {
  if (!config.HeroOrder) return getHeroOrderCost(order);
  const row = mapGet(config.HeroOrder, order);
  if (!row) return null;
  return {
    requiredLevel: count(row.heroLv, "进阶等级"),
    stones: count(row.orderSpend, "进阶消耗"),
  };
}

async function upgrade(ctx, id, goal) {
  const { config } = ctx;
  const cost = config.HeroLvSpend
    ? (level) =>
        count(mapGet(config.HeroLvSpend, level)?.LvSpend, "升级金币配置")
    : getHeroLevelCost;
  const start = hero(ctx.role, id).level;
  while (hero(ctx.role, id).level < goal) {
    const { role } = ctx;
    if (
      goal > FLOOR &&
      !SLOTS.every((other) => hero(role, other)?.level >= FLOOR)
    ) {
      throw new Error("五将未全部达到750级，停止升级");
    }
    const { level, order = 0 } = hero(role, id);
    const lordOrder = count(role.lord?.order, "主公阶数");
    const limit =
      lordOrder >= 19 ? MAX_LEVEL : orderCost(config, lordOrder)?.requiredLevel;
    if (!limit) throw new Error("无法确认主公进阶上限");
    if (level >= Math.min(count(role.lord.level, "主公等级"), limit))
      return "主公等级或阶数不足";
    const next = orderCost(config, count(order, "武将阶数"));
    if (!next || level > next.requiredLevel)
      throw new Error("武将等级与进阶配置不一致");
    if (mapGet(config.HeroLvLimit, level)?.careerChallengeLimit)
      return "当前等级需核对职业挑战进度";
    if (level === next.requiredLevel) {
      const stones = mapGet(role.items, 1003)?.quantity ?? 0;
      if (count(stones, "进阶石库存") < next.stones)
        return `进阶石不足，还缺${next.stones - stones}个`;
      await ctx.write(
        "hero_heroupgradeorder",
        { heroId: id },
        (after) =>
          hero(after, id)?.order === order + 1 &&
          hero(after, id).level === level,
      );
    } else {
      const { count: upgradeNum } = getAffordableUpgradeStep({
        currentLevel: level,
        maximumLevel: Math.min(
          goal,
          next.requiredLevel,
          role.lord.level,
          limit,
        ),
        gold: count(role.gold, "金币"),
        getCost: cost,
      });
      if (!upgradeNum) return `金币不足，还缺${cost(level) - role.gold}`;
      await ctx.write(
        "hero_heroupgradelevel",
        { heroId: id, upgradeNum },
        (after) => hero(after, id)?.level === level + upgradeNum,
      );
    }
  }
  if (start < goal) ctx.log(`${heroName(id)}从${start}级升至${goal}级`);
}

export async function levelHeroes(ctx) {
  for (const id of SLOTS) {
    if (!count(hero(ctx.role, id)?.level, "武将等级"))
      throw new Error("缺少武将等级");
  }
  if (hero(ctx.role, 116).level > FLOOR)
    ctx.log("公孙瓒已超过750级，保留原等级");
  for (const [ids, goal] of [
    [[116, ...LEVEL_ORDER], FLOOR],
    [LEVEL_ORDER, MAX_LEVEL],
  ]) {
    for (const id of ids) {
      const reason = await upgrade(ctx, id, goal);
      if (reason) {
        ctx.partial(
          `${heroName(id)}停在${hero(ctx.role, id).level}/${goal}级，${reason}，暂停后续升级`,
        );
        return;
      }
    }
  }
}
