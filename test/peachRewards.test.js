import assert from "node:assert/strict";
import { claimPeachRewards } from "../src/utils/peachRewards.js";

const config = {
  PayLoadTasks: [1, 2, 3].map((n) => ({
    Id: n,
    payLoadTaskType: 7,
    taskPara: n,
  })),
  PayLoadTaskProgress: [1, 2].flatMap((payLoadTaskGroup) =>
    [5, 10, 15, 20, 25, 30, 35].map((taskPointRequire) => ({
      payLoadTaskGroup,
      taskPointRequire,
    })),
  ),
};
async function check(state, replies, expected, error, options = {}) {
  const calls = [],
    writes = [];
  const run = claimPeachRewards({
    send: async (cmd, params) => {
      calls.push(cmd);
      if (cmd === "system_getdatabundlever") return { dataBundleVer: "v1" };
      if (cmd === "legion_getpayloadtask")
        return {
          data: {
            firstLegionId: 42,
            payloadTask: { taskMap: {}, progressMap: {}, ...state },
          },
        };
      writes.push(params);
      assert.equal(
        cmd,
        params.taskId
          ? "legion_claimpayloadtask"
          : "legion_claimpayloadtaskprogress",
      );
      const next = replies.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    role: async () => ({ role: { legionId: 42 } }),
    load: async (version) => {
      assert.equal(version, "v1");
      return config;
    },
    wait: async () => {},
    log: () => {},
    stopped: () => false,
    ...options,
  });
  if (error) await assert.rejects(run, error);
  else await run;
  assert.deepEqual(writes, expected);
  assert.equal(calls.filter((x) => x === "legion_getpayloadtask").length, 1);
}
const tasks = { taskMap: { 7: { typ: 7, progress: 3, claimedProgress: 1 } } };
await check(
  { legionPoint: 7, selfPoint: 32, progressMap: { 1: 5, 2: 30 } },
  [],
  [],
);
await check({ legionPoint: 4, selfPoint: 35, progressMap: { 2: 35 } }, [], []);
await check(
  { ...tasks, legionPoint: 4, selfPoint: 35, progressMap: { 2: 30 } },
  [
    { payloadTask: { taskMap: { 7: { claimedProgress: 3 } }, legionPoint: 5 } },
    { data: { payloadTask: { progressMap: { 1: 5 } } } },
    { payloadTask: { progressMap: { 2: 35 } } },
  ],
  [{ taskId: 2 }, { taskGroup: 1 }, { taskGroup: 2 }],
);
await check(
  {
    taskMap: { 7: { progress: 1, claimedProgress: 1 } },
    selfPoint: 14,
    progressMap: { 2: 5 },
  },
  [{ payloadTask: { progressMap: { 2: 10 } } }],
  [{ taskGroup: 2 }],
);
await check(tasks, [], [], /俱乐部/, {
  role: async () => ({ role: { legionId: 43 } }),
});
await check(tasks, [], [], /配置/, { load: async () => ({}) });
await check(tasks, [{}], [{ taskId: 2 }], /待核实/);
await check(tasks, [new Error("连接中断")], [{ taskId: 2 }], /待核实/);
await check(
  { legionPoint: 5 },
  [{ code: 200020 }],
  [{ taskGroup: 1 }],
  /200020/,
);
await check({ taskMap: { 7: { progress: 2 } } }, [], [], /进度/);
await check(tasks, [], [], /停止/, { stopped: () => true });
await check({ legionPoint: 0, selfPoint: 0 }, [], [], null, {
  load: async () => assert.fail(),
});
await check({ taskMap: { 7: { progress: 0, claimedProgress: 0 } } }, [], []);
await check(
  { taskMap: { 7: { progress: 3, claimedProgress: 0 } } },
  [
    { payloadTask: { taskMap: { 7: { claimedProgress: 1 } } } },
    { payloadTask: { taskMap: { 7: { claimedProgress: 2 } } } },
    { payloadTask: { taskMap: { 7: { claimedProgress: 3 } } } },
  ],
  [{ taskId: 1 }, { taskId: 2 }, { taskId: 3 }],
);
await check(
  { ...tasks, phase: "2612" },
  [{ payloadTask: { phase: "2701", taskMap: { 7: { claimedProgress: 2 } } } }],
  [{ taskId: 2 }],
  /待核实/,
);
await check(
  tasks,
  [{ payloadTask: { taskMap: { 7: { claimedProgress: 1 } } } }],
  [{ taskId: 2 }],
  /待核实/,
);
