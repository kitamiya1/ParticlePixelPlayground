// 引っ掛かりの自動検出（開発用ページ ?nosave で fetch + eval）。window.__ss：
//   blame(x, y, z)     … 体の中心 (x, y, z) のまわりで、当たり判定の各部品（砂・岩・流木・ガラス・管・家具・箱）までの距離
//   probe(x, z, dir, o) … (x, z) に置いて、ワールドの水平の向き dir へ o.t 秒（既定 0.6）押し、進んだ量などを返す
//   scan(o)            … 格子（o.x0..x1, o.z0..z1, 間隔 o.step）× 8 方向で probe し、進めなかった所を返す
//                        （前方の上面の高さの差が越えられる段（rise < o.riseMax）なのに進めない所 = 疑わしい所）
//   gait(g)            … 歩き方（'cycle' = 従来）
(() => {
  const a = window.__aqua, c = a.crab, w = a.world, cam = a.camera, inp = a.input;
  const r3 = (v) => +v.toFixed(3);
  const axisFor = (wx, wz) => {
    const yaw = cam.yaw, l = Math.hypot(wx, wz) || 1;
    wx /= l; wz /= l;
    return { x: wx * Math.cos(yaw) - wz * Math.sin(yaw), y: -wx * Math.sin(yaw) - wz * Math.cos(yaw) };
  };
  const gait = (g) => { a.uiPrefs.set ? a.uiPrefs.set({ gait: g }) : (a.rig.gait = g); a.rig.gait = g; return a.rig.gait; };
  const blame = (x, y, z) => {
    const S = w.stand, out = {};
    out.deck = S.deck(x, y, z); out.glass = S.glassSolid(x, y, z); out.acrylic = S.acrylicSolid(x, y, z); out.opaque = S.opaqueSolid(x, y, z); out.pipe = S.pipeWalls(x, y, z);
    const n = w.groundNormal(x, z);
    out.sand = w.dig.cut((y - w.groundAt(x, z)) * n[1], x, y, z, 'live');
    out.sandLatest = w.dig.cut((y - w.groundAt(x, z)) * n[1], x, y, z, 'latest');
    w.rocks.forEach((r, i) => { const d = r.sdf(x, y, z); if (d < 1) out['rock' + i] = d; });
    w.woods.forEach((r, i) => { const d = r.sdf(x, y, z); if (d < 1) out['wood' + i] = d; });
    if (w.dyn) out.dyn = w.dyn.dist(x, y, z);
    out.contact = w.contactSolid(x, y, z);
    const o = {};
    for (const k of Object.keys(out)) if (out[k] < 0.6) o[k] = r3(out[k]);
    return o;
  };
  const steps = (n, fn) => { for (let i = 0; i < n; i++) { fn?.(i); a.step(1); } };
  const probe = (x, z, dir, o = {}) => {
    const t = o.t ?? 0.6;
    inp.keys.clear(); inp.touchMove = { x: 0, y: 0 }; inp.touchRun = !!o.run; inp.touchJump = false; a.dig = false;
    c.teleport(x, z, o.y !== undefined ? w.contactSurfaceBelow(x, o.y, z) + 0.02 : undefined);
    if (o.heading !== undefined) c.heading = o.heading;
    steps(20);
    const x0 = c.x, y0 = c.y, z0 = c.z;
    const l = Math.hypot(dir[0], dir[1]), ux = dir[0] / l, uz = dir[1] / l;
    let minProg = Infinity, worst = null, prev = [c.x, c.z], stall = 0;
    const mag = o.mag ?? 1;
    steps(Math.round(t * 60), () => {
      const ax = axisFor(ux, uz); inp.touchMove = { x: ax.x * mag, y: ax.y * mag };
    });
    // （終わりの 0.25 秒で進んだ量 = 止まっているか）
    const xa = c.x, za = c.z;
    steps(15, () => { const ax = axisFor(ux, uz); inp.touchMove = { x: ax.x * mag, y: ax.y * mag }; });
    const tail = (c.x - xa) * ux + (c.z - za) * uz;
    inp.touchMove = { x: 0, y: 0 }; inp.touchRun = false;
    const prog = (c.x - x0) * ux + (c.z - z0) * uz;
    const exp = (o.run ? c.runSpeed : c.walkSpeed) * mag * (t + 0.25);
    // 前方の上面（体の半径 + 0.15 先）の高さの差
    const fx = c.x + ux * (c.radius + 0.15), fz = c.z + uz * (c.radius + 0.15);
    const top = w.contactSurfaceBelow(fx, c.y + 1.2, fz);
    return { at: [r3(x), r3(z)], dir: [r3(ux), r3(uz)], prog: r3(prog), exp: r3(exp), tail: r3(tail), end: [r3(c.x), r3(c.y), r3(c.z)], rise: r3(top - c.y), dy: r3(c.y - y0), st: c.state, gr: c.grounded, cl: !!c.climbing, wb: c.wallBlocked, region: c.region, blame: blame(c.x, c.y + c.radius, c.z) };
  };
  const DIRS = Array.from({ length: 8 }, (_, i) => [Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)]);
  const scan = (o = {}) => {
    const res = [], bad = [];
    const st = o.step ?? 1.5, riseMax = o.riseMax ?? 0.08;
    let n = 0;
    for (let x = o.x0 ?? -16.5; x <= (o.x1 ?? 16.5); x += st) for (let z = o.z0 ?? -8.5; z <= (o.z1 ?? 8.5); z += st) {
      for (const d of o.dirs ?? DIRS) {
        const p = probe(x, z, d, o);
        n++;
        if (p.cl || p.st === 'swim' || p.st === 'jump') continue;
        const ratio = p.prog / p.exp;
        if (ratio < (o.ratio ?? 0.35) && p.rise < riseMax && p.tail < 0.02) bad.push({ ...p, ratio: r3(ratio) });
      }
    }
    return { n, bad };
  };
  // 長く遊んだ後の底砂（流れた砂・滝の浸食で積もった砂山がたくさんある）を決まった乱数で再現する：area = [x0, z0, x1, z1]
  const seedFills = (n = 60, seed = 1, area = [-12, -8, -5, -3]) => {
    let s = seed >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const D = w.dig;
    for (let i = 0; i < n; i++) {
      const x = area[0] + rnd() * (area[2] - area[0]), z = area[1] + rnd() * (area[3] - area[1]), r = 0.08 + rnd() * 0.2;
      const g = w.contactSurfaceBelow(x, 12, z);
      D.addLoose([x, g - r * 0.55, z], r);
    }
    D.snapshot(); D.commit();
    return D.count;
  };
  // 体の半径の高さ（地表から h）での距離の値の跳び（0.01 刻みで |差| > jump の数）。真の距離なら差は 0.01 以下
  const fieldJumps = (area = [-12, -8, -5, -3], h = 0.24, jump = 0.013) => {
    let n = 0, worst = 0, at = null, samples = 0;
    for (let x = area[0]; x <= area[2]; x += 0.25) {
      let prev = null;
      for (let z = area[1]; z <= area[3]; z += 0.01) {
        const y = w.groundAt(x, z) + h, v = w.contactSolid(x, y, z);
        if (prev !== null) {
          // 地表の高さの変化の分（同じ h で測るので、坂の分は差に入る）は真の距離でも 0.01 × 傾き程度
          const dv = Math.abs(v - prev);
          if (dv > jump) { n++; if (dv > worst) { worst = dv; at = [r3(x), r3(z)]; } }
        }
        prev = v; samples++;
      }
    }
    return { jumps: n, worst: r3(worst), at, samples };
  };
  window.__ss = { blame, probe, scan, gait, DIRS, seedFills, fieldJumps };
})();
