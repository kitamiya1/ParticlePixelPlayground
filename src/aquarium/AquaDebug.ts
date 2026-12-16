// 開発用設定ボードの「テスト」の欄とデバッグ表示（2026-12-02）。開発者モードのときだけ作る。
//
// - 任意生成・削除：SPAWN_DEFS（種類の一覧）から、個数・大きさ・場所（カニの前 / 指定地点）を決めて既存の生成処理で置く。
//   生成した物は保存しない：物は検証エリアの一覧（blocks）に入れない（保存は blocks だけ）・生き物は debug の印で保存から外す・
//   砂山（地形）は保存してしまうので、置いたら自動保存を止める（「地形を最後の保存へ戻す」で読み込み直して消す）。
//   新しい物・生き物を足すとき：SPAWN_DEFS に { id, label, make } を 1 行足す（make が既存の生成処理を呼んで Spawned を返す）。
// - 一時停止・再開・コマ送り（一時停止中もカメラとボードは動く）・カニの位置 / 物 / 地形のリセット（確認つき）
// - 直近の操作入力と内部状態の記録（10 回 / 秒・30 秒分）：不具合報告の JSON（state.debugLog）に入れる
// - デバッグ表示（DEBUG_VIEW。開発用設定ボード「デバッグ表示」で個別に入 / 切）：画面全体の透明な Canvas に描く。全部切なら Canvas を隠して何もしない

import { HERMIT_STATES, shellFit, type HermitLife } from './AquaHermit';
import { TENAGA_BODY, TENAGA_STATES, TenagaGrip, type TenagaLife } from './AquaTenaga';
import { FROG_BODY, FROG_STATES, FrogGrip, type FrogLife } from './AquaFrog';
import { NEWT_BODY, NEWT_STATES, NewtGrip, type NewtLife } from './AquaNewt';
import { BOTTOM_BODY, BOTTOM_KINDS, BOTTOM_STATES, type BottomFishLife } from './AquaBottomFish';
import { CREATURE_SCALE, CREATURE_SIZE, fishScale } from './AquaCreatureSize';
import { SWIM_STYLE, type SwimSpecies, type SwimStyle } from './AquaSwim';
import type { DevParams } from '../dev/DevParams';
import { BUDDY_TUNE, type BuddySystem } from './AquaBuddy';
import { ARM_REACH, CLAW_TUNE, PROP_KIND, propSd, qrot, type GrabSystem, type Prop, type PropKind, type PropSystem } from './AquaGrab';
import { LIFE_TUNE, type AquaLife, type Fish, type Shrimp } from './AquaLife';
import { WORM_TUNE, type Worm, type WormSystem } from './AquaWorm';
import { FRESH_CAP, FRESH_TUNE, type FreshKind, type FreshLife } from './AquaFresh';
import { FISH_KINDS, SPECIES, type SpeciesId } from './AquaPopulation';
import type { GrabCreature } from './AquaGrab';
import { TANK } from './aquaConst';
import { DIG, FILL } from './AquariumDig';
import { SAND_STATS, sandFillEnv, sandFlowRef } from './AquaSand';
import { STIR_STATS, stir } from './AquaStir';
import { DEBUG_EXTRA } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import { CRAB_STATE_LABEL, STUCK_DIAG, type CrabController, type StuckRecord } from './CrabController';
import { loadCases, loadPlan, loadStop, type LoadOptions } from './AquaLoadCompare';
import type { CrabRig } from './CrabRig';
import type { MovementRecovery } from './CreatureMotion';
import { CRAY_STATE_LABEL, type Crayfish } from './AquaCrayfish';
import { NPC_MODE_LABEL, type Lineage } from './AquaLineage';

/** デバッグ表示の入 / 切（標準はすべて切 = 描かない） */
export const DEBUG_VIEW = { colliders: false, claw: false, dig: false, sand: false, ik: false, crabInfo: false, life: false, enemy: false };

/** デバッグ表示の描き方（外敵など、main 側の物を描くとき） */
export interface DebugDraw {
  poly(pts: readonly (readonly number[])[], color: string, close?: boolean): void;
  ring(x: number, y: number, z: number, r: number, color: string, axis?: 'x' | 'y' | 'z', n?: number): void;
  sphere(p: readonly number[], r: number, color: string): void;
  label(p: readonly number[], text: string, color?: string): void;
  dot(p: readonly number[], color: string, r?: number): void;
}

export function registerDebugViews(P: DevParams) {
  const DB = 'デバッグ表示';
  P.bind(DEBUG_VIEW, 'dview', {
    colliders: { label: '当たり判定の形', cat: DB, desc: 'カニの体の球・近くの物の箱 / 楕円体（黄 = 動いている・灰 = 眠っている・緑 = 挟んでいる）' },
    claw: { label: 'ハサミの把持・捕獲範囲', cat: DB, desc: '構えた鋏の先から挟める距離（集中モードは鋏の口から）・狙いの補助の範囲' },
    dig: { label: '掘削・盛り土の範囲', cat: DB, desc: '掘れる距離・盛れる距離（体の中心から）と照準の先の最初の半径' },
    sand: { label: '盛った砂の性質（通常 / 固めた）', cat: DB, desc: 'カニのまわり 4m の盛った砂山：黄 = 通常の砂（崩れる・転がる）・水色 = 固めた砂（砂の固化の能力。崩れない）。転がった回数・崩れた回数' },
    ik: { label: 'IK の目標・可動範囲', cat: DB, desc: '鋏の付け根 → 構えた先（白）・いまの先（水色）・付け根から届く範囲・集中モードの目標（橙）。足先は「接地の診断」' },
    crabInfo: { label: 'カニの座標・速度・向き・状態', cat: DB },
    enemy: { label: '外敵（ザリガニ）の視野・縄張り・把持', cat: DB, desc: '状態・見える距離と視野（黄）・縄張り（橙）・追跡の範囲（赤）・住処・体の球・ハサミの先と挟んだ所（線と力）・部位の傷み' },
    life: { label: '生き物の警戒範囲・行動状態', cat: DB, desc: '近くの小魚・エビ（逃げ始める距離）・ゴカイ（警戒 / 必ず引っ込む距離）・スナモグリ（顔を出す / 案内の距離）・淡水の生き物（状態。カワニナは引っ込む距離）' },
  });
}

/** ボードが使うゲームの物（main が渡す） */
export interface DebugCtx {
  /** 検証場の初期位置だけは、巣穴や石の裏を避ける。 */
  lab?: boolean;
  /** 負荷の比較（AquaLoadCompare。砂・効果の処理・描画の機能・解像度・描画の上限を選んだ組ごとに切り替えて測る）。onLine = 1 行ずつ */
  loadCompare?: (o: LoadOptions, onLine: (s: string) => void) => Promise<string>;
  world: AquariumWorld;
  props: PropSystem;
  life: AquaLife;
  bottomLife: BottomFishLife;
  newts: NewtLife;
  frogs: FrogLife;
  tenagas: TenagaLife;
  hermits: HermitLife;
  worms: WormSystem;
  buddy: BuddySystem;
  crab: CrabController;
  cray: Crayfish;
  lineage: Lineage;
  rig: CrabRig;
  grabs: readonly GrabSystem[];
  /** 生成した物の描画（AquariumRenderer.debugProps） */
  setDebugProps: (list: readonly Prop[]) => void;
  /** 集中モードか */
  focusOn: () => boolean;
  project: (x: number, y: number, z: number) => { x: number; y: number } | null;
  /** 一時停止（main の debug.freeze）・1 コマ進める */
  paused: () => boolean;
  setPaused: (on: boolean) => void;
  step: (n: number) => void;
  /** リセット：カニを開始地点へ・物を置いた所へ（検証エリアの並べ直しを含む） */
  resetCrab: () => void;
  resetProps: () => void;
  /** 自動保存を止める（理由）・止めているか・保存せずに読み込み直す */
  stopSave: (why: string) => void;
  stopLifeRecording: (why: string) => void;
  saveStopped: () => string | null;
  reloadNoSave: () => void;
  toast: (msg: string) => void;
  /** 淡水の小さな生き物（AquaFresh） */
  fresh: FreshLife;
  /** 挟める生き物の窓口を左右の鋏へ足す・外す（テストのゴカイ） */
  addCreature: (cr: GrabCreature) => void;
  dropCreature: (cr: GrabCreature) => void;
  /** テストのスナモグリ：巣穴に出す / 消す（出す前の保存の内容を保つ）。返り値 = いま出ているか */
  buddyTest: (on: boolean) => boolean;
  /** 外敵のデバッグ表示（DEBUG_VIEW.enemy） */
  enemyDraw?: (d: DebugDraw) => void;
}

interface Spawned {
  label: string;
  /** 描く数の余裕を数える組（物 = 種類、生き物 = fish / shrimp） */
  group?: string;
  prop?: Prop;
  critter?: Fish | Shrimp;
  /** 地形（砂山）：1 つずつは消せない */
  terrain?: boolean;
  /** そのほかの生き物（淡水の生き物・ゴカイ・スナモグリ）：取り除く・いまの位置 */
  drop?: () => void;
  pos?: () => readonly number[];
  status?: () => string;
  place?: (x: number, z: number) => boolean;
  /** 鋏の窓口が挟んでいる個体（取り除く前に鋏を空にする） */
  obj?: unknown;
}

export interface SpawnDef {
  id: string;
  label: string;
  /** 描く数の余裕（DEBUG_EXTRA）を数える組（物 = PropKind・生き物 = fish / shrimp・地形 = なし） */
  group?: string;
  /** 置く物の水平の半径（ほかの物と重ならない所を探す） */
  radius: (size: number) => number;
  /** (x, z) に 1 つ置く（y0 = 探し始める高さ、size = 大きさの倍率、k = 通し番号）。置けなければ null */
  make: (c: DebugCtx, x: number, y0: number, z: number, size: number, k: number) => Spawned | null;
}

const propDef = (id: string, label: string, kind: PropKind, base = 1): SpawnDef => ({
  id, label, group: kind, radius: (size) => Math.max(...PROP_KIND[kind].semi) * base * size,
  make: (c, x, y0, z, size, k) => {
    const pr = c.props.add(`dbg-${id}-${k}`, kind, x, z, y0, base * size, Math.random() * Math.PI * 2);
    return { label, prop: pr };
  },
});

let sandClock = -1e6;

/** 検証場・開発用に生成できる小魚の枠の別種（メダカは「小魚」、ドジョウは底魚の枠 loach で生成する） */
const KIT_FISH_SPAWN = (Object.keys(FISH_KINDS) as SwimSpecies[]).filter(sp => sp !== 'medaka' && sp !== 'dojou');

/** 生成できる物・生き物（既存の生成処理を呼ぶ。足すときはここへ 1 行） */
export const SPAWN_DEFS: SpawnDef[] = [
  propDef('block', '積み木', 'block'),
  propDef('slab', '平たい石', 'slab'),
  propDef('rod', '細長い棒', 'rod'),
  propDef('pillar', '石の台（重い）', 'pillar'),
  propDef('pebble', '小石', 'pebble'),
  propDef('shell', '貝殻', 'shell'),
  propDef('stone', '重い石', 'stone'),
  propDef('rock', '岩（大きな石 ×2.2）', 'stone', 2.2),
  propDef('drift', '流木（太い棒 ×2.5）', 'rod', 2.5),
  { id: 'shrimp', label: '生き物：エビ', group: 'shrimp', radius: () => 0.08 * CREATURE_SIZE.shrimp, make: (c, x, _y, z) => ({ label: 'エビ', critter: c.life.spawnShrimp(x, z) }) },
  {
    id: 'fish', label: '生き物：小魚', group: 'fish', radius: () => 0.08 * CREATURE_SIZE.fish,
    make: (c, x, y0, z) => {
      const g = c.world.contactSurfaceBelow(x, y0, z);
      return { label: '小魚', critter: c.life.spawnFish(x, Math.min(g + 0.6, TANK.waterY - 0.2), z) };
    },
  },
  // 小魚の枠の別種（タカハヤ・配布キットの魚）。同じ種の群れがいればそこへ、検証場では最初の群れへ入れる（行き先は種の泳ぎ方・習性が決める）
  ...KIT_FISH_SPAWN.map((sp): SpawnDef => ({
    id: sp, label: `生き物：${FISH_KINDS[sp].name}`, group: 'fish', radius: () => CREATURE_SCALE.fish.model * fishScale(sp) / 2,
    make: (c, x, y0, z) => {
      const school = c.life.fish.find(f => f.species === sp)?.school ?? (c.lab ? 0 : undefined);
      if (school === undefined) return null;
      const st: SwimStyle = SWIM_STYLE[sp], g = c.world.contactSurfaceBelow(x, y0, z), L = CREATURE_SCALE.fish.model * fishScale(sp);
      // 底の魚・巣穴の魚は底に、ほかは底から少し上に置く（大きな魚も底から 1 まで：生き物検証場が見通せる高さ）
      const y = st.garden ? c.world.groundAt(x, z) : st.bottom !== undefined ? g + st.bottom * L : Math.min(g + Math.min(1, Math.max(.5, .6 * L)), TANK.waterY - .2);
      const f = c.life.spawnFish(x, y, z);
      f.species = sp;
      f.school = school;
      return { label: FISH_KINDS[sp].name, critter: f };
    } })),
  { id: 'newt', label: '生き物：アカハライモリ', group: 'newt', radius: size => NEWT_BODY.half * size * CREATURE_SIZE.newt,
    make: (c, x, _y, z, size, k) => {
      const f = c.newts.spawn(x,z,size,`test-newt-${k}`,c.crab.heading);
      if (!f) return null;
      const grip = new NewtGrip(c.newts,f);
      c.addCreature(grip);
      return { label: SPECIES.newt.name, pos: () => [f.x,f.y,f.z], status: () => f.held ? '抵抗' : NEWT_STATES[f.state],
        place: (px,pz) => c.newts.place(f,px,pz), drop: () => { c.dropCreature(grip); c.newts.remove(f); } };
    } },
  { id: 'tenaga', label: '生き物：テナガエビ', group: 'tenaga', radius: size => TENAGA_BODY.half * size * CREATURE_SIZE.tenaga,
    make: (c, x, _y, z, size, k) => {
      const f = c.tenagas.spawn(x, z, size, `test-tenaga-${k}`, c.crab.heading + Math.PI, 'walk', true, k % 2 === 0);
      if (!f) return null;
      const grip = new TenagaGrip(c.tenagas, f);
      c.addCreature(grip);
      return { label: SPECIES.tenaga.name, pos: () => [f.x, f.y, f.z], status: () => f.held ? '抵抗' : TENAGA_STATES[f.state],
        place: (px, pz) => c.tenagas.place(f, px, pz), drop: () => { c.dropCreature(grip); c.tenagas.remove(f); } };
    } },
  { id: 'hermit', label: '生き物：ホンヤドカリ（予備の殻 3 つ）', group: 'hermit', radius: size => 1.6 * size * CREATURE_SIZE.hermit,
    make: (c, x, _y, z, size, k) => {
      const h = c.hermits.spawn(x, z, size, `test-hermit-${k}`, c.crab.heading + Math.PI, true, 1.1 - .3 * (k % 2), 3);
      if (!h) return null;
      return { label: SPECIES.hermit.name, pos: () => [h.x, h.y, h.z], status: () => HERMIT_STATES[h.state] + (h.shell ? `・殻 ${shellFit(h, h.shell).toFixed(2)} 倍` : '・殻なし'),
        place: (px, pz) => c.hermits.place(h, px, pz), drop: () => c.hermits.remove(h) };
    } },
  { id: 'frog', label: '生き物：トウキョウダルマガエル', group: 'frog', radius: size => FROG_BODY.half * size * CREATURE_SIZE.frog,
    make: (c, x, _y, z, size, k) => {
      const f = c.frogs.spawn(x,z,size,`test-frog-${k}`,c.crab.heading);
      if (!f) return null;
      const grip = new FrogGrip(c.frogs,f);
      c.addCreature(grip);
      return { label: SPECIES.frog.name, pos: () => [f.x,f.y,f.z], status: () => f.held ? '抵抗' : FROG_STATES[f.state],
        place: (px,pz) => c.frogs.place(f,px,pz), drop: () => { c.dropCreature(grip); c.frogs.remove(f); } };
    } },
  ...BOTTOM_KINDS.map((kind): SpawnDef => ({
    id: kind, group: kind, label: `生き物：${SPECIES[kind].name}`, radius: size => BOTTOM_BODY[kind].half * size * CREATURE_SIZE[kind],
    make: (c, x, _y, z, size, k) => {
      const f = c.bottomLife.spawn(kind, x, z, size, `test-${kind}-${k}`, c.crab.heading);
      if (!f) return null;
      return { label: SPECIES[kind].name, pos: () => [f.x, f.y, f.z],
        status: () => `${BOTTOM_STATES[f.state]}・向き ${(Math.round(f.heading * 180 / Math.PI) % 360 + 360) % 360}°`,
        place: (px, pz) => c.bottomLife.place(f, px, pz), drop: () => c.bottomLife.remove(f) };
    },
  })),
  ...(Object.keys(FRESH_CAP).filter((k) => k !== 'case') as FreshKind[]).map((kind): SpawnDef => ({
    id: kind, label: `生き物：${SPECIES[kind].name}`, radius: () => 0.12 * CREATURE_SIZE[kind],
    make: (c, x, _y, z) => {
      const cr = c.fresh.spawn(kind, x, z, c.lab);
      return cr ? { label: SPECIES[kind].name, obj: cr, drop: () => c.fresh.remove(cr), pos: () => [cr.x, cr.y, cr.z] } : null;
    },
  })),
  {
    id: 'gokai', label: '生き物：ゴカイ（汽水・海水）', group: 'worm', radius: () => 0.3 * CREATURE_SIZE.gokai,
    make: (c, x, _y, z, _s, k) => {
      const w: Worm = c.worms.spawnDebug(x, z, k, c.lab);
      c.addCreature(w);
      c.addCreature(w.grip2);
      return {
        label: 'ゴカイ',
        drop: () => {
          c.dropCreature(w);
          c.dropCreature(w.grip2);
          c.worms.removeDebug(w);
        },
        pos: () => [w.x[0], w.x[1], w.x[2]],
      };
    },
  },
  {
    id: 'sunamogri', label: '生き物：スナモグリ（汽水・海水。決まった巣穴に 1 匹）', radius: () => 0.3 * CREATURE_SIZE.sunamogri,
    make: (c) => {
      if (!c.buddy.absent) {
        c.toast('スナモグリはもう出ています（1 匹だけ）');
        return null;
      }
      c.buddyTest(true);
      return { label: 'スナモグリ', drop: () => c.buddyTest(false), pos: () => [c.buddy.x, c.buddy.y, c.buddy.z] };
    },
  },
  {
    id: 'sand', label: '砂山（地形・保存を止める）', radius: (size) => FILL.rMin * size * 1.4,
    make: (c, x, y0, z, size) => {
      const D = c.world.dig;
      const g = c.world.contactSurfaceBelow(x, y0, z);
      const r = Math.min(FILL.rMax, Math.max(0.1, FILL.rMin * size));
      D.beginEdit();
      sandClock += 10;
      const res = D.place([x, g, z], [0, 1, 0], sandClock, () => r, [1, 0, 0], Infinity, sandFillEnv(c.world, false));
      // （置いた砂山は、まわりの傾きに従ってこれから少しずつ流れる）
      if (res.changed) sandFlowRef.cur?.activateBox(D.editBox.min, D.editBox.max, 0.05);
      D.endEdit();
      if (!res.changed) return null;
      c.stopSave('テスト用の砂山（地形）を置いた');
      return { label: '砂山', terrain: true };
    },
  },
  {
    id: 'sandDrop', label: '宙から砂を落とす（1.5 m 上から。地形・保存を止める）', radius: (size) => FILL.rMin * size,
    make: (c, x, y0, z, size) => {
      const F = sandFlowRef.cur;
      if (!F) return null;
      const g = c.world.contactSurfaceBelow(x, y0, z);
      const r = Math.min(FILL.rMax, Math.max(0.12, FILL.rStack * size));
      F.launch([x, g + 1.5, z], [0, 0, 0], (4 / 3) * Math.PI * r * r * r * FILL.aboveK, r);
      c.stopSave('テスト用に宙から砂を落とした（地形）');
      return { label: '落とした砂', terrain: true };
    },
  },
  {
    id: 'stir', label: '砂煙り（1 回。強さ = 大きさ × 0.5）', radius: (size) => 0.3 * size,
    make: (c, x, y0, z, size) => {
      const g = c.world.contactSurfaceBelow(x, y0, z);
      stir('test', x, g + 0.02, z, 0.5 * size, { radius: 0.3 * Math.sqrt(size) });
      return { label: '砂煙り', drop: () => {} };
    },
  },
  {
    id: 'stirLong', label: '砂煙り（3 秒続く。強さ = 大きさ × 0.5）', radius: (size) => 0.3 * size,
    make: (c, x, y0, z, size) => {
      const g = c.world.contactSurfaceBelow(x, y0, z);
      stir('test', x, g + 0.02, z, 0.5 * size, { radius: 0.3 * Math.sqrt(size), duration: 3 });
      return { label: '砂煙り', drop: () => {} };
    },
  },
];

/** 引っ掛かりの記録の推定の表示名 */
const STUCK_LABEL: Record<StuckRecord['likely'], string> = { wall: '登れない壁', step: '越えられない段', climb: '壁登り中', air: '空中', unknown: '障害物が見当たらない' };

/** 直近の操作入力と内部状態（10 回 / 秒・最大 300 件 = 30 秒） */
export class DebugLog {
  private readonly buf: unknown[][] = [];
  private t = 0;
  static readonly MAX = 300;
  readonly events: { t: number; e: string }[] = [];
  static readonly COLS = ['t', 'moveX', 'moveY', 'run', 'jump', 'grabR', 'grabL', 'dig', 'focus', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'heading', 'state', 'grounded', 'climbing', 'clawR', 'clawL', 'awakeProps'];

  /** 毎刻み（dt 秒）。0.1 秒ごとに 1 件 */
  tick(dt: number, time: number, row: () => unknown[]) {
    this.t += dt;
    if (this.t < 0.1) return;
    this.t = 0;
    const r = row();
    this.buf.push([+time.toFixed(2), ...r.map((v) => (typeof v === 'number' ? +v.toFixed(3) : typeof v === 'boolean' ? (v ? 1 : 0) : v))]);
    if (this.buf.length > DebugLog.MAX) this.buf.shift();
  }

  event(time: number, e: string) {
    this.events.push({ t: +time.toFixed(2), e });
    if (this.events.length > 50) this.events.shift();
  }

  dump() {
    return { cols: DebugLog.COLS, rows: [...this.buf], events: [...this.events] };
  }
}

/** 「テスト」の欄（生成・削除・一時停止・リセット） */
export class DebugTools {
  readonly spawned: Spawned[] = [];
  private seq = 0;
  private el: HTMLElement | null = null;
  readonly log = new DebugLog();
  /** ゲームの時刻（記録の時刻） */
  time = () => 0;

  constructor(private readonly c: DebugCtx) {}

  private syncProps() {
    this.c.setDebugProps(this.spawned.filter((s) => s.prop).map((s) => s.prop!));
  }

  /** (x, z) から渦巻き状に、半径 r の物がカニ・ほかの物と重ならない所を探す（見つからなければ最後の候補） */
  private findFree(x: number, z: number, y: number, r: number): [number, number] {
    const C = this.c, cr = C.crab;
    let px = x, pz = z;
    for (let k = 0; k < 60; k++) {
      const ring = Math.ceil(Math.sqrt(k)), a = k * 2.4;
      px = clamp(x + Math.cos(a) * ring * r * 1.2, TANK.minX + 0.4, TANK.maxX - 0.4);
      pz = clamp(z + Math.sin(a) * ring * r * 1.2, TANK.minZ + 0.4, TANK.maxZ - 0.4);
      if (Math.hypot(px - cr.x, pz - cr.z) < r + cr.radius + 0.05) continue;
      let hit = false;
      for (const pr of C.props.props) {
        if (pr.fixed || Math.abs(pr.p[1] - y) > 1.5) continue;
        if (Math.hypot(px - pr.p[0], pz - pr.p[2]) < r + pr.rb + 0.03) {
          hit = true;
          break;
        }
      }
      if (!hit &&
          !C.frogs.animals.some(f => C.frogs.active(f) && Math.hypot(px-f.x,pz-f.z) < r + FROG_BODY.width*f.size) &&
          !C.newts.animals.some(f => C.newts.active(f) && Math.hypot(px-f.x,pz-f.z) < r + NEWT_BODY.width*f.size) &&
          !C.tenagas.animals.some(f => C.tenagas.active(f) && Math.hypot(px-f.x,pz-f.z) < r + TENAGA_BODY.half*f.size) &&
          !C.bottomLife.fish.some(f => C.bottomLife.active(f) && Math.hypot(px - f.x, pz - f.z) < r + BOTTOM_BODY[f.kind].width * f.size)) break;
    }
    return [px, pz];
  }

  /** 生成：def を n 個。場所 = (x, z) のまわりの空いた所 */
  spawn(def: SpawnDef, n: number, size: number, at: { x: number; z: number } | null): number {
    const C = this.c, cr = C.crab;
    const ax = at ? at.x : cr.x + Math.sin(cr.heading) * 0.8;
    const az = at ? at.z : cr.z + Math.cos(cr.heading) * 0.8;
    const y0 = at ? Math.max(C.world.groundAt(ax, az), cr.y) + 0.8 : cr.y + 0.8;
    const r = def.radius(size);
    let made = 0;
    for (let i = 0; i < n; i++) {
      // （描く数の余裕を越えない：物は種類ごと、生き物は小魚・エビごと）
      if (def.group && this.spawned.filter((s) => s.group === def.group).length >= DEBUG_EXTRA) {
        C.toast(`${def.label} は同じ種類の物と合わせて ${DEBUG_EXTRA} 個までです`);
        break;
      }
      const [x, z] = def.group === 'fish' ? [ax, az] : this.findFree(ax, az, y0 - 0.8, r);
      const s = def.make(C, x, y0, z, size, this.seq++);
      if (!s) continue;
      s.label = def.label;
      s.group = def.group;
      this.spawned.push(s);
      made++;
    }
    if (made) C.stopLifeRecording('テスト用の生き物・物体の生成');
    this.syncProps();
    this.log.event(this.time(), `spawn ${def.id} ×${made} size ${size}`);
    this.render();
    return made;
  }

  /** 1 つ取り除く（挟んでいる鋏は先に空にする） */
  remove(s: Spawned) {
    const C = this.c;
    if (s.terrain) {
      C.toast('砂山（地形）は「地形を最後の保存へ戻す」で消します');
      return;
    }
    if (s.prop) {
      for (const G of C.grabs) if (G.holding === s.prop) G.consume();
      C.props.remove(s.prop);
    }
    if (s.critter) {
      for (const G of C.grabs) if ((G.holdingCreature as { held?: unknown } | null)?.held === s.critter) G.consume();
      C.life.removeCritter(s.critter);
    }
    if (s.drop) {
      if (s.obj) for (const G of C.grabs) if ((G.holdingCreature as { held?: unknown } | null)?.held === s.obj) G.consume();
      s.drop();
    }
    const i = this.spawned.indexOf(s);
    if (i >= 0) this.spawned.splice(i, 1);
    this.syncProps();
    this.render();
  }

  removeAll() {
    for (const s of [...this.spawned]) if (!s.terrain) this.remove(s);
    this.log.event(this.time(), 'removeAll');
    this.render();
  }

  // ---------------- 画面 ----------------

  mount(el: HTMLElement) {
    this.el = el;
    const opts = SPAWN_DEFS.map((d) => `<option value="${d.id}">${d.label}</option>`).join('');
    el.innerHTML = `
      <div class="db-bar"><button type="button" data-d="pause">一時停止</button><button type="button" data-d="step1">1 コマ</button><button type="button" data-d="step10">10 コマ</button><span class="dbg-run"></span></div>
      <h4 class="dbg-h">生成</h4>
      <div class="db-bar"><select class="dbg-kind">${opts}</select></div>
      <div class="db-bar"><label>個数 <input type="number" class="dbg-n" value="1" min="1" max="20" step="1" style="width:4em"></label>
        <label>大きさ <input type="number" class="dbg-size" value="1" min="0.3" max="3" step="0.1" style="width:4.5em"> 倍</label></div>
      <div class="db-bar"><label><input type="radio" name="dbg-at" value="crab" checked> カニの前</label>
        <label><input type="radio" name="dbg-at" value="pt"> 指定地点</label>
        x <input type="number" class="dbg-x" step="0.1" style="width:4.5em"> z <input type="number" class="dbg-z" step="0.1" style="width:4.5em">
        <button type="button" data-d="here">今の位置</button></div>
      <div class="db-bar"><button type="button" data-d="spawn">生成</button><button type="button" data-d="clear">生成した物をすべて削除</button></div>
      <div class="dbg-list"></div>
      <h4 class="dbg-h">リセット（確認あり）</h4>
      <div class="db-bar"><button type="button" data-d="rcrab">カニを開始地点へ</button><button type="button" data-d="rprops">物を置いた所へ戻す</button><button type="button" data-d="rterrain">地形を最後の保存へ戻す</button></div>
      <div class="dbg-save db-note"></div>
      <h4 class="dbg-h">引っ掛かりの記録</h4>
      <div class="db-bar"><button type="button" data-d="stuck">いまの状態を記録</button><button type="button" data-d="stuckcopy">記録をコピー</button><button type="button" data-d="stuckclear">記録を消す</button></div>
      <div class="dbg-stuck db-note"></div>
      <p class="db-note">移動の入力があるのに ${STUCK_DIAG.t} 秒進めないと自動で記録する（最大 ${STUCK_DIAG.max} 件）。引っ掛かった所でボードを開いて「いまの状態を記録」でも残せる。
      記録は「入出力」の不具合報告の JSON（state.stuck）に入る：位置・向き・体の大きさ・歩き方・入力・接地 / 壁登り・当たり判定の部品ごとの距離と面の向き（体の中心と進む向きの少し先）・
      前の段の高さ・押し戻し / 段の乗り越え / 吸着の回数・水の流れ・鋏の把持。推定（likely）：wall = 登れない壁・step = 越えられない段・climb = 壁登り中・air = 空中・unknown = 障害物が見当たらない（疑わしい）</p>
      <details class="dbg-motion">
        <summary>生き物の移動診断</summary>
        <label>種類 <select class="dbg-motion-kind">${Object.entries(SPECIES).map(([kind,s]) => `<option value="${kind}">${s.name}</option>`).join('')}</select></label>
        <pre class="dbg-motion-rows db-note" style="white-space:pre-wrap"></pre>
      </details>
      <h4 class="dbg-h">負荷の比較</h4>
      <div class="dbg-lcases">${loadCaseHtml()}</div>
      <div class="db-bar"><label>慣らし <select class="dbg-lwarm"><option value="2">2 秒</option><option value="3" selected>3 秒</option><option value="5">5 秒</option></select></label>
        <label>測る <select class="dbg-lmeas"><option value="5" selected>5 秒</option><option value="10">10 秒</option></select></label>
        <label>基準の測り直し <select class="dbg-lrebase"><option value="0">最後だけ</option><option value="3">3 組ごと</option><option value="4" selected>4 組ごと</option></select></label></div>
      <div class="db-bar"><button type="button" data-d="load">測る</button><button type="button" data-d="loadstop">止める</button><button type="button" data-d="loadcopy">結果をコピー</button>
        <button type="button" data-d="lsel-def">標準の組</button><button type="button" data-d="lsel-all">すべて</button><button type="button" data-d="lsel-none">基準だけ</button><span class="dbg-lest db-note"></span></div>
      <pre class="dbg-load db-note" style="white-space:pre;overflow-x:auto;max-height:12em"></pre>
      <p class="db-note">同じ場所・同じ視点で、選んだ組を 1 つずつ切り替え、慣らしてから測る（測る間は操作しない。ボードは小さくなり、自動の画質は止まる。
      測り終えたとき・止めたときは元の設定へ戻す。調整値・プリセットの保存は変えない）。「基準比」は直前の基準との差（− が軽い）。
      GPU の時間を測れない端末（iPhone）は、フレーム時間の差で比べる。スマホの発熱は、スマホで同じ手順を行って比べる（PC の結果だけでは判断しない）。</p>
      <p class="db-note">大きさは物・砂山だけ（生き物は標準の大きさ）。生成した物・生き物は保存しない（水槽の環境に合わない生き物も出せる）。砂山は地形を変えるので、置くと自動保存を止める。
      直近 30 秒の操作と状態は「入出力」の不具合報告に入る。デバッグ表示の入 / 切は「調整」の「デバッグ表示」。</p>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    const num = (s: string, d: number) => {
      const v = Number(q<HTMLInputElement>(s).value);
      return Number.isFinite(v) ? v : d;
    };
    const C = this.c;
    const loadOpts = (): LoadOptions => ({
      ids: [...el.querySelectorAll<HTMLInputElement>('.dbg-lcases input:checked')].map((x) => x.value),
      warm: Number(q<HTMLSelectElement>('.dbg-lwarm').value),
      measure: Number(q<HTMLSelectElement>('.dbg-lmeas').value),
      rebase: Number(q<HTMLSelectElement>('.dbg-lrebase').value),
    });
    const estimate = () => {
      const o = loadOpts();
      q('.dbg-lest').textContent = `約 ${Math.ceil((loadPlan(o).length * (o.warm + o.measure)) / 5) * 5} 秒`;
    };
    el.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).closest('.dbg-lcases, .dbg-lwarm, .dbg-lmeas, .dbg-lrebase')) estimate();
    });
    estimate();
    const confirmDo = (msg: string, f: () => void) => {
      if (window.confirm(msg)) f();
    };
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-d]')?.dataset.d;
      if (!a) return;
      if (a === 'pause') {
        C.setPaused(!C.paused());
        this.log.event(this.time(), C.paused() ? 'pause' : 'resume');
      } else if (a === 'step1' || a === 'step10') {
        if (!C.paused()) C.setPaused(true);
        C.step(a === 'step1' ? 1 : 10);
      } else if (a === 'here') {
        q<HTMLInputElement>('.dbg-x').value = C.crab.x.toFixed(2);
        q<HTMLInputElement>('.dbg-z').value = C.crab.z.toFixed(2);
        q<HTMLInputElement>('input[value="pt"]').checked = true;
      } else if (a === 'spawn') {
        const def = SPAWN_DEFS.find((d) => d.id === q<HTMLSelectElement>('.dbg-kind').value)!;
        const n = clamp(Math.round(num('.dbg-n', 1)), 1, 20);
        const size = clamp(num('.dbg-size', 1), 0.3, 3);
        const pt = q<HTMLInputElement>('input[value="pt"]').checked;
        const at = pt ? { x: num('.dbg-x', C.crab.x), z: num('.dbg-z', C.crab.z) } : null;
        const go = () => {
          const m = this.spawn(def, n, size, at);
          C.toast(m ? `${def.label} を ${m} 個生成しました` : `${def.label} を置けませんでした`);
        };
        if (def.id === 'sand' && !C.saveStopped()) confirmDo('砂山は地形を変えます。置くと自動保存を止めます（「地形を最後の保存へ戻す」で消せます）。置きますか？', go);
        else go();
      } else if (a === 'clear') {
        if (this.spawned.length) confirmDo(`生成した物・生き物 ${this.spawned.filter((s) => !s.terrain).length} 個をすべて削除しますか？`, () => this.removeAll());
      } else if (a === 'rcrab') confirmDo('カニを開始地点へ戻しますか？', () => {
        C.resetCrab();
        this.log.event(this.time(), 'resetCrab');
      });
      else if (a === 'rprops') confirmDo('挟める物・積み木を置いた所へ戻しますか？（積み木の位置は保存されます。生成した物はそのまま）', () => {
        C.resetProps();
        this.log.event(this.time(), 'resetProps');
      });
      else if (a === 'load' && C.loadCompare && !loadStop.running) {
        const pre = q<HTMLPreElement>('.dbg-load');
        pre.textContent = '';
        const o = loadOpts();
        saveLoadIds(o.ids);
        void C.loadCompare(o, (line) => (pre.textContent += `${line}
`)).then(() => C.toast(loadStop.stop ? '負荷の比較を止めました（設定は元へ戻しました）' : '負荷の比較を測り終えました'));
      } else if (a === 'loadstop') loadStop.stop = true;
      else if (a.startsWith('lsel-')) {
        const ids = a === 'lsel-def' ? loadCases().filter((c) => c.def).map((c) => c.id) : a === 'lsel-all' ? loadCases().map((c) => c.id) : [];
        for (const cb of el.querySelectorAll<HTMLInputElement>('.dbg-lcases input')) cb.checked = ids.includes(cb.value);
        estimate();
      } else if (a === 'loadcopy') void navigator.clipboard?.writeText(q<HTMLPreElement>('.dbg-load').textContent ?? '').then(() => C.toast('コピーしました'));
      else if (a === 'stuck') {
        const r = C.crab.captureStuck('manual');
        this.log.event(this.time(), `stuck ${r.likely}`);
        C.toast(`いまの移動の状態を記録しました（推定：${STUCK_LABEL[r.likely]}）`);
      } else if (a === 'stuckcopy') void navigator.clipboard?.writeText(JSON.stringify(C.crab.stuckLog, null, 1)).then(() => C.toast('引っ掛かりの記録をコピーしました'));
      else if (a === 'stuckclear') C.crab.stuckLog.length = 0;
      else if (a === 'rterrain') confirmDo('保存せずに読み込み直し、地形（と最後の保存より後の進捗すべて）を最後の保存の状態へ戻しますか？', () => C.reloadNoSave());
      else if (a.startsWith('move')) {
        const s = this.spawned[Number(a.slice(4))];
        const pt = q<HTMLInputElement>('input[value="pt"]').checked;
        const x = pt ? num('.dbg-x', C.crab.x) : C.crab.x + Math.sin(C.crab.heading)*0.8;
        const z = pt ? num('.dbg-z', C.crab.z) : C.crab.z + Math.cos(C.crab.heading)*0.8;
        if (s?.place && !s.place(x,z)) C.toast('水中の底に空間がある地点を指定してください');
      }
      else if (a.startsWith('rm')) {
        const s = this.spawned[Number(a.slice(2))];
        if (s) this.remove(s);
      }
      this.render();
    });
    this.render();
  }

  /** 欄の書き直し（開いている間 0.25 秒ごと・生成 / 削除のとき） */
  render() {
    const el = this.el;
    if (!el) return;
    const run = el.querySelector('.dbg-run')!;
    const p = this.c.paused();
    run.textContent = p ? '停止中（カメラ・ボードは操作できる）' : '動作中';
    el.querySelector<HTMLButtonElement>('[data-d="pause"]')!.textContent = p ? '再開' : '一時停止';
    const list = el.querySelector('.dbg-list')!;
    const html = this.spawned.length
      ? `<div class="db-note">生成した物 ${this.spawned.length} 個</div>` + this.spawned.map((s, i) => {
        const at = s.prop ? s.prop.p : s.critter ? [s.critter.x, s.critter.y, s.critter.z] : s.pos ? s.pos() : null;
        return `<div class="db-bar">${s.label}${at ? `（${at[0].toFixed(1)}, ${at[2].toFixed(1)}）` : ''}${s.status ? ` ${s.status()}` : ''}${s.place ? ` <button type="button" data-d="move${i}">再配置</button>` : ''}${s.terrain ? '' : ` <button type="button" data-d="rm${i}" title="削除">×</button>`}</div>`;
      }).join('')
      : '';
    if (list.innerHTML !== html) list.innerHTML = html;
    const sv = this.c.saveStopped();
    el.querySelector('.dbg-save')!.textContent = sv ? `自動保存を停止中：${sv}` : '';
    const cr = this.c.crab, L = cr.stuckLog, last = L[L.length - 1];
    const pos = last?.pos as number[] | undefined;
    const st = `進めなかった回数 ${cr.blockCount}・記録 ${L.length} 件${cr.blockedFor > 0 ? `・いま進めない ${cr.blockedFor.toFixed(1)} 秒` : ''}${last && pos ? `・最新：${STUCK_LABEL[last.likely]}（${pos[0]}, ${pos[2]}・${last.why === 'auto' ? '自動' : '手動'}）` : ''}`;
    const se = el.querySelector('.dbg-stuck')!;
    if (se.textContent !== st) se.textContent = st;
    if (el.querySelector<HTMLDetailsElement>('.dbg-motion')?.open) {
      const kind = el.querySelector<HTMLSelectElement>('.dbg-motion-kind')!.value as SpeciesId;
      const rows = el.querySelector('.dbg-motion-rows')!;
      const content = this.motionRows(kind).join('\n') || 'この水槽に表示中の個体はいません';
      if (rows.textContent !== content) rows.textContent = content;
    }
  }

  private obstacle(hit: [number,number,number]) {
    const C = this.c, parts = C.world.contactParts(...hit);
    let best = .6, label = '移動先・段差';
    const labels: Record<string,string> = { sand: '底床', glass: 'ガラス', acrylic: 'アクリル', pipe: '配管', opaque: '設備・壁', deck: '底板', box: '可動物' };
    for (const [name,d] of Object.entries(parts)) {
      if (name === 'contact' || name === 'sandBase' || name === 'sandLatest' || d >= best) continue;
      best = d; label = labels[name] ?? name;
    }
    if (label === '可動物') {
      for (const p of C.props.props) {
        if (Math.hypot(p.p[0]-hit[0],p.p[1]-hit[1],p.p[2]-hit[2]) > p.rb*1.75+.6) continue;
        const d = propSd(p,...C.props.toLocal(p,hit));
        if (Math.abs(d-best) <= .002) { label=p.name; break; }
      }
    }
    return label;
  }

  private motionRows(kind: SpeciesId) {
    const C = this.c, rows: string[] = [];
    const line = (id: string | number, state: string, r?: MovementRecovery, idle = false) => {
      const action = r?.separating ? '重なり解消中' : idle ? '待機中' : r?.detourFor ? '迂回中'
        : r?.blockedFor && r.blockedFor >= 1.25 ? '移動先を確認中' : '通常';
      const target = r?.hit && (!idle || r.separating) ? this.obstacle(r.hit) : '—';
      rows.push(`${id} | ${state} | 停止 ${(idle ? 0 : r?.blockedFor ?? 0).toFixed(1)} 秒 | 接触 ${target} | ${action}${r?.replans ? `・再試行 ${r.replans} 回・復帰 ${r.recovered} 回` : ''}`);
    };
    if (kind === 'frog') for (const f of C.frogs.animals) if (C.frogs.active(f)) {
      line(f.id,f.held ? '把持' : FROG_STATES[f.state],f.contact.recovery,f.held || ['rest','call','breathe','bite'].includes(f.state));
    }
    if (kind === 'newt') for (const f of C.newts.animals) if (C.newts.active(f)) {
      line(f.id,f.held ? '把持' : NEWT_STATES[f.state],f.contact.recovery,f.held || f.state==='rest' || f.state==='breathe');
    }
    if (kind === 'hermit') for (const h of C.hermits.animals) if (C.hermits.active(h)) {
      line(h.id,HERMIT_STATES[h.state],h.contact.recovery,h.state!=='walk' && h.state!=='seek' && h.state!=='naked');
    }
    if (kind === 'tenaga') for (const f of C.tenagas.animals) if (C.tenagas.active(f)) {
      line(f.id,f.held ? '把持' : TENAGA_STATES[f.state],f.contact.recovery,f.held || f.state==='hide' || f.state==='display' || f.state==='eat');
    }
    if (kind === 'loach' || kind === 'catfish') for (const f of C.bottomLife.fish) if (f.kind===kind && C.bottomLife.active(f)) {
      line(f.id,BOTTOM_STATES[f.state],f.recovery,f.state==='rest' || f.state==='burrow');
    }
    if (kind === 'crayfish' && C.cray.present) line(1,CRAY_STATE_LABEL[C.cray.state],C.cray.recovery,C.cray.state==='rest');
    const FISH_ACTS = { school: '群泳', hover: '定位', forage: '採食', rest: '休息', flee: '退避' } as const;
    if (kind === 'fish') C.life.fish.forEach((f,i) => {
      if (C.life.fishOn || f.debug) line(i+1,f.eat ? '食べられた' : C.life.caught.has(f) ? '把持' : f.act==='flee' || f.fear>.15 ? '退避' : FISH_ACTS[f.act ?? 'school'],f.recovery,!!f.eat || C.life.caught.has(f));
    });
    if (kind === 'shrimp') C.life.shrimp.forEach((s,i) => {
      if (C.life.shrimpOn || s.debug) line(i+1,s.eat ? '食べられた' : C.life.caught.has(s) ? '把持'
        : { idle: '休息', walk: '歩行', dart: '退避' }[s.state],s.recovery,!!s.eat || C.life.caught.has(s) || s.state==='idle');
    });
    if (kind === 'gokai') for (const w of C.worms.worms) if (!w.absent) line(w.id,w.life,w.recovery,w.life!=='free' && w.life!=='seek');
    if (kind === 'sunamogri' && !C.buddy.absent) line(1,C.buddy.state,C.buddy.recovery,C.buddy.state!=='walk' && C.buddy.state!=='follow');
    if (kind === 'sawagani') {
      const crab = (name: string, c: CrabController, action: string, rescues: number) => {
        const last = c.stuckLog.at(-1);
        rows.push(`${name} | ${action} | 停止 ${c.blockedFor.toFixed(1)} 秒 | 接触 ${last ? STUCK_LABEL[last.likely] : '—'} | 復帰 ${rescues} 回`);
      };
      crab('操作中',C.crab,CRAB_STATE_LABEL[C.crab.state],0);
      for (const [id,n] of C.lineage.npcs) crab(id,n.ctrl,NPC_MODE_LABEL[n.mode],n.rescues);
      if (C.lineage.mate) crab('繁殖相手',C.lineage.mate.ctrl,NPC_MODE_LABEL[C.lineage.mate.mode],C.lineage.mate.rescues);
    }
    const fresh = kind==='caddis' ? C.fresh.larvae : kind==='mayfly' ? C.fresh.mayflies
      : kind==='snail' ? C.fresh.snails : kind==='planaria' ? C.fresh.planaria : [];
    fresh.forEach((f,i) => {
      if (!C.fresh.active(f)) return;
      const held = C.fresh.caught.has(f);
      const state = { case: '巣にいる', hidden: '隠れている', forage: '探餌', flee: '退避', seek: '物陰へ移動',
        crawl: '這う', hide: '引っ込む', held: '把持', fall: '落下' }[f.state];
      line(i+1,held ? '把持' : state,f.recovery,held || !!f.eat || f.state==='case' || f.state==='hidden' || f.state==='hide');
    });
    return rows;
  }
}

// ---------------- デバッグ表示 ----------------

const C_AWAKE = 'rgba(255,220,80,0.9)', C_SLEEP = 'rgba(170,170,170,0.6)', C_HELD = 'rgba(110,255,140,0.95)';

export class DebugOverlay {
  private readonly cv: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private shown = false;

  constructor(private readonly c: DebugCtx) {
    this.cv = document.createElement('canvas');
    this.cv.id = 'debug-overlay';
    this.cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none';
    document.body.appendChild(this.cv);
    this.g = this.cv.getContext('2d')!;
  }

  draw() {
    const V = DEBUG_VIEW;
    const show = V.colliders || V.claw || V.dig || V.sand || V.ik || V.crabInfo || V.life || V.enemy;
    if (show !== this.shown) {
      this.cv.style.display = show ? 'block' : 'none';
      this.shown = show;
    }
    if (!show) return;
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    const g = this.g;
    g.clearRect(0, 0, W, H);
    g.lineWidth = 1.2;
    g.font = '11px system-ui, sans-serif';
    if (V.colliders) this.colliders();
    if (V.claw) this.claw();
    if (V.dig) this.dig();
    if (V.sand) this.sandKinds();
    if (V.ik) this.ik();
    if (V.life) this.life();
    if (V.crabInfo) this.crabInfo();
    if (V.enemy && this.c.enemyDraw) this.c.enemyDraw(this.drawer);
  }

  private readonly drawer: DebugDraw = {
    poly: (pts, color, close) => this.poly(pts, color, close),
    ring: (x, y, z, r, color, axis, n) => this.ring(x, y, z, r, color, axis, n),
    sphere: (p, r, color) => this.sphere(p, r, color),
    label: (p, text, color) => this.label(p, text, color),
    dot: (p, color, r) => this.dot(p, color, r),
  };

  // 投影した点を線でつなぐ（後ろに回った点で切る）
  private poly(pts: readonly (readonly number[])[], color: string, close = false) {
    const g = this.g, P = this.c.project;
    g.strokeStyle = color;
    g.beginPath();
    let pen = false;
    const list = close ? [...pts, pts[0]] : pts;
    for (const p of list) {
      const s = P(p[0], p[1], p[2]);
      if (!s) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(s.x, s.y);
      else g.moveTo(s.x, s.y);
      pen = true;
    }
    g.stroke();
  }

  /** 水平の輪（axis = 'y'）・縦の輪 */
  private ring(x: number, y: number, z: number, r: number, color: string, axis: 'x' | 'y' | 'z' = 'y', n = 28) {
    const pts: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r;
      pts.push(axis === 'y' ? [x + u, y, z + v] : axis === 'x' ? [x, y + u, z + v] : [x + u, y + v, z]);
    }
    this.poly(pts, color, true);
  }

  /** 球（3 つの輪） */
  private sphere(p: readonly number[], r: number, color: string) {
    this.ring(p[0], p[1], p[2], r, color, 'y', 20);
    this.ring(p[0], p[1], p[2], r, color, 'x', 20);
    this.ring(p[0], p[1], p[2], r, color, 'z', 20);
  }

  private label(p: readonly number[], text: string, color = 'rgba(255,255,255,0.9)') {
    const s = this.c.project(p[0], p[1], p[2]);
    if (!s) return;
    const g = this.g;
    g.fillStyle = 'rgba(0,0,0,0.55)';
    const w = g.measureText(text).width;
    g.fillRect(s.x + 4, s.y - 12, w + 6, 14);
    g.fillStyle = color;
    g.fillText(text, s.x + 7, s.y - 1);
  }

  private dot(p: readonly number[], color: string, r = 3.5) {
    const s = this.c.project(p[0], p[1], p[2]);
    if (!s) return;
    this.g.fillStyle = color;
    this.g.beginPath();
    this.g.arc(s.x, s.y, r, 0, Math.PI * 2);
    this.g.fill();
  }

  private near(x: number, z: number, r: number) {
    const cr = this.c.crab;
    return Math.hypot(x - cr.x, z - cr.z) < r;
  }

  private colliders() {
    const C = this.c, cr = C.crab;
    this.sphere([cr.x, cr.y + cr.radius, cr.z], cr.radius, 'rgba(120,200,255,0.9)');
    for (const pr of C.props.props) {
      if (!this.near(pr.p[0], pr.p[2], pr.fixed ? 12 : 6)) continue;
      const col = pr.held ? C_HELD : pr.awake ? C_AWAKE : C_SLEEP;
      const [a, b, c] = pr.semi, q = pr.q;
      const w = (lx: number, ly: number, lz: number) => {
        const r = qrot(q, lx, ly, lz);
        return [pr.p[0] + r[0], pr.p[1] + r[1], pr.p[2] + r[2]];
      };
      if (pr.box) {
        const k = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(([i, j, l]) => w(i * a, j * b, l * c));
        this.poly([k[0], k[1], k[2], k[3]], col, true);
        this.poly([k[4], k[5], k[6], k[7]], col, true);
        for (let i = 0; i < 4; i++) this.poly([k[i], k[i + 4]], col);
      } else {
        // 楕円体：体の座標の 3 つの輪
        for (const ax of [0, 1, 2]) {
          const pts: number[][] = [];
          for (let i = 0; i < 16; i++) {
            const t = (i / 16) * Math.PI * 2, u = Math.cos(t), v = Math.sin(t);
            pts.push(ax === 0 ? w(0, u * b, v * c) : ax === 1 ? w(u * a, 0, v * c) : w(u * a, v * b, 0));
          }
          this.poly(pts, col, true);
        }
      }
    }
  }

  private claw() {
    const C = this.c, rig = C.rig, cr = C.crab, focus = C.focusOn();
    const reach = focus ? CLAW_TUNE.focusReach : CLAW_TUNE.grabReach;
    for (const [tip, name] of [[rig.anchor, 'R'], [rig.anchorL, 'L']] as const) {
      this.sphere(tip, reach, 'rgba(110,255,170,0.7)');
      this.dot(tip, 'rgba(110,255,170,0.95)');
      this.label(tip, `${name} 挟める ${reach.toFixed(2)}m${focus ? '（集中）' : ''}`);
    }
    this.ring(cr.x, cr.y + 0.05, cr.z, CLAW_TUNE.assistR, 'rgba(110,255,170,0.35)');
    C.grabs.forEach((G, i) => {
      const h = G.held;
      if (h) this.label(i ? rig.anchorL : rig.anchor, `  挟んでいる：${(h as { name?: string }).name ?? '生き物'}`, C_HELD);
    });
  }

  private dig() {
    const C = this.c, cr = C.crab, A = cr.digAim;
    const cy = cr.y + cr.radius;
    this.ring(cr.x, cy, cr.z, DIG.reach, 'rgba(255,170,80,0.8)');
    this.ring(cr.x, cy, cr.z, FILL.reach, 'rgba(255,230,120,0.5)');
    this.label([cr.x + DIG.reach, cy, cr.z], `掘る ${DIG.reach.toFixed(2)}m / 盛る ${FILL.reach.toFixed(2)}m`);
    if (A.active) {
      const r = A.tool === 'fill' ? (A.fillR || FILL.rMin) : DIG.rMin;
      this.sphere(A.p, r, A.tool === 'fill' ? (A.fillOk ? 'rgba(255,230,120,0.9)' : 'rgba(255,90,80,0.9)') : A.hit ? 'rgba(255,170,80,0.9)' : 'rgba(200,200,200,0.6)');
      this.label(A.p, `${A.tool === 'fill' ? `盛る r ${r.toFixed(2)}${A.fillWhy ? ` ×${A.fillWhy}` : ''}` : `掘る ${A.material}${A.hit ? '' : '（届かない）'}`}`);
    }
  }

  /** 盛った砂山の性質（通常 = 黄・固めた = 水色）。近い物から 80 個まで */
  private sandKinds() {
    const C = this.c, cr = C.crab, P = C.world.dig.prims;
    let loose = 0, fixed = 0, shown = 0;
    for (let i = P.length - 1; i >= 0 && shown < 80; i--) {
      const p = P[i];
      if (!p.fill || p.gone) continue;
      const c = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2];
      if (Math.hypot(c[0] - cr.x, c[1] - cr.y, c[2] - cr.z) > 4) continue;
      shown++;
      if (p.fixed) fixed++;
      else loose++;
      const col = p.fixed ? 'rgba(120,220,255,0.85)' : 'rgba(255,225,110,0.85)';
      this.ring(c[0], c[1], c[2], p.r, col, 'y', 14);
      if (Math.hypot(p.b[0] - p.a[0], p.b[2] - p.a[2]) > 0.02) this.poly([p.a, p.b], col);
      this.dot(c, col, 2.5);
    }
    const S = SAND_STATS;
    const F = sandFlowRef.cur, Q = STIR_STATS;
    this.label([cr.x, cr.y + 0.9, cr.z], `盛った砂（4m）通常 ${loose}・固めた ${fixed}｜転がった ${S.rolled}・崩れた ${S.collapses}・止まる所 最大 ${S.maxRestMs.toFixed(1)}ms`);
    this.label([cr.x, cr.y + 1.15, cr.z], `流れる砂：再評価 ${F?.active.size ?? 0}・移動 ${F?.packets.length ?? 0}・着地待ち ${F?.waiting ?? 0}・補正 ${(F?.pool ?? 0).toFixed(3)} m³｜流れた ${S.slides}・落ちた ${S.falls}・底砂の縁 ${S.slumps}・最大 ${S.maxFlowMs.toFixed(1)}ms`);
    this.label([cr.x, cr.y + 1.4, cr.z], `砂煙り：出した ${Q.shown}/${Q.events}・底砂なし ${Q.noSubstrate}・粒 ${Q.grains}・濁り ${Q.clouds}・${Q.lastMs.toFixed(2)}ms`);
  }

  private ik() {
    const C = this.c, rig = C.rig;
    const sides = [
      { sh: rig.shoulder, an: rig.anchor, pi: rig.pinch, f: rig.focusR, err: rig.reachErr, n: 'R' },
      { sh: rig.shoulderL, an: rig.anchorL, pi: rig.pinchL, f: rig.focusL, err: rig.reachErrL, n: 'L' },
    ];
    for (const s of sides) {
      this.poly([s.sh, s.an], 'rgba(255,255,255,0.85)');
      this.poly([s.sh, s.pi], 'rgba(120,220,255,0.85)');
      this.dot(s.sh, 'rgba(255,255,255,0.9)', 3);
      this.dot(s.an, 'rgba(255,255,255,0.95)');
      this.dot(s.pi, 'rgba(120,220,255,0.95)');
      this.sphere(s.sh, ARM_REACH, 'rgba(180,220,255,0.3)');
      if (s.f.w > 0.01) {
        this.dot(s.f.p, 'rgba(255,160,60,0.95)', 4.5);
        this.poly([s.pi, s.f.p], 'rgba(255,160,60,0.7)');
      }
      this.label(s.sh, `${s.n} 届かない ${s.err.toFixed(3)}m`);
    }
  }

  private life() {
    const C = this.c, L = C.life, cr = C.crab, R = 7;
    for (const f of C.newts.animals) if (C.newts.active(f) && this.near(f.x,f.z,R)) {
      this.label([f.x,f.y+.16,f.z], `アカハライモリ・${f.held ? '抵抗' : NEWT_STATES[f.state]}`);
    }
    for (const h of C.hermits.animals) if (C.hermits.active(h) && this.near(h.x,h.z,R)) {
      this.label([h.x,h.y+.12,h.z], `ホンヤドカリ・${HERMIT_STATES[h.state]}${h.shell ? `・殻 ${shellFit(h, h.shell).toFixed(2)}` : ''}`);
    }
    for (const f of C.tenagas.animals) if (C.tenagas.active(f) && this.near(f.x,f.z,R)) {
      this.label([f.x,f.y+.16,f.z], `テナガエビ・${f.held ? '抵抗' : TENAGA_STATES[f.state]}`);
    }
    for (const f of C.frogs.animals) if (C.frogs.active(f) && this.near(f.x,f.z,R)) {
      this.label([f.x,f.y+.16,f.z], `トウキョウダルマガエル・${f.held ? '抵抗' : FROG_STATES[f.state]}`);
    }
    for (const f of C.bottomLife.fish) if (C.bottomLife.active(f) && Math.hypot(f.x-cr.x,f.z-cr.z) < R) {
      this.label([f.x, f.y + 0.15, f.z], `${SPECIES[f.kind].name}・${BOTTOM_STATES[f.state]}`);
    }
    for (const f of L.fish) {
      if (!this.near(f.x, f.z, R) || f.eat?.gone) continue;
      this.ring(f.x, f.y, f.z, LIFE_TUNE.fleeFish, f.fear > 0.05 ? 'rgba(255,110,90,0.55)' : 'rgba(150,200,255,0.25)', 'y', 20);
      if (f.fear > 0.05) this.label([f.x, f.y, f.z], `逃げる ${f.fear.toFixed(2)}`, 'rgba(255,150,130,1)');
    }
    for (const s of L.shrimp) {
      if (!this.near(s.x, s.z, R) || s.eat?.gone) continue;
      this.ring(s.x, s.y + 0.03, s.z, LIFE_TUNE.fleeShrimp, s.state === 'dart' ? 'rgba(255,110,90,0.7)' : 'rgba(150,200,255,0.4)', 'y', 20);
      this.label([s.x, s.y + 0.1, s.z], `エビ ${s.state}${(s.alertT ?? 0) > 0 ? ` 気づき ${(s.alertT ?? 0).toFixed(1)}s` : ''}`);
    }
    for (const w of C.worms.worms) {
      if (w.gone || w.absent) continue;
      const m = w.nb > 0 ? w.mouth : w.head();
      if (!this.near(m[0], m[2], 9)) continue;
      this.ring(m[0], m[1] + 0.03, m[2], WORM_TUNE.alertR, 'rgba(255,200,120,0.55)');
      this.ring(m[0], m[1] + 0.03, m[2], WORM_TUNE.touchR, 'rgba(255,110,90,0.7)');
      this.label([m[0], m[1] + 0.15, m[2]], `ゴカイ ${w.life}${w.held ? '（挟まれている）' : ''}`);
    }
    const B = C.buddy;
    if (B && !B.absent && this.near(B.burrow[0], B.burrow[2], 12)) {
      this.ring(B.burrow[0], B.burrow[1] + 0.05, B.burrow[2], BUDDY_TUNE.peekR, 'rgba(200,160,255,0.35)', 'y', 40);
      this.ring(B.burrow[0], B.burrow[1] + 0.05, B.burrow[2], BUDDY_TUNE.actR, 'rgba(200,160,255,0.7)');
      this.label([B.burrow[0], B.burrow[1] + 0.3, B.burrow[2]], `スナモグリ ${B.found ? B.mode : '巣穴'}`);
    }
    // 淡水の小さな生き物：状態と警戒の範囲（カワニナ = 引っ込む距離）
    const F = C.fresh;
    for (const c of F.all()) {
      if (!F.active(c) || !this.near(c.x, c.z, R)) continue;
      if (c.kind === 'snail') this.ring(c.x, c.y, c.z, FRESH_TUNE.snailAlertR, c.state === 'hide' ? 'rgba(255,110,90,0.6)' : 'rgba(150,220,180,0.35)', 'y', 16);
      this.label([c.x, c.y + 0.12, c.z], `${SPECIES[c.kind].name} ${c.state}${c.kind === 'planaria' ? ` ${c.size.toFixed(2)}` : ''}`);
    }
    void cr;
  }

  private crabInfo() {
    const cr = this.c.crab, g = this.g;
    const sp = Math.hypot(cr.vx, cr.vz);
    const lines = [
      `位置 ${cr.x.toFixed(2)}, ${cr.y.toFixed(2)}, ${cr.z.toFixed(2)}（${cr.region}）`,
      `速度 ${cr.vx.toFixed(2)}, ${cr.vy.toFixed(2)}, ${cr.vz.toFixed(2)}（水平 ${sp.toFixed(2)} m/秒）`,
      `向き ${((cr.heading * 180) / Math.PI).toFixed(0)}°`,
      `登攀 ${cr.climbing ? cr.clinging ? 'しがみつき' : '登攀中' : '脚の張り付きなし'}・面 ${cr.climbAngle.toFixed(0)}°・残り ${cr.clingLeft.toFixed(2)} 秒${cr.ceilingPermitted ? '・天井歩行許可' : ''}`,
      `状態 ${CRAB_STATE_LABEL[cr.state] ?? cr.state}${cr.grounded ? '・接地' : '・空中'}${cr.climbing ? '・壁 / 天井' : ''}${this.c.focusOn() ? '・集中モード' : ''}`,
      `道具 ${cr.tool === 'fill' ? '盛る' : '掘る'}・手持ちの砂 ${cr.sandHeld.toFixed(2)}${this.c.paused() ? '・一時停止中' : ''}`,
      `進めない ${cr.blockedFor > 0 ? `${cr.blockedFor.toFixed(1)} 秒` : '—'}（これまで ${cr.blockCount} 回・記録 ${cr.stuckLog.length} 件）`,
    ];
    g.font = '12px ui-monospace, monospace';
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 14;
    const x = 8, y = Math.round(this.cv.clientHeight * 0.32);
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(x, y, w, lines.length * 16 + 8);
    g.fillStyle = 'rgba(230,255,240,0.95)';
    lines.forEach((l, i) => g.fillText(l, x + 7, y + 17 + i * 16));
    // 向きの矢印（足元）
    this.poly([[cr.x, cr.y + 0.02, cr.z], [cr.x + Math.sin(cr.heading) * 0.5, cr.y + 0.02, cr.z + Math.cos(cr.heading) * 0.5]], 'rgba(230,255,240,0.95)');
    this.poly([[cr.x, cr.y + 0.04, cr.z], [cr.x + cr.vx * 0.3, cr.y + 0.04 + cr.vy * 0.3, cr.z + cr.vz * 0.3]], 'rgba(255,120,200,0.95)');
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}


// ---------------- 負荷の比較：組の選択（選んだ組はこの端末に覚える） ----------------
const LOAD_KEY = 'ppp-aqua:loadIds';

function savedLoadIds(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(LOAD_KEY) ?? 'null') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

function saveLoadIds(ids: string[]) {
  try {
    localStorage.setItem(LOAD_KEY, JSON.stringify(ids));
  } catch {
    /* 覚えられなくても測れる */
  }
}

function loadCaseHtml(): string {
  const saved = savedLoadIds();
  const groups = new Map<string, string[]>();
  for (const c of loadCases()) {
    if (c.id === 'base') continue;
    const on = saved ? saved.includes(c.id) : c.def;
    const g = groups.get(c.group) ?? [];
    g.push(`<label style="display:inline-block;margin-right:.8em"><input type="checkbox" value="${c.id}"${on ? ' checked' : ''}> ${c.label}</label>`);
    groups.set(c.group, g);
  }
  return [...groups].map(([g, l]) => `<div class="db-note"><b>${g}</b>：${l.join('')}</div>`).join('');
}
