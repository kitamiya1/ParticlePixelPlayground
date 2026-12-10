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
  finishTankBake(L);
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
  L.refresh();
  const tankOff = L.sample(...tank);
  check(tankOff < tankOn - .3 && Math.abs(L.sample(...room) - before) < .18, '水槽灯の独立消灯と局所照度');
  const bottom = a.bottomLife, fish = bottom.fish.find(f => f.kind === 'loach');
  const { size, ...originalFish } = fish, rng = bottom.rng;
  const states = [];
  const threat = { x: fish.x, y: fish.y, z: fish.z, speed: 0 };
  for (const on of [false, true]) {
    a.equip.setPower('light', on);
    a.equip.update(.25, []);
    L.refresh();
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

function finishTankBake(L) {
  const start = performance.now();
  let slices = 0, maxMs = 0, idle = 0;
  do {
    L.refresh();
    maxMs = Math.max(maxMs,L.bakeMs);
    if (++slices > 900) throw Error('水槽灯の格子更新が完了しない');
    idle = L.tankUpdating ? 0 : idle+1;
  } while (idle < 2);
  return { slices, maxMs, totalMs: performance.now()-start };
}

export async function testTankLightTuning(a = window.__aqua) {
  const { FIELD, FIELD_LIVE_LAYOUT, parseLayout } = await import('/src/aquarium/AquaField.ts');
  const apply = layout => { for (const update of FIELD_LIVE_LAYOUT) update(layout,false); };
  const L = a.lighting, dev = a.dev;
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const ids = ['equip.lightPower','equip.lightColor','equip.lightRange','look.sunAz','look.sunEl',
    'lighting.tankAngle','lighting.tankDecay','lighting.tankDiffuse','lighting.tankBounce','lighting.ambient',
    'lighting.showSources','look.caustic','look.shafts'];
  const initial = Object.fromEntries(ids.map(id => [id,dev.get(id)]));
  const revert = a.equip.lightOn, frozen = a.freeze;
  const rock = a.fieldBodies.find(body => body.id === 'rock:ledge1'), rockPos = [...rock.p];
  const position = {
    above: [2.3,14,-2], below: [6.3,11.9,-2], left: [2.3,11,-2], right: [10.3,11,-2],
    near: [5,10.5,-2], far: [-6,8.5,-2], front: [7.45,11.85,-7.3], back: [9.8,11.85,-7.3],
    rockShadow: [10,8.2,-1], room: [16.704,26.276,14.616],
  };
  const levels = () => Object.fromEntries(Object.entries(position).map(([id,p]) => [id,L.sample(...p)]));
  const power = on => { a.equip.setPower('light',on); a.equip.updatePower(2); L.refresh(); };
  try {
    a.freeze = true;
    for (const id of ids) check(dev.defs.get(id)?.cat === '照明', id+' は「調整 → 照明」に所属');
    for (const id of ['look.sunPower','look.sunColor','look.ambient']) check(!dev.defs.has(id), id+' は一つの設定に統合済み');
    power(true);
    dev.set('equip.lightPower',.45); // 位置別の比較で飽和しない出力
    const initialBake = finishTankBake(L), rev = L.tankRevision;
    const on = levels();
    power(false);
    const off = levels();
    power(true);
    const delta = id => on[id]-off[id];
    check(delta('below') > .3 && delta('near') > delta('far')+.15, '発光面の下と近くが遠方より明るい');
    check(delta('left') > .2 && delta('right') > .1, '器具の左右に光が広がる');
    check(delta('above') > .005 && delta('above') < delta('below'), '上方に弱い反射光が届く');
    check(delta('front') > .15 && delta('back') < .03, '尖った岩が裏側を遮光する');
    check(Math.abs(delta('room')) < .005, '水槽灯から離れた室内の照度は維持');
    const [,y] = a.fixtures.parts.get('equip:light').face.centre;
    check(Math.abs(L.sample(10,y-.06,-2)-L.sample(10,y+.06,-2)) < .04, '器具脇で高さをまたいでも照度が急変しない');
    dev.set('lighting.tankDiffuse',0);
    dev.set('lighting.tankBounce',0);
    L.refresh();
    check(L.tankRevision === rev && !L.tankUpdating, '電源・拡散光・間接光の強さだけでは焼き直さない');
    const direct = levels();
    check(on.near > direct.near && direct.above === off.above, '拡散・反射を止めると上方への寄与も消える');

    dev.set('lighting.tankAngle',55);
    finishTankBake(L);
    check(L.sample(...position.left) < direct.left-.2, '照射角度を狭めると横側の直射が減る');
    dev.set('lighting.tankAngle',150);
    finishTankBake(L);
    const wide = levels();
    dev.set('lighting.tankDecay',4);
    finishTankBake(L);
    const steep = levels();
    check(wide.far-steep.far > wide.near-steep.near+.04, '距離減衰を強くすると遠方がより暗くなる');

    dev.setMany(initial,'照明検証から復帰');
    dev.set('equip.lightPower',.45);
    finishTankBake(L);
    rock.p.splice(0,3,8.6,10.7,-1);
    const rockBake = finishTankBake(L), blocked = levels();
    check(blocked.rockShadow < on.rockShadow-.25, '可動岩を置いた位置に影が移る');
    rock.p.splice(0,3,...rockPos);
    finishTankBake(L);
    check(Math.abs(L.sample(...position.rockShadow)-on.rockShadow) < .04, '可動岩を戻すと影も戻る');
    const layout = parseLayout(JSON.stringify(FIELD.layout));
    layout.objects['equip:light'] = { t: [-4,0,0] };
    apply(layout);
    const lampBake = finishTankBake(L), shifted = levels();
    check(shifted.front < on.front-.12 && shifted.far > on.far+.15, '発光面を動かすと配光と陰影が移る');
    return { on,off,blocked,shifted,initialBake,rockBake,lampBake };
  } finally {
    rock.p.splice(0,3,...rockPos);
    apply(FIELD.layout);
    dev.setMany(initial,'照明検証から復帰');
    power(revert);
    finishTankBake(L);
    a.freeze = frozen;
  }
}


/** 同じブラウザで、複製の色・遮光・電源・旧配置とセーブを調べる。 */
export async function testPlacedTankLights(a = window.__aqua) {
  const { FIELD, FIELD_LIVE_LAYOUT, emptyLayout, migrateLayout, parseLayout } = await import('/src/aquarium/AquaField.ts');
  const { facePoint } = await import('/src/aquarium/AquaTankFixtures.ts');
  const { encodeSaveFile, decodeSaveFile, validateSave } = await import('/src/aquarium/AquaSave.ts');
  const check = (passed,message) => { if (!passed) throw Error(message); };
  const id = 'equip:light', clone = id+'~1', leg = 'equip:lightLegBack';
  const L = a.lighting, F = a.fixtures, E = a.equip, freeze = a.freeze, saved = F.snapshot(), outlet = E.lightOn;
  const apply = layout => { for (const update of FIELD_LIVE_LAYOUT) update(layout,false); };
  const power = () => { E.updatePower(2); L.refresh(); };
  const lamp = id => F.parts.get(id);
  const layout = emptyLayout();
  layout.objects[id] = { a: { color: 0xffb777, power: .22 } };
  layout.clones.push({ id: clone, src: id, t: [-4,.2,.6], r: [0,10,12], s: [.7,1.4,.75],
    a: { color: 0x86c4ff, power: .23, angle: 90, range: 22, decay: 2 } });
  const lit = [5,10.5,-2], shadow = [9.8,11.85,-7.3], front = [7.45,11.85,-7.3];
  try {
    a.freeze = true;
    F.restore();
    E.setPower('light',true);
    apply(parseLayout(JSON.stringify(layout)));
    power();
    const bothBake = finishTankBake(L);
    const part = lamp(clone), support = lamp(leg), p = part.face.centre, up = part.face.up;
    check(Math.abs(up[0]) > .1 && part.face.width < lamp(id).face.width && part.face.depth < lamp(id).face.depth,
      '複製の回転・拡大縮小が発光面に一致する');
    const inside = facePoint(part.face,0,.1,0);
    check(part.sd(...inside) < 0 && part.sd(...facePoint(part.face,0,-.4,0)) > 0
      && a.world.stand.movers.includes(part),'同じ変換を筐体の当たり判定が使う');
    const both = L.sample(...lit), rev = L.tankRevision;
    F.set(clone,false); power();
    const first = L.sample(...lit), contrast = [L.sample(...front),L.sample(...shadow)];
    check(contrast[0] > contrast[1]+.1,'片側を照らしていても岩の裏には漏れない');
    check(lamp(id).gain === 1 && lamp(clone).gain === 0 && L.tankRevision === rev,'個別消灯は他の器具や格子を変更しない');
    F.set(id,false); F.set(clone,true); power();
    const second = L.sample(...lit);
    E.setPower('light',false); power();
    const off = L.sample(...lit);
    check(both > Math.max(first,second)+.04 && Math.abs(both-first-second+off) < .025,'重複範囲は両方の照度を加算する');
    check(off < Math.min(first,second) && !L.panels.length && F.isOn(clone),'共通電源を切っても個別スイッチの設定を保つ');

    const file = a.save.gather();
    const read = validateSave(decodeSaveFile(encodeSaveFile(file)),a.save.ctx);
    check(read.ok && read.data.equip.lights[id] === false && read.data.equip.lights[clone] === true,
      '個別スイッチを ID ごとに保存する');
    E.restore(read.data.equip);
    check(!E.lightOn && !F.isOn(id) && F.isOn(clone),'共通電源と個別スイッチを復元する');
    delete file.equip.lights;
    const old = validateSave(decodeSaveFile(encodeSaveFile(file)),a.save.ctx);
    E.restore(old.data.equip);
    check(old.ok && F.isOn(id) && F.isOn(clone),'旧セーブでは配置の点灯状態を使う');

    layout.clones[0].r = [0,0,180];
    apply(layout);
    E.setPower('light',true); power();
    finishTankBake(L);
    check(lamp(clone).face.up[1] < -.999 && lamp(leg).sameShape(support),'反転した照明だけが上を向く');
    const above = facePoint(lamp(clone).face,0,-2,0);
    F.set(id,false); power();
    const flipped = L.sample(...above);
    const below = facePoint(lamp(clone).face,0,2,0);
    check(flipped > L.sample(...below)+.025,'上向きの器具は世界座標の上側へ照らす');
    layout.clones.length = 0;
    apply(layout);
    power();
    check(!lamp(clone) && !a.world.stand.movers.some(m => m.name === clone),'複製削除で光源と当たり判定が消える');

    const legacy = migrateLayout(parseLayout(JSON.stringify({ format: 'aqua-field', version: 1,
      equip: { lightX: 4.3,lightW: 4.4,lightY: 13.31 }, objects: { [id]: { a: { thick: .5, color: 0x7788ff } } } })));
    apply(legacy);
    check(Math.abs(lamp(id).face.centre[0]-4.3) < .001 && Math.abs(lamp(id).box.max[1]-13.81) < .001
      && Math.abs(lamp(leg).box.max[1]-13.31) < .001 && lamp(id).prefs.color === 0x7788ff,'旧配置の下面・厚み・支持脚・色を引き継ぐ');
    return { both,first,second,off,contrast,flipped,bothBake,rotatedCentre:p };
  } finally {
    apply(FIELD.layout);
    F.restore(saved);
    E.setPower('light',outlet);
    power();
    finishTankBake(L);
    a.freeze = freeze;
  }
}
