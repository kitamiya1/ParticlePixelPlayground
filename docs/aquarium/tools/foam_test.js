// Vite のブラウザーで実行する。現在のゲーム進行と保存は変更しない。
// await (await import('/docs/aquarium/tools/foam_test.js')).testFoam()
export async function testFoam() {
  const { AquariumWorld, TANK } = await import('/src/aquarium/AquariumWorld.ts');
  const { PropSystem, qrot } = await import('/src/aquarium/AquaGrab.ts');
  const { fieldRider } = await import('/src/aquarium/AquaFieldBodies.ts');
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { FractureSystem } = await import('/src/aquarium/AquaFracture.ts');
  const { addPackingFoam } = await import('/src/aquarium/AquaFoam.ts');
  const { CURRENTS, setCurrent, removeCurrent } = await import('/src/aquarium/AquaCurrent.ts');
  const { FIELD_REG } = await import('/src/aquarium/AquaField.ts');
  const { sdBox } = await import('/src/aquarium/AquariumStand.ts');
  const check = (ok, label, data) => { if (!ok) throw new Error(`${label} ${JSON.stringify(data)}`); };
  const dt = 1 / 60, q = [0, 0, 0, 1], far = { x: 30, y: 18, z: 26, radius: 0.24, speed: 0 };
  const world = new AquariumWorld(), props = new PropSystem(world), fractures = new FractureSystem(world, props);
  const [original] = addPackingFoam(fractures), board = original.body;
  const update = (holds = [], focus = false, crab = far) => fractures.step(dt, holds, props.updateMany(dt, crab, holds), focus);
  const repeat = (n, step = () => update()) => { for (let i = 0; i < n; i++) step(); };
  const grip = (b, x, z) => props.surfaceLocal(b, b.p[0] + x, b.p[1] + 0.46, b.p[2] + z);
  const request = (b, local) => { const at = props.toWorld(b, local); return { prop: b, local, a0: [...at], a1: [...at], grip: 1 }; };
  const tilt = b => { const [x, , z] = qrot(b.q, 0, 1, 0); return Math.hypot(x, z); };
  const diag = {};
  const currents = [...CURRENTS.values()];
  for (const c of currents) removeCurrent(c.id);
  try {
    check(board.p[1] > TANK.topY && world.regionAt(...board.p) !== 'tank' && FIELD_REG.has(board.id), '棚に登録される', board.p);
    const initial = [...board.p];
    const carry = request(board, grip(board, 0, 0));
    repeat(55, () => {
      carry.a0 = [...carry.a1]; carry.a1[1] += 0.017;
      update([carry]);
    });
    check(board.p[1] > initial[1] + 0.45 && fractures.stats.splits === 0, '片鋏で持ち上げる', board.p);
    repeat(120, () => {
      carry.a0 = [...carry.a1]; carry.a1[2] += 0.035;
      update([carry]);
    });
    check(board.p[2] > TANK.minZ + 0.15, '棚からガラスの上を越えて運ぶ', board.p);
    diag.carry = board.p.map(v => +v.toFixed(2));

    props.place(board, [-12, 3.55, 3.6], q);
    repeat(330);
    const unloaded = [...board.p];
    check(unloaded[1] > TANK.waterY - 0.05 && unloaded[1] < TANK.waterY + 0.28, '放した板が水面まで浮上', unloaded);

    const dive = [request(board, grip(board, 0.38, 0.36)), request(board, grip(board, -0.38, 0.36))];
    repeat(73, () => {
      for (const h of dive) { h.a0 = [...h.a1]; h.a1[1] -= 0.011; }
      update(dive, true);
    });
    check(board.p[1] < TANK.waterY - 0.22 && fractures.stats.splits === 0, '両鋏で水中へ引き込む', board.p);
    diag.dive = +(TANK.waterY - board.p[1]).toFixed(3);
    repeat(280);
    check(board.p[1] > TANK.waterY - 0.05, '水中で放すと再び浮上', board.p);

    const crab = new CrabController(world);
    const x = board.p[0] + 0.52, z = board.p[2] + 0.5;
    crab.teleport(x, z, world.surfaceBelow(x, TANK.waterY + 0.55, z) + 0.016);
    let carried = 0, maxTilt = 0, lowY = board.p[1], riderSteps = 0;
    repeat(60, () => {
      crab.update(dt, { move: { x: 0, y: 0 }, run: false, jumpHeld: false, cameraYaw: 0 });
      const ride = fieldRider(world, props, crab, dt);
      if (ride) riderSteps++;
      update([], false, crab);
      if (ride?.()) carried++;
      maxTilt = Math.max(maxTilt, tilt(board)); lowY = Math.min(lowY, board.p[1]);
    });
    check(carried > 0 && lowY < unloaded[1] - 0.018 && maxTilt > 0.065, 'カニの偏った荷重で沈み傾く', {
      carried, riderSteps, maxTilt, lowY, unloaded, grounded: crab.grounded, pos: [crab.x, crab.y, crab.z], n: crab.groundN,
      field: props.fieldDist(crab.x, crab.y, crab.z), ground: world.staticContactSolid(crab.x, crab.y, crab.z),
    });
    diag.rider = { carried, drop: +(unloaded[1] - lowY).toFixed(3), tilt: +maxTilt.toFixed(3) };

    props.place(board, [-12, unloaded[1], 3.6], q);
    const weight = props.add('foam-test-weight', 'block', -11.43, 3.66, TANK.waterY + 0.3, 1.7);
    props.place(weight, [-11.43, board.p[1] + 0.23, 3.66], q);
    let objectTilt = 0, objectDrop = 0;
    repeat(125, () => { update(); objectTilt = Math.max(objectTilt, tilt(board)); objectDrop = Math.max(objectDrop, unloaded[1] - board.p[1]); });
    check(objectTilt > 0.045 && objectDrop > 0.014, '物の重量と位置で沈み傾く', { objectTilt, objectDrop });
    props.remove(weight);
    diag.object = { tilt: +objectTilt.toFixed(3), drop: +objectDrop.toFixed(3) };

    props.place(board, [-12, unloaded[1], 3.6], q);
    setCurrent({ id: 'foam-test', x: -12, y: TANK.waterY, z: 3.6, dir: [1, 0, 0], speed: 0.95, radius: 5, height: 2, shape: 'jet', stir: 0 });
    repeat(165);
    check(board.p[0] > -11.7, '水流が板を運ぶ', board.p);
    diag.drift = +(board.p[0] + 12).toFixed(3);
    removeCurrent('foam-test');

    props.place(board, [TANK.minX + 1.45, TANK.waterY + 0.11, 4], q);
    board.v[0] = -1.1;
    repeat(50);
    check(board.p[0] > TANK.minX + 0.35, '板がガラスを貫通しない', board.p);

    props.place(board, [5.9, 13.57, -13.7], q);
    repeat(35);
    const tear = (p, one = false) => {
      const a = request(p, grip(p, p.semi[0] * 0.46, 0.39 * p.semi[2]));
      const b = request(p, grip(p, -p.semi[0] * 0.57, 0.39 * p.semi[2]));
      let peak = 0, event, firstCrack = -1;
      for (let i = 0; i < 55 && !event; i++) {
        const hs = one ? [a] : [a, b];
        for (const h of hs) {
          h.a0 = [...h.a1]; h.a1[0] += (h === a ? 1 : -1) * 0.009;
        }
        const out = props.updateMany(dt, far, hs);
        peak = Math.max(peak, Math.hypot(...out[0].force));
        [event] = fractures.step(dt, hs, out, true);
        if (firstCrack < 0 && (fractures.strains.get(p)?.amount ?? 0) > 0.28) firstCrack = i;
      }
      return { event, peak, firstCrack };
    };
    // 同じ方向への運搬では左右に持ち替えても裂かない。
    const same = [request(board, grip(board, 0.42, 0.24)), request(board, grip(board, -0.42, 0.24))];
    repeat(35, () => {
      for (const h of same) { h.a0 = [...h.a1]; h.a1[1] += 0.012; }
      update(same, true);
    });
    check(fractures.stats.splits === 0, '両鋏で同じ方向へ運んでも裂けない');
    props.place(board, [5.9, 13.64, -13.7], q);
    repeat(20);
    const dual = tear(board);
    check(dual.event?.pieces.length === 2 && dual.firstCrack >= 0 && dual.event.grips.every(g => g.piece), '両側へ引くと亀裂から分離', { force: dual.peak, firstCrack: dual.firstCrack });
    const pieces = dual.event.pieces;
    check(Math.abs(pieces.reduce((m, p) => m + p.body.mass, 0) - board.mass) < 1e-6, '体積から求めた質量が分離前後で一致');
    check(pieces.every(p => p.body.samples.length > 0 && p.body.field.hydro.length > 0), '破片にも接触点と浮力サンプルがある');
    diag.dual = { peak: +dual.peak.toFixed(2), crackFrame: dual.firstCrack, splitMs: +fractures.stats.lastMs.toFixed(2), recoil: pieces.map(p => +p.body.v[0].toFixed(2)) };

    const half = pieces.reduce((a, b) => a.volume > b.volume ? a : b).body;
    props.place(half, [7.3, 13.64, -13.7], q);
    repeat(30);
    const again = tear(half);
    check(again.event && [...fractures.pieces.values()].some(p => p.cuts.length === 2), '破片を再分割', { force: again.peak, crack: again.firstCrack });

    const saved = JSON.parse(JSON.stringify(fractures.save()));
    const world2 = new AquariumWorld(), props2 = new PropSystem(world2), restored = new FractureSystem(world2, props2);
    addPackingFoam(restored);
    restored.restore(saved);
    const round = values => JSON.stringify(values, (_, v) => typeof v === 'number' ? +v.toFixed(9) : v);
    check(round(restored.save()) === round(saved), '形状・姿勢・速度・休止を復元', { before: saved.length, after: restored.save().length });
    diag.restored = saved.length;

    const pinned = fractures.add({ ...original.root, id: 'foam:test-pin', origin: [9.6, 13.568, -13.78] }).body;
    props.place(pinned, [9.6, 16.3, -13.78], q);
    const free = request(pinned, grip(pinned, 0.61, 0.3));
    repeat(28, () => { free.a0 = [...free.a1]; free.a1[0] += 0.012; update([free], true); });
    check(fractures.pieces.has(pinned), '片鋏で固定していない物を引いても裂けない');
    props.place(pinned, [9.6, 13.551, -13.78], q);
    const pinBox = { min: [8.91, 13.53, -14.15], max: [9.08, 13.91, -13.49] };
    world.stand.movers.push({ name: 'foam-test-clamp', box: pinBox, sd: (x, y, z) => sdBox(x, y, z, pinBox) });
    repeat(35);
    const single = tear(pinned, true);
    check(single.event && single.event.grips[0].piece, '固定面に引っかけて片鋏で裂く', { force: single.peak, crack: single.firstCrack, pos: pinned.p, contact: pinned.contact });
    diag.single = { peak: +single.peak.toFixed(2), crackFrame: single.firstCrack };
    return diag;
  } finally {
    removeCurrent('foam-test');
    for (const c of currents) setCurrent(c);
  }
}
