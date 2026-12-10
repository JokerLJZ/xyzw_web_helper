// 当前周活动类型：黑市周→招募周→宝箱周，各 7 天，三周一个循环。
// 起点 2025-12-12 12:00 为黑市周开始。
const WEEK_ACTIVITY_START = new Date("2025-12-12T12:00:00");
const WEEK_DURATION = 7 * 24 * 60 * 60 * 1000;
const CYCLE_DURATION = 3 * WEEK_DURATION;

export function getCurrentActivityWeek(now = new Date()) {
  const elapsed = now.getTime() - WEEK_ACTIVITY_START.getTime();
  if (elapsed < 0) return null;
  const cyclePosition = elapsed % CYCLE_DURATION;
  if (cyclePosition < WEEK_DURATION) return "黑市周";
  if (cyclePosition < 2 * WEEK_DURATION) return "招募周";
  return "宝箱周";
}
