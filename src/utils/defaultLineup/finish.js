import {
  planHeroAwakenings,
  isHeroAwakeSlot,
  HERO_AWAKENING_STAR_THRESHOLDS,
} from "../heroAwakeningPlanner.js";
import {
  planFishArtifactUpgrades,
  planFishBookUpgrades,
} from "../fishArtifactPlanner.js";
import { runPetMerge, PET_MERGE_OPERATION_DELAY } from "../petMerge.js";
import { planSkinBookRewards } from "../skinBookRewards.js";
import { ORDER, heroName } from "./rules.js";
import { promoteRemaining } from "./resources.js";

const boardSize = (role) =>
  Object.entries(role.petData.pets).filter(
    ([slot, pet]) => Number(slot) > 0 && pet?.uId,
  ).length;
const count = (role, id) => role.items[id]?.quantity ?? 0;

export async function mergePets(ctx) {
  if (!ctx.role.petData?.pets) {
    ctx.partial("尚无宠物棋盘，跳过宠物合成", { optional: true });
    return;
  }
  const result = await runPetMerge({
    getRole: async () => ctx.role,
    shouldStop: ctx.stop,
    wait: (ms) => (ms === PET_MERGE_OPERATION_DELAY ? ctx.wait(ms) : undefined),
    maxColor: ctx.options.petMaxColor,
    includeEquipped: false,
    openEgg: ({ itemId }) =>
      ctx.write(
        "pet_openegg",
        { itemId },
        (after, before) =>
          count(after, itemId) < count(before, itemId) &&
          boardSize(after) > boardSize(before),
      ),
    send: (params) =>
      ctx.write(
        "pet_merge",
        params,
        (after, before, response) =>
          !!response &&
          boardSize(after) < boardSize(before) &&
          after.petData.pets[params.fromSlotUId.slot]?.uId !==
            params.fromSlotUId.uId,
      ),
    onResult: ({ count, isSuccess }) => {
      if (count) ctx.log(`宠物第${count}次合成${isSuccess ? "成功" : "失败"}`);
    },
  });
  ctx.log(`宠物开蛋${result.eggsOpened}个，合成${result.count}次`);
  if (result.blockedByCapacity) ctx.partial("宠物棋盘已满，保留剩余宠物蛋");
}

export async function awaken(ctx) {
  for (const { heroId, index, threshold } of planHeroAwakenings(
    ctx.role,
    ORDER,
  )) {
    const rule = ctx.config.HeroConf[heroId];
    const gates = [rule.awakeActiveCondition, ...rule.awakePassiveCondition];
    if (
      gates.length !== 4 ||
      gates.some((star, i) => star !== HERO_AWAKENING_STAR_THRESHOLDS[i])
    )
      throw Error("技能觉醒条件已变化，请核查当前游戏配置");
    const hero = ctx.role.heroes[heroId];
    if (isHeroAwakeSlot(hero, index) || !(hero?.star >= threshold)) continue;
    await ctx.write("hero_skillawake", { heroId, index }, (after) =>
      isHeroAwakeSlot(after.heroes[heroId], index),
    );
    ctx.log(
      `${heroName(heroId)}已觉醒${index < 0 ? "主动" : "被动" + (index + 1)}技能`,
    );
  }
}

export async function autoBook(ctx) {
  await promoteRemaining(ctx);
  for (const op of planFishArtifactUpgrades(ctx.role)) {
    const { heroId, itemId, nextItemId, materialItemId, cost } = op;
    await ctx.write(
      "artifact_upgradestar",
      { heroId, itemId },
      (after, before) =>
        count(before, materialItemId) - count(after, materialItemId) >= cost &&
        (heroId > 0
          ? after.heroes[heroId]?.artifactId === nextItemId
          : count(after, nextItemId) > count(before, nextItemId)),
    );
  }
  for (const { fishId, actualStar } of planFishBookUpgrades(ctx.role)) {
    const claimed = (role) => role.artifactBooks[fishId]?.claimedStar ?? 0;
    while (claimed(ctx.role) < actualStar)
      await ctx.write(
        "book_upgradeartifact",
        { artifactId: fishId },
        (after, before) => claimed(after) > claimed(before),
      );
  }
  for (const [key, hero] of Object.entries(ctx.role.heroes)) {
    const heroId = Number(key);
    if (
      !ctx.config.HeroConf[heroId] ||
      !Number.isSafeInteger(hero.star) ||
      hero.star > ctx.config.HeroConf[heroId].star
    )
      continue;
    const claimed = (role) => role.heroes[heroId]?.bookStar ?? 0;
    while (claimed(ctx.role) < hero.star)
      await ctx.write(
        "book_upgrade",
        { heroId },
        (after, before) => claimed(after) > claimed(before),
      );
  }
  for (const { skinId } of planSkinBookRewards(ctx.role, ctx.config))
    await ctx.write(
      "book_claimskinpoint",
      { skinId },
      (after) => after.skinBook?.[skinId] === true,
    );

  while (ctx.role.book) {
    const { bookPoint, bookLastReward = 0 } = ctx.role.book;
    const next = ctx.config.BookStageConf[bookLastReward + 1];
    if (!next || !(bookPoint >= next.stage)) break;
    await ctx.write(
      "book_claimpointreward",
      {},
      (after) => after.book?.bookLastReward >= next.id,
    );
  }
  ctx.log("已核对武将、鱼灵图鉴及可领取的积分奖励");
}
