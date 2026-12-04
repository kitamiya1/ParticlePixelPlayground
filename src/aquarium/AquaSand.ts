// 砂の物理（2026-12-04）：通常の砂（崩れる砂）と、砂の固化の能力（ABILITY.sandBridge）で固めた砂を分ける。
//
// 地形は今までどおり「高さ場 + 掘った空洞・盛った砂の SDF（AquariumDig）」で、砂粒は動かさない。通常の砂の挙動は、
// 盛った砂山（盛った砂の 1 個 = カプセル）を置く所と、支えを失った砂山の落ちる先を決めることで作る：
// - 置く所（restSpot）：照準の面の点から、真下の面（カニの当たり判定の形 = 砂・岩・流木・ガラス・管・家具・設備。'latest' の版）へ落とし、
//   まわりの面が安息角（SAND_PHYS.repose）より急に下がっている向きへ転がす。止まる所 = どの向きにも安息角より急に下がっていない所。
//   面の傾きは 3 つの距離（小さな凸・砂山の肩・塔の高さ）で測る：砂山の上へ積んでも、塔・壁・張り出し（橋・天井）にはならない。
//   壁・ガラス・物の側面や下面へ盛っても、そこから真下へ落ちて、下の面の傾きに従って転がる（面に貼り付かない）。
//   平らな所・ゆるい斜面・岩のくぼみ・物に囲まれた所では止まって積もる。
// - 崩れる（collapseLoose）：掘る（カニのかき出し・滝の侵食）と、そのまわりの通常の砂山のうち、中心（と両端）がもう何にも
//   埋まっていない（下の砂・物を掘り取られた）ものを、restSpot で落ちる先へ移す（古い砂山を消し、落ちた先に同じ大きさで足す）。
//   上に載っていた通常の砂山も、下から順に調べるので続けて落ちる。1 回の編集で動かす数・転がる距離に上限がある（崩れ続けない）。
//   元の底床（高さ場）は締まった砂として扱い、掘った穴・巣穴の壁は崩さない（既存の穴掘り・巣穴の仕様）。
// - 固めた砂（fixed）：今までどおり、盛った所に固定する（宙へ伸ばす・壁や物に付ける・橋・天井）。崩れない・転がらない。
//   固めた砂の上に通常の砂を盛ると、通常の砂は固めた砂の面の傾きに従って転がる。どちらの性質も砂山ごとに保存する（保存の版 10）。
// 砂の量：形を変えた編集の前後の体積を測る既存の仕組み（startMeasureEdit）で、手持ち・滝の返す砂・死んだ個体の返す砂を増減する。
// 崩れて移った砂も同じ編集の中で測るので、砂は消えない・増えない。

import { TANK } from './aquaConst';
import { currentAt } from './AquaCurrent';
import { stir } from './AquaStir';
import { DIG, FILL, SAND, fillVolume, type FillEnv } from './AquariumDig';
import type { AquariumWorld } from './AquariumWorld';

type V3 = [number, number, number];

/** 砂の物理の調整値（開発用設定ボード「穴掘り・盛り土」） */
export const SAND_PHYS = {
  /** 安息角（度）：これより急な面では通常の砂が止まらずに転がる */
  repose: 32,
  /** 転がる 1 歩の長さ（m）と、転がる歩数の上限（転がる距離の上限 = step × maxSteps） */
  step: 0.18,
  maxSteps: 16,
  /** 傾きを測る 3 つの距離（m）：小さな凸・砂山の肩・塔の高さ */
  scale0: 0.2,
  scale1: 0.45,
  scale2: 0.8,
  /** 真下の面がこれより遠い（深い）所へは落とさない（盛れない） */
  maxDrop: 4,
  /** 掘ったときに、支えを失った通常の砂山を落とす（1 = する） */
  collapse: 1,
  /** 1 回の編集で落とす砂山の数の上限（時間をかけて流れるとき：1 回の流れる処理で動かす砂山の数 = 崩落の速さ） */
  collapseMax: 10,
  // ---- 時間をかけて落ちる・流れる（SandFlow。2026-12-04） ----
  /** 時間をかけて動かす（1 = する。0 = PR #48 の一度に止まる所へ移す方式） */
  flow: 1,
  /** 落ちる加速度（m/秒²）：水中・空気中 */
  gWater: 3.2,
  gAir: 9.8,
  /** 水の抵抗（1/秒）：水中で落ちる速さの上限 = gWater / dragW */
  dragW: 1.8,
  /** 斜面を流れる速さ（m/秒）：1 歩（step）ごとの間 = step / slide */
  slide: 1.5,
  /** 崩落の連鎖の範囲（m）：動いた砂山の元の所からこの距離までの砂山も調べ直す */
  chain: 0.3,
  /** 底砂（元の底床）の崩れやすさ（0 = 崩れない・1 = 通常の砂と同じ安息角）。掘った穴の縁だけ。トンネル・巣穴（上が閉じた穴）は崩さない */
  baseCrumble: 0.45,
  /** 水流に対する動きやすさ（水流の速さに掛ける。AquaCurrent） */
  current: 1,
  /** これより高い所から放した砂は、粒になって落ちてから積もる（m） */
  dropMin: 0.32,
  /** 1 回の流れる処理の時間の上限（ms。超えたら残りは次の回。スマホの負荷調整） */
  flowMs: 2,
};

const DIRS: readonly [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2],
];

/** 測った回数（自動検証・表示用） */
export const SAND_STATS = {
  rests: 0, rolled: 0, rollSteps: 0, restMs: 0, maxRestMs: 0, collapses: 0, collapseChecks: 0,
  /** 時間をかけて動く砂（SandFlow）：調べた・斜面を流れた・落ちた・水流で運ばれた・待った（カニのそば）回数、底砂の縁が崩れた回数、粒の落下（放した・積もった）、流れる処理の時間 */
  flowChecks: 0, compacts: 0, slides: 0, falls: 0, pushed: 0, holds: 0, slumps: 0, launched: 0, landed: 0, flowTicks: 0, flowMs: 0, maxFlowMs: 0,
};

/**
 * 通常の砂が止まる所：(x, y, z)（面のすぐ外の点）から真下の面 surf へ落とし、安息角より急に下がる向きへ転がす。
 * 返り値 = 止まった面の点 [x, 面の高さ, z]（落ちる先が遠すぎれば null）
 */
export function restSpot(surf: (x: number, y: number, z: number) => number, x: number, y: number, z: number, ok?: (x: number, g: number, z: number) => boolean, maxSteps: number = SAND_PHYS.maxSteps): V3 | null {
  const t0 = performance.now();
  const T = SAND_PHYS;
  let g = surf(x, y, z);
  SAND_STATS.rests++;
  if (y - g > T.maxDrop) return null;
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    const moved = restStep(surf, x, g, z, ok);
    if (!moved) break;
    [x, g, z] = moved;
  }
  if (steps > 0) {
    SAND_STATS.rolled++;
    SAND_STATS.rollSteps += steps;
  }
  const ms = performance.now() - t0;
  SAND_STATS.restMs += ms;
  SAND_STATS.maxRestMs = Math.max(SAND_STATS.maxRestMs, ms);
  return [x, g, z];
}

/**
 * 通常の砂が面の点 (x, g, z) から転がる 1 歩（restSpot の 1 回分。時間をかけて流れる SandFlow も使う）。
 * push = 水流が砂を押す向き（水平の単位・強さ 0..1。AquaCurrent）：安息角より急な向きが無くても、押す向きへ上らない所なら進む。
 * 返り値 = 進んだ先の面の点（止まるなら null）
 */
export function restStep(surf: (x: number, y: number, z: number) => number, x: number, g: number, z: number, ok?: (x: number, g: number, z: number) => boolean, push?: readonly number[] | null): V3 | null {
  const T = SAND_PHYS, tanR = Math.tan((Math.max(5, Math.min(80, T.repose)) * Math.PI) / 180);
  const scales = [T.scale0, T.scale1, T.scale2];
  // まわりの面の高さ（今の面より少し上から真下へ探る：上がっている所（壁・岩の側面）は探り始めの高さ = 下がっていない）
  // 安息角より急に下がる向き（急な順）。いちばん急な向きへ進めない（置けない所・小さなくぼみ）なら次の向き
  const down: { dx: number; dz: number; D: number; s: number }[] = [];
  for (const [dx, dz] of DIRS) {
    let s = 0, sD = T.step;
    for (const D of scales) {
      const h = surf(x + dx * D, g + 0.3 + D * tanR, z + dz * D);
      if ((g - h) / D > s) {
        s = (g - h) / D;
        sD = D;
      }
    }
    if (s > tanR) down.push({ dx, dz, D: sD, s });
  }
  down.sort((a, b) => b.s - a.s);
  // 水流に押される：押す向き（± 45°）へ、ほとんど上らない所なら 1 歩（強いほど少しの段も越える）
  const pushStep = (): V3 | null => {
    if (!push || push[3] <= 0) return null;
    const ph = Math.hypot(push[0], push[2]) || 1;
    for (const a of [0, 0.7, -0.7]) {
      const ca = Math.cos(a), sa = Math.sin(a);
      const ux = (push[0] / ph) * ca - (push[2] / ph) * sa, uz = (push[0] / ph) * sa + (push[2] / ph) * ca;
      const nx = x + ux * T.step, nz = z + uz * T.step;
      const ng = surf(nx, g + 0.3, nz);
      if (ng > g + 0.03 + 0.05 * Math.min(1, push[3]) || g - ng > T.maxDrop || (ok && !ok(nx, ng, nz))) continue;
      return [nx, ng, nz];
    }
    return null;
  };
  // （強い流れの中では、斜面を下るより流れが勝つ：滝壺のえぐれへ戻らない）
  if (push && push[3] >= 0.8) {
    const q = pushStep();
    if (q) return q;
  }
  for (const d of down) {
    let nx = x + d.dx * T.step, nz = z + d.dz * T.step;
    let ng = surf(nx, g + 0.3, nz);
    // 1 歩先が今より高い：狭い頂（枝・管・縁の上）なら、急に下がっていた距離まで一気に進む（その先が低ければ）
    if (ng > g + 0.02) {
      if (d.D <= T.step) continue;
      nx = x + d.dx * d.D;
      nz = z + d.dz * d.D;
      ng = surf(nx, g + 0.3, nz);
      if (ng > g - 0.02) continue;
    }
    // （砂を置けない所（縦の管が砂を貫く穴・ガラスの外・発見物のまわり）・深すぎる穴へは進まない）
    if (g - ng > T.maxDrop || (ok && !ok(nx, ng, nz))) continue;
    return [nx, ng, nz];
  }
  return pushStep();
}

/**
 * restSpot と同じ転がり方で、通った面の点の列を返す（SandFlow：崩れる・流れる砂の粒が通る道。2026-12-05）。
 * pushAt(x, g, z, out) = その所の水流（out = [x, y, z, 強さ 0..1]）。押されて上り、斜面を下って戻る（行ったり来たり）なら、
 * 前に通った所の近くへ戻った所で止める（止まる所の境目に残る：繰り返し動かない）
 */
export function restPath(surf: (x: number, y: number, z: number) => number, x: number, g: number, z: number, ok?: (x: number, g: number, z: number) => boolean, maxSteps: number = SAND_PHYS.maxSteps, pushAt?: (x: number, g: number, z: number, out: number[]) => void, deadline = Infinity): V3[] {
  const pts: V3[] = [[x, g, z]];
  const push = [0, 0, 0, 0];
  // （deadline（performance.now() の時刻）を過ぎたら途中まで：流れ着いた所から次の回に続ける＝1 回の処理が長くならない）
  for (let s = 0; s < maxSteps && (s < 2 || performance.now() < deadline); s++) {
    let pp: number[] | null = null;
    if (pushAt) {
      pushAt(x, g, z, push);
      if (push[3] > 0) pp = push;
    }
    const m = restStep(surf, x, g, z, ok, pp);
    if (!m) break;
    let back = false;
    for (let i = 0; i < pts.length - 1 && !back; i++) back = Math.hypot(pts[i][0] - m[0], pts[i][2] - m[2]) < 0.09 && Math.abs(pts[i][1] - m[1]) < 0.12;
    if (back) break;
    [x, g, z] = m;
    pts.push(m);
  }
  return pts;
}

/**
 * 通常の砂山（半径 r）が面の点 (x, g, z) に載るときの中心の高さ（2026-12-05）。ふつうは面から r × sink 下（下の砂に埋まった分は見えない）。
 * 支えが薄い（照明・管・板・トンネルの天井など：中心の真下 r × 0.9 が何の中でもない）なら、球の下が支えの下へ突き出さない高さまで上げる
 * （薄い物の下面・側面に砂が見えない）。物ごとの例外ではなく、当たり判定の形の厚みだけで決める
 */
export function restCenterY(w: SandWorld, x: number, g: number, z: number, r: number): number {
  const cy = g - r * FILL.sink;
  if (w.sandContact(x, cy - r * 0.9, z) < 0.01) return cy;
  let t = 0.02;
  while (t < r * 1.6 && w.sandContact(x, g - t, z) < 0.01) t += 0.04;
  return Math.max(cy, Math.min(g + r * 0.85, g - t + r * 0.92));
}

/**
 * 通常の砂山が下から支えられているか（自分を隠した形で調べる。2026-12-05）：見えている下半分の輪（8 点）と真下の点で、
 * 何かの中に埋まっていない点の下に面がどれだけ離れているか。下に離れた点（宙に出た所）の割合 hang と、そのいちばん外の向き dir。
 * 横の壁・物の側面に端が触れているだけでは支えにならない（以前は中心か両端が何かの中なら支えとしていた：壁・ガラス・照明の側面に付いた）
 */
export function looseHang(w: SandWorld, a: readonly number[], b: readonly number[], r: number): { hang: number; bottom: boolean; dir: [number, number] } {
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const tol = r * 0.5 + 0.05;
  let n = 0, dx = 0, dz = 0;
  const gapAt = (x: number, y: number, z: number) => (w.sandContact(x, y, z) < 0.01 ? 0 : y - w.sandSurfaceBelow(x, y, z));
  for (const [ux, uz] of DIRS) {
    // （カプセルは、その向きに近い端から）
    const e = ux * (b[0] - a[0]) + uz * (b[2] - a[2]) > 0 ? b : a;
    const x = e[0] + ux * r * 0.75, y = c[1] - r * 0.66, z = e[2] + uz * r * 0.75;
    if (gapAt(x, y, z) > tol) {
      n++;
      dx += ux;
      dz += uz;
    }
  }
  const bottom = gapAt(c[0], c[1] - r * 0.9, c[2]) > tol;
  const l = Math.hypot(dx, dz);
  return { hang: n / 8, bottom, dir: l > 1e-3 ? [dx / l, dz / l] : [0, 0] };
}

/** 砂の物理が使う世界の形（AquariumWorld） */
export interface SandWorld {
  readonly dig: import('./AquariumDig').DigField;
  /** カニの当たり判定の形（動く箱を除く）の、最新の版（'latest'）での真下の最初の面 */
  sandSurfaceBelow(x: number, y: number, z: number): number;
  /** 同じ形の距離（負 = 中） */
  sandContact(x: number, y: number, z: number): number;
  contactSurfaceBelow(x: number, y: number, z: number): number;
  sandSolid(x: number, y: number, z: number, view?: import('./AquariumDig').DigView): number;
}

/**
 * 盛るときの FillEnv（呼ぶ側：カニ・滝・死んだ個体の砂を返す）。
 * fixed = 固めた砂（砂の固化の能力）：今までどおり盛った所に固定する。通常の砂：照準の表示は軽い判定（settle：真下の面まで落とす）、
 * 実際に盛るときは restSpot で止まる所を決める（rest）
 */
export function sandFillEnv(w: SandWorld, fixed: boolean, topMax?: number): FillEnv {
  const env: FillEnv = { topMax, fixed, surf: (x, y, z) => w.contactSurfaceBelow(x, y, z), solid: (x, y, z) => w.sandSolid(x, y, z, 'latest') };
  if (fixed) return env;
  env.settle = (c, r, n) => {
    const hn = Math.hypot(n[0], n[2]);
    const bx = c[0] + (hn > 0.3 ? (n[0] / hn) * r * 0.5 : 0), bz = c[2] + (hn > 0.3 ? (n[2] / hn) * r * 0.5 : 0);
    if (w.sandContact(bx, c[1] - r * 0.95, bz) < 0.05) return c;
    const g = w.sandSurfaceBelow(bx, c[1], bz);
    if (c[1] - g > SAND_PHYS.maxDrop) return null;
    return [bx, g - r * FILL.sink, bz];
  };
  // （時間をかけて流れるとき：真下の面へ落とすだけ。転がるのは置いた後に SandFlow が少しずつ）
  const steps = sandFlowOn() ? 0 : SAND_PHYS.maxSteps;
  env.rest = (p) => restSpot((x, y, z) => w.sandSurfaceBelow(x, y, z), p[0], p[1], p[2], (x, g, z) => sandCanRest(w, x, g, z), steps);
  return env;
}

/** 通常の砂山の中心を置ける所か（面の点 (x, g, z)。水槽の中・打ち切り（ガラス・管の区画・発見物・底）から離れている） */
export function sandCanRest(w: SandWorld, x: number, g: number, z: number): boolean {
  if (x < TANK.minX || x > TANK.maxX || z < TANK.minZ || z > TANK.maxZ) return false;
  return w.dig.fillClip(x, g - FILL.rMin * FILL.sink, z) <= -FILL.rMin * 0.5;
}

/**
 * 掘った範囲（min〜max。dig.editBox）のまわりの通常の砂山のうち、支えを失ったものを落ちる先へ移す（いまの編集の中で行う：
 * 呼ぶ側の測る処理が、掘った量と崩れて移った量をまとめて測る）。返り値 = 落とした数。onFall(落ちた先の中心, 半径)
 */
export function collapseLoose(w: SandWorld, min: readonly number[], max: readonly number[], onFall?: (c: V3, r: number) => void): number {
  if (!SAND_PHYS.collapse) return 0;
  // 時間をかけて流れる（SandFlow）：まわりの通常の砂山を「動くかもしれない」に入れるだけ（落ちる・流れるのは次のフレームから）
  if (sandFlowOn()) {
    sandFlowRef.cur!.activateBox(min, max);
    return 0;
  }
  const D = w.dig, m = 0.35;
  const ids = D.loosePrimsIn([min[0] - m, min[1] - m, min[2] - m], [max[0] + m, Infinity, max[2] + m]);
  if (!ids.length) return 0;
  // 下にある砂山から（上に載った砂山は、下が落ちたあとで調べる）
  ids.sort((a, b) => D.prims[a].min[1] - D.prims[b].min[1]);
  let n = 0;
  const surf = (x: number, y: number, z: number) => w.sandSurfaceBelow(x, y, z);
  for (const id of ids) {
    if (n >= SAND_PHYS.collapseMax) break;
    const p = D.prims[id];
    if (p.gone || p.fixed || !p.fill) continue;
    SAND_STATS.collapseChecks++;
    const a: V3 = [...p.a], b: V3 = [...p.b];
    const c: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    // 支え：その砂山を除いた形で、中心か両端がまだ何か（砂・物・下の砂山）に埋まっている（除いている間は p の形が遠くへ移っている）
    const fall = D.withHidden(id, () => {
      if (w.sandContact(c[0], c[1], c[2]) < 0.02 || w.sandContact(a[0], a[1], a[2]) < 0.02 || w.sandContact(b[0], b[1], b[2]) < 0.02) return null;
      return restSpot(surf, c[0], c[1], c[2], (x, g, z) => sandCanRest(w, x, g, z));
    });
    if (!fall) continue;
    const nc: V3 = [fall[0], fall[1] - p.r * FILL.sink, fall[2]];
    // 落ちた先が打ち切り（ガラスの面の外・管の区画・発見物・底）に近い・ほとんど動かない：そのまま
    if (D.fillClip(nc[0], nc[1], nc[2]) > -FILL.rMin * 0.5 || Math.hypot(nc[0] - c[0], nc[1] - c[1], nc[2] - c[2]) < 0.05) continue;
    if (nc[0] < TANK.minX || nc[0] > TANK.maxX || nc[2] < TANK.minZ || nc[2] > TANK.maxZ || D.prims.length >= DIG.maxPrims) continue;
    D.moveLoose(id, [nc[0] - c[0], nc[1] - c[1], nc[2] - c[2]]);
    n++;
    SAND_STATS.collapses++;
    onFall?.(nc, p.r);
  }
  return n;
}

/** 砂山に許す半径の上限（保護する球 keep（カニ・仲間）から FILL.clearance 空ける。上限 cap）。滝・死んだ個体の砂を返すとき */
export function keepOutMaxR(keep: readonly { x: number; y: number; z: number; r: number }[], cap: number): (a: V3, b: V3, r: number) => number {
  return (a, b) => {
    let m = cap;
    const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    for (const q of keep) m = Math.min(m, Math.hypot(c[0] - q.x, c[1] - q.y, c[2] - q.z) - q.r - FILL.clearance - Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2);
    return m;
  };
}

// ======================================================================================================
// 時間をかけて落ちる・流れる通常の砂（SandFlow。2026-12-04）
//
// PR #48 の「止まる所を一度に決めて移す」を、時間をかけて動かす方式に変えた（地形の砂山そのものが少しずつ動く）：
// - 動くかもしれない砂山（active）：盛った・崩れた・掘った所のまわり・水流の中の通常の砂山。flow の間ごとに、低い物から順に 1 歩ずつ調べる：
//   ・支えが無い（自分を除いた形で中心・両端が何にも埋まっていない）→ 真下へ落ちる（水中・空気中の重力と水の抵抗で速くなる）
//   ・支えがある → restStep（安息角より急に下がる向きへ 1 歩。水流に押されれば押す向きへ）。進めなければ止まる（active から外す）
//   ・動いた砂山の元の所のまわり（chain）の砂山を調べ直す（上に載っていた砂山が続けて崩れる）
//   1 回に動かす数（collapseMax）・1 つの砂山が続けて動く歩数（maxSteps × 3）に上限がある。止まった砂山は何も計算しない
// - 宙から放した砂（粒のかたまり packets）：放した所から重力・水の抵抗・水流で落ち、面に着いたら砂山として積もる（積もった後は上と同じ）
// - 底砂（元の底床）：カニが上の開いた穴を掘ったとき、穴の縁が底砂の安息角（baseCrumble）より急なら、縁を少し削って穴の中へ通常の砂山として落とす
//   （slump）。上が閉じた穴（トンネル・巣穴）・何もしていない所の元の地形は崩さない
// 砂の量：流れる処理の編集はまとめて測り（startMeasureEdit）、地形の砂の増減を「返す砂」（pool）から引く。落ちている粒・積もる待ちの量も pool と
// 合わせて保存する（owed）。カニの手持ちは、放したときに減らす（粒の体積 = 盛る見積もり）。pool は積もるときに使い、余りは最後に積もった所へ返す


/** 時間をかけて流れる処理（main が作る）。無ければ PR #48 の方式 */
export const sandFlowRef: { cur: SandFlow | null } = { cur: null };

export function sandFlowOn(): boolean {
  return !!sandFlowRef.cur && SAND_PHYS.flow >= 0.5;
}

/** 宙を落ちている砂のかたまり（見た目は粒の列：AquaSiltFx） */
export interface SandPacket {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  vol: number;
  r: number;
  age: number;
  /**
   * 崩れた・流れる砂山（2026-12-05）：通る面の点の列（path）を順にたどり、最後の点に砂山 land（両端・半径。取り除いた砂山の形）として積もる。
   * 取り除いた砂の量は測る処理で pool に入っているので vol = 0（二重に数えない）。est = 積もる量の見積もり（pool の余りを分ける）
   */
  path?: V3[];
  pi?: number;
  land?: { a: V3; b: V3; r: number; est: number; moves: number };
  hold?: number;
}

interface FlowSt {
  /** 続けて動いた回数（同じ砂が行き来し続けない上限） */
  moves: number;
  holds: number;
}

type Keep = { x: number; y: number; z: number; r: number }[];

export class SandFlow {
  readonly packets: SandPacket[] = [];
  /** 動くかもしれない砂山（番号 → 状態） */
  readonly active = new Map<number, FlowSt>();
  /** 地形へ返す砂（負 = 地形の方が多い：次に積もる分から引く） */
  pool = 0;
  private deposits: V3[] = [];
  private lastSpot: V3 | null = null;
  private t = 0;
  private idleT = 0;
  private measuring = false;
  private slumpT = 0;

  constructor(private readonly world: AquariumWorld, private readonly onChange: () => void, private readonly keepOut: () => Keep = () => []) {}

  /** 落ちている粒・積もる待ち・返す砂の合計（保存する。操作している個体の手持ちには数えない） */
  get owed(): number {
    let v = this.pool;
    for (const p of this.packets) v += p.vol;
    return v;
  }

  restoreOwed(v: number) {
    this.packets.length = 0;
    this.deposits.length = 0;
    this.pool = Number.isFinite(v) ? Math.max(0, v) : 0;
    this.lastSpot = null;
  }

  /** 外接箱 min〜max に重なる通常の砂山を「動くかもしれない」に入れる（掘った・物を動かした・水流） */
  activateBox(min: readonly number[], max: readonly number[], margin = 0.35) {
    const D = this.world.dig;
    const ids = D.loosePrimsIn([min[0] - margin, min[1] - margin, min[2] - margin], [max[0] + margin, Infinity, max[2] + margin]);
    for (const id of ids) if (!this.active.has(id) && this.active.size < 600) this.active.set(id, { moves: this.moved.get(id) ?? 0, holds: 0 });
  }

  /** 流れ着いた砂山の、続けて動いた回数（番号 → 回数。止まったまま 20 秒で忘れる） */
  private readonly moved = new Map<number, number>();
  private movedT = 0;
  /** 道の終わりに着いた砂（次の回にまとめて積もらせる） */
  private readonly arrivals: SandPacket[] = [];

  /** 動くかもしれない砂・流れている砂が無い（休止中：何も計算しない） */
  get idle(): boolean {
    return !this.active.size && !this.packets.length && !this.deposits.length && !this.arrivals.length;
  }

  /** 宙から砂を放す（体積 vol・積もる砂山の半径 r・初めの速さ v） */
  launch(at: readonly number[], v: readonly number[], vol: number, r: number) {
    if (this.packets.length >= 24) {
      this.pool += vol;
      this.deposits.push([at[0], this.world.sandSurfaceBelow(at[0], at[1], at[2]), at[2]]);
      return;
    }
    this.packets.push({ x: at[0], y: at[1], z: at[2], vx: v[0], vy: v[1], vz: v[2], vol, r, age: 0 });
    SAND_STATS.launched++;
  }

  update(dt: number) {
    const t0 = performance.now();
    this.updatePackets(dt);
    const T = SAND_PHYS, D = this.world.dig;
    this.slumpT = Math.max(0, this.slumpT - dt);
    if (this.measuring || D.measuring) return;
    // 崩れて移った砂山の跡が溜まったら取り除く（並びの上限に近づかない）
    if (D.goneN > 120) {
      const map = D.compact();
      if (map) {
        const old = [...this.active];
        this.active.clear();
        for (const [id, st] of old) if (id < map.length && map[id] >= 0) this.active.set(map[id], st);
        const om = [...this.moved];
        this.moved.clear();
        for (const [id, k] of om) if (id < map.length && map[id] >= 0) this.moved.set(map[id], k);
        SAND_STATS.compacts++;
      }
    }
    this.movedT += dt;
    if (this.movedT > 20 && this.idle) {
      this.movedT = 0;
      this.moved.clear();
    }
    // 道の終わりに着いた砂：まとめて 1 回の編集で積もらせる
    if (this.arrivals.length) {
      this.arrive();
      return;
    }
    this.t += dt;
    const every = Math.max(0.04, T.step / Math.max(0.1, T.slide));
    if (this.t < every) return;
    const tick = Math.min(this.t, every * 2);
    this.t = 0;
    // 積もる砂（落ちてきた粒・返す砂）が先
    if (this.deposits.length) {
      this.deposit(this.deposits.shift()!);
    } else if (this.active.size) {
      this.idleT = 0;
      this.flowTick(tick);
    } else {
      this.idleT += tick;
      // 返す砂が余っていれば、最後に積もった所（無ければカニのそば）へ
      if (this.pool - this.transit() >= Math.max(SAND.minPlace, 0.04) && this.idleT > 1.5 && !this.packets.length) {
        this.idleT = 0;
        const k = this.keepOut()[0];
        const s = this.lastSpot ?? (k ? [k.x + 1.1, k.y, k.z + 0.4] as V3 : null);
        // （上から粒の塊として降らせる：地形に突然現れない。量は 1 つの砂山（rMax）まで。降っている間は packet の量として数える）
        if (s) {
          const v = Math.min(this.pool - this.transit(), FILL.aboveK * (4 / 3) * Math.PI * FILL.rMax ** 3);
          const g = this.world.sandSurfaceBelow(s[0], s[1] + 1, s[2]);
          this.pool -= v;
          this.launch([s[0], g + 1.0, s[2]], [0, 0, 0], v, Math.min(FILL.rMax, Math.cbrt(v / (FILL.aboveK * (4 / 3) * Math.PI))));
        }
      }
    }
    const ms = performance.now() - t0;
    SAND_STATS.flowMs += ms;
    SAND_STATS.maxFlowMs = Math.max(SAND_STATS.maxFlowMs, ms);
  }

  private updatePackets(dt: number) {
    const T = SAND_PHYS, w = this.world;
    const f = [0, 0, 0];
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const p = this.packets[i];
      p.age += dt;
      if (p.path) {
        if (this.followPath(p, dt)) {
          this.packets.splice(i, 1);
          this.arrivals.push(p);
        }
        continue;
      }
      const under = p.y < TANK.waterY;
      const g = under ? T.gWater : T.gAir, k = under ? T.dragW : 0.05;
      p.vy += (-g - k * p.vy) * dt;
      // 水平：水の抵抗で止まり、水流に流される
      if (under) {
        currentAt(p.x, p.y, p.z, f);
        const kk = 1 - Math.exp(-dt * k);
        p.vx += (f[0] * T.current - p.vx) * kk;
        p.vz += (f[2] * T.current - p.vz) * kk;
      }
      let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
      const ny = p.y + p.vy * dt;
      // 横は物を貫かない（壁・ガラス・物の側面に当たったら横の速さを捨てて真下へ）
      if (w.sandContact(nx, p.y, nz) < 0.02 || nx < TANK.minX + 0.15 || nx > TANK.maxX - 0.15 || nz < TANK.minZ + 0.15 || nz > TANK.maxZ - 0.15) {
        nx = p.x;
        nz = p.z;
        p.vx = p.vz = 0;
      }
      const gnd = w.sandSurfaceBelow(nx, p.y + 0.02, nz);
      if (ny <= gnd + 0.02 || p.age > 6) {
        this.packets.splice(i, 1);
        this.pool += p.vol;
        SAND_STATS.landed++;
        const at: V3 = [nx, gnd, nz];
        // （近くに積もる待ちがあればまとめる）
        if (!this.deposits.some((q) => Math.hypot(q[0] - at[0], q[2] - at[2]) < 0.35)) this.deposits.push(at);
        stir('sandLand', at[0], at[1] + 0.03, at[2], Math.min(1.4, 0.35 + Math.hypot(p.vx, p.vy, p.vz) * 0.25), { dir: [p.vx, p.vy, p.vz], terrain: true });
        continue;
      }
      p.x = nx;
      p.y = ny;
      p.z = nz;
    }
  }

  /** 積もる：返す砂（pool）を at（面の点）に通常の砂山として盛る（真下へ落とすだけ。転がるのは後から） */
  private deposit(at: V3) {
    const w = this.world, D = w.dig;
    const v = this.pool - this.transit();
    if (v < SAND.minPlace) return;
    // 積もる量から半径を決めて、真下の面に 1 つの砂山として積もらせる（2026-12-05：以前は盛る処理（placeDetached）で最小の砂山を
    // 1 回ずつ置き、余った砂が 2 秒ごとに小さな塊として現れ続けた）。転がるのは置いた後（この砂山も動く砂へ入れる）
    const g = w.sandSurfaceBelow(at[0], at[1] + 0.6, at[2]);
    const x = at[0], z = at[2];
    let r = Math.min(FILL.rMax, Math.cbrt(v / (FILL.aboveK * (4 / 3) * Math.PI)));
    r = Math.min(r, keepOutMaxR(this.keepOut(), FILL.rMax)([x, g, z], [x, g, z], r));
    if (r < FILL.rMin * 0.5 || !sandCanRest(w, x, g, z) || D.prims.length >= DIG.maxPrims) {
      // （置けない所・カニの上：少しずらして次の回に）
      if (Math.random() < 0.7) {
        const a = Math.random() * Math.PI * 2, nx = at[0] + Math.cos(a) * 0.6, nz = at[2] + Math.sin(a) * 0.6;
        this.deposits.push([nx, w.sandSurfaceBelow(nx, at[1] + 0.6, nz), nz]);
      } else this.lastSpot = null;
      return;
    }
    D.beginEdit();
    const id = D.addLoose([x, restCenterY(w, x, g, z, r), z], r);
    if (!this.active.has(id)) this.active.set(id, { moves: 0, holds: 0 });
    this.lastSpot = [x, g, z];
    this.measure();
  }

  private measure() {
    this.measuring = true;
    // （格子はカニの編集・砂の見直しと同じ 0.12：粗くすると見直しとの差が数 % 残った）
    this.world.startMeasureEdit((v) => {
      this.measuring = false;
      this.pool -= v;
    });
    this.onChange();
  }

  /** 流れている途中の砂の見積もり（pool のうち、これから積もる分） */
  private transit(): number {
    let v = 0;
    for (const p of this.packets) if (p.land) v += p.land.est;
    for (const p of this.arrivals) if (p.land) v += p.land.est;
    return v;
  }

  /**
   * 1 回の流れる処理（2026-12-05 作り直し）：低い砂山から、近いもの（2.2 m 以内）を調べる。
   * - 下から支えられていない（looseHang：見えている下半分の多くが宙）→ 宙に出ている側から落ちて、止まる所まで
   * - 支えられている → 上の面から止まる所までの道（restPath：安息角より急に下がる向き・水流）。道の終わりが今の所から
   *   ほとんど離れていなければ止まっている（active から外す。外から変化が加わるまで何も計算しない）
   * 動く砂山は、いったん形から取り除き（removeLoose）、粒の流れ（path の packet）として道をたどって、終わりに積もる（arrive）。
   * 以前は 0.18 m ずつ 0.12 秒ごとに砂山そのものを動かしていた（1 歩ごとに地形の作り直し・量の測り直し。粘土の塊が少しずつ
   * 動くように見え、まわりの砂山を調べ直す連鎖で長く続いた）。地形の編集は、動く砂山 1 つにつき 2 回（取り除く・積もる）だけ
   */
  private flowTick(_tick: number) {
    const T = SAND_PHYS, w = this.world, D = w.dig;
    SAND_STATS.flowTicks++;
    const list: { id: number; y: number; c: V3 }[] = [];
    for (const id of [...this.active.keys()]) {
      const p = D.prims[id];
      if (!p || p.gone || !p.fill || p.fixed) {
        this.active.delete(id);
        continue;
      }
      list.push({ id, y: p.min[1], c: [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2] });
    }
    if (!list.length) return;
    list.sort((a, b) => a.y - b.y);
    const anc = list[0].c;
    const maxMove = Math.max(1, Math.round(T.collapseMax)), maxCheck = maxMove * 3;
    const keep = this.keepOut();
    let moved = 0, checked = 0;
    D.beginEdit();
    const surf = (x: number, y: number, z: number) => w.sandSurfaceBelow(x, y, z);
    const ok = (x: number, g: number, z: number) => sandCanRest(w, x, g, z);
    const tb = performance.now();
    for (const it of list) {
      if (moved >= maxMove || checked >= maxCheck || (checked > 0 && performance.now() - tb > T.flowMs)) break;
      if (Math.hypot(it.c[0] - anc[0], it.c[2] - anc[2]) > 2.2) continue;
      const st = this.active.get(it.id)!;
      const p = D.prims[it.id];
      checked++;
      SAND_STATS.flowChecks++;
      const c = it.c, a: V3 = [...p.a], b: V3 = [...p.b], r = p.r;
      const pushAt = (x: number, g: number, z: number, out: number[]) => {
        currentAt(x, g + r * 0.5, z, out);
        const sp = Math.hypot(out[0], out[2]) * T.current;
        out[3] = Math.max(0, (sp - 0.35) / 0.8);
      };
      // 止まる所までの道（自分を隠した形で）
      const plan = D.withHidden(it.id, (): { path: V3[]; kind: 'fall' | 'slide' } | null => {
        const h = looseHang(w, a, b, r);
        if ((h.bottom && h.hang >= 0.5) || h.hang >= 0.75) {
          // 宙に出ている側の縁から落ちる（壁・物の側面・下面から離れる）
          const ex = c[0] + h.dir[0] * r * 0.8, ez = c[2] + h.dir[1] * r * 0.8, ey = c[1] - r * 0.3;
          const g = surf(ex, ey, ez);
          if (ey - g > T.maxDrop + 2 || !ok(ex, g, ez)) return null;
          const tail = restPath(surf, ex, g, ez, ok, T.maxSteps, pushAt, tb + T.flowMs);
          return { path: [[c[0], c[1] + r * FILL.sink, c[2]], [ex, ey, ez], ...tail], kind: 'fall' };
        }
        const g0 = surf(c[0], c[1] + r + 0.3, c[2]);
        // （上に別の砂山・物が載っている：埋まっている砂山は、下の支えがある限り動かない）
        if (g0 > c[1] + r * FILL.sink + r * 0.35) return null;
        const path = restPath(surf, c[0], g0, c[2], ok, T.maxSteps, pushAt, tb + T.flowMs);
        const e = path[path.length - 1];
        // （ほとんど動かない：止まっている。しきい値があるので、わずかな傾きの差で行き来しない）
        if (Math.hypot(e[0] - c[0], e[2] - c[2]) < 0.16 && g0 - e[1] < 0.12) return null;
        return { path, kind: 'slide' };
      });
      // 止まった・行き来の上限（同じ砂が流れ着いては流れるのを続けない）
      if (!plan || st.moves >= 8) {
        this.active.delete(it.id);
        continue;
      }
      const e = plan.path[plan.path.length - 1];
      // 止まる先がカニ・仲間・挟める物に重なる：その間は待つ（どいたら動く。長くは待たない）
      if (keep.some((q) => Math.hypot(e[0] - q.x, e[1] - q.y, e[2] - q.z) < q.r + r * 0.8)) {
        SAND_STATS.holds++;
        if (++st.holds > 8) this.active.delete(it.id);
        continue;
      }
      // 取り除いて、粒の流れとして道をたどる（形は両端の差を保つ）
      const oldMin: V3 = [...p.min], oldMax: V3 = [...p.max];
      const hw: V3 = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2];
      // （運ぶ量の見積もり：下が深い砂・物に埋まっていれば見えている分（aboveK）、薄い物の上・宙に出ていれば全部）
      const est = fillVolume(r, Math.hypot(hw[0], hw[1], hw[2])) * (D.withHidden(it.id, () => w.sandContact(c[0], c[1] - r * 0.9, c[2]) < 0.01) ? FILL.aboveK : 0.95);
      D.removeLoose(it.id);
      this.active.delete(it.id);
      this.moved.delete(it.id);
      const s0 = plan.path[0];
      this.packets.push({ x: s0[0], y: s0[1], z: s0[2], vx: 0, vy: 0, vz: 0, vol: 0, r, age: 0, path: plan.path, pi: 1, land: { a: [-hw[0], 0, -hw[2]], b: [hw[0], 0, hw[2]], r, est, moves: st.moves + 1 } });
      moved++;
      this.lastSpot = [e[0], e[1], e[2]];
      if (plan.kind === 'fall') {
        SAND_STATS.falls++;
        SAND_STATS.collapses++;
      } else SAND_STATS.slides++;
      // 上・まわりに載っていた砂山を調べ直す（崩落の連鎖）
      this.activateBox(oldMin, oldMax, T.chain);
      stir(plan.kind === 'fall' ? 'collapse' : 'slide', c[0], c[1] + r * 0.6, c[2], plan.kind === 'fall' ? 0.7 : 0.35, { dir: [e[0] - c[0], e[1] - c[1], e[2] - c[2]], terrain: true });
    }
    if (moved > 0) this.measure();
    else D.endEdit();
  }

  /**
   * 粒の流れが道をたどる（返り値 = 道の終わりに着いた）。次の点より高い所にいれば重力で落ち（水中は抵抗で終端の速さ）、
   * 面に沿う所は斜面を流れる速さ（slide）で進む
   */
  private followPath(p: SandPacket, dt: number): boolean {
    const T = SAND_PHYS, path = p.path!;
    if (p.age > 8) return true;
    let left = dt;
    for (let k = 0; k < 4 && left > 1e-4; k++) {
      const q = path[p.pi!];
      if (!q) return true;
      const dx = q[0] - p.x, dz = q[2] - p.z, h = Math.hypot(dx, dz);
      const under = p.y < TANK.waterY;
      if (p.y > q[1] + 0.06 + h * 0.6) {
        // 落ちる（横へは少しだけ寄る）
        const g = under ? T.gWater : T.gAir, kd = under ? T.dragW : 0.05;
        p.vy += (-g - kd * p.vy) * left;
        const ny = Math.max(q[1], p.y + p.vy * left);
        const mh = Math.min(h, T.slide * 0.5 * left);
        p.vx = h > 1e-4 ? (dx / h) * T.slide * 0.5 : 0;
        p.vz = h > 1e-4 ? (dz / h) * T.slide * 0.5 : 0;
        if (h > 1e-4) {
          p.x += (dx / h) * mh;
          p.z += (dz / h) * mh;
        }
        p.y = ny;
        left = 0;
        break;
      }
      // 面に沿って流れる
      const L = Math.hypot(h, q[1] - p.y), sp = T.slide;
      const go = Math.min(L, sp * left);
      if (L > 1e-4) {
        p.vx = ((q[0] - p.x) / L) * sp;
        p.vy = ((q[1] - p.y) / L) * sp;
        p.vz = ((q[2] - p.z) / L) * sp;
        p.x += ((q[0] - p.x) / L) * go;
        p.y += ((q[1] - p.y) / L) * go;
        p.z += ((q[2] - p.z) / L) * go;
      }
      left -= go / sp;
      if (go >= L - 1e-4) {
        p.pi!++;
        if (p.pi! >= path.length) return true;
      }
    }
    return false;
  }

  /** 道の終わりに着いた砂を、1 回の編集でまとめて積もらせる（止まる所の面に、取り除いた砂山と同じ形。pool の余り・足りない分で少し大きさを変える） */
  private arrive() {
    const w = this.world, D = w.dig, keep = this.keepOut();
    D.beginEdit();
    let n = 0;
    const later: SandPacket[] = [];
    // （この中の見積もり以外に pool に残っている砂：重なり・底へ埋まった分の差。積もる砂山の大きさで返す）
    const spare = this.pool - this.transit(), share = spare / Math.max(1, this.arrivals.length);
    for (const p of this.arrivals.splice(0)) {
      const L = p.land!, path = p.path!, e = path[path.length - 1];
      const x = e[0], z = e[2];
      const g = w.sandSurfaceBelow(x, e[1] + 0.25, z);
      // 大きさ：運んでいる量（est）+ pool の余りの分け前を、載る所で見える量（深い支え = aboveK・薄い支え = ほぼ全部）で割り戻す
      const thin = restCenterY(w, x, g, z, L.r) > g - L.r * FILL.sink + 0.01;
      const vis = fillVolume(L.r, Math.hypot(L.b[0], L.b[2])) * (thin ? 0.95 : FILL.aboveK);
      let r = L.r * Math.cbrt(Math.max(0.5, Math.min(2.5, (L.est + share) / Math.max(1e-3, vis))));
      r = Math.min(FILL.rMax, r, keepOutMaxR(keep, FILL.rMax)([x, g, z], [x, g, z], r));
      if (r < FILL.rMin * 0.5 || !sandCanRest(w, x, g, z) || D.prims.length >= DIG.maxPrims) {
        // （カニがいる・置けない：少し待つ。待ちきれなければ返す砂へ（近くに積もる））
        if ((p.hold = (p.hold ?? 0) + 1) < 20 && r < FILL.rMin * 0.5) later.push(p);
        else this.deposits.push([x, g, z]);
        continue;
      }
      const cy = restCenterY(w, x, g, z, r);
      const id = D.addLoose([x + L.a[0], cy, z + L.a[2]], r, [x + L.b[0], cy, z + L.b[2]]);
      this.moved.set(id, L.moves);
      if (!this.active.has(id) && this.active.size < 600) this.active.set(id, { moves: L.moves, holds: 0 });
      n++;
      SAND_STATS.landed++;
      stir('sandLand', x, g + 0.03, z, 0.35 + Math.min(0.6, r), { dir: [p.vx, p.vy, p.vz], terrain: true });
    }
    this.arrivals.push(...later);
    if (n) this.measure();
    else D.endEdit();
  }

  /**
   * 底砂（元の底床）の崩れ：カニが上の開いた穴を掘った直後（いまの編集の中で呼ぶ。測るのは呼ぶ側）。c = 掘った空洞の中心・r = 半径。
   * 穴の縁（まわり 4 方向）の面が、底砂の安息角（repose と 88° の間を baseCrumble で決める）より急に落ち込んでいれば、いちばん急な所の
   * 縁を少し削り（空洞の球）、同じくらいの通常の砂山を穴の側へ足す（あとは SandFlow が穴の底へ流す）。返り値 = 崩した数（0 か 1）
   */
  slump(c: readonly number[], r: number): number {
    const T = SAND_PHYS, w = this.world, D = w.dig;
    if (!sandFlowOn() || T.baseCrumble <= 0.01 || this.slumpT > 0 || D.prims.length > DIG.maxPrims - 100) return 0;
    if (Math.random() > 0.35 + T.baseCrumble) return 0;
    // 上が開いている穴だけ（トンネル・巣穴の天井は崩さない）
    const top = w.sandSurfaceBelow(c[0], c[1] + r + 1.4, c[2]);
    if (top > c[1] + r * 0.5) return 0;
    const ang = T.repose + (88 - T.repose) * (1 - Math.min(1, T.baseCrumble));
    const tanB = Math.tan((Math.min(85, ang) * Math.PI) / 180);
    const a0 = Math.random() * Math.PI * 2;
    let best: { x: number; z: number; g: number; ix: number; iz: number; s: number } | null = null;
    for (let k = 0; k < 4; k++) {
      const a = a0 + (k * Math.PI) / 2, ux = Math.cos(a), uz = Math.sin(a);
      // 中心から外へ 0.15 ごとに面の高さ（上から）。外の点が砂の面で、内の点より急に高い所
      let prev: { x: number; z: number; g: number } | null = null;
      for (let s = r * 0.5; s <= r + 0.5; s += 0.15) {
        const x = c[0] + ux * s, z = c[2] + uz * s;
        const g = w.sandSurfaceBelow(x, c[1] + r + 1.4, z);
        if (prev) {
          const sl = (g - prev.g) / 0.15;
          if (sl > tanB && (!best || sl > best.s) && g > c[1] && w.surfaceMaterial(x, g - 0.03, z) === 'sand' && sandCanRest(w, prev.x, prev.g, prev.z)) best = { x, z, g, ix: prev.x, iz: prev.z, s: sl };
        }
        prev = { x, z, g };
      }
    }
    if (!best) return 0;
    const rs = 0.2;
    // 縁を削る（空洞の球の中心は面の少し下）→ 穴の側の面へ通常の砂山（削った量と同じくらい：体積は測る）
    if (!D.carveSphere([best.x, best.g - rs * 0.35, best.z], rs)) return 0;
    const ig = w.sandSurfaceBelow(best.ix, best.g + 0.2, best.iz);
    const fr = rs * 0.85;
    if (D.fillClip(best.ix, ig - fr * FILL.sink, best.iz) > -FILL.rMin * 0.5) return 0;
    D.addLoose([best.ix, ig - fr * FILL.sink + 0.05, best.iz], fr);
    this.activateBox([best.ix - 0.5, ig - 1, best.iz - 0.5], [best.ix + 0.5, best.g + 0.5, best.iz + 0.5], 0.1);
    this.slumpT = 0.45;
    SAND_STATS.slumps++;
    stir('collapse', best.x, best.g, best.z, 0.7, { dir: [best.ix - best.x, -0.5, best.iz - best.z], terrain: true });
    return 1;
  }

  /** 水流の中の通常の砂山を、ときどき調べ直す（流れが強ければ運ばれる） */
  touchCurrents(boxes: readonly { min: readonly number[]; max: readonly number[] }[]) {
    for (const b of boxes) this.activateBox(b.min, b.max, 0);
  }
}
