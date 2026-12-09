// 新規の隔離ブラウザで aquarium.html?dev=1&nosave=1 を開いて実行。
export async function testLighting(a = window.__aqua) {
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { CrabRig } = await import('/src/aquarium/CrabRig.ts');
  const { CLAW_TUNE } = await import('/src/aquarium/AquaGrab.ts');
  const { ROCKER } = await import('/src/aquarium/AquaEquip.ts');
  const { TANK } = await import('/src/aquarium/aquaConst.ts');
  const { encodeSaveFile, decodeSaveFile, validateSave } = await import('/src/aquarium/AquaSave.ts');
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const L = a.lighting, dt = 1 / 60;
  a.freeze = true;
  const initialRooms = L.snapshot();
  check(a.equip.lightOn && !Object.keys(initialRooms).length, '初期状態は室内消灯・水槽点灯');
  const tank = [0, TANK.waterY - .2, 1], tankOn = L.sample(...tank);
  const lamp = L.lamps.find(l => l.id === 'living');
  const room = [lamp.p[0], lamp.p[1] - 12, lamp.p[2]];
  const before = L.sample(...room);
  const wall = L.rockers.get('living'), remote = L.remotes.get('bed');
  check(a.grab.creatures.includes(wall) && a.grabL.creatures.includes(remote), '既存の左右のハサミに登録');

  function reach(box, target, sign) {
    const crab = new CrabController(a.world, a.crab.shape);
    const rig = new CrabRig(a.crab.shape);
    rig.attachFeet(a.world);
    const z = (sign === 1 ? box.max : box.min)[2] + sign * .8;
    const x = target.p[0] - (sign === 1 ? .34 : 0);
    crab.teleport(x, z, box.min[1] + .02);
    for (let i = 0; i < 1350; i++) {
      crab.update(dt, { move: { x: 0, y: sign }, cameraYaw: 0, run: false, jumpHeld: false, lead: true, support: rig.feet.support });
      rig.update(dt, crab);
      if (Math.abs(crab.y - target.p[1]) > 1.5 || i % 2 !== 0) continue;
      for (const [claw, grab] of [[rig, a.grab], [rig.left, a.grabL]]) {
        if (grab.pick(claw, claw.anchor, CLAW_TUNE.grabReach)?.creature === target) return i;
      }
    }
    throw Error('登って鋏が届くこと：' + target.name);
  }
  const box = id => a.world.stand.apartment.shapes.find(s => s.id === id).box;
  const reachWall = reach(box('home:switchTrim-living'), wall, Math.sign(Math.cos(wall.yaw)));
  const reachRemote = reach(box('home:bedside'), remote, 1);

  function press(control, aim, target) {
    control.aim(aim);
    control.onGrab();
    const clicks = [];
    for (let i = 0; i < 30; i++) {
      const p = target(control);
      control.stepHeld(dt, p, p);
      L.stepSwitches(dt, id => clicks.push(id));
    }
    control.onRelease();
    return clicks;
  }
  const first = press(wall, wall.toWorld([0,-.2,ROCKER.z1],[0,0,0]),
    r => r.toWorld([0,-.2,ROCKER.z1-.15],[0,0,0]));
  check(first.length === 1 && first[0] === 'living' && L.isOn('living') && !L.isOn('bed'), '壁スイッチは力で一度だけ切り替わる');
  const second = press(remote, remote.p, r => r.p.map((v,i) => v-r.normal[i]*.13));
  check(second.length === 1 && second[0] === 'bed' && L.isOn('bed'), '赤外線リモコンは正面からの力で一度だけ切り替わる');
  L.refresh();
  const after = L.sample(...room);
  check(after > before + .35 && a.equip.lightOn, 'LDKを点灯しても水槽灯のスイッチは独立');
  const rev = L.revision;
  L.refresh(); L.refresh();
  check(L.revision === rev, '定常フレームで照度格子を更新しない');

  const file = a.save.gather();
  const loaded = validateSave(decodeSaveFile(encodeSaveFile(file)), a.save.ctx);
  check(loaded.ok && loaded.data.equip.rooms.living && loaded.data.equip.rooms.bed, '点灯中の部屋を保存');
  delete file.equip.rooms;
  const old = validateSave(decodeSaveFile(encodeSaveFile(file)), a.save.ctx);
  check(old.ok && !old.data.equip.rooms, '旧セーブは照明項目を省略できる');
  L.restore(old.data.equip.rooms);
  check(!L.isOn('living') && !L.isOn('bed') && !wall.on, '旧セーブは消灯へ復元');
  L.restore(loaded.data.equip.rooms);
  check(L.isOn('living') && L.isOn('bed') && wall.on, '新しいセーブは室内灯と操作部を復元');
  L.restore(initialRooms);
  L.refresh();

  a.equip.setPower('light', false);
  a.equip.update(.25, []);
  const tankOff = L.sample(...tank);
  check(tankOff < tankOn - .3 && Math.abs(L.sample(...room) - before) < .18, '水槽灯の独立消灯と局所照度');
  const bottom = a.bottomLife, fish = bottom.fish.find(f => f.kind === 'loach');
  const { size, ...originalFish } = fish, rng = bottom.rng;
  const states = [];
  const threat = { x: fish.x, y: fish.y, z: fish.z, speed: 0 };
  for (const on of [false, true]) {
    a.equip.setPower('light', on);
    a.equip.update(.25, []);
    Object.assign(fish, originalFish, { state: 'forage', timer: 0 });
    bottom.rng = () => .29;
    bottom.update(dt, threat, undefined, []);
    states.push({ state: fish.state, light: L.sample(fish.x, fish.y, fish.z) });
  }
  bottom.rng = rng;
  Object.assign(fish, originalFish);
  check(states[0].state === 'forage' && states[1].state === 'burrow', 'ドジョウは同じ砂底で照度によって探餌と潜砂を切り替える');
  return { room: [before, after], tank: [tankOff, tankOn], reachWall, reachRemote, states, grid: L.size, bakeMs: L.bakeMs };
}
