// カニの動きと把持の回帰検査（2026-12-14）。docs/aquarium/test-quality/report.md
// 開発サーバーの aquarium.html?trial=lab&nosave（リアルサワガニ）または &play=種ID（操作比較の追加8種）で
//   await (await import('/docs/aquarium/tools/crab_regress_test.js')).crabRegress()
// を実行する。保存はしない（保存なしの検証場専用）。終わったら再読み込みする。
//
// 以前の検査との違い：
// - 描いた脚の節（可動モデルは articulation の節端、従来の骨格は長節・下の節・指節の先）を毎フレーム測る。
//   接地の目標（CrabFeet）ではなく、見えている形の振動・飛び・関節の急変・節の伸びを見る。
// - 距離はすべてカニの体の半径 R（crab.radius）、鋏は腕の長さ（armReach）に対する割合。検証場の置き場は名前の付いた岩・
//   坂の形から体格に合わせて決め、固定の座標・固定の距離に依存しない。体より低い壁など、体格に合わない場面は
//   不合格でも合格でもなく skip（理由つき）にする。
// - 各項目に合格の基準（LIMIT）を持ち、外れた項目を fails に挙げる。基準は描いた形が目で見て崩れる大きさ
//   （下の LIMIT の注）で決め、通すために緩めない。
//
// 戻り値：{ species, R, gait, scenes: { 名前: { 測った値…, fails: [...], worst（最悪のフレーム）, skip? } }, fails: [新しい・悪化], known: [既知のまま],
//          fixed: [既知だったが合格], failValues: { 場面.項目: 値 }（KNOWN へ写せる形）, ms }
// o.scenes：実行する場面の名前の配列（既定はすべて）。o.gait：歩き方を変えて測る（'cycle' / 'lead' / 'hybrid'。既定は今の設定）
export const LIMIT = {
  // 静止（入力なし）での足先の 1 フレームの移動の最大（R に対する割合）。0.02R はリアルサワガニで約 0.2 mm、標準の
  // 冒険カメラで 1 画素より小さい。これを超えて往復すると脚が震えて見える
  restTip: 0.02,
  // 静止（入力なし）での足先・関節の振動（逆向きへの反転が 2 フレーム以内に続く）の回数（90 フレームあたり）
  restOsc: 2,
  // 動作中の関節の角度の 1 フレームの変化の最大（度）。歩行の振り出しは 1 フレーム 10° 前後。これを超えると関節が折れて跳ねて見える
  jointStep: 30,
  // 動作中の関節の振動（4° より大きい角度の変化の向きが、前の反転から 2 フレーム以内にまた逆になる）の回数（100 フレームあたり）。
  // 脚のがたつき。歩行周期の折り返しは数フレームおきなので数えない
  jointOsc: 4,
  // 足先の飛び：足先の 1 フレームの移動から、体の 1 フレームの移動の 5 倍（振り出しの速さの上限。立脚が半分の歩き方では
  // 振り出す足は体の約 3 倍の速さ）を引いた残り（R に対する割合）。これを超えると足先が瞬間移動して見える
  tipJump: 0.25,
  // 面に触れて見える足先（面から +0.03R〜−0.2R）が 2 フレーム続けて触れている間の 1 フレームの移動の最大（R に対する割合）。
  // 接地した足が地面の上を滑って見える（描いた形で測る。CrabFeet の接地の状態は使わない）
  plantSlip: 0.06,
  // 描いた節の長さの変化（節ごとの静止時との比）。骨が伸び縮みして見える
  segStretch: 0.02,
  // 足先の固体へのめり込み（R に対する割合。負）
  tipPen: -0.15,
  // 体（rig.root）の 1 フレームの回転の最大（度）と、位置の 1 フレームの加速（R に対する割合）。カクつき
  bodyRot: 8,
  bodyAcc: 0.06,
  // 移動不能：入力どおりの向きへ進んだ距離が、目標の速さ（種の方向別の速さを含む）× 時間のこの割合より小さい
  progress: 0.2,
  // 把持：描いた鋏の先と挟んだ物の表面の離れ（腕の長さに対する割合）、挟むを押している間に離れたフレーム
  gripGap: 0.15,
  gripDrop: 0,
  // 把持：挟んだまま止まっている物の 1 フレームの移動の最大（R に対する割合）。物が震えて見える
  heldJitter: 0.02,
};

// 既知の不具合：main（2026-12-14、36cf1c6）で測った値。種:歩き方 → 場面.項目 → 値。原因と再現方法は open-issues.md の
// 「カニの動きの回帰検査（2026-12-14）」。直したら値を消す（fixed に出る）。悪化（1.25 倍を超える）は fails になる
export const KNOWN = {
  // リアルサワガニ・既定の歩き方（ハイブリッド：平地は従来の足運び、段差・壁は接地 IK）
  'real-sawagani:hybrid': {
    'walk.slipMax': 0.174, 'run.slipMax': 0.242, 'slopeDown.slipMax': 0.224, 'slopeUp.slipMax': 0.184, // K1 足先の滑り
    'step.jointMax': 58.305, 'step.jointOsc': 17, 'step.tipMax': 1.361, 'step.slipMax': 0.814, 'step.pen': -0.738, 'step.bodyAcc': 0.229, // K2 段差
    'wallClimb.jointMax': 59.36, 'wallClimb.jointOsc': 16, 'wallClimb.tipMax': 2.559, 'wallClimb.slipMax': 1.922, 'wallClimb.pen': -1.164, // K3 壁の登り始め
    'wallClimb.bodyRot': 8.954, 'wallClimb.bodyAcc': 0.137, 'wallRest.tipMax': 0.091,
  },
  // リアルサワガニ・従来の歩き方（cycle）
  'real-sawagani:cycle': {
    'walk.slipMax': 0.174, 'run.slipMax': 0.249, 'slopeDown.slipMax': 0.189, 'slopeUp.slipMax': 0.193, // K1
    'step.jointMax': 57.144, 'step.tipMax': 2.204, 'step.slipMax': 0.486, 'step.pen': -0.651, 'step.bodyRot': 8.251, 'step.bodyAcc': 0.075, // K2
    'wallClimb.jointMax': 84.061, 'wallClimb.jointOsc': 58, 'wallClimb.tipMax': 1.828, 'wallClimb.slipMax': 0.336, 'wallClimb.pen': -0.948, // K4 従来の壁登り
    'wallClimb.bodyRot': 14.855, 'wallClimb.bodyAcc': 0.192, 'wallRest.tipMax': 0.281,
  },
  // ミナミコメツキガニ（甲幅 10 mm。前歩き）
  'soldier:hybrid': {
    'run.slipMax': 0.656, 'turn.tipMax': 0.536, // K5 小型種の走行・旋回の足先
    'step.tipMax': 0.533, 'step.slipMax': 0.533, 'step.pen': -0.824, 'step.bodyAcc': 0.107, // K2
    'wallClimb.tipMax': 0.261, 'wallClimb.slipMax': 0.311, 'wallClimb.bodyAcc': 0.06, // K3
  },
  // タスマニアキングクラブ（甲幅 200 mm。検証壁は体より低いので wall は skip）
  'giant:hybrid': {
    'turn.tipMax': 0.276, 'step.tipMax': 0.378, 'step.slipMax': 0.262, 'step.pen': -0.579, // K2・K5
    'grip_lab-light_R.anchorAbove': 1.008, 'grip_lab-light_L.anchorAbove': 0.894, // K6 大型種の鋏が床の物に届かない
    'grip_lab-heavy_R.anchorAbove': 0.946, 'grip_lab-heavy_L.anchorAbove': 0.891,
  },
};

const r3 = (v) => (Number.isFinite(v) ? +(+v).toFixed(3) : v);

export async function crabRegress(a = window.__aqua, o = {}) {
  const { world: w, crab: c, rig, input: inp, view: v } = a;
  if (!w.stand.lab || !a.save.saver.suspended) throw Error('保存なしの検証場（?trial=lab&nosave）専用');
  const t0 = performance.now();
  const art = rig.articulation, R = c.radius;
  const legs = rig.shape.legs;
  const species = new URLSearchParams(location.search).get('play') ?? 'real-sawagani';
  const keep = { leg: art?.leg, freeze: a.freeze, yaw: a.moveYaw, move: inp.touchMove, run: inp.touchRun, gait: rig.gait, hold: a.hold, holdL: a.holdL };
  const forward = !!c.shape.travel?.forward;
  // 入力どおりの向き（前歩き種は前、横歩き種は横）へ歩く・走る目標の速さ（checkPlayable と同じ。種ごとの方向別の速さを含む）
  const speedOf = (run) => (c.shape.travel ? c.shape.travel.speed(forward ? 0 : 1, forward ? 1 : 0, run, false) : 1) * (run ? c.runSpeed : c.walkSpeed);
  // ワールドの水平の向き (wx, wz) を、moveYaw = π のときのスティックへ（grab_helpers の axisFor と同じ式）
  const axis = (wx, wz) => { const l = Math.hypot(wx, wz) || 1; return { x: -wx / l, y: wz / l }; };
  const step = (n = 1) => { for (let i = 0; i < n; i++) a.step(1); };
  const M = new rig.root.constructor();
  // ---------- 描いた脚の節（ワールド） ----------
  const ends = [];
  if (art) {
    art.leg = function (side, row, target, joints, avoidance) {
      const pts = joints ?? Array.from({ length: 7 }, () => target.clone());
      keep.leg.call(this, side, row, target, pts, avoidance);
      const k = (side === 1 ? 0 : 4) + row;
      ends[k] = rig.feet.missing[k] ? null : pts.slice(0, 1 + (art.legSegments ?? 4)).map((p) => p.clone().applyMatrix4(rig.root));
    };
  }
  const legBone = (side, i, lower) => 7 + (side === 1 ? 0 : 8) + i * 2 + (lower ? 1 : 0);
  const apply = (m, x, y, z) => { const e = m.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
  const joints = () => {
    if (art) return ends.map((p) => p && p.map((q) => [q.x, q.y, q.z]));
    // 従来の骨格（CrabRig の脚の回避の検査と同じ節）：長節の付け根・膝・下の節の折れ・指節の先
    const out = [];
    for (const side of [1, -1]) for (let row = 0; row < 4; row++) {
      const k = (side === 1 ? 0 : 4) + row, L = legs[row];
      if (rig.feet.missing[k] || !L) { out[k] = null; continue; }
      const up = M.multiplyMatrices(rig.root, rig.bones[legBone(side, row, false)]);
      const p0 = apply(up, 0, 0, 0);
      const lo = M.multiplyMatrices(rig.root, rig.bones[legBone(side, row, true)]);
      const u = L.a + L.b * Math.cos(L.bend), vv = -L.b * Math.sin(L.bend);
      out[k] = [p0, apply(lo, 0, 0, 0), apply(lo, side * L.a, 0, 0), apply(lo, side * u, vv, 0)];
    }
    return out;
  };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const ang = (a0, a1, a2) => {
    const u = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], b = [a2[0] - a1[0], a2[1] - a1[1], a2[2] - a1[2]];
    const lu = Math.hypot(...u), lb = Math.hypot(...b);
    if (lu * lb < 1e-9) return null; // 長さ 0 の予約区間（サワガニ左後脚の基節など）
    return (Math.acos(Math.max(-1, Math.min(1, (u[0] * b[0] + u[1] * b[1] + u[2] * b[2]) / (lu * lb)))) * 180) / Math.PI;
  };
  const rotDeg = (A, B) => {
    let tr = 0;
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) tr += A[i * 4 + k] * B[i * 4 + k];
    return (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI;
  };
  let restLen = null;
  // ---------- 1 場面の記録 ----------
  // frames：進めるフレーム、drive(i)：毎フレームの入力。返り値は R に対する割合と度
  const measure = (frames, drive = () => {}) => {
    const m = { frames, tipMax: 0, tipOsc: 0, jointMax: 0, jointOsc: 0, slipMax: 0, slipMean: 0, stretch: 0, pen: 0, bodyRot: 0, bodyAcc: 0, nonFinite: 0, air: 0, steps: 0, climb: 0, path: 0 };
    // 最悪のフレーム（再現用）：足先の飛び・関節の変化・体の回転・めり込み・接地中の滑り・体のカクつき
    const worst = { tip: null, joint: null, body: null, pen: null, slip: null, acc: null };
    let prev = null, prevD = [], prevA = [], prevDA = [], revA = [], revT = [], prevRoot = rig.root.elements.slice(), p1 = null, p2 = null, on = [];
    let slipSum = 0, slipN = 0;
    const st0 = rig.feet.stats.steps;
    const x0 = c.x, z0 = c.z;
    const snap = (i, k, val) => ({ frame: i, leg: k, val: r3(val), at: [r3(c.x), r3(c.y), r3(c.z)], state: c.state, climbing: c.climbing, footW: r3(rig.footW ?? -1) });
    for (let i = 0; i < frames; i++) {
      drive(i);
      const bx = c.x, by = c.y, bz = c.z;
      step(1);
      // 体の 1 フレームの移動（足先の振り出しの速さの基準）
      const bodyStep = Math.hypot(c.x - bx, c.y - by, c.z - bz) / R;
      m.path += Math.hypot(c.x - bx, c.z - bz);
      if (!(c.grounded || c.climbing)) m.air++;
      if (c.climbing) m.climb++;
      const J = joints();
      J.forEach((pts, k) => {
        if (!pts) return;
        if (pts.some((p) => !p.every(Number.isFinite))) { m.nonFinite++; return; }
        const tip = pts[pts.length - 1];
        const d = w.contactSolid(tip[0], tip[1], tip[2]);
        if (d / R < m.pen) { m.pen = d / R; worst.pen = snap(i, k, d / R); }
        // 節の長さ（静止時の長さとの比）
        if (restLen?.[k]) for (let l = 1; l < pts.length; l++) {
          const L0 = restLen[k][l - 1];
          if (L0 > 1e-4) m.stretch = Math.max(m.stretch, Math.abs(dist(pts[l], pts[l - 1]) / L0 - 1));
        }
        // 関節の角度：1 フレームの変化の最大と、振動（4° より大きい変化の向きが 2 フレーム以内にまた逆になる）。
        // 歩行周期の折り返し（数フレームおき）は数えない
        const A = [];
        for (let l = 1; l < pts.length - 1; l++) A.push(ang(pts[l - 1], pts[l], pts[l + 1]));
        if (prevA[k]) A.forEach((x, l) => {
          const y = prevA[k][l];
          if (x === null || y === null || y === undefined) return;
          const dx = x - y;
          if (Math.abs(dx) > m.jointMax) { m.jointMax = Math.abs(dx); worst.joint = snap(i, k, dx); }
          const pd = prevDA[k]?.[l];
          if (pd !== undefined && Math.abs(dx) > 4 && Math.abs(pd) > 4 && dx * pd < 0) {
            const last = (revA[k] ??= [])[l];
            if (last !== undefined && i - last <= 2) m.jointOsc++;
            revA[k][l] = i;
          }
          (prevDA[k] ??= [])[l] = dx;
        });
        prevA[k] = A;
        // 足先：飛び（振り出しの速さを超える 1 フレームの移動）・振動・面に触れている間の滑り
        const touch = d < 0.03 * R && d > -0.2 * R;
        if (prev?.[k]) {
          const q = prev[k][prev[k].length - 1];
          const dp = [tip[0] - q[0], tip[1] - q[1], tip[2] - q[2]], mv = Math.hypot(...dp) / R;
          const jump = mv - 5 * bodyStep;
          if (jump > m.tipMax) { m.tipMax = jump; worst.tip = snap(i, k, mv); }
          const pd = prevD[k];
          if (pd && mv > 0.004 && Math.hypot(...pd) / R > 0.004 && dp[0] * pd[0] + dp[1] * pd[1] + dp[2] * pd[2] < 0) {
            if (revT[k] !== undefined && i - revT[k] <= 2) m.tipOsc++;
            revT[k] = i;
          }
          prevD[k] = dp;
          if (touch && on[k]) { if (mv > m.slipMax) { m.slipMax = mv; worst.slip = snap(i, k, mv); } slipSum += mv; slipN++; }
        }
        on[k] = touch;
      });
      prev = J;
      const e = rig.root.elements;
      const rot = rotDeg(e, prevRoot);
      if (rot > m.bodyRot) { m.bodyRot = rot; worst.body = snap(i, -1, rot); }
      prevRoot = e.slice();
      const p = [e[12], e[13], e[14]];
      if (p1 && p2 && (c.grounded || c.climbing)) {
        const acc = dist([p[0] - p1[0], p[1] - p1[1], p[2] - p1[2]], [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]]) / R;
        if (acc > m.bodyAcc) { m.bodyAcc = acc; worst.acc = snap(i, -1, acc); }
      }
      p2 = p1; p1 = p;
    }
    m.slipMean = slipN ? slipSum / slipN : 0;
    m.steps = rig.feet.stats.steps - st0;
    m.moved = Math.hypot(c.x - x0, c.z - z0) / R;
    m.path /= R;
    for (const k of Object.keys(m)) m[k] = r3(m[k]);
    m.worst = worst;
    return m;
  };
  const place = (x, z, heading, settle = 80) => {
    inp.touchMove = { x: 0, y: 0 }; inp.touchRun = false; a.hold = false; a.holdL = false;
    c.teleport(x, z, w.groundAt(x, z) + 0.02);
    c.heading = heading;
    rig.feet.reset?.();
    step(settle);
  };
  // 体の向き：前歩き種は進む向きを前、横歩き種は進む向きを側面（右）へ
  const headingFor = (wx, wz) => (forward ? Math.atan2(wx, wz) : Math.atan2(wx, wz) - Math.PI / 2);
  const out = { species, R: r3(R), armReach: r3(a.grab.armReach), gait: o.gait ?? rig.gait, articulated: !!art, scenes: {}, fails: [] };
  // 規則 [合格か, 理由, 項目名]。外れた項目が既知（KNOWN）で、値が基準の 1.25 倍以内なら known、超えれば fails（悪化）。
  // 既知の項目が合格になったら fixed に出す（KNOWN から外す）
  const known = KNOWN[`${species}:${out.gait}`] ?? {};
  out.known = []; out.fixed = []; out.failValues = {};
  const judge = (name, m, rules) => {
    m.fails = [];
    for (const [ok, why, key] of rules) {
      const id = `${name}.${key}`, base = known[id], val = m[key];
      if (ok) { if (base !== undefined) out.fixed.push(id); continue; }
      if (base !== undefined && Number.isFinite(val) && Math.abs(val) <= Math.abs(base) * 1.25) { out.known.push(`${name}：${why}（既知 ${base}）`); continue; }
      m.fails.push(base !== undefined ? `${why}（既知 ${base} から悪化）` : why);
      if (key && Number.isFinite(val)) out.failValues[id] = val;
    }
    out.scenes[name] = m;
    for (const f of m.fails) out.fails.push(name + '：' + f);
  };
  const skip = (name, why) => { out.scenes[name] = { skip: why }; };
  const want = (n) => !o.scenes || o.scenes.includes(n);
  // ---------- 検証場の形（名前の付いた岩・坂）から置き場を決める ----------
  const rock = (name) => {
    const r = w.rocks.find((q) => q.name === name);
    return r && { min: r.box.min.map((n) => n + 0.3), max: r.box.max.map((n) => n - 0.3), r };
  };
  // 平らで開けた所：出現地点のまわりで、半径 2.5R（脚を広げた範囲より少し外）の高さの差が 0.05R 未満・壁や物が無い所
  const flatSpot = () => {
    const s = w.spawn, cand = [];
    const span = Math.max(6, 6 * R), d = Math.max(0.5, R / 4);
    for (let dz = -span; dz <= span; dz += d) for (let dx = -span; dx <= span; dx += d) cand.push([s.x + dx, s.z + dz]);
    cand.sort((p, q) => Math.hypot(p[0] - s.x, p[1] - s.z) - Math.hypot(q[0] - s.x, q[1] - s.z));
    for (const [x, z] of cand) {
      const h = w.groundAt(x, z);
      let ok = true;
      // 地面の上 R の高さで、いちばん近い固体が真下の地面（距離 R）であること（壁・岩・物が近くに無い）
      for (const rr of [0, 1.5 * R, 2.5 * R]) for (let k = 0; k < 8 && ok; k++) {
        const an = (k * Math.PI) / 4, px = x + Math.cos(an) * rr, pz = z + Math.sin(an) * rr;
        if (Math.abs(w.groundAt(px, pz) - h) > 0.05 * R) ok = false;
        else if (w.contactSolid(px, h + R, pz) < 0.95 * R || (a.props.fieldDist(px, h + R, pz) ?? Infinity) < R) ok = false;
      }
      if (ok) return [x, z];
    }
    return null;
  };
  try {
    a.freeze = false;
    a.moveYaw = Math.PI;
    if (o.gait) rig.gait = o.gait;
    const flat = flatSpot();
    if (!flat) throw Error('平らな所が見つからない');
    place(flat[0], flat[1], headingFor(1, 0));
    restLen = joints().map((pts) => pts && pts.slice(1).map((p, l) => dist(p, pts[l])));
    // 1. 平地で静止：脚の震え・踏み替えの空回り
    if (want('rest')) {
      const m = measure(90);
      judge('rest', m, [
        [m.tipMax < LIMIT.restTip, `静止中の足先の動き ${m.tipMax}R ≥ ${LIMIT.restTip}R`, 'tipMax'],
        [m.tipOsc <= LIMIT.restOsc, `静止中の足先の振動 ${m.tipOsc} 回`, 'tipOsc'],
        [m.jointOsc <= LIMIT.restOsc, `静止中の関節の振動 ${m.jointOsc} 回`, 'jointOsc'],
        [m.steps === 0, `静止中の踏み替え ${m.steps} 回`, 'steps'],
        [m.nonFinite === 0, '非有限の節', 'nonFinite'],
      ]);
    }
    // 2. 平地を歩く → 止まる：関節の急変・がたつき・足先の飛び・滑り・節の伸び・体のカクつき・進めない
    const moving = (name, frames, dir, run, extra = []) => {
      const ex = c.x, ez = c.z;
      const m = measure(frames, () => { inp.touchMove = axis(dir[0], dir[1]); inp.touchRun = run; });
      inp.touchMove = { x: 0, y: 0 }; inp.touchRun = false;
      const along = ((c.x - ex) * dir[0] + (c.z - ez) * dir[1]) / Math.hypot(dir[0], dir[1]);
      m.progress = r3(along / ((speedOf(run) * frames) / 60));
      judge(name, m, [
        [m.jointMax < LIMIT.jointStep, `関節の 1 フレームの変化 ${m.jointMax}° ≥ ${LIMIT.jointStep}°`, 'jointMax'],
        [m.jointOsc <= (LIMIT.jointOsc * frames) / 100, `関節の振動 ${m.jointOsc} 回 / ${frames} フレーム`, 'jointOsc'],
        [m.tipMax < LIMIT.tipJump, `足先の飛び（振り出しの速さを超えた分）${m.tipMax}R`, 'tipMax'],
        [m.slipMax < LIMIT.plantSlip, `面に触れている足先の滑り ${m.slipMax}R（平均 ${m.slipMean}R）`, 'slipMax'],
        [m.stretch < LIMIT.segStretch, `節の伸び縮み ${m.stretch}`, 'stretch'],
        [m.pen > LIMIT.tipPen, `足先のめり込み ${m.pen}R`, 'pen'],
        [m.bodyRot < LIMIT.bodyRot, `体の 1 フレームの回転 ${m.bodyRot}°`, 'bodyRot'],
        [m.bodyAcc < LIMIT.bodyAcc, `体のカクつき ${m.bodyAcc}R`, 'bodyAcc'],
        [m.nonFinite === 0, '非有限の節', 'nonFinite'],
        ...extra.map((f) => f(m)),
      ]);
      return m;
    };
    const stopped = (name) => {
      const m = measure(60);
      const late = measure(60);
      // 止めた直後の 1 秒は脚をそろえる動きがあるので、後半の 1 秒で震えを見る
      m.lateTip = late.tipMax; m.lateOsc = late.tipOsc + late.jointOsc; m.lateSteps = late.steps;
      judge(name, m, [
        [late.tipMax < LIMIT.restTip, `止めて 1 秒後の足先の動き ${late.tipMax}R`, 'lateTip'],
        [late.tipOsc + late.jointOsc <= LIMIT.restOsc, `止めて 1 秒後の振動 ${late.tipOsc + late.jointOsc} 回`, 'lateOsc'],
        [m.jointMax < LIMIT.jointStep, `止める時の関節の変化 ${m.jointMax}°`, 'jointMax'],
      ]);
    };
    const ok = (min) => (m) => [m.progress >= min, `進めない（歩く速さの ${m.progress} 倍）`, 'progress'];
    if (want('walk')) {
      place(flat[0], flat[1], headingFor(1, 0));
      moving('walk', 120, [1, 0], false, [ok(LIMIT.progress)]);
      stopped('walkStop');
      place(flat[0], flat[1], headingFor(1, 0));
      moving('run', 90, [1, 0], true, [ok(LIMIT.progress)]);
    }
    // 3. 向きを変えながら歩く（入力の向きを 1 秒に 2.5 rad 回す）
    if (want('turn')) {
      place(flat[0], flat[1], headingFor(1, 0));
      const m = measure(120, (i) => { const t = (i / 60) * 2.5; inp.touchMove = axis(Math.cos(t), Math.sin(t)); });
      inp.touchMove = { x: 0, y: 0 };
      // 回る入力では円を描くので、始めと終わりの距離ではなく道のりで見る
      m.progress = r3((m.path * R) / ((speedOf(false) * 120) / 60));
      judge('turn', m, [
        [m.jointMax < LIMIT.jointStep, `関節の 1 フレームの変化 ${m.jointMax}°`, 'jointMax'],
        [m.jointOsc <= (LIMIT.jointOsc * 120) / 100, `関節の振動 ${m.jointOsc} 回`, 'jointOsc'],
        [m.tipMax < LIMIT.tipJump, `足先の飛び（振り出しの速さを超えた分）${m.tipMax}R`, 'tipMax'],
        [m.bodyRot < LIMIT.bodyRot, `体の 1 フレームの回転 ${m.bodyRot}°`, 'bodyRot'],
        [m.progress >= LIMIT.progress, `向きを変えながら進めない（道のりが歩く速さの ${m.progress} 倍）`, 'progress'],
      ]);
    }
    // 4. 坂：検証場の坂（地面の高さの勾配が最大の所）を下り・上る
    if (want('slope')) {
      let best = null;
      for (let x = w.bounds.minX + 2; x < w.bounds.maxX - 2; x += 0.25) {
        const g = (w.groundAt(x + 0.25, 0) - w.groundAt(x - 0.25, 0)) / 0.5;
        if (!best || Math.abs(g) > Math.abs(best.g)) best = { x, g };
      }
      if (!best || Math.abs(best.g) < 0.15) skip('slope', '坂が無い');
      else {
        // 坂の中ほどから上と下へ、最大 8R（水槽の縁から 2.5R より内側）
        const up = Math.sign(best.g), lim = (x) => Math.min(w.bounds.maxX - 2.5 * R, Math.max(w.bounds.minX + 2.5 * R, x));
        out.slopeGrade = r3(best.g);
        place(lim(best.x + up * 8 * R), 0, headingFor(-up, 0));
        moving('slopeDown', 100, [-up, 0], false, [ok(LIMIT.progress)]);
        place(lim(best.x - up * 8 * R), 0, headingFor(up, 0));
        moving('slopeUp', 100, [up, 0], false, [ok(LIMIT.progress)]);
      }
    }
    // 5. 段差：段差岩へ向かって歩く。段の高さと体の高さの比で、乗る（段）か登る（壁）かを見る。どちらでも、進めない・
    //    がたつく・関節が跳ねるは不合格
    if (want('step')) {
      const s = rock('段差岩');
      if (!s) skip('step', '段差岩が無い');
      else {
        const cz = (s.min[2] + s.max[2]) / 2, edge = s.max[0];
        // 体の縁から段まで 0.5R（前歩き種は前へ伸びた鋏の分も）。歩く時間は、段を越えて 2R 進む道のりを歩く速さの半分で歩ける長さ
        const gap = 1.5 * R + (forward ? a.grab.armReach : 0);
        const x = edge + gap, frames = Math.min(600, Math.max(150, Math.round(((gap + 2 * R) / (0.5 * speedOf(false))) * 60)));
        if (w.contactSolid(x, w.groundAt(x, cz) + R, cz) < R) skip('step', '段差岩の手前に体が入らない');
        else {
          place(x, cz, headingFor(-1, 0));
          const top = w.contactSurfaceBelow(edge - 0.6, s.max[1] + 2, cz) ?? s.max[1];
          out.stepRatio = r3((top - w.groundAt(x, cz)) / (2 * R));
          const y0 = c.y;
          const m = moving('step', frames, [-1, 0], false);
          m.rise = r3((c.y - y0) / R);
          const passed = c.x < edge - 0.2 * R || m.rise > 0.5;
          if (!passed) { m.fails.push(`段差の手前で止まる（上がった高さ ${m.rise}R）`); out.fails.push('step：段差の手前で止まる'); }
        }
      }
    }
    // 6. 壁：検証壁へ押し続けて登る → 壁で止まる。壁が体の大きさより低い種は skip（段差として扱うべき。共通の課題）
    if (want('wall')) {
      const s = rock('検証壁');
      if (!s) skip('wall', '検証壁が無い');
      else {
        const cz = (s.min[2] + s.max[2]) / 2, face = s.max[0];
        const height = s.max[1] - w.groundAt(face + 1, cz);
        out.wallRatio = r3(height / (2 * R));
        if (height < 4 * R) skip('wall', `壁の高さ ${r3(height)} が甲幅 ${r3(2 * R)} の 2 倍より低い（段差として乗り越える場面。open-issues の大型種の課題）`);
        else {
          place(face + R + 0.06, cz, headingFor(-1, 0));
          moving('wallClimb', 200, [-1, 0], true, [(q) => [q.climb > 0, '壁へ登り始められない', 'climb']]);
          // 壁の途中（地面から 3R 上、上端より 2R 下まで）で入力を離し、壁に張り付いたまま静止する
          place(face + R + 0.06, cz, headingFor(-1, 0));
          const y0 = c.y, goal = Math.min(y0 + 3 * R, s.max[1] - 2 * R);
          for (let k = 0; k < 400 && !(c.climbing && c.y > goal); k++) { inp.touchMove = axis(-1, 0); inp.touchRun = true; step(1); }
          inp.touchMove = { x: 0, y: 0 }; inp.touchRun = false;
          if (!c.climbing) skip('wallRest', '壁の途中まで登れない（wallClimb を参照）');
          else {
            step(60);
            const r = measure(120);
            r.stillClimbing = c.climbing;
            judge('wallRest', r, [
              [r.stillClimbing, '壁で止まっていられない', 'stillClimbing'],
              [r.tipMax < LIMIT.restTip, `壁で静止中の足先の動き ${r.tipMax}R`, 'tipMax'],
              [r.tipOsc + r.jointOsc <= LIMIT.restOsc, `壁で静止中の振動 ${r.tipOsc + r.jointOsc} 回`, 'tipOsc'],
              [r.steps === 0, `壁で静止中の踏み替え ${r.steps} 回`, 'steps'],
            ]);
          }
        }
      }
    }
    // 7. 把持：軽い石・重い石を右と左の鋏で挟んで、前後左右へ歩く → 止まる。検証壁の面を挟んで押す
    if (want('grip')) gripScenes(a, out, { place, step, axis, judge, skip, rock, R });
    out.ms = Math.round(performance.now() - t0);
    return out;
  } finally {
    if (art) art.leg = keep.leg;
    a.freeze = keep.freeze; a.moveYaw = keep.yaw; inp.touchMove = keep.move; inp.touchRun = keep.run;
    rig.gait = keep.gait; a.hold = keep.hold; a.holdL = keep.holdL;
  }
}

function gripScenes(a, out, h) {
  const { world: w, crab: c, rig, props: P, input: inp } = a;
  const { place, step, axis, judge, skip, rock, R } = h;
  const sides = [['R', a.grab, () => rig.pinch, () => rig.anchor, (on) => { a.hold = on; }], ['L', a.grabL, () => rig.pinchL, () => rig.anchorL, (on) => { a.holdL = on; }]];
  // 鋏の先（anchor）を点 p の水平の位置へ寄せる（grab_helpers の toward と同じ。体格・腕の長さに依存しない）
  const toward = (p, heading, anc, back = 0) => {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    c.teleport(p[0] - fx * (R + 0.5), p[2] - fz * (R + 0.5));
    c.heading = heading;
    step(20);
    for (let i = 0; i < 4; i++) {
      const q = anc();
      c.teleport(c.x + p[0] - fx * back - q[0], c.z + p[2] - fz * back - q[2]);
      c.heading = heading;
      step(15);
    }
  };
  for (const id of ['lab-light', 'lab-heavy']) {
    const pr = P.props.find((p) => p.id === id);
    if (!pr) { skip(`grip_${id}`, `${id} が無い`); continue; }
    for (const [side, G, pinch, anc, press] of sides) {
      const name = `grip_${id}_${side}`;
      a.hold = a.holdL = false;
      a.grab.release(); a.grabL.release();
      for (const p of P.props) P.reset(p);
      place(c.x, c.z, c.heading, 10);
      toward(pr.p, Math.PI / 2, anc);
      press(true);
      step(40);
      if (G.holding !== pr) {
        // 届かない理由の手がかり：構えた鋏の先と物の表面の離れ（上下・水平。R に対する割合）
        const q = anc(), up = (q[1] - pr.p[1] - pr.semi[1]) / R, side = Math.hypot(q[0] - pr.p[0], q[2] - pr.p[2]) / R;
        judge(name, { held: G.holding?.id ?? G.holdingCreature?.name ?? null, anchorAbove: r3(up), anchorSide: r3(side) },
          [[false, `挟めない（構えた鋏の先が物の上面より ${r3(up)}R 上・水平に ${r3(side)}R）`, 'anchorAbove']]);
        press(false);
        continue;
      }
      const reach = G.armReach, m = { gapMax: 0, drop: 0, jitter: 0, foldJump: 0 };
      const ik = side === 'R' ? rig.ik : rig.ikL;
      let lastFold = ik?.[2];
      for (const d of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
        for (let i = 0; i < 45; i++) {
          inp.touchMove = axis(d[0], d[1]);
          step(1);
          if (G.holding !== pr) { m.drop++; continue; }
          m.gapMax = Math.max(m.gapMax, Math.abs(P.surfaceDist(pr, ...pinch())) / reach);
          if (ik) { m.foldJump = Math.max(m.foldJump, Math.abs(ik[2] - lastFold)); lastFold = ik[2]; }
        }
      }
      inp.touchMove = { x: 0, y: 0 };
      step(30);
      let last = [...pr.p];
      for (let i = 0; i < 60; i++) {
        step(1);
        if (G.holding !== pr) { m.drop++; continue; }
        m.jitter = Math.max(m.jitter, Math.hypot(pr.p[0] - last[0], pr.p[1] - last[1], pr.p[2] - last[2]) / R);
        last = [...pr.p];
      }
      press(false);
      step(20);
      for (const k of Object.keys(m)) m[k] = r3(m[k]);
      m.liftable = P.liftable(pr);
      judge(name, m, [
        [m.drop <= LIMIT.gripDrop, `挟むを押したまま離れた ${m.drop} フレーム`, 'drop'],
        [m.gapMax < LIMIT.gripGap, `鋏の先と物の表面の離れ ${m.gapMax}（腕の長さに対して）`, 'gapMax'],
        [m.jitter < LIMIT.heldJitter, `挟んで止まっている物の震え ${m.jitter}R`, 'jitter'],
      ]);
    }
  }
  // 岩の面を挟んで押し込む：体のめり込み、挟んだままか
  const s = rock('検証壁');
  if (!s) { skip('gripWall', '検証壁が無い'); return; }
  const cz = (s.min[2] + s.max[2]) / 2;
  a.hold = a.holdL = false; a.grab.release(); a.grabL.release();
  place(s.max[0] + R + 1, cz, -Math.PI / 2, 10);
  const H = -Math.PI / 2, an = rig.anchor;
  toward([s.max[0], an[1], cz], H, () => rig.anchor, 0.04);
  a.hold = true;
  step(40);
  const held = a.grab.held ? (a.grab.holding?.id ?? a.grab.holdingCreature?.name) : null;
  if (!held) { judge('gripWall', { held: null }, [[false, '壁の面を挟めない']]); a.hold = false; return; }
  const m = { minClear: Infinity, drop: 0 };
  for (const d of [[-1, 0], [-1, 0.6], [-1, -0.6], [-1, 0]]) for (let i = 0; i < 30; i++) {
    inp.touchMove = axis(d[0], d[1]);
    step(1);
    if (!a.grab.held) { m.drop++; continue; }
    m.minClear = Math.min(m.minClear, (w.contactSolid(c.x, c.y + R, c.z) - R) / R);
  }
  inp.touchMove = { x: 0, y: 0 };
  a.hold = false;
  m.held = held; m.minClear = r3(m.minClear);
  judge('gripWall', m, [
    [m.drop <= LIMIT.gripDrop, `挟むを押したまま離れた ${m.drop} フレーム`, 'drop'],
    [m.minClear > -0.15, `体の壁へのめり込み ${m.minClear}R`, 'minClear'],
  ]);
}
