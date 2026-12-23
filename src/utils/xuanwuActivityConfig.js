import { loadOfficialTaskConfig } from "./officialTaskConfig.js";
// 只共享不可变配置；账号进度与领取记录不得放入此缓存。
const caches = new WeakMap();
export async function loadXuanwuActivityConfig(send, fetchConfig = globalThis.fetch) {
  const { dataBundleVer: version } = await send('system_getdatabundlever', { isAudit: false });
  if (typeof version !== 'string' || !/^[\w-]+$/.test(version)) throw new Error('缺少有效配置版本');
  let cache = caches.get(fetchConfig);
  if (!cache) caches.set(fetchConfig, cache = new Map());
  if (!cache.has(version)) {
    const loading = (async () => {
      const config = await loadOfficialTaskConfig(version, fetchConfig);
      return { cumulativeDrawConf: config.cumulativeDrawConf || config.CumulativeDrawConf,
        ActFestivalConf: config.ActFestivalConf,
        BattlePassMissionConf: config.BattlePassMissionConf,
        BattlePassConf: config.BattlePassConf };
    })();
    cache.set(version, loading);
    loading.catch(() => { if (cache.get(version) === loading) cache.delete(version); });
  }
  return cache.get(version);
}

/** 通行证档位：按 exp 升序，字段不完整的档位不参与领取判定。 */
export function getBlessingPassTiers(config, actId) {
  const tiers = Object.values(config?.BattlePassConf || {}).filter(t => Number(t.actId) === Number(actId));
  if (!tiers.length) throw new Error(`未找到活动${actId}的通行证档位配置`);
  return tiers.filter(t => Number.isSafeInteger(t.id) && Number.isFinite(t.exp) && t.exp > 0
    && Array.isArray(t.freeReward) && Array.isArray(t.payReward))
    .sort((a, b) => a.exp - b.exp);
}

export function getClaimableXuanwuMissions(config, actId, info) {
  const missions = Object.values(config?.BattlePassMissionConf || {}).filter(t => Number(t.actId) === Number(actId));
  if (!missions.length) throw new Error(`未找到活动${actId}的通行证任务配置`);
  return missions.filter(t => Number.isSafeInteger(t.id) && Number(t.completeValue) > 0
    && Number(info?.complete?.[t.id] || 0) >= Number(t.completeValue)
    && info?.taskClaimed?.[t.id] !== true);
}
