// ゲームパッド（ブラウザの Gamepad API）。毎フレーム navigator.getGamepads() を読み、割り当て（AquaPadMap：キーコンフィグ）で
// アクションに直してから Input の pad*・視点・左右のハサミへ写す。割り当ての標準・書き方は AquaPadMap.ts の PAD_ACTIONS。
// 開発用設定ボードの「パッド」の欄で、通常 / 集中のモード別に変えられる（実際の入力で割り当て・競合の表示・入力の状態）。
// - 遊び（デッドゾーン）・トリガーの閉じる / 開く押し込み（ちらつかない）・短押し / 長押しの時間は PAD_TUNE
// - 標準でない配列（mapping が "standard" でない）は同じ番号で読むが、位置が違うことがあるので知らせる
// - 接続・切断の知らせ。切断・裏へ回ったときは押している物をすべて離す。複数つないだときは、最後に操作したものを使う

import type { Input } from '../game/Input';
import { PAD_TUNE, PadResolver, radialDead, SRC_LS, SRC_RS, type PadFrame, type PadRaw } from './AquaPadMap';

const CREATIVE_ACTIONS = new Set(['move', 'look', 'jump', 'run', 'zoomIn', 'zoomOut', 'camClose', 'creative', 'toolToggle']);

export interface PadActions {
  speciesSkill?: () => void;
  speciesSand?: () => void;
  machine?: (next:boolean)=>boolean;
  toggleTool: () => void;
  /** カメラの方式を次 / 前へ */
  cycleView: (dir: number) => void;
  cameraBehind: () => void;
  toggleCreative?: () => void;
  /** 肩越し・一人称 ↔ 三人称 */
  toggleClose?: () => void;
  toggleBuddy: () => void;
  toggleHelp: () => void;
  toast: (msg: string) => void;
  /** 通常 ↔ ハサミ集中モード */
  toggleFocus?: () => void;
  /** 集中モード：腕の動かし方を次へ */
  cycleScheme?: () => void;
  /** 集中モード：一人称 ↔ 見下ろし */
  toggleFocusCam?: () => void;
  /** 集中モード：前へ短く走る */
  focusDash?: () => void;
  /** 通常モードのハサミの方式 A ↔ B */
  toggleClawStyle?: () => void;
  /** 自切：外敵に挟まれている脚・ハサミを切り離す */
  autotomy?: () => void;
  /** 操作するカニの一覧（繁殖・複数の個体） */
  crabList?: () => void;
  status?: () => boolean;
  /** 繁殖（相手のそばで） */
  breed?: () => void;
}

/** ハサミ集中モードでのパッドの値（main の focusCtls が読む） */
export interface PadFocus {
  /** 左右のスティック（x = 右, y = 上。遊びを除いた値） */
  l: { x: number; y: number };
  r: { x: number; y: number };
  /** 左右のトリガーの押し込み（0..1） */
  lt: number;
  rt: number;
  /** 左右の腕の高さ（y）・手首のひねり（x） */
  liftL: { x: number; y: number };
  liftR: { x: number; y: number };
}

const ZERO = () => ({ x: 0, y: 0 });

export class AquaGamepad {
  /** 左右のハサミを閉じている（トリガー） */
  clawL = false;
  clawR = false;
  /** 左右のトリガーの押し込み（0..1。アナログでないパッドは 0 か 1） */
  clawLv = 0;
  clawRv = 0;
  /** トリガーが途中の値を返した（アナログのトリガー） */
  analog = false;
  /** ハサミ集中モード：集中モードの割り当てで読む（main が書く） */
  focus = false;
  readonly pf: PadFocus = { l: ZERO(), r: ZERO(), lt: 0, rt: 0, liftL: ZERO(), liftR: ZERO() };
  /** 集中モード：体の移動（x = 右, y = 前。標準は L3 を押している間の左スティック） */
  focusMove = ZERO();
  /** 左右の把持ロック（押していなくても閉じたまま） */
  lockL = false;
  lockR = false;
  /** 通常モード B 方式：左右のトリガーを押している間、そのハサミを視点の向きへ */
  hffL = false;
  hffR = false;
  /** 視点のスティックを倒している（自動追従を止める） */
  looking = false;
  /** 使っているパッドの番号・名前・配列 */
  index = -1;
  id = '';
  standard = true;
  readonly stats = { connects: 0, disconnects: 0, polls: 0 };
  /** 生の入力・このフレームのアクション（設定ボードの表示） */
  raw: PadRaw = { btn: [], down: [], ls: ZERO(), rs: ZERO() };
  frame: PadFrame | null = null;
  /** 実際の入力で割り当てる：次に押したボタン / 倒したスティックを渡す（その間ゲームへは送らない） */
  capture: ((src: number, mod: number) => void) | null = null;
  private capPrev: boolean[] | null = null;
  readonly map = new PadResolver();
  private lastActive = new Map<number, number>();

  constructor(private readonly input: Input, private readonly act: PadActions) {
    window.addEventListener('gamepadconnected', (e) => {
      this.stats.connects++;
      const g = (e as GamepadEvent).gamepad;
      this.act.toast(`コントローラーをつなぎました${g.mapping === 'standard' ? '' : '（ボタンの位置が違うことがあります）'}`);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      this.stats.disconnects++;
      if ((e as GamepadEvent).gamepad.index === this.index) {
        this.clear();
        this.index = -1;
        this.act.toast('コントローラーが外れました');
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.clear();
    });
  }

  get connected(): boolean {
    return this.index >= 0;
  }

  /** 押している物をすべて離す（把持ロックは残す） */
  clear() {
    const I = this.input;
    I.padMove = ZERO();
    I.padRun = I.padJump = I.padEat = I.padDig = false;
    I.padDigAim = ZERO();
    I.armAimExtra = null;
    this.clawL = this.clawR = false;
    this.clawLv = this.clawRv = 0;
    this.hffL = this.hffR = false;
    this.looking = false;
    const F = this.pf;
    F.l = ZERO();
    F.r = ZERO();
    F.lt = F.rt = 0;
    F.liftL = ZERO();
    F.liftR = ZERO();
    this.focusMove = ZERO();
    this.map.reset();
  }

  /** 毎フレーム：いちばん最近操作したパッドを読む */
  poll(dt: number, creative = false) {
    const list = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    let best = -1;
    for (const g of list) {
      if (!g || !g.connected) continue;
      // 何か押している・倒しているパッドを「最近操作した」とする
      const active = g.buttons.some((b) => b.pressed || b.value > 0.3) || g.axes.some((a) => Math.abs(a) > 0.4);
      if (active) this.lastActive.set(g.index, performance.now());
      const t = this.lastActive.get(g.index) ?? 0;
      if (t > best || (best < 0 && pad === null)) {
        best = t;
        pad = g;
      }
    }
    if (!pad) {
      if (this.index >= 0) this.clear();
      this.index = -1;
      return;
    }
    this.stats.polls++;
    if (pad.index !== this.index) {
      this.clear();
      this.index = pad.index;
      this.id = pad.id;
      this.standard = pad.mapping === 'standard';
    }
    const T = PAD_TUNE;
    const ax = (i: number) => pad!.axes[i] ?? 0;
    // 押し込みの量（アナログ）：ボタンの value。押しているだけの値（0 / 1）しか返さないパッドは pressed を 1 として読む
    const btn: number[] = [], down: boolean[] = [];
    for (let i = 0; i < 17; i++) {
      const b = pad.buttons[i];
      let v = b && Number.isFinite(b.value) ? b.value : 0;
      if (v > 0.02 && v < 0.98) this.analog = true;
      if (b?.pressed) v = Math.max(v, this.analog ? v : 1);
      btn.push(v);
      // トリガー（6・7）はヒステリシス付き（ちらつかない）
      down.push(i === 6 || i === 7 ? (this.raw.down[i] ? v > T.trigOff : v > T.trigOn) : !!b?.pressed);
    }
    const L = radialDead(ax(0), ax(1), T.deadL), R = radialDead(ax(2), ax(3), T.deadR);
    const raw: PadRaw = { btn, down, ls: { x: L.x, y: -L.y }, rs: { x: R.x, y: -R.y } };
    // 実際の入力で割り当てる：新しく押したボタン（その前から押しているボタンは修飾）・大きく倒したスティック
    if (this.capture) {
      const prev = this.capPrev ?? down.slice();
      const held = down.findIndex((d, i) => d && prev[i]);
      const nb = down.findIndex((d, i) => d && !prev[i]);
      const src = nb >= 0 ? nb + 1 : Math.hypot(L.x, L.y) > 0.7 ? SRC_LS : Math.hypot(R.x, R.y) > 0.7 ? SRC_RS : 0;
      this.capPrev = down.slice();
      this.clear();
      this.raw = raw;
      if (src) {
        const cb = this.capture;
        this.capture = null;
        this.capPrev = null;
        cb(src, held >= 0 && held + 1 !== src ? held + 1 : 0);
        // 割り当てに使った押下でゲームの操作が動かないように、押している物は次のフレームで「前から押していた」にする
        this.map.swallow(raw);
      }
      return;
    }
    this.raw = raw;
    const focus = this.focus;
    const style = T.clawStyle;
    const f = this.frame = this.map.resolve(raw, focus ? 'focus' : 'normal', dt, (id) =>
      (id === 'speciesSkill' && !this.act.speciesSkill) || (id === 'speciesSand' && !this.act.speciesSand) ||
      (id === 'creative' && !this.act.toggleCreative) || (id === 'clawAim' && style !== 0) ||
      (creative && !CREATIVE_ACTIONS.has(id)));
    const vec = (id: string) => {
      const v = f.vec.get(id);
      if (!v) return ZERO();
      const l = Math.hypot(v.x, v.y);
      return l > 1 ? { x: v.x / l, y: v.y / l } : { x: v.x, y: v.y };
    };
    const fired = (id: string) => f.fired.has(id), on = (id: string) => f.on.has(id);
    const I = this.input;
    // ハサミの開閉（トリガー。ヒステリシス付き）
    const lt = f.axis.get('closeL') ?? 0, rt = f.axis.get('closeR') ?? 0;
    this.clawLv = lt;
    this.clawRv = rt;
    // ロック後の握り直しでその手だけ手動へ戻す。
    if (!this.clawL && lt > T.trigOn) this.lockL = false;
    if (!this.clawR && rt > T.trigOn) this.lockR = false;
    this.clawL = this.clawL ? lt > T.trigOff : lt > T.trigOn;
    this.clawR = this.clawR ? rt > T.trigOff : rt > T.trigOn;
    // 視点：倒した量を曲線で（小さく倒したときに細かく）。上へ倒す = 見上げる（画面のドラッグと同じ量にして Input へ）
    const lk = vec('look'), ll = Math.hypot(lk.x, lk.y);
    this.looking = ll > 0;
    if (ll > 0) {
      const k = Math.pow(Math.min(1, ll), T.lookCurve) / ll;
      I.dragDX += lk.x * k * T.lookX * dt * (T.lookInvX ? -1 : 1);
      I.dragDY -= lk.y * k * T.lookY * dt * (T.lookInvY ? -1 : 1);
    }
    if (on('zoomIn')) I.wheel -= 4 * dt;
    if (on('zoomOut')) I.wheel += 4 * dt;
    if (fired('creative')) {
      this.act.toggleCreative?.();
      return;
    }
    if (creative) {
      I.padMove = vec('move');
      I.padJump = on('jump');
      I.padRun = on('run');
      if (fired('camClose')) this.act.toggleClose?.();
      if (fired('toolToggle')) this.act.toggleTool();
      return;
    }
    if (fired('status') && this.act.status?.()) return;
    if (fired('camReset') && !this.act.machine?.(true)) this.act.cameraBehind();
    if (fired('buddy')) this.act.toggleBuddy();
    if (fired('autotomy')) this.act.autotomy?.();
    if (fired('crabList')) { this.act.crabList?.(); return; }
    if (fired('breed')) { this.act.breed?.(); return; }
    if (fired('help')) { this.act.toggleHelp(); return; }
    if (fired('gripLockL')) {
      this.lockL = !this.lockL;
      this.act.toast(this.lockL ? '左のハサミを閉じたまま（ロック）' : '左のハサミのロックを外しました');
    }
    if (fired('gripLockR')) {
      this.lockR = !this.lockR;
      this.act.toast(this.lockR ? '右のハサミを閉じたまま（ロック）' : '右のハサミのロックを外しました');
    }
    I.padDig = on('dig');
    I.padEat = on('eat');
    if (focus) {
      // ハサミ集中モード：スティック = 左右の鋏（修飾で高さ・ひねり）・トリガー = 開閉。標準は L3 を押している間だけ体の移動と視点
      const F = this.pf;
      const s = T.armSens, iy = T.armInvY ? -1 : 1;
      const al = vec('armL'), ar = vec('armR');
      F.l = { x: al.x * s, y: al.y * s * iy };
      F.r = { x: ar.x * s, y: ar.y * s * iy };
      // 上下の微調整で手首をねじらない。斜めに倒した時は両軸を連続的に使える。
      const precise = (v: {x:number;y:number}) => {
        const axis = (x:number, y:number) => Math.sign(x) * Math.pow(Math.max(0, Math.abs(x) - .16 * Math.abs(y)), 1.35);
        return { x:axis(v.x,v.y), y:axis(v.y,v.x) };
      };
      F.liftL = precise(vec('liftL'));
      F.liftR = precise(vec('liftR'));
      F.lt = lt;
      F.rt = rt;
      this.focusMove = vec('bodyMove');
      I.padMove = ZERO();
      I.padJump = I.padRun = false;
      I.padDigAim = ZERO();
      I.armAimExtra = null;
      this.hffL = this.hffR = false;
      if (fired('schemeCycle') && !this.act.machine?.(false)) this.act.cycleScheme?.();
      if (fired('camFp')) this.act.toggleFocusCam?.();
      if (fired('focusDash')) this.act.focusDash?.();
      // （切り替えは最後に：このフレームの値は今のモードで使い切る）
      if (fired('focusToggle')) this.act.toggleFocus?.();
      return;
    }
    this.focusMove = ZERO();
    I.padMove = vec('move');
    I.padJump = on('jump');
    I.padRun = on('run') && !I.padEat;
    I.padDigAim = I.padDig ? vec('digAim') : ZERO();
    // A 方式：修飾 + スティックで手動照準（倒していない間は自動照準）。B 方式：トリガーを押している間、そのハサミを視点の向きへ
    const aim = vec('clawAim');
    I.armAimExtra = style === 0 && Math.hypot(aim.x, aim.y) > 0 ? { x: aim.x * T.aimSens, y: aim.y * T.aimSens * (T.aimInvY ? -1 : 1) } : null;
    this.hffL = style === 1 && (this.clawL || this.lockL);
    this.hffR = style === 1 && (this.clawR || this.lockR);
    if (fired('speciesSkill')) this.act.speciesSkill?.();
    if (fired('speciesSand')) this.act.speciesSand?.();
    if (fired('toolToggle') && !this.act.machine?.(false)) this.act.toggleTool();
    if (fired('camClose')) this.act.toggleClose?.();
    if (fired('camPrev')) this.act.cycleView(-1);
    if (fired('camNext')) this.act.cycleView(1);
    if (fired('clawStyle')) this.act.toggleClawStyle?.();
    if (fired('focusToggle')) this.act.toggleFocus?.();
  }

  /** 詳細の欄の表示 */
  describe(): string {
    if (this.index < 0) return 'コントローラー：つながっていません';
    return `コントローラー：${this.id.slice(0, 40)}${this.standard ? '' : '（標準でない配列）'} 左ハサミ ${this.clawL || this.lockL ? '閉' : '開'} 右ハサミ ${this.clawR || this.lockR ? '閉' : '開'}${this.lockL || this.lockR ? '（ロック）' : ''}`;
  }
}
