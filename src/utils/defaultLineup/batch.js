import { previewDefaultLineup, runDefaultLineup } from "./runner.js";

export function createDefaultLineupBatch(deps) {
  const {
    tokens,
    tokenStore: store,
    isRunning,
    shouldStop,
    tokenStatus,
    currentRunningTokenId,
    addLog,
  } = deps;
  let active = false;
  async function visit(id, cancelled, approval) {
    const token = tokens.value.find((t) => t.id === id);
    if (!token || token.wsUrl) throw Error("账号不可用");
    const account = {
      id,
      name: token.name,
      server: token.server,
      roleId: token.roleId,
    };
    let acquired = false;
    const scope = { owner: Symbol() };
    const log = (text, type = "info") =>
      addLog({
        time: new Date().toLocaleTimeString(),
        message: `${account.name} · ${text}`,
        type,
      });
    try {
      const initial = await deps.ensureConnection(
        id,
        2,
        (owned) => {
          acquired = owned;
        },
        {
          readOnly: true,
          roleScope: scope,
          async getSessionToken() {
            const { roleSession } = await import("../roleSession.js");
            return roleSession(store, id, () => shouldStop.value || cancelled());
          },
          beforeConnect() {
            if (shouldStop.value || cancelled()) throw Error("任务已停止");
          },
        },
      );
      const args = {
        account,
        initial,
        store,
        log,
        stop: () => shouldStop.value || cancelled(),
      };
      if (approval) return await runDefaultLineup(args, approval);
      return await previewDefaultLineup(args);
    } finally {
      scope.release?.();
      if (acquired) {
        try {
          await store.closeWebSocketConnectionAsync(id, true, scope.owner);
        } finally {
          deps.releaseConnectionSlot();
        }
      }
    }
  }

  async function run(action) {
    if (active || isRunning.value) throw Error("已有任务正在执行");
    active = true;
    isRunning.value = true;
    shouldStop.value = false;
    try {
      return await action();
    } finally {
      currentRunningTokenId.value = null;
      active = false;
      isRunning.value = false;
    }
  }

  async function execute(options) {
    for (const { id } of options.approvals) tokenStatus.value[id] = "waiting";
    for (const { id, proof } of options.approvals) {
      if (shouldStop.value) {
        tokenStatus.value[id] = "stopped";
        continue;
      }
      currentRunningTokenId.value = id;
      tokenStatus.value[id] = "running";
      try {
        const result = await visit(id, () => false, { ...options, proof });
        tokenStatus.value[id] = result.status;
      } catch (error) {
        tokenStatus.value[id] = shouldStop.value ? "stopped" : "failed";
        addLog({
          time: new Date().toLocaleTimeString(),
          type: "error",
          message: `${tokens.value.find((t) => t.id === id)?.name || "当前账号"} · 默认阵容已停止，${error.message}`,
        });
      }
    }
  }
  return {
    get active() {
      return active;
    },
    preview: (id, cancelled) => run(() => visit(id, cancelled)),
    submit(options) {
      if (active || isRunning.value) {
        deps.message.warning("已有任务正在执行");
        return false;
      }
      void run(() => execute(options)).catch(() =>
        deps.message.error("默认阵容中断，请查看日志"),
      );
      return true;
    },
  };
}
