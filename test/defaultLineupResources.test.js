import assert from "node:assert/strict";
import test from "node:test";
import {
  inspectResources,
  openAndRecruit,
  promote,
  promoteRemaining,
} from "../src/utils/defaultLineup/resources.js";

const red = [107, 104, 116, 106, 110];
function session() {
  const config = {
    HeroConf: {},
    HeroStarSpend: {
      3: { starSpend: [8, 8, 40] },
      2: { starSpend: [8, 8, 40] },
    },
    ItemConf: {
      3001: { type: 5, params: [0, 14400] },
      3007: { type: 5, params: [1, 20] },
      3011: { type: 5, params: [1, 41] },
      3201: { type: 5, params: [2, 3] },
      3302: { type: 5, params: [2, 6] },
      5292: { type: 2, params: [1, 58], changePackTime: 200 },
    },
    PackConf: { 20: {}, 41: {}, 58: {} },
    ConstantConf: { openPackNumUplimit: 999 },
    ActFestivalConf: { 1: { itemId: 5292, start: 100, end: 200 } },
  };
  const role = { items: {}, heroes: {} };
  const calls = [],
    messages = [];
  for (const id of [...red, 210, 314]) {
    const color = red.includes(id) ? 3 : 2;
    config.HeroConf[id] = {
      id,
      color,
      star: 3,
      heroFragmentId: id,
      heroFragmentNumber: color === 3 ? 8 : 4,
    };
    if (color === 3) role.heroes[id] = { heroId: id, star: 0 };
  }
  for (const [packId, ids] of [
    [3, [116, 104, 106, 110, 107]],
    [6, [201, 210]],
  ]) {
    config.PackConf[packId] = {
      diamondPackRewardWeight: ids.map((itemId) => ({
        type: 3,
        value: 1,
        itemId,
      })),
    };
  }
  function add(itemId, amount) {
    const quantity = (ctx.role.items[itemId]?.quantity ?? 0) + amount;
    assert.ok(quantity >= 0);
    if (quantity === 0) delete ctx.role.items[itemId];
    else ctx.role.items[itemId] = { quantity };
  }
  const ctx = {
    role,
    config,
    calls,
    messages,
    add,
    now: () => 201000,
    stop: () => false,
    log: (text) => messages.push(text),
    partial: (text) => messages.push(text),
    async write(command, params, verify, beforeSend) {
      await beforeSend?.();
      if (ctx.stop()) throw new Error("停止");
      const before = ctx.role;
      ctx.role = structuredClone(before);
      const { itemId, number, index, heroId } = params;
      calls.push({ command, ...params });
      if (command === "item_openpack") {
        add(itemId, -number);
        if (itemId === 3007) add(110, 5);
        if (itemId === 5292) add(3011, 2);
        if (itemId === 3201 || itemId === 3302) {
          const pack = config.PackConf[config.ItemConf[itemId].params[1]];
          add(pack.diamondPackRewardWeight[index].itemId, number);
        }
      } else if (command === "hero_synthetic") {
        add(itemId, -config.HeroConf[itemId].heroFragmentNumber);
        ctx.role.heroes[itemId] = { heroId: itemId, star: 0 };
      } else if (command === "hero_heroupgradestar") {
        const { color } = config.HeroConf[heroId];
        add(
          heroId,
          -config.HeroStarSpend[color].starSpend[
            ctx.role.heroes[heroId].star++
          ],
        );
      } else assert.fail(command);
      ctx.alter?.(ctx.role, before);
      if (!verify(ctx.role, before, null)) throw new Error("回查失败");
    },
  };
  return ctx;
}

test("默认阵容只开可直接使用的礼包，保留自选箱、活动货币、宠物蛋和未知物品", async () => {
  const ctx = session();
  ctx.config.ItemConf[3505] = { type: 5, params: [2, 20] };
  ctx.config.ItemConf[39001] = { type: 5, params: [1, 20] };
  ctx.config.ItemConf[6001] = { type: 2, params: [1, 89], changePackTime: 0 };
  for (const itemId of [3001, 3505, 39001, 6001, 5999, 5292])
    ctx.add(itemId, 1);
  ctx.add(3011, 1000);
  const preview = inspectResources(ctx.role, ctx.config, 200000);
  assert.deepEqual(preview.packs, [
    { itemId: 3001, quantity: 1 },
    { itemId: 3011, quantity: 1000 },
  ]);
  assert.deepEqual(
    preview.skipped.map((x) => x.itemId),
    [3505, 5292, 5999, 6001, 39001],
  );
  assert.equal(ctx.calls.length, 0);
  assert.equal(await openAndRecruit(ctx), true);
  assert.deepEqual(
    ctx.calls.map((c) => [c.itemId, c.number]),
    [
      [3001, 1],
      [3011, 999],
      [3011, 1],
      [5292, 1],
      [3011, 2],
    ],
  );
  assert.deepEqual(Object.keys(ctx.role.items), [
    "3505",
    "5999",
    "6001",
    "39001",
  ]);
  await openAndRecruit(ctx);
  assert.equal(ctx.calls.length, 5);
});

test("服务器时间未知、活动当期或发送前进入新活动，均不消耗对应物品", async () => {
  const ctx = session();
  ctx.add(5292, 3);
  ctx.config.ActFestivalConf[2] = { itemId: 5292, start: 250, end: 360 };
  for (const now of [NaN, 150000, 250000]) {
    ctx.now = () => now;
    await openAndRecruit(ctx);
    assert.equal(ctx.calls.length, 0);
  }
  let reads = 0;
  ctx.now = () => (++reads === 1 ? 201000 : 250000);
  await assert.rejects(openAndRecruit(ctx), /5292|活动/);
  assert.equal(ctx.calls.length, 0);
});

test("开包后按实际库存补齐五将，红碎不足时完全不换也不合成", async () => {
  const ctx = session();
  delete ctx.role.heroes[110];
  delete ctx.role.heroes[116];
  ctx.add(3007, 1);
  ctx.add(116, 6);
  ctx.add(3201, 4);
  const preview = inspectResources(ctx.role, ctx.config);
  assert.deepEqual([preview.missing, preview.red, preview.orange], [10, 4, 0]);
  assert.equal(await openAndRecruit(ctx), false);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.role.items[3201].quantity, 4);
  ctx.add(3201, 1);
  assert.equal(await openAndRecruit(ctx), true);
  assert.deepEqual(ctx.calls.slice(1), [
    { command: "item_openpack", itemId: 3201, number: 2, index: 0 },
    { command: "hero_synthetic", itemId: 116 },
    { command: "item_openpack", itemId: 3201, number: 3, index: 3 },
    { command: "hero_synthetic", itemId: 110 },
  ]);
  assert.ok(red.every((id) => ctx.role.heroes[id]));
});

test("当前将差下一星时保留红碎，后续武将仍可用足够的专属碎片", async () => {
  const ctx = session();
  ctx.add(3201, 14);
  ctx.add(107, 3);
  ctx.add(116, 8);
  await promote(ctx);
  assert.deepEqual(
    ctx.calls
      .filter((c) => c.command === "item_openpack")
      .map((c) => [c.index, c.number]),
    [
      [4, 5],
      [4, 8],
    ],
  );
  assert.deepEqual(
    red.map((id) => ctx.role.heroes[id].star),
    [2, 0, 1, 0, 0],
  );
  assert.equal(ctx.role.items[3201].quantity, 1);
  const count = ctx.calls.length;
  await promote(ctx);
  assert.equal(ctx.calls.length, count);
});

test("红碎按吕布诸葛公孙太史黄月英依次升满，橙碎只合成并升星貂蝉", async () => {
  const ctx = session();
  ctx.add(3201, 299);
  ctx.add(3302, 63);
  ctx.add(210, 2);
  await promote(ctx);
  assert.deepEqual(
    ctx.calls
      .filter((c) => c.command === "hero_heroupgradestar")
      .map((c) => c.heroId),
    [
      107, 107, 107, 104, 104, 104, 116, 116, 116, 106, 106, 106, 110, 110, 110,
      210, 210, 210,
    ],
  );
  assert.deepEqual(
    ctx.calls.filter((c) => c.itemId === 3302).map((c) => [c.index, c.number]),
    [
      [1, 2],
      [1, 8],
      [1, 8],
      [1, 40],
    ],
  );
  assert.equal(ctx.role.items[3201].quantity, 19);
  assert.equal(ctx.role.items[3302].quantity, 5);
});

test("自动升星图鉴只使用专属碎片，合成成本按配置识别", async () => {
  const ctx = session();
  ctx.add(314, 12);
  ctx.add(3302, 100);
  ctx.add(3201, 100);
  ctx.add(107, 8);
  await promoteRemaining(ctx);
  assert.equal(ctx.role.heroes[314].star, 1);
  assert.equal(ctx.role.heroes[107].star, 1);
  assert.equal(ctx.role.items[3201].quantity, 100);
  assert.equal(ctx.role.items[3302].quantity, 100);
  assert.ok(!ctx.role.heroes[210]);
});

test("异常奖励配置、库存不完整、未知写入结果不继续消耗", async () => {
  const ctx = session();
  ctx.add(3201, 30);
  ctx.config.PackConf[3].diamondPackRewardWeight[4].value = 2;
  await assert.rejects(promote(ctx), /碎片|礼包/);
  assert.equal(ctx.calls.length, 0);
  ctx.config.PackConf[3].diamondPackRewardWeight[4].value = 1;
  ctx.alter = (role) => {
    delete role.items[107];
  };
  await assert.rejects(promote(ctx), /回查/);
  assert.equal(ctx.calls.length, 1);
  delete ctx.role.items;
  assert.throws(() => inspectResources(ctx.role, ctx.config), /仓库|库存/);
});

test("兑换后用户停止，再次进入用已有专属碎片，不重复兑换", async () => {
  const ctx = session();
  ctx.add(3201, 8);
  ctx.stop = () => ctx.calls.length === 1;
  await assert.rejects(promote(ctx), /停止/);
  assert.equal(ctx.calls.length, 1);
  ctx.stop = () => false;
  await promote(ctx);
  assert.deepEqual(
    ctx.calls.map((c) => c.command),
    ["item_openpack", "hero_heroupgradestar"],
  );
});

test("任一待合成将的兑换项缺失，全队保留红碎", async () => {
  const ctx = session();
  delete ctx.role.heroes[107];
  delete ctx.role.heroes[110];
  ctx.config.PackConf[3].diamondPackRewardWeight.splice(3, 1);
  ctx.add(3201, 20);
  await assert.rejects(openAndRecruit(ctx), /黄月英/);
  assert.equal(ctx.calls.length, 0);
});

test("同样的可开礼包库存再次出现，不循环发送", async () => {
  const ctx = session();
  ctx.add(3001, 1);
  ctx.alter = (role) => {
    if (ctx.calls.at(-1).itemId === 3001) role.items[3011] = { quantity: 1 };
    else role.items[3001] = { quantity: 1 };
  };
  await assert.rejects(openAndRecruit(ctx), /循环/);
  assert.deepEqual(
    ctx.calls.map((c) => c.itemId),
    [3001, 3011],
  );
});

test("读取配置内的单次上限，出现未证实升星时不再发送", async () => {
  const ctx = session();
  ctx.config.ConstantConf.openPackNumUplimit = 5;
  ctx.add(3201, 30);
  ctx.alter = (role, before) => {
    if (ctx.calls.at(-1).command === "hero_heroupgradestar")
      role.heroes = before.heroes;
  };
  await assert.rejects(promote(ctx), /回查/);
  assert.deepEqual(
    ctx.calls.map((c) => c.number ?? c.heroId),
    [5, 3, 107],
  );
});

test("库存及武将为 Map 时正确列出碎片，无法识别的数量在预览时拒绝", () => {
  const ctx = session();
  ctx.role.heroes = new Map(
    red.slice(1).map((id) => [id, ctx.role.heroes[id]]),
  );
  ctx.role.items = new Map([
    [107, { quantity: 3 }],
    ["3201", { count: 8 }],
    [3302, 5],
  ]);
  const preview = inspectResources(ctx.role, ctx.config);
  assert.deepEqual([preview.red, preview.orange, preview.missing], [8, 5, 5]);
  assert.deepEqual(preview.packs, []);
  ctx.role.items.set(107, { quantity: -1 });
  assert.throws(() => inspectResources(ctx.role, ctx.config), /数量/);
});
