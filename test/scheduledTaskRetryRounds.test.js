import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test as nodeTest } from "node:test";
import {
  DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
  MAX_SCHEDULED_TASK_RETRY_ROUNDS,
  getBatchRetryTokenIds,
  getScheduledTaskRetryRounds,
  normalizeScheduledTaskRetryRounds,
  getUsedRounds,
  recordAccountAttempt,
} from "../src/utils/scheduledTaskResult.js";

const accounts = (count) =>
  Array.from({ length: count }, (_, index) => "account-" + index);

const statusesOf = (ids, failed) =>
  Object.fromEntries(
    ids.map((id) => [id, failed.includes(id) ? "failed" : "completed"]),
  );

nodeTest("the share of failed accounts never stops the retries", () => {
  const ids = accounts(100);
  // Every account failed: the old rule would have skipped the retries.
  assert.equal(getBatchRetryTokenIds(ids, statusesOf(ids, ids)).length, 100);
  // One failure out of ten is retried as well.
  const ten = accounts(10);
  assert.deepEqual(getBatchRetryTokenIds(ten, statusesOf(ten, ["account-0"])), [
    "account-0",
  ]);
  // A stopped run never retries, and a success never does.
  assert.deepEqual(getBatchRetryTokenIds(ten, statusesOf(ten, ["account-0"]), true), []);
  assert.deepEqual(getBatchRetryTokenIds(ten, statusesOf(ten, [])), []);
});

nodeTest("every failed account uses the whole budget of rounds", () => {
  for (const failures of [1, 30, 31, 100]) {
    const ids = accounts(100);
    const statuses = statusesOf(ids, ids.slice(0, failures));
    let attempts = ids.length;
    let state = { accounts: {} };
    for (let round = 0; round < 3; round++) {
      const retryIds = getBatchRetryTokenIds(ids, statuses);
      assert.equal(retryIds.length, failures);
      attempts += retryIds.length;
      for (const id of retryIds) state = recordAccountAttempt(state, id, statuses[id]);
    }
    assert.equal(attempts, 100 + failures * 3);
  }
});

nodeTest("a round only repeats the accounts that failed in it", () => {
  const ids = accounts(10);
  const statuses = statusesOf(ids, ids);
  let attempts = ids.length;
  let state = { accounts: {} };
  let failing = ids.length;
  for (const remaining of [6, 2, 1, 0]) {
    const retryIds = getBatchRetryTokenIds(ids, statuses);
    assert.equal(retryIds.length, failing);
    attempts += retryIds.length;
    retryIds.forEach((id, index) => {
      statuses[id] = index < remaining ? "failed" : "completed";
    });
    for (const id of retryIds) state = recordAccountAttempt(state, id, statuses[id]);
    failing = remaining;
  }
  assert.equal(attempts, 29);
  assert.equal(failing, 0);
});

nodeTest("a budget of zero and a first round of successes run no retry", () => {
  const ids = accounts(10);
  const statuses = statusesOf(ids, []);
  assert.deepEqual(getBatchRetryTokenIds(ids, statuses), []);
  const failed = statusesOf(ids, ids);
  const state = { accounts: {} };
  const rounds = 0;
  const retryIds = getBatchRetryTokenIds(ids, failed).filter(
    (id) => getUsedRounds(state, id) < rounds,
  );
  assert.deepEqual(retryIds, []);
});

nodeTest("one and five rounds give two and six attempts", () => {
  const ids = accounts(10);
  for (const [rounds, attempts] of [
    [1, 2],
    [5, 6],
  ]) {
    const statuses = statusesOf(ids, ids);
    let total = ids.length;
    let state = { accounts: {} };
    for (let round = 0; round < rounds; round++) {
      const retryIds = getBatchRetryTokenIds(ids, statuses);
      total += retryIds.length;
      for (const id of retryIds) state = recordAccountAttempt(state, id, statuses[id]);
    }
    assert.equal(total, attempts * ids.length);
  }
});

nodeTest("a restart continues the budget instead of resetting it", () => {
  const ids = accounts(10);
  const statuses = statusesOf(ids, ids);
  let state = { accounts: {} };
  // Two rounds are used before the executor restarts.
  for (let round = 0; round < 2; round++) {
    for (const id of getBatchRetryTokenIds(ids, statuses)) {
      state = recordAccountAttempt(state, id, statuses[id]);
    }
  }
  assert.equal(getUsedRounds(state, ids[0]), 2);
  // Two accounts succeed during the second round.
  statuses[ids[0]] = "completed";
  statuses[ids[1]] = "completed";
  const budget = 4;
  const resumed = ids.filter(
    (id) => statuses[id] === "failed" && getUsedRounds(state, id) < budget,
  );
  // The accounts that succeeded do not come back.
  assert.equal(resumed.length, 8);
  let rounds = 0;
  for (let round = 0; round < budget; round++) {
    const retryIds = getBatchRetryTokenIds(ids, statuses).filter(
      (id) => getUsedRounds(state, id) < budget,
    );
    if (!retryIds.length) break;
    rounds += 1;
    for (const id of retryIds) state = recordAccountAttempt(state, id, statuses[id]);
  }
  // At most two more rounds are left.
  assert.equal(rounds, 2);
});

nodeTest("an unknown result uses no round", () => {
  const state = recordAccountAttempt({ accounts: {} }, "account-0", "pending");
  assert.equal(getUsedRounds(state, "account-0"), 0);
  assert.equal(getBatchRetryTokenIds(["account-0"], { "account-0": "pending" }).length, 0);
});

nodeTest("the rounds are read from the configuration of the task", () => {
  assert.equal(getScheduledTaskRetryRounds({ selectedTasks: ["batchX"] }), 2);
  assert.equal(
    getScheduledTaskRetryRounds({ selectedTasks: ["batchX"], retryRounds: 3 }),
    3,
  );
  assert.equal(
    getScheduledTaskRetryRounds({ selectedTasks: ["batchX"], retryRounds: 0 }),
    0,
  );
  assert.equal(
    getScheduledTaskRetryRounds({ selectedTasks: ["batchX"], retryRounds: 5 }),
    5,
  );
  // A manual run keeps its own rule.
  assert.equal(
    getScheduledTaskRetryRounds({
      manual: true,
      selectedTasks: ["batchX"],
      retryRounds: 3,
    }),
    0,
  );
  // A task that must not be retried per account never gets a round.
  assert.equal(
    getScheduledTaskRetryRounds({
      selectedTasks: ["batchApexShopExchange"],
      retryRounds: 3,
    }),
    0,
  );
  // A value that is not a whole number falls back to the default.
  assert.equal(
    getScheduledTaskRetryRounds({ selectedTasks: ["batchX"], retryRounds: -1 }),
    DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
  );
  assert.equal(
    getScheduledTaskRetryRounds({ selectedTasks: ["batchX"], retryRounds: 1.5 }),
    DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
  );
});

nodeTest("the stored value is normalised instead of being cut", () => {
  assert.equal(normalizeScheduledTaskRetryRounds(undefined), 2);
  assert.equal(normalizeScheduledTaskRetryRounds(null), 2);
  assert.equal(normalizeScheduledTaskRetryRounds("3"), 3);
  assert.equal(normalizeScheduledTaskRetryRounds(0), 0);
  assert.equal(normalizeScheduledTaskRetryRounds(-2), 2);
  assert.equal(normalizeScheduledTaskRetryRounds(99), MAX_SCHEDULED_TASK_RETRY_ROUNDS);
  assert.equal(normalizeScheduledTaskRetryRounds(2.5), 2);
});

nodeTest("the view uses the configured rounds and no fixed number", async () => {
  const component = await readFile(
    new URL("../src/views/BatchDailyTasks.vue", import.meta.url),
    "utf8",
  );
  assert.ok(
    component.includes("getScheduledTaskRetryRounds(task)"),
    "the scheduled task must read its rounds from the configuration",
  );
  assert.ok(
    !component.includes("/2轮补跑"),
    "the log must not name a fixed number of rounds",
  );
  assert.ok(
    component.includes("首轮后最多重试"),
    "the form must show how many rounds may follow the first attempt",
  );
});
