// レッドビーの体の動きの上乗せ（?redbee の改善版）。docs/aquarium/redbee/report.md
//
// 配布の shrimp-kit.js（src/vendor。改変なし）の Shrimp が、歩脚の逆運動学・接地・踏み替え・触角のしなり・腹肢・尾の打ちを作る。
// ここでは AquaRedBee の行動を、キットが受け取る入力（行動 act・浮き lift・体の低さ low・小触角を弾く間・はさみの拍）へ渡し、
// キットが姿勢を作った後に、触角の向けどころ・水の抵抗・休む姿勢と、口器の細かな動きを足す。脚の節・関節・接地はキットのまま。
import * as THREE from 'three';
import type { RedBeeMind } from './AquaRedBee';
import type { KitShrimpBody } from '../vendor/creature-kit/shrimp-kit';

/** キットの Shrimp のうち、ここで読む・書く所（.d.ts に無い公開の値） */
interface KitWhip { pts: THREE.Vector3[]; bones: THREE.Object3D[]; len: number; side: number; kind: string; flick: number; nextFlick: number }
interface KitPick { t: number; len: number }
interface KitLeg { def: { chela?: boolean }; side: number; index: number }
export interface KitBody extends KitShrimpBody {
  B: THREE.Bone;
  whips: KitWhip[];
  pick: KitPick[];
  legs: KitLeg[];
  maxillipeds: THREE.Object3D[][];
  low: number;
  whipTick: number;
  time: number;
  rnd(): number;
}

/** 1 匹ぶんの覚え */
export interface BodyMemo {
  flipN: number;
  pickT: number[];
  /** 触角のゆらぎ（個体ごとの位相） */
  seed: number;
  /** 体の速さ（キットの座標・m/秒。水に対する速さを出す） */
  vx: number;
  vz: number;
}

export const newBodyMemo = (seed: number): BodyMemo => ({ flipN: 0, pickT: [], seed, vx: 0, vz: 0 });

/** 行動 → キットの行動（rest はキットの一覧に無い値：はさみを畳み、腹肢は換気の速さ、脚は立ったまま） */
export function kitAct(m: RedBeeMind): string {
  switch (m.act) {
    case 'forage': return 'graze';
    case 'walk': return 'walk';
    case 'swim': return 'swim';
    case 'flee': return 'flip';
    default: return 'rest';
  }
}

/**
 * キットの update の前：行動・浮き・体の低さ・小触角・はさみの拍を入れる。
 * liftMm = 底からの高さ（キットの mm）
 */
export function preDrive(b: KitBody, m: RedBeeMind, memo: BodyMemo, liftMm: number) {
  const act = kitAct(m);
  // 尾の一打ちごとに、キットの跳ねる動き（腹を曲げる・尾扇を開く）をやり直す
  if (m.act === 'flee' && memo.flipN !== m.flipN) b.startAct('flip');
  else if (b.act !== act) b.startAct(act);
  memo.flipN = m.flipN;
  b.actLen = 1e9;
  // 泳ぐ・跳ねる高さはこちらの値（キットは脚を畳む・垂らすをこの高さで決める）
  if (m.act === 'swim' || m.act === 'flee' || liftMm > 0.5) b.lift = liftMm;
  // 休む・固まる・流れに踏ん張る：体を低く
  const low = m.act === 'freeze' ? 1 : m.act === 'rest' ? 0.75 : 0;
  b.low = Math.max(b.low, low, m.grip * 0.9);
  // 小触角（匂いを嗅ぐ）：驚いた・餌の匂いがする・食べている間は速く弾く
  const sniff = Math.max(m.alarm, m.food >= 0 ? 0.8 : 0, m.feed * 0.6);
  for (const w of b.whips) {
    if (w.kind !== 'outer') continue;
    const most = 1.9 - 1.5 * sniff;
    if (w.nextFlick > most) w.nextFlick = most * (0.5 + 0.5 * b.rnd());
  }
  // はさみ：左右を交互に（同じ対の拍を半周期ずらす）。腹が減っているほど速くつまむ
  const chel = b.legs.filter((l) => l.def.chela);
  chel.forEach((leg, i) => {
    const p = b.pick[i];
    if (!p) return;
    const prev = memo.pickT[i] ?? p.t;
    if (p.t < prev) p.len *= 1.25 - 0.55 * m.feed;
    memo.pickT[i] = p.t;
    if (leg.side < 0) {
      const j = chel.findIndex((o) => o.index === leg.index && o.side > 0);
      const q = j >= 0 ? b.pick[j] : undefined;
      if (q) {
        const want = (q.t + 0.5) % 1;
        let d = want - p.t;
        d -= Math.round(d);
        p.t = (p.t + d * 0.05 + 1) % 1;
      }
    }
  });
}

const V = () => new THREE.Vector3();
const tmp = { a: V(), b: V(), c: V(), up: V(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), e: new THREE.Euler() };
const pts: THREE.Vector3[] = Array.from({ length: 64 }, V);

/**
 * キットの update の後：触角の向け・水の抵抗・休む姿勢、口器の細かな動き。
 * aimL = 触角を向ける所（キットの物の座標・mm）、vrel = 水に対する体の速さ（物の座標・mm/秒）、groundY = 物の座標での底の高さ（x, z → mm）
 */
export function postPose(b: KitBody, m: RedBeeMind, memo: BodyMemo, t: number, aimL: THREE.Vector3 | null, vrel: THREE.Vector3, groundY: (x: number, z: number) => number) {
  // キットが遠景で触角を 3 回に 1 回だけ作り直したときは、作り直した回だけ足す（重ねて曲げない）
  const posed = !b.merged?.far || b.whipTick === 0;
  if (posed) {
    b.B.updateMatrix();
    tmp.q.setFromRotationMatrix(b.B.matrix);
    const up = tmp.up.set(0, 1, 0).applyQuaternion(tmp.q);
    const restK = m.act === 'rest' || m.act === 'freeze' ? (m.act === 'freeze' ? 0.35 : 0.8) : 0;
    const sp = vrel.length();
    for (const w of b.whips) {
      if (w.kind !== 'antenna') continue;
      bendAntenna(w, m, memo, t, aimL, vrel, sp, restK, groundY);
      poseWhipBones(w.bones, w.pts, up);
    }
  }
  // 口器（顎脚）：食べている間は細かく速く動く（キットの値に足す）
  const f = m.feed;
  b.maxillipeds.forEach((mx, i) => {
    const s = i ? Math.PI : 0;
    if (mx[0]) mx[0].rotation.z += f * 0.1 * Math.sin(t * 17 + s);
    if (mx[1]) mx[1].rotation.z += f * 0.08 * Math.sin(t * 17 + s + 1.1);
    if (mx[2]) mx[2].rotation.z += f * 0.06 * Math.sin(t * 17 + s + 2.2);
  });
}

function bendAntenna(w: KitWhip, m: RedBeeMind, memo: BodyMemo, t: number, aimL: THREE.Vector3 | null, vrel: THREE.Vector3, sp: number, restK: number, groundY: (x: number, z: number) => number) {
  const n = Math.min(w.pts.length, pts.length);
  if (n < 3) return;
  const p0 = w.pts[0];
  const step = w.len / (n - 1);
  const side = w.side;
  // 1. 向け：根元から先への向きを、向けたい所へ回す（左右へ少し開く）。驚いているほど強く
  const q = tmp.q2.identity();
  if (aimL && m.aimK > 0.02) {
    const cur = tmp.a.subVectors(w.pts[n - 1], p0).normalize();
    const want = tmp.b.subVectors(aimL, p0);
    want.z += side * want.length() * 0.3;
    // 上下は控えめに（向けても先が下へ折れ曲がらない）
    const hz = Math.hypot(want.x, want.z);
    want.y = Math.max(-0.2 * hz, Math.min(0.35 * hz, want.y));
    want.normalize();
    q.setFromUnitVectors(cur, want);
    tmp.q.identity().slerp(q, Math.min(0.85, m.aimK * 0.75));
    q.copy(tmp.q);
  }
  // 2. ゆらぎ：個体ごと・左右ごとの遅い揺れ（キットの揺れに足す。驚くと速く大きく）
  const k = 1 + 1.5 * m.alarm;
  const yaw = 0.22 * k * (Math.sin(t * 0.41 * k + memo.seed + side) + 0.6 * Math.sin(t * 1.17 * k + memo.seed * 2.3 - side * 0.7));
  const pitch = 0.08 * k * Math.sin(t * 0.63 * k + memo.seed * 1.7 + side * 2);
  tmp.q.setFromEuler(tmp.e.set(0, yaw * (1 - 0.6 * m.aimK), pitch, 'YXZ'));
  q.multiply(tmp.q);
  // 3. 休む：後ろ外へ寝かせる（下の並べ直しの中）
  // 4. 水の抵抗：体が水に対して動く向きの逆へ、先ほど大きく流れる（歩く・泳ぐと後ろへ、流れの中では下流へ、後ろへ跳ぶと前へ）
  const drag = Math.min(1, sp / 60) * 0.9;
  const dx = sp > 1e-3 ? -vrel.x / sp : 0, dz = sp > 1e-3 ? -vrel.z / sp : 0;
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    const p = pts[i].subVectors(w.pts[i], p0).applyQuaternion(q);
    const L = s * w.len;
    if (restK > 0) {
      p.x += -restK * L * 0.55 * s;
      p.z += side * restK * L * 0.5 * s;
      p.y -= restK * L * 0.1 * s;
    }
    if (drag > 0) {
      const d = drag * L * s;
      p.x += dx * d;
      p.z += dz * d + side * d * 0.35;
    }
  }
  // 節の長さを保って並べ直す（キットの鎖と同じ間隔）・底より下へ行かない
  const prev = tmp.c.copy(p0);
  for (let i = 1; i < n; i++) {
    const dir = tmp.a.copy(pts[i]).add(p0).sub(prev);
    const l = dir.length() || 1;
    const np = w.pts[i].copy(prev).addScaledVector(dir, step / l);
    const gy = groundY(np.x, np.z) + 0.08;
    if (np.y < gy) np.y = gy;
    prev.copy(np);
  }
}

const T = V(), N = V(), Bv = V();
/** キットの poseWhipBones と同じ（キットは書き出していないので同じ式をここに）：点の並びから骨の向きと位置 */
function poseWhipBones(bones: THREE.Object3D[], p: THREE.Vector3[], hint: THREE.Vector3) {
  const n = p.length;
  N.copy(hint);
  for (let i = 0; i < n; i++) {
    if (i < n - 1) T.subVectors(p[i + 1], p[i]);
    else T.subVectors(p[i], p[i - 1]);
    T.normalize();
    N.addScaledVector(T, -N.dot(T)).normalize();
    Bv.crossVectors(T, N);
    const b = bones[i];
    b.matrix.makeBasis(T, N, Bv).setPosition(p[i]);
    b.matrixWorldNeedsUpdate = true;
  }
}
