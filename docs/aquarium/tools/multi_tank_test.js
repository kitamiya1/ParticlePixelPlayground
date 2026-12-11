// 比較用のブラウザプロファイルで Vite の aquarium.html?dev=1 を開いて実行。
export async function testTankPhysics(a = window.__aqua) {
  const { validateSave, encodeSaveFile, decodeSaveFile, SAVE_VERSION } = await import('/src/aquarium/AquaSave.ts');
  const check = (value, message) => { if (!value) throw Error(message); };
  const { crab: c, tanks, world, view } = a;
  const t = tanks.comparison;
  a.freeze = true;
  const dt = 1 / 60;
  const args = { move: { x: 0, y: 0 }, cameraYaw: 0, run: true, jumpHeld: false, dig: false };
  const to = ([x,y,z]) => c.teleport(x,z,y);
  const center = () => [c.x, c.y+c.radius, c.z];

  check(world.waterLevelAt(0,2,0) === 5.5, 'メイン水槽の水位');
  check(Math.abs(world.waterLevelAt(...t.toWorld(0,2,0)) - 6.2) < .001, '比較用水槽の水位');
  check(a.life.fish.length === 12 && a.life.shrimp.length === 6 && t.life.fish.length === 0 && t.life.shrimp.length === 3, '水槽ごとの初期生態系');
  check(world.contactSolid(...t.toWorld(t.world.bounds.minX-.07, 4, 0)) < 0, '比較用水槽のガラス');

  let near = 0, distant = 0;
  for (let i = 0; i < 120; i++) {
    tanks.update(dt, { x: 0, y: 2, z: 0 });
    near += tanks.stats.near;
    distant += tanks.stats.distant;
  }
  check(near === 0 && distant > 0 && distant <= 4, '遠方の簡易更新');

  // 縁の手前から実際の物理ステップで水槽の内外を通過する。
  to([-18.08, world.bounds.topY+.03, -2]);
  c.vx = -3;
  for (let i = 0; i < 24; i++) c.update(dt, { ...args, move: { x: -1, y: 0 } });
  check(c.x < world.bounds.minX-.35 && world.regionAt(...center()) === 'room', 'メイン水槽から住戸へ');

  const b = t.world.bounds;
  to(t.toWorld(b.minX-.55, b.topY+1.25, 1));
  c.vx = 4;
  let entered = false;
  for (let i = 0; i < 48; i++) {
    c.update(dt, { ...args, move: { x: 1, y: 0 } });
    if (tanks.at(...center()) === t) entered = true;
  }
  check(entered, '住戸から比較用水槽へ');

  const original = world.dig.exportPrims().length;
  to(t.toWorld(0, t.placement.substrate+.06, 0));
  for (let i = 0; i < 12; i++) c.update(dt, args);
  c.digRight = c.digLeft = true;
  let nearWork = 0;
  for (let i = 0; i < 50; i++) {
    c.update(dt, { ...args, dig: true, digAim: { x: 0, y: -1 } });
    tanks.update(dt, { x: c.x, y: c.y+c.radius, z: c.z });
    nearWork += tanks.stats.near;
    view.tanks.updateTerrain('comparison');
  }
  c.digRight = c.digLeft = false;
  const saved = a.save.gather();
  check(saved.tanks.home.dig.prims.length === original, 'メイン水槽の底床を維持');
  check(saved.tanks.comparison.dig.prims.length > 0 && saved.player.tank === 'comparison', '比較用水槽の独立した地形と位置');
  const portable = validateSave(decodeSaveFile(encodeSaveFile(saved)), a.save.ctx);
  check(portable.ok, portable.error);
  const old = validateSave({ ...saved, version: 14, player: { ...saved.player, tank: 'home' }, tanks: { home: saved.tanks.home } }, a.save.ctx);
  check(old.ok && old.data.version === SAVE_VERSION, '版14からの移行');
  check(await a.save.saver.flush(), 'ブラウザに保存');
  return { home: original / 8, comparison: saved.tanks.comparison.dig.prims.length / 8,
    residents: saved.tanks.comparison.residents.length, nearWork, distant, saveVersion: saved.version };
}
