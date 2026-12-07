// aquarium.html?nosave で await (await import('/docs/aquarium/tools/excavation_support_test.js')).testExcavationSupport()
export async function testExcavationSupport() {
  const { AquariumWorld } = await import('/src/aquarium/AquariumWorld.ts');
  const { buildDigChunk } = await import('/src/aquarium/AquariumBuild.ts');
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { Growth, JUV_TUNE, MOLT_AT } = await import('/src/aquarium/AquaGrowth.ts');
  const { scaledLegacyShape } = await import('/src/aquarium/crabModel.ts');
  const w = new AquariumWorld(), x = -8, z = 5, rim = 2;
  w.height.fill(rim);
  w.fieldShapes.length = 0;
  // 旧版の保存と同じ編集の並びで、掘削の近くに固化砂の足場を置く。
  const fixed = [x, 2.4, z - 1.7];
  w.dig.restore([...fixed, ...fixed, 0.5, 2]);
  w.dig.snapshot();
  w.dig.commit();
  const g = new Growth();
  const input = { move: { x: 0, y: 0 }, cameraYaw: 0, run: false, jumpHeld: false };
  const advance = (c, frames, axis = 0) => {
    input.move.x = axis;
    let minY = c.y, climbing = false;
    for (let i = 0; i < frames; i++) {
      c.update(1 / 60, input);
      minY = Math.min(minY, c.y);
      climbing ||= c.climbing;
    }
    return { minY, climbing };
  };
  const body = (juv, molts) => {
    g.juv = juv;
    g.molts = molts;
    g.applyMul();
    return new CrabController(w, scaledLegacyShape(g.size));
  };
  const check = (ok, label, details) => {
    if (!ok) throw new Error(`${label} ${JSON.stringify(details)}`);
  };
  const round = v => +v.toFixed(3);
  const grown = body(0, MOLT_AT.length);
  grown.teleport(x, z, rim + 0.03);
  advance(grown, 30);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    for (let y = 0.75; y <= 2.36; y += 0.32) w.dig.carveSphere([x + i * 0.36, y, z + j * 0.36], 0.58);
  }
  check(w.sandSolid(x, rim - 0.12, z) < 0 && w.sandSolid(x, rim - 0.12, z, 'latest') > 0, '描画切り替え前の衝突', null);
  w.dig.snapshot();
  for (const id of w.dig.dirty) {
    const mesh = buildDigChunk(w, { sample: () => 1 }, id % w.dig.ncx, Math.floor(id / w.dig.ncx), 'snap');
    w.digCollision.commit(id, w.digCollision.prepare(mesh));
  }
  w.dig.commit();
  advance(grown, 90);
  const drop = rim - grown.y;
  check(drop > 1.4 && grown.grounded && !grown.climbing, '最大体格が穴の床まで落ちる', grown.captureStuck('manual').center);
  const passage = [];
  for (const [juv, molts] of [[JUV_TUNE.stages, 0], [0, 0], [0, MOLT_AT.length]]) {
    const c = body(juv, molts);
    c.teleport(x - 2.25, z, rim + 0.03);
    advance(c, 24);
    const { minY, climbing } = advance(c, 480, 1);
    const result = { radius: round(c.radius), low: round(minY), end: [round(c.x), round(c.y)], climbing };
    check(minY < rim - 0.9 && c.x > x + 1.25 && c.y > rim - 0.1 && climbing, '進入、登攀、反対側へ脱出', result);
    passage.push(result);
  }
  g.molts = g.juv = 0;
  g.applyMul();
  const fixedTop = w.contactSurfaceBelow(fixed[0], 4, fixed[2]);
  const c = body(0, MOLT_AT.length);
  c.teleport(fixed[0], fixed[2], fixedTop + 0.14);
  advance(c, 90);
  check(c.grounded && c.y > rim + 0.65 && c.y <= fixedTop + 0.06, '固化砂の支持を維持', [fixedTop, c.y]);
  g.molts = 0;
  g.applyMul();
  return { drop: round(drop), passage, fixedTop: round(fixedTop) };
}
