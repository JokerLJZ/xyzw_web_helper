import test from "node:test";
import assert from "node:assert/strict";
import { createAltSocialTasks } from "../src/utils/batch/tasksAltSocial.js";
import { shouldRemoveFriend } from "../src/utils/altFriends.js";

const now = 1_800_000_000;
const old = now - 7 * 86400;
const config = {
  ConstantConf: { bottleHold: 10, bottleAttack: 10, hallEnergyPrice: 5, bottleFast: 1 },
  BottleTime: [{ boxPool: [18000] }, { boxPool: [12600] }, { boxPool: [10800] }],
};
const ref = (value) => ({ value });
function fixture(ids = [1]) {
  const calls = [],
    logs = [],
    warnings = [],
    closes = [];
  const roles = {},
    friends = {},
    pending = {},
    bottles = {},
    holders = {};
  for (const id of ids) {
    roles[id] = {
      roleId: id,
      battleTeam: { 0: { heroId: 10 }, 3: { heroId: 99 } },
      hallEnergy: 30,
      diamond: 5000,
      occupyInfo: {},
      bottleHelpers: {
        bottleHelper: { 0: { helperState: 1 }, 1: { helperState: 2 }, 2: { helperState: 1 } },
      },
    };
    friends[id] = Object.fromEntries(
      ids.filter((other) => other !== id).map((roleId) => [roleId, { roleId }]),
    );
    pending[id] = {};
    bottles[id] = 3;
  }
  let dialog,
    slots = 0;
  const { promise, resolve } = Promise.withResolvers();
  const deps = {
    selectedTokens: ref(ids),
    tokens: ref(ids.map((id) => ({ id, name: "号" + id }))),
    shouldStop: ref(false),
    isRunning: ref(false),
    tokenStatus: ref({}),
    currentRunningTokenId: ref(null),
    message: { warning: (text) => warnings.push(text), info: resolve, error: (text) => warnings.push(text) },
    addLog: (event) => logs.push(event.message),
    sleep: async () => {},
    loadConfig: async () => config,
    async ensureConnection(id, retries, own, options) {
      if (deps.shouldStop.value && !options.restoringBottles) throw Error("已停止");
      assert.equal(slots, 0);
      assert.equal(options.readOnly, true);
      if (id !== deps.reused) {
        own(true);
        slots++;
      }
      await options.beforeConnect();
      return options.request("role_getroleinfo");
    },
    releaseConnectionSlot() {
      slots--;
    },
    tokenStore: {
      getWebSocketClient: () => ({ getServerTime: () => now * 1000 }),
      getWebSocketStatus: () => "connected",
      closeWebSocketConnectionAsync: async (id) => closes.push(id),
      async sendMessageWithPromise(id, cmd, params) {
        const role = roles[id];
        const { friendId, bottleType, targetId } = params;
        calls.push([id, cmd, params]);
        const override = deps.before?.(id, cmd, params);
        if (override) return override;
        switch (cmd) {
          case "role_getroleinfo":
            return { role: structuredClone(role) };
          case "friend_list":
            return { friendList: structuredClone(friends[id]) };
          case "friend_applylist":
            return { friendList: new Map(Object.entries(pending[id])) };
          case "friend_apply":
            pending[friendId][id] = { roleId: id };
            break;
          case "friend_agree":
            if (!pending[id][friendId]) throw Error("没有申请");
            friends[id][friendId] = { roleId: friendId };
            friends[friendId][id] = { roleId: id };
            delete pending[id][friendId];
            break;
          case "friend_batchremove":
            for (const target of params.friendIdList) {
              delete friends[id][target];
              if (friends[target]) delete friends[target][id];
            }
            break;
          case "friend_remove":
            delete friends[id][friendId];
            break;
          case "friend_getext":
            return {
              extInfo: {
                roleId: friendId,
                bottleType: bottles[friendId],
                bottleOccupyId: holders[friendId] || 0,
              },
            };
          case "hall_getinfo":
            return { bottle: { roleId: id, bottleType: bottles[id] } };
          case "bottlehelper_stop":
            for (const helper of Object.values(role.bottleHelpers.bottleHelper)) {
              if (helper.helperState === 1) helper.helperState = 2;
            }
            break;
          case "bottlehelper_delete":
            role.bottleHelpers.bottleHelper[bottleType].helperState = 3;
            break;
          case "bottlehelper_start":
            role.bottleHelpers.bottleHelper[bottleType].helperState = 1;
            break;
          case "bottle_cancel":
            delete role.occupyInfo[bottleType];
            break;
          case "hall_buyenergy":
            role.hallEnergy += params.buyNum;
            role.diamond -= params.buyNum * 5;
            break;
          case "fight_startlevel":
            return { battleData: { version: 123 } };
          case "fight_startbottle":
            role.hallEnergy -= 10;
            role.occupyInfo[bottles[targetId]] = { beOccupyId: targetId, occupyEndTime: now + 18000 };
            break;
          case "bottle_claim":
            bottles[role.occupyInfo[bottleType].beOccupyId] = 3;
            delete role.occupyInfo[bottleType];
            break;
          default:
            throw Error(cmd);
        }
        deps.after?.(id, cmd, params);
        return { role: {} }; // 增量不提供完整状态
      },
    },
  };
  const ask = createAltSocialTasks(deps, {
    warning: (options) => {
      dialog = options;
    },
  });
  const run = async (kind) => {
    ask(kind);
    assert.ok(dialog);
    dialog.onPositiveClick();
    const status = await promise;
    assert.equal(slots, 0);
    assert.equal(deps.isRunning.value, false);
    return status;
  };
  return {
    deps,
    ask,
    get dialog() {
      return dialog;
    },
    run,
    roles,
    friends,
    pending,
    bottles,
    holders,
    calls,
    logs,
    warnings,
    closes,
    sent: (command) => calls.filter(([, cmd]) => command === cmd).map(([id, , params]) => [id, params]),
  };
}

test("离线满七天、在线保护、最近登录、未知和 90 亿边界", () => {
  for (const [friend, expected] of [
    [{ lastOnline: old }, true],
    [{ lastOnline: old + 1 }, false],
    [{ lastOnline: old, isOnline: true }, false],
    [{ lastOnline: old, lastLogin: now }, false],
    [{}, false],
    [{ lastOnline: 0 }, false],
  ])
    assert.equal(shouldRemoveFriend(friend, false, now * 1000), expected);
  for (const [power, expected] of [
    [0, true],
    [8_999_999_999, true],
    [9_000_000_000, false],
    [null, false],
    [undefined, false],
    [-1, false],
  ]) {
    assert.equal(shouldRemoveFriend({ power }, true), expected);
  }
});

test("删除全部好友须明确确认，互加至少选择两个不同账号", () => {
  const f = fixture([1, 2]);
  f.deps.selectedTokens.value = [1, 1];
  f.ask("mutualOnly");
  assert.equal(f.warnings.length, 1);
  assert.equal(f.dialog, undefined);
  f.ask("removeAll");
  assert.equal(f.dialog.positiveText, "确认删除全部好友");
  assert.match(f.dialog.content, /1 个账号（号1）.*无法撤销/);
  assert.equal(f.dialog.maskClosable, false);
  assert.deepEqual(f.calls, []);
});

test("删除全部好友逐号读取，包含组内、在线及高战力好友，排除自己和已解除的关系", async () => {
  const f = fixture([1, 2, 3]);
  f.deps.selectedTokens.value = [1, 2];
  f.friends[1][1] = { roleId: 1 };
  f.friends[1][8] = { roleId: 8, isOnline: true, power: 20_000_000_000 };
  f.friends[2][9] = { roleId: 9 };
  f.pending[1][7] = { roleId: 7 };
  assert.match(await f.run("removeAll"), /已完成/);
  assert.deepEqual(f.sent("friend_batchremove"), [
    [1, { friendIdList: [2, 3, 8] }],
    [2, { friendIdList: [3, 9] }],
  ]);
  assert.deepEqual(f.sent("friend_list").map(([id]) => id), [1, 1, 2, 2]);
  assert.deepEqual(Object.keys(f.pending[1]), ["7"]);
  assert.ok(f.calls.every(([id]) => id !== 3));
});

test("空名单不发删除，删除超时后复查已清空不重复提交", async () => {
  const f = fixture([1, 2]);
  f.deps.after = (_, cmd) => {
    if (cmd === "friend_batchremove") throw Error("超时");
  };
  assert.match(await f.run("removeAll"), /已完成/);
  assert.deepEqual(f.sent("friend_batchremove"), [[1, { friendIdList: [2] }]]);
  assert.equal(f.sent("friend_list").length, 3);
});

test("删除后仍有好友或新增好友时报未完成，不追删", async () => {
  const f = fixture();
  f.friends[1] = { 8: { roleId: 8 }, 9: { roleId: 9 } };
  f.deps.before = (_, cmd) => {
    if (cmd === "friend_batchremove") {
      delete f.friends[1][8];
      f.friends[1][10] = { roleId: 10 };
      return { friendList: {} };
    }
  };
  assert.match(await f.run("removeAll"), /未完成/);
  assert.deepEqual(f.sent("friend_batchremove"), [[1, { friendIdList: [8, 9] }]]);
  assert.equal(f.sent("friend_remove").length, 0);
  assert.ok(f.logs.some((row) => row.includes("仍有 2 名好友")));
});

test("名单异常不删除，停止后不再向其他账号发请求", async () => {
  const f = fixture([1, 2, 3]);
  f.friends[1][9] = {};
  f.deps.after = (_, cmd) => {
    if (cmd === "friend_batchremove") f.deps.shouldStop.value = true;
  };
  assert.match(await f.run("removeAll"), /已停止/);
  assert.equal(f.deps.tokenStatus.value[1], "failed");
  assert.deepEqual(f.sent("friend_batchremove"), [[2, { friendIdList: [1, 3] }]]);
  assert.ok(f.calls.every(([id]) => id !== 3));
});

test("只互加覆盖所有选中配对，保留离线好友，不重复申请或通过组外申请", async () => {
  const f = fixture([1, 2, 3, 4]);
  f.friends[1] = { 2: { roleId: 2 }, 8: { roleId: 8, lastOnline: old, power: 0 } };
  f.friends[2] = { 1: { roleId: 1 } };
  f.friends[3] = {};
  f.friends[4] = {};
  f.pending[1] = { 3: { roleId: 3 }, 9: { roleId: 9 } };
  f.pending[4] = { 2: { roleId: 2 } };
  assert.match(await f.run("mutualOnly"), /已完成/);
  assert.equal(f.sent("friend_remove").length, 0);
  assert.equal(f.sent("friend_batchremove").length, 0);
  assert.deepEqual(f.sent("friend_apply"), [
    [1, { friendId: 4 }],
    [2, { friendId: 3 }],
    [3, { friendId: 4 }],
  ]);
  assert.equal(f.sent("friend_agree").length, 5);
  for (const id of [1, 2, 3, 4]) {
    for (const peer of [1, 2, 3, 4]) {
      if (id !== peer) assert.ok(f.friends[id][peer]);
    }
  }
  assert.ok(f.friends[1][8]);
  assert.ok(f.pending[1][9]);
});

test("只互加遇到重复角色会在申请前停止，未确认成功的配对报告失败", async () => {
  const f = fixture([1, 2]);
  f.roles[2].roleId = 1;
  assert.match(await f.run("mutualOnly"), /未完成/);
  assert.ok(f.logs.some((row) => row.includes("角色重复")));
  assert.equal(f.sent("friend_apply").length, 0);
  const g = fixture([1, 2]);
  g.friends[1] = {};
  g.friends[2] = {};
  g.deps.before = (_, cmd) => (cmd === "friend_agree" ? {} : undefined);
  assert.match(await g.run("mutualOnly"), /未完成/);
  assert.ok(g.logs.some((row) => row.includes("未确认互为好友")));
});

test("先清理再按角色成对互加，保护已有好友、处理反向申请，忽略组外申请", async () => {
  const f = fixture([1, 2, 3]);
  f.friends[1] = { 2: { roleId: 2, lastOnline: old }, 8: { roleId: 8, lastOnline: old } };
  f.friends[2] = { 1: { roleId: 1 } };
  f.friends[3] = {};
  f.pending[1] = { 3: { roleId: 3 }, 9: { roleId: 9 } };
  f.deps.reused = 2;
  assert.match(await f.run("mutual"), /已完成/);
  assert.deepEqual(f.sent("friend_remove"), [[1, { friendId: 8 }]]);
  assert.deepEqual(f.sent("friend_apply"), [[2, { friendId: 3 }]]);
  assert.deepEqual(f.sent("friend_agree"), [
    [1, { friendId: 3 }],
    [3, { friendId: 2 }],
  ]);
  assert.ok(!f.closes.includes(2));
});

test("低战力删除回包丢失时查名单，不重复删除", async () => {
  const f = fixture();
  f.friends[1] = { 8: { roleId: 8, power: 8 }, 9: { roleId: 9, power: 9_000_000_000 } };
  f.deps.after = () => {
    throw Error("超时");
  };
  assert.match(await f.run("power"), /已完成/);
  assert.deepEqual(f.sent("friend_remove"), [[1, { friendId: 8 }]]);
});

test("取消确认、主号多选不连接", () => {
  const f = fixture([1, 2]);
  f.ask("gold");
  f.ask("silver");
  assert.match(f.warnings[0], /一个主号/);
  assert.equal(f.calls.length, 0);
});

test("非金任务先全部停删，精力不足换号，不攻组外或金罐，最后恢复原来运行的类型", async () => {
  const f = fixture([1, 2, 3]);
  Object.assign(f.bottles, { 1: 0, 2: 1, 3: 2, 9: 1 });
  f.friends[2][9] = { roleId: 9 };
  f.roles[1].hallEnergy = 0;
  assert.match(await f.run("silver"), /已完成/);
  assert.equal(f.sent("bottlehelper_delete").length, 9);
  assert.equal(f.sent("hall_buyenergy").length, 0);
  assert.deepEqual(
    f.sent("fight_startbottle").map(([id, p]) => [id, p.targetId, p.occupyId]),
    [
      [2, 3, -1],
      [3, 2, -1],
    ],
  );
  assert.deepEqual(f.sent("bottle_claim"), [
    [2, { bottleType: 2, isFast: true }],
    [3, { bottleType: 1, isFast: true }],
  ]);
  const order = f.calls.map((c) => c[1]);
  assert.ok(order.lastIndexOf("bottlehelper_delete") < order.indexOf("fight_startbottle"));
  assert.ok(order.lastIndexOf("bottle_claim") < order.indexOf("bottlehelper_start"));
  assert.deepEqual(
    f.sent("bottlehelper_start").map(([id, p]) => [id, p.bottleType]),
    [
      [1, 0],
      [1, 2],
      [2, 0],
      [2, 2],
      [3, 0],
      [3, 2],
    ],
  );
});

function goldFixture() {
  const f = fixture();
  f.friends[1] = { 6: { roleId: 6 }, 7: { roleId: 7 } };
  Object.assign(f.bottles, { 6: 0, 7: 1 });
  f.roles[1].hallEnergy = 4;
  return f;
}

test("主号仅取消金罐并排除驻守武将，补足精力，重新扫描新金罐；领取超时不重复", async () => {
  const f = goldFixture();
  f.roles[1].bottleHelpers.bottleHelper = { 2: { helperState: 1 } };
  f.roles[1].occupyInfo = { 0: { beOccupyId: 9 }, 1: { beOccupyId: 5, battleTeam: { 0: 99 } } };
  f.holders[6] = 42;
  f.deps.after = (id, cmd) => {
    if (cmd === "bottle_claim") {
      if (f.sent(cmd).length === 1) {
        f.friends[1][8] = { roleId: 8 };
        f.bottles[8] = 0;
      }
      throw Error("超时");
    }
  };
  assert.match(await f.run("gold"), /已完成/);
  assert.deepEqual(f.sent("hall_buyenergy"), [
    [1, { buyNum: 6 }],
    [1, { buyNum: 10 }],
  ]);
  assert.deepEqual(f.sent("bottle_cancel"), [[1, { bottleType: 0 }]]);
  assert.equal(f.sent("bottlehelper_delete").length, 0);
  assert.deepEqual(f.sent("fight_startbottle")[0][1], {
    targetId: 6,
    occupyId: 42,
    battleVersion: 123,
    battleTeam: new Map([[0, 10]]),
    lordWeaponId: 0,
    petUId: "",
  });
  assert.equal(f.sent("bottle_claim").length, 2);
  assert.equal(f.sent("friend_list").length, 3);
  assert.deepEqual(f.sent("bottlehelper_start"), [[1, { bottleType: 2 }]]);
});

test("金砖不足、战败、购买未生效时不循环扣费，均恢复助手", async () => {
  for (const cause of ["余额不足", "战败", "购买未知"]) {
    const f = goldFixture();
    if (cause === "余额不足") f.roles[1].diamond = 2;
    f.deps.before = (id, cmd) => {
      if (cause === "战败" && cmd === "fight_startbottle")
        return { battleData: { result: { isWin: false } } };
      if (cause === "购买未知" && cmd === "hall_buyenergy") throw Error("超时");
    };
    assert.match(await f.run("gold"), /未完成/);
    assert.equal(f.sent("hall_buyenergy").length, cause === "余额不足" ? 0 : 1);
    assert.equal(f.sent("bottle_claim").length, 0);
    assert.equal(f.sent("bottlehelper_start").length, 2);
  }
});

test("占用后停止，仅释放本次占用并恢复，不继续花金砖", async () => {
  const f = goldFixture();
  f.deps.after = (id, cmd) => {
    if (cmd === "fight_startbottle") f.deps.shouldStop.value = true;
  };
  assert.match(await f.run("gold"), /已停止/);
  assert.equal(f.sent("bottle_claim").length, 0);
  assert.deepEqual(f.sent("bottle_cancel"), [[1, { bottleType: 0 }]]);
  assert.deepEqual(f.sent("bottlehelper_start"), [
    [1, { bottleType: 0 }],
    [1, { bottleType: 2 }],
  ]);
});

test("单个罐恢复失败仍继续恢复其他罐和账号，单独提示", async () => {
  const f = fixture([1, 2]);
  f.deps.before = (id, cmd, params) => {
    if (id === 1 && cmd === "bottlehelper_start" && params.bottleType === 0) throw Error("失败");
  };
  assert.match(await f.run("silver"), /未完成/);
  assert.equal(f.sent("bottlehelper_start").length, 4);
  assert.match(f.warnings[0], /号1/);
  assert.equal(f.deps.tokenStatus.value[2], "completed");
});

test("已发出的待通过申请由接收方通过，不重复申请", async () => {
  const f = fixture([1, 2]);
  f.friends[1] = {};
  f.friends[2] = {};
  f.pending[2] = { 1: { roleId: 1 } };
  assert.match(await f.run("mutual"), /已完成/);
  assert.equal(f.sent("friend_apply").length, 0);
  assert.deepEqual(f.sent("friend_agree"), [[2, { friendId: 1 }]]);
});

test("战斗前发现银罐变成金罐，不占用也不付费", async () => {
  const f = fixture([1, 2]);
  f.bottles[2] = 1;
  f.deps.before = (id, cmd) => {
    if (cmd === "fight_startlevel") f.bottles[2] = 0;
  };
  await f.run("silver");
  assert.equal(f.sent("fight_startbottle").length, 0);
  assert.equal(f.sent("bottle_claim").length, 0);
});

test("角色快照限流只重查快照，切换身份后拒绝后续操作", async () => {
  const f = fixture([1, 2]);
  f.deps.before = (id, cmd) => {
    if (id === 1 && cmd === "role_getroleinfo") {
      if (f.sent(cmd).length === 1) throw Object.assign(Error("限流"), { code: 200400 });
      if (f.sent(cmd).length > 2) return { role: { roleId: 42 } };
    }
  };
  assert.match(await f.run("mutual"), /未完成/);
  assert.ok(f.logs.some((row) => /身份/.test(row)));
  assert.equal(f.sent("friend_remove").length, 0);
});

test("自动盐罐停止超时且已生效，继续恢复；未运行的账号不启动", async () => {
  const f = fixture([1, 2]);
  f.roles[2].bottleHelpers.bottleHelper = {};
  f.deps.after = (id, cmd) => {
    if (cmd === "bottlehelper_stop") throw Error("超时");
  };
  assert.match(await f.run("silver"), /已完成/);
  assert.equal(f.sent("bottlehelper_stop").length, 1);
  assert.deepEqual(f.sent("bottlehelper_start"), [
    [1, { bottleType: 0 }],
    [1, { bottleType: 2 }],
  ]);
});

test("页面收到停止请求后只允许恢复阶段重新取得连接槽并读取角色", async () => {
  const { readFile } = await import("node:fs/promises");
  const { runInNewContext } = await import("node:vm");
  const view = await readFile(new URL("../src/views/BatchDailyTasks.vue", import.meta.url), "utf8");
  const source = view.slice(
    view.indexOf("const waitForConnection = async"),
    view.indexOf("// 任务模块使用的会话感知依赖"),
  );
  const sends = [];
  let connected = false;
  const { ensureConnection, connectionQueue } = runInNewContext(
    source + "\n;({ensureConnection,connectionQueue})",
    {
      shouldStop: ref(true),
      tokens: ref([{ id: 1, name: "主号" }]),
      batchSettings: { maxActive: 1, connectionTimeout: 1000 },
      addLog() {},
      tokenStore: {
        getWebSocketStatus: () => (connected ? "connected" : "disconnected"),
        sendMessageWithPromise: async (id, cmd) => {
          sends.push(cmd);
          return { role: { roleId: id } };
        },
      },
      connectWithTokenRefresh: async (options) => {
        if (options.shouldStop()) throw Error("中断");
        connected = true;
        return options.waitForConnection(1);
      },
    },
  );
  await assert.rejects(ensureConnection(1), /停止/);
  assert.equal(connectionQueue.active, 0);
  await ensureConnection(1, 2, null, { readOnly: true, restoringBottles: true });
  assert.deepEqual(sends, ["role_getroleinfo"]);
  assert.equal(connectionQueue.active, 1);
});
