import { DEFAULT_SALT_BATTLE_SETTINGS } from "@/utils/saltWarRunner.js";
import { DEFAULT_WEIRD_TOWER_CLIMB_COUNT } from "@/utils/evoTowerRewards.js";
import { DEFAULT_JIANGHU_BLACK_MARKET_PURCHASES } from "@/utils/jianghuBlackMarketWeekly.js";
/**
 * 批量日常任务常量配置
 */

import {
  DEFAULT_BLACK_MARKET_DISCOUNTS,
  DEFAULT_BLACK_MARKET_REFRESH_COUNT,
} from "@/utils/blackMarket.js";
import { REDEMPTION_CODE_MODES } from "@/utils/redemptionCodes.js";

// 宝箱类型选项
export const boxTypeOptions = [
  { label: "木质宝箱", value: 2001 },
  { label: "青铜宝箱", value: 2002 },
  { label: "黄金宝箱", value: 2003 },
  { label: "铂金宝箱", value: 2004 },
];

// 鱼竿类型选项
export const fishTypeOptions = [
  { label: "普通鱼竿", value: 1 },
  { label: "黄金鱼竿", value: 2 },
];

// 阵容选项
export const formationOptions = [1, 2, 3, 4, 5, 6].map((v) => ({
  label: `阵容${v}`,
  value: v,
}));

// BOSS次数选项
export const bossTimesOptions = [0, 1, 2, 3, 4].map((v) => ({
  label: `${v}次`,
  value: v,
}));

export const scheduledTaskEffects = {
  batchApexGuess: "按原策略参与逐鹿盐山竞猜，依据活动开放状态执行",
  legionStoreBuySkinCoins: "消耗俱乐部商店货币，本轮最多购买 5 次皮肤币",
  batchAutoStarBook: "消耗可用升星材料并领取图鉴奖励",
  batchAdjustDiaochanBossFormation: "调整阵容；超过 250 级的貂蝉经确认下阵后重置并升回 250 级",
  batchAdjustBeginnerFormation: "培养指定武将、切换入门阵容并卸下玩具",
  batchEmptyFormation: "保留一名紫将，并卸下玩具和宠物",
  batchUpgradeShoeToy: "按原条件临时换阵并消耗材料升级皮鞋，结束后尝试恢复推图阵容",
  batchResetHeroAndUpgradeLord: "每次执行时，主公未满6000级会先重置一名最高级英雄，不自动恢复阵容",
  batchUpgradeLordTo6000: "消耗金币和进阶石，主公达到 6000 级或资源不足时停止",
};

export function requiresScheduleConfirmation(taskName) {
  return Object.hasOwn(scheduledTaskEffects, taskName);
}

const scheduledTasksWithoutAccountRetry = new Set([
  "batchApexShopExchange", "batchCheerShopPurchase", "batchCampfireLottery",
  "batchLegacyFullGift", "batchAutoFeudatory", "batchReleaseFeudatory",
  ...Object.keys(scheduledTaskEffects),
]);

export function getScheduledTaskRetryRounds(task) {
  return task.manual || task.recovered ||
    task.selectedTasks.some(name => scheduledTasksWithoutAccountRetry.has(name)) ? 0 : 2;
}

// 可用的定时任务列表
export const availableTasks = [
  { label: "逐鹿盐山竞猜", value: "batchApexGuess" },
  { label: "一键购买俱乐部5皮肤币", value: "legionStoreBuySkinCoins" },
  { label: "自动升星图鉴", value: "batchAutoStarBook" },
  { label: "貂蝉Boss阵容", value: "batchAdjustDiaochanBossFormation" },
  { label: "入门阵容", value: "batchAdjustBeginnerFormation" },
  { label: "无将阵容", value: "batchEmptyFormation" },
  { label: "自动升级皮鞋玩具", value: "batchUpgradeShoeToy" },
  { label: "重置最高级英雄并升级主公至6000级", value: "batchResetHeroAndUpgradeLord" },
  { label: "主公升级至6000级（不重置）", value: "batchUpgradeLordTo6000" },
  { label: "竞技大厅商店兑换", value: "batchApexShopExchange" },
  { label: "助威商店采购", value: "batchCheerShopPurchase" },
  { label: "日常任务", value: "startBatch" },
  { label: "领取挂机", value: "claimHangUpRewards" },
  { label: "一键加钟", value: "batchAddHangUpTime" },
  { label: "重置罐子", value: "resetBottles" },
  { label: "一键领取罐子", value: "batchlingguanzi" },
  { label: "一键爬塔", value: "climbTower" },
  { label: "一键星级挑战一次", value: "batchNightmareStarOnce" },
  { label: "一键怪异塔", value: "batchWeirdTower" },
  { label: "批量开箱", value: "batchOpenBox" },
  { label: "按积分开箱", value: "batchOpenBoxByPoints" },
  { label: "领取藏品奖励", value: "batchClaimCollectionRewards" },
  { label: "领取卡牌图鉴奖励", value: "batchClaimCardCollectionRewards" },
  { label: "领取宝箱积分", value: "batchClaimBoxPointReward" },
  { label: "领取周活动福利", value: "batchClaimWeeklyActivityBenefit" },
  { label: "智能宝箱周任务", value: "batchSmartBoxWeekly" },
  { label: "智能招募周任务", value: "batchSmartRecruitWeekly" },
  { label: "智能黑市周任务", value: "batchSmartBlackMarketWeekly" },
  { label: "使用仓库物品", value: "batchUseWarehouseItems" },
  { label: "精铁一键升级装备", value: "batchUpgradeEquipment" },
  { label: "一键替换鱼灵", value: "batchReplaceBestFishArtifact" },
  { label: "自动兑换码", value: "batchRedeemCodes" },
  { label: "批量钓鱼", value: "batchFish" },
  { label: "批量招募", value: "batchRecruit" },
  { label: "自动梦境", value: "batchmengjing" },
  { label: "比赛房间关注及奖励", value: "batchMatchRoom" },
  { label: "一键俱乐部签到", value: "batchclubsign" },
  { label: "一键盐场报名（周六）", value: "batchSaltSignup" },
  { label: "自动盐场（一次攻击）", value: "batchSaltBattle" },
  { label: "自动营地报名（周日）", value: "batchCampSignup" },
  { label: "自动蟠桃报名（周日）", value: "batchPeachSignup" },
  { label: "批量黄金天宫助威", value: "batchGoldenCheer" },
  { label: "自动营地挑战（周二至周四）", value: "batchCampChallenge" },
  { label: "篝火奇遇全量抽奖", value: "batchCampfireLottery" },
  { label: "一键竞技场战斗3次", value: "batcharenafight" },
  { label: "一键钓鱼补齐", value: "batchTopUpFish" },
  { label: "一键金鱼杆补齐", value: "batchTopUpGoldFish" },
  { label: "批量加入俱乐部", value: "batchJoinLegion" },
  { label: "水晶升级至资源不足", value: "batchUpgradeCrystal" },
  { label: "领取扭蛋奖励", value: "batchClaimGachaRewards" },
  { label: "升级当前佩戴宠物", value: "batchUpgradeAllPets" },
  { label: "宠物图鉴一键激活领奖", value: "batchActivatePetBooks" },
  { label: "佩戴优先宠物", value: "batchEquipHighestLevelPet" },
  { label: "自动合成并佩戴宠物(小号专用)", value: "batchAltMergeAndEquipPets" },
  { label: "自动合成宠物", value: "batchMergePets" },
  { label: "战士科技依次升满", value: "batchMaxWarriorLegionTech" },
  { label: "领取成就奖励", value: "batchClaimAchievementRewards" },
  { label: "收取邮件", value: "batchClaimMailAttachments" },
  { label: "自动技能觉醒", value: "batchAwakenHeroSkills" },
  { label: "小号自动洗练", value: "batchAltAccountRefine" },
  { label: "珍珠买赤羽", value: "batchBuyRedFeatherWithPearls" },
  { label: "珍珠买八卦鱼", value: "batchBuyBaguaWithPearls" },
  { label: "珍珠采购（赤羽优先，再买八卦）", value: "batchBuyPearlFish" },
  { label: "一键竞技场补齐", value: "batchTopUpArena" },
  { label: "一键换皮闯关", value: "skinChallenge" },
  { label: "一键购买四圣碎片", value: "legion_storebuygoods" },
  { label: "盐锭购买白玉", value: "legionStoreBuyWhiteJade" },
  { label: "同步黑市采购清单", value: "store_syncpurchaseconfig" },
  { label: "一键黑市采购", value: "store_purchase" },
  { label: "黑市按折扣直购", value: "store_discount_purchase" },
  { label: "免费领取珍宝阁", value: "collection_claimfreereward" },
  { label: "批量领取功法残卷", value: "batchLegacyClaim" },
  { label: "批量开始探索功法", value: "batchLegacyBeginHangUp" },
  { label: "批量领取特权功法", value: "batchLegacyClaimChargeReward" },
  { label: "批量赠送功法残卷", value: "batchLegacyGiftSendEnhanced" },
  { label: "全量功法残卷赠送", value: "batchLegacyFullGift" },
  { label: "一键领取蟠桃园任务", value: "batchClaimPeachTasks" },
  { label: "灯神到达11层扫荡魔毯", value: "batchAltGenieSweep" },
  { label: "一键扫荡灯神", value: "batchGenieSweep" },
  { label: "自动挑战群雄灯神", value: "batchChallengeGroupGenie" },
  { label: "自动挑战魏蜀吴灯神", value: "batchChallengeThreeKingdomsGenie" },
  { label: "主线关卡信息获取", value: "batchPushMainLevelInfo" },
  { label: "一键解锁大冲关皮肤", value: "batchUnlockStudySkins" },
  { label: "领取俱乐部大事件奖励", value: "batchClaimClubEventRewards" },
  { label: "领取并删除系统邮件与公告", value: "batchCleanupSystemMail" },
  { label: "一键删除咸主战报", value: "batchDeleteLordReports" },
  { label: "一键释放咸臣", value: "batchReleaseFeudatory" },
  { label: "自动寻找咸臣", value: "batchAutoFeudatory" },
  { label: "查询咸主并推送", value: "batchCheckSaltMasters" },
  { label: "小号前期推图阵容", value: "batchAdjustEarlyMainLevelFormation" },
  { label: "小号推图默认阵容调整", value: "batchAdjustMainLevelFormation" },
  {
    label: "挂机升级并领整数关卡奖励",
    value: "batchUpgradeHangUpAndClaimOrderRewards",
  },
  { label: "充值活动标准任务", value: "batchRechargeStandard" },
  { label: "闲来入镜任务", value: "batchPhotoStandard" },
  { label: "闲来入镜兑换白玉", value: "batchPhotoWhiteJade" },
  { label: "一键玄武赐福", value: "batchXuanwuBlessing" },
  {
    label: "领取消耗活动奖励",
    value: "batchClaimConsumptionRewards",
  },
  {
    label: "使用消耗活动普通道具",
    value: "batchUseConsumptionActivityItems",
  },
  {
    label: "玄武活动兑换宠物饼干",
    value: "batchExchangeXuanwuPetCookies",
  },
];

// 月度任务目标
export const FISH_TARGET = 320;
export const GOLD_FISH_TARGET = 160;
export const ARENA_TARGET = 240;

// 任务表列配置
export const taskColumns = [
  { title: "任务名称", key: "name", width: 150 },
  { title: "运行类型", key: "runType", width: 100 },
  {
    title: "运行时间",
    key: "runTime",
    width: 150,
    render: (row) => {
      return row.runType === "daily" ? row.runTime : row.cronExpression;
    },
  },
  {
    title: "选中账号",
    key: "selectedTokens",
    width: 150,
    render: (row) => `${row.selectedTokens.length} 个`,
  },
  {
    title: "选中任务",
    key: "selectedTasks",
    width: 150,
    render: (row) => `${row.selectedTasks.length} 个`,
  },
  {
    title: "状态",
    key: "enabled",
    width: 80,
    render: (row) => (row.enabled ? "启用" : "禁用"),
  },
  { title: "操作", key: "actions", width: 150 },
];

// 默认设置
export const defaultSettings = {
  arenaFormation: 1,
  towerFormation: 1,
  bossFormation: 1,
  bossTimes: 2,
  claimBottle: true,
  payRecruit: false,
  openBox: false,
  autoDiamondBoxPaidRecruit: false,
  arenaEnable: true,
  claimHangUp: true,
  claimEmail: true,
  mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
  blackMarketPurchase: true,
  blackMarketDiscountPurchase: false,
  holyBeastFragmentPurchase: false,
  whiteJadePurchase: false,
  mondayResourcePurchase: false,
  apexDailyEnable: false,
  matchRoomEnable: true,
  studyEnable: true,
  dreamEnable: true,
  genieSweepEnable: false,
  genieChallengeEnable: false,
  monthlyFishTopUpEnable: true,
  monthlyArenaTopUpEnable: true,
  claimWeeklyActivityBenefit: true,
  claimGachaRewards: true,
};

// 默认批量设置
export const defaultBatchSettings = {
  cheerShopPurchases: {},
  apexShopGoods: [],
  saltBattle: { ...DEFAULT_SALT_BATTLE_SETTINGS },
  legionId: null,
  crystalHeroId: 107,
  feudatoryRescueTokenId: null,
  altRefineHeroId: 107,
  altRefineLimit: 1000,
  altRefineCustom: false,
  altRefineAttrs: [1, 9, 14],
  altRefineMinColor: 6,
  altRefineCountEnabled: false,
  altRefineCount: 1,
  altRefineCountAttr: 9,
  pearlFishAutoUpgrade: true,
  petMergeMaxColor: 4,
  fishReplacementHeroId: 107,
  crystalLockAttribute: true,
  redemptionCodeMode: REDEMPTION_CODE_MODES.DEFAULT,
  customRedemptionCodes: "",
  boxCount: 100,
  fishCount: 100,
  recruitCount: 100,
  defaultBoxType: 2001,
  defaultFishType: 1,
  receiverId: "",
  password: "",
  blackMarketDiscounts: { ...DEFAULT_BLACK_MARKET_DISCOUNTS },
  blackMarketRefreshCount: DEFAULT_BLACK_MARKET_REFRESH_COUNT,
  jianghuBlackMarketPurchases: { ...DEFAULT_JIANGHU_BLACK_MARKET_PURCHASES },
  weeklyRewardChoices: { box: 1, recruit: 1, blackMarket: 1 },
  tokenListColumns: 2,
  commandDelay: 500,
  taskDelay: 500,
  weirdTowerClimbCount: DEFAULT_WEIRD_TOWER_CLIMB_COUNT,
  maxActive: 2,
  connectionTimeout: 10000,
  reconnectDelay: 1000,
  maxLogEntries: 1000,
  // 页面刷新配置
  enableRefresh: false,
  refreshType: "interval", // 'interval' | 'cron'
  refreshInterval: 360,
  refreshCronExpression: "",
  refreshMaxStaleHours: 0,
  enableMissedTaskReExecution: false,
  // 推送通知配置
  wxpusherEnabled: false,
  wxpusherAppToken: "",
  wxpusherUids: "",
  pushplusEnabled: false,
  pushplusToken: "",
};

// 默认模板
export const defaultTemplate = {
  arenaFormation: 1,
  towerFormation: 1,
  bossFormation: 1,
  bossTimes: 2,
  claimBottle: true,
  payRecruit: false,
  openBox: false,
  autoDiamondBoxPaidRecruit: false,
  arenaEnable: true,
  claimHangUp: true,
  claimEmail: true,
  mondayMailCleanup: false,
  mondayNightmareStarOnce: false,
  blackMarketPurchase: true,
  blackMarketDiscountPurchase: false,
  holyBeastFragmentPurchase: false,
  whiteJadePurchase: false,
  mondayResourcePurchase: false,
  apexDailyEnable: false,
  matchRoomEnable: true,
  studyEnable: true,
  dreamEnable: true,
  genieSweepEnable: false,
  genieChallengeEnable: false,
  monthlyFishTopUpEnable: true,
  monthlyArenaTopUpEnable: true,
  claimWeeklyActivityBenefit: true,
  claimGachaRewards: true,
};

// 默认任务表单
export const defaultTaskForm = {
  name: "",
  runType: "daily",
  runTime: undefined,
  cronExpression: "",
  selectedTokens: [],
  selectedTasks: [],
  enabled: true,
};

// 默认助手设置
export const defaultHelperSettings = {
  boxType: 2001,
  fishType: 1,
  count: 100,
};
