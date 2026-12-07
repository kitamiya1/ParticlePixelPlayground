// Vite の aquarium.html?nosave で起動完了後に実行する。実行後は再読み込みする。
// await (await import('/docs/aquarium/tools/field_body_test.js')).testFieldBodies()
export async function testFieldBodies(a = window.__aqua) {
  const { AquariumWorld } = await import('/src/aquarium/AquariumWorld.ts');
  const { PropSystem, boxSd } = await import('/src/aquarium/AquaGrab.ts');
  const { addFieldBodies, fieldRider } = await import('/src/aquarium/AquaFieldBodies.ts');
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { restoreBlocks } = await import('/src/aquarium/AquaBlocks.ts');
  const { SandFlow } = await import('/src/aquarium/AquaSand.ts');
  const { validateSave } = await import('/src/aquarium/AquaSave.ts');
  if (!a) throw new Error('aquarium.html?nosave の起動を待ってください');
  const check = (ok, label, details) => {
    if (!ok) throw new Error(`${label} ${JSON.stringify(details)}`);
  };
  const dt = 1 / 60, dummy = { x: 0, y: 0, z: 8, radius: 0.24 };
  const tick = (p, n, holds = []) => {
    const t = performance.now();
    for (let i = 0; i < n; i++) p.updateMany(dt, dummy, holds);
    return (performance.now() - t) / n;
  };
  const distance = (p, q) => Math.hypot(...p.map((v, i) => v - q[i]));
  const angle = q => 2 * Math.acos(Math.min(1, Math.abs(q[3])));
  const fixture = (setup = () => {}) => {
    const w = new AquariumWorld();
    setup(w);
    const p = new PropSystem(w);
    addFieldBodies(w, p);
    return { w, p };
  };
  const shape = (w, name, center, half, options = {}) => {
    // 箱を既存の SDF 登録と同じ形で用意する。物の種類に依存しない経路を検証。
    const { material = 'rock', ...phys } = options;
    w.fieldShapes.push({
      name, fid: `${material}:${name}`,
      box: { min: center.map((v, i) => v - half[i] - 0.03), max: center.map((v, i) => v + half[i] + 0.03) },
      sdf: (x, y, z) => boxSd(half, x - center[0], y - center[1], z - center[2]),
      physics: { material, mass: 2, buoyancy: 0.4, absorption: 0, soaked: 0, friction: 0.82, ...phys },
    });
  };

  const frozen = a.freeze;
  a.freeze = true;
  try {
    const digs = {};
    for (const [mode, limits] of Object.entries({ side: [-2.65, -0.4], center: [-0.42, 0.42], all: [-3.1, 3.1] })) {
      const { w, p } = fixture(), rock = p.fieldBodies.get('rock:step'), wood = p.fieldBodies.get('wood:branchy');
      const restMs = tick(p, 240);
      check(!rock.awake && !wood.awake, '休止', [rock.awake, wood.awake]);
      const start = [...rock.p];
      for (let x = start[0] + limits[0]; x <= start[0] + limits[1] + 0.01; x += 0.4) {
        const reachZ = mode === 'all' ? 2.4 : 1.9;
        for (let z = start[2] - reachZ; z < start[2] + reachZ; z += 0.4) {
          for (const y of mode === 'all' ? [0.25, 0.75, 1.25, 1.75] : [0.3, 0.72, 1.13]) w.dig.carveSphere([x, y, z], mode === 'all' ? 0.64 : 0.45);
        }
      }
      tick(p, 1);
      check(!rock.awake && distance(start, rock.p) < 0.001, '描画前の掘削は支持に反映しない', mode);
      w.dig.snapshot();
      w.dig.commit();
      let peakTilt = 0, peakRise = -Infinity;
      const t = performance.now();
      for (let i = 0; i < 120; i++) {
        tick(p, 1);
        peakTilt = Math.max(peakTilt, angle(rock.q));
        peakRise = Math.max(peakRise, rock.p[1] - start[1]);
      }
      const drop = start[1] - rock.p[1];
      digs[mode] = { drop, peakTilt, peakRise, restMs, updateMs: (performance.now() - t) / 120, awake: rock.awake };
      check(!wood.awake, '離れた物は休止を維持', mode);
      check(peakRise < 0.15, '岩の跳ね上がり', digs[mode]);
    }
    check(digs.side.peakTilt > 0.06 && digs.side.drop > 0.035, '片側を掘ると傾く', digs.side);
    check(digs.center.peakTilt < 0.055 && digs.center.drop < 0.07, '両端の支持が残る', digs.center);
    check(digs.all.drop > 0.22, '全面の支持を失うと沈下', digs.all);

    const x = -8, z = 8, half = [0.46, 0.25, 0.32];
    const { w, p } = fixture(w => {
      const y = w.groundAt(x, z) + half[1];
      shape(w, 'lower', [x, y, z], half);
      shape(w, 'upper', [x, y + half[1] * 2, z], half, { material: 'wood' });
      for (const [id, xx, y, soaked] of [['float', -6.8, 3.8, 0], ['soaked', -5.5, 3.8, 1], ['air', -9.4, 7.2, 0]]) {
        shape(w, id, [xx, y, z], [0.35, 0.14, 0.19], { material: 'wood', mass: 1, buoyancy: 1.55, absorption: 0.9, soaked });
      }
    });
    const get = id => p.fieldBodies.get(id);
    const lower = get('rock:lower'), upper = get('wood:upper'), dry = get('wood:float'), wet = get('wood:soaked'), air = get('wood:air');
    check(!upper.awake, '下の物体が上の物体を支える', upper.p);
    p.place(lower, [x - 2, lower.p[1], z], lower.q);
    check(upper.awake, '支持物の移動で局所起動', upper.p);
    tick(p, 30);
    const chainDrop = upper.home[1] - upper.p[1];
    const liquid = { dry: dry.p[1] - dry.home[1], soaked: wet.p[1] - wet.home[1], air: air.p[1] - air.home[1] };
    check(chainDrop > 0.23, '支えを外した後の崩落', chainDrop);
    check(liquid.dry > 0.3 && liquid.soaked < -0.3 && liquid.air < -0.5, '水中・陸上・吸水の差', liquid);

    const rider = new CrabController(w);
    const top = p.toWorld(lower, [0, half[1], 0]);
    rider.teleport(top[0], top[2], top[1]);
    rider.grounded = true;
    rider.groundN.splice(0, 3, 0, 1, 0);
    const ride = fieldRider(w, p, rider, dt);
    check(ride, '足場として可動物を検出', top);
    p.place(lower, [lower.p[0] - 0.18, lower.p[1] + 0.06, lower.p[2]], lower.q);
    ride();
    check(Math.abs(rider.x - top[0] + 0.18) < 0.008, 'カニを足場と一緒に運ぶ', [rider.x, top[0]]);
    const tip = fieldRider(w, p, rider, dt);
    const up = [...rider.groundN];
    p.place(lower, lower.p, [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)]);
    tip?.();
    check(tip && !rider.grounded && distance(up, rider.groundN) < 0.002, '足場を失ったカニを空中で回さない', rider.groundN);

    const { p: gripProps } = fixture(w => {
      shape(w, 'light', [-8, 3.9, z], [0.34, 0.16, 0.23], { mass: 0.15 });
      shape(w, 'heavy', [-6, 3.9, z], [0.34, 0.16, 0.23], { mass: 12 });
    });
    const force = body => {
      body.held = true;
      const local = [0, 0.16, 0];
      const target = gripProps.toWorld(body, local);
      target[1] += 0.55;
      return { prop: body, local, a0: target, a1: target, grip: 1 };
    };
    const light = gripProps.fieldBodies.get('rock:light'), heavy = gripProps.fieldBodies.get('rock:heavy');
    tick(gripProps, 21, [force(light), force(heavy)]);
    const grip = [light.p[1] - light.home[1], heavy.p[1] - heavy.home[1]];
    check(grip[0] > 0.1 && grip[1] < -0.2, '同じ把持力で軽い物は上がり、重い物は沈む', grip);

    const { w: sandWorld, p: sandProps } = fixture(w => {
      shape(w, 'sweep', [x, w.groundAt(x, z) + 0.04, z], [0.82, 0.14, 0.82], { mass: 6 });
    });
    const slab = sandProps.fieldBodies.get('rock:sweep'), flow = new SandFlow(sandWorld, () => {});
    slab.v[0] = 1.5;
    flow.pushBed(slab);
    sandWorld.dig.measureStep(Infinity);
    const sweptSand = flow.owed;
    check(sweptSand > 0 && flow.packets.length > 0, '前縁が押しのけた砂を粒として返す', sweptSand);

    // 水面下で砂山を物体の上に載せ、支えだけを取り除く。
    sandProps.place(slab, [x, 3, z], [0, 0, 0, 1]);
    const loose = sandWorld.dig.addLoose([x, 3.22, z], 0.17);
    flow.activateBox([x - 0.5, 3, z - 0.5], [x + 0.5, 3.45, z + 0.5]);
    for (let i = 0; i < 20; i++) { flow.update(dt); sandWorld.dig.measureStep(Infinity); }
    check(!sandWorld.dig.prims[loose].gone, '可動物の上で砂が支持される', loose);
    sandProps.place(slab, [x - 2, 3, z], slab.q);
    flow.activateBox([x - 0.5, 3, z - 0.5], [x + 0.5, 3.45, z + 0.5]);
    for (let i = 0; i < 20; i++) { flow.update(dt); sandWorld.dig.measureStep(Infinity); }
    check(sandWorld.dig.prims[loose].gone, '支持物を外した砂が空中に残らない', loose);

    const body = a.props.fieldBodies.get('rock:step'), pos = [...body.p], q = [...body.q];
    const chunk = a.view.surfel.attachedCells.get(body.id);
    const originalPoint = a.props.toWorld(body, body.samples.slice(0, 3));
    const destination = [pos[0] + 2.8, pos[1] + 1.6, pos[2]];
    const turn = [0, 0, Math.sin(0.2), Math.cos(0.2)];
    try {
      a.props.place(body, destination, turn);
      a.view.updateFieldBodies(false);
      const mesh = a.view.fieldMesh(`body:${body.id}`);
      const point = a.props.toWorld(body, body.samples.slice(0, 3));
      const local = body.samples.slice(0, 3).map((v, i) => v + body.home[i]);
      const meshPoint = mesh.position.clone().fromArray(local).applyMatrix4(mesh.matrix).toArray();
      const attachment = chunk?.cell.mesh.position.clone().fromArray(local).applyMatrix4(chunk.cell.mesh.matrix).toArray();
      check(distance(point, meshPoint) < 0.0001 && attachment && distance(point, attachment) < 0.0001, '描画・付着物の姿勢', [point, meshPoint, attachment]);
      check(Math.abs(a.props.surfaceDist(body, ...point)) < 0.008 && a.props.surfaceDist(body, ...originalPoint) > 0.25, '移動後の衝突と元位置の解放', [point, originalPoint]);
      const data = a.save.gather();
      const valid = validateSave(data, a.save.ctx);
      const legacyTanks = Object.fromEntries(Object.entries(data.tanks).map(([id, t]) => [id, { ...t, props: t.props.filter(p => !p.id.includes(':')) }]));
      check(validateSave({ ...data, version: 10, tanks: legacyTanks }, a.save.ctx).ok, '版10のセーブを読み込める', null);
      check(valid.ok, 'セーブの検証', valid.error);
      const saved = Object.values(valid.data.tanks).flatMap(t => t.props).find(s => s.id === body.id);
      a.props.place(body, pos, q);
      check(saved && restoreBlocks(a.props, [body], [saved]) === 1 && distance(body.p, destination) < 0.0001 && distance(body.q, turn) < 0.0001,
        '位置と向きの復元', saved);
    } finally {
      a.props.place(body, pos, q);
      a.view.updateFieldBodies(false);
    }
    return { digs, chainDrop, liquid, grip, sweptSand, sandCollapse: true, riding: true, mesh: true, save: true };
  } finally {
    a.freeze = frozen;
  }
}
