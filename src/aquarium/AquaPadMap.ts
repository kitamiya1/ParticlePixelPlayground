// ゲームパッドのキーコンフィグ（2026-12-01）。入力（ボタン・スティック）とゲームの操作（アクション）を分ける。
//
// - アクション（PAD_ACTIONS）・標準の割り当て（PAD_DEFAULTS）：btn = ボタンの操作（event = 1 回 / state = 押している間）・vec = スティックの向き・axis = 押し込みの量。
//   通常 / 集中のモード別に、1 つのアクションへ 2 つまで入力を割り当てる（SLOTS）。新しいアクションは表に 1 行足し、AquaGamepad で読む
// - 割り当ての書き方（標準値・コードへの書き出し）：'[修飾+]入力[:押し方]'。例 'LB+RS'・'L3:tap'・'X:held'
//   押し方：press 単押し（押した瞬間）・tap 短押し（離した時。長押し・修飾に使ったら出ない）・long 長押し（判定時間で 1 回）・
//   held 押下中・toggle トグル。修飾 + ボタンの press は同時押し（修飾を先に・同じ瞬間に押す）
// - 値の保存は開発用設定ボード（DevParams）の 1 つの整数：入力 + 64 × 修飾 + 4096 × 押し方（プリセット・A / B・JSON・履歴がそのまま使える）
// - 競合を防ぐ：修飾が押されている入力は、修飾付きの割り当てだけが動く（より細かい方が勝つ）。修飾に使ったボタンの短押し・長押しは出ない

import type { DevParams } from '../dev/DevParams';

export type PadMode = 'normal' | 'focus';
export const PAD_MODES: readonly PadMode[] = ['normal', 'focus'];
export const MODE_LABEL: Record<PadMode, string> = { normal: '通常', focus: '集中' };
export const SLOTS = 2;

/** 入力の名前（1..17 = ボタン 0..16・20 / 21 = 左右のスティック） */
export const BTN_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right', 'Home'] as const;
export const SRC_LS = 20, SRC_RS = 21;
export const HOWS = ['press', 'tap', 'long', 'held', 'toggle'] as const;
export type How = (typeof HOWS)[number];
export const HOW_LABEL: Record<How, string> = { press: '単押し', tap: '短押し', long: '長押し', held: '押下中', toggle: 'トグル' };

export function srcName(s: number): string {
  if (s === SRC_LS) return 'LS';
  if (s === SRC_RS) return 'RS';
  return s >= 1 && s <= BTN_NAMES.length ? BTN_NAMES[s - 1] : '';
}
function srcFromName(n: string): number {
  if (n === 'LS') return SRC_LS;
  if (n === 'RS') return SRC_RS;
  const i = (BTN_NAMES as readonly string[]).indexOf(n);
  return i < 0 ? 0 : i + 1;
}

export interface Bind {
  src: number;
  /** 修飾ボタン（0 = 無し・1..17） */
  mod: number;
  how: How;
}
export const decode = (c: number): Bind => ({ src: c & 63, mod: (c >> 6) & 63, how: HOWS[(c >> 12) & 7] ?? 'press' });
export const encode = (b: Bind): number => (b.src & 63) + ((b.mod & 63) << 6) + (Math.max(0, HOWS.indexOf(b.how)) << 12);

export type ActKind = 'event' | 'state' | 'vec' | 'axis';
export interface PadAction {
  id: string;
  label: string;
  kind: ActKind;
  /** 使えるモード（無ければ両方） */
  modes?: PadMode[];
}

/** アクションの表（ここに足せば設定ボードに出る。読む側は AquaGamepad） */
/** 標準の割り当て（モード別・2 つまで）。設定ボードの「標準として書き出す」の出力で、このブロックと PAD_TUNE を置き換えると標準になる */
export const PAD_DEFAULTS: Record<string, Partial<Record<PadMode, string[]>>> = {
  move: { normal: ['LS'] },
  look: { normal: ['RS'], focus: ['L3+RS'] },
  clawAim: { normal: ['LB+RS'] },
  digAim: { normal: ['X+RS'] },
  bodyMove: { focus: ['L3+LS'] },
  armL: { focus: ['LS'] },
  armR: { focus: ['RS'] },
  liftL: { focus: ['LB+LS'] },
  liftR: { focus: ['RB+RS'] },
  closeL: { normal: ['LT'], focus: ['LT'] },
  closeR: { normal: ['RT'], focus: ['RT'] },
  jump: { normal: ['A:held'] },
  run: { normal: ['RB:held'] },
  dig: { normal: ['X:held'], focus: ['X:held'] },
  eat: { normal: ['RB+X:held'], focus: ['RB+X:held'] },
  focusDash: { focus: ['A'] },
  focusToggle: { normal: ['B'], focus: ['B'] },
  speciesSkill: { normal: ['LB:tap'] },
  speciesSand: { normal: ['L3:long'] },
  toolToggle: { normal: ['Y'] },
  schemeCycle: { focus: ['Y'] },
  clawStyle: {},
  camClose: { normal: ['L3:tap'] },
  camFp: { focus: ['L3:tap'] },
  camReset: { normal: ['R3'], focus: ['R3'] },
  creative: { normal: ['LB+R3'], focus: ['LB+R3'] },
  zoomIn: { normal: ['Up:held'], focus: ['Up:held'] },
  zoomOut: { normal: ['Down:held'], focus: ['Down:held'] },
  camPrev: { normal: ['Left'] },
  camNext: { normal: ['Right'] },
  gripLockL: { focus: ['Left'] },
  gripLockR: { focus: ['Right'] },
  buddy: { normal: ['View'], focus: ['View'] },
  autotomy: { normal: ['LB+Y'], focus: ['LB+Y'] },
  crabList: { normal: ['LB+X'] },
  status: { normal: ['LB+Menu'], focus: ['LB+Menu'] },
  breed: { normal: ['LB+A'] },
  help: { normal: ['Menu'], focus: ['Menu'] },
};

export const PAD_ACTIONS: PadAction[] = [
  { id: 'move', label: '移動', kind: 'vec', modes: ['normal'] },
  { id: 'look', label: '視点', kind: 'vec' },
  { id: 'clawAim', label: 'ハサミの手動照準（A 方式）', kind: 'vec', modes: ['normal'] },
  { id: 'digAim', label: '掘る向き', kind: 'vec', modes: ['normal'] },
  { id: 'bodyMove', label: '体の移動', kind: 'vec', modes: ['focus'] },
  { id: 'armL', label: '左ハサミを動かす', kind: 'vec', modes: ['focus'] },
  { id: 'armR', label: '右ハサミを動かす', kind: 'vec', modes: ['focus'] },
  { id: 'liftL', label: '左腕の高さ・手首', kind: 'vec', modes: ['focus'] },
  { id: 'liftR', label: '右腕の高さ・手首', kind: 'vec', modes: ['focus'] },
  { id: 'closeL', label: '左ハサミを閉じる', kind: 'axis' },
  { id: 'closeR', label: '右ハサミを閉じる', kind: 'axis' },
  { id: 'jump', label: 'ジャンプ', kind: 'state', modes: ['normal'] },
  { id: 'run', label: 'ダッシュ（押している間）', kind: 'state', modes: ['normal'] },
  { id: 'dig', label: '掘る・盛る・持ち上げる', kind: 'state' },
  { id: 'eat', label: '食べる・ちぎる・抜く', kind: 'state' },
  { id: 'focusDash', label: '前へ短く走る', kind: 'event', modes: ['focus'] },
  { id: 'focusToggle', label: '通常 ↔ 集中', kind: 'event' },
  { id: 'speciesSkill', label: 'カニの固有動作', kind: 'event', modes: ['normal'] },
  { id: 'speciesSand', label: '潜砂・出る', kind: 'event', modes: ['normal'] },
  { id: 'toolToggle', label: '掘る ↔ 盛る', kind: 'event', modes: ['normal'] },
  { id: 'schemeCycle', label: '腕の動かし方（集中）', kind: 'event', modes: ['focus'] },
  { id: 'clawStyle', label: 'ハサミの方式 A ↔ B', kind: 'event', modes: ['normal'] },
  { id: 'camClose', label: '肩越し ↔ 三人称', kind: 'event', modes: ['normal'] },
  { id: 'camFp', label: '一人称 ↔ 見下ろし', kind: 'event', modes: ['focus'] },
  { id: 'camReset', label: '視点リセット', kind: 'event' },
  { id: 'creative', label: '開発用クリエイティブの開始・終了', kind: 'event' },
  { id: 'zoomIn', label: 'ズーム（寄る）', kind: 'state' },
  { id: 'zoomOut', label: 'ズーム（引く）', kind: 'state' },
  { id: 'camPrev', label: 'カメラ方式（前）', kind: 'event', modes: ['normal'] },
  { id: 'camNext', label: 'カメラ方式（次）', kind: 'event', modes: ['normal'] },
  { id: 'gripLockL', label: '左の把持ロック', kind: 'event' },
  { id: 'gripLockR', label: '右の把持ロック', kind: 'event' },
  { id: 'buddy', label: '仲間を呼ぶ / 自由に', kind: 'event' },
  { id: 'autotomy', label: '自切（挟まれた脚・ハサミを切り離す）', kind: 'event' },
  { id: 'crabList', label: '操作するカニの一覧', kind: 'event', modes: ['normal'] },
  { id: 'status', label: '個体記録', kind: 'event' },
  { id: 'breed', label: '繁殖（相手のそばで）', kind: 'event', modes: ['normal'] },
  { id: 'help', label: '操作の説明', kind: 'event' },
];

export function parseBind(s: string, kind: ActKind): Bind {
  const [main, how0] = s.split(':');
  const parts = main.split('+');
  const src = srcFromName(parts[parts.length - 1]);
  const mod = parts.length > 1 ? srcFromName(parts[0]) : 0;
  const how = (HOWS as readonly string[]).includes(how0 ?? '') ? (how0 as How) : kind === 'state' ? 'held' : 'press';
  return { src, mod: mod > 0 && mod <= BTN_NAMES.length ? mod : 0, how };
}
export function bindText(b: Bind, kind: ActKind): string {
  if (!b.src) return '';
  const base = `${b.mod ? `${srcName(b.mod)}+` : ''}${srcName(b.src)}`;
  if (kind === 'vec' || kind === 'axis') return base;
  return b.how === (kind === 'state' ? 'held' : 'press') ? base : `${base}:${b.how}`;
}

/** 数の調整値（開発用設定ボードの「パッド」分類） */
export const PAD_TUNE = {
  deadL: 0.18, deadR: 0.18, trigOn: 0.35, trigOff: 0.2,
  tapTime: 0.28, longTime: 0.45,
  /** 視点：倒しきったときの速さ（画面のドラッグ px / 秒）・効き方（1 = 比例、大きいほど小さく倒したとき細かい）・反転 */
  lookX: 520, lookY: 360, lookCurve: 1.5, lookInvX: false, lookInvY: false,
  /** ハサミの手動照準・集中モードのスティックの感度・上下反転 */
  aimSens: 1, aimInvY: false, armSens: 1, armInvY: false,
  /** 通常モードのハサミの方式：0 = A（自動照準＋手動補正）・1 = B（トリガーで視点の向きへ） */
  clawStyle: 0,
  /** B 方式：視点の向き → 腕の向き（左右・上下の効き、上下の基準） */
  hffYaw: 1.6, hffPitch: 2.2, hffPitch0: 0.25,
  /** 集中モードの短距離ダッシュ：距離（m）・速さ（m / 秒）・次に使えるまで（秒） */
  dashDist: 0.8, dashSpeed: 4, dashCool: 0.35,
};

/** 割り当ての入れ物（id = `${mode}.${action}.${slot}` → 整数） */
export const PAD_BINDS: Record<string, number> = {};
export const bindKey = (mode: PadMode, act: string, slot: number) => `${mode}.${act}.${slot}`;
export const actModes = (a: PadAction) => a.modes ?? PAD_MODES;
for (const a of PAD_ACTIONS) for (const m of actModes(a)) for (let s = 0; s < SLOTS; s++) {
  const t = PAD_DEFAULTS[a.id]?.[m]?.[s];
  PAD_BINDS[bindKey(m, a.id, s)] = t ? encode(parseBind(t, a.kind)) : 0;
}

export const PAD_CAT = 'パッド';
export const PAD_BIND_CAT = 'パッド割り当て';

/** 設定ボードへ登録（割り当ては隠した分類：パッドの欄で編集する） */
export function registerPadTunables(P: DevParams, extra: { apply?: () => void } = {}) {
  const c = PAD_CAT;
  P.bind(PAD_TUNE, 'pad', {
    deadL: { label: '左スティックの遊び', cat: c, group: '入力', min: 0, max: 0.6, step: 0.01 },
    deadR: { label: '右スティックの遊び', cat: c, group: '入力', min: 0, max: 0.6, step: 0.01 },
    trigOn: { label: 'トリガーで閉じる押し込み', cat: c, group: '入力', min: 0.05, max: 0.95, step: 0.01 },
    trigOff: { label: 'トリガーで開く押し込み', cat: c, group: '入力', min: 0.02, max: 0.9, step: 0.01 },
    tapTime: { label: '短押しの上限', cat: c, group: '入力', min: 0.08, max: 1, step: 0.01, unit: '秒', desc: 'これより長く押すと短押しにならない' },
    longTime: { label: '長押しの判定', cat: c, group: '入力', min: 0.15, max: 2, step: 0.01, unit: '秒' },
    lookX: { label: '視点の左右の速さ', cat: c, group: '視点', min: 50, max: 2000, step: 10, unit: 'px/秒' },
    lookY: { label: '視点の上下の速さ', cat: c, group: '視点', min: 50, max: 2000, step: 10, unit: 'px/秒' },
    lookCurve: { label: '視点の効き方（曲線）', cat: c, group: '視点', min: 1, max: 3, step: 0.05, desc: '1 = 比例。大きいほど小さく倒したときにゆっくり' },
    lookInvX: { label: '視点の左右を反転', cat: c, group: '視点' },
    lookInvY: { label: '視点の上下を反転', cat: c, group: '視点' },
    aimSens: { label: '手動照準の感度', cat: c, group: 'ハサミ', min: 0.2, max: 3, step: 0.05 },
    aimInvY: { label: '手動照準の上下を反転', cat: c, group: 'ハサミ' },
    armSens: { label: '集中モードの腕の感度', cat: c, group: 'ハサミ', min: 0.2, max: 3, step: 0.05 },
    armInvY: { label: '集中モードの腕の上下を反転', cat: c, group: 'ハサミ' },
    clawStyle: { label: '通常モードのハサミの方式', cat: c, group: 'ハサミ', kind: 'enum', options: [[0, 'A：自動照準＋手動補正'], [1, 'B：トリガーで視点の向きへ']] },
    hffYaw: { label: 'B 方式：左右の効き', cat: c, group: 'ハサミ', min: 0.3, max: 4, step: 0.05 },
    hffPitch: { label: 'B 方式：上下の効き', cat: c, group: 'ハサミ', min: 0.3, max: 5, step: 0.05 },
    hffPitch0: { label: 'B 方式：上下の基準', cat: c, group: 'ハサミ', min: -1, max: 1, step: 0.01, desc: '視点の上下の向き（下 = −）にこれを足して腕の高さにする' },
    dashDist: { label: '短距離ダッシュの距離', cat: c, group: '集中モード', min: 0.1, max: 3, step: 0.05, unit: 'm' },
    dashSpeed: { label: '短距離ダッシュの速さ', cat: c, group: '集中モード', min: 0.5, max: 10, step: 0.1, unit: 'm/秒' },
    dashCool: { label: '短距離ダッシュの間隔', cat: c, group: '集中モード', min: 0, max: 3, step: 0.05, unit: '秒' },
  });
  for (const a of PAD_ACTIONS) for (const m of actModes(a)) for (let s = 0; s < SLOTS; s++) {
    const k = bindKey(m, a.id, s);
    P.add(`padbind.${k}`, { label: `${MODE_LABEL[m]}：${a.label} ${s + 1}`, cat: PAD_BIND_CAT, kind: 'int', min: 0, max: 5 * 4096, hidden: true, apply: extra.apply },
      () => PAD_BINDS[k], (v) => { PAD_BINDS[k] = v; });
  }
}

export interface Conflict {
  mode: PadMode;
  text: string;
}

/** 割り当ての競合（同じ入力・同じ修飾で 2 つ以上が動く。短押し + 長押しは両立。修飾に使うボタンの単押し・トグル） */
export function findConflicts(): Conflict[] {
  const out: Conflict[] = [];
  for (const m of PAD_MODES) {
    const list: { a: PadAction; s: number; b: Bind }[] = [];
    for (const a of PAD_ACTIONS) if (actModes(a).includes(m)) for (let s = 0; s < SLOTS; s++) {
      const b = decode(PAD_BINDS[bindKey(m, a.id, s)] ?? 0);
      if (b.src) list.push({ a, s, b });
    }
    const mods = new Set(list.filter((x) => x.b.mod).map((x) => x.b.mod));
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const y = list[j];
        if (x.b.src !== y.b.src || x.b.mod !== y.b.mod) continue;
        const btn = x.a.kind === 'event' || x.a.kind === 'state';
        const ybtn = y.a.kind === 'event' || y.a.kind === 'state';
        if (btn && ybtn) {
          const hs = new Set([x.b.how, y.b.how]);
          if (hs.size === 2 && hs.has('tap') && hs.has('long')) continue;
        }
        out.push({ mode: m, text: `${bindText(x.b, x.a.kind)}：「${x.a.label}」と「${y.a.label}」が同時に動く` });
      }
      if (!x.b.mod && mods.has(x.b.src) && (x.b.how === 'press' || x.b.how === 'toggle') && (x.a.kind === 'event' || x.a.kind === 'state'))
        out.push({ mode: m, text: `${srcName(x.b.src)} は修飾にも使うので「${x.a.label}」が修飾の操作のたびに動く（短押しにすると防げる）` });
    }
  }
  return out;
}

/** 標準値としてコードへ貼る形（PAD_ACTIONS の def と PAD_TUNE） */
export function exportAsCode(): string {
  const lines = ['// AquaPadMap.ts の PAD_DEFAULTS と PAD_TUNE をこの 2 つで置き換えると標準になる', 'export const PAD_DEFAULTS: Record<string, Partial<Record<PadMode, string[]>>> = {'];
  for (const a of PAD_ACTIONS) {
    const parts: string[] = [];
    for (const m of actModes(a)) {
      const v: string[] = [];
      for (let s = 0; s < SLOTS; s++) {
        const t = bindText(decode(PAD_BINDS[bindKey(m, a.id, s)] ?? 0), a.kind);
        if (t) v.push(`'${t}'`);
      }
      if (v.length) parts.push(`${m}: [${v.join(', ')}]`);
    }
    lines.push(`  ${a.id}: { ${parts.join(', ')} },`);
  }
  lines.push('};');
  const t = Object.entries(PAD_TUNE).map(([k, v]) => `${k}: ${typeof v === 'number' ? +v.toFixed(4) : v}`).join(', ');
  lines.push(`export const PAD_TUNE = { ${t} };`);
  return lines.join('\n');
}

// ---------------- 毎フレームの読み取り ----------------

export interface PadFrame {
  /** event：このフレームに起きた。state：押している（トグルは入っている） */
  fired: Set<string>;
  on: Set<string>;
  vec: Map<string, { x: number; y: number }>;
  axis: Map<string, number>;
}

/** 生の入力の状態（ボタンの値 0..1・スティック x 右 / y 上・遊びを除いた値） */
export interface PadRaw {
  btn: number[];
  down: boolean[];
  ls: { x: number; y: number };
  rs: { x: number; y: number };
}

export class PadResolver {
  private prev: boolean[] = [];
  private heldT: number[] = [];
  /** この押下の間に修飾として使った・長押しを出した */
  private usedMod: boolean[] = [];
  // 複合操作で押したボタンは、修飾を先に離しても単独の入力に戻さない。
  private chord: number[] = [];
  private longDone: boolean[] = [];
  private toggles = new Map<string, boolean>();

  reset() {
    this.prev = [];
    this.heldT = [];
    this.usedMod = [];
    this.chord = [];
    this.longDone = [];
    this.toggles.clear();
  }

  /** いま押している物を「使い終わった」にする（割り当てに使った押下で、離したときに短押しが出ない） */
  swallow(raw: PadRaw) {
    this.prev = raw.down.slice();
    for (let i = 0; i < raw.down.length; i++) if (raw.down[i]) this.usedMod[i] = true;
  }

  resolve(raw: PadRaw, mode: PadMode, dt: number, skip: (id: string) => boolean): PadFrame {
    const f: PadFrame = { fired: new Set(), on: new Set(), vec: new Map(), axis: new Map() };
    const D = raw.down, n = D.length;
    for (let i = 0; i < n; i++) this.heldT[i] = D[i] ? (this.prev[i] ? (this.heldT[i] ?? 0) + dt : 0) : this.heldT[i] ?? 0;
    const down = (s: number) => s >= 1 && !!D[s - 1];
    const edge = (s: number) => s >= 1 && !!D[s - 1] && !this.prev[s - 1];
    const rel = (s: number) => s >= 1 && !D[s - 1] && !!this.prev[s - 1];
    // このモードの割り当て
    const list: { a: PadAction; s: number; b: Bind }[] = [];
    for (const a of PAD_ACTIONS) {
      if (!actModes(a).includes(mode) || skip(a.id)) continue;
      for (let s = 0; s < SLOTS; s++) {
        const b = decode(PAD_BINDS[bindKey(mode, a.id, s)] ?? 0);
        if (b.src) list.push({ a, s, b });
      }
    }
    // より細かい方が勝つ：修飾が押されている入力（src）は、修飾無しの割り当てを止める
    const modded = new Set<number>();
    for (const { b } of list) {
      if (!b.mod || !down(b.mod)) continue;
      modded.add(b.src);
      if (b.src < SRC_LS && down(b.src)) this.chord[b.src] ||= b.mod;
    }
    const T = PAD_TUNE;
    for (const { a, s, b } of list) {
      if (b.mod ? !down(b.mod) : modded.has(b.src)) continue;
      if (this.chord[b.src] && this.chord[b.src] !== b.mod) continue;
      // 食事中の X は砂の照準にも使わない。
      if (b.mod && this.chord[b.mod]) continue;
      let active = false;
      if (a.kind === 'vec') {
        const v = b.src === SRC_LS ? raw.ls : b.src === SRC_RS ? raw.rs : null;
        if (!v) continue;
        const o = f.vec.get(a.id) ?? { x: 0, y: 0 };
        o.x += v.x;
        o.y += v.y;
        f.vec.set(a.id, o);
        active = Math.hypot(v.x, v.y) > 0;
      } else if (a.kind === 'axis') {
        const v = b.src >= 1 ? raw.btn[b.src - 1] ?? 0 : 0;
        f.axis.set(a.id, Math.max(f.axis.get(a.id) ?? 0, v));
        active = v > 0.1;
      } else {
        const i = b.src - 1;
        let fire = false, on = false;
        if (b.how === 'press') fire = edge(b.src);
        else if (b.how === 'held') {
          on = down(b.src);
          fire = edge(b.src);
        } else if (b.how === 'tap') fire = rel(b.src) && (this.heldT[i] ?? 0) <= T.tapTime && !this.usedMod[i] && !this.longDone[i];
        else if (b.how === 'long') {
          if (down(b.src) && !this.longDone[i] && !this.usedMod[i] && (this.heldT[i] ?? 0) >= T.longTime) {
            fire = true;
            this.longDone[i] = true;
          }
        } else if (b.how === 'toggle') {
          const k = `${mode}.${a.id}.${s}`;
          if (edge(b.src)) this.toggles.set(k, !this.toggles.get(k));
          fire = edge(b.src);
          on = !!this.toggles.get(k);
        }
        if (fire) f.fired.add(a.id);
        if (on || (fire && a.kind === 'state')) f.on.add(a.id);
        active = fire || (on && b.how !== 'toggle');
      }
      // 修飾として使った：そのボタンの短押し・長押しは出さない
      if (active && b.mod) this.usedMod[b.mod - 1] = true;
    }
    // 離したボタンの印を消す
    for (let i = 0; i < n; i++) {
      if (!D[i]) {
        this.chord[i+1] = 0;
        this.usedMod[i] = false;
        this.longDone[i] = false;
      }
    }
    this.prev = D.slice();
    return f;
  }
}

/** 円形の遊び：半径 dead 以下は 0、その外を 0〜1 へ広げ直す（向きは保つ） */
export function radialDead(x: number, y: number, dead: number): { x: number; y: number } {
  const l = Math.hypot(x, y);
  if (!Number.isFinite(l) || l <= dead || dead >= 1) return { x: 0, y: 0 };
  const k = Math.min(1, (l - dead) / (1 - dead)) / l;
  return { x: x * k, y: y * k };
}
