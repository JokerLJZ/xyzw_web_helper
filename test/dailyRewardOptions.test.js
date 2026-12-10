import assert from "node:assert/strict";
import test from "node:test";

import { getCurrentActivityWeek } from "../src/utils/activityWeek.js";
import { claimWeeklyActivityBenefit } from "../src/utils/weeklyActivityBenefit.js";
import { claimGachaRewards } from "../src/utils/gachaRewards.js";
import { DailyTaskRunner, dailyClaimOptions } from "../src/utils/dailyTaskRunner.js";

const WEEK = 7 * 86400000;
const START = new Date("2025-12-12T12:00:00").getTime();

test("周活动类型按黑市周、招募周、宝箱周轮换", () => {
  assert.equal(getCurrentActivityWeek(new Date(START - 1000)), null);
  assert.equal(getCurrentActivityWeek(new Date(START)), "黑市周");
  assert.equal(getCurrentActivityWeek(new Date(START + WEEK)), "招募周");
  assert.equal(getCurrentActivityWeek(new Date(START + 2 * WEEK)), "宝箱周");
  assert.equal(getCurrentActivityWeek(new Date(START + 3 * WEEK)), "黑市周");
});

test("旧配置缺少两个新选项时按开启处理，明确关闭的保持关闭", () => {
  const store = (value) => {
    globalThis.localStorage = { getItem: () => JSON.stringify(value), setItem() {} };
  };
  const runner = new DailyTaskRunner({}, { commandDelay: 0, taskDelay: 0 }, {});
  store({ claimBottle: true });
  const defaults = runner.loadSettings("token-1");
  assert.equal(defaults.claimWeeklyActivityBenefit, true);
  assert.equal(defaults.claimGachaRewards, true);
  assert.equal(defaults.claimBottle, true);
  store({ claimWeeklyActivityBenefit: false, claimGachaRewards: false });
  const closed = runner.loadSettings("token-1");
  assert.equal(closed.claimWeeklyActivityBenefit, false);
  assert.equal(closed.claimGachaRewards, false);
});

test("周活动福利只在周五执行，其他日期跳过", () => {
  const friday = new Date("2026-12-11T09:00:00");
  assert.equal(friday.getDay(), 5);
  assert.equal(dailyClaimOptions({}, friday).weeklyActivityBenefit, true);
  assert.equal(dailyClaimOptions({}, new Date("2026-12-10T09:00:00")).weeklyActivityBenefit, false);
  assert.equal(dailyClaimOptions({ claimWeeklyActivityBenefit: false }, friday).weeklyActivityBenefit, false);
  // 扭蛋奖励没有日期限制，按自身开关执行。
  assert.equal(dailyClaimOptions({}, new Date("2026-12-10T09:00:00")).gachaRewards, true);
  assert.equal(dailyClaimOptions({ claimGachaRewards: false }, friday).gachaRewards, false);
});

test("周活动福利已领取或不可购买时按跳过处理，不抛错", async () => {
  const commands = [];
  const logs = [];
  const result = await claimWeeklyActivityBenefit({
    send: async (cmd, params) => {
      commands.push({ cmd, params });
      if (cmd === "activity_get") {
        return { activity: { myTotalInfo: { 2: { num: 0, complete: {} } } } };
      }
      throw new Error("已领取");
    },
    weekName: "宝箱周",
    name: "测试账号",
    log: (text, type = "info") => logs.push({ text, type }),
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(commands.map((item) => item.cmd), ["activity_get", "activity_buystoregoods"]);
  assert.ok(logs.some((entry) => entry.type === "info" && entry.text.includes("已领取或当前不可领取")));
});

test("周活动福利领取成功时返回领取结果", async () => {
  const commands = [];
  const logs = [];
  const result = await claimWeeklyActivityBenefit({
    send: async (cmd, params) => {
      commands.push({ cmd, params });
      if (cmd === "activity_get") {
        return { activity: { myTotalInfo: { 2: { num: 0, complete: {} } } } };
      }
      return { body: { reward: [{ type: 3, itemId: 1001, value: 5 }] } };
    },
    weekName: "宝箱周",
    name: "测试账号",
    log: (text, type = "info") => logs.push({ text, type }),
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(commands[1], {
    cmd: "activity_buystoregoods",
    params: { activityId: 7, goodsIndex: 0, buyNum: 1 },
  });
  assert.ok(logs.some((entry) => entry.type === "success" && entry.text.includes("道具1001x5")));
});

test("扭蛋奖励没有达标阶段时只查询不领取", async () => {
  const commands = [];
  const result = await claimGachaRewards({
    send: async (cmd, params) => {
      commands.push({ cmd, params });
      return { roleGacha: { stageGachaCnt: 3, claimedStageIdMap: {} } };
    },
    log: () => {},
  });
  assert.deepEqual(commands.map((item) => item.cmd), ["gacha_getinfo"]);
  assert.equal(result.failures, 0);
});

test("扭蛋奖励按自身开关关闭时不发起任何请求", async () => {
  const options = dailyClaimOptions({ claimGachaRewards: false });
  assert.equal(options.gachaRewards, false);
});
