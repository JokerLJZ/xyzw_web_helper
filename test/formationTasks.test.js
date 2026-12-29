import { officialConfigFetch } from "./officialConfigFixture.js";
import assert from "node:assert/strict";
import test from "node:test";
import { createTasksItem } from "../src/utils/batch/tasksItem.js";

async function immediateTimers(run) {
  const originalTimer = globalThis.setTimeout, originalNow = Date.now;
  let time = 10000;
  globalThis.setTimeout = (fn, ms) => { time += ms; queueMicrotask(fn); return 0; };
  Date.now = () => time;
  try { await run(); } finally { globalThis.setTimeout = originalTimer; Date.now = originalNow; }
}
function fixture(early, failQueries = 0, upgrade = false, failAfterApplied = false, poor = false) {
  const ids = [223,202,204,110,104,106,116,112,312,210,217,107,117,101];
  const role = { lordWeaponId: 0, gold: 0, items: {}, lord: { level: 6000, order: 20 }, heroes: Object.fromEntries(ids.map(id => [id, { heroId: id, level: 900, order: 6, battleTeamSlot: -1 }])) };
  role.heroes[107].level = 6000; role.heroes[107].order = 20;
  const lineup = early ? [107, null, 223, 106] : [107,110,104,106,223];
  lineup.forEach((id, slot) => { if (id) role.heroes[id].battleTeamSlot = slot; });
  if (upgrade) { role.heroes[223].level = early ? 749 : 899; role.heroes[223].order = 5; role.gold = 1e12; role.items[1003] = { quantity: 1e6 }; }
  if (poor) { role.heroes[223].level = 1; role.heroes[223].order = 0; }
  const queries = [], commands = [], logs = [];
  const deps = {
    selectedTokens: { value: ["a"] }, tokens: { value: [{id:"a", name:"测试"}] },
    tokenStatus: { value: {} }, isRunning: { value: false }, shouldStop: { value: false }, currentRunningTokenId: { value: null },
    helperSettings: {}, batchSettings: {}, connectionQueue: {}, delayConfig: { action: 0 },
    ensureConnection: async () => {}, releaseConnectionSlot() {}, addLog: log => logs.push(log), message: { info() {}, success() {} },
    tokenStore: {
      closeWebSocketConnection() {},
      async sendGetRoleInfo(id, params, retryCount) {
        queries.push({ time: Date.now(), retryCount });
        if (failQueries-- > 0) throw new Error("200400 操作太快");
        return { role: structuredClone(role) };
      },
      async sendMessageWithPromise(id, cmd, params) {
        commands.push({ cmd, params });
        if (cmd === "hero_rebirth") {
          const hero = role.heroes[params.heroId];
          if (hero.battleTeamSlot >= 0) throw new Error("400100 - 已经上阵咸将");
          hero.level = 1;
          hero.order = 0;
        }
        else if (cmd === "lordweapon_changedefaultweapon") role.lordWeaponId = params.weaponId;
        else if (cmd === "hero_heroupgradelevel") role.heroes[params.heroId].level += params.upgradeNum;
        else if (cmd === "hero_heroupgradeorder") role.heroes[params.heroId].order++;
        else if (cmd === "hero_gobackbattle") {
          Object.values(role.heroes).find(hero => hero.battleTeamSlot === params.slot).battleTeamSlot = -1;
        } else if (cmd === "hero_gointobattle") role.heroes[params.heroId].battleTeamSlot = params.slot;
        else if (cmd === "hero_exchange") {
          const slot = role.heroes[params.heroId].battleTeamSlot;
          role.heroes[params.heroId].battleTeamSlot = -1;
          role.heroes[params.targetHeroId].battleTeamSlot = slot;
        } else throw new Error(`意外指令 ${cmd}`);
        if (failAfterApplied && commands.length === 1) throw new Error("请求超时");
        return { role: { heroes: structuredClone(role.heroes) } };
      },
    },
  };
  const tasks = createTasksItem(deps);
  return { role, queries, commands, logs, deps, tasks, run: () => early ? tasks.batchAdjustEarlyMainLevelFormation() : tasks.batchAdjustMainLevelFormation() };
}
for (const early of [true, false]) {
  const title = early ? "前期阵容" : "默认阵容";
  test(`${title}连续达标武将复用状态，仅初始与最终校验查询`, async () => immediateTimers(async () => {
    const f = fixture(early); await f.run();
    assert.equal(f.queries.length, 2);
    assert.equal(f.commands.length, 0);
    assert.equal(f.deps.tokenStatus.value.a, "completed");
  }));
  test(`${title}查询200400冷却6秒，关闭store的一秒重试`, async () => immediateTimers(async () => {
    const f = fixture(early, 1); await f.run();
    assert.equal(f.queries[1].time - f.queries[0].time, 6000);
    assert.ok(f.queries.every(q => q.retryCount === 2));
    assert.equal(f.deps.tokenStatus.value.a, "completed");
  }));
  test(`${title}培养后的状态传至下一个武将与布阵`, async () => immediateTimers(async () => {
    const f = fixture(early, 0, true); await f.run();
    assert.equal(f.queries.length, 3);
    assert.equal(f.commands.filter(c => c.cmd === "hero_heroupgradelevel").length, 1);
    assert.equal(f.deps.tokenStatus.value.a, "completed");
  }));
  test(`${title}写操作超时但已生效，不重复升级`, async () => immediateTimers(async () => {
    const f = fixture(early, 0, true, true); await f.run();
    assert.equal(f.commands.filter(c => c.cmd === "hero_heroupgradelevel").length, 1);
    assert.equal(f.deps.tokenStatus.value.a, "completed");
  }));
  test(`${title}资源不足仍调整阵容并报告部分完成`, async () => immediateTimers(async () => {
    const f = fixture(early, 0, false, false, true); await f.run();
    assert.equal(f.deps.tokenStatus.value.a, "completed");
    assert.ok(f.logs.some(log => log.type === "info" && log.message.includes("部分完成")));
    assert.ok(f.logs.some(log => log.message.includes("阵容已调整")));
  }));
  test(`${title}布阵超时但已下阵，复查后不重复下阵`, async () => immediateTimers(async () => {
    const f = fixture(early, 0, false, true);
    f.role.heroes[107].battleTeamSlot = 4;
    if (!early) f.role.heroes[223].battleTeamSlot = -1;
    await f.run();
    assert.equal(f.commands.filter(c => c.cmd === "hero_gobackbattle").length, 1);
    assert.equal(f.role.heroes[107].battleTeamSlot, 0);
    assert.equal(f.deps.tokenStatus.value.a, "completed");
  }));
  test(`${title}查询限速持续失败有限退出`, async () => immediateTimers(async () => {
    const f = fixture(early, 9); await f.run();
    assert.equal(f.queries.length, 4);
    assert.equal(f.commands.length, 0);
    assert.equal(f.deps.tokenStatus.value.a, "failed");
    assert.ok(f.logs.some(log => log.message.includes("状态查询失败")));
  }));
}

test("皮鞋任务换高星阵容后停止仍恢复默认站位，且不触发武将培养", async () => immediateTimers(async () => {
  const { readFile } = await import("node:fs/promises");
  const { bon } = await import("../src/utils/bonProtocol.js");
  const config = JSON.parse(await readFile(new URL("./fixtures/shoeToyConfig.json", import.meta.url), "utf8"));
  const f = fixture(false);
  f.role.statistics = { "lord:weapon:claim:open:reward": 1 };
  f.role.lordWeaponId = 2;
  f.role.lordWeapon = { 2: { level: 150, passiveSkill: {} } };
  Object.values(f.role.heroes).forEach(hero => { hero.star = [107, 110].includes(hero.heroId) ? 10 : 30; });
  const originalQuery = f.deps.tokenStore.sendGetRoleInfo;
  const syncTeam = () => {
    f.role.battleTeam = Object.fromEntries(Object.values(f.role.heroes).filter(hero => hero.battleTeamSlot >= 0).map(hero => [hero.battleTeamSlot, { heroId: hero.heroId }]));
  };
  f.deps.tokenStore.sendGetRoleInfo = async (...args) => { syncTeam(); return originalQuery(...args); };
  const originalSend = f.deps.tokenStore.sendMessageWithPromise;
  f.deps.tokenStore.sendMessageWithPromise = async (id, cmd, params) => {
    if (cmd === "system_getdatabundlever") return { dataBundleVer: "shoe-batch-test" };
    if (cmd === "lordweapon_get") return { role: {} };
    const response = await originalSend(id, cmd, params);
    if (cmd === "hero_exchange") f.deps.shouldStop.value = true;
    return response;
  };
  const fetcher = globalThis.fetch;
  globalThis.fetch = officialConfigFetch('shoe-batch-test',config);
  try { await createTasksItem(f.deps).batchUpgradeShoeToy(); }
  finally { globalThis.fetch = fetcher; }
  assert.equal(f.deps.tokenStatus.value.a, "stopped");
  for (const [slot, id] of [107, 110, 104, 106, 223].entries()) assert.equal(f.role.heroes[id].battleTeamSlot, slot);
  assert.ok(f.logs.some(log => log.message.includes("推图默认阵容已恢复并校验")));
  assert.ok(f.commands.every(row => ["hero_exchange", "hero_gointobattle", "hero_gobackbattle"].includes(row.cmd)));
}));

test("入门阵容固定站位，已达标时不升级主公或重生", async () => immediateTimers(async () => {
  const f = fixture(false);
  f.role.heroes[210].level = 750;
  await createTasksItem(f.deps).batchAdjustBeginnerFormation();
  assert.deepEqual([107,117,110,202,101].map(id => f.role.heroes[id].battleTeamSlot), [0,1,2,3,4]);
  assert.ok(f.commands.every(({cmd}) => !cmd.includes("upgrade") && !cmd.includes("rebirth")));
  assert.equal(f.deps.tokenStatus.value.a, "completed");
}));

test("入门阵容卸下玩具并确认角色状态", async () => immediateTimers(async () => {
  const f = fixture(false); f.role.lordWeaponId = 2;
  await createTasksItem(f.deps).batchAdjustBeginnerFormation();
  assert.equal(f.role.lordWeaponId, 0);
  assert.deepEqual(f.commands.filter(c => c.cmd === "lordweapon_changedefaultweapon").map(c => c.params), [{weaponId:0}]);
  assert.equal(f.deps.tokenStatus.value.a, "completed");
}));

test("入门阵容玩具卸下响应丢失时不重发", async () => immediateTimers(async () => {
  const f = fixture(false); f.role.lordWeaponId = 2;
  const original = f.deps.tokenStore.sendMessageWithPromise;
  f.deps.tokenStore.sendMessageWithPromise = async (...args) => {
    const result = await original(...args);
    if (args[1] === "lordweapon_changedefaultweapon") throw new Error("请求超时");
    return result;
  };
  await createTasksItem(f.deps).batchAdjustBeginnerFormation();
  assert.equal(f.commands.filter(c => c.cmd === "lordweapon_changedefaultweapon").length, 1);
  assert.equal(f.deps.tokenStatus.value.a, "failed");
}));

test("入门阵容吕布只升至2400级，四名辅助只升至750级", async () => immediateTimers(async () => {
  const f = fixture(false); f.role.gold = 1e12; f.role.items[1003] = {quantity:1e6};
  for (const id of [107,117,110,202,101]) {
    f.role.heroes[id].level = id === 107 ? 2399 : 749;
    f.role.heroes[id].order = id === 107 ? 12 : 5;
  }
  await createTasksItem(f.deps).batchAdjustBeginnerFormation();
  assert.deepEqual([107,117,110,202,101].map(id => f.role.heroes[id].level), [2400,750,750,750,750]);
  assert.equal(f.deps.tokenStatus.value.a, "completed");
}));

test("貂蝉Boss阵容将默认二号位替换为250级貂蝉", async () => immediateTimers(async () => {
  const f = fixture(false);
  f.role.heroes[210].level = 250;
  await f.tasks.batchAdjustDiaochanBossFormation();
  assert.equal(f.role.heroes[210].battleTeamSlot, 1);
  assert.equal(f.role.heroes[110].battleTeamSlot, -1);
  assert.equal(f.role.heroes[210].level, 250);
  assert.equal(f.commands.some(c => c.cmd === "hero_rebirth"), false);
}));

test("貂蝉超过250级先重置再升级，资源不足不虚报达标", async () => immediateTimers(async () => {
  const f = fixture(false);
  await f.tasks.batchAdjustDiaochanBossFormation();
  assert.equal(f.commands.filter(c => c.cmd === "hero_rebirth").length, 1);
  assert.equal(f.role.heroes[210].level, 1);
  assert.equal(f.role.heroes[110].battleTeamSlot, 1);
  assert.equal(f.deps.tokenStatus.value.a, "failed");
  assert.ok(f.logs.some(log => log.message.includes("貂蝉未确认达到250级")));
}));

test("已上阵的900级貂蝉先下阵再重置，升到250级后回到二号位", async () => immediateTimers(async () => {
  const f = fixture(false, 0, false, true);
  f.role.heroes[110].battleTeamSlot = -1;
  f.role.heroes[210].battleTeamSlot = 1;
  f.role.gold = 1e12;
  f.role.items[1003] = { quantity: 1e6 };
  await f.tasks.batchAdjustDiaochanBossFormation();
  assert.deepEqual(f.commands.slice(0, 2), [
    { cmd: "hero_gobackbattle", params: { slot: 1 } },
    { cmd: "hero_rebirth", params: { heroId: 210 } },
  ]);
  assert.equal(f.commands.filter(c => c.cmd === "hero_gobackbattle").length, 1);
  assert.deepEqual(f.commands.at(-1), { cmd: "hero_gointobattle", params: { heroId: 210, slot: 1 } });
  assert.equal(f.role.heroes[210].level, 250);
  assert.equal(f.role.heroes[210].battleTeamSlot, 1);
  assert.equal(f.deps.tokenStatus.value.a, "completed");
}));

test("貂蝉下阵未确认时停止本账号，保留原阵容", async () => immediateTimers(async () => {
  const f = fixture(false);
  f.role.heroes[110].battleTeamSlot = -1;
  f.role.heroes[210].battleTeamSlot = 1;
  f.deps.tokenStore.sendMessageWithPromise = async (_id, cmd, params) => {
    f.commands.push({ cmd, params });
    return {};
  };
  await f.tasks.batchAdjustDiaochanBossFormation();
  assert.deepEqual(f.commands, [{ cmd: "hero_gobackbattle", params: { slot: 1 } }]);
  assert.equal(f.role.heroes[210].level, 900);
  assert.equal(f.deps.tokenStatus.value.a, "failed");
  assert.ok(f.logs.some(log => log.message.includes("貂蝉下阵未确认")));
}));

test("主公升级先下阵重置一次，按回收后的库存进阶升级", async () => immediateTimers(async () => {
  const f = fixture(false);
  f.role.lord = { level: 5500, order: 18 };
  const send = f.deps.tokenStore.sendMessageWithPromise;
  f.deps.tokenStore.sendMessageWithPromise = async (id, cmd, params) => {
    if (cmd.startsWith("hero_lord")) {
      f.commands.push({ cmd, params });
      if (cmd === "hero_lordupgradeorder") f.role.lord.order++;
      else f.role.lord.level += params.upgradeNum;
      return {};
    }
    const result = await send(id, cmd, params);
    if (cmd === "hero_rebirth") {
      f.role.gold = 1e14;
      f.role.items[1003] = { quantity: 1e7 };
    }
    return result;
  };
  await f.tasks.batchResetHeroAndUpgradeLord();
  assert.deepEqual(f.commands.slice(0, 2), [
    { cmd: "hero_gobackbattle", params: { slot: 0 } },
    { cmd: "hero_rebirth", params: { heroId: 107 } },
  ]);
  assert.equal(f.commands[2]?.cmd, "hero_lordupgradeorder");
  assert.equal(f.role.lord.level, 6000);
  assert.equal(f.commands.filter(c => c.cmd === "hero_rebirth").length, 1);
}));

test("并列最高优先未上阵，资源不足不重置第二人", async () => immediateTimers(async () => {
  const f = fixture(false);
  f.role.lord.level = 5999;
  f.role.heroes[101].level = 6000;
  await f.tasks.batchResetHeroAndUpgradeLord();
  assert.deepEqual(f.commands, [{ cmd: "hero_rebirth", params: { heroId: 101 } }]);
}));

test("主公已达标、旧计划和唯一上阵英雄均不重置", async () => immediateTimers(async () => {
  const f = fixture(false);
  await f.tasks.batchResetHeroAndUpgradeLord();
  f.role.lord.level = 5999;
  await f.tasks.batchUpgradeLordTo6000();
  f.role.heroes = { 107: f.role.heroes[107] };
  await f.tasks.batchResetHeroAndUpgradeLord();
  assert.deepEqual(f.commands, []);
  assert.ok(f.logs.some(log => log.message.includes("唯一上阵")));
}));
