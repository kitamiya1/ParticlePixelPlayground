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

export async function testTankLightTuning(a = window.__aqua) {
  const { tankEmitter } = await import('/src/aquarium/AquaLighting.ts');
  const L = a.lighting, dev = a.dev;
  const { x0,x1,y,z0,z1 } = tankEmitter();
  const upper = [(x0+x1)/2,y+5,(z0+z1)/2];
  const edge = [upper[0],y+11,upper[2]];
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const ids = ['equip.lightPower','equip.lightColor','equip.lightRange','look.sunAz','look.sunEl',
    'lighting.tankDiffuse','lighting.tankBounce','lighting.ambient','lighting.showSources','look.caustic','look.shafts'];
  const initial = Object.fromEntries(ids.map(id => [id,dev.get(id)]));
  const set = (id,value) => { dev.set(id,value); L.refresh(); };
  const revert = a.equip.lightOn;
  try {
    for (const id of ids) check(dev.defs.get(id)?.cat === '照明', id+' は「調整 → 照明」に所属');
    for (const id of ['look.sunPower','look.sunColor','look.ambient']) check(!dev.defs.has(id), id+' は一つの設定に統合済み');
    a.equip.setPower('light',true);
    a.equip.update(.5,[]);
    L.refresh();
    const lit = L.sample(...upper), far = L.sample(...edge), rev = L.tankRevision;
    set('lighting.tankDiffuse',0);
    const bounced = L.sample(...upper);
    set('lighting.tankBounce',0);
    const base = L.sample(...upper);
    set('lighting.tankDiffuse',initial['lighting.tankDiffuse']);
    const diffused = L.sample(...upper);
    check(lit > bounced && lit > diffused && bounced > base && diffused > base, '器具の上に拡散・間接光がそれぞれ届く');
    check(L.tankRevision === rev, '拡散・間接光の強さだけでは焼き直さない');
    set('lighting.tankBounce',initial['lighting.tankBounce']);
    set('equip.lightPower',0);
    check(L.sample(...upper) === base, '出力ゼロで水槽灯の拡散光と間接光も消える');
    const farOff = L.sample(...edge);
    set('equip.lightPower',initial['equip.lightPower']);
    set('equip.lightRange',10);
    check(far > farOff && L.sample(...edge) === farOff, '距離上限の外に補間で光が漏れない');
    set('look.sunAz',-60);
    check(!L.usesBakedShade && L.tankDir[0] < 0 && L.tankRevision > rev, '配光を変えると既定の影から新しい方向へ切り替わる');
    return { lit,bounced,diffused,base,far,farOff, rebakeMs:L.bakeMs };
  } finally {
    dev.setMany(initial,'照明検証から復帰');
    a.equip.setPower('light',revert);
    a.equip.update(.5,[]);
    L.refresh();
  }
}
