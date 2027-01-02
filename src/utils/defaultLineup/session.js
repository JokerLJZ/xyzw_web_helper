import { createFormationRequestGate } from "../batch/formationRequestGate.js";
import { loadOfficialTaskConfig } from "../officialTaskConfig.js";
import { activityBody } from "../rechargeActivity.js";

const queries = new Set([
  "role_getroleinfo",
  "system_getdatabundlever",
  "activity_get",
]);

export function checkOptions(options) {
  const { diamondBudget, transformLimit, petMaxColor } = options ?? {};
  if (
    ![diamondBudget, transformLimit, petMaxColor].every(Number.isSafeInteger) ||
    diamondBudget < 0 ||
    diamondBudget > 1_000_000 ||
    transformLimit < 0 ||
    transformLimit > 20 ||
    petMaxColor < 1 ||
    petMaxColor > 6
  )
    throw Error("请核对金砖预算、转换次数和宠物品质");
  return { diamondBudget, transformLimit, petMaxColor };
}

function snapshot(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(snapshot);
  const entries = value instanceof Map ? [...value] : Object.entries(value);
  const result = Object.fromEntries(
    entries.map(([key, data]) => [key, snapshot(data)]),
  );
  if (value instanceof Map && Object.keys(result).length !== value.size)
    throw Error("角色数据存在重复编号，请重新核对");
  return result;
}

function checkIdentity(role, account) {
  if (
    !role?.heroes ||
    !role?.items ||
    !role.lord ||
    !/^[1-9]\d*$/.test(String(account.roleId)) ||
    String(role.roleId) !== String(account.roleId) ||
    !role.serverName ||
    role.serverName !== account.server
  )
    throw Error("区服、角色或培养数据不匹配，请重新核对账号");
  const current = { ...role };
  for (const field of [
    "heroes",
    "items",
    "battleTeam",
    "petData",
    "pet",
    "legionResearch",
    "artifactBooks",
    "skinBook",
    "book",
    "lord",
  ])
    current[field] = snapshot(role[field]);
  return current;
}

export async function openLineupSession({
  store,
  account,
  initial,
  stop,
  log = () => {},
  readbackParams = () => ({}),
  loadConfig = loadOfficialTaskConfig,
  gate = createFormationRequestGate(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const id = account.id;
  const client = store.getWebSocketClient(id);
  const socket = client?.socket;
  const connected = () => {
    if (
      !client ||
      client.connected === false ||
      client.socket !== socket ||
      store.getWebSocketClient(id) !== client ||
      store.getWebSocketStatus(id) !== "connected"
    )
      throw Object.assign(Error("连接已断开，请重新预览"), {
        connectionLost: true,
      });
  };
  const active = () => {
    if (stop()) throw Error("任务已停止");
    connected();
  };
  async function request(command, params) {
    const result = await store.sendMessageWithPromise(
      id,
      command,
      params,
      15000,
    );
    connected();
    if (!result) throw Error(`${command} 未收到响应`);
    if (result.code != null && result.code !== 0)
      throw Object.assign(Error(`${command} 请求未成功`), {
        code: result.code,
        cmd: command,
      });
    return activityBody(result);
  }
  const read = (command, params = {}) =>
    gate(id, () => {
      active();
      if (!queries.has(command)) throw Error("预览只允许查询");
      return request(command, params);
    });
  active();
  const role = checkIdentity(
    activityBody(initial ?? (await read("role_getroleinfo")))?.role,
    account,
  );
  const { dataBundleVer } = await read("system_getdatabundlever", {
    isAudit: false,
  });
  if (typeof dataBundleVer !== "string" || !/^[\w-]+$/.test(dataBundleVer))
    throw Error("无法确认角色配置版本");
  const config = await loadConfig(dataBundleVer, globalThis.fetch, {
    gameTables: true,
  });
  if (config?.version !== dataBundleVer) throw Error("角色配置版本已变化");
  active();
  const reasons = [];
  const ctx = {
    role,
    config,
    stop,
    log,
    read,
    reasons,
    writes: 0,
    incomplete: false,
    wait,
    partial(message, { optional = false } = {}) {
      if (!optional) ctx.incomplete = true;
      reasons.push(message);
      log(message, "warning");
    },
    now: () => client.getServerTime?.() ?? NaN,
  };

  function authorize(options) {
    ctx.options = checkOptions(options);
    const packReadyAt = new Map();
    ctx.write = async (command, params, verify, beforeSend) => {
      if (typeof verify !== "function" || queries.has(command))
        throw Error("写入缺少状态核验");
      const before = ctx.role;
      let sent = false;
      let response = null;
      try {
        response = await gate(id, async () => {
          active();
          if (command === "item_openpack") {
            const delay = (packReadyAt.get(params.itemId) ?? 0) - Date.now();
            if (delay > 0) await wait(delay);
          }
          await beforeSend?.();
          active();
          sent = true;
          return request(command, params);
        });
      } catch (error) {
        if (!sent || error?.beforeSend === true) throw error;
        if (
          error?.cmd === command &&
          Number.isInteger(error.code) &&
          error.code > 0
        )
          throw Error(`${command} 被拒绝，错误码 ${error.code}`);
      }
      let confirmed = false;
      try {
        const info = await gate(id, () => {
          connected();
          return request("role_getroleinfo", readbackParams(id));
        });
        ctx.role = checkIdentity(info.role, account);
        confirmed = verify(ctx.role, before, response) === true;
      } catch {
        confirmed = false;
      }
      if (!confirmed) {
        const failure = Error(`${command} 写入结果待核对，已停止，不自动补发`);
        failure.uncertain = true;
        throw failure;
      }
      ctx.writes++;
      if (command === "item_openpack")
        packReadyAt.set(params.itemId, Date.now() + 5000);
      if (stop()) throw Error("任务已停止，已核对在途操作");
      return response;
    };
    return ctx;
  }
  return { ctx, authorize };
}
