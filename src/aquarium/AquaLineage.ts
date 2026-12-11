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
import { MeshBuilder, surfaceNets, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { sdSphere } from '../visual/sdf/sdf';
import { noise3 } from '../core/math';
import { brightResponse, type LightSampler } from './AquaLighting';
import { CrabController } from './CrabController';
import { CrabRig } from './CrabRig';
import { readCrabDevelopment, type CrabDevelopment, type CrabDimensions } from './AquaCrabBody';
import type { CrabShape } from './crabModel';
import type { AquariumWorld } from './AquariumWorld';
import type { AquariumRenderer, PalSpec } from './AquariumRenderer';
import { growthMultipliers, growthSize, GROWTH_TUNE, JUV_TUNE, type GrowthSave } from './AquaGrowth';
import { limbMask } from './AquaEnemy';
import { footIndex, LEG_IDS, LIMB_IDS, Limbs, type LimbId, type LimbSave } from './AquaLimbs';
import type { NutritionSave } from './AquaSave';
import type { CorpseSave } from './AquaDeath';
import { newLifeRecord, type CrabLifeRecord, type TravelMode } from './AquaLifeRecord';

/**
 * 繁殖の調整（開発用設定ボード「繁殖・個体」）
 * - minMolts：繁殖できる成長段階（成体の脱皮の回数。幼体の脱皮は数えない）・range：相手との距離（体の縁どうし。m）
 * - nutrition：前の繁殖から得た栄養（減らさない。経験値の方式のまま）・interval：同じ個体が次に繁殖できるまで（秒。遊んでいる時間）
 * - hatch：卵を抱えてから子が生まれるまで（秒）・cap：操作できる個体の数の上限・childSoft：生まれた子の殻の柔らかさ（0..1）
 */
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
export const palOf = (c: readonly number[] | undefined): PalSpec | null => (c && c.length === 3 ? { c: [c[0], c[1], c[2]], k: PAL_TUNE.k } : null);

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
  /** 体の状態（操作している個体は null：いつもの仕組みが持つ） */
  body: CrabBody | null;
}

export type DeathWhy = 'eaten' | 'debug' | 'unknown';
export const DEATH_LABEL: Record<DeathWhy, string> = { eaten: 'ザリガニに食べられた', debug: 'テストで死亡', unknown: '原因不明' };

export interface CrabAppearance {
  model: 'legacy' | 'lowPoly';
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

/** 卵（繁殖相手が抱えている）：残り時間・親・子が受け継ぐ能力 */
export interface EggState {
  t: number;
  parent: string;
  abilities: Record<string, boolean>;
  test: boolean;
}

export interface LineageSave {
  active: string;
  next: number;
  crabs: (Omit<CrabRec, 'body' | 'test'> & { body?: CrabBody })[];
  /** 版 8：死んだ個体の記録（版 7 までは無い＝全員生きている）・遺体 */
  dead?: Omit<DeadRec, 'test'>[];
  corpses?: CorpseSave[];
  /** 版 8：死んだ個体の砂で、まだ地形へ返していない分（v）と返す場所（x, z） */
  sandBack?: { v: number; x: number; z: number } | null;
  mate: { x: number; y: number; z: number; heading: number; egg: { t: number; parent: string; abilities: Record<string, boolean> } | null } | null;
}

export type NpcMode = 'rest' | 'idle' | 'walk' | 'shy' | 'home';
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
  world: AquariumWorld;
  view: AquariumRenderer;
  light?: LightSampler;
  /** 体の大きさ（初期のカニに対する倍率）の形・メッシュ（正式採用の従来モデルを縮める） */
  shapeFor: (size: number, dimensions?: CrabDimensions) => CrabShape;
  triFor: (size: number, dimensions?: CrabDimensions) => TriMesh;
  /** 遠くで使う粗い形（大きさごと。AquaScale の詳細度。無ければ使わない） */
  lodFor?: (size: number, dimensions?: CrabDimensions) => TriMesh[];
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
  mode: NpcMode = 'idle';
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

  constructor(private readonly d: LineageDeps, body: CrabBody, readonly id: string, color: { c: number; k: number }, readonly wanderK = 1, pal: PalSpec | null = null) {
    this.size = growthSize(body.growth);
    this.dimensions = body.growth.development?.dimensions;
    const shape = d.shapeFor(this.size, this.dimensions);
    this.ctrl = new CrabController(d.world, shape);
    this.ctrl.npc = true;
    this.ctrl.bodyGrowth = growthMultipliers(body.growth, this.size);
    const limbs = new Limbs();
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
    if (this.rig.feet) for (const id of LEG_IDS) this.rig.feet.missing[footIndex(id)] = body.limbs.lost.includes(id);
    this.bones = this.rig.bones.map((m) => m.clone());
    this.mesh = d.view.addBonedMesh(d.triFor(this.size, this.dimensions), this.bones, d.lodFor?.(this.size, this.dimensions) ?? []);
    this.tint = ((this.mesh.material as THREE.ShaderMaterial).uniforms.uCrabSoft.value as THREE.Vector4);
    this.setTint(color, body.growth.soft);
    this.palU = (this.mesh.material as THREE.ShaderMaterial).uniforms.uCrabPal.value as THREE.Vector4[];
    this.setPal(pal);
    // 落ち着くまで数回動かす（脚を地面へ）
    for (let i = 0; i < 6; i++) this.step(1 / 30, { x: 0, y: 0 });
  }

  private readonly palU: THREE.Vector4[];
  setPal(pal: PalSpec | null) {
    for (let i = 0; i < 3; i++) {
      const c = pal ? pal.c[i] : 0xffffff;
      this.palU[i].set(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, pal ? pal.k : 0);
    }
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
    this.ctrl.update(dt, { move, run: false, jumpHeld: false, cameraYaw: 0, lead: true, support: this.rig.feet && this.rig.ikW > 0.5 ? this.rig.feet.support : null });
    this.ctrl.drainEvents();
    this.rig.update(dt, this.ctrl);
    const src = this.rig.bones;
    for (let i = 0; i < src.length; i++) if (this.miss & (1 << i)) this.bones[i].makeScale(0, 0, 0);
    else this.bones[i].copy(src[i]);
    this.mesh.matrix.copy(this.rig.root);
    this.mesh.matrixWorld.copy(this.rig.root);
  }

  /** 住みかへ戻す（水槽の外・管・埋まった・長く張り付いた） */
  rescue() {
    this.rescues++;
    this.ctrl.teleport(this.home[0], this.home[1]);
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

  /** dt = 固定の刻み。cam = カメラの位置（間引き）・player = 操作しているカニ */
  update(dt: number, cam: readonly number[], player: { x: number; z: number; speed: number }, foe: { x: number; z: number } | null, calm = false) {
    const c = this.ctrl;
    if (!Number.isFinite(c.x + c.y + c.z) || c.region !== 'tank' || c.y < -0.5 || this.d.world.contactSolid(c.x, c.y + c.radius, c.z) < -c.radius * 0.6) {
      this.rescue();
      return;
    }
    const R = NPC_TUNE.wander * Math.max(0.4, this.size) * this.wanderK;
    // 反応：外敵・速く近づくプレイヤーから離れる（繁殖相手 calm はプレイヤーからは離れない）
    const away = (fx: number, fz: number, dist: number) => {
      const dx = c.x - fx, dz = c.z - fz, l = Math.hypot(dx, dz) || 1;
      this.pick('shy', c.x + (dx / l) * dist, c.z + (dz / l) * dist, 2.5);
    };
    if (foe && this.mode !== 'shy' && Math.hypot(foe.x - c.x, foe.z - c.z) < NPC_TUNE.foeR) away(foe.x, foe.z, 1.2);
    else if (!calm && this.mode !== 'shy' && player.speed > 1.2 && Math.hypot(player.x - c.x, player.z - c.z) < NPC_TUNE.shyR) away(player.x, player.z, 0.6);
    this.t -= dt;
    const dh = Math.hypot(c.x - this.home[0], c.z - this.home[1]);
    if (this.mode !== 'home' && this.mode !== 'shy' && dh > R * 1.8) this.pick('home', this.home[0], this.home[1], 12);
    if (this.t <= 0) {
      // 次の行動：休息・待機・散歩を順に
      const r = Math.random();
      const sense = this.d.light;
      const light = sense?.(c.x, c.y+c.radius, c.z) ?? .3;
      const bright = brightResponse(light);
      if (this.mode === 'walk' || this.mode === 'shy' || this.mode === 'home') this.pick('idle', c.x, c.z, 1.5 + Math.random() * 2.5);
      else if (r < NPC_TUNE.rest * (.45 + 1.05*bright) && this.mode === 'idle') {
        this.pick('rest', c.x, c.z, (6 + Math.random() * 10) * (.65 + .7*bright));
      }
      else {
        const a = Math.random() * Math.PI * 2, rr = R * Math.sqrt(Math.random());
        let x = this.home[0] + Math.cos(a)*rr, z = this.home[1] + Math.sin(a)*rr;
        if (bright > .4 && sense) {
          let best = sense(x, c.y+c.radius, z);
          for (let i = 1; i <= 4; i++) {
            const q = a + i * 1.57, px = c.x+Math.cos(q)*rr, pz = c.z+Math.sin(q)*rr;
            if (!this.d.world.insideTank(px, pz, c.radius)) continue;
            const y = this.d.world.surfaceBelow(px, c.y+c.radius*2, pz);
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
    if (this.mode === 'rest' && c.grounded) {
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
        if (Math.hypot(c.x - this.lastX, c.z - this.lastZ) < 0.05) this.pick('idle', c.x, c.z, 1);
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
  x: number;
  z: number;
  radius: number;
}

export type LineageEvent = { kind: 'hatch'; rec: CrabRec } | { kind: 'eggs'; parent: CrabRec };

export class Lineage {
  readonly recs: CrabRec[] = [];
  /** 死んだ個体の記録（古い順） */
  readonly dead: DeadRec[] = [];
  activeId = '';
  private next = 1;
  readonly npcs = new Map<string, NpcCrab>();
  mate: NpcCrab | null = null;
  egg: EggState | null = null;
  private eggMesh: THREE.Mesh | null = null;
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

  rec(id: string): CrabRec | undefined {
    return this.recs.find((r) => r.id === id);
  }

  /** 生きている・死んだ個体の名前（親の表示） */
  nameOf(id: string): string | undefined {
    return this.rec(id)?.name ?? this.dead.find((r) => r.id === id)?.name;
  }

  get full(): boolean {
    return this.recs.length + (this.egg ? 1 : 0) >= Math.max(1, Math.round(BREED_TUNE.cap));
  }

  colorOf(abilities: Record<string, boolean> | undefined): { c: number; k: number } {
    return kindOf(abilities) === 'sandfix' ? { c: KIND_TUNE.sandColor, k: KIND_TUNE.sandTint } : { c: 0xffffff, k: 0 };
  }

  /** 最初の個体だけの状態（新しく始めた・版 6 までのデータ） */
  initFirst(breedFrom = 0) {
    this.recs.length = 0;
    this.dead.length = 0;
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

  /** 体色（PalSpec）：個体の記録から */
  palOf(rec: { colors?: readonly number[] } | undefined): PalSpec | null {
    return palOf(rec?.colors);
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
   * 引き継いでから呼ぶ（いつも操作している個体がいる）。info = 死んだときの大きさ・欠損・能力
   */
  kill(id: string, why: DeathWhy, at: number, info: Pick<DeadRec, 'size' | 'abilities' | 'attributes' | 'appearance' | 'development'> & { lost: readonly string[] }, testDeath = false): DeadRec | null {
    const r = this.rec(id);
    if (!r || r.id === this.activeId) return null;
    this.despawn(id);
    this.recs.splice(this.recs.indexOf(r), 1);
    const { body: _b, test, ...meta } = r;
    const d: DeadRec = { ...meta, died: at, why, size: info.size, lost: [...info.lost], abilities: { ...info.abilities },
      ...(info.attributes ? { attributes: { ...info.attributes } } : {}), ...(info.appearance ? { appearance: { ...info.appearance } } : {}),
      ...(info.development ? { development: readCrabDevelopment(info.development) } : {}),
      ...(test || testDeath || why === 'debug' ? { test: true } : {}) };
    this.dead.push(d);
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
    this.despawn(target.id);
    target.body = null;
    this.activeId = target.id;
    apply(target, tb);
    return true;
  }

  /** 新しい個体（全部の個体が死んだ後）：第 1 世代・初期の体・別の体色。操作していない個体として作る（呼ぶ側が succeed する） */
  addFounder(x: number, y: number, z: number, heading: number, at: number): CrabRec {
    const rec: CrabRec = {
      id: this.newId(), name: this.newName(), parent: null, gen: 1, born: at, life: newLifeRecord(), breedFrom: 0, breedCd: 0, test: false, colors: this.pickColors(),
      body: {
        x, y, z, heading, sand: 0, tool: 'dig', nutrition: { total: 0, byKind: {}, eaten: {} },
        growth: { molts: 0, soft: 0, abilities: {}, sheds: [] }, limbs: { lost: [], regenFrom: 0 },
      },
    };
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
    this.mate.home[0] = hx;
    this.mate.home[1] = hz;
  }

  /** NPC を作る（操作していない個体） */
  spawn(rec: CrabRec) {
    this.npcs.get(rec.id)?.dispose();
    if (!rec.body) return;
    const npc = new NpcCrab(this.d, rec.body, rec.id, this.colorOf(rec.body.growth.abilities), 1, this.palOf(rec));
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
    cur.body = capture();
    this.spawn(cur);
    this.despawn(target.id);
    target.body = null;
    this.activeId = target.id;
    apply(target, tb);
    return true;
  }

  /** 繁殖できない理由（できるなら null） */
  whyNotBreed(b: BreedInfo, force = false): string | null {
    const a = this.active, m = this.mate;
    if (!m) return '繁殖相手がいない';
    if (this.full) return `操作できるカニが上限（${Math.round(BREED_TUNE.cap)} 匹）です`;
    if (this.egg) return '相手が卵を抱えている';
    if (force) return null;
    if (b.juv > 0 || b.molts < BREED_TUNE.minMolts) return `脱皮 ${BREED_TUNE.minMolts} 回目から（いま ${b.juv > 0 ? '幼体' : `${b.molts} 回`}）`;
    if (b.molting || b.soft > 0) return '殻が硬くなってから';
    if (a.breedCd > 0) return `次の繁殖まで あと ${Math.ceil(a.breedCd)} 秒`;
    if (b.total - a.breedFrom < BREED_TUNE.nutrition) return `前の繁殖から 栄養 ${Math.floor(Math.max(0, b.total - a.breedFrom))} / ${BREED_TUNE.nutrition}`;
    return null;
  }

  /** 相手のそば（体の縁どうしが range 以内） */
  nearMate(b: BreedInfo): boolean {
    const m = this.mate;
    return !!m && Math.hypot(m.x - b.x, m.z - b.z) - m.radius - b.radius < BREED_TUNE.range;
  }

  /** 繁殖する（卵を相手が抱える）。abilities = 子の能力 */
  breed(b: BreedInfo, abilities: Record<string, boolean>, test = false) {
    const a = this.active;
    a.breedFrom = b.total;
    a.breedCd = BREED_TUNE.interval;
    this.egg = { t: BREED_TUNE.hatch, parent: a.id, abilities: { ...abilities }, test };
    this.stats.breeds++;
    this.events.push({ kind: 'eggs', parent: a });
  }

  /** 子ガニを生む（卵から。相手のそば） */
  hatch(): CrabRec | null {
    const e = this.egg, m = this.mate;
    this.egg = null;
    if (!e || !m) return null;
    const parent = this.rec(e.parent) ?? this.dead.find((r) => r.id === e.parent);
    const a = m.ctrl.heading + Math.PI * 0.7;
    const x = m.x + Math.sin(a) * (m.radius + 0.2), z = m.z + Math.cos(a) * (m.radius + 0.2);
    const rec: CrabRec = {
      id: this.newId(), name: this.newName(), parent: e.parent, gen: (parent?.gen ?? 1) + 1, born: this.d.time(), life: newLifeRecord(e.parent), breedFrom: 0, breedCd: 0, test: e.test,
      ...(parent?.colors ? { colors: [...parent.colors] as CrabColors } : {}),
      body: {
        x, y: this.d.world.contactSurfaceBelow(x, m.y + 0.5, z) + 0.02, z, heading: a, sand: 0, tool: 'dig',
        nutrition: { total: 0, byKind: {}, eaten: {} },
        growth: { molts: 0, soft: BREED_TUNE.childSoft, abilities: { ...e.abilities }, sheds: [], juv: Math.max(0, Math.round(JUV_TUNE.stages)) },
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

  /** 個体を消す（操作している個体は消さない） */
  remove(id: string): boolean {
    const r = this.rec(id);
    if (!r || r.id === this.activeId) return false;
    this.despawn(id);
    this.recs.splice(this.recs.indexOf(r), 1);
    return true;
  }

  drainEvents(): LineageEvent[] {
    return this.events.splice(0);
  }

  /** 毎フレーム（固定の刻み）：繁殖の間隔・卵・操作していない個体・繁殖相手 */
  update(dt: number, cam: readonly number[], player: { x: number; z: number; speed: number }) {
    if (dt <= 0) return;
    for (const r of this.recs) if (r.breedCd > 0) r.breedCd = Math.max(0, r.breedCd - dt);
    const foe = this.d.foe();
    for (const n of this.npcs.values()) n.update(dt, cam, player, foe);
    if (this.mate) this.mate.update(dt, cam, player, foe, true);
    if (this.egg) {
      this.egg.t -= dt;
      if (this.egg.t <= 0) this.hatch();
    }
    this.updateEggView();
  }

  private updateEggView() {
    const m = this.mate;
    if (!this.egg || !m) {
      if (this.eggMesh) {
        this.d.view.removeBonedMesh(this.eggMesh);
        this.eggMesh = null;
      }
      return;
    }
    if (!this.eggMesh) {
      this.eggTri ??= buildEggMesh();
      this.eggMesh = this.d.view.addBonedMesh(this.eggTri, this.eggBones);
    }
    // 腹の下（体の中心より少し後ろ・低く）。体の大きさに合わせる
    const s = m.size;
    this.eggMesh.matrix.copy(m.rig.root).multiply(new THREE.Matrix4().makeTranslation(0, -0.06 * s, -0.05 * s).scale(new THREE.Vector3(s, s, s)));
    this.eggMesh.matrixWorld.copy(this.eggMesh.matrix);
  }

  /** 操作していない個体を押しのける・プレイヤーを押し返す量（水平。体どうしが重ならない） */
  pushOut(x: number, z: number, r: number): [number, number] {
    let px = 0, pz = 0;
    const all = this.mate ? [...this.npcs.values(), this.mate] : [...this.npcs.values()];
    for (const n of all) {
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
    return {
      playerBody,
      save: {
        active: active.id,
        next: this.next,
        crabs: this.recs.filter((r) => !r.test).map((r) => {
          const { body, test: _t, ...fields } = r;
          const meta = { ...fields, life: structuredClone(fields.life) };
          return r === active ? meta : { ...meta, ...(body ? { body: { ...body, growth: { ...body.growth, sheds: [] } } } : {}) };
        }),
        mate: m ? { x: m.x, y: m.y, z: m.z, heading: m.ctrl.heading, egg: this.egg && !this.egg.test ? { t: this.egg.t, parent: this.egg.parent, abilities: { ...this.egg.abilities } } : null } : null,
        dead: this.dead.filter((r) => !r.test).map(({ test: _t, ...r }) => structuredClone(r)),
      },
    };
  }

  /** 読み込み（保存の検証を通った形）。操作している個体の体はいつもの仕組みが読む */
  restore(s: LineageSave) {
    for (const id of [...this.npcs.keys()]) this.despawn(id);
    this.recs.length = 0;
    this.dead.length = 0;
    for (const r of s.dead ?? []) this.dead.push({ ...r });
    for (const c of s.crabs) this.recs.push({ ...c, test: false, body: c.id === s.active ? null : c.body ?? null });
    // （操作していない個体なのに体の状態が無い個体は捨てる）
    for (let i = this.recs.length - 1; i >= 0; i--) if (this.recs[i].id !== s.active && !this.recs[i].body) this.recs.splice(i, 1);
    this.activeId = s.active;
    this.next = s.next;
    for (const r of this.recs) if (r.body) this.spawn(r);
    this.placeMate(s.mate ?? undefined);
    this.egg = s.mate?.egg ? { ...s.mate.egg, test: false } : null;
  }
}
