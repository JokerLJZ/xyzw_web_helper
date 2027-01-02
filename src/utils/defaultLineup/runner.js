import { activityText } from "../rechargeActivity.js";
import { SLOTS, heroName } from "./rules.js";
import {
  inspectResources,
  openAndRecruit,
  promote,
  quantity,
} from "./resources.js";
import {
  inspectQuench,
  arrange,
  levelHeroes,
  slotsOf,
  resources,
  verifyLineup,
} from "./formation.js";
import {
  estimateLockCost,
  blackMarketOpen,
  upgradeCrystals,
  upgradeResearch,
} from "./equipment.js";
import { mergePets, awaken, autoBook } from "./finish.js";
import { openLineupSession } from "./session.js";

function packTitle(config, pack) {
  const key = config.ItemConf[pack.itemId]?.name;
  return `${key ? activityText(config, key) : pack.itemId} ×${pack.quantity}`;
}

function lineup(role) {
  return SLOTS.map((id) => {
    const hero = role.heroes[id];
    return hero
      ? `${heroName(id)} ${hero.level}级${hero.star ?? 0}星`
      : `${heroName(id)} 未拥有`;
  });
}

async function fingerprint(account, ctx, quench, market, packs) {
  const { role, config } = ctx;
  const heroes = Object.entries(role.heroes).map(([id, h]) => [
    id,
    h.star,
    h.transTrumpId,
    h.artifactId,
    resources(h),
    h.bookStar,
    h.isActive,
    h.awakeSkill,
    h.skin,
  ]);
  const pets = Object.entries(role.petData?.pets ?? {}).map(([slot, p]) => [
    slot,
    p.uId,
    p.petId,
    p.isLocked,
    p.level,
  ]);
  const items = Object.keys(role.items)
    .map(Number)
    .filter(
      (id) =>
        config.HeroConf[id]?.heroFragmentId === id ||
        (id >= 12000 && id <= 16049) ||
        [1003, 1014, 1016, 3201, 3302, 37011, 37012, 37013].includes(id),
    )
    .map((id) => [id, quantity(role, id)])
    .filter(([, count]) => count > 0);
  const scope = [
    account.id,
    role.roleId,
    role.serverName,
    config.version,
    slotsOf(role),
    heroes,
    pets,
    role.pet?.petUId ?? role.pet?.uId,
    role.petData?.unlockedSlot,
    items,
    packs,
    quench,
    market,
    role.lord.level,
    role.lord.order,
    role.legionId,
    role.legionResearch,
    role.diamond,
    role.artifactBooks,
    role.skinBook,
    role.book,
  ];
  const serialized = JSON.stringify(scope, (_, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
  const bytes = new TextEncoder().encode(serialized);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

async function inspect(account, ctx) {
  const { role, config } = ctx;
  const quench = inspectQuench(role, config);
  const { sourceId, times, jade } = quench;
  if (
    sourceId &&
    [role.heroes[sourceId], role.heroes[107]].some(
      (h) =>
        h &&
        (!Number.isSafeInteger(h.level) ||
          h.level > 6000 ||
          h.level > role.lord.level),
    )
  )
    throw Error("换将可能截断等级，请先核对主公与双方武将等级");
  const market = await blackMarketOpen(ctx);
  const { missing, red, orange, packs, skipped } = inspectResources(
    role,
    config,
    ctx.now(),
  );
  const estimate = SLOTS.reduce((sum, id) => {
    const current =
      sourceId && id === 107 ? sourceId : sourceId === id ? 107 : id;
    const hero = role.heroes[current];
    const projected = { ...hero, level: Math.max(hero?.level || 1, 750) };
    const cost = estimateLockCost({ heroes: { [id]: projected } }, config, id);
    return sum == null || cost == null ? null : sum + cost;
  }, 0);
  return {
    proof: await fingerprint(account, ctx, quench, market, packs),
    lineup: lineup(role),
    red,
    orange,
    missing,
    exchange: times
      ? `${sourceId ? heroName(sourceId) + " → 吕布" : "保留吕布"}，淬炼${times}次，折算白玉${jade}（含免费次数）`
      : "无人开启淬炼",
    market,
    estimate,
    diamonds: role.diamond ?? 0,
    packs: packs.map((pack) => packTitle(config, pack)),
    skipped: skipped.map(
      (pack) => packTitle(config, pack) + " · " + pack.reason,
    ),
  };
}

export async function previewDefaultLineup(deps) {
  const { ctx } = await openLineupSession(deps);
  return inspect(deps.account, ctx);
}

export async function runDefaultLineup(deps, approval) {
  const session = await openLineupSession(deps);
  const fresh = await inspect(deps.account, session.ctx);
  if (!approval?.proof || fresh.proof !== approval.proof)
    throw Error("角色、仓库、淬炼或活动状态已变化，请重新预览");
  const ctx = session.authorize(approval);
  ctx.log(
    `默认阵容 · ${fresh.exchange}，万能红碎${fresh.red}、橙碎${fresh.orange}`,
  );
  try {
    if (await openAndRecruit(ctx)) {
      await arrange(ctx);
      await levelHeroes(ctx);
      await promote(ctx);
      if (fresh.market) await upgradeCrystals(ctx);
      else ctx.log("非黑市周或无法确认活动，跳过水晶");
      await upgradeResearch(ctx);
      await mergePets(ctx);
      await awaken(ctx);
      await autoBook(ctx);
      await awaken(ctx);
      verifyLineup(ctx.role, ctx.config);
      ctx.log(`核对阵容目标 · ${lineup(ctx.role).join("、")}`);
    }
  } catch (error) {
    if (error.uncertain || !ctx.stop()) throw error;
    ctx.log("已停止默认阵容，保留已核对的进度");
  }
  const { reasons, writes } = ctx;
  const status = ctx.stop()
    ? "stopped"
    : ctx.incomplete || (!writes && reasons.length)
      ? "skipped"
      : "completed";
  if (status === "skipped" && writes) {
    const progress = `已核对${writes}次操作，部分培养未完成`;
    reasons.unshift(progress);
    ctx.log(progress, "warning");
  }
  return { status, reasons, writes };
}
