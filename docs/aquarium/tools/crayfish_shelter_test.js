// Vite のブラウザコンソールで実行する。ゲームの保存や進行には触れない。
// await (await import('/docs/aquarium/tools/crayfish_shelter_test.js')).testCrayShelter()
export async function testCrayShelter() {
  const { AquariumWorld, TANK } = await import('/src/aquarium/AquariumWorld.ts');
  const { PropSystem, propSd } = await import('/src/aquarium/AquaGrab.ts');
  const { addFieldBodies } = await import('/src/aquarium/AquaFieldBodies.ts');
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { Crayfish, findShelter } = await import('/src/aquarium/AquaCrayfish.ts');
  const check = (ok, label, details) => { if (!ok) throw new Error(`${label} ${JSON.stringify(details)}`); };
  const world = new AquariumWorld(), props = new PropSystem(world);
  addFieldBodies(world, props);
  const rock = props.fieldBodies.get('rock:pillar'), wood = props.fieldBodies.get('wood:branchy');
  const cray = new Crayfish(world, [-3.3, 0, -5.6]);
  const shelter = findShelter(world, -3.3, -6.6, 0.9, 2.4, cray.clearR);
  check(shelter, '岩柱の住処');
  cray.setHome(shelter.x, shelter.z);
  cray.homeYaw = shelter.yaw;
  cray.placeHome();
  const x = -5.525, z = -6, dt = 1 / 60;
  const y = world.surfaceBelow(x, 8, z) + cray.clearR + 0.03 * cray.s;
  const p = [x, y, z], rockDistance = propSd(rock, ...props.toLocal(rock, p));
  const measured = world.contactSolid(...p);
  const trueDistance = Math.min(world.staticContactSolid(...p), ...[...props.fieldBodies.values()].map((b) => propSd(b, ...props.toLocal(b, p))));
  check(rockDistance > 0.9 && Math.abs(measured - trueDistance) < 1e-6 && measured > cray.clearR, '箱の外側で実形状までの距離を使う', { rockDistance, measured, trueDistance });

  const crab = new CrabController(world);
  const passages = [];
  for (const [from, to] of [[-5.9, -5.2], [-5.2, -5.9]]) {
    crab.teleport(from, z, world.surfaceBelow(from, 8, z) + 0.02);
    const direction = Math.sign(to - from);
    const input = { move: { x: direction, y: 0 }, run: false, jumpHeld: false, cameraYaw: 0 };
    for (let i = 0; i < 96 && (crab.x - to) * direction < 0; i++) crab.update(dt, input);
    check((crab.x - to) * direction >= 0 && Math.abs(crab.z - z) < 0.12, 'カニが境界を横断する', { from, to, x: crab.x, z: crab.z });
    passages.push(crab.x);
  }

  const targetX = -6.9, targetY = world.surfaceBelow(targetX, 8, z);
  const point = [targetX, targetY + 0.21, z];
  const sense = { x: targetX, y: targetY, z, cy: point[1], r: 0.24, speed: 1, inTank: true, size: 1, soft: 0,
    parts: [{ id: 'body', p: point, r: 0.24 }], pull: 7, mass: 0.85, grippingCray: false };
  // 現行の住処では岩が刺激を遮る。追跡試験は通路の東側から西向きに開始する。
  Object.assign(cray,{x:-5.2,z,y:world.surfaceBelow(-5.2,8,z),heading:-Math.PI/2,homeYaw:-Math.PI/2});
  cray.hunger = 1;
  const states = new Set();
  let tug = 0;
  for (let i = 0; i < 500 && tug <= 1; i++) {
    cray.update(dt, sense);
    states.add(cray.state);
    tug = Math.max(tug, cray.hold(dt, sense, () => point).tug?.force ?? 0);
  }
  check(states.has('approach') && cray.x < -5.9 && cray.stats.grabs === 1 && tug > 1, '追跡、捕獲、引っ張る力', { states: [...states], x: cray.x, tug });
  const held = cray.holding;
  const gripForce = cray.claws.find((k) => k.hold)?.force ?? 0;
  cray.pinched('body', 20, 3);
  cray.update(dt, sense);
  check(held && !cray.holding && cray.state === 'flee', '挟み返されると放して逃げる', { gripForce, state: cray.state });

  cray.placeHome();
  cray.heading = Math.PI / 2;
  cray.testEscape();
  const tailStrokes = cray.stats.tailStrokes;
  for (let i = 0; i < 65; i++) cray.update(dt, sense);
  check(cray.x < -6 && cray.stats.tailStrokes > tailStrokes && cray.y >= world.surfaceBelow(cray.x, cray.y + 0.4, cray.z) - 0.02, '後方遊泳で境界を横断し底を貫通しない', { x: cray.x, y: cray.y });

  // 岩と流木は動かした後も、実形状上の点で接触する。ガラスの内側の壁も残す。
  const inside = (body) => {
    const sample = body.field.samples.subarray(0, 3);
    const at = props.toWorld(body, sample);
    check(Math.abs(propSd(body, ...props.toLocal(body, at))) < 0.01 && props.dist(...at) < 0.01, '形状面で接触する', { id: body.id, at });
  };
  inside(rock);
  inside(wood);
  props.place(wood, [-10, 3, -2], [0, Math.sin(0.45), 0, Math.cos(0.45)]);
  inside(wood);
  check(world.stand.glassSolid(TANK.minX - 0.02, 3, 0) < 0.01 && world.contactSolid(TANK.minX - 0.02, 3, 0) < 0.01, 'ガラスの壁');
  return { rockDistance, measured, passages, approach: [...states], tug, strokes: cray.stats.tailStrokes - tailStrokes, swimX: cray.x };
}
