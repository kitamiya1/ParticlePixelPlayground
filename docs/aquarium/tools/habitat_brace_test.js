// Vite の aquarium.html?nosave で、LOD の生成が終わってから読み込む。実行後は再読み込みする。
(async () => {
  const a = window.__aqua, { life, view, rig, crab, world } = a;
  if (!new URLSearchParams(location.search).has('nosave') || !view.instLods.length)
    throw Error('aquarium.html?nosave で LOD の生成完了後に実行してください');
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const { legBone, legTip } = await import('/src/aquarium/crabModel.ts');
  const { validateSave } = await import('/src/aquarium/AquaSave.ts');
  const frame = (target) => {
    view.debugPose = { pos: [-7, 4, 12], target };
    view.render(a.settings, a.camera, crab, 0, 0);
    return ['fish', 'shrimp'].map((kind) => view.lifeDrawCount(kind));
  };
  const tips = () => {
    const points = [];
    for (const side of [1, -1]) for (let i = 0; i < 4; i++) {
      const tip = legTip(rig.legs[i]);
      points.push(rig.fv.set(side * tip.u, tip.v, 0)
        .applyMatrix4(rig.bones[legBone(side, i, true)]).applyMatrix4(rig.root).toArray());
    }
    return points;
  };
  a.freeze = true;
  try {
    const front = [-5, 2, -3], before = frame(front), away = frame([-7, 4, 55]), back = frame(front);
    check(before.every((n, i) => n > 0 && away[i] === 0 && back[i] === n), '視野に戻っても描画数が復帰しない');
    const fish = life.fish.at(-1), shrimp = life.shrimp[1];
    fish.eat = { gone: true, left: 0, vy: 0, goneT: 39 };
    shrimp.eat = { ...fish.eat };
    const save = validateSave(a.save.gather(), a.save.ctx);
    check(save.ok, 'セーブ検証に失敗');
    const restored = new life.constructor(world, a.population);
    restored.restoreEaten(Object.values(save.data.tanks)[0].food.critters);
    check(restored.fish.at(-1).eat.goneT === 39, '再出現タイマーが復元されない');
    const waitAt = (x, z, seconds) => {
      for (let i = 0; i < seconds * 60; i++) restored.update(1 / 60, { x, y: 2, z });
    };
    waitAt(...shrimp.home, 65);
    check(!restored.fish.at(-1).eat && restored.status('shrimp', 0).distanceWait === 1, '帰還時間・距離待ち');
    waitAt(16, 8, 2);
    check(!restored.shrimp[1].eat && restored.fish.length === 12 && restored.shrimp.length === 6, '帰還時の個体数');
    view.debugPose = null;
    rig.gait = 'cycle';
    a.freeze = false;
    crab.teleport(-11.8, -1.45, world.contactSurfaceBelow(-11.8, 2.4, -1.45) + 0.02);
    a.camera.mode = 'adventure';
    a.camera.adventure.yaw = -Math.PI / 2;
    a.camera.adventure.pitch = 0.3;
    a.step(30);
    for (let i = 0; !crab.clinging && i < 360; i++) {
      const yaw = a.camera.yaw;
      a.input.touchMove = { x: -Math.sin(yaw), y: -Math.cos(yaw) };
      a.step(1);
    }
    check(crab.clinging, '洞窟でしがみつきに入らない');
    a.input.touchMove = { x: 0, y: 0 };
    a.step(18);
    const early = tips();
    a.step(15);
    const planted = tips();
    const drift = Math.max(...planted.map((p, i) => Math.hypot(...p.map((x, k) => x - early[i][k]))));
    const depth = Math.max(...planted.map((p) => Math.abs(world.contactSolid(...p))));
    check(drift < 0.025 && depth < 0.025, '支持している足先の浮き・滑り・貫通 ' + JSON.stringify({ drift, depth }));
    const drops = crab.climbStats.drops;
    a.step(72);
    const slipping = [...rig.braceSlip].filter((s) => s > 0.001).length;
    check(crab.clinging && slipping > 0 && slipping < 8, '終盤の滑りと最後の支え');
    a.step(30);
    check(!crab.clinging && crab.climbStats.drops === drops + 1, '時間切れで落下しない');
    return { before, away, back, drift, depth, slipping };
  } finally {
    a.input.touchMove = { x: 0, y: 0 };
    view.debugPose = null;
    a.freeze = true;
  }
})();
