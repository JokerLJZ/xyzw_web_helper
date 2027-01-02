import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import vm from "node:vm";
import { ref, toRaw } from "vue";

const source = await readFile(new URL("../src/stores/tokenStore.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("store.ts", source, ts.ScriptTarget.Latest, true);
const names = new Set(["acquireConnectionLock", "releaseConnectionLock", "createWebSocketConnection", "closeWebSocketConnectionAsync", "handleGameMessage", "borrowRoleSession", "getWebSocketStatus"]);
const pieces = [];
function visit(node) {
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(row => names.has(row.name.getText(ast)))) pieces.push(node.getText(ast));
  ts.forEachChild(node, visit);
}
visit(ast);
const js = ts.transpileModule(pieces.join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
function fixture() {
  const clients = [], cross = [], refreshes = [];
  const wsConnections = ref({}), connectionLocks = ref({});
  const logger = new Proxy({}, { get: () => () => {} });
  const context = {
    ref, toRaw, wsConnections, connectionLocks, currentSessionId: "page",
    wsLogger: logger, gameLogger: logger, g_utils: {},
    checkCrossTabConnection: () => null,
    updateCrossTabConnectionState: (_id, state) => cross.push(state),
    parseBase64Token: token => ({ success: true, data: { actualToken: token } }),
    validateToken: () => true,
    attemptTokenRefresh: async id => { refreshes.push(id); },
    gameTokens: ref([{ id: "a" }]), gameData: {}, events: [],
    emitPlus() {}, updateToken() {},
    syncRandomSeedFromStatistics() { context.events.push("seed"); },
    localStorage: { removeItem() {} },
    clearTimeout() {},
    setTimeout: callback => queueMicrotask(callback),
    XyzwWebSocketClient: class {
      constructor() { clients.push(this); this.connected = false; }
      init() {}
      disconnect() { this.connected = false; this.onDisconnect({ code: 1006 }); }
      send(cmd) { context.events.push(cmd); }
      setMessageListener(listener) { this.listener = listener; }
    },
  };
  vm.createContext(context);
  vm.runInContext(js + "\nglobalThis.api={createWebSocketConnection,closeWebSocketConnectionAsync,borrowRoleSession,getWebSocketStatus};", context);
  return { ...context, clients, cross, refreshes };
}
test("关闭握手未完成连接释放连接锁，批量关闭不触发后台刷新", async () => {
  const f = fixture();
  await f.api.createWebSocketConnection("a", "old", null, { autoRefreshOnFailure: false });
  assert.ok(f.connectionLocks.value.a_connect);
  await f.api.closeWebSocketConnectionAsync("a");
  assert.equal(f.connectionLocks.value.a_connect, undefined);
  assert.equal(f.wsConnections.value.a, undefined);
  assert.equal(f.refreshes.length, 0);
  await f.api.createWebSocketConnection("a", "new", null, { autoRefreshOnFailure: false });
  assert.equal(f.clients.length, 2);
});
test("旧连接迟到的断开和错误不能覆盖新连接，也不能释放新连接锁", async () => {
  const f = fixture();
  const old = await f.api.createWebSocketConnection("a", "old", null, { autoRefreshOnFailure: false });
  await f.api.closeWebSocketConnectionAsync("a");
  const current = await f.api.createWebSocketConnection("a", "new", null, { autoRefreshOnFailure: false });
  const lock = f.connectionLocks.value.a_connect;
  await old.onDisconnect({ code: 1006 }); old.onError(new Error("late"));
  assert.equal(f.wsConnections.value.a.status, "connecting");
  assert.equal(f.connectionLocks.value.a_connect, lock);
  current.onConnect();
  await old.onDisconnect({ code: 1006 });
  assert.equal(f.wsConnections.value.a.status, "connected");
  assert.equal(f.cross.at(-1), "connected");
  assert.equal(f.refreshes.length, 0);
});
test("主动替换连接时旧连接关闭不能释放正在创建的新连接锁", async () => {
  const f = fixture();
  const old = await f.api.createWebSocketConnection("a", "old", null, { autoRefreshOnFailure: false });
  old.onConnect();
  await f.api.createWebSocketConnection("a", "new", null, { autoRefreshOnFailure: false });
  assert.ok(f.connectionLocks.value.a_connect);
  assert.equal(f.wsConnections.value.a.status, "connecting");
  assert.equal(f.cross.at(-1), "connecting");
  assert.equal(f.refreshes.length, 0);
});
test("普通页面握手失败仍可自动刷新，批量连接由重试流程统一控制", async () => {
  for (const autoRefreshOnFailure of [true, false]) {
    const f = fixture();
    const client = await f.api.createWebSocketConnection("a", "token", null, { autoRefreshOnFailure });
    await client.onDisconnect({ code: 1006 });
    assert.equal(f.refreshes.length, autoRefreshOnFailure ? 1 : 0);
  }
});

test("默认阵容借用当前连接期间不刷新凭据、不改头像或同步随机种子，归还后恢复", async () => {
  const f = fixture(), owner = Symbol();
  const client = await f.api.createWebSocketConnection("a", "saved");
  client.onConnect();
  const release = f.api.borrowRoleSession("a", owner);
  assert.throws(() => f.api.borrowRoleSession("a", Symbol()), /忙/);
  const response = { cmd: "role_getroleinforesp", getData: () => ({ role: { headImg: "sample" } }) };
  client.listener(response);
  assert.equal(f.api.getWebSocketStatus("a", owner), "connected");
  assert.deepEqual(f.events, ["role_getroleinfo"]);
  client.listener({ error: "token expired" });
  assert.deepEqual(f.refreshes, []);
  release();
  client.listener(response);
  client.listener({ error: "token expired" });
  assert.deepEqual(f.events, ["role_getroleinfo", "seed"]);
  assert.deepEqual(f.refreshes, ["a"]);
});

test("默认阵容只关闭本次创建的连接，排队中的连接不能替换其他任务", async () => {
  const f = fixture(), owner = Symbol();
  const open = () => f.api.createWebSocketConnection("a", "temporary", null, {
    managedRoleSession: owner, autoRefreshOnFailure: false,
  });
  const client = await open();
  client.onConnect();
  assert.deepEqual(f.events, []);
  await f.api.closeWebSocketConnectionAsync("a", true, owner);
  const other = await f.api.createWebSocketConnection("a", "other");
  other.onConnect();
  assert.equal(await open(), null);
  await f.api.closeWebSocketConnectionAsync("a", true, owner);
  assert.equal(f.clients.length, 2);
  assert.equal(f.api.getWebSocketStatus("a"), "connected");
  assert.equal(f.api.getWebSocketStatus("a", owner), "disconnected");
  assert.equal(toRaw(f.wsConnections.value.a.client), other);
  assert.equal(f.connectionLocks.value.a_connect, undefined);
});
