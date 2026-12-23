import { officialConfigFetch } from "./officialConfigFixture.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTasksXuanwuBlessing} from '../src/utils/batch/tasksXuanwuBlessing.js';
import {getXuanwuActBase} from '../src/utils/towerActId.js';

const DAY = 86400000;
const dayStart = (time) => Math.floor((time + 8 * 3600000) / DAY) * DAY - 8 * 3600000;
const base6 = getXuanwuActBase();
const actId = Number(base6 + '1');
const lotteryActId = Number(base6 + '2');
const signActId = Number(base6 + '5');
const PASS_ITEM = 5294;
const LOTTERY_ITEM = 5295;

const config = ({ lastDay }) => ({
  ActFestivalConf: {
    [actId]: { id: actId, actType: 9, itemId: PASS_ITEM, start: 1, end: 2 },
    [lotteryActId]: {
      id: lotteryActId, actType: 35, itemId: LOTTERY_ITEM, start: 1,
      end: Math.floor((lastDay ? dayStart(Date.now()) + 20 * 3600000 : dayStart(Date.now()) + 3 * DAY) / 1000),
    },
  },
  BattlePassMissionConf: [{ id: 1, actId, completeValue: 1 }],
  BattlePassConf: [{ id: 1281, actId, exp: 1000, freeReward: [{ type: 3, itemId: LOTTERY_ITEM, value: 1 }], payReward: [] }],
  cumulativeDrawConf: [
    { id: 68, actId: lotteryActId, cumulativeNum: 5, rankReward: [{ type: 3, itemId: LOTTERY_ITEM, value: 1 }] },
    { id: 69, actId: lotteryActId, cumulativeNum: 10, rankReward: [{ type: 3, itemId: LOTTERY_ITEM, value: 1 }] },
  ],
});

const harness = ({ lastDay, items, rewardClaimed = {}, purchased = false, taskClaimed = false, version = 'flow', onCommand, roleReads = [] }) => {
  const calls = [];
  const logs = [];
  const status = {};
  const state = {
    items: { [PASS_ITEM]: { quantity: items[PASS_ITEM] ?? 0 }, [LOTTERY_ITEM]: { quantity: items[LOTTERY_ITEM] ?? 0 } },
    lotteryNum: 0,
    cumulativeClaimedMap: {},
    rewardClaimed: { ...rewardClaimed },
    purchased,
    taskClaimed,
  };
  // 假服务器与执行器保持一致：奖励里的道具同步进库存
  const grant = (rewards) => {
    for (const reward of rewards) {
      if (Number(reward.type) !== 3) continue;
      const itemId = Number(reward.itemId);
      state.items[itemId] = { quantity: (state.items[itemId]?.quantity ?? 0) + Number(reward.value) };
    }
    return rewards;
  };
  const warOrderInfo = () => ({
    complete: { 1: 1 },
    taskClaimed: state.taskClaimed ? { 1: true } : {},
    rewardClaimed: state.rewardClaimed,
    purchased: state.purchased,
  });
  const runner = createTasksXuanwuBlessing({
    selectedTokens: { value: ['a'] },
    tokens: { value: [{ id: 'a', name: '测试' }] },
    tokenStatus: { value: status },
    isRunning: { value: false },
    shouldStop: { value: false },
    ensureConnection: async () => {},
    releaseConnectionSlot: () => {},
    addLog: (l) => logs.push(l),
    message: { success: () => {} },
    currentRunningTokenId: { value: null },
    delayConfig: { command: 1 },
    rateLimitWaitMs: 1,
    tokenStore: {
      sendGetRoleInfo: async () => {
        calls.push(['role_getroleinfo', {}]);
        roleReads.push(JSON.parse(JSON.stringify(state.items)));
        return { role: { items: JSON.parse(JSON.stringify(state.items)) } };
      },
      closeWebSocketConnection: () => {},
      sendMessageWithPromise: async (id, cmd, p) => {
        calls.push([cmd, p]);
        if (onCommand && (await onCommand(cmd, p, state)) === false) return {};
        switch (cmd) {
          case 'system_getdatabundlever': return { dataBundleVer: version };
          case 'activity_warorderget': return { activity: { warOrderActivityInfo: { [actId]: warOrderInfo() } } };
          case 'activity_warordertaskclaim':
            state.taskClaimed = true;
            return { reward: grant([{ type: 3, itemId: PASS_ITEM, value: 500 }]), activity: { warOrderActivityInfo: { [actId]: warOrderInfo() } } };
          case 'activity_warorderrewardclaim': {
            state.rewardClaimed[1281] = 1;
            return { reward: grant([{ type: 3, itemId: LOTTERY_ITEM, value: 1 }]), activity: { warOrderActivityInfo: { [actId]: warOrderInfo() } } };
          }
          case 'activity_commonbuygoods': return { reward: [] };
          case 'activity_claimsignreward': return { reward: grant([{ type: 3, itemId: 10002, value: 100 }]) };
          case 'activity_lottery': {
            state.items[LOTTERY_ITEM].quantity -= p.times;
            state.lotteryNum += p.times;
            return { reward: [], lotteryInfo: { lotteryNum: state.lotteryNum, cumulativeClaimedMap: { ...state.cumulativeClaimedMap } } };
          }
          case 'activity_claimlotterycumulative':
            state.cumulativeClaimedMap[p.id] = true;
            return { reward: grant([{ type: 3, itemId: LOTTERY_ITEM, value: 1 }]), lotteryInfo: { lotteryNum: state.lotteryNum, cumulativeClaimedMap: { ...state.cumulativeClaimedMap } } };
          case 'activity_getlotteryinfo':
            return { lotteryInfo: { lotteryNum: state.lotteryNum, cumulativeClaimedMap: { ...state.cumulativeClaimedMap } } };
          default: return {};
        }
      },
    },
  });
  const original = globalThis.fetch;
  globalThis.fetch = officialConfigFetch(version, config({ lastDay }));
  return { runner, calls, logs, status, state, restore: () => { globalThis.fetch = original; } };
};

const run = async (options) => {
  const h = harness(options);
  try {
    await h.runner.batchXuanwuBlessing();
    return h;
  } finally {
    h.restore();
  }
};

const of = (calls, cmd) => calls.filter(([name]) => name === cmd).map(([, p]) => p);

test('非最后一天库存够十连时抽一次十连，点卯只领当天，通行证无可领档位时不发请求', async () => {
  const h = await run({ lastDay: false, items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 25 } });
  assert.deepEqual(of(h.calls, 'activity_lottery'), [{ times: 10 }]);
  assert.deepEqual(of(h.calls, 'activity_claimsignreward'), [{ activityId: signActId, patchDay: 0 }]);
  assert.equal(of(h.calls, 'activity_warorderrewardclaim').length, 0);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('平日抽奖10次')));
  // 正常路径只查一次角色库存，不做多次查询
  assert.equal(of(h.calls, 'role_getroleinfo').length, 1);
});

test('平日库存不足十连时逐次单抽到用完', async () => {
  const h = await run({ lastDay: false, items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 3 } });
  assert.deepEqual(of(h.calls, 'activity_lottery'), [{ times: 1 }, { times: 1 }, { times: 1 }]);
  assert.equal(h.state.items[LOTTERY_ITEM].quantity, 0);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('平日抽奖3次')));
});

test('十连被拒且库存未减少时降级为逐次单抽，每天次数不超上限', async () => {
  const h = await run({
    lastDay: false,
    items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 25 },
    onCommand: async (cmd, p) => {
      if (cmd === 'activity_lottery' && p.times > 1) throw Error('服务器错误: 200001 - 参数错误');
      return undefined;
    },
  });
  assert.deepEqual(of(h.calls, 'activity_lottery'), [
    { times: 10 },
    { times: 1 }, { times: 1 }, { times: 1 }, { times: 1 }, { times: 1 },
    { times: 1 }, { times: 1 }, { times: 1 }, { times: 1 }, { times: 1 },
  ]);
  // 抽 10 次后累抽 5/10 档各返还 1 个灵契：25 - 10 + 2
  assert.equal(h.state.items[LOTTERY_ITEM].quantity, 17);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('降级为逐次单抽')));
  // 十连失败才查一次库存确认
  assert.equal(of(h.calls, 'role_getroleinfo').length, 2);
});

test('十连失败但库存已减少时按已抽次数结算，不重复抽', async () => {
  const h = await run({
    lastDay: false,
    items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 25 },
    onCommand: async (cmd, p, state) => {
      if (cmd === 'activity_lottery' && p.times > 1) {
        state.items[LOTTERY_ITEM].quantity -= p.times;
        throw Error('服务器错误: 200002 - 响应超时');
      }
      return undefined;
    },
  });
  assert.deepEqual(of(h.calls, 'activity_lottery'), [{ times: 10 }]);
  assert.equal(h.state.items[LOTTERY_ITEM].quantity, 15);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('库存已减少')));
});

test('通行证先判断：有可领档位才领取，领取后不再空转', async () => {
  const h = await run({ lastDay: false, items: { [PASS_ITEM]: 1500, [LOTTERY_ITEM]: 3 } });
  assert.equal(of(h.calls, 'activity_warorderrewardclaim').length, 1);
  assert.equal(h.status.a, 'completed');
});

test('最后一天抽到道具用完为止，收尾以服务器库存核对', async () => {
  const roleReads = [];
  const h = await run({ lastDay: true, items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 25 }, roleReads });
  // 库存不足十连时按客户端行为单抽；累抽奖励产出的道具在下一轮继续抽完
  assert.deepEqual(of(h.calls, 'activity_lottery').map((p) => p.times), [10, 10, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(h.state.items[LOTTERY_ITEM].quantity, 0);
  assert.equal(roleReads.at(-1)[LOTTERY_ITEM].quantity, 0);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('最后一天全量')));
});

test('最后一天达到轮数上限仍有剩余时标记未完成', async () => {
  const h = await run({
    lastDay: true,
    items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 10 },
    onCommand: async (cmd, p, state) => {
      // 抽奖后服务器又返还道具，制造永远抽不完的场景
      if (cmd === 'activity_lottery') state.items[LOTTERY_ITEM].quantity += p.times * 2;
      return undefined;
    },
  });
  assert.equal(h.status.a, 'failed');
  assert.ok(h.logs.some((l) => l.message.includes('轮上限') && l.message.includes('未使用')));
});

test('限流后等待重试，恢复后继续完成', async () => {
  let limited = 0;
  const h = await run({
    lastDay: false,
    items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 2 },
    onCommand: async (cmd) => {
      if (cmd === 'activity_lottery' && limited < 2) { limited += 1; throw Error('服务器错误: 200400 - 操作太快'); }
      return undefined;
    },
  });
  assert.equal(limited, 2);
  // 库存不足十连走单抽：前三次是同一笔单抽的限流重试，之后继续抽到用完
  assert.deepEqual(of(h.calls, 'activity_lottery'), [{ times: 1 }, { times: 1 }, { times: 1 }, { times: 1 }]);
  assert.equal(h.status.a, 'completed');
  assert.ok(h.logs.some((l) => l.message.includes('触发限流')));
});

test('连续三轮仍限流则跳过该账号', async () => {
  const h = await run({
    lastDay: false,
    items: { [PASS_ITEM]: 0, [LOTTERY_ITEM]: 2 },
    onCommand: async (cmd) => {
      if (cmd === 'activity_warorderget') throw Error('服务器错误: 200400 - 操作太快');
      return undefined;
    },
  });
  assert.equal(of(h.calls, 'activity_warorderget').length, 4);
  assert.equal(h.status.a, 'failed');
  assert.ok(h.logs.some((l) => l.message.includes('限流') && l.message.includes('跳过')));
});
