import { bodyMotion, bodyPose, poseChanged } from './AquaFieldBodies';
// 淡水の水槽の小さな生き物（2026-12-02。ゲームロジック側。Three.js に依存しない）。見た目は AquariumRenderer がインスタンス描画する。
//
// 生息環境：水槽の生息種・個体数・水質は AquaPopulation に持つ。水槽に配置されない種や水質に合わない種は
// 通常の出現から外す（モデル・機能は残す。開発用設定ボードの「テスト」からは環境に関係なく出せる）。
//
// - トビケラの幼虫（caddis）：岩・流木の面に、砂粒・小石を綴った筒の巣がまとまって付いている（標準は最大 3 か所 × 2 個）。巣の口から頭と
//   胸が少し出ている。鋏で挟んで引くと、スナモグリと同じ引き抜きの仕組み（AquaTug.BurrowTug）を軽く短くした手応えで抜ける
//   （スポッ）。抜けた幼虫は鋏に挟まれたまま（そのまま食べる・落とす）、巣は空のまま残る。空の巣には時間が経つと別の幼虫が入る。
// - カゲロウの幼虫（mayfly）：隠れ石（重い石・平たい石）の下に隠れている（尾の先だけ見える）。石を持ち上げる・ずらすと見つかり、
//   カニから離れる向きへ素早く逃げ、しばらくすると近くの別の石の下へ潜り込む。逃げている間は鋏で捕まえられる。
//   個体ごとの間合い（pace）で、ときどき石の下から出て、石のまわりの底を止まっては歩いて餌を探し（forage。頭を振って藻を
//   かじる）、しばらくすると石の下へ戻る。カニが近くで動くと逃げる。
// - カワニナ（snail）：岩・流木・ガラス・底の面に付いて、面に沿ってゆっくり這う。カニが近くで動く・鋏が触れると殻に体を引っ込める。
//   挟んで引き続けると面から剥がれ（ペリッ）、持ち運べる。落とすと底でしばらく引っ込んだ後、また這い出す。
//   食べると中身だけを食べ、空の殻（挟める物 snailShell）を捨てる。殻は物理の物として残り、また持ち運べる（数の上限 shellMax。
//   越えたら古い殻から消える）。
// - プラナリア（planaria）：底・岩の面を、体をくねらせて滑るように這う。挟んだまま「掘る」で体を 2 つに切れる。切れた 2 匹は
//   切れ端（頭の側 = 尾が無い、尾の側 = 頭が無い）として残り、再生の時間（planRegen）をかけて失った側が少しずつ伸びて
//   元の体に戻る（増える）。頭の無い切れ端は、頭が戻るまでゆっくりしか動かない。再生しきるまでは切れない。
//   水槽の個体数上限を越えた切れ端は再生せずに溶けて消える。
// - 管理：種類ごとの目標の数（FRESH_TUNE）を下回ると、再出現の時間ごとに 1 匹ずつ、カニから離れたすみかに出る（捕り尽くしても
//   いなくならない）。食べかけ・落とした幼虫はしばらくすると消える。状態は保存しない（読み込むと初めの配置から）。
// 挟む・暴れる・剥がす・引き抜く（FreshGrab）は既存の GrabSystem の窓口（GrabCreature）として左右の鋏に 1 つずつ入れる。

import { clamp, lerp, mulberry32, smoothstep, type Rng } from '../core/math';
import type { DevParams } from '../dev/DevParams';
import { clawSpring, GRIP_FORCE, stepPreySpring, type GrabCreature, type Prop, type PropKind, type PropSystem, type V3 } from './AquaGrab';
import type { Eaten } from './AquaLife';
import { BurrowTug, scaleTug, type TugSpec } from './AquaTug';
import { CREATURE_SIZE, preyPhysicsSize } from './AquaCreatureSize';
import { MovementRecovery } from './CreatureMotion';
import { TANK, type AquariumWorld } from './AquariumWorld';
import { SimClock, simTier } from './AquaScale';

import { HABITATS, HABITAT_LABEL, SPECIES, type Habitat, type TankPopulation } from './AquaPopulation';

// ---------------- 調整値 ----------------

/**
 * 淡水の小さな生き物の調整値（開発用設定ボード「淡水の生き物」）。
 */
export const FRESH_TUNE = {
  caddisHold: 1, caddisPeek: 1, caddisStray: 25, caddisKick: 3,
  // 引き抜き（2026-12-02）：抜けるまでに引き出す長さ・踏ん張りが抜ける所（引き出し量の割合）・抜けた瞬間の反動（幼虫が鋏の側へ
  // 飛ぶ速さ）・演出（砂粒・泡・カメラ）と効果音の強さ
  caddisPull: 0.12, caddisGive: 0.8, caddisRecoil: 1.3, caddisFx: 1, caddisSnd: 1,
  mayflySpeed: 1.5, mayflyFlee: 2.2, mayflyMove: 0.06, mayflyAlertR: 0.45, mayflyKick: 6,
  // 餌探し（2026-12-02）：石の下から出てくる間隔（秒。個体ごとに間合いが違う）・出ている時間・歩く速さ・石から離れる距離
  mayflyOutEvery: 22, mayflyOutTime: 10, mayflyForageSpeed: 0.12, mayflyForageR: 0.9,
  snailSpeed: 0.05, snailAlertR: 0.7, snailHide: 4, snailHold: 3.8, shellMax: 6,
  // （planRegen：切れ端が元の体に戻るまで。2026-12-02 に 30 → 150 秒：増えるのが早すぎた）
  planSpeed: 0.12, planRegen: 150, planCutMin: 0.55, planKick: 2.5,
};

// ---------------- 個体 ----------------

export type FreshKind = 'caddis' | 'mayfly' | 'snail' | 'planaria';
/**
 * 状態：case = 巣の中（トビケラ）・hidden = 石の下（カゲロウ）・forage = 石のまわりで餌を探している（カゲロウ）・flee = 逃げている・seek = 隠れる石へ向かう・crawl = 這っている・
 * hide = 殻に引っ込んでいる（付いたまま）・held = 鋏に挟まれている・fall = 落ちている / 底で動かない
 */
export type FreshState = 'case' | 'hidden' | 'forage' | 'flee' | 'seek' | 'crawl' | 'hide' | 'held' | 'fall';

export interface Critter {
  recovery?: MovementRecovery;
  /** 遠くで間引いている間に溜めた時間（AquaScale.SimClock。更新の細かさ） */
  clk?: SimClock;
  kind: FreshKind;
  state: FreshState;
  x: number;
  y: number;
  z: number;
  /** 体の上（付いている面の法線）と前（頭の向き。面に沿う） */
  readonly n: V3;
  readonly f: V3;
  vy: number;
  /** 動きの位相・強さ（0..1。逃げる・暴れる） */
  phase: number;
  act: number;
  /** 体を出している量（0..1。トビケラ = 巣から、カワニナ = 殻から） */
  out: number;
  /** 状態の残り時間・経過時間 */
  t: number;
  /** 大きさ（プラナリア：切ると半分。再生で 1 へ） */
  size: number;
  alive: boolean;
  /** 曲がる速さ（rad/秒。這う向きのゆらぎ） */
  turn: number;
  /** 残りの向きを変える角（rad。水槽の端・水面で引き返すとき、瞬間に反転せずなめらかに回る） */
  veer?: number;
  /** 個体ごとの間合い（0.6〜1.6。行動の間隔・速さに掛ける：画一的に動かない） */
  pace: number;
  /** カゲロウ：次に石の下から餌を探しに出るまでの秒 */
  outT?: number;
  /** プラナリアの切れ端：失った側（head = 頭が無い尾の側・tail = 尾が無い頭の側）と、再生の進み（0..1） */
  lost?: 'head' | 'tail';
  regen?: number;
  eat?: Eaten;
  debug?: boolean;
  /** トビケラ：いま入っている巣・初めに入った巣（テストの巣を消す） */
  home?: CaddisCase | null;
  nest?: CaddisCase;
  /** カゲロウ：隠れている石と、石の中心から見た向き・隠れた所（石が止まっている間の位置） */
  shelter?: Prop | null;
  sa?: number;
  spot?: [number, number, number];
  /** カワニナ：剥がす進み（0..1）。プラナリア：上限を越えた切れ端（溶けて消えるまでの秒） */
  peel?: number;
  fade?: number;
}

export interface CaddisCase {
  /** 巣の中心・軸（尾 → 口。面に沿う）・付いている面の法線 */
  readonly c: V3;
  readonly axis: V3;
  readonly n: V3;
  larva: Critter | null;
  refillT: number;
  debug?: boolean;
}

export type FreshEvent =
  | { kind: 'pop'; c: Critter; at: V3; dir: V3 }
  | { kind: 'peel'; c: Critter; at: V3 }
  | { kind: 'cut'; c: Critter; piece: Critter; at: V3; capped: boolean }
  | { kind: 'reveal'; c: Critter; at: V3 }
  | { kind: 'retract'; c: Critter; at: V3 }
  | { kind: 'burrow'; c: Critter; at: V3 };

/** カニ（体の中心・速さ）と鋏の先（刺激） */
export interface FreshThreat {
  x: number;
  y: number;
  z: number;
  speed: number;
  tips: readonly (readonly number[])[];
}

/** 体の半径（挟める所） */
const RADIUS: Record<FreshKind, number> = { caddis: 0.04, mayfly: 0.045, snail: 0.065, planaria: 0.045 };
export function freshRadius(c: Pick<Critter, 'kind' | 'size'>) {
  return RADIUS[c.kind] * CREATURE_SIZE[c.kind] * c.size;
}
/** 巣の長さの半分・太さ（AquariumBuild.buildCaddisCaseMesh と合わせる） */
export const CASE_HALF = 0.11;
export const CASE_R = 0.034;
/** 描く数の上限（インスタンスの束の大きさ） */
export const FRESH_CAP = { case: 48, caddis: 48, mayfly: 40, snail: 48, planaria: 48 };
/** 隠れ石になる物の種類 */
const SHELTER_KINDS: ReadonlySet<PropKind> = new Set(['stone', 'slab', 'shell', 'pillar']);
/** プラナリアの切れ端の大きさ（切る前の大きさに対して。幅はほぼそのまま、長さは失った側が縮んで半分ほどに見える） */
const PLAN_PIECE = 0.8;

/**
 * トビケラの引き抜き（スナモグリの引き抜きを軽く短く）。角栓を押し出すような手応え（2026-12-02）：引くにつれて幼虫が少しずつ
 * 巣から出てくるが、出るほど踏ん張りが強くなって進みが鈍る（張りがたまる）。踏ん張りが抜ける所（give = caddisGive）を越えると
 * 踏ん張りがほぼ 0 になり、たまった張りで一気に抜ける（スポッ）。引き戻し（tug）は短く少なめ（連続して抜くテンポを損なわない）。
 * extLen（抜けるまでの長さ）・give・踏ん張りの倍率は開発用設定ボードの値（caddisSpec）
 */
const CADDIS_TUG: TugSpec = {
  name: 'トビケラの幼虫',
  grip: GRIP_FORCE * 0.8,
  mass: 0.05,
  hideLen: -0.01,
  peekLen: 0.03,
  extLen: 0.12,
  extMin: -0.05,
  bodyK: 90,
  bodyMax: 0.06,
  bodyZeta: 0.8,
  hold: [1.1, 1.7, 2.5, 3.1],
  slide: 1.7,
  holdRef: 1.5,
  drive: 0.2,
  rimMu: 0.15,
  leanMin: 1.5,
  leanMax: 1.5,
  bendRate: 6,
  stages: [
    { until: 0.3, tremorA: 0.12, tremorF: 10, tugP: 1.25, tugDur: 0.1, tugGap: [0.5, 0.8], tugDrive: 2.2, restK: 1, restT: 0 },
    { until: 0.64, tremorA: 0.08, tremorF: 8, tugP: 1.3, tugDur: 0.12, tugGap: [0.5, 0.9], tugDrive: 2.2, restK: 0.8, restT: 0.2 },
    { until: 1, tremorA: 0.18, tremorF: 13, tugP: 1.2, tugDur: 0.08, tugGap: [0.4, 0.7], tugDrive: 1.8, restK: 0.85, restT: 0.15 },
  ],
  give: 0.8,
  giveW: 0.035,
  giveK: 0.04,
  tire: 0.25,
  tireMin: 0.6,
  recover: 0.1,
  releaseRetract: 0.6,
};

/** いまの開発用設定ボードの値を入れた引き抜きの仕様（抜けるまでの長さ・踏ん張りが抜ける所・踏ん張りの倍率） */
function caddisSpec(): TugSpec {
  const T = FRESH_TUNE, S = CADDIS_TUG;
  const give = clamp(T.caddisGive, 0.3, 0.97);
  // （中盤の終わりは give の 8 割より先にしない：段階の順を保つ）
  const stages = S.stages.map((st, i) => (i === 1 ? { ...st, until: Math.min(st.until, give * 0.8) } : { ...st }));
  return scaleTug({ ...S, extLen: Math.max(0.02, T.caddisPull), give, hold: S.hold.map((h) => h * T.caddisHold) as [number, number, number, number], stages }, CREATURE_SIZE.caddis, preyPhysicsSize('caddis'));
}

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  if (l < 1e-6) {
    v[0] = 0; v[1] = 1; v[2] = 0;
  } else {
    v[0] /= l; v[1] /= l; v[2] /= l;
  }
  return v;
}
/** f を n に垂直にして長さ 1 に（つぶれたら n に垂直な向きを作る） */
function tangent(f: V3, n: readonly number[]) {
  const d = dot(f, n);
  f[0] -= n[0] * d; f[1] -= n[1] * d; f[2] -= n[2] * d;
  if (Math.hypot(f[0], f[1], f[2]) < 1e-4) {
    const a: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const e = dot(a, n);
    f[0] = a[0] - n[0] * e; f[1] = a[1] - n[1] * e; f[2] = a[2] - n[2] * e;
  }
  normalize(f);
}
/** n のまわりに f を a だけ回す（f ⟂ n） */
function rotate(f: V3, n: readonly number[], a: number) {
  const c = Math.cos(a), s = Math.sin(a);
  const cx = n[1] * f[2] - n[2] * f[1], cy = n[2] * f[0] - n[0] * f[2], cz = n[0] * f[1] - n[1] * f[0];
  f[0] = f[0] * c + cx * s; f[1] = f[1] * c + cy * s; f[2] = f[2] * c + cz * s;
}

interface Site {
  p: V3;
  n: V3;
}

/** すみかを避ける所 */
export interface FreshAvoid {
  x: number;
  z: number;
  r: number;
}

export class FreshLife {
  readonly cases: CaddisCase[] = [];
  private readonly attached = new Map<CaddisCase, { body: Prop; pose: ReturnType<typeof bodyPose> }>();

  updateAttachments() {
    for (const [cs, a] of this.attached) {
      if (!poseChanged(a.body, a.pose)) continue;
      const m = bodyMotion(a.body, a.pose);
      cs.c.splice(0, 3, ...m.point(cs.c));
      cs.axis.splice(0, 3, ...m.direction(cs.axis));
      cs.n.splice(0, 3, ...m.direction(cs.n));
      if (cs.larva?.state === 'case') this.syncInCase(cs.larva);
      a.pose = bodyPose(a.body);
    }
  }
  readonly larvae: Critter[] = [];
  readonly mayflies: Critter[] = [];
  readonly snails: Critter[] = [];
  readonly planaria: Critter[] = [];
  /** 隠れ石（カゲロウ・プラナリアのすみか。初めに置く物） */
  readonly stones: Prop[] = [];
  /** 鋏に挟まれている個体（ふだんの動きを止める。位置は FreshGrab が決める） */
  readonly caught = new Set<Critter>();
  readonly events: FreshEvent[] = [];
  readonly stats = { pops: 0, peels: 0, cuts: 0, reveals: 0, respawns: 0, crawlSnaps: 0 };
  private readonly rng: Rng = mulberry32(5150);
  private readonly rockSites: Site[] = [];
  private readonly snailSites: Site[] = [];
  private readonly floorSites: Site[] = [];
  private respawnT = { mayfly: 0, snail: 0, planaria: 0 };
  private manageT = 0;
  private frame = 0;

  constructor(readonly world: AquariumWorld, private readonly props: PropSystem, private readonly population: TankPopulation, opts: { near: { x: number; z: number }; avoid: FreshAvoid[] }) {
    if (world.stand.lab) return;
    const avoid = opts.avoid;
    const far = (x: number, z: number, extra = 0) => !avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + extra);
    this.findSites(opts.near, far);
    // 隠れ石：スタート地点から近い順に、砂の上の開けた所へ 6 個（重い石 4・平たい石 2。互いに 2.6 以上離す）
    const W = world, near = opts.near;
    const spots: [number, number, number][] = [];
    for (let x = TANK.minX + 1.5; x < TANK.maxX - 1.5; x += 0.7) {
      for (let z = TANK.minZ + 1.5; z < TANK.maxZ - 1.5; z += 0.7) {
        const g = W.groundAt(x, z);
        if (g > TANK.waterY - 1 || g - TANK.floorY < 0.3) continue;
        const d = Math.hypot(x - near.x, z - near.z);
        if (d < 2.2 || !far(x, z, 0.4) || W.pipeClear(x, z) < 0.7) continue;
        if (W.hardSolid(x, g + 0.15, z) < 0.7 || W.solid(x, g + 0.3, z) < 0.25) continue;
        // 平らな所（坂に置くと転がっていく）
        let flat = true;
        for (let k = 0; k < 6 && flat; k++) flat = Math.abs(W.groundAt(x + Math.sin(k) * 0.45, z + Math.cos(k) * 0.45) - g) < 0.05;
        if (!flat) continue;
        spots.push([x, z, d]);
      }
    }
    spots.sort((a, b) => a[2] - b[2]);
    const chosen: [number, number][] = [];
    for (const [x, z] of spots) {
      if (chosen.length >= 6) break;
      if (chosen.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 2.6)) continue;
      chosen.push([x, z]);
    }
    chosen.forEach(([x, z], i) => {
      const kind: PropKind = i % 3 === 2 ? 'slab' : 'stone';
      const pr = props.add(`fresh-stone${i}`, kind, x, z, 6, kind === 'slab' ? 1.35 : 1.05 + this.rng() * 0.2, this.rng() * 6.28);
      this.stones.push(pr);
    });
    // トビケラの巣：離れた岩・流木の面に分けて置く
    this.placeCases(near, far);
    // カゲロウ：隠れ石 1 個に 1〜2 匹。カワニナ・プラナリア：すみかの候補から
    for (let i = 0; i < population.fresh.mayflyN; i++) {
      const pr = this.stones[i % Math.max(1, this.stones.length)];
      if (!pr) break;
      const c = this.make('mayfly', pr.p[0], pr.p[1], pr.p[2]);
      this.hideUnder(c, pr, this.rng() * 6.28);
      this.mayflies.push(c);
    }
    for (let i = 0; i < population.fresh.snailN; i++) {
      const s = this.snailSites[Math.floor(this.rng() * this.snailSites.length)];
      if (s) this.snails.push(this.placeOn(this.make('snail', 0, 0, 0), s));
    }
    for (let i = 0; i < population.fresh.planN; i++) {
      const s = this.pickPlanSite(null, i === 0 ? near : undefined);
      if (s) this.planaria.push(this.placeOn(this.make('planaria', 0, 0, 0), s));
    }
  }

  // ---------------- すみかの候補 ----------------

  /** 点を水槽の中身（砂・岩・流木）の面へ寄せる。面の材質が mats でなければ null */
  private snap(x: number, y: number, z: number, mats: readonly string[] | null): Site | null {
    const W = this.world;
    const p: V3 = [x, y, z];
    for (let k = 0; k < 4; k++) {
      const d = W.solid(p[0], p[1], p[2]);
      const n = W.solidNormal(p[0], p[1], p[2]);
      p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d;
      if (Math.abs(d) < 0.004) break;
    }
    if (Math.abs(W.solid(p[0], p[1], p[2])) > 0.02) return null;
    const n = normalize(W.solidNormal(p[0], p[1], p[2]));
    if (mats && !mats.includes(W.surfaceMaterial(p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02))) return null;
    return { p, n };
  }

  private okWater(p: readonly number[], margin = 0.6): boolean {
    const W = this.world;
    return p[1] < TANK.waterY - 0.5 && W.insideTank(p[0], p[2], margin) && W.pipeClear(p[0], p[2]) > 0.4 && W.regionAt(p[0], p[1] + 0.05, p[2]) === 'tank';
  }

  /** 岩・流木の面（水中・まわりが開けている）・ガラスの面・底の砂の候補を集める */
  private findSites(near: { x: number; z: number }, far: (x: number, z: number, extra?: number) => boolean) {
    const W = this.world, rng = this.rng;
    const boxes = [...W.rocks.filter((r) => r.zone === 'water').map((r) => r.box), ...W.woods.map((w) => w.box)];
    for (const b of boxes) {
      for (let k = 0; k < 14; k++) {
        const x = lerp(b.min[0], b.max[0], rng()), y = lerp(b.min[1], b.max[1], 0.3 + 0.7 * rng()), z = lerp(b.min[2], b.max[2], rng());
        const s = this.snap(x, y, z, ['rock', 'wood']);
        if (!s || !this.okWater(s.p) || !far(s.p[0], s.p[2])) continue;
        if (s.p[1] < W.groundAt(s.p[0], s.p[2]) + 0.06) continue;
        // まわりが開けている（別の岩・砂に埋もれていない）
        if (W.solid(s.p[0] + s.n[0] * 0.12, s.p[1] + s.n[1] * 0.12, s.p[2] + s.n[2] * 0.12) < 0.08) continue;
        this.rockSites.push(s);
      }
    }
    // ガラスの面（底から 0.3〜1.6 の高さ）
    for (let k = 0; k < 40; k++) {
      const side = k % 4;
      const u = rng();
      const x = side < 2 ? lerp(TANK.minX + 1, TANK.maxX - 1, u) : side === 2 ? TANK.minX + 0.05 : TANK.maxX - 0.05;
      const z = side >= 2 ? lerp(TANK.minZ + 1, TANK.maxZ - 1, u) : side === 0 ? TANK.minZ + 0.05 : TANK.maxZ - 0.05;
      const g = W.groundAt(x, z);
      const y = g + 0.3 + rng() * 1.3;
      const n: V3 = side === 0 ? [0, 0, 1] : side === 1 ? [0, 0, -1] : side === 2 ? [1, 0, 0] : [-1, 0, 0];
      const p: V3 = [x + n[0] * 0.02, y, z + n[2] * 0.02];
      if (y > TANK.waterY - 0.6 || W.pipeClear(x, z) < 0.6 || !far(x, z)) continue;
      if (W.solid(p[0] + n[0] * 0.15, p[1], p[2] + n[2] * 0.15) < 0.1) continue;
      this.snailSites.push({ p, n });
    }
    this.snailSites.push(...this.rockSites);
    // 底の砂（岩の根元の近く・スタート地点から 2.5〜14）
    for (let k = 0; k < 160 && this.floorSites.length < 40; k++) {
      const x = lerp(TANK.minX + 1, TANK.maxX - 1, rng()), z = lerp(TANK.minZ + 1, TANK.maxZ - 1, rng());
      const d = Math.hypot(x - near.x, z - near.z);
      if (d < 2.5 || d > 14 || !far(x, z)) continue;
      const g = W.groundAt(x, z);
      if (g > TANK.waterY - 0.8 || W.pipeClear(x, z) < 0.5) continue;
      if (W.hardSolid(x, g + 0.05, z) > 0.9) continue;
      if (W.solid(x, g + 0.25, z) < 0.15) continue;
      this.floorSites.push({ p: [x, g, z], n: [0, 1, 0] });
    }
  }

  private placeCases(near: { x: number; z: number }, far: (x: number, z: number, extra?: number) => boolean) {
    const count = this.population.count('caddis');
    if (!count) return;
    const cand = [...this.rockSites].filter((s) => s.n[1] > 0.25).sort((a, b) => Math.hypot(a.p[0] - near.x, a.p[2] - near.z) - Math.hypot(b.p[0] - near.x, b.p[2] - near.z));
    const centers: Site[] = [];
    for (const s of cand) {
      if (centers.length >= 3) break;
      if (Math.hypot(s.p[0] - near.x, s.p[2] - near.z) < 2.5) continue;
      if (centers.some((c) => Math.hypot(c.p[0] - s.p[0], c.p[2] - s.p[2]) < 4)) continue;
      centers.push(s);
    }
    for (const [i, c] of centers.entries()) {
      const target = Math.floor(count / centers.length) + Number(i < count % centers.length);
      if (!target) break;
      const got: Site[] = [c];
      for (let k = 0; k < 40 && got.length < target; k++) {
        const s = this.snap(c.p[0] + (this.rng() - 0.5) * 0.7 + c.n[0] * 0.1, c.p[1] + (this.rng() - 0.5) * 0.5 + c.n[1] * 0.1, c.p[2] + (this.rng() - 0.5) * 0.7 + c.n[2] * 0.1, ['rock', 'wood']);
        if (!s || s.n[1] < 0.1 || !this.okWater(s.p) || !far(s.p[0], s.p[2])) continue;
        if (got.some((g) => Math.hypot(g.p[0] - s.p[0], g.p[1] - s.p[1], g.p[2] - s.p[2]) < 0.13)) continue;
        if (this.world.solid(s.p[0] + s.n[0] * 0.1, s.p[1] + s.n[1] * 0.1, s.p[2] + s.n[2] * 0.1) < 0.07) continue;
        got.push(s);
      }
      for (const s of got) this.addCase(s, false);
    }
  }

  /** 巣を面 s に置き、幼虫を入れる（口は斜め上・ばらばらの向き） */
  private addCase(s: Site, debug: boolean): CaddisCase {
    const n = s.n;
    const axis: V3 = [this.rng() - 0.5, 0.35, this.rng() - 0.5];
    tangent(axis, n);
    const lift = CASE_R * 0.8 * CREATURE_SIZE.caddis;
    const c: V3 = [s.p[0] + n[0] * lift, s.p[1] + n[1] * lift, s.p[2] + n[2] * lift];
    const cs: CaddisCase = { c, axis, n: [n[0], n[1], n[2]], larva: null, refillT: 0, debug };
    this.cases.push(cs);
    const body = this.props.fieldAt(s.p, 0.06);
    if (body) this.attached.set(cs, { body, pose: bodyPose(body) });
    this.fillCase(cs, debug);
    return cs;
  }

  private fillCase(cs: CaddisCase, debug: boolean) {
    const L = this.make('caddis', cs.c[0], cs.c[1], cs.c[2]);
    L.state = 'case';
    L.home = cs;
    L.nest = cs;
    L.out = 0;
    L.debug = debug;
    cs.larva = L;
    this.syncInCase(L);
    this.larvae.push(L);
  }

  /** 巣の口（世界） */
  mouth(cs: CaddisCase): V3 {
    const h = CASE_HALF * CREATURE_SIZE.caddis;
    return [cs.c[0] + cs.axis[0] * h, cs.c[1] + cs.axis[1] * h, cs.c[2] + cs.axis[2] * h];
  }

  private caseSize = CREATURE_SIZE.caddis;

  resizeCases() {
    const lift = (CREATURE_SIZE.caddis - this.caseSize) * CASE_R * 0.8;
    if (!lift) return;
    this.caseSize = CREATURE_SIZE.caddis;
    for (const cs of this.cases) {
      for (let i = 0; i < 3; i++) cs.c[i] += cs.n[i] * lift;
      if (cs.larva?.state === 'case') this.syncInCase(cs.larva);
    }
  }

  /** 巣の中の幼虫：体の中心 = 口から少し奥（out = 出ている量。頭と胸が出る） */
  private syncInCase(L: Critter) {
    const cs = L.home!;
    const m = this.mouth(cs);
    const k = (-0.07 + 0.06 * L.out * FRESH_TUNE.caddisPeek) * CREATURE_SIZE.caddis;
    L.x = m[0] + cs.axis[0] * k;
    L.y = m[1] + cs.axis[1] * k;
    L.z = m[2] + cs.axis[2] * k;
    L.n[0] = cs.n[0]; L.n[1] = cs.n[1]; L.n[2] = cs.n[2];
    L.f[0] = cs.axis[0]; L.f[1] = cs.axis[1]; L.f[2] = cs.axis[2];
  }

  private make(kind: FreshKind, x: number, y: number, z: number): Critter {
    const r = this.rng;
    const f: V3 = [Math.sin(r() * 6.28), 0, Math.cos(r() * 6.28)];
    normalize(f);
    return { kind, state: 'crawl', x, y, z, n: [0, 1, 0], f, vy: 0, phase: r() * 6.28, act: 0, out: 1, t: r() * 2, size: 1, alive: true, turn: (r() - 0.5) * 0.6, pace: 0.6 + r() };
  }

  private placeOn(c: Critter, s: Site): Critter {
    const lift = c.kind === 'snail' ? 0.0 : 0.005;
    c.x = s.p[0] + s.n[0] * lift;
    c.y = s.p[1] + s.n[1] * lift;
    c.z = s.p[2] + s.n[2] * lift;
    c.n[0] = s.n[0]; c.n[1] = s.n[1]; c.n[2] = s.n[2];
    tangent(c.f, c.n);
    c.state = 'crawl';
    return c;
  }

  private pickPlanSite(away: { x: number; z: number } | null, near?: { x: number; z: number }): Site | null {
    const w = this.world;
    const list = [...this.floorSites, ...this.rockSites.filter((s) => s.n[1] > 0.6)];
    const distance = (s: Site, q: { x: number; z: number }) => Math.hypot(s.p[0] - q.x, s.p[2] - q.z);
    if (near) list.sort((a, b) => distance(a, near) - distance(b, near));
    const start = near ? 0 : Math.floor(this.rng() * list.length);
    for (let k = 0; k < list.length; k++) {
      const { p } = list[(start + k) % list.length];
      const [x, y, z] = p;
      if (away && Math.hypot(x - away.x, z - away.z) <= this.population.distance.planaria) continue;
      if (this.planaria.some(c => c.alive && Math.hypot(x - c.x, z - c.z) < 0.6)) continue;
      // 盛土・掘削・岩の移動後も、候補座標の近くに水中の露出した面がある時だけ置く。
      const top = w.contactSurfaceBelow(x, y + 0.2, z);
      if (Math.abs(top - y) > 0.16 || !this.okWater([x, top, z]) || w.contactSolid(x, top + 0.12, z) < 0.08) continue;
      const n = w.contactNormal(x, top, z);
      if (n[1] > 0.6) return { p: [x, top, z], n };
    }
    return null;
  }

  // ---------------- カゲロウの隠れ石 ----------------

  private hideUnder(c: Critter, pr: Prop, a: number) {
    c.state = 'hidden';
    c.shelter = pr;
    c.sa = a;
    c.spot = [pr.p[0], pr.p[2], this.lift(pr)];
    c.act = 0;
    // 潜り込んだ直後（石が落ち着くまで）は、石の小さな動きを見つかったことにしない
    c.t = 2.5;
    // 次に餌を探しに出るまで（個体ごとの間合いと、毎回のばらつき）
    c.outT = FRESH_TUNE.mayflyOutEvery * c.pace * (0.5 + this.rng());
    this.syncHidden(c);
  }

  /** 石の下：頭を石の中心へ向け、尾の先だけ石の縁から出す */
  private syncHidden(c: Critter) {
    const pr = c.shelter!, a = c.sa ?? 0;
    const r = Math.max(pr.semi[0], pr.semi[2]) * 0.8;
    c.x = pr.p[0] + Math.sin(a) * r;
    c.z = pr.p[2] + Math.cos(a) * r;
    c.y = this.world.surfaceBelow(c.x, pr.p[1], c.z) + 0.004;
    c.n[0] = 0; c.n[1] = 1; c.n[2] = 0;
    c.f[0] = -Math.sin(a); c.f[1] = 0; c.f[2] = -Math.cos(a);
  }

  /** 石の底と、その下の地面との隙間 */
  private lift(pr: Prop): number {
    return pr.p[1] - this.world.surfaceBelow(pr.p[0], pr.p[1], pr.p[2]) - pr.semi[1];
  }

  /** 石が動いた・持ち上げられた */
  private shelterMoved(c: Critter): boolean {
    const pr = c.shelter;
    if (!pr || !this.props.props.includes(pr)) return true;
    if (pr.held) return true;
    const sp = c.spot!;
    const d = Math.hypot(pr.p[0] - sp[0], pr.p[2] - sp[1]);
    const lift = this.lift(pr);
    if (!pr.awake && d < FRESH_TUNE.mayflyMove && lift - sp[2] < 0.08) {
      // 止まっている間は隠れた所を石に合わせる（初めに石が落ち着くまでの小さな滑り）
      sp[0] = pr.p[0];
      sp[1] = pr.p[2];
      sp[2] = lift;
    }
    return d > FRESH_TUNE.mayflyMove || lift - sp[2] > 0.08;
  }

  /** 近くの止まっている隠れ石（込み合っていない物） */
  private findShelter(x: number, z: number, r: number): Prop | null {
    let best: Prop | null = null, bd = r;
    for (const pr of this.props.props) {
      if (!SHELTER_KINDS.has(pr.kind) || pr.held || pr.fixed || pr.semi[0] < 0.08) continue;
      const d = Math.hypot(pr.p[0] - x, pr.p[2] - z);
      if (d >= bd) continue;
      if (this.mayflies.filter((m) => m.shelter === pr && m.state === 'hidden').length >= 3) continue;
      best = pr;
      bd = d;
    }
    return best;
  }

  // ---------------- 更新 ----------------

  /** 見えている・動く個体か（水槽の環境が合わないときはテストの個体だけ） */
  active(c: Critter): boolean {
    return c.alive && (!!c.debug || this.population.allows(c.kind));
  }

  caseActive(cs: CaddisCase): boolean {
    return !!cs.debug || this.population.allows('caddis');
  }

  update(dt: number, t: FreshThreat) {
    if (dt <= 0) return;
    this.frame++;
    // 遠くのトビケラ・カゲロウの幼虫は間引いて溜めた時間で進める（共通の更新の細かさ AquaScale.SIM。食べられている個体は毎フレーム）
    let ci = 0;
    const tick = (c: Critter) => {
      c.clk ??= new SimClock();
      return c.clk.step(dt, simTier(Math.hypot(c.x - t.x, c.z - t.z), !!c.eat), ci++, this.frame);
    };
    for (const c of this.larvae) if (this.active(c) && !this.caught.has(c)) {
      const d = tick(c);
      if (d > 0) this.updateLarva(c, d, t);
    }
    for (const c of this.mayflies) if (this.active(c) && !this.caught.has(c)) {
      const d = tick(c);
      if (d > 0) this.updateMayfly(c, d, t);
    }
    let budget = 8;
    for (let i = 0; i < this.snails.length; i++) {
      const c = this.snails[i];
      if (!this.active(c) || this.caught.has(c)) continue;
      // 面へ寄せ直す（重い）のは毎フレーム数匹ずつ・カニの近くは毎フレーム
      const snap = (i + this.frame) % 4 === 0 || Math.hypot(c.x - t.x, c.z - t.z) < 2;
      this.updateSnail(c, dt, t, snap && budget-- > 0);
    }
    for (let i = 0; i < this.planaria.length; i++) {
      const c = this.planaria[i];
      if (!this.active(c) || this.caught.has(c)) continue;
      const snap = (i + this.frame) % 3 === 0 || Math.hypot(c.x - t.x, c.z - t.z) < 2.5;
      this.updatePlanaria(c, dt, snap && budget-- > 0);
    }
    this.manageT += dt;
    if (this.manageT >= 0.5) {
      this.manage(this.manageT, t);
      this.manageT = 0;
    }
  }

  /** 食べかけ・落とした個体：底へ沈んで止まる。着いたら true */
  private fall(c: Critter, dt: number): boolean {
    const W = this.world;
    const floor = W.surfaceBelow(c.x, c.y + 0.25, c.z) + 0.004 * CREATURE_SIZE[c.kind];
    c.n[0] += (0 - c.n[0]) * 0.2; c.n[1] += (1 - c.n[1]) * 0.2; c.n[2] += (0 - c.n[2]) * 0.2;
    normalize(c.n);
    tangent(c.f, c.n);
    if (c.y > floor + 1e-3) {
      c.vy = Math.max(-0.9, c.vy - 1.8 * dt);
      c.y = Math.max(floor, c.y + c.vy * dt);
      return false;
    }
    c.y = floor;
    c.vy = 0;
    return true;
  }

  /** 底を歩く（岩・流木の側面へは入らない。入れなければ向きを変える）。進めたら true */
  private walkFloor(c: Critter, v: number, dt: number): boolean {
    const W = this.world;
    const size = CREATURE_SIZE[c.kind];
    v *= size;
    const nx = clamp(c.x + c.f[0] * v * dt, TANK.minX + 0.25, TANK.maxX - 0.25);
    const nz = clamp(c.z + c.f[2] * v * dt, TANK.minZ + 0.25, TANK.maxZ - 0.25);
    const recovery = c.recovery ??= new MovementRecovery();
    let ok = W.contactSolid(nx, c.y + 0.06 * size, nz) > 0.025 * size && W.pipeClear(nx, nz) > 0.08 * size;
    const floor = ok ? W.surfaceBelow(nx, c.y + 0.25, nz) : c.y;
    if (ok && floor > TANK.waterY - 0.3) ok = false;
    if (!ok) {
      recovery.contact(nx, c.y + .06*size, nz);
      const stalled = recovery.watch(c,dt,true,v*.25);
      rotate(c.f, c.n, stalled ? Math.PI : (this.rng() < 0.5 ? 1 : -1) * (1 + this.rng()));
      return false;
    }
    c.x = nx;
    c.z = nz;
    c.y += (floor + 0.004 * size - c.y) * (1 - Math.exp(-dt * 20));
    c.n[0] = 0; c.n[1] = 1; c.n[2] = 0;
    tangent(c.f, c.n);
    recovery.watch(c,dt,true,v*.25);
    return true;
  }

  /**
   * 面に沿って這う（岩・流木・ガラス・底）：面に沿った前の向きへ進み、snap のときは面の距離と向きで寄せ直す（角を回り込む）。
   * 水面の近くへは行かない。面から離れてしまったら落ちる
   */
  private crawl(c: Critter, v: number, dt: number, snap: boolean, gap: number) {
    const W = this.world;
    const size = CREATURE_SIZE[c.kind];
    v *= size;
    gap *= size;
    c.turn += (this.rng() - 0.5) * dt * 1.2;
    c.turn = clamp(c.turn, -0.7, 0.7);
    rotate(c.f, c.n, c.turn * dt);
    // 引き返す途中：残りの角をなめらかに回る（1.6 rad/秒。回っている間はゆっくり進む）
    if (c.veer) {
      const a = Math.sign(c.veer) * Math.min(Math.abs(c.veer), 1.6 * dt);
      rotate(c.f, c.n, a);
      c.veer -= a;
      if (Math.abs(c.veer) < 1e-3) c.veer = 0;
      v *= 0.5;
    }
    // 水面・水槽の端へ近づいたら下へ・内へ向ける
    if (c.y > TANK.waterY - 0.5) {
      c.f[1] -= dt * 2;
      tangent(c.f, c.n);
    }
    c.x += c.f[0] * v * dt;
    c.y += c.f[1] * v * dt;
    c.z += c.f[2] * v * dt;
    if ((c.recovery ??= new MovementRecovery()).watch(c,dt,v>0,v*.25,true) && !c.veer) c.veer = Math.PI;
    if (!snap) return;
    this.stats.crawlSnaps++;
    const d = W.contactSolid(c.x, c.y, c.z);
    if (d > 0.25) {
      c.state = 'fall';
      c.t = 0;
      return;
    }
    const n = W.contactNormal(c.x, c.y, c.z);
    c.x -= n[0] * (d - gap);
    c.y -= n[1] * (d - gap);
    c.z -= n[2] * (d - gap);
    c.n[0] += (n[0] - c.n[0]) * 0.6; c.n[1] += (n[1] - c.n[1]) * 0.6; c.n[2] += (n[2] - c.n[2]) * 0.6;
    normalize(c.n);
    tangent(c.f, c.n);
    // 水槽の外・水の外へ出かけた：少し戻って、なめらかに引き返す。ガラスに付いた個体はガラスの面から gap しか離れないので、
    // 端の余白は内側へ取らない（以前は余白 0.05 の外 = ガラスに付いている間ずっと「外へ出かけた」になり、寄せ直すたびに
    // 向きを π 反転していた：ガラスの上で高速に反転して見えた。2026-12-02）
    if (!W.insideTank(c.x, c.z, -0.03) || W.regionAt(c.x, c.y, c.z) !== 'tank' || c.y > TANK.waterY - 0.2) {
      c.x -= c.f[0] * v * dt * 2;
      c.y -= c.f[1] * v * dt * 2;
      c.z -= c.f[2] * v * dt * 2;
      if (!c.veer) c.veer = (this.rng() < 0.5 ? -1 : 1) * Math.PI * (0.7 + 0.3 * this.rng());
    }
  }

  private updateLarva(c: Critter, dt: number, t: FreshThreat) {
    c.phase += dt * (c.state === 'case' ? 3 : 7);
    if (c.state === 'case') {
      // 頭と胸を出して辺りを探る。カニが速く近づくと少し引っ込む（挟めなくはならない）
      const d = Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z);
      const want = d < 0.9 && t.speed > 0.9 ? 0.45 : 0.85 + 0.15 * Math.sin(c.phase * 0.7);
      c.out += (want - c.out) * (1 - Math.exp(-dt * 4));
      this.syncInCase(c);
      return;
    }
    if (c.eat) {
      this.fall(c, dt);
      return;
    }
    // 巣から出された幼虫：底でもぞもぞ這い、しばらくすると砂に潜る
    c.t += dt;
    if (c.state === 'fall') {
      if (this.fall(c, dt)) c.state = 'crawl';
    } else this.walkFloor(c, 0.05, dt);
    c.act = 0.6;
    if (c.t > FRESH_TUNE.caddisStray) {
      c.alive = false;
      this.events.push({ kind: 'burrow', c, at: [c.x, c.y, c.z] });
    }
  }

  private updateMayfly(c: Critter, dt: number, t: FreshThreat) {
    if (c.eat) {
      this.fall(c, dt);
      return;
    }
    const ed = Math.hypot(c.x - t.x, c.z - t.z);
    if (c.state === 'hidden') {
      c.phase += dt * 1.5;
      c.t -= dt;
      const pr = c.shelter;
      if (c.t > 0 && pr && !pr.held && c.spot) {
        c.spot[0] = pr.p[0];
        c.spot[1] = pr.p[2];
        c.spot[2] = this.lift(pr);
      }
      if (this.shelterMoved(c)) {
        this.reveal(c, t);
        return;
      }
      this.syncHidden(c);
      // 餌を探しに出る（カニが近くにいる間は出ない）
      c.outT = (c.outT ?? 0) - dt;
      if (c.outT <= 0 && c.t <= 0 && pr && ed > 1.6) {
        c.state = 'forage';
        c.t = FRESH_TUNE.mayflyOutTime * (0.6 + 0.8 * this.rng()) / Math.sqrt(c.pace);
        c.spot = undefined;
        c.act = 0;
        // 石の縁から外へ向いて出る
        const a = (c.sa ?? 0) + (this.rng() - 0.5) * 0.8;
        c.f[0] = Math.sin(a); c.f[1] = 0; c.f[2] = Math.cos(a);
      }
      return;
    }
    if (c.state === 'forage') {
      this.forage(c, dt, t, ed);
      return;
    }
    c.t -= dt;
    if (c.state === 'fall') {
      c.phase += dt * 4;
      if (this.fall(c, dt)) this.reveal(c, t);
      return;
    }
    if (c.state === 'flee') {
      // 小刻みに体を振りながら素早く走る（止まる → 走る）
      c.phase += dt * 26;
      const v = FRESH_TUNE.mayflySpeed * (0.55 + 0.45 * Math.max(0, Math.sin(c.phase * 0.35)));
      if (!this.walkFloor(c, v, dt)) c.t -= dt;
      c.act = 1;
      if (c.t <= 0) {
        c.state = 'seek';
        c.t = 2;
        c.shelter = this.findShelter(c.x, c.z, 3.5);
      }
      return;
    }
    // seek：近くの石の下へ（カニが近くで動くとまた逃げる）
    c.phase += dt * 10;
    c.act = 0.3;
    if (ed < 0.5 && t.speed > 0.3) {
      this.flee(c, t, 1.2);
      return;
    }
    const pr = c.shelter;
    if (!pr || pr.held || !this.props.props.includes(pr)) {
      if (c.t <= 0) {
        c.shelter = this.findShelter(c.x, c.z, 4);
        c.t = 2;
      }
      if (!this.walkFloor(c, 0.25, dt)) c.t = 0;
      return;
    }
    const dx = pr.p[0] - c.x, dz = pr.p[2] - c.z, dl = Math.hypot(dx, dz);
    if (dl < Math.max(pr.semi[0], pr.semi[2]) * 0.9 && !pr.awake) {
      this.hideUnder(c, pr, Math.atan2(-dx, -dz));
      return;
    }
    const tf: V3 = [dx / (dl || 1), 0, dz / (dl || 1)];
    c.f[0] += (tf[0] - c.f[0]) * (1 - Math.exp(-dt * 5));
    c.f[2] += (tf[2] - c.f[2]) * (1 - Math.exp(-dt * 5));
    tangent(c.f, c.n);
    if (!this.walkFloor(c, 0.4, dt) && c.t <= 0) {
      c.shelter = null;
      c.t = 1.5;
    }
  }

  /**
   * 餌探し：石のまわりの底を、止まっては短く歩く（止まっている間は頭を振って藻をかじる）。石から離れすぎたら石の方へ戻り、
   * 時間が来たら石の下へ戻る（seek）。カニが近くで動く・鋏が来ると逃げる
   */
  private forage(c: Critter, dt: number, t: FreshThreat, ed: number) {
    const T = FRESH_TUNE;
    let near = ed < T.mayflyAlertR * 1.6 && t.speed > 0.3;
    for (const p of t.tips) if (Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]) < 0.2) near = true;
    if (near) {
      this.flee(c, t, T.mayflyFlee * 0.8);
      return;
    }
    c.t -= dt;
    const pr = c.shelter;
    if (c.t <= 0 || !pr || pr.held || !this.props.props.includes(pr)) {
      c.state = 'seek';
      c.t = 2;
      return;
    }
    // 歩く ↔ 止まる（間合いで周期が違う）。止まっている間は体を小さく振る
    c.phase += dt * (3 + 3 * c.pace);
    const go = Math.sin(c.phase * 0.45 / c.pace + c.pace * 7) > 0.1;
    c.act = go ? 0.5 : 0.15 + 0.1 * Math.sin(c.phase * 3);
    if (!go) return;
    // 石から離れすぎない（石の方へ少しずつ向ける）。ときどき向きを変える
    const dx = pr.p[0] - c.x, dz = pr.p[2] - c.z, dl = Math.hypot(dx, dz);
    if (dl > T.mayflyForageR) {
      c.f[0] += (dx / dl - c.f[0]) * (1 - Math.exp(-dt * 2));
      c.f[2] += (dz / dl - c.f[2]) * (1 - Math.exp(-dt * 2));
      tangent(c.f, c.n);
    } else rotate(c.f, c.n, Math.sin(c.phase * 0.31 + c.pace * 3) * dt * 1.5);
    this.walkFloor(c, T.mayflyForageSpeed * (0.7 + 0.3 * c.pace), dt);
  }

  private reveal(c: Critter, t: FreshThreat) {
    c.shelter = null;
    this.stats.reveals++;
    this.events.push({ kind: 'reveal', c, at: [c.x, c.y, c.z] });
    this.flee(c, t, FRESH_TUNE.mayflyFlee);
  }

  /** カニから離れる向き（± ばらつき）へ逃げる */
  private flee(c: Critter, t: FreshThreat, time: number) {
    c.state = 'flee';
    c.t = time;
    const a = Math.atan2(c.x - t.x, c.z - t.z) + (this.rng() - 0.5) * 1.4;
    c.f[0] = Math.sin(a); c.f[1] = 0; c.f[2] = Math.cos(a);
    c.n[0] = 0; c.n[1] = 1; c.n[2] = 0;
  }

  private updateSnail(c: Critter, dt: number, t: FreshThreat, snap: boolean) {
    if (c.eat) {
      this.fall(c, dt);
      return;
    }
    // 刺激：カニが近くで動く・鋏の先が触れる → 殻に引っ込む
    const ed = Math.hypot(c.x - t.x, c.y - t.y, c.z - t.z);
    let poked = ed < FRESH_TUNE.snailAlertR && t.speed > 0.25;
    for (const p of t.tips) if (Math.hypot(c.x - p[0], c.y - p[1], c.z - p[2]) < 0.16) poked = true;
    if (poked && c.state !== 'fall') {
      if (c.state !== 'hide' && c.out > 0.5) this.events.push({ kind: 'retract', c, at: [c.x, c.y, c.z] });
      c.state = 'hide';
      c.t = FRESH_TUNE.snailHide * (0.8 + 0.4 * this.rng());
    }
    c.phase += dt * 2;
    if (c.state === 'fall') {
      // 剥がされて落とされた：底で引っ込んだまま、しばらくして這い出す
      c.out += (0 - c.out) * (1 - Math.exp(-dt * 8));
      if (this.fall(c, dt)) {
        c.t += dt;
        if (c.t > FRESH_TUNE.snailHide) c.state = 'crawl';
      }
      return;
    }
    if (c.state === 'hide') {
      c.out += (0 - c.out) * (1 - Math.exp(-dt * 10));
      c.t -= dt;
      // 付いている面が無い（空中で引っ込んだ・付いていた物が動いた）：落ちる
      if (snap && !this.onSurface(c)) {
        c.state = 'fall';
        c.t = 0;
        return;
      }
      if (c.t <= 0) c.state = 'crawl';
      return;
    }
    c.out += (1 - c.out) * (1 - Math.exp(-dt * 1.5));
    if (c.out > 0.8) this.crawl(c, FRESH_TUNE.snailSpeed, dt, snap, 0.004);
  }

  /** 面（砂・岩・流木・ガラス・箱）に付いているか（足の裏から面まで 3 cm 以内） */
  onSurface(c: Critter): boolean {
    return this.world.contactSolid(c.x, c.y, c.z) < 0.03;
  }

  private updatePlanaria(c: Critter, dt: number, snap: boolean) {
    if (c.eat) {
      this.fall(c, dt);
      return;
    }
    if (c.fade !== undefined) {
      c.fade -= dt;
      if (c.fade <= 0) c.alive = false;
    } else if (c.lost) {
      // 再生：失った側が少しずつ伸び、体も元の大きさへ（切った直後の大きさ PLAN_PIECE 倍 → 1）
      const k = dt / Math.max(1, FRESH_TUNE.planRegen);
      c.regen = Math.min(1, (c.regen ?? 0) + k);
      c.size = Math.min(1, c.size + k * (1 - PLAN_PIECE));
      if (c.regen >= 1) {
        c.lost = undefined;
        c.regen = undefined;
        c.size = 1;
      }
    } else if (c.size < 1) c.size = Math.min(1, c.size + (dt * 0.5) / Math.max(1, FRESH_TUNE.planRegen));
    // （頭の無い切れ端は、頭が戻るまでゆっくり：伸び縮みも弱い）
    const headless = c.lost === 'head' ? 0.25 + 0.75 * smoothstep(0.3, 0.8, c.regen ?? 0) : 1;
    c.phase += dt * 6 * (0.5 + 0.5 * headless);
    // 伸び縮み（act：−1 縮む … 1 伸びる）
    c.act = Math.sin(c.phase * 0.25) * 0.6 * headless;
    if (c.state === 'fall') {
      if (this.fall(c, dt)) c.state = 'crawl';
      return;
    }
    const v = FRESH_TUNE.planSpeed * (0.6 + 0.4 * Math.max(0, c.act + 0.4)) * Math.sqrt(c.size) * headless;
    this.crawl(c, c.fade !== undefined ? v * 0.2 : v, dt, snap, 0.004);
  }

  // ---------------- カワニナの空の殻 ----------------

  /** 食べ終えたカワニナの空の殻（挟める物。古い順。描画は AquariumRenderer.extraProps） */
  readonly shells: Prop[] = [];
  private shellN = 0;

  /**
   * 空の殻を捨てる：at（鋏の先）に置き、away（捨てる向き。水平）へ軽く放る。上限（shellMax）を越えたら、挟まれていない
   * いちばん古い殻を消す（増え続けて重くならない）
   */
  dropShell(at: readonly number[], away: readonly number[], f: readonly number[]): Prop {
    const pr = this.props.add(`fresh-shell${this.shellN++}`, 'snailShell', at[0], at[2], at[1] + 0.05, CREATURE_SIZE.snail, Math.atan2(f[0], f[2]));
    pr.p[0] = at[0];
    pr.p[1] = Math.max(pr.p[1], at[1]);
    pr.p[2] = at[2];
    pr.v[0] = away[0] * 0.9;
    pr.v[1] = 0.6;
    pr.v[2] = away[2] * 0.9;
    pr.w[0] = (this.rng() - 0.5) * 6;
    pr.w[2] = (this.rng() - 0.5) * 6;
    pr.awake = true;
    this.shells.push(pr);
    const max = Math.max(1, Math.round(FRESH_TUNE.shellMax));
    for (let i = 0; i < this.shells.length && this.shells.length > max; ) {
      const old = this.shells[i];
      if (old.held || old === pr) {
        i++;
        continue;
      }
      this.props.remove(old);
      this.shells.splice(i, 1);
    }
    return pr;
  }

  // ---------------- 数の管理 ----------------

  private natural(list: Critter[]): number {
    let n = 0;
    for (const c of list) if (c.alive && !c.debug && c.fade === undefined) n++;
    return n;
  }

  private manage(dt: number, t: FreshThreat) {
    // 消えた個体を一覧から外す（挟まれている・食べている個体は残す）
    for (const list of [this.larvae, this.mayflies, this.snails, this.planaria]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        if (!c.alive && !this.caught.has(c)) list.splice(i, 1);
        // 食べかけ（動かない）は 40 秒で消える
        else if (c.eat && !this.caught.has(c) && (c.t += dt) > 40) c.alive = false;
      }
    }
    const { fresh, distance } = this.population;
    const far = (x: number, z: number, min: number) => Math.hypot(x - t.x, z - t.z) > min;
    // 空の巣：時間が経つと別の幼虫が入る（カニがすぐそばにいる間は待つ）
    for (const cs of this.cases) {
      if (cs.larva || cs.debug || !this.population.allows('caddis')) continue;
      cs.refillT -= dt;
      if (cs.refillT <= 0 && far(cs.c[0], cs.c[2], distance.caddis)) this.fillCase(cs, false), this.stats.respawns++;
    }
    const R = this.respawnT;
    if (this.population.allows('mayfly') && this.natural(this.mayflies) < fresh.mayflyN && (R.mayfly += dt) >= fresh.mayflyRespawn) {
      const stones = this.stones.filter((s) => this.props.props.includes(s) && !s.held && far(s.p[0], s.p[2], distance.mayfly));
      const pr = stones[Math.floor(this.rng() * stones.length)];
      if (pr) {
        const c = this.make('mayfly', pr.p[0], pr.p[1], pr.p[2]);
        this.hideUnder(c, pr, this.rng() * 6.28);
        this.mayflies.push(c);
        this.stats.respawns++;
        R.mayfly = 0;
      }
    }
    if (this.population.allows('snail') && this.natural(this.snails) < fresh.snailN && (R.snail += dt) >= fresh.snailRespawn) {
      const s = this.snailSites[Math.floor(this.rng() * this.snailSites.length)];
      if (s && far(s.p[0], s.p[2], distance.snail) && this.snails.length < FRESH_CAP.snail) {
        this.snails.push(this.placeOn(this.make('snail', 0, 0, 0), s));
        this.stats.respawns++;
        R.snail = 0;
      }
    }
    if (this.population.allows('planaria') && this.natural(this.planaria) < fresh.planN && (R.planaria += dt) >= fresh.planRespawn) {
      const s = this.pickPlanSite(t);
      if (s && this.planaria.length < FRESH_CAP.planaria) {
        this.planaria.push(this.placeOn(this.make('planaria', 0, 0, 0), s));
        this.stats.respawns++;
        R.planaria = 0;
      }
    }
  }

  // ---------------- 鋏から（FreshGrab） ----------------

  /** トビケラが巣から抜けた */
  popLarva(c: Critter, dir?: readonly number[]) {
    const cs = c.home;
    if (cs) {
      cs.larva = null;
      cs.refillT = this.population.fresh.caddisRespawn * (0.8 + 0.4 * this.rng());
      const m = this.mouth(cs);
      const d = dir ?? cs.axis;
      this.events.push({ kind: 'pop', c, at: m, dir: [d[0], d[1], d[2]] });
    }
    c.home = null;
    c.state = 'held';
    c.t = 0;
    c.out = 1;
    this.stats.pops++;
  }

  peelSnail(c: Critter) {
    c.state = 'held';
    c.t = 0;
    this.stats.peels++;
    this.events.push({ kind: 'peel', c, at: [c.x, c.y, c.z] });
  }

  /** 鋏から離れた（release = 離した・slip = 逃げた）。vel = 勢い */
  released(c: Critter, why: 'release' | 'slip' | 'pop', vel: readonly number[], t: { x: number; z: number }) {
    c.vy = vel[1] * 0.3;
    c.t = 0;
    if (c.kind === 'caddis') {
      if (c.home) {
        c.state = 'case';
        this.syncInCase(c);
      } else c.state = 'fall';
    } else if (c.kind === 'mayfly') {
      if (c.eat) c.state = 'fall';
      else this.flee(c, { x: t.x, y: 0, z: t.z, speed: 0, tips: [] }, FRESH_TUNE.mayflyFlee * 0.7);
    } else if (c.kind === 'snail') {
      if (c.state === 'hide') return;
      c.state = 'fall';
      c.out = 0;
    } else c.state = 'fall';
    void why;
  }

  /**
   * プラナリアを切る：挟んでいる側（頭の側）と尾の側が、元の 0.8 倍の大きさの切れ端になる。上限を越えたら切れ端は溶けて消える
   */
  cut(c: Critter): Critter | null {
    // （再生しきっていない切れ端は切れない）
    if (c.kind !== 'planaria' || c.size < FRESH_TUNE.planCutMin || c.eat || c.lost) return null;
    const piece = c.size * PLAN_PIECE;
    // 挟んでいる側（頭の側）は尾を失い、切れた尾の側は頭を失う。どちらも切れ端から再生する
    c.size = piece;
    c.lost = 'tail';
    c.regen = 0;
    const back = 0.12 * piece * CREATURE_SIZE.planaria;
    const p = this.make('planaria', c.x - c.f[0] * back, c.y - c.f[1] * back + 0.02, c.z - c.f[2] * back);
    p.f[0] = c.f[0]; p.f[1] = c.f[1]; p.f[2] = c.f[2];
    p.size = piece;
    p.lost = 'head';
    p.regen = 0;
    p.state = 'fall';
    p.debug = c.debug;
    const n = this.planaria.filter((q) => q.alive && q.fade === undefined).length;
    const capped = n >= Math.min(this.population.fresh.planMax, FRESH_CAP.planaria) || this.planaria.length >= FRESH_CAP.planaria;
    if (capped) {
      p.fade = 6;
      p.lost = undefined;
    }
    if (this.planaria.length < FRESH_CAP.planaria) this.planaria.push(p);
    this.stats.cuts++;
    this.events.push({ kind: 'cut', c, piece: p, at: [c.x, c.y, c.z], capped });
    return p;
  }

  /** 食べ終えた */
  eaten(c: Critter) {
    c.alive = false;
    if (c.home) {
      c.home.larva = null;
      c.home.refillT = this.population.fresh.caddisRespawn;
      c.home = null;
    }
  }

  drainEvents(): FreshEvent[] {
    return this.events.splice(0, this.events.length);
  }

  // ---------------- 開発用設定ボード（テスト） ----------------

  /** (x, z) のまわりに 1 匹置く（保存しない。debug）。置けなければ null */
  spawn(kind: FreshKind, x: number, z: number, exposed = false): Critter | null {
    const W = this.world;
    const g = W.groundAt(x, z);
    if (kind === 'caddis') {
      if (this.cases.length >= FRESH_CAP.case) return null;
      // 近くの岩・流木の面（無ければ砂の上）に巣ごと置く
      let s: Site | null = null;
      for (let k = 0; !exposed && k < 16 && !s; k++) {
        const a = k * 2.4, r = 0.2 + k * 0.06;
        const q = this.snap(x + Math.sin(a) * r, g + 0.3 + (k % 3) * 0.2, z + Math.cos(a) * r, ['rock', 'wood']);
        if (q && q.n[1] > 0.1 && this.okWater(q.p, 0.3)) s = q;
      }
      s ??= { p: [x, W.surfaceBelow(x, g + 1, z), z], n: [0, 1, 0] };
      return this.addCase(s, true).larva;
    }
    const list = kind === 'mayfly' ? this.mayflies : kind === 'snail' ? this.snails : this.planaria;
    if (list.length >= FRESH_CAP[kind]) return null;
    const y = W.surfaceBelow(x, g + 1, z);
    const c = this.make(kind, x, y + 0.004, z);
    c.debug = true;
    if (kind === 'mayfly') {
      const pr = exposed ? null : this.findShelter(x, z, 0.6);
      if (pr) this.hideUnder(c, pr, this.rng() * 6.28);
      else {
        c.state = 'seek';
        c.shelter = this.findShelter(x, z, 4);
        c.t = 2;
      }
    }
    list.push(c);
    return c;
  }

  /** テストの個体を取り除く（巣も） */
  remove(c: Critter) {
    this.caught.delete(c);
    c.alive = false;
    for (const list of [this.larvae, this.mayflies, this.snails, this.planaria]) {
      const i = list.indexOf(c);
      if (i >= 0) list.splice(i, 1);
    }
    const cs = c.nest;
    if (cs?.debug) {
      const i = this.cases.indexOf(cs);
      if (i >= 0) this.cases.splice(i, 1);
      this.attached.delete(cs);
    } else if (cs && cs.larva === c) {
      cs.larva = null;
      cs.refillT = this.population.fresh.caddisRespawn;
    }
  }

  /** 開発用の表示：種類ごとの数（通常 / テスト） */
  counts(): string {
    const n = (l: Critter[]) => `${l.filter((c) => c.alive && !c.debug).length}${l.some((c) => c.debug) ? `+${l.filter((c) => c.debug).length}` : ''}`;
    return `トビケラ ${n(this.larvae)}（巣 ${this.cases.length}）・カゲロウ ${n(this.mayflies)}・カワニナ ${n(this.snails)}・プラナリア ${n(this.planaria)}`;
  }

  /** 挟める候補（すべての種類） */
  *all(): Generator<Critter> {
    yield* this.larvae;
    yield* this.mayflies;
    yield* this.snails;
    yield* this.planaria;
  }
}

// ---------------- 鋏で挟む（左右の鋏に 1 つずつ） ----------------

/** 挟む部位の幅、質量、握る力の上限、暴れる間隔と長さ。 */
// AquariumBuild の頭の中心。巣の中でも抜いた後も同じ所を挟む。
const CADDIS_HEAD_Y = 0.004, CADDIS_HEAD_Z = 0.047;
const CADDIS_PICK_RADIUS = 0.062;

export function freshEatenScale(c: Critter): number {
  return c.eat?.gone ? 0 : c.eat && c.kind !== 'snail' ? Math.max(0.2, Math.cbrt(c.eat.left)) : 1;
}

const HELD: Record<FreshKind, { name: string; width: number; mass: number; grip: number; every: readonly [number, number]; kickT: number }> = {
  caddis: { name: SPECIES.caddis.name, width: 0.034, mass: 0.04, grip: GRIP_FORCE * 0.6, every: [0.6, 1.2], kickT: 0.1 },
  mayfly: { name: SPECIES.mayfly.name, width: 0.025, mass: 0.04, grip: GRIP_FORCE * 0.45, every: [0.3, 0.7], kickT: 0.08 },
  snail: { name: SPECIES.snail.name, width: 0.024, mass: 0.12, grip: GRIP_FORCE * 0.9, every: [9, 9], kickT: 0 },
  planaria: { name: SPECIES.planaria.name, width: 0.012, mass: 0.04, grip: GRIP_FORCE * 0.5, every: [0.5, 1.1], kickT: 0.25 },
};

const kickOf = (k: FreshKind) => (k === 'caddis' ? FRESH_TUNE.caddisKick : k === 'mayfly' ? FRESH_TUNE.mayflyKick : k === 'planaria' ? FRESH_TUNE.planKick : 0);

export class FreshGrab implements GrabCreature {
  /** 生き物（長押し中の自動の把持の候補。GrabCreature.alive） */
  readonly alive = true;
  name = '生き物';
  readonly p: V3 = [0, 0, 0];
  get rb(): number {
    const c = this.held ?? this.cand;
    return c ? 0.06 * CREATURE_SIZE[c.kind] * c.size : 0.06;
  }
  grip = GRIP_FORCE * 0.6;
  readonly bonus = 0;
  readonly prey = true;
  private cand: Critter | null = null;
  held: Critter | null = null;
  /** 巣から引き抜いている間（トビケラ） */
  private tug: BurrowTug | null = null;
  /** 面に付いたカワニナを剥がしている間の、殻を挟んでいる点 */
  private anchor: V3 | null = null;
  private readonly v: V3 = [0, 0, 0];
  private readonly kd: V3 = [0, 0, 0];
  private kickT = 0;
  private nextT = 0.3;
  /** 巣から抜けた直後の身をよじる残り時間 */
  private popT = 0;
  private tt = 0;
  private readonly rng = mulberry32(31);
  /** 口元へ運ばれている（AquaEat。main が毎フレーム書く）：暴れない */
  subdued = false;
  /** 逃がしたときの向き（カニの位置。main が毎フレーム書く） */
  crab = { x: 0, z: 0 };
  readonly stats = { grabs: 0, escapes: 0, releases: 0 };

  constructor(private readonly sys: FreshLife) {}

  get soft(): number {
    const c = this.held ?? this.cand;
    return c?.kind === 'snail' ? 0.1 : c?.kind === 'caddis' && c.home ? 0.5 : 0.85;
  }

  get touchSound(): 'shell' | 'soft' | 'stone' {
    const c = this.held ?? this.cand;
    return c?.kind === 'snail' ? 'shell' : 'soft';
  }

  thick(): number {
    const c = this.held ?? this.cand;
    return c ? HELD[c.kind].width * CREATURE_SIZE[c.kind] * c.size : 0.04;
  }

  /** 巣の中・面に付いたまま（食べられない：踏ん張っている） */
  get anchored(): boolean {
    return !!this.tug || !!this.anchor;
  }

  grabbable(): boolean {
    // もう一方の鋏が先に挟んだ個体を狙っていた（閉じ終える前に取られた）：挟めない。左右の鋏は別の窓口なので、GrabSystem の
    // 「もう 1 本が挟んでいる生き物」の判定では分からない。以前は同じ個体を左右で挟めてしまい、空中のカワニナが「面に付いている」
    // 扱いで剥がす前の状態になり、離すと空中に付いたまま残った（2026-12-02）
    if (!this.held && this.cand && this.sys.caught.has(this.cand)) {
      this.cand = null;
      return false;
    }
    return true;
  }

  private caseGripBase(cs: CaddisCase): V3 {
    const m = this.sys.mouth(cs), lift = CADDIS_HEAD_Y * CREATURE_SIZE.caddis;
    return [m[0] + cs.n[0] * lift, m[1] + cs.n[1] * lift, m[2] + cs.n[2] * lift];
  }

  /** 挟む所（トビケラは巣の口から見える頭、カワニナは殻の細い側）。 */
  private point(c: Critter): V3 {
    const size = CREATURE_SIZE[c.kind] * c.size * freshEatenScale(c);
    if (c.kind === 'caddis' && c.home && c.state === 'case') {
      const cs = c.home, m = this.caseGripBase(cs);
      const k = Math.max(0, (c.x - m[0]) * cs.axis[0] + (c.y - m[1]) * cs.axis[1] + (c.z - m[2]) * cs.axis[2] + CADDIS_HEAD_Z * size);
      return [m[0] + cs.axis[0] * k, m[1] + cs.axis[1] * k, m[2] + cs.axis[2] * k];
    }
    const lift = (c.kind === 'snail' ? 0.074 : c.kind === 'caddis' ? CADDIS_HEAD_Y : 0.015) * size;
    const along = (c.kind === 'snail' ? -0.128 : c.kind === 'caddis' ? CADDIS_HEAD_Z : 0) * size;
    return [c.x + c.n[0] * lift + c.f[0] * along, c.y + c.n[1] * lift + c.f[1] * along, c.z + c.n[2] * lift + c.f[2] * along];
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    let best: { p: V3; d: number; c: Critter } | null = null;
    const S = this.sys;
    for (const c of S.all()) {
      if (!S.active(c) || S.caught.has(c) || c.eat?.gone || c.state === 'hidden') continue;
      if (Math.abs(c.x - from[0]) > 0.6 || Math.abs(c.z - from[2]) > 0.6) continue;
      const p = this.point(c);
      const caddis = c.kind === 'caddis';
      if (caddis && (c.state === 'case' && c.out * FRESH_TUNE.caddisPeek < 0.1 || S.world.contactSolid(...p) < -0.008)) continue;
      const radius = caddis ? CADDIS_PICK_RADIUS * CREATURE_SIZE.caddis * c.size * freshEatenScale(c) : freshRadius(c);
      const d = Math.hypot(p[0] - from[0], p[1] - from[1], p[2] - from[2]) - radius;
      if (d > 0.35 || (best && d >= best.d)) continue;
      best = { p, d, c };
    }
    if (!best) return null;
    this.cand = best.c;
    if (!this.held) this.name = HELD[best.c.kind].name;
    return { p: best.p, d: Math.max(0, best.d) };
  }

  gripPoint(): readonly number[] {
    if (this.tug) return this.tug.gripPoint();
    const c = this.held ?? this.cand;
    if (c) {
      const p = this.point(c);
      this.p[0] = p[0]; this.p[1] = p[1]; this.p[2] = p[2];
    }
    return this.p;
  }

  aim(at: readonly number[]) {
    // 到達判定の nearest が別の個体を調べても、選ばれた点の個体を挟む。
    for (const c of this.sys.all()) {
      if (!this.sys.active(c) || this.sys.caught.has(c) || c.eat?.gone || c.state === 'hidden') continue;
      const p = this.point(c);
      if (!p.every((v, i) => v === at[i])) continue;
      this.cand = c;
      this.name = HELD[c.kind].name;
      return;
    }
  }

  onGrab() {
    const c = this.cand;
    if (!c || this.sys.caught.has(c)) return;
    this.held = c;
    this.sys.caught.add(c);
    const H = HELD[c.kind];
    this.name = H.name;
    this.grip = c.eat ? GRIP_FORCE * 1.5 : H.grip;
    this.v[0] = this.v[1] = this.v[2] = 0;
    this.kickT = 0;
    this.nextT = 0.15;
    this.tug = null;
    this.anchor = null;
    this.popT = 0;
    this.stats.grabs++;
    if (c.kind === 'caddis' && c.home && c.state === 'case') {
      // 巣から引き抜く：スナモグリの引き抜き（BurrowTug）を軽く・短くした手応え
      const cs = c.home;
      const m = this.caseGripBase(cs), p = this.point(c);
      const spec = caddisSpec();
      spec.peekLen = Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]);
      const T = new BurrowTug(m, spec, this.rng, CREATURE_SIZE.caddis);
      T.dir[0] = cs.axis[0]; T.dir[1] = cs.axis[1]; T.dir[2] = cs.axis[2];
      T.peek = 1;
      T.u = spec.peekLen;
      T.onGrab();
      this.tug = T;
      this.grip = spec.grip;
    } else if (c.kind === 'snail' && (c.state === 'crawl' || c.state === 'hide') && this.sys.onSurface(c)) {
      // 面に付いている（付ける面が本当にある時だけ）：殻に引っ込み、剥がすまで動かない
      this.anchor = this.point(c);
      c.peel = 0;
      c.out = 0;
      this.grip = GRIP_FORCE * 0.95;
    }
    // （巣の中の幼虫は抜けるまで case のまま）
    if (this.anchor) c.state = 'hide';
    else if (!this.tug) c.state = 'held';
  }

  onRelease(kind: 'release' | 'slip' | 'pop') {
    const c = this.held;
    this.held = null;
    this.tug?.onRelease(kind === 'pop' ? 'release' : kind);
    this.tug = null;
    const wasAnchored = !!this.anchor;
    this.anchor = null;
    if (!c) return;
    this.sys.caught.delete(c);
    if (kind === 'slip') this.stats.escapes++;
    else this.stats.releases++;
    if (wasAnchored && c.kind === 'snail') {
      c.state = 'hide';
      c.t = FRESH_TUNE.snailHide;
      return;
    }
    this.sys.released(c, kind, this.v, this.crab);
  }

  /** 巣の中の幼虫を BurrowTug の体の軸に合わせる（頭 = つかみ点） */
  private syncTug(c: Critter) {
    const T = this.tug!, m = T.mouth, d = T.dir;
    c.f[0] = d[0]; c.f[1] = d[1]; c.f[2] = d[2];
    tangent(c.n, c.f);
    const k = T.u - CADDIS_HEAD_Z * CREATURE_SIZE.caddis, lift = CADDIS_HEAD_Y * CREATURE_SIZE.caddis;
    c.x = m[0] + d[0] * k - c.n[0] * lift;
    c.y = m[1] + d[1] * k - c.n[1] * lift;
    c.z = m[2] + d[2] * k - c.n[2] * lift;
    c.out = 1;
    c.act = 0.4 + 0.6 * T.env;
    c.phase += 0.3;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]): { force: V3; over: number; tugOver: number; stretch: number; done: boolean } {
    const c = this.held;
    if (!c) return { force: [0, 0, 0], over: 0, tugOver: 0, stretch: 0, done: true };
    this.tt += dt;
    if (this.tug) {
      const T = this.tug;
      if (c.home) T.mouth.splice(0, 3, ...this.caseGripBase(c.home));
      const r = T.stepHeld(dt, a0, a1);
      this.syncTug(c);
      if (r.done) {
        // スポッ：抜けた幼虫は鋏に挟まれたまま（巣は空のまま残る）。たまっていた張りが一気に抜け、幼虫は勢いで鋏の側へ飛ぶ
        // （鋏がばねで受け止めて小さく反動する）。しばらく激しく身をよじる
        const contact = T.gripPoint();
        this.tug = null;
        this.sys.popLarva(c, T.dir);
        const head = this.point(c);
        c.x += contact[0] - head[0];
        c.y += contact[1] - head[1];
        c.z += contact[2] - head[2];
        const k = FRESH_TUNE.caddisRecoil * clamp(T.tension / 2.5, 0.5, 1.3);
        this.v[0] = T.dir[0] * k;
        this.v[1] = T.dir[1] * k;
        this.v[2] = T.dir[2] * k;
        this.popT = 0.7;
        this.grip = HELD.caddis.grip;
      }
      return { ...r, done: false };
    }
    if (this.anchor) {
      // 剥がす：付いた所は動かない（ばねの力はカニへ返る）。張りが踏ん張りを越えている間だけ少しずつ剥がれる
      const A = this.anchor;
      const kv = dt > 0 ? 1 / dt : 0;
      const out: V3 = [0, 0, 0];
      const ex = a1[0] - A[0], ey = a1[1] - A[1], ez = a1[2] - A[2];
      const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * kv, (a1[1] - a0[1]) * kv, (a1[2] - a0[2]) * kv, 2.0, this.grip, out);
      const T = Math.hypot(out[0], out[1], out[2]), H = FRESH_TUNE.snailHold * (preyPhysicsSize('snail') * c.size / 1.2) ** 2;
      if (T > H) c.peel = (c.peel ?? 0) + ((T - H) / H) * 2.2 * dt;
      c.out = 0;
      if ((c.peel ?? 0) >= 1) {
        this.anchor = null;
        this.sys.peelSnail(c);
        this.grip = HELD.snail.grip;
      }
      return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
    }
    const H = HELD[c.kind];
    const size = CREATURE_SIZE[c.kind] * c.size * freshEatenScale(c), physicsSize = preyPhysicsSize(c.kind) * c.size;
    // 暴れる（食べられ始めた・口元へ運ばれている間は動かない）
    const dead = !!c.eat || this.subdued;
    this.nextT -= dt;
    if (dead || c.kind === 'snail') {
      this.nextT = 1;
      this.kickT = 0;
    }
    if (this.nextT <= 0) {
      this.nextT = H.every[0] + this.rng() * (H.every[1] - H.every[0]);
      this.kickT = H.kickT;
      const a = this.rng() * Math.PI * 2;
      const ax = c.x - a1[0], az = c.z - a1[2], al = Math.hypot(ax, az) || 1;
      this.kd[0] = (ax / al) * 0.6 + Math.cos(a) * 0.8;
      this.kd[1] = (this.rng() - 0.3) * 0.5;
      this.kd[2] = (az / al) * 0.6 + Math.sin(a) * 0.8;
      const l = Math.hypot(this.kd[0], this.kd[1], this.kd[2]) || 1;
      for (let j = 0; j < 3; j++) this.kd[j] /= l;
    }
    let kick = 0;
    if (this.kickT > 0) {
      this.kickT -= dt;
      kick = kickOf(c.kind);
    }
    // 抜けた直後（トビケラ）：激しく身をよじる（力は小さく：鋏から逃げるほどではない）
    const popW = this.popT > 0 ? this.popT / 0.7 : 0;
    this.popT = Math.max(0, this.popT - dt);
    const wig = dead || c.kind === 'snail' ? 0 : Math.sin(this.tt * (c.kind === 'planaria' ? 9 : 24 + 16 * popW)) * (c.kind === 'planaria' ? 0.5 : 0.8 + 0.6 * popW);
    const gp = this.point(c);
    const area = physicsSize ** 2, radius = RADIUS[c.kind] * size * 0.8;
    const offset: V3 = [gp[0] - c.x, gp[1] - c.y, gp[2] - c.z];
    const resistance: V3 = [(this.kd[0] * kick + this.kd[2] * wig) * area, this.kd[1] * kick * area, (this.kd[2] * kick - this.kd[0] * wig) * area];
    const r = stepPreySpring(dt, a0, a1, c, this.v, offset, resistance, this.sys.world, {
      mass: H.mass * physicsSize ** 3, grip: this.grip, radius, lift: c.kind === 'snail' ? radius : c.kind === 'caddis' ? 0.02 * size : 0.02,
    });
    // 体の向き：体を起こし、暴れる向きへ少しずつ
    c.n[0] += (0 - c.n[0]) * 0.1; c.n[1] += (1 - c.n[1]) * 0.1; c.n[2] += (0 - c.n[2]) * 0.1;
    normalize(c.n);
    if (!dead && c.kind !== 'snail') {
      rotate(c.f, c.n, Math.sin(this.tt * (11 + 14 * popW)) * (0.06 + 0.12 * popW) + (kick > 0 ? 0.15 : 0));
      c.phase += dt * (c.kind === 'planaria' ? 10 : 22 + 20 * popW);
      c.act = c.kind === 'planaria' ? Math.sin(this.tt * 5) : 1;
    } else if (c.kind !== 'planaria') c.act = 0;
    tangent(c.f, c.n);
    return { ...r, tugOver: kick > 0 ? r.over : 0, done: false };
  }

  /** 挟んでいるプラナリアを切る（切れた尾の側を返す。切れない大きさ・種類なら null） */
  cut(): Critter | null {
    const c = this.held;
    if (!c || c.kind !== 'planaria') return null;
    return this.sys.cut(c);
  }

  /** いま挟んでいる生き物の速さ（離したときの勢い） */
  get vel(): readonly number[] {
    return this.v;
  }
}

// ---------------- 開発用設定ボード ----------------

/** 「生き物の管理」（水槽の環境・小魚とエビの再出現）と「淡水の生き物」（種類ごとの速さ・警戒・捕獲の抵抗・数・再出現）を登録する */
export function registerFreshTunables(P: DevParams, onEnv: () => void, population: TankPopulation) {
  const MG = '生き物の管理';
  const envDesc = HABITATS.map((h) => `${HABITAT_LABEL[h]}：${Object.values(SPECIES).filter((s) => (s.habitat as readonly Habitat[]).includes(h)).map((s) => s.name).join('・')}`).join(' ／ ');
  P.bind(population.environment, 'env', {
    env: { label: '水槽の環境', cat: MG, kind: 'enum', options: HABITATS.map((h, i) => [i, HABITAT_LABEL[h]] as const), desc: `配置に登録された種のうち、水質に合う種が出現する。テスト生成は環境に関係なく使える。種ごとの水質適性　${envDesc}`, apply: onEnv },
  });
  P.bind(population.preyRespawn, 'life.respawn', {
    fish: { label: '小魚：食べた後に戻るまで', cat: MG, min: 5, max: 600, unit: '秒' },
    shrimp: { label: 'エビ：食べた後に戻るまで', cat: MG, min: 5, max: 600, unit: '秒' },
  });
  const FW = '淡水の生き物';
  P.bind(population.fresh, 'fresh', {
    caddisRespawn: { label: 'トビケラ：空の巣に次が入るまで', cat: FW, min: 2, max: 300, unit: '秒' },
    mayflyN: { label: 'カゲロウ：数', cat: FW, kind: 'int', min: 0, max: 30, unit: '匹', desc: '減ったら再出現の時間ごとに隠れ石の下へ戻る' },
    mayflyRespawn: { label: 'カゲロウ：再出現', cat: FW, min: 2, max: 300, unit: '秒' },
    snailN: { label: 'カワニナ：数', cat: FW, kind: 'int', min: 0, max: 40, unit: '匹' },
    snailRespawn: { label: 'カワニナ：再出現', cat: FW, min: 2, max: 300, unit: '秒' },
    planN: { label: 'プラナリア：数（初めと再出現の目標）', cat: FW, kind: 'int', min: 0, max: 30, unit: '匹' },
    planRespawn: { label: 'プラナリア：再出現', cat: FW, min: 2, max: 300, unit: '秒' },
    planMax: { label: 'プラナリア：増える上限', cat: FW, kind: 'int', min: 1, max: 48, unit: '匹', desc: '切って増えるのはここまで（越えた切れ端は溶けて消える）' },
  });
  P.bind(FRESH_TUNE, 'fresh', {
    caddisHold: { label: 'トビケラ：引き抜きの抵抗', cat: FW, min: 0.2, max: 4, unit: '倍', desc: '巣に踏ん張る強さ（小さいほど軽くスポッと抜ける）' },
    caddisPeek: { label: 'トビケラ：巣から出ている量', cat: FW, min: 0.3, max: 2, unit: '倍' },
    caddisKick: { label: 'トビケラ：挟まれて暴れる強さ', cat: FW, min: 0, max: 10 },
    caddisPull: { label: 'トビケラ：抜けるまでに引き出す長さ', cat: FW, min: 0.03, max: 0.3, unit: 'm', desc: '引くにつれて幼虫がこの長さだけ巣から出てきて抜ける（長いほどじわじわ）' },
    caddisGive: { label: 'トビケラ：踏ん張りが抜ける所', cat: FW, min: 0.3, max: 0.97, unit: '割', desc: '引き出した量がここを越えると踏ん張りが急に抜けて一気に抜ける（大きいほど最後まで抵抗が続く）' },
    caddisRecoil: { label: 'トビケラ：抜けた瞬間の反動', cat: FW, min: 0, max: 4, unit: 'm/秒', desc: '抜けた幼虫が鋏の側へ飛ぶ勢い（鋏が受け止めて小さく反動する）' },
    caddisFx: { label: 'トビケラ：抜けた瞬間の演出の強さ', cat: FW, min: 0, max: 3, unit: '倍', desc: '砂粒・泡・カメラの揺れ・振動' },
    caddisSnd: { label: 'トビケラ：抜けた瞬間の効果音', cat: FW, min: 0, max: 3, unit: '倍' },
    caddisStray: { label: 'トビケラ：落とした幼虫が潜るまで', cat: FW, min: 3, max: 120, unit: '秒' },
    mayflySpeed: { label: 'カゲロウ：逃げる速さ', cat: FW, min: 0.2, max: 4, unit: 'm/秒' },
    mayflyFlee: { label: 'カゲロウ：逃げ続ける時間', cat: FW, min: 0.3, max: 8, unit: '秒' },
    mayflyMove: { label: 'カゲロウ：見つかる石のずれ', cat: FW, min: 0.01, max: 0.4, unit: 'm', desc: '隠れ石がこれだけ動く（または持ち上がる）と逃げ出す' },
    mayflyKick: { label: 'カゲロウ：挟まれて暴れる強さ（捕獲の抵抗）', cat: FW, min: 0, max: 15, desc: '握る力（3.6）を越えて暴れると鋏から逃げる。0 にすると挟まれても逃げない' },
    mayflyOutEvery: { label: 'カゲロウ：餌を探しに出る間隔', cat: FW, min: 3, max: 120, unit: '秒', desc: '石の下からときどき出てくる（個体ごとに 0.6〜1.6 倍の間合いと、毎回のばらつき）' },
    mayflyOutTime: { label: 'カゲロウ：餌を探している時間', cat: FW, min: 1, max: 60, unit: '秒' },
    mayflyForageSpeed: { label: 'カゲロウ：餌を探す歩きの速さ', cat: FW, min: 0.02, max: 0.6, unit: 'm/秒' },
    mayflyForageR: { label: 'カゲロウ：餌を探す範囲（石から）', cat: FW, min: 0.3, max: 3, unit: 'm' },
    snailSpeed: { label: 'カワニナ：這う速さ', cat: FW, min: 0.005, max: 0.3, unit: 'm/秒' },
    snailAlertR: { label: 'カワニナ：引っ込む距離（警戒）', cat: FW, min: 0, max: 3, unit: 'm', desc: 'カニがこの距離の中で動くと殻に引っ込む（鋏の先が触れても）' },
    snailHide: { label: 'カワニナ：引っ込んでいる時間', cat: FW, min: 0.5, max: 20, unit: '秒' },
    snailHold: { label: 'カワニナ：剥がす力（捕獲の抵抗）', cat: FW, min: 0.5, max: 7.5, unit: 'N', desc: '標準サイズの剥離抵抗。殻を挟む鋏の張りがこの値を越えると剥がれていく' },
    shellMax: { label: 'カワニナ：空の殻の数の上限', cat: FW, kind: 'int', min: 1, max: 30, unit: '個', desc: '食べた後に捨てた殻。越えたら古い殻から消える' },
    planSpeed: { label: 'プラナリア：這う速さ', cat: FW, min: 0.01, max: 0.6, unit: 'm/秒' },
    planRegen: { label: 'プラナリア：再生の時間', cat: FW, min: 2, max: 900, unit: '秒', desc: '切れ端が、失った頭・尾を少しずつ伸ばして元の体に戻るまで（戻るまでは切れない）' },
    planCutMin: { label: 'プラナリア：切れる大きさの下限', cat: FW, min: 0.2, max: 1, unit: '倍', desc: 'これより小さい個体は「掘る」で切らずに食べる' },
    planKick: { label: 'プラナリア：挟まれて暴れる強さ', cat: FW, min: 0, max: 10 },
  });
}
