// フィールドの配置データ（2026-12-04。ゲームロジック側。Three.js に依存しない）。
// 設計の考え方は docs/aquarium/field-design.md、エディターの使い方は docs/aquarium/field-editor/report.md。
// - 配置データ（FieldLayout）は「標準の配置からの差分」：物ごとの変換（移動 t・回転 r（度）・拡大 s。基準点 = 標準の外接箱の中心）・
//   削除・複製・配管の折れ線と内径・設備の調整値（照明・エサの袋）。標準の配置は FIELD_STANDARD（いまは差分なし = 現状のフィールド）。
// - 適用は組み立ての時だけ（AquariumWorld の岩・流木、AquaStand の箱・円柱・扉・板・配管）。見た目と当たり判定は同じ定義から作るので一致する。
// - 開発用設定ボードの「フィールド」で編集した下書きは localStorage（FIELD_KEY。ゲームのセーブとは別）に置き、
//   「反映してプレイ」でこのタブの間だけ（sessionStorage の FIELD_TEST_KEY）適用して読み込み直す。その間は自動保存を止める。
//   通常のプレイ（フラグなし）はいつも FIELD_STANDARD で組み立てる（通常のセーブデータは変えない）。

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
const trial = query.get('trial');
export const FIELD_TRIAL = trial === 'tide' || trial === 'reef' || trial === 'desk' || trial === 'nursery' || trial === 'shoal' || trial === 'household' ? trial : null;
const water = query.get('water');
export const SCHOOL_WATER = water === 'marine' || water === 'brackish' ? water : 'fresh';
const suffix = FIELD_TRIAL ? '.trial.' + FIELD_TRIAL + (trial==='shoal' ? '.'+SCHOOL_WATER : '') : '';
export const FIELD_KEY = 'aqua.fieldLayout.v1' + suffix;
export const FIELD_TEST_KEY = 'aqua.fieldTest' + suffix;
export const FIELD_START_KEY = 'aqua.fieldStart' + suffix;

export function emptyLayout(): FieldLayout {
  return { format: 'aqua-field', version: 2, objects: {}, clones: [], pipes: {}, equip: {} };
}

/**
 * 標準のフィールド（正式な配置）。編集して書き出した JSON をここへ貼れば、それが通常のプレイの配置になる
 * （差分なし = コードに書いた現状の配置）
 */
export const FIELD_STANDARD: FieldLayout = emptyLayout();
export const SERVICE_TANK = { width:13.92, depth:8.12, height:7.2, water:4.25, substrate:1, glass:.15 };

export function baseLayout(): FieldLayout {
  if (!FIELD_TRIAL) return parseLayout(JSON.stringify(FIELD_STANDARD));
  const layout = emptyLayout();
  layout.note = '比較用・未確定 ' + FIELD_TRIAL;
  if (FIELD_TRIAL === 'household') {
    // LDK の左壁側。二つの架台の間に幅550 mmの道具収納を置く。
    layout.objects['tank:comparison'] = { t: [-8, 4.8, 12.5], a: {
      ...SERVICE_TANK, habitat: 0, circulation: .15,
    } };
    layout.objects['tilt:ramp'] = { deleted: true };
    // 作業台を手前へ。奥の棚はベランダ側から開け、左右の水切り場所を空ける。
    layout.objects['prop:trial-openShelf'] = { r: [0,180,0], a: { ceilingWalk: true } };
    layout.objects['home:sofa'] = { deleted: true };
    layout.objects['wood:branchy'] = { t: [0,0,4.8] };
    layout.objects['prop:trial-cupboard'] = { r: [0,90,0], a: { opening: 36 } };
    layout.objects['prop:trial-mainMat'] = { a: { ceilingWalk: true } };
    layout.objects['prop:trial-rinseMat'] = { a: { ceilingWalk: true } };
    for(const id of ['books1','books2']) layout.objects['box:'+id] = { t: [3,0,17] };
    layout.objects['prop:trial-drawers'] = { t: [0,0,3.7], a: { opening: 64, ceilingWalk: true } };
    layout.objects['prop:trial-serviceBox'] = { a: { opening: 78, ceilingWalk: true } };
    layout.objects['prop:trial-siphon'] = { a: { ceilingWalk: true } };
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
  const v3 = (v: unknown): V3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1], v[2]] : undefined);
  const attrs = (a: unknown): Record<string, FieldAttrValue> | undefined => {
    if (!a || typeof a !== 'object') return undefined;
    const o: Record<string, FieldAttrValue> = {};
    for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
      if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || typeof v === 'string') o[k] = v;
      else if (v3(v)) o[k] = v3(v)!;
    }
    return Object.keys(o).length ? o : undefined;
  };
  const out = emptyLayout();
  out.version = j.version === 2 ? 2 : 1;
  out.note = typeof j.note === 'string' ? j.note : undefined;
  for (const [id, e] of Object.entries(j.objects ?? {})) {
    if (!e || typeof e !== 'object') continue;
    out.objects[id] = { t: v3(e.t), r: v3(e.r), s: v3(e.s), deleted: e.deleted === true || undefined, a: attrs(e.a) };
  }
  for (const c of j.clones ?? []) if (c && typeof c.id === 'string' && typeof c.src === 'string') out.clones.push({ id: c.id, src: c.src, t: v3(c.t), r: v3(c.r), s: v3(c.s), a: attrs(c.a) });
  for (const [k, p] of Object.entries(j.pipes ?? {})) {
    if (!p) continue;
    const pts = Array.isArray(p.pts) ? p.pts.map(v3).filter((q): q is V3 => !!q) : undefined;
    out.pipes[k] = { pts: pts && pts.length >= 2 ? pts : undefined, inner: typeof p.inner === 'number' && p.inner > 0.05 ? p.inner : undefined };
  }
  for (const [k, v] of Object.entries(j.equip ?? {})) if (typeof v === 'number' && Number.isFinite(v)) out.equip[k as FieldEquipKey] = v;
  return out;
}

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 保存してある下書き（無ければ標準の写し） */
export function loadDraft(): FieldLayout {
  try {
    const t = (FIELD_TRIAL ? sessionStorage : localStorage).getItem(FIELD_KEY);
    if (t) return parseLayout(t);
  } catch {
    /* 壊れた下書きは捨てる */
  }
  return baseLayout();
}

export function saveDraft(l: FieldLayout) {
  try {
    (FIELD_TRIAL ? sessionStorage : localStorage).setItem(FIELD_KEY, JSON.stringify(l));
  } catch {
    /* 容量・プライベートモード：保存しない */
  }
}

/** テストの開始条件（「反映してプレイ」で決める。読み込み直した後に 1 回だけ使う） */
export interface FieldStart {
  pos?: V3;
  molts?: number;
  soft?: number;
}

/**
 * このページで組み立てに使う配置：フィールドの編集テスト中（このタブで「反映してプレイ」をした）なら下書き、それ以外は標準。
 * ?nosave（自動検証）では常に標準
 */
export const FIELD = (() => {
  const test = readSession(FIELD_TEST_KEY) === '1' && !query.has('nosave') && !query.has('crabtrial');
  let start: FieldStart | null = null;
  if (test) {
    try {
      start = JSON.parse(readSession(FIELD_START_KEY) ?? 'null') as FieldStart | null;
    } catch {
      start = null;
    }
  }
  return { test, layout: test ? loadDraft() : baseLayout(), start };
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
  /** エディターに出す補足（操作の意味など） */
  note?: string;
}

/** 一覧の分類の並び */
export const FIELD_CATS = ['岩', '流木', '配管', '濾過槽の中身', '水槽台', '台の中', '裏の棚', '部屋の家具', '別の水槽', '設備', '置き物', 'まとまり'];

export const FIELD_REG = new Map<string, FieldEntry>();

// 許可された物の形だけを、組み立て時に一度変換しておく。
type CeilingSurface = (x: number, y: number, z: number, limited: boolean) => number;
const fieldBodyHome = new Map<string, (p: V3) => V3>();
export function registerFieldBodyPose(id: string, toHome: (p: V3) => V3) {
  fieldBodyHome.set(id, toHome);
}
const ceilingSurfaces = new Map<string, CeilingSurface>();
const extraClimbSurfaces = new Map<string, CeilingSurface>();

export function ceilingDistance(x: number, y: number, z: number, limited = false): number {
  // 通常の登攀距離に加えるのは、岩・流木・底床以外の設備などだけ。
  const surfaces = limited ? ceilingSurfaces : extraClimbSurfaces;
  if (!surfaces.size) return Infinity;
  let nearest = Infinity;
  for (const sd of surfaces.values()) nearest = Math.min(nearest, sd(x, y, z, limited));
  return nearest;
}

const ceilingAttrs: FieldAttr[] = [
  { key: 'ceilingWalk', label: '天井歩行を許可', kind: 'bool', def: false },
  { key: 'ceilingMin', label: '許可範囲の始点 XYZ（寸法比）', kind: 'vec3', def: [0, 0, 0], min: 0, max: 1, step: 0.01 },
  { key: 'ceilingMax', label: '許可範囲の終点 XYZ（寸法比）', kind: 'vec3', def: [1, 1, 1], min: 0, max: 1, step: 0.01 },
];

/** 物を登録する（同じ ID は上書き） */
export function registerField(e: FieldEntry): FieldEntry {
  FIELD_REG.set(e.id, e);
  fieldBodyHome.delete(e.id);
  ceilingSurfaces.delete(e.id);
  extraClimbSurfaces.delete(e.id);
  if (!e.sd || (e.adapter !== 'static' && e.adapter !== 'live')) return e;
  if (!e.attrs?.some(attr => attr.key === 'ceilingWalk')) e.attrs = [...(e.attrs ?? []), ...ceilingAttrs];
  if (editOf(e.id)?.deleted || !attrOf(e.id, 'ceilingWalk', false)) return e;

  const xf = effXf(e.id), pivot = pivotOf(e), live = e.adapter === 'live';
  const inv = xfInverse(xf, pivot);
  const sd = live ? e.sd : xfSdf(e.sd, xf, pivot);
  const box = live ? e.box : xfBox(e.box, xfMatrix(xf, pivot));
  const from = attrOf<V3>(e.id, 'ceilingMin', [0, 0, 0]), to = attrOf<V3>(e.id, 'ceilingMax', [1, 1, 1]);
  const partial = from.some(v => v > 0) || to.some(v => v < 1);
  const surface: CeilingSurface = (x, y, z, limited) => {
    const toHome = fieldBodyHome.get(e.id);
    if (toHome) [x, y, z] = toHome([x, y, z]);
    const b = e.liveBox?.() ?? box;
    if (x < b.min[0] - 1 || x > b.max[0] + 1 || z < b.min[2] - 1 || z > b.max[2] + 1 || y < b.min[1] - 1 || y > b.max[1] + 1) return Infinity;
    if (limited && partial) {
      const p = live ? [x, y, z] : mapPoint(inv, x, y, z);
      const bounds = live ? b : e.box;
      for (let k = 0; k < 3; k++) {
        const t = (p[k] - bounds.min[k]) / Math.max(0.001, bounds.max[k] - bounds.min[k]);
        if (t < from[k] - 1e-6 || t > to[k] + 1e-6) return Infinity;
      }
    }
    return sd(x, y, z);
  };
  ceilingSurfaces.set(e.id, surface);
  if (!['rock', 'wood', 'terrain'].includes(e.kind)) extraClimbSurfaces.set(e.id, surface);
  return e;
}

export function unregisterField(id: string) {
  FIELD_REG.delete(id);
  fieldBodyHome.delete(id);
  ceilingSurfaces.delete(id);
  extraClimbSurfaces.delete(id);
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

/** 接続位置（名前）の編集後の位置 */
export function anchorOf(id: string, name: string, layout: FieldLayout = FIELD.layout): V3 | null {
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
    if (!editOf(id, layout)?.deleted) out.push({ ...place(p, effXf(id, layout), id), fid: id });
    for (const c of clonesOf(id, layout)) out.push({ ...place(p, effXf(c.id, layout), c.id), fid: c.id });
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
