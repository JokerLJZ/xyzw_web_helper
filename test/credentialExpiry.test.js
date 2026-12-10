import assert from "node:assert/strict";
import test from "node:test";

import {
  CREDENTIAL_EXPIRED_MESSAGE,
  connectWithTokenRefresh,
  isCredentialExpired,
} from "../src/utils/batch/connectWithTokenRefresh.js";

const token = { id: "portal-1", token: "role-token", wsUrl: "wss://example", importMethod: "wxQrcode" };

function store({ lastError = null, status = "error" } = {}) {
  return {
    wsConnections: { "portal-1": { status, lastError } },
    getWebSocketStatus: () => status,
    createWebSocketConnection: async () => {},
    closeWebSocketConnectionAsync: async () => {},
    refreshTokenCredentials: async () => {},
  };
}

test("游戏回执 token expired 判定为凭据失效，网络故障不算", () => {
  assert.equal(isCredentialExpired(store({ lastError: { error: "token expired" } }), "portal-1"), true);
  assert.equal(isCredentialExpired(store({ lastError: { error: "Token Expired, please login again" } }), "portal-1"), true);
  assert.equal(isCredentialExpired(store({ lastError: { error: "WebSocket 异常断开" } }), "portal-1"), false);
  assert.equal(isCredentialExpired(store({ lastError: null }), "portal-1"), false);
  assert.equal(isCredentialExpired(undefined, "portal-1"), false);
});

test("凭据失效且无法刷新时抛出过期提示", async () => {
  const tokenStore = store({ lastError: { error: "token expired" } });
  await assert.rejects(
    () => connectWithTokenRefresh({
      tokenId: "portal-1",
      getToken: () => ({ ...token, importMethod: "manual" }),
      tokenStore,
      waitForConnection: async () => false,
      maxRetries: 1,
      sleep: async () => {},
    }),
    (error) => error.credentialExpired === true && error.message === CREDENTIAL_EXPIRED_MESSAGE,
  );
});

test("用同一份来源换取凭据被游戏方拒绝时抛出过期提示", async () => {
  const tokenStore = store({ lastError: { error: "连接超时" } });
  tokenStore.refreshTokenCredentials = async () => {
    const error = new Error("登录接口返回错误码 100001");
    error.credentialRejected = true;
    throw error;
  };
  await assert.rejects(
    () => connectWithTokenRefresh({
      tokenId: "portal-1",
      getToken: () => token,
      tokenStore,
      waitForConnection: async () => false,
      maxRetries: 1,
      sleep: async () => {},
    }),
    (error) => error.credentialExpired === true,
  );
});

test("普通断网保持网络故障提示，不触发过期判定", async () => {
  const tokenStore = store({ lastError: { error: "WebSocket 异常断开" } });
  await assert.rejects(
    () => connectWithTokenRefresh({
      tokenId: "portal-1",
      getToken: () => ({ ...token, importMethod: "manual" }),
      tokenStore,
      waitForConnection: async () => false,
      maxRetries: 1,
      sleep: async () => {},
    }),
    (error) => !error.credentialExpired && /连接失败/.test(error.message),
  );
});
