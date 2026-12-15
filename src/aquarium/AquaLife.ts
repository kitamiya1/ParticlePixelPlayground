// 水槽の小さな生き物（ゲームロジック側。Three.js に依存しない）。見た目は AquariumRenderer がインスタンス描画する。
// - 小魚（2026-12-13 作り直し。docs/aquarium/fish-swim/report.md）：泳ぐ体は AquaSwim（頭の向きへ進む・曲がる速さの上限・
//   突進と惰性・水流に持っていかれる・流れに逆らう）。行動はメダカの習性：群れで泳ぐ（離れる・揃える・寄る）・その場に留まる・
//   水面や底をつつく・夜は低く休む・驚くと C 字に跳び出して散り、しばらく固まって低く泳ぐ。群れは決まった輪を回らず、
//   ゆっくり動く行き先を追う。カニが近づくと逃げ、岩・流木・底床・水面・ガラスは先読みして避け、触れたら押し戻す。
// - ハサミに挟まれている生き物（caught）は、ふだんの動きを止める（位置は AquaCatch の LifeGrab）。
// - 気づくまでの間（第 5 段階）：近くに来てもすぐには逃げない（小魚 0.35 秒・エビ 0.28 秒）。ゆっくり忍び寄ると（速さ 0.7 未満）、
//   逃げ始める距離が短い。その間にハサミが届けば捕まえられる
// - エビ：決まった住みかのまわりの底（岩・流木の上を含む）を歩いて止まってを繰り返し、
//   カニが近づくと後ろへ跳ねて逃げる（エビの尾の一打ちのような、短く速い後退 + 小さな跳ね上がり）。

import { clamp, lerp, mulberry32, type Rng } from '../core/math';
import { DISPLAY_TUNE, perceivedDisplay, type Display } from './AquaThreat';
import type { AquariumWorld } from './AquariumWorld';
import { SimClock, simTier } from './AquaScale';
import { MovementRecovery } from './CreatureMotion';
import type { SurfaceEmitter } from './SwimmerSurface';
import { REDBEE_BL, REDBEE_TUNE, redBeeThink, type RedBeeFood, type RedBeeMind } from './AquaRedBee';
import type { TankPopulation } from './AquaPopulation';

/** 局所的な水流（AquaCurrent：エアレーション・滝の着水点）に流される割合（小魚は泳いで逆らうので弱め、エビは底を歩くので底の流れだけ） */
import { CREATURE_SCALE, CREATURE_SIZE, fishScale, WORLD_PER_MM } from './AquaCreatureSize';
import type { StirKindId } from './AquaStir';
import { newSwimBody, rheotaxis, startEscape, SWIM_STYLE, swimStep, tailHz, type SwimAct, type SwimBody, type SwimSpecies, type SwimStyle } from './AquaSwim';

const DRIFT = { shrimp: 0.6 };
const flowC = [0, 0, 0], flowH = [0, 0, 0], flowT = [0, 0, 0], velTmp = [0, 0, 0];
const FLOW = { c: flowC, head: flowH, tail: flowT };
const curTmp = [0, 0, 0];
const ZERO3 = [0, 0, 0];

/** 魚が見つけた本物の餌：今の位置（消えた・取られた = null）と、食べた時の処理（main が餌粒・淡水の生き物から作る） */
export interface FishMeal { at(): readonly [number, number, number] | null; eat(): void }
/** 魚の口に入る餌を探す（中心・気づく距離・口に入る半径）。main が書く */
export type FishMeals = (x: number, y: number, z: number, reach: number, gape: number) => FishMeal | null;
/** 底が掘られて舞った所（舞った粒・掘り出された小さな餌）：位置・起きた時刻（AquaLife の時計）・強さ */
export interface StirSpot { x: number; y: number; z: number; t: number; power: number }
/** 魚が寄る攪拌（底を掘る・もぐる・崩す。水流・滝・砂の流れのように絶えず起きるものは除く） */
const STIR_FOOD = new Set(['crabDig', 'crabFill', 'crabKick', 'collapse', 'creatureBurrow', 'loachBurrow', 'loachWiggle', 'forage', 'objectDrag', 'test']);

export interface Fish extends Partial<Omit<SwimBody, 'x' | 'y' | 'z' | 'heading' | 'pitch'>> {
  recovery?: MovementRecovery;
  /** 種（泳ぎ方 SWIM_STYLE・実寸 fishScale・模型）。無し = 水槽の小魚の種（AquaLife.fishSpecies。標準はメダカ） */
  species?: SwimSpecies;
  /** 個体差（種の倍率に掛ける。0.88〜1.12。保存の番号の乱数から決まるので、読み直しても同じ）。無し = 1 */
  size?: number;
  /** 今の行動・その残り時間（秒） */
  act?: SwimAct;
  actT?: number;
  /** 驚き（0..1。逃げた後しばらく群れが固まり、低く泳ぐ） */
  alarm?: number;
  /** 採食：つつく所・残りの回数・突く／休む時間 */
  tgt?: [number, number, number];
  /** 本物の餌（SWIM_STYLE.hunts の種）：狙っている餌・満腹の残り（秒） */
  meal?: FishMeal;
  fed?: number;
  /** 寄って行った砂煙り（舞った粒をつつく。AquaLife.stirred） */
  stir?: StirSpot;
  picks?: number;
  pickT?: number;
  restT?: number;
  /** 個体差（速さの揺らぎの位相） */
  seed?: number;
  /** 遠くで間引いている間に溜めた時間（AquaScale.SimClock。更新の細かさ） */
  clk?: SimClock;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  heading: number;
  pitch: number;
  /** 尾の振りの位相 */
  phase: number;
  school: number;
  /** 群れの中の生まれる位置（戻る・置く時だけ。泳ぐ間は群れの規則で並ぶ） */
  off: [number, number, number];
  /** 逃げている強さ（0..1。尾を速く振る） */
  fear: number;
  /** 明かりの切り替えに驚くまでの残り（秒。無し = 驚いていない） */
  startleT?: number;
  /** カニが近くに来てからの時間（気づくまでの間。第 5 段階） */
  alertT?: number;
  /** 食べられている（AquaEat）：動かない・残り（0..1。小さくなる）・食べ終えて消えた */
  eat?: Eaten;
  /** 開発用設定ボードで生成した個体（保存しない） */
  debug?: boolean;
  /** 標準配置の個体番号（捕食の保存用）。 */
  slot?: number;
  // ---- 2026-12-15 種ごとの習性（SwimStyle の bury・perch・territory・puff・garden。保存しない）
  /** 砂に潜っている度合い（0 = 出ている・1 = 潜り終えた）と、潜る間に砂を巻き上げる間合い（秒） */
  burrow?: number;
  digT?: number;
  /** 膨らんでいる度合い（0..1）・膨らんだまま保つ残り（秒）。girth = 描く幅・高さの倍率（AquariumRenderer） */
  puff?: number;
  puffT?: number;
  girth?: number;
  /** 縄張りの追い払いの間合い（秒） */
  chaseT?: number;
  /** 巣穴（チンアナゴ）：巣穴の位置・出している度合い（0..1）・隠れている残り（秒）・餌をついばむ間合い（秒）・前に置いた位置 */
  den?: [number, number];
  out?: number;
  hideT?: number;
  peckT?: number;
  placed?: [number, number, number];
  /** 描く時に体の後ろを隠す：砂から出ている長さ（m。巣穴の魚だけ。AquariumRenderer が砂面より下を描かない） */
  exposed?: number;
  // ---- 2026-12-16 大きな魚の採食（SwimStyle の strike・leap・grub。保存しない）
  /** 待ち伏せの突進：次に狙えるまで（秒）・突進の残り（秒）・狙いがカニか */
  strikeT?: number;
  lunge?: number;
  lungeCrab?: boolean;
  /** 突進中の口と狙いの距離（前の刻み。離れ始めたら行き過ぎ：止まる） */
  lungeD?: number;
  /** 水面から跳び上がっている：上下の速さ（m/秒）・狙いがカニか・当てたか */
  air?: { vy: number; crab: boolean; hit: boolean };
  /** 底をあさる：砂を吐く間合い（秒）・カニを押しのけた後の間（秒） */
  grubT?: number;
  nudgeT?: number;
}

/** 食べられた生き物の状態（1 口目から動かなくなり、残りに合わせて小さくなる。食べ終えると消える） */
export interface Eaten {
  left: number;
  gone: boolean;
  /** 底へ沈む速さ（離された食べかけ） */
  vy: number;
  /** 食べ終えて消えてからの時間（秒）。 */
  goneT?: number;
}

interface School {
  /** 群れの種（無し = 水槽の小魚の種。同居する別種の群れ FishGroup は種を持つ） */
  species?: SwimSpecies;
  /** 群れの住む範囲の中心と広がり（この中を行き先が動く） */
  c: [number, number, number];
  rx: number;
  rz: number;
  ry: number;
  /** 行き先が移る速さの目安（以前の輪を回る速さ） */
  speed: number;
  /** 今の行き先・次に選び直すまでの時間 */
  g: [number, number, number];
  gT: number;
}

/** 本編以外（比較ページ）で群れの配置を決める：[中心 x, y, z, 広がり x, z, y, 速さ, 数] */
export type SchoolDef = [number, number, number, number, number, number, number, number];

export type ShrimpState = 'idle' | 'walk' | 'dart';

export interface Shrimp {
  recovery?: MovementRecovery;
  clk?: SimClock;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  heading: number;
  state: ShrimpState;
  timer: number;
  home: [number, number];
  range: number;
  /** 脚・触角の動きの位相 */
  phase: number;
  /** 歩く目標 */
  tx: number;
  tz: number;
  airborne: boolean;
  /** カニが近くに来てからの時間（気づくまでの間。第 5 段階） */
  alertT?: number;
  /** 食べられている（AquaEat） */
  eat?: Eaten;
  /** 開発用設定ボードで生成した個体（保存しない） */
  debug?: boolean;
  /** 標準配置の個体番号（捕食の保存用）。 */
  slot?: number;
  /** レッドビー（主水槽の標準）：行動と体の動きへ渡す値（AquaRedBee）。保存しない */
  rb?: RedBeeMind;
  /**
   * 陸（水の外）にいる：横倒しで跳ねる（AquaLife.updateStranded）。t = 陸に出てからの秒・roll = 横倒しの傾き・vigor = 跳ねる強さ・
   * hopT = 次に跳ねるまで・side = 倒れている側。水に戻ると消える。保存しない
   */
  land?: { t: number; roll: number; vigor: number; hopT: number; side: number };
}

/** エビのつかみ点（体の中心）の、足元からの高さ（体の大きさ CREATURE_SIZE.shrimp に掛ける。AquaCatch・描画で共通） */
export const SHRIMP_GRIP_Y = 0.04;

/**
 * 陸に放されたエビ（2026-12-14 実機レビュー）：消さずに横倒しで跳ねる。配布のレッドビーのキットには陸の動きが無いので、配布の魚のキット
 * （fish-kit の「床で跳ねる」landed：はじめ強く、だんだん弱く、2.4 秒ごとに繰り返す）の考えを使う。
 * - cycle：強弱の周期（秒）・weaken：全体が弱りきるまで（秒）・minVigor：弱りきった後も残る強さ（ときどき身を跳ねる）
 * - hop：跳ねる初速（体の大きさあたり。弱るほど小さく）・gravity：空気中の重力（物の gAir と同じ）・gap：跳ねる間（強い時 → 弱った時）
 */
export const STRAND_TUNE = { cycle: 2.4, weaken: 25, minVigor: 0.12, hop: 4.2, gravity: 24, gap: [0.3, 2.8] as [number, number] };

/** カニの位置（体の中心） */
function nearer(a: Threat, b: readonly Threat[] | undefined, p: { x: number; y: number; z: number }) {
  if (!b?.length) return a;
  const d = (c: Threat) => ((c.x-p.x)**2 + (c.y-p.y)**2 + (c.z-p.z)**2) / (1-(c.concealment??0))**2;
  let best = a, distance = d(a);
  for (const c of b) {
    const next = d(c);
    if (next < distance) { best = c; distance = next; }
  }
  return best;
}

export interface Threat {
  concealment?: number;
  display?: Display;
  x: number;
  y: number;
  z: number;
  /** カニの速さ（ゆっくり忍び寄ると、近くまで逃げない。第 5 段階） */
  speed?: number;
  /** カニの体の半径（m。大きな魚がカニを口に入れられるかの判断：SwimStyle.strike・leap） */
  radius?: number;
}

/** 大きな魚がカニに触れた（main が CrabController.stagger へつなぐ）：spit = 吸い込んで吐き出した・knock = 水面から跳んで当たった・
 *  nudge = 口先で押しのけた。(dx, dz) = 押す向き（水平の単位。水槽の座標）・power = 0..1 */
/** カニへの作用：吐き出す（バス）・水へ落とす（アロワナ）・押しのける（コイ）・鋏で挟んで引き寄せる（テナガエビ） */
export type CrabHitKind = 'spit' | 'knock' | 'nudge' | 'pinch';

/**
 * 第 5 段階：気づくまでの間（秒。近くに来てもすぐには逃げない。その間にハサミが届けば捕まえられる）と、忍び寄る速さ・
 * そのときの逃げ始める距離
 */
/**
 * 小さな生き物の調整値（開発用設定ボード「生き物の挙動」。ここの値が標準 = これまでの挙動）
 * - noticeFish / noticeShrimp：気づくまでの間（秒）・sneakSpeed：これより遅いカニは忍び寄っている（m/秒）
 * - fleeFish / fleeShrimp：逃げ始める距離（m）・sneakFish / sneakShrimp：忍び寄られたときの逃げ始める距離（m）
 * - fishSpeed：巡航速度の倍率・fishFear：跳び出した後の退避速度の係数
 * - shrimpWalk：エビの歩く速さ（m/秒）・shrimpDart：跳ねて逃げる速さ（m/秒）・shrimpRest：止まって休む時間の倍率（小さいほどよく動く）
 */
export const LIFE_TUNE = {
  noticeFish: 0.35, noticeShrimp: 0.28, sneakSpeed: 0.7, sneakFish: 0.9, sneakShrimp: 0.55, fleeFish: 1.9, fleeShrimp: 1.15,
  fishSpeed: 1, fishFear: 9, shrimpWalk: 0.32, shrimpDart: 3.2, shrimpRest: 1,
  /** 水槽灯を急に点けた・消した瞬間に驚いて跳び出す魚の割合（残りは群れの跳び出しの伝わりで続く）と、反応の遅れの幅（秒） */
  startleOn: 0.3, startleOff: 0.12, startleLag: 0.35,
  /**
   * 砂煙りに寄る：底が掘られると、舞った粒や掘り出された小さな餌を目当てに、近くの魚が少し遅れて恐る恐る寄ってつつく
   * （掘る生き物の後を魚が付いて回る、野外・水槽でよく見る関係）。stirReach = 気づく距離（全長の倍）・stirJoin = 寄る割合・
   * stirLife = 舞った所を覚えている時間（秒）・stirWary = 掘った生き物から保つ距離（逃げ始める距離の倍）
   */
  stirReach: 16, stirJoin: 0.65, stirLife: 12, stirWary: 1.25,
  /** 水面をつつくと立つ小さな波紋の強さ（0 = 立てない） */
  pickRipple: 0.22,
};

export class AquaLife {
  readonly fish: Fish[] = [];
  readonly shrimp: Shrimp[] = [];
  shrimpAge?: (s:Shrimp)=>number;
  /** ハサミに挟まれている生き物（第 5 段階。ふだんの動きを止め、位置は AquaCatch の LifeGrab が決める） */
  readonly caught = new Set<Fish | Shrimp>();
  private readonly schools: School[] = [];
  private readonly rng: Rng = mulberry32(77);
  /** 水槽の小魚の種（従来の群れ）が今の水質で暮らせるか。同居する別種の群れは fishActive で種ごとに見る */
  get fishOn() { return this.population.allows('fish'); }
  /** その個体を動かし・描き・捕まえられるか（種の水質が合う、または開発用に生成した個体） */
  fishActive(f: Fish): boolean {
    return !!f.debug || (f.species && this.population.fishGroups.length ? this.population.allowsFish(f.species) : this.fishOn);
  }
  /** 個体の種（無ければ水槽の小魚の種） */
  fishKind(f: Fish): SwimSpecies { return f.species ?? this.fishSpecies; }
  /** 個体の大きさ（倍率）：種の倍率 × 個体差。描画・当たり判定・泳ぐ速さ・把持・捕食に同じ値を使う */
  fishSize(f: Fish): number { return fishScale(this.fishKind(f)) * (f.size ?? 1); }
  /** 個体の全長（m）：模型の長さ（キットの魚はどの種も 0.38 にそろえる）× 大きさ */
  fishLength(f: Fish): number { return CREATURE_SCALE.fish.model * this.fishSize(f); }
  /**
   * 上下の余白に使う大きさ：メダカの倍率を上限にする。主水槽の水深は約 2.6（112 mm）で、上下の余白を全長に比例させると
   * タカハヤ（90 mm）が居られる高さが無くなる。魚の体高は全長の 2 割ほどなので、上下は体の高さ、前後左右の先読み・壁の余白は全長で見る
   */
  private fishHeightSize(f: Fish | undefined, s?: School): number {
    return Math.min(f ? this.fishSize(f) : fishScale(s?.species ?? this.fishSpecies), CREATURE_SIZE.fish);
  }
  get shrimpOn() { return this.population.allows('shrimp'); }
  /** エビをレッドビーの習性で動かす（AquaRedBee）。主水槽は標準で true（main.ts）。?redbee=prev・off と、ほかの水槽は前の動き */
  redBee = false;
  /** 小魚の枠の種（泳ぎ方 SWIM_STYLE）。標準はメダカ。?kitfish=<id> の試しでその種の泳ぎ方と生態にする（AquaModelTrial） */
  fishSpecies: SwimSpecies = 'medaka';
  /** 比較ページの餌（レッドビーが匂いで寄って食べる。本編では未使用） */
  food?: RedBeeFood[];
  /** 本物の餌を探す（SWIM_STYLE.hunts のある種：タカハヤ）。main が餌粒・淡水の生き物から書く */
  meals: FishMeals | null = null;
  readonly mealStats = { found: 0, eaten: 0 };
  /** 満腹の長さ（秒。食べた後しばらく本物の餌を追わない） */
  static FED_T = 25;
  private goneT = 0;
  /** 水面を破る出来事（水面をつついた小さな波紋）。main が本編の水槽の描画へつなぐ（無ければ出さない） */
  surface?: SurfaceEmitter;
  /** 最近、底が掘られて舞った所（新しい順に数か所。近い所は 1 つにまとめる） */
  readonly stirs: StirSpot[] = [];
  /** 魚が保つ距離を測る相手（直前の更新のカニ） */
  private wary: Threat | null = null;
  readonly stirStats = { spots: 0, joined: 0, picks: 0, ripples: 0 };
  /** 魚が底の砂を巻き上げる（潜る・跳び出す・巣穴を掘る）。main・AquaTankSpace が水槽の座標を世界へ直して AquaStir.stir へつなぐ（無ければ出さない） */
  stirOut?: (kind: StirKindId, x: number, y: number, z: number, power: number) => void;
  /** 種ごとの習性が起きた回数（検査・開発用） */
  readonly habitStats = { burrowed: 0, burst: 0, puffed: 0, chases: 0, retreats: 0, perches: 0, strikes: 0, spits: 0, leaps: 0, grubs: 0, nudges: 0 };
  /** 大きな魚がカニに触れた（SwimStyle.strike・leap・grub）。main・AquaTankSpace が向きを世界へ直してカニへ渡す（無ければ何もしない） */
  crabHit?: (kind: CrabHitKind, dx: number, dz: number, power: number) => void;

  /** 底が掘られた・もぐった（AquaStir.stir から）。近くの魚の行動を早めに選び直させ、寄るかどうかを決めさせる */
  stirred(kind: string, x: number, y: number, z: number, power: number) {
    const B = this.world.bounds;
    // この水槽の水の中の出来事だけ（ほかの水槽・陸の上では寄らない）
    if (!STIR_FOOD.has(kind) || power < 0.15 || !this.fish.length || y > B.waterY || y < B.floorY - 1
      || x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) return;
    const L = CREATURE_SCALE.fish.model * fishScale(this.fishSpecies);
    let s = this.stirs.find(o => Math.hypot(o.x - x, o.z - z) < 2.5 * L);
    if (s) Object.assign(s, { x: (s.x + x) / 2, y: Math.max(s.y, y), z: (s.z + z) / 2, t: this.time, power: Math.max(s.power, power) });
    else {
      s = { x, y, z, t: this.time, power };
      this.stirs.unshift(s);
      if (this.stirs.length > 4) this.stirs.pop();
      this.stirStats.spots++;
    }
    const reach = LIFE_TUNE.stirReach * L;
    for (const f of this.fish) {
      if (f.eat || f.stir || (f.alarm ?? 0) > 0.35 || (f.act !== 'school' && f.act !== 'hover')) continue;
      if (Math.hypot(f.x - x, f.z - z) < reach) f.actT = Math.min(f.actT ?? 0, 0.4 + this.rng() * 2.6);
    }
  }

  /** 覚えている中で、この魚が寄れる舞った所（新しい・近い・掘った相手から離して届く） */
  private stirFor(f: Fish, L: number): StirSpot | undefined {
    const reach = LIFE_TUNE.stirReach * L;
    for (const s of this.stirs) if (this.time - s.t < LIFE_TUNE.stirLife && Math.hypot(f.x - s.x, f.z - s.z) < reach) return s;
    return undefined;
  }

  /** layout：本編以外（比較ページ）で群れの配置を決める（省略 = 本編・別の水槽の配置） */
  constructor(private readonly world: AquariumWorld, readonly population: TankPopulation, layout?: readonly SchoolDef[]) {
    const rng = this.rng;
    const t = world.bounds;
    const wet = t.waterY > world.groundAt(0, 0) + .5;
    // 群れ：砂の広場の上 / 洞窟と柱のあいだの開けた水 / 柱の奥（滝壺の手前）
    const defs: [number, number, number, number, number, number, number, number][] = [
      [-10.4, 3.4, 5.4, 2.8, 1.9, 0.5, 0.9, 9], // 排水管（x −6.5, z 5.6）にかからないよう西寄り
      [-3.4, 4.1, -0.6, 2.6, 2.0, 0.6, 1.1, 8],
      [-0.2, 3.9, -7.4, 2.2, 1.3, 0.4, 0.8, 7],
    ];
    if (world.placement) {
      const floor = world.groundAt(0, 0);
      const r=population.schoolRadius;
      const water=t.waterY-floor;
      const lane=r ? Math.min(water*.5,r+.91) : water*.5;
      defs.splice(0, defs.length, [0,floor+lane,0,
        r ? Math.min(t.maxX*.4,t.maxX-r-.7) : t.maxX*.55,
        r ? Math.min(t.maxZ*.44,t.maxZ-r-.7) : t.maxZ*.55,
        Math.max(0,r ? (lane-r)*.42 : water*.16),.75,4]);
    }
    if (layout) defs.splice(0, defs.length, ...layout);
    let slot = 0;
    defs.forEach(([cx, cy, cz, rx, rz, ry, speed, n], si) => {
      this.schools.push({ c: [cx, cy, cz], rx, rz, ry, speed, g: [cx, cy, cz], gT: 0 });
      for (let i = 0; i < n; i++, slot++) {
        const off: [number, number, number] = [(rng() - 0.5) * 1.3, (rng() - 0.5) * 0.6, (rng() - 0.5) * 1.3];
        const phase = rng() * 6.28;
        if ((!world.placement || wet) && population.preySlots.fish.includes(slot)) {
          if(population.schoolRadius){
            const spread=population.preySlots.fish.length===1?0:Math.min(t.maxX-rx-population.schoolRadius,.12+2*population.schoolRadius);
            off[0]=(i-1)*spread;
            off[1]*=.32;
            off[2]*=.7;
          }
          this.fish.push({ x: cx + off[0] + rx * (rng() - 0.5), y: cy + off[1], z: cz + off[2] + rz * (rng() - 0.5), vx: 0, vy: 0, vz: 0, heading: rng() * 6.28, pitch: 0, phase, school: si, off, fear: 0, slot, seed: rng() * 100 });
        }
      }
    });
    // 小魚の枠に同居する別種の群れ（FishGroup）。乱数は種ごとに別にし、従来の群れの位置・個体を変えない。
    // 個体差は保存の番号から決まる（読み直しても同じ大きさ）
    if (!world.placement || wet) for (const g of population.fishGroups) {
      const [cx, cy, cz, rx, rz, ry, speed] = g.school, gr = mulberry32(1009 + g.slots[0]);
      const si = this.schools.push({ species: g.species, c: [cx, cy, cz], rx, rz, ry, speed, g: [cx, cy, cz], gT: 0 }) - 1;
      g.slots.forEach((slot, n) => {
        const off: [number, number, number] = [(gr() - 0.5) * 1.3 * rx / 2, (gr() - 0.5) * ry, (gr() - 0.5) * 1.3 * rz / 2];
        // 品種を混ぜる群れ（錦鯉）：番号の順に品種を回す（読み直しても同じ個体が同じ品種）
        this.fish.push({ species: g.mix?.[n % g.mix.length] ?? g.species, size: 0.88 + 0.24 * gr(), x: cx + off[0], y: cy + off[1], z: cz + off[2], vx: 0, vy: 0, vz: 0,
          heading: gr() * 6.28, pitch: 0, phase: gr() * 6.28, school: si, off, fear: 0, slot, seed: gr() * 100 });
      });
    }
    // エビの住みか（x, z, 歩き回る範囲）：広場・森・岩の柱の根元・浅瀬・流木の小屋の中・倒木の中・洞窟の中
    const L = world.landmarks;
    const homes: [number, number, number][] = [
      [-4.4, 7.4, 1.0], [-10.4, 7.4, 1.0], [-2.6, 6.6, 0.9],
      [-11.4, -5.6, 1.2], [-6.8, -6.2, 0.9],
      [-1.3, -5.0, 0.9], [0.6, 5.6, 0.8],
      [L.hut.x, L.hut.z, 0.6],
      [(L.logA[0] + L.logB[0]) / 2, (L.logA[2] + L.logB[2]) / 2, 1.0],
      [-12.6, -1.3, 0.8],
    ];
    if (world.placement) homes.splice(0, homes.length, [-t.maxX*.45, t.maxZ*.35, .8], [0, -t.maxZ*.35, .7], [t.maxX*.4, t.maxZ*.2, .6]);
    if(world.placement && population.preySlots.shrimp.length>3) homes.push(...homes.slice(0,3));
    for (const [slot, [hx, hz, range]] of homes.entries()) {
      const heading = rng() * 6.28, timer = rng() * 2, phase = rng() * 6.28;
      if ((world.placement && !wet) || !population.preySlots.shrimp.includes(slot)) continue;
      const y = this.homeFloor(hx, hz);
      this.shrimp.push({ x: hx, y, z: hz, vx: 0, vy: 0, vz: 0, heading, state: 'idle', timer, home: [hx, hz], range, phase, tx: hx, tz: hz, airborne: false, slot });
    }
  }

  /** 屋根のある場所（小屋・倒木・洞窟）では、床から探し始める高さ */
  private homeFloor(x: number, z: number): number {
    let start = this.world.groundAt(x, z) + 0.35;
    // 岩に埋まった位置から下向きに探すと、その位置自体が床になってしまう。
    while (start < this.world.bounds.waterY && this.world.solid(x, start, z) < 0) start += 0.12;
    return this.floorAt(x, z, start);
  }

  private floorAt(x: number, z: number, yFrom: number): number {
    return this.world.surfaceBelow(x, yFrom, z);
  }

  /** 底の高さ（yFrom から下へ探す）。描画の差し替え（配布のエビの脚の接地：KitShrimp）が読む */
  floorBelow(x: number, z: number, yFrom: number): number {
    return this.floorAt(x, z, yFrom);
  }

  /** 遠くの小魚の更新を間引く距離（0 = 間引かない。画質の設定）・間引いた数（検証） */
  lodSkipped = 0;
  private frameNo = 0;
  /** 直前の明かり（点灯・消灯の切り替わりを見る。最初の更新では驚かない） */
  private lastNight?: boolean;

  /** 時刻（秒。乱れの波の位相） */
  private time = 0;

  /** lamp：水槽の明かり（false = 夜。小魚は低く休む。undefined = 昼） */
  update(dt: number, threat: Threat, elapsed = dt, lamp?: boolean, partner?: readonly Threat[]) {
    if (dt <= 0) return;
    this.time += dt;
    this.updateFish(dt, threat, lamp === false, partner);
    this.updateShrimp(dt, threat, partner);
    this.goneT += elapsed;
    if (this.goneT >= 1) {
      const changed = this.respawn(this.goneT, threat, partner);
      this.goneT = 0;
      return changed;
    }
  }

  /** 食べ終えて消えた個体：時間が経つと、カニから離れた群れ・住みかに新しい個体として戻る */
  private respawn(dt: number, t: Threat, partner?: readonly Threat[]) {
    let changed = false;
    const back = (b: Fish | Shrimp, wait: number, x: number, y: number, z: number): boolean => {
      const e = b.eat;
      if (!e?.gone || this.caught.has(b)) return false;
      const elapsed = e.goneT ?? 0;
      e.goneT = Math.min(wait, elapsed + dt);
      if (!b.debug && elapsed !== e.goneT) changed = true;
      if (e.goneT < wait || Math.hypot(x - t.x, z - t.z) < this.population.distance.prey ||
        partner?.some(c => Math.hypot(x - c.x, z - c.z) < this.population.distance.prey)) return false;
      if (!b.debug) changed = true;
      b.eat = undefined;
      b.vx = b.vy = b.vz = b.alertT = 0;
      b.x = x;
      b.y = y;
      b.z = z;
      return true;
    };
    const { preyRespawn } = this.population;
    const shrimpOn = this.shrimpOn;
    for (const f of this.fish) {
      if (!this.fishActive(f)) continue;
      const s = this.schools[f.school];
      if (s && back(f, preyRespawn.fish, s.c[0] + f.off[0], s.c[1] + f.off[1], s.c[2] + f.off[2])) {
        f.fear = f.alarm = 0;
        Object.assign(f, newSwimBody());
        f.act = undefined;
      }
    }
    for (const s of this.shrimp) {
      if (!s.eat?.gone || (!shrimpOn && !s.debug)) continue;
      if (back(s, preyRespawn.shrimp, s.home[0], this.homeFloor(s.home[0], s.home[1]), s.home[1])) {
        s.state = 'idle';
        s.airborne = false;
        s.timer = 1;
      }
    }
    return changed;
  }

  /**
   * 水の外のエビ（STRAND_TUNE）：横倒しになり、間をおいて跳ねる。着地は足元の面（陸・台・床）。水に入ったら普段の暮らしへ戻り、
   * 住みかをその場所にする（遠くの住みかへ瞬間移動しない）。水の中なら false（普段の更新を続ける）
   */
  private updateStranded(dt: number, s: Shrimp, size: number, lift: number): boolean {
    const w = this.world;
    const wet = w.insideTank(s.x, s.z) && s.y + lift < w.waterLevelAt(s.x, s.y + lift, s.z);
    if (wet) {
      if (s.land) {
        s.land = undefined;
        s.home[0] = s.x;
        s.home[1] = s.z;
        s.state = 'idle';
        s.timer = 1;
        s.vx = s.vz = 0;
        s.vy = Math.min(0, s.vy);
      }
      return false;
    }
    const T = STRAND_TUNE, rng = this.rng;
    const L = s.land ??= { t: 0, roll: 0, vigor: 1, hopT: 0.15, side: rng() < 0.5 ? 1 : -1 };
    L.t += dt;
    const tire = Math.max(T.minVigor, 1 - L.t / T.weaken);
    L.vigor = tire * (1 - 0.6 * ((L.t % T.cycle) / T.cycle));
    // 横倒し（跳ねている間は少しずつ起き、着地でまた倒れる）
    L.roll += ((s.airborne ? 0.6 : 1.45) * L.side - L.roll) * (1 - Math.exp(-dt * 8));
    s.state = 'dart';
    s.phase += dt * 18 * L.vigor;
    if (!s.airborne && (L.hopT -= dt) <= 0) {
      const a = rng() * Math.PI * 2, v = T.hop * size * (0.35 + 0.65 * L.vigor);
      s.vx = Math.cos(a) * v * 0.35;
      s.vz = Math.sin(a) * v * 0.35;
      s.vy = v;
      s.airborne = true;
      s.heading += (rng() - 0.5) * 2;
      if (rng() < 0.4) L.side = -L.side;
      L.hopT = T.gap[0] + (T.gap[1] - T.gap[0]) * (1 - L.vigor) + rng() * 0.3;
    }
    if (s.airborne) {
      const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt;
      if (w.contactSolid(nx, s.y + lift, nz) > 0.03 * size) {
        s.x = nx;
        s.z = nz;
      } else s.vx = s.vz = 0;
      s.vy -= T.gravity * size * dt;
      s.y += s.vy * dt;
      const floor = w.surfaceBelow(s.x, s.y + 0.3 * size, s.z);
      if (s.y <= floor) {
        s.y = floor;
        s.vy = 0;
        s.vx = s.vz = 0;
        s.airborne = false;
      }
    } else s.y = w.surfaceBelow(s.x, s.y + 0.3 * size, s.z);
    return true;
  }

  /**
   * 食べかけ（離された・落ちた）：底まで沈んで止まる（動かない。食べ終えて消えた個体は何もしない）。lift = 底からの高さ
   */
  private sinkEaten(dt: number, b: Fish | Shrimp, lift: number) {
    const e = b.eat!;
    if (e.gone) return;
    const floor = this.world.surfaceBelow(b.x, b.y + 0.3, b.z) + lift;
    if (b.y > floor + 1e-3) {
      e.vy = Math.max(-0.9, e.vy - 1.6 * dt);
      b.y = Math.max(floor, b.y + e.vy * dt);
    } else {
      b.y = floor;
      e.vy = 0;
    }
    if ('pitch' in b) b.pitch *= Math.exp(-dt * 3);
  }

  /** ボード／不具合報告用。距離待ちは時間を満たしても帰還点にカニが近い個体。 */
  status(kind: 'fish' | 'shrimp', drawn: number) {
    const list = this[kind], enabled = kind === 'fish' ? this.fishOn : this.shrimpOn;
    let waiting = 0, distanceWait = 0, partial = 0, caught = 0, invalid = 0, outside = 0, buried = 0;
    for (const b of list) {
      if (this.caught.has(b)) caught++;
      if (b.eat?.gone) {
        waiting++;
        if (!this.caught.has(b) && (b.eat.goneT ?? 0) >= this.population.preyRespawn[kind]) distanceWait++;
        continue;
      }
      if (b.eat) partial++;
      if (![b.x, b.y, b.z, b.vx, b.vy, b.vz, b.phase, b.heading, 'pitch' in b ? b.pitch : 0].every(Number.isFinite)) invalid++;
      else if (!this.world.insideTank(b.x, b.z) || b.y < this.world.bounds.floorY || b.y > this.world.bounds.waterY) outside++;
      else if (this.world.contactSolid(b.x, b.y + (kind === 'shrimp' ? 0.08 : 0), b.z) < -0.03) buried++;
    }
    return { registered: list.length, alive: list.length - waiting - partial, partial, drawn, waiting, distanceWait, caught, enabled, invalid, outside, buried };
  }

  /** 食べられた生き物の一覧（保存用） */
  eatenList(): AquaLifeEaten[] {
    const out: AquaLifeEaten[] = [];
    for (const kind of ['fish', 'shrimp'] as const) {
      for (const { eat, slot, x, y, z } of this[kind]) {
        if (eat && slot !== undefined) out.push({ kind, i: slot, left: eat.left, gone: eat.gone, goneT: eat.goneT, x, y, z });
      }
    }
    return out;
  }

  /** 開発用設定ボード：エビを (x, z) に置く（巣 = その場所、歩き回る範囲 range）。保存しない */
  spawnShrimp(x: number, z: number, range = 0.8): Shrimp {
    const y = this.homeFloor(x, z);
    const s: Shrimp = { x, y, z, vx: 0, vy: 0, vz: 0, heading: this.rng() * 6.28, state: 'idle', timer: this.rng() * 2, home: [x, z], range, phase: this.rng() * 6.28, tx: x, tz: z, airborne: false, debug: true };
    this.shrimp.push(s);
    return s;
  }

  /** 開発用設定ボード：小魚を (x, y, z) に置く（いちばん近い群れに入る。保存しない） */
  spawnFish(x: number, y: number, z: number): Fish {
    let si = 0, bd = Infinity;
    this.schools.forEach((sc, i) => {
      const d = Math.hypot(sc.c[0] - x, sc.c[2] - z);
      if (d < bd) [bd, si] = [d, i];
    });
    const r = this.rng;
    const f: Fish = { x, y, z, vx: 0, vy: 0, vz: 0, heading: r() * 6.28, pitch: 0, phase: r() * 6.28, school: si, off: [(r() - 0.5) * 1.2, (r() - 0.5) * 0.5, (r() - 0.5) * 1.2], fear: 0, debug: true, seed: r() * 100 };
    this.fish.push(f);
    return f;
  }

  /** 開発用設定ボードで置いた個体を取り除く（挟まれている・食べられている個体も） */
  removeCritter(b: Fish | Shrimp) {
    this.caught.delete(b);
    const list = (this.fish as (Fish | Shrimp)[]).includes(b) ? (this.fish as (Fish | Shrimp)[]) : (this.shrimp as (Fish | Shrimp)[]);
    const i = list.indexOf(b);
    if (i >= 0) list.splice(i, 1);
  }

  /** 保存から戻す（番号が範囲外の物は捨てる）。戻した数 */
  restoreEaten(list: readonly AquaLifeEaten[]): number {
    let n = 0;
    for (const e of list) {
      const b = this[e.kind].find((c) => c.slot === e.i);
      if (!b) continue;
      b.eat = { left: clamp(e.left, 0, 1), gone: e.gone || e.left <= 0, goneT: e.goneT ?? 0, vy: 0 };
      if (!b.eat.gone) {
        b.x = clamp(e.x, this.world.bounds.minX + 0.2, this.world.bounds.maxX - 0.2);
        b.z = clamp(e.z, this.world.bounds.minZ + 0.2, this.world.bounds.maxZ - 0.2);
        b.y = clamp(e.y, this.world.bounds.floorY, this.world.bounds.waterY - 0.15);
      }
      n++;
    }
    return n;
  }

  /** 群れの種の全長（m。個体差なし）：行き先の選び方に使う */
  private schoolLen(s: School) { return CREATURE_SCALE.fish.model * fishScale(s.species ?? this.fishSpecies); }

  /** 群れの行き先を選ぶ：住む範囲の中の、好む深さの開けた水（岩・流木の中は避ける）。驚いた後・夜は低い所 */
  private pickGoal(s: School, night: boolean, alarm: number) {
    const w = this.world, b = w.bounds, rng = this.rng, L = this.schoolLen(s), H = CREATURE_SCALE.fish.model * this.fishHeightSize(undefined, s), st: SwimStyle = SWIM_STYLE[s.species ?? this.fishSpecies];
    const band = (st.nocturnal ? !night : night) ? st.nightDepth : st.depth;
    for (let k = 0; k < 10; k++) {
      const x = clamp(s.c[0] + (rng() * 2 - 1) * s.rx, b.minX + 2.5 * L, b.maxX - 2.5 * L);
      const z = clamp(s.c[2] + (rng() * 2 - 1) * s.rz, b.minZ + 2.5 * L, b.maxZ - 2.5 * L);
      const g = w.groundAt(x, z), top = b.waterY - 1.2 * H;
      if (top - g < 2.5 * H) continue;
      const f = clamp(lerp(band[0], band[1], rng()) - 0.3 * alarm, 0, 1);
      // 底で暮らす魚：行き先は底（開けた所）
      if (st.bottom !== undefined) {
        const y = g + st.bottom * H;
        if (w.contactSolid(x, y + 0.5 * H, z) < 1.2 * H) continue;
        s.g[0] = x; s.g[1] = y; s.g[2] = z;
        return;
      }
      // 本編の群れの高さ（設計した中心 c[1]）より大きく下へは行かない（昼）
      const y = Math.max(lerp(g + 1.5 * H, top, f), night || alarm > 0.3 ? g + 1.5 * H : Math.min(top, s.c[1] - s.ry - 2 * H));
      if (w.contactSolid(x, y, z) < 2.5 * H) continue;
      s.g[0] = x; s.g[1] = y; s.g[2] = z;
      return;
    }
    s.g[0] = s.c[0]; s.g[1] = s.c[1]; s.g[2] = s.c[2];
  }

  /** 行動を選び直す（メダカ：昼は群泳・定位・採食、夜は低く休む。驚いた後はしばらく固まって泳ぐ） */
  private chooseAct(f: Fish, night: boolean) {
    const r = this.rng(), st: SwimStyle = SWIM_STYLE[f.species ?? this.fishSpecies];
    f.tgt = undefined; f.pickT = f.restT = 0; f.stir = undefined;
    // 夜に動く種は、明かりの昼と夜を入れ替えて休む・動く
    if (st.nocturnal) night = !night;
    // 驚いた後に砂へ潜って隠れる種（カマツカ・シマドジョウ）：しばらく眼だけ出して辺りをうかがう
    if ((f.alarm ?? 0) > 0.35 && st.bury && st.bury.when !== 'rest') { f.act = 'rest'; f.actT = 8 + r * 12; return; }
    if ((f.alarm ?? 0) > 0.35) { f.act = 'school'; f.actT = 2 + r * 2; return; }
    if (night) { [f.act, f.actT] = r < 0.85 ? ['rest', 12 + r * 18] : ['hover', 5 + r * 5]; return; }
    // 底が掘られて粒が舞った：近くの魚は寄って、掘った生き物から少し離れた所で舞った粒をつつく（底の魚は除く）
    if (st.bottom === undefined && this.stirs.length) {
      const s = this.stirFor(f, this.fishLength(f));
      if (s && r < LIFE_TUNE.stirJoin) {
        f.act = 'forage'; f.actT = 10 + this.rng() * 6; f.picks = 3 + Math.floor(this.rng() * 4); f.stir = s;
        this.stirStats.joined++;
        return;
      }
    }
    // 本物の餌に気づいたら採食へ（満腹の間は除く）
    if (st.hunts && !(f.fed! > 0) && this.meals) {
      const L = this.fishLength(f), m = this.meals(f.x, f.y, f.z, st.hunts * L, (st.gape ?? 0.1) * L);
      if (m) { f.act = 'forage'; f.actT = 14; f.picks = 1; f.meal = m; this.mealStats.found++; return; }
    }
    const a = st.acts;
    if (r < a.school) { f.act = 'school'; f.actT = 6 + this.rng() * 9; }
    else if (r < a.school + a.hover) { f.act = 'hover'; f.actT = 3 + this.rng() * 5; }
    else { f.act = 'forage'; f.actT = 14; f.picks = 2 + Math.floor(this.rng() * 4); }
  }

  /** 採食でつつく所：水面（メダカの口は上向き）か、前の底・物の表面。開けた所だけ */
  private forageTarget(f: Fish, L: number): [number, number, number] | undefined {
    const w = this.world, b = w.bounds, rng = this.rng, st: SwimStyle = SWIM_STYLE[f.species ?? this.fishSpecies];
    const s = f.stir;
    if (s && this.time - s.t < LIFE_TUNE.stirLife) {
      // 舞った粒の中（底から少し上、煙りの広がり）。掘った生き物から逃げ始める距離より外に保つ
      const H = CREATURE_SCALE.fish.model * this.fishHeightSize(f), t = this.wary;
      const keep = LIFE_TUNE.fleeFish * LIFE_TUNE.stirWary;
      for (let k = 0; k < 6; k++) {
        const a = rng() * 6.28, r = (0.4 + rng() * 2.2) * L;
        let x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
        if (t) {
          const ox = x - t.x, oz = z - t.z, od = Math.hypot(ox, oz);
          if (od < keep) {
            const ux = od > 1e-3 ? ox / od : Math.sin(a), uz = od > 1e-3 ? oz / od : Math.cos(a);
            x = t.x + ux * keep; z = t.z + uz * keep;
          }
        }
        x = clamp(x, b.minX + 1.5 * L, b.maxX - 1.5 * L);
        z = clamp(z, b.minZ + 1.5 * L, b.maxZ - 1.5 * L);
        const g = w.groundAt(x, z);
        const y = Math.min(b.waterY - 1.2 * H, Math.max(g + 0.6 * H, s.y) + (0.2 + rng() * 1.6) * H);
        if (w.contactSolid(x, y, z) < 0.45 * H) continue;
        this.stirStats.picks++;
        return [x, y, z];
      }
      f.stir = undefined;
    }
    for (let k = 0; k < 6; k++) {
      const a = f.heading + (rng() - 0.5) * 2.2, r = (1.2 + rng() * 2.6) * L;
      const x = clamp(f.x + Math.sin(a) * r, b.minX + 1.5 * L, b.maxX - 1.5 * L);
      const z = clamp(f.z + Math.cos(a) * r, b.minZ + 1.5 * L, b.maxZ - 1.5 * L);
      // 底の魚は底の表面のすぐ上（口が下向き）。底床との距離は体の上で測る
      const lie = st.bottom !== undefined ? st.bottom * 1.5 : 0;
      // 上下は体の高さで見る（大きい魚でも浅い水で口を寄せられる。メダカは H = L で従来と同じ）
      const H = CREATURE_SCALE.fish.model * this.fishHeightSize(f);
      // 石の上にとまる種（ヨシノボリ）：周りより高い硬い面（石・流木の上）を選ぶ。上から見下ろして探す
      if (st.perch && k < 5 && rng() < st.perch) {
        const top = w.surfaceBelow(x, b.waterY - 0.5 * H, z);
        if (top - w.groundAt(x, z) < 0.6 * H || w.contactSolid(x, top + (lie + 0.5) * H, z) < 0.35 * H) continue;
        this.habitStats.perches++;
        return [x, top + lie * H, z];
      }
      const y = rng() < st.surfacePick ? b.waterY - 0.55 * H : w.surfaceBelow(x, f.y, z) + (lie || 0.5) * H;
      if (y < w.groundAt(x, z) + Math.min(0.3, lie || 0.3) * H || w.contactSolid(x, y + (lie ? 0.5 * H : 0), z) < 0.35 * H) continue;
      return [x, y, z];
    }
    return undefined;
  }

  private updateFish(dt: number, host: Threat, night: boolean, partner?: readonly Threat[]) {
    const w = this.world, B = w.bounds, rng = this.rng;
    const radius = this.population.schoolRadius;
    const flowing = w.currents.anyFlow();
    this.frameNo++;
    this.wary = host;
    // 明かりの急な切り替え：暗さに慣れた目に急な点灯は強い刺激で、メダカなどの小魚は一斉に跳び出す（消灯でも一部が驚く）。
    // 一部の魚だけが少しずつ遅れて驚き、残りは下の群れの跳び出しの伝わりで続く
    if (this.lastNight !== undefined && this.lastNight !== night) {
      const p = night ? LIFE_TUNE.startleOff : LIFE_TUNE.startleOn;
      for (const f of this.fish) if (!f.eat && !this.caught.has(f) && rng() < p) f.startleT = rng() * LIFE_TUNE.startleLag;
    }
    this.lastNight = night;
    // 群れの行き先：群れの中心が着いた・時間が来たら選び直す（決まった輪は回らない）
    this.schools.forEach((s, si) => {
      s.gT -= dt;
      let n = 0, cx = 0, cy = 0, cz = 0, al = 0;
      for (const f of this.fish) {
        if (f.school !== si || f.eat || this.caught.has(f)) continue;
        cx += f.x; cy += f.y; cz += f.z; al = Math.max(al, f.alarm ?? 0); n++;
      }
      if (s.gT <= 0 || (n && Math.hypot(cx / n - s.g[0], cy / n - s.g[1], cz / n - s.g[2]) < 2.5 * this.schoolLen(s))) {
        this.pickGoal(s, night, al);
        s.gT = (8 + rng() * 10) / Math.max(0.3, s.speed * LIFE_TUNE.fishSpeed);
      }
    });
    let fi = 0;
    for (const f of this.fish) {
      // 遠くの小魚は数フレームおきに、溜めた時間でまとめて進める（共通の更新の細かさ AquaScale.SIM：近く = 毎フレーム・中 = 2・遠く = 4 フレームおき。
      // 食べられている・掴まれている個体は毎フレーム）
      fi++;
      f.clk ??= new SimClock();
      const t = nearer(host, partner, f);
      const dtF = f.clk.step(dt, simTier(Math.hypot(f.x - t.x, f.z - t.z), !!f.eat || this.caught.has(f)), fi, this.frameNo);
      if (dtF <= 0) {
        this.lodSkipped++;
        continue;
      }
      if (!this.fishActive(f)) continue;
      // 挟まれている間：膨らむ種（フグ）は水を飲んで膨らんだまま
      if (this.caught.has(f)) { f.exposed = undefined; this.puffUp(f, dtF, true); continue; }
      this.puffUp(f, dtF, false);
      // 個体の大きさ（種の倍率 × 個体差）。全長 L・当たりの半径・壁からの余白はすべてこの大きさから
      const size = this.fishSize(f), L = this.fishLength(f), vs = this.fishHeightSize(f), H = CREATURE_SCALE.fish.model * vs;
      const clearance = radius ?? 0.22 * vs, margin = radius ?? 0.3 * size, vmargin = radius ?? 0.3 * vs;
      if (f.eat) {
        this.sinkEaten(dtF, f, 0.03 * vs);
        continue;
      }
      if (f.fed) f.fed = Math.max(0, f.fed - dtF);
      if (f.speed === undefined) Object.assign(f, newSwimBody());
      const b = f as Fish & SwimBody;
      const st: SwimStyle = SWIM_STYLE[f.species ?? this.fishSpecies];
      const bottom = st.bottom !== undefined;
      const s = this.schools[f.school];
      const seed = (f.seed ??= rng() * 100);
      // 砂に掘った巣穴の魚（チンアナゴ）は泳がない：巣穴から出し入れするだけ
      if (st.garden) { this.updateGarden(f, b, st, dtF, t, night, L); continue; }
      // 水面から跳び上がっている間（SwimStyle.leap：アロワナ）は放物線で飛ぶだけ
      if (f.air) { this.updateAir(f, b, dtF, L, H, t === host ? t : undefined); continue; }
      // 砂に潜っている（SwimStyle.bury）：見破られにくい（気づいて逃げる距離が短く、気づくのも遅い）
      const buried = st.bury ? (f.burrow ?? 0) : 0;
      const hid = buried > 0.6 ? st.bury!.hide : 1;
      // ---- 気づく・逃げる（第 5 段階：気づくまでの間・忍び寄ると逃げ始める距離が短い。休んでいる魚は気づくのが遅い）
      const ex = f.x - t.x, ey = f.y - t.y, ez = f.z - t.z;
      const ed = Math.hypot(ex, ey, ez);
      const resting = f.act === 'rest';
      const show = DISPLAY_TUNE.fish * perceivedDisplay(t.display, ex, ey, ez, f.heading);
      const alarmGain = show * (.95 + .22 * Math.cos(seed)) * (.93 / L);
      // カニより何倍も大きい魚（SwimStyle.bold）はカニから逃げない（体に触れるほど近づかれてから身をかわす）
      const fr = (((t.speed ?? 9) < LIFE_TUNE.sneakSpeed ? LIFE_TUNE.sneakFish : LIFE_TUNE.fleeFish) * (resting ? 0.75 : 1) * (1-(t.concealment??0)) + 1.65 * alarmGain) * hid * (st.bold ?? 1);
      // 潜っている魚は体（頭から尾）までの距離で気づく：大きな魚は中心からでは尾の上に乗られても気づかない
      let edB = ed;
      if (hid < 1) {
        const sh = Math.sin(f.heading), ch = Math.cos(f.heading);
        const along = Math.max(-0.45 * L, Math.min(0.45 * L, -(ex * sh + ez * ch)));
        // 体に触れる（脚が乗る）ほど近ければ、忍び寄っていても気づく（threat.y は甲の中心なので甲の半径ほど差し引く）
        edB = Math.hypot(-ex - along * sh, Math.max(0, Math.abs(ey) - 0.24), -ez - along * ch) * (fr < 0.36 ? fr / 0.36 : 1);
      }
      f.alertT = edB < fr ? (f.alertT ?? 0) + dtF * (1 + 3 * alarmGain) : 0;
      let alarm = Math.max(0, (f.alarm ?? 0) - dtF * 0.1);
      let fear = 0;
      if (edB < fr && f.alertT > LIFE_TUNE.noticeFish * (resting ? 2 : 1) * (hid < 1 ? 1.5 : 1)) {
        fear = Math.max(0, 1 - ed / LIFE_TUNE.fleeFish);
        // すぐ近くまで来られた膨らむ種は、逃げる代わりに膨らむ（膨らむとゆっくりしか泳げない）
        if (st.puff && ed < 1.3 * L) this.puffUp(f, 0, true);
        if (alarm < 0.7 || (edB < fr * 0.4 && b.escT < 0 && rng() < dtF * 2)) {
          if (!((f.puff ?? 0) > 0.5)) {
            startEscape(b, Math.atan2(ex, ez) + (rng() - 0.5) * 0.9);
            f.act = 'flee'; f.actT = 1.2 + rng() * 1.5;
          }
          // 砂に潜っていた：砂を巻き上げて跳び出す
          if (buried > 0.3) {
            this.stirOut?.('creatureBurrow', f.x, w.groundAt(f.x, f.z), f.z, 0.5 + 0.5 * buried);
            f.burrow = 0;
            this.habitStats.burst++;
          }
        }
        alarm = 1;
      }
      if (f.startleT !== undefined && (f.startleT -= dtF) <= 0) {
        f.startleT = undefined;
        if (b.escT < 0 && !this.caught.has(f) && !f.eat) {
          startEscape(b, f.heading + (rng() - 0.5) * 2.4);
          f.act = 'flee'; f.actT = 0.8 + rng();
        }
        alarm = Math.max(alarm, 0.8);
      }
      // ---- 行動
      f.actT = (f.actT ?? 0) - dtF;
      if (!f.act || f.actT <= 0 || (f.act === 'forage' && (f.picks ?? 0) <= 0)) this.chooseAct(f, night);
      // ---- 縄張り（ヨシノボリ・ヤマメ）：留まっている所へ同じ種が近づくと、突進して追い払う
      if (f.chaseT) f.chaseT = Math.max(0, f.chaseT - dtF);
      if (st.territory && f.act === 'hover' && !f.chaseT && alarm < 0.3) {
        for (const o of this.fish) {
          if (o === f || this.fishKind(o) !== this.fishKind(f) || o.eat || this.caught.has(o) || !this.fishActive(o)) continue;
          if (Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z) > st.territory * L) continue;
          f.act = 'forage'; f.actT = 1.6; f.picks = 1; f.tgt = [o.x, o.y, o.z]; f.meal = undefined; f.stir = undefined;
          f.chaseT = 6 + rng() * 6;
          const ob = o as Fish & SwimBody;
          if (ob.speed !== undefined && ob.escT! < 0) { startEscape(ob, Math.atan2(o.x - f.x, o.z - f.z)); o.act = 'flee'; o.actT = 0.8 + rng() * 0.6; o.burrow = 0; }
          this.habitStats.chases++;
          break;
        }
      }
      // ---- 大きな魚の採食の仕方（2026-12-16。docs/aquarium/creature-fish1216/report.md）
      const crabR = t === host ? (t.radius ?? 0) : 0;
      if (st.strike || st.leap || st.grub) this.bigFish(f, b, st, dtF, L, H, t, crabR, ex, ez, ed, alarm);
      // ---- 群れ：近すぎる仲間から離れ、まわりと向きを揃え、離れたら寄る。仲間の跳び出しは伝わる（群れが一斉に散る）
      let sepX = 0, sepY = 0, sepZ = 0, alX = 0, alZ = 0, alN = 0, coX = 0, coY = 0, coZ = 0, coN = 0;
      for (const o of this.fish) {
        if (o === f || o.school !== f.school || o.eat || this.caught.has(o) || !this.fishActive(o)) continue;
        const ox = o.x - f.x, oy = o.y - f.y, oz = o.z - f.z;
        const d = Math.hypot(ox, oy, oz) / L;
        if (d > st.coh) continue;
        if (d < st.sep) {
          const k = (1 - d / st.sep) / Math.max(d, 0.08);
          sepX -= (ox / L) * k; sepY -= (oy / L) * k; sepZ -= (oz / L) * k;
        }
        if (d < st.align) { alX += Math.sin(o.heading); alZ += Math.cos(o.heading); alN++; }
        coX += ox; coY += oy; coZ += oz; coN++;
        // 少し遅れて隣の魚に伝わる。配列の後ろまで同じフレームで連鎖させない。
        if (o.escT !== undefined && o.escT >= 0.06 + 0.025 * d && o.escT < 0.3 && d < 4) {
          if (alarm < 0.5 && b.escT < 0) {
            startEscape(b, o.heading + (rng() - 0.5) * 1.2);
            f.act = 'flee'; f.actT = 0.8 + rng();
          }
          alarm = Math.max(alarm, 0.8);
        }
      }
      const act = f.act!;
      // ---- 砂に潜る（SwimStyle.bury）：休む時、砂の上の低い所で体をくねらせて潜る（潜る間は砂を少しずつ巻き上げる）。
      //      動き出す・岩の上・驚き続けている間は出る
      let burying = false;
      if (st.bury) {
        const g0 = w.groundAt(f.x, f.z);
        const sandy = w.surfaceBelow(f.x, f.y + 0.5 * L, f.z) - g0 < 0.04 * L;
        const low = f.y - g0 < ((st.bottom ?? 0.1) + 0.6) * L;
        burying = act === 'rest' && sandy && low && alarm < 0.9;
        const was = f.burrow ?? 0;
        f.burrow = burying ? Math.min(1, was + dtF * 0.7) : Math.max(0, was - dtF * 4);
        if (burying && was < 1) {
          if (was === 0) this.habitStats.burrowed++;
          f.digT = (f.digT ?? 0) - dtF;
          if (f.digT <= 0) { this.stirOut?.('creatureBurrow', f.x, g0, f.z, 0.22 + 0.2 * rng()); f.digT = 0.45 + 0.3 * rng(); }
        }
      }
      const burrow = f.burrow ?? 0;
      const W = act === 'school' ? [1.6, 0.8, 0.5 * (1 + 1.5 * alarm), 0.45] : act === 'hover' ? [1.6, 0.3, 0.35, 0.05]
        : act === 'forage' ? [1.2, 0.1, 0.15, 0] : act === 'rest' ? [1.2, 0.2, 0.4, 0.3] : [1, 0.4, 0.3, 0];
      let dx = sepX * W[0], dy = sepY * W[0], dz = sepZ * W[0];
      if (alN) { dx += (alX / alN) * W[1]; dz += (alZ / alN) * W[1]; }
      let gap = 0;
      if (coN) {
        const cx = coX / coN / L, cy = coY / coN / L, cz = coZ / coN / L;
        gap = Math.hypot(cx, cy, cz);
        const k = (Math.min(1, gap / 3) * W[2]) / Math.max(gap, 1e-3);
        dx += cx * k; dy += cy * k; dz += cz * k;
      }
      if (s && W[3] > 0) {
        const gx = s.g[0] - f.x, gy = s.g[1] - f.y, gz = s.g[2] - f.z, gl = Math.hypot(gx, gy, gz);
        const k = (Math.min(1, gl / (3 * L)) * W[3]) / Math.max(gl, 1e-4);
        dx += gx * k; dy += gy * k; dz += gz * k;
      }
      // ---- 行動ごとの速さと向き
      const hx = Math.sin(f.heading), hz = Math.cos(f.heading);
      const pace = 1 + st.cruiseVar * (0.6 * Math.sin(this.time * 0.31 + seed) + 0.4 * Math.sin(this.time * 0.87 + seed * 2.3));
      let want = st.cruise * L * pace * LIFE_TUNE.fishSpeed, turnK = 1, pitchK = 1, grubbing = false;
      if (act === 'school') {
        want *= (1 + 0.8 * alarm) * (gap > 3 ? 1.35 : 1);
      } else if (act === 'hover') {
        // 胸びれで留まる：前の向きを保ち、ゆっくり向きを変える
        want = st.hover * L * (0.5 + Math.sin(this.time * 0.5 + seed) * 0.4 + 0.5);
        dx += hx * 0.6; dz += hz * 0.6; turnK = 0.35; pitchK = 0.4;
      } else if (act === 'rest') {
        want = st.hover * L * 0.5; dx += hx * 0.5; dz += hz * 0.5; turnK = 0.25; pitchK = 0.3;
      }
      // 底の魚の定位・休息：泳がずに底へ腹をつけて止まる（浮き袋が小さく沈む。沈むのは下の「底へ沈む」）
      if (bottom && (act === 'hover' || act === 'rest')) { want = 0; turnK = 0.15; pitchK = 0; } else if (act === 'flee') {
        const el = Math.hypot(ex, ez) || 1;
        dx += (ex / el) * 2.5 * Math.max(fear, 0.3); dz += (ez / el) * 2.5 * Math.max(fear, 0.3); dy -= 0.3;
        want = st.flee * L * Math.max(alarm, 0.5) * (LIFE_TUNE.fishFear / 9);
      } else {
        // 採食：近づいて、口を寄せて小さく突き、少し止まってまた近くを探す
        // 本物の餌を狙っている時は、その今の位置へ（動く獲物を追う。消えた・取られたら諦める）
        if (f.meal) {
          const at = f.meal.at();
          if (at) f.tgt = [at[0], at[1], at[2]]; else { f.meal = undefined; f.tgt = undefined; f.picks = 0; }
        }
        f.tgt ??= this.forageTarget(f, L);
        if (!f.tgt) f.picks = 0;
        else {
          const tx = f.tgt[0] - f.x, ty = f.tgt[1] - f.y, tz = f.tgt[2] - f.z, tl = Math.hypot(tx, ty, tz);
          dx += (tx / Math.max(tl, 1e-4)) * 2.5; dy += (ty / Math.max(tl, 1e-4)) * 2.5; dz += (tz / Math.max(tl, 1e-4)) * 2.5;
          turnK = 0.7;
          // 砂煙りに寄っている間は、掘った生き物の脇を回って近づきすぎない（恐る恐る寄る）
          if (f.stir) {
            const keep = LIFE_TUNE.fleeFish * LIFE_TUNE.stirWary, od = Math.hypot(ex, ez);
            if (od < keep) { const k = (1 - od / keep) * 4 / Math.max(od, 0.05); dx += ex * k; dz += ez * k; }
          }
          if ((f.pickT ?? 0) > 0) {
            f.pickT! -= dtF; want = 2.4 * L;
            if (f.grubT !== undefined) {
              // 吸い込んでいる間は口を底へ向けてほとんど進まず、間をおいて砂を吐く
              want = 0.15 * L; grubbing = true;
              if ((f.grubT -= dtF) <= 0) {
                const mx = f.x + hx * 0.45 * L, mz = f.z + hz * 0.45 * L;
                this.stirOut?.('forage', mx, w.groundAt(mx, mz), mz, 0.2 + 0.35 * st.grub! * (0.7 + 0.6 * rng()));
                f.grubT = 0.3 + 0.25 * rng();
              }
              if (f.pickT! <= 0) f.grubT = undefined;
            }
            if (f.pickT! <= 0) { f.restT = 0.35 + rng() * 0.6; f.picks = (f.picks ?? 1) - 1; f.tgt = undefined; }
          } else if ((f.restT ?? 0) > 0) {
            f.restT! -= dtF; want = st.hover * L; turnK = 0.3;
          } else {
            want = clamp((tl / L) * 0.9, 0.35, 1.8) * L;
            // 口（頭の先）が届いたら突く。本物の餌はこの時に食べる
            if (tl < (f.meal ? 0.62 : 0.55) * L) {
              f.pickT = 0.16;
              // 底をあさる種（コイ）：口を砂へ差し込んで長く吸い、鰓から泥を出す（濁りが立ち、ほかの魚が寄ってくる）
              if (st.grub && f.tgt[1] < w.groundAt(f.tgt[0], f.tgt[2]) + 1.2 * H) {
                f.pickT = 0.7 + rng() * 0.9; f.grubT = 0; this.habitStats.grubs++;
              }
              // 水面の膜をつついた：口の先に小さな波紋が立つ（メダカは口が上向きで、水面に浮いた物をよくつつく）
              if (this.surface && LIFE_TUNE.pickRipple > 0 && f.tgt[1] > B.waterY - 1.2 * H) {
                this.surface({ kind: 'kick', x: f.x + hx * 0.45 * L, z: f.z + hz * 0.45 * L, level: B.waterY, heading: f.heading,
                  power: LIFE_TUNE.pickRipple, size: 0.9 * L });
                this.stirStats.ripples++;
              }
              if (f.meal) { f.meal.eat(); f.meal = undefined; f.fed = AquaLife.FED_T; this.mealStats.eaten++; }
            }
          }
        }
      }
      // ---- 好む深さ（昼は上の方、夜・驚いた後は低い所）
      if (act !== 'forage') {
        const g0 = w.groundAt(f.x, f.z), col = Math.max(L, B.waterY - g0);
        const band = (st.nocturnal ? !night : night) ? st.nightDepth : st.depth, fr0 = (f.y - g0) / col, sh = 0.3 * alarm;
        if (fr0 < band[0] - sh) dy += (band[0] - sh - fr0) * 3;
        else if (fr0 > band[1] - sh) dy -= (fr0 - band[1] + sh) * 3;
      }
      // ---- 走流性：ゆっくりした流れに頭を向け、流れと同じくらいの速さで逆らって留まる（逃げている間は除く）
      const rh = flowing && act !== 'flee' ? rheotaxis(b, st, L) : null;
      if (rh && rh.k > 0.01) {
        dx += Math.sin(rh.yaw) * rh.k * 2.2; dz += Math.cos(rh.yaw) * rh.k * 2.2;
        want = want * (1 - 0.6 * rh.k) + rh.hold * rh.k;
        turnK = Math.max(turnK, rh.k);
      }
      // ---- 先読みで避ける：進む先の岩・流木・底・水面・ガラス
      // 逃避の最高速で遠くまで見通すと、手前の岩を飛び越えた位置を調べてしまう。
      const cp = Math.cos(f.pitch), look = clamp(b.speed * 0.9, 0.8 * L, 2.5 * L);
      const px = f.x + hx * cp * look, py = f.y + Math.sin(f.pitch) * look, pz = f.z + hz * cp * look;
      // 底の魚は底床そのものを障害物として見ない（体の少し上で岩・流木を見る）
      const clr = bottom ? st.bottom! * L * 0.8 : clearance;
      const near = clr + 1.2 * H, dS = w.contactSolid(px, bottom ? Math.max(py, w.groundAt(px, pz) + 0.6 * L) : py, pz);
      if (dS < near) {
        const n = w.contactNormal(px, py, pz), k = (1 - Math.max(0, dS - clr) / (near - clr)) * 3;
        dx += n[0] * k; dy += n[1] * k; dz += n[2] * k;
      }
      const m2 = margin + 1.5 * L;
      if (px > B.maxX - m2) dx -= ((px - B.maxX + m2) / L) * 1.5;
      if (px < B.minX + m2) dx += ((B.minX + m2 - px) / L) * 1.5;
      if (pz > B.maxZ - m2) dz -= ((pz - B.maxZ + m2) / L) * 1.5;
      if (pz < B.minZ + m2) dz += ((B.minZ + m2 - pz) / L) * 1.5;
      const gnd = w.groundAt(px, pz) + (bottom ? clr : grubbing ? clearance + 0.25 * H : clearance + H), top = B.waterY - vmargin - 0.5 * H;
      if (py < gnd) dy += ((gnd - py) / L) * 2;
      if (py > top && act !== 'forage') dy -= ((py - top) / L) * 2;
      // ---- 動けなくなったら脇へ回る（MovementRecovery）
      const recovery = f.recovery ??= new MovementRecovery();
      recovery.tickDetour(f, dtF, .1 * size);
      if (recovery.detourFor > 0) {
        dx = Math.sin(recovery.detourHeading) * 2; dz = Math.cos(recovery.detourHeading) * 2; dy = Math.max(0, dy);
        want = Math.max(want, st.cruise * L);
      }
      const dh = Math.hypot(dx, dz);
      const cmdYaw = dh > 1e-4 ? Math.atan2(dx, dz) : f.heading;
      const edge = Math.min(B.maxX - f.x, f.x - B.minX, B.maxZ - f.z, f.z - B.minZ) - margin;
      if (act === 'flee' && edge < 1.5 * L && Math.cos(cmdYaw - f.heading) < 0) {
        b.speed *= Math.exp(-dtF * 9);
      }
      // 膨らんでいる：ひれだけでゆっくり泳ぐ。潜っている：その場に留まる
      if (f.puff) { want *= 1 - 0.75 * f.puff; turnK *= 1 - 0.5 * f.puff; }
      if (burrow > 0) { want = 0; turnK = 0.05; pitchK = 0; }
      let cmdPitch = grubbing ? -0.55 : clamp(Math.atan2(dy, Math.max(dh, 0.4)), -0.55, 0.55) * pitchK;
      let lungeYaw = cmdYaw;
      // 待ち伏せの突進（SwimStyle.strike）：口を狙いへ向け、尾の一打ちで最高速へ。狙いを越えたら惰性で止まる
      if (!f.lunge && f.lungeD !== undefined) {
        // 突進の後：胸びれを広げて急に止まる
        b.speed *= Math.exp(-dtF * 9); want = Math.min(want, b.speed);
        if (b.speed < 1.5 * st.cruise * L) f.lungeD = undefined;
      } else if (f.lunge && f.tgt && st.strike) {
        const qx = f.tgt[0] - (f.x + hx * 0.45 * L), qy = f.tgt[1] - f.y, qz = f.tgt[2] - (f.z + hz * 0.45 * L);
        const qd = Math.hypot(qx, qy, qz), qh = Math.hypot(qx, qz);
        if (f.lungeD !== undefined && qd > f.lungeD + 0.02 * L) f.lunge = 0;
        else {
          f.lungeD = qd;
          lungeYaw = Math.atan2(qx, qz);
          cmdPitch = clamp(Math.atan2(qy, Math.max(qh, 0.2 * L)), -0.55, 0.55);
          want = st.burst * L; turnK = 4;
          b.speed += (want - b.speed) * Math.min(1, dtF * 25); b.thrust = 1;
        }
      }
      // ---- 体：水に対して泳ぎ、流れに持っていかれる（頭・中心・尾の 3 点の流れ）
      let flow: typeof FLOW | null = null;
      if (flowing) {
        const T = this.time, hl = 0.42 * L * cp, hy = 0.42 * L * Math.sin(f.pitch);
        w.currents.flowAt(f.x, f.y, f.z, T, flowC);
        w.currents.flowAt(f.x + hx * hl, f.y + hy, f.z + hz * hl, T, flowH);
        w.currents.flowAt(f.x - hx * hl, f.y - hy, f.z - hz * hl, T, flowT);
        flow = FLOW;
      }
      swimStep(b, st, { want, yaw: lungeYaw, pitch: cmdPitch, alarm, turnK }, flow, dtF, L, velTmp);
      f.vx = velTmp[0]; f.vy = velTmp[1]; f.vz = velTmp[2];
      f.x += f.vx * dtF;
      f.y += f.vy * dtF;
      f.z += f.vz * dtF;
      // 底へ沈む（ドジョウ・ハゼは浮き袋が小さい）：尾を打っていない間は底の高さへ下りる
      if (bottom) {
        const rest = w.groundAt(f.x, f.z) + st.bottom! * L;
        const still = act === 'hover' || act === 'rest';
        if (f.y > rest) f.y = Math.max(rest, f.y - (still ? 0.7 : 0.6 * (1 - b.thrust) + 0.15) * L * dtF);
      }
      // 砂に潜る：その場で砂の中へ沈む。潜る間は尾を強く打つ（体をくねらせて砂へ入る）
      const sunk = burrow > 0 ? w.groundAt(f.x, f.z) - st.bury!.depth * L : -Infinity;
      if (burrow > 0) {
        f.x -= f.vx * dtF; f.z -= f.vz * dtF;
        f.vx = f.vz = 0;
        const up = w.groundAt(f.x, f.z) + (bottom ? st.bottom! * L : clearance + 0.05 * L);
        const to = up + (sunk - up) * burrow;
        f.y += (to - f.y) * Math.min(1, dtF * 3);
        if (burying && burrow < 1) { b.thrust = 0.9; b.speed = Math.max(b.speed, 0.6 * L); }
      }
      // 岩・流木・底床・透明な管から押し戻す（頭から当たったら速さを落とす。砂に潜っている間は押し戻さない）
      const d = burrow > 0.05 ? Infinity : w.contactSolid(f.x, f.y, f.z);
      if (d < clr) {
        recovery.contact(f.x, f.y, f.z);
        const n = w.contactNormal(f.x, f.y, f.z);
        const push = clr - d;
        f.x += n[0] * push;
        f.y += n[1] * push;
        f.z += n[2] * push;
        const vn = f.vx * n[0] + f.vy * n[1] + f.vz * n[2];
        if (vn < 0) {
          f.vx -= n[0] * vn;
          f.vy -= n[1] * vn;
          f.vz -= n[2] * vn;
        }
        if (hx * n[0] + hz * n[2] < -0.3) b.speed *= 1 - Math.min(1, dtF * 4);
        const sn = b.sx * n[0] + b.sy * n[1] + b.sz * n[2];
        if (sn < 0) { b.sx -= n[0] * sn; b.sy -= n[1] * sn; b.sz -= n[2] * sn; }
      }
      f.x = clamp(f.x, B.minX + margin, B.maxX - margin);
      f.z = clamp(f.z, B.minZ + margin, B.maxZ - margin);
      f.y = burrow > 0.05 ? clamp(f.y, sunk, B.waterY - (radius ?? 0.25 * vs))
        : clamp(f.y, w.groundAt(f.x, f.z) + (bottom ? clr : radius ?? 0.2 * vs), B.waterY - (radius ?? 0.25 * vs));
      if (recovery.watch(f, dtF, want > 0.3 * L, .06 * size, true) && recovery.detourFor === 0) {
        recovery.detour(f, cmdYaw, .8);
      }
      f.alarm = alarm;
      f.fear += (Math.max(fear, alarm * 0.6) - f.fear) * (1 - Math.exp(-dtF * 6));
      // 尾の振りの位相（旧の形の頂点の揺れ。配布の FishActor と同じ拍の式）
      f.phase += dtF * Math.PI * 2 * tailHz(b, L);
    }
  }

  /**
   * 大きな魚の採食の仕方（2026-12-16。docs/aquarium/creature-fish1216/report.md）。値は SwimStyle の strike・leap・grub。
   * - 待ち伏せの突進（ブラックバス）：口に入る大きさのカニが前に来るとゆっくり向きを合わせて寄り、reach 体長まで来たら C 字の一打ちで突進して吸い込む。
   *   カニは殻が硬く飲み込めないので、口に入れた所で前へ吐き出す（カニは押し出されて跳ねる。食べられない）。本物の餌（餌粒・水生昆虫）にも同じ突進で寄る
   * - 水面の跳躍（アロワナ）：水面より上のカニ（流木・岸・水草の上）の真下へ回り、跳び上がって当てて水へ落とす。水面の餌をつつく時もときどき跳ぶ
   * - 底をあさる（コイ）：底の採食は forage の中（口を底へ向けて長く吸い、砂を吐く）。口先に触れたカニを押しのける
   */
  private bigFish(f: Fish, b: Fish & SwimBody, st: SwimStyle, dt: number, L: number, H: number, t: Threat, crabR: number,
    ex: number, ez: number, ed: number, alarm: number) {
    const B = this.world.bounds, rng = this.rng;
    if (f.strikeT) f.strikeT = Math.max(0, f.strikeT - dt);
    if (f.nudgeT) f.nudgeT = Math.max(0, f.nudgeT - dt);
    const hx = Math.sin(f.heading), hz = Math.cos(f.heading);
    // 口先（頭の先）とカニの位置関係。toCrab = 頭の向きとカニへの向きの合い具合（1 = 真正面）
    const mx = f.x + hx * 0.45 * L * Math.cos(f.pitch), my = f.y + Math.sin(f.pitch) * 0.45 * L, mz = f.z + hz * 0.45 * L * Math.cos(f.pitch);
    const toCrab = crabR > 0 ? (-ex * hx - ez * hz) / Math.max(Math.hypot(ex, ez), 1e-4) : -1;
    const crabWet = t.y < B.waterY;
    const calm = f.act !== 'flee' && alarm < 0.5 && b.escT! < 0;
    if (st.strike) {
      const S = st.strike;
      const fits = crabR > 0 && crabWet && 2 * crabR <= S.crab * L;
      if (f.lunge) {
        f.lunge = Math.max(0, f.lunge - dt);
        if (f.lungeCrab && fits) {
          f.tgt = [t.x, t.y, t.z];
          if (Math.hypot(mx - t.x, my - t.y, mz - t.z) < crabR + 0.25 * L) {
            // 吸い込んだが硬くて飲み込めない：口の前へ吐き出す
            this.crabHit?.('spit', hx, hz, S.spit);
            this.habitStats.spits++;
            f.lunge = 0; f.act = 'hover'; f.actT = 2.5 + rng() * 2; f.tgt = undefined; f.picks = 0;
          }
        }
        if (!f.lunge) f.lungeCrab = false;
      } else if (calm && !f.strikeT) {
        let aim: [number, number, number] | undefined, crab = false;
        if (fits && ed < S.reach * L + crabR && toCrab > 0.5 && Math.abs(t.y - f.y) < 0.6 * L) { aim = [t.x, t.y, t.z]; crab = true; }
        else if (f.meal) {
          const at = f.meal.at();
          if (at && Math.hypot(at[0] - f.x, at[1] - f.y, at[2] - f.z) < S.reach * L) aim = [at[0], at[1], at[2]];
        }
        if (aim) {
          // 突進：updateFish の swimStep の直前で狙いへ向けて一気に加速する（逃げる C 字とは別。行き過ぎたら止まる）
          f.lunge = 0.6; f.lungeCrab = crab; f.lungeD = undefined;
          f.act = 'forage'; f.actT = 1.6; f.picks = 1; f.tgt = aim; f.stir = undefined;
          f.strikeT = crab ? S.cool * (0.8 + 0.4 * rng()) : S.cool * 0.25;
          this.habitStats.strikes++;
        } else if (fits && ed < 5 * L && f.act === 'hover') {
          // 忍び寄る：カニから reach の手前まで、頭を向けてゆっくり寄る
          const d = Math.hypot(ex, ez) || 1, keep = 0.8 * S.reach * L;
          f.act = 'forage'; f.actT = 4; f.picks = 1; f.meal = undefined; f.stir = undefined;
          f.tgt = [t.x + (ex / d) * keep, t.y, t.z + (ez / d) * keep];
        }
      }
    }
    if (st.leap && !f.air && calm) {
      const top = B.waterY;
      // 水面より上のカニ：口に入る大きさなら、真下へ回って跳ぶ
      const above = crabR > 0 && t.y > top - crabR && t.y < top + st.leap * L + crabR && 2 * crabR <= 0.35 * L;
      const hd = Math.hypot(ex, ez);
      if (above && !f.strikeT) {
        if (hd < L && f.y > top - 2.5 * H && toCrab > 0.2) this.leapUp(f, b, st, L, H, true);
        else if (hd < 6 * L && f.act !== 'forage') { f.act = 'forage'; f.actT = 5; f.picks = 1; f.meal = undefined; f.tgt = [t.x, top - 0.6 * H, t.z]; }
      } else if (f.act === 'forage' && f.tgt && f.tgt[1] > top - 1.2 * H && (f.pickT ?? 0) > 0 && f.y > top - 2 * H && rng() < dt * 1.5 * st.leap) {
        this.leapUp(f, b, st, L, H, false);
      }
    }
    if (st.grub && crabR > 0 && crabWet && !f.nudgeT && Math.hypot(mx - t.x, my - t.y, mz - t.z) < crabR + 0.2 * L) {
      // 口先に触れたカニを押しのける（コイは口でカニを食べない）
      const d = Math.hypot(t.x - f.x, t.z - f.z) || 1;
      this.crabHit?.('nudge', (t.x - f.x) / d, (t.z - f.z) / d, 0.3 * st.grub);
      f.nudgeT = 4 + 3 * rng(); this.habitStats.nudges++;
    }
  }

  /** 水面から跳び上がる（SwimStyle.leap）：水面より leap × 全長まで。水槽の縁・蓋より上へは跳ばない */
  private leapUp(f: Fish, b: Fish & SwimBody, st: SwimStyle, L: number, H: number, crab: boolean) {
    const B = this.world.bounds, g = 9800 * WORLD_PER_MM;
    const room = (Number.isFinite(B.topY) ? B.topY : B.waterY + 2 * L) - B.waterY - 0.8 * H;
    const h = Math.max(0.3 * H, Math.min(st.leap! * L * (crab ? 1 : 0.4 + 0.6 * this.rng()), room));
    f.air = { vy: Math.sqrt(2 * g * (h + Math.max(0, B.waterY - f.y))), crab, hit: false };
    b.speed = Math.max(b.speed, 1.2 * L); b.thrust = 1;
    this.surface?.({ kind: 'entry', x: f.x, z: f.z, level: B.waterY, heading: f.heading, power: 0.7, size: L });
    this.habitStats.leaps++;
  }

  /** 跳び上がっている間：放物線で飛び、頭を進む向きへ傾ける。水へ戻ったら水しぶき */
  private updateAir(f: Fish, b: Fish & SwimBody, dt: number, L: number, H: number, host?: Threat) {
    const B = this.world.bounds, a = f.air!, g = 9800 * WORLD_PER_MM;
    a.vy -= g * dt;
    const hx = Math.sin(f.heading), hz = Math.cos(f.heading), sp = b.speed * 0.8;
    f.vx = hx * sp; f.vz = hz * sp; f.vy = a.vy;
    f.x = clamp(f.x + f.vx * dt, B.minX + 0.5 * L, B.maxX - 0.5 * L);
    f.z = clamp(f.z + f.vz * dt, B.minZ + 0.5 * L, B.maxZ - 0.5 * L);
    f.y += a.vy * dt;
    f.pitch = b.pitch = clamp(Math.atan2(a.vy, Math.max(sp, 0.5 * L)), -1.1, 1.1);
    b.pitchV = 0;
    if (a.crab && !a.hit && host?.radius) {
      const mx = f.x + hx * 0.45 * L, my = f.y + Math.sin(f.pitch) * 0.45 * L, mz = f.z + hz * 0.45 * L;
      if (Math.hypot(mx - host.x, my - host.y, mz - host.z) < host.radius + 0.2 * L) {
        this.crabHit?.('knock', hx, hz, 0.75);
        a.hit = true;
      }
    }
    if (a.vy < 0 && f.y < B.waterY - 0.3 * H) {
      this.surface?.({ kind: 'entry', x: f.x, z: f.z, level: B.waterY, heading: f.heading, power: 0.9, size: L });
      f.air = undefined;
      f.act = 'hover'; f.actT = 1.5 + this.rng(); f.tgt = undefined; f.picks = 0;
      f.strikeT = Math.max(f.strikeT ?? 0, a.crab ? 12 : 3);
    }
    f.phase += dt * Math.PI * 2 * tailHz(b, L);
  }

  /**
   * 膨らむ種（SwimStyle.puff：フグ）：挟まれた・すぐ近くまで来られた時に水を飲んで膨らみ、数秒保ってからゆっくり戻る。
   * girth（描く幅・高さの倍率）は膨らみ始めが速い形（膨張嚢へ一気に水を吸う）
   */
  private puffUp(f: Fish, dt: number, trigger: boolean) {
    const st: SwimStyle = SWIM_STYLE[this.fishKind(f)];
    if (!st.puff) return;
    if (trigger) {
      if ((f.puff ?? 0) < 0.1 && !(f.puffT! > 0)) this.habitStats.puffed++;
      f.puffT = 4 + this.rng() * 3;
    }
    f.puffT = Math.max(0, (f.puffT ?? 0) - dt);
    const p = f.puff ?? 0;
    f.puff = f.puffT > 0 ? Math.min(1, p + dt * 2.2) : Math.max(0, p - dt * 0.12);
    f.girth = 1 + (st.puff - 1) * f.puff * (2 - f.puff);
  }

  /**
   * 砂に掘った巣穴の魚（SwimStyle.garden：チンアナゴ）。巣穴の位置は動かず、体の前（out × 全長）だけを砂から出す。
   * - 頭を流れの来る方へ傾け、ときどき前へ首を伸ばして流れてくる餌をついばむ。体はゆっくり揺れる
   * - カニが近づく（出している長さの retreat 倍）と素早く全身を引っ込め、落ち着くとゆっくり出てくる。夜は巣穴の中
   * - 一匹が引っ込むと、近くの仲間も続いて引っ込む（群れ全体が次々と隠れる）
   * - 挟まれて巣穴から離された後は、放された所に新しい巣穴を掘る
   * 描く時は砂面より下を描かない（exposed。体が水槽の底を突き抜けて見えないように）
   */
  private updateGarden(f: Fish, b: Fish & SwimBody, st: SwimStyle, dt: number, t: Threat, night: boolean, L: number) {
    const w = this.world, g = st.garden!, E = g.out * L, rng = this.rng;
    // 挟まれて動かされた（前に置いた位置から離れた）・初めて：今の所に巣穴を掘る
    const moved = f.placed ? Math.hypot(f.x - f.placed[0], f.y - f.placed[1], f.z - f.placed[2]) > 0.25 * E : true;
    if (!f.den || moved) {
      f.den = [f.x, f.z];
      f.out = 0; f.hideT = 2 + rng() * 2;
      this.stirOut?.('creatureBurrow', f.x, w.groundAt(f.x, f.z), f.z, 0.45);
    }
    const [x0, z0] = f.den, gy = w.groundAt(x0, z0);
    const ed = Math.hypot(x0 - t.x, gy + 0.5 * E * (f.out ?? 0) - t.y, z0 - t.z);
    let scare = ed < g.retreat * E;
    if (!scare) for (const o of this.fish) {
      if (o === f || !o.den || (o.alarm ?? 0) < 0.6 || this.fishKind(o) !== this.fishKind(f)) continue;
      if (Math.hypot(o.den[0] - x0, o.den[1] - z0) < 4 * E) { scare = true; break; }
    }
    const wasOut = (f.out ?? 0) > 0.4;
    if (scare) {
      if (!(f.hideT! > 0.5) && wasOut) { f.alarm = 1; this.habitStats.retreats++; }
      f.hideT = Math.max(f.hideT ?? 0, 2.5 + rng() * 3);
    } else f.hideT = Math.max(0, (f.hideT ?? 0) - dt);
    f.alarm = Math.max(0, (f.alarm ?? 0) - dt * 2.5);
    const cur = f.out ?? 0, target = night || f.hideT > 0 ? 0 : 1;
    f.out = target < cur ? Math.max(target, cur - dt * 3.5) : Math.min(target, cur + dt * 0.25 * (0.7 + 0.6 * Math.sin(f.seed! * 3.1) ** 2));
    // 向き：流れがあれば流れの来る方へ、無ければゆっくり見回す
    const T = this.time, seed = f.seed!;
    let yaw = f.heading + Math.sin(T * 0.23 + seed) * 0.4 * dt;
    if (w.currents.anyFlow()) {
      w.currents.flowAt(x0, gy + 0.5 * E, z0, T, flowC);
      if (Math.hypot(flowC[0], flowC[2]) > 0.02 * L) yaw = Math.atan2(-flowC[0], -flowC[2]);
    }
    const turn = Math.atan2(Math.sin(yaw - f.heading), Math.cos(yaw - f.heading)) * Math.min(1, dt * 1.2);
    f.heading = Math.atan2(Math.sin(f.heading + turn), Math.cos(f.heading + turn));
    // ついばむ：前へ首を伸ばす（体が前へ傾く）
    f.peckT = (f.peckT ?? rng() * 3) - dt;
    let peck = 0;
    if (f.peckT < 0) {
      if (f.peckT < -0.4) f.peckT = 1.2 + rng() * 4;
      else peck = Math.sin((-f.peckT / 0.4) * Math.PI);
    }
    const out = f.out;
    f.pitch = Math.PI / 2 - (0.3 + 0.45 * peck) * out + 0.07 * Math.sin(T * 1.1 + seed) * out;
    const up = out * E - 0.02 * L;
    const cp = Math.cos(f.pitch), sp = Math.sin(f.pitch);
    const k = up - 0.5 * L;
    f.x = x0 + Math.sin(f.heading) * cp * k;
    f.y = gy + sp * k;
    f.z = z0 + Math.cos(f.heading) * cp * k;
    f.placed = [f.x, f.y, f.z];
    f.exposed = Math.max(0, up);
    f.vx = f.vy = f.vz = 0;
    // 体のうねり（描画の FishActor）：ゆっくり。引っ込む時は強く打つ
    b.speed = (0.15 + 0.6 * (cur > out ? 1 : 0)) * L * Math.max(0.2, out); b.thrust = cur > out ? 0.9 : 0.3; b.turn = 0; b.escT = -1;
    f.fear = cur > out ? 1 : 0;
    f.act = 'hover';
    f.phase += dt * Math.PI * 2 * tailHz(b, L);
  }

  // 空振りの水圧。通常の警戒より先に、ごく近くの鋏の反対へ一打ちさせる。
  private snaps: Threat[]=[];
  snapNearShrimp(p:readonly number[]) {
    this.snaps.push({x:p[0],y:p[1],z:p[2],speed:1});
  }

  private updateShrimp(dt: number, host: Threat, partner?: readonly Threat[]) {
    const w = this.world;
    const snaps=this.snaps.length ? this.snaps.splice(0) : undefined;
    const size = CREATURE_SIZE.shrimp, lift = 0.08 * size, margin = 0.2 * size;
    const rng = this.rng;
    let si = 0;
    const dt0 = dt;
    for (const s of this.shrimp) {
      if (this.shrimpAge?.(s)===0 || this.caught.has(s) || (!this.shrimpOn && !s.debug)) continue;
      // （遠くの小エビは間引いて溜めた時間で進める：AquaScale.SIM。跳ねて逃げている・食べられている個体は毎フレーム）
      s.clk ??= new SimClock();
      const snap=snaps?.find(p=>Math.hypot(p.x-s.x,p.y-s.y-lift,p.z-s.z)<.48*size &&
        this.world.solid((p.x+s.x)/2,(p.y+s.y+lift)/2,(p.z+s.z)/2) > -.01);
      const t = snap ?? nearer(host, partner, s);
      const dtS = s.clk.step(dt0, simTier(Math.hypot(s.x - t.x, s.z - t.z), !!s.eat || s.state === 'dart'), si++, this.frameNo);
      if (dtS <= 0) continue;
      dt = dtS;
      if (s.eat) {
        this.sinkEaten(dt, s, 0);
        continue;
      }
      // 水の外（陸・水槽の外）：住みかへ戻したり水の中へ押し込んだりせず、その場で跳ねる
      if (this.updateStranded(dt, s, size, lift)) continue;
      s.phase += dt * (s.state === 'walk' ? 9 : s.state === 'dart' ? 18 : 2.5);
      const flowOn = this.world.currents.anyCurrent();
      const flow = flowOn ? this.world.currents.currentAt(s.x, s.y + lift, s.z, curTmp) : ZERO3;
      let nx = s.x, nz = s.z;
      const ex = s.x - t.x, ez = s.z - t.z, ey = s.y - t.y;
      const ed = Math.hypot(ex, ey, ez);
      const show = DISPLAY_TUNE.shrimp * perceivedDisplay(t.display, ex, ey, ez, s.heading);
      const sr = ((t.speed ?? 9) < LIFE_TUNE.sneakSpeed ? LIFE_TUNE.sneakShrimp : LIFE_TUNE.fleeShrimp) * (1-(t.concealment??0)) + 1.9 * show / size;
      s.alertT = snap ? LIFE_TUNE.noticeShrimp+dt : ed < sr ? (s.alertT ?? 0) + dt * (1 + 4 * show) : 0;
      if (this.redBee) {
        // レッドビーの習性で行動を選ぶ（AquaRedBee）。当たり・底・住みかは下の今の処理のまま
        [nx, nz] = redBeeThink(s, dt, {
          flow, threatD: ed, threatX: ex, threatZ: ez, noticed: s.alertT > LIFE_TUNE.noticeShrimp, fleeR: sr,
          others: this.shrimp, food: this.food, rng,
        }, LIFE_TUNE.shrimpWalk * size, LIFE_TUNE.shrimpDart * size);
        // 流れ：踏ん張っていれば流されにくく、泳いでいる・跳ねている間はそのまま
        const rb = s.rb!, fs = Math.hypot(flow[0], flow[2]) / REDBEE_BL;
        const drift = rb.act === 'swim' || s.airborne ? 1 : DRIFT.shrimp * (1 - 0.8 * rb.grip) + 0.6 * Math.max(0, Math.min(1, fs / REDBEE_TUNE.flowLose - 1));
        nx += flow[0] * drift * dt;
        nz += flow[2] * drift * dt;
      } else {
        if (ed < sr && s.alertT > LIFE_TUNE.noticeShrimp && s.state !== 'dart') {
          // 頭をカニへ向けたまま、尾の方（後ろ）へ跳ねて逃げる
          const l = Math.hypot(ex, ez) || 1;
          s.heading = Math.atan2(-ex, -ez);
          s.vx = (ex / l) * LIFE_TUNE.shrimpDart * size;
          s.vz = (ez / l) * LIFE_TUNE.shrimpDart * size;
          s.vy = 1.3 * size;
          s.airborne = true;
          s.state = 'dart';
          s.timer = 0.7;
        }
        s.timer -= dt;
        if (s.state === 'idle' && s.timer <= 0) {
          const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * s.range;
          s.tx = s.home[0] + Math.cos(a) * r;
          s.tz = s.home[1] + Math.sin(a) * r;
          s.state = 'walk';
          s.timer = 4;
        }
        if (s.state === 'walk') {
          const dx = s.tx - s.x, dz = s.tz - s.z;
          const dl = Math.hypot(dx, dz);
          if (dl < 0.05 || s.timer <= 0) {
            s.state = 'idle';
            s.timer = (0.8 + rng() * 2.5) * LIFE_TUNE.shrimpRest;
          } else {
            const h = Math.atan2(dx, dz);
            s.heading += wrap(h - s.heading) * (1 - Math.exp(-dt * 5));
            const v = LIFE_TUNE.shrimpWalk * size;
            nx += Math.sin(s.heading) * v * dt;
            nz += Math.cos(s.heading) * v * dt;
          }
        } else if (s.state === 'dart') {
          s.vx *= Math.exp(-dt * 3.2);
          s.vz *= Math.exp(-dt * 3.2);
          nx += s.vx * dt;
          nz += s.vz * dt;
          if (s.timer <= 0 && !s.airborne) {
            s.state = 'idle';
            s.timer = (1.5 + rng() * 2) * LIFE_TUNE.shrimpRest;
          }
        }
        // 底の水流に流される（底を歩いている・跳ねている間）
        if (flowOn) {
          nx += flow[0] * DRIFT.shrimp * dt;
          nz += flow[2] * DRIFT.shrimp * dt;
        }
      }
      // 住みかから離れすぎない
      const hx = nx - s.home[0], hz = nz - s.home[1];
      const hl = Math.hypot(hx, hz), lim = s.range + 0.9;
      if (hl > lim) {
        nx = s.home[0] + (hx / hl) * lim;
        nz = s.home[1] + (hz / hl) * lim;
      }
      nx = clamp(nx, this.world.bounds.minX + margin, this.world.bounds.maxX - margin);
      nz = clamp(nz, this.world.bounds.minZ + margin, this.world.bounds.maxZ - margin);
      // 壁（岩・流木の側面）には入らない
      const recovery = s.recovery ??= new MovementRecovery();
      recovery.tickDetour(s,dt,.08*size);
      if (w.contactSolid(nx, s.y + lift, nz) > 0.03 * size && w.pipeClear(nx, nz) > lift) {
        s.x = nx;
        s.z = nz;
      } else {
        s.vx = s.vz = 0;
        if (s.state !== 'idle') recovery.contact(nx,s.y+lift,nz);
        if (s.state === 'walk') {
          // 段や岩に当たっても休息へ直行せず、向きを変える。
          if (!recovery.detourFor) recovery.detour(s,s.heading,1);
          const a = recovery.detourHeading;
          s.tx = s.x + Math.sin(a)*.45*size; s.tz = s.z + Math.cos(a)*.45*size;
          const backX = s.x-Math.sin(s.heading)*dt*.14*size;
          const backZ = s.z-Math.cos(s.heading)*dt*.14*size;
          if (w.insideTank(backX,backZ,margin) && w.contactSolid(backX,s.y+lift,backZ) > .03*size) {
            s.x=backX; s.z=backZ;
          }
        }
      }
      if (recovery.watch(s,dt,s.state!=='idle',.035*size)) {
        const a = recovery.detourHeading + Math.PI;
        s.tx = s.x + Math.sin(a)*.55*size; s.tz = s.z + Math.cos(a)*.55*size;
      }
      const floor = this.floorAt(s.x, s.z, s.y + 0.3 * size);
      if (s.airborne) {
        s.vy -= 3.4 * size * dt;
        s.y += s.vy * dt;
        if (s.y <= floor) {
          s.y = floor;
          s.airborne = false;
          s.vy = 0;
        }
      } else s.y += (floor + (s.rb?.lift ?? 0) - s.y) * (1 - Math.exp(-dt * (s.rb?.lift ? 6 : 20)));
      s.y = Math.min(s.y, this.world.bounds.waterY - 0.15 * size);
    }
  }
}

export interface AquaLifeEaten {
  kind: 'fish' | 'shrimp';
  i: number;
  left: number;
  gone: boolean;
  goneT?: number;
  x: number;
  y: number;
  z: number;
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
