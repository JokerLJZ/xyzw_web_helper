/**
 * The retry rounds of the batch tasks.
 *
 * A round is one pass over the accounts that failed in the previous round.
 * The share of failed accounts is a statistic only: it never decides whether
 * a round is used, so a wide outage still gets its budget.
 */

/** The tasks that must not be retried per account. */
export const SCHEDULED_TASKS_WITHOUT_ACCOUNT_RETRY = [
  "batchApexShopExchange",
  "batchCheerShopPurchase",
  "batchCampfireLottery",
  "batchLegacyFullGift",
  "batchAutoFeudatory",
  "batchReleaseFeudatory",
];

/** The rounds a task without an own setting gets. */
export const DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS = 2;

/** The largest number of rounds that can be configured. */
export const MAX_SCHEDULED_TASK_RETRY_ROUNDS = 20;

/** The used rounds of a run are stored, so a restart keeps the budget. */
export const RETRY_STATE_KEY = "nas-batch-retry-state";

/**
 * The rounds that may follow the first attempt.
 *
 * The configured value counts the rounds after the first attempt.  A task
 * that must not be retried per account never gets a round, and a value that
 * is not a whole number falls back to the default.
 */
export function getScheduledTaskRetryRounds(task) {
  if (task?.manual) return 0;
  const selected = task?.selectedTasks || [];
  if (selected.some((name) => SCHEDULED_TASKS_WITHOUT_ACCOUNT_RETRY.includes(name))) return 0;
  const configured = Number(task?.retryRounds);
  if (!Number.isInteger(configured) || configured < 0) {
    return DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS;
  }
  return Math.min(configured, MAX_SCHEDULED_TASK_RETRY_ROUNDS);
}

/** The stored value, with the default filled in. */
export function normalizeScheduledTaskRetryRounds(value) {
  if (value === null || value === undefined || value === "") {
    return DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS;
  }
  const rounds = Number(value);
  if (!Number.isInteger(rounds) || rounds < 0) {
    return DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS;
  }
  return Math.min(rounds, MAX_SCHEDULED_TASK_RETRY_ROUNDS);
}

/** The date in Beijing. It is the session of a task without an own one. */
export function retrySessionKey(now = Date.now()) {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10);
}

/** The state of one session: the rounds every account has used.
 *
 * A planned run is identified by its occurrence, so a restart finds the
 * rounds that the interrupted run has used.  A task of the workbench is
 * identified by its own id and the date.
 */
export function retryStateKey(task, now = Date.now()) {
  const session = task?.occurrence || task?.key;
  if (session) {
    const name = task?.task || (task?.selectedTasks || []).join("|") || "batch";
    return `${name}|${session}`;
  }
  const id = task?.id || task?.task || "startBatch";
  return `${id}|${retrySessionKey(now)}`;
}

/** The rounds an account has used in the session. */
export function getUsedRounds(state, tokenId) {
  const used = Number(state?.accounts?.[tokenId]?.used);
  return Number.isFinite(used) && used > 0 ? used : 0;
}

/** The accounts that failed in the session. */
export function getFailedAccounts(state) {
  return Object.entries(state?.accounts || {})
    .filter(([, entry]) => entry?.failed)
    .map(([tokenId]) => tokenId);
}

/**
 * One attempt of an account.
 *
 * Only a confirmed result uses a round: an unknown result is verified
 * first, and waiting for the account lock uses nothing.
 */
export function recordAccountAttempt(state, tokenId, status) {
  const accounts = { ...(state?.accounts || {}) };
  const entry = { ...(accounts[tokenId] || { used: 0, failed: false }) };
  if (status === "failed" || status === "completed") {
    entry.used = getUsedRounds(state, tokenId) + 1;
  }
  entry.failed = status === "failed";
  entry.status = status;
  accounts[tokenId] = entry;
  return { ...(state || {}), accounts };
}

/** The state of a session, or null when there is none. */
export function readRetryState(key) {
  try {
    const raw = globalThis.localStorage?.getItem(RETRY_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw)?.[key] || null;
  } catch {
    return null;
  }
}

/** The state of a session is kept, so a restart does not reset the budget. */
export function writeRetryState(key, state) {
  try {
    const store = globalThis.localStorage;
    if (!store) return;
    const all = JSON.parse(store.getItem(RETRY_STATE_KEY) || "{}");
    all[key] = state;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 10))) delete all[old];
    store.setItem(RETRY_STATE_KEY, JSON.stringify(all));
  } catch {
    // The state is a helper. It never stops a run.
  }
}
