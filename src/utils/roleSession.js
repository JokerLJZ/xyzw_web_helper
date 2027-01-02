import { openDB } from "idb";
import { transformToken } from "@/utils/token.ts";

// 登录角色与选中的区服角色可能不同。先核对登录身份，连接后再核对实际角色。
export async function roleSession(store, id, stopped) {
  const entry = () => store.gameTokens.find((token) => token.id === id);
  const original = entry();
  if (!original || original.wsUrl || stopped())
    throw Error("账号不可用或已暂停");
  const { token, roleId, server } = original;
  function check(delay = 0) {
    const current = entry();
    if (
      stopped(delay) ||
      !current ||
      current.wsUrl ||
      current.token !== token ||
      current.roleId !== roleId ||
      current.server !== server
    )
      throw Error("账号已变化或已暂停，请重新查询");
  }
  const db = await openDB("xyzw", 1);
  let bin;
  try {
    bin = (await db.get("tokens", id))?.data;
  } finally {
    db.close();
  }
  check();
  if (!bin) return null;
  let session;
  try {
    const login = JSON.parse(token)?.roleId;
    if (!bin.byteLength || !/^[1-9]\d{0,21}$/.test(String(login)))
      throw Error();
    session = await transformToken(bin, check);
    const auth = JSON.parse(session);
    if (!auth?.roleToken || String(auth.roleId) !== String(login))
      throw Error();
  } catch {
    throw Error("临时登录核验失败，请检查账号登录来源");
  }
  check();
  return session;
}
