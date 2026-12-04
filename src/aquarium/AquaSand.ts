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
}

interface FlowSt {
  /** 落ちる速さ（下向き正） */
  v: number;
  steps: number;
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
    for (const id of ids) if (!this.active.has(id) && this.active.size < 600) this.active.set(id, { v: 0, steps: 0, holds: 0 });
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
        SAND_STATS.compacts++;
      }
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
      if (this.pool >= Math.max(SAND.minPlace, 0.04) && this.idleT > 1.5 && !this.packets.length) {
        this.idleT = 0;
        const k = this.keepOut()[0];
        const s = this.lastSpot ?? (k ? [k.x + 1.1, k.y, k.z + 0.4] as V3 : null);
        if (s) this.deposits.push([s[0], this.world.sandSurfaceBelow(s[0], s[1] + 1, s[2]), s[2]]);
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
    if (this.pool < SAND.minPlace) return;
    const env = sandFillEnv(w, false);
    D.beginEdit();
    const res = D.placeDetached([at[0], at[1], at[2]], [0, 1, 0], keepOutMaxR(this.keepOut(), FILL.rMax), this.pool, env);
    if (!res.changed) {
      D.endEdit();
      // （置けない所・カニの上：少しずらして次の回に）
      if (Math.random() < 0.7) {
        const a = Math.random() * Math.PI * 2, x = at[0] + Math.cos(a) * 0.4, z = at[2] + Math.sin(a) * 0.4;
        this.deposits.push([x, w.sandSurfaceBelow(x, at[1] + 0.6, z), z]);
      } else this.lastSpot = null;
      return;
    }
    this.lastSpot = [res.at[0], res.at[1], res.at[2]];
    this.activateBox(D.editBox.min, D.editBox.max, 0.05);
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

  /** 1 回の流れる処理：低い砂山から、近いもの（2 m 以内）をまとめて 1 歩ずつ */
  private flowTick(tick: number) {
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
    const push = [0, 0, 0, 0];
    const tb = performance.now();
    for (const it of list) {
      if (moved >= maxMove || checked >= maxCheck || (checked > 0 && performance.now() - tb > T.flowMs)) break;
      if (Math.hypot(it.c[0] - anc[0], it.c[2] - anc[2]) > 2.2) continue;
      const st = this.active.get(it.id)!;
      const p = D.prims[it.id];
      checked++;
      SAND_STATS.flowChecks++;
      const c = it.c, a: V3 = [...p.a], b: V3 = [...p.b], r = p.r;
      // 水流（底のそばの流れ。速さ × 動きやすさ がしきい値を越えた分）
      currentAt(c[0], c[1] + r, c[2], push);
      const sp = Math.hypot(push[0], push[2]) * T.current;
      push[3] = Math.max(0, (sp - 0.35) / 0.8);
      const plan = D.withHidden(it.id, (): { kind: 'fall'; to: number } | { kind: 'step'; to: V3 } | null => {
        const sup = w.sandContact(c[0], c[1], c[2]) < 0.02 || w.sandContact(a[0], a[1], a[2]) < 0.02 || w.sandContact(b[0], b[1], b[2]) < 0.02;
        if (!sup) return { kind: 'fall', to: surf(c[0], c[1], c[2]) - r * FILL.sink };
        const g0 = surf(c[0], c[1] + r + 0.3, c[2]);
        const n = restStep(surf, c[0], g0, c[2], ok, push[3] > 0 ? push : null);
        return n ? { kind: 'step', to: [n[0], n[1] - r * FILL.sink, n[2]] } : null;
      });
      let d: V3 | null = null;
      if (plan && plan.kind === 'fall') {
        const gap = c[1] - plan.to;
        if (gap > 0.015) {
          const under = c[1] < TANK.waterY;
          st.v = Math.min(st.v + (under ? T.gWater : T.gAir) * tick, under ? T.gWater / Math.max(0.2, T.dragW) : 8);
          d = [0, -Math.min(gap, Math.max(0.05, st.v * tick)), 0];
        }
      } else if (plan) {
        st.v = 0;
        d = [plan.to[0] - c[0], plan.to[1] - c[1], plan.to[2] - c[2]];
      }
      if (!d || ++st.steps > T.maxSteps * 3) {
        this.active.delete(it.id);
        continue;
      }
      const nc: V3 = [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
      // 動いた先が打ち切り（ガラス・管の区画・発見物・底）・水槽の外：止まる
      if (D.fillClip(nc[0], nc[1], nc[2]) > -FILL.rMin * 0.5 || nc[0] < TANK.minX || nc[0] > TANK.maxX || nc[2] < TANK.minZ || nc[2] > TANK.maxZ || D.prims.length >= DIG.maxPrims) {
        this.active.delete(it.id);
        continue;
      }
      // カニ・仲間・挟める物を埋めない：その間は待つ（どいたら動く）
      if (keep.some((q) => Math.hypot(nc[0] - q.x, nc[1] - q.y, nc[2] - q.z) < q.r + r * 0.8)) {
        SAND_STATS.holds++;
        // （挟める小石などの横で長く待たない：そこで止まる）
        if (++st.holds > 8) this.active.delete(it.id);
        continue;
      }
      const oldMin: V3 = [...p.min], oldMax: V3 = [...p.max];
      // 地形の砂が増えている（返す砂が負：重なっていた砂山が広がって見える砂が増えた）：動かす砂山を少し小さくして返す
      let nr: number | undefined;
      if (this.pool < -0.01) {
        const vol = fillVolume(r, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2) * FILL.aboveK;
        nr = r * Math.cbrt(Math.max(0.8, 1 + (this.pool * 0.6) / Math.max(1e-3, vol)));
      }
      const nid = D.shiftLoose(it.id, d, nr);
      if (nid !== it.id) {
        this.active.delete(it.id);
        this.active.set(nid, st);
      }
      moved++;
      // （測った差（重なり・底へ埋まった分）で返す砂が出たら、この辺りへ返す）
      this.lastSpot = [nc[0], nc[1] + r * FILL.sink, nc[2]];
      if (plan!.kind === 'fall') {
        SAND_STATS.falls++;
        SAND_STATS.collapses++;
      } else if (push[3] > 0 && d[1] > -0.02) SAND_STATS.pushed++;
      else SAND_STATS.slides++;
      // 上・まわりに載っていた砂山を調べ直す（崩落の連鎖）
      this.activateBox(oldMin, oldMax, T.chain);
      // 砂煙：落ちた・流れた所（大きく落ちたときほど多い）
      const big = plan!.kind === 'fall' ? Math.min(1.2, 0.3 + st.v * 0.35) : 0.3;
      if (plan!.kind === 'fall' ? Math.random() < 0.5 : Math.random() < 0.35) stir(plan!.kind === 'fall' ? 'collapse' : 'slide', nc[0], nc[1] + r * 0.6, nc[2], big, { dir: d, terrain: true });
    }
    if (moved > 0) this.measure();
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
