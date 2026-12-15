export {
  DEFAULT_SCHEDULED_TASK_RETRY_ROUNDS,
  MAX_SCHEDULED_TASK_RETRY_ROUNDS,
  SCHEDULED_TASKS_WITHOUT_ACCOUNT_RETRY,
  getScheduledTaskRetryRounds,
  normalizeScheduledTaskRetryRounds,
  retrySessionKey,
  retryStateKey,
  readRetryState,
  writeRetryState,
  getUsedRounds,
  getFailedAccounts,
  recordAccountAttempt,
} from "./batch/retryRounds.js";

const terminalStatuses = new Set(["completed", "failed", "pending", "stopped", "skipped"]);

/** Missing or in-progress results never prove completion. */
export function normalizeTaskResultStatus(status) {
  return terminalStatuses.has(status) ? status : "pending";
}

/** Keep every subtask's outcome even when later tasks update the account row. */
export function summarizeScheduledAccount(statuses, stopped = false) {
  const results = statuses.map(normalizeTaskResultStatus);
  if (results.includes("failed")) return "failed";
  if (stopped || results.includes("stopped")) return "stopped";
  if (!results.length || results.includes("pending")) return "pending";
  return results.every(status => status === "skipped") ? "skipped" : "completed";
}

/** Supplemental activities cannot turn verified daily rewards into a daily failure. */
export function getDailyRunStatus(result) {
  if (result?.planFailed > 0) return "failed";
  const remaining = result?.planIncomplete ?? result?.dailyIncomplete ?? result?.incomplete;
  return Number.isFinite(remaining) && remaining === 0 ? "completed" : "pending";
}

/** One retry round: every account that clearly failed.
 *
 * The share of failed accounts is a statistic.  It never decides whether the
 * remaining rounds are used, so a wide outage still gets its budget.
 */
export function getBatchRetryTokenIds(tokenIds, statuses, stopped = false) {
  if (stopped || !tokenIds.length) return [];
  return tokenIds.filter((id) => statuses[id] === "failed");
}

/** User cancellation is a stopped run; a lost connection remains a failure. */
export function getTaskErrorStatus(error, stopped = false) {
  return (error?.interrupted || stopped) && !error?.connectionLost ? "stopped" : "failed";
}
