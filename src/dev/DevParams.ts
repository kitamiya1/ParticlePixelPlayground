// 開発用の調整値（Development Board の土台。ゲームに依存しない：水槽探検以外のページ・今後の機能でも使う）。
//
// しくみ
// - 調整したい値は、各機能のモジュールが「調整用の入れ物」（ふつうの書き換えられるオブジェクト）に持ち、毎フレームそこから読む。
//   入れ物を bind(obj, '分類.名前', 説明) で登録すると、そのときの値が**ゲーム本来の標準値**になる（標準値はコードの中だけにある）。
//   ボードで変えた値は入れ物へ直接書く（読む側の処理は増えない）。
// - 値はすべて数（真偽は 0 / 1、選択肢は数の値）。set は型・範囲を確かめてから書く（数でない・無限大・範囲の外・刻みの外は直す）。
//   異常な値で物理の計算が壊れないよう、範囲は物理が保てる所までにしておく（登録する側の責任）。
// - 利用者が変えた値（標準値との差＝上書き）だけを localStorage（`ppp-dev:<名前>`）に覚える。進捗の保存（IndexedDB）とは別。
//   開発者モード（enabled）が切れているときは上書きを使わない（標準値のまま遊べる）。
// - 標準値の差し替え（rebase）：画質の段階など、利用者の設定で「標準」が変わる値。上書きが無ければ今の値も変わる。
// - 名前付きのプリセット（利用者が保存）・組み込みのプリセット（コードで登録。比較用の「変更前」など）・A / B の 2 つの組・
//   変更の履歴と取り消し・JSON の書き出し / 読み込み。
// - 端末・ブラウザに依存する物（DOM・ファイル）は持たない（DevBoard.ts が画面を作る）。

export type ParamKind = 'num' | 'int' | 'bool' | 'enum' | 'color';

export interface ParamSpec {
  /** 画面の名前・分類（ボードの見出し） */
  label: string;
  cat: string;
  group?: string;
  kind?: ParamKind;
  min?: number;
  max?: number;
  /** スライダーの刻み（int は 1） */
  step?: number;
  unit?: string;
  desc?: string;
  /** enum：値と名前 */
  options?: readonly (readonly [number, string])[];
  /** 値が変わったときに呼ぶ（メッシュの作り直し・画面の大きさなど。入れ物へは書いた後） */
  apply?: (v: number) => void;
  /** 調整の欄に出さない（専用の欄で編集する値。保存・プリセット・JSON は同じ） */
  hidden?: boolean;
}

export interface ParamDef extends Required<Pick<ParamSpec, 'label' | 'cat'>> {
  id: string;
  group?: string;
  kind: ParamKind;
  min: number;
  max: number;
  step: number;
  unit: string;
  desc: string;
  options: readonly (readonly [number, string])[] | null;
  /** ゲーム本来の標準値（rebase で変わる） */
  def: number;
  get(): number;
  write(v: number): void;
  apply?: (v: number) => void;
  hidden?: boolean;
}

export interface ParamChange {
  id: string;
  from: number;
  to: number;
}

export interface HistoryEntry {
  label: string;
  t: number;
  changes: ParamChange[];
}

export interface BuiltinPreset {
  name: string;
  label: string;
  cat: string;
  desc: string;
  values: Record<string, number>;
}

export interface ParamsExport {
  format: 'ppp-dev-params';
  version: 1;
  app: string;
  savedAt: string;
  /** 標準値と違う値だけ */
  values: Record<string, number>;
}

interface Stored {
  v: 1;
  overrides: Record<string, number>;
  presets: Record<string, Record<string, number>>;
  ab: { A: Record<string, number> | null; B: Record<string, number> | null; active: 'A' | 'B' };
}

const HISTORY_MAX = 200;

export class DevParams {
  readonly defs = new Map<string, ParamDef>();
  readonly builtins = new Map<string, BuiltinPreset>();
  readonly history: HistoryEntry[] = [];
  /** 取り消した物（やり直し） */
  private readonly redoStack: HistoryEntry[] = [];
  private readonly listeners: ((ids: readonly string[]) => void)[] = [];
  private stored: Stored;
  /** 登録より先に読み込んだ上書き（登録した時に入れる） */
  private readonly pending = new Map<string, number>();
  private saveTimer = 0;
  /** 開発者モード（false のときは上書きを使わず、標準値のまま） */
  readonly enabled: boolean;
  /** 読み込み・検証で直した値の記録（ボードに出す） */
  readonly warnings: string[] = [];

  constructor(readonly app: string, opts: { enabled: boolean; storage?: Storage | null; migrate?: (values: Record<string, unknown>) => void }) {
    this.enabled = opts.enabled;
    this.storage = opts.storage === undefined ? safeStorage() : opts.storage;
    this.migrate = opts.migrate;
    this.stored = this.read();
    if (this.enabled && this.storage && typeof window !== 'undefined') window.addEventListener('pagehide', this.flush);
    if (this.enabled) for (const [k, v] of Object.entries(this.stored.overrides)) this.pending.set(k, v);
  }

  private readonly storage: Storage | null;
  private readonly migrate?: (values: Record<string, unknown>) => void;
  private get key() {
    return `ppp-dev:${this.app}`;
  }

  // ---------------- 登録 ----------------

  /**
   * 入れ物 obj の値を登録する。specs のキー = obj のキー。id = `${prefix}.${キー}`。いまの値が標準値になる
   */
  bind<T extends object>(obj: T, prefix: string, specs: { [K in keyof T]?: ParamSpec }) {
    for (const key of Object.keys(specs) as (keyof T & string)[]) {
      const sp = specs[key]!;
      const raw = (obj as Record<string, unknown>)[key];
      const isBool = typeof raw === 'boolean';
      this.add(`${prefix}.${key}`, { ...sp, kind: sp.kind ?? (isBool ? 'bool' : 'num') }, () => {
        const v = (obj as Record<string, unknown>)[key];
        return typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);
      }, (v) => {
        (obj as Record<string, unknown>)[key] = isBool ? v >= 0.5 : v;
      });
    }
  }

  /** 1 つの値を登録する（入れ物を持たない値：get / write を自分で渡す） */
  add(id: string, sp: ParamSpec, get: () => number, write: (v: number) => void) {
    const kind = sp.kind ?? 'num';
    const def0 = get();
    const min = kind === 'bool' ? 0 : sp.options ? Math.min(...sp.options.map((o) => o[0])) : sp.min ?? Math.min(0, def0);
    const max = kind === 'bool' ? 1 : sp.options ? Math.max(...sp.options.map((o) => o[0])) : sp.max ?? Math.max(1, def0 * 2);
    const d: ParamDef = {
      id, label: sp.label, cat: sp.cat, group: sp.group, kind, min, max,
      step: kind === 'int' || kind === 'bool' || kind === 'enum' || kind === 'color' ? 1 : sp.step ?? niceStep(max - min),
      unit: sp.unit ?? '', desc: sp.desc ?? '', options: sp.options ?? null,
      def: def0, get, write, apply: sp.apply, hidden: sp.hidden,
    };
    if (!Number.isFinite(def0)) throw new Error(`調整値 ${id} の標準値が数ではありません`);
    this.defs.set(id, d);
    const p = this.pending.get(id);
    if (p !== undefined) {
      this.pending.delete(id);
      const v = this.validate(d, p);
      if (v === null) this.warnings.push(`${id}：覚えていた値（${p}）が使えないので標準値に`);
      else if (v !== d.def) this.writeValue(d, v);
    }
  }

  /** 組み込みのプリセット（比較用の「変更前」・画質の段階など。values は一部の値だけでよい） */
  addBuiltin(p: BuiltinPreset) {
    this.builtins.set(p.name, p);
  }

  // ---------------- 値 ----------------

  get(id: string): number {
    const d = this.defs.get(id);
    return d ? d.get() : NaN;
  }

  /**
   * 値を確かめる：数にできない・無限大は null。範囲の外は端へ、int・bool・enum は整える（enum は近い選択肢）
   */
  validate(d: ParamDef, raw: unknown): number | null {
    const n = typeof raw === 'boolean' ? (raw ? 1 : 0) : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : typeof raw === 'number' ? raw : NaN;
    if (!Number.isFinite(n)) return null;
    let v = Math.min(d.max, Math.max(d.min, n));
    if (d.kind === 'int' || d.kind === 'color') v = Math.round(v);
    if (d.kind === 'bool') v = v >= 0.5 ? 1 : 0;
    if (d.kind === 'enum' && d.options) {
      let best = d.options[0][0];
      for (const [o] of d.options) if (Math.abs(o - v) < Math.abs(best - v)) best = o;
      v = best;
    }
    return v;
  }

  /** 1 つ変える（履歴に残す）。返り値：実際に入れた値（使えない値なら null で何もしない） */
  set(id: string, raw: unknown, label?: string): number | null {
    const d = this.defs.get(id);
    if (!d) return null;
    const v = this.validate(d, raw);
    if (v === null) return null;
    const from = d.get();
    if (v === from) return v;
    this.writeValue(d, v);
    this.push({ label: label ?? d.label, t: Date.now(), changes: [{ id, from, to: v }] });
    this.changed([id]);
    return v;
  }

  /** まとめて変える（プリセット・A / B・読み込み：履歴は 1 回分）。知らない名前・使えない値は飛ばして数を返す */
  setMany(values: Record<string, unknown>, label: string): { applied: number; skipped: string[] } {
    const changes: ParamChange[] = [];
    const skipped: string[] = [];
    for (const [id, raw] of Object.entries(values)) {
      const d = this.defs.get(id);
      if (!d) {
        skipped.push(id);
        continue;
      }
      const v = this.validate(d, raw);
      if (v === null) {
        skipped.push(id);
        continue;
      }
      const from = d.get();
      if (v === from) continue;
      this.writeValue(d, v);
      changes.push({ id, from, to: v });
    }
    if (changes.length) {
      this.push({ label, t: Date.now(), changes });
      this.changed(changes.map((c) => c.id));
    }
    return { applied: changes.length, skipped };
  }

  reset(id: string) {
    const d = this.defs.get(id);
    if (d) this.set(id, d.def, `${d.label}を標準へ`);
  }

  /** すべて標準へ（cat を渡せばその分類だけ） */
  resetAll(cat?: string) {
    const v: Record<string, number> = {};
    for (const d of this.defs.values()) if (!cat || d.cat === cat) v[d.id] = d.def;
    this.setMany(v, cat ? `${cat}を標準へ` : 'すべて標準へ');
  }

  /**
   * 標準値を差し替える（画質の段階など、利用者の設定で決まる標準）。上書きしていない値は今の値も変える（履歴には残さない）
   */
  rebase(values: Record<string, number>) {
    const ids: string[] = [];
    for (const [id, raw] of Object.entries(values)) {
      const d = this.defs.get(id);
      if (!d) continue;
      const v = this.validate(d, raw);
      if (v === null) continue;
      const over = this.enabled && id in this.stored.overrides;
      d.def = v;
      if (!over && d.get() !== v) {
        this.writeValue(d, v);
        ids.push(id);
      }
    }
    if (ids.length) this.notify(ids);
  }

  /** 標準値と違う値（上書き） */
  overrides(): Record<string, number> {
    const o: Record<string, number> = {};
    for (const d of this.defs.values()) {
      const v = d.get();
      if (Math.abs(v - d.def) > 1e-9) o[d.id] = v;
    }
    return o;
  }

  values(): Record<string, number> {
    const o: Record<string, number> = {};
    for (const d of this.defs.values()) o[d.id] = d.get();
    return o;
  }

  categories(): string[] {
    const cats: string[] = [];
    for (const d of this.defs.values()) if (!d.hidden && !cats.includes(d.cat)) cats.push(d.cat);
    return cats;
  }

  onChange(fn: (ids: readonly string[]) => void) {
    this.listeners.push(fn);
  }

  // ---------------- 履歴 ----------------

  undo(): HistoryEntry | null {
    const e = this.history.pop();
    if (!e) return null;
    for (let i = e.changes.length - 1; i >= 0; i--) {
      const c = e.changes[i], d = this.defs.get(c.id);
      if (d) this.writeValue(d, c.from);
    }
    this.redoStack.push(e);
    this.changed(e.changes.map((c) => c.id));
    return e;
  }

  redo(): HistoryEntry | null {
    const e = this.redoStack.pop();
    if (!e) return null;
    for (const c of e.changes) {
      const d = this.defs.get(c.id);
      if (d) this.writeValue(d, c.to);
    }
    this.history.push(e);
    this.changed(e.changes.map((c) => c.id));
    return e;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  private push(e: HistoryEntry) {
    this.history.push(e);
    if (this.history.length > HISTORY_MAX) this.history.splice(0, this.history.length - HISTORY_MAX);
    this.redoStack.length = 0;
  }

  // ---------------- プリセット・A / B ----------------

  presetNames(): string[] {
    return Object.keys(this.stored.presets).sort();
  }

  savePreset(name: string): boolean {
    const n = name.trim().slice(0, 40);
    if (!n) return false;
    this.stored.presets[n] = this.overrides();
    this.persist();
    return true;
  }

  /** 名前付きのプリセットを読む：プリセットに無い値は標準へ戻す（保存したときの組をそのまま再現） */
  loadPreset(name: string): boolean {
    const p = this.stored.presets[name];
    if (!p) return false;
    this.setMany(this.fullFrom(p), `プリセット「${name}」`);
    return true;
  }

  deletePreset(name: string): boolean {
    if (!(name in this.stored.presets)) return false;
    delete this.stored.presets[name];
    this.persist();
    return true;
  }

  /** 組み込みのプリセット（その値だけ変える。ほかの値はそのまま） */
  applyBuiltin(name: string): boolean {
    const p = this.builtins.get(name);
    if (!p) return false;
    this.setMany(p.values, `組み込み「${p.label}」`);
    return true;
  }

  get abActive(): 'A' | 'B' {
    return this.stored.ab.active;
  }

  /** いまの組を A / B の slot に覚える */
  storeAB(slot: 'A' | 'B') {
    this.stored.ab[slot] = this.overrides();
    this.persist();
  }

  hasAB(slot: 'A' | 'B'): boolean {
    return this.stored.ab[slot] !== null;
  }

  /**
   * A ↔ B を切り替える：いまの組を今の側へ覚え、もう一方を読む（もう一方が空なら、いまの組を写す）
   */
  switchAB(): 'A' | 'B' {
    const ab = this.stored.ab;
    const cur = ab.active, other = cur === 'A' ? 'B' : 'A';
    ab[cur] = this.overrides();
    if (!ab[other]) ab[other] = { ...ab[cur] };
    ab.active = other;
    this.setMany(this.fullFrom(ab[other]!), `${other} の組へ`);
    this.persist();
    return other;
  }

  /** A と B で違う値（比較の表示） */
  diffAB(): { id: string; A: number; B: number }[] {
    const ab = this.stored.ab;
    const cur = this.overrides();
    const A = ab.active === 'A' ? cur : ab.A ?? {}, B = ab.active === 'B' ? cur : ab.B ?? {};
    const out: { id: string; A: number; B: number }[] = [];
    for (const d of this.defs.values()) {
      const a = A[d.id] ?? d.def, b = B[d.id] ?? d.def;
      if (Math.abs(a - b) > 1e-9) out.push({ id: d.id, A: a, B: b });
    }
    return out;
  }

  /** 上書きの組 → すべての値（組に無い値は標準） */
  private fullFrom(o: Record<string, number>): Record<string, number> {
    const v: Record<string, number> = {};
    for (const d of this.defs.values()) v[d.id] = o[d.id] ?? d.def;
    return v;
  }

  // ---------------- JSON ----------------

  exportJson(): ParamsExport {
    return { format: 'ppp-dev-params', version: 1, app: this.app, savedAt: new Date().toISOString(), values: this.overrides() };
  }

  /**
   * 読み込む（書き出した形式・{ id: 値 } のどちらも）。返り値：入れた数・飛ばした名前。形式が違えば例外
   * replace = true：ファイルに無い値は標準へ戻す（書き出したときの組を再現）
   */
  importJson(text: string, replace = true): { applied: number; skipped: string[] } {
    let o: unknown;
    try {
      o = JSON.parse(text);
    } catch {
      throw new Error('JSON として読めません');
    }
    if (!o || typeof o !== 'object') throw new Error('JSON の中身がオブジェクトではありません');
    const rec = o as Record<string, unknown>;
    let values: Record<string, unknown>;
    if (rec.format === 'ppp-dev-params') {
      if (rec.version !== 1) throw new Error(`知らない版です（${String(rec.version)}）`);
      if (!rec.values || typeof rec.values !== 'object') throw new Error('values がありません');
      values = rec.values as Record<string, unknown>;
    } else values = rec;
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values)) if (typeof k === 'string' && k.length < 80) clean[k] = v;
    this.migrate?.(clean);
    return this.setMany(replace ? { ...this.fullFrom({}), ...clean } : clean, '読み込み');
  }

  // ---------------- 保存 ----------------

  private writeValue(d: ParamDef, v: number) {
    d.write(v);
    try {
      d.apply?.(v);
    } catch (e) {
      this.warnings.push(`${d.id}：反映に失敗（${(e as Error).message}）`);
    }
  }

  private changed(ids: string[]) {
    if (this.enabled) {
      const ov = this.stored.overrides;
      for (const id of ids) {
        const d = this.defs.get(id);
        if (!d) continue;
        const v = d.get();
        if (Math.abs(v - d.def) > 1e-9) ov[id] = v;
        else delete ov[id];
      }
      this.persist();
    }
    this.notify(ids);
  }

  private notify(ids: readonly string[]) {
    for (const fn of this.listeners) fn(ids);
  }

  private persist() {
    if (!this.enabled || !this.storage) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(this.flush, 120);
  }

  /** 変更直後にフィールドを適用・再読み込みしても、保留中の値だけは書き終える。 */
  private readonly flush = () => {
    if (!this.saveTimer || !this.storage) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    try {
      this.storage.setItem(this.key, JSON.stringify(this.stored));
    } catch {
      /* 保存できない環境では、このページの間だけ */
    }
  };

  private read(): Stored {
    const empty: Stored = { v: 1, overrides: {}, presets: {}, ab: { A: null, B: null, active: 'A' } };
    if (!this.storage) return empty;
    try {
      const o = JSON.parse(this.storage.getItem(this.key) ?? 'null');
      if (!o || typeof o !== 'object' || o.v !== 1) return empty;
      const num = (r: unknown): Record<string, number> => {
        const out: Record<string, number> = {};
        if (r && typeof r === 'object') for (const [k, v] of Object.entries(r)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
        this.migrate?.(out);
        return out;
      };
      const presets: Record<string, Record<string, number>> = {};
      if (o.presets && typeof o.presets === 'object') for (const [k, v] of Object.entries(o.presets)) presets[k] = num(v);
      return {
        v: 1,
        overrides: num(o.overrides),
        presets,
        ab: { A: o.ab?.A ? num(o.ab.A) : null, B: o.ab?.B ? num(o.ab.B) : null, active: o.ab?.active === 'B' ? 'B' : 'A' },
      };
    } catch {
      return empty;
    }
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** スライダーの刻み：範囲の約 1/200 を 1・2・5 × 10^n に丸める */
function niceStep(range: number): number {
  const r = Math.max(1e-6, range) / 200;
  const e = Math.pow(10, Math.floor(Math.log10(r)));
  const m = r / e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
}

/**
 * 開発者モードか（URL の ?dev で入る・?dev=0 で出る。localStorage `ppp-dev:on` に覚える：アプリ版は URL を使えないので、
 * 画面の操作（DevBoard.secretGesture）でも切り替える）
 */
export function devModeFromUrl(): boolean {
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('dev')) {
      const on = q.get('dev') !== '0';
      localStorage.setItem('ppp-dev:on', on ? '1' : '0');
      return on;
    }
    return localStorage.getItem('ppp-dev:on') === '1';
  } catch {
    return false;
  }
}

export function setDevMode(on: boolean) {
  try {
    localStorage.setItem('ppp-dev:on', on ? '1' : '0');
  } catch {
    /* 覚えられない */
  }
}
