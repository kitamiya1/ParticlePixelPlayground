// 集中モードの「ハサミに引っ張られる体」と「左右の腕による旋回」の検証（開発用ページ ?nosave で fetch + eval。先に focus_helpers.js）。
// window.__body：入力は実際の入力と同じ道（debug.focusCtl のスティック）。数字は 60 フレーム = 1 秒。
//   turn()        … 平らな所で右を手前・左を奥へ 1.5 秒：向きの変化（負 = 上から見て時計回り）・体の移動
//   turnCcw()     … 右を奥・左を手前（反時計回り）
//   forward()     … 左右とも奥へ 2 秒：体の移動（前へ）・向きの変化（小さい）
//   side()        … 左右とも左へ 2 秒：体が左へ
//   single()      … 右だけ奥へ 2 秒：体は前へ寄り、少しだけ向きを変える
//   fine()        … 腕の範囲の中で左右の鋏を小さく動かす 2 秒：体は動かない
//   slope(dir)    … 坂（自動で探す。dir = 'up' / 'down'）で、坂の向きへ両腕を押し続けて 3 秒：体の移動
//   step()        … 検証エリアの石の床（高さ 12 cm の段）へ手前の砂から押し続けて 3 秒：段に乗ったか
//   holding()     … 積み木を右で挟んだまま、両腕を奥へ 2 秒 → 右を手前・左を奥で旋回 1 秒：落とさない・体が動く・回る
//   all(presets)  … 組み込みのプリセットごと（既定 ['legacy', 'snappy']）
(() => {
  const a = window.__aqua, X = window.__focus;
  const r3 = (v) => +(+v).toFixed(3);
  const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  const push = (L, R, n) => {
    X.ctl('L', L);
    X.ctl('R', R);
    X.run(n);
    X.ctl('L', { mx: 0, my: 0 });
    X.ctl('R', { mx: 0, my: 0 });
    X.run(30);
  };
  const at = (x, z, heading = 0) => {
    X.release();
    a.setFocus(false);
    a.goto('spawn');
    a.crab.teleport(x, z);
    a.crab.heading = heading;
    a.freeze = false;
    a.step(40);
    a.camera.placeBehind(a.crab);
    a.step(10);
    a.setFocus(true);
    X.run(45);
  };
  const flat = () => at(-4.6, 5.2, 0);
  const measure = (fn) => {
    const c = a.crab, x0 = c.x, y0 = c.y, z0 = c.z, h0 = c.heading;
    fn();
    const dx = c.x - x0, dz = c.z - z0;
    const fx = Math.sin(h0), fz = Math.cos(h0), rx = -Math.cos(h0), rz = Math.sin(h0);
    return { fwd: r3(dx * fx + dz * fz), right: r3(dx * rx + dz * rz), dy: r3(c.y - y0), turn: r3(wrap(c.heading - h0)), climbing: c.climbing };
  };
  // カメラから見た奥 = (0, 1)、手前 = (0, −1)、左 = (−1, 0)
  const turn = () => (flat(), measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: -1 }, 90)));
  const turnCcw = () => (flat(), measure(() => push({ mx: 0, my: -1 }, { mx: 0, my: 1 }, 90)));
  const forward = () => (flat(), measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: 1 }, 120)));
  const side = () => (flat(), measure(() => push({ mx: -1, my: 0 }, { mx: -1, my: 0 }, 120)));
  const single = () => (flat(), measure(() => push({}, { mx: 0, my: 1 }, 120)));
  const fine = () => {
    flat();
    return measure(() => {
      for (let k = 0; k < 4; k++) {
        X.ctl('R', { mx: 0.5, my: 0.3 });
        X.ctl('L', { mx: -0.4, my: -0.3 });
        X.run(12);
        X.ctl('R', { mx: -0.5, my: -0.3 });
        X.ctl('L', { mx: 0.4, my: 0.3 });
        X.run(12);
      }
      X.ctl('R', { mx: 0, my: 0 });
      X.ctl('L', { mx: 0, my: 0 });
      X.run(20);
    });
  };
  /** 坂を探す：水槽の砂の上で、0.8 m 先の地面が 0.12〜0.35 m 高い所（岩・流木・管から離れた所）。返り値：場所と上る向き */
  const findSlope = () => {
    const W = a.world;
    let best = null;
    for (let x = -14; x <= 14; x += 0.5) {
      for (let z = -8; z <= 9; z += 0.5) {
        const g = W.groundAt(x, z);
        if (W.regionAt(x, g + 0.3, z) !== 'tank' || W.contactSolid(x, g + 0.35, z) < 0.3) continue;
        for (let k = 0; k < 8; k++) {
          const t = (k / 8) * Math.PI * 2, dx = Math.sin(t), dz = Math.cos(t);
          const g2 = W.groundAt(x + dx * 0.8, z + dz * 0.8), g1 = W.groundAt(x + dx * 0.4, z + dz * 0.4);
          const rise = g2 - g;
          if (rise < 0.12 || rise > 0.35 || g1 < g + 0.03 || W.contactSolid(x + dx * 0.8, g2 + 0.35, z + dz * 0.8) < 0.3) continue;
          const score = Math.abs(rise - 0.22);
          if (!best || score < best.score) best = { x, z, h: t, rise: r3(rise), score };
        }
      }
    }
    return best;
  };
  const slope = (dir = 'up') => {
    const s = findSlope();
    if (!s) return { ok: false, why: 'no slope' };
    // up：上る向きを体の前に。down：坂の上に置いて下る向きを前に
    if (dir === 'up') at(s.x, s.z, s.h);
    else at(s.x + Math.sin(s.h) * 0.8, s.z + Math.cos(s.h) * 0.8, s.h + Math.PI);
    return { where: [s.x, s.z], rise: s.rise, ...measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: 1 }, 180)) };
  };
  const step = () => {
    const F = a.props.props.find((p) => p.fixed);
    // 床の手前（−z の縁）から 0.45 m の砂の上で、床の方（+z）を向く
    at(F.p[0], F.p[2] - F.semi[2] - 0.45, 0);
    const top = F.p[1] + F.semi[1];
    const r = measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: 1 }, 180));
    return { ...r, onFloor: a.crab.y > top - 0.03, floorTop: r3(top), crabY: r3(a.crab.y) };
  };
  const holding = () => {
    X.setup();
    const B = X.blocks('block')[0];
    const g = X.grab('R', B, { squeeze: 1 });
    X.lift('R', 0.06, 30);
    const m1 = measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: 1 }, 90));
    const m2 = measure(() => push({ mx: 0, my: 1 }, { mx: 0, my: -1 }, 60));
    const held = a.grab.holding === B;
    X.ctl('R', { close: 0 });
    X.run(30);
    return { grabbed: g.ok, move: m1, turn: m2, stillHeld: held };
  };
  const all = (names = ['legacy', 'snappy']) => {
    const out = {};
    for (const n of names) {
      if (a.dev) a.dev.applyBuiltin(n);
      out[n] = { turn: turn(), turnCcw: turnCcw(), forward: forward(), side: side(), single: single(), fine: fine(), slopeUp: slope('up'), slopeDown: slope('down'), step: step(), holding: holding() };
    }
    X.release();
    return out;
  };
  window.__body = { turn, turnCcw, forward, side, single, fine, slope, step, holding, findSlope, all };
})();
