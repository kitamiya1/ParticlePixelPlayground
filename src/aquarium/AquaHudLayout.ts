import { savePreference } from './AquaPlatform';

// スマホの操作ボタン・スティックの配置の編集（2026-11-29）。通常のモード（#touch-ui）と集中モード（#focus-touch）の両方。
//
// - 部品ごとの「ずらし（px）・大きさ（倍率）・濃さ（0..1）」を、縦画面 / 横画面 × 通常 / 集中 の 4 組で覚える（localStorage
//   `ppp-aquarium:hud-layout`。進捗の保存・表示の設定とは別）。元の位置は CSS のまま（ずらしは CSS の translate / scale を使う。
//   transform と重ねられ、指の当たる範囲も見た目と一緒に動く）。
// - 編集中は画面全体を覆う欄が指を受ける（ゲームの操作・ボタンには届かない）。部品の枠をドラッグで動かし、たたいて選ぶと大きさ・濃さを変えられる。
//   画面の外・安全領域（ノッチ・ホームインジケーター）にはみ出さないよう、離したときに押し戻す。
// - 初期の配置へ戻す（この画面の組 / すべて）・名前付きのプリセット（保存・読み込み・削除）・JSON の書き出し（コピー）と読み込み（貼り付け）。

const KEY = 'ppp-aquarium:hud-layout';

type Orient = 'port' | 'land';
type Mode = 'normal' | 'focus';
interface Tweak {
  dx: number;
  dy: number;
  s: number;
  a: number;
}
type Set4 = Record<Orient, Record<Mode, Record<string, Tweak>>>;
interface Stored {
  v: 1;
  cur: Set4;
  presets: Record<string, Set4>;
}

/** 編集できる部品（名前と要素の選び方） */
const PARTS: Record<Mode, [string, string][]> = {
  normal: [
    ['stick', '#touch-ui .stick'], ['run', '#touch-ui .run'], ['jump', '#touch-ui .jump'], ['dig', '#touch-ui .dig'], ['meal', '#touch-ui .meal'], ['tool', '#touch-ui .tool'],
    ['cam', '#touch-ui .cam'], ['grab', '#touch-ui .grab:not(.grabL)'], ['grabL', '#touch-ui .grabL'],
  ],
  focus: [
    ['stickL', '#focus-touch .fstick.L'], ['stickR', '#focus-touch .fstick.R'], ['closeL', '#focus-touch .fclose.L'], ['closeR', '#focus-touch .fclose.R'],
    ['liftL', '#focus-touch .flift.L'], ['liftR', '#focus-touch .flift.R'], ['exit', '#focus-touch .fexit'], ['scheme', '#focus-touch .fscheme'], ['cam', '#focus-touch .fcam'],
  ],
};
const PART_LABEL: Record<string, string> = {
  stick: 'スティック', run: 'ダッシュ', jump: 'ジャンプ', dig: '掘る', meal: '食べる', tool: '掘る↔盛る', cam: '視点', grab: '挟む（右）', grabL: '挟む（左）',
  stickL: '左スティック', stickR: '右スティック', closeL: '左を閉じる', closeR: '右を閉じる', liftL: '左の高さ', liftR: '右の高さ', exit: '通常へ', scheme: '動かし方',
};

const empty = (): Set4 => ({ port: { normal: {}, focus: {} }, land: { normal: {}, focus: {} } });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 読み込んだ値を確かめる（数でない・範囲の外は直す。知らない部品は捨てる） */
function cleanSet(o: unknown): Set4 {
  const out = empty();
  if (!o || typeof o !== 'object') return out;
  for (const or of ['port', 'land'] as const) {
    for (const m of ['normal', 'focus'] as const) {
      const src = (o as Record<string, Record<string, Record<string, Partial<Tweak>>>>)[or]?.[m];
      if (!src || typeof src !== 'object') continue;
      for (const [id] of PARTS[m]) {
        const t = src[id];
        if (!t || typeof t !== 'object') continue;
        const n = (v: unknown, d: number, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
        out[or][m][id] = { dx: n(t.dx, 0, -2000, 2000), dy: n(t.dy, 0, -2000, 2000), s: n(t.s, 1, 0.5, 1.8), a: n(t.a, 1, 0.15, 1) };
      }
    }
  }
  return out;
}

export class HudLayout {
  private st: Stored;
  readonly root: HTMLElement;
  private editing: Mode | null = null;
  private sel: string | null = null;
  private readonly boxes = new Map<string, HTMLElement>();
  /** 編集を始める前の、集中モードの操作の表示（編集のために一時的に出す） */
  private hadFocusShow = false;
  onToast: (msg: string) => void = () => {};

  constructor() {
    this.st = this.read();
    this.root = document.createElement('div');
    this.root.id = 'hud-edit';
    this.root.innerHTML = `
      <div class="he-bar">
        <button type="button" data-m="normal">通常</button><button type="button" data-m="focus">集中</button>
        <button type="button" data-a="reset">この画面を初期へ</button>
        <select class="he-psel"></select><button type="button" data-a="pload">読込</button><button type="button" data-a="pdel">削除</button><button type="button" data-a="psave">保存</button>
        <button type="button" data-a="copy">JSON をコピー</button><button type="button" data-a="paste">JSON を読込</button>
        <button type="button" data-a="done">終わる</button>
      </div>
      <div class="he-sel"><b class="he-name"></b><label>大きさ <input type="range" min="50" max="180" step="5" data-k="s"></label><label>濃さ <input type="range" min="15" max="100" step="5" data-k="a"></label><button type="button" data-a="one">元へ</button></div>`;
    document.body.appendChild(this.root);
    for (const t of ['pointerdown', 'touchstart', 'contextmenu'] as const) this.root.addEventListener(t, (e) => e.stopPropagation());
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-m]')) b.addEventListener('click', () => this.edit(b.dataset.m as Mode));
    const act: Record<string, () => void> = {
      reset: () => {
        this.set4()[this.orient][this.editing!] = {};
        this.save();
        this.apply();
        this.renderBoxes();
      },
      done: () => this.stop(),
      psave: () => {
        const n = (window.prompt?.('プリセットの名前', `配置 ${Object.keys(this.st.presets).length + 1}`) ?? '').trim().slice(0, 30);
        if (!n) return;
        this.st.presets[n] = JSON.parse(JSON.stringify(this.st.cur));
        this.save();
        this.renderPresets();
        this.onToast(`配置「${n}」を保存しました`);
      },
      pload: () => {
        const n = this.root.querySelector<HTMLSelectElement>('.he-psel')!.value;
        if (!this.st.presets[n]) return;
        this.st.cur = cleanSet(this.st.presets[n]);
        this.save();
        this.apply();
        this.renderBoxes();
        this.onToast(`配置「${n}」を読み込みました`);
      },
      pdel: () => {
        const n = this.root.querySelector<HTMLSelectElement>('.he-psel')!.value;
        if (!this.st.presets[n]) return;
        delete this.st.presets[n];
        this.save();
        this.renderPresets();
      },
      copy: () => void this.copy(this.exportJson()),
      paste: () => {
        const t = window.prompt?.('配置の JSON を貼り付けてください', '');
        if (!t) return;
        try {
          this.importJson(t);
          this.renderBoxes();
          this.onToast('配置を読み込みました');
        } catch (e) {
          this.onToast(`読み込めません：${(e as Error).message}`);
        }
      },
      one: () => {
        if (!this.sel || !this.editing) return;
        delete this.set4()[this.orient][this.editing][this.sel];
        this.save();
        this.apply();
        this.renderBoxes();
        this.select(this.sel);
      },
    };
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-a]')) b.addEventListener('click', () => act[b.dataset.a!]?.());
    for (const r of this.root.querySelectorAll<HTMLInputElement>('.he-sel input')) r.addEventListener('input', () => {
      if (!this.sel || !this.editing) return;
      const t = this.tweak(this.editing, this.sel, true);
      if (r.dataset.k === 's') t.s = Number(r.value) / 100;
      else t.a = Number(r.value) / 100;
      this.apply();
      this.keepInside(this.editing, this.sel);
      this.save();
      this.renderBoxes();
    });
    window.addEventListener('resize', () => {
      this.apply();
      if (this.editing) requestAnimationFrame(() => this.renderBoxes());
    });
    this.renderPresets();
  }

  get orient(): Orient {
    return window.innerWidth > window.innerHeight ? 'land' : 'port';
  }

  get isEditing(): boolean {
    return this.editing !== null;
  }

  private set4(): Set4 {
    return this.st.cur;
  }

  private tweak(m: Mode, id: string, make = false): Tweak {
    const T = this.st.cur[this.orient][m];
    if (!T[id] && make) T[id] = { dx: 0, dy: 0, s: 1, a: 1 };
    return T[id] ?? { dx: 0, dy: 0, s: 1, a: 1 };
  }

  /** いまの画面の向きの組を、両方のモードの部品へ当てる */
  apply() {
    for (const m of ['normal', 'focus'] as const) {
      for (const [id, q] of PARTS[m]) {
        const el = document.querySelector<HTMLElement>(q);
        if (!el) continue;
        const t = this.st.cur[this.orient][m][id];
        el.style.translate = t && (t.dx || t.dy) ? `${t.dx.toFixed(1)}px ${t.dy.toFixed(1)}px` : '';
        el.style.scale = t && t.s !== 1 ? String(t.s) : '';
        el.style.opacity = t && t.a !== 1 ? String(t.a) : '';
      }
    }
  }

  /** 編集を始める（m = 編集するモードの部品） */
  edit(m: Mode) {
    if (this.editing === null) this.hadFocusShow = !!document.querySelector('#focus-touch.show');
    this.editing = m;
    document.body.classList.add('hud-editing');
    document.querySelector('#focus-touch')?.classList.toggle('show', m === 'focus');
    document.body.classList.toggle('hud-edit-focus', m === 'focus');
    const tu = document.querySelector<HTMLElement>('#touch-ui');
    if (tu) tu.style.visibility = m === 'focus' ? 'hidden' : '';
    this.root.classList.add('show');
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-m]')) b.classList.toggle('on', b.dataset.m === m);
    this.sel = null;
    this.root.querySelector('.he-sel')!.classList.remove('on');
    requestAnimationFrame(() => this.renderBoxes());
  }

  stop() {
    this.editing = null;
    this.root.classList.remove('show');
    document.body.classList.remove('hud-editing', 'hud-edit-focus');
    document.querySelector('#focus-touch')?.classList.toggle('show', this.hadFocusShow);
    const tu = document.querySelector<HTMLElement>('#touch-ui');
    if (tu) tu.style.visibility = '';
    for (const b of this.boxes.values()) b.remove();
    this.boxes.clear();
    this.onToast('操作ボタンの配置を保存しました');
  }

  /** 部品の枠（ドラッグで動かす・たたいて選ぶ） */
  private renderBoxes() {
    for (const b of this.boxes.values()) b.remove();
    this.boxes.clear();
    const m = this.editing;
    if (!m) return;
    for (const [id, q] of PARTS[m]) {
      const el = document.querySelector<HTMLElement>(q);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const box = document.createElement('div');
      box.className = `he-box${id === this.sel ? ' sel' : ''}`;
      box.dataset.id = id;
      box.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
      box.innerHTML = `<span>${PART_LABEL[id] ?? id}</span>`;
      this.root.appendChild(box);
      this.boxes.set(id, box);
      let drag: { pid: number; x: number; y: number; dx: number; dy: number; moved: boolean } | null = null;
      box.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const t = this.tweak(m, id);
        drag = { pid: e.pointerId, x: e.clientX, y: e.clientY, dx: t.dx, dy: t.dy, moved: false };
        try {
          box.setPointerCapture(e.pointerId);
        } catch {
          /* 捕捉は必須ではない */
        }
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.pid) return;
        const ddx = e.clientX - drag.x, ddy = e.clientY - drag.y;
        if (Math.hypot(ddx, ddy) > 4) drag.moved = true;
        if (!drag.moved) return;
        const t = this.tweak(m, id, true);
        t.dx = drag.dx + ddx;
        t.dy = drag.dy + ddy;
        this.apply();
        const r2 = el.getBoundingClientRect();
        box.style.left = `${r2.left}px`;
        box.style.top = `${r2.top}px`;
      });
      const end = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.pid) return;
        const moved = drag.moved;
        drag = null;
        if (moved) {
          this.keepInside(m, id);
          this.save();
          this.renderBoxes();
        }
        this.select(id);
      };
      box.addEventListener('pointerup', end);
      box.addEventListener('pointercancel', end);
    }
  }

  private select(id: string) {
    this.sel = id;
    for (const [k, b] of this.boxes) b.classList.toggle('sel', k === id);
    const p = this.root.querySelector('.he-sel')!;
    p.classList.add('on');
    p.querySelector('.he-name')!.textContent = PART_LABEL[id] ?? id;
    const t = this.tweak(this.editing!, id);
    p.querySelector<HTMLInputElement>('[data-k="s"]')!.value = String(Math.round(t.s * 100));
    p.querySelector<HTMLInputElement>('[data-k="a"]')!.value = String(Math.round(t.a * 100));
  }

  /** 部品が画面の外・安全領域にはみ出さないよう押し戻す */
  private keepInside(m: Mode, id: string) {
    const q = PARTS[m].find((p) => p[0] === id)?.[1];
    const el = q ? document.querySelector<HTMLElement>(q) : null;
    if (!el) return;
    const t = this.tweak(m, id, true);
    const r = el.getBoundingClientRect(), S = safeInsets();
    const x0 = S[3], y0 = S[0], x1 = window.innerWidth - S[1], y1 = window.innerHeight - S[2];
    let mx = 0, my = 0;
    if (r.left < x0) mx = x0 - r.left;
    else if (r.right > x1) mx = x1 - r.right;
    if (r.top < y0) my = y0 - r.top;
    else if (r.bottom > y1) my = y1 - r.bottom;
    if (mx || my) {
      t.dx += mx;
      t.dy += my;
      this.apply();
    }
  }

  exportJson(): string {
    return JSON.stringify({ format: 'ppp-hud-layout', version: 1, layout: this.st.cur }, null, 1);
  }

  importJson(text: string) {
    let o: unknown;
    try {
      o = JSON.parse(text);
    } catch {
      throw new Error('JSON として読めません');
    }
    const r = o as { format?: string; layout?: unknown };
    if (r?.format !== 'ppp-hud-layout') throw new Error('配置の JSON ではありません');
    this.st.cur = cleanSet(r.layout);
    this.save();
    this.apply();
  }

  /** 自動検証：いまの組 */
  snapshot(): Set4 {
    return JSON.parse(JSON.stringify(this.st.cur));
  }

  /** 自動検証：部品をずらす（実際のドラッグと同じ押し戻し） */
  setTweak(m: Mode, id: string, t: Partial<Tweak>) {
    Object.assign(this.tweak(m, id, true), t);
    this.apply();
    this.keepInside(m, id);
    this.save();
  }

  private renderPresets() {
    const sel = this.root.querySelector<HTMLSelectElement>('.he-psel')!;
    const n = Object.keys(this.st.presets).sort();
    sel.innerHTML = n.length ? n.map((x) => `<option>${x.replace(/[<>&"]/g, '')}</option>`).join('') : '<option value="">（プリセットなし）</option>';
  }

  private async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.onToast('配置の JSON をコピーしました');
    } catch {
      window.prompt?.('コピーしてください', text);
    }
  }

  private save() {
    try {
      savePreference(KEY, JSON.stringify(this.st));
    } catch {
      /* 覚えられない環境では、このページの間だけ */
    }
  }

  private read(): Stored {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (o && o.v === 1) {
        const presets: Record<string, Set4> = {};
        if (o.presets && typeof o.presets === 'object') for (const [k, v] of Object.entries(o.presets)) presets[k.slice(0, 30)] = cleanSet(v);
        return { v: 1, cur: cleanSet(o.cur), presets };
      }
    } catch {
      /* 読めなければ初期 */
    }
    return { v: 1, cur: empty(), presets: {} };
  }
}

/** 安全領域（上・右・下・左 px） */
function safeInsets(): [number, number, number, number] {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const v = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((x) => parseFloat(x) || 0) as [number, number, number, number];
  probe.remove();
  return v;
}
