// 繁殖・複数の個体・世代交代（2026-12-03）。
//
// - 個体（CrabRec）：id・名前・親・世代・繁殖の記録と、体の状態（CrabBody：位置・向き・砂・栄養・成長・能力・欠損）。
//   操作している個体の体の状態は、いつもの 1 匹ぶんの仕組み（CrabController・Growth・Nutrition・Limbs）がそのまま持つ（body = null）。
//   切り替えるときだけ、いまの個体の状態を写し取って記録へ戻し、選んだ個体の記録を同じ仕組みへ入れる（既存の移動・ハサミ・食事・
//   成長・欠損の処理を 1 匹ぶんのまま使い回す）。地形・物・生き物・探索の記録は全部の個体で共有。
// - 操作していない個体（NpcCrab）：自分の CrabController（地形の移動・接地・段差）と CrabRig（脚の IK）を持つ NPC。
//   休息・待機・短い散歩・周りへの反応（速く近づくプレイヤー・外敵から離れる）・住みかへ戻る。休息中は動かさない（更新しない）、
//   遠いほど間引いて動かす（負荷）。外敵（ザリガニ）は操作している個体だけを狙うので、操作していない個体は傷つかない。
//   水槽の外・管へ出た・長く壁に張り付いた・地形に埋まったときは住みかへ戻す（帰れなくならない）。
// - 繁殖相手（mate）：淡水の水槽に 1 匹（体色で見分ける。操作はできない）。繁殖すると相手が腹に卵を抱え、孵化の時間の後に
//   子ガニ 1 匹がそばに生まれる（サワガニのように卵から直接小さなカニの姿で）。子は親の能力を受け継ぎ、誕生の種類（暫定：繁殖のときに選ぶ）
//   を足す。子は小さな体（幼体。AquaGrowth.JUV_TUNE）で生まれ、幼体の脱皮で初期のカニの大きさになり、以後は成体の脱皮へつながる。
//   親の体の大きさ・栄養・欠損・砂は引き継がない。
// - 操作できる個体の数の上限（BREED_TUNE.cap）。上限では繁殖できない（自動で消さない）。テスト用の個体（開発用設定ボード）は保存しない。
// - 死亡（2026-12-03。AquaDeath）：死んだ個体は一覧（recs）から死亡の記録（dead：id・名前・世代・親・死んだ時刻・理由・大きさ・欠損・能力・体色）へ移す
//   （親子の履歴は残る）。操作している個体が死んだら、生きている個体へ引き継ぐ（succeed）か、新しい個体（addFounder：第 1 世代・
//   初期の体・別の体色）を作る。個体の体色（colors：甲羅・ハサミ・歩脚）は保存し、子は親の体色を受け継ぐ。

import * as THREE from 'three';
import type { CrabSkin } from './AquaSawagani';
import { MeshBuilder, surfaceNets, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { sdSphere } from '../visual/sdf/sdf';
import { noise3 } from '../core/math';
import { brightResponse, type LightSampler } from './AquaLighting';
import { CrabController, type CrabInput } from './CrabController';
import type { Friendship } from './Friendship';
import { CrabRig } from './CrabRig';
import { readCrabDevelopment, type CrabDevelopment, type CrabDimensions } from './AquaCrabBody';
import type { CrabShape } from './crabModel';
import type { AquariumWorld } from './AquariumWorld';
import { AquariumRenderer, type PalSpec } from './AquariumRenderer';
import { MOLT_AT, rearSupportOf, growthMultipliers, growthSize, GROWTH_TUNE, JUV_TUNE, type GrowthSave } from './AquaGrowth';
import { limbMask } from './AquaEnemy';
import { footIndex, LEG_IDS, LIMB_IDS, Limbs, type LimbId, type LimbSave } from './AquaLimbs';
import type { NutritionSave } from './AquaSave';
import type { CorpseSave } from './AquaDeath';
import { newLifeRecord, type CrabLifeRecord, type TravelMode } from './AquaLifeRecord';
import { encounter, newHeritage, sociable, offspringBody, type Encounter, type Heritage } from './AquaHeritage';
import { conceive, WILD_MATE, type ChildGenes, type CrabGenes, type CrabPattern, type GeneSource } from './AquaGenetics';

/**
 * 繁殖の調整（開発用設定ボード「繁殖・個体」）
 * - minMolts：繁殖できる成長段階（成体の脱皮の回数。幼体の脱皮は数えない）・range：相手との距離（体の縁どうし。m）
 * - nutrition：前の繁殖から得た栄養（減らさない。経験値の方式のまま）・interval：同じ個体が次に繁殖できるまで（秒。遊んでいる時間）
 * - hatch：卵を抱えてから子が生まれるまで（秒）・cap：操作できる個体の数の上限・childSoft：生まれた子の殻の柔らかさ（0..1）
 */
import type { PlayBody, PlayId } from './crabLab/Playable';
export const BREED_TUNE = { minMolts: 3, range: 0.6, nutrition: 20, interval: 120, hatch: 40, cap: 5, childSoft: 0.6 };

/**
 * 操作していない個体の行動（開発用設定ボード「繁殖・個体」）
 * - wander：住みかから散歩する範囲（m。体の大きさを掛ける）・pace：散歩の速さ（歩く速さに対する割合）
 * - shyR：速く近づくプレイヤーから離れる距離（m）・foeR：外敵から離れる距離（m）
 * - lodNear / lodFar：これより遠いと 2 / 4 フレームに 1 回だけ動かす（m。カメラからの距離）
 * - rest：休息の割合（0..1。休息中は動かさない）
 */
export const NPC_TUNE = { wander: 1.6, pace: 0.45, shyR: 0.9, foeR: 3.2, lodNear: 7, lodFar: 14, rest: 0.45 };

/** 体色（能力・繁殖相手の見分け）：色と寄せる強さ */
export const KIND_TUNE = { sandColor: 0xd9b25e, sandTint: 0.5, mateColor: 0x5d86c4, mateTint: 0.55 };

/**
 * 個体の体色（甲羅・ハサミ・歩脚）の組。新しい個体（全部の個体が死んだ後）を作るときに選ぶ（最初のカニ = 元の色とは別）。
 * 開発用設定ボード「繁殖・個体」：k = 寄せる強さ・pick = 次の新しい個体の組（-1 = 使われていない組から自動）
 */
export const PALETTES: { name: string; c: [number, number, number] }[] = [
  { name: 'こげ茶と朱', c: [0x6b4a32, 0xd8562e, 0x8a6a4a] },
  { name: '青緑', c: [0x3f7f74, 0x7fae8e, 0x5f8f80] },
  { name: '紫', c: [0x6a4a8a, 0xb46a9e, 0x7d6a92] },
  { name: '山吹', c: [0xc9a038, 0xe0803a, 0xb89858] },
  { name: '墨と赤', c: [0x3a3634, 0xc83a2a, 0x58504a] },
  { name: '白磁', c: [0xdcd6c8, 0xe89a86, 0xc8bfae] },
];
export const PAL_TUNE = { k: 0.7, pick: -1 };
export type CrabColors = [number, number, number];
export const palOf = (c: readonly number[] | undefined, pattern?: CrabPattern): PalSpec | null => {
  const colored = !!c && c.length === 3;
  if (!colored && !pattern) return null;
  return { c: colored ? [c[0], c[1], c[2]] : [0xffffff, 0xffffff, 0xffffff], k: colored ? PAL_TUNE.k : 0,
    ...(pattern ? { p: [pattern.kind, pattern.scale, pattern.strength, pattern.seed] as const } : {}) };
};

export type CrabKind = 'normal' | 'sandfix';
export const KIND_LABEL: Record<CrabKind, string> = { normal: '通常型', sandfix: '砂固化型' };
export const KIND_DESC: Record<CrabKind, string> = {
  normal: '穴掘り・盛り土ができる。支えのない砂は崩れて落ちる',
  sandfix: '盛った砂が支えなしでも形を保つ。砂を宙へ伸ばして橋・足場・壁を作れる',
};

/** 能力の組 → 種類（いまは砂の固化の有無だけ。将来の身体的特徴は abilities に足す） */
export const kindOf = (ab: Record<string, boolean> | undefined): CrabKind => (ab?.sandBridge ? 'sandfix' : 'normal');

/** 操作していない個体の体の状態（保存の形。PlayerSave から camera・tank を除いた物。抜け殻は全体で 1 つの一覧＝growth.sheds は空） */
export interface CrabBody {
  x: number;
  y: number;
  z: number;
  heading: number;
  sand: number;
  tool: 'dig' | 'fill';
  nutrition: NutritionSave;
  growth: GrowthSave;
  limbs: LimbSave;
}

export interface CrabRec {
  species?: PlayId;
  resting?: boolean;
  id: string;
  name: string;
  /** 親の id（最初のカニは null）・世代（最初のカニ = 1） */
  parent: string | null;
  gen: number;
  /** 生まれた時刻（遊んだ時間の秒） */
  born: number;
  life: CrabLifeRecord;
  /** 前に繁殖したときの栄養の合計・次に繁殖できるまでの残り（秒） */
  breedFrom: number;
  breedCd: number;
  /** テスト用（開発用設定ボードで作った個体。保存しない） */
  test: boolean;
  /** 体色（甲羅・ハサミ・歩脚。無ければ元の色） */
  colors?: CrabColors;
  /** 甲羅の模様（2026-12-11。遺伝・突然変異。無ければ模様なし） */
  pattern?: CrabPattern;
  /** 遺伝の記録（2026-12-11。両親・受け継いだ特徴・生まれつきの形・突然変異。初代・旧データは無い） */
  genes?: CrabGenes;
  /** 体の状態（操作している個体は null：いつもの仕組みが持つ） */
  body: CrabBody | null;
}

export type DeathWhy = 'eaten' | 'debug' | 'unknown';
export const DEATH_LABEL: Record<DeathWhy, string> = { eaten: 'ザリガニに食べられた', debug: 'テストで死亡', unknown: '原因不明' };

export interface CrabAppearance {
  model: CrabSkin | 'lowPoly';
  carapaceMm: number;
}

/** 死んだ個体の記録（履歴：親子・世代・死んだ時刻と理由・そのときの大きさ・欠損・能力） */
export interface DeadRec extends Omit<CrabRec, 'body' | 'test'> {
  died: number;
  why: DeathWhy;
  size: number;
  lost: string[];
  abilities: Record<string, boolean>;
  attributes?: Record<string, number>;
  appearance?: CrabAppearance;
  development?: CrabDevelopment;
  test?: boolean;
}

/**
 * 卵：抱えている個体（carrier：繁殖相手 'mate' か個体の id）・残り時間・親・子の遺伝情報（産卵時に確定）。
 * x, y, z, h = 抱えている個体の最後の位置・向き（抱えている個体が死んだらそこで孵化する）。child の無い卵は版 17 までの卵
 */
export interface EggState {
  id: string;
  t: number;
  carrier: string;
  parent: string;
  parents: string[];
  abilities: Record<string, boolean>;
  child?: ChildGenes;
  x?: number;
  y?: number;
  z?: number;
  h?: number;
  test: boolean;
}
export type EggSave = Omit<EggState, 'test'>;

export interface LineageSave {
  heritage?: Heritage;
  friends?: Friendship[];
  mateSand?: number;
  active: string;
  next: number;
  crabs: (Omit<CrabRec, 'body' | 'test'> & { body?: CrabBody })[];
  /** 版 8：死んだ個体の記録（版 7 までは無い＝全員生きている）・遺体 */
  dead?: Omit<DeadRec, 'test'>[];
  corpses?: CorpseSave[];
  /** 版 8：死んだ個体の砂で、まだ地形へ返していない分（v）と返す場所（x, z） */
  sandBack?: { v: number; x: number; z: number } | null;
  /** 版 18：卵（抱えている個体ごと。子の遺伝情報を含む）。版 17 までは mate.egg だけ */
  eggs?: EggSave[];
  mate: { x: number; y: number; z: number; heading: number; egg: { t: number; parent: string; abilities: Record<string, boolean> } | null } | null;
}

export type NpcMode = 'rest' | 'idle' | 'walk' | 'shy' | 'home';
export const ORDERS = { free: '自由', gather: '集合', follow: '追従', stay: '待機', home: '帰宅' } as const;
export type CrabOrder = keyof typeof ORDERS;
type Leader = { tank?:string; x:number; z:number; speed:number; inHome?:boolean; radius?:number };
export const NPC_MODE_LABEL: Record<NpcMode, string> = { rest: '休息', idle: '待機', walk: '散歩', shy: '離れる', home: '住みかへ戻る' };

/** 体の状態から体の大きさ（初期のカニに対する倍率） */
export { growthSize as bodySize };

/** 欠損 → 描画のボーンの印 */
export function missMask(lost: readonly string[]): number {
  let m = 0;
  for (const id of lost) if ((LIMB_IDS as readonly string[]).includes(id)) m |= limbMask(id as LimbId);
  return m;
}

const NAMES = ['コハク', 'ミナモ', 'ツブ', 'ナギ', 'アワ', 'セセラ', 'イシコ', 'モク', 'ハル', 'ヨル', 'カワ', 'ソラ', 'ホタル', 'ツユ', 'サザレ', 'ミオ'];

/** 卵のかたまり（橙色の小さな粒。原点 = かたまりの中心） */
export function buildEggMesh(): TriMesh {
  const mb = new MeshBuilder();
  const pts: [number, number, number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399, r = 0.05 * Math.sqrt((i + 0.5) / 26);
    pts.push([Math.cos(a) * r * 1.3, 0.012 + 0.018 * Math.sin(i * 1.7), Math.sin(a) * r, 0.017 + 0.004 * Math.sin(i * 3.1)]);
  }
  const sdf = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (const [cx, cy, cz, r] of pts) d = Math.min(d, sdSphere(x, y, z, cx, cy, cz, r));
    return d;
  };
  surfaceNets(sdf, { min: [-0.1, -0.02, -0.08], max: [0.1, 0.06, 0.08] }, 0.006, mb, (x, y, z, nx, ny, nz) => {
    const k = noise3(x * 90, y * 90, z * 90, 7) > 0.55 ? 1 : 0;
    return mb.vertex(x, y, z, nx, ny, nz, k ? 238 : 214, k ? 140 : 104, k ? 64 : 42, 0, 0);
  });
  return mb.finish(true);
}

export interface LineageDeps {
  portraitTrial?: boolean;
  species?:(id:PlayId)=>PlayBody;
  world: AquariumWorld;
  view: AquariumRenderer;
  light?: LightSampler;
  /** 体の大きさ（初期のカニに対する倍率）の形・メッシュ（正式採用の従来モデルを縮める） */
  shapeFor: (size: number, dimensions?: CrabDimensions) => CrabShape;
  triFor: (size: number, dimensions?: CrabDimensions, paddle?: boolean) => TriMesh;
  /** 遠くで使う粗い形（大きさごと。AquaScale の詳細度。無ければ使わない） */
  lodFor?: (size: number, dimensions?: CrabDimensions, paddle?: boolean) => TriMesh[];
  /** 操作している個体の体（卵を抱えているときに描く位置。無ければ描かない） */
  activePose?: () => { root: THREE.Matrix4; size: number; x: number; y: number; z: number; heading: number };
  /** 外敵（ザリガニ）の位置（いなければ null） */
  foe: () => { x: number; z: number } | null;
  onMove: (id: string, mode: TravelMode, distance: number, ascent: number, against: number) => void;
  time: () => number;
}

/** 操作していない個体（地形の移動・脚の IK・描画） */
export class NpcCrab {
  readonly ctrl: CrabController;
  readonly rig: CrabRig;
  readonly mesh: THREE.Mesh;
  readonly size: number;
  readonly dimensions?: CrabDimensions;
  readonly rearSupport: number;
  mode: NpcMode = 'idle';
  // 一時的な呼びかけ。野生の相手・卵・別の個体には引き継がない。
  order: CrabOrder = 'free';
  orderVersion = 0;
  // 指示中も同じ身体と接地を使う。外敵回避と救済が優先。
  assistingRescue = false;
  assist?: Pick<CrabInput, 'face' | 'tow' | 'dig'> & { move?: CrabInput['move'] };
  practiceFloor?: number;
  readonly holeScale: number;
  private retry = 0;
  private avoiding = 0;
  t = 1 + Math.random() * 2;
  readonly target: [number, number] = [0, 0];
  readonly home: [number, number];
  /** 間引きの貯め・壁に張り付いている時間・進まない時間・最後に確かめた位置 */
  private acc = 0;
  private frame = Math.floor(Math.random() * 4);
  private climbT = 0;
  private stuckT = 0;
  private lastX = 0;
  private lastZ = 0;
  /** 住みかへ戻した回数（帰れなくなった・水槽の外へ出た） */
  rescues = 0;
  private readonly miss: number;
  private readonly bones: THREE.Matrix4[];
  private readonly tint: THREE.Vector4;

  private homeY:number;
  private readonly limbs=new Limbs();
  constructor(private readonly d: LineageDeps, body: CrabBody, readonly id: string, color: { c: number; k: number }, readonly wanderK = 1, pal: PalSpec | null = null, readonly species?:PlayBody) {
    this.homeY=body.y;
    this.size = growthSize(body.growth);
    this.holeScale = body.growth.juv ? Math.pow(this.size, JUV_TUNE.holePow) : 1;
    this.dimensions = body.growth.development?.dimensions;
    const shape = species ? species.shape(species.scale*this.size,this.dimensions??{}) : d.shapeFor(this.size, this.dimensions);
    this.ctrl = new CrabController(d.world, shape);
    this.ctrl.npc = true;
    this.ctrl.abilities = { sandBridge: !!body.growth.abilities?.sandBridge, landJump: !!body.growth.abilities?.landJump };
    this.ctrl.sandHeld = body.sand;
    this.ctrl.digRight = !body.limbs.lost.includes('clawR');
    this.ctrl.digLeft = !body.limbs.lost.includes('clawL');
    this.rearSupport=rearSupportOf(body.limbs.lost);
    this.ctrl.bodyGrowth = growthMultipliers(body.growth, this.size, undefined, body.growth.abilities, this.rearSupport);
    const limbs = this.limbs;
    if(species) limbs.supportRows=species.support;
    limbs.restoreSave(body.limbs, body.nutrition.total);
    this.ctrl.limbGrowth = limbs.mul;
    this.ctrl.teleport(body.x, body.z, body.y);
    this.ctrl.heading = body.heading;
    this.home = [body.x, body.z];
    this.lastX = body.x;
    this.lastZ = body.z;
    this.rig = new CrabRig(shape);
    this.rig.attachFeet(d.world);
    this.miss = missMask(body.limbs.lost);
    // 接地 IK も NPC の欠損を使う。
    if (this.rig.feet) limbs.footMissing(this.rig.feet.missing);
    this.bones = this.rig.bones.map((m) => m.clone());
    this.mesh = d.view.addBonedMesh(species?.mesh() ?? d.triFor(this.size, this.dimensions, body.growth.abilities.swimLegs), this.bones, species ? [] : d.lodFor?.(this.size, this.dimensions, body.growth.abilities.swimLegs) ?? []);
    this.tint = ((this.mesh.material as THREE.ShaderMaterial).uniforms.uCrabSoft.value as THREE.Vector4);
    this.setTint(color, body.growth.soft);
    this.palU = (this.mesh.material as THREE.ShaderMaterial).uniforms.uCrabPal.value as THREE.Vector4[];
    this.setPal(pal);
    // 落ち着くまで数回動かす（脚を地面へ）
    for (let i = 0; i < 6; i++) this.step(1 / 30, { x: 0, y: 0 });
  }

  private readonly palU: THREE.Vector4[];
  setPal(pal: PalSpec | null) {
    AquariumRenderer.setPal(this.palU, pal);
  }

  /** 遺体を作るための姿勢（ボーン・根・欠損の印・三角形） */
  pose(): { bones: THREE.Matrix4[]; root: THREE.Matrix4; miss: number; tri: TriMesh } {
    return { bones: this.rig.bones.map((m) => m.clone()), root: this.rig.root.clone(), miss: this.miss, tri: this.mesh.userData.tri as TriMesh };
  }

  setTint(color: { c: number; k: number }, soft: number) {
    const sc = soft > 0.02 ? GROWTH_TUNE.softColor : color.c, k = soft > 0.02 ? soft * GROWTH_TUNE.softTint : color.k;
    this.tint.set(((sc >> 16) & 255) / 255, ((sc >> 8) & 255) / 255, (sc & 255) / 255, k);
  }

  get x() { return this.ctrl.x; }
  get y() { return this.ctrl.y; }
  get z() { return this.ctrl.z; }
  get radius() { return this.ctrl.radius; }

  private step(dt: number, move: { x: number; y: number }) {
    const a = this.mode === 'shy' ? undefined : this.assist;
    const w = this.d.world, radius = w.contactRadius, hole = w.dig.radiusScale;
    if (a || this.species) {
      w.contactRadius = this.radius;
      w.dig.radiusScale = this.holeScale;
    }
    if(this.species){
      const {id,skill}=this.species;
      const still=this.mode==='rest' || this.mode==='idle';
      // 仲間の招き、砂をすくう動き、鋏の収納。協力中は接触位置を優先。
      skill.active=!a && still && ((id==='fiddler'||id==='soldier') && this.t<2.4 || id==='mosaic' || id==='box');
      this.species.prepare(dt,this.ctrl,this.rig,this.limbs,w,!!a,false,!still);
    }
    try {
      this.ctrl.update(dt, { move: a?.move ?? move, face: a?.face, tow: a?.tow, dig: a?.dig,
        run: false, jumpHeld: false, cameraYaw: 0, lead: true, support: this.rig.feet && this.rig.ikW > 0.5 ? this.rig.feet.support : null });
    } finally {
      if (a || this.species) { w.contactRadius = radius; w.dig.radiusScale = hole; }
    }
    this.ctrl.drainEvents();
    this.rig.update(dt, this.ctrl);
    this.species?.finish(dt,this.ctrl,this.rig,!!a);
    this.syncPose();
  }

  syncPose() {
    const src = this.rig.bones;
    for (let i = 0; i < src.length; i++) if (i<25 && this.miss & (1 << i)) this.bones[i].makeScale(0, 0, 0);
    else this.bones[i].copy(src[i]);
    this.mesh.matrix.copy(this.rig.root);
    this.mesh.matrixWorld.copy(this.rig.root);
  }

  /** 住みかへ戻す（水槽の外・管・埋まった・長く張り付いた） */
  rescue() {
    this.rescues++;
    this.direct('free');
    const [x,z]=this.home;
    const tank=this.d.world.tanks?.at(x,this.homeY,z);
    const y=tank ? this.d.world.contactSurfaceBelow(x,tank.placement.origin[1]+tank.placement.bounds.topY-.05,z)+.02 : undefined;
    this.ctrl.teleport(x,z,this.practiceFloor??y);
    this.rig.feet?.reset();
    this.mode = 'idle';
    this.t = 2;
    this.climbT = this.stuckT = 0;
  }

  private pick(mode: NpcMode, x: number, z: number, t: number) {
    this.mode = mode;
    this.target[0] = x;
    this.target[1] = z;
    this.t = t;
    this.stuckT = 0;
  }

  moveHome(x:number,y:number,z:number) {
    this.home[0]=x; this.home[1]=z; this.homeY=y;
    this.ctrl.teleport(x,z,y);
    this.direct('follow');
    this.rig.feet?.reset();
  }

  direct(order: CrabOrder) {
    this.orderVersion++;
    this.assist = undefined;
    this.order = order;
    this.retry = this.avoiding = 0;
    if (this.mode !== 'shy') this.pick('idle', this.x, this.z, 0);
  }

  private obey(dt: number, player: Leader) {
    if (this.order === 'free' || this.mode === 'shy' && this.t > 0) return false;
    const home = this.order === 'home';
    // 管や別の水槽へは誘導しない。通常の接地・重力・外敵反応は続ける。
    if (this.order === 'stay' || (!home && !player.inHome)) {
      this.pick('idle', this.x, this.z, 1);
      return true;
    }
    this.retry = Math.max(0, this.retry - dt);
    if (this.retry > 0) return true;
    const x = home ? this.home[0] : player.x, z = home ? this.home[1] : player.z;
    const stop = home ? .24 : this.radius + (player.radius ?? .24) + .16;
    const dx = x - this.x, dz = z - this.z;
    const distance = Math.hypot(dx,dz);
    if (distance < stop + (this.mode === 'idle' && this.order === 'follow' ? .24 : 0)) {
      if (home) this.order = 'free';
      if (this.order === 'gather') this.order = 'stay';
      this.pick('idle', this.x, this.z, 1);
      return true;
    }
    this.avoiding = Math.max(0, this.avoiding - dt);
    if (this.avoiding > 0 && this.mode === 'walk') return true;
    // 追従先が動いても詰まり判定の時計をリセットしない。
    this.mode = home ? 'home' : 'walk';
    this.target[0] = x;
    this.target[1] = z;
    this.t = 1;
    return true;
  }

  /** dt = 固定の刻み。cam = カメラの位置（間引き）・player = 操作しているカニ */
  update(dt: number, cam: readonly number[], player: Leader, foe: { x: number; z: number } | null, calm = false) {
    const c = this.ctrl;
    const tank=this.d.world.tanks?.at(c.x,c.y+c.radius,c.z);
    if(tank || player.tank) {
      const together=!!tank && tank.placement.id===player.tank;
      player={...player,inHome:together,speed:together?player.speed:0};
      if(tank)foe=null;
    }
    const outside = this.practiceFloor === undefined ? !tank && (c.region !== 'tank' || c.y < -0.5) : c.y < this.practiceFloor - 1;
    if (!Number.isFinite(c.x + c.y + c.z) || outside || this.d.world.contactSolid(c.x, c.y + c.radius, c.z) < -c.radius * 0.6) {
      this.rescue();
      return;
    }
    const R = NPC_TUNE.wander * Math.max(0.4, this.size) * this.wanderK * (sociable(this.id) && !calm ? 1.18 : 1);
    // 反応：外敵・速く近づくプレイヤーから離れる（繁殖相手 calm はプレイヤーからは離れない）
    const away = (fx: number, fz: number, dist: number) => {
      const dx = c.x - fx, dz = c.z - fz, l = Math.hypot(dx, dz) || 1;
      this.pick('shy', c.x + (dx / l) * dist, c.z + (dz / l) * dist, 2.5);
    };
    if (foe && !this.assistingRescue && this.mode !== 'shy' && Math.hypot(foe.x - c.x, foe.z - c.z) < NPC_TUNE.foeR) away(foe.x, foe.z, 1.2);
    else if (this.order === 'free' && !calm && this.mode !== 'shy' && player.speed > 1.2 && Math.hypot(player.x - c.x, player.z - c.z) < NPC_TUNE.shyR * (sociable(this.id) ? .72 : 1.18)) away(player.x, player.z, 0.6);
    this.t -= dt;
    const directed = this.obey(dt, player);
    const dh = Math.hypot(c.x - this.home[0], c.z - this.home[1]);
    if (!directed && this.mode !== 'home' && this.mode !== 'shy' && dh > R * 1.8) this.pick('home', this.home[0], this.home[1], 12);
    if (!directed && this.t <= 0) {
      // 次の行動：休息・待機・散歩を順に
      const r = Math.random();
      const sense = this.d.light;
      const light = sense?.(c.x, c.y+c.radius, c.z) ?? .3;
      const bright = brightResponse(light);
      if (this.mode === 'walk' || this.mode === 'shy' || this.mode === 'home') this.pick('idle', c.x, c.z, 1.5 + Math.random() * 2.5);
      else if (r < NPC_TUNE.rest * (sociable(this.id) ? .8 : 1.12) * (.45 + 1.05*bright) && this.mode === 'idle') {
        this.pick('rest', c.x, c.z, (6 + Math.random() * 10) * (.65 + .7*bright));
      }
      else {
        const a = Math.random() * Math.PI * 2, rr = R * Math.sqrt(Math.random());
        let x = this.home[0] + Math.cos(a)*rr, z = this.home[1] + Math.sin(a)*rr;
        if (bright > .4 && sense) {
          let best = sense(x, c.y+c.radius, z);
          for (let i = 1; i <= 4; i++) {
            const q = a + i * 1.57, px = c.x+Math.cos(q)*rr, pz = c.z+Math.sin(q)*rr;
            if (tank ? this.d.world.tanks?.at(px,c.y+c.radius,pz)!==tank : !this.d.world.insideTank(px,pz,c.radius))continue;
            const y = this.d.world.contactSurfaceBelow(px, c.y+c.radius*2, pz);
            const next = sense(px, y+c.radius, pz);
            if (Math.abs(y-c.y) < .8 && next < best) { x = px; z = pz; best = next; }
          }
        }
        this.pick('walk', x, z, 8);
      }
    }
    // 動かす量：休息中は動かさない。遠いほど間引く
    const far = Math.hypot(cam[0] - c.x, cam[1] - c.y, cam[2] - c.z);
    const every = far > NPC_TUNE.lodFar ? 4 : far > NPC_TUNE.lodNear ? 2 : 1;
    this.acc += dt;
    if (this.mode === 'rest' && c.grounded && !this.assist) {
      this.acc = 0;
      return;
    }
    if (++this.frame % every !== 0) return;
    const h = Math.min(this.acc, 0.1);
    this.acc = 0;
    let move = { x: 0, y: 0 };
    if (this.mode === 'walk' || this.mode === 'shy' || this.mode === 'home') {
      const dx = this.target[0] - c.x, dz = this.target[1] - c.z, l = Math.hypot(dx, dz);
      if (l < 0.12 * Math.max(0.5, this.size)) this.t = 0;
      else {
        const k = this.mode === 'shy' ? 0.9 : NPC_TUNE.pace;
        move = { x: (dx / l) * k, y: -(dz / l) * k };
      }
      // 進まない（岩・壁の前）：別の行き先へ
      this.stuckT += h;
      if (this.stuckT > 2.5) {
        if (Math.hypot(c.x - this.lastX, c.z - this.lastZ) < 0.05) {
          this.pick('idle', c.x, c.z, 1);
          if (directed && l > .01) {
            this.retry = .5;
            for (const side of [1,-1]) {
              const x = c.x - side*dz/l*.65, z = c.z + side*dx/l*.65;
              if ((tank ? this.d.world.tanks?.at(x,c.y+c.radius,z)===tank : this.d.world.insideTank(x,z,c.radius)) &&
                  this.d.world.contactSolid(x,c.y+c.radius,z) > c.radius*.7) {
                this.pick('walk',x,z,1);
                this.retry = 0;
                this.avoiding = 1;
                break;
              }
            }
          }
        }
        this.stuckT = 0;
        this.lastX = c.x;
        this.lastZ = c.z;
      }
    }
    // 壁・天井に張り付いたら離して下りる。長く続けば住みかへ
    if (c.climbing) {
      this.climbT += h;
      move = { x: 0, y: 0 };
      if (this.climbT > 4) {
        this.rescue();
        return;
      }
    } else this.climbT = 0;
    this.step(h, move);
  }

  dispose() {
    this.d.view.removeBonedMesh(this.mesh);
  }
}

export interface BreedInfo {
  molts: number;
  juv: number;
  soft: number;
  molting: boolean;
  total: number;
  y?: number;
  x: number;
  z: number;
  radius: number;
}

/** 繁殖相手の候補（野生の繁殖相手 'mate' か、操作していない個体） */
export interface Partner {
  id: string;
  name: string;
  npc: NpcCrab | null;
  rec: CrabRec | null;
  dist: number;
}

export type LineageEvent = { kind: 'hatch'; rec: CrabRec } | { kind: 'eggs'; parent: CrabRec; carrier: string };

export class Lineage {
  readonly recs: CrabRec[] = [];
  heritage = newHeritage();
  /** 死んだ個体の記録（古い順） */
  readonly dead: DeadRec[] = [];
  activeId = '';
  private next = 1;
  readonly npcs = new Map<string, NpcCrab>();
  mate: NpcCrab | null = null;
  /** 卵（抱えている個体ごとに 1 つ） */
  readonly eggs: EggState[] = [];
  private readonly eggMeshes = new Map<string, THREE.Mesh>();
  private eggTri: TriMesh | null = null;
  private readonly eggBones: THREE.Matrix4[] = [];
  private readonly events: LineageEvent[] = [];
  private readonly mateHome: [number, number];
  /** 最後の繁殖・孵化（表示用） */
  readonly stats = { breeds: 0, hatches: 0 };

  constructor(private readonly d: LineageDeps, mateHome: [number, number]) {
    this.mateHome = mateHome;
  }

  get active(): CrabRec {
    return this.recs.find((r) => r.id === this.activeId)!;
  }

  /** 最初の卵（表示・旧来の呼び出し用） */
  get egg(): EggState | null {
    return this.eggs[0] ?? null;
  }

  eggOf(carrier: string): EggState | undefined {
    return this.eggs.find((e) => e.carrier === carrier);
  }

  rec(id: string): CrabRec | undefined {
    return this.recs.find((r) => r.id === id);
  }

  /** 生きている・死んだ・野生の個体の名前（親の表示） */
  nameOf(id: string): string | undefined {
    return this.rec(id)?.name ?? this.dead.find((r) => r.id === id)?.name ?? encounter(id)?.name ?? (id === WILD_MATE.id || id === 'mate' ? WILD_MATE.name : undefined);
  }

  get full(): boolean {
    return this.recs.length + this.eggs.length >= 20 ||
      this.recs.filter(r=>!r.resting).length + this.eggs.length >= this.capacity;
  }

  get capacity() {
    return Math.min(20,Math.max(1,Math.round(BREED_TUNE.cap))+this.recs.filter(r=>(r.species || encounter(r.id)) && !r.parent).length);
  }

  colorOf(abilities: Record<string, boolean> | undefined): { c: number; k: number } {
    return kindOf(abilities) === 'sandfix' ? { c: KIND_TUNE.sandColor, k: KIND_TUNE.sandTint } : { c: 0xffffff, k: 0 };
  }

  /** 他システム用の読み取り専用スナップショット。操作中のみ外部にある体を渡す。 */
  individual(id: string, active?: CrabBody) {
    const rec = this.rec(id);
    const body = id === this.activeId ? active : rec?.body;
    if (!rec || !body || rec.test) return;
    const {world,owner} = this.heritage;
    return structuredClone({ uid: world + '/' + rec.id, owner, world, id, species:rec.species??'sawagani', name:rec.name, gen:rec.gen,
      resting: !!rec.resting, genes:rec.genes, life:rec.life, colors:rec.colors, pattern:rec.pattern,
      growth:body.growth, lost:body.limbs.lost, abilities:growthMultipliers(body.growth, growthSize(body.growth), undefined,body.growth.abilities,rearSupportOf(body.limbs.lost)) });
  }

  ancestors(id: string) {
    const all = new Map([...this.recs,...this.dead].map(r=>[r.id,r]));
    const seen = new Set<string>(), pending = [id];
    while (pending.length) {
      const key = pending.pop()!;
      if (seen.has(key)) continue;
      seen.add(key);
      const r = all.get(key);
      if (r) pending.push(...(r.genes?.parents.length ? r.genes.parents : r.life.parentIds));
    }
    seen.delete(id);
    return seen;
  }

  /** 巣ごもり中も体・位置・家系をそのまま残す。抱卵中や作業中の個体は動かさない。 */
  rest(id: string) {
    const r = this.rec(id), npc = this.npcs.get(id);
    if (!r?.body || r.test || !npc || npc.assist || npc.assistingRescue || npc.order !== 'free' || this.eggOf(id) || npc.ctrl.sandHeld > 0) return false;
    this.syncBodies();
    r.resting = true;
    this.despawn(id);
    return true;
  }

  /** 最初の個体だけの状態（新しく始めた・版 6 までのデータ） */
  initFirst(breedFrom = 0) {
    this.heritage = newHeritage();
    this.recs.length = 0;
    this.dead.length = 0;
    this.clearEggs();
    this.recs.push({ id: 'c1', name: 'はじまりのカニ', parent: null, gen: 1, born: 0, life: newLifeRecord(), breedFrom, breedCd: 0, test: false, body: null });
    this.activeId = 'c1';
    this.next = 2;
  }

  private newId(): string {
    while (this.recs.some((r) => r.id === `c${this.next}`) || this.dead.some((r) => r.id === `c${this.next}`)) this.next++;
    return `c${this.next++}`;
  }

  private newName(): string {
    for (const n of NAMES) if (!this.recs.some((r) => r.name === n) && !this.dead.some((r) => r.name === n)) return n;
    for (const n of NAMES) if (!this.recs.some((r) => r.name === n)) return n;
    return `子ガニ ${this.recs.length + this.dead.length + 1}`;
  }

  /** 体色・模様（PalSpec）：個体の記録から */
  palOf(rec: { colors?: readonly number[]; pattern?: CrabPattern } | undefined): PalSpec | null {
    return palOf(rec?.colors, rec?.pattern);
  }

  /** 新しい個体の体色：開発用設定ボードの指定、無ければ生きている個体・死んだ個体がまだ使っていない組（全部使っていれば少ない組） */
  pickColors(): CrabColors {
    const n = PALETTES.length;
    if (PAL_TUNE.pick >= 0) return [...PALETTES[Math.round(PAL_TUNE.pick) % n].c];
    const used = (i: number) => [...this.recs, ...this.dead].filter((r) => r.colors && r.colors[0] === PALETTES[i].c[0] && r.colors[1] === PALETTES[i].c[1]).length;
    let best = 0;
    for (let i = 1; i < n; i++) if (used(i) < used(best)) best = i;
    return [...PALETTES[best].c];
  }

  /**
   * 個体の死亡：記録を死亡の一覧へ移す（操作していない個体なら NPC を消す）。操作している個体は、呼ぶ側が先に succeed で
   * 引き継いでから呼ぶ（いつも操作している個体がいる）。info = 死んだときの大きさ・欠損・能力。
   * 卵を抱えていた個体なら、卵はその場で孵化させる（親子関係は卵に確定済み）
   */
  kill(id: string, why: DeathWhy, at: number, info: Pick<DeadRec, 'size' | 'abilities' | 'attributes' | 'appearance' | 'development'> & { lost: readonly string[] }, testDeath = false): DeadRec | null {
    const r = this.rec(id);
    if (!r || r.id === this.activeId) return null;
    const n = this.npcs.get(id), e = this.eggOf(id);
    if (e && n) Object.assign(e, { x: n.x, y: n.y, z: n.z, h: n.ctrl.heading });
    this.despawn(id);
    this.recs.splice(this.recs.indexOf(r), 1);
    const { body: _b, test, ...meta } = r;
    const d: DeadRec = { ...meta, died: at, why, size: info.size, lost: [...info.lost], abilities: { ...info.abilities },
      ...(info.attributes ? { attributes: { ...info.attributes } } : {}), ...(info.appearance ? { appearance: { ...info.appearance } } : {}),
      ...(info.development ? { development: readCrabDevelopment(info.development) } : {}),
      ...(test || testDeath || why === 'debug' ? { test: true } : {}) };
    this.dead.push(d);
    if (e) this.hatch(e);
    return d;
  }

  /**
   * 操作している個体が死んだ：生きている個体 id へ引き継ぐ（死んだ個体の体は写さない。死んだ個体の記録は一覧に残るので、
   * 呼ぶ側が続けて kill で移す）。apply = 選んだ個体の体をいつもの仕組みへ
   */
  succeed(id: string, apply: (rec: CrabRec, body: CrabBody) => void): boolean {
    const target = this.rec(id);
    if (!target || !target.body || target.id === this.activeId) return false;
    this.syncBodies();
    const tb = target.body;
    delete target.resting;
    this.despawn(target.id);
    target.body = null;
    this.activeId = target.id;
    apply(target, tb);
    return true;
  }

  guestRadius(v:Encounter) {
    return this.d.shapeFor(growthSize({molts:3,adultSize:1,development:v.development}),v.development?.dimensions).radius;
  }

  /** 新しい個体（全部の個体が死んだ後）：第 1 世代・初期の体・別の体色。操作していない個体として作る（呼ぶ側が succeed する） */
  addFounder(x: number, y: number, z: number, heading: number, at: number, resident?: {species:PlayId; name:string; adult?:boolean}, guest?:Encounter): CrabRec {
    const rec: CrabRec = {
      id: this.newId(), name: this.newName(), parent: null, gen: 1, born: at, life: newLifeRecord(), breedFrom: 0, breedCd: 0, test: false, colors: this.pickColors(),
      body: {
        x, y, z, heading, sand: 0, tool: 'dig', nutrition: { total: 0, byKind: {}, eaten: {} },
        growth: { molts: 0, soft: 0, abilities: {}, sheds: [] }, limbs: { lost: [], regenFrom: 0 },
      },
    };
    const body=rec.body!;
    if(resident) {
      rec.name=resident.name;
      rec.species=resident.species;
      rec.colors=undefined;
      if(resident.species==='swimmer')body.growth.abilities.swimLegs=true;
      if(resident.species==='shore')body.growth.abilities.climbHooks=true;
    }
    if(guest) {
      rec.id=guest.id;
      rec.name=guest.name;
      rec.colors=[...guest.colors];
      rec.pattern={...guest.pattern};
      rec.genes=structuredClone(guest.genes);
      if(rec.genes && guest.species!=='sawagani') rec.genes.ancestry=['sawagani',guest.species];
      body.growth.abilities={...guest.abilities};
      body.growth.development=readCrabDevelopment(guest.development);
    }
    if(guest || resident?.adult) {
      rec.life.molts=body.growth.molts=3;
      body.growth.adultSize=1;
      body.nutrition.total=MOLT_AT[2];
    }
    this.recs.push(rec);
    this.spawn(rec);
    return rec;
  }

  /**
   * 読み込んだ遺体の姿勢：その大きさ（初期のカニに対する倍率）の NPC のカニを (x, y, z) に置いて、立った姿勢を写す（すぐ消す）
   */
  restPose(size: number, x: number, y: number, z: number): { bones: THREE.Matrix4[]; root: THREE.Matrix4; tri: TriMesh } {
    const body: CrabBody = {
      x, y: y - 0.1 * size, z, heading: 0, sand: 0, tool: 'dig', nutrition: { total: 0, byKind: {}, eaten: {} },
      growth: { molts: 0, adultSize: size, soft: 0, abilities: {}, sheds: [] }, limbs: { lost: [], regenFrom: 0 },
    };
    const n = new NpcCrab(this.d, body, 'pose', { c: 0xffffff, k: 0 });
    const p = n.pose();
    n.dispose();
    return { bones: p.bones, root: p.root, tri: p.tri };
  }

  /** 繁殖相手を置く（読み込み・新しく始めたとき） */
  placeMate(at?: { x: number; y: number; z: number; heading: number }) {
    this.mate?.dispose();
    const [hx, hz] = this.mateHome;
    const body: CrabBody = {
      x: at?.x ?? hx, y: at?.y ?? this.d.world.contactSurfaceBelow(hx, 13, hz) + 0.02, z: at?.z ?? hz, heading: at?.heading ?? 2.4, sand: 0, tool: 'dig',
      nutrition: { total: 0, byKind: {}, eaten: {} }, growth: { molts: 2, soft: 0, abilities: {}, sheds: [] }, limbs: { lost: [], regenFrom: 0 },
    };
    this.mate = new NpcCrab(this.d, body, 'mate', { c: KIND_TUNE.mateColor, k: KIND_TUNE.mateTint }, 0.5);
    if (!at || !this.d.world.tanks?.at(at.x,at.y+this.mate.radius,at.z)) {
      this.mate.home[0] = hx;
      this.mate.home[1] = hz;
    }
  }

  /** NPC を作る（操作していない個体） */
  spawn(rec: CrabRec) {
    this.npcs.get(rec.id)?.dispose();
    if (!rec.body || rec.resting) return;
    const npc = new NpcCrab(this.d, rec.body, rec.id, this.colorOf(rec.body.growth.abilities), 1, this.palOf(rec),rec.species && this.d.species?.(rec.species));
    if (!rec.test) npc.ctrl.onLifeMove = (mode, distance, ascent, against) => this.d.onMove(rec.id, mode, distance, ascent, against);
    this.npcs.set(rec.id, npc);
  }

  despawn(id: string) {
    this.npcs.get(id)?.dispose();
    this.npcs.delete(id);
  }

  /** 操作していない個体の、いまの位置・向きを記録へ書く */
  syncBodies() {
    for (const r of this.recs) {
      const n = this.npcs.get(r.id);
      if (!r.body || !n) continue;
      r.body.x = n.x;
      r.body.y = n.y;
      r.body.z = n.z;
      r.body.heading = n.ctrl.heading;
      r.body.sand = Math.max(0, n.ctrl.sandHeld);
    }
  }

  /**
   * 操作する個体を切り替える。capture = いまの個体の体の状態を写す、apply = 選んだ個体の体の状態をいつもの仕組みへ入れる
   */
  switchTo(id: string, capture: () => CrabBody, apply: (rec: CrabRec, body: CrabBody) => void): boolean {
    const target = this.rec(id), cur = this.active;
    if (!target || !target.body || target === cur) return false;
    this.syncBodies();
    const tb = target.body;
    const exchange = target.resting && this.recs.filter(r=>!r.resting).length + this.eggs.length >= this.capacity;
    if (exchange && (this.eggOf(cur.id) || cur.test)) return false;
    cur.body = capture();
    if (exchange) cur.resting = true;
    delete target.resting;
    this.spawn(cur);
    this.despawn(target.id);
    target.body = null;
    this.activeId = target.id;
    apply(target, tb);
    return true;
  }

  /** 繁殖相手の候補（体の縁どうしの距離の近い順）：野生の繁殖相手と、操作していない個体（テスト用も含む） */
  partners(b: BreedInfo): Partner[] {
    const out: Partner[] = [];
    const add = (id: string, name: string, npc: NpcCrab, rec: CrabRec | null) => out.push({ id, name, npc, rec, dist: Math.hypot(npc.x - b.x, npc.z - b.z, b.y === undefined ? 0 : npc.y + npc.radius - b.y - b.radius) - npc.radius - b.radius });
    if (this.mate && !this.active.species) add('mate', WILD_MATE.name, this.mate, null);
    for (const r of this.recs) {
      const n = this.npcs.get(r.id);
      if (n && offspringBody(this.active.species??'sawagani',r.species??'sawagani') && r.id !== this.activeId) add(r.id, r.name, n, r);
    }
    return out.sort((p, q) => p.dist - q.dist);
  }

  contacts(b: BreedInfo): Partner[] {
    const near = this.partners(b).filter(p=>p.dist<BREED_TUNE.range && this.sameTank(b,p));
    if(this.d.portraitTrial && !this.active.species) for (const m of this.heritage.meetings) {
      const v = encounter(m.visitor);
      if (v) near.push({id:v.id, name:v.name, rec:null, npc:null, dist:0});
    }
    return near;
  }

  private sameTank(b:BreedInfo,p:Partner) {
    const n=p.npc,t=this.d.world.tanks;
    return !t || !n || b.y===undefined || t.at(b.x,b.y+b.radius,b.z)===t.at(n.x,n.y+n.radius,n.z);
  }

  /** いちばん近い、そばにいる繁殖相手（体の縁どうしが range 以内）。条件を満たす相手を先に選ぶ */
  nearPartner(b: BreedInfo): Partner | null {
    const near = this.partners(b).filter((p) => p.dist < BREED_TUNE.range && this.sameTank(b,p));
    return near.find((p) => !this.partnerWhyNot(p)) ?? near[0] ?? null;
  }

  /** 相手 = 野生の繁殖相手（mate）なら後方互換の名前 */
  nearMate(b: BreedInfo): boolean {
    return !!this.nearPartner(b);
  }

  /** 相手側の条件（できるなら null） */
  partnerWhyNot(p: Partner): string | null {
    if (this.eggOf(p.id)) return `${p.name}は卵を抱えている`;
    const r = p.rec;
    if (!r || !r.body) return null;
    const g = r.body.growth;
    if ((g.juv ?? 0) > 0 || g.molts < BREED_TUNE.minMolts) return `${r.name}は脱皮 ${BREED_TUNE.minMolts} 回目から（いま ${(g.juv ?? 0) > 0 ? '幼体' : `${g.molts} 回`}）`;
    if (g.soft > 0) return `${r.name}の殻が硬くなってから`;
    if (r.breedCd > 0) return `${r.name}の次の繁殖まで あと ${Math.ceil(r.breedCd)} 秒`;
    const gained = r.body.nutrition.total - r.breedFrom;
    if (gained < BREED_TUNE.nutrition) return `${r.name}の前の繁殖から 栄養 ${Math.floor(Math.max(0, gained))} / ${BREED_TUNE.nutrition}`;
    return null;
  }

  /** 繁殖できない理由（できるなら null）。partner = 相手（無ければいちばん近い相手） */
  whyNotBreed(b: BreedInfo, force = false, partner: Partner | null = this.nearPartner(b)): string | null {
    const a = this.active;
    if (!partner) return this.mate || this.npcs.size ? '繁殖相手のそばへ行こう' : '繁殖相手がいない';
    if (this.full) return this.recs.length + this.eggs.length >= 20 ? '生存個体と卵の記録は20匹までです' : '個体記録で仲間を巣ごもりさせると空きができます';
    if (this.active.gen >= 1000 || (partner.rec?.gen ?? 0) >= 1000) return '記録できる世代の上限です';
    if (this.eggOf(a.id)) return '卵を抱えている';
    if (this.eggOf(partner.id)) return `${partner.name}は卵を抱えている`;
    if (force) return null;
    if (partner.npc && partner.dist >= BREED_TUNE.range) return '相手のそばへ行こう';
    if (b.juv > 0 || b.molts < BREED_TUNE.minMolts) return `脱皮 ${BREED_TUNE.minMolts} 回目から（いま ${b.juv > 0 ? '幼体' : `${b.molts} 回`}）`;
    if (b.molting || b.soft > 0) return '殻が硬くなってから';
    if (a.breedCd > 0) return `次の繁殖まで あと ${Math.ceil(a.breedCd)} 秒`;
    if (b.total - a.breedFrom < BREED_TUNE.nutrition) return `前の繁殖から 栄養 ${Math.floor(Math.max(0, b.total - a.breedFrom))} / ${BREED_TUNE.nutrition}`;
    return this.partnerWhyNot(partner);
  }

  /** 遺伝の計算に使う親の記録（生存・死亡・野生）。active = 操作している個体の成長（いつもの仕組みが持つ） */
  sourceOf(id: string, active?: GrowthSave): GeneSource | null {
    if (id === 'mate' || id === WILD_MATE.id) return WILD_MATE;
    const visitor = encounter(id);
    if (visitor && this.d.portraitTrial && this.heritage.meetings.some(m=>m.visitor===id)) return visitor;
    const r = this.rec(id);
    if (r) {
      const g = r.id === this.activeId ? active : r.body?.growth;
      if (!g) return null;
      return { id: r.id, species:r.species, name: r.name, gen: r.gen, development: g.development, adultSize: g.adultSize, molts: g.molts, abilities: { ...g.abilities }, colors: r.colors, pattern: r.pattern, genes: r.genes };
    }
    const dd = this.dead.find((x) => x.id === id);
    return dd ? { id: dd.id, species:dd.species, name: dd.name, gen: dd.gen, development: dd.development, molts: dd.life.molts, abilities: { ...dd.abilities }, colors: dd.colors, pattern: dd.pattern, genes: dd.genes } : null;
  }

  /** 次の卵の ID（保存される数から決まる：保存し直して同じ相手と繁殖しても同じ卵になる） */
  nextEggId(): string {
    return `e${this.next}.${this.eggs.length}.${this.heritage.world.slice(0,12)}`;
  }

  /**
   * 繁殖する：相手が卵を抱える。両親の素質・形・体色・模様・特殊能力から、子の遺伝情報をこの時点で確定する。
   * active = 操作している個体の成長・choice = 継がせたい特殊能力（null = おまかせ）
   */
  breed(b: BreedInfo, partner: Partner, active: GrowthSave, choice: string | null, test = false): EggState | null {
    const a = this.active;
    if (!test) {
      const current = this.contacts(b).find(p=>p.id===partner.id && p.npc===partner.npc);
      if (!current) return null;
      partner = current;
    }
    if (this.whyNotBreed(b, test, partner)) return null;
    const pa = this.sourceOf(a.id, active), pb = this.sourceOf(partner.id);
    if (!pa || !pb) return null;
    const id = this.nextEggId();
    const child = conceive(pa, pb, id, choice);
    a.breedFrom = b.total;
    a.breedCd = BREED_TUNE.interval;
    if (partner.rec?.body) {
      partner.rec.breedFrom = partner.rec.body.nutrition.total;
      partner.rec.breedCd = BREED_TUNE.interval;
    }
    const n = partner.npc;
    const carrier = n ? partner.id : a.id;
    const egg: EggState = { id, t: BREED_TUNE.hatch, carrier, parent: a.id, parents: [...child.genes.parents], abilities: { ...child.abilities }, child,
      x: n?.x ?? b.x, y: n?.y ?? b.y, z: n?.z ?? b.z, h: n?.ctrl.heading, test: test || a.test || !!partner.rec?.test };
    this.eggs.push(egg);
    this.stats.breeds++;
    this.events.push({ kind: 'eggs', parent: a, carrier });
    return egg;
  }

  /** 卵を抱えている個体の位置（体の根・大きさ） */
  private carrierPose(carrier: string): { root: THREE.Matrix4; size: number; x: number; y: number; z: number; heading: number } | null {
    if (carrier === this.activeId) return this.d.activePose?.() ?? null;
    const n = carrier === 'mate' ? this.mate : this.npcs.get(carrier);
    return n ? { root: n.rig.root, size: n.size, x: n.x, y: n.y, z: n.z, heading: n.ctrl.heading } : null;
  }

  /** 子ガニを生む（卵から。抱えている個体のそば）。e を省くと最初の卵 */
  hatch(e: EggState | null = this.eggs[0] ?? null): CrabRec | null {
    if (!e) return null;
    const i = this.eggs.indexOf(e);
    if (i < 0) return null;
    const pose = this.carrierPose(e.carrier);
    const px = pose?.x ?? e.x, pz = pose?.z ?? e.z, py = pose?.y ?? e.y ?? 0, ph = pose?.heading ?? e.h ?? 0;
    if (px === undefined || pz === undefined) return null;
    const parents = e.parents.length ? e.parents : [e.parent];
    const parent = this.rec(e.parent) ?? this.dead.find((r) => r.id === e.parent);
    const gens = parents.map((id) => this.rec(id)?.gen ?? this.dead.find((r) => r.id === id)?.gen ?? 1);
    const a = ph + Math.PI * 0.7, r0 = (pose?.size ?? 1) * 0.24 + 0.2;
    const c = e.child;
    // 親が配管を抜けたり壁際にいる場合も、子の体が収まる足場を選ぶ。
    const world=this.d.world;
    const size=growthSize({molts:0,juv:JUV_TUNE.stages,development:c?.development});
    const species=c?.genes.ancestry?.[0]==='sawagani' ? undefined : parent?.species;
    const model=species && this.d.species?.(species);
    const radius=model ? model.shape(size*model.scale,c?.development.dimensions??{}).radius
      : this.d.shapeFor(size,c?.development.dimensions).radius;
    const tank=world.tanks?.at(px,py,pz);
    let {x,z}=world.spawn;
    let y=world.contactSurfaceBelow(x,13,z)+.02;
    let found=false;
    const carrier=this.npcs.get(e.carrier) ?? (e.carrier==='mate'?this.mate:null);
    const clearance=(carrier?.radius ?? (e.carrier===this.activeId?world.contactRadius:(pose?.size??1)*.24))+radius+.04;
    const others=this.blockers();
    const player=this.d.activePose?.();
    if(player)others.push({x:player.x,y:player.y+world.contactRadius,z:player.z,r:world.contactRadius*1.6});
    if (tank || world.regionAt(px,py,pz)==='tank') for (let i=0;i<48;i++) {
      const distance=Math.max(clearance,r0)+Math.floor(i/12)*Math.max(.32,radius);
      const angle=a+i*Math.PI/6, tx=px+Math.sin(angle)*distance, tz=pz+Math.cos(angle)*distance;
      if(tank){
        const [lx,,lz]=tank.toLocal(tx,py,tz);
        if(!tank.world.insideTank(lx,lz,radius))continue;
      } else if (!world.insideTank(tx,tz,radius)) continue;
      const ty=world.contactSurfaceBelow(tx,py+.5,tz)+.02;
      if(tank && world.tanks?.at(tx,ty+radius,tz)!==tank)continue;
      if (!Number.isFinite(ty) || world.contactSolid(tx,ty+radius,tz)<radius*.8) continue;
      if (others.some(b=>Math.hypot(tx-b.x,ty+radius-b.y,tz-b.z)<b.r*.625+radius))continue;
      x=tx; y=ty; z=tz;
      found=true;
      break;
    }
    // 別槽の狭い場所で主水槽へ飛ばさず、親が動くまで同じ卵で待つ。
    if(tank && !found && pose){e.t=2;return null;}
    this.eggs.splice(i,1);
    this.removeEggMesh(e.id);
    const life = newLifeRecord(e.parent);
    life.parentIds = [...new Set(parents)].slice(0, 2);
    // 版 17 までの卵（遺伝情報なし）：操作側の親の体色と卵の能力を受け継ぐ（従来どおり）
    const colors = c ? c.colors : parent?.colors;
    const rec: CrabRec = {
      id: this.newId(), name: this.newName(), species, parent: e.parent, gen: Math.max(...gens) + 1, born: this.d.time(), life, breedFrom: 0, breedCd: 0, test: e.test,
      ...(colors ? { colors: [...colors] as CrabColors } : {}),
      ...(c?.pattern ? { pattern: { ...c.pattern } } : {}),
      ...(c ? { genes: structuredClone(c.genes) } : {}),
      body: {
        x, y, z, heading: a, sand: 0, tool: 'dig',
        nutrition: { total: 0, byKind: {}, eaten: {} },
        growth: { molts: 0, soft: BREED_TUNE.childSoft, abilities: { ...(c?.abilities ?? e.abilities) }, sheds: [], juv: Math.max(0, Math.round(JUV_TUNE.stages)),
          ...(c ? { development: readCrabDevelopment(c.development) } : {}) },
        limbs: { lost: [], regenFrom: 0 },
      },
    };
    this.recs.push(rec);
    this.spawn(rec);
    this.stats.hatches++;
    this.events.push({ kind: 'hatch', rec });
    return rec;
  }

  /** テスト用の子ガニ（保存しない）を (x, z) に作る */
  addTest(x: number, y: number, z: number, abilities: Record<string, boolean>, juv = Math.round(JUV_TUNE.stages)): CrabRec {
    const rec: CrabRec = {
      id: this.newId(), name: `テスト ${this.recs.filter((r) => r.test).length + 1}`, parent: this.activeId, gen: this.active.gen + 1, born: this.d.time(), life: newLifeRecord(this.activeId), breedFrom: 0, breedCd: 0, test: true,
      body: { x, y, z, heading: 0, sand: 0, tool: 'dig', nutrition: { total: 0, byKind: {}, eaten: {} }, growth: { molts: 0, soft: 0, abilities: { ...abilities }, sheds: [], juv }, limbs: { lost: [], regenFrom: 0 } },
    };
    this.recs.push(rec);
    this.spawn(rec);
    return rec;
  }

  /** 個体を消す（操作している個体は消さない。抱えていた卵も消す） */
  remove(id: string): boolean {
    const r = this.rec(id);
    if (!r || r.id === this.activeId) return false;
    this.despawn(id);
    this.recs.splice(this.recs.indexOf(r), 1);
    for (let i = this.eggs.length - 1; i >= 0; i--) if (this.eggs[i].carrier === id) this.removeEggMesh(this.eggs.splice(i, 1)[0].id);
    return true;
  }

  drainEvents(): LineageEvent[] {
    return this.events.splice(0);
  }

  /** 毎フレーム（固定の刻み）：繁殖の間隔・卵・操作していない個体・繁殖相手 */
  update(dt: number, cam: readonly number[], player: Leader) {
    if (dt <= 0) return;
    for (const r of this.recs) if (r.breedCd > 0) r.breedCd = Math.max(0, r.breedCd - dt);
    const foe = this.d.foe();
    for (const r of this.recs) {
      const g = r.body?.growth, n = this.npcs.get(r.id);
      if (g && g.soft > 0) {
        g.soft = Math.max(0,g.soft - dt / Math.max(1,GROWTH_TUNE.softTime));
        if (n) {
          growthMultipliers(g,n.size,n.ctrl.bodyGrowth,g.abilities,n.rearSupport);
          n.setTint(this.colorOf(g.abilities),g.soft);
        }
      }
      n?.update(dt, cam, player, foe);
    }
    if (this.mate) this.mate.update(dt, cam, player, foe, true);
    for (const e of [...this.eggs]) {
      e.t -= dt;
      if (e.t <= 0) this.hatch(e);
    }
    this.updateEggView();
  }

  private removeEggMesh(id: string) {
    const m = this.eggMeshes.get(id);
    if (m) this.d.view.removeBonedMesh(m);
    this.eggMeshes.delete(id);
  }

  private clearEggs() {
    for (const id of [...this.eggMeshes.keys()]) this.removeEggMesh(id);
    this.eggs.length = 0;
  }

  private updateEggView() {
    for (const id of [...this.eggMeshes.keys()]) if (!this.eggs.some((e) => e.id === id)) this.removeEggMesh(id);
    for (const e of this.eggs) {
      const pose = this.carrierPose(e.carrier);
      if (!pose) {
        this.removeEggMesh(e.id);
        continue;
      }
      e.x = pose.x;
      e.y = pose.y;
      e.z = pose.z;
      e.h = pose.heading;
      let mesh = this.eggMeshes.get(e.id);
      if (!mesh) {
        this.eggTri ??= buildEggMesh();
        mesh = this.d.view.addBonedMesh(this.eggTri, this.eggBones);
        this.eggMeshes.set(e.id, mesh);
      }
      // 腹の下（体の中心より少し後ろ・低く）。体の大きさに合わせる
      const s = pose.size;
      mesh.matrix.copy(pose.root).multiply(new THREE.Matrix4().makeTranslation(0, -0.06 * s, -0.05 * s).scale(new THREE.Vector3(s, s, s)));
      mesh.matrixWorld.copy(mesh.matrix);
    }
  }

  /** 操作していない個体を押しのける・プレイヤーを押し返す量（水平。体どうしが重ならない） */
  pushOut(x: number, z: number, r: number, y:number): [number, number] {
    let px = 0, pz = 0;
    const all = this.mate ? [...this.npcs.values(), this.mate] : [...this.npcs.values()];
    for (const n of all) {
      if(Math.abs(y+r-n.y-n.radius)>r+n.radius) continue;
      const dx = x - n.x, dz = z - n.z, d = Math.hypot(dx, dz), m = (r + n.radius) * 0.8;
      if (d < m && d > 1e-4) {
        px += (dx / d) * (m - d);
        pz += (dz / d) * (m - d);
      }
    }
    return [px, pz];
  }

  /** 盛った砂で埋めない物（操作していない個体・繁殖相手） */
  blockers(): { x: number; y: number; z: number; r: number }[] {
    const all = this.mate ? [...this.npcs.values(), this.mate] : [...this.npcs.values()];
    return all.map((n) => ({ x: n.x, y: n.y + n.radius, z: n.z, r: n.radius * 1.6 }));
  }

  /** 保存の形（テスト用の個体を除く）。操作している個体がテスト用なら、保存する操作対象は最初の通常の個体（その体を player に使う） */
  toSave(): { save: LineageSave; playerBody: CrabBody | null } {
    this.syncBodies();
    let active = this.active, playerBody: CrabBody | null = null;
    if (active.test) {
      active = this.recs.find((r) => !r.test)!;
      playerBody = active.body;
    }
    const m = this.mate;
    const saved = new Set(this.recs.filter((r) => !r.test).map((r) => r.id));
    return {
      playerBody,
      save: {
        heritage: structuredClone(this.heritage),
        active: active.id,
        next: this.next,
        ...(m && m.ctrl.sandHeld > 0 ? { mateSand: m.ctrl.sandHeld } : {}),
        crabs: this.recs.filter((r) => !r.test).map((r) => {
          const { body, test: _t, ...fields } = r;
          const meta = { ...fields, life: structuredClone(fields.life), ...(fields.genes ? { genes: structuredClone(fields.genes) } : {}) };
          return r === active ? meta : { ...meta, ...(body ? { body: { ...body, growth: { ...body.growth, sheds: [] } } } : {}) };
        }),
        mate: m ? { x: m.x, y: m.y, z: m.z, heading: m.ctrl.heading, egg: null } : null,
        // テスト用の個体が抱えている卵・テストの卵は保存しない
        eggs: this.eggs.filter((e) => !e.test && (e.carrier === 'mate' || saved.has(e.carrier))).map(({ test: _t, ...e }) => structuredClone(e)),
        dead: this.dead.filter((r) => !r.test).map(({ test: _t, ...r }) => structuredClone(r)),
      },
    };
  }

  /** 読み込み（保存の検証を通った形）。操作している個体の体はいつもの仕組みが読む */
  restore(s: LineageSave) {
    for (const id of [...this.npcs.keys()]) this.despawn(id);
    this.clearEggs();
    this.recs.length = 0;
    this.dead.length = 0;
    for (const r of s.dead ?? []) this.dead.push({ ...r });
    for (const c of s.crabs) this.recs.push({ ...c, test: false, body: c.id === s.active ? null : c.body ?? null });
    // （操作していない個体なのに体の状態が無い個体は捨てる）
    for (let i = this.recs.length - 1; i >= 0; i--) if (this.recs[i].id !== s.active && !this.recs[i].body) this.recs.splice(i, 1);
    this.heritage = s.heritage ? structuredClone(s.heritage) : newHeritage();
    this.activeId = s.active;
    delete this.active.resting;
    for (const egg of s.eggs ?? []) {
      const r = this.rec(egg.carrier);
      if (r) delete r.resting;
    }
    this.next = s.next;
    for (const r of this.recs) if (r.body) this.spawn(r);
    this.placeMate(s.mate ?? undefined);
    if (this.mate) this.mate.ctrl.sandHeld = s.mateSand ?? 0;
    const alive = new Set(this.recs.map((r) => r.id));
    for (const e of s.eggs ?? []) if ((e.carrier === 'mate' ? !!this.mate : alive.has(e.carrier)) && !this.eggOf(e.carrier)) this.eggs.push({ ...e, test: false });
    // 版 17 までの卵（繁殖相手の腹。遺伝情報なし）
    const old = s.mate?.egg;
    if (old && this.mate && !this.eggOf('mate')) this.eggs.push({ id: `e${this.next}.legacy`, t: old.t, carrier: 'mate', parent: old.parent, parents: [old.parent], abilities: { ...old.abilities }, test: false });
  }
}
