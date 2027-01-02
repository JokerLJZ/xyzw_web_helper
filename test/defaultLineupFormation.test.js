import assert from "node:assert/strict";
import test from "node:test";

import {
  arrange,
  inspectQuench,
  levelHeroes,
} from "../src/utils/defaultLineup/formation.js";

const target = [116, 110, 106, 107, 104];
const heroes = [...target, 210, 111];
const config = { ConstantConf: { quenchCostId: 1022, quenchCostNum: 100 } };

function fixture(team = target) {
  const commands = [];
  const warnings = [];
  const ctx = {
    role: {
      lord: { level: 6000, order: 19 },
      gold: 1e12,
      items: { 1003: { quantity: 10000000 } },
      heroes: Object.fromEntries(
        heroes.map((heroId) => [
          heroId,
          {
            heroId,
            level: 750,
            order: 5,
            star: heroId % 10,
            battleTeamSlot: team.indexOf(heroId),
            equipment: {},
            trumpId: heroId,
          },
        ]),
      ),
    },
    config,
    log() {},
    stop: () => false,
    partial: (message) => warnings.push(message),
    async write(cmd, params, verify) {
      const before = this.role;
      const role = structuredClone(before);
      const { heroId, slot, targetHeroId, upgradeNum } = params;
      const hero = role.heroes[heroId];
      const old = Object.values(role.heroes).find(
        (h) => h.battleTeamSlot === slot,
      );
      commands.push([cmd, params]);
      if (cmd === "hero_exchange") {
        assert.ok(
          hero.battleTeamSlot >= 0 ||
            role.heroes[targetHeroId].battleTeamSlot >= 0,
        );
        for (const field of [
          "equipment",
          "trumpId",
          "level",
          "order",
          "battleTeamSlot",
        ]) {
          const other = role.heroes[targetHeroId];
          [hero[field], other[field]] = [other[field], hero[field]];
        }
      } else if (cmd === "hero_gobackbattle") {
        assert.ok(old);
        old.battleTeamSlot = -1;
      } else if (cmd === "hero_gointobattle") {
        if (old) {
          assert.ok(hero.battleTeamSlot >= 0);
          old.battleTeamSlot = hero.battleTeamSlot;
        }
        hero.battleTeamSlot = slot;
      } else if (cmd === "hero_heroupgradeorder") {
        if (this.config.HeroOrder)
          role.items[1003].quantity -=
            this.config.HeroOrder[hero.order].orderSpend;
        hero.order++;
      } else if (cmd === "hero_heroupgradelevel") {
        assert.ok([1, 5, 10, 50].includes(upgradeNum));
        if (hero.level + upgradeNum > 750) {
          assert.ok(target.every((id) => role.heroes[id].level >= 750));
        }
        if (this.config.HeroLvSpend) {
          for (let lv = hero.level; lv < hero.level + upgradeNum; lv++)
            role.gold -= this.config.HeroLvSpend[lv].LvSpend;
        }
        hero.level += upgradeNum;
      } else {
        assert.fail(cmd);
      }
      assert.ok(Object.values(role.heroes).some((h) => h.battleTeamSlot >= 0));
      assert.equal(verify(role, before, {}), true);
      this.role = role;
    },
    commands,
    warnings,
  };
  return ctx;
}

test("每件装备的正反面各计一次，忽略账户免费次数、词条数与宠物消耗", () => {
  const ctx = fixture();
  ctx.role.heroes[107].equipment = { 1: { quenchTimes: 11 } };
  ctx.role.heroes[106].equipment = {
    1: { quenchTimes: 4, quenchTimes2: 5, curQuenchId: 1 },
    2: { quenchTimes: 3 },
  };
  ctx.role.heroes[111].equipment = {
    1: { quenchTimes: 10, quenches: { 1: { colorId: 6 } } },
  };
  ctx.role.statistics = { "equip:today:quench:cnt": 5 };
  ctx.role.petData = { quenchConsume: 9999999 };
  assert.deepEqual(inspectQuench(ctx.role, config), {
    sourceId: 106,
    times: 12,
    jade: 1200,
  });
  ctx.role.heroes[107].equipment[1].quenchTimes = 12;
  assert.deepEqual(inspectQuench(ctx.role, config), {
    sourceId: 0,
    times: 12,
    jade: 1200,
  });
});

test("并列时优先吕布，再按固定编号。无淬炼、异常计数及错误道具配置分开处理", () => {
  const { role } = fixture();
  assert.deepEqual(inspectQuench(role, config), {
    sourceId: 0,
    times: 0,
    jade: 0,
  });
  role.heroes[106].equipment = { 1: { quenchTimes: 2 } };
  role.heroes[104].equipment = { 2: { quenchTimes: 2 } };
  assert.equal(inspectQuench(role, config).sourceId, 104);
  assert.throws(() =>
    inspectQuench(role, {
      ConstantConf: { quenchCostId: 1023, quenchCostNum: 1 },
    }),
  );
  role.heroes[106].equipment[1].quenchTimes = -1;
  assert.throws(() => inspectQuench(role, config));
});

test("仅把投入最高的淬炼装备换给吕布一次，校验等级、水晶和站位，重复执行无写入", async () => {
  const ctx = fixture([210, 111, 107, 106, 110]);
  Object.assign(ctx.role.heroes[210], {
    level: 4123,
    order: 16,
    equipment: { 1: { level: 4000, quenchTimes: 315 } },
  });
  ctx.role.heroes[107].equipment = { 1: { level: 4000, quenchTimes: 3 } };
  const stars = ctx.role.heroes[107].star;
  await arrange(ctx);
  assert.deepEqual(
    ctx.commands.filter(([key]) => key === "hero_exchange"),
    [["hero_exchange", { heroId: 210, targetHeroId: 107 }]],
  );
  assert.equal(ctx.role.heroes[107].level, 4123);
  assert.equal(ctx.role.heroes[107].star, stars);
  assert.equal(ctx.role.heroes[107].trumpId, 210);
  assert.equal(ctx.role.heroes[210].equipment[1].quenchTimes, 3);
  assert.deepEqual(
    target.map((id) => ctx.role.heroes[id].battleTeamSlot),
    [0, 1, 2, 3, 4],
  );
  ctx.commands.length = 0;
  await arrange(ctx);
  assert.equal(ctx.commands.length, 0);
});

test("淬炼来源和吕布都在替补席时，先提供一个上场位。仅一人出战时不下空", async () => {
  for (const team of [[111], [111, 110, 106, 116, 104]]) {
    const ctx = fixture(team);
    ctx.role.heroes[210].equipment = { 1: { quenchTimes: 210 } };
    await arrange(ctx);
    assert.deepEqual(
      target.map((id) => ctx.role.heroes[id].battleTeamSlot),
      [0, 1, 2, 3, 4],
    );
    assert.equal(ctx.role.heroes[107].equipment[1].quenchTimes, 210);
  }
});

test("换将仅换了站位或拿到残缺状态时不得继续调位或调用重生", async () => {
  const ctx = fixture([210, 106, 110, 104, 116]);
  ctx.role.heroes[210].equipment = { 1: { quenchTimes: 3 } };
  ctx.write = async (cmd, params, verify) => {
    ctx.commands.push(cmd);
    const after = structuredClone(ctx.role);
    after.heroes[210].battleTeamSlot = -1;
    after.heroes[107].battleTeamSlot = 0;
    if (!verify(after, ctx.role, null)) throw new Error("未确认");
  };
  await assert.rejects(arrange(ctx), /未确认/);
  assert.deepEqual(ctx.commands, ["hero_exchange"]);
});

test("五将全部达到 750 才依序升级到 6000，无 6000 级后附加进阶", async () => {
  const ctx = fixture();
  for (const id of target)
    Object.assign(ctx.role.heroes[id], { level: 699, order: 4 });
  await levelHeroes(ctx);
  assert.deepEqual(
    target.map((id) => ctx.role.heroes[id].level),
    [750, 6000, 6000, 6000, 6000],
  );
  const ids = ctx.commands.map(([, p]) => p.heroId);
  assert.deepEqual(
    ids.filter((id, i) => id !== ids[i - 1]),
    [116, 107, 104, 106, 110, 107, 104, 106, 110],
  );
  assert.equal(ctx.role.heroes[107].order, 19);
  assert.deepEqual(ctx.warnings, []);
  ctx.commands.length = 0;
  ctx.role.heroes[116].level = 800;
  await levelHeroes(ctx);
  assert.deepEqual(ctx.commands, []);
});

test("最后一名仍未到 750 且缺进阶石时，其他达到 750 的武将不再升级", async () => {
  const ctx = fixture();
  Object.assign(ctx.role.heroes[110], { level: 700, order: 4 });
  ctx.role.items = {};
  await levelHeroes(ctx);
  assert.deepEqual(ctx.commands, []);
  assert.match(ctx.warnings[0], /黄月英.*进阶石/);
});

test("主公、金币不足时停在当前武将，不越序消耗，不调低原有等级", async () => {
  const ctx = fixture();
  ctx.role.lord = { level: 756, order: 5 };
  await levelHeroes(ctx);
  assert.deepEqual(
    ctx.commands.map(([, p]) => p),
    [
      { heroId: 107, upgradeNum: 5 },
      { heroId: 107, upgradeNum: 1 },
    ],
  );
  assert.match(ctx.warnings[0], /主公/);
  ctx.commands.length = 0;
  ctx.role.lord = { level: 6000, order: 19 };
  ctx.role.gold = 0;
  await levelHeroes(ctx);
  assert.deepEqual(ctx.commands, []);
  assert.match(ctx.warnings[1], /金币/);
});

test("完整阵容的所有站位排列只调位，不交换培养资源", async () => {
  async function check(prefix, rest) {
    if (rest.length) {
      for (const id of rest)
        await check(
          [...prefix, id],
          rest.filter((x) => x !== id),
        );
      return;
    }
    const ctx = fixture(prefix);
    await arrange(ctx);
    assert.deepEqual(
      target.map((id) => ctx.role.heroes[id].battleTeamSlot),
      [0, 1, 2, 3, 4],
    );
    assert.ok(ctx.commands.every(([cmd]) => cmd === "hero_gointobattle"));
  }
  await check([], target);
});

test("五将未集齐、阵容冲突、淬炼装备异常和主公状态缺失均禁止换将", async () => {
  for (const invalidate of [
    (role) => {
      delete role.heroes[104];
    },
    (role) => {
      role.battleTeam = { 0: { heroId: 107 } };
    },
    (role) => {
      role.heroes[111].equipment = null;
    },
    (role) => {
      delete role.lord;
    },
  ]) {
    const ctx = fixture();
    ctx.role.heroes[116].equipment = { 1: { quenchTimes: 100 } };
    invalidate(ctx.role);
    await assert.rejects(arrange(ctx));
    assert.deepEqual(ctx.commands, []);
  }
});

test("实际版本的等级与进阶配置优先。库存不够 10 档时按 5 档和 1 档补齐", async () => {
  const ctx = fixture();
  ctx.config = {
    HeroOrder: {
      4: { heroLv: 700, orderSpend: 3 },
      5: { heroLv: 900, orderSpend: 10 },
    },
    HeroLvSpend: Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [700 + i, { LvSpend: 20 }]),
    ),
  };
  ctx.role.lord = { level: 759, order: 5 };
  ctx.role.gold = 1140;
  ctx.role.items[1003].quantity = 3;
  Object.assign(ctx.role.heroes[116], { level: 700, order: 4 });
  await levelHeroes(ctx);
  assert.deepEqual(ctx.commands[0], ["hero_heroupgradeorder", { heroId: 116 }]);
  assert.deepEqual(ctx.commands.at(-3), [
    "hero_heroupgradelevel",
    { heroId: 107, upgradeNum: 5 },
  ]);
  assert.equal(ctx.role.heroes[116].level, 750);
  assert.equal(ctx.role.heroes[107].level, 757);
  assert.equal(ctx.role.gold, 0);
  assert.equal(ctx.role.items[1003].quantity, 0);
});

test("阶段执行中读到其他将低于 750 时，不再发下一笔高等级升级", async () => {
  const ctx = fixture();
  const write = ctx.write.bind(ctx);
  ctx.write = async (...args) => {
    await write(...args);
    ctx.role.heroes[104].level = 740;
  };
  await assert.rejects(levelHeroes(ctx), /750/);
  assert.equal(ctx.commands.length, 1);
});

test("装备次数相同但词条变化，回执不能证明无损", async () => {
  const ctx = fixture();
  ctx.role.heroes[104].equipment = {
    1: {
      quenchTimes: 100,
      quenches: { 1: { attrId: 9, colorId: 6 } },
    },
  };
  const write = ctx.write.bind(ctx);
  ctx.write = (cmd, params, verify) =>
    write(cmd, params, (after, before) => {
      after.heroes[107].equipment[1].quenches[1].attrId = 1;
      if (!verify(after, before, {})) throw new Error("属性不一致");
      return true;
    });
  await assert.rejects(arrange(ctx), /属性不一致/);
  assert.equal(ctx.commands.length, 1);
});

test("账户带 battleTeam 时核对实际出战表，完整快照可省略未出战人员的位置", async () => {
  const ctx = fixture();
  ctx.role.battleTeam = Object.fromEntries(
    target.map((heroId, slot) => [slot, { heroId }]),
  );
  delete ctx.role.heroes[210].battleTeamSlot;
  await arrange(ctx);
  assert.deepEqual(ctx.commands, []);
});
