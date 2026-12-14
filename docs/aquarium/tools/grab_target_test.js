// 挟む候補の選び方の検証（2026-12-14。docs/aquarium/claw-target/report.md）。開発用ページ ?dev&nosave で fetch + eval。window.__gt：
// カニを平らな砂に置き、鋏の向きの線（付け根 → 構えた鋏の先、水平）を基準に、貝殻・景色の小石・エビを並べて、
// 鋏が選ぶ物（GrabSystem.pick：押した瞬間に挟む物・案内の輪の物と同じ）と、実際に押して挟んだ物を調べる。
//   run(preset)  … 場面ごとの選んだ物（preset = 'pick-std' / 'pick-old'。開発用設定ボードの組み込みプリセット）
//   press(name)  … 場面 name に置いて右の鋏を 0.4 秒押し、挟んだ物（挟む処理・物理の時間を進める）
//   holdChase(side) … 空振りして押したまま、小石 → エビを鋏の先へ寄せる（小石は挟まず、エビは自動で挟むのが正しい）
(() => {
  const a = window.__aqua;
  const r3 = (v) => +(+v).toFixed(3);
  /** 置き場の周り 1 m の物・景色の小石を遠くへ退ける（場面に置いた物だけを比べる）。clear() で戻す */
  let moved = [];
  const clearAround = () => {
    const c = a.crab;
    for (const pr of [...a.props.props, ...a.decor.ghosts()]) {
      if (pr.held || pr.fixed || Math.hypot(pr.p[0] - c.x, pr.p[2] - c.z) > 1) continue;
      moved.push([pr, [...pr.p]]);
      pr.p[1] -= 50;
    }
  };
  const unclear = () => {
    for (const [pr, p] of moved) pr.p.splice(0, 3, ...p);
    moved = [];
  };
  const place = () => {
    a.setFocus(false);
    a.grab.release();
    a.grabL.release();
    a.hold = a.holdL = false;
    a.goto('spawn');
    a.crab.teleport(-4.6, 5.2);
    a.crab.heading = 0;
    a.freeze = false;
    a.step(90);
    a.freeze = true;
    clearAround();
  };
  const used = new Set();
  /** 消えていない景色の小石（小さい物）を順に */
  const pebble = () => {
    for (const [pr] of moved) if (pr.decor >= 0 && pr.kind === 'pebble' && pr.mass < 0.3 && !used.has(pr)) {
      used.add(pr);
      return pr;
    }
    const gh = new Set(a.decor.ghosts());
    for (let i = 0; i < a.decor.count; i++) {
      const it = a.decor.item(i);
      if (it && it.src === 0 && !it.active && !it.gone && gh.has(it.prop) && it.prop.mass < 0.3 && !used.has(it.prop)) {
        used.add(it.prop);
        return it.prop;
      }
    }
    return null;
  };
  const shell = () => moved.map((m) => m[0]).find((p) => p.kind === 'shell' && !p.held) ?? a.props.props.find((p) => p.kind === 'shell' && !p.held);
  /** 鋏の向きの線から：付け根から水平に L（割合）、横へ s（右が正）の砂の上（物の厚みの分だけ上）。claw = a.rig か a.rig.left */
  // （L は付け根から構えた鋏の先までの水平の長さに対する割合。左の小さな鋏でも同じ配置になる）
  const spot = (claw, L, s, h = 0) => {
    const sh = claw.shoulder, an = claw.anchor;
    const fx = an[0] - sh[0], fz = an[2] - sh[2], l = Math.hypot(fx, fz);
    const hx = fx / l, hz = fz / l;
    L *= l;
    const x = sh[0] + hx * L + hz * s, z = sh[2] + hz * L - hx * s;
    return [x, a.world.groundAt(x, z) + h, z];
  };
  const put = (pr, p) => {
    pr.p[0] = p[0];
    pr.p[1] = p[1] + pr.semi[1];
    pr.p[2] = p[2];
  };
  /** 場面：物を置き、戻す関数と名前の表を返す */
  const scenes = {
    // 小石の近くに別の物：貝殻を鋏の向きの線の上の少し先、小石を鋏の先の真下の横 5 cm（小石は貝殻より背が高く、構えた鋏の先からは小石の方が 4〜5 cm 近い）
    nearOther: (claw) => {
      const S = shell(), P = pebble();
      put(S, spot(claw, 0.95, 0));
      put(P, spot(claw, 0.9, 0.05));
      return { S, P };
    },
    // 同じ場面を左右反対（左の小石）
    nearOtherLeft: (claw) => {
      const S = shell(), P = pebble();
      put(S, spot(claw, 0.95, 0));
      put(P, spot(claw, 0.9, -0.05));
      return { S, P };
    },
    // 周りに小石が多い：貝殻を線の上の少し先、小石 6 個を鋏の先の真下の周り（横 5〜8 cm）
    cluttered: (claw) => {
      const S = shell(), o = { S };
      put(S, spot(claw, 0.95, 0));
      [[0.95, 0.05], [1.0, -0.06], [1.1, 0.08], [0.8, -0.05], [1.15, -0.08], [0.85, 0.08]].forEach(([L, sd], i) => {
        const P = pebble();
        put(P, spot(claw, L, sd));
        o['P' + i] = P;
      });
      return o;
    },
    // 小石を直接狙う：小石を線の上、貝殻を横 8 cm
    aimPebble: (claw) => {
      const S = shell(), P = pebble();
      put(P, spot(claw, 1.0, 0));
      put(S, spot(claw, 1.0, 0.1));
      return { S, P };
    },
    // 小石だけ（狙っていない横 6 cm）：ほかに物が無ければ小石を挟む
    pebbleAlone: (claw) => {
      const P = pebble();
      put(P, spot(claw, 0.9, 0.06));
      return { P };
    },
    // 重なり：貝殻を線の上、小石 2 個を貝殻の縁に重ねる（横 ±4 cm・少し上）
    overlap: (claw) => {
      const S = shell(), P = pebble(), Q = pebble();
      put(S, spot(claw, 1.0, 0));
      put(P, spot(claw, 0.92, 0.045, 0.02));
      put(Q, spot(claw, 1.12, -0.04, 0.02));
      return { S, P, Q };
    },
    // 重なり：小石を鋏の口（いまの鋏の先）の中、貝殻を線の上の少し先
    mouthPebble: (claw) => {
      const S = shell(), P = pebble();
      put(S, spot(claw, 1.2, 0));
      const m = claw.pinch;
      P.p[0] = m[0]; P.p[1] = m[1] - 0.01; P.p[2] = m[2];
      return { S, P };
    },
    // 生き物：エビを線の上、小石を周り（横 ±6 cm・手前）に
    shrimp: (claw) => {
      const E = a.life.shrimp[0], P = pebble(), Q = pebble();
      const e = spot(claw, 1.05, 0, 0.03);
      E.x = e[0]; E.y = e[1]; E.z = e[2];
      put(P, spot(claw, 0.8, 0.06));
      put(Q, spot(claw, 0.8, -0.06));
      return { E, P, Q };
    },
  };
  const nameOf = (pick, objs) => {
    if (!pick) return null;
    const t = pick.prop ?? pick.creature;
    for (const [k, v] of Object.entries(objs)) if (v === t || (k === 'E' && pick.creature === a.lifeGrabR) || (k === 'E' && pick.creature === a.lifeGrabL)) return k;
    return t.name;
  };
  /** 場面 name を左右どちらかの鋏で：選ぶ物（押した瞬間・閉じたまま寄った時） */
  const one = (name, side = 'R') => {
    place();
    const claw = side === 'R' ? a.rig : a.rig.left, G = side === 'R' ? a.grab : a.grabL;
    const keep = [];
    const objs = scenes[name](claw);
    for (const v of Object.values(objs)) keep.push([v, v.p ? [...v.p] : { x: v.x, y: v.y, z: v.z }]);
    const reach = a.dev ? a.dev.get('claw.grabReach') : 0.26;
    const press = G.pick(claw, claw.anchor, reach);
    const touch = G.pick(claw, claw.anchor, reach, true);
    for (const [v, k] of keep) if (v.p) v.p.splice(0, 3, ...k); else Object.assign(v, k);
    unclear();
    used.clear();
    return { press: nameOf(press, objs), touch: nameOf(touch, objs), d: press ? r3(press.d) : null };
  };
  const run = (preset = 'pick-std') => {
    if (a.dev && preset) a.dev.applyBuiltin(preset);
    const out = {};
    for (const n of Object.keys(scenes)) out[n] = one(n, 'R');
    out.nearOther_L = one('nearOtherLeft', 'L');
    out.cluttered_L = one('cluttered', 'L');
    out.aimPebble_L = one('aimPebble', 'L');
    a.freeze = false;
    return out;
  };
  /** 場面 name に置いて押し、挟んだ物（物理を進める。置いた物は戻さない：ページを読み直す）。keep = 押したままにする */
  const press = (name, side = 'R', keep = false) => {
    place();
    const claw = side === 'R' ? a.rig : a.rig.left, G = side === 'R' ? a.grab : a.grabL;
    const objs = scenes[name](claw);
    a.freeze = false;
    if (side === 'R') a.hold = true; else a.holdL = true;
    a.step(24);
    const t = G.state === 'holding' ? (G.target ?? G.creature) : null;
    let got = null;
    for (const [k, v] of Object.entries(objs)) if (v === t) got = k;
    if (!got && t) got = G.creature === a.lifeGrabR || G.creature === a.lifeGrabL ? 'E' : t.name;
    const res = { state: G.state, got };
    if (keep) return res;
    a.hold = a.holdL = false;
    a.step(10);
    used.clear();
    return res;
  };
  /**
   * 長押しの追いかけ（2026-12-14 第 2 版。CLAW_TUNE.holdLive）：何も無い所で押して空振りし、押したまま
   * ① 鋏の先へ小石を寄せる → ② 貝殻を寄せる（どちらも挟まないのが正しい）→ ③ エビを寄せる（自動で挟むのが正しい）。左右の鋏で同じ。
   * 返す値の pebble・shell = その時に挟んでいた物の種類（null = 何も挟んでいない）
   */
  const holdChase = (side = 'R') => {
    place();
    const claw = side === 'R' ? a.rig : a.rig.left, G = side === 'R' ? a.grab : a.grabL;
    a.freeze = false;
    if (side === 'R') a.hold = true; else a.holdL = true;
    a.step(20);
    const miss = G.state;
    const got = () => (G.state === 'holding' || G.state === 'closing' ? (G.target?.kind ?? G.creature?.name ?? '?') : null);
    const P = pebble();
    put(P, spot(claw, 1.0, 0));
    a.step(20);
    const pebbleGot = got();
    P.p[1] -= 50;
    const S = shell();
    const s0 = [...S.p];
    put(S, spot(claw, 1.0, 0));
    a.step(20);
    const shellGot = got();
    S.p.splice(0, 3, ...s0);
    const E = a.life.shrimp.find((s) => !s.eat) ?? a.life.shrimp[0];
    const e = spot(claw, 1.0, 0.02, 0.02);
    let creature = false;
    for (let i = 0; i < 40 && !creature; i++) {
      E.x = e[0]; E.y = e[1]; E.z = e[2];
      a.step(1);
      creature = G.state === 'holding' && !!G.creature;
    }
    const res = { miss, pebble: pebbleGot, shell: shellGot, creature };
    a.hold = a.holdL = false;
    a.step(10);
    unclear();
    used.clear();
    return res;
  };
  window.__gt = { run, one, press, holdChase, scenes };
})();
