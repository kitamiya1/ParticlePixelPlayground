// 実機レビュー（2026-12-14）の把持の見た目・接触の検証。開発用ページ（aquarium.html?dev&nosave）で
//   await (await import('/docs/aquarium/tools/grip_review_test.js')).gripReview()
// を実行する（grab_helpers.js を読み込む）。終わったらページを読み直す。
// - climb_*：石を挟んで岩の柱へ向かって歩く。持ち上がる石は持ったまま登り、持ち上がらない石は腕が届く所まで登って止まる（2026-12-14 第 2 版。
//   重さだけで一律に張り付かせない）。描いた鋏の先とつかみ点の離れ・登った高さ（rise）・体とつかみ点の離れ（reach）・体の高さの
//   1 フレームの加速の最大（jerk。振動）
// - rockPress：岩の柱の面を挟んで押し込む。カニの体の岩へのめり込み（負 = めり込み。minClearPerR は体の半径に対する割合）。
//   置き場は岩の柱の手前の面を探し、鋏の先の実際の位置で合わせる（2026-12-14 第 3 版。以前の固定の座標は柱の位置が変わって届かなかった）
// - dragIk：重い石を引きずって前後左右へ歩く。鋏の IK の折り（fold）の 1 フレームの跳びの最大
// - shrimpHeld：エビを挟んで持ち上げる。つかみ点と描いたエビの胴（キットの B）の離れ（maxBody）、描いた鋏の先と胴の表面の離れ（maxPinchToBody。
//   samples はこの値）。描画を止める（view.render を空にする）と群れの姿勢が更新されず古い位置を測るので、止めずに実行する。鋏の先をエビへ寄せて押す（以前の固定の 0.55 は今の腕では届かなかった）
// setup が false の項目は場面を作れていない（検証できていない）。drop は挟むを押したまま離れたフレームの数（0 が正しい）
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

  // 2. 岩の柱を挟んで押し込む。置き場は岩の柱（field body 'rock:pillar'）の手前の面を探して決める（固定の座標・距離を使わない）
  g.reset();
  {
    const pil = g.byId('rock:pillar'), H = Math.PI, gr = (x, z) => w.groundAt(x, z);
    let face = null, held = null, pen = Infinity, drop = 0, near = null;
    if (pil) {
      const z0 = pil.p[2] + pil.semi[2] + 2 + c.radius;
      face = g.faceAt([pil.p[0], gr(pil.p[0], z0) + c.radius, z0], H);
      // 鋏の先の実際の高さで面を探し直す（体の高さ・構えは種と個体で違う）
      if (face) { g.toward(face, H, { back: 0.04 }); face = g.faceAt([a.rig.anchor[0], a.rig.anchor[1], a.rig.anchor[2] + 0.5], H) ?? face; near = g.toward(face, H, { back: 0.04 }); }
    }
    if (face) {
      g.hold(true, 40);
      held = G.holding?.id ?? G.holdingCreature?.name ?? null;
      const fieldPen = () => Math.min(P.fieldDist(c.x, c.y + c.radius, c.z, undefined, true), w.contactSolid(c.x, c.y + c.radius, c.z)) - c.radius;
      for (const d of [[0, -1], [0, -1], [1, -1], [-1, -1], [0, -1]]) {
        for (let i = 0; i < 30; i++) {
          g.walk(d[0], d[1], 1 / 60);
          if (G.held) pen = Math.min(pen, fieldPen());
          else if (held) drop++;
        }
      }
    }
    // setup：置き場が作れたか（false なら検証できていない。合格と見なさない）。drop：挟むを押したまま離れたフレーム
    out.rockPress = { setup: !!face && (held === 'rock:pillar' || held === '岩'), held, anchorGap: near, minClear: r3(pen), minClearPerR: r3(pen / c.radius), drop };
  }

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

  // 4. エビを挟んで持ち上げる：つかみ点と描いた胴の離れ。鋏の先をエビのつかみ点へ寄せて押す（固定の距離で離して置かない）
  g.reset();
  const L = a.life, prey = a.lifeGrabR, herd = a.view.shrimpHerd;
  const s = L.shrimp.find((q) => !q.eat && !L.caught.has(q) && Math.abs(w.groundAt(q.x, q.z) - q.y) < 0.5);
  if (s) {
    const near = g.toward(() => [s.x, s.y, s.z], Math.PI / 2, { frames: 2 });
    // エビの胴の半径（挟む判定と同じ値）：胴の横 0.3 の点から、つかみ点までの距離 − 表面までの距離
    const from = [s.x + 0.3, s.y, s.z], n0 = prey.nearest(from);
    const bodyR = n0 ? Math.hypot(from[0] - n0.p[0], from[1] - n0.p[1], from[2] - n0.p[2]) - n0.d : null;
    let tries = 0;
    for (; tries < 40 && G.holdingCreature !== prey; tries++) { a.hold = true; a.freeze = false; a.step(1); a.freeze = true; }
    const held = G.holdingCreature === prey, ok = [];
    let maxBody = 0, drop = 0, maxPinch = 0;
    for (let i = 0; i < 90 && held; i++) {
      g.walk(i < 45 ? -1 : 0, 0, 1 / 60);
      if (G.holdingCreature !== prey) { drop++; continue; }
      // 描いた胴：キットの座標（骨の木は場面に入れない）の胴 B の位置 × 群れの倍率
      const act = herd?.actors?.[L.shrimp.indexOf(s)];
      if (act) {
        const B = act.body.B, v = B.getWorldPosition(B.position.clone()).multiplyScalar(herd.worldPerM);
        const q = prey.gripPoint(), e = Math.hypot(v.x - q[0], v.y - q[1], v.z - q[2]);
        maxBody = Math.max(maxBody, e);
        // 描いた鋏の先（rig.pinch）と描いた胴の表面の離れ：胴は挟まれるとつかみ点へ置かれるので、上の maxBody だけでは
        // 鋏と胴のずれを見逃す（2026-12-14 第 3 版で追加）
        const pn = a.rig.pinch, ep = Math.hypot(v.x - pn[0], v.y - pn[1], v.z - pn[2]) - (bodyR ?? 0);
        maxPinch = Math.max(maxPinch, ep);
        ok.push(r3(ep));
      }
    }
    out.shrimpHeld = { setup: held && ok.length > 0 && bodyR !== null, held, anchorGap: near, frames: tries, bodyR: r3(bodyR), maxBody: r3(maxBody), maxPinchToBody: r3(maxPinch), pinchGap: r3(gp()), drop, samples: ok.filter((_, i) => i % 15 === 0) };
  } else out.shrimpHeld = { setup: false, held: false, why: '水底にいるエビがいない' };
  a.hold = false;
  G.release();
  return out;
}
