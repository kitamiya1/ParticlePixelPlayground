// フィールドの配置データ（2026-12-04。ゲームロジック側。Three.js に依存しない）。
// 設計の考え方は docs/aquarium/field-design.md、エディターの使い方は docs/aquarium/field-editor/report.md。
// - 配置データ（FieldLayout）は「標準の配置からの差分」：物ごとの変換（移動 t・回転 r（度）・拡大 s。基準点 = 標準の外接箱の中心）・
//   削除・複製・配管の折れ線と内径・設備の調整値（照明・エサの袋）。標準の配置は FIELD_STANDARD（いまは差分なし = 現状のフィールド）。
// - 適用は組み立ての時だけ（AquariumWorld の岩・流木、AquaStand の箱・円柱・扉・板・配管）。見た目と当たり判定は同じ定義から作るので一致する。
// - 開発用設定ボードの「フィールド」で編集した下書きは localStorage（FIELD_KEY。ゲームのセーブとは別）に置き、
//   「反映してプレイ」でこのタブの間だけ（sessionStorage の FIELD_TEST_KEY）適用して読み込み直す。その間は自動保存を止める。
//   通常のプレイ（フラグなし）はいつも FIELD_STANDARD で組み立てる（通常のセーブデータ・版 9 は変えない）。

export type V3 = [number, number, number];

/** 物ごとの変換（基準点まわり。回転は度で X → Y → Z の順） */
export interface FieldXf {
  t: V3;
  r: V3;
  s: V3;
}

export interface FieldObjEdit {
  t?: V3;
  r?: V3;
  s?: V3;
  deleted?: boolean;
}

export interface FieldClone {
  /** 複製の ID（`元の ID~番号`） */
  id: string;
  src: string;
  t?: V3;
  r?: V3;
  s?: V3;
}

export interface FieldPipeEdit {
  /** 折れ線の角（丸める前）。省略 = 標準 */
  pts?: V3[];
  /** 内径（半径）。省略 = 標準 */
  inner?: number;
}

/** 設備の調整値（照明・エサの袋。EQUIP_TUNE の同じ名前の値） */
export type FieldEquipKey = 'lightX' | 'lightW' | 'lightY' | 'bagX' | 'bagZ';

export interface FieldLayout {
  format: 'aqua-field';
  version: 1;
  /** 名前・メモ（書き出したファイルの見分け） */
  note?: string;
  objects: Record<string, FieldObjEdit>;
  clones: FieldClone[];
  pipes: Record<string, FieldPipeEdit>;
  equip: Partial<Record<FieldEquipKey, number>>;
}

export const FIELD_KEY = 'aqua.fieldLayout.v1';
export const FIELD_TEST_KEY = 'aqua.fieldTest';
export const FIELD_START_KEY = 'aqua.fieldStart';

export function emptyLayout(): FieldLayout {
  return { format: 'aqua-field', version: 1, objects: {}, clones: [], pipes: {}, equip: {} };
}

/**
 * 標準のフィールド（正式な配置）。編集して書き出した JSON をここへ貼れば、それが通常のプレイの配置になる
 * （差分なし = コードに書いた現状の配置）
 */
export const FIELD_STANDARD: FieldLayout = emptyLayout();

/** 読み込んだ JSON を検査して整える（形の違う値は捨てる） */
export function parseLayout(text: string): FieldLayout {
  const j = JSON.parse(text) as Partial<FieldLayout>;
  if (!j || j.format !== 'aqua-field') throw new Error('フィールドの配置データ（format: aqua-field）ではありません');
  const v3 = (v: unknown): V3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1], v[2]] : undefined);
  const out = emptyLayout();
  out.note = typeof j.note === 'string' ? j.note : undefined;
  for (const [id, e] of Object.entries(j.objects ?? {})) {
    if (!e || typeof e !== 'object') continue;
    out.objects[id] = { t: v3(e.t), r: v3(e.r), s: v3(e.s), deleted: e.deleted === true || undefined };
  }
  for (const c of j.clones ?? []) if (c && typeof c.id === 'string' && typeof c.src === 'string') out.clones.push({ id: c.id, src: c.src, t: v3(c.t), r: v3(c.r), s: v3(c.s) });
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
    const t = localStorage.getItem(FIELD_KEY);
    if (t) return parseLayout(t);
  } catch {
    /* 壊れた下書きは捨てる */
  }
  return parseLayout(JSON.stringify(FIELD_STANDARD));
}

export function saveDraft(l: FieldLayout) {
  try {
    localStorage.setItem(FIELD_KEY, JSON.stringify(l));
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
  const test = readSession(FIELD_TEST_KEY) === '1' && !new URLSearchParams(location.search).has('nosave');
  let start: FieldStart | null = null;
  if (test) {
    try {
      start = JSON.parse(readSession(FIELD_START_KEY) ?? 'null') as FieldStart | null;
    } catch {
      start = null;
    }
  }
  return { test, layout: test ? loadDraft() : parseLayout(JSON.stringify(FIELD_STANDARD)), start };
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
export type FieldMeshKind = 'rocks' | 'woods' | 'stand' | 'outer';
export const FIELD_RANGES = new Map<string, { mesh: FieldMeshKind; i0: number; n: number }[]>();

export function recordRange(id: string | undefined, mesh: FieldMeshKind, i0: number, i1: number) {
  if (!id || i1 <= i0) return;
  let a = FIELD_RANGES.get(id);
  if (!a) FIELD_RANGES.set(id, (a = []));
  a.push({ mesh, i0, n: i1 - i0 });
}
