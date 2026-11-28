// 生き物と景色の小石が隣り合っているときの、挟む物の選び方の検証（開発用ページ ?nosave で fetch + eval）。window.__prio：
// カニを平らな砂に置き、右の鋏の構え（rig.anchor）の前に、エビ 1 匹と景色の小石 1 個を並べて、鋏が選ぶ物（GrabSystem.pick。
// 押した瞬間に挟む物・案内の輪の物と同じ）を調べる。エビは動かないよう、調べる間はゲームの時間を進めない。
//   case(gap, shrimpD)  … 鋏の構えからエビまで shrimpD（m）、小石はエビより gap（m）だけ鋏に近い所（gap < 0 なら遠い）。選んだ物
//   all(presets)        … 組み込みのプリセットごと：鋏の構えから 14 cm のエビに対して、小石が 0.5〜10 cm 近い場合・エビだけ・
//                         腕の届かない所（30 cm）のエビ
// （エビは自分の住みかの外へ置くとすぐ戻るので、実際に押して挟む確かめは住みかのそばで人が行う）
(() => {
  const a = window.__aqua;
  const r3 = (v) => +(+v).toFixed(3);
  const place = () => {
    a.setFocus(false);
    a.goto('spawn');
    a.crab.teleport(-4.6, 5.2);
    a.crab.heading = 0;
    a.freeze = false;
    // （前の検証で離した物の「すぐ挟み直す」優先（1.2 秒）が残らないよう、1.5 秒待つ）
    a.step(90);
    a.freeze = true;
  };
  /** 消えていない景色の小石（間引かれていない）を 1 つ */
  const pebble = () => {
    for (let i = 0; i < a.decor.count; i++) {
      const it = a.decor.item(i);
      if (it && it.src === 0 && !it.active && !it.gone && [...a.decor.ghosts()].includes(it.prop) && it.prop.mass < 0.5) return it.prop;
    }
    return null;
  };
  const kase = (gap, shrimpD = 0.2) => {
    place();
    const c = a.crab, A = a.rig.anchor;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    const g = a.world.groundAt(A[0] + fx * shrimpD, A[2] + fz * shrimpD);
    const S = a.life.shrimp[0];
    const keep = { x: S.x, y: S.y, z: S.z };
    S.x = A[0] + fx * shrimpD;
    S.z = A[2] + fz * shrimpD;
    // （高さは鋏の構えの少し下：狙いの補助で腕を下げたときと同じ。点数の比べ方だけを見る）
    S.y = A[1] - 0.06;
    void g;
    const P = pebble();
    const keepP = [...P.p];
    // 小石：エビより gap だけ近い所・少し横
    const pd = shrimpD - gap;
    P.p[0] = A[0] + fx * pd - fz * 0.03;
    P.p[2] = A[2] + fz * pd + fx * 0.03;
    P.p[1] = A[1] - 0.06;
    const pick = a.grab.pick(a.rig, A, a.dev ? a.dev.get('claw.grabReach') : 0.26);
    const chosen = !pick ? null : pick.prop ? (pick.prop === P ? 'pebble' : pick.prop.name) : pick.creature === a.lifeGrabR ? 'shrimp' : pick.creature.name;
    // 戻す
    P.p[0] = keepP[0]; P.p[1] = keepP[1]; P.p[2] = keepP[2];
    Object.assign(S, keep);
    return { gap, shrimpD, chosen, d: pick ? r3(pick.d) : null };
  };
  const all = (names = ['legacy', 'snappy']) => {
    const out = {};
    for (const n of names) {
      if (a.dev) a.dev.applyBuiltin(n);
      out[n] = {
        cases: [0.005, 0.015, 0.025, 0.04, 0.07, 0.1].map((g) => kase(g, 0.14)),
        // エビだけ（小石は遠く）：届く所なら挟む・腕の届かない所なら選ばない（遠くから瞬間的に捕まえない）
        shrimpAlone: kase(-0.5, 0.14),
        farShrimp: kase(-0.5, 0.3),
      };
    }
    a.freeze = false;
    return out;
  };
  window.__prio = { case: kase, all };
})();
