import { readFriends } from "./altFriends.js";

const names = ["金", "银", "铜"];
const entries = (map) => (map instanceof Map ? [...map] : Object.entries(map ?? {}));
const get = (map, key) => (map instanceof Map ? (map.get(key) ?? map.get(String(key))) : map?.[key]);
const slot = (role, type) => get(role.occupyInfo, type);
const helpers = (role) =>
  entries(role.bottleHelpers?.bottleHelper).filter(([, helper]) => helper?.helperState !== 3);

function count(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name}数据异常`);
  return value;
}

// 写入后只用当前账号的新快照确认。超时先回读，不重发购买、占用或领取。
async function change(ctx, command, params, confirmed) {
  let failure;
  let response;
  try {
    response = await ctx.send(command, params);
  } catch (error) {
    failure = error;
  }
  ctx.role = await ctx.refresh();
  if (!confirmed(ctx.role)) {
    if (command === "fight_startbottle" && response?.battleData?.result?.isWin === false) return false;
    throw failure || new Error(`${command} 未确认生效，已停止`);
  }
  return true;
}

export async function prepareBottles(ctx, gold) {
  // 在首次写入之前保存，停止请求超时时仍可恢复。
  const types = helpers(ctx.role)
    .filter(([, helper]) => helper?.helperState === 1)
    .map(([key]) => Number(key));
  if (types.some((type) => !names[type])) throw new Error("未知自动盐罐类型");
  ctx.recovery.types = types;
  const running = (role) => helpers(role).some(([, helper]) => helper.helperState === 1);
  if (running(ctx.role)) {
    await change(ctx, "bottlehelper_stop", { bottleType: -1 }, (role) => !running(role));
    ctx.log("已停止全部自动盐罐");
  }
  for (const [key, helper] of helpers(ctx.role)) {
    const bottleType = Number(key);
    if (!names[bottleType] || helper?.helperState !== 2) throw new Error("盐罐助手状态异常");
    if (gold && bottleType !== 0) continue;
    await change(
      ctx,
      "bottlehelper_delete",
      { bottleType },
      (role) => !helpers(role).some(([id]) => Number(id) === bottleType),
    );
    ctx.log(`已删除自动${names[bottleType]}罐`);
  }
  if (gold && slot(ctx.role, 0)) {
    await change(ctx, "bottle_cancel", { bottleType: 0 }, (role) => !slot(role, 0));
    ctx.log("已取消原有金罐占用");
  }
}

export async function restoreBottles(ctx) {
  const failures = [];
  for (const bottleType of ctx.recovery.types) {
    const running = (role) => get(role.bottleHelpers?.bottleHelper, bottleType)?.helperState === 1;
    if (running(ctx.role)) continue;
    try {
      const held = slot(ctx.role, bottleType);
      if (held) {
        // 只释放这次任务新占用且妨碍恢复的罐，不碰原有手动占用。
        if (ctx.recovery.targets.get(bottleType) !== held.beOccupyId || !held.beOccupyId) {
          throw new Error("位置已被其他盐罐占用");
        }
        await change(ctx, "bottle_cancel", { bottleType }, (role) => !slot(role, bottleType));
      }
      await change(ctx, "bottlehelper_start", { bottleType }, running);
      ctx.log(`已恢复自动${names[bottleType]}罐`, "success");
    } catch (error) {
      failures.push(`${names[bottleType]}罐：${error.message}`);
    }
  }
  if (failures.length) throw new Error(failures.join("，"));
}

function formation(role) {
  const busy = new Set(
    entries(role.occupyInfo).flatMap(([, info]) => entries(info.battleTeam).map(([, hero]) => hero)),
  );
  const battleTeam = new Map();
  for (const [key, hero] of entries(role.battleTeam)) {
    const id = hero?.heroId ?? hero;
    if (/^[0-4]$/.test(key) && Number.isSafeInteger(id) && id > 0 && !busy.has(id)) {
      battleTeam.set(Number(key), id);
    }
  }
  if (!battleTeam.size) throw new Error("当前阵容没有可出战的武将");
  return {
    battleTeam,
    lordWeaponId: count(role.lordWeaponId ?? 0, "玩具"),
    petUId: role.petData?.petUId ?? role.pet?.petUId ?? "",
  };
}

async function inspect(send, friendId) {
  const { extInfo } = await send("friend_getext", { friendId });
  if (
    !extInfo ||
    (extInfo.roleId && extInfo.roleId !== friendId) ||
    ![-1, 0, 1, 2, 3].includes(extInfo.bottleType) ||
    (extInfo.bottleOccupyId !== undefined && !Number.isSafeInteger(extInfo.bottleOccupyId))
  ) {
    throw new Error(`好友 ${friendId} 盐罐信息不完整`);
  }
  return { ...extInfo, bottleOccupyId: extInfo.bottleOccupyId ?? 0 };
}

async function claim(ctx, type, targetId, price) {
  const held = slot(ctx.role, type);
  if (held?.beOccupyId !== targetId || !(count(held.occupyEndTime, "结束时间") > 0)) {
    throw new Error("无法确认盐罐归属或结束时间");
  }
  const minutes = Math.ceil(Math.max(0, held.occupyEndTime * 1000 - ctx.now()) / 60000);
  const cost = minutes * price;
  if (count(ctx.role.diamond, "金砖") < cost) throw new Error("金砖不足，无法立即领取");
  await change(ctx, "bottle_claim", { bottleType: type, isFast: cost > 0 }, (role) => !slot(role, type));
  ctx.log(`已领取好友 ${targetId} 的${names[type]}罐，预计消耗 ${cost} 金砖`, "success");
}

async function occupy(ctx, targetId, ext, gold, config) {
  const { bottleType: type, bottleOccupyId: holder } = ext;
  const rules = config.ConstantConf;
  const price = count(rules.bottleFast, "加速单价");
  const held = slot(ctx.role, type);
  if (held && held.beOccupyId !== targetId) return "同类位置已被占用";
  if (!held) {
    if (holder === ctx.role.roleId) throw new Error("自身占用与好友状态不一致");
    const team = formation(ctx.role);
    const energy = count(ctx.role.hallEnergy, "精力");
    const need = count(holder > 0 ? rules.bottleAttack : rules.bottleHold, "占用精力");
    const buyNum = Math.max(0, need - energy);
    if (buyNum && !gold) return "精力不足";
    const energyCost = buyNum * count(rules.hallEnergyPrice, "精力单价");
    const times = get(config.BottleTime, type)?.boxPool;
    if (!Array.isArray(times) || !times.length) throw new Error("缺少盐罐时长配置");
    const cost = Math.ceil(count(Math.max(...times), "盐罐时长") / 60) * price;
    if (count(ctx.role.diamond, "金砖") < energyCost + cost) return "金砖不足";
    if (!ctx.battleVersion) {
      ctx.battleVersion = count((await ctx.send("fight_startlevel")).battleData?.version, "战斗版本");
      if (!ctx.battleVersion) throw new Error("战斗版本无效");
    }
    if (buyNum) {
      await change(ctx, "hall_buyenergy", { buyNum }, (role) => role.hallEnergy >= need);
      ctx.log(`已补充 ${buyNum} 点精力，预计消耗 ${energyCost} 金砖`);
    }
    // 开战参数没有颜色字段，购买和初始化后再次核对，避免占错刚刷新的罐子。
    const latest = await inspect(ctx.send, targetId);
    if (latest.bottleType !== type || latest.bottleOccupyId !== holder) return "盐罐状态已变化";
    ctx.recovery.targets.set(type, targetId);
    const won = await change(
      ctx,
      "fight_startbottle",
      {
        targetId,
        ...team,
        occupyId: holder > 0 ? holder : -1,
        battleVersion: ctx.battleVersion,
      },
      (role) => slot(role, type)?.beOccupyId === targetId,
    );
    if (!won) {
      ctx.recovery.targets.delete(type);
      return "争夺失败";
    }
  }
  await claim(ctx, type, targetId, price);
  ctx.recovery.targets.delete(type);
  return null;
}

// 金罐按轮重新拉好友列表。无进展时结束，避免对同一个防守者反复买精力。
export async function collectBottles(ctx, config, group = null) {
  const gold = !group;
  const claimed = new Set();
  let total = 0;
  let progress;
  do {
    progress = false;
    const friends = await readFriends(ctx.send);
    const skipped = [];
    for (const targetId of friends.keys()) {
      if (targetId === ctx.role.roleId || (group && !group.has(targetId))) continue;
      const ext = await inspect(ctx.send, targetId);
      if (gold && ext.bottleType !== 0) {
        claimed.delete(targetId);
        continue;
      }
      if (!gold && ![1, 2].includes(ext.bottleType)) {
        group.delete(targetId);
        continue;
      }
      if (claimed.has(targetId)) {
        skipped.push(`${targetId} 领取后仍显示原罐`);
        continue;
      }
      const reason = await occupy(ctx, targetId, ext, gold, config);
      if (reason) {
        skipped.push(`${targetId} ${reason}`);
        continue;
      }
      progress = true;
      total++;
      claimed.add(targetId);
      if (group) group.delete(targetId);
    }
    if (skipped.length) {
      ctx.log(skipped.join("，"), "warning");
      if (gold && !progress) throw new Error("仍有未领取金罐，本轮无进展");
    }
  } while (gold && progress);
  ctx.log(`本次共领取 ${total} 个${gold ? "金" : "银铜"}罐`);
}
