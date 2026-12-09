// Vite の aquarium.html?dev=1&nosave で起動し、実行後は再読み込みする。
// await (await import('/docs/aquarium/tools/crayfish_body_test.js')).testCrayBody()
export async function testCrayBody(a = window.__aqua, onSave = () => {}) {
  const { CRAY_BODY, CRAY_LIMBS, CRAY_TUNE } = await import('/src/aquarium/AquaCrayfish.ts');
  const { CREATURE_SIZE } = await import('/src/aquarium/AquaCreatureSize.ts');
  const { crayLimbMask } = await import('/src/aquarium/AquaCrayView.ts');
  const { SPRING_K } = await import('/src/aquarium/AquaGrab.ts');
  const { decodeSaveFile, encodeSaveFile, SaveStore, validateSave } = await import('/src/aquarium/AquaSave.ts');
  const { GROWTH_MUL } = await import('/src/aquarium/AquaGrowth.ts');
  if (!a) throw new Error('水槽の起動を待ってください');
  const assert = (yes, label, details = '') => { if (!yes) throw new Error(`${label} ${JSON.stringify(details)}`); };
  const { enemy, grab, grabL, crab, world, eat, population } = a, cf = enemy.cf;
  const dt = 1 / 60, none = { force: [0, 0, 0], stretch: 0, slide: 0 };
  const anchor = [0, 0, 0];
  const claw = { anchor, pinch: anchor, shoulder: anchor, reachErr: 0 };
  const result = {};
  const T = { ...CRAY_BODY }, L = { ...CRAY_LIMBS }, growth = a.growth.molts, env = population.environment.env, testOn = enemy.testOn;
  a.freeze = true;
  a.save.saver.suspended = true;
  const place = () => {
    grab.release();
    grabL.release();
    enemy.reset();
    cf.x = -4; cf.z = -3; cf.y = world.surfaceBelow(cf.x, 8, cf.z);
    cf.heading = 0; cf.cooldown = 100;
    crab.teleport(cf.x, cf.z + 0.8, cf.y + 0.05);
    a.camera.placeBehind(crab);
  };
  const capture = (G, grip, id) => {
    const center = [0, 0, 0];
    cf.gripCenter(id, center);
    anchor.splice(0, 3, ...cf.toWorld(center, undefined, false));
    // 通常の狙いと閉じる処理に、部位に届く鋏の姿勢を渡す。
    G.pre(dt, false, crab, claw);
    for (let i = 0; i < 24 && !G.holdingCreature; i++) G.pre(dt, true, crab, claw);
    assert(G.holdingCreature === grip && grip.part === id, '狙った部位を把持', { id, part: grip.part, state: G.state, other: G.holdingCreature?.name, prop: G.holding?.name });
  };
  const load = (G, grip, force) => {
    const at = [...grip.gripPoint()];
    at[0] += force / SPRING_K;
    anchor.splice(0, 3, ...at);
    G.pre(dt, true, crab, claw);
    G.post(dt, crab, claw, none);
  };
  try {
    assert(CRAY_TUNE.size === 1.2 && Object.values(CREATURE_SIZE).every((s) => s === 1.2), '既定のサイズ');
    population.environment.env = 0;
    assert(!population.allows('crayfish') && population.allows('fish') && !population.allows('gokai'), 'メイン水槽の生息種');
    population.environment.env = 1;
    assert(!population.allows('crayfish') && population.allows('gokai') && population.allows('sunamogri') && population.allows('shrimp'), '汽水の生息種');
    population.environment.env = env;
    enemy.testOn = true;
    enemy.setPresent(true);
    place();
    capture(grab, enemy.gripR, 'L2');
    const speed = cf.limbs.mul.speed, mul = cf.limbs.mul.pull;
    for (let i = 0; i < 75 && cf.limbs.has('L2'); i++) {
      load(grab, enemy.gripR, 8.5);
      enemy.stepCrayBody(dt);
    }
    assert(!cf.limbs.has('L2') && cf.limbs.stats.torn === 1, '引っ張って切断');
    assert(cf.limbs.mul.speed < speed && cf.limbs.mul.pull < mul, '歩行と抵抗が低下');
    const leg = grab.holding;
    assert(leg?.food?.kind === 'crayfish' && a.props.props.includes(leg), '切れた脚をそのまま持つ');
    enemy.after(0);
    assert(enemy.view.bones[Math.log2(crayLimbMask('L2'))].elements[0] === 0, '欠損のボーン');
    result.torn = cf.limbs.lost;

    place();
    CRAY_LIMBS.breakForce = 25;
    capture(grabL, enemy.gripL, 'clawR');
    for (let i = 0; i < 90 && cf.limbs.has('clawR'); i++) {
      load(grabL, enemy.gripL, 5);
      enemy.stepCrayBody(dt);
    }
    assert(!cf.limbs.has('clawR') && cf.limbs.stats.autotomy === 1 && cf.state === 'flee', '切断以下の負荷で自切し、逃走に移る');
    const clawPart = grabL.holding;
    assert(clawPart?.food?.kind === 'crayfish' && !cf.spheres().some((s) => s.part === 'clawR'), '自切したハサミと当たり判定');
    grabL.release();
    const strokes = cf.stats.tailStrokes;
    const start = [cf.x, cf.z];
    for (let i = 0; i < 26; i++) enemy.step(dt, false, false);
    assert(cf.stats.tailStrokes > strokes && Math.hypot(cf.x - start[0], cf.z - start[1]) > 0.12, '自切後に尾打ちで逃げる');
    result.autotomy = cf.limbs.lost;
    result.swim = { strokes: cf.stats.tailStrokes - strokes, distance: Math.hypot(cf.x - start[0], cf.z - start[1]) };

    const eatCount = eat.nutrition.eaten.crayfish;
    grab.forceHold(clawPart, clawPart.p);
    for (let i = 0; i < 900 && a.props.props.includes(clawPart); i++) eat.update(dt, true, a.eatClaws());
    assert(!a.props.props.includes(clawPart) && eat.nutrition.eaten.crayfish === eatCount + 1, '切れたハサミを食べる');
    eat.reset();

    CRAY_BODY.regenTime = 0;
    place();
    enemy.step(dt, false, false);
    const restored = validateSave(decodeSaveFile(encodeSaveFile(a.save.gather())), a.save.ctx);
    assert(restored.ok && restored.data.tanks.home.crayfish.moltT > 0, '脱皮途中の書き出しと検証');
    onSave('molt', restored.data);
    enemy.restoreCray(restored.data.tanks.home.crayfish);
    for (let i = 0; i <= Math.ceil(CRAY_BODY.moltTime / dt); i++) enemy.step(dt, false, false);
    const shell = enemy.craySave().remains.find((p) => p.part === 'shell');
    assert(!cf.limbs.anyLost && shell && (shell.keep & crayLimbMask('clawR')) === 0, '脱皮による再生と欠損した抜け殻');
    result.regen = cf.limbs.stats.regen;

    place();
    capture(grab, enemy.gripR, 'body');
    for (let i = 0; i < 80; i++) { load(grab, enemy.gripR, 8.5); enemy.stepCrayBody(dt); }
    assert(enemy.deadT === null && enemy.crayPrey === 0, '初期サイズでは捕食できない');
    grab.release();
    place();
    CRAY_LIMBS.breakForce = L.breakForce;
    capture(grab, enemy.gripR, 'L2');
    for (let i = 0; i < 75 && cf.limbs.has('L2'); i++) { load(grab, enemy.gripR, 8.5); enemy.stepCrayBody(dt); }
    assert(!cf.limbs.has('L2'), '捕食前に脚を切断');
    place();
    a.growth.molts = 4;
    a.growth.applyMul();
    // 胴と腹へ両方向から届くよう、尾打ちで底を離れた高さに置く。
    cf.y += 0.55;
    a.crab.region = 'tank';
    capture(grab, enemy.gripR, 'body');
    capture(grabL, enemy.gripL, 'tail');
    for (let i = 0; i < 500 && enemy.deadT === null; i++) {
      load(grab, enemy.gripR, 10);
      load(grabL, enemy.gripL, -10);
      enemy.stepCrayBody(dt);
    }
    const corpse = grab.holding;
    assert(enemy.deadT !== null && !cf.present && corpse?.food?.kind === 'crayfish', '成長したカニが両方の鋏で捕食する', { prey: enemy.crayPrey, size: GROWTH_MUL.size, grip: enemy.gripR.grip });
    grabL.release();
    for (let i = 0; i < 175; i++) eat.update(dt, true, a.eatClaws());
    assert(corpse.left < 1 && corpse.left > 0, '遺体を食べかけにする');
    const data = a.save.gather();
    assert(data.tanks.home.crayfish === null, 'テストで出した個体は水槽のセーブに入らない');
    data.tanks.home.crayfish = enemy.craySave();
    const saved = validateSave(decodeSaveFile(encodeSaveFile(data)), a.save.ctx);
    assert(saved.ok && saved.data.tanks.home.crayfish.deadT === 0, '死亡と食べかけを保存');
    const from = saved.data.tanks.home.crayfish;
    const savedCorpse = from.remains.find((p) => p.part === 'body');
    assert(savedCorpse && !(savedCorpse.keep & crayLimbMask('L2')), '遺体に欠損が残る');
    onSave('death', saved.data);
    const old = { ...saved.data, version: 11, tanks: { ...saved.data.tanks, home: { ...saved.data.tanks.home } } };
    delete old.tanks.home.crayfish;
    assert(validateSave(old, a.save.ctx).data?.tanks.home.crayfish === null, '保存版 11 から移行');
    grab.release();
    eat.reset();
    const store = await SaveStore.open({ memory: true });
    await store.load(a.save.ctx);
    assert(await store.save(saved.data) === 'ok', '隔離されたメモリー保存');
    const loaded = await store.load(a.save.ctx);
    assert(loaded.data?.tanks.home.crayfish.deadT === 0, 'メモリー保存から死亡状態を読み込む');
    enemy.restoreCray(loaded.data.tanks.home.crayfish);
    assert(!cf.present && enemy.remains.props.some((p) => p.name === 'ザリガニの遺体' && p.left === corpse.left), '死亡と食べかけを復元');
    const body = enemy.remains.props.find((p) => p.name === 'ザリガニの遺体');
    grab.forceHold(body, body.p);
    for (let i = 0; i < 1200 && a.props.props.includes(body); i++) eat.update(dt, true, a.eatClaws());
    assert(!a.props.props.includes(body) && eat.nutrition.eaten.crayfish === eatCount + 2, '遺体を食べ終える');
    CRAY_BODY.respawnTime = 0;
    crab.teleport(cf.home[0], cf.home[2], cf.home[1]);
    enemy.stepCrayBody(dt);
    assert(!cf.present, '住処の近くでは再出現しない');
    crab.teleport(cf.home[0] + 5, cf.home[2], cf.home[1]);
    for (let i = 0; i < 75 && !cf.present; i++) enemy.stepCrayBody(dt);
    assert(cf.present && !cf.limbs.anyLost && enemy.deadT === null, '住処で再出現');
    result.death = { left: corpse.left, remains: from.remains.length, respawn: cf.present };
    return result;
  } finally {
    Object.assign(CRAY_BODY, T);
    Object.assign(CRAY_LIMBS, L);
    a.growth.molts = growth;
    a.growth.applyMul();
    population.environment.env = env;
    enemy.testOn = testOn;
  }
}
