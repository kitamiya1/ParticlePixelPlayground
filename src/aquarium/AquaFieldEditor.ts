// フィールドの確認・編集（2026-12-04。開発用設定ボードの「フィールド」の欄。開発者モードのときだけ）。
// 設計の考え方：docs/aquarium/field-design.md、使い方と制限：docs/aquarium/field-editor/report.md。
// - 確認：ゲームを一時停止し、カニの操作と別のカメラ（自由 / 上・正面・背面・左右、透視 / 正投影）で見る。断面（近い切り取り面）・
//   分類ごとの表示 / 非表示・選んだ物の非表示 / 透過（枠線）・当たり判定の形・格子・寸法・2 点の距離。
// - 編集：画面で直接選ぶ / 一覧から選ぶ → ギズモ（TransformControls）または数値で移動・回転・拡大、複製・削除・Undo / Redo。
//   編集は下書き（AquaField の FieldLayout。localStorage）に入り、岩・流木・家具は元の三角形を隠して編集後の位置に写した影を描く
//   （見た目は同じ三角形。当たり判定の形は「当たり判定」で確認）。配管は折れ線と内径の下書きを線で示す。
// - 反映：「反映してプレイ」で下書きを組み立てに使って読み込み直す（見た目・当たり判定・水草・光がすべて配置データから作り直される）。
//   その間は自動保存を止める（通常のセーブデータは変わらない）。「通常のプレイへ戻る」で標準の配置に戻る。

import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { clamp } from '../core/math';
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import {
  boxCenter, FIELD, FIELD_RANGES, FIELD_STANDARD, FIELD_START_KEY, FIELD_TEST_KEY, isIdent, mapPoint, parseLayout, PIPE_BASE, saveDraft, loadDraft,
  xfBox, xfInverse, xfMatrix, xfOf, type BoxLike, type FieldEquipKey, type FieldLayout, type FieldMeshKind, type FieldStart, type FieldXf, type M34, type V3,
} from './AquaField';
import { EQUIP_TUNE, LIGHT_Z, BAG } from './AquaEquip';
import { GROWTH_TUNE, MOLT_AT } from './AquaGrowth';
import { CABINET, RACK, sdBox, sdTilted, type Box, type TiltPart } from './AquariumStand';
import { SPIRE_TOP, TANK, type AquariumWorld } from './AquariumWorld';
import type { AquariumRenderer } from './AquariumRenderer';

type Kind = 'rock' | 'wood' | 'box' | 'cyl' | 'door' | 'tilt' | 'pipe' | 'equip';

interface FObj {
  id: string;
  label: string;
  cat: string;
  kind: Kind;
  /** 基準点（標準の外接箱の中心） */
  pivot: V3;
  /** 標準の外接箱 */
  baseBox: BoxLike;
  /** 標準の座標での距離関数（選ぶ・当たり判定の形） */
  sd: (x: number, y: number, z: number) => number;
  /** 組み立てに使った変換（null = まだ組み立てに無い下書きの複製） */
  applied: FieldXf | null;
  /** 見た目の三角形の範囲の ID（下書きの複製は元の物） */
  rangeId: string;
  /** 回転できる軸・拡大できるか */
  rot: [boolean, boolean, boolean];
  scale: boolean;
}

export interface FieldCtx {
  view: AquariumRenderer;
  world: AquariumWorld;
  canvas: HTMLCanvasElement;
  crabPos(): V3;
  /** いまの体の半径と、成長の段階 0 の半径 */
  crabRadius(): { now: number; base: number };
  molts(): number;
  soft(): number;
  gamePose(): { pos: readonly number[]; target: readonly number[] };
  setPaused(on: boolean): void;
  paused(): boolean;
  reloadNoSave(): void;
  toast(msg: string): void;
  saveFile(text: string, name: string): Promise<boolean>;
  equip: { light: { refresh(): void; box: Box }; bag: { box: Box }; resetBag(): void };
}

const CAT_ORDER = ['岩', '流木', '配管', '濾過槽の中身', '水槽台', '台の中', '裏の棚', '部屋の家具', '別の水槽', '設備（調整値）'];

const LABEL: Record<string, string> = {
  cave: '洞窟の岩', pillar: '水中の岩の柱', step: '低い平らな岩', shore: '汀線の岩', ledge1: '陸の足場 1', ledge2: '陸の足場 2', ledge3: '陸の足場 3', landfront: '陸の手前の岩',
  cliff: '滝の崖', summit: '滝の頂上の岩', spire: '頂上の尖った岩', plateau: '浅瀬の高台', mossball1: '苔玉 1', mossball2: '苔玉 2', mossball3: '苔玉 3', mossball4: '苔玉 4',
  log: '斜めの流木', branchy: '枝分かれの流木', hollowlog: '中空の倒木', hut: '流木の小屋',
  step1: '段の箱 1', step2: '段の箱 2', step3: '段の箱 3', step4: '段の箱 4', step5: '段の箱 5', step6: '段の箱 6',
  floor: '台の底板', left: '台の左の板', right: '台の右の板', back: '台の奥の板', rail: '扉の上の桟', doorL: '左の扉', doorM: '中の扉', doorR: '右の扉（開）',
  sponge1: 'スポンジ 1', sponge2: 'スポンジ 2', wool: 'ウールマット', spongeWall: 'スポンジの壁', basket1: 'ろ材かご 1', basket2: 'ろ材かご 2', basket3: 'ろ材かご 3',
  basket3_1: 'かごの段 1', basket3_2: 'かごの段 2', basket5: '奥の低いかご', wool2: '帰り道の段 1', wool3: '帰り道の段 2', basketR1: '帰り道のかご 1', basketR2: '帰り道のかご 2', basketR3: '帰り道のかご 3',
  pump: 'ポンプ', motor: 'モーター', rug: 'ラグ', books1: '本の山', books2: '本の山（上）', carton: '段ボール箱', bucket: 'バケツ', foodcan: 'エサの缶',
  rackTop: '棚の天板', rackMid: '棚の中段', rackPost: '棚の柱', foodBag: '棚の上のエサの袋', rackBox: '棚の箱', ramp: '立てかけた板', doormat: '足ふき', magazine: '雑誌',
  powerStrip: '電源タップ', plug: 'プラグ（ポンプ）', plug2: 'プラグ（照明）', tank2Stand: '別の水槽の台', tank2Sand: '別の水槽の砂', tank2Rock: '別の水槽の岩', tank2Rock2: '別の水槽の岩 2',
};

function catOf(kind: Kind, name: string, look?: string): string {
  if (kind === 'rock') return '岩';
  if (kind === 'wood') return '流木';
  if (kind === 'pipe') return '配管';
  if (kind === 'equip') return '設備（調整値）';
  if (look === 'cabinet' || look === 'door') return '水槽台';
  if (look === 'sponge' || look === 'wool' || look === 'basket' || look === 'pump') return '濾過槽の中身';
  if (name.startsWith('step') || look === 'strip' || look === 'plug') return '台の中';
  if (look === 'rack' || look === 'bag' || name === 'rackBox') return '裏の棚';
  if (name.startsWith('tank2')) return '別の水槽';
  return '部屋の家具';
}

const labelOf = (name: string) => {
  const [base, n] = name.split('~');
  return (LABEL[base] ?? base) + (n ? `（複製 ${n}）` : '');
};

const f2 = (v: number) => (Math.abs(v) < 5e-3 ? '0' : v.toFixed(2));

function m4(m: M34): THREE.Matrix4 {
  return new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
}

function sdCylY(x: number, y: number, z: number, cx: number, cz: number, r: number, y0: number, y1: number): number {
  const dx = Math.hypot(x - cx, z - cz) - r;
  const dy = Math.max(y0 - y, y - y1);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}

function sdSegs(x: number, y: number, z: number, pts: V3[], r: number): number {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const l2 = bx * bx + by * by + bz * bz || 1;
    const t = clamp(((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / l2, 0, 1);
    d = Math.min(d, Math.hypot(x - a[0] - bx * t, y - a[1] - by * t, z - a[2] - bz * t));
  }
  return d - r;
}

/** レイと箱（入る距離・出る距離。当たらなければ null） */
function rayBox(o: THREE.Vector3, d: THREE.Vector3, b: BoxLike): [number, number] | null {
  let t0 = -Infinity, t1 = Infinity;
  const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(dd[k]) < 1e-9) {
      if (oo[k] < b.min[k] || oo[k] > b.max[k]) return null;
      continue;
    }
    let a = (b.min[k] - oo[k]) / dd[k], c = (b.max[k] - oo[k]) / dd[k];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
  }
  return t1 >= Math.max(t0, 0) ? [Math.max(t0, 0), t1] : null;
}

export class FieldEditor {
  active = false;
  private draft: FieldLayout = loadDraft();
  private undoS: string[] = [];
  private redoS: string[] = [];
  private objs: FObj[] = [];
  private byId = new Map<string, FObj>();
  private sel: FObj | null = null;
  /** 配管の選んだ点（−1 = 管ぜんたい） */
  private pipePt = -1;
  /** 表示だけ隠す・透過（枠線）にする物（配置データには入らない） */
  private viewHidden = new Set<string>();
  private xray = new Set<string>();
  private ghosts = new Map<string, THREE.Mesh[]>();
  private wires = new Map<string, THREE.Mesh[]>();
  private origIdx = new Map<FieldMeshKind, Uint32Array | Uint16Array>();
  private hiddenNow = new Set<string>();
  // カメラ
  private cam = { target: new THREE.Vector3(0, 5, 0), yaw: 0.5, pitch: 0.45, dist: 42, ortho: false, cut: 0 };
  private readonly camP = new THREE.PerspectiveCamera(50, 1, 0.05, 900);
  private readonly camO = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 900);
  private readonly ovP = new THREE.PerspectiveCamera();
  private readonly ovO = new THREE.OrthographicCamera();
  private readonly tc: TransformControls;
  private readonly handle = new THREE.Object3D();
  private readonly grid = new THREE.GridHelper(80, 80, 0x7fd8c8, 0x3a6a64);
  private readonly selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd040);
  private collWire: THREE.LineSegments | null = null;
  private collOn = true;
  private allBoxes: THREE.Group | null = null;
  private pipeView = new THREE.Group();
  private measure: { mode: 'off' | 'measure' | 'start'; pts: V3[]; line: THREE.Line | null } = { mode: 'off', pts: [], line: null };
  private start: FieldStart = { molts: undefined, soft: undefined };
  private el: HTMLElement | null = null;
  private wasPaused = false;
  private catVis: Record<string, boolean> = {};
  private infoT = 0;
  private dims: { w: number; h: number; d: number; top: number; bottom: number } | null = null;

  constructor(private readonly C: FieldCtx) {
    this.ovP.copy(this.camP);
    this.tc = new TransformControls(this.ovP, C.canvas);
    this.tc.enabled = false;
    this.tc.size = 0.9;
    this.tc.setSpace('world');
    const helper = this.tc.getHelper();
    helper.visible = false;
    this.handle.visible = false;
    C.view.overlay.add(helper, this.handle, this.grid, this.selBox, this.pipeView);
    this.grid.visible = false;
    this.selBox.visible = false;
    (this.grid.material as THREE.Material).depthTest = false;
    (this.selBox.material as THREE.Material).depthTest = false;
    this.tc.addEventListener('mouseDown', () => this.pushUndo());
    this.tc.addEventListener('objectChange', () => this.fromHandle());
    this.tc.addEventListener('mouseUp', () => {
      this.afterEquipDrag();
      this.commit();
    });
    this.bindPointer();
    this.bindKeys();
    if (FIELD.start) this.start = { ...FIELD.start };
  }

  // ---------------- 物の一覧 ----------------

  private appliedEntry(id: string) {
    return FIELD.layout.objects[id] ?? FIELD.layout.clones.find((c) => c.id === id);
  }

  private buildList() {
    const W = this.C.world, S = W.stand;
    const list: FObj[] = [];
    const all6: [boolean, boolean, boolean] = [true, true, true];
    for (const [kind, arr] of [['rock', W.rocks], ['wood', W.woods]] as const) {
      for (const r of arr) {
        if (!r.fid || !r.base) continue;
        list.push({ id: r.fid, label: labelOf(r.name), cat: catOf(kind, r.name), kind, pivot: r.base.pivot, baseBox: r.base.box, sd: r.base.sdf, applied: xfOf(this.appliedEntry(r.fid)), rangeId: r.fid, rot: all6, scale: true });
      }
    }
    for (const p of S.opaque) {
      if (!p.fid) continue;
      const a = xfOf(this.appliedEntry(p.fid));
      const c = boxCenter(p).map((v, k) => v - a.t[k]) as V3;
      const h = [0, 1, 2].map((k) => (p.max[k] - p.min[k]) / 2 / (Math.abs(a.s[k]) || 1));
      const bb: Box = { min: [c[0] - h[0], c[1] - h[1], c[2] - h[2]], max: [c[0] + h[0], c[1] + h[1], c[2] + h[2]] };
      list.push({ id: p.fid, label: labelOf(p.name), cat: catOf('box', p.name, p.look), kind: 'box', pivot: c, baseBox: bb, sd: (x, y, z) => sdBox(x, y, z, bb), applied: a, rangeId: p.fid, rot: [false, false, false], scale: true });
    }
    for (const p of S.cyls) {
      if (!p.fid) continue;
      const a = xfOf(this.appliedEntry(p.fid));
      const cx = p.c[0] - a.t[0], cz = p.c[1] - a.t[2], cy = (p.y0 + p.y1) / 2 - a.t[1];
      const r = p.r / (Math.abs(a.s[0]) || 1), hh = (p.y1 - p.y0) / 2 / (Math.abs(a.s[1]) || 1);
      list.push({ id: p.fid, label: labelOf(p.name), cat: catOf('cyl', p.name, p.look), kind: 'cyl', pivot: [cx, cy, cz], baseBox: { min: [cx - r, cy - hh, cz - r], max: [cx + r, cy + hh, cz + r] }, sd: (x, y, z) => sdCylY(x, y, z, cx, cz, r, cy - hh, cy + hh), applied: a, rangeId: p.fid, rot: [false, false, false], scale: true });
    }
    for (const p of S.oriented) {
      if (!p.fid) continue;
      const a = xfOf(this.appliedEntry(p.fid));
      const c: V3 = [p.c[0] - a.t[0], p.c[1] - a.t[1], p.c[2] - a.t[2]];
      const half = p.half.map((v, k) => v / (Math.abs(a.s[k]) || 1));
      const rot = p.rot - (a.r[1] * Math.PI) / 180;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const sd = (x: number, y: number, z: number) => {
        const dx = x - c[0], dz = z - c[2];
        return sdBox(dx * cs - dz * sn, y - c[1], dx * sn + dz * cs, { min: [-half[0], -half[1], -half[2]], max: [half[0], half[1], half[2]] });
      };
      const ex = Math.abs(cs) * half[0] + Math.abs(sn) * half[2], ez = Math.abs(sn) * half[0] + Math.abs(cs) * half[2];
      list.push({ id: p.fid, label: labelOf(p.name), cat: catOf('door', p.name, p.look), kind: 'door', pivot: c, baseBox: { min: [c[0] - ex, c[1] - half[1], c[2] - ez], max: [c[0] + ex, c[1] + half[1], c[2] + ez] }, sd, applied: a, rangeId: p.fid, rot: [false, true, false], scale: true });
    }
    for (const p of S.tilted) {
      if (!p.fid) continue;
      const a = xfOf(this.appliedEntry(p.fid));
      const base: TiltPart = { ...p, c: [p.c[0] - a.t[0], p.c[1] - a.t[1], p.c[2] - a.t[2]], half: p.half.map((v, k) => v / (Math.abs(a.s[k]) || 1)) as V3, rot: p.rot + (a.r[2] * Math.PI) / 180 };
      const cs = Math.abs(Math.cos(base.rot)), sn = Math.abs(Math.sin(base.rot));
      const ex = cs * base.half[0] + sn * base.half[1], ey = sn * base.half[0] + cs * base.half[1];
      list.push({ id: p.fid, label: labelOf(p.name), cat: catOf('tilt', p.name, p.look), kind: 'tilt', pivot: base.c, baseBox: { min: [base.c[0] - ex, base.c[1] - ey, base.c[2] - base.half[2]], max: [base.c[0] + ex, base.c[1] + ey, base.c[2] + base.half[2]] }, sd: (x, y, z) => sdTilted(x, y, z, base), applied: a, rangeId: p.fid, rot: [false, false, true], scale: true });
    }
    for (const name of Object.keys(PIPE_BASE)) {
      const pts = this.pipePts(name);
      const bb = this.ptsBox(pts, 0.6);
      list.push({ id: `pipe:${name}`, label: PIPE_BASE[name].label, cat: '配管', kind: 'pipe', pivot: boxCenter(bb), baseBox: bb, sd: (x, y, z) => sdSegs(x, y, z, this.pipePts(name), this.pipeInner(name) + 0.08), applied: null, rangeId: '', rot: [false, false, false], scale: false });
    }
    const L = this.C.equip.light, B = this.C.equip.bag;
    list.push({ id: 'equip:light', label: '水槽の照明', cat: '設備（調整値）', kind: 'equip', pivot: boxCenter(L.box), baseBox: L.box, sd: (x, y, z) => sdBox(x, y, z, L.box), applied: null, rangeId: '', rot: [false, false, false], scale: false });
    list.push({ id: 'equip:bag', label: '台の中のエサの袋（置き場所）', cat: '設備（調整値）', kind: 'equip', pivot: boxCenter(B.box), baseBox: B.box, sd: (x, y, z) => sdBox(x, y, z, B.box), applied: null, rangeId: '', rot: [false, false, false], scale: false });
    const have = new Set(list.map((o) => o.id));
    // 下書きだけの複製（まだ組み立てに無い）：元の物の形と三角形で影を描く
    for (const c of this.draft.clones) {
      if (have.has(c.id)) continue;
      const src = list.find((o) => o.id === c.src);
      if (!src || src.kind === 'pipe' || src.kind === 'equip') continue;
      list.push({ ...src, id: c.id, label: `${src.label}（複製・未反映）`, applied: src.applied, rangeId: src.rangeId });
      have.add(c.id);
    }
    this.objs = list;
    this.byId = new Map(list.map((o) => [o.id, o]));
  }

  private pipePts(name: string): V3[] {
    return this.draft.pipes[name]?.pts ?? FIELD.layout.pipes[name]?.pts ?? PIPE_BASE[name].pts;
  }

  private pipeInner(name: string): number {
    return this.draft.pipes[name]?.inner ?? FIELD.layout.pipes[name]?.inner ?? PIPE_BASE[name].inner;
  }

  private ptsBox(pts: V3[], m: number): Box {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k] - m);
      max[k] = Math.max(max[k], p[k] + m);
    }
    return { min, max };
  }

  // ---------------- 下書き ----------------

  private isClone(id: string) {
    return id.includes('~');
  }

  private draftEntry(id: string) {
    return this.isClone(id) ? this.draft.clones.find((c) => c.id === id) : this.draft.objects[id];
  }

  private dxf(o: FObj): FieldXf {
    return xfOf(this.draftEntry(o.id));
  }

  private deleted(o: FObj): boolean {
    if (this.isClone(o.id)) return !this.draft.clones.some((c) => c.id === o.id);
    return !!this.draft.objects[o.id]?.deleted;
  }

  private setXf(o: FObj, x: FieldXf) {
    const clean = (v: V3, d: number) => (v.every((q) => Math.abs(q - d) < 1e-6) ? undefined : (v.map((q) => Math.round(q * 1000) / 1000) as V3));
    const e = { t: clean(x.t, 0), r: clean(x.r, 0), s: clean(x.s, 1) };
    if (this.isClone(o.id)) {
      const c = this.draft.clones.find((q) => q.id === o.id);
      if (c) Object.assign(c, e);
    } else {
      const prev = this.draft.objects[o.id];
      const n = { ...e, deleted: prev?.deleted };
      if (!n.t && !n.r && !n.s && !n.deleted) delete this.draft.objects[o.id];
      else this.draft.objects[o.id] = n;
    }
  }

  private pushUndo() {
    this.undoS.push(JSON.stringify(this.draft));
    if (this.undoS.length > 120) this.undoS.shift();
    this.redoS.length = 0;
  }

  /** 操作の区切り：下書きを保存し、表示を整える */
  private commit() {
    saveDraft(this.draft);
    this.buildCollWire();
    this.renderPanel();
  }

  private change(fn: () => void) {
    this.pushUndo();
    fn();
    this.refreshAll();
    this.commit();
  }

  undo() {
    const s = this.undoS.pop();
    if (!s) return this.C.toast('元に戻す操作はありません');
    this.redoS.push(JSON.stringify(this.draft));
    this.draft = parseLayout(s);
    this.refreshAll();
    this.commit();
  }

  redo() {
    const s = this.redoS.pop();
    if (!s) return this.C.toast('やり直す操作はありません');
    this.undoS.push(JSON.stringify(this.draft));
    this.draft = parseLayout(s);
    this.refreshAll();
    this.commit();
  }

  // ---------------- 見た目（三角形の範囲を隠す・影を描く・枠線） ----------------

  private orig(kind: FieldMeshKind): Uint32Array | Uint16Array {
    let o = this.origIdx.get(kind);
    if (!o) {
      o = (this.C.view.fieldMeshes[kind].geometry.getIndex()!.array as Uint32Array | Uint16Array).slice();
      this.origIdx.set(kind, o);
    }
    return o;
  }

  private setRangeHidden(id: string, on: boolean) {
    if (this.hiddenNow.has(id) === on) return;
    on ? this.hiddenNow.add(id) : this.hiddenNow.delete(id);
    for (const r of FIELD_RANGES.get(id) ?? []) {
      const attr = this.C.view.fieldMeshes[r.mesh].geometry.getIndex()!;
      const arr = attr.array as Uint32Array;
      const o = this.orig(r.mesh);
      if (on) arr.fill(0, r.i0, r.i0 + r.n);
      else arr.set(o.subarray(r.i0, r.i0 + r.n), r.i0);
      attr.needsUpdate = true;
    }
  }

  /** 物の三角形を写したメッシュ（同じ材質）。wire = 重ね描きの枠線 */
  private copyMeshes(rangeId: string, wire: boolean): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const r of FIELD_RANGES.get(rangeId) ?? []) {
      const src = this.C.view.fieldMeshes[r.mesh];
      const g = new THREE.BufferGeometry();
      if (wire) g.setAttribute('position', src.geometry.getAttribute('position'));
      else for (const [k, a] of Object.entries(src.geometry.attributes)) g.setAttribute(k, a);
      g.setIndex(new THREE.BufferAttribute(this.orig(r.mesh).slice(r.i0, r.i0 + r.n), 1));
      const mat = wire ? new THREE.MeshBasicMaterial({ color: 0x9ff3ff, wireframe: true, transparent: true, opacity: 0.35, depthTest: false }) : (src.material as THREE.Material);
      const m = new THREE.Mesh(g, mat);
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      out.push(m);
    }
    return out;
  }

  private ghostMatrix(o: FObj): THREE.Matrix4 {
    const d = m4(xfMatrix(this.dxf(o), o.pivot));
    return o.applied ? d.multiply(m4(xfInverse(o.applied, o.pivot))) : d;
  }

  private moved(o: FObj): boolean {
    if (!o.applied) return false;
    const a = o.applied, d = this.dxf(o);
    return [0, 1, 2].some((k) => Math.abs(a.t[k] - d.t[k]) > 1e-6 || Math.abs(a.r[k] - d.r[k]) > 1e-6 || Math.abs(a.s[k] - d.s[k]) > 1e-6);
  }

  private sync(o: FObj) {
    if (o.kind === 'pipe' || o.kind === 'equip') return;
    const draftOnly = o.rangeId !== o.id;
    const del = this.deleted(o), hid = this.viewHidden.has(o.id), xr = this.xray.has(o.id);
    const mv = this.moved(o) || draftOnly;
    if (!draftOnly) this.setRangeHidden(o.id, del || hid || xr || mv);
    const M = this.ghostMatrix(o);
    // 影（編集後の位置の三角形）
    const showGhost = this.active && !del && !hid && !xr && mv;
    let g = this.ghosts.get(o.id);
    if (showGhost) {
      if (!g) this.ghosts.set(o.id, (g = this.copyMeshes(o.rangeId, false)));
      for (const m of g) {
        m.matrix.copy(M);
        m.matrixWorld.copy(M);
        if (!m.parent) this.C.view.meshScene.add(m);
      }
    } else if (g) for (const m of g) m.removeFromParent();
    // 透過（枠線）
    let w = this.wires.get(o.id);
    if (this.active && xr && !del && !hid) {
      if (!w) this.wires.set(o.id, (w = this.copyMeshes(o.rangeId, true)));
      for (const m of w) {
        m.matrix.copy(M);
        m.matrixWorld.copy(M);
        if (!m.parent) this.C.view.overlay.add(m);
      }
    } else if (w) for (const m of w) m.removeFromParent();
  }

  private refreshAll() {
    this.buildList();
    // 一覧から消えた物の影を片付ける
    for (const [id, g] of this.ghosts) if (!this.byId.has(id)) for (const m of g) m.removeFromParent();
    for (const [id, g] of this.wires) if (!this.byId.has(id)) for (const m of g) m.removeFromParent();
    for (const o of this.objs) this.sync(o);
    if (this.sel) this.sel = this.byId.get(this.sel.id) ?? null;
    this.placeHandle();
    this.drawPipes();
    this.buildCollWire();
    if (this.allBoxes) this.showAllBoxes(true);
  }

  // ---------------- 選択・ギズモ ----------------

  select(o: FObj | null, pt = -1) {
    this.sel = o;
    this.pipePt = pt;
    this.dims = null;
    this.placeHandle();
    this.drawPipes();
    this.buildCollWire();
    this.renderPanel();
  }

  private gizmoMode: 'translate' | 'rotate' | 'scale' = 'translate';

  setMode(m: 'translate' | 'rotate' | 'scale') {
    this.gizmoMode = m;
    this.placeHandle();
    this.renderPanel();
  }

  private placeHandle() {
    const o = this.sel, tc = this.tc;
    const helper = tc.getHelper();
    if (!o || !this.active || (o.kind !== 'pipe' && o.kind !== 'equip' && this.deleted(o))) {
      tc.detach();
      helper.visible = false;
      this.selBox.visible = false;
      return;
    }
    const h = this.handle;
    let mode = this.gizmoMode;
    if (o.kind === 'pipe') {
      const pts = this.pipePts(o.id.slice(5));
      const p = this.pipePt >= 0 ? pts[this.pipePt] : boxCenter(this.ptsBox(pts, 0));
      h.position.set(p[0], p[1], p[2]);
      h.rotation.set(0, 0, 0);
      h.scale.set(1, 1, 1);
      mode = 'translate';
    } else if (o.kind === 'equip') {
      const b = o.id === 'equip:light' ? this.C.equip.light.box : this.C.equip.bag.box;
      const c = boxCenter(b);
      h.position.set(c[0], c[1], c[2]);
      h.rotation.set(0, 0, 0);
      h.scale.set(1, 1, 1);
      mode = 'translate';
    } else {
      const x = this.dxf(o);
      h.position.set(o.pivot[0] + x.t[0], o.pivot[1] + x.t[1], o.pivot[2] + x.t[2]);
      h.rotation.set((x.r[0] * Math.PI) / 180, (x.r[1] * Math.PI) / 180, (x.r[2] * Math.PI) / 180, 'XYZ');
      h.scale.set(x.s[0], x.s[1], x.s[2]);
      if (mode === 'rotate' && !o.rot.some(Boolean)) mode = 'translate';
      if (mode === 'scale' && !o.scale) mode = 'translate';
    }
    h.updateMatrixWorld(true);
    tc.setMode(mode);
    tc.showX = tc.showY = tc.showZ = true;
    if (mode === 'rotate') [tc.showX, tc.showY, tc.showZ] = o.rot;
    if (o.id === 'equip:bag') tc.showY = false;
    if (o.id === 'equip:light') tc.showZ = false;
    if (tc.object !== h) tc.attach(h);
    helper.visible = true;
    this.updateSelBox();
  }

  private updateSelBox() {
    const o = this.sel;
    if (!o) return;
    const b = this.curBox(o);
    this.selBox.box.min.set(b.min[0], b.min[1], b.min[2]);
    this.selBox.box.max.set(b.max[0], b.max[1], b.max[2]);
    this.selBox.visible = this.active;
    if (this.grid.visible) this.grid.position.y = Math.max(-20, b.min[1]);
  }

  /** いまの（下書きの）外接箱 */
  private curBox(o: FObj): BoxLike {
    if (o.kind === 'pipe') return this.ptsBox(this.pipePts(o.id.slice(5)), this.pipeInner(o.id.slice(5)) + 0.08);
    if (o.kind === 'equip') return o.id === 'equip:light' ? this.C.equip.light.box : this.C.equip.bag.box;
    return xfBox(o.baseBox, xfMatrix(this.dxf(o), o.pivot));
  }

  /** ギズモを動かした：下書きへ写す */
  private fromHandle() {
    const o = this.sel;
    if (!o) return;
    const h = this.handle;
    if (o.kind === 'pipe') {
      const name = o.id.slice(5);
      const pts = this.pipePts(name).map((p) => [...p] as V3);
      const r3 = (v: number) => Math.round(v * 1000) / 1000;
      if (this.pipePt >= 0) pts[this.pipePt] = [r3(h.position.x), r3(h.position.y), r3(h.position.z)];
      else {
        const c = boxCenter(this.ptsBox(this.pipePts(name), 0));
        const d = [h.position.x - c[0], h.position.y - c[1], h.position.z - c[2]];
        for (const p of pts) for (let k = 0; k < 3; k++) p[k] = r3(p[k] + d[k]);
      }
      this.draft.pipes[name] = { ...this.draft.pipes[name], pts };
      this.drawPipes();
      this.updateSelBox();
      return;
    }
    if (o.kind === 'equip') {
      const T = EQUIP_TUNE as Record<FieldEquipKey, number> & typeof EQUIP_TUNE;
      const set = (k: FieldEquipKey, v: number) => {
        T[k] = Math.round(v * 1000) / 1000;
        this.draft.equip[k] = T[k];
      };
      if (o.id === 'equip:light') {
        set('lightX', h.position.x);
        // （照明の箱は脚を含む：下端 = ガラスの上縁、上端 = 下面 + 厚み。中心 = (縁 + 下面 + 厚み) / 2）
        set('lightY', h.position.y * 2 - TANK.topY - EQUIP_TUNE.lightH);
        this.C.equip.light.refresh();
      } else {
        set('bagX', h.position.x - BAG.W / 2);
        set('bagZ', h.position.z - BAG.D / 2);
      }
      this.updateSelBox();
      return;
    }
    const prev = this.dxf(o);
    const t: V3 = [h.position.x - o.pivot[0], h.position.y - o.pivot[1], h.position.z - o.pivot[2]];
    const e = new THREE.Euler().setFromQuaternion(h.quaternion, 'XYZ');
    const deg = [e.x, e.y, e.z].map((v) => (v * 180) / Math.PI);
    const r: V3 = [0, 1, 2].map((k) => (o.rot[k] ? deg[k] : prev.r[k])) as V3;
    let s: V3 = o.scale ? [h.scale.x, h.scale.y, h.scale.z] : prev.s;
    if (o.kind === 'cyl') s = [s[0], s[1], s[0]];
    s = s.map((v) => Math.max(0.05, v)) as V3;
    this.setXf(o, { t, r, s });
    this.sync(o);
    this.updateSelBox();
    if (this.collWire) this.collWire.matrix.copy(m4(xfMatrix(this.dxf(o), o.pivot)));
    this.collWire?.matrixWorld.copy(this.collWire.matrix);
    this.infoT = 0;
  }

  // ---------------- 当たり判定の形・配管・全体の枠 ----------------

  private buildCollWire() {
    if (this.collWire) {
      this.collWire.removeFromParent();
      this.collWire.geometry.dispose();
      this.collWire = null;
    }
    const o = this.sel;
    if (!o || !this.active || !this.collOn || o.kind === 'pipe' || o.kind === 'equip' || this.deleted(o)) return;
    const b = o.baseBox;
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    const mb = new MeshBuilder();
    surfaceNets(o.sd, { min: [...b.min] as V3, max: [...b.max] as V3 }, Math.max(0.1, size / 30), mb, (x, y, z, nx, ny, nz) => mb.vertex(x, y, z, nx, ny, nz, 0, 0, 0, 0, 0));
    const tm = mb.finish();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tm.pos, 3));
    g.setIndex(new THREE.BufferAttribute(tm.index, 1));
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: 0xff7a5a, transparent: true, opacity: 0.22, depthTest: false }));
    g.dispose();
    wire.matrixAutoUpdate = false;
    wire.matrix.copy(m4(xfMatrix(this.dxf(o), o.pivot)));
    wire.matrixWorld.copy(wire.matrix);
    wire.frustumCulled = false;
    this.collWire = wire;
    this.C.view.overlay.add(wire);
    // 実寸（当たり判定の形の外接箱）
    const M = xfMatrix(this.dxf(o), o.pivot);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < tm.pos.length; i += 3) {
      const p = mapPoint(M, tm.pos[i], tm.pos[i + 1], tm.pos[i + 2]);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k]);
        max[k] = Math.max(max[k], p[k]);
      }
    }
    if (Number.isFinite(min[0])) this.dims = { w: max[0] - min[0], h: max[1] - min[1], d: max[2] - min[2], top: max[1], bottom: min[1] };
  }

  private drawPipes() {
    const G = this.pipeView;
    for (const c of [...G.children]) {
      c.removeFromParent();
      ((c as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.dispose();
    }
    if (!this.active) return;
    for (const name of Object.keys(PIPE_BASE)) {
      const pts = this.pipePts(name);
      const sel = this.sel?.id === `pipe:${name}`;
      const changed = JSON.stringify(pts) !== JSON.stringify(FIELD.layout.pipes[name]?.pts ?? PIPE_BASE[name].pts) || this.pipeInner(name) !== (FIELD.layout.pipes[name]?.inner ?? PIPE_BASE[name].inner);
      if (!sel && !changed) continue;
      const col = changed ? 0xffa040 : 0x66e0ff;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true }));
      G.add(line);
      const R = this.pipeInner(name);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]);
        const len = a.distanceTo(b);
        if (len < 1e-4) continue;
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.3, depthTest: false }));
        cyl.position.copy(a).add(b).multiplyScalar(0.5);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        G.add(cyl);
      }
      if (sel) pts.forEach((p, i) => {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: i === this.pipePt ? 0xffe060 : 0xffffff, depthTest: false }));
        s.position.set(...p);
        G.add(s);
      });
    }
  }

  private showAllBoxes(on: boolean) {
    if (this.allBoxes) {
      this.allBoxes.removeFromParent();
      this.allBoxes.traverse((c) => (c as THREE.LineSegments).geometry?.dispose());
      this.allBoxes = null;
    }
    if (!on || !this.active) return;
    const g = new THREE.Group();
    for (const o of this.objs) {
      if (o.kind !== 'pipe' && o.kind !== 'equip' && this.deleted(o)) continue;
      const b = this.curBox(o);
      const h = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)), 0x8090ff);
      (h.material as THREE.Material).depthTest = false;
      (h.material as THREE.Material).transparent = true;
      (h.material as THREE.LineBasicMaterial).opacity = 0.35;
      g.add(h);
    }
    this.allBoxes = g;
    this.C.view.overlay.add(g);
  }

  // ---------------- カメラ ----------------

  private frame(lowW: number, lowH: number, cw: number, ch: number) {
    const v = this.cam;
    const dir = new THREE.Vector3(Math.sin(v.yaw) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(v.yaw) * Math.cos(v.pitch));
    const pos = v.target.clone().addScaledVector(dir, v.dist);
    const aspect = lowW / lowH;
    let cam: THREE.PerspectiveCamera | THREE.OrthographicCamera, ov: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    if (v.ortho) {
      const hh = v.dist * Math.tan((25 * Math.PI) / 180);
      const c = this.camO;
      c.left = -hh * aspect;
      c.right = hh * aspect;
      c.top = hh;
      c.bottom = -hh;
      c.near = v.cut > 0 ? v.cut : -400;
      c.far = 900;
      cam = c;
      ov = this.ovO;
    } else {
      const c = this.camP;
      c.aspect = aspect;
      c.near = v.cut > 0 ? v.cut : 0.05;
      c.far = 900;
      cam = c;
      ov = this.ovP;
    }
    cam.position.copy(pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(v.target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    (ov as THREE.PerspectiveCamera).copy(cam as THREE.PerspectiveCamera);
    ov.setViewOffset(lowW, lowH, (lowW - cw) / 2, (lowH - ch) / 2, cw, ch);
    ov.updateProjectionMatrix();
    ov.updateMatrixWorld();
    if (this.tc.camera !== ov) this.tc.camera = ov;
    return { cam, overlay: ov };
  }

  setView(v: 'free' | 'top' | 'front' | 'back' | 'left' | 'right') {
    const c = this.cam;
    const P = { top: [0, Math.PI / 2 - 1e-3], front: [0, 0], back: [Math.PI, 0], left: [-Math.PI / 2, 0], right: [Math.PI / 2, 0], free: [0.5, 0.45] } as const;
    [c.yaw, c.pitch] = P[v];
    this.renderPanel();
  }

  private focusOn(b: BoxLike) {
    const c = boxCenter(b);
    this.cam.target.set(c[0], c[1], c[2]);
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    this.cam.dist = clamp(size * 2.2, 2, 160);
  }

  private bindPointer() {
    const cv = this.C.canvas;
    const pts = new Map<number, { x: number; y: number }>();
    let down: { x: number; y: number; t: number; btn: number; moved: boolean } | null = null;
    let pinch = 0;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (this.tc.dragging || this.tc.axis) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      down = { x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button, moved: false };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      cv.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.active || !pts.has(e.pointerId) || this.tc.dragging) return;
      const p = pts.get(e.pointerId)!;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
      const c = this.cam;
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) c.dist = clamp(c.dist * (pinch / d), 0.5, 300);
        pinch = d;
        this.pan(dx / 2, dy / 2);
      } else if (down && (down.btn === 2 || down.btn === 1 || e.shiftKey)) this.pan(dx, dy);
      else {
        c.yaw -= dx * 0.008;
        c.pitch = clamp(c.pitch + dy * 0.008, -Math.PI / 2 + 1e-3, Math.PI / 2 - 1e-3);
      }
    });
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      pinch = 0;
      if (down && !down.moved && pts.size === 0 && performance.now() - down.t < 500 && down.btn === 0) this.click(e.clientX, e.clientY);
      if (pts.size === 0) down = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => {
      if (!this.active) return;
      this.cam.dist = clamp(this.cam.dist * Math.exp(e.deltaY * 0.0012), 0.5, 300);
      e.preventDefault();
    }, { passive: false });
    cv.addEventListener('contextmenu', (e) => this.active && e.preventDefault());
  }

  private pan(dx: number, dy: number) {
    const c = this.cam;
    const right = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
    const upv = new THREE.Vector3(-Math.sin(c.pitch) * Math.sin(c.yaw), Math.cos(c.pitch), -Math.sin(c.pitch) * Math.cos(c.yaw));
    const k = c.dist * 0.0016;
    c.target.addScaledVector(right, -dx * k).addScaledVector(upv, dy * k);
  }

  private ray(cx: number, cy: number): THREE.Ray {
    const r = this.C.canvas.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)), this.tc.camera);
    return rc.ray;
  }

  /** 画面のクリック：物を選ぶ（距離・開始位置のときは面の点） */
  private click(cx: number, cy: number) {
    const ray = this.ray(cx, cy);
    if (this.measure.mode !== 'off') {
      const p = this.surfaceHit(ray);
      if (!p) return this.C.toast('面に当たりませんでした');
      if (this.measure.mode === 'start') {
        this.start.pos = [p[0], p[1] + 0.3, p[2]];
        this.measure.mode = 'off';
        this.C.toast(`開始位置：(${p.map(f2).join(', ')})`);
      } else {
        this.measure.pts.push(p);
        if (this.measure.pts.length > 2) this.measure.pts = [p];
        this.drawMeasure();
      }
      this.renderPanel();
      return;
    }
    // 物の距離関数を、レイの当たる外接箱の物だけでたどる
    const cand: { o: FObj; inv: M34 | null; k: number; t0: number; t1: number }[] = [];
    for (const o of this.objs) {
      if (o.kind !== 'pipe' && o.kind !== 'equip' && (this.deleted(o) || this.viewHidden.has(o.id))) continue;
      const hit = rayBox(ray.origin, ray.direction, this.curBox(o));
      if (!hit) continue;
      const x = o.kind === 'pipe' || o.kind === 'equip' ? null : this.dxf(o);
      cand.push({ o, inv: x ? xfInverse(x, o.pivot) : null, k: x ? Math.min(...x.s.map(Math.abs)) : 1, t0: hit[0], t1: hit[1] });
    }
    if (!cand.length) return this.select(null);
    let t = Math.min(...cand.map((c) => c.t0));
    const tEnd = Math.max(...cand.map((c) => c.t1));
    const O = ray.origin, D = ray.direction;
    for (let i = 0; i < 700 && t <= tEnd; i++) {
      const x = O.x + D.x * t, y = O.y + D.y * t, z = O.z + D.z * t;
      let best = Infinity, bo: FObj | null = null;
      for (const c of cand) {
        if (t < c.t0 - 0.05 || t > c.t1 + 0.05) continue;
        const d = c.inv ? c.o.sd(...mapPoint(c.inv, x, y, z)) * c.k : c.o.sd(x, y, z);
        if (d < best) {
          best = d;
          bo = c.o;
        }
      }
      if (bo && best < 0.01 + t * 0.002) {
        // 配管は近い角を選ぶ
        let pt = -1;
        if (bo.kind === 'pipe' && this.sel === bo) {
          const pts = this.pipePts(bo.id.slice(5));
          let bd = 0.8;
          pts.forEach((p, j) => {
            const dd = Math.hypot(p[0] - x, p[1] - y, p[2] - z);
            if (dd < bd) {
              bd = dd;
              pt = j;
            }
          });
        }
        return this.select(bo, pt);
      }
      t += Math.max(best === Infinity ? 0.2 : best * 0.8, 0.008);
    }
    this.select(null);
  }

  /** レイが当たる面（組み立て済みの当たり判定 contactSolid） */
  private surfaceHit(ray: THREE.Ray): V3 | null {
    const W = this.C.world, O = ray.origin, D = ray.direction;
    let t = 0;
    for (let i = 0; i < 900 && t < 400; i++) {
      const x = O.x + D.x * t, y = O.y + D.y * t, z = O.z + D.z * t;
      const d = W.contactSolid(x, y, z);
      if (d < 0.01) return [x, y, z];
      t += Math.max(d * 0.85, 0.01);
    }
    return null;
  }

  private drawMeasure() {
    const M = this.measure;
    if (M.line) {
      M.line.removeFromParent();
      M.line.geometry.dispose();
      M.line = null;
    }
    if (!this.active || !M.pts.length) return;
    const pts = M.pts.length === 1 ? [M.pts[0], [M.pts[0][0], M.pts[0][1] + 0.4, M.pts[0][2]] as V3] : M.pts;
    M.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0xfff27a, depthTest: false }));
    this.C.view.overlay.add(M.line);
  }

  // ---------------- 開始・終了 ----------------

  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    const V = this.C.view;
    document.body.classList.toggle('aq-field', on);
    if (on) {
      this.wasPaused = this.C.paused();
      this.C.setPaused(true);
      // ゲームのカメラの位置から始める
      const P = this.C.gamePose();
      const tg = new THREE.Vector3(P.target[0], P.target[1], P.target[2]);
      const d = new THREE.Vector3(P.pos[0], P.pos[1], P.pos[2]).sub(tg);
      this.cam.target.copy(tg);
      this.cam.dist = clamp(d.length(), 2, 200);
      this.cam.yaw = Math.atan2(d.x, d.z);
      this.cam.pitch = Math.asin(clamp(d.y / (d.length() || 1), -0.99, 0.99));
      V.fieldView = { frame: (a, b, c, e) => this.frame(a, b, c, e) };
      this.tc.enabled = true;
      this.refreshAll();
    } else {
      V.fieldView = null;
      this.tc.enabled = false;
      this.tc.detach();
      this.tc.getHelper().visible = false;
      this.selBox.visible = false;
      this.grid.visible = false;
      this.showAllBoxes(false);
      // 下書きの影・隠した範囲は確認中だけ（終わると組み立て済みのフィールドに戻す）
      for (const g of [...this.ghosts.values(), ...this.wires.values()]) for (const m of g) m.removeFromParent();
      for (const id of [...this.hiddenNow]) this.setRangeHidden(id, false);
      this.buildCollWire();
      this.drawPipes();
      this.drawMeasure();
      this.setCatVis(true);
      this.C.setPaused(this.wasPaused);
    }
    this.renderPanel();
  }

  private setCatVis(reset = false) {
    const V = this.C.view, F = V.fieldMeshes, v = (k: string) => reset || this.catVis[k] !== false;
    F.terrain.visible = v('terrain');
    F.pebbles.visible = v('terrain');
    F.rocks.visible = v('rocks');
    F.woods.visible = v('woods');
    F.frame.visible = v('frame');
    F.room.visible = v('room');
    F.stand.visible = v('stand');
    F.led.visible = v('stand');
    F.outer.visible = v('outer');
    V.surfel.scene.visible = v('plants');
    V.alphaScene.visible = v('water');
    V.fxScene.visible = v('fx');
  }

  // ---------------- テストの反映 ----------------

  private applyAndPlay() {
    saveDraft(this.draft);
    try {
      sessionStorage.setItem(FIELD_TEST_KEY, '1');
      sessionStorage.setItem(FIELD_START_KEY, JSON.stringify(this.start));
    } catch {
      return this.C.toast('このブラウザではテストを始められません（sessionStorage が使えません）');
    }
    this.C.reloadNoSave();
  }

  private backToNormal() {
    try {
      sessionStorage.removeItem(FIELD_TEST_KEY);
      sessionStorage.removeItem(FIELD_START_KEY);
    } catch {
      /* 無視 */
    }
    this.C.reloadNoSave();
  }

  private pendingCount(): number {
    const base = FIELD.layout;
    let n = 0;
    const ids = new Set([...Object.keys(base.objects), ...Object.keys(this.draft.objects)]);
    for (const id of ids) if (JSON.stringify(base.objects[id] ?? null) !== JSON.stringify(this.draft.objects[id] ?? null)) n++;
    if (JSON.stringify(base.clones) !== JSON.stringify(this.draft.clones)) n++;
    if (JSON.stringify(base.pipes) !== JSON.stringify(this.draft.pipes)) n++;
    if (JSON.stringify(base.equip) !== JSON.stringify(this.draft.equip)) n++;
    return n;
  }

  // ---------------- キー ----------------

  private bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT')) return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      let used = true;
      if (ctrl && k === 'z') e.shiftKey ? this.redo() : this.undo();
      else if (ctrl && k === 'y') this.redo();
      else if (ctrl && k === 'd') this.duplicate();
      else if (ctrl) used = false;
      else if (k === 'w') this.setMode('translate');
      else if (k === 'e') this.setMode('rotate');
      else if (k === 'r') this.setMode('scale');
      else if (k === 'f' && this.sel) this.focusOn(this.curBox(this.sel));
      else if (k === 'g') this.toggleGrid();
      else if (k === 'delete' || k === 'backspace') this.remove();
      else if (k === 'escape') this.select(null);
      else used = false;
      if (used) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  private toggleGrid() {
    this.grid.visible = !this.grid.visible;
    this.grid.position.y = this.sel ? Math.max(-20, this.curBox(this.sel).min[1]) : TANK.floorY;
    this.renderPanel();
  }

  // ---------------- 操作 ----------------

  private duplicate() {
    const o = this.sel;
    if (!o || o.kind === 'pipe' || o.kind === 'equip') return this.C.toast('複製できるのは岩・流木・家具・設備の箱です（配管・照明は除く）');
    const src = o.rangeId !== o.id ? this.draft.clones.find((c) => c.id === o.id)?.src ?? o.rangeId : o.id.split('~')[0];
    const srcObj = this.byId.get(src);
    let n = 1;
    while (this.byId.has(`${src}~${n}`) || this.draft.clones.some((c) => c.id === `${src}~${n}`)) n++;
    const x = this.dxf(o);
    const id = `${src}~${n}`;
    const b = this.curBox(o);
    const shift = Math.max(0.6, (b.max[0] - b.min[0]) * 0.6);
    // （複製の変換は元の物の基準点から。元の物を動かした分も引き継ぐ）
    const base = srcObj ? srcObj.pivot : o.pivot;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const t: V3 = [r3(o.pivot[0] + x.t[0] - base[0] + shift), r3(o.pivot[1] + x.t[1] - base[1]), r3(o.pivot[2] + x.t[2] - base[2])];
    this.change(() => this.draft.clones.push({ id, src, t, r: isIdent({ ...x, t: [0, 0, 0], s: [1, 1, 1] }) ? undefined : x.r, s: x.s.every((v) => v === 1) ? undefined : x.s }));
    const c = this.byId.get(id);
    if (c) this.select(c);
  }

  private remove() {
    const o = this.sel;
    if (!o || o.kind === 'pipe' || o.kind === 'equip') return this.C.toast('配管・設備は消せません（配管は点を減らす・設備は位置を変えられます）');
    this.change(() => {
      if (this.isClone(o.id)) this.draft.clones = this.draft.clones.filter((c) => c.id !== o.id);
      else this.draft.objects[o.id] = { ...this.draft.objects[o.id], deleted: true };
    });
  }

  private restoreObj(o: FObj) {
    this.change(() => {
      if (o.kind === 'pipe') delete this.draft.pipes[o.id.slice(5)];
      else if (o.kind === 'equip') {
        const keys: FieldEquipKey[] = o.id === 'equip:light' ? ['lightX', 'lightY', 'lightW'] : ['bagX', 'bagZ'];
        for (const k of keys) delete this.draft.equip[k];
      } else if (this.isClone(o.id)) {
        const c = this.draft.clones.find((q) => q.id === o.id);
        if (c) Object.assign(c, { t: undefined, r: undefined, s: undefined });
      } else delete this.draft.objects[o.id];
    });
  }

  private setNum(o: FObj, field: 't' | 'r' | 's', k: number, v: number) {
    if (!Number.isFinite(v)) return;
    this.change(() => {
      const x = this.dxf(o);
      const n: FieldXf = { t: [...x.t], r: [...x.r], s: [...x.s] };
      if (field === 's') v = Math.max(0.05, v);
      n[field][k] = v;
      if (o.kind === 'cyl' && field === 's' && k === 0) n.s[2] = v;
      this.setXf(o, n);
    });
  }

  // ---------------- 表示の欄 ----------------

  mount(el: HTMLElement) {
    this.el = el;
    el.classList.add('fe');
    this.renderPanel();
  }

  tick() {
    this.infoT -= 1;
    if (this.infoT > 0 || !this.el) return;
    this.infoT = 15;
    const info = this.el.querySelector('.fe-info');
    if (info) info.textContent = this.infoText();
  }

  private infoText(): string {
    const o = this.sel;
    const L: string[] = [];
    if (o) {
      const b = this.curBox(o);
      if (o.kind === 'pipe') {
        const name = o.id.slice(5), pts = this.pipePts(name);
        let len = 0;
        for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
        L.push(`${o.label}：内径（半径）${this.pipeInner(name).toFixed(3)}・点 ${pts.length}・長さ ${len.toFixed(2)}・高さ ${b.min[1].toFixed(2)}〜${b.max[1].toFixed(2)}`);
        L.push(`始点 (${pts[0].map(f2).join(', ')}) → 終点 (${pts[pts.length - 1].map(f2).join(', ')})`);
      } else {
        const c = boxCenter(b);
        L.push(`${o.label}（${o.id}）・中心 (${c.map(f2).join(', ')})`);
        if (o.kind !== 'equip') {
          const x = this.dxf(o);
          L.push(`移動 (${x.t.map(f2).join(', ')})・回転 (${x.r.map((v) => v.toFixed(0)).join(', ')})°・倍率 (${x.s.map(f2).join(', ')})`);
        }
        const d = this.dims;
        if (d) L.push(`実寸（当たり判定）：幅 ${d.w.toFixed(2)} × 高さ ${d.h.toFixed(2)} × 奥行 ${d.d.toFixed(2)}・上端 y ${d.top.toFixed(2)}（水面 ${d.top >= TANK.waterY ? '+' : ''}${(d.top - TANK.waterY).toFixed(2)}・縁 ${(d.top - TANK.topY).toFixed(2)}）・下端 y ${d.bottom.toFixed(2)}`);
        else L.push(`外接箱：${(b.max[0] - b.min[0]).toFixed(2)} × ${(b.max[1] - b.min[1]).toFixed(2)} × ${(b.max[2] - b.min[2]).toFixed(2)}・上端 y ${b.max[1].toFixed(2)}`);
      }
      const st = o.kind === 'pipe' || o.kind === 'equip' ? '' : this.deleted(o) ? '削除（未反映）' : o.rangeId !== o.id ? '複製（未反映）' : this.moved(o) ? '変更（未反映）' : '';
      if (st) L.push(`状態：${st}`);
    } else L.push('物を選んでいません（画面をクリック / たたく、または下の一覧から）');
    const M = this.measure;
    if (M.pts.length === 2) {
      const [a, b] = M.pts;
      L.push(`2 点の距離 ${Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]).toFixed(2)}（水平 ${Math.hypot(b[0] - a[0], b[2] - a[2]).toFixed(2)}・高さの差 ${(b[1] - a[1]).toFixed(2)}）`);
    } else if (M.mode === 'measure') L.push(`距離：${M.pts.length ? '2 点目' : '1 点目'}をクリック`);
    return L.join(String.fromCharCode(10));
  }

  private constText(): string {
    const S = this.C.world.stand;
    const pipes = Object.keys(PIPE_BASE).map((n) => `${PIPE_BASE[n].label} 内径 ${this.pipeInner(n).toFixed(2)}`).join('・');
    return [
      `水槽：内寸 幅 ${TANK.maxX - TANK.minX} × 高さ ${TANK.topY - TANK.floorY} × 奥行 ${TANK.maxZ - TANK.minZ}（x ${TANK.minX}〜${TANK.maxX}・z ${TANK.minZ}〜${TANK.maxZ}）・底 y ${TANK.floorY}・縁 y ${TANK.topY}・水面 y ${TANK.waterY}・ガラス厚 ${TANK.glass}`,
      `照明：下面 y ${EQUIP_TUNE.lightY.toFixed(2)}・上面 y ${(EQUIP_TUNE.lightY + EQUIP_TUNE.lightH).toFixed(2)}・x ${(EQUIP_TUNE.lightX - EQUIP_TUNE.lightW / 2).toFixed(2)}〜${(EQUIP_TUNE.lightX + EQUIP_TUNE.lightW / 2).toFixed(2)}・z ${LIGHT_Z.z0.toFixed(2)}〜${LIGHT_Z.z1.toFixed(2)}`,
      `裏の棚：天板 y ${RACK.top}・頂上の尖った岩 y ${SPIRE_TOP}・水槽台の中の床 y ${CABINET.floorTop}・部屋の床 y -12`,
      `配管：${pipes}・排水口の上端 y ${S.drainRim.toFixed(2)}`,
    ].join(String.fromCharCode(10));
  }

  private bodyText(): string {
    const R = this.C.crabRadius();
    const rows = ['段階　半径　直径　段の目安　入り口（硬 / 柔）　帰り道（硬 / 柔）　給水管（硬 / 柔）'];
    const inn = (n: string) => this.pipeInner(n);
    for (let m = 0; m <= MOLT_AT.length; m++) {
      const r = R.base * Math.pow(1 + GROWTH_TUNE.sizeStep, m), rs = r * (1 - GROWTH_TUNE.squeeze);
      const ok = (n: string) => `${r < inn(n) ? '○' : '×'} / ${rs < inn(n) ? '○' : '×'}`;
      rows.push(`${m}${m === this.C.molts() ? '（今）' : ''}　${r.toFixed(3)}　${(r * 2).toFixed(2)}　${(r * 0.75).toFixed(2)}　${ok('drain')}　${ok('fall')}　${ok('ret')}`);
    }
    return rows.join(String.fromCharCode(10));
  }

  private renderPanel() {
    const el = this.el;
    if (!el) return;
    const on = this.active, o = this.sel;
    const b = (act: string, label: string, cls = '') => `<button type="button" data-a="${act}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
    const chk = (k: string, label: string) => `<label><input type="checkbox" data-v="${k}"${this.catVis[k] !== false ? ' checked' : ''}> ${label}</label>`;
    const pend = this.pendingCount();
    let h = `<p class="db-note">フィールドの確認・編集。編集は下書き（このブラウザに保存）で、${FIELD.test ? '<b>いまは編集テスト中（下書きで組み立て・自動保存は停止）</b>' : 'いまは標準の配置'}。「反映してプレイ」で下書きから見た目・当たり判定・水草を組み直して読み込み直します（通常のセーブは変わりません）。考え方：docs/aquarium/field-design.md</p>`;
    h += `<div class="db-bar">${b('toggle', on ? '確認・編集を終える（ゲームへ）' : '確認・編集を始める', 'fe-main')}<span class="fe-pend">未反映の変更 ${pend} 件</span></div>`;
    if (on) {
      const c = this.cam;
      h += `<div class="db-bar"><span>視点</span>${b('v:free', '自由')}${b('v:top', '上')}${b('v:front', '正面')}${b('v:back', '背面')}${b('v:left', '左')}${b('v:right', '右')}${b('ortho', c.ortho ? '正投影 ✓' : '透視投影 ✓')}${b('tocrab', 'カニへ')}${o ? b('focus', '選んだ物へ（F）') : ''}</div>`;
      h += `<div class="db-bar"><span>断面（手前を切る距離）</span><input type="range" data-a="cut" min="0" max="80" step="0.5" value="${c.cut}"><span>${c.cut ? c.cut.toFixed(1) : '切らない'}</span></div>`;
      h += `<div class="db-bar fe-vis"><span>表示</span>${chk('terrain', '砂・小石')}${chk('rocks', '岩')}${chk('woods', '流木')}${chk('plants', '水草・苔')}${chk('water', '水・ガラス・配管')}${chk('fx', '泡・粒')}${chk('frame', '水槽の枠')}${chk('stand', '台の中・家具')}${chk('outer', '台の外側')}${chk('room', '部屋')}</div>`;
      h += `<div class="db-bar"><span>補助</span>${b('grid', this.grid.visible ? '格子 ✓（G）' : '格子（G）')}${b('coll', this.collOn ? '当たり判定の形 ✓' : '当たり判定の形')}${b('boxes', this.allBoxes ? '全部の外接箱 ✓' : '全部の外接箱')}${b('measure', this.measure.mode === 'measure' ? '距離を測る（クリック）✓' : '距離を測る')}</div>`;
      h += `<div class="db-bar"><span>編集</span>${b('m:translate', `移動（W）${this.gizmoMode === 'translate' ? ' ✓' : ''}`)}${b('m:rotate', `回転（E）${this.gizmoMode === 'rotate' ? ' ✓' : ''}`)}${b('m:scale', `拡大（R）${this.gizmoMode === 'scale' ? ' ✓' : ''}`)}
        <label>吸着 <select data-a="snap"><option value="0">なし</option><option value="0.05">0.05</option><option value="0.1">0.1</option><option value="0.25">0.25</option><option value="0.5">0.5</option><option value="1">1</option></select></label>
        ${b('undo', `元に戻す（Ctrl+Z）${this.undoS.length ? ` ${this.undoS.length}` : ''}`)}${b('redo', `やり直す（Ctrl+Y）${this.redoS.length ? ` ${this.redoS.length}` : ''}`)}</div>`;
      if (o) {
        h += `<div class="fe-sel"><b>${o.label}</b> <span class="db-note">${o.cat}</span><div class="db-bar">`;
        if (o.kind !== 'pipe' && o.kind !== 'equip') h += `${b('dup', '複製（Ctrl+D）')}${b('del', '削除（Del）')}${b('hide', this.viewHidden.has(o.id) ? '非表示 ✓' : '非表示')}${b('xray', this.xray.has(o.id) ? '透過 ✓' : '透過')}`;
        h += `${b('reset', 'この物を標準へ')}${b('desel', '選択をやめる（Esc）')}</div>`;
        if (o.kind === 'pipe') {
          const name = o.id.slice(5), pts = this.pipePts(name);
          h += `<div class="db-bar"><label>内径（半径）<input type="number" data-a="inner" step="0.01" min="0.1" value="${this.pipeInner(name)}"></label>${b('pt:-1', `管ぜんたい${this.pipePt < 0 ? ' ✓' : ''}`)}</div><div class="fe-pts">`;
          pts.forEach((p, i) => (h += `<div class="db-bar">${b(`pt:${i}`, `点 ${i + 1}${i === this.pipePt ? ' ✓' : ''}`)}${[0, 1, 2].map((k) => `<input type="number" step="0.05" data-a="pp:${i}:${k}" value="${f2(p[k])}">`).join('')}${b(`pins:${i}`, '後ろに足す')}${pts.length > 2 ? b(`pdel:${i}`, '消す') : ''}</div>`));
          h += `</div><p class="db-note">配管の形は「反映してプレイ」で描画・当たり判定・水の流れ・砂の穴に反映されます（橙の線 = 未反映の下書き）。排水管の始点 = 水面の口・給水管の終点 = 吐き出し口・滝へ戻る管の終点 = 滝の口。</p>`;
        } else if (o.kind === 'equip') {
          const T = EQUIP_TUNE;
          const keys: [FieldEquipKey, string][] = o.id === 'equip:light' ? [['lightX', '中心 x'], ['lightY', '下面 y'], ['lightW', '幅']] : [['bagX', '置き場所 x'], ['bagZ', '置き場所 z']];
          h += `<div class="db-bar">${keys.map(([k, l]) => `<label>${l} <input type="number" step="0.05" data-a="eq:${k}" value="${f2(T[k])}"></label>`).join('')}</div><p class="db-note">設備の値は調整（EQUIP_TUNE）と同じで、すぐ反映されます。袋は「袋を戻す」の置き場所（移すと袋を戻します）。</p>`;
        } else if (!this.deleted(o)) {
          const x = this.dxf(o);
          const row = (f: 't' | 'r' | 's', label: string, ok: boolean[]) => `<div class="db-bar"><span class="fe-l">${label}</span>${[0, 1, 2].map((k) => `<input type="number" step="${f === 'r' ? 5 : 0.05}" data-a="n:${f}:${k}" value="${f === 'r' ? x.r[k].toFixed(1) : f2(x[f][k])}"${ok[k] ? '' : ' disabled'}>`).join('')}</div>`;
          h += row('t', '移動 x y z', [true, true, true]) + row('r', '回転 x y z（度）', o.rot) + row('s', '倍率 x y z', [o.scale, o.scale, o.scale && o.kind !== 'cyl']);
        } else h += `<p class="db-note">削除してあります（「この物を標準へ」で戻す）。</p>`;
        h += `</div>`;
      }
      h += `<pre class="db-growth fe-info"></pre>`;
      h += `<details class="fe-list"><summary>物の一覧（分類別・${this.objs.length}）</summary>${this.listHtml()}</details>`;
      h += `<details><summary>寸法</summary><pre class="db-growth">${this.constText()}</pre></details>`;
      h += `<details><summary>体の大きさと通れる所（段階ごと）</summary><pre class="db-growth">${this.bodyText()}</pre><p class="db-note">硬 = 硬い殻・柔 = 脱皮直後（体を縮められる）。段の目安 = 越えられる段の高さ（半径 × 0.75）。成長の段階は「成長」の欄・下の「テストの開始」で変えられます。</p></details>`;
    }
    const st = this.start;
    h += `<details${on ? '' : ' open'}><summary>テストの開始（反映してプレイ）</summary><div class="db-bar"><span>位置 ${st.pos ? `(${st.pos.map(f2).join(', ')})` : 'セーブの位置'}</span>${on ? b('startpick', this.measure.mode === 'start' ? 'クリックで選ぶ ✓' : 'クリックで選ぶ') : ''}${b('startcrab', '今のカニの位置')}${b('startclr', '指定しない')}</div>
      <div class="db-bar"><label>成長の段階 <select data-a="molts"><option value="">今のまま</option>${Array.from({ length: MOLT_AT.length + 1 }, (_, i) => `<option value="${i}"${st.molts === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label><label><input type="checkbox" data-a="soft"${st.soft ? ' checked' : ''}> ソフトシェル（脱皮直後）</label></div>
      <div class="db-bar">${b('play', '反映してプレイ（読み込み直す）', 'fe-main')}${FIELD.test ? b('normal', '通常のプレイへ戻る（標準・自動保存あり）') : ''}</div></details>`;
    h += `<details><summary>配置データ（JSON）</summary><div class="db-bar">${b('export', '書き出す')}${b('import', '読み込む')}${b('copy', 'コピー')}${b('std', 'すべて標準へ戻す')}</div><input type="file" accept=".json,application/json" class="fe-file" hidden><p class="db-note">書き出した JSON をエージェントに渡すと、同じ配置を正式なフィールド（AquaField の FIELD_STANDARD）として組み込めます。</p></details>`;
    el.innerHTML = h;
    const snap = el.querySelector<HTMLSelectElement>('select[data-a="snap"]');
    if (snap) snap.value = String(this.snapT);
    el.querySelector('.fe-info') && ((el.querySelector('.fe-info') as HTMLElement).textContent = this.infoText());
    el.onclick = (e) => this.onClick(e);
    el.onchange = (e) => this.onChange(e);
    el.oninput = (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.a === 'cut') {
        this.cam.cut = Number(t.value);
        (t.nextElementSibling as HTMLElement).textContent = this.cam.cut ? this.cam.cut.toFixed(1) : '切らない';
      }
    };
    el.querySelector<HTMLInputElement>('.fe-file')!.onchange = async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        const l = parseLayout(await f.text());
        this.change(() => (this.draft = l));
        this.C.toast('配置データを読み込みました（下書き）');
      } catch (err) {
        this.C.toast(`読み込めません：${(err as Error).message}`);
      }
    };
  }

  private snapT = 0;

  private listHtml(): string {
    const groups = new Map<string, FObj[]>();
    for (const o of this.objs) {
      const a = groups.get(o.cat) ?? [];
      a.push(o);
      groups.set(o.cat, a);
    }
    let h = '';
    for (const cat of CAT_ORDER) {
      const a = groups.get(cat);
      if (!a) continue;
      h += `<div class="fe-cat"><b>${cat}</b>（${a.length}）<div class="db-bar">${a.map((o) => {
        const mark = o.kind === 'pipe' || o.kind === 'equip' ? '' : this.deleted(o) ? '✕' : o.rangeId !== o.id ? '＋' : this.moved(o) ? '＊' : '';
        return `<button type="button" data-a="sel:${o.id}"${this.sel === o ? ' class="on"' : ''}>${mark}${o.label}</button>`;
      }).join('')}</div></div>`;
    }
    return h + '<p class="db-note">＊ 変更・＋ 複製・✕ 削除（どれも未反映）。水槽本体（ガラス・底板）・濾過槽のアクリル・水草は、このエディターでは動かせません（制限事項は報告書）。</p>';
  }

  private onClick(e: MouseEvent) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!t || t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
    const a = t.dataset.a!;
    const o = this.sel;
    if (a === 'toggle') return this.setActive(!this.active);
    if (a.startsWith('v:')) return this.setView(a.slice(2) as 'free');
    if (a.startsWith('m:')) return this.setMode(a.slice(2) as 'translate');
    if (a.startsWith('sel:')) {
      const n = this.byId.get(a.slice(4));
      if (n) this.select(n);
      return;
    }
    if (a.startsWith('pt:')) return this.select(o, Number(a.slice(3)));
    if (a.startsWith('pins:') && o) {
      const i = Number(a.slice(5)), name = o.id.slice(5);
      this.change(() => {
        const pts = this.pipePts(name).map((p) => [...p] as V3);
        const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)];
        pts.splice(i + 1, 0, i + 1 < pts.length ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] : [p[0] + 0.5, p[1], p[2]]);
        this.draft.pipes[name] = { ...this.draft.pipes[name], pts };
      });
      return this.select(this.byId.get(o.id) ?? null, i + 1);
    }
    if (a.startsWith('pdel:') && o) {
      const i = Number(a.slice(5)), name = o.id.slice(5);
      this.change(() => {
        const pts = this.pipePts(name).map((p) => [...p] as V3);
        pts.splice(i, 1);
        this.draft.pipes[name] = { ...this.draft.pipes[name], pts };
      });
      return this.select(this.byId.get(o.id) ?? null, -1);
    }
    switch (a) {
      case 'ortho':
        this.cam.ortho = !this.cam.ortho;
        break;
      case 'tocrab': {
        const p = this.C.crabPos();
        this.cam.target.set(p[0], p[1], p[2]);
        this.cam.dist = 6;
        break;
      }
      case 'focus':
        if (o) this.focusOn(this.curBox(o));
        break;
      case 'grid':
        return this.toggleGrid();
      case 'coll':
        this.collOn = !this.collOn;
        this.buildCollWire();
        break;
      case 'boxes':
        this.showAllBoxes(!this.allBoxes);
        break;
      case 'measure':
        this.measure.mode = this.measure.mode === 'measure' ? 'off' : 'measure';
        this.measure.pts = [];
        this.drawMeasure();
        break;
      case 'undo':
        return this.undo();
      case 'redo':
        return this.redo();
      case 'dup':
        return this.duplicate();
      case 'del':
        return this.remove();
      case 'hide':
      case 'xray':
        if (o) {
          const s = a === 'hide' ? this.viewHidden : this.xray;
          s.has(o.id) ? s.delete(o.id) : s.add(o.id);
          this.sync(o);
        }
        break;
      case 'reset':
        if (o) this.restoreObj(o);
        return;
      case 'desel':
        return this.select(null);
      case 'startpick':
        this.measure.mode = this.measure.mode === 'start' ? 'off' : 'start';
        break;
      case 'startcrab':
        this.start.pos = this.C.crabPos();
        break;
      case 'startclr':
        this.start.pos = undefined;
        break;
      case 'play':
        return this.applyAndPlay();
      case 'normal':
        return this.backToNormal();
      case 'export':
        void this.C.saveFile(JSON.stringify(this.draft, null, 2), `aqua-field-${new Date().toISOString().slice(0, 10)}.json`).then((ok) => ok && this.C.toast('配置データを書き出しました'));
        return;
      case 'import':
        this.el?.querySelector<HTMLInputElement>('.fe-file')?.click();
        return;
      case 'copy':
        void navigator.clipboard?.writeText(JSON.stringify(this.draft, null, 2)).then(() => this.C.toast('配置データをコピーしました'), () => this.C.toast('コピーできませんでした'));
        return;
      case 'std':
        this.change(() => (this.draft = parseLayout(JSON.stringify(FIELD_STANDARD))));
        this.C.toast('下書きを標準の配置へ戻しました（「反映してプレイ」で確認・「通常のプレイへ戻る」で標準）');
        return;
    }
    this.renderPanel();
  }

  private onChange(e: Event) {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const a = t.dataset.a ?? '', v = t.dataset.v;
    const o = this.sel;
    if (v) {
      this.catVis[v] = (t as HTMLInputElement).checked;
      this.setCatVis();
      return;
    }
    if (a === 'snap') {
      this.snapT = Number(t.value);
      this.tc.setTranslationSnap(this.snapT || null);
      this.tc.setRotationSnap(this.snapT ? (15 * Math.PI) / 180 : null);
      this.tc.setScaleSnap(this.snapT ? Math.min(0.1, this.snapT) : null);
      return;
    }
    if (a === 'molts') {
      this.start.molts = t.value === '' ? undefined : Number(t.value);
      return;
    }
    if (a === 'soft') {
      this.start.soft = (t as HTMLInputElement).checked ? 1 : undefined;
      return;
    }
    if (!o) return;
    const num = Number(t.value);
    if (a.startsWith('n:')) {
      const [, f, k] = a.split(':');
      return this.setNum(o, f as 't', Number(k), num);
    }
    if (a === 'inner' && Number.isFinite(num) && num > 0.05) {
      const name = o.id.slice(5);
      this.change(() => (this.draft.pipes[name] = { ...this.draft.pipes[name], inner: num }));
      return;
    }
    if (a.startsWith('pp:') && Number.isFinite(num)) {
      const [, i, k] = a.split(':').map(Number);
      const name = o.id.slice(5);
      this.change(() => {
        const pts = this.pipePts(name).map((p) => [...p] as V3);
        pts[i][k] = num;
        this.draft.pipes[name] = { ...this.draft.pipes[name], pts };
      });
      return;
    }
    if (a.startsWith('eq:') && Number.isFinite(num)) {
      const k = a.slice(3) as FieldEquipKey;
      this.change(() => {
        (EQUIP_TUNE as Record<FieldEquipKey, number>)[k] = num;
        this.draft.equip[k] = num;
      });
      this.C.equip.light.refresh();
      if (k === 'bagX' || k === 'bagZ') this.C.equip.resetBag();
      this.placeHandle();
    }
  }

  /** ボードの外（main）から：袋のギズモを離したら袋を置き場所へ戻す */
  afterEquipDrag() {
    if (this.sel?.id === 'equip:bag') this.C.equip.resetBag();
  }

  /** 読み込み直した後：テストの開始条件（main が成長・位置へ当てる） */
  static startOnBoot(): FieldStart | null {
    return FIELD.test ? FIELD.start : null;
  }

  isIdentObj(id: string): boolean {
    const e = this.draftEntry(id);
    return !e || isIdent(xfOf(e));
  }
}
