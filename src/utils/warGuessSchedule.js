// ApexScheduleConf, stage 10, official data bundle f086ba2253.
const finals = [
  ["2026/08/16", 72000],
  ["2026/09/06", 72000],
  ["2026/09/27", 72000],
  ["2026/10/18", 72000],
  ["2026/11/08", 72000],
  ["2026/11/29", 72000],
  ["2026/12/20", 72000],
  ["2027/01/10", 72000],
  ["2027/01/31", 72000],
  ["2027/02/21", 72000],
  ["2027/03/21", 72000],
  ["2027/06/02", 72000],
];

export function getWarGuessAvailability(now = Date.now()) {
  const beijing = new Date(now + 8 * 3600000).toISOString();
  const today = beijing.slice(0, 10).replaceAll("-", "/");
  const next = finals.find(([date]) => date >= today);
  if (!next) return { open: false, tip: "当前没有月赛赛程，暂时无法助威" };

  const [date, fightTime] = next;
  const dayStart = Date.parse(date.replaceAll("/", "-") + "T00:00:00+08:00");
  const closeAt = dayStart + (fightTime - 300) * 1000;
  const closeTime = new Date(closeAt + 8 * 3600000).toISOString().slice(11, 16);
  if (date !== today) return { open: false, tip: `月赛助威仅在决赛日 ${date} ${closeTime} 前开放（北京时间）` };
  if (now >= closeAt) return { open: false, tip: `月赛助威已截止（${date} ${closeTime}，北京时间）` };
  return { open: true, tip: "" };
}
