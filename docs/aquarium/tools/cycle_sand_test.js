import { execFileSync } from 'node:child_process';
import { rolldown } from 'rolldown';

// Run from the repository root. Pass a Git revision to compare the same fixtures.
const revision = process.argv[2];
const root = process.cwd().replaceAll('\\', '/');
const modules = `
import assert from 'node:assert/strict';
import { AquariumWorld } from '${root}/src/aquarium/AquariumWorld.ts';
import { SandFlow, SAND_STATS, sandFlowRef, sandFillEnv } from '${root}/src/aquarium/AquaSand.ts';
import { CrabController } from '${root}/src/aquarium/CrabController.ts';
import { Growth } from '${root}/src/aquarium/AquaGrowth.ts';
import { scaledLegacyShape } from '${root}/src/aquarium/crabModel.ts';
import { FallErosion } from '${root}/src/aquarium/AquaFall.ts';
import { removeCurrent, setCurrent } from '${root}/src/aquarium/AquaCurrent.ts';
import { PropSystem } from '${root}/src/aquarium/AquaGrab.ts';
const compare = ${Boolean(revision)};
`;
const bundle = await rolldown({
  input: 'cycle-sand-fixtures',
  platform: 'node',
  plugins: [{
    name: 'fixture-source',
    resolveId(id) { if (id === 'cycle-sand-fixtures') return id; },
    load(id) {
      if (id === 'cycle-sand-fixtures') return modules + '(' + fixtures.toString() + ')()';
      const normalized = id.replaceAll('\\', '/');
      if (!revision || !normalized.toLowerCase().startsWith(root.toLowerCase() + '/src/')) return;
      const path = normalized.slice(root.length + 1);
      return execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' });
    },
  }],
});
const { output } = await bundle.generate({ format: 'es', codeSplitting: false });
await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

function fixtures() {
  const dt = 1 / 60;
  const live = (w) => w.dig.prims.filter((p) => p.fill && !p.gone);
  const settled = (w, f) => ({
    piles: live(w).length, high: live(w).filter((p) => p.min[1] > 2.08).length,
    active: f.active.size, moving: f.packets.length, waiting: f.arrivals?.length ?? 0, owed: +f.owed.toFixed(6),
  });
  function flat() {
    const w = new AquariumWorld();
    w.height.fill(2);
    w.rocks.length = w.woods.length = 0;
    return w;
  }
  function sand(w = flat()) {
    let keep = [];
    const f = new SandFlow(w, () => {}, () => keep);
    sandFlowRef.cur = f;
    return { w, f, block: (list) => { keep = list; } };
  }
  function ticks({ w, f }, n, before = () => {}) {
    let rebuilds = 0;
    const times = [];
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      before();
      f.update(dt);
      w.dig.measureStep(Infinity);
      if (w.dig.dirty.size) {
        rebuilds++;
        w.dig.snapshot();
        w.dig.commit();
        w.dig.dirty.clear();
      }
      times.push(performance.now() - t);
    }
    const max = Math.max(...times);
    times.sort((a, b) => a - b);
    return { rebuilds, p95: +times[Math.floor(times.length * 0.95)].toFixed(3), max: +max.toFixed(3) };
  }
  function audit(w) {
    let value = 0;
    w.startSandAudit((v) => { value = v; });
    w.dig.auditStep(Infinity);
    return value;
  }
  const box = (x, y, z, hx, hy, hz) => (u, v, w) => {
    const a = Math.abs(u - x) - hx, b = Math.abs(v - y) - hy, c = Math.abs(w - z) - hz;
    return Math.min(0, Math.max(a, b, c)) + Math.hypot(Math.max(0, a), Math.max(0, b), Math.max(0, c));
  };
  function staticBox(w, x, y, z, hx, hy, hz) {
    const item = { name: 'fixture', box: { min: [x - hx, y - hy, z - hz], max: [x + hx, y + hy, z + hz] }, sdf: box(x, y, z, hx, hy, hz) };
    w.rocks.push(item);
    return item;
  }
  const area = [[-5.5, 2, 3.5], [-2.5, 10, 6.5]];
  const result = {};

  {
    const t = sand(), { w, f } = t;
    staticBox(w, -4, 3.8, 5, 3, 0.2, 3);
    for (let i = 0; i < 25; i++) {
      const x = -4 + (Math.floor(i / 5) - 2) * 0.18, z = 5 + (i % 5 - 2) * 0.18;
      w.dig.beginEdit();
      w.dig.place([x, 4.001, z], [0, 1, 0], i * 3, () => 0.3, [1, 0, 0], Infinity, sandFillEnv(w, false));
      w.dig.endEdit();
      f.activateBox([x - 0.3, 3.6, z - 0.3], [x + 0.3, 4.5, z + 0.3]);
      ticks(t, 20);
    }
    const before = settled(w, f), mass = audit(w) + f.owed;
    w.rocks.length = 0;
    f.activateBox(...area);
    const perf = ticks(t, 1200);
    result.plate = { before, after: settled(w, f), massError: +(audit(w) + f.owed - mass).toFixed(6), ...perf };
  }
  {
    const t = sand(), { w, f } = t;
    w.dig.addLoose([-4, 3, 5], 0.5);
    f.activateBox(...area);
    const mass = audit(w);
    t.block([{ x: -4, y: 2.24, z: 5, r: 0.24 }]);
    ticks(t, 360);
    const waiting = settled(w, f);
    t.block([]);
    const n = SAND_STATS.landed;
    ticks(t, 1200);
    result.wait = { waiting, released: settled(w, f), landings: SAND_STATS.landed - n, massError: +(audit(w) + f.owed - mass).toFixed(6) };
  }
  {
    const t = sand(), { w, f } = t;
    staticBox(w, -4, 3.5, 5, 0.12, 1, 1);
    staticBox(w, -3, 4.0, 5, 0.4, 0.1, 0.4);
    w.dig.addLoose([-3.88, 3.5, 5], 0.3);
    w.dig.addLoose([-4.8, 2.38, 5], 0.3);
    w.dig.addLoose([-4.8, 8.5, 5], 0.3);
    w.dig.addLoose([-3, 3.75, 5], 0.2);
    f.activateBox(...area);
    ticks(t, 1200);
    result.wallGapAndDeep = settled(w, f);
  }
  {
    const t = sand(), { w, f } = t;
    w.dig.addLoose([-4, 5, 5], 0.3);
    f.activateBox(...area);
    ticks(t, 20);
    const plate = staticBox(w, -4, 3.5, 5, 1, 0.25, 1);
    let min = 0;
    ticks(t, 900, () => { for (const p of f.packets) min = Math.min(min, plate.sdf(p.x, p.y, p.z)); });
    result.interposed = { depth: +(-min).toFixed(4), centerY: live(w)[0]?.a[1] };
  }
  {
    const t = sand(), { w, f } = t;
    const props = new PropSystem(w, (min, max) => f.activateBox(min, max, 0.08));
    const plate = props.addFixed('plate', 'floor', [-4, 3.8, 5], [1, 0.2, 1]);
    w.dig.addLoose([-4, 4.05, 5], 0.3);
    f.activateBox(...area);
    ticks(t, 180);
    const before = settled(w, f);
    props.remove(plate);
    ticks(t, 900);
    result.movingSupport = { before, after: settled(w, f) };
  }
  {
    const t = sand(), { w, f } = t;
    w.dig.place([-4, 4.25, 5], [0, 1, 0], 100, () => 0.3, [1, 0, 0], Infinity, sandFillEnv(w, true, 6));
    w.dig.addLoose([-4, 4.45, 5], 0.22);
    f.activateBox(...area);
    ticks(t, 600);
    result.fixed = { fixed: live(w).filter((p) => p.fixed).length, ...settled(w, f) };
  }
  {
    const t = sand(), { w, f } = t;
    w.dig.addLoose([-4, 1.94, 5], 0.23);
    const n = SAND_STATS.slides;
    setCurrent({ id: 'bubble-test', x: -4, y: 2, z: 5, dir: [1, 0, 0], speed: 2.2, up: 0.7, radius: 1.8, height: 0.8, shape: 'radial', stir: 0 });
    f.touchCurrents([{ min: area[0], max: area[1] }]);
    ticks(t, 600);
    removeCurrent('bubble-test');
    result.current = { slides: SAND_STATS.slides - n, ...settled(w, f) };
  }
  function move(w, stage, x, z, dir, frames, after = () => {}) {
    const g = new Growth();
    g.molts = Math.max(0, stage);
    g.juv = stage < 0 ? -stage : 0;
    g.applyMul();
    const crab = new CrabController(w, scaledLegacyShape(g.size));
    const input = { move: { x: dir[0], y: -dir[1] }, cameraYaw: 0, run: false, jumpHeld: false, lead: false, support: null };
    crab.teleport(x, z, w.contactSurfaceBelow(x, 12, z) + 0.02);
    for (let i = 0; i < 30; i++) crab.update(dt, { ...input, move: { x: 0, y: 0 } });
    for (let i = 0; i < frames; i++) {
      const px = crab.x;
      crab.update(dt, input);
      after(crab, px, i);
    }
    return crab;
  }
  const lift = 1.6 / Math.tan(50 * Math.PI / 180);
  result.slope = [-3, 0, 3, 5].map((size) => {
    const w = flat(), flatSpeeds = [], slopeSpeeds = [];
    move(w, size, -6, 5, [1, 0], 130, (c, px, i) => { if (i > 80) flatSpeeds.push((c.x - px) / dt); });
    for (let z = 0; z < w.nz; z++) for (let i = 0; i < w.nx; i++) {
      const x = -18 + i * w.cell;
      w.height[z * w.nx + i] = 2 + Math.max(0, Math.min(lift, x + 4)) * Math.tan(50 * Math.PI / 180);
    }
    const c = move(w, size, -6, 5, [1, 0], 310, (c, px) => {
      if (px > -3.5 && c.x < -4 + lift - 0.5) slopeSpeeds.push((c.x - px) / dt);
    });
    const avg = (a) => a.reduce((sum, v) => sum + v, 0) / a.length;
    return { size, ratio: +(100 * avg(slopeSpeeds) / avg(flatSpeeds)).toFixed(1), climbs: c.climbStats.grabs };
  });
  {
    const w = flat();
    staticBox(w, 2, 1.6, 5, 2, 0.52, 3);
    let crossed = null;
    const c = move(w, -3, -1.5, 5, [1, 0], 210, (c, _, i) => { if (crossed === null && c.x >= 0.5) crossed = i + 1; });
    result.step = { crossed, grabs: c.climbStats.grabs, exits: c.climbStats.exits };
  }
  {
    const t = sand(new AquariumWorld()), { w, f } = t;
    const fall = new FallErosion(w, () => {});
    fall.seed = 190;
    const sample = () => {
      const { high, ...counts } = settled(w, f);
      const known = new Map();
      const unsupported = f.supported ? w.dig.prims.filter((p, i) => p.fill && !p.gone && !p.fixed && !f.supported(i, known)).length : null;
      return { ...counts, rest: counts.piles - counts.active, unsupported };
    };
    const begin = sample(), samples = [];
    const flowStart = SAND_STATS.flowMs;
    SAND_STATS.maxFlowMs = 0;
    for (const duration of [30, 30, 60, 180, 600]) {
      const perf = ticks(t, duration * 60, () => fall.update(dt));
      samples.push({ duration, ...sample(), ...perf });
    }
    result.long = { begin, samples, events: fall.stats.events, prims: w.dig.prims.length,
      massError: +(audit(w) + f.owed + fall.owed).toFixed(6), flowMs: +(SAND_STATS.flowMs - flowStart).toFixed(1), worstFlowMs: +SAND_STATS.maxFlowMs.toFixed(2) };
    removeCurrent('waterfall');
  }
  if (!compare) {
    // 同じ経路・同じ回数で地形の実測量が一致するか。各ストロークに未編集の砂を用意する。
    new Growth().applyMul();
    const work = (tool, oneClaw, frames, initial = tool === 'fill' ? 2 : 0) => {
      const { w } = sand(), c = new CrabController(w);
      c.tool = tool;
      c.digLeft = !oneClaw;
      c.npc = true;
      c.y = 2;
      c.sandHeld = initial;
      const start = c.sandHeld;
      for (let frame = 0; frame < frames; frame++) {
        c.x = -9.6 + 1.92 * c.digStrokes;
        c.z = 5;
        c.digPitch = -0.65;
        c.clock += dt;
        c.updateDig(dt, { dig: true, digAim: { x: 0, y: -0.28 } });
        w.dig.measureStep(Infinity);
        w.dig.snapshot();
        w.dig.commit();
      }
      assert.ok(c.sandHeld <= Math.max(start, c.sandCap) + 1e-9);
      assert.ok(Math.abs(audit(w) + c.sandHeld + w.looseSandRemainder - start) < 1e-8);
      return { strokes: c.digStrokes, volume: Math.abs(c.sandHeld - start), carves: w.dig.stats.carves };
    };
    const lastScoop = work('dig', false, 30, 2.49);
    assert.ok(lastScoop.volume > 0 && lastScoop.volume <= 0.01 + 1e-9);
    assert.equal(work('dig', true, 30, 2.5).carves, 0);
    assert.equal(work('dig', false, 30, 3.05).carves, 0);
    assert.ok(work('fill', true, 30, 3.05).volume > 0);
    for (const tool of ['dig', 'fill']) {
      const both = work(tool, false, 60), single = work(tool, true, 60);
      assert.equal(both.strokes, single.strokes * 2);
      assert.ok(single.volume > 0);
      assert.deepEqual(single, work(tool, false, 30));
    }
  }
  console.log(JSON.stringify(result, null, 2));
  if (!compare) {
    assert.equal(result.plate.before.high, 25);
    assert.equal(result.plate.after.high + result.plate.after.moving + result.plate.after.waiting, 0);
    assert.ok(Math.abs(result.plate.massError) <= 0.003456);
    assert.equal(result.wait.waiting.waiting, 1);
    assert.equal(result.wait.released.high + result.wait.released.waiting, 0);
    assert.equal(result.wait.landings, 1);
    assert.equal(result.wait.massError, 0);
    assert.equal(result.wallGapAndDeep.high + result.wallGapAndDeep.moving + result.wallGapAndDeep.waiting, 0);
    assert.ok(result.interposed.depth <= 0.012 && result.interposed.centerY > 3.4);
    assert.equal(result.movingSupport.before.high, 1);
    assert.equal(result.movingSupport.after.high, 0);
    assert.equal(result.fixed.fixed, 1);
    assert.ok(result.current.slides > 0);
    assert.ok(result.slope.every((size) => size.ratio > 85 && size.climbs === 0));
    assert.ok(result.step.crossed && result.step.grabs <= 1 && result.step.exits <= 1);
    const last = result.long.samples.at(-1);
    assert.equal(last.unsupported + last.active + last.moving + last.waiting, 0);
    assert.ok(Math.abs(result.long.massError) <= 0.003456);
  }
}
