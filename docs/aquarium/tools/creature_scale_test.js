// aquarium.html?nosave&dev=1 で await (await import('/docs/aquarium/tools/creature_scale_test.js')).testCreatureScale()
export async function testCreatureScale(A = window.__aqua) {
  const { CREATURE_SCALE, WORLD_PER_MM } = await import('/src/aquarium/AquaCreatureSize.ts');
  // 水槽の生き物の種の表は AquaPopulation（2026-12 に AquaFresh から移った）。小魚の枠の種は FISH_KINDS
  const { SPECIES, FISH_KINDS } = await import('/src/aquarium/AquaPopulation.ts');
  const { BOTTOM_BODY } = await import('/src/aquarium/AquaBottomFish.ts');
  const { FrogGrip } = await import('/src/aquarium/AquaFrog.ts');
  const { TANK } = await import('/src/aquarium/AquariumWorld.ts');
  const check = (ok, name) => { if (!ok) throw new Error(name); };
  const round = n => +n.toFixed(3);
  const pose = f => [f.x, f.y, f.z];
  const distance = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
  const B = A.bottomLife, W = A.world, L = A.newts, F = A.frogs;
  A.freeze = true;
  A.step(20);
  // 水槽の全種が縮尺に登録され、縮尺の表に種の表に無い名前が混ざらない（小魚の枠の別種は FISH_KINDS の名前で登録）
  const species = Object.keys(SPECIES);
  check(species.every(id => CREATURE_SCALE[id]), '水槽の全種の縮尺の登録');
  check(Object.keys(CREATURE_SCALE).every(id => SPECIES[id] || FISH_KINDS[id]), '縮尺の表に種の表に無い名前');
  check(A.dev.get('crabModel.legacyScale') === 1 && CREATURE_SCALE.sawagani.mm * WORLD_PER_MM === .58, '初期甲幅');

  // 2026-12（17ce2c8）に標準の主水槽はサワガニ中心の渓流へ再編され、ナマズ・イモリ・カエルは標準ではいなくなった。
  // 判定は変えず、いない種は試験の間だけ検証用の個体（debug：水槽の生息数の外でも動く）として出し、最後に消す。
  // 検証用の個体は保存の行に入らないので、旧セーブ・新セーブの行は個体から同じ項目で作る（BottomFish.snapshot と同じ項目）
  const made = [];
  const loaches = B.fish.filter(f => f.kind === 'loach');
  check(loaches.length === 2, '標準水槽のドジョウ 2 匹');
  let cat = B.fish.find(f => f.kind === 'catfish');
  if (!cat) { cat = B.spawn('catfish', -9, -7, 1, 'scale-test-catfish', 0, 'forage', true); made.push(() => B.remove(cat)); }
  if (!L.animals.length) { const n = L.spawn(-7.5, -6.5, 1, 'scale-test-newt', 0, 'walk', true); if (n) made.push(() => L.remove(n)); }
  if (!F.animals.length) { const fr = F.spawn(-6.5, -7.5, 1, 'scale-test-frog', 0, 'rest', true); if (fr) made.push(() => F.remove(fr)); }
  try {
  check(cat && L.animals.length >= 1 && F.animals.length >= 1, 'ナマズ・イモリ・カエルが水槽に収まる');
  check(loaches.every(f => f.size >= 2 && f.size <= 3), 'ドジョウの倍率と個体差');
  check(A.enemy.cf.fits(A.enemy.cf.home[0], A.enemy.cf.home[1], A.enemy.cf.home[2], A.enemy.cf.homeYaw), 'ザリガニの住処');

  const row = ({ id, kind, x, y, z, heading, state, timer, phase, tx, tz }) => ({ id, kind, x, y, z, heading, state, timer, phase, tx, tz });
  const old = B.snapshot(), catSave = old.find(f => f.id === cat.id) ?? row(cat);
  const hut = W.landmarks.hut;
  B.restore([{ ...catSave, x: hut.x, y: W.groundAt(hut.x, hut.z) + .09, z: hut.z, state: 'rest' }]);
  check(Math.hypot(cat.x - hut.x, cat.z - hut.z) > 1.5 && B.fits(cat, ...pose(cat), cat.heading), '旧セーブでは小屋の外へ');
  const before = cat.size, param = 'creatureSize.catfish';
  A.dev.set(param, before * 1.2);
  check(cat.size > before && B.fits(cat, ...pose(cat), cat.heading), '開発ボードで変更後も体が収まる');
  A.dev.set(param, before);
  check(B.place(cat, -9, -7), '遊泳試験の初期配置');
  cat.state = 'glide'; cat.heading = Math.PI; cat.tx = -10; cat.tz = -5.5; cat.timer = 5;
  const start = pose(cat), heading = cat.heading;
  const threat = { x: 30, y: 8, z: 30, speed: 0 };
  let travel = 0, rise = 0, turns = 0;
  for (let i = 0; i < 720; i++) {
    B.update(1 / 60, threat, false, []);
    travel = Math.max(travel, distance(start, pose(cat)));
    rise = Math.max(rise, cat.y - start[1]);
    const turn = cat.heading - heading;
    turns = Math.max(turns, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
    for (const f of B.fish) {
      check(W.hardSolid(f.x, f.y, f.z) >= 0 && f.y + BOTTOM_BODY[f.kind].height * f.size < TANK.waterY, '魚が地形や水面の外に出る');
    }
  }
  check(travel > .8 && rise > .2 && turns > 1, 'ナマズの遊泳・上昇・旋回');
  const newRows = B.snapshot(), expected = pose(cat);
  if (!newRows.some(f => f.id === cat.id)) newRows.push(row(cat));
  B.restore(newRows);
  check(distance(expected, pose(cat)) < .001, '新セーブの座標・状態を復元');
  check(!B.place(cat, TANK.minX + .1, cat.z), 'ガラス際では全長が収まらない');
  B.restore(old);

  const frog = F.animals[0], grip = new FrogGrip(F, frog);
  const frogSize = A.dev.get('creatureSize.frog'), radius = grip.rb;
  check(grip.nearest(pose(frog)), 'カエルが把持候補になる');
  grip.onGrab();
  const reaction = grip.stepHeld(1 / 60, pose(frog), pose(frog)).force;
  check(frog.held && reaction.every(Number.isFinite), '把持中に有限の力を返す');
  grip.onRelease();
  A.dev.set('creatureSize.frog', frogSize * 1.15);
  check(grip.rb > radius && !frog.held, '把持寸法は種の倍率に追従');
  A.dev.set('creatureSize.frog', frogSize);

  const prey = A.fresh.spawn('mayfly', cat.x, cat.z);
  const newt = L.animals[0];
  const newtSave = L.snapshot();
  check(prey, '捕食試験のカゲロウを配置');
  Object.assign(newt, { x: cat.x, y: cat.y + .15, z: cat.z, state: 'hunt', timer: 5, air: 30, satiated: 0, heading: 0, pitch: 0 });
  let eaten = false;
  try {
    const jaw = .33 * newt.size * .84;
    Object.assign(prey, { x: newt.x, y: newt.y, z: newt.z + jaw, state: 'forage' });
    for (let i = 0; i < 20 && prey.alive && !prey.eat; i++) L.update(1 / 60, threat, true, A.plantField, A.fresh, [], () => {});
    eaten = !prey.alive || !!prey.eat;
  } finally {
    L.restore(newtSave);
    A.fresh.remove(prey);
  }
  check(eaten, 'イモリが口元のカゲロウを捕食');
  return { species: species.length, fish: B.fish.length, added: made.length, catfish: { travel: round(travel), rise: round(rise), turns: round(turns) }, grab: true, predation: eaten, restore: true };
  } finally {
    for (const undo of made) undo();
  }
}
