import { HERMIT_STATES, type HermitSave } from './AquaHermit';
import { TENAGA_STATES, type TenagaSave } from './AquaTenaga';
import { readCrabDevelopment } from './AquaCrabBody';
import { bodies, hostMode, workshopHome, type Body } from './coop/Link';
import { speciesOf, visitWorld } from './HabitatPlan';
import { readJournal as readFieldJournal, type Journal as FieldBook } from './AquaJournal';
import { readMoves } from './HabitatFerry';
import { cutting, isCutting, readGarden, type Garden, type WorldLife } from './HabitatLife';
import { readCrabRemnant } from './AquaCrabRemnant';
import { isRealSkin } from './AquaSawagani';
import { LEG_BUILD } from './AquaCrabBody';
import { readHeritage } from './AquaHeritage';
import { readChild, readGenes, readPattern } from './AquaGenetics';
import type { Materials, MoltChange } from './AquaMoltDevelopment';
// 水槽探検のセーブ（ゲームロジック側。Three.js に依存しない）。
// - 保存先：IndexedDB（データベース ppp-aquarium・ストア saves）。掘った空洞は Float64Array のまま構造化複製で入れる
//   （空洞 1 個 = 7 個の数、上限 6000 個でも 336 KB。JSON にしないので書き込みも読み込みも軽い。
//   倍精度のままにするのは、ゲーム中の空洞（JavaScript の数 = 倍精度）と同じ値に戻すため：単精度に丸めると
//   砂の膜の境目に近い格子点の符号が変わりうる＝保存前と三角形がずれる）。
//   IndexedDB が開けない・開くのに時間がかかりすぎた起動（古いブラウザのプライベートモード・まれに遅い端末の初回起動）は
//   localStorage（書き出し形式の文字列）、それも使えなければ保存しない（遊べるが、閉じると消える。画面に出す）。
//   localStorage へ保存した進捗は、次に IndexedDB が開けた起動で引き継ぐ（SaveStore.adoptFallback。両方に別の進捗があれば両方残す）。
// - 鍵：current（いまの進捗）・backup（1 つ前の正常なデータ）・corrupt-<時刻>（読めなかったデータの隔離。最大 3 個）・
//   alt-<時刻>（引き継ぎで current にしなかった方の正常な進捗。最大 3 個。メニューで書き出す・切り替える）。
//   書き込みは「current が正常と分かっているときだけ」current を backup へ写してから current を書く（1 つのトランザクション）。
//   読み込みで current が壊れていたら、current は消さずに隔離し、backup を試す。どちらも読めなければ初期状態で始める
//   （壊れたデータは隔離に残るので、自動保存が上書きしても失われない）。
// - 形式：format = 'ppp-aquarium-save'、version（古い版は migrate で順に新しい版へ直して読む）。読み込みは migrate → validate の順で、validate を通った
//   データだけをゲームへ渡す。未知の場所・仲間の id は捨てる（警告）。形が合わない・数が有限でない・範囲外は全体を拒否する。
// - 書き出し・読み込み（ファイル）：JSON。Float64Array は base64（リトルエンディアン）の文字列にする。
// - 拡張：水槽ごとの tanks[id]（dig：掘った空洞と盛った砂を編集の順に 1 つの並びで持つ。food：食べられた生き物（版 3）。植物・繁殖個体は同じ所へ足す）、
//   プレイヤーの栄養（player.nutrition。版 3）、仲間の traits（遺伝的特徴）、
//   progress.flags（イベントの進み具合）。足すときは version を上げて migrate に変換を書く。

import type { GrowthSave } from './AquaGrowth';
import type { CrabBody, DeathWhy, EggSave, LineageSave } from './AquaLineage';
import { readFriends } from './Friendship';
import type { CorpseSave } from './AquaDeath';
import { LIMB_IDS, type LimbSave } from './AquaLimbs';
import { readMachines } from './MachineSave';
import type { AirSave, EquipSave } from './AquaEquip';
import type { CrayRemainSave, CraySave } from './AquaCrayRemains';
import { CRAY_REMAINS_MAX } from './AquaCrayfish';
import { FROG_STATES, type FrogSave } from './AquaFrog';
import { NEWT_STATES, type NewtSave } from './AquaNewt';
import { BOTTOM_STATES, type BottomSave } from './AquaBottomFish';
import { CRAY_BONE_COUNT } from './crayfishModel';
import { FOOD_KINDS, type FoodKind } from './AquaEat';
import { CLAW_WORK, COMBAT_EVENTS, LIGHT_BANDS, MAX_MOLT_CHANGES, MAX_VISITS, newLifeRecord, TRAVEL_MODES, WATER_BANDS, type CrabLifeRecord, type LifePeriod } from './AquaLifeRecord';

export const SAVE_FORMAT = 'ppp-aquarium-save';
/**
 * 版 3（2026-11-28）：栄養（player.nutrition）と、食べられた生き物（tanks[id].food）を足した。
 * 版 4（2026-11-28）：積み木の検証エリアの物の位置・向き（tanks[id].props）を足した
 * 版 5（2026-12-02）：脱皮・成長（player.growth：段階・ソフトシェルの柔らかさ・能力・抜け殻）を足した
 * 版 6（2026-12-03）：部位欠損（player.limbs：失っている歩脚・ハサミと、前の脱皮の時の栄養）と、抜け殻の欠損（growth.sheds[].miss）を足した
 * 版 7（2026-12-03）：繁殖・複数の個体（lineage：個体の一覧・操作している個体の id・親子・世代・繁殖の記録・操作していない個体の体の状態・
 *   繁殖相手と卵）と、幼体の段階（growth.juv）を足した。player はいつも「操作している個体」の体の状態（形は版 6 と同じ）
 * 版 8（2026-12-03）：死亡（lineage.dead：死んだ個体の記録・lineage.corpses：遺体・lineage.sandBack：まだ地形へ返していない死んだ個体の砂）と、
 *   個体の体色（lineage.crabs[].colors）を足した。
 *   版 7 のデータは全員生きている・元の色・遺体なしとして読む
 * 版 9（2026-12-03）：水槽の設備と生活用品（equip：電源タップの口ごとのスイッチの入 / 切・台の中のエサの袋の位置・傾き・開封・残りの粒・
 *   床に出ている粒の餌の位置・滝の侵食で削ってまだ地形へ返していない砂）を足した。
 *   版 8 のデータは equip = null（ポンプ・照明は入・袋は閉じて元の所・粒なし）として読む
 * 版 10（2026-12-04）：盛った砂の性質（tanks[id].dig.prims の種類 2 = 固めた砂：砂の固化の能力で盛った・崩れない。1 = 通常の砂：崩れる。AquaSand）。
 *   版 9 までの盛った砂（種類 1）は通常の砂として読む（形はそのまま。下を掘ると支えを失った砂山は落ちる）
 */
// 版 11：フィールドの可動物を props に追加。wet は吸水率で、積み木・旧データでは省略。
// 版 12：ザリガニの欠損・脱皮・死亡・再出現と、残った部位・殻・遺体を tanks[id].crayfish に追加。
// 版 14：自然配置の底魚の位置・向き・行動を引き継ぐ。
// 版 15：水槽 ID ごとの地形・底床・生き物と、別水槽の可動物のローカル座標。
// 版 16：生存・死亡個体に、個体 ID ごとの生活記録を追加する。
// 版 17：脱皮間の作業・材料・成長の前後、抜け殻と遺体の個別形状と姿勢を保存する。
// 版 18：遺伝（個体の genes・pattern、産卵時に確定した子の遺伝情報を持つ卵 lineage.eggs）。版 17 の mate.egg は遺伝情報なしの卵として読む。
// 版19：水槽ごとの栽培と設備、個体種、世界の所有者と持ち帰り。
export const SAVE_VERSION = 20;
/** 編集 1 個の数の並び（a.xyz, b.xyz, r, 種類 0 = 掘った / 1 = 盛った通常の砂 / 2 = 盛った固めた砂）。版 1 は種類なしの 7 個（PRIM_STRIDE_V1） */
export const PRIM_STRIDE = 8;
export const PRIM_STRIDE_V1 = 7;

export type BuddyMode = 'free' | 'follow';
export type SaveCameraMode = 'adventure' | 'observe' | 'diorama';
export type SaveTool = 'dig' | 'fill';

export interface DigSave {
  /**
   * 掘った空洞と盛った砂（PRIM_STRIDE 個ずつ）。編集した順（順序が地形の合成の順序：後の編集が勝つ。
   * 先に掘った穴へ盛った砂・盛った砂を掘った穴が、読み込み直しても同じ形になる）
   */
  prims: Float64Array;
}

/** 食べられたエビ・小魚（AquaLife の番号。left = 残り、gone = 食べ終えて消えた。位置 = 食べかけが横たわっている所） */
export interface CritterSave {
  kind: 'fish' | 'shrimp';
  i: number;
  left: number;
  gone: boolean;
  goneT?: number;
  x: number;
  y: number;
  z: number;
}

/** 水槽の食べ物の状態（版 3。ゴカイの食べかけは buddies[] の traits の eat・left） */
export interface FoodSave {
  critters: CritterSave[];
}

/** 動かせる物（版 4：積み木の検証エリアの箱）の位置と向き（四元数 x, y, z, w） */
export interface PropSave {
  id: string;
  x: number;
  y: number;
  z: number;
  q: [number, number, number, number];
  wet?: number;
  fracture?: { root: string; signature: string; cuts: CutSave[]; v: [number, number, number]; w: [number, number, number]; awake: boolean };
}

export interface CutSave {
  n: [number, number, number];
  d: number;
  rough: number;
  seed: number;
  sign: 1 | -1;
}

/** 水槽 1 つ分の状態（将来：植物 plants・生き物 creatures を足す） */
export interface ResidentSave {
  kind: CritterSave['kind'];
  slot: number;
  x: number; y: number; z: number;
  heading: number;
}

export interface TankSave {
  garden?: Garden;
  residents?: ResidentSave[];
  /** この水槽の通常砂のうち、まだ堆積していない体積。 */
  sandOwed?: number;
  dig: DigSave;
  food: FoodSave;
  /** 版 4 から */
  props: PropSave[];
  crayfish: CraySave | null;
  bottomFish: BottomSave[];
  newts: NewtSave[];
  frogs: FrogSave[];
  /** テナガエビ（2026-12-16。省略可：無い保存はそのまま読む。版は変えない） */
  tenaga?: TenagaSave[];
  /** ヤドカリ（2026-12-16。省略可）。背負っている殻の大きさを含む */
  hermit?: HermitSave[];
}

/** 栄養（版 3。経験値に相当する蓄積型：合計・種類ごとに得た量・食べ終えた数。時間では減らない） */
export interface NutritionSave {
  total: number;
  byKind: Record<string, number>;
  eaten: Record<string, number>;
}

export interface Resident {
  body: Body;
  sand?: number;
  x: number; y: number; z: number; heading: number;
  molts: number; juv: number; soft: number;
  nutrition: NutritionSave;
}

export interface PlayerSave {
  tank: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  camera: SaveCameraMode;
  /** 手持ちの砂（体積。0〜SaveContext.sandCap）と、いまの道具（版 2 から） */
  sand: number;
  guestSand?: number;
  residents?: Resident[];
  tool: SaveTool;
  /** 栄養（版 3 から） */
  nutrition: NutritionSave;
  /** 脱皮・成長（版 5 から。版 4 までのデータは migrate で初期状態） */
  growth: GrowthSave;
  /** 部位欠損（版 6 から。版 5 までのデータは migrate で全部そろった状態） */
  limbs: LimbSave;
}

export interface BuddySave {
  id: string;
  species: string;
  /** 引っこ抜いて仲間になった */
  found: boolean;
  mode: BuddyMode;
  tank: string;
  x: number;
  y: number;
  z: number;
  /** 自由生活の住みか（x, z） */
  home: [number, number];
  /** 個体の特徴（将来の繁殖・レア個体。いまは空） */
  traits: Record<string, number | string>;
}

export interface SaveData {
  format: typeof SAVE_FORMAT;
  version: number;
  worldLife?: WorldLife;
  /** 最初に作った時刻・最後に保存した時刻（ms） */
  created: number;
  savedAt: number;
  /** 遊んだ時間（秒） */
  playTime: number;
  /**
   * 保存の世代（書くたびに 1 増える）と、更新の識別子（書くたびに新しい値）。複数のタブの競合の判定に使う
   * （SaveStore が書くときに付ける。この 2 つが無い古いデータは rev 0・識別子は内容から作る）
   */
  rev: number;
  saveId: string;
  player: PlayerSave;
  progress: {
    /** 訪れた場所の id */
    visited: string[];
    journal?: FieldBook;
    /** イベントの進み具合（調べた等） */
    flags: Record<string, boolean>;
  };
  tanks: Record<string, TankSave>;
  buddies: BuddySave[];
  /** 繁殖・複数の個体（版 7 から） */
  lineage: LineageSave;
  /** 水槽の設備と生活用品（版 9 から。null = 初期状態） */
  equip: EquipSave | null;
}

/** 検証に使うゲーム側の情報（知っている id・範囲） */
export interface SaveContext {
  spotIds: ReadonlySet<string>;
  buddyIds: ReadonlySet<string>;
  tankIds: ReadonlySet<string>;
  tankBoxes?: ReadonlyMap<string, SaveContext['tankBox']>;
  /** 編集（空洞・盛った砂）の上限・半径の上限・手持ちの砂の上限・水槽の範囲（x, y, z の min / max。少し余白を含む） */
  maxPrims: number;
  maxR: number;
  sandCap: number;
  tankBox: { min: [number, number, number]; max: [number, number, number] };
  /** プレイヤーが居てよい範囲（部屋全体） */
  worldBox: { min: [number, number, number]; max: [number, number, number] };
}

export type ValidateResult = { ok: true; data: SaveData; warnings: string[] } | { ok: false; error: string };

// ---------------- 検証 ----------------

class SaveError extends Error {}

function fail(msg: string): never {
  throw new SaveError(msg);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown, what: string, min = -Infinity, max = Infinity): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${what} が数ではありません`);
  if (v < min || v > max) fail(`${what} が範囲外です（${v}）`);
  return v;
}

function str(v: unknown, what: string, maxLen = 64): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > maxLen) fail(`${what} が文字列ではありません`);
  return v;
}

function inBox(x: number, y: number, z: number, b: { min: number[]; max: number[] }): boolean {
  return x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2];
}

/** 空洞の並び：Float64Array（IndexedDB）か数の配列（古い形・手で作ったファイル）を受け付け、Float64Array にする */
function readPrims(v: unknown, ctx: SaveContext): Float64Array {
  let src: ArrayLike<number>;
  if (v instanceof Float64Array || v instanceof Float32Array) src = v;
  else if (Array.isArray(v)) src = v as number[];
  else fail('掘った穴のデータの形が違います');
  if (src.length % PRIM_STRIDE !== 0) fail('掘った穴のデータの長さが合いません');
  const n = src.length / PRIM_STRIDE;
  if (n > ctx.maxPrims) fail(`掘った穴が多すぎます（${n} > ${ctx.maxPrims}）`);
  const out = new Float64Array(src.length);
  const B = ctx.tankBox;
  for (let i = 0; i < n; i++) {
    const o = i * PRIM_STRIDE;
    for (let k = 0; k < PRIM_STRIDE; k++) {
      const x = src[o + k];
      if (typeof x !== 'number' || !Number.isFinite(x)) fail(`掘った穴 ${i} に数でない値があります`);
      out[o + k] = x;
    }
    if (!inBox(out[o], out[o + 1], out[o + 2], B) || !inBox(out[o + 3], out[o + 4], out[o + 5], B)) fail(`掘った穴 ${i} が水槽の外にあります`);
    const r = out[o + 6];
    if (!(r > 0.01 && r <= ctx.maxR + 1e-4)) fail(`掘った穴 ${i} の太さが範囲外です（${r}）`);
    if (out[o + 7] !== 0 && out[o + 7] !== 1 && out[o + 7] !== 2) fail(`掘った穴 ${i} の種類が違います（${out[o + 7]}）`);
  }
  return out;
}

/** 版 1 の空洞の並び（7 個ずつ）を版 2（8 個ずつ・種類 0 = 掘った）へ。形が違えば null（検証で拒否される） */
function primsV1toV2(v: unknown): Float64Array | null {
  let src: ArrayLike<unknown>;
  if (v instanceof Float64Array || v instanceof Float32Array || Array.isArray(v)) src = v as ArrayLike<unknown>;
  else return null;
  if (src.length % PRIM_STRIDE_V1 !== 0) return null;
  const n = src.length / PRIM_STRIDE_V1;
  const out = new Float64Array(n * PRIM_STRIDE);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < PRIM_STRIDE_V1; k++) {
      const x = src[i * PRIM_STRIDE_V1 + k];
      out[i * PRIM_STRIDE + k] = typeof x === 'number' ? x : NaN;
    }
    out[i * PRIM_STRIDE + 7] = 0;
  }
  return out;
}

/**
 * 旧い版のデータを今の版へ変換する（元のデータは書き換えず、変換した写しを返す）。
 * - 版 1 → 2：空洞の並びに種類（0 = 掘った）を足して 8 個ずつにする。プレイヤーに手持ちの砂 0・道具「掘る」を足す。
 *   掘った穴・仲間・訪れた場所・進み具合はそのまま。版 1 には盛った砂が無いので、合成の順序は掘った順のまま（同じ形）
 * - 版 2 → 3：プレイヤーに栄養 0（何も食べていない）、水槽ごとに食べられた生き物の空の一覧を足す。ほかはそのまま
 * 形が違う所は直さずに残す（validateSave が拒否する）
 */
export function migrate(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  let d: Record<string, unknown> = raw;
  if (d.version === 1) {
    const tanks: Record<string, unknown> = {};
    if (isObj(d.tanks)) {
      for (const [id, t] of Object.entries(d.tanks)) {
        tanks[id] = isObj(t) && isObj(t.dig) ? { ...t, dig: { ...t.dig, prims: primsV1toV2(t.dig.prims) } } : t;
      }
    }
    d = { ...d, version: 2, tanks: isObj(d.tanks) ? tanks : d.tanks, player: isObj(d.player) ? { ...d.player, sand: 0, tool: 'dig' } : d.player };
  }
  if (d.version === 2) {
    const tanks: Record<string, unknown> = {};
    if (isObj(d.tanks)) for (const [id, t] of Object.entries(d.tanks)) tanks[id] = isObj(t) ? { ...t, food: { critters: [] } } : t;
    d = { ...d, version: 3, tanks: isObj(d.tanks) ? tanks : d.tanks, player: isObj(d.player) ? { ...d.player, nutrition: { total: 0, byKind: {}, eaten: {} } } : d.player };
  }
  if (d.version === 3) {
    // 版 3 → 4：水槽ごとに動かせる物の空の一覧（積み木は置いた所から始まる）
    const tanks: Record<string, unknown> = {};
    if (isObj(d.tanks)) for (const [id, t] of Object.entries(d.tanks)) tanks[id] = isObj(t) ? { ...t, props: [] } : t;
    d = { ...d, version: 4, tanks: isObj(d.tanks) ? tanks : d.tanks };
  }
  if (d.version === 4) {
    // 版 4 → 5：脱皮・成長の初期状態（脱皮していない・硬い殻・能力なし・抜け殻なし）。地形・砂・栄養はそのまま
    d = { ...d, version: 5, player: isObj(d.player) ? { ...d.player, growth: { molts: 0, soft: 0, abilities: {}, sheds: [] } } : d.player };
  }
  if (d.version === 5) {
    // 版 5 → 6：部位はすべてそろっている。再生の脱皮の基準は、いまの栄養の合計（すぐには再生の脱皮をしない）
    const P = d.player;
    const total = isObj(P) && isObj(P.nutrition) && typeof P.nutrition.total === 'number' ? P.nutrition.total : 0;
    d = { ...d, version: 6, player: isObj(P) ? { ...P, limbs: { lost: [], regenFrom: total } } : P };
  }
  if (d.version === 6) {
    // 版 6 → 7：いまのプレイヤーを最初の個体（c1・第 1 世代）にする。繁殖の基準の栄養は 0（条件を満たしていればすぐ繁殖できる）。
    // 繁殖相手は住みかから・卵は無し
    d = { ...d, version: 7, lineage: { active: 'c1', next: 2, crabs: [{ id: 'c1', name: 'はじまりのカニ', parent: null, gen: 1, born: 0, breedFrom: 0, breedCd: 0 }], mate: null } };
  }
  if (d.version === 7) {
    // 版 7 → 8：死んだ個体・遺体は無い（全員生きている）。体色は元の色
    d = { ...d, version: 8 };
  }
  if (d.version === 8) {
    // 版 8 → 9：設備は初期状態（ポンプ・照明は入・袋は閉じて元の所）
    d = { ...d, version: 9, equip: null };
  }
  if (d.version === 9) {
    // 版 9 → 10：盛った砂（種類 1）は通常の砂のまま（固めた砂の印 2 は版 10 から）
    d = { ...d, version: 10 };
  }
  if (d.version === 10) d = { ...d, version: 11 };
  if (d.version === 11) {
    const tanks: Record<string, unknown> = {};
    if (isObj(d.tanks)) for (const [id, t] of Object.entries(d.tanks)) tanks[id] = isObj(t) ? { ...t, crayfish: null } : t;
    d = { ...d, version: 12, tanks: isObj(d.tanks) ? tanks : d.tanks };
  }
  if (d.version === 12) d = { ...d, version: 13 };
  if (d.version === 13) d = { ...d, version: 14 };
  if (d.version === 14) d = { ...d, version: 15 };
  if (d.version === 15) d = { ...d, version: 16 };
  if (d.version === 16) d = { ...d, version: 17 };
  if (d.version === 17) d = { ...d, version: 18 };
  if (d.version === 18) d = { ...d, version: 19 };
  if (d.version === 19) d = { ...d, version: 20 };
  return d;
}

function readAmphibians<S extends string, T extends object>(v: unknown, ctx: SaveContext, states: Record<S,string>,
  extra: (s: Record<string,unknown>) => T) {
  const rows: (Omit<NewtSave,'state'> & {state:S} & T)[] = [];
  if (!Array.isArray(v)) return rows;
  for (const s of v) {
    if (!isObj(s) || typeof s.id !== 'string' || s.id.length > 100 ||
        typeof s.state !== 'string' || !Object.hasOwn(states,s.state)) continue;
    const values = [s.x,s.y,s.z,s.heading,s.pitch,s.phase,s.timer,s.air,s.tx,s.tz,s.satiated];
    if (!values.every(n => typeof n === 'number' && Number.isFinite(n))) continue;
    const [x,y,z,heading,pitch,phase,timer,air,tx,tz,satiated] = values as number[];
    if (!inBox(x,y,z,ctx.tankBox) || Math.abs(tx)>100 || Math.abs(tz)>100) continue;
    rows.push({id:s.id, state:s.state as S,x,y,z,heading,pitch,phase,tx,tz,
      ...extra(s),
      timer: Math.min(60,timer), air: Math.min(150,air), satiated: Math.min(60,Math.max(0,satiated))});
  }
  return rows;
}

function readHermits(v: unknown, ctx: SaveContext): HermitSave[] {
  const rows: HermitSave[] = [];
  if (!Array.isArray(v)) return rows;
  for (const s of v) {
    if (!isObj(s) || typeof s.id !== 'string' || s.id.length > 100 || typeof s.state !== 'string' || !Object.hasOwn(HERMIT_STATES, s.state)) continue;
    const values = [s.x, s.y, s.z, s.heading, s.timer, s.shell];
    if (!values.every(n => typeof n === 'number' && Number.isFinite(n))) continue;
    const [x, y, z, heading, timer, shell] = values as number[];
    if (!inBox(x, y, z, ctx.tankBox)) continue;
    rows.push({ id: s.id, state: s.state as HermitSave['state'], x, y, z, heading, timer: Math.min(60, timer), shell: Math.max(0, Math.min(50, shell)) });
  }
  return rows;
}

function frogFlight(s: Record<string,unknown>) {
  const speed=(v:unknown,min:number,max:number)=>typeof v==='number' && Number.isFinite(v) ? Math.max(min,Math.min(max,v)) : 0;
  return { vy:speed(s.vy,-20,12), forward:speed(s.forward,0,10) };
}

function readBottomFish(v: unknown, ctx: SaveContext): BottomSave[] {
  const rows: BottomSave[] = [];
  if (!Array.isArray(v)) return rows;
  for (const f of v) {
    if (!isObj(f) || typeof f.id !== 'string' || f.id.length > 100 ||
        (f.kind !== 'loach' && f.kind !== 'catfish') || typeof f.state !== 'string' ||
        !Object.prototype.hasOwnProperty.call(BOTTOM_STATES, f.state) || (f.kind === 'catfish' && f.state === 'burrow')) continue;
    const numbers = [f.x, f.y, f.z, f.heading, f.timer, f.phase, f.tx, f.tz];
    if (!numbers.every(a => typeof a === 'number' && Number.isFinite(a))) continue;
    const [x, y, z, heading, timer, phase, tx, tz] = numbers as number[];
    if (!inBox(x, y, z, ctx.tankBox) || Math.abs(tx) > 100 || Math.abs(tz) > 100) continue;
    rows.push({ id: f.id, kind: f.kind, state: f.state as BottomSave['state'], x, y, z, heading,
      timer: Math.max(0, Math.min(60, timer)), phase, tx, tz });
  }
  return rows;
}

/** 設備の検証（版 9。形が違う所は初期状態へ戻す：設備の状態で読み込みを失敗させない） */
function readEquip(v: unknown, ctx: SaveContext, warnings: string[]): EquipSave | null {
  if (v === null || v === undefined) return null;
  const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  if (!isObj(v) || !Array.isArray(v.sw) || !isObj(v.bag)) {
    warnings.push('設備の状態の形が違うので初期状態にしました');
    return null;
  }
  const sw = v.sw.slice(0, 16).map((b) => b === true);
  const B = v.bag;
  const W = ctx.worldBox;
  const bagOk = fin(B.x) && fin(B.z) && fin(B.phi) && fin(B.left) && B.x >= W.min[0] && B.x <= W.max[0] && B.z >= W.min[2] && B.z <= W.max[2];
  const pellets: [number, number, number][] = [];
  if (Array.isArray(v.pellets)) for (const q of v.pellets.slice(0, 64)) {
    if (Array.isArray(q) && q.length === 3 && q.every(fin) && inBox(q[0], q[1], q[2], W)) pellets.push([q[0], q[1], q[2]]);
  }
  const fallSand = fin(v.fallSand) ? Math.min(Math.max(0, v.fallSand), ctx.sandCap) : 0;
  // （2026-12-04：時間をかけて流れる砂の、まだ地形に入っていない量。無い = 0。版は 10 のまま）
  const flowSand = fin(v.flowSand) ? Math.max(-ctx.sandCap, Math.min(v.flowSand, ctx.sandCap)) : 0;
  if (!bagOk) warnings.push('エサの袋の状態が違うので元の所へ戻しました');
  // エアレーション（2026-12-04。版は 10 のまま）：ダイヤルの位置・エアストーンの位置と向き。無い = 初期状態（古い保存）
  let air: AirSave | null = null;
  if (v.air !== undefined) {
    const A = v.air, S = isObj(A) && isObj(A.stone) ? A.stone : null;
    const p = S && Array.isArray(S.p) && S.p.length === 3 && S.p.every(fin) ? (S.p as number[]) : null;
    const q = S && Array.isArray(S.q) && S.q.length === 4 && S.q.every(fin) && Math.hypot(...(S.q as number[])) > 0.5 ? (S.q as number[]) : null;
    if (isObj(A) && fin(A.dial) && p && q && inBox(p[0], p[1], p[2], ctx.tankBox)) {
      air = { dial: Math.min(1, Math.max(0, A.dial)), stone: { p: [p[0], p[1], p[2]], q: [q[0], q[1], q[2], q[3]] } };
    } else warnings.push('エアレーションの状態が違うので初期状態にしました');
  }
  const flex = isObj(v.flex) ? Object.fromEntries(Object.entries(v.flex).slice(0,128).filter(([id,p]) =>
    /^(equip|flex):[a-zA-Z0-9_-]+(~[0-9]+)?$/.test(id) && Array.isArray(p) && p.length<=1536 &&
    p.length%3===0 && p.every(x=>typeof x==='number' && Number.isFinite(x) && Math.abs(x)<1000)
  )) as Record<string,number[]> : undefined;
  const openings=isObj(v.openings)?Object.fromEntries(Object.entries(v.openings).filter(([id,k])=>
    /^prop:trial-[a-zA-Z0-9_-]+(~[0-9]+)?$/.test(id)&&fin(k)&&k>=0&&k<=1)) as Record<string,number>:undefined;
  const used=new Set<number>();
  const plugs=Array.isArray(v.plugs)&&v.plugs.length===3&&v.plugs.every(p=>{
    if(!isObj(p)||!fin(p.slot)||!Number.isInteger(p.slot)||p.slot< -1||p.slot>3||used.has(p.slot)||
      !Array.isArray(p.offset)||p.offset.length!==3||!p.offset.every(fin)||Math.hypot(...p.offset)>6.06)return false;
    if(p.slot>=0)used.add(p.slot);
    return true;
  })?v.plugs as EquipSave['plugs']:undefined;
  const rooms = isObj(v.rooms) ? Object.fromEntries(
    Object.entries(v.rooms).slice(0, 32).filter(([id, value]) => value === true && /^[a-z][a-z0-9-]{0,23}$/.test(id))
  ) as NonNullable<EquipSave['rooms']> : undefined;
  const lights = isObj(v.lights) ? Object.fromEntries(
    Object.entries(v.lights).filter(([id, value]) => typeof value === 'boolean' && /^equip:[a-zA-Z0-9_-]+(~[0-9]+)?$/.test(id))
  ) as NonNullable<EquipSave['lights']> : undefined;
  return {
    sw,openings,plugs,machines:readMachines(v.machines),
    ...(lights ? { lights } : {}),
    ...(flex ? { flex } : {}),
    bag: bagOk ? { x: B.x as number, z: B.z as number, phi: Math.min(Math.max(B.phi as number, 0), Math.PI / 2), open: B.open === true, left: Math.max(0, Math.min(1000, Math.round(B.left as number))) } : { x: NaN, z: NaN, phi: 0, open: false, left: -1 },
    pellets,
    fallSand,
    ...(flowSand !== 0 ? { flowSand } : {}),
    ...(air ? { air } : {}),
    ...(rooms ? { rooms } : {}),
  };
}

/** 操作していない個体の体の状態の検証（位置は ctx.tankBox の中・砂・栄養・成長・欠損は player と同じ検証） */
function readBody(v: unknown, ctx: SaveContext): CrabBody {
  if (!isObj(v)) fail('個体の体の状態の形が違います');
  const x = num(v.x, 'crab.x'), y = num(v.y, 'crab.y'), z = num(v.z, 'crab.z');
  if (!inBox(x, y, z, ctx.worldBox)) fail('個体の位置が範囲外です');
  return {
    x, y, z, heading: num(v.heading, 'crab.heading', -100, 100),
    sand: Math.min(num(v.sand, 'crab.sand', 0, ctx.sandCap * 4), ctx.sandCap), tool: v.tool === 'fill' ? 'fill' : 'dig',
    nutrition: readNutrition(v.nutrition), growth: { ...readGrowth(v.growth, ctx), sheds: [] }, limbs: readLimbs(v.limbs),
  };
}

/** 体色（甲羅・ハサミ・歩脚。0..0xffffff の整数 3 つ。それ以外は元の色） */
function readColors(v: unknown): { colors?: [number, number, number] } {
  if (!Array.isArray(v) || v.length !== 3 || !v.every((c) => typeof c === 'number' && Number.isInteger(c) && c >= 0 && c <= 0xffffff)) return {};
  return { colors: [v[0], v[1], v[2]] };
}

const DEATH_WHYS: DeathWhy[] = ['eaten', 'debug', 'unknown'];

/** 版 18：個体の遺伝の記録と甲羅の模様（無い・形が違えば無し） */
function readHeredity(c: Record<string, unknown>): { genes?: NonNullable<ReturnType<typeof readGenes>>; pattern?: NonNullable<ReturnType<typeof readPattern>> } {
  const genes = readGenes(c.genes), pattern = readPattern(c.pattern);
  return { ...(genes ? { genes } : {}), ...(pattern ? { pattern } : {}) };
}

function lifeNumber(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1e12, Math.max(0, v)) : 0;
}

function lifeTotals<K extends string>(v: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const totals: Partial<Record<K, number>> = {};
  if (isObj(v)) for (const key of keys) {
    const value = lifeNumber(v[key]);
    if (value > 0) totals[key] = value;
  }
  return totals;
}

function lifeIds(v: unknown, limit: number, length: number): string[] {
  return Array.isArray(v) ? [...new Set(v.slice(0, limit).filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= length))] : [];
}

function readLifePeriod(v: Record<string, unknown>): LifePeriod {
  const food: LifePeriod['food'] = {};
  const parts: LifePeriod['parts'] = {};
  if (isObj(v.food)) for (const kind of FOOD_KINDS) {
    const f = v.food[kind];
    if (isObj(f)) food[kind] = { amount: lifeNumber(f.amount), nutrition: lifeNumber(f.nutrition), finished: Math.floor(lifeNumber(f.finished)) };
  }
  if (isObj(v.parts)) for (const kind of ['injured', 'lost', 'autotomy', 'regenerated', 'enemyLost'] as const) {
    const totals = lifeTotals(v.parts[kind], LIMB_IDS);
    if (Object.keys(totals).length) parts[kind] = totals;
  }
  const claw: LifePeriod['claw'] = {};
  if (isObj(v.claw)) for (const side of ['L', 'R'] as const) {
    const work = v.claw[side];
    if (isObj(work)) claw[side] = { ...lifeTotals(work, CLAW_WORK), food: lifeTotals(work.food, FOOD_KINDS) };
  }
  const bands = [...LIGHT_BANDS, ...WATER_BANDS];
  return {
    support: lifeTotals(v.support, LEG_BUILD), claw, dietMax: lifeTotals(v.dietMax, FOOD_KINDS), localWork: lifeTotals(v.localWork, bands), localFood: lifeTotals(v.localFood, bands),
    chewWork: lifeNumber(v.chewWork), underwaterFish: lifeNumber(v.underwaterFish), narrow: lifeNumber(v.narrow),
    ascent: lifeNumber(v.ascent), againstCurrent: lifeNumber(v.againstCurrent), resistance: lifeNumber(v.resistance),
    seconds: lifeNumber(v.seconds), food, light: lifeTotals(v.light, LIGHT_BANDS), water: lifeTotals(v.water, WATER_BANDS),
    distance: lifeTotals(v.distance, TRAVEL_MODES), dug: lifeNumber(v.dug), filled: lifeNumber(v.filled),
    carried: Math.floor(lifeNumber(v.carried)), carryDistance: lifeNumber(v.carryDistance), maxCarryKg: lifeNumber(v.maxCarryKg),
    rooms: lifeIds(v.rooms, MAX_VISITS, 96), tanks: lifeIds(v.tanks, MAX_VISITS, 96), spots: lifeIds(v.spots, MAX_VISITS, 96),
    combat: lifeTotals(v.combat, COMBAT_EVENTS), parts,
  };
}

function readMoltChanges(value: unknown, count: number): MoltChange[] {
  if (!Array.isArray(value)) return [];
  const changes: MoltChange[] = [];
  const snapshot = (v: unknown): MoltChange['before'] | undefined => {
    if (!isObj(v) || lifeNumber(v.size) <= 0) return;
    const effective: Record<string, number> = Object.create(null);
    if (isObj(v.effective)) for (const [key, value] of Object.entries(v.effective).slice(0, 64)) {
      if (/^[a-zA-Z]{1,24}$/.test(key) && typeof value === 'number' && Number.isFinite(value)) effective[key] = Math.min(1e4, Math.max(0, value));
    }
    return { size: Math.min(8, lifeNumber(v.size)), dimensions: readCrabDevelopment(v).dimensions, effective,
      lost: lifeIds(v.lost, LIMB_IDS.length, 16).filter(id => LIMB_IDS.some(limb => limb === id)) };
  };
  for (const v of value.slice(-MAX_MOLT_CHANGES)) {
    if (!isObj(v) || typeof v.number !== 'number' || !Number.isInteger(v.number) || v.number < 1 || v.number > count) continue;
    const before = snapshot(v.before), after = snapshot(v.after);
    if (before && after) changes.push({ number: v.number, before, after,
      reasons: lifeIds(v.reasons, 2, 100), regenerated: lifeIds(v.regenerated, LIMB_IDS.length, 16) });
  }
  return changes;
}

function readLife(v: unknown, crab: { id: string; parent: string | null; born: number }, at: number, nutrition?: NutritionSave, growth?: GrowthSave): CrabLifeRecord {
  if (isObj(v) && isObj(v.lifetime) && isObj(v.sinceMolt)) {
    return {
      parentIds: Array.isArray(v.parentIds) ? lifeIds(v.parentIds, 2, 16).filter(id => id !== crab.id) : newLifeRecord(crab.parent).parentIds,
      molts: Math.floor(lifeNumber(v.molts)), lifetime: readLifePeriod(v.lifetime), sinceMolt: readLifePeriod(v.sinceMolt),
      ...(Array.isArray(v.materials) && v.materials.length === 4 ? { materials: v.materials.map(lifeNumber) as Materials } : {}),
      ...(isObj(v.diet) && FOOD_KINDS.includes(v.diet.kind as FoodKind) ? { diet: { kind: v.diet.kind as FoodKind, amount: lifeNumber(v.diet.amount) } } : {}),
      growthChanges: readMoltChanges(v.growthChanges, lifeNumber(v.molts)),
      ...(isObj(v.legacy) ? { legacy: {
        ...(typeof v.legacy.seconds === 'number' ? { seconds: lifeNumber(v.legacy.seconds) } : {}),
        ...(typeof v.legacy.nutrition === 'number' ? { nutrition: lifeNumber(v.legacy.nutrition) } : {}),
      } } : {}),
    };
  }
  const record = newLifeRecord(crab.parent);
  record.molts = growth?.molts ?? 0;
  record.legacy = {};
  // 旧版では孵化時刻を0で保存していたため、初代以外の0は誕生時刻が分からない。
  if ((crab.id === 'c1' || crab.born > 0) && at >= crab.born) record.legacy.seconds = at - crab.born;
  if (nutrition) {
    record.legacy.nutrition = nutrition.total;
    for (const kind of FOOD_KINDS) {
      const points = nutrition.byKind[kind] ?? 0, finished = nutrition.eaten[kind] ?? 0;
      if (points || finished) record.lifetime.food[kind] = { amount: 0, nutrition: points, finished };
    }
  }
  return record;
}

/** 死んだ個体を世代をまたいで保持する。重複IDと不正な項目は除く。 */
function readDead(v: unknown): NonNullable<LineageSave['dead']> {
  if (!Array.isArray(v)) return [];
  const out: NonNullable<LineageSave['dead']> = [];
  const seen = new Set<string>();
  for (const c of v) {
    if (!isObj(c) || typeof c.id !== 'string' || !c.id || c.id.length > 16 || seen.has(c.id) || c.why === 'debug') continue;
    seen.add(c.id);
    const n = (x: unknown, lo: number, hi: number, def: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def);
    const abilities: Record<string, boolean> = {};
    if (isObj(c.abilities)) for (const [k, b] of Object.entries(c.abilities).slice(0, 16)) if (typeof b === 'boolean' && k.length <= 32) abilities[k] = b;
    const meta = { id: c.id, parent: typeof c.parent === 'string' ? c.parent.slice(0, 16) : null, born: n(c.born, 0, 1e9, 0) };
    const died = n(c.died, 0, 1e9, 0);
    const attributes: Record<string, number> = {};
    if (isObj(c.attributes)) for (const key of ['speed', 'grip', 'dig', 'step', 'sandCap', 'soft', 'squeeze', 'climb', 'pull', 'canClimb', 'armL', 'armR', 'gripL', 'gripR', 'clawSpeedL', 'clawSpeedR', 'shellHardness', 'bulk', 'legStrength', 'swim', 'chewRate', 'biteSize']) {
      const value = c.attributes[key];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) attributes[key] = lifeNumber(value);
    }
    const a = c.appearance;
    const appearance = isObj(a) && (a.model === 'legacy' || a.model === 'lowPoly' || isRealSkin(a.model)) && lifeNumber(a.carapaceMm) > 0
      ? { model: a.model, carapaceMm: lifeNumber(a.carapaceMm) } as const : undefined;
    out.push({
      ...meta, species:speciesOf(c.species), name: typeof c.name === 'string' ? c.name.slice(0, 24) : c.id,
      gen: Math.round(n(c.gen, 1, 1000, 1)), breedFrom: n(c.breedFrom, 0, 1e9, 0), breedCd: 0,
      died, life: readLife(c.life, meta, died), why: DEATH_WHYS.includes(c.why as DeathWhy) ? (c.why as DeathWhy) : 'unknown', size: n(c.size, 0.1, 10, 1),
      ...(isObj(c.attributes) ? { attributes } : {}),
      ...(c.development !== undefined ? { development: readCrabDevelopment(c.development) } : {}),
      ...(appearance ? { appearance } : {}),
      lost: Array.isArray(c.lost) ? c.lost.filter((x): x is string => typeof x === 'string' && x.length <= 8).slice(0, 10) : [], abilities, ...readColors(c.colors),
      ...readHeredity(c),
    });
  }
  return out;
}

/** 遺体（10 個まで。位置は水槽の中・向きは有限で長さ 0 でない。形の違う遺体は捨てる） */
function readCorpses(v: unknown, ctx: SaveContext): CorpseSave[] {
  if (!Array.isArray(v)) return [];
  const out: CorpseSave[] = [];
  for (const c of v.slice(0, 10)) {
    if (!isObj(c) || !Array.isArray(c.q) || c.q.length !== 4) continue;
    const f = [c.x, c.y, c.z, c.s, c.miss, c.eaten, c.age, ...c.q];
    if (!f.every((x) => typeof x === 'number' && Number.isFinite(x))) continue;
    const q = c.q as number[], ql = Math.hypot(q[0], q[1], q[2], q[3]);
    if (ql < 1e-3 || !inBox(c.x as number, c.y as number, c.z as number, ctx.worldBox)) continue;
    out.push({
      id: typeof c.id === 'string' ? c.id.slice(0, 16) : '', name: typeof c.name === 'string' ? c.name.slice(0, 24) : '',
      x: c.x as number, y: c.y as number, z: c.z as number, q: [q[0] / ql, q[1] / ql, q[2] / ql, q[3] / ql],
      s: Math.min(24, Math.max(0.1, c.s as number)), miss: Math.max(0, Math.round(c.miss as number)) & 0x1ffffff,
      eaten: Math.min(1, Math.max(0, c.eaten as number)), age: Math.min(1e7, Math.max(0, c.age as number)), remnant: readCrabRemnant(c.remnant), ...readColors(c.colors),
    });
  }
  return out;
}

/** 繁殖・複数の個体の検証（id は 16 文字まで・重複は拒否・20 匹まで。操作している個体が一覧に無ければ拒否） */
function readLineage(v: unknown, ctx: SaveContext, playTime: number, nutrition: NutritionSave, growth: GrowthSave): LineageSave {
  if (!isObj(v) || !Array.isArray(v.crabs)) fail('個体の一覧の形が違います');
  if (v.crabs.length < 1 || v.crabs.length > 20) fail('個体の数が範囲外です');
  const active = str(v.active, 'lineage.active');
  const crabs: LineageSave['crabs'] = [];
  for (const c of v.crabs) {
    if (!isObj(c)) fail('個体の形が違います');
    const id = str(c.id, 'crab.id');
    if (id.length > 16) fail('個体の id が長すぎます');
    if (crabs.some((q) => q.id === id)) fail(`個体 ${id} が重複しています`);
    const name = typeof c.name === 'string' ? c.name.slice(0, 24) : id;
    const parent = c.parent === null || c.parent === undefined ? null : str(c.parent, 'crab.parent');
    const gen = num(c.gen, 'crab.gen', 1, 1000);
    const born = num(c.born ?? 0, 'crab.born', 0, 1e9);
    const body = id !== active ? readBody(c.body, ctx) : undefined;
    crabs.push({
      id, name, parent, species:speciesOf(c.species), gen: Math.round(gen), born, breedFrom: num(c.breedFrom ?? 0, 'crab.breedFrom', 0, 1e9), breedCd: num(c.breedCd ?? 0, 'crab.breedCd', 0, 1e6),
      life: readLife(c.life, { id, parent, born }, playTime, id === active ? nutrition : body?.nutrition, id === active ? growth : body?.growth),
      ...readColors(c.colors),
      ...readHeredity(c),
      ...(body && c.resting === true ? {resting:true} : {}),
      ...(body ? { body } : {}),
    });
  }
  if (!crabs.some((c) => c.id === active)) fail('操作している個体が一覧にありません');
  let mate: LineageSave['mate'] = null;
  if (isObj(v.mate)) {
    const M = v.mate;
    const x = num(M.x, 'mate.x'), y = num(M.y, 'mate.y'), z = num(M.z, 'mate.z');
    let egg: NonNullable<LineageSave['mate']>['egg'] = null;
    if (isObj(M.egg)) {
      const abilities: Record<string, boolean> = {};
      if (isObj(M.egg.abilities)) for (const [k, b] of Object.entries(M.egg.abilities).slice(0, 16)) if (typeof b === 'boolean' && k.length <= 32) abilities[k] = b;
      egg = { t: num(M.egg.t, 'egg.t', -10, 1e6), parent: str(M.egg.parent, 'egg.parent'), abilities };
    }
    if (inBox(x, y, z, ctx.worldBox)) mate = { x, y, z, heading: num(M.heading, 'mate.heading', -100, 100), egg };
  }
  // 版 18：卵（抱えている個体ごとに 1 つ。抱えている個体が居なければ捨てる）
  const eggs: EggSave[] = [];
  if (Array.isArray(v.eggs)) for (const e of v.eggs.slice(0, 20)) {
    if (!isObj(e) || typeof e.carrier !== 'string' || typeof e.parent !== 'string' || typeof e.id !== 'string') continue;
    const carrier = e.carrier.slice(0, 16);
    if (eggs.some((x) => x.carrier === carrier) || (carrier !== 'mate' && !crabs.some((c) => c.id === carrier))) continue;
    const abilities: Record<string, boolean> = {};
    if (isObj(e.abilities)) for (const [k, b] of Object.entries(e.abilities).slice(0, 16)) if (typeof b === 'boolean' && k.length <= 32) abilities[k] = b;
    const parents = Array.isArray(e.parents) ? e.parents.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 16).slice(0, 2) : [];
    const child = readChild(e.child, readColors);
    const pos = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
    const [x, y, z, h] = [pos(e.x), pos(e.y), pos(e.z), pos(e.h)];
    eggs.push({ id: e.id.slice(0, 32), t: num(e.t, 'egg.t', -10, 1e6), carrier, parent: e.parent.slice(0, 16), parents: parents.length ? parents : [e.parent.slice(0, 16)], abilities,
      ...(child ? { child } : {}), ...(x !== undefined && y !== undefined && z !== undefined && inBox(x, y, z, ctx.worldBox) ? { x, y, z, ...(h !== undefined ? { h } : {}) } : {}) });
  }
  // （生きている個体と同じ id の死亡の記録は捨てる：死んだ個体が戻る・重複しない）
  const dead = readDead(v.dead).filter((r) => !crabs.some((c) => c.id === r.id));
  // （死んだ個体の砂で、まだ地形へ返していない分。形が違えば無し）
  const B = v.sandBack;
  const sandBack = isObj(B) && [B.v, B.x, B.z].every((x) => typeof x === 'number' && Number.isFinite(x)) && (B.v as number) > 0 && inBox(B.x as number, (ctx.tankBox.min[1] + ctx.tankBox.max[1]) / 2, B.z as number, ctx.tankBox)
    ? { v: Math.min(1e3, B.v as number), x: B.x as number, z: B.z as number } : null;
  const friends = readFriends(v.friends, crabs, ctx.spotIds);
  const mateSand = typeof v.mateSand === 'number' && Number.isFinite(v.mateSand) && v.mateSand > 0 && v.mateSand <= ctx.sandCap * 4 ? v.mateSand : 0;
  const heritage = readHeritage(v.heritage, new Set([...crabs,...dead].map(c=>c.id)));
  return { active, heritage, next: Math.max(1, Math.round(num(v.next, 'lineage.next', 1, 1e6))), crabs, mate, dead, corpses: readCorpses(v.corpses, ctx), sandBack, eggs,
    ...(friends.length ? { friends } : {}), ...(mateSand ? { mateSand } : {}) };
}

/** 動かせる物の一覧の検証（id は文字列 64 文字まで・重複は拒否・位置は水槽の中・向きは有限で長さ 0 でない。600 個まで） */
function readFracture(v: unknown): NonNullable<PropSave['fracture']> {
  if (!isObj(v) || !Array.isArray(v.cuts) || v.cuts.length > 12 || typeof v.awake !== 'boolean') fail('破片の状態の形が違います');
  const vector = (value: unknown, key: string, max: number): [number, number, number] => {
    if (!Array.isArray(value) || value.length !== 3) fail(`破片の ${key} の形が違います`);
    return [num(value[0], key, -max, max), num(value[1], key, -max, max), num(value[2], key, -max, max)];
  };
  const cuts = v.cuts.map((c: unknown): CutSave => {
    if (!isObj(c) || (c.sign !== 1 && c.sign !== -1)) fail('破断面の形が違います');
    const n = vector(c.n, '切断方向', 1.001);
    if (Math.abs(Math.hypot(...n) - 1) > 0.01) fail('破断面の向きが正しくありません');
    return { n, d: num(c.d, '切断位置', -100, 100), rough: num(c.rough, '凹凸', 0, 0.04), seed: num(c.seed, '破断面の種', 0, 10000), sign: c.sign };
  });
  return { root: str(v.root, '破片の元の物'), signature: str(v.signature, '元の形', 128), cuts, v: vector(v.v, '速度', 100), w: vector(v.w, '角速度', 100), awake: v.awake };
}

function readProps(v: unknown, id: string, ctx: SaveContext): PropSave[] {
  if (!Array.isArray(v)) fail(`水槽 ${id} の物の一覧の形が違います`);
  if (v.length > 600) fail(`水槽 ${id} の物が多すぎます`);
  const out: PropSave[] = [];
  for (const p of v) {
    if (!isObj(p)) fail(`水槽 ${id} の物の形が違います`);
    const pid = str(p.id, 'prop.id');
    if (out.some((q) => q.id === pid)) fail(`物 ${pid} が重複しています`);
    const x = num(p.x, 'prop.x'), y = num(p.y, 'prop.y'), z = num(p.z, 'prop.z');
    const fracture = p.fracture === undefined ? undefined : readFracture(p.fracture);
    if (!inBox(x, y, z, ctx.tankBoxes?.has(id) ? ctx.tankBox : ctx.worldBox)) fail(`物 ${pid} の位置が保存範囲の外です`);
    if (!Array.isArray(p.q) || p.q.length !== 4) fail(`物 ${pid} の向きの形が違います`);
    const q = p.q.map((c, i) => num(c, `prop.q[${i}]`, -2, 2)) as [number, number, number, number];
    if (Math.hypot(...q) < 0.5) fail(`物 ${pid} の向きが正しくありません`);
    const prop: PropSave = { id: pid, x, y, z, q };
    if (p.wet !== undefined) prop.wet = num(p.wet, 'prop.wet', 0, 1);
    if (fracture) prop.fracture = fracture;
    out.push(prop);
  }
  return out;
}

/** 栄養の検証（数でない・負は拒否。種類の名前は 32 文字まで・項目は 16 個まで） */
// A roster entry is optional. A damaged entry must not reset the host's entire world.
function readCrabVisitors(value: unknown, ctx: SaveContext) {
  const result: Resident[] = [];
  if (!Array.isArray(value)) return result;
  for (const v of value.slice(0, Object.keys(bodies).length)) {
    if (!isObj(v) || typeof v.body !== 'string' || !Object.hasOwn(bodies, v.body) ||
        result.some(r => r.body === v.body)) continue;
    try {
      const x = num(v.x, 'visitor.x'), y = num(v.y, 'visitor.y'), z = num(v.z, 'visitor.z');
      if (!inBox(x, y, z, ctx.worldBox)) continue;
      result.push({ body: v.body as Body, x, y, z,
        sand: v.sand === undefined ? undefined : num(v.sand, 'visitor.sand', 0, ctx.sandCap * 4), heading: num(v.heading, 'visitor.heading'),
        molts: Math.floor(num(v.molts, 'visitor.molts', 0, 5)), juv: Math.floor(num(v.juv, 'visitor.juv', 0, 3)),
        soft: num(v.soft, 'visitor.soft', 0, 1), nutrition: readNutrition(v.nutrition) });
    } catch { /* Retain all other residents. */ }
  }
  return result;
}

function readNutrition(v: unknown): NutritionSave {
  if (!isObj(v)) fail('栄養の情報がありません');
  const total = num(v.total, 'player.nutrition.total', 0, 1e9);
  const rec = (r: unknown, what: string): Record<string, number> => {
    const out: Record<string, number> = {};
    if (r === undefined) return out;
    if (!isObj(r)) fail(`${what} の形が違います`);
    for (const [k, x] of Object.entries(r).slice(0, 16)) if (k.length <= 32) out[k] = num(x, `${what}.${k}`, 0, 1e9);
    return out;
  };
  return { total, byKind: rec(v.byKind, 'player.nutrition.byKind'), eaten: rec(v.eaten, 'player.nutrition.eaten') };
}

/** 脱皮・成長の検証（段階は整数 0〜10・柔らかさ 0..1・能力は真偽値・抜け殻は 20 個まで、位置は ctx.worldBox の外なら捨てる） */
function readGrowth(v: unknown, ctx: SaveContext): GrowthSave {
  if (!isObj(v)) fail('成長の情報がありません');
  const molts = num(v.molts, 'player.growth.molts', 0, 10);
  if (!Number.isInteger(molts)) fail('player.growth.molts が整数ではありません');
  const soft = num(v.soft, 'player.growth.soft', 0, 1);
  const abilities: Record<string, boolean> = {};
  if (isObj(v.abilities)) for (const [k, x] of Object.entries(v.abilities).slice(0, 16)) if (typeof x === 'boolean' && k.length <= 32) abilities[k] = x;
  if (!Array.isArray(v.sheds)) fail('抜け殻の一覧の形が違います');
  const sheds: GrowthSave['sheds'] = [];
  for (const sh of v.sheds.slice(0, 20)) {
    if (!isObj(sh)) fail('抜け殻の形が違います');
    const x = num(sh.x, 'shed.x'), y = num(sh.y, 'shed.y'), z = num(sh.z, 'shed.z');
    if (!inBox(x, y, z, ctx.worldBox)) continue;
    if (!Array.isArray(sh.q) || sh.q.length !== 4) fail('抜け殻の向きの形が違います');
    const q = sh.q.map((c, i) => num(c, `shed.q[${i}]`, -2, 2)) as [number, number, number, number];
    if (Math.hypot(...q) < 0.5) fail('抜け殻の向きが正しくありません');
    const miss = sh.miss === undefined ? 0 : num(sh.miss, 'shed.miss', 0, 2 ** 25);
    sheds.push({ x, y, z, q, s: num(sh.s, 'shed.s', 0.1, 24), pose: readCrabRemnant(sh.pose),
      open: typeof sh.open === 'number' && Number.isFinite(sh.open) ? Math.max(0, Math.min(1.2, sh.open)) : undefined,
      ...(miss ? { miss: Math.floor(miss) } : {}) });
  }
  const juv = v.juv === undefined ? 0 : num(v.juv, 'player.growth.juv', 0, 10);
  const adultSize = typeof v.adultSize === 'number' && Number.isFinite(v.adultSize) ? Math.max(.1, Math.min(8, v.adultSize)) : undefined;
  return { molts, soft, abilities, sheds, adultSize, ...(v.development !== undefined ? { development: readCrabDevelopment(v.development) } : {}), ...(juv >= 1 ? { juv: Math.round(juv) } : {}) };
}

/** 部位欠損の検証（知らない部位の名前は捨てる・重複はまとめる。基準の栄養は 0 以上） */
function readLimbs(v: unknown): LimbSave {
  if (!isObj(v) || !Array.isArray(v.lost)) fail('部位欠損の情報の形が違います');
  const ids = LIMB_IDS as readonly string[];
  const lost = [...new Set(v.lost.filter((x): x is string => typeof x === 'string' && ids.includes(x)))];
  return { lost, regenFrom: num(v.regenFrom, 'player.limbs.regenFrom', 0, 1e9) };
}

function readCray(v: unknown, ctx: SaveContext): CraySave | null {
  if (v === null) return null;
  if (!isObj(v) || !Array.isArray(v.remains) || v.remains.length > CRAY_REMAINS_MAX) fail('ザリガニの保存データの形が違います');
  const vector = (raw: unknown, n: number, what: string, max: number): number[] => {
    if (!Array.isArray(raw) || raw.length !== n) fail(`${what} の長さが違います`);
    return Array.from(raw, (x) => num(x, what, -max, max));
  };
  const at = (raw: unknown): CraySave['at'] => {
    const p = vector(raw, 3, 'ザリガニの位置', 1000) as CraySave['at'];
    if (!inBox(...p, ctx.worldBox)) fail('ザリガニの位置がフィールドの外です');
    return p;
  };
  const limb = (id: unknown): id is CraySave['lost'][number] => typeof id === 'string' && (LIMB_IDS as readonly string[]).includes(id);
  const remains = v.remains.map((r): CrayRemainSave => {
    if (!isObj(r) || !isObj(r.shape) || !isObj(r.shape.colors)) fail('ザリガニの残骸の形が違います');
    const { part, shape } = r, c = r.shape.colors;
    if (part !== 'body' && part !== 'shell' && !limb(part)) fail('ザリガニの部位が違います');
    if (!Array.isArray(r.bones) || r.bones.length !== CRAY_BONE_COUNT) fail('ザリガニの姿勢の形が違います');
    const q = vector(r.q, 4, 'ザリガニの残骸の向き', 2) as CrayRemainSave['q'];
    if (Math.abs(Math.hypot(...q) - 1) > 0.1) fail('ザリガニの残骸の向きが正しくありません');
    return {
      part,
      shape: {
        s: num(shape.s, 'ザリガニの大きさ', 0.5, 2), claw: num(shape.claw, 'ハサミ', 0.6, 1.6),
        tail: num(shape.tail, '腹部', 0.6, 1.5), leg: num(shape.leg, '歩脚', 0.6, 1.5), ant: num(shape.ant, '触角', 0.3, 1.6),
        colors: { body: num(c.body, '体の色', 0, 0xffffff), claw: num(c.claw, 'ハサミの色', 0, 0xffffff), dark: num(c.dark, '暗部の色', 0, 0xffffff), belly: num(c.belly, '腹の色', 0, 0xffffff) },
      },
      keep: Math.floor(num(r.keep, 'ザリガニの残った部位', 1, (1 << CRAY_BONE_COUNT) - 1)),
      bones: Array.from(r.bones, (b) => vector(b, 16, 'ザリガニの部位の姿勢', 10)),
      off: vector(r.off, 3, 'ザリガニの残骸の中心', 5) as CrayRemainSave['off'],
      at: at(r.at), q, left: num(r.left, 'ザリガニの食べ残し', 0, 1), age: num(r.age, 'ザリガニの残骸の経過', 0),
    };
  });
  if (!Array.isArray(v.lost) || v.lost.some((id) => !limb(id))) fail('ザリガニの欠損部位が違います');
  return {
    at: at(v.at), heading: num(v.heading, 'ザリガニの向き'), lost: [...new Set(v.lost.filter(limb))],
    regenT: num(v.regenT, 'ザリガニの脱皮待ち', 0, 3600), moltT: num(v.moltT, 'ザリガニの脱皮中', 0, 60),
    deadT: v.deadT === null ? null : num(v.deadT, 'ザリガニの再出現待ち', 0, 3600), remains,
  };
}

/** 食べられた生き物の一覧の検証（番号は整数 0〜9999・残り 0..1・位置は水槽の中。同じ個体の重複は拒否） */
function readFood(v: unknown, id: string, ctx: SaveContext): FoodSave {
  if (!isObj(v) || !Array.isArray(v.critters)) fail(`水槽 ${id} の食べ物の情報の形が違います`);
  const critters: CritterSave[] = [];
  for (const c of v.critters) {
    if (!isObj(c)) fail(`水槽 ${id} の食べられた生き物の形が違います`);
    const kind = c.kind === 'fish' || c.kind === 'shrimp' ? c.kind : fail(`水槽 ${id} の食べられた生き物の種類が違います`);
    const i = num(c.i, 'critter.i', 0, 9999);
    if (!Number.isInteger(i)) fail('critter.i が整数ではありません');
    if (critters.some((q) => q.kind === kind && q.i === i)) fail(`食べられた生き物 ${kind}${i} が重複しています`);
    const left = num(c.left, 'critter.left', 0, 1);
    if (typeof c.gone !== 'boolean') fail('critter.gone の形が違います');
    const x = num(c.x, 'critter.x'), y = num(c.y, 'critter.y'), z = num(c.z, 'critter.z');
    if (!inBox(x, y, z, ctx.tankBox)) fail(`食べられた生き物 ${kind}${i} の位置が水槽の外です`);
    const goneT = c.goneT === undefined ? 0 : num(c.goneT, 'critter.goneT', 0);
    critters.push({ kind, i, left, gone: c.gone, goneT, x, y, z });
  }
  return { critters };
}

function readResidents(value: unknown, ctx: SaveContext): ResidentSave[] {
  if (!Array.isArray(value) || value.length > 128) fail('水槽の生き物の一覧が違います');
  const result: ResidentSave[] = [];
  for (const r of value) {
    if (!isObj(r) || (r.kind !== 'fish' && r.kind !== 'shrimp')) fail('水槽の生き物の種類が違います');
    const slot = num(r.slot, '水槽の生き物の番号', 0, 9999);
    if (!Number.isInteger(slot) || result.some(p => p.kind === r.kind && p.slot === slot)) fail('水槽の生き物の番号が重複しています');
    const x = num(r.x, 'resident.x'), y = num(r.y, 'resident.y'), z = num(r.z, 'resident.z');
    if (!inBox(x, y, z, ctx.tankBox)) fail('生き物の位置が水槽の外です');
    result.push({ kind: r.kind, slot, x, y, z, heading: num(r.heading, 'resident.heading', -100, 100) });
  }
  return result;
}

/** 保存データを検証して、ゲームへ渡せる形にする（知らない id は捨てて警告にする。形が違えば拒否） */
export function validateSave(input: unknown, ctx: SaveContext): ValidateResult {
  const warnings: string[] = [];
  try {
    const raw = migrate(input);
    if (!isObj(raw)) fail('保存データではありません');
    if (raw.format !== SAVE_FORMAT) fail('別のゲームの保存データです');
    const version = num(raw.version, 'version', 1, 1e6);
    if (version > SAVE_VERSION) fail(`新しい版（${version}）の保存データです。ページを更新してください`);
    if (version !== SAVE_VERSION) fail(`対応していない版（${version}）です`);
    const created = num(raw.created, 'created', 0);
    const savedAt = num(raw.savedAt, 'savedAt', 0);
    const playTime = num(raw.playTime, 'playTime', 0, 1e9);
    const rev = raw.rev === undefined ? 0 : num(raw.rev, 'rev', 0, 1e12);
    const saveId = raw.saveId === undefined ? '' : typeof raw.saveId === 'string' && raw.saveId.length <= 64 ? raw.saveId : fail('saveId の形が違います');

    const P = raw.player;
    if (!isObj(P)) fail('プレイヤーの情報がありません');
    const tank = str(P.tank, 'player.tank');
    if (!ctx.tankIds.has(tank)) fail(`知らない水槽です（${tank}）`);
    const px = num(P.x, 'player.x'), py = num(P.y, 'player.y'), pz = num(P.z, 'player.z');
    if (!inBox(px, py, pz, ctx.worldBox)) fail('プレイヤーの位置が範囲外です');
    const heading = num(P.heading, 'player.heading', -100, 100);
    const camera: SaveCameraMode = P.camera === 'observe' || P.camera === 'diorama' ? P.camera : 'adventure';
    // 手持ちの砂：上限（sandCap。体格別の所持上限とは別の、破損した値を検出するための十分大きい値）を少し超える程度は丸める。負・数でないものは拒否
    const sand = Math.min(num(P.sand, 'player.sand', 0, ctx.sandCap * 4), ctx.sandCap);
    const tool: SaveTool = P.tool === 'fill' ? 'fill' : 'dig';
    const nutrition = readNutrition(P.nutrition);
    const growth = readGrowth(P.growth, ctx);
    const limbs = readLimbs(P.limbs);

    const G = raw.progress;
    if (!isObj(G)) fail('進捗の情報がありません');
    if (!Array.isArray(G.visited)) fail('訪れた場所の一覧がありません');
    const visited: string[] = [];
    for (const id of G.visited) {
      if (typeof id !== 'string') fail('訪れた場所の id が文字列ではありません');
      if (ctx.spotIds.has(id)) {
        if (!visited.includes(id)) visited.push(id);
      } else warnings.push(`知らない場所 ${id} を捨てました`);
    }
    const flags: Record<string, boolean> = {};
    if (G.flags !== undefined) {
      if (!isObj(G.flags)) fail('flags の形が違います');
      for (const [k, v] of Object.entries(G.flags)) if (typeof v === 'boolean' && k.length <= 64) flags[k] = v;
    }

    const T = raw.tanks;
    if (!isObj(T)) fail('水槽の情報がありません');
    const tanks: Record<string, TankSave> = {};
    for (const [id, t] of Object.entries(T)) {
      if (!ctx.tankIds.has(id)) {
        warnings.push(`知らない水槽 ${id} を捨てました`);
        continue;
      }
      if (!isObj(t) || !isObj(t.dig)) fail(`水槽 ${id} の情報の形が違います`);
      const tankBox = ctx.tankBoxes?.get(id);
      const local = tankBox ? { ...ctx, tankBox } : ctx;
      tanks[id] = {
        garden: readGarden(t.garden,local.tankBox.min,local.tankBox.max),
        dig: { prims: readPrims(t.dig.prims, local) }, food: readFood(t.food, id, local),
        props: readProps(t.props, id, local), crayfish: readCray(t.crayfish, local),
        bottomFish: readBottomFish(t.bottomFish, local), newts: readAmphibians(t.newts, local, NEWT_STATES, () => ({})),
        frogs: readAmphibians(t.frogs, local, FROG_STATES, frogFlight),
        ...(t.tenaga === undefined ? {} : { tenaga: readAmphibians(t.tenaga, local, TENAGA_STATES, () => ({})) }),
        ...(t.hermit === undefined ? {} : { hermit: readHermits(t.hermit, local) }),
        ...(t.sandOwed === undefined ? {} : { sandOwed: num(t.sandOwed, 'sandOwed') }),
        ...(t.residents === undefined ? {} : { residents: readResidents(t.residents, local) }),
      };
    }

    const buddies: BuddySave[] = [];
    if (!Array.isArray(raw.buddies)) fail('仲間の一覧がありません');
    for (const b of raw.buddies) {
      if (!isObj(b)) fail('仲間の情報の形が違います');
      const id = str(b.id, 'buddy.id');
      if (!ctx.buddyIds.has(id)) {
        warnings.push(`知らない仲間 ${id} を捨てました`);
        continue;
      }
      if (buddies.some((q) => q.id === id)) fail(`仲間 ${id} が重複しています`);
      const btank = str(b.tank, 'buddy.tank');
      if (!ctx.tankIds.has(btank)) fail(`仲間 ${id} の水槽が違います`);
      const bx = num(b.x, 'buddy.x'), by = num(b.y, 'buddy.y'), bz = num(b.z, 'buddy.z');
      if (!inBox(bx, by, bz, ctx.tankBox)) fail(`仲間 ${id} の位置が水槽の外です`);
      if (!Array.isArray(b.home) || b.home.length !== 2) fail(`仲間 ${id} の住みかの形が違います`);
      const home: [number, number] = [num(b.home[0], 'buddy.home.x', ctx.tankBox.min[0], ctx.tankBox.max[0]), num(b.home[1], 'buddy.home.z', ctx.tankBox.min[2], ctx.tankBox.max[2])];
      if (typeof b.found !== 'boolean') fail(`仲間 ${id} の発見の状態が違います`);
      const traits: Record<string, number | string> = {};
      if (isObj(b.traits)) for (const [k, v] of Object.entries(b.traits)) if ((typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 64)) traits[k] = v;
      buddies.push({ id, species: str(b.species, 'buddy.species'), found: b.found, mode: b.mode === 'follow' ? 'follow' : 'free', tank: btank, x: bx, y: by, z: bz, home, traits });
    }

    const lineage = readLineage(raw.lineage, ctx, playTime, nutrition, growth);
    const equip = readEquip(raw.equip, ctx, warnings);
    const journal=readFieldJournal(G.journal,new Set([...lineage.crabs,...lineage.dead??[]].map(r=>r.id)));
    const worldLife=readWorldLife(raw.worldLife,ctx,lineage.heritage?.owner);
    if (worldLife && (worldLife.layout==='habitats')!==visitWorld) fail('この記録は別の配置用です。タイトルから同じ世界を開いてください');
    return { ok: true, warnings, data: { worldLife, format: SAVE_FORMAT, version, created, savedAt, playTime, rev, saveId, player: { tank, x: px, y: py, z: pz, heading, camera, sand, ...(P.residents ? { residents: readCrabVisitors(P.residents, ctx) } : {}), ...(P.guestSand === undefined ? {} : { guestSand: num(P.guestSand, 'player.guestSand', 0, ctx.sandCap * 4 * Object.keys(bodies).length) }), tool, nutrition, growth, limbs }, progress: { visited, flags, journal }, tanks, buddies, lineage, equip } };
  } catch (e) {
    if (e instanceof SaveError) return { ok: false, error: e.message };
    return { ok: false, error: `読み込めませんでした（${(e as Error).message}）` };
  }
}

// ---------------- 書き出し・読み込み（ファイル） ----------------

function f64ToBase64(a: Float64Array): string {
  // リトルエンディアンで固定（DataView で書く）
  const buf = new ArrayBuffer(a.length * 8);
  const dv = new DataView(buf);
  for (let i = 0; i < a.length; i++) dv.setFloat64(i * 8, a[i], true);
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function base64ToF64(s: string): Float64Array {
  const bin = atob(s);
  if (bin.length % 8 !== 0) fail('掘った穴のデータが壊れています');
  const dv = new DataView(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) dv.setUint8(i, bin.charCodeAt(i));
  const out = new Float64Array(bin.length / 8);
  for (let i = 0; i < out.length; i++) out[i] = dv.getFloat64(i * 8, true);
  return out;
}

/** 保存データ → 書き出すファイルの文字列（JSON。空洞は base64） */
export function encodeSaveFile(d: SaveData): string {
  const tanks: Record<string, unknown> = {};
  for (const [id, t] of Object.entries(d.tanks)) tanks[id] = { ...t, dig: { prims: { f64: f64ToBase64(t.dig.prims) } } };
  return JSON.stringify({ ...d, tanks });
}

/** ファイルの文字列 → 検証前のデータ（base64 を Float64Array に戻す。形が違うところは validateSave が拒否する） */
export function decodeSaveFile(text: string): unknown {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(raw) || !isObj(raw.tanks)) return raw;
  const tanks: Record<string, unknown> = {};
  for (const [id, t] of Object.entries(raw.tanks)) {
    if (isObj(t) && isObj(t.dig) && isObj(t.dig.prims) && typeof t.dig.prims.f64 === 'string') {
      try {
        tanks[id] = { ...t, dig: { ...t.dig, prims: base64ToF64(t.dig.prims.f64) } };
      } catch {
        tanks[id] = { ...t, dig: { prims: null } };
      }
    } else tanks[id] = t;
  }
  return { ...raw, tanks };
}

// ---------------- 保存先 ----------------
//
// 複数のタブ（ウィンドウ）で同時に開いたとき：保存するたびに新しい saveId（更新の識別子）と rev（世代）を付け、
// タブは「最後に読んだ / 書いた current の識別子（knownToken）」を覚えておく。書くときは 1 つのトランザクションの中で
// current を読み、識別子が knownToken と同じときだけ書く（比べて書く = compare-and-swap）。違えば別のタブが先に
// 進めたので、書かずに競合（conflict）を返す。IndexedDB の readwrite のトランザクションは、同じストアに触れるものどうし
// 順番に実行される（他のタブの書き込みが割り込まない）ので、読んだ値と書く判断が食い違わない。
// 初期状態に戻す・ファイルの読み込みは、利用者が明示した置き換えなので比べずに書く（いまの current は backup へ回す）。
// どちらも他のタブへ BroadcastChannel で知らせ、知らされたタブは次に書く前に競合として扱う。

/** current の識別子（比べる値）。無い = null、壊れていて識別子が読めないものは内容から作る（同じ物なら同じ値） */
export function saveToken(raw: unknown): string | null {
  if (raw === undefined || raw === null) return raw === null ? 'bad:null' : null;
  if (isObj(raw)) {
    if (typeof raw.saveId === 'string' && raw.saveId) return raw.saveId;
    return `legacy:${typeof raw.savedAt === 'number' ? raw.savedAt : 'x'}:${typeof raw.version === 'number' ? raw.version : 'x'}`;
  }
  return `bad:${typeof raw}:${String(raw).slice(0, 64)}`;
}

function revOf(raw: unknown): number {
  return isObj(raw) && typeof raw.rev === 'number' && Number.isFinite(raw.rev) ? raw.rev : 0;
}

/** alt の鍵：alt-<時刻（13 桁）>-<乱数>（文字列の並びが時刻の順） */
function altKey(): string {
  return `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createWorldLife():WorldLife {
  return {visitors:[],bag:[],layout:visitWorld?'habitats':'standard'};
}
function readWorldLife(value:unknown,ctx:SaveContext,owner?:string):WorldLife|undefined {
  if(value===undefined)return;
  const w=value as WorldLife;
  const key=(v:unknown)=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v);
  if(!w || !['standard','habitats'].includes(w.layout)) fail('世界の識別子が不正です');
  const visitors:WorldLife['visitors']=[];
  if(Array.isArray(w.visitors)) for(const v of w.visitors.slice(0,16)){
    if(v && key(v.owner) && key(v.individual) && v.owner!==owner && ctx.tankIds.has(v.tank) &&
        !visitors.some(x=>x.owner===v.owner && x.individual===v.individual))
    {
      const p=v.last;
      const last=p && [p.x,p.y,p.z,p.heading].every(Number.isFinite) && inBox(p.x,p.y,p.z,ctx.worldBox)
        ? {x:p.x,y:p.y,z:p.z,heading:p.heading} : undefined;
      visitors.push({owner:v.owner,individual:v.individual,tank:v.tank,world:key(v.world)?v.world:undefined,last});
    }
  }
  const bag=Array.isArray(w.bag)?w.bag.slice(0,12).filter(isCutting).map(cutting):[];
  return {layout:w.layout,visitors,bag,moves:readMoves(w.moves,ctx.tankIds)};
}
function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 比べて書いた結果（conflict = current がほかのタブで変わっていた。書いていない） */
export type CommitResult = { ok: true } | { ok: false; conflict: { token: string | null; rev: number; savedAt: number | null } };

interface CommitOpts {
  /** current の識別子がこれと同じときだけ書く（undefined = 比べない） */
  expect?: string | null;
  /** いまの current を backup へ回すか（current を受け取って決める。正常な保存データのときだけ回す） */
  rotate: (cur: unknown) => boolean;
  /** いまの current を別の鍵にも残す（[鍵, 値]。null なら残さない）。書くのと同じまとまりの中で */
  stash?: (cur: unknown) => [string, unknown] | null;
}

interface Backend {
  readonly kind: 'indexeddb' | 'localStorage' | 'memory';
  get(key: string): Promise<unknown>;
  /** current を比べて書く（value = null なら current を消す）。読む・比べる・backup へ回す・書くは 1 つのまとまり */
  commit(value: SaveData | null, o: CommitOpts): Promise<CommitResult>;
  put(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

// Keep all fallbacks, journals and tab conflict notifications in the same world as IndexedDB.
const DB_NAME = visitWorld ? 'ppp-aquarium-habitats' : workshopHome ? 'ppp-aquarium-coop-bench' : hostMode ? 'ppp-aquarium-coop' : 'ppp-aquarium';
const STORE = 'saves';
export type WorldSlot = 1 | 2 | 3;
export const WORLD_SLOTS: WorldSlot[] = [1, 2, 3];
export interface WorldPreview {
  data?: SaveData;
  backup?: SaveData;
  unreadable?: boolean;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function conflictOf(cur: unknown): CommitResult {
  return { ok: false, conflict: { token: saveToken(cur), rev: revOf(cur), savedAt: isObj(cur) && typeof cur.savedAt === 'number' ? cur.savedAt : null } };
}

class IdbBackend implements Backend {
  readonly kind = 'indexeddb' as const;
  private constructor(private readonly db: IDBDatabase) {}
  close() { this.db.close(); }

  static open(name: string): Promise<IdbBackend> {
    return new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB がありません'));
      let r: IDBOpenDBRequest;
      try {
        r = indexedDB.open(name, 1);
      } catch (e) {
        return rej(e);
      }
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      let done = false;
      r.onsuccess = () => {
        done = true;
        res(new IdbBackend(r.result));
      };
      r.onerror = () => {
        done = true;
        rej(r.error);
      };
      r.onblocked = () => {
        done = true;
        rej(new Error('IndexedDB が他のタブで使われています'));
      };
      // 開くのに時間がかかりすぎる環境（まれ）は諦めて次の保存先へ。
      // 待った時間は「主スレッドが空いていた時間」で数える：開くのと並行して重い生成（数秒、同期）が走るので、
      // 壁時計の 4 秒で打ち切ると、開けていても成功の知らせが届く前に打ち切りが先に動き、localStorage へ落ちることがある
      // （Edge の新しいプロファイル・アプリ版の初回起動で再現。生成に 4.5〜5 秒かかった）。1 回の刻みで数えるのは最大 0.5 秒
      let waited = 0;
      let last = performance.now();
      const tick = () => {
        if (done) return;
        const now = performance.now();
        waited += Math.min(now - last, 500);
        last = now;
        if (waited >= 4000) {
          done = true;
          rej(new Error('IndexedDB が応答しません'));
        } else setTimeout(tick, 250);
      };
      setTimeout(tick, 250);
    });
  }

  /** 書き込みのトランザクション。durability: 'strict' = 完了の知らせはディスクへ書けてから（対応しないブラウザは無視する） */
  private tx(): IDBTransaction {
    try {
      return this.db.transaction(STORE, 'readwrite', { durability: 'strict' });
    } catch {
      return this.db.transaction(STORE, 'readwrite');
    }
  }

  get(key: string) {
    return req(this.db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
  }

  commit(value: SaveData | null, o: CommitOpts): Promise<CommitResult> {
    return new Promise((res, rej) => {
      const tx = this.tx();
      const st = tx.objectStore(STORE);
      let result: CommitResult = { ok: true };
      const g = st.get('current');
      // 読んだ値を見て、同じトランザクションの中で書く（ほかのタブの書き込みはこの間に入らない）
      g.onsuccess = () => {
        const cur = g.result;
        if (o.expect !== undefined && saveToken(cur) !== o.expect) {
          result = conflictOf(cur);
          return; // 何も書かずに終わる
        }
        if (cur !== undefined && o.rotate(cur)) st.put(cur, 'backup');
        const keep = cur !== undefined ? o.stash?.(cur) : null;
        if (keep) st.put(keep[1], keep[0]);
        if (value) st.put(value, 'current');
        else st.delete('current');
      };
      tx.oncomplete = () => res(result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error ?? new Error('保存が中断されました'));
    });
  }

  async put(key: string, value: unknown) {
    const tx = this.tx();
    tx.objectStore(STORE).put(value, key);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  async del(key: string) {
    const tx = this.tx();
    tx.objectStore(STORE).delete(key);
    await new Promise<void>((res, rej) => {
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  async keys() {
    return (await req(this.db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys())).map(String);
  }
}

/** localStorage：書き出し形式の文字列で入れる（同期の API なので、読む・比べる・書くの間にほかのタブの処理は入らない） */
/** localStorage の保存先の鍵の頭（ppp-aquarium:current など。IndexedDB のときの引き継ぎでも読む） */

class LocalBackend implements Backend {
  readonly kind = 'localStorage' as const;
  constructor(private readonly prefix: string) {}

  static open(prefix: string): LocalBackend {
    const k = prefix + 'test';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return new LocalBackend(prefix);
  }

  async get(key: string) {
    const s = localStorage.getItem(this.prefix + key);
    return s === null ? undefined : decodeSaveFile(s);
  }

  async commit(value: SaveData | null, o: CommitOpts): Promise<CommitResult> {
    const curText = localStorage.getItem(this.prefix + 'current');
    const cur = curText === null ? undefined : decodeSaveFile(curText);
    if (o.expect !== undefined && saveToken(cur) !== o.expect) return conflictOf(cur);
    const text = value ? encodeSaveFile(value) : null;
    if (curText !== null && o.rotate(cur)) localStorage.setItem(this.prefix + 'backup', curText);
    const keep = curText !== null ? o.stash?.(cur) : null;
    if (keep) localStorage.setItem(this.prefix + keep[0], curText!);
    if (text !== null) localStorage.setItem(this.prefix + 'current', text);
    else localStorage.removeItem(this.prefix + 'current');
    return { ok: true };
  }

  async put(key: string, value: unknown) {
    let s: string;
    if (typeof value === 'string') s = value;
    else {
      // 読み込んだ形（Float64Array 入り）は書き出し形式へ戻す。壊れていて戻せなければそのまま JSON に
      try {
        s = encodeSaveFile(value as SaveData);
      } catch {
        s = JSON.stringify(value);
      }
    }
    localStorage.setItem(this.prefix + key, s);
  }

  async del(key: string) {
    localStorage.removeItem(this.prefix + key);
  }

  async keys() {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(this.prefix) && !k.startsWith(this.prefix + 'journal')) out.push(k.slice(this.prefix.length));
    }
    return out;
  }
}

class MemoryBackend implements Backend {
  readonly kind = 'memory' as const;
  private readonly m = new Map<string, unknown>();
  async get(key: string) {
    return this.m.get(key);
  }
  async commit(value: SaveData | null, o: CommitOpts): Promise<CommitResult> {
    const cur = this.m.get('current');
    if (o.expect !== undefined && saveToken(cur) !== o.expect) return conflictOf(cur);
    if (cur !== undefined && o.rotate(cur)) this.m.set('backup', cur);
    const keep = cur !== undefined ? o.stash?.(cur) : null;
    if (keep) this.m.set(keep[0], keep[1]);
    if (value) this.m.set('current', value);
    else this.m.delete('current');
    return { ok: true };
  }
  async put(key: string, value: unknown) {
    this.m.set(key, value);
  }
  async del(key: string) {
    this.m.delete(key);
  }
  async keys() {
    return [...this.m.keys()];
  }
}

// ---------------- 閉じる直前の控え（ジャーナル） ----------------
//
// IndexedDB の書き込みは非同期で、ページが隠れた・閉じられた直後にブラウザがページを止める（iPhone の Safari でアプリを
// 切り替えた・タブを閉じた等）と、書き込みが終わらないことがある。そこで、ページが隠れるときに未保存の変化があれば、
// 同期の API（localStorage）へ「控え」を書いてから IndexedDB へ書く。IndexedDB へ書けたら控えを消す。
// 次に開いたとき、控えが残っていて、current がまだ控えの元にした状態（bases のどれか）なら、控えの方が新しいので使う。
// current がほかのタブで進んでいたら使わず、「使わなかった進捗」として残して書き出せるようにする。
// 控えも、ブラウザがページを止める前に書けることを保証するものではない（同期の書き込みは止められる前に終わりやすい、まで）。

/** タブごとの控えの鍵（ppp-aquarium:journal:<タブの id>）。ほかのタブの控えを消さない */
function journalKeys(prefix: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) out.push(k);
    }
  } catch {
    /* localStorage が使えない */
  }
  return out;
}

interface Journal {
  /** 控えを使ってよい current の識別子（控えを書いたときの current と、書いている途中の保存の識別子） */
  bases: (string | null)[];
  saveId: string;
  rev: number;
  savedAt: number;
  data: string;
}

function readJournal(key: string): Journal | null {
  try {
    const s = localStorage.getItem(key);
    if (!s) return null;
    const j = JSON.parse(s) as Journal;
    return Array.isArray(j.bases) && typeof j.saveId === 'string' && typeof j.data === 'string' ? j : null;
  } catch {
    return null;
  }
}

export type LoadResult =
  /** 保存データが無い（初めて・初期状態に戻した） */
  | { status: 'empty' }
  | { status: 'ok'; data: SaveData; warnings: string[] }
  /** current が読めず、backup から戻した */
  | { status: 'recovered'; data: SaveData; warnings: string[]; error: string }
  /** どちらも読めない（初期状態で始める。壊れたデータは隔離した） */
  | { status: 'corrupt'; error: string };

export interface LoadInfo {
  /** 閉じる直前の控えから戻した（IndexedDB への書き込みが終わっていなかった） */
  fromJournal: boolean;
  /** 控えがあったが、ほかのタブの保存の方が新しかったので使わなかった（書き出せる） */
  orphan: boolean;
  /**
   * この起動で予備の保存先（localStorage）の進捗を引き継いだ（adoptFallback）。無ければ null。
   * imported = IndexedDB に進捗が無かった（読めなかった）ので、localStorage の進捗を current にした。
   * kept = 両方に別の進捗があった：保存した時刻が新しい方（chosen）を current にし、もう一方を alt に残した
   */
  fallback: { result: 'imported' | 'kept'; chosen: 'indexeddb' | 'localStorage' } | null;
  /** 引き継ぎで current にしなかった方の進捗（いちばん新しい alt）。無ければ null */
  alt: { key: string; savedAt: number; playTime: number } | null;
}

export interface SaveConflict {
  /** いま保存先にある current（ほかのタブが書いた）の世代と保存時刻。消されていれば null */
  rev: number;
  savedAt: number | null;
  /** どうして分かったか：書こうとした / ほかのタブからの知らせ / タブへ戻ったときの確認 */
  via: 'write' | 'broadcast' | 'check';
  /** ほかのタブが初期状態に戻した（current が無い） */
  removed: boolean;
}

export type SaveOutcome = 'ok' | 'conflict' | 'error';

/**
 * 保存先（IndexedDB → localStorage → メモリの順に使えるもの）。
 * current が正常と分かっている（読めた・自分で書いた）ときだけ、書くときに backup へ回す。
 * 書くときは、このタブが最後に読んだ / 書いた current の識別子と比べ、違えば書かない（競合）
 */
export class SaveStore {
  /** current が正常なデータか（壊れた current を backup へ回して、正常な backup を消さない） */
  private currentGood = false;
  /** このタブが最後に読んだ / 書いた current の識別子（null = current が無かった）と世代 */
  private knownToken: string | null = null;
  knownRev = 0;
  /** 競合（ほかのタブが current を進めた・消した）。一度なったら、このタブからは書かない */
  conflict: SaveConflict | null = null;
  readonly tabId = newId();
  private ctx: SaveContext | null = null;
  private writing: Promise<unknown> = Promise.resolve();
  /** 書いている途中の保存の識別子（控えの bases に入れる） */
  private inflight: string | null = null;
  /** このタブの控えの鍵・起動時に使った（ほかのタブが残した）控えの鍵（書けたら消す） */
  private get journalKey() {
    return this.prefix + 'journal:' + this.tabId;
  }
  private consumed: string | null = null;
  private channel: BroadcastChannel | null = null;
  private readonly conflictHooks: ((c: SaveConflict) => void)[] = [];
  readonly info: LoadInfo = { fromJournal: false, orphan: false, fallback: null, alt: null };
  readonly stats = { writes: 0, conflicts: 0, lastWriteMs: 0, maxWriteMs: 0, lastBytes: 0, failures: 0, lastError: '', journals: 0 };

  private get prefix() { return this.name + ':'; }
  private get orphanKey() { return this.prefix + 'journal-orphan'; }

  private constructor(private readonly be: Backend, private readonly name: string = DB_NAME) {
    if (be.kind !== 'memory' && typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(name + '-save');
        this.channel.onmessage = (e: MessageEvent) => {
          const m = e.data as { tab?: string; token?: string | null; rev?: number; savedAt?: number | null; removed?: boolean };
          if (!m || m.tab === this.tabId || m.token === this.knownToken) return;
          this.setConflict({ rev: m.rev ?? 0, savedAt: m.savedAt ?? null, via: 'broadcast', removed: !!m.removed });
        };
      } catch {
        this.channel = null;
      }
    }
  }

  get kind() {
    return this.be.kind;
  }

  /** アルバムは世界を作った時刻に紐付ける。画像をスロット本体・控えや
   * localStorage へ書かない。撮影ごとに別の鍵にして他タブの写真を上書きしない。 */
  album(created: number, temporary: boolean) {
    const shelf = !temporary && this.be.kind === 'indexeddb' ? this.be : new MemoryBackend();
    const prefix = 'album-v1/' + created + '/';
    const keys = async () => (await shelf.keys()).filter(k => k.startsWith(prefix));
    const limit = 24;
    return {
      limit, persistent: shelf.kind === 'indexeddb', keys,
      read: (key: string) => key.startsWith(prefix) ? shelf.get(key) : Promise.resolve(null),
      remove: async (key: string) => { if (key.startsWith(prefix)) await shelf.del(key); },
      add: async (photo: { crab: string; at: number; name: string; place: string; note: string; image: Blob }) => {
        if (photo.image.size > 256*1024 || (await keys()).length >= limit) return false;
        await shelf.put(prefix + newId(), photo);
        return true;
      },
    };
  }

  /** 控え（ジャーナル）を使うか：IndexedDB のときだけ（localStorage は同期で書けるので要らない） */
  get journaled(): boolean {
    return this.be.kind === 'indexeddb';
  }

  /** memory = true：保存しない（自動検証で前のページの状態を持ち込まない ?nosave） */
  // Read-only projection. Match load()'s journal generation without consuming or promoting it.
  static async departure(slot: WorldSlot | 'coop' | 'habitats') {
    const name = slot === 'coop' || slot === 'habitats' ? 'ppp-aquarium-' + slot
      : slot === 1 ? 'ppp-aquarium' : 'ppp-aquarium-world-' + slot;
    const db = await IdbBackend.open(name);
    try {
      const current = await db.get('current') as SaveData | undefined;
      let latest: Journal | null = null;
      const fallback = await new LocalBackend(name + ':').get('current') as SaveData | undefined;
      if (fallback && (!current || fallback.savedAt > current.savedAt)) return;
      for (const key of journalKeys(name + ':journal:')) {
        const j = readJournal(key);
        if (j && j.saveId!==current?.saveId && j.bases.includes(saveToken(current)) &&
            (!latest || j.savedAt>latest.savedAt)) latest = j;
      }
      const data = latest ? decodeSaveFile(latest.data) as SaveData : current;
      if (data?.format===SAVE_FORMAT && data.version===SAVE_VERSION && data.saveId) return data;
    } finally { db.close(); }
  }

  static async open(opts: { memory?: boolean; slot?: WorldSlot } = {}): Promise<SaveStore> {
    if (opts.memory) return new SaveStore(new MemoryBackend());
    const name = !hostMode && opts.slot && opts.slot !== 1 ? DB_NAME + '-world-' + opts.slot : DB_NAME;
    try {
      return new SaveStore(await IdbBackend.open(name), name);
    } catch {
      /* 次へ */
    }
    try {
      return new SaveStore(LocalBackend.open(name + ':'), name);
    } catch {
      return new SaveStore(new MemoryBackend());
    }
  }

  /** タイトルでは移行・隔離・控えの消費をしない。開始を選んだ時だけ load する。 */
  async preview(ctx: SaveContext): Promise<WorldPreview> {
    const result: WorldPreview = {};
    const read = (raw: unknown) => {
      const r = validateSave(raw, ctx);
      return r.ok ? r.data : undefined;
    };
    try {
      const current = await this.be.get('current');
      if (current !== undefined) {
        result.data = read(current);
        result.unreadable = !result.data;
      }
      const backup = await this.be.get('backup');
      if (backup !== undefined) result.backup = read(backup);
      if (this.journaled) {
        const local = new LocalBackend(this.prefix);
        const raw = await local.get('current');
        const other = read(raw) ?? read(await local.get('backup'));
        if (other && (!result.data || other.savedAt > result.data.savedAt)) {
          result.data = other;
        } else if (raw !== undefined && !other) result.unreadable = true;
        for (const key of journalKeys(this.prefix + 'journal:')) {
          const j = readJournal(key);
          if (!j || !j.bases.includes(saveToken(current))) continue;
          const d = read(decodeSaveFile(j.data));
          if (d && (!result.data || d.savedAt > result.data.savedAt)) result.data = d;
        }
      }
    } catch { result.unreadable = true; }
    return result;
  }

  /** 復元は空き枠だけ。ファイル選択中に他のタブが使い始めた場合も書かない。 */
  async restoreEmpty(ctx: SaveContext, data: SaveData) {
    if (this.kind === 'memory' || this.conflict || (await this.load(ctx)).status !== 'empty') return false;
    return await this.save(this.stamp({ ...data, savedAt: Date.now() })) === 'ok';
  }

  /** 明示して空ける際も、画面に出していた世代だけを一つ前の控えに移す。 */
  async vacate(ctx: SaveContext, shown: SaveData) {
    if (this.conflict || this.kind === 'memory') return false;
    const loaded = await this.load(ctx);
    if (loaded.status !== 'ok' || this.info.fromJournal || saveToken(shown) !== saveToken(loaded.data)) return false;
    const result = await this.be.commit(null, { expect: this.knownToken, rotate: () => true });
    if (result.ok) {
      this.knownToken = null;
      this.knownRev = 0;
      this.currentGood = false;
      this.broadcast(true);
    }
    return result.ok;
  }

  onConflict(fn: (c: SaveConflict) => void) {
    this.conflictHooks.push(fn);
  }

  private setConflict(c: SaveConflict) {
    if (this.conflict) return;
    this.conflict = c;
    this.stats.conflicts++;
    for (const f of this.conflictHooks) f(c);
  }

  private isGood = (raw: unknown): boolean => (this.ctx ? validateSave(raw, this.ctx).ok : false);

  /** 読めなかったデータを隔離する（古いものから消して最大 3 個） */
  private async quarantine(v: unknown) {
    try {
      const keys = (await this.be.keys()).filter((k) => k.startsWith('corrupt-')).sort();
      while (keys.length >= 3) await this.be.del(keys.shift()!);
      await this.be.put(`corrupt-${Date.now()}`, v);
    } catch {
      /* 隔離できなくても、current を書き換えなければ元のデータは残る */
    }
  }

  /**
   * 予備の保存先（localStorage）に残った進捗の引き継ぎ（IndexedDB のときだけ。load の最初）。
   * IndexedDB を開けなかった起動は localStorage に保存する。その後の起動で IndexedDB が開けたとき、localStorage の進捗を見ないと
   * 進捗が消えたように見える（docs/app-packaging/report.md 5.1）。
   * - 候補は localStorage の current（読めなければ backup）。どちらも検証を通らなければ何もしない（localStorage にも触れない）。
   * - IndexedDB の current と同じ（識別子が同じ）：引き継ぎ済み。localStorage の分を消すだけ。
   * - IndexedDB の current が無い・読めない：候補を current にする（読めない current は隔離してから）。
   * - 両方に別の正常な進捗がある：どちらも上書きしない。保存した時刻が新しい方を current にし、もう一方は alt-<時刻> に残す
   *   （IndexedDB の方を残すときは、current を書き換えるのと同じトランザクションで）。メニューで書き出す・切り替えられる。
   * IndexedDB へ書けてから（トランザクションの完了）localStorage の分を消す。書く前にほかのタブが current を進めていたら
   * （比べて書く）何もせず、localStorage の分も残す（次の起動でもう一度）
   */
  private async adoptFallback(ctx: SaveContext): Promise<void> {
    let curText: string | null, bakText: string | null;
    try {
      curText = localStorage.getItem(this.prefix + 'current');
      bakText = localStorage.getItem(this.prefix + 'backup');
    } catch {
      return; // localStorage が使えない = 引き継ぐものも無い
    }
    let cand: SaveData | null = null;
    let curBad = false;
    for (const t of [curText, bakText]) {
      if (t === null) continue;
      const r = validateSave(decodeSaveFile(t), ctx);
      if (r.ok) {
        cand = r.data;
        break;
      }
      if (t === curText) curBad = true;
    }
    if (!cand) return;
    const idbCur = await this.be.get('current');
    const token = saveToken(idbCur);
    const clearLocal = async () => {
      // 読めなかった localStorage の current も、消す前に IndexedDB の隔離へ写す
      if (curBad && curText !== null) await this.quarantine(curText);
      localStorage.removeItem(this.prefix + 'current');
      localStorage.removeItem(this.prefix + 'backup');
    };
    if (token !== null && token === saveToken(cand)) return clearLocal();
    const idb = idbCur === undefined ? null : validateSave(idbCur, ctx);
    if (!idb || !idb.ok) {
      if (idbCur !== undefined) await this.quarantine(idbCur);
      const r = await this.be.commit(cand, { expect: token, rotate: () => false });
      if (!r.ok) return;
      this.info.fallback = { result: 'imported', chosen: 'localStorage' };
    } else if (cand.savedAt > idb.data.savedAt) {
      const r = await this.be.commit(cand, { expect: token, rotate: () => true, stash: (cur) => [altKey(), cur] });
      if (!r.ok) return;
      this.info.fallback = { result: 'kept', chosen: 'localStorage' };
    } else {
      await this.putAlt(cand);
      this.info.fallback = { result: 'kept', chosen: 'indexeddb' };
    }
    await clearLocal();
  }

  /** alt の鍵（新しい順に並ぶよう時刻を頭に） */
  private async altKeys(): Promise<string[]> {
    return (await this.be.keys()).filter((k) => k.startsWith('alt-')).sort();
  }

  /** 引き継ぎで current にしなかった進捗を残す（同じ識別子のものがあれば足さない。古いものから消して最大 3 個） */
  private async putAlt(d: SaveData) {
    const keys = await this.altKeys();
    for (const k of keys) if (saveToken(await this.be.get(k)) === saveToken(d)) return;
    while (keys.length >= 3) await this.be.del(keys.shift()!);
    await this.be.put(altKey(), d);
  }

  /** いちばん新しい alt を info.alt へ（読めないものは飛ばす） */
  private async refreshAlt() {
    this.info.alt = null;
    if (!this.ctx) return;
    const keys = await this.altKeys().catch(() => [] as string[]);
    for (const key of keys.reverse()) {
      const r = validateSave(await this.be.get(key).catch(() => undefined), this.ctx);
      if (r.ok) {
        this.info.alt = { key, savedAt: r.data.savedAt, playTime: r.data.playTime };
        return;
      }
    }
  }

  /** 残した進捗（info.alt）を書き出す文字列（無ければ null） */
  async altText(): Promise<string | null> {
    if (!this.info.alt || !this.ctx) return null;
    const r = validateSave(await this.be.get(this.info.alt.key), this.ctx);
    return r.ok ? encodeSaveFile(r.data) : null;
  }

  /** 残した進捗を消す（書き出した後） */
  async dropAlt() {
    if (!this.info.alt) return;
    await this.be.del(this.info.alt.key);
    await this.refreshAlt();
  }

  /**
   * 残した進捗（info.alt）へ切り替える（明示した操作）：いまの current は alt に残してから置き換える（どちらも消えない）。
   * 書けたら true（呼んだ側が読み込み直す）
   */
  async swapAlt(): Promise<boolean> {
    if (!this.info.alt || !this.ctx) return false;
    const key = this.info.alt.key;
    const r = validateSave(await this.be.get(key), this.ctx);
    if (!r.ok) return false;
    if (!(await this.replace(r.data, true))) return false;
    await this.be.del(key);
    await this.refreshAlt();
    return true;
  }

  async load(ctx: SaveContext): Promise<LoadResult> {
    this.ctx = ctx;
    if (this.be.kind === 'indexeddb') {
      try {
        await this.adoptFallback(ctx);
      } catch {
        /* 引き継げなくても localStorage の分は消していないので、次の起動でもう一度 */
      }
      await this.refreshAlt();
    }
    let cur: unknown;
    try {
      cur = await this.be.get('current');
    } catch (e) {
      // 読めないまま書くと上書きしてしまうので、このタブからは書かない
      this.knownToken = 'unreadable';
      return { status: 'corrupt', error: `保存先を読めませんでした（${(e as Error).message}）` };
    }
    this.knownToken = saveToken(cur);
    this.knownRev = revOf(cur);
    // 閉じる直前の控え
    if (this.journaled) {
      // タブごとの控え（閉じたタブのものが残っている）。current がまだその元の状態のものを使う（いちばん新しい 1 つ）
      let use: { key: string; j: Journal; data: SaveData; warnings: string[] } | null = null;
      for (const key of journalKeys(this.prefix + 'journal:')) {
        const j = readJournal(key);
        if (!j || j.saveId === this.knownToken) {
          localStorage.removeItem(key); // 壊れている・IndexedDB へ書けていた
          continue;
        }
        // ほかのタブがその後に保存した（current が元の状態でない）：使わずに残す（書き出せる）
        if (!j.bases.includes(this.knownToken)) {
          this.orphanize(key, j);
          continue;
        }
        const r = validateSave(decodeSaveFile(j.data), ctx);
        if (!r.ok) {
          localStorage.removeItem(key);
          continue;
        }
        if (use && use.j.savedAt >= j.savedAt) {
          this.orphanize(key, j);
          continue;
        }
        if (use) this.orphanize(use.key, use.j);
        use = { key, j, data: r.data, warnings: r.warnings };
      }
      this.info.orphan = !!readJournal(this.orphanKey);
      if (use) {
        // current は控えの元にした状態のまま＝控えの方が新しい。current を書き換えるのは次の保存（比べて書く）。
        // 世代は控えより後にする。書けたら控えを消す（consumed）
        this.currentGood = cur !== undefined && validateSave(cur, ctx).ok;
        this.knownRev = Math.max(this.knownRev, use.j.rev);
        this.consumed = use.key;
        this.info.fromJournal = true;
        return { status: 'ok', data: use.data, warnings: use.warnings };
      }
    }
    if (cur === undefined) {
      this.currentGood = false;
      return { status: 'empty' };
    }
    const r = validateSave(cur, ctx);
    if (r.ok) {
      this.currentGood = true;
      return { status: 'ok', data: r.data, warnings: r.warnings };
    }
    this.currentGood = false;
    await this.quarantine(cur);
    let bak: unknown;
    try {
      bak = await this.be.get('backup');
    } catch {
      bak = undefined;
    }
    if (bak !== undefined) {
      const b = validateSave(bak, ctx);
      if (b.ok) {
        this.knownRev = Math.max(this.knownRev, b.data.rev);
        return { status: 'recovered', data: b.data, warnings: b.warnings, error: r.error };
      }
    }
    return { status: 'corrupt', error: r.error };
  }

  /** 次に書く保存に識別子と世代を付ける（控えと IndexedDB への書き込みで同じものを使う） */
  stamp(d: SaveData): SaveData {
    d.saveId = newId();
    d.rev = this.knownRev + 1;
    return d;
  }

  /**
   * 閉じる直前の控えを同期で書く（ページが隠れるとき。stamp 済みの d）。
   * 競合しているタブ・IndexedDB 以外では書かない
   */
  writeJournal(d: SaveData): boolean {
    if (!this.journaled || this.conflict) return false;
    try {
      const j: Journal = { bases: [this.knownToken, this.inflight].filter((v, i, a) => a.indexOf(v) === i), saveId: d.saveId, rev: d.rev, savedAt: d.savedAt, data: encodeSaveFile(d) };
      localStorage.setItem(this.journalKey, JSON.stringify(j));
      this.stats.journals++;
      return true;
    } catch {
      return false;
    }
  }

  private broadcast(removed: boolean) {
    try {
      this.channel?.postMessage({ tab: this.tabId, token: this.knownToken, rev: this.knownRev, savedAt: Date.now(), removed });
    } catch {
      /* 知らせられなくても、書くときに比べるので上書きはしない */
    }
  }

  /** 書く（前の書き込みが終わってから。順番は呼んだ順）。d は stamp 済みでなければ付ける。競合なら書かない */
  save(d: SaveData): Promise<SaveOutcome> {
    if (!d.saveId) this.stamp(d);
    const run = async (): Promise<SaveOutcome> => {
      if (this.conflict) return 'conflict';
      // 前の書き込みの後に stamp したものでなければ世代を進める（識別子はそのまま：控えと同じ値）
      if (d.rev <= this.knownRev) d.rev = this.knownRev + 1;
      const t0 = performance.now();
      this.inflight = d.saveId;
      try {
        const r = await this.be.commit(d, { expect: this.knownToken, rotate: () => this.currentGood });
        if (!r.ok) {
          this.setConflict({ rev: r.conflict.rev, savedAt: r.conflict.savedAt, via: 'write', removed: r.conflict.token === null });
          return 'conflict';
        }
        this.currentGood = true;
        this.knownToken = d.saveId;
        this.knownRev = d.rev;
        // 控えが今書いたもの（かそれより前）なら消す
        if (this.journaled) this.clearJournals(d);
        this.broadcast(false);
        const ms = performance.now() - t0;
        this.stats.writes++;
        this.stats.lastWriteMs = ms;
        this.stats.maxWriteMs = Math.max(this.stats.maxWriteMs, ms);
        let bytes = 512;
        for (const t of Object.values(d.tanks)) bytes += t.dig.prims.byteLength;
        this.stats.lastBytes = bytes;
        return 'ok';
      } catch (e) {
        this.stats.failures++;
        this.stats.lastError = (e as Error)?.message ?? String(e);
        return 'error';
      } finally {
        this.inflight = null;
      }
    };
    const p = this.writing.then(run);
    this.writing = p;
    return p;
  }

  /** タブへ戻ったとき等：current がほかのタブで変わっていないか確かめる（変わっていれば競合にする） */
  async check(): Promise<boolean> {
    if (this.conflict || this.knownToken === 'unreadable') return !!this.conflict;
    await this.writing;
    try {
      const cur = await this.be.get('current');
      const t = saveToken(cur);
      if (t !== this.knownToken) this.setConflict({ rev: revOf(cur), savedAt: isObj(cur) && typeof cur.savedAt === 'number' ? cur.savedAt : null, via: 'check', removed: t === null });
    } catch {
      /* 読めなければ次の書き込みで比べる */
    }
    return !!this.conflict;
  }

  /** 初期化でも、確認画面を開いている間に別のタブが保存した進捗を消さない。 */
  reset(): Promise<boolean> {
    return this.changeCurrent(null, false);
  }

  /**
   * 読み込んだファイル（検証済み）を current にする。いまの current は backup へ。
   * keepCurrent = true：いまの current（正常なとき）を alt にも残す（swapAlt。backup は次の保存で上書きされるので）
   */
  replace(d: SaveData, keepCurrent = false): Promise<boolean> {
    return this.changeCurrent(d, keepCurrent);
  }

  private changeCurrent(d: SaveData | null, keepCurrent: boolean): Promise<boolean> {
    const pending = this.writing.then(async () => {
      if (this.conflict) return false;
      if (d) {
        d.rev = Math.max(this.knownRev, d.rev) + 1;
        d.saveId = newId();
      }
      try {
        const r = await this.be.commit(d, {
          expect: this.knownToken, rotate: this.isGood,
          stash: keepCurrent ? cur => this.isGood(cur) ? [altKey(), cur] : null : undefined,
        });
        if (!r.ok) {
          this.setConflict({ rev: r.conflict.rev, savedAt: r.conflict.savedAt, via: 'write', removed: r.conflict.token === null });
          return false;
        }
      } catch (e) {
        this.stats.lastError = (e as Error)?.message ?? String(e);
        return false;
      }
      this.knownToken = d?.saveId ?? null;
      if (d) this.knownRev = d.rev;
      this.currentGood = !!d;
      if (this.journaled) this.clearJournals(null);
      this.broadcast(!d);
      return true;
    });
    this.writing = pending;
    return pending;
  }

  /**
   * 書けたあと：起動時に使った控えと、このタブの控えのうち今書いたもの以前のものを消す（d = null なら両方とも消す）。
   * ほかのタブの控えには触れない
   */
  private clearJournals(d: SaveData | null) {
    try {
      if (this.consumed) {
        localStorage.removeItem(this.consumed);
        this.consumed = null;
      }
      const j = readJournal(this.journalKey);
      if (j && (!d || j.saveId === d.saveId || j.rev <= d.rev)) localStorage.removeItem(this.journalKey);
    } catch {
      /* 消せなくても、次に開いたときに current と比べて捨てる */
    }
  }

  /** 使えない控えを「使わなかった進捗」として残す（いちばん新しい 1 つ）。控えの鍵は消す */
  private orphanize(key: string, j: Journal) {
    try {
      const old = readJournal(this.orphanKey);
      if (!old || old.savedAt <= j.savedAt) localStorage.setItem(this.orphanKey, JSON.stringify(j));
    } catch {
      /* 残せなくても current は守られる */
    }
    localStorage.removeItem(key);
  }

  /** 使わなかった控え（ほかのタブの保存より古かった）。書き出し用の文字列（無ければ null） */
  orphanText(): string | null {
    return readJournal(this.orphanKey)?.data ?? null;
  }

  dropOrphan() {
    localStorage.removeItem(this.orphanKey);
    this.info.orphan = false;
  }
}
