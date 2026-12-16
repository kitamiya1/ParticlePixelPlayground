import { benchLayout } from './MachineBench';
import {surfaces as mediaSurfaces} from '../media/format';
import published from './fieldStandard.json';
import { archive, canonical } from './FieldHistory';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';

// フィールドの配置データ（2026-12-04。ゲームロジック側。Three.js に依存しない）。
// 設計の考え方は docs/aquarium/field-design.md、エディターの使い方は docs/aquarium/field-editor/report.md。
// - 配置データ（FieldLayout）は「標準の配置からの差分」：物ごとの変換（移動 t・回転 r（度）・拡大 s。基準点 = 標準の外接箱の中心）・
//   削除・複製・配管の折れ線と内径・設備の調整値（照明・エサの袋）。標準の配置は FIELD_STANDARD（いまは差分なし = 現状のフィールド）。
// - 組み立て済みの配置を保持し、編集時は変更した ID の表示・距離関数・登攀面を差し替える。
// - 通常は正式配置、個人配置はブラウザ保存、下書きの試行はタブ内。通常の進行は後二者から分離する。

import { Landscape } from './Landscape';
export type V3 = [number, number, number];

/** 物ごとの変換（基準点まわり。回転は度で X → Y → Z の順） */
export interface FieldXf {
  t: V3;
  r: V3;
  s: V3;
}

/** 固有属性の値（数・ON/OFF・文字列・座標 / 寸法） */
export type FieldAttrValue = number | boolean | string | V3;

export interface FieldObjEdit {
  t?: V3;
  r?: V3;
  s?: V3;
  deleted?: boolean;
  /** 固有属性（登録の attrs の key → 値。省略 = 標準） */
  a?: Record<string, FieldAttrValue>;
}

export interface FieldClone {
  /** 複製の ID（`元の ID~番号`） */
  id: string;
  src: string;
  t?: V3;
  r?: V3;
  s?: V3;
  a?: Record<string, FieldAttrValue>;
}

export interface FieldPipeEdit {
  /** 折れ線の角（丸める前）。省略 = 標準 */
  pts?: V3[];
  /** 内径（半径）。省略 = 標準 */
  inner?: number;
}

/** 旧形式（PR #46）の設備の調整値（照明・エサの袋。EQUIP_TUNE の同じ名前の値）。読み込むと共通の変換（objects）へ移す（migrateLayout） */
export type FieldEquipKey = 'lightX' | 'lightW' | 'lightY' | 'bagX' | 'bagZ';

export interface FieldLayout {
  format: 'aqua-field';
  version: 1 | 2;
  /** 名前・メモ（書き出したファイルの見分け） */
  note?: string;
  objects: Record<string, FieldObjEdit>;
  clones: FieldClone[];
  pipes: Record<string, FieldPipeEdit>;
  equip: Partial<Record<FieldEquipKey, number>>;
}

// 候補配置だけはタブ内の独立した下書きで比較。通常のレイアウト・反映中の印を共有しない。
const query = new URLSearchParams(globalThis.location?.search);
import { habitatLayout, visitWorld } from './HabitatPlan';
import { archiveLayout } from './ArchiveMap';
export const ARCHIVE = query.has('archive');
export const LANDSCAPE_LAB = !ARCHIVE && query.has('landscape');
const trial = ARCHIVE || LANDSCAPE_LAB ? 'lab' : query.get('trial');
// 生き物とカニの検証場は同じ平地・同じ実寸を使う。
export const FIELD_TRIAL = trial === 'tide' || trial === 'reef' || trial === 'desk' || trial === 'nursery' || trial === 'shoal' || trial === 'household' || trial === 'machines' || trial === 'workshop' || trial === 'lab' ? trial : null;
const water = query.get('water');
export const SCHOOL_WATER = water === 'marine' || water === 'brackish' ? water : 'fresh';
const suffix = LANDSCAPE_LAB ? '.trial.landscape' : visitWorld ? '.habitats' : FIELD_TRIAL ? '.trial.' + FIELD_TRIAL + (trial==='shoal' ? '.'+SCHOOL_WATER : '') : '';
export const MEDIA_LAB = !suffix && query.has('mediaLab') && ['1','play'].includes(query.get('studio')??'') &&
  !query.has('coop') && !query.has('friends') && !query.has('crabtrial');
export const FIELD_KEY = 'aqua.fieldLayout.v1' + suffix + (MEDIA_LAB?'.mediaLab':'');
export const FIELD_STUDIO = !suffix && !query.has('friends') && !query.has('crabtrial');
export const FIELD_TEST_KEY = 'aqua.fieldTest' + suffix;
export const FIELD_START_KEY = 'aqua.fieldStart' + suffix;
// 専用画面の試遊は URL を離れた時点で終了。ボードの試遊フラグと通常セーブを変えない。
export const STUDIO = FIELD_STUDIO && !ARCHIVE && !query.has('coop')
  && (query.get('studio') === '1' || query.get('studio') === 'play');
export const STUDIO_START = FIELD_START_KEY + '.studio';

export function emptyLayout(): FieldLayout {
  return { format: 'aqua-field', version: 2, objects: {}, clones: [], pipes: {}, equip: {} };
}

// GitHub のレビューを経て main に入った配置だけが全員の標準になる。
export const FIELD_STANDARD = parseLayout(JSON.stringify(published));
export const SERVICE_TANK = { width:13.92, depth:8.12, height:7.2, water:4.25, substrate:1, glass:.15 };

export function baseLayout(): FieldLayout {
  if(MEDIA_LAB){
    const l=emptyLayout();
    l.note='素材の試し場';
    for(const id of ['tank:comparison','home:sofa','tilt:ramp','box:books1','box:books2'])l.objects[id]={deleted:true};
    const put=(name:string,t:V3,s:number)=>{
      const src='prop:trial-'+name;
      l.clones.push({src,id:src+'~1',t,s:[s,s,s]});
    };
    put('tv',[-26,-12,-3],.37);
    put('tvRemote',[-24,-11.8,1],.55);
    put('book',[-28,-12,1],.68);
    return l;
  }
  if (FIELD_TRIAL === 'lab') {
    const lab = emptyLayout();
    lab.objects['tank:home'] = { a: { width:48, depth:28 } };
    lab.objects['tank:comparison'] = { deleted:true };
    lab.objects['equip:light'] = { t:[-6.3,0,0], s:[2.8,1,1], a:{ power:1.25, range:44, angle:144, decay:1 } };
    if(ARCHIVE)archiveLayout(lab);
    return lab;
  }
  if (visitWorld) return habitatLayout(parseLayout(JSON.stringify(FIELD_STANDARD)));
  if (!FIELD_TRIAL) return parseLayout(JSON.stringify(FIELD_STANDARD));
  const layout = emptyLayout();
  layout.note = '比較用・未確定 ' + FIELD_TRIAL;
  if(FIELD_TRIAL==='machines')return benchLayout(layout);
  if(FIELD_TRIAL==='workshop'){
    // 床に広げた手入れ道具。配置は試走タブにだけ保持する。
    layout.objects['tank:comparison']={deleted:true};
    layout.objects['home:sofa']={deleted:true};
    layout.objects['tilt:ramp']={deleted:true};
    const put=(id:string,t:V3,a:Record<string,number|boolean>={})=>{
      layout.objects['prop:trial-'+id]={t,a:{climbMode:1,climbAngle:100,...a}};
    };
    // 作業中の床。既設の本の山や円柱のバケツと、手に取れる実物を二重に置かない。
    for(const id of ['box:books1','box:books2','cyl:bucket']) layout.objects[id]={deleted:true};
    put('bucket',[11.6,0,8.3]);
    put('pencilTin',[-23,-12,-3]);
    put('pedalBin',[-31,-12,-5]);
    put('serviceBox',[0,0,1]);
    put('drawers',[-5,0,16],{opening:35});
    put('nurseryBox',[-23,-12,3]);
    put('spareRing',[-1.8,-18.65,.85]);
    put('phone',[-26,-12+8*mm,1],{opening:20});
    put('ruler',[-27.3,-11.98,-1],{fixed:false});
    put('thread',[-28,-11.98,1],{fixed:false});
    put('capsule',[-28,-11.38,2.65],{fixed:false});
    put('book',[-31,-11.98,4.5],{fixed:false,mass:.36});
    layout.clones.push({src:'flex:hose',id:'flex:hose~1',t:[-4.03,2.04,-4.08],r:[0,64,0],
      a:{length:2.45,bulb:true,thickness:.14,buoyancy:.54}});
    layout.clones.push({src:'flex:rope',id:'flex:rope~1',t:[-36.47,-10.49,-1.96],
      a:{shape:2,length:4.02,end:[0,.72,1.62],from:'prop:trial-serviceBox#grip',thickness:.1,mass:.09}});
    return layout;
  }
  if (FIELD_TRIAL === 'household') {
    // LDK の左壁側。二つの架台の間に幅550 mmの道具収納を置く。
    layout.objects['tank:comparison'] = { t: [-8, 4.8, 12.5], a: {
      ...SERVICE_TANK, habitat: 0, circulation: .15,
    } };
    layout.objects['tilt:ramp'] = { deleted: true };
    // 既存の家具のみ保持。水槽間の経路は作らない。
    layout.objects['prop:trial-openShelf'] = { r: [0,180,0] };
    layout.objects['home:sofa'] = { deleted: true };
    layout.objects['prop:trial-cupboard'] = { r: [0,90,0], a: { opening: 36 } };
    for(const id of ['books1','books2']) layout.objects['box:'+id] = { t: [3,0,17] };
    layout.objects['prop:trial-drawers'] = { t: [0,0,3.7], a: { opening: 64 } };
    layout.objects['prop:trial-serviceBox'] = { a: { opening: 78 } };
    return layout;
  }
  if (FIELD_TRIAL !== 'desk') {
    // 既存の比較用架台だけを使う。新しい生物の標準配置や同居条件は決めない。
    const tide = FIELD_TRIAL === 'tide', nursery = FIELD_TRIAL === 'nursery';
    const env = FIELD_TRIAL === 'shoal' ? (SCHOOL_WATER==='marine'?2:SCHOOL_WATER==='brackish'?1:0) : nursery ? 0 : tide ? 1 : 2;
    layout.objects['tank:comparison'] = { a: {
      habitat: env, width: tide ? 14 : 15.7, depth: 9.7, height: tide ? 7 : 10,
      water: tide ? 2.35 : 8.4, substrate: tide ? 1.65 : 1.2, circulation: nursery ? .4 : tide ? .18 : .85, lampOn: true,
    } };
  }
  return layout;
}

/** 読み込んだ JSON を検査して整える（形の違う値は捨てる） */
export function parseLayout(text: string): FieldLayout {
  const j = JSON.parse(text) as Partial<FieldLayout>;
  if (!j || j.format !== 'aqua-field') throw new Error('フィールドの配置データ（format: aqua-field）ではありません');
  if (j.version !== 1 && j.version !== 2 && j.version !== undefined) throw new Error('未対応の配置バージョンです');
  const v3 = (v: unknown): V3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1], v[2]] : undefined);
  const scale = (v:unknown) => {
    const s = v3(v);
    if (s && s.some(n => n <= 0)) throw new Error('倍率は正の値を指定してください');
    return s;
  };
  const attrs = (a: unknown): Record<string, FieldAttrValue> | undefined => {
    if (!a || typeof a !== 'object') return undefined;
    const o: Record<string, FieldAttrValue> = {};
    for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
      if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || typeof v === 'string') o[k] = v;
      else if (v3(v)) o[k] = v3(v)!;
    }
    if ('landscape' in o) Landscape.read(o.landscape);
    return Object.keys(o).length ? o : undefined;
  };
  const out = emptyLayout();
  out.version = j.version === 2 ? 2 : 1;
  out.note = typeof j.note === 'string' ? j.note : undefined;
  for (const [id, e] of Object.entries(j.objects ?? {})) {
    if (!e || typeof e !== 'object') continue;
    out.objects[id] = { t: v3(e.t), r: v3(e.r), s: scale(e.s), deleted: e.deleted === true || undefined, a: attrs(e.a) };
  }
  for (const c of j.clones ?? []) if (c && typeof c.id === 'string' && typeof c.src === 'string') out.clones.push({ id: c.id, src: c.src, t: v3(c.t), r: v3(c.r), s: scale(c.s), a: attrs(c.a) });
  for (const [k, p] of Object.entries(j.pipes ?? {})) {
    if (!p) continue;
    const pts = Array.isArray(p.pts) ? p.pts.map(v3).filter((q): q is V3 => !!q) : undefined;
    out.pipes[k] = { pts: pts && pts.length >= 2 ? pts : undefined, inner: typeof p.inner === 'number' && p.inner > 0.05 ? p.inner : undefined };
  }
  for (const [k, v] of Object.entries(j.equip ?? {})) if (typeof v === 'number' && Number.isFinite(v)) out.equip[k as FieldEquipKey] = v;
  mediaSurfaces(out);
  return out;
}

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

const BASE_KEY = FIELD_KEY + '.base';
let expected: string | null = null;
let draftBase = canonical(FIELD_STANDARD);
export function draftOrigin() { return draftBase; }
export function draftChangedElsewhere() { return FIELD_STUDIO && localStorage.getItem(FIELD_KEY) !== expected; }
export let historyWarning = '';

/** 保存してある下書き（無ければ標準の写し） */
export function loadDraft(): FieldLayout {
  try {
    const t = (FIELD_TRIAL ? sessionStorage : localStorage).getItem(FIELD_KEY);
    if (FIELD_STUDIO) {
      if (t) draftBase = localStorage.getItem(BASE_KEY) ?? '';
      expected = t;
    }
    if (t) return parseLayout(t);
  } catch {
    /* 壊れた下書きは捨てる */
  }
  return baseLayout();
}

export function saveDraft(l: FieldLayout, origin = draftBase) {
  try {
    const data = JSON.stringify(l);
    if (FIELD_STUDIO) {
      const conflict = draftChangedElsewhere();
      if (conflict || expected !== data) {
        void archive(conflict ? '別タブとの競合' : '自動保存',data,origin,!conflict)
          .catch(()=>{ historyWarning = '履歴を保存できません。空き容量とブラウザの設定を確認してください。'; });
      }
      if (conflict) return false;
      if (expected === null || draftBase !== origin) localStorage.setItem(BASE_KEY,origin);
      localStorage.setItem(FIELD_KEY,data);
      expected = data;
      draftBase = origin;
    } else layoutStorage().setItem(FIELD_KEY,data);
    return true;
  } catch {
    return false;
  }
}

// 下書き・確定版・直前の確定版を別々に保持。切り替えは最後の書き込みで行う。
const SAVED = FIELD_KEY + '.saved';
const BACKUP = FIELD_KEY + '.previous';
const ACTIVE = FIELD_KEY + '.active';
function layoutStorage() { return FIELD_TRIAL ? sessionStorage : localStorage; }
export function savedLayout(previous = false) {
  const value = layoutStorage().getItem(previous ? BACKUP : SAVED);
  return value ? parseLayout(value) : baseLayout();
}
export function commitLayout(layout: FieldLayout) {
  const storage = layoutStorage(), value = JSON.stringify(layout);
  if (draftChangedElsewhere()) throw Error('別タブで下書きが変わりました。制作履歴に別名で保存してください');
  parseLayout(value);
  const old = storage.getItem(SAVED);
  if (old !== value) {
    storage.setItem(BACKUP,old ?? JSON.stringify(baseLayout()));
    storage.setItem(SAVED,value);
  }
}
export function activateLayout(active:boolean) {
  if (active) {
    if (!layoutStorage().getItem(SAVED)) throw new Error('先に配置を保存してください');
    savedLayout();
  }
  sessionStorage.removeItem(FIELD_TEST_KEY);
  sessionStorage.removeItem(FIELD_START_KEY);
  if (active) layoutStorage().setItem(ACTIVE,'1');
  else layoutStorage().removeItem(ACTIVE);
}

/** テストの開始条件（「反映してプレイ」で決める。読み込み直した後に 1 回だけ使う） */
export interface FieldStart {
  pos?: V3;
  molts?: number;
  soft?: number;
}

/** 標準へ直接戻れる入口を残し、検証と通常の保存を分離する。 */
export const FIELD = (() => {
  const eligible = !ARCHIVE && !query.has('coop') && (!query.has('nosave') || FIELD_TRIAL === 'lab') && !query.has('crabtrial') && !query.has('friends') && query.get('field') !== 'standard';
  const test = STUDIO ? query.get('studio') === 'play' : eligible && readSession(FIELD_TEST_KEY) === '1';
  let local: FieldLayout | null = null;
  try {
    if (!STUDIO && eligible && !test && layoutStorage().getItem(ACTIVE) === '1' && layoutStorage().getItem(SAVED)) local = savedLayout();
  } catch { /* 保存領域が使えないときも標準で起動する */ }
  let start: FieldStart | null = null;
  if (test) {
    try {
      start = JSON.parse(readSession(STUDIO ? STUDIO_START : FIELD_START_KEY) ?? 'null') as FieldStart | null;
    } catch {
      start = null;
    }
  }
  return { test, local: !!local, layout: test ? loadDraft() : local ?? baseLayout(), start };
})();

// ---------------- 変換 ----------------

export const IDENT: FieldXf = { t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] };

export function xfOf(e: { t?: V3; r?: V3; s?: V3 } | undefined): FieldXf {
  return { t: e?.t ?? [0, 0, 0], r: e?.r ?? [0, 0, 0], s: e?.s ?? [1, 1, 1] };
}

export function isIdent(x: FieldXf): boolean {
  return x.t.every((v) => Math.abs(v) < 1e-6) && x.r.every((v) => Math.abs(v) < 1e-6) && x.s.every((v) => Math.abs(v - 1) < 1e-6);
}

/** 3×4 の行列（行優先：[m00 m01 m02 tx, m10 ...]） */
export type M34 = Float64Array;

/** 回転（度。X → Y → Z の順に回す = Three.js の Euler 'XYZ' と同じ行列） */
function rotMat(r: V3): number[] {
  const [a, b, c] = r.map((d) => (d * Math.PI) / 180);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // Three.js の makeRotationFromEuler（XYZ）と同じ並び
  return [cb * cc, -cb * sc, sb, ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb, sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb];
}

/** 標準の位置 p → 編集後の位置：pivot + t + R·S·(p − pivot) */
export function xfMatrix(x: FieldXf, pivot: V3): M34 {
  const R = rotMat(x.r), s = x.s;
  const m = new Float64Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) m[i * 4 + j] = R[i * 3 + j] * s[j];
    m[i * 4 + 3] = pivot[i] + x.t[i] - (m[i * 4] * pivot[0] + m[i * 4 + 1] * pivot[1] + m[i * 4 + 2] * pivot[2]);
  }
  return m;
}

/** 逆の変換（編集後の位置 → 標準の位置） */
export function xfInverse(x: FieldXf, pivot: V3): M34 {
  const R = rotMat(x.r), s = x.s;
  const m = new Float64Array(12);
  // (R S)^-1 = S^-1 R^T
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 4 + j] = R[j * 3 + i] / (s[i] || 1e-6);
  const c: V3 = [pivot[0] + x.t[0], pivot[1] + x.t[1], pivot[2] + x.t[2]];
  for (let i = 0; i < 3; i++) m[i * 4 + 3] = pivot[i] - (m[i * 4] * c[0] + m[i * 4 + 1] * c[1] + m[i * 4 + 2] * c[2]);
  return m;
}

export function mapPoint(m: M34, x: number, y: number, z: number): V3 {
  return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
}

export interface BoxLike {
  min: number[];
  max: number[];
}

/** 箱を変換した外接箱 */
export function xfBox(b: BoxLike, m: M34): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const p = mapPoint(m, i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  }
  return { min, max };
}

export function boxCenter(b: BoxLike): V3 {
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
}

/** 距離関数を変換する（拡大縮小は最小の倍率で距離を縮める：当たり判定は内側寄り＝すり抜けない向き） */
export function xfSdf(sdf: (x: number, y: number, z: number) => number, x: FieldXf, pivot: V3): (x: number, y: number, z: number) => number {
  if (isIdent(x)) return sdf;
  const inv = xfInverse(x, pivot);
  const k = Math.min(Math.abs(x.s[0]), Math.abs(x.s[1]), Math.abs(x.s[2]));
  return (px, py, pz) => {
    const lx = inv[0] * px + inv[1] * py + inv[2] * pz + inv[3];
    const ly = inv[4] * px + inv[5] * py + inv[6] * pz + inv[7];
    const lz = inv[8] * px + inv[9] * py + inv[10] * pz + inv[11];
    return sdf(lx, ly, lz) * k;
  };
}

// ---------------- 組み立てで使う：配置データの適用 ----------------

/** 非表示の配置も登録と変換は保持し、描画・接触の両方から外す。 */
export function hiddenField(id:string, layout=FIELD.layout) {
  return attrOf<boolean>(id,'fieldVisible',true,layout) === false;
}

/** 物の編集（無ければ標準のまま）。複製は cloneOf で列挙する */
export function editOf(id: string, layout: FieldLayout = FIELD.layout): FieldObjEdit | undefined {
  return layout.objects[id];
}

export function clonesOf(src: string, layout: FieldLayout = FIELD.layout): FieldClone[] {
  return layout.clones.filter((c) => c.src === src);
}

/** 配管の折れ線と内径（配置データがあれば置き換え） */
export function pipeOf(name: string, pts: V3[], inner: number, layout: FieldLayout = FIELD.layout): { pts: V3[]; inner: number } {
  const e = layout.pipes[name];
  return { pts: e?.pts ? e.pts.map((p) => [...p] as V3) : pts, inner: e?.inner ?? inner };
}

/** 配管の標準の折れ線と内径（AquaStand が組み立て時に書く。エディターの「標準へ戻す」・比較に使う） */
export const PIPE_BASE: Record<string, { pts: V3[]; inner: number; label: string }> = {};

/**
 * 物の見た目の三角形の範囲（AquariumBuild・AquariumStandBuild が組み立て時に書く）。
 * mesh = どのメッシュか、i0 / n = 頂点番号の配列の開始位置と数。エディターがこの範囲を隠し・移した影を描く
 */
export type FieldMeshKind = 'rocks' | 'woods' | 'stand' | 'outer' | 'room' | `body:${string}`;
export const FIELD_RANGES = new Map<string, { mesh: FieldMeshKind; i0: number; n: number }[]>();

export function recordRange(id: string | undefined, mesh: FieldMeshKind, i0: number, i1: number) {
  if (!id || i1 <= i0) return;
  let a = FIELD_RANGES.get(id);
  if (!a) FIELD_RANGES.set(id, (a = []));
  a.push({ mesh, i0, n: i1 - i0 });
}

// ---------------- 共通のオブジェクト登録（2026-12-04。docs/aquarium/field-editor/registry.md） ----------------
// 物を作る側（AquariumWorld・AquaStand・AquaEquip・AquaFieldProps…）が、組み立てるときに registerField で
// ID・名前・分類・基準の形（外接箱・距離関数）・できる操作・親・固有属性・接続位置を 1 回だけ登録する。
// エディターはこの登録だけを読んで一覧・選択・ギズモ・数値・複製 / 削除・属性の入力欄・保存を共通の処理で作る
// （物ごとの分岐をエディターに足さない）。組み立て側は effXf / attrOf で同じ配置データを読む。

/** 固有属性の入力の種類（数・整数・ON/OFF・選択肢・色・文字列・座標 / 寸法） */
export type FieldAttrKind = 'num' | 'int' | 'bool' | 'enum' | 'color' | 'text' | 'vec3';

export interface FieldAttr {
  key: string;
  /** 名前（param があれば省略可：調整値の名前を使う） */
  label?: string;
  kind?: FieldAttrKind;
  /** 標準の値（param があれば省略可） */
  def?: FieldAttrValue;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  desc?: string;
  options?: readonly (readonly [number, string])[];
  /**
   * 反映の方法：'live' = 値を変えるとすぐ set を呼ぶ（設備の調整値など）・
   * 'rebuild' = 「反映してプレイ」で組み立て直すときに作る側が attrOf で読む（形・色など。標準）
   */
  apply?: 'live' | 'rebuild';
  /** live：書き込む先（param があれば省略可） */
  set?(v: FieldAttrValue): void;
  /**
   * 開発用設定ボードの調整値（DevParams の ID。例 'equip.lightColor'）と同じ値にする：名前・範囲・刻み・単位・標準値・
   * 書き込み（apply を含む）はボードの登録から取る（属性ごとの UI や保存の処理を新しく書かない）
   */
  param?: string;
}

/**
 * 物の扱い方（共通アダプター）
 * - static：距離関数で作る動かない物（岩・流木・家具の箱…）。編集中は元の三角形を隠して影を描き、「反映してプレイ」で組み立てに入る
 * - live：位置を調整値で持つ物・動く物（照明・エサの袋…）。place でその場で動かす（box / sd は今の位置）
 * - pipe：配管（折れ線・内径。エディターの配管の拡張で編集）
 * - group：形を持たない親（棚ぜんたい・別の水槽…）。動かすと子が付いてくる
 */
export type FieldAdapter = 'static' | 'live' | 'pipe' | 'group';

export interface FieldOps {
  /** 登録済みの物を初期値で新規配置できる。 */
  create?: boolean;
  /** 動かせる軸（省略 = 3 軸とも） */
  move?: [boolean, boolean, boolean];
  /** 回せる軸（省略 = 回せない） */
  rot?: [boolean, boolean, boolean];
  /** 拡大できる軸（省略 = できない） */
  scale?: [boolean, boolean, boolean];
  /** x と z を同じ倍率にする（円柱） */
  uniformXZ?: boolean;
  dup?: boolean;
  del?: boolean;
}

export interface FieldEntry {
  /** 一覧だけにある原型。配置は clones に保存する。 */
  catalogOnly?: boolean;
  preview?: () => import('../render/pixelmesh/MeshBuild').TriMesh;
  noContact?: boolean;
  /** 属性で外形の変わる登録は、編集中も組み立てと同じ形状定義を使う。 */
  variant?: (id:string,layout:FieldLayout) => Pick<FieldEntry,'box'|'sd'|'noContact'|'preview'>;
  nativeClimb?: boolean;
  /** live の設備がローカル範囲に使う変換。 */
  surfaceXf?: () => FieldXf;
  layoutBox?: (id: string, layout: FieldLayout) => BoxLike;
  viewTransform?: (xf: FieldXf) => FieldXf;
  editTransform?: (xf: FieldXf) => FieldXf;
  /** 安定した ID（`種類:名前`。複製は `元の ID~番号`） */
  id: string;
  label: string;
  /** 種類（rock・wood・box・cyl・door・tilt・pipe・equip・group・prop…） */
  kind: string;
  /** 一覧の分類（FIELD_CATS の順に並ぶ。無い分類は最後） */
  cat: string;
  adapter: FieldAdapter;
  /** 標準の外接箱（live は今の外接箱を返す） */
  box: BoxLike;
  /** 基準点（省略 = 標準の外接箱の中心） */
  pivot?: V3;
  /** 当たり判定の形（static：標準の座標。live / pipe：今の座標。group：無し） */
  sd?: (x: number, y: number, z: number) => number;
  ops: FieldOps;
  /** 親の ID（親を動かすと付いてくる。いまは移動だけを引き継ぐ） */
  parent?: string;
  /** 親の座標系で組み立て済みの物。親の移動量をここで重ねない。 */
  localToParent?: boolean;
  attrs?: FieldAttr[];
  /** 接続位置（標準の座標。fieldPoint で編集後の位置になる：コード・配管・場所の基準点） */
  anchors?: Record<string, V3>;
  /** 複製の元 */
  src?: string;
  /** live：配置データの変換（標準からの移動・回転・倍率）を当てる */
  place?(x: FieldXf): void;
  /** live：今の外接箱 */
  liveBox?(): BoxLike;
  jointBounds?(): BoxLike;
  /** エディターに出す補足（操作の意味など） */
  note?: string;
}

/** 一覧の分類の並び */
export const FIELD_CATS = ['岩', '流木', '配管', '濾過槽の中身', '水槽台', '台の中', '裏の棚', '部屋の家具', '別の水槽', '設備', '柔軟物', '置き物', 'まとまり'];

export const FIELD_REG = new Map<string, FieldEntry>();

// 従来の材質で登れた物も、明示指定されたときだけ共通の表面判定へ移す。
const overrides = new Set<string>();
export function customClimb(id: string) { return overrides.has(id); }

const fieldBodyHome = new Map<string, (p: V3) => V3>();
export function registerFieldBodyPose(id: string, toHome: (p: V3) => V3) {
  fieldBodyHome.set(id, toHome);
}

type Distance = (x:number,y:number,z:number) => number;
type Surface = (x:number,y:number,z:number,ceiling:boolean,contact:Distance) => number;
const surfaces = new Map<string, Surface>();

export function fieldClimbDistance(x:number,y:number,z:number,ceiling:boolean,contact:Distance) {
  let nearest = Infinity;
  for (const surface of surfaces.values()) nearest = Math.min(nearest, surface(x,y,z,ceiling,contact));
  return nearest;
}

const climbAttrs: FieldAttr[] = [
  { key: 'climbMode', label: '登攀', kind: 'enum', def: 0, options: [[0,'従来の材質設定'],[1,'範囲内で許可'],[2,'禁止']] },
  { key: 'climbAngle', label: '最大角度（水平面から）', kind: 'num', def: 180, min: 0, max: 180, step: 1, unit: '°' },
  { key: 'ceilingWalk', label: '天井歩行を許可', kind: 'bool', def: false },
  { key: 'ceilingMin', label: '範囲の始点 XYZ（寸法比）', kind: 'vec3', def: [0, 0, 0], min: 0, max: 1, step: 0.01 },
  { key: 'ceilingMax', label: '範囲の終点 XYZ（寸法比）', kind: 'vec3', def: [1, 1, 1], min: 0, max: 1, step: 0.01 },
];

export function climbBox(id: string, box: BoxLike, layout = FIELD.layout): BoxLike {
  const a = attrOf<V3>(id,'ceilingMin',[0,0,0],layout), b = attrOf<V3>(id,'ceilingMax',[1,1,1],layout);
  const end = (fn: typeof Math.min) => box.min.map((v,i) =>
    v + (box.max[i]-v)*Math.max(0,Math.min(1,fn(a[i],b[i])))) as V3;
  return {min:end(Math.min),max:end(Math.max)};
}

export function registerField(e: FieldEntry): FieldEntry {
  fieldBodyHome.delete(e.id);
  FIELD_REG.set(e.id, e);
  return configureSurface(e, FIELD.layout);
}

/** 組み立て時の形は保持し、変更された ID だけ編集座標の形で置き換える。 */
type PreviewShape = { box:BoxLike; sd:Distance; kind:'rock'|'wood'|'home'|'other'; climb:boolean };
const previews = new Map<string,PreviewShape|null>();
const surfaceEdits = new Set<string>();

export function replaced(id?:string) { return previews.size !== 0 && !!id && previews.has(id); }

export function previewDistance(x:number,y:number,z:number, group:'rock'|'wood'|'hard'|'stand'|'home',climb=false) {
  if (!previews.size) return Infinity;
  let d=Infinity;
  for (const p of previews.values()) {
    if (!p || (climb && !p.climb)) continue;
    if (group==='hard' ? p.kind!=='rock' && p.kind!=='wood' : group==='stand' ? p.kind!=='other' : p.kind!==group) continue;
    const b=p.box;
    if (Math.max(b.min[0]-x,x-b.max[0],b.min[1]-y,y-b.max[1],b.min[2]-z,z-b.max[2]) >= d) continue;
    d=Math.min(d,p.sd(x,y,z));
  }
  return d;
}

export function clearPreview(id:string) {
  previews.delete(id);
  if (!surfaceEdits.delete(id)) return;
  const e=FIELD_REG.get(id);
  if (e) configureSurface(e,FIELD.layout);
  else { surfaces.delete(id); overrides.delete(id); }
}

export function previewField(e:FieldEntry, layout:FieldLayout, removed:boolean) {
  if (!e.sd || (e.adapter!=='static' && e.adapter!=='live')) return;
  surfaceEdits.add(e.id);
  if (removed || e.noContact) {
    surfaces.delete(e.id);
    overrides.delete(e.id);
    if (e.adapter==='static') previews.set(e.id,null);
    return;
  }
  configureSurface(e,layout);
  if (e.adapter==='live' || e.kind==='terrain') return;
  const xf=effXf(e.id,layout), pivot=pivotOf(e);
  const kind=e.kind==='rock' || e.kind==='wood' || e.kind==='home' ? e.kind : 'other';
  const climb=!customClimb(e.id) && (kind==='rock'||kind==='wood'||!!e.nativeClimb);
  previews.set(e.id,{box:xfBox(e.box,xfMatrix(xf,pivot)),sd:xfSdf(e.sd,xf,pivot),kind,climb});
}

function configureSurface(e:FieldEntry, layout:FieldLayout) {
  surfaces.delete(e.id);
  overrides.delete(e.id);
  if (!e.sd || e.noContact || (e.adapter !== 'static' && e.adapter !== 'live')) return e;
  if (!e.attrs?.some(attr => attr.key === 'climbMode')) e.attrs = [...(e.attrs ?? []), ...climbAttrs];
  if (e.catalogOnly || editOf(e.id,layout)?.deleted || hiddenField(e.id,layout)) return e;
  const mode = attrOf<number>(e.id,'climbMode',0,layout), ceiling = attrOf(e.id,'ceilingWalk',false,layout);
  const custom = mode === 1 || mode === 2;
  if (custom) overrides.add(e.id);
  if (mode === 2 || (!custom && !ceiling)) return e;
  const native = ['rock','wood','terrain'].includes(e.kind);
  const angle = Math.min(ceiling ? 180 : 90, Math.max(0,attrOf<number>(e.id,'climbAngle',180,layout)));
  const minY = Math.cos(angle*Math.PI/180);
  const xf = effXf(e.id,layout), pivot = pivotOf(e), live = e.adapter === 'live';
  const inv = xfInverse(xf, pivot), range = climbBox(e.id,e.box,layout);
  const sd = live ? e.sd : xfSdf(e.sd, xf, pivot);
  const box = live ? e.box : xfBox(e.box, xfMatrix(xf, pivot));
  const home = (x:number,y:number,z:number): V3 => layout !== FIELD.layout ? [x,y,z] : fieldBodyHome.get(e.id)?.([x,y,z]) ?? [x,y,z];
  const distance: Distance = (x,y,z) => sd(...home(x,y,z));
  surfaces.set(e.id, (x,y,z,limited,contact) => {
    if (limited ? !ceiling : !custom && native) return Infinity;
    const b = e.liveBox?.() ?? box;
    const q = home(x,y,z);
    for(let i=0;i<3;i++) if(q[i]<b.min[i]-1 || q[i]>b.max[i]+1) return Infinity;
    const d = sd(...q);
    if (d > 1 || !Number.isFinite(d)) return Infinity;
    // 旧 JSON の範囲は天井許可だけ。通常の壁登りは従来どおり。
    if (!custom && !limited) return d;
    let p: V3 = [x,y,z];
    if (custom) {
      // 体の中心ではなく最寄りの実面を調べる。範囲の境界は距離や法線に加えない。
      const h = .003;
      const nx = distance(x+h,y,z)-distance(x-h,y,z);
      const ny = distance(x,y+h,z)-distance(x,y-h,z);
      const nz = distance(x,y,z+h)-distance(x,y,z-h);
      const len = Math.hypot(nx,ny,nz);
      if (len < 1e-8 || ny/len < minY-1e-5) return Infinity;
      const k = 2*h*d/(len*len);
      p = [x-k*nx,y-k*ny,z-k*nz];
      if (Math.abs(distance(...p))>.035 || Math.abs(contact(...p))>.035) return Infinity;
    }
    const local = home(...p);
    const point = !live ? mapPoint(inv,...local) : e.surfaceXf ? mapPoint(xfInverse(e.surfaceXf(),pivot),...local) : local;
    const bounds = live && !e.surfaceXf ? climbBox(e.id,b,layout)
      : !live && e.jointBounds ? climbBox(e.id,e.jointBounds(),layout) : range;
    for(let i=0;i<3;i++) if(point[i]<bounds.min[i]-.0001 || point[i]>bounds.max[i]+.0001) return Infinity;
    return d;
  });
  return e;
}

export function unregisterField(id: string) {
  FIELD_REG.delete(id);
  fieldBodyHome.delete(id);
  surfaces.delete(id);
  overrides.delete(id);
}

export function pivotOf(e: FieldEntry): V3 {
  return e.pivot ?? boxCenter(e.box);
}

/** 自分の変換（親を含まない） */
export function ownEdit(id: string, layout: FieldLayout = FIELD.layout): FieldObjEdit | FieldClone | undefined {
  return id.includes('~') ? layout.clones.find((c) => c.id === id) : layout.objects[id];
}

function parentOf(id: string, layout: FieldLayout): string | undefined {
  const e = FIELD_REG.get(id);
  if (e) return e.localToParent ? undefined : e.parent;
  const c = layout.clones.find((q) => q.id === id);
  const source = c && FIELD_REG.get(c.src);
  return source && !source.localToParent ? source.parent : undefined;
}

/** 親から引き継ぐ移動（親・祖父… の移動の和） */
export function parentT(id: string, layout: FieldLayout = FIELD.layout): V3 {
  const t: V3 = [0, 0, 0];
  let p = parentOf(id, layout);
  for (let i = 0; p && i < 8; i++) {
    const x = xfOf(ownEdit(p, layout));
    for (let k = 0; k < 3; k++) t[k] += x.t[k];
    p = parentOf(p, layout);
  }
  return t;
}

/** 組み立てに使う変換：自分の変換 + 親から引き継ぐ移動 */
export function effXf(id: string, layout: FieldLayout = FIELD.layout): FieldXf {
  const x = xfOf(ownEdit(id, layout));
  const p = parentT(id, layout);
  return { t: [x.t[0] + p[0], x.t[1] + p[1], x.t[2] + p[2]], r: x.r, s: x.s };
}

/** 標準の座標の点 → 編集後の位置（物の変換・親の移動を含む。接続位置・場所の基準点を物に追従させる） */
export function fieldPoint(id: string, p: readonly number[], layout: FieldLayout = FIELD.layout): V3 {
  const e = FIELD_REG.get(id);
  if (!e) return [p[0], p[1], p[2]];
  return mapPoint(xfMatrix(effXf(id, layout), pivotOf(e)), p[0], p[1], p[2]);
}

/** 戻り管の末端。主流の通り道を空け、外周のバンドにホースごとの口金を設ける。 */
export function returnFittings(pts: V3[], inner: number, layout = FIELD.layout) {
  const end = pts[pts.length-1], prev = pts[pts.length-2];
  const dir = end.map((x,i) => x-prev[i]) as V3;
  const len = Math.hypot(...dir);
  if (len < 1e-6) dir.splice(0,3,0,0,1);
  else for (let i=0;i<3;i++) dir[i] /= len;
  // 重力を軸に垂直な面へ投影。縦管なら手前を基準にする。
  const axis = Math.abs(dir[1]) > .98 ? 2 : 1;
  const down = dir.map((x,i) => ((i===axis ? -1 : 0) + x*dir[axis]) / Math.sqrt(1-dir[axis]**2));
  const side = dir.map((_,i) => dir[(i+1)%3]*down[(i+2)%3]-dir[(i+2)%3]*down[(i+1)%3]);
  const hoses = clonesOf('flex:hose',layout).filter(c => !hiddenField(c.id,layout) &&
    [c.a?.from,c.a?.to].includes('pipe:ret#outlet'));
  const ports = hoses.map(({id},n) => {
    const angle = n*2*Math.PI/hoses.length;
    const radius = Math.max(.04,Math.min(.15,attrOf(id,'thickness',.15,layout)/2))+.025;
    const at = end.map((x,i) => x + .19*dir[i] + (inner+radius+.015)*
      (Math.cos(angle)*down[i]+Math.sin(angle)*side[i])) as V3;
    return {id,at,radius};
  });
  return {end,dir,ports};
}

/** 接続位置（名前）の編集後の位置 */
export function anchorOf(id: string, name: string, layout: FieldLayout = FIELD.layout, attached?: string): V3 | null {
  if (id === 'pipe:ret' && name === 'outlet' && PIPE_BASE.ret) {
    const pipe = pipeOf('ret', PIPE_BASE.ret.pts, PIPE_BASE.ret.inner, layout);
    const f = returnFittings(pipe.pts,pipe.inner,layout);
    return f.ports.find(p=>p.id===attached)?.at ?? f.ports[0]?.at ?? f.end;
  }
  const a = FIELD_REG.get(id)?.anchors?.[name];
  return a ? fieldPoint(id, a, layout) : null;
}

/** 固有属性の値（配置データ → 無ければ標準）。組み立て側が「反映してプレイ」の値を読む */
export function attrOf<T extends FieldAttrValue>(id: string, key: string, def: T, layout: FieldLayout = FIELD.layout): T {
  const v = ownEdit(id, layout)?.a?.[key];
  if (v === undefined) return def;
  if (Array.isArray(def)) return (Array.isArray(v) ? v : def) as T;
  return (typeof v === typeof def ? v : def) as T;
}

/**
 * 組み立てで使う：物の一覧（標準の部品）に配置データをかける。部品ごとに登録（reg）→ 削除・複製・変換（place）。
 * 登録を先にすべて済ませてから変換する（親の移動を引き継ぐため）
 */
export function applyLayoutTo<T extends { fid?: string }>(list: T[], idOf: (p: T) => string, reg: (p: T, id: string) => FieldEntry | null, place: (p: T, x: FieldXf, id: string) => T, layout: FieldLayout = FIELD.layout) {
  const ids = list.map((p) => {
    const id = idOf(p);
    const e = reg(p, id);
    for (const c of clonesOf(id, layout)) if (e) registerField({ ...e, id: c.id, src: id, label: `${e.label}（複製 ${c.id.split('~')[1] ?? ''}）` });
    return id;
  });
  const out: T[] = [];
  list.forEach((p, i) => {
    const id = ids[i];
    if (!editOf(id, layout)?.deleted && !hiddenField(id,layout)) out.push({ ...place(p, effXf(id, layout), id), fid: id });
    for (const c of clonesOf(id, layout)) if (!hiddenField(c.id,layout)) out.push({ ...place(p, effXf(c.id, layout), c.id), fid: c.id });
  });
  list.length = 0;
  list.push(...out);
}

/** 設備の集合など、配置から live の一覧を組み立てる登録。 */
export const FIELD_LIVE_LAYOUT = new Set<(l: FieldLayout, preview: boolean) => void>();

/** 旧形式の値を共通の形に移す。読み込んだ配置データと下書きに適用する。 */
export const FIELD_MIGRATE: ((l: FieldLayout) => void)[] = [];

export function migrateLayout(l: FieldLayout): FieldLayout {
  for (const f of FIELD_MIGRATE) f(l);
  return l;
}
