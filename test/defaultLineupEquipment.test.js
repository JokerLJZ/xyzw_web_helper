import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blackMarketOpen,
  estimateLockCost,
  upgradeCrystals,
  upgradeResearch,
} from "../src/utils/defaultLineup/equipment.js";

const ids = [107, 104, 116, 106, 110];
const openTime = 1800000000000;
const endTime = openTime + 604800000;
const blackMarket = { id: 11, type: 12, openTime, endTime };

function fixture() {
  const config = {
    ConstantConf: { trumpUnlock: 701, inResearchUnlock: 10, legionCoin: 1014 },
    TrumpTypeConf: { 1: { maxLevel: 60 }, 6: { maxLevel: 60 } },
    TrumpConf: {},
    TrumpCostConf: {},
    HeroConf: {},
    ResearchConf: {},
    LegionResearchConf: {},
  };
  const role = {
    heroes: {},
    legionId: 1,
    legionResearch: {},
    gold: 1e7,
    diamond: 1e6,
    items: { 1016: { quantity: 1e6 }, 1014: { quantity: 1e6 } },
  };
  for (const heroId of ids) {
    role.heroes[heroId] = {
      heroId,
      level: 750,
      trumpId: heroId === 107 ? 60 : 360,
    };
    config.HeroConf[heroId] = {
      work: heroId === 107 ? 1 : heroId === 104 ? 4 : 6,
    };
  }
  for (let level = 1; level <= 60; level++) {
    config.TrumpCostConf[level] = {
      id: level,
      lockCost: level,
      upCoinCost: 100,
      upItemId: 1016,
      upItemCost: 10,
      transCoinCost: 20,
      transItemId: 1016,
      transItemCost: 2,
    };
    for (const type of [1, 2, 6, 7]) {
      const id = (type - 1) * 60 + level;
      config.TrumpConf[id] = {
        id,
        trumpType: type,
        trumpLevel: level,
        trumpAttr:
          type === 6
            ? level < 41
              ? []
              : [{ type: 56, value: 0.07 }]
            : [
                { type: 1, value: 180 },
                ...(level >= 18 ? [{ type: 5, value: 0.03 }] : []),
              ],
      };
    }
  }
  for (const [index, work] of [1, 4, 6].entries()) {
    for (let i = 1; i <= 14; i++) {
      const id = (index + 1) * 100 + i;
      config.ResearchConf[id] = {
        ID: id,
        work,
        researchType: i <= 8 ? 0 : 1,
        researchMaxLevel: 10,
      };
      for (let level = 1; level <= 10; level++) {
        config.LegionResearchConf[id * 100 + level] = {
          researchID: id,
          researchLv: level,
          researchCoinCost: 10,
          researchCost: 2,
        };
      }
    }
  }
  return {
    role,
    config,
    options: { diamondBudget: 50000, transformLimit: 20 },
    calls: [],
    logs: [],
    partials: [],
    windows: [blackMarket],
    draws: [],
    stop() {
      return false;
    },
    now() {
      return openTime;
    },
    log(message) {
      this.logs.push(message);
    },
    partial(message) {
      this.partials.push(message);
    },
    async read(command) {
      assert.equal(command, "activity_get");
      return { activity: { activity: this.windows } };
    },
    async write(command, params, verify, beforeSend) {
      await this.gate?.();
      await beforeSend?.();
      this.calls.push([command, params]);
      const after = structuredClone(this.role);
      const hero = after.heroes[params.heroId];
      if (command === "trump_upgrade") {
        if (!hero.trumpId) {
          hero.trumpId = 1;
        } else if (params.isTrans) {
          hero.transTrumpId = this.draws.shift();
          after.items[1016].quantity -= 2;
          after.gold -= 20;
        } else {
          if (params.isLocked)
            after.diamond -= config.TrumpConf[hero.trumpId].trumpLevel;
          hero.trumpId = params.isLocked
            ? hero.trumpId + 1
            : this.draws.shift();
          hero.transTrumpId = 0;
          after.items[1016].quantity -= 10;
          after.gold -= 100;
        }
      } else if (command === "trump_transsave") {
        hero.trumpId = hero.transTrumpId;
        hero.transTrumpId = 0;
      } else {
        assert.equal(command, "legion_research");
        const id = params.researchId;
        const prev = after.legionResearch[id] || 0;
        const steps = Math.min(
          10 - prev,
          Math.floor(after.gold / 10),
          Math.floor(after.items[1014].quantity / 2),
        );
        after.legionResearch[id] = prev + steps;
        after.items[1014].quantity -= steps * 2;
        after.gold -= steps * 10;
      }
      this.mutate?.(after);
      if (!verify(after, this.role, {})) throw new Error("未确认");
      this.role = after;
    },
  };
}

test("金砖达标按类型和服务器毫秒有效期判断，拒绝无时间、跨周及冲突窗口", async () => {
  const ctx = fixture();
  assert.equal(await blackMarketOpen(ctx), true);
  for (const t of [NaN, openTime - 1, endTime]) {
    ctx.now = () => t;
    assert.equal(await blackMarketOpen(ctx), false);
  }
  ctx.now = () => openTime + 1;
  ctx.role.heroes[107].trumpId = 1;
  for (const windows of [
    [],
    [{ id: 11 }],
    [{ ...blackMarket, type: 11 }],
    [{ ...blackMarket, openTime: null }],
    [blackMarket, { ...blackMarket, id: 2, type: 2 }],
  ]) {
    ctx.windows = windows;
    await upgradeCrystals(ctx);
  }
  assert.deepEqual(ctx.calls, []);
});

test("锁定预算按角色合计，吕布 1 级即锁攻击，17 升 18 也不随机", async () => {
  const ctx = fixture();
  ctx.role.heroes[107].trumpId = 1;
  ctx.options.diamondBudget = 153;
  assert.equal(estimateLockCost(ctx.role, ctx.config, 107), 1770);
  await upgradeCrystals(ctx);
  assert.equal(ctx.calls.length, 17);
  assert.equal(ctx.role.heroes[107].trumpId, 18);
  for (const call of ctx.calls) {
    assert.deepEqual(call, [
      "trump_upgrade",
      { heroId: 107, isLocked: true, isTrans: false },
    ]);
  }
  assert.equal(ctx.partials.length, 1);
});

test("未激活水晶先开正面，金砖零预算绝不退回随机升级", async () => {
  const ctx = fixture();
  ctx.role.heroes[107].trumpId = 0;
  ctx.options.diamondBudget = 0;
  await upgradeCrystals(ctx);
  assert.deepEqual(ctx.calls, [
    ["trump_upgrade", { heroId: 107, isLocked: false, isTrans: false }],
  ]);
  assert.equal(ctx.role.heroes[107].trumpId, 1);
});

test("其他攻击属性不算双攻，先转换并保存，再锁定当前攻击水晶", async () => {
  const ctx = fixture();
  ctx.role.heroes[107].trumpId = 119;
  ctx.draws = [119, 59];
  ctx.options.transformLimit = 2;
  await upgradeCrystals(ctx);
  assert.deepEqual(ctx.calls, [
    ["trump_upgrade", { heroId: 107, isLocked: false, isTrans: true }],
    ["trump_upgrade", { heroId: 107, isLocked: false, isTrans: true }],
    ["trump_transsave", { heroId: 107 }],
    ["trump_upgrade", { heroId: 107, isLocked: true, isTrans: false }],
  ]);
  assert.equal(ctx.role.heroes[107].trumpId, 60);
});

test("40 级不锁，41 级转减伤，确认保存后才锁，预算用尽后不抢跑下一位", async () => {
  const ctx = fixture();
  ctx.role.heroes[104].trumpId = 40;
  ctx.role.heroes[116].trumpId = 39;
  ctx.draws = [101, 341];
  ctx.options.diamondBudget = 41;
  assert.equal(estimateLockCost(ctx.role, ctx.config, 104), 950);
  await upgradeCrystals(ctx);
  assert.deepEqual(ctx.calls, [
    ["trump_upgrade", { heroId: 104, isLocked: false, isTrans: false }],
    ["trump_upgrade", { heroId: 104, isLocked: false, isTrans: true }],
    ["trump_transsave", { heroId: 104 }],
    ["trump_upgrade", { heroId: 104, isLocked: true, isTrans: false }],
  ]);
  assert.equal(ctx.role.heroes[104].trumpId, 342);
});

test("随机转换上限按人，命中已有待保存的目标不再随机，已达标重跑零写", async () => {
  const ctx = fixture();
  ctx.role.heroes[104].trumpId = 60;
  ctx.role.heroes[116].trumpId = 60;
  ctx.draws = [120];
  ctx.options.transformLimit = 1;
  await upgradeCrystals(ctx);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.role.heroes[104].trumpId, 60);
  ctx.role.heroes[104].transTrumpId = 360;
  ctx.draws = [360];
  ctx.calls = [];
  await upgradeCrystals(ctx);
  assert.deepEqual(
    ctx.calls.map(([cmd]) => cmd),
    ["trump_transsave", "trump_upgrade", "trump_transsave"],
  );
  ctx.calls = [];
  await upgradeCrystals(ctx);
  assert.deepEqual(ctx.calls, []);
});

test("同一账号预算跨英雄扣减，满级时按指定优先级继续", async () => {
  const ctx = fixture();
  for (const id of ids) ctx.role.heroes[id].trumpId--;
  ctx.options.diamondBudget = 59 * 4;
  await upgradeCrystals(ctx);
  assert.deepEqual(
    ctx.calls.map(([, p]) => p.heroId),
    [107, 104, 116, 106],
  );
  assert.equal(ctx.role.heroes[110].trumpId, 359);
  assert.equal(ctx.partials.length, 1);
});

test("动作排队中跨周、停机、材料不足均零水晶写入", async () => {
  for (const reason of ["end", "stop", "balance", "missing"]) {
    const ctx = fixture();
    ctx.role.heroes[107].trumpId = 59;
    if (reason === "end")
      ctx.gate = () => {
        ctx.now = () => endTime;
      };
    if (reason === "stop") ctx.stop = () => true;
    if (reason === "balance") ctx.role.items[1016].quantity = 9;
    if (reason === "missing") delete ctx.config.TrumpCostConf[59];
    await upgradeCrystals(ctx);
    assert.deepEqual(ctx.calls, []);
  }
});

test("水晶写入后级别未动、锁定属性错误或转换没有消耗时停止，不补发", async () => {
  for (const result of [59, 120, "same"]) {
    const ctx = fixture();
    ctx.role.heroes[107].trumpId = result === "same" ? 119 : 59;
    ctx.draws = [119];
    ctx.mutate = (after) => {
      if (result === "same") after.items[1016].quantity += 2;
      else after.heroes[107].trumpId = result;
    };
    await assert.rejects(upgradeCrystals(ctx), /未确认/);
    assert.equal(ctx.calls.length, 1);
  }
});

test("战士、法师、射手逐职业升满含抵抗，三名射手只升一次，重跑零写", async () => {
  const ctx = fixture();
  await upgradeResearch(ctx);
  assert.deepEqual(
    ctx.calls,
    [100, 200, 300].flatMap((base) =>
      Array.from({ length: 14 }, (_, i) => [
        "legion_research",
        { researchId: base + i + 1, isMax: true },
      ]),
    ),
  );
  ctx.calls = [];
  await upgradeResearch(ctx);
  assert.deepEqual(ctx.calls, []);
});

test("不足一项可部分升级，未满不跳至下一项，未入会时不发请求", async () => {
  const ctx = fixture();
  ctx.role.items[1014].quantity = 7;
  await upgradeResearch(ctx);
  assert.equal(ctx.role.legionResearch[101], 3);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.partials.length, 1);
  ctx.role.items[1014].quantity = 100;
  ctx.role.legionId = 0;
  await upgradeResearch(ctx);
  assert.equal(ctx.calls.length, 1);
});

test("科技写入未能确认实际等级，停止角色且不补发", async () => {
  const ctx = fixture();
  ctx.mutate = (after) => {
    after.legionResearch[101] = 0;
  };
  await assert.rejects(upgradeResearch(ctx), /未确认/);
  assert.equal(ctx.calls.length, 1);
});

test("黑市周恰在候选命中后结束时，不跨周保存，下次继续时不重抽", async () => {
  const ctx = fixture();
  ctx.role.heroes[107].trumpId = 119;
  ctx.draws = [59];
  ctx.gate = () => {
    if (ctx.calls.length) ctx.now = () => endTime;
  };
  await upgradeCrystals(ctx);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.role.heroes[107].trumpId, 119);
  assert.equal(ctx.role.heroes[107].transTrumpId, 59);
  ctx.gate = undefined;
  ctx.now = () => openTime + 1;
  await upgradeCrystals(ctx);
  assert.deepEqual(ctx.calls.slice(1), [
    ["trump_transsave", { heroId: 107 }],
    ["trump_upgrade", { heroId: 107, isLocked: true, isTrans: false }],
  ]);
});

test("等级门槛和目标配置异常均不得激活、转换或锁定", async () => {
  const ctx = fixture();
  ctx.role.heroes[107] = { heroId: 107, level: 700, trumpId: 0 };
  assert.equal(estimateLockCost(ctx.role, ctx.config, 107), null);
  await upgradeCrystals(ctx);
  ctx.role.heroes[107] = { heroId: 107, level: 701, trumpId: 59 };
  ctx.config.TrumpConf[59].trumpAttr = [{ type: 1, value: 1 }];
  await upgradeCrystals(ctx);
  assert.equal(ctx.partials.length, 2);
  assert.deepEqual(ctx.calls, []);
});

test("基础科技未满时不升抵抗，金币不足或职业配置漂移时不跨组消费", async () => {
  const ctx = fixture();
  for (let id = 101; id < 108; id++) ctx.role.legionResearch[id] = 10;
  ctx.role.gold = 90;
  await upgradeResearch(ctx);
  assert.deepEqual(ctx.calls, [
    ["legion_research", { researchId: 108, isMax: true }],
  ]);
  assert.equal(ctx.role.legionResearch[108], 9);
  ctx.role.gold = 1e7;
  ctx.config.HeroConf[107].work = 6;
  await upgradeResearch(ctx);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.partials.length, 2);
});

test("科技核对有符号俱乐部编号、精确归属和军团币扣减", async () => {
  for (const id of [-38, "-38", "10000000000000001"]) {
    const ctx = fixture();
    ctx.role.legionId = id;
    ctx.role.items[1014].quantity = 2;
    await upgradeResearch(ctx);
    assert.equal(ctx.calls.length, 1);
    assert.equal(ctx.role.legionResearch[101], 1);
  }
  for (const mutate of [
    (next) => (next.legionId = "10000000000000000"),
    (next) => next.items[1014].quantity++,
  ]) {
    const ctx = fixture();
    ctx.role.legionId = "10000000000000001";
    ctx.mutate = mutate;
    await assert.rejects(upgradeResearch(ctx), /未确认/);
    assert.equal(ctx.calls.length, 1);
  }
});
