const WEEK = 7 * 86400;
const MIN_POWER = 9_000_000_000;

export async function readFriends(send, command = "friend_list") {
  const result = await send(command);
  // Friend_Resp / Friend_ApplyListResp 均初始化空映射，允许只返回默认字段。
  const { friendList } = result;
  if (
    friendList === undefined &&
    !Array.isArray(result) &&
    typeof result === "object" &&
    Object.keys(result).every((key) => ["leftReceiveCnt", "_originalCmd"].includes(key))
  )
    return new Map();
  if (!friendList || typeof friendList !== "object") throw new Error("好友名单缺失");
  const friends = new Map();
  for (const item of friendList instanceof Map ? friendList.values() : Object.values(friendList)) {
    if (!Number.isSafeInteger(item?.roleId) || item.roleId <= 0) throw new Error("好友角色 ID 异常");
    friends.set(item.roleId, item);
  }
  return friends;
}

export function shouldRemoveFriend(friend, lowPower, now) {
  if (lowPower) {
    return Number.isSafeInteger(friend.power) && friend.power >= 0 && friend.power < MIN_POWER;
  }
  if (friend.isOnline || !Number.isSafeInteger(friend.lastOnline) || friend.lastOnline <= 0) return false;
  const lastSeen = Math.max(friend.lastOnline, friend.lastLogin ?? 0);
  return Number.isSafeInteger(lastSeen) && lastSeen <= Math.floor(now / 1000) - WEEK;
}

export async function cleanFriends({ send, now, log }, lowPower, protectedIds = new Set()) {
  const friends = await readFriends(send);
  const removed = [];
  for (const [friendId, friend] of friends) {
    if (protectedIds.has(friendId) || !shouldRemoveFriend(friend, lowPower, now())) continue;
    try {
      await send("friend_remove", { friendId });
    } catch (error) {
      if ((await readFriends(send)).has(friendId)) throw error;
    }
    removed.push(friendId);
  }
  const current = removed.length ? await readFriends(send) : friends;
  if (removed.some((id) => current.has(id))) throw new Error("好友删除未完全生效");
  log(`已确认删除 ${removed.length} 名好友`);
  return current;
}

export async function removeAllFriends({ send, role, log }) {
  const friends = await readFriends(send);
  friends.delete(role.roleId);
  const friendIdList = [...friends.keys()];
  if (!friendIdList.length) {
    log("没有可删除的好友");
    return;
  }

  // 只提交本次读取的名单。回包丢失时同样查名单，不重发删除。
  try {
    await send("friend_batchremove", { friendIdList });
  } catch (error) {
    log(`批量删除未确认，正在复查：${error.message}`, "warning");
  }
  const current = await readFriends(send);
  current.delete(role.roleId);
  const remaining = friendIdList.filter((id) => current.has(id)).length;
  log(`已确认删除 ${friendIdList.length - remaining} 名好友`);
  if (current.size) throw new Error(`仍有 ${current.size} 名好友，已停止删除，请检查名单`);
}

// 每对只按选择顺序向后申请。反向已有申请时直接通过，不接收组外申请。
export async function connectFriends({ send, log, role }, group) {
  const friends = await readFriends(send);
  const incoming = await readFriends(send, "friend_applylist");
  const index = group.findIndex((member) => member.roleId === role.roleId);
  let agreed = 0,
    applied = 0;
  const errors = [];
  for (const [i, peer] of group.entries()) {
    const friendId = peer.roleId;
    if (i === index || friends.has(friendId) || peer.friends.has(role.roleId)) continue;
    try {
      if (incoming.has(friendId)) {
        try {
          await send("friend_agree", { friendId });
        } catch (error) {
          if (!(await readFriends(send)).has(friendId)) throw error;
        }
        agreed++;
      } else if (i > index && !peer.pending.has(role.roleId)) {
        await send("friend_apply", { friendId });
        applied++;
      }
    } catch (error) {
      // 接收方随后会重新查询申请和好友列表，超时也不补发。
      log(`处理好友 ${friendId} 未确认：${error.message}`, "warning");
      if (!error.code) throw error;
    }
  }
  const current = await readFriends(send);
  group[index].friends = current;
  for (const peer of group.slice(0, index)) {
    if (!current.has(peer.roleId) && !peer.friends.has(role.roleId)) errors.push(peer.roleId);
  }
  log(`已申请 ${applied} 人，通过 ${agreed} 人`);
  if (errors.length) throw new Error(`未确认互为好友：${errors.join("、")}`);
}
