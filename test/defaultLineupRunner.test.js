import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import {
  previewDefaultLineup,
  runDefaultLineup,
} from "../src/utils/defaultLineup/runner.js";
import { openLineupSession } from "../src/utils/defaultLineup/session.js";
import { createDefaultLineupBatch } from "../src/utils/defaultLineup/batch.js";
import { ORDER, SLOTS } from "../src/utils/defaultLineup/rules.js";

const options = { diamondBudget: 0, transformLimit: 20, petMaxColor: 4 };
const now = Date.UTC(2027, 0, 2);
const active = { type: 12, openTime: now - 1000, endTime: now + 1000 };

function fixture() {
  const role = {
    roleId: 37,
    serverName: "8服",
    heroes: {},
    items: {},
    lord: { level: 6000, order: 19 },
    petData: { pets: {} },
    book: { bookPoint: 0, bookLastReward: 0 },
    gold: 1e9,
    diamond: 2,
    legionId: 0,
    legionResearch: {},
    battleTeam: {},
  };
  const config = {
    version: "demo",
    HeroConf: {},
    ItemConf: { 3001: { type: 5, params: [0, 14400] } },
    HeroStarSpend: {
      3: { starSpend: Array(30).fill(8) },
      2: { starSpend: Array(30).fill(8) },
    },
    ConstantConf: {
      openPackNumUplimit: 999,
      quenchCostNum: 100,
      quenchCostId: 1022,
      trumpUnlock: 701,
    },
    SkinConf: {},
    BookStageConf: { 1: { id: 1, stage: 20 } },
  };
  for (const heroId of [...SLOTS, 210]) {
    const slot = SLOTS.indexOf(heroId);
    if (slot >= 0) role.battleTeam[slot] = { heroId };
    role.heroes[heroId] = {
      heroId,
      level: heroId === 116 ? 750 : 6000,
      order: 19,
      star: 30,
      bookStar: 30,
      battleTeamSlot: slot,
      isActive: true,
      awakeSkill: [true, true, true],
      equipment: {},
    };
    config.HeroConf[heroId] = {
      heroFragmentId: heroId,
      heroFragmentNumber: 8,
      star: 30,
      color: heroId === 210 ? 2 : 3,
      awakeActiveCondition: 22,
      awakePassiveCondition: [25, 27, 30],
    };
  }
  const client = { getServerTime: () => now };
  const calls = [],
    writes = [],
    logs = [];
  const state = {
    market: [],
    stopped: false,
    client,
    role,
    config,
    calls,
    writes,
    logs,
  };
  state.store = {
    getWebSocketClient: () => state.client,
    getWebSocketStatus: () => "connected",
    async sendMessageWithPromise(id, cmd, params) {
      assert.equal(id, "a");
      calls.push(cmd);
      if (cmd === "role_getroleinfo") return { role: structuredClone(role) };
      if (cmd === "activity_get")
        return { activity: { activity: state.market } };
      if (cmd === "system_getdatabundlever")
        return { dataBundleVer: config.version };
      writes.push([cmd, params]);
      if (state.handle) return state.handle(cmd, params);
      throw Error("unexpected " + cmd);
    },
  };
  state.deps = {
    account: { id: "a", roleId: 37, server: "8服", name: "测试" },
    store: state.store,
    stop: () => state.stopped,
    log: (text) => logs.push(text),
    loadConfig: async () => config,
    gate: async (_, run) => run(),
    wait: async () => {},
  };
  state.preview = () => previewDefaultLineup(state.deps);
  state.run = (proof) => runDefaultLineup(state.deps, { ...options, proof });
  return state;
}

test("预览只有三次查询且不返回角色原文，全部达标时重复执行无消耗", async () => {
  const f = fixture();
  const a = await f.preview();
  assert.deepEqual(f.calls, [
    "role_getroleinfo",
    "system_getdatabundlever",
    "activity_get",
  ]);
  assert.match(a.proof, /^[0-9a-f]{64}$/);
  assert.equal(a.role, undefined);
  assert.ok(!JSON.stringify(a).includes("roleId"));
  assert.deepEqual((await f.run(a.proof)).reasons, ["未加入俱乐部，跳过科技"]);
  assert.equal((await f.run(a.proof)).writes, 0);
  assert.deepEqual(f.writes, []);
});

test("预览忽略对象字段顺序，保留数值类型和技能槽顺序", async () => {
  const f = fixture();
  f.role.heroes[107].skin = { 1: { expiration: -1, active: true } };
  f.role.heroes[107].awakeSkill = [true, true, false];
  const { proof } = await f.preview();
  f.role.book = { bookLastReward: 0, bookPoint: 0 };
  f.role.heroes[107].skin = { 1: { active: true, expiration: -1 } };
  assert.equal((await f.preview()).proof, proof);
  f.role.heroes[107].awakeSkill.reverse();
  await assert.rejects(f.run(proof), /重新预览/);
  f.role.heroes[107].awakeSkill.reverse();
  f.role.book.bookPoint = "0";
  await assert.rejects(f.run(proof), /重新预览/);
  assert.deepEqual(f.writes, []);
});

test("开包后红碎仍不足时，保留已核对的进度并跳过组队", async () => {
  const f = fixture();
  delete f.role.heroes[110];
  delete f.role.battleTeam[1];
  f.role.items[3001] = { quantity: 1 };
  f.handle = () => {
    delete f.role.items[3001];
    return {};
  };
  const result = await f.run((await f.preview()).proof);
  assert.equal(result.status, "skipped");
  assert.match(result.reasons.join(" "), /已核对1次.*还缺8片/);
  assert.deepEqual(
    f.writes.map(([cmd]) => cmd),
    ["item_openpack"],
  );
  assert.equal((await f.run((await f.preview()).proof)).writes, 0);
});

test("预览无写权限，拒绝身份错配、预算越界和任意命令", async () => {
  const f = fixture();
  const session = await openLineupSession(f.deps);
  assert.equal(session.ctx.write, undefined);
  await assert.rejects(session.ctx.read("hero_exchange"), /只允许查询/);
  assert.throws(() => session.authorize({ ...options, diamondBudget: -1 }));
  assert.throws(() => session.authorize({ ...options, transformLimit: 21 }));
  assert.throws(() => session.authorize({ ...options, petMaxColor: 7 }));
  f.role.roleId++;
  await assert.rejects(f.preview(), /区服/);
  f.role.roleId--;
  f.role.serverName = "9服";
  await assert.rejects(f.preview(), /区服/);
  assert.equal(f.writes.length, 0);
});

test("预览与执行之间状态变更，逐项拒绝旧确认，允许自然积累的金币", async () => {
  for (const mutate of [
    (f) => (f.role.items[107] = { quantity: 9 }),
    (f) => (f.role.items[3201] = { quantity: 9 }),
    (f) => (f.role.items[3001] = { quantity: 1 }),
    (f) => (f.role.heroes[110].equipment[1] = { quenchTimes: 5 }),
    (f) => f.role.heroes[107].star--,
    (f) => (f.role.heroes[104].isActive = false),
    (f) => (f.role.heroes[107].trumpId = 3),
    (f) => f.role.diamond++,
    (f) => (f.role.petData.pets[1] = { uId: "new", petId: 101, level: 1 }),
    (f) => (f.role.legionResearch[101] = 1),
    (f) => (f.market = [active]),
    (f) => (f.config.version = "next"),
  ]) {
    const f = fixture();
    const { proof } = await f.preview();
    mutate(f);
    await assert.rejects(f.run(proof), /重新预览/);
    assert.deepEqual(f.writes, []);
  }
  const f = fixture();
  const { proof } = await f.preview();
  f.role.gold++;
  assert.equal((await f.run(proof)).writes, 0);
});

test("预览覆盖未拥有的专属碎片，无法补齐时不拆阵或挪用万能碎片", async () => {
  const f = fixture();
  delete f.role.heroes[110];
  delete f.role.battleTeam[1];
  f.role.items[110] = { quantity: 4 };
  const preview = await f.preview();
  assert.equal(preview.missing, 4);
  f.role.items[110].quantity++;
  await assert.rejects(f.run(preview.proof), /重新预览/);
  const result = await f.run((await f.preview()).proof);
  assert.match(result.reasons[0], /还缺3片/);
  assert.deepEqual(f.writes, []);
});

test("开包超时只回读一次，已生效不再发，未能证明就待核实", async () => {
  for (const applied of [true, false]) {
    const f = fixture();
    f.role.items[3001] = { quantity: 2 };
    f.handle = () => {
      if (applied) delete f.role.items[3001];
      throw Error("timeout");
    };
    const run = f.run((await f.preview()).proof);
    if (applied) assert.equal((await run).writes, 1);
    else await assert.rejects(run, (err) => err.uncertain === true);
    assert.equal(f.calls.at(-1), "role_getroleinfo");
    assert.deepEqual(f.writes, [
      ["item_openpack", { itemId: 3001, number: 2, index: 0 }],
    ]);
  }
});

test("停止后仅核对在途操作，连接或身份改变时禁止继续", async () => {
  for (const mode of ["stop", "socket", "identity", "refused", "unsent"]) {
    const f = fixture();
    f.role.items[3001] = { quantity: 1 };
    f.role.heroes[107].isActive = false;
    f.handle = () => {
      if (mode === "unsent") {
        f.stopped = true;
        throw Object.assign(Error("批次已停止"), { beforeSend: true });
      }
      if (mode === "refused") return { code: 1001 };
      delete f.role.items[3001];
      if (mode === "stop") f.stopped = true;
      if (mode === "socket") f.client = {};
      if (mode === "identity") f.role.roleId++;
      return {};
    };
    const run = f.run((await f.preview()).proof);
    if (mode === "stop") {
      assert.equal((await run).status, "stopped");
      assert.equal(f.calls.at(-1), "role_getroleinfo");
    } else if (mode === "unsent") {
      assert.equal((await run).status, "stopped");
      assert.equal(f.calls.at(-1), "item_openpack");
    } else if (mode === "refused") await assert.rejects(run, /被拒绝/);
    else await assert.rejects(run, (err) => err.uncertain === true);
    assert.equal(f.writes.length, 1);
  }
});

test("宠物合成、五将觉醒、武将鱼灵和皮肤图鉴奖励都按回读状态收尾", async () => {
  const f = fixture();
  const { role, config } = f;
  role.petData.pets = {
    1: { slot: 1, uId: "p1", level: 1, isLocked: false, petId: 101 },
    2: { slot: 2, uId: "p2", level: 1, isLocked: false, petId: 102 },
    3: { slot: 3, uId: "p3", level: 2, isLocked: true, petId: 101 },
  };
  role.artifactBooks = { 1201: { artifactId: 12011, claimedStar: 0 } };
  role.heroes[107].skin = { 101: { expiration: -1 } };
  config.SkinConf[101] = { id: 101, heroId: 107, isBook: true, bookPoint: 20 };
  for (const id of ORDER) role.heroes[id].isActive = false;
  role.heroes[104].bookStar--;
  role.heroes[107].awakeSkill[2] = false;
  f.handle = (cmd, p) => {
    if (cmd === "pet_merge") {
      delete role.petData.pets[p.fromSlotUId.slot];
      return { isSuccess: false };
    }
    if (cmd === "hero_skillawake") {
      const hero = role.heroes[p.heroId];
      if (p.index === -1) hero.isActive = true;
      else hero.awakeSkill[p.index] = true;
    }
    if (cmd === "book_upgradeartifact")
      role.artifactBooks[p.artifactId].claimedStar++;
    if (cmd === "book_upgrade") role.heroes[p.heroId].bookStar++;
    if (cmd === "book_claimskinpoint") {
      role.skinBook = { [p.skinId]: true };
      role.book.bookPoint += 20;
    }
    if (cmd === "book_claimpointreward") role.book.bookLastReward++;
    return {};
  };
  const result = await f.run((await f.preview()).proof);
  assert.equal(result.writes, 11);
  assert.equal(f.writes[0][0], "pet_merge");
  assert.deepEqual(
    f.writes.slice(1, 7).map(([, p]) => [p.heroId, p.index]),
    [
      [107, -1],
      [107, 2],
      [104, -1],
      [116, -1],
      [106, -1],
      [110, -1],
    ],
  );
  assert.deepEqual(
    f.writes.slice(7).map(([cmd]) => cmd),
    [
      "book_upgradeartifact",
      "book_upgrade",
      "book_claimskinpoint",
      "book_claimpointreward",
    ],
  );
  assert.ok(role.petData.pets[3].isLocked);
  assert.equal((await f.run((await f.preview()).proof)).writes, 0);
});

test("上游只清理自己获得的槽位，预览错误和取消时均释放批次", async () => {
  for (const owned of [true, false]) {
    const calls = [];
    const isRunning = { value: false };
    const batch = createDefaultLineupBatch({
      tokens: { value: [{ id: "a", name: "测试" }] },
      isRunning,
      currentRunningTokenId: { value: null },
      shouldStop: { value: false },
      tokenStore: {
        getWebSocketClient: () => null,
        closeWebSocketConnectionAsync: async () => calls.push("close"),
      },
      releaseConnectionSlot: () => calls.push("release"),
      ensureConnection: async (_, retries, onSlotChange, opts) => {
        assert.equal(opts.readOnly, true);
        onSlotChange(owned);
        opts.beforeConnect();
        return {};
      },
    });
    await assert.rejects(
      batch.preview("a", () => false),
      /连接已断开/,
    );
    assert.deepEqual(calls, owned ? ["close", "release"] : []);
    assert.equal(isRunning.value, false);
  }
});

test("Map 与对象形式的预览一致，库存、英雄、棋盘和图鉴变化会使原确认失效", async () => {
  const f = fixture();
  f.role.items = { 3201: { quantity: 4 } };
  f.role.skinBook = { 8: true };
  f.role.legionResearch = { 101: 1 };
  const normal = await f.preview();
  const records = (data) =>
    new Map(Object.entries(data).map(([k, v]) => [Number(k), v]));
  for (const key of [
    "items",
    "heroes",
    "legionResearch",
    "skinBook",
    "battleTeam",
  ])
    f.role[key] = records(f.role[key]);
  f.role.petData.pets = new Map();
  assert.deepEqual(await f.preview(), normal);
  for (const mutate of [
    () => (f.role.items.get(3201).quantity = 9),
    () => (f.role.heroes.get(107).awakeSkill[1] = false),
    () => (f.role.heroes.get(110).skin = new Map([[1, { expiration: -1 }]])),
    () => f.role.legionResearch.set(101, 2),
    () => f.role.skinBook.set(9, true),
    () => f.role.petData.pets.set(1, { uId: "p", petId: 107, level: 1 }),
    () => (f.role.petData.unlockedSlot = 8),
  ]) {
    const { proof } = await f.preview();
    mutate();
    await assert.rejects(f.run(proof), /重新预览/);
    assert.deepEqual(f.writes, []);
  }
  assert.equal((await f.preview()).red, 9);
  f.role.items.set("3201", { quantity: 10 });
  await assert.rejects(f.preview(), /重复编号/);
});

test("定时健康检查不释放正在执行或清理连接的默认阵容", async () => {
  const view = readFileSync(
    new URL("../src/views/BatchDailyTasks.vue", import.meta.url),
    "utf8",
  );
  const check = view.match(/const healthCheck = \(\) => \{[\s\S]*?\n\};/)[0];
  const isRunning = { value: false };
  const shouldStop = { value: false };
  const pending = Promise.withResolvers();
  const cleanup = Promise.withResolvers();
  const calls = [];
  const lineupBatch = createDefaultLineupBatch({
    tokens: { value: [{ id: "a" }, { id: "b" }] },
    isRunning,
    shouldStop,
    currentRunningTokenId: { value: null },
    tokenStatus: { value: {} },
    tokenStore: {
      closeWebSocketConnectionAsync: () => cleanup.promise,
    },
    releaseConnectionSlot: () => calls.push("release"),
    ensureConnection: async (id, _, onSlot, opts) => {
      calls.push(id);
      onSlot(true);
      await pending.promise;
      opts.beforeConnect();
    },
    message: { warning() {}, error() {} },
    addLog() {},
  });
  const healthCheck = runInNewContext(check + "\nhealthCheck", {
    isRunning,
    lineupBatch,
    intervalId: { value: 1 },
    lastTaskExecution: Date.now() - 660000,
    batchSettings: {},
    addLog() {},
  });
  const request = { approvals: [{ id: "a" }, { id: "b" }] };
  assert.equal(lineupBatch.submit(request), true);
  healthCheck();
  assert.equal(isRunning.value, true);
  assert.equal(lineupBatch.submit(request), false);
  const unmount = runInNewContext(
    view.match(/onBeforeUnmount\(\(\) => \{[\s\S]*?\n\}\);/)[0],
    {
      onBeforeUnmount: (fn) => fn,
      lineupBatch,
      shouldStop,
      countdownInterval: null,
      intervalId: { value: null },
      healthCheckInterval: null,
      $emit: { off() {} },
      document: { removeEventListener() {} },
      handleVisibilityLogScroll() {},
      handleTokenRefreshWaiting() {},
    },
  );
  unmount();
  assert.equal(shouldStop.value, true);
  pending.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  healthCheck();
  assert.equal(isRunning.value, true);
  cleanup.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["a", "release"]);
  assert.equal(isRunning.value, false);
  isRunning.value = true;
  healthCheck();
  assert.equal(isRunning.value, false);
  shouldStop.value = false;
  unmount();
  assert.equal(shouldStop.value, false);
});

test("上游提交立即返回，等待连接期间停止只释放已获得的连接，不处理下一账号", async () => {
  const calls = [];
  const isRunning = { value: false },
    shouldStop = { value: false },
    tokenStatus = { value: {} };
  const currentRunningTokenId = { value: null };
  let resume;
  const pending = new Promise((resolve) => {
    resume = resolve;
  });
  const batch = createDefaultLineupBatch({
    tokens: {
      value: [
        { id: "a", name: "甲" },
        { id: "b", name: "乙" },
      ],
    },
    isRunning,
    shouldStop,
    tokenStatus,
    currentRunningTokenId,
    tokenStore: {
      closeWebSocketConnectionAsync: async (id) => calls.push("close " + id),
    },
    releaseConnectionSlot: () => calls.push("release"),
    ensureConnection: async (id, retries, onSlot, opts) => {
      calls.push(id);
      onSlot(true);
      await pending;
      opts.beforeConnect();
      calls.push("unexpected");
    },
    addLog() {},
    message: {
      warning: () => calls.push("busy"),
      error: () => calls.push("error"),
    },
  });
  const request = {
    ...options,
    approvals: [
      { id: "a", proof: "a".repeat(64) },
      { id: "b", proof: "b".repeat(64) },
    ],
  };
  assert.equal(batch.submit(request), true);
  assert.equal(isRunning.value, true);
  assert.equal(currentRunningTokenId.value, "a");
  assert.equal(batch.submit(request), false);
  shouldStop.value = true;
  resume();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["a", "busy", "close a", "release"]);
  assert.equal(isRunning.value, false);
  assert.deepEqual(tokenStatus.value, { a: "stopped", b: "stopped" });
  assert.equal(currentRunningTokenId.value, null);
});

test("周活动不可读时不发送水晶请求，后续觉醒仍可完成", async () => {
  const f = fixture();
  f.role.heroes[107].isActive = false;
  const send = f.store.sendMessageWithPromise;
  f.store.sendMessageWithPromise = (...args) => {
    if (args[1] === "activity_get") throw Error("timeout");
    return send(...args);
  };
  f.handle = () => {
    f.role.heroes[107].isActive = true;
    return {};
  };
  const preview = await f.preview();
  assert.equal(preview.market, false);
  assert.equal(preview.lineup.length, 5);
  assert.equal((await f.run(preview.proof)).writes, 1);
  assert.deepEqual(f.writes, [["hero_skillawake", { heroId: 107, index: -1 }]]);
});

test("登录回包自动修改账号区服时仍按连接前的身份核对", async () => {
  const f = fixture();
  const account = { ...f.deps.account, server: "9服" };
  const batch = createDefaultLineupBatch({
    tokens: { value: [account] },
    isRunning: { value: false },
    shouldStop: { value: false },
    currentRunningTokenId: { value: null },
    tokenStore: f.store,
    ensureConnection: async () => {
      account.server = "8服";
      return { role: f.role };
    },
  });
  await assert.rejects(
    batch.preview("a", () => false),
    /区服/,
  );
  assert.deepEqual(f.calls, []);
});

test("同一客户端换了底层连接就停止，不能在重连后的角色快照上结算", async () => {
  for (const phase of ["before", "during", "readback"]) {
    const f = fixture();
    f.client.socket = {};
    f.role.items[3001] = { quantity: 1 };
    const { proof } = await f.preview();
    const send = f.store.sendMessageWithPromise;
    f.store.sendMessageWithPromise = async (...args) => {
      const result = await send(...args);
      if (
        (phase === "before" && args[1] === "activity_get") ||
        (phase === "during" && args[1] === "item_openpack") ||
        (phase === "readback" &&
          args[1] === "role_getroleinfo" &&
          f.writes.length)
      )
        f.client.socket = {};
      return result;
    };
    f.handle = () => {
      delete f.role.items[3001];
      return {};
    };
    if (phase === "before") await assert.rejects(f.run(proof), /连接已断开/);
    else await assert.rejects(f.run(proof), (err) => err.uncertain === true);
    assert.equal(f.writes.length, phase === "before" ? 0 : 1);
    if (phase === "during") assert.equal(f.calls.at(-1), "item_openpack");
  }
});

test("数字传输异常不能当成游戏拒绝，只有回读确认才可继续", async () => {
  for (const applied of [true, false]) {
    const f = fixture();
    f.role.items[3001] = { quantity: 1 };
    f.handle = () => {
      if (applied) delete f.role.items[3001];
      throw Object.assign(Error("closed"), { code: 1006 });
    };
    const run = f.run((await f.preview()).proof);
    if (applied) assert.equal((await run).writes, 1);
    else await assert.rejects(run, (err) => err.uncertain === true);
    assert.equal(f.writes.length, 1);
    assert.equal(f.calls.at(-1), "role_getroleinfo");
  }
});
