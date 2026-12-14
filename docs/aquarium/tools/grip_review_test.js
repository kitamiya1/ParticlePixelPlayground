// 実機レビュー（2026-12-14）の把持の見た目・接触の検証。開発用ページ（aquarium.html?dev&nosave）で
//   await (await import('/docs/aquarium/tools/grip_review_test.js')).gripReview()
// を実行する（grab_helpers.js を読み込む）。終わったらページを読み直す。
// - climb_*：石を挟んで岩の柱へ向かって歩く。持ち上がる石は持ったまま登り、持ち上がらない石は腕が届く所まで登って止まる（2026-12-14 第 2 版。
//   重さだけで一律に張り付かせない）。描いた鋏の先とつかみ点の離れ・登った高さ（rise）・体とつかみ点の離れ（reach）・体の高さの
//   1 フレームの加速の最大（jerk。振動）
// - rockPress：岩の柱の面を挟んで押し込む。カニの体の岩へのめり込み（負 = めり込み）
// - dragIk：重い石を引きずって前後左右へ歩く。鋏の IK の折り（fold）の 1 フレームの跳びの最大
// - shrimpHeld：エビを挟んで持ち上げる。つかみ点と描いたエビの胴（キットの B）の離れ
export async function gripReview(a = window.__aqua) {
  if (!window.__gr) await fetch('/docs/aquarium/tools/grab_helpers.js').then((r) => r.text()).then(eval);
  const g = window.__gr, P = a.props, w = a.world, c = a.crab, G = a.grab;
  const r3 = (v) => +(+v).toFixed(3);
  const gp = () => {
    const q = G.gripAt(), p = a.rig.pinch;
    return q ? Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) : 0;
  };
  const place = (id, x, z) => {
    const pr = g.byId(id);
    P.place(pr, [x, w.groundAt(x, z) + pr.semi[1] + 0.02, z], [0, 0, 0, 1]);
    a.freeze = false; a.step(30); a.freeze = true;
    return pr;
  };
  const out = {};
  a.freeze = true;

  // 1. 石を挟んで岩の柱を登る：持ち上がる石（stone5）は持ったまま登り、持ち上がらない石（fresh-stone3）は腕が届く所まで登って止まる
  for (const id of ['stone5', 'fresh-stone3']) {
    g.reset();
    const pr = place(id, -3.1, -3.0);
    g.approach(id, Math.PI, 0);
    g.hold(true, 40);
    const gaps = [], ys = [];
    let climbT = 0, reach = 0;
    const y0 = c.y;
    for (let i = 0; i < 6 * 60; i++) {
      g.walk(0, -1, 1 / 60);
      if (c.climbing) climbT += 1 / 60;
      gaps.push(gp());
      ys.push(c.y);
      const q = G.gripAt();
      if (q) reach = Math.max(reach, Math.hypot(q[0] - c.x, q[1] - c.y, q[2] - c.z));
    }
    gaps.sort((x, y) => x - y);
    let jerk = 0;
    for (let i = 2; i < ys.length; i++) jerk = Math.max(jerk, Math.abs(ys[i] - 2 * ys[i - 1] + ys[i - 2]));
    out[`climb_${id}`] = { held: G.holding?.id, anchored: pr.anchored, climbT: r3(climbT), p90: r3(gaps[Math.floor(gaps.length * 0.9)]), maxGap: r3(gaps[gaps.length - 1]),
      rise: r3(Math.max(...ys) - y0), reach: r3(reach), jerk: +jerk.toFixed(4), crabY: r3(c.y), stoneY: r3(pr.p[1]) };
  }

  // 2. 岩の柱を挟んで押し込む
  g.reset();
  c.teleport(-3.1, -3.6);
  c.heading = Math.PI;
  a.freeze = false; a.step(30); a.freeze = true;
  g.hold(true, 40);
  let pen = Infinity;
  const fieldPen = () => P.fieldDist(c.x, c.y + c.radius, c.z, undefined, true) - c.radius;
  for (const d of [[0, -1], [0, -1], [1, -1], [-1, -1], [0, -1]]) {
    for (let i = 0; i < 30; i++) {
      g.walk(d[0], d[1], 1 / 60);
      if (G.holding) pen = Math.min(pen, fieldPen());
    }
  }
  out.rockPress = { held: G.holding?.id ?? G.holdingCreature?.name ?? null, minClear: r3(pen) };

  // 3. 重い石を引きずる（前後左右）
  g.reset();
  const pr = place('fresh-stone3', -3.2, 1.5);
  g.approach('fresh-stone3', 0, 0);
  g.hold(true, 40);
  let jump = 0, lastFold = a.rig.ik[2], maxGapD = 0;
  for (const d of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
    for (let i = 0; i < 60; i++) {
      g.walk(d[0], d[1], 1 / 60);
      const f = a.rig.ik[2];
      jump = Math.max(jump, Math.abs(f - lastFold));
      lastFold = f;
      maxGapD = Math.max(maxGapD, gp());
    }
  }
  out.dragIk = { held: G.holding?.id, maxFoldJump: r3(jump), maxGap: r3(maxGapD) };

  // 4. エビを挟んで持ち上げる：つかみ点と描いた胴の離れ
  g.reset();
  const L = a.life, s = L.shrimp.find((q) => !q.eat);
  if (s) {
    c.teleport(s.x - 0.55, s.z);
    c.heading = Math.PI / 2;
    a.freeze = false; a.step(20); a.freeze = true;
    const prey = a.lifeGrabR, ok = [];
    // 狙いの補助で挟むまで押す
    for (let i = 0; i < 40 && G.holdingCreature !== prey; i++) { a.hold = true; a.freeze = false; a.step(1); a.freeze = true; }
    const held = G.holdingCreature === prey;
    let maxBody = 0;
    for (let i = 0; i < 90 && held; i++) {
      g.walk(i < 45 ? -1 : 0, 0, 1 / 60);
      // 描いた胴：キットの座標（骨の木は場面に入れない）の胴 B の位置 × 群れの倍率
      const herd = a.view.shrimpHerd, act = herd?.actors?.[L.shrimp.indexOf(s)];
      if (act) {
        const B = act.body.B, v = B.getWorldPosition(B.position.clone()).multiplyScalar(herd.worldPerM);
        const q = prey.gripPoint(), e = Math.hypot(v.x - q[0], v.y - q[1], v.z - q[2]);
        maxBody = Math.max(maxBody, e);
        ok.push(r3(e));
      }
    }
    out.shrimpHeld = { held, maxBody: r3(maxBody), pinchGap: r3(gp()), samples: ok.filter((_, i) => i % 15 === 0) };
  }
  a.hold = false;
  G.release();
  return out;
}
