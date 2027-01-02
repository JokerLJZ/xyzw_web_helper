import { canRefreshTokenCredentials } from "../tokenCredentialRefresh.js";

/** 凭据失效时对外统一的提示，外部用户据此提醒重新扫码。 */
export const CREDENTIAL_EXPIRED_MESSAGE = "登录凭据已过期，请重新扫码更新后再执行";

/**
 * 游戏服务器在会话凭据失效时回执 "token expired"，客户端按同一规则判定
 * （见 tokenStore 的消息处理与游戏功能页）。普通超时与代理故障不会产生该
 * 回执，仍按网络故障处理。
 */
export function isCredentialExpired(tokenStore, tokenId) {
  const raw = tokenStore?.wsConnections;
  const connections =
    raw && typeof raw === "object" && "value" in raw ? raw.value : raw;
  const text = String(connections?.[tokenId]?.lastError?.error || "").toLowerCase();
  return text.includes("token") && text.includes("expired");
}

function credentialExpiredError() {
  const error = new Error(CREDENTIAL_EXPIRED_MESSAGE);
  error.credentialExpired = true;
  return error;
}

/** 槽位由调用方持有：重试只替换连接，不重复取得/释放槽位。 */
export async function connectWithTokenRefresh({ tokenId, getSessionToken, sessionOwner, getToken, tokenStore, waitForConnection, maxRetries = 2, reconnectDelay = 1000, shouldStop = () => false, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), log = () => {} }) {
  const checkStopped = () => {
    if (shouldStop()) { const error = new Error("批量任务已停止，取消连接重试"); error.interrupted = true; throw error; }
  };
  const managed = typeof getSessionToken === "function";
  const owner = managed ? sessionOwner ?? Symbol() : undefined;
  const close = () => tokenStore.closeWebSocketConnectionAsync
    ? tokenStore.closeWebSocketConnectionAsync(tokenId, true, owner)
    : tokenStore.closeWebSocketConnection(tokenId);
  // 明确接管的会话只连接一次。没有本账号的登录文件时，也不能按名称或来源地址重试。
  const retries = managed ? 0 : Math.max(0, Math.floor(Number(maxRetries) || 0));
  let refreshed = false;
  for (let attempt = 0; attempt <= retries; attempt++) {
    checkStopped();
    const temporaryToken = managed ? await getSessionToken() : null;
    if (managed) checkStopped();
    const token = getToken(tokenId);
    if (!token) throw new Error("账号已移除，取消连接");
    // 批量流程自行控制刷新和重试，避免握手回调自动刷新、切换账号并发重连。
    if (managed && token.wsUrl) throw new Error("不支持自定义连接地址");
    if (managed && ["connecting", "connected", "disconnecting"].includes(tokenStore.getWebSocketStatus?.(tokenId)))
      throw new Error("账号连接忙，请稍后再试");
    const client = await tokenStore.createWebSocketConnection(tokenId, temporaryToken ?? token.token, token.wsUrl, {
      autoRefreshOnFailure: false,
      ...(managed && { managedRoleSession: owner }),
    });
    if (managed && !client) throw new Error("未取得独立连接，请稍后再试");
    const connected = await waitForConnection(tokenId);
    checkStopped();
    if (connected) return true;
    // 关闭连接会清掉连接状态，先记住失效判定。
    const expired = isCredentialExpired(tokenStore, tokenId);
    await close();
    checkStopped();
    if (attempt === retries) {
      if (expired) throw credentialExpiredError();
      break;
    }
    const latest = getToken(tokenId);
    if (!latest) throw new Error("账号已移除，取消重连");
    if (!refreshed && canRefreshTokenCredentials(latest)) {
      log("连接未成功，正在从保存的来源重新获取Token…", "warning");
      try { await tokenStore.refreshTokenCredentials(tokenId); }
      catch (error) {
        // 同一份来源被游戏方拒绝，说明这份登录凭据已经失效，只能重新扫码。
        if (error?.credentialRejected) throw credentialExpiredError();
        throw new Error("自动重新获取Token失败，请到Token管理检查来源或重新导入；本次连接任务已停止");
      }
      refreshed = true;
      checkStopped();
      log("Token已重新获取，准备使用新凭据重连", "info");
    } else if (!refreshed) {
      if (expired) throw credentialExpiredError();
      log("该账号没有自动刷新来源，将重连现有Token；失效时需在Token管理重新导入", "warning");
    }
    await sleep(Math.max(0, Number(reconnectDelay) || 0));
    checkStopped();
    log(`正在重连（${attempt + 1}/${retries}）…`, "info");
  }
  throw new Error(`连接失败（初次连接及${retries}次重试均未成功${refreshed ? "，已重新获取Token" : ""}），请检查网络或到Token管理重新获取`);
}
