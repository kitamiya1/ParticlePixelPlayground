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
import { stir } from './AquaStir';
import { DIG, FILL, SAND, fillVolume, type FillEnv } from './AquariumDig';
import { qrot, type Prop } from './AquaGrab';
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
  /** 照準から通常砂を直接盛るときに許す落差（m） */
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
export function restStep(surf: (x: number, y: number, z: number) => number, x: number, g: number, z: number, ok?: (x: number, g: number, z: number) => boolean, push?: readonly number[] | null, maxDrop = SAND_PHYS.maxDrop): V3 | null {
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
      if (ng > g + 0.03 + 0.05 * Math.min(1, push[3]) || g - ng > maxDrop || (ok && !ok(nx, ng, nz))) continue;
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
    if (g - ng > maxDrop || (ok && !ok(nx, ng, nz))) continue;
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
    const m = restStep(surf, x, g, z, ok, pp, TANK.topY);
    if (!m) break;
    let back = false;
    for (let i = 0; i < pts.length - 1 && !back; i++) back = Math.hypot(pts[i][0] - m[0], pts[i][2] - m[2]) < 0.09 && Math.abs(pts[i][1] - m[1]) < 0.12;
    if (back) break;
    [x, g, z] = m;
    pts.push(m);
  }
  return pts;
}

/** 薄い支持面では砂山の中心を持ち上げ、下面への突き出しを抑える。 */
function restCenter(w: SandWorld, x: number, g: number, z: number, cap: number, lift = -FILL.sink): (r: number) => number {
  let depth = 0.025;
  while (depth < cap * 1.37 && w.sandContact(x, g - depth, z) < 0.005) depth += 0.035;
  return (r) => g + Math.max(r * lift, r * 0.92 - depth);
}

/** 砂の物理が使う世界の形（AquariumWorld） */
export interface SandWorld {
  readonly dig: import('./AquariumDig').DigField;
  /** 最新の地形と物体の、真下の最初の上面 */
  sandSurfaceBelow(x: number, y: number, z: number): number;
  /** 同じ形の距離（負 = 中） */
  sandContact(x: number, y: number, z: number, loose?: (id: number) => boolean): number;
  sandTop(x: number, y: number, z: number, min: number, loose?: (id: number) => boolean): number;
  contactSurfaceBelow(x: number, y: number, z: number): number;
  sandSolid(x: number, y: number, z: number, view?: import('./AquariumDig').DigView): number;
}

/**
 * 盛るときの FillEnv（呼ぶ側：カニ・滝・死んだ個体の砂を返す）。
 * fixed = 固めた砂（砂の固化の能力）：今までどおり盛った所に固定する。通常の砂：照準の表示は軽い判定（settle：真下の面まで落とす）、
 * 実際に盛るときは restSpot で止まる所を決める（rest）
 */
export function sandFillEnv(w: SandWorld, fixed: boolean, topMax?: number, flow = sandFlowRef.cur): FillEnv {
  const env: FillEnv = { topMax, fixed, surf: (x, y, z) => w.contactSurfaceBelow(x, y, z), solid: (x, y, z) => w.sandSolid(x, y, z, 'latest') };
  if (fixed) return env;
  env.settle = (c, r, n) => {
    const hn = Math.hypot(n[0], n[2]);
    const bx = c[0] + (hn > 0.3 ? (n[0] / hn) * r * 0.5 : 0), bz = c[2] + (hn > 0.3 ? (n[2] / hn) * r * 0.5 : 0);
    if (Number.isFinite(w.sandTop(c[0], c[1] + r * 0.6, c[2], c[1] - r - 0.035))) return c;
    const g = w.sandSurfaceBelow(bx, c[1], bz);
    if (c[1] - g > SAND_PHYS.maxDrop) return null;
    return [bx, g - r * FILL.sink, bz];
  };
  // （時間をかけて流れるとき：真下の面へ落とすだけ。転がるのは置いた後に SandFlow が少しずつ）
  const steps = sandFlowOn(flow) ? 0 : SAND_PHYS.maxSteps;
  env.rest = (p) => restSpot((x, y, z) => w.sandSurfaceBelow(x, y, z), p[0], p[1], p[2], (x, g, z) => sandCanRest(w, x, g, z), steps);
  return env;
}

/** 通常の砂山の中心を置ける所か（面の点 (x, g, z)。水槽の中・打ち切り（ガラス・管の区画・発見物・底）から離れている） */
export function sandCanRest(w: SandWorld, x: number, g: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = w.dig.tank;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
  return w.dig.fillClip(x, g - FILL.rMin * FILL.sink, z) <= -FILL.rMin * 0.5;
}

/**
 * 掘った範囲（min〜max。dig.editBox）のまわりの通常の砂山のうち、支えを失ったものを落ちる先へ移す（いまの編集の中で行う：
 * 呼ぶ側の測る処理が、掘った量と崩れて移った量をまとめて測る）。返り値 = 落とした数。onFall(落ちた先の中心, 半径)
 */
export function collapseLoose(w: SandWorld, min: readonly number[], max: readonly number[], onFall?: (c: V3, r: number) => void, flow = sandFlowRef.cur): number {
  if (!SAND_PHYS.collapse) return 0;
  // 時間をかけて流れる（SandFlow）：まわりの通常の砂山を「動くかもしれない」に入れるだけ（落ちる・流れるのは次のフレームから）
  if (flow && sandFlowOn(flow)) {
    flow.activateBox(min, max);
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
    if (nc[0] < D.tank.minX || nc[0] > D.tank.maxX || nc[2] < D.tank.minZ || nc[2] > D.tank.maxZ || D.prims.length >= DIG.maxPrims) continue;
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

/** 時間をかけて流れる処理（main が作る）。無ければ PR #48 の方式 */
export const sandFlowRef: { cur: SandFlow | null } = { cur: null };

export function sandFlowOn(flow = sandFlowRef.cur): boolean {
  return !!flow && SAND_PHYS.flow >= 0.5;
}

/** 宙を落ちている砂のかたまり（見た目は粒の列：AquaSiltFx）。 */
export interface SandPacket {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  vol: number;
  r: number;
  age: number;
  path?: V3[];
  pi?: number;
  revision?: number;
  land?: { half: V3; moves: number };
}

type Keep = { x: number; y: number; z: number; r: number }[];
const MAX_PACKETS = 24;
const NO_LOOSE = () => false;
const center = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

export class SandFlow {
  readonly packets: SandPacket[] = [];
  /** 支持・傾き・水流を調べ直す砂山。変更イベントまで休止する。 */
  readonly active = new Map<number, number>();
  /** 計量格子に収まらなかった量。次回の堆積に含める。 */
  get pool(): number { return this.world.looseSandRemainder; }
  set pool(v: number) { this.world.looseSandRemainder = v; }
  private readonly arrivals: SandPacket[] = [];
  private readonly emitStir: typeof stir;
  private readonly moved = new Map<number, number>();
  private t = 0;
  private idleT = 0;
  private measuring = false;
  private slumpT = 0;
  private restored = 0;

  constructor(private readonly world: AquariumWorld, private readonly onChange: () => void, private readonly keepOut: () => Keep = () => [], emitStir: typeof stir = stir) {
    this.emitStir = emitStir;
  }

  /** 落下・滑走中、着地待ち、計量差を通算して保存する。 */
  get owed(): number {
    let v = this.pool + this.restored;
    for (const p of this.packets) v += p.vol;
    for (const p of this.arrivals) v += p.vol;
    return Math.abs(v) < 1e-9 ? 0 : v;
  }

  restoreOwed(v: number) {
    this.packets.length = this.arrivals.length = 0;
    const saved = Number.isFinite(v) ? v : 0;
    this.restored = saved >= SAND.minPlace ? saved : 0;
    this.pool = saved - this.restored;
  }

  /** 変更範囲の通常砂を起こし、崩落した砂の近傍へ順に伝える。 */
  activateBox(min: readonly number[], max: readonly number[], margin = 0.35, continued = false) {
    const ids = this.world.dig.loosePrimsIn(
      [min[0] - margin, min[1] - margin, min[2] - margin], [max[0] + margin, max[1] + margin, max[2] + margin],
    );
    for (const id of ids) {
      if (!continued) this.moved.delete(id);
      this.active.set(id, this.moved.get(id) ?? 0);
    }
  }

  private pushWait = 0;

  /** 転がる物の前縁が砂面を横切ると、薄く削った砂を同じ流れに渡す。 */
  pushBed(pr: Prop) {
    const w = this.world, D = w.dig;
    const [vx, , vz] = pr.v, speed = Math.hypot(vx, vz);
    if (this.pushWait > 0 || this.measuring || D.measuring || !pr.contact || speed < 0.35 || pr.mass * speed < 1.2) return;
    const points = pr.samples, r = Math.min(0.17, 0.07 + pr.mass * speed * 0.006);
    let best: V3 | null = null, reach = 0;
    for (let i = 0; i < points.length; i += 3) {
      const d = qrot(pr.q, points[i], points[i + 1], points[i + 2]);
      const ahead = d[0] * vx + d[2] * vz;
      if (ahead <= reach) continue;
      const [x, y, z] = d.map((v, k) => v + pr.p[k]);
      const h = w.groundAt(x, z);
      if (Math.abs(y - h) > 0.16 || w.sandSolid(x, y, z, 'latest') > -0.018) continue;
      best = [x, y, z];
      reach = ahead;
    }
    if (!best) return;
    const [x, y, z] = best;
    D.beginEdit();
    if (!D.carveSphere(best, r)) { D.endEdit(); return; }
    this.pushWait = 0.2;
    this.measure(v => {
      if (v >= -1e-9) return;
      const tx = x + vx / speed * r, tz = z + vz / speed * r;
      const top = w.sandSurfaceBelow(tx, y + r + 0.1, tz);
      this.launch([tx, Math.max(y, top) + 0.12, tz], [vx * 0.35, 0.28, vz * 0.35], -v, r);
      this.activateBox([x - r, y - r, z - r], [x + r, y + r, z + r]);
      this.emitStir('objectDrag', x, y, z, Math.min(1.4, pr.mass * speed * 0.15), { dir: [vx, 0.3, vz], terrain: true });
      this.onChange();
    });
  }

  get idle(): boolean {
    return !this.active.size && !this.packets.length && !this.arrivals.length && !this.restored;
  }

  get waiting(): number {
    return this.arrivals.length;
  }

  launch(at: readonly number[], v: readonly number[], vol: number, r: number) {
    const p: SandPacket = { x: at[0], y: at[1], z: at[2], vx: v[0], vy: v[1], vz: v[2], vol, r, age: 0 };
    if (this.packets.length < MAX_PACKETS) {
      this.packets.push(p);
      SAND_STATS.launched++;
      return;
    }
    const near = this.packets.find((q) => !q.path && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 0.35);
    if (near) near.vol += vol;
    else {
      p.y = this.world.sandSurfaceBelow(p.x, p.y, p.z);
      this.arrivals.push(p);
    }
  }

  update(dt: number) {
    const T = SAND_PHYS, D = this.world.dig;
    this.slumpT = Math.max(0, this.slumpT - dt);
    this.pushWait = Math.max(0, this.pushWait - dt);
    if (this.idle && !this.moved.size && !this.measuring && D.goneN <= 120) return;
    const t0 = performance.now();
    this.updatePackets(dt);
    if (!this.measuring && !D.measuring) {
      if (D.goneN > 120) {
        const map = D.compact();
        if (map) {
          for (const state of [this.active, this.moved]) {
            const old = [...state];
            state.clear();
            for (const [id, value] of old) if (id < map.length && map[id] >= 0) state.set(map[id], value);
          }
          SAND_STATS.compacts++;
        }
      }
      this.t += dt;
      this.idleT = this.idle ? this.idleT + dt : 0;
      if (this.idleT > 20) this.moved.clear();
      if (this.t >= Math.max(0.04, T.step / Math.max(0.1, T.slide))) {
        this.t = 0;
        const k = this.restored ? this.keepOut()[0] : undefined;
        if (k) {
          this.launch([k.x + 1.1, k.y + 0.5, k.z + 0.4], [0, 0, 0], this.restored, FILL.rMin);
          this.restored = 0;
        }
        if (!this.arrive() && this.active.size && T.flow >= 0.5) this.flowTick();
      }
    }
    if (!this.idle) {
      const ms = performance.now() - t0;
      SAND_STATS.flowMs += ms;
      SAND_STATS.maxFlowMs = Math.max(SAND_STATS.maxFlowMs, ms);
    }
  }

  private updatePackets(dt: number) {
    const T = SAND_PHYS, w = this.world;
    if (!this.packets.length) return;
    const f = [0, 0, 0];
    for (let i = this.packets.length - 1; i >= 0; i--) {
      const p = this.packets[i], old: V3 = [p.x, p.y, p.z];
      p.age += dt;
      if (p.path) {
        const ended = this.followPath(p, dt);
        const stale = p.revision !== w.dig.revision;
        const d = stale ? w.sandContact(p.x, p.y, p.z) : (w.dyn?.sandDist?.(p.x, p.y, p.z) ?? w.dyn?.dist(p.x, p.y, p.z) ?? Infinity);
        if (d < -0.012 && w.sandContact(...old) >= -0.012) {
          // 変更された区間への進入を止め、通れた位置から落下を再開する。
          [p.x, p.y, p.z] = old;
          p.path = undefined;
          p.vx = p.vz = 0;
          p.vy = Math.min(0, p.vy);
        } else if (ended) {
          this.packets.splice(i, 1);
          this.arrivals.push(p);
        }
        continue;
      }
      const under = p.y < this.world.dig.tank.waterY;
      const g = under ? T.gWater : T.gAir, k = under ? T.dragW : 0.05;
      p.vy += (-g - k * p.vy) * dt;
      if (under) {
        w.currents.currentAt(p.x, p.y, p.z, f);
        const kk = 1 - Math.exp(-dt * k);
        p.vx += (f[0] * T.current - p.vx) * kk;
        p.vz += (f[2] * T.current - p.vz) * kk;
      }
      let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
      const ny = p.y + p.vy * dt;
      if (nx < this.world.dig.tank.minX + 0.04 || nx > this.world.dig.tank.maxX - 0.04 || nz < this.world.dig.tank.minZ + 0.04 || nz > this.world.dig.tank.maxZ - 0.04 ||
          (w.sandContact(nx, p.y, nz) < -0.015 && w.sandContact(p.x, p.y, p.z) >= -0.015)) {
        nx = p.x;
        nz = p.z;
        p.vx = p.vz = 0;
      }
      const gnd = p.vy <= 0 ? w.sandTop(nx, p.y + 0.018, nz, ny - 0.022) : -Infinity;
      p.x = nx;
      p.z = nz;
      p.y = Number.isFinite(gnd) ? gnd : ny;
      if (Number.isFinite(gnd) || ny < this.world.dig.tank.floorY + 0.25) {
        this.packets.splice(i, 1);
        this.arrivals.push(p);
      }
    }
  }

  private measure(apply: (v: number) => void) {
    this.measuring = true;
    this.world.startMeasureEdit((v) => {
      this.measuring = false;
      apply(v);
    });
    this.onChange();
  }

  /** 支持がより低い砂を経由して、底床・固定砂・実体の上面まで届くことを調べる。 */
  private supported(id: number, known: Map<number, boolean>): boolean {
    const cached = known.get(id);
    if (cached !== undefined) return cached;
    const w = this.world, p = w.dig.prims[id];
    if (!p || p.gone) return false;
    const c = center(p.a, p.b);
    const hasTop = (loose: (id: number) => boolean) => {
      const limit = p.r + 0.032, high = p.r * 0.62 + 0.025;
      for (const [x, y, z] of (p.a[0] === p.b[0] && p.a[2] === p.b[2] ? [c] : [c, p.a, p.b])) {
        if (Number.isFinite(w.sandTop(x, y + high, z, y - limit, loose))) return true;
      }
      return false;
    };
    const anchored = hasTop(NO_LOOSE) || hasTop((other) => {
      const q = w.dig.prims[other];
      const qy = (q.a[1] + q.b[1]) / 2;
      return qy < c[1] - 0.025 && q.max[1] >= p.min[1] - 0.08 &&
        q.min[0] < p.max[0] && q.max[0] > p.min[0] && q.min[2] < p.max[2] && q.max[2] > p.min[2] && this.supported(other, known);
    });
    known.set(id, anchored);
    return anchored;
  }

  private flowTick() {
    const T = SAND_PHYS, w = this.world, D = w.dig;
    const free = MAX_PACKETS - this.packets.length;
    if (free <= 0) return;
    SAND_STATS.flowTicks++;
    const list = [...this.active.keys()].sort((a, b) => (D.prims[a]?.min[1] ?? 0) - (D.prims[b]?.min[1] ?? 0));
    const anchor = list.find((id) => D.prims[id] && !D.prims[id].gone);
    const anc = anchor === undefined ? null : center(D.prims[anchor].a, D.prims[anchor].b);
    const maxMove = Math.min(free, Math.max(1, Math.round(T.collapseMax)));
    const known = new Map<number, boolean>(), started: { p: SandPacket; est: number }[] = [];
    const deadline = performance.now() + T.flowMs;
    const surf = (x: number, y: number, z: number) => w.sandSurfaceBelow(x, y, z);
    const ok = (x: number, g: number, z: number) => sandCanRest(w, x, g, z);
    let checked = 0;
    D.beginEdit();
    for (const id of list) {
      const p = D.prims[id];
      if (!p || p.gone || !p.fill || p.fixed) {
        this.active.delete(id);
        this.moved.delete(id);
        continue;
      }
      const c = center(p.a, p.b), r = p.r;
      if (anc && Math.hypot(c[0] - anc[0], c[2] - anc[2]) > 2.2) continue;
      if (started.length >= maxMove || checked >= maxMove * 3 || (checked && performance.now() >= deadline)) break;
      checked++;
      SAND_STATS.flowChecks++;
      const body = w.dyn?.fieldDist;
      const buried = body ? body.call(w.dyn, ...c, undefined, true) < -r * 0.25 : false;
      const supported = !buried && this.supported(id, known), moves = this.active.get(id)!;
      if (!supported && !buried && !T.collapse) {
        this.active.delete(id);
        continue;
      }
      const half: V3 = [(p.b[0] - p.a[0]) / 2, 0, (p.b[2] - p.a[2]) / 2];
      const pushAt = (x: number, g: number, z: number, out: number[]) => {
        w.currents.currentAt(x, g + r * 0.5, z, out);
        out[3] = Math.max(0, (Math.hypot(out[0], out[2]) * T.current - 0.35) / 0.8);
      };
      const path = supported ? D.withHidden(id, () => {
        if (moves >= 8) return [];
        const g = surf(c[0], c[1] + r + 0.04, c[2]);
        if (g > c[1] + r * (FILL.sink + 0.35)) return [];
        const path = restPath(surf, c[0], g, c[2], ok, T.maxSteps, pushAt, deadline);
        const e = path[path.length - 1];
        return Math.hypot(e[0] - c[0], e[2] - c[2]) < 0.16 && g - e[1] < 0.12 ? [] : path;
      }) : undefined;
      this.active.delete(id);
      if (path && path.length < 2) continue;
      const oldMin = [...p.min] as V3, oldMax = [...p.max] as V3;
      const at: V3 = path?.[0] ?? [c[0], c[1] + r * FILL.sink, c[2]];
      if (buried && body) {
        // 押し出された砂は、物の上面の外から既存の流れに戻す。
        const roof = Math.min(this.world.dig.tank.topY, at[1] + 4);
        while (at[1] < roof && body.call(w.dyn, ...at, undefined, true) < 0.045) at[1] += 0.12;
      }
      const [x, y, z] = at;
      D.removeLoose(id);
      this.moved.delete(id);
      known.clear();
      let vx = 0, vz = 0;
      if (!path && w.sandContact(x, y, z) < -0.01) {
        const n = w.contactNormal(x, y, z);
        vx = n[0] * 0.6;
        vz = n[2] * 0.6;
      }
      const packet: SandPacket = { x, y, z, vx, vy: 0, vz, vol: 0, r, age: 0, path, pi: 1, land: { half, moves: supported ? moves + 1 : 0 } };
      started.push({ p: packet, est: fillVolume(r, Math.hypot(half[0], half[2])) * (supported ? FILL.aboveK : 1) });
      this.activateBox(oldMin, oldMax, T.chain, true);
      if (path) SAND_STATS.slides++;
      else {
        SAND_STATS.falls++;
        SAND_STATS.collapses++;
      }
      this.emitStir(path ? 'slide' : 'collapse', x, y, z, path ? 0.35 : 0.7, { dir: [vx, -0.5, vz], terrain: true });
    }
    if (!started.length) {
      D.endEdit();
      return;
    }
    const total = started.reduce((sum, { est }) => sum + est, 0);
    for (const { p } of started) {
      p.revision = D.revision;
      this.packets.push(p);
    }
    this.measure((v) => {
      for (const item of started) item.p.vol = -v * item.est / total;
    });
  }

  /**
   * 粒の流れが道をたどる（返り値 = 道の終わりに着いた）。次の点より高い所にいれば重力で落ち（水中は抵抗で終端の速さ）、
   * 面に沿う所は斜面を流れる速さ（slide）で進む
   */
  private followPath(p: SandPacket, dt: number): boolean {
    const T = SAND_PHYS, path = p.path!;
    let left = dt;
    for (let k = 0; k < 4 && left > 1e-4; k++) {
      const q = path[p.pi!];
      if (!q) return true;
      const dx = q[0] - p.x, dz = q[2] - p.z, h = Math.hypot(dx, dz);
      const under = p.y < this.world.dig.tank.waterY;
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

  /** 着地待ちの先頭を処理し、半径を確定してから一度だけ地形へ足す。 */
  private arrive(): boolean {
    const p = this.arrivals.shift();
    if (!p) return false;
    const w = this.world, D = w.dig;
    const g = w.sandTop(p.x, p.y + 0.08, p.z, p.y - 0.16);
    if (!Number.isFinite(g) && p.y > this.world.dig.tank.floorY + 0.25) {
      if (this.packets.length >= MAX_PACKETS) this.arrivals.push(p);
      else {
        p.path = undefined;
        p.vy = Math.min(0, p.vy);
        this.packets.push(p);
      }
      return false;
    }
    const x = p.x, z = p.z;
    const target = p.vol + this.pool;
    if (target < 0.001728) {
      this.pool = target;
      this.onChange();
      return false;
    }
    if (!Number.isFinite(g) || !sandCanRest(w, x, g, z)) {
      // ガラス際や配管の境界では、同じ面にある置ける地点を使う。
      const e = this.adjacentLanding(p, Number.isFinite(g) ? g : p.y, Math.max(0.22, p.r));
      if (e) [p.x, p.y, p.z] = e;
      this.arrivals.push(p);
      return false;
    }
    const near = this.arrivals.filter((q) => Math.hypot(q.x - x, q.z - z) <= 0.16 && Math.abs(q.y - p.y) <= 0.08);
    const volume = target + near.reduce((sum, q) => sum + q.vol, 0);
    const half = p.land?.half ?? [0, 0, 0], length = Math.hypot(half[0], half[2]);
    const a: V3 = [x - half[0], g, z - half[2]], b: V3 = [x + half[0], g, z + half[2]];
    const keep = this.keepOut();
    // 大きな崩落は中心を高くして、同じ半径でも地表に出る量を増やす。
    const fraction = volume / fillVolume(FILL.rMax, length);
    const lift = Math.max(-FILL.sink, Math.min(0.83, (fraction - 0.5) * 2));
    const centerY = restCenter(w, x, g, z, FILL.rMax, lift);
    const cap = Math.min(FILL.rMax, ...keep.map((q) => {
      // 半径が増えるときの中心高の移動も含めて、カニと仲間から離す。
      const clearance = Math.hypot(x - q.x, g - q.y, z - q.z) - q.r - FILL.clearance - length;
      const factor = Math.max(FILL.sink, (centerY(FILL.rMax) - g) / FILL.rMax);
      return clearance / (1 + factor);
    }));
    if (cap < 0.08 || D.prims.length >= DIG.maxPrims) {
      SAND_STATS.holds++;
      this.arrivals.push(p);
      return false;
    }
    const base = (u: number, v: number) => {
      const base = w.groundAt(u, v), ny = w.groundNormal(u, v)[1];
      return (y: number) => (y - base) * ny;
    };
    const estimate = Math.min(cap, Math.max(p.r * 1.25, Math.cbrt(volume / (0.22 * (4 / 3) * Math.PI)) + 0.045));
    let r = D.fitLooseRadius(a, b, estimate, volume, centerY, base);
    if (r === estimate && estimate < cap) r = D.fitLooseRadius(a, b, cap, volume, centerY, base);
    if (r < 0.06 && volume >= SAND.minPlace) {
      this.arrivals.push(p);
      return false;
    }
    for (const q of near) this.arrivals.splice(this.arrivals.indexOf(q), 1);
    if (r < 0.06) {
      this.pool = volume;
      this.onChange();
      return false;
    }
    a[1] = b[1] = centerY(r);
    D.beginEdit();
    const id = D.addLoose(a, r, b), moves = p.land?.moves ?? 0;
    if (moves) this.moved.set(id, moves);
    this.active.set(id, moves);
    this.pool = volume;
    this.measure((v) => {
      this.pool -= v;
      // 大きな塊を収容できなかった分は近くの面へ流す。微小差は次の堆積に回す。
      if (this.pool >= SAND.minPlace) {
        const e = this.adjacentLanding(p, g, r + 0.15);
        if (e) {
          this.arrivals.push({ ...p, x: e[0], y: e[1], z: e[2], vol: this.pool, path: undefined, land: undefined });
          this.pool = 0;
        }
      }
    });
    SAND_STATS.landed++;
    this.emitStir('sandLand', x, g + 0.03, z, 0.35 + Math.min(0.6, r), { dir: [p.vx, p.vy, p.vz], terrain: true });
    return true;
  }

  private adjacentLanding(p: SandPacket, g: number, d: number): V3 | null {
    let best: V3 | null = null;
    for (const [u, v] of DIRS) {
      const x = p.x + u * d, z = p.z + v * d;
      const y = this.world.sandTop(x, g + 0.15, z, g - 0.45);
      if (Number.isFinite(y) && sandCanRest(this.world, x, y, z) && (!best || y < best[1])) best = [x, y, z];
    }
    return best;
  }

  /**
   * 底砂（元の底床）の崩れ：カニが上の開いた穴を掘った直後（いまの編集の中で呼ぶ。測るのは呼ぶ側）。c = 掘った空洞の中心・r = 半径。
   * 穴の縁（まわり 4 方向）の面が、底砂の安息角（repose と 88° の間を baseCrumble で決める）より急に落ち込んでいれば、いちばん急な所の
   * 縁を少し削り（空洞の球）、同じくらいの通常の砂山を穴の側へ足す（あとは SandFlow が穴の底へ流す）。返り値 = 崩した数（0 か 1）
   */
  slump(c: readonly number[], r: number): number {
    const T = SAND_PHYS, w = this.world, D = w.dig;
    if (!sandFlowOn(this) || T.baseCrumble <= 0.01 || this.slumpT > 0 || D.prims.length > DIG.maxPrims - 100) return 0;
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
    this.emitStir('collapse', best.x, best.g, best.z, 0.7, { dir: [best.ix - best.x, -0.5, best.iz - best.z], terrain: true });
    return 1;
  }

  /** 水流の中の通常の砂山を、ときどき調べ直す（流れが強ければ運ばれる） */
  touchCurrents(boxes: readonly { min: readonly number[]; max: readonly number[] }[]) {
    for (const b of boxes) this.activateBox(b.min, b.max, 0);
  }
}
