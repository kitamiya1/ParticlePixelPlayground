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
import { DIG, FILL, type FillEnv } from './AquariumDig';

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
  /** 1 回の編集で落とす砂山の数の上限 */
  collapseMax: 10,
};

const DIRS: readonly [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2],
];

/** 測った回数（自動検証・表示用） */
export const SAND_STATS = { rests: 0, rolled: 0, rollSteps: 0, restMs: 0, maxRestMs: 0, collapses: 0, collapseChecks: 0 };

/**
 * 通常の砂が止まる所：(x, y, z)（面のすぐ外の点）から真下の面 surf へ落とし、安息角より急に下がる向きへ転がす。
 * 返り値 = 止まった面の点 [x, 面の高さ, z]（落ちる先が遠すぎれば null）
 */
export function restSpot(surf: (x: number, y: number, z: number) => number, x: number, y: number, z: number, ok?: (x: number, g: number, z: number) => boolean): V3 | null {
  const t0 = performance.now();
  const T = SAND_PHYS, tanR = Math.tan((Math.max(5, Math.min(80, T.repose)) * Math.PI) / 180);
  const scales = [T.scale0, T.scale1, T.scale2];
  let g = surf(x, y, z);
  SAND_STATS.rests++;
  if (y - g > T.maxDrop) return null;
  let steps = 0;
  for (; steps < T.maxSteps; steps++) {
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
    if (!down.length) break;
    down.sort((a, b) => b.s - a.s);
    let moved: V3 | null = null;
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
      moved = [nx, ng, nz];
      break;
    }
    // （どの向きへも進めない：まわりより低い小さなくぼみ・置けない所の手前。そこで止まる＝行ったり来たりしない）
    if (!moved) break;
    const [nx, ng, nz] = moved;
    x = nx;
    z = nz;
    g = ng;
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
  env.rest = (p) => restSpot((x, y, z) => w.sandSurfaceBelow(x, y, z), p[0], p[1], p[2], (x, g, z) => sandCanRest(w, x, g, z));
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
