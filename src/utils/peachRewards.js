const valid = (n) => Number.isSafeInteger(n) && n >= 0;
const positive = (n) => valid(n) && n > 0;
const entries = (map) =>
  map instanceof Map ? [...map] : Object.entries(map ?? {});
const body = (res) => res?.data ?? res?.body ?? res?.rawData ?? res;
const isMap = (value) =>
  value && typeof value === "object" && !Array.isArray(value);

function rules(config) {
  const tasks = Object.values(config?.PayLoadTasks ?? {});
  const levels = Object.values(config?.PayLoadTaskProgress ?? {});
  if (
    !tasks.length ||
    tasks.some(
      (t) =>
        !positive(t?.Id) ||
        !positive(t.payLoadTaskType) ||
        !positive(t.taskPara),
    ) ||
    new Set(tasks.map((t) => t.Id)).size !== tasks.length ||
    levels.some(
      (t) =>
        ![1, 2].includes(t?.payLoadTaskGroup) || !positive(t.taskPointRequire),
    ) ||
    ![1, 2].every((g) => levels.some((t) => t.payLoadTaskGroup === g))
  )
    throw Error("蟠桃奖励配置缺失或无效");
  return { tasks: tasks.sort((a, b) => a.taskPara - b.taskPara), levels };
}

// 单轮只有一次任务快照，后续只合并该账号的领取回包。
export async function claimPeachRewards({
  send,
  role,
  load,
  wait,
  log,
  stopped,
}) {
  const request = async (cmd, params = {}) => {
    const res = await send(cmd, params);
    const data = body(res);
    const code = res?.code || data?.code;
    if (code) throw Error("服务器错误 " + code);
    return data;
  };
  const initial = await request("legion_getpayloadtask").catch((error) => {
    throw Error("蟠桃任务初查失败，" + error.message);
  });
  const club = initial?.firstLegionId;
  if (!valid(club)) throw Error("报名俱乐部资格无法确认或已锁定");
  const snapshot = initial.payloadTask;
  if (!isMap(snapshot?.taskMap)) throw Error("蟠桃任务初查缺少任务列表");
  const state = { taskMap: {}, progressMap: {} };
  function merge(patch) {
    if (!isMap(patch)) throw Error("缺少领取进度");
    for (const key of ["legionPoint", "selfPoint", "phase"]) {
      if (key in patch) state[key] = patch[key];
    }
    for (const key of ["taskMap", "progressMap"]) {
      if (key in patch && !isMap(patch[key])) throw Error("蟠桃进度格式错误");
      for (const [id, value] of entries(patch[key])) {
        if (!positive(Number(id))) throw Error("蟠桃进度编号异常");
        if (key === "taskMap") {
          if (
            !isMap(value) ||
            (value.typ !== undefined && value.typ !== Number(id))
          )
            throw Error("蟠桃任务类型不一致");
          state.taskMap[id] = { ...state.taskMap[id], ...value };
        } else state.progressMap[id] = value;
      }
    }
  }
  merge(snapshot);
  if (
    !Object.keys(state.taskMap).length &&
    state.legionPoint === 0 &&
    state.selfPoint === 0
  ) {
    log("没有可领取的任务奖励");
    return 0;
  }
  const { dataBundleVer } =
    (await request("system_getdatabundlever", {
      isAudit: false,
    })) ?? {};
  if (typeof dataBundleVer !== "string" || !/^[\w-]+$/.test(dataBundleVer))
    throw Error("蟠桃配置版本缺失");
  const { tasks, levels } = rules(await load(dataBundleVer));
  let count = 0;
  async function claim(cmd, params, detail, confirmed) {
    if (stopped()) throw Error("领取已停止");
    if (!count && club > 0) {
      const response = await role();
      const current = body(response)?.role?.legionId;
      if (response?.code || body(response)?.code)
        throw Error("当前俱乐部查询失败");
      if (current !== club) throw Error("当前俱乐部与报名信息不符或无法确认");
    }
    if (stopped()) throw Error("领取已停止");
    try {
      const result = await request(cmd, params);
      if (result?.firstLegionId !== undefined && result.firstLegionId !== club)
        throw Error("俱乐部发生变化");
      merge(result?.payloadTask);
      if (state.phase !== snapshot.phase || !confirmed())
        throw Error("未确认进度更新");
    } catch (error) {
      const code = String(error.message).match(
        /服务器错误[:： ]+\d+|连接中断|未连接|超时|俱乐部发生变化|蟠桃任务类型不一致/,
      )?.[0];
      throw Error(
        detail + "，领取回执待核实（" + (code || "断线或进度未确认") + "）",
      );
    }
    count++;
    log(detail + "，已确认领取");
    await wait();
  }
  for (const { Id, payLoadTaskType: type, taskPara: target } of tasks) {
    const item = state.taskMap[type];
    if (!item) continue;
    const { progress, claimedProgress } = item;
    if (!valid(progress) || !valid(claimedProgress))
      throw Error("普通任务进度缺失，任务 " + Id);
    if (progress < target || claimedProgress >= target) continue;
    await claim(
      "legion_claimpayloadtask",
      { taskId: Id },
      `普通任务 ${Id}，进度 ${progress}，已领 ${claimedProgress}，目标 ${target}`,
      () =>
        valid(state.taskMap[type].claimedProgress) &&
        state.taskMap[type].claimedProgress >= target,
    );
  }
  for (const group of [1, 2]) {
    const points = group === 1 ? state.legionPoint : state.selfPoint;
    if (points === undefined) continue;
    const claimed =
      state.progressMap[group] === undefined ? 0 : state.progressMap[group];
    if (!valid(points) || !valid(claimed)) throw Error("积分进度异常");
    const eligible = levels.filter(
      (t) =>
        t.payLoadTaskGroup === group &&
        claimed < t.taskPointRequire &&
        t.taskPointRequire <= points,
    );
    if (!eligible.length) continue;
    const target = Math.max(...eligible.map((t) => t.taskPointRequire));
    await claim(
      "legion_claimpayloadtaskprogress",
      { taskGroup: group },
      `${group === 1 ? "俱乐部" : "个人"}积分 ${points}，已领 ${claimed}，目标 ${target}`,
      () =>
        valid(state.progressMap[group]) && state.progressMap[group] >= target,
    );
  }
  if (!count) log("没有可领取的任务奖励");
  return count;
}
