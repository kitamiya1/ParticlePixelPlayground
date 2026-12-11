// aquarium.html?nosave&dev=1 で await (await import('/docs/aquarium/tools/grip_balance_test.js')).testGripBalance()
// テスト後はページを再読み込みする。
export async function testGripBalance(a = window.__aqua) {
  const { AquariumWorld } = await import('/src/aquarium/AquariumWorld.ts');
  const { boxSd, PropSystem, GRIP_FORCE } = await import('/src/aquarium/AquaGrab.ts');
  const { CREATURE_SIZE } = await import('/src/aquarium/AquaCreatureSize.ts');
  const { foodNutrition } = await import('/src/aquarium/AquaEat.ts');
  const { GROWTH_MUL, GROWTH_TUNE } = await import('/src/aquarium/AquaGrowth.ts');
  const { addFieldBodies } = await import('/src/aquarium/AquaFieldBodies.ts');
  const check = (ok, message, data) => {
    if (!ok) throw new Error(`${message} ${JSON.stringify(data ?? {})}`);
  };
  const add = (p, dir, k) => p.map((v, i) => v + k * dir[i]);
  const up = [0, 1, 0], dt = 1 / 60;
  const noForce = { force: [0, 0, 0], stretch: 0 };
  const { crab, grab, fresh, freshGrabR: prey } = a;
  const results = {};
  a.freeze = true;
  a.setMolts(0);
  crab.teleport(-7, 2);
  a.freeze = false;
  a.step(30);
  a.freeze = true;

  const catchPrey = c => {
    const candidates = grab.creatures.splice(0, grab.creatures.length, prey);
    const p = prey.point(c), claw = { anchor: p, pinch: p, shoulder: add(p, up, .19), reachErr: 0 };
    grab.release();
    grab.squeeze = 1;
    try {
      for (let i = 0; i < 10 && grab.holdingCreature !== prey; i++) grab.pre(dt, true, crab, claw);
      check(grab.holdingCreature === prey && prey.held === c, `${c.kind} を狙って挟む`, [grab.state, grab.held?.name, prey.held?.kind]);
    } finally {
      grab.creatures.splice(0, grab.creatures.length, ...candidates);
    }
    return p;
  };
  const step = (p, frameTime = dt) => {
    const claw = { anchor: p, pinch: p, shoulder: add(p, up, .19), reachErr: 0 };
    grab.pre(frameTime, true, crab, claw);
    grab.post(frameTime, crab, claw, noForce);
  };

  for (const kind of ['snail', 'caddis']) {
    const c = fresh.spawn(kind, crab.x + 1.2, crab.z);
    check(c, `${kind} の生成`);
    if (c.home) {
      // 巣は平らな砂に置き、近くの岩を選ぶかどうかと引き抜き自体を切り分ける。
      const x = crab.x + 1.2, z = crab.z;
      const y = a.world.groundAt(x, z) + .08;
      c.home.c.splice(0, 3, x, y, z);
      c.home.axis.splice(0, 3, 1, 0, 0);
      c.home.n.splice(0, 3, ...up);
      c.out = 1;
      fresh.syncInCase(c);
      const head = prey.point(c), from = add(head, up, .06 * CREATURE_SIZE.caddis);
      const aim = prey.nearest(from);
      check(aim && aim.d < .005 && Math.hypot(...aim.p.map((v, i) => v - head[i])) < 1e-6,
        'トビケラの頭の少し上から狙える', aim);
    }
    const p = catchPrey(c);
    const popDir = c.home ? [...c.home.axis] : up;
    check(prey.anchored && a.eatClaws()[0].target?.why === 'anchored', `${kind} は剥がす前は食べられない`);
    check(Math.hypot(...prey.gripPoint().map((v, i) => v - p[i])) < 1e-6, `${kind} の接触点は閉じる瞬間にずれない`);
    let pull = 0;
    for (; pull < 240 && prey.anchored; pull++) {
      step(add(p, popDir, Math.min(kind === 'snail' ? .052 : .29, pull * .0018)));
      check(prey.held === c, `${kind} を抜く途中で滑った`, [pull, grab.over, grab.stretch]);
    }
    check(!prey.anchored, `${kind} が剥がれる／抜ける`, [pull, grab.over, grab.stretch]);
    check(grab.bodyTow && Math.hypot(grab.bodyTow.ax, grab.bodyTow.ay, grab.bodyTow.az) > .01,
      `${kind} を引く反作用を体が受ける`);
    // 30 fps 相当の長い刻みでも抜けた直後の反動を受け止める。
    const end = add(p, popDir, Math.min(kind === 'snail' ? .052 : .29, pull * .0018));
    for (let i = 0; i < 36; i++) step(end, 1 / 30);
    check(prey.held === c, `${kind} は抜けた後も手に残る`, [grab.over, grab.stretch]);
    if (kind === 'caddis') check(!c.home && c.nest.larva !== c, 'トビケラの筒巣は空になる');

    // 異なる位置で同じ持ち方を試せるよう、保持を続けたまま実際の鋏の構えに合わせる。
    const contact = [...prey.gripPoint()], at = a.rig.anchor;
    c.x += at[0] - contact[0]; c.y += at[1] - contact[1]; c.z += at[2] - contact[2];
    if (kind === 'caddis') {
      // 口元へ運ぶ側の体のすぐ前に岩の面があるときの目標と反作用。
      const w = a.world, contactSolid = w.contactSolid, wallX = crab.x + crab.radius + .03;
      w.contactSolid = function (x, y, z, reach) { return Math.min(wallX - x, contactSolid.call(this, x, y, z, reach)); };
      grab.feeding = prey.subdued = true;
      try {
        const blocked = [wallX + .06, crab.y + crab.radius, crab.z];
        for (let i = 0; i < 30; i++) step(blocked);
        check(grab.holdingCreature === prey && grab.anchorNow[0] < wallX && crab.x < wallX &&
          w.contactSolid(...prey.gripPoint()) > 0 && !grab.bodyTow,
          '食事中は岩へばねを伸ばさず、把持を保ったまま体を引かない', { at: grab.anchorNow, prey: prey.gripPoint() });
        const x = crab.x;
        for (let i = 0; i < 30; i++) {
          crab.update(dt, { move: { x: -1, y: 0 }, cameraYaw: 0, run: false, jumpHeld: false, tow: grab.bodyTow });
          step(blocked);
        }
        check(crab.x < x - .05 && grab.holdingCreature === prey, '岩際で食事中も離れる方向へ歩ける', [x, crab.x]);
      } finally {
        w.contactSolid = contactSolid;
        grab.feeding = prey.subdued = false;
      }
    }
    const biteStart = a.eat.stats.bites;
    const nutrition = a.eat.nutrition.total, shells = fresh.shells.length;
    a.hold = a.input.touchEat = true;
    a.freeze = false;
    for (let i = 0; i < 1400 && !c.eat?.gone && grab.holdingCreature === prey; i++) a.step(1);
    a.hold = a.input.touchEat = false;
    a.step(30);
    a.freeze = true;
    check(c.eat?.gone && a.eat.nutrition.total > nutrition, `${kind} を口へ運んで完食`, [a.eat.phase, c.eat?.left, grab.state]);
    if (kind === 'snail') check(fresh.shells.length === shells + 1, 'カワニナの空殻が残る');
    const bites = a.eat.stats.bites - biteStart;
    const gain = a.eat.nutrition.total - nutrition;
    check(bites === (kind === 'snail' ? 6 : 5) &&
      Math.abs(gain - foodNutrition(kind === 'snail' ? 'snail' : 'bug', CREATURE_SIZE[kind] ** 2 * c.size)) < 1e-6,
      `${kind} の実際の給餌で咀嚼数と栄養を確認`, { bites, gain });
    results[kind] = { framesToDetach: pull, bites, gain };
  }

  // 逃げる力は残る。カゲロウを弱く挟み、自然な抵抗だけで滑ることを確認する。
  const mayfly = fresh.spawn('mayfly', crab.x + 1.2, crab.z);
  check(mayfly, 'カゲロウの生成');
  mayfly.state = 'forage';
  mayfly.y += .6;
  const p = catchPrey(mayfly);
  grab.squeeze = .2;
  const escapes = prey.stats.escapes;
  for (let i = 0; i < 600 && prey.held; i++) step(p);
  check(prey.stats.escapes === escapes + 1 && mayfly.alive, '獲物は抵抗して弱い把持から逃げられる');
  grab.release();
  grab.squeeze = 1;

  const wood = a.props.fieldBodies.get('wood:branchy');
  check(wood && wood.field, '標準の枝分かれ流木は可動のまま');
  const { material, mass, buoyancy, absorption, soaked, friction } = wood.field;
  const netWeight = mass * 24 * (1 - buoyancy + absorption * soaked);
  const grownGrip = GROWTH_TUNE.gripRate;
  check(netWeight > 2 * GRIP_FORCE && netWeight < 2 * GRIP_FORCE * grownGrip, '初期の両腕と成長後の両腕の上限の間にある水中重量', netWeight);

  const lift = (mass, offsets, strength, onSand = false) => {
    const w = new AquariumWorld(), props = new PropSystem(w);
    const center = [-8, 3.9, 2], half = [.34, .16, .23];
    if (onSand) center[1] = w.groundAt(center[0], center[2]) + half[1] + .005;
    w.fieldShapes.splice(0, w.fieldShapes.length, {
      name: 'lift', fid: 'wood:lift',
      box: { min: add(center, half, -1.1), max: add(center, half, 1.1) },
      sdf: (x, y, z) => boxSd(half, x - center[0], y - center[1], z - center[2]),
      physics: { material, mass, buoyancy, absorption, soaked, friction },
    });
    addFieldBodies(w, props);
    const body = props.fieldBodies.get('wood:lift');
    body.held = true;
    const holds = offsets.map(x => {
      const local = [x, half[1], 0], anchor = add(props.toWorld(body, local), up, .38);
      return { prop: body, local, a0: anchor, a1: anchor, grip: 1 };
    });
    const prev = GROWTH_MUL.grip;
    GROWTH_MUL.grip = strength;
    try {
      for (let i = 0; i < 30; i++) props.updateMany(dt, { x: 0, y: 0, z: 8, radius: .24 }, holds);
      return { rise: body.p[1] - center[1], tilt: 2 * Math.acos(Math.min(1, Math.abs(body.q[3]))) };
    } finally {
      GROWTH_MUL.grip = prev;
    }
  };
  results.lift = {
    light: lift(.15, [0], 1).rise, one: lift(mass, [0], 1).rise,
    two: lift(mass, [-.15, .15], 1).rise, grown: lift(mass, [-.15, .15], grownGrip).rise, netWeight,
  };
  const { light, one, two, grown } = results.lift;
  check(light > .1 && one < 0 && two < 0 && grown > .02, '軽い物は片腕で上がり、吸水した流木には成長後の両腕が必要', results.lift);
  const lever = lift(mass, [.15, .29], 1, true);
  check(lever.tilt > .08 && lever.rise < .16, '初期の両腕で端を引くと底を支点に傾く', lever);
  return { ...results, lever, escape: true };
}
