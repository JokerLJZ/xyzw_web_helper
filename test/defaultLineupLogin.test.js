import test from "node:test";
import assert from "node:assert/strict";
import { connectWithTokenRefresh } from "../src/utils/batch/connectWithTokenRefresh.js";

function connection(temporaryToken) {
  const calls = [];
  const token = { id: "a", token: "saved", importMethod: "bin" };
  const options = {
    tokenId: token.id,
    getToken: () => token,
    async getSessionToken() {
      calls.push("identity");
      return temporaryToken;
    },
    tokenStore: {
      async createWebSocketConnection(id, credential, url, settings) {
        assert.equal(id, token.id);
        assert.equal(url, undefined);
        assert.equal(settings.autoRefreshOnFailure, false);
        assert.equal(typeof settings.managedRoleSession, "symbol");
        calls.push(credential);
        return {};
      },
      closeWebSocketConnectionAsync: async () => calls.push("close"),
      refreshTokenCredentials: async () => calls.push("refresh"),
    },
    waitForConnection: async () => false,
    sleep: async () => calls.push("delay"),
  };
  return { options, calls, token };
}

test("默认阵容用临时会话建连，原始记录保持不变", async () => {
  const { options, calls, token } = connection("temporary");
  options.waitForConnection = async () => true;
  assert.equal(await connectWithTokenRefresh(options), true);
  assert.deepEqual(calls, ["identity", "temporary"]);
  assert.equal(token.token, "saved");
});

test("默认阵容连接失败时不按名称或来源重取其他登录数据", async () => {
  for (const temporary of ["temporary", null]) {
    const { options, calls } = connection(temporary);
    await assert.rejects(connectWithTokenRefresh(options), /连接失败/);
    assert.deepEqual(calls, ["identity", temporary ?? "saved", "close"]);
  }
});

test("临时会话建立前重新核对停止和账号状态", async () => {
  for (const kind of ["stop", "removed", "custom"]) {
    const { options, calls, token } = connection("temporary");
    options.shouldStop = () => kind === "stop" && calls.length > 0;
    if (kind === "removed") options.getToken = () => undefined;
    if (kind === "custom") token.wsUrl = "wss://invalid.example";
    await assert.rejects(connectWithTokenRefresh(options));
    assert.deepEqual(calls, ["identity"]);
  }
});

test("临时登录排队时若有其他连接先行建立，保留先到的连接", async () => {
  const { options, calls } = connection("temporary");
  options.tokenStore.getWebSocketStatus = () =>
    calls.length ? "connected" : "disconnected";
  await assert.rejects(connectWithTokenRefresh(options), /账号连接忙/);
  assert.deepEqual(calls, ["identity"]);
});

test("只按账号编号访问登录数据，身份变化或冷却后暂停时不发起登录", async () => {
  const { loadModule } = await import("./helpers/loadModule.js");
  for (const mode of ["missing", "identity", "stop", "server", "current"]) {
    const token = {
      id: "a",
      name: "b",
      roleId: 11,
      server: "8服",
      token: JSON.stringify({ roleId: 71 }),
    };
    const store = { gameTokens: [token] };
    const lookups = [];
    let calls = 0,
      closed = false,
      paused = false,
      clock = 200000;
    const auth = await loadModule(
      new URL("../src/utils/token.ts", import.meta.url),
      {
        axios: {
          default: {
            post: async () => {
              calls++;
              return {};
            },
          },
        },
        "crypto-js": {},
        "@/utils/bonProtocol": {
          g_utils: {
            parse: () => ({
              getData: () => ({
                roleToken: "temporary",
                roleId: mode === "identity" ? 72 : 71,
              }),
            }),
          },
        },
      },
      {
        Date: { now: () => clock },
        setInterval: () => 1,
        clearInterval: () => {},
        setTimeout(fn, ms) {
          if (mode === "stop") paused = true;
          if (mode === "server") token.server = "9服";
          clock += ms;
          fn();
        },
      },
    );
    if (["stop", "server"].includes(mode)) {
      for (let i = 0; i < 25; i++)
        await auth.scheduleAuthUserRequest(async () => true);
    }
    const { roleSession } = await loadModule(
      new URL("../src/utils/roleSession.js", import.meta.url),
      {
        "@/utils/token.ts": auth,
        idb: {
          openDB: async () => ({
            close() {
              closed = true;
            },
            get(table, key) {
              lookups.push([table, key]);
              return mode === "missing"
                ? undefined
                : { data: new ArrayBuffer(1) };
            },
          }),
        },
      },
    );
    const result = roleSession(store, token.id, () => paused);
    if (mode === "current") assert.equal(JSON.parse(await result).roleId, 71);
    else if (mode === "missing") assert.equal(await result, null);
    else await assert.rejects(result);
    assert.deepEqual(lookups, [["tokens", "a"]]);
    assert.ok(closed);
    assert.equal(calls, ["identity", "current"].includes(mode) ? 1 : 0);
    assert.equal(token.token, JSON.stringify({ roleId: 71 }));
  }
});
