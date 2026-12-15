// フィールドの確認・編集（2026-12-04。開発用設定ボードの「フィールド」の欄。開発者モードのときだけ）。
// 設計の考え方：docs/aquarium/field-design.md、使い方と制限：docs/aquarium/field-editor/report.md。
// - 確認：ゲームを一時停止し、カニの操作と別のカメラ（自由 / 上・正面・背面・左右、透視 / 正投影）で見る。断面（近い切り取り面）・
//   分類ごとの表示 / 非表示・選んだ物の非表示 / 透過（枠線）・当たり判定の形・格子・寸法・2 点の距離。
// - 編集：画面で直接選ぶ / 一覧から選ぶ → ギズモ（TransformControls）または数値で移動・回転・拡大、複製・削除・Undo / Redo。
//   編集は下書き（AquaField の FieldLayout。localStorage）に入り、岩・流木・家具は元の三角形を隠して編集後の位置に写した影を描く
//   （見た目は同じ三角形。当たり判定の形は「当たり判定」で確認）。配管は折れ線と内径の下書きを線で示す。
// - 編集中は変更した形で衝突と登攀を判定。下書きと保存配置は通常進行から独立して試せる。
// - 物は共通の登録（AquaField の FIELD_REG。作る側が registerField する）だけを読む。物の種類ごとの分岐はここに書かない：
//   できる操作（ops）・扱い方（adapter：static / live / pipe / group）・固有属性（attrs：入力欄を自動で作る）・親（移動の追従）は登録に従う。
//   特殊な編集は adapter ごとの拡張（いまは配管の折れ線だけ）。登録方法：docs/aquarium/field-editor/registry.md

import { Landscape, bedEntry, BED_ID } from './Landscape';
import { LandscapePreview } from './LandscapePreview';
import { LandscapeEditor } from './LandscapeEditor';
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { clamp } from '../core/math';
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import {
  hiddenField, editOf, clearPreview, previewField, activateLayout, commitLayout, savedLayout, FIELD_TRIAL, FIELD_STUDIO, baseLayout, boxCenter, climbBox, attrOf, effXf, FIELD, FIELD_CATS, FIELD_RANGES, FIELD_LIVE_LAYOUT, FIELD_REG, FIELD_START_KEY, FIELD_TEST_KEY, isIdent, mapPoint, migrateLayout, ownEdit, parentT, parseLayout, PIPE_BASE, pivotOf,
  saveDraft, loadDraft, xfBox, xfInverse, xfMatrix, xfOf, type BoxLike, type FieldAttr, type FieldAttrKind, type FieldAttrValue, type FieldEntry, type FieldLayout, type FieldMeshKind, type FieldStart,
  type FieldXf, type M34, type V3,
} from './AquaField';
import { GROWTH_TUNE, MOLT_AT } from './AquaGrowth';
import { CABINET, RACK, type Box } from './AquariumStand';
import type { DevParams } from '../dev/DevParams';
import { SPIRE_TOP, TANK, type AquariumWorld } from './AquariumWorld';
import { triGeometry, type AquariumRenderer } from './AquariumRenderer';

type B3 = [boolean, boolean, boolean];
const NO3: B3 = [false, false, false];
const ALL3: B3 = [true, true, true];

export interface FObj {
  id: string;
  label: string;
  cat: string;
  /** 共通の登録（下書きだけの複製は元の物の登録） */
  e: FieldEntry;
  /** 基準点（標準の外接箱の中心） */
  pivot: V3;
  /** 標準の外接箱 */
  baseBox: BoxLike;
  /** 組み立てに使った変換（static だけ。親の移動を含む） */
  applied: FieldXf | null;
  /** 見た目の三角形の範囲の ID（下書きだけの複製は元の物） */
  rangeId: string;
  variant?: string;
  move: B3;
  rot: B3;
  scale: B3;
}

/** 固有属性の解決済みの定義（調整値 param があればそこから名前・範囲を取る） */
interface AttrDef {
  key: string;
  label: string;
  kind: FieldAttrKind;
  def: FieldAttrValue;
  min: number;
  max: number;
  step: number;
  unit: string;
  desc: string;
  options: readonly (readonly [number, string])[] | null;
  live: boolean;
  set?: (v: FieldAttrValue) => void;
  cur?: () => FieldAttrValue;
}

export function resolveAttr(a: FieldAttr, params?: DevParams): AttrDef {
  const d = a.param ? params?.defs.get(a.param) : undefined;
  const kind: FieldAttrKind = a.kind ?? (d ? (d.options ? 'enum' : d.kind === 'color' ? 'color' : d.kind === 'bool' ? 'bool' : d.kind === 'int' ? 'int' : 'num') : 'num');
  return {
    key: a.key, label: a.label ?? d?.label ?? a.key, kind, def: a.def ?? d?.def ?? 0,
    min: a.min ?? d?.min ?? 0, max: a.max ?? d?.max ?? 1, step: a.step ?? d?.step ?? (kind === 'int' ? 1 : 0.01), unit: a.unit ?? d?.unit ?? '', desc: a.desc ?? d?.desc ?? '',
    options: a.options ?? d?.options ?? null, live: (a.apply ?? (a.param ? 'live' : 'rebuild')) === 'live',
    set: a.set ?? (d ? (v) => { d.write(Number(v)); d.apply?.(Number(v)); } : undefined),
    cur: d ? () => d.get() : undefined,
  };
}

/** live の物・属性を配置データに合わせる（変わった所だけ。last = 前に当てた値） */
function applyLiveLayout(l: FieldLayout, params: DevParams | undefined, last: Map<string, string>, preview?: boolean) {
  if (preview !== undefined) for (const apply of FIELD_LIVE_LAYOUT) apply(l,preview);
  for (const e of FIELD_REG.values()) {
    if (e.adapter === 'live' && e.place) {
      const x = xfOf(ownEdit(e.id, l)), k = JSON.stringify(x);
      if ((last.get(e.id) ?? JSON.stringify(xfOf(undefined))) !== k) e.place(x);
      last.set(e.id, k);
    }
    for (const a of e.attrs ?? []) {
      const d = resolveAttr(a, params);
      if (!d.live || !d.set) continue;
      const v = ownEdit(e.id, l)?.a?.[a.key], id = `${e.id}#${a.key}`, k = JSON.stringify(v ?? null);
      if ((last.get(id) ?? 'null') !== k) d.set(v ?? d.def);
      last.set(id, k);
    }
  }
}

/** 「反映してプレイ」で読み込み直した後：live の物（照明・袋…）と属性を配置データに合わせる（main から 1 回） */
export function applyFieldLive(l: FieldLayout, params?: DevParams) {
  migrateLayout(l);
  applyLiveLayout(l, params, new Map(), false);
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
  visitObject(box: BoxLike, direction: V3): void;
  setPaused(on: boolean): void;
  paused(): boolean;
  reloadNoSave(): void;
  toast(msg: string): void;
  saveFile(text: string, name: string): Promise<boolean>;
  /** 開発用設定ボードの調整値（固有属性の param の名前・範囲・書き込み） */
  params?: DevParams;
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const f2 = (v: number) => (Math.abs(v) < 5e-3 ? '0' : v.toFixed(2));

export function fieldSearch(query:string) {
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0)+96));
  const terms=normalize(query).split(/\s+/).filter(Boolean);
  return (o:FObj)=>{
    const words=normalize([o.label,o.cat,o.id,o.e.kind].join(' '));
    return terms.every(t=>words.includes(t));
  };
}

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

import { openStudio } from './FieldStudio';

export class FieldEditor {
  active = false;
  private draft: FieldLayout = migrateLayout(loadDraft());
  get displayLayout(){return this.active?this.draft:FIELD.layout;}
  displayEntry(id:string){return this.active?this.byId.get(id)?.e:FIELD_REG.get(id);}
  displayVersion=0;
  private undoS: string[] = [];
  private redoS: string[] = [];
  private objs: FObj[] = [];
  private byId = new Map<string, FObj>();
  private sel: FObj | null = null;
  /** 配管の選んだ点（−1 = 管ぜんたい） */
  private pipePt = -1;
  /** 表示だけ隠す・透過（枠線）にする物（配置データには入らない） */
  private hidden(o:FObj) { return hiddenField(o.id,this.draft); }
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
  private readonly climbWire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry()),
    new THREE.LineBasicMaterial({ color: 0x28ffbf, depthTest:false, transparent:true, opacity:.95 }));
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
    this.climbWire.matrixAutoUpdate = false;
    this.climbWire.renderOrder = 10;
    C.view.overlay.add(this.climbWire, helper, this.handle, this.grid, this.selBox, this.pipeView);
    this.grid.visible = false;
    this.climbWire.visible = this.selBox.visible = false;
    (this.grid.material as THREE.Material).depthTest = false;
    (this.selBox.material as THREE.Material).depthTest = false;
    this.tc.addEventListener('mouseDown', () => this.pushUndo());
    this.tc.addEventListener('objectChange', () => this.fromHandle());
    this.tc.addEventListener('mouseUp', () => { this.buildCollWire(); this.commit(); });
    this.bindPointer();
    this.bindKeys();
    if (FIELD.start) this.start = { ...FIELD.start };
    // 組み立て・起動で当ててある live の値（標準、または編集テストの配置）を「前に当てた値」として覚える
    migrateLayout(FIELD.layout);
    applyLiveLayout(FIELD.layout, this.C.params, this.lastLive, false);
  }

  // ---------------- 物の一覧（共通の登録から） ----------------

  private readonly previews = new Map<string,string>();
  private readonly variants = new Map<string,string>();
  private objOf(e: FieldEntry, id: string, label: string, rangeId: string): FObj {
    let variant: string | undefined;
    if (this.active && e.variant) {
      const attrs=JSON.stringify(ownEdit(id,this.draft)?.a ?? {});
      if (id!==rangeId || attrs!==JSON.stringify(ownEdit(id)?.a ?? {}) || !FIELD_RANGES.has(id)) {
        variant = attrs;
        const cached=this.byId.get(id);
        e=cached?.variant===attrs ? cached.e : {...e,...e.variant(id,this.draft)};
      }
    }
    return { variant,
      id, label, cat: e.cat, e, pivot: pivotOf(e), baseBox: e.box, applied: e.adapter === 'static' ? effXf(id, FIELD.layout) : null, rangeId,
      move: e.ops.move ?? ALL3, rot: e.ops.rot ?? NO3, scale: e.ops.scale ?? NO3,
    };
  }

  private buildList() {
    const list: FObj[] = [];
    for (const e of FIELD_REG.values()) list.push(this.objOf(e, e.id, e.label, e.id));
    const have = new Set(list.map((o) => o.id));
    // 下書きだけの複製（まだ組み立てに無い）：元の物の形と三角形で影を描く
    for (const c of this.draft.clones) {
      if (have.has(c.id)) continue;
      const src = FIELD_REG.get(c.src);
      if (!src || !src.ops.dup) continue;
      list.push(this.objOf(src, c.id, `${src.label}（複製・下書き）`, src.id));
      have.add(c.id);
    }
    this.objs = list;
    this.byId = new Map(list.map((o) => [o.id, o]));
  }

  private ad(o: FObj) {
    return o.e.adapter;
  }

  /** 親をたどって anc の子孫か */
  private isDescendant(o: FObj, anc: FObj): boolean {
    let p = o.e.parent;
    for (let i = 0; p && i < 8; i++) {
      if (p === anc.id) return true;
      p = FIELD_REG.get(p)?.parent;
    }
    return false;
  }

  private pipePts(name: string): V3[] {
    return this.draft.pipes[name]?.pts ?? PIPE_BASE[name].pts;
  }

  private pipeInner(name: string): number {
    return this.draft.pipes[name]?.inner ?? PIPE_BASE[name].inner;
  }

  private ptsBox(pts: V3[], m: number): Box {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k] - m);
      max[k] = Math.max(max[k], p[k] + m);
    }
    return { min, max };
  }

  /** 当たり判定の形（static は標準の座標、live・配管は今の座標。まとまりは無し） */
  private sdOf(o: FObj): ((x: number, y: number, z: number) => number) | null {
    if (this.ad(o) === 'pipe') {
      const name = o.id.slice(5);
      return (x, y, z) => sdSegs(x, y, z, this.pipePts(name), this.pipeInner(name) + 0.08);
    }
    return o.e.sd ?? null;
  }

  // ---------------- 下書き ----------------

  private isClone(id: string) {
    return id.includes('~');
  }

  private draftEntry(id: string) {
    return ownEdit(id, this.draft);
  }

  /** 組み立てに使う変換（下書き。親の移動を含む。live は自分の変換） */
  private dxf(o: FObj): FieldXf {
    return this.ad(o) === 'live' ? this.oxf(o) : effXf(o.id, this.draft);
  }

  /** 自分の変換（親を含まない。数値の欄・保存する値） */
  private oxf(o: FObj): FieldXf {
    return xfOf(this.draftEntry(o.id));
  }

  private deleted(o: FObj): boolean {
    if (this.isClone(o.id)) return !this.draft.clones.some((c) => c.id === o.id);
    return !!o.e.catalogOnly || !!this.draft.objects[o.id]?.deleted;
  }

  private setXf(o: FObj, x: FieldXf) {
    const clean = (v: V3, d: number) => (v.every((q) => Math.abs(q - d) < 1e-6) ? undefined : (v.map((q) => Math.round(q * 1000) / 1000) as V3));
    const e = { t: clean(x.t, 0), r: clean(x.r, 0), s: clean(x.s, 1) };
    if (this.isClone(o.id)) {
      const c = this.draft.clones.find((q) => q.id === o.id);
      if (c) Object.assign(c, e);
    } else {
      const prev = this.draft.objects[o.id];
      const n = { ...e, deleted: prev?.deleted, a: prev?.a };
      if (!n.t && !n.r && !n.s && !n.deleted && !n.a) delete this.draft.objects[o.id];
      else this.draft.objects[o.id] = n;
    }
  }

  /** 固有属性を下書きへ（v = undefined で標準へ戻す） */
  private setAttr(o: FObj, key: string, v: FieldAttrValue | undefined) {
    if (this.isClone(o.id)) {
      const c = this.draft.clones.find((q) => q.id === o.id);
      if (!c) return;
      const a = { ...c.a };
      if (v === undefined) delete a[key];
      else a[key] = v;
      c.a = Object.keys(a).length ? a : undefined;
      return;
    }
    const prev = this.draft.objects[o.id] ?? {};
    const a = { ...prev.a };
    if (v === undefined) delete a[key];
    else a[key] = v;
    const n = { ...prev, a: Object.keys(a).length ? a : undefined };
    if (!n.t && !n.r && !n.s && !n.deleted && !n.a) delete this.draft.objects[o.id];
    else this.draft.objects[o.id] = n;
  }

  private attrDefs(o: FObj): AttrDef[] {
    return (o.e.attrs ?? []).map((a) => resolveAttr(a, this.C.params));
  }

  private attrVal(o: FObj, d: AttrDef): FieldAttrValue {
    const v = this.draftEntry(o.id)?.a?.[d.key];
    if (v !== undefined) return v;
    return d.live && d.cur ? d.cur() : d.def;
  }

  /** live の物・属性を下書きに合わせる（変わった所だけ） */
  private lastLive = new Map<string, string>();

  private applyLive() {
    applyLiveLayout(this.draft, this.C.params, this.lastLive, this.active ? true : undefined);
  }

  private studioState?: { ids:string[]; groups:string[][]; saved:boolean };
  private snapshot() {
    if(!this.studioState) return JSON.stringify(this.draft);
    return JSON.stringify({ layout:this.draft, ids:this.studioState?.ids, groups:this.studioState?.groups });
  }
  private restoreSnapshot(s:string) {
    if(!this.studioState){this.draft=parseLayout(s);return;}
    const state=JSON.parse(s);
    this.draft=parseLayout(JSON.stringify(state.layout));
    if (this.studioState) Object.assign(this.studioState,{ids:state.ids,groups:state.groups});
  }

  private pushUndo(before=this.snapshot()) {
    this.undoS.push(before);
    let bytes=0;
    for(let i=this.undoS.length-1;i>=0;i--){
      bytes+=this.undoS[i].length;
      if(this.undoS.length-i>120||bytes>6000000&&i<this.undoS.length-1){this.undoS.splice(0,i+1);break;}
    }
    this.redoS.length = 0;
  }

  /** 操作の区切り：下書きを保存し、表示を整える */
  private commit(keepInputs = false) {
    const saved=saveDraft(this.draft);
    if (this.studioState) this.studioState.saved=saved;
    if (!saved) this.C.toast('下書きの競合または容量不足です。「制作」から別名で保存してください');
    this.renderPanel(keepInputs);
  }

  private change(fn: () => void, keepInputs = false) {
    this.pushUndo();
    fn();
    this.refreshAll();
    this.commit(keepInputs);
  }

  undo() {
    const s = this.undoS.pop();
    if (!s) return this.C.toast('元に戻す操作はありません');
    this.redoS.push(this.snapshot());
    this.restoreSnapshot(s);
    this.refreshAll();
    this.commit();
  }

  redo() {
    const s = this.redoS.pop();
    if (!s) return this.C.toast('やり直す操作はありません');
    this.undoS.push(this.snapshot());
    this.restoreSnapshot(s);
    this.refreshAll();
    this.commit();
  }

  // ---------------- 見た目（三角形の範囲を隠す・影を描く・枠線） ----------------

  private orig(kind: FieldMeshKind): Uint32Array | Uint16Array {
    let o = this.origIdx.get(kind);
    if (!o) {
      o = (this.C.view.fieldMesh(kind).geometry.getIndex()!.array as Uint32Array | Uint16Array).slice();
      this.origIdx.set(kind, o);
    }
    return o;
  }

  private setRangeHidden(id: string, on: boolean) {
    if (this.hiddenNow.has(id) === on) return;
    on ? this.hiddenNow.add(id) : this.hiddenNow.delete(id);
    for (const r of FIELD_RANGES.get(id) ?? []) {
      const attr = this.C.view.fieldMesh(r.mesh).geometry.getIndex()!;
      const arr = attr.array as Uint32Array;
      const o = this.orig(r.mesh);
      if (on) arr.fill(0, r.i0, r.i0 + r.n);
      else arr.set(o.subarray(r.i0, r.i0 + r.n), r.i0);
      attr.needsUpdate = true;
    }
  }

  /** 物の三角形を写したメッシュ（同じ材質）。wire = 重ね描きの枠線 */
  private copyMeshes(o:FObj, wire: boolean): THREE.Mesh[] {
    const rangeId=o.rangeId;
    const out: THREE.Mesh[] = [];
    for (const r of o.variant ? [] : FIELD_RANGES.get(rangeId) ?? []) {
      const src = this.C.view.fieldMesh(r.mesh);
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
    // 未配置の原型には描画範囲がない。追加時だけ同じ部品からプレビューを生成する。
    const preview = o.e.preview ?? (o.e.sd && !out.length ? () => {
      // 起動時に非表示・削除済みだった形にはコピー元がない。復元する一個だけを距離関数から生成。
      const mb=new MeshBuilder(), b=o.baseBox;
      const size=Math.max(...b.max.map((n,i)=>n-b.min[i]));
      surfaceNets(o.e.sd!,{min:b.min.map(n=>n-.1) as V3,max:b.max.map(n=>n+.1) as V3},
        Math.max(.045,size/64),mb,(x,y,z,nx,ny,nz)=>mb.vertex(x,y,z,nx,ny,nz,151,151,139,.75,.2));
      return mb.finish();
    } : undefined);
    if (!out.length && preview) {
      const mesh = new THREE.Mesh(triGeometry(preview()), wire ? new THREE.MeshBasicMaterial({color:0x9ff3ff, wireframe:true}) : this.C.view.fieldMeshes.stand.material);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      out.push(mesh);
    }
    return out;
  }

  private ghostMatrix(o: FObj): THREE.Matrix4 {
    const d = m4(xfMatrix(this.dxf(o), o.pivot));
    const applied = o.rangeId !== o.id ? this.byId.get(o.rangeId)?.applied : o.applied;
    return !o.variant && applied && FIELD_RANGES.has(o.rangeId) ? d.multiply(m4(xfInverse(applied, o.pivot))) : d;
  }

  private moved(o: FObj): boolean {
    if (!o.applied) return false;
    const a = o.applied, d = this.dxf(o);
    return [0, 1, 2].some((k) => Math.abs(a.t[k] - d.t[k]) > 1e-6 || Math.abs(a.r[k] - d.r[k]) > 1e-6 || Math.abs(a.s[k] - d.s[k]) > 1e-6);
  }

  /** 表示だけ隠す・透過・影が使えるか（三角形の範囲を持つ static の物） */
  private hasRange(o: FObj): boolean {
    return this.ad(o) === 'static' && !!o.e.sd && !!o.e.ops.del && (FIELD_RANGES.has(o.rangeId) || this.hidden(o) || !!o.variant || hiddenField(o.id));
  }

  private clearCopies(id:string) {
    for (const copies of [this.ghosts,this.wires]) {
      for (const mesh of copies.get(id) ?? []) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        if (copies===this.wires) (mesh.material as THREE.Material).dispose();
      }
      copies.delete(id);
    }
    this.variants.delete(id);
  }

  private sync(o: FObj) {
    if (!this.active) return;
    if (o.e.sd) {
      const remove=this.deleted(o) || this.hidden(o);
      const changed=remove || o.id!==o.rangeId || this.moved(o) ||
        JSON.stringify(ownEdit(o.id,this.draft))!==JSON.stringify(ownEdit(o.id)) ||
        !!editOf(o.id)?.deleted || FIELD_RANGES.get(o.id)?.some(r=>r.mesh.startsWith('body:'));
      if (changed) {
        const sig=JSON.stringify([remove,this.dxf(o),this.draftEntry(o.id)?.a]);
        if (this.previews.get(o.id)!==sig) {
          previewField({...o.e,id:o.id,catalogOnly:false},this.draft,remove);
          this.previews.set(o.id,sig);
        }
      } else if (this.previews.delete(o.id)) clearPreview(o.id);
    }
    if (this.ad(o) !== 'static') return;
    if (!this.previews.has(o.id) && !this.hiddenNow.has(o.id) && !this.xray.has(o.id)
        && !this.ghosts.has(o.id) && !this.wires.has(o.id) && !o.variant && !this.moved(o)
        && !this.deleted(o) && o.id===o.rangeId) return;
    if (this.variants.get(o.id)!==o.variant) {
      this.clearCopies(o.id);
      if (o.variant) this.variants.set(o.id,o.variant);
    }
    const draftOnly = o.rangeId !== o.id;
    const del = this.deleted(o), hid = this.hidden(o), xr = this.xray.has(o.id);
    const mv = this.moved(o) || draftOnly || !!o.variant || !!editOf(o.id)?.deleted || hiddenField(o.id);
    if (!draftOnly) this.setRangeHidden(o.id, del || hid || xr || mv);
    const M = this.ghostMatrix(o);
    // 影（編集後の位置の三角形）
    const showGhost = this.active && !del && !hid && !xr && mv;
    let g = this.ghosts.get(o.id);
    if (showGhost) {
      if (!g) this.ghosts.set(o.id, (g = this.copyMeshes(o, false)));
      for (const m of g) {
        m.matrix.copy(M);
        m.matrixWorld.copy(M);
        if (!m.parent) this.C.view.meshScene.add(m);
      }
    } else if (g) for (const m of g) m.removeFromParent();
    // 透過（枠線）
    let w = this.wires.get(o.id);
    if (this.active && xr && !del && !hid) {
      if (!w) this.wires.set(o.id, (w = this.copyMeshes(o, true)));
      for (const m of w) {
        m.matrix.copy(M);
        m.matrixWorld.copy(M);
        if (!m.parent) this.C.view.overlay.add(m);
      }
    } else if (w) for (const m of w) m.removeFromParent();
  }

  private refreshAll() {
    this.displayVersion++;
    if (this.active) this.applyLive();
    this.buildList();
    for (const id of this.previews.keys()) if (!this.byId.has(id)) {
      clearPreview(id);
      this.previews.delete(id);
    }
    for (const id of [...this.ghosts.keys(),...this.wires.keys()]) if (!this.byId.has(id)) this.clearCopies(id);
    for (const o of this.objs) this.sync(o);
    if (this.sel) this.sel = this.byId.get(this.sel.id) ?? null;
    this.placeHandle();
    this.drawPipes();
    this.buildCollWire();
    if (this.allBoxes) this.showAllBoxes(true);
    if(this.landscape)this.landscape.sync();
    else if(this.active)this.syncBeds();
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
    if (!o || !this.active || this.deleted(o) || this.hidden(o)) {
      tc.detach();
      helper.visible = false;
      this.climbWire.visible = this.selBox.visible = false;
      return;
    }
    const h = this.handle;
    let mode = this.gizmoMode;
    let axes: B3;
    if (this.ad(o) === 'pipe') {
      const pts = this.pipePts(o.id.slice(5));
      const p = this.pipePt >= 0 ? pts[this.pipePt] : boxCenter(this.ptsBox(pts, 0));
      h.position.set(p[0], p[1], p[2]);
      h.rotation.set(0, 0, 0);
      h.scale.set(1, 1, 1);
      mode = 'translate';
      axes = ALL3;
    } else {
      const x = this.dxf(o), own = o.e.viewTransform?.(x) ?? this.oxf(o);
      const position = o.e.viewTransform ? own.t : x.t;
      h.position.set(o.pivot[0] + position[0], o.pivot[1] + position[1], o.pivot[2] + position[2]);
      h.rotation.set((own.r[0] * Math.PI) / 180, (own.r[1] * Math.PI) / 180, (own.r[2] * Math.PI) / 180, 'XYZ');
      h.scale.set(own.s[0], own.s[1], own.s[2]);
      if (mode === 'rotate' && !o.rot.some(Boolean)) mode = 'translate';
      if (mode === 'scale' && !o.scale.some(Boolean)) mode = 'translate';
      axes = mode === 'rotate' ? o.rot : mode === 'scale' ? o.scale : o.move;
    }
    h.updateMatrixWorld(true);
    tc.setMode(mode);
    [tc.showX, tc.showY, tc.showZ] = axes;
    if (!this.studioState && axes.some(Boolean)) {
      if (tc.object !== h) tc.attach(h);
      helper.visible = true;
    } else {
      // （動かせない物：親と一緒に動く子など。枠だけ示す）
      tc.detach();
      helper.visible = false;
    }
    this.updateSelBox();
  }

  private updateSelBox() {
    const o = this.sel;
    if (!o) return;
    const b = this.curBox(o);
    this.selBox.box.min.set(b.min[0], b.min[1], b.min[2]);
    this.selBox.box.max.set(b.max[0], b.max[1], b.max[2]);
    this.selBox.visible = this.active;
    const mode = attrOf<number>(o.id,'climbMode',0,this.draft);
    this.climbWire.visible = this.active && (mode === 1 || mode === 0 && attrOf(o.id,'ceilingWalk',false,this.draft));
    if (this.climbWire.visible) {
      const live = this.ad(o) === 'live' && !o.e.surfaceXf;
      const range = climbBox(o.id,live ? b : o.baseBox,this.draft);
      const centre = boxCenter(range);
      const size = range.max.map((v,i) => v-range.min[i]) as V3;
      const m = this.climbWire.matrix.identity();
      if (!live) m.copy(m4(xfMatrix(o.e.surfaceXf?.() ?? this.dxf(o),o.pivot)));
      m.multiply(new THREE.Matrix4().makeTranslation(...centre)).scale(new THREE.Vector3(...size));
      this.climbWire.matrixWorldNeedsUpdate = true;
    }
    if (this.grid.visible) this.grid.position.y = Math.max(-20, b.min[1]);
  }

  /** いまの（下書きの）外接箱 */
  private curBox(o: FObj): BoxLike {
    if (o.e.layoutBox) return o.e.layoutBox(o.id, this.draft);
    const A = this.ad(o);
    if (A === 'pipe') return this.ptsBox(this.pipePts(o.id.slice(5)), this.pipeInner(o.id.slice(5)) + 0.08);
    if (A === 'live') return o.e.liveBox?.() ?? xfBox(o.baseBox, xfMatrix(this.dxf(o), o.pivot));
    return xfBox(o.baseBox, xfMatrix(this.dxf(o), o.pivot));
  }

  /** ギズモを動かした：下書きへ写す */
  private fromHandle() {
    const o = this.sel;
    if (!o) return;
    const h = this.handle;
    if (this.ad(o) === 'pipe') {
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
    const prev = this.oxf(o);
    const pt = this.ad(o) === 'live' ? [0, 0, 0] : parentT(o.id, this.draft);
    const hp = [h.position.x, h.position.y, h.position.z];
    const t = [0, 1, 2].map((k) => (o.move[k] ? hp[k] - o.pivot[k] - pt[k] : prev.t[k])) as V3;
    const e = new THREE.Euler().setFromQuaternion(h.quaternion, 'XYZ');
    const deg = [e.x, e.y, e.z].map((v) => (v * 180) / Math.PI);
    const r: V3 = [0, 1, 2].map((k) => (o.rot[k] ? deg[k] : prev.r[k])) as V3;
    const hs = [h.scale.x, h.scale.y, h.scale.z];
    let s = [0, 1, 2].map((k) => (o.scale[k] ? hs[k] : prev.s[k])) as V3;
    if (o.e.ops.uniformXZ) s = [s[0], s[1], s[0]];
    s = s.map((v) => Math.max(0.05, v)) as V3;
    const xf = { t, r, s };
    this.setXf(o, o.e.editTransform?.(xf) ?? xf);
    if (this.ad(o) === 'live' || o.e.layoutBox) this.applyLive();
    this.sync(o);
    for (const q of this.objs) if (q.e.parent && this.isDescendant(q, o)) this.sync(q);
    this.updateSelBox();
    if (this.collWire && this.ad(o) === 'static') {
      this.collWire.matrix.copy(m4(xfMatrix(this.dxf(o), o.pivot)));
      this.collWire.matrixWorld.copy(this.collWire.matrix);
    }
    this.infoT = 0;
  }

  // ---------------- 当たり判定の形・配管・全体の枠 ----------------

  private buildCollWire() {
    if (this.collWire) {
      this.collWire.removeFromParent();
      this.collWire.geometry.dispose();
      (this.collWire.material as THREE.Material).dispose();
      this.collWire = null;
    }
    const o = this.sel;
    const sd = o ? this.sdOf(o) : null;
    if (!o || !sd || this.hidden(o) || o.e.noContact || !this.active || !this.collOn || this.ad(o) === 'pipe' || this.deleted(o)) return;
    // static は標準の座標の形を下書きの変換で写す。live は今の座標の形をそのまま
    const live = this.ad(o) === 'live';
    const b = live ? this.curBox(o) : o.baseBox;
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    const mb = new MeshBuilder();
    surfaceNets(sd, { min: [...b.min] as V3, max: [...b.max] as V3 }, Math.max(0.1, size / 30), mb, (x, y, z, nx, ny, nz) => mb.vertex(x, y, z, nx, ny, nz, 0, 0, 0, 0, 0));
    const tm = mb.finish();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tm.pos, 3));
    g.setIndex(new THREE.BufferAttribute(tm.index, 1));
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: 0xff7a5a, transparent: true, opacity: 0.22, depthTest: false }));
    g.dispose();
    wire.matrixAutoUpdate = false;
    const M = live ? xfMatrix(xfOf(undefined), o.pivot) : xfMatrix(this.dxf(o), o.pivot);
    wire.matrix.copy(m4(M));
    wire.matrixWorld.copy(wire.matrix);
    wire.frustumCulled = false;
    this.collWire = wire;
    this.C.view.overlay.add(wire);
    // 実寸（当たり判定の形の外接箱）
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

  private readonly pipeKeys = new Map<string,string>();
  private drawPipes() {
    const G = this.pipeView;
    for (const c of [...G.children]) {
      c.removeFromParent();
      ((c as THREE.Mesh).geometry as THREE.BufferGeometry | undefined)?.dispose();
      ((c as THREE.Mesh).material as THREE.Material).dispose();
    }
    for (const [name,base] of Object.entries(PIPE_BASE)) {
      const target=(this.active ? this.draft : FIELD.layout).pipes[name];
      const key=JSON.stringify(target ?? null);
      if (key !== (this.pipeKeys.get(name) ?? JSON.stringify(FIELD.layout.pipes[name] ?? null))) {
        const pts=target?.pts ?? base.pts;
        const pipe=this.C.world.stand.editPipe(name,pts,target?.inner ?? base.inner);
        this.C.view.plumbing?.updatePipe(pipe);
        this.pipeKeys.set(name,key);
      }
      if (!this.active) continue;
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
      if (this.deleted(o) || this.hidden(o)) continue;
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

  private readonly draftBeds=new Map<string,{value:unknown;preview:LandscapePreview}>();
  get editWorld(){return this.draftBeds.get(BED_ID)?.preview.world??this.C.world;}
  private clearBeds(){
    for(const {preview} of this.draftBeds.values())preview.dispose();
    this.draftBeds.clear();
    this.C.view.tanks?.hideDraftBeds(new Set());
    this.C.view.digFx.showDugMesh(true);
  }
  // 下書きの砂を他の道具で隠さない。試遊開始点・接地も同じ高さ場を使う。
  private syncBeds(){
    const {view,world}=this.C;
    const other=new Set<string>();
    for(const tank of [undefined,...world.tanks?.instances.values()??[]]){
      const w=tank?.world??world,id=w.bedId;
      const value=bedEntry(this.draft,id)?.a?.landscape;
      const cached=this.draftBeds.get(id);
      if(!value&&!bedEntry(FIELD.layout,id)?.a?.landscape||tank&&!bedEntry(this.draft,id)&&id.includes('~')){
        cached?.preview.dispose();this.draftBeds.delete(id);
        continue;
      }
      if(!cached||cached.value!==value){
        cached?.preview.dispose();
        const preview=new LandscapePreview(view,w.previewBed(Landscape.read(value)),tank);
        this.draftBeds.set(id,{value,preview});
      }
      if(tank)other.add(tank.placement.id);
      this.draftBeds.get(id)!.preview.root.visible=this.catVis.terrain!==false;
    }
    if(this.draftBeds.size||this.hadBeds){
      view.tanks?.hideDraftBeds(other);
      this.setCatVis();
    }
    this.hadBeds=!!this.draftBeds.size;
  }
  private hadBeds=false;
  private landscape?:LandscapeEditor;
  private beforeLandscape=false;
  studioLandscape?:{play:(p?:V3)=>void;close:()=>void};

  /** 共通の入口。通常ボードとタッチ用画面で同じ下書き・履歴を使う。 */
  openLandscape(){
    if(this.landscape)return;
    this.setActive(true);
    this.select(null);
    this.clearBeds();
    this.beforeLandscape=this.tc.enabled;
    this.tc.enabled=false;
    this.landscape=new LandscapeEditor(this.C,{
      draft:()=>this.draft,
      commit:l=>this.change(()=>{this.draft=l;}),
      undo:()=>this.undo(),redo:()=>this.redo(),
      close:()=>this.closeLandscape(),
      play:()=>this.studioLandscape?this.studioLandscape.play(this.start.pos):this.applyAndPlay(),
      start:p=>{this.start.pos=p;},
      camera:(p,dist,top,yaw)=>{
        this.cam.target.set(...p);
        Object.assign(this.cam,{yaw,pitch:top?Math.PI/2-.001:.61,dist,cut:.05,ortho:top});
      }
    });
  }
  closeLandscape(){
    if(!this.landscape)return;
    this.landscape.dispose();
    this.landscape=undefined;
    this.tc.enabled=this.active&&this.beforeLandscape;
    this.syncBeds();
    this.studioLandscape?.close();
    this.setCatVis();
    this.renderPanel();
  }

  private bindPointer() {
    const cv = this.C.canvas;
    const pts = new Map<number, { x: number; y: number }>();
    let down: { x: number; y: number; t: number; btn: number; moved: boolean } | null = null;
    let pinch = 0;
    let painting=false,gesture=false;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (!this.landscape && (this.tc.dragging || this.tc.axis)) return;
      if(!pts.size){
        gesture=false;
        painting=!!this.landscape?.painting&&e.button===0&&!e.shiftKey;
        if(painting)this.landscape!.begin(this.ray(e.clientX,e.clientY));
      }else{
        if(painting)this.landscape?.cancel();
        gesture=true;painting=false;
      }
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
      if(painting){this.landscape?.move(this.ray(e.clientX,e.clientY));return;}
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
      if(painting){
        painting=false;
        if(e.type==='pointerup')this.landscape?.end();else this.landscape?.cancel();
      }else if (!this.landscape && !gesture && e.type==='pointerup' && down && !down.moved && pts.size === 0 && performance.now() - down.t < 500 && down.btn === 0) this.click(e.clientX, e.clientY);
      if (pts.size === 0) down = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('lostpointercapture', up);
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
    const hit = this.pickAt(ray);
    if (!hit) return this.select(null);
    // 配管は近い角を選ぶ
    let pt = -1;
    const bo = hit.o, [x, y, z] = hit.p;
    if (this.ad(bo) === 'pipe' && this.sel === bo) {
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
    this.select(bo, pt);
  }

  /**
   * 画面の点で選ぶ物（2026-12-05：いちばん手前に見えている物）。
   * - 三角形の範囲を持つ static の物（岩・流木・家具）は、描いている三角形（編集後の位置）にレイを当てる。それ以外（live・配管）は
   *   当たり判定の形を 1 つずつたどる（以前は全部の物の距離の最小でたどり、外接箱の外では 0.2 ずつ進んだので、薄い物を飛び越えて
   *   奥の物を選ぶことがあった）。
   * - 断面（手前を切る距離）より手前・非表示の物・分類ごと非表示の三角形・削除した物は選ばない。表示中の砂（水槽の中の地形）より
   *   奥の物も選ばない（地形は選べないが手前を隠す）。ガラス・水・濾過槽のアクリルは登録されていないので邪魔をしない。
   * - 透過（枠線）にした物は、その奥に選べる物が無いときだけ選ぶ（中の物を選ぶための透過）。
   */
  private pickAt(ray: THREE.Ray, hits?: {o:FObj;t:number}[]): { o: FObj; p: V3 } | null {
    // 描いている範囲の手前の面（断面 = 手前を切る距離。正投影の切らないときは目の後ろ 400 まで描く）から調べる
    // （three のレイの始点は目の位置なので、始点を手前の面へ移す）
    const cam = this.tc.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera, fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    const D = ray.direction, dn = Math.max(0.05, D.dot(fwd));
    const O = ray.origin.clone().addScaledVector(D, (cam.near - ray.origin.clone().sub(cam.position).dot(fwd)) / dn);
    const tMin = 0;
    // 手前の砂
    let tSand = Infinity;
    if (this.catVis.terrain !== false) {
      const W = this.editWorld;
      let t = tMin;
      for (let i = 0; i < 600 && t < 400; i++) {
        const x = O.x + D.x * t, y = O.y + D.y * t, z = O.z + D.z * t;
        const inTank = x > TANK.minX && x < TANK.maxX && z > TANK.minZ && z < TANK.maxZ && y < TANK.topY && y > TANK.floorY - 0.5;
        const d = inTank ? W.sandSolid(x, y, z) : Infinity;
        if (d < 0.01) {
          tSand = t;
          break;
        }
        if (!inTank) {
          // 水槽の外：水槽の外接箱まで進む
          const hb = rayBox(O, D, { min: [TANK.minX, TANK.floorY - 0.5, TANK.minZ], max: [TANK.maxX, TANK.topY, TANK.maxZ] });
          if (!hb || hb[1] <= t) break;
          t = Math.max(t + 0.01, hb[0] + 0.001);
          continue;
        }
        t += Math.max(d * 0.8, 0.01);
      }
    }
    const tri = new THREE.Vector3(), ra = new THREE.Vector3(), rb = new THREE.Vector3(), rc = new THREE.Vector3(), lr = new THREE.Ray();
    let best: { o: FObj; t: number } | null = null, bestX: { o: FObj; t: number } | null = null;
    for (const o of this.objs) {
      if (this.deleted(o) || this.hidden(o)) continue;
      const bx = rayBox(O, D, this.curBox(o));
      if (!bx || bx[1] < tMin) continue;
      const lim = Math.min(tSand + 0.02, best && !hits ? best.t : Infinity);
      if (bx[0] > lim) continue;
      let th = Infinity;
      const ranges = !o.variant && this.ad(o) === 'static' ? FIELD_RANGES.get(o.rangeId) : undefined;
      if (ranges && ranges.length) {
        // 描いている三角形（標準の位置の三角形を編集後の位置へ写す行列の逆でレイを戻す）
        const M = this.ghostMatrix(o), Mi = M.clone().invert();
        lr.set(O, D).applyMatrix4(Mi);
        for (const r of ranges) {
          if (!this.C.view.fieldMesh(r.mesh).visible) continue;
          const pos = this.C.view.fieldMesh(r.mesh).geometry.getAttribute('position'), idx = this.orig(r.mesh);
          for (let i = r.i0; i < r.i0 + r.n; i += 3) {
            ra.fromBufferAttribute(pos, idx[i]);
            rb.fromBufferAttribute(pos, idx[i + 1]);
            rc.fromBufferAttribute(pos, idx[i + 2]);
            if (!lr.intersectTriangle(ra, rb, rc, false, tri)) continue;
            tri.applyMatrix4(M);
            const t = tri.sub(O).dot(D);
            if (t >= tMin && t < th) th = t;
          }
        }
      } else {
        const sd = this.sdOf(o);
        const x = this.ad(o) === 'static' ? this.dxf(o) : null;
        const inv = x ? xfInverse(x, o.pivot) : null, k = x ? Math.min(...x.s.map(Math.abs)) : 1;
        let t = Math.max(bx[0], tMin);
        // 形の無い live の物（ポンプなど）は外接箱で選ぶ（まとまりは選ばない：子を選ぶ）
        if (!sd && this.ad(o) === 'live') th = t;
        for (let i = 0; sd && i < 400 && t <= bx[1] + 0.05; i++) {
          const px = O.x + D.x * t, py = O.y + D.y * t, pz = O.z + D.z * t;
          const d = inv ? sd(...mapPoint(inv, px, py, pz)) * k : sd(px, py, pz);
          if (d < 0.01 + (this.studioState ? Math.min(t, this.cam.dist) : t) * 0.002) {
            th = t;
            break;
          }
          t += Math.max(d * 0.8, 0.008);
        }
      }
      if (th > tSand + 0.02) continue;
      if (Number.isFinite(th)) hits?.push({o,t:th});
      if (this.xray.has(o.id)) {
        if (th < Infinity && (!bestX || th < bestX.t)) bestX = { o, t: th };
      } else if (th < Infinity && (!best || th < best.t)) best = { o, t: th };
    }
    const h = best ?? bestX;
    if (!h) return null;
    return { o: h.o, p: [O.x + D.x * h.t, O.y + D.y * h.t, O.z + D.z * h.t] };
  }

  /** レイが当たる面（組み立て済みの当たり判定 contactSolid） */
  private surfaceHit(ray: THREE.Ray): V3 | null {
    const W = this.editWorld, O = ray.origin, D = ray.direction;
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
      (M.line.material as THREE.Material).dispose();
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
    if(!on)this.closeLandscape();
    this.active = on;
    this.displayVersion++;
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
      V.updateFieldBodies(true);
      this.tc.enabled = !this.studioState;
      this.refreshAll();
    } else {
      this.clearBeds();
      for (const id of this.previews.keys()) clearPreview(id);
      this.previews.clear();
      applyLiveLayout(FIELD.layout,this.C.params,this.lastLive,false);
      V.fieldView = null;
      this.tc.enabled = false;
      this.tc.detach();
      this.tc.getHelper().visible = false;
      this.climbWire.visible = this.selBox.visible = false;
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
    F.terrain.visible = v('terrain')&&!this.draftBeds.has(BED_ID);
    V.digFx.showDugMesh(F.terrain.visible);
    F.pebbles.visible = v('terrain')&&!this.draftBeds.size;
    for(const {preview} of this.draftBeds.values())preview.root.visible=v('terrain');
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
    if (!saveDraft(this.draft)) return this.C.toast('下書きを保存できません');
    try {
      sessionStorage.setItem(FIELD_TEST_KEY, '1');
      sessionStorage.setItem(FIELD_START_KEY, JSON.stringify(this.start));
      if (FIELD_STUDIO) {
        const url = new URL(location.href);
        url.searchParams.delete('field');
        url.searchParams.delete('nosave');
        url.searchParams.delete('editor');
        history.replaceState(history.state,'',url);
      }
    } catch {
      return this.C.toast('このブラウザではテストを始められません（sessionStorage が使えません）');
    }
    this.C.reloadNoSave();
  }

  private layoutAction(action: 'save'|'use'|'normal'|'discard'|'backup') {
    try {
      if (action === 'save') {
        commitLayout(this.draft);
        this.C.toast(FIELD_TRIAL ? 'このタブの検証用配置を保存しました' : 'このブラウザに配置を保存しました');
        this.renderPanel();
        return;
      }
      if (action === 'discard' || action === 'backup') {
        const restored = migrateLayout(savedLayout(action === 'backup'));
        this.change(() => { this.draft = restored; });
        this.C.toast('下書きに戻しました。元に戻す操作も使えます');
        return;
      }
      if (action === 'use' && JSON.stringify(savedLayout()) !== JSON.stringify(parseLayout(JSON.stringify(this.draft)))
          && !confirm('下書きの変更を保留して、保存済みの配置で遊びますか？')) return;
      activateLayout(action === 'use');
      const url = new URL(location.href);
      url.searchParams.delete('field');
      url.searchParams.delete('editor');
      if (!FIELD_TRIAL) url.searchParams.delete('nosave');
      history.replaceState(history.state,'',url);
      this.C.reloadNoSave();
    } catch (error) {
      this.C.toast('配置の操作に失敗しました。' + (error as Error).message);
    }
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

  /** 専用画面と拡張ツール。登録・変換・プレビュー・履歴はボードと同じ経路を使う。 */
  studio() {
    const state={ ids:[] as string[], groups:[] as string[][], saved:true };
    this.studioState=state;
    this.collOn=false;
    this.setActive(true);
    const selected=()=>state.ids.map(id=>this.byId.get(id)).filter((o):o is FObj=>!!o&&!this.deleted(o));
    const outlines:THREE.Box3Helper[]=[];
    const highlight=()=>{
      const list=selected();
      for (const h of outlines) h.visible=false;
      list.slice(1).forEach((o,i)=>{
        if (!outlines[i]) {
          const h=new THREE.Box3Helper(new THREE.Box3(),0x6dffd1);
          (h.material as THREE.Material).depthTest=false;
          this.C.view.overlay.add(h);
          outlines.push(h);
        }
        const b=this.curBox(o), h=outlines[i];
        h.box.min.fromArray(b.min); h.box.max.fromArray(b.max); h.visible=true;
      });
    };
    const select=(ids:string[])=>{
      state.ids=[...new Set(ids)];
      const list=selected();
      state.ids=list.map(o=>o.id);
      this.select(list[0]??null);
      highlight();
    };
    const ray=(x:number,y:number)=>{
      const r=this.ray(x,y), camera=this.tc.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
      const f=camera.getWorldDirection(new THREE.Vector3());
      const t=(camera.near-r.origin.clone().sub(camera.position).dot(f))/Math.max(.05,r.direction.dot(f));
      return r.recast(t);
    };
    const place=(o:FObj,target?:V3,shift=0)=>{
      const src=o.id.split('~')[0], base=this.byId.get(src)??o;
      let n=1;
      while (this.byId.has(src+'~'+n)||this.draft.clones.some(c=>c.id===src+'~'+n)) n++;
      const id=src+'~'+n, x=this.dxf(o), p=parentT(src,this.draft), center=boxCenter(base.baseBox);
      const t=p.map((v,i)=>Math.round(1000*((target ? target[i]-center[i] : o.pivot[i]+x.t[i]-base.pivot[i]+(i===0?shift:0))-v))/1000) as V3;
      const a=this.draftEntry(o.id)?.a;
      this.draft.clones.push({id,src,t,...target?{}:{a:a?structuredClone(a):undefined,r:[...x.r],s:[...x.s]}});
      return id;
    };
    // 一時的に選択物の接触面を外し、棚板や岩など現在の下書きの支持面を調べる。
    const withoutSelection=<T>(fn:()=>T)=>{
      const list=selected().filter(o=>o.e.adapter==='static' && o.e.sd && o.e.kind!=='terrain');
      for(const o of list) previewField({...o.e,id:o.id},this.draft,true);
      try { return fn(); }
      finally {
        for(const o of list) {
          clearPreview(o.id); this.previews.delete(o.id); this.sync(o);
        }
      }
    };
    const preview=()=>{
      const list=selected();
      if(list.some(o=>o.e.adapter==='live'||o.e.layoutBox)) this.applyLive();
      for(const o of this.objs) if(list.includes(o)||o.e.parent&&list.some(p=>this.isDescendant(o,p))) this.sync(o);
      if(list.some(o=>o.e.adapter==='pipe')) this.drawPipes();
      this.updateSelBox(); highlight();
    };
    return {
      state, select, selected, cam:this.cam, ctx:this.C, categories:this.catVis,
      list:()=>this.objs, find:(id:string)=>this.byId.get(id),
      visible:(o:FObj)=>!this.deleted(o)&&!this.hidden(o), box:(o:FObj)=>this.curBox(o),
      xf:(o:FObj)=>this.oxf(o), layout:()=>this.draft, withoutSelection,
      point:(x:number,y:number)=>this.surfaceHit(ray(x,y)),
      measure:(pts:V3[])=>{this.measure.pts=pts;this.drawMeasure();},
      pick:(x:number,y:number,all=false)=>{
        const hits:{o:FObj;t:number}[]=[];
        const near=this.pickAt(this.ray(x,y),all?hits:undefined)?.o;
        return all ? hits.sort((a,b)=>a.t-b.t).map(h=>h.o) : near?[near]:[];
      },
      project:(p:V3)=>new THREE.Vector3(...p).project(this.tc.camera),
      view:(v:Parameters<FieldEditor['setView']>[0])=>this.setView(v),
      focus:(o:FObj)=>this.focusOn(this.curBox(o)), pan:(x:number,y:number)=>this.pan(x,y),
      grid:()=>this.toggleGrid(), gridOn:()=>this.grid.visible,
      layers:()=>this.setCatVis(), collision:()=>this.collOn,
      toggleCollision:()=>{this.collOn=!this.collOn; this.buildCollWire();},
      thumbnail:(o:FObj)=>{
        const meshes=this.copyMeshes(o,false);
        if(meshes.length)return meshes;
        const b=o.baseBox;
        // 形を登録しない出現地点は範囲の縦横比を示す。
        const g=new THREE.BoxGeometry(...b.max.map((v,i)=>Math.max(.01,v-b.min[i])));
        return [new THREE.Mesh(g,this.C.view.fieldMeshes.stand.material)];
      },
      // 試遊と中断をまたぐ履歴。違う下書きへの巻き戻しを防ぐ。
      checkpoint:()=>({ layout:this.draft,undo:this.undoS.slice(-24),redo:this.redoS.slice(-24) }),
      resume:(record:string)=>{
        const {layout,undo,redo}=JSON.parse(record);
        const normalize=(l:FieldLayout)=>JSON.stringify(parseLayout(JSON.stringify(l)));
        if(normalize(layout)!==normalize(this.draft))return;
        if(!Array.isArray(undo)||!Array.isArray(redo))return;
        for(const raw of [...undo,...redo]){
          const s=JSON.parse(raw);
          parseLayout(JSON.stringify(s.layout));
          if(!Array.isArray(s.ids)||!Array.isArray(s.groups))return;
        }
        this.undoS=undo; this.redoS=redo;
      },
      attrs:(o:FObj)=>this.attrDefs(o).map(d=>this.attrRow(o,d)).join(''),
      input:(e:Event)=>this.onChange(e), action:(e:MouseEvent)=>this.onClick(e),
      history:()=>({undo:this.undoS.length,redo:this.redoS.length}),
      undo:()=>this.undo(), redo:()=>this.redo(),
      change:(fn:(draft:FieldLayout)=>void)=>this.change(()=>fn(this.draft)),
      create:(o:FObj,target:V3,drop?:()=>number)=>{
        this.pushUndo();
        const id=place(o,target);
        this.refreshAll();
        select([id]);
        const clone=selected()[0];
        if(drop&&clone?.move[1]&&clone.e.adapter==='static'){
          const dy=drop();
          if(Number.isFinite(dy)&&Math.abs(dy)<this.cam.dist*.4){
            const x=this.oxf(clone);
            this.setXf(clone,{...x,t:[x.t[0],x.t[1]+dy,x.t[2]]});
            this.refreshAll();
          }
        }
        this.commit();
      },
      duplicate:()=>{
        const list=selected(), boxes=list.map(o=>this.curBox(o));
        const shift=Math.max(...boxes.map(b=>b.max[0]))-Math.min(...boxes.map(b=>b.min[0]))+.1;
        let ids:string[]=[];
        this.change(()=>{
          ids=list.map(o=>place(o,undefined,shift));
          for(const group of state.groups.slice()){
            const copy=group.filter(id=>state.ids.includes(id)).map(id=>ids[state.ids.indexOf(id)]);
            if(copy.length>1) state.groups.push(copy);
          }
        });
        select(ids);
      },
      remove:()=>this.change(()=>{
        for(const id of state.ids) if(!this.isClone(id)) this.draft.objects[id]={...this.draft.objects[id],deleted:true};
        this.draft.clones=this.draft.clones.filter(c=>!state.ids.includes(c.id));
        state.groups=state.groups.map(g=>g.filter(id=>!state.ids.includes(id))).filter(g=>g.length>1);
        state.ids=[];
      }),
      // 画面の移動量は常に開始時から測る。二本目・割り込みは履歴と保存に触れず巻き戻す。
      begin:()=>{
        const before=this.snapshot(), list=selected();
        const roots=list.filter(o=>!list.some(p=>p!==o&&this.isDescendant(o,p)));
        const items=roots.map(o=>({o,x:o.e.viewTransform?.(this.dxf(o))??this.oxf(o),
          pts:o.e.adapter==='pipe'?this.pipePts(o.id.slice(5)):null}));
        if(this.collWire) this.collWire.visible=false;
        return {
          move:(delta:V3,angle=0,scale=1)=>{
            for(const {o,x,pts} of items){
              if(pts){
                const name=o.id.slice(5);
                this.draft.pipes[name]={...this.draft.pipes[name],pts:pts.map(p=>p.map((v,i)=>v+delta[i]) as V3)};
                continue;
              }
              const t=x.t.map((v,i)=>v+(o.move[i]?delta[i]:0)) as V3;
              const axis=o.rot[1]?1:o.rot.indexOf(true);
              const r=x.r.map((v,i)=>v+(i===axis?angle:0)) as V3;
              const s=x.s.map((v,i)=>o.scale[i]?Math.max(.05,v*scale):v) as V3;
              if(o.e.ops.uniformXZ) s[2]=s[0];
              const xf={t,r,s};
              this.setXf(o,o.e.editTransform?.(xf)??xf);
            }
            preview();
          },
          end:(cancel=false)=>{
            if(cancel) this.restoreSnapshot(before);
            else if(this.snapshot()!==before){this.pushUndo(before); this.commit();}
            this.refreshAll(); highlight();
          },
        };
      },
    };
  }

  private bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (!this.active || (this.studioState&&!this.landscape)) return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT')) return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      let used = true;
      if (ctrl && k === 'z') e.shiftKey ? this.redo() : this.undo();
      else if (ctrl && k === 'y') this.redo();
      else if(this.landscape){if(k==='escape')this.closeLandscape();else return;}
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

  private duplicate(create = false) {
    const o = this.sel;
    if (!o || !o.e.ops.dup) return this.C.toast('この物は複製できません（登録の ops.dup）');
    const src = o.rangeId !== o.id ? this.draft.clones.find((c) => c.id === o.id)?.src ?? o.rangeId : o.id.split('~')[0];
    const srcObj = this.byId.get(src);
    let n = 1;
    while (this.byId.has(`${src}~${n}`) || this.draft.clones.some((c) => c.id === `${src}~${n}`)) n++;
    const x = this.dxf(o);
    const id = `${src}~${n}`;
    const b = this.curBox(o);
    const shift = Math.max(0.6, (b.max[0] - b.min[0]) * (o.e.ops.create ? 1.1 : 0.6));
    // （複製の変換は元の物の基準点から。元の物を動かした分も引き継ぐ）
    const base = srcObj ? srcObj.pivot : o.pivot;
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const t: V3 = [r3(o.pivot[0] + x.t[0] - base[0] + shift), r3(o.pivot[1] + x.t[1] - base[1]), r3(o.pivot[2] + x.t[2] - base[2])];
    if (create && o.e.preview) {
      const centre = boxCenter(o.baseBox);
      this.cam.target.toArray().forEach((v,i) => t[i] = r3(v-centre[i]));
    }
    const attrs = this.draftEntry(o.id)?.a;
    this.change(() => this.draft.clones.push({ id, src, t, a: !create && attrs ? { ...attrs } : undefined, r: create || isIdent({ ...x, t: [0, 0, 0], s: [1, 1, 1] }) ? undefined : x.r, s: create || x.s.every((v) => v === 1) ? undefined : x.s }));
    const c = this.byId.get(id);
    if (c) this.select(c);
  }

  private remove() {
    const o = this.sel;
    if (!o || !o.e.ops.del || (o.e.catalogOnly && !this.isClone(o.id))) return this.C.toast('この物は削除できません（登録の ops.del。配管は点を減らせます）');
    this.change(() => {
      if (this.isClone(o.id)) this.draft.clones = this.draft.clones.filter((c) => c.id !== o.id);
      else this.draft.objects[o.id] = { ...this.draft.objects[o.id], deleted: true };
    });
  }

  private restoreObj(o: FObj) {
    this.change(() => {
      if (this.ad(o) === 'pipe') delete this.draft.pipes[o.id.slice(5)];
      else if (this.isClone(o.id)) {
        const c = this.draft.clones.find((q) => q.id === o.id);
        if (c) Object.assign(c, { t: undefined, r: undefined, s: undefined, a: undefined });
      } else delete this.draft.objects[o.id];
    });
  }

  private setNum(o: FObj, field: 't' | 'r' | 's', k: number, v: number) {
    if (!Number.isFinite(v)) return;
    this.change(() => {
      const x = this.oxf(o);
      const n: FieldXf = { t: [...x.t], r: [...x.r], s: [...x.s] };
      if (field === 's') v = Math.max(0.05, v);
      n[field][k] = v;
      if (o.e.ops.uniformXZ && field === 's' && k === 0) n.s[2] = v;
      this.setXf(o, n);
    }, true);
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
      if (this.ad(o) === 'pipe') {
        const name = o.id.slice(5), pts = this.pipePts(name);
        let len = 0;
        for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
        L.push(`${o.label}：内径（半径）${this.pipeInner(name).toFixed(3)}・点 ${pts.length}・長さ ${len.toFixed(2)}・高さ ${b.min[1].toFixed(2)}〜${b.max[1].toFixed(2)}`);
        L.push(`始点 (${pts[0].map(f2).join(', ')}) → 終点 (${pts[pts.length - 1].map(f2).join(', ')})`);
      } else {
        const c = boxCenter(b);
        L.push(`${o.label}（${o.id}）・中心 (${c.map(f2).join(', ')})`);
        const x = this.oxf(o);
        L.push(`移動 (${x.t.map(f2).join(', ')})・回転 (${x.r.map((v) => v.toFixed(0)).join(', ')})°・倍率 (${x.s.map(f2).join(', ')})`);
        if (o.e.parent) {
          const p = parentT(o.id, this.draft);
          L.push(`親：${this.byId.get(o.e.parent)?.label ?? o.e.parent}（親から引き継ぐ移動 (${p.map(f2).join(', ')})）`);
        }
        const kids = this.objs.filter((q) => q.e.parent === o.id).length;
        if (kids) L.push(`子：${kids}（動かすと付いてくる）`);
        const d = this.dims;
        if (d) L.push(`実寸（当たり判定）：幅 ${d.w.toFixed(2)} × 高さ ${d.h.toFixed(2)} × 奥行 ${d.d.toFixed(2)}・上端 y ${d.top.toFixed(2)}（水面 ${d.top >= TANK.waterY ? '+' : ''}${(d.top - TANK.waterY).toFixed(2)}・縁 ${(d.top - TANK.topY).toFixed(2)}）・下端 y ${d.bottom.toFixed(2)}`);
        else L.push(`外接箱：${(b.max[0] - b.min[0]).toFixed(2)} × ${(b.max[1] - b.min[1]).toFixed(2)} × ${(b.max[2] - b.min[2]).toFixed(2)}・上端 y ${b.max[1].toFixed(2)}`);
      }
      const st = this.ad(o) !== 'static' ? '' : o.e.catalogOnly && !this.isClone(o.id) ? '未配置' : this.deleted(o) ? '削除（下書き）' : o.rangeId !== o.id ? '複製（下書き）' : this.moved(o) ? '変更（下書き）' : '';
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
      const ok = (n: string) => !PIPE_BASE[n] ? '—' : `${r < inn(n) ? '○' : '×'} / ${rs < inn(n) ? '○' : '×'}`;
      rows.push(`${m}${m === this.C.molts() ? '（今）' : ''}　${r.toFixed(3)}　${(r * 2).toFixed(2)}　${(r * 0.75).toFixed(2)}　${ok('drain')}　${ok('fall')}　${ok('ret')}`);
    }
    return rows.join(String.fromCharCode(10));
  }

  private renderPanel(keepInputs = false) {
    const el = this.el;
    if (!el) return;
    const on = this.active, o = this.sel;
    const b = (act: string, label: string, cls = '') => `<button type="button" data-a="${act}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
    const chk = (k: string, label: string) => `<label><input type="checkbox" data-v="${k}"${this.catVis[k] !== false ? ' checked' : ''}> ${label}</label>`;
    const pend = this.pendingCount();
    const scope = FIELD_TRIAL ? '検証場・このタブのみ' : 'このブラウザのみ';
    const current = FIELD.test ? '下書きでテスト中' : FIELD.local ? '保存配置でプレイ中' : '標準配置';
    let h = `<div class="db-bar">${b('landscape','地形・自然を編集','fe-main')}<a href="?landscape=1" target="_blank" rel="noopener">専用の制作場 ↗</a></div><p class="db-note"><b>${current}</b>　${scope}。下書きは自動保存。保存配置とテストでは通常の進行を読み書きしません。</p>
      <div class="db-bar">${b('save','配置を保存','fe-main')}${b('use','保存配置で遊ぶ')}${b('normal','標準で遊ぶ')}</div>
      <div class="db-bar">${b('discard','保存時に戻す')}${b('backup','前の保存を復元')}</div>`;
    if (FIELD_STUDIO) h += `<div class="db-bar">${b('studio','制作 · 保存・共有・正式公開','fe-main')}</div>`;
    h += `<div class="db-bar">${b('toggle', on ? '確認・編集を終える（ゲームへ）' : '確認・編集を始める', 'fe-main')}<span class="fe-pend">プレイ中の配置との差 ${pend} 件</span></div>`;
    if (on) {
      const c = this.cam;
      h += `<div class="db-bar"><span>視点</span>${b('v:free', '自由')}${b('v:top', '上')}${b('v:front', '正面')}${b('v:back', '背面')}${b('v:left', '左')}${b('v:right', '右')}${b('ortho', c.ortho ? '正投影 ✓' : '透視投影 ✓')}${b('tocrab', 'カニへ')}${o ? b('focus', '選んだ物へ（F）') + b('visit', 'クリエイティブで物体の前へ') : ''}</div>`;
      h += `<div class="db-bar"><span>断面（手前を切る距離）</span><input type="range" data-a="cut" min="0" max="80" step="0.5" value="${c.cut}"><span>${c.cut ? c.cut.toFixed(1) : '切らない'}</span></div>`;
      h += `<div class="db-bar fe-vis"><span>表示</span>${chk('terrain', '砂・小石')}${chk('rocks', '岩')}${chk('woods', '流木')}${chk('plants', '水草・苔')}${chk('water', '水・ガラス・配管')}${chk('fx', '泡・粒')}${chk('frame', '水槽の枠')}${chk('stand', '台の中・家具')}${chk('outer', '台の外側')}${chk('room', '部屋')}</div>`;
      h += `<div class="db-bar"><span>補助</span>${b('grid', this.grid.visible ? '格子 ✓（G）' : '格子（G）')}${b('coll', this.collOn ? '当たり判定の形 ✓' : '当たり判定の形')}${b('boxes', this.allBoxes ? '全部の外接箱 ✓' : '全部の外接箱')}${b('measure', this.measure.mode === 'measure' ? '距離を測る（クリック）✓' : '距離を測る')}</div>`;
      h += `<div class="db-bar"><span>編集</span>${b('m:translate', `移動（W）${this.gizmoMode === 'translate' ? ' ✓' : ''}`)}${b('m:rotate', `回転（E）${this.gizmoMode === 'rotate' ? ' ✓' : ''}`)}${b('m:scale', `拡大（R）${this.gizmoMode === 'scale' ? ' ✓' : ''}`)}
        <label>吸着 <select data-a="snap"><option value="0">なし</option><option value="0.05">0.05</option><option value="0.1">0.1</option><option value="0.25">0.25</option><option value="0.5">0.5</option><option value="1">1</option></select></label>
        ${b('undo', `元に戻す（Ctrl+Z）${this.undoS.length ? ` ${this.undoS.length}` : ''}`)}${b('redo', `やり直す（Ctrl+Y）${this.redoS.length ? ` ${this.redoS.length}` : ''}`)}</div>`;
      if (o) {
        const A = this.ad(o), del = this.deleted(o);
        h += `<div class="fe-sel"><b>${esc(o.label)}</b> <span class="db-note">${esc(o.cat)}・${esc(o.e.kind)}</span><div class="db-bar">`;
        if (o.e.ops.create) h += b('create', '新規配置');
        if (o.e.ops.dup && !del) h += b('dup', '複製（Ctrl+D）');
        if (o.e.ops.del && !del) h += b('del', '削除（Del）');
        if (this.hasRange(o)) h += `${b('hide', this.hidden(o) ? '非表示 ✓' : '非表示')}${b('xray', this.xray.has(o.id) ? '透過 ✓' : '透過')}`;
        if (o.e.parent && this.byId.has(o.e.parent)) h += b(`sel:${o.e.parent}`, `親を選ぶ（${esc(this.byId.get(o.e.parent)!.label)}）`);
        h += `${b('reset', 'この物を標準へ')}${b('desel', '選択をやめる（Esc）')}</div>`;
        if (o.e.note) h += `<p class="db-note">${esc(o.e.note)}</p>`;
        if (A === 'pipe') {
          const name = o.id.slice(5), pts = this.pipePts(name);
          h += `<div class="db-bar"><label>内径（半径）<input type="number" data-a="inner" step="0.01" min="0.1" value="${this.pipeInner(name)}"></label>${b('pt:-1', `管ぜんたい${this.pipePt < 0 ? ' ✓' : ''}`)}</div><div class="fe-pts">`;
          pts.forEach((p, i) => (h += `<div class="db-bar">${b(`pt:${i}`, `点 ${i + 1}${i === this.pipePt ? ' ✓' : ''}`)}${[0, 1, 2].map((k) => `<input type="number" step="0.05" data-a="pp:${i}:${k}" value="${f2(p[k])}">`).join('')}${b(`pins:${i}`, '後ろに足す')}${pts.length > 2 ? b(`pdel:${i}`, '消す') : ''}</div>`));
          h += `</div><p class="db-note">管と当たり判定は即時更新。水流と砂の開口部の描画はプレイ開始時に更新します（橙の線は下書き）。排水管の始点 = 水面の口・給水管の終点 = 吐き出し口・滝へ戻る管の終点 = 滝の口。</p>`;
        } else if (!del) {
          const x = this.oxf(o);
          const row = (f: 't' | 'r' | 's', label: string, ok: B3) => (ok.some(Boolean) ? `<div class="db-bar"><span class="fe-l">${label}</span>${[0, 1, 2].map((k) => `<input type="number" step="${f === 'r' ? 5 : 0.05}" data-a="n:${f}:${k}" value="${f === 'r' ? x.r[k].toFixed(1) : f2(x[f][k])}"${ok[k] ? '' : ' disabled'}>`).join('')}</div>` : '');
          h += row('t', '移動 x y z', o.move) + row('r', '回転 x y z（度）', o.rot) + row('s', '倍率 x y z', [o.scale[0], o.scale[1], o.scale[2] && !o.e.ops.uniformXZ]);
          if (!o.move.some(Boolean)) h += `<p class="db-note">この物は単独では動かせません（親と一緒に動く）。</p>`;
          if (A === 'live') h += `<p class="db-note">すぐ反映されます（live）。</p>`;
          const ads = this.attrDefs(o);
          if (ads.some(d=>d.key==='climbMode')) h += '<p class="db-note">「範囲内で許可」で緑の枠内の表面を登れます。始点と終点は各軸の 0〜1。垂直は90°、それを超える面には天井歩行も必要です。</p>';
          if (ads.length) h += `<div class="fe-attrs"><b>固有の属性</b>${ads.map((d) => this.attrRow(o, d)).join('')}</div>`;
        } else if (o.e.catalogOnly) h += '<p class="db-note">未配置。「新規配置」で視点の中心に追加できます。</p>';
        else h += `<p class="db-note">削除してあります（「この物を標準へ」で戻す）。</p>`;
        h += `</div>`;
      }
      h += `<pre class="db-growth fe-info"></pre>`;
      h += `<details class="fe-list"><summary>物の一覧（分類別・${this.objs.length}）</summary><div class="db-bar">
        <input type="search" class="fe-query" placeholder="名前・分類・ID" aria-label="配置物を検索" value="${esc(this.query)}">
        <label><input type="checkbox" class="fe-create" ${this.placeable?'checked':''}> 新規配置できる種類</label>
      </div><div class="fe-results">${this.listHtml()}</div></details>`;
      h += `<details><summary>寸法</summary><pre class="db-growth">${this.constText()}</pre></details>`;
      h += `<details><summary>体の大きさと通れる所（段階ごと）</summary><pre class="db-growth">${this.bodyText()}</pre><p class="db-note">硬 = 硬い殻・柔 = 脱皮直後（体を縮められる）。段の目安 = 越えられる段の高さ（半径 × 0.75）。成長の段階は「成長」の欄・下の「テストの開始」で変えられます。</p></details>`;
    }
    const st = this.start;
    h += `<details${on ? '' : ' open'}><summary>テストの開始（反映してプレイ）</summary><div class="db-bar"><span>位置 ${st.pos ? `(${st.pos.map(f2).join(', ')})` : '開始地点'}</span>${on ? b('startpick', this.measure.mode === 'start' ? 'クリックで選ぶ ✓' : 'クリックで選ぶ') : ''}${b('startcrab', '今のカニの位置')}${b('startclr', '指定しない')}</div>
      <div class="db-bar"><label>成長の段階 <select data-a="molts"><option value="">今のまま</option>${Array.from({ length: MOLT_AT.length + 1 }, (_, i) => `<option value="${i}"${st.molts === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label><label><input type="checkbox" data-a="soft"${st.soft ? ' checked' : ''}> ソフトシェル（脱皮直後）</label></div>
      <div class="db-bar">${b('play', '反映してプレイ（読み込み直す）', 'fe-main')}${FIELD.test ? b('normal', '標準の配置に戻る') : ''}</div></details>`;
    h += `<details><summary>配置データ（JSON）</summary><div class="db-bar">${b('export', '書き出す')}${b('import', '読み込む')}${b('copy', 'コピー')}${b('std', 'すべて標準へ戻す')}</div><input type="file" accept=".json,application/json" class="fe-file" hidden><p class="db-note">書き出し・読み込みはバックアップ用です。</p></details>`;
    if (keepInputs) {
      // change はフォーカス移動前にも起きる。欄を作り直すと入力中のキーボードや次にタップした欄を失う。
      const next = document.createElement('template');
      next.innerHTML = h;
      const sel = 'input:is([type="number"], [type="range"])[data-a]';
      const key = (input: HTMLInputElement) => `${input.type}:${input.dataset.a}`;
      const values = new Map(Array.from(next.content.querySelectorAll<HTMLInputElement>(sel), (input) => [key(input), input.value]));
      for (const input of el.querySelectorAll<HTMLInputElement>(sel)) {
        const value = values.get(key(input));
        if (value !== undefined) input.defaultValue = input.value = value;
      }
      el.querySelector('.fe-pend')!.textContent = `プレイ中の配置との差 ${pend} 件`;
      return;
    }
    const expanded = el.querySelector<HTMLDetailsElement>('.fe-list')?.open;
    el.innerHTML = h;
    const list = el.querySelector<HTMLDetailsElement>('.fe-list');
    if (list) {
      list.open = !!expanded;
      const query = list.querySelector<HTMLInputElement>('.fe-query')!;
      const create = list.querySelector<HTMLInputElement>('.fe-create')!;
      query.oninput = create.onchange = () => {
        this.query = query.value;
        this.placeable = create.checked;
        list.querySelector('.fe-results')!.innerHTML = this.listHtml();
      };
    }
    const snap = el.querySelector<HTMLSelectElement>('select[data-a="snap"]');
    if (snap) snap.value = String(this.snapT);
    el.querySelector('.fe-info') && ((el.querySelector('.fe-info') as HTMLElement).textContent = this.infoText());
    el.onclick = (e) => this.onClick(e);
    el.onchange = (e) => this.onChange(e);
    el.oninput = (e) => {
      const t = e.target as HTMLInputElement;
      if (t.type === 'range' && t.dataset.a?.startsWith('at:') && this.sel) {
        if (!this.rangeEdit) {
          this.pushUndo();
          this.rangeEdit = true;
        }
        const key = t.dataset.a.slice(3);
        this.setAttr(this.sel,key,t.valueAsNumber);
        this.refreshAll();
        const n=t.parentElement?.querySelector<HTMLInputElement>('input[type=number]');
        if (n) n.value=t.value;
      }
      if (t.dataset.a === 'cut') {
        this.cam.cut = Number(t.value);
        (t.nextElementSibling as HTMLElement).textContent = this.cam.cut ? this.cam.cut.toFixed(1) : '切らない';
      }
    };
    el.querySelector<HTMLInputElement>('.fe-file')!.onchange = async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        this.importText(await f.text());
        this.C.toast('配置データを読み込みました（下書き）');
      } catch (err) {
        this.C.toast(`読み込めません：${(err as Error).message}`);
      }
    };
  }

  private snapT = 0;
  private rangeEdit = false;

  /** 配置データ（JSON の文字列）を下書きへ読み込む（旧形式は共通の形へ移す） */
  importText(text: string) {
    const l = migrateLayout(parseLayout(text));
    this.change(() => (this.draft = l));
  }

  /** モバイル用のツールバーからも同じ保存・公開画面を開く。 */
  openStudio(play=()=>this.applyAndPlay(), restored?:()=>void) {
    openStudio(()=>this.draft,(text,base)=>{
      const next = migrateLayout(parseLayout(text));
      if (!saveDraft(next,base)) throw Error('下書きの競合または容量不足のため復元できません');
      this.pushUndo();
      this.draft = next;
      this.refreshAll();
      this.renderPanel();
      restored?.();
      this.C.toast('下書きに復元しました');
    },play,()=>this.openLandscape());
  }

  private query = '';
  private placeable = false;

  openCatalog(query: string) {
    this.query = query;
    this.setActive(true);
    const list = this.el?.querySelector<HTMLDetailsElement>('.fe-list');
    if (list) {
      list.open = true;
      list.scrollIntoView({ block: 'start' });
    }
  }

  private listHtml(): string {
    const matches=fieldSearch(this.query);
    const groups = new Map<string, FObj[]>();
    for (const o of this.objs) {
      if (this.placeable && (!o.e.ops.create || this.isClone(o.id))) continue;
      if (!matches(o)) continue;
      const a = groups.get(o.cat) ?? [];
      a.push(o);
      groups.set(o.cat, a);
    }
    let h = '';
    if (!groups.size) return '<p class="db-note">一致する物がありません。</p>';
    const cats = [...FIELD_CATS.filter((c) => groups.has(c)), ...[...groups.keys()].filter((c) => !FIELD_CATS.includes(c))];
    for (const cat of cats) {
      const a = groups.get(cat)!;
      h += `<div class="fe-cat"><b>${esc(cat)}</b>（${a.length}）<div class="db-bar">${a.map((o) => {
        const ed = this.draftEntry(o.id);
        const mark = o.e.catalogOnly && !this.isClone(o.id) ? '＋' : this.deleted(o) ? '✕' : this.hidden(o) ? '非表示 ' : o.rangeId !== o.id ? '＋' : this.moved(o) || (this.ad(o) !== 'static' && ed && (!isIdent(xfOf(ed)) || ed.a)) ? '＊' : '';
        return `<button type="button" data-a="sel:${esc(o.id)}"${this.sel === o ? ' class="on"' : ''}>${mark}${esc(o.label)}</button>`;
      }).join('')}</div></div>`;
    }
    return h + '<p class="db-note">＊ 変更・＋ 未配置または複製・✕ 削除（static の物は「反映してプレイ」で反映）。一覧は共通の登録（registerField）から作る。水槽の内寸・水位・底床厚は、選択した物の固有属性から変更します。</p>';
  }

  /** 固有属性の入力欄（属性の定義から作る） */
  private attrRow(o: FObj, d: AttrDef): string {
    const v = this.attrVal(o, d), id = `at:${d.key}`;
    const set = this.draftEntry(o.id)?.a?.[d.key] !== undefined;
    const num = (val: number, extra = '') => `<input type="number" data-a="${id}${extra}" min="${d.min}" max="${d.max}" step="${d.step}" value="${Number(val.toFixed(4))}">`;
    let c = '';
    switch (d.kind) {
      case 'bool':
        c = `<input type="checkbox" data-a="${id}"${v === true || v === 1 ? ' checked' : ''}>`;
        break;
      case 'enum':
        c = `<select data-a="${id}">${(d.options ?? []).map(([ov, name]) => `<option value="${ov}"${Number(v) === ov ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`;
        break;
      case 'color':
        c = `<input type="color" data-a="${id}" value="#${(Number(v) >>> 0).toString(16).padStart(6, '0').slice(-6)}">`;
        break;
      case 'text':
        c = `<input type="text" data-a="${id}" value="${esc(String(v))}">`;
        break;
      case 'vec3': {
        const a = (Array.isArray(v) ? v : [0, 0, 0]) as V3;
        c = [0, 1, 2].map((k) => num(a[k], `:${k}`)).join('');
        break;
      }
      default:
        c = `<input type="range" data-a="${id}" min="${d.min}" max="${d.max}" step="${d.step}" value="${Number(v)}">${num(Number(v))}`;
    }
    return `<div class="db-bar fe-attr"><span class="fe-l">${esc(d.label)}${set ? ' ＊' : ''}</span>${c}${d.unit ? `<small>${esc(d.unit)}</small>` : ''}<button type="button" data-a="atr:${d.key}" title="標準へ">↺</button><small>${d.live || o.e.variant || /^(climb|ceiling)/.test(d.key) ? 'すぐ反映' : 'プレイ時に適用'}</small></div>${d.desc ? `<p class="db-note">${esc(d.desc)}</p>` : ''}`;
  }

  private onClick(e: MouseEvent) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!t || t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
    const a = t.dataset.a!;
    const o = this.sel;
    if (a === 'landscape') return this.openLandscape();
    if (a === 'toggle') return this.setActive(!this.active);
    if (a === 'studio') return this.openStudio();
    if (a.startsWith('v:')) return this.setView(a.slice(2) as 'free');
    if (a.startsWith('m:')) return this.setMode(a.slice(2) as 'translate');
    if (a.startsWith('sel:')) {
      const n = this.byId.get(a.slice(4));
      if (n) {
        this.select(n);
        this.el?.querySelector('.fe-sel')?.scrollIntoView({block:'nearest'});
      }
      return;
    }
    if (a.startsWith('pt:')) return this.select(o, Number(a.slice(3)));
    if (a.startsWith('atr:') && o) return this.change(() => this.setAttr(o, a.slice(4), undefined));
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
      case 'visit':
        if (o) {
          if (o.rangeId !== o.id || this.deleted(o)) {
            this.C.toast('「反映してプレイ」で配置した物へ移動できます');
            return;
          }
          const id = o.id.slice(5);
          const pipe = FIELD.layout.pipes[id];
          const box = this.ad(o) === 'pipe'
            ? this.ptsBox(pipe?.pts ?? PIPE_BASE[id].pts, (pipe?.inner ?? PIPE_BASE[id].inner) + .08)
            : o.applied ? xfBox(o.baseBox, xfMatrix(o.applied, o.pivot)) : this.curBox(o);
          const direction: V3 = [Math.sin(this.cam.yaw), 0, Math.cos(this.cam.yaw)];
          this.setActive(false);
          this.C.visitObject(box, direction);
        }
        return;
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
      case 'create': this.duplicate(true); break;
      case 'dup':
        return this.duplicate();
      case 'del':
        return this.remove();
      case 'hide':
        if (o) this.change(()=>this.setAttr(o,'fieldVisible',this.hidden(o) ? undefined : false));
        return;
      case 'xray':
        if (o) {
          const s = this.xray;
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
      case 'save':
      case 'use':
      case 'discard':
      case 'backup':
      case 'normal':
        return this.layoutAction(a);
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
        this.change(() => (this.draft = migrateLayout(baseLayout())));
        this.C.toast('下書きを標準配置に戻しました。保存配置は変更していません');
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
    const numberInput = t instanceof HTMLInputElement && t.type === 'number';
    const num = numberInput ? t.valueAsNumber : Number(t.value);
    if (numberInput && !Number.isFinite(num)) {
      t.value = t.defaultValue;
      return;
    }
    if (a.startsWith('n:')) {
      const [, f, k] = a.split(':');
      return this.setNum(o, f as 't' | 'r' | 's', Number(k), num);
    }
    if (a === 'inner') {
      if (!Number.isFinite(num) || num <= 0.05) {
        if (numberInput) t.value = t.defaultValue;
        return;
      }
      const name = o.id.slice(5);
      this.change(() => (this.draft.pipes[name] = { ...this.draft.pipes[name], inner: num }), numberInput);
      return;
    }
    if (a.startsWith('pp:') && Number.isFinite(num)) {
      const [, i, k] = a.split(':').map(Number);
      const name = o.id.slice(5);
      this.change(() => {
        const pts = this.pipePts(name).map((p) => [...p] as V3);
        pts[i][k] = num;
        this.draft.pipes[name] = { ...this.draft.pipes[name], pts };
      }, numberInput);
      return;
    }
    if (t.type==='range' && this.rangeEdit) {
      this.rangeEdit=false;
      this.commit();
      return;
    }
    if (a.startsWith('at:')) {
      const [, key, k] = a.split(':');
      const d = this.attrDefs(o).find((q) => q.key === key);
      if (!d) return;
      let v: FieldAttrValue;
      if (d.kind === 'bool') v = (t as HTMLInputElement).checked;
      else if (d.kind === 'text') v = t.value;
      else if (d.kind === 'color') v = Number.parseInt(t.value.slice(1), 16);
      else if (d.kind === 'vec3') {
        const cur = this.attrVal(o, d);
        const a3 = (Array.isArray(cur) ? [...cur] : [0, 0, 0]) as V3;
        if (!Number.isFinite(num)) return;
        a3[Number(k)] = clamp(num, d.min, d.max);
        v = a3;
      } else {
        if (!Number.isFinite(num)) return;
        v = clamp(d.kind === 'int' || d.kind === 'enum' ? Math.round(num) : num, d.kind === 'enum' ? -Infinity : d.min, d.kind === 'enum' ? Infinity : d.max);
      }
      this.change(() => this.setAttr(o, key, v), numberInput);
    }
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
