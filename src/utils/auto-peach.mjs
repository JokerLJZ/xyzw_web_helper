// Uses the official battlefield view models. A missing route excludes the ship.
export function choosePeachShip(battlefield, sourceMap) {
  const self = battlefield.self;
  if (!self || self.isDead || self.isOnCar || !sourceMap) return null;
  const { x, y } = self.position;
  sourceMap.map.refreshMarchData(x, y);
  const choices = [];
  battlefield.carData.forEach((ship, id) => {
    if (ship.isEndMarch) return;
    const position = ship.position;
    const route = sourceMap.marchArr(position.x, position.y);
    const atShip = position.x === x && position.y === y;
    if (!atShip) {
      const predecessor = route?.[route.length - 1]?.preTile;
      if (!predecessor || predecessor.x !== x || predecessor.y !== y) return;
    }
    const friends = ship.friendQueue.length;
    choices.push({ id, ship, advantage: friends > ship.enemyQueue.length,
      distance: atShip ? 0 : route.length, friends });
  });
  choices.sort((a, b) => Number(b.advantage) - Number(a.advantage)
    || a.distance - b.distance || b.friends - a.friends);
  return choices[0] ?? null;
}

// The UI displays floor(energy / strengthUplimit * 100).
export function choosePeachEnemy(ship, strengthUplimit, canChallenge) {
  if (!ship || ship.isEndMarch || !(strengthUplimit > 0)) return null;
  return ship.enemyQueue.find(role => !role.isDead && Number.isFinite(role.energy)
    && role.energy < strengthUplimit && canChallenge(role.roleId)) ?? null;
}

// Queue dispatch starts separately from replies, so a slow account cannot block others.
export function createPeachQueue(interval, now = () => performance.now(),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  let tail = Promise.resolve();
  let next = 0;
  return (operation, active = () => true) => {
    let result;
    const dispatched = tail.then(async () => {
      if (!active()) return;
      while (now() < next) await sleep(next - now());
      if (!active()) return;
      next = now() + interval;
      result = Promise.resolve(operation());
      result.catch(() => {});
    });
    tail = dispatched.catch(() => {});
    return dispatched.then(() => result);
  };
}

// Evaluate immediately before dispatch so intervening pushes can invalidate a target.
export function takePeachTurn({ module, topUI, roleStates, strengthUplimit }) {
  const field = module.lPWarData.battlefield;
  const self = field?.self;
  if (!self || self.isDead || ![roleStates.idle, roleStates.march].includes(self.state)) return;
  if (self.isOnCar) {
    const ship = field.carData.get(field.roleToCarId.get(self.roleId));
    const enemy = choosePeachEnemy(ship, strengthUplimit,
      id => module.lPWarData.notifyData.canStartChallengeTip2(id));
    if (enemy) module.sendBattle(enemy.roleId);
    return;
  }
  const march = field.getRoleMarch(self.roleId);
  if (march?.carId && field.carData.get(march.carId)?.isEndMarch === false) return;
  const next = choosePeachShip(field, module.sourceMap);
  if (next) topUI.sendMarch(next.id, next.ship.position);
}
