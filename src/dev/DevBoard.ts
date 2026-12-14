// 開発用設定ボード（Development Board）の画面。DevParams（値）・PerfMonitor（性能）を、遊びながら変えて比べるための欄。
// ゲームに依存しない（ゲームの状態・ファイルの読み書きは opts で受け取る）。開発者モードのときだけ作る。
//
// - 調整：分類ごとの値（スライダー・数の直接入力・真偽・選択肢）。標準値・いまの値・単位・範囲・説明。1 つずつ / 分類 / 全部を標準へ。
//   組み込みのプリセット（比較用の「変更前」など）・名前付きのプリセット（保存・読み込み・削除）
// - A / B：見出しの「A / B」で 2 つの組をすぐ切り替える（切り替えた直後の違いを比べる）。違う値の一覧
// - 性能：FPS・フレーム時間・CPU の時間・GPU の時間（測れる環境だけ）・描画の解像度・描画の数・物理の数
// - 記録：一定時間の性能の記録（JSON）。端末ごと・設定ごとに比べる
// - 入出力：JSON の書き出し・読み込み・クリップボードへコピー、不具合報告用のデータ、変更の履歴と取り消し
// - 画面：見出しをドラッグで動かす・縮める（小さな札）・隠す（PC：` キー、スマホ：画面の左上を素早く 5 回たたく）。
//   ボードの上の指・マウス・キーはゲームへ届けない

import './devboard.css';
import type { DevParams, ParamDef } from './DevParams';
import { setDevMode } from './DevParams';
import type { PerfMonitor, PerfRecord } from './PerfMonitor';

interface TuneAction {
  label: string;
  isOn: () => boolean;
  toggle: () => void;
}

export interface DevBoardOpts {
  /** 一時的な配置比較では端末のボード位置を引き継がず、小さく始める。 */
  temporary?: boolean;
  /** 不具合報告に入れるゲームの状態 */
  state: () => Record<string, unknown>;
  /** 性能の欄に出す行（描画の解像度・描画の数・物理の数など。名前 → 値） */
  perfInfo: () => Record<string, string | number>;
  /** 選んだ調整分類に表示する参考値 */
  tuneNote?: (category: string) => string;
  tuneActions?: (category: string) => readonly TuneAction[];
  /** 端末・設定の情報（記録・不具合報告） */
  meta: () => Record<string, unknown>;
  /** 最近のエラー（不具合報告） */
  errors: () => string[];
  /** ファイルへ書き出す（成功したら true） */
  save: (text: string, name: string) => Promise<boolean>;
  /** アプリ版のファイルの読み込み（null = ブラウザの <input type=file> を使う） */
  open?: (() => Promise<string | null>) | null;
  /** 短い知らせ */
  toast: (msg: string) => void;
  /** ボードの上にマウスがある（ゲームのマウスの動きを止める） */
  onHover?: (over: boolean) => void;
  /** ゲーム側の欄（キーコンフィグなど）：見出しの名前・初めて開いたときに中身を作る・開いている間の書き直し（0.25 秒ごと） */
  extraTabs?: { id: string; label: string; mount: (el: HTMLElement) => void; show?: () => void; tick?: () => void }[];
}

type Tab = string;

const POS_KEY = 'ppp-dev:board';

export class DevBoard {
  readonly root: HTMLElement;
  private readonly pill: HTMLButtonElement;
  private tab: Tab = 'tune';
  private cat = '';
  private filter = '';
  private state: 'open' | 'min' | 'hidden' = 'open';
  private readonly rows = new Map<string, { el: HTMLElement; range: HTMLInputElement | null; num: HTMLInputElement | null; chk: HTMLInputElement | null; seg: HTMLElement | null; color: HTMLInputElement | null }>();
  private readonly openGroups = new Set<string>();
  private perfT = 0;
  private readonly records: { label: string; r: PerfRecord }[] = [];

  constructor(private readonly P: DevParams, private readonly perf: PerfMonitor, private readonly o: DevBoardOpts) {
    this.root = document.createElement('div');
    this.root.id = 'dev-board';
    this.root.innerHTML = `
      <div class="db-head"><b class="db-grip">DEV</b><span class="db-title">開発用設定</span>
        <button type="button" class="db-ab" title="A / B の組を切り替える">A</button>
        <button type="button" class="db-min" title="縮める">－</button>
        <button type="button" class="db-x" title="隠す（PC：\` キー・スマホ：左上を 5 回たたく）">×</button></div>
      <div class="db-tabs">
        <button type="button" data-t="tune" class="on">調整</button><button type="button" data-t="perf">性能</button><button type="button" data-t="rec">記録</button><button type="button" data-t="hist">履歴</button><button type="button" data-t="io">入出力</button>${(o.extraTabs ?? []).map((t) => `<button type="button" data-t="${t.id}">${t.label}</button>`).join('')}
      </div>
      <div class="db-body">
        <section data-t="tune">
          <div class="db-cats"></div>
          <input type="search" class="db-search" placeholder="名前で探す（全分類）">
          <div class="db-builtins"></div>
          <div class="db-tune-note db-meta" role="status"></div>
          <div class="db-bar db-tune-actions"></div>
          <div class="db-list"></div>
          <div class="db-bar">
            <button type="button" data-a="undo">取り消し</button><button type="button" data-a="redo">やり直し</button>
            <button type="button" data-a="resetCat">この分類を標準へ</button><button type="button" data-a="resetAll">すべて標準へ</button>
          </div>
          <div class="db-bar db-presets">
            <select class="db-psel"></select><button type="button" data-a="pload">読込</button><button type="button" data-a="pdel">削除</button>
            <input type="text" class="db-pname" placeholder="プリセットの名前" maxlength="40"><button type="button" data-a="psave">保存</button>
          </div>
          <div class="db-bar db-abbar"><button type="button" data-a="abA">いまの組を A へ</button><button type="button" data-a="abB">いまの組を B へ</button><span class="db-abdiff"></span></div>
        </section>
        <section data-t="perf"><pre class="db-perf"></pre></section>
        <section data-t="rec">
          <div class="db-bar"><label>長さ <select class="db-rsec"><option>15</option><option selected>30</option><option>60</option><option>120</option></select> 秒</label>
            <input type="text" class="db-rlabel" placeholder="名前（例：省電力）" maxlength="30"><button type="button" data-a="rec">記録を始める</button></div>
          <div class="db-rprog"><i></i></div>
          <table class="db-rtab"></table>
          <div class="db-bar"><button type="button" data-a="rsave">最後の記録を JSON で保存</button><button type="button" data-a="rcopy">コピー</button><button type="button" data-a="rall">全部の記録を保存</button></div>
        </section>
        <section data-t="hist"><ol class="db-hist"></ol></section>
        ${(o.extraTabs ?? []).map((t) => `<section data-t="${t.id}" class="db-extra"></section>`).join('')}
        <section data-t="io">
          <div class="db-bar"><button type="button" data-a="jsave">調整値を JSON で保存</button><button type="button" data-a="jcopy">JSON をコピー</button><button type="button" data-a="jopen">ファイルから読み込む</button></div>
          <textarea class="db-json" rows="5" placeholder="ここに JSON を貼り付けて「貼り付けた JSON を読み込む」"></textarea>
          <div class="db-bar"><button type="button" data-a="jload">貼り付けた JSON を読み込む</button></div>
          <div class="db-bar"><button type="button" data-a="bcopy">不具合報告のデータをコピー</button><button type="button" data-a="bsave">不具合報告を保存</button></div>
          <div class="db-bar"><button type="button" data-a="devoff">開発者モードを終える（再読み込み）</button></div>
          <p class="db-note"></p>
          <input type="file" class="db-file" accept="application/json,.json" hidden>
        </section>
      </div>`;
    document.body.appendChild(this.root);
    this.pill = document.createElement('button');
    this.pill.type = 'button';
    this.pill.id = 'dev-pill';
    this.pill.textContent = 'DEV';
    document.body.appendChild(this.pill);
    this.pill.addEventListener('click', () => this.setState('open'));
    // ボードの上の操作はゲームへ届けない
    for (const el of [this.root, this.pill]) {
      for (const t of ['pointerdown', 'touchstart', 'wheel', 'contextmenu'] as const) el.addEventListener(t, (e) => e.stopPropagation(), { passive: t !== 'contextmenu' && t !== 'wheel' });
      el.addEventListener('keydown', (e) => e.stopPropagation());
      el.addEventListener('keyup', (e) => e.stopPropagation());
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.o.onHover?.(true));
      el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.o.onHover?.(false));
    }
    this.cat = this.P.categories()[0] ?? '';
    this.bind();
    if (!o.temporary) this.restorePos();
    this.renderTune();
    this.renderAB();
    P.onChange((ids) => this.refresh(ids));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) this.setState(this.state === 'hidden' ? 'open' : 'hidden');
    });
    const sv = (() => {
      if (o.temporary) return { state: 'min' };
      try {
        return JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as { state?: string } | null;
      } catch {
        return null;
      }
    })();
    this.setState(sv?.state === 'min' ? 'min' : sv?.state === 'hidden' ? 'hidden' : 'open');
  }

  // ---------------- 画面の状態 ----------------

  openTab(tab: Tab) {
    this.tab = tab;
    this.setState('open');
  }

  setState(s: 'open' | 'min' | 'hidden') {
    this.state = s;
    this.root.classList.toggle('show', s === 'open');
    this.pill.classList.toggle('show', s === 'min');
    this.savePos();
    if (s === 'open') this.renderTab();
    if (s !== 'open') this.o.onHover?.(false);
  }

  /** いまの画面の状態（開いている・小さくしている・隠している） */
  get viewState(): 'open' | 'min' | 'hidden' {
    return this.state;
  }

  get isOpen(): boolean {
    return this.state === 'open';
  }

  /** 毎フレーム（ループの最後）。開いている欄の表示を間引いて書き直す */
  update(dt: number) {
    this.perfT += dt;
    if (this.perfT < 0.25) return;
    this.perfT = 0;
    const s = this.perf.summary(2);
    this.pill.textContent = `DEV ${s.fps.toFixed(0)}fps`;
    if (this.state !== 'open') return;
    if (this.tab === 'tune') this.updateTuneActions();
    if (this.tab === 'perf') this.renderPerf();
    if (this.tab === 'rec') this.renderRecProgress();
    this.o.extraTabs?.find((t) => t.id === this.tab)?.tick?.();
  }

  private bind() {
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    q('.db-min').addEventListener('click', () => this.setState('min'));
    q('.db-x').addEventListener('click', () => {
      this.setState('hidden');
      this.o.toast('開発用設定を隠しました（PC：` キー・スマホ：左上を 5 回たたくと戻る）');
    });
    q('.db-ab').addEventListener('click', () => {
      const s = this.P.switchAB();
      this.renderAB();
      this.o.toast(`${s} の組にしました`);
    });
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.db-tabs button')) b.addEventListener('click', () => {
      this.tab = b.dataset.t as Tab;
      this.renderTab();
    });
    q<HTMLInputElement>('.db-search').addEventListener('input', (e) => {
      this.filter = (e.target as HTMLInputElement).value.trim();
      this.renderTune();
    });
    const act: Record<string, () => void | Promise<void>> = {
      undo: () => void this.P.undo(),
      redo: () => void this.P.redo(),
      resetCat: () => this.P.resetAll(this.cat),
      resetAll: () => this.P.resetAll(),
      psave: () => {
        const n = q<HTMLInputElement>('.db-pname').value;
        if (this.P.savePreset(n)) this.o.toast(`プリセット「${n.trim()}」を保存`);
        this.renderPresets();
      },
      pload: () => {
        const n = q<HTMLSelectElement>('.db-psel').value;
        if (n && this.P.loadPreset(n)) this.o.toast(`プリセット「${n}」を読み込み`);
      },
      pdel: () => {
        const n = q<HTMLSelectElement>('.db-psel').value;
        if (n && this.P.deletePreset(n)) this.o.toast(`プリセット「${n}」を削除`);
        this.renderPresets();
      },
      abA: () => {
        this.P.storeAB('A');
        this.renderAB();
      },
      abB: () => {
        this.P.storeAB('B');
        this.renderAB();
      },
      rec: () => this.startRecord(),
      rsave: () => this.saveRecord(false),
      rcopy: () => {
        const r = this.records[this.records.length - 1];
        if (r) void this.copy(JSON.stringify(r.r));
      },
      rall: () => this.saveRecord(true),
      jsave: async () => {
        if (await this.o.save(JSON.stringify(this.P.exportJson(), null, 1), `dev-params-${stamp()}.json`)) this.o.toast('調整値を保存しました');
      },
      jcopy: () => this.copy(JSON.stringify(this.P.exportJson(), null, 1)),
      jload: () => this.importText(q<HTMLTextAreaElement>('.db-json').value),
      jopen: async () => {
        if (this.o.open) {
          const t = await this.o.open().catch((e) => (this.o.toast(`読めません：${(e as Error).message}`), null));
          if (t) this.importText(t);
        } else q<HTMLInputElement>('.db-file').click();
      },
      bcopy: () => this.copy(JSON.stringify(this.bugReport(), null, 1)),
      bsave: async () => {
        if (await this.o.save(JSON.stringify(this.bugReport(), null, 1), `bug-report-${stamp()}.json`)) this.o.toast('不具合報告を保存しました');
      },
      devoff: () => {
        setDevMode(false);
        const u = new URL(location.href);
        u.searchParams.delete('dev');
        location.replace(u.toString());
      },
    };
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-a]')) b.addEventListener('click', () => void act[b.dataset.a!]?.());
    q<HTMLInputElement>('.db-file').addEventListener('change', async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      if (f.size > 2_000_000) return this.o.toast('ファイルが大きすぎます');
      this.importText(await f.text());
      (e.target as HTMLInputElement).value = '';
    });
    // 見出しをドラッグで動かす
    const head = q('.db-head');
    let drag: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const r = this.root.getBoundingClientRect();
      drag = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: r.left, y: r.top };
      try {
        head.setPointerCapture(e.pointerId);
      } catch {
        /* 捕捉は必須ではない */
      }
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      this.place(drag.x + e.clientX - drag.ox, drag.y + e.clientY - drag.oy);
    });
    const end = () => {
      if (drag) this.savePos();
      drag = null;
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }

  private place(x: number, y: number) {
    const r = this.root.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    x = Math.max(0, Math.min(W - Math.min(r.width, W), x));
    y = Math.max(0, Math.min(H - 40, y));
    this.root.style.left = `${x}px`;
    this.root.style.top = `${y}px`;
    this.root.style.right = 'auto';
  }

  private savePos() {
    if (this.o.temporary) return;
    try {
      const r = this.root.getBoundingClientRect();
      localStorage.setItem(POS_KEY, JSON.stringify({ state: this.state, x: this.root.style.left ? r.left : null, y: this.root.style.top ? r.top : null }));
    } catch {
      /* 覚えなくてよい */
    }
  }

  private restorePos() {
    try {
      const s = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as { x: number | null; y: number | null } | null;
      if (s && typeof s.x === 'number' && typeof s.y === 'number') requestAnimationFrame(() => this.place(s.x!, s.y!));
    } catch {
      /* 既定の位置 */
    }
  }

  // ---------------- 描く ----------------

  private renderTab() {
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.db-tabs button')) b.classList.toggle('on', b.dataset.t === this.tab);
    for (const s of this.root.querySelectorAll<HTMLElement>('.db-body section')) s.classList.toggle('on', s.dataset.t === this.tab);
    if (this.tab === 'perf') this.renderPerf();
    if (this.tab === 'hist') this.renderHist();
    if (this.tab === 'rec') this.renderRecTable();
    const ex = this.o.extraTabs?.find((t) => t.id === this.tab);
    if (ex) {
      const el = this.root.querySelector<HTMLElement>(`.db-body section[data-t="${ex.id}"]`)!;
      if (!el.dataset.mounted) {
        el.dataset.mounted = '1';
        ex.mount(el);
      }
      ex.show?.();
    }
    if (this.tab === 'io') {
      const w = this.P.warnings;
      this.root.querySelector('.db-note')!.textContent = `調整値は localStorage（ppp-dev:${this.P.app}）に覚える。進捗の保存とは別。標準と違う値：${Object.keys(this.P.overrides()).length} 個。${w.length ? `注意：${w.slice(-3).join(' / ')}` : ''}`;
    }
  }

  refreshTuneNote() {
    const note = this.root.querySelector('.db-tune-note')!;
    const value = this.filter ? '' : this.o.tuneNote?.(this.cat) ?? '';
    if (note.textContent !== value) note.textContent = value;
  }

  private tuneActions: { button: HTMLButtonElement; action: TuneAction }[] = [];

  private updateTuneActions() {
    for (const { button, action } of this.tuneActions) {
      const on = action.isOn();
      if (button.getAttribute('aria-pressed') === String(on)) continue;
      button.setAttribute('aria-pressed',String(on));
      button.classList.toggle('on',on);
      button.textContent = action.label + (on ? '：点灯中' : '：消灯中');
    }
  }

  private renderTune() {
    const cats = this.P.categories();
    if (!cats.includes(this.cat)) this.cat = cats[0] ?? '';
    this.refreshTuneNote();
    const controls = this.root.querySelector('.db-tune-actions')!;
    controls.replaceChildren();
    this.tuneActions = [];
    for (const action of this.filter ? [] : this.o.tuneActions?.(this.cat) ?? []) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label',action.label);
      button.addEventListener('click', () => {
        action.toggle();
        this.updateTuneActions();
      });
      this.tuneActions.push({ button, action });
      controls.appendChild(button);
    }
    this.updateTuneActions();
    const cw = this.root.querySelector('.db-cats')!;
    cw.innerHTML = '';
    for (const c of cats) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c;
      b.classList.toggle('on', c === this.cat && !this.filter);
      const changed = [...this.P.defs.values()].some((d) => d.cat === c && Math.abs(d.get() - d.def) > 1e-9);
      b.classList.toggle('changed', changed);
      b.addEventListener('click', () => {
        this.cat = c;
        this.filter = '';
        (this.root.querySelector('.db-search') as HTMLInputElement).value = '';
        this.renderTune();
        this.tuneActions[0]?.button.scrollIntoView({ block: 'nearest' });
      });
      cw.appendChild(b);
    }
    // 組み込みのプリセット（この分類）
    const bw = this.root.querySelector('.db-builtins')!;
    bw.innerHTML = '';
    for (const p of this.P.builtins.values()) {
      if (this.filter || p.cat !== this.cat) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.label;
      b.title = p.desc;
      b.addEventListener('click', () => {
        this.P.applyBuiltin(p.name);
        this.o.toast(`${p.label}：${p.desc}`);
      });
      bw.appendChild(b);
    }
    const list = this.root.querySelector('.db-list')!;
    list.innerHTML = '';
    this.rows.clear();
    const f = this.filter.toLowerCase();
    const groups = new Map<string, HTMLDetailsElement>();
    for (const d of this.P.defs.values()) {
      if (d.hidden) continue;
      if (f ? ![d.label, d.id, d.desc, d.cat, d.group ?? ''].some((s) => s.toLowerCase().includes(f)) : d.cat !== this.cat) continue;
      if (!d.group) {
        list.appendChild(this.row(d));
        continue;
      }
      const key = JSON.stringify([d.cat, d.group]);
      let group = groups.get(key);
      if (!group) {
        group = document.createElement('details');
        group.className = 'db-group';
        const summary = document.createElement('summary');
        summary.textContent = d.group;
        group.appendChild(summary);
        group.open = !!f || this.openGroups.has(key);
        group.addEventListener('toggle', () => {
          if (f) return;
          if (group!.open) this.openGroups.add(key);
          else this.openGroups.delete(key);
        });
        groups.set(key, group);
        list.appendChild(group);
      }
      group.appendChild(this.row(d));
    }
    this.renderPresets();
  }

  private row(d: ParamDef): HTMLElement {
    const el = document.createElement('div');
    el.className = 'db-row';
    el.dataset.id = d.id;
    const fmt = (v: number) => fmtNum(v, d.step);
    const isColor = d.kind === 'color';
    const range = d.options ? `${d.options.map((o) => o[1]).join(' / ')}` : d.kind === 'bool' ? '入 / 切' : `${fmt(d.min)}〜${fmt(d.max)}`;
    const defTxt = d.options ? d.options.find((o) => o[0] === d.def)?.[1] ?? fmt(d.def) : d.kind === 'bool' ? (d.def ? '入' : '切') : isColor ? colorHex(d.def) : fmt(d.def);
    el.innerHTML = `<div class="db-top"><span class="db-label">${esc(d.label)}</span><span class="db-ctl"></span><button type="button" class="db-reset" title="標準へ">↺</button></div>
      <div class="db-in"></div>
      <div class="db-meta">標準 ${esc(defTxt)}${d.unit ? ` ${esc(d.unit)}` : ''}${isColor ? '' : ` ・ 範囲 ${esc(range)}${d.unit && !d.options ? ` ${esc(d.unit)}` : ''}`}${filterCat(this.filter, d)}${d.desc ? `<br>${esc(d.desc)}` : ''}</div>`;
    const ctl = el.querySelector('.db-ctl')!, inw = el.querySelector('.db-in')!;
    let rangeEl: HTMLInputElement | null = null, num: HTMLInputElement | null = null, chk: HTMLInputElement | null = null, seg: HTMLElement | null = null;
    let color: HTMLInputElement | null = null;
    // 操作中は即座に反映し、確定時に履歴と保存を 1 回だけ更新する。
    const preview = (input: HTMLInputElement, read: () => number | string) => {
      let from: number | null = null;
      input.addEventListener('input', () => {
        const v = this.P.validate(d, read());
        if (v === null) return;
        from ??= d.get();
        d.write(v);
        d.apply?.(v);
        if (num) num.value = fmt(v);
        el.classList.toggle('changed', Math.abs(v - d.def) > 1e-9);
      });
      input.addEventListener('change', () => {
        const v = this.P.validate(d, read());
        if (from !== null) d.write(from);
        from = null;
        if (v !== null) this.P.set(d.id, v);
      });
    };
    if (d.kind === 'bool') {
      chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.addEventListener('change', () => this.P.set(d.id, chk!.checked ? 1 : 0));
      ctl.appendChild(chk);
    } else if (d.options) {
      seg = document.createElement('div');
      seg.className = 'db-seg';
      for (const [v, name] of d.options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.dataset.v = String(v);
        b.addEventListener('click', () => this.P.set(d.id, v));
        seg.appendChild(b);
      }
      inw.appendChild(seg);
    } else if (isColor) {
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.setAttribute('aria-label', d.label);
      preview(picker, () => Number.parseInt(picker.value.slice(1), 16));
      ctl.appendChild(picker);
      color = picker;
    } else {
      num = document.createElement('input');
      num.type = 'number';
      num.step = String(d.step);
      num.min = String(d.min);
      num.max = String(d.max);
      num.inputMode = 'decimal';
      const commit = () => {
        const v = this.P.set(d.id, num!.value);
        if (v === null) {
          num!.classList.add('bad');
          setTimeout(() => num!.classList.remove('bad'), 700);
        }
        this.sync(d.id);
      };
      num.addEventListener('change', commit);
      num.addEventListener('keydown', (e) => e.key === 'Enter' && commit());
      ctl.appendChild(num);
      if (d.unit) {
        const u = document.createElement('small');
        u.textContent = d.unit;
        ctl.appendChild(u);
      }
      rangeEl = document.createElement('input');
      rangeEl.type = 'range';
      rangeEl.min = String(d.min);
      rangeEl.max = String(d.max);
      rangeEl.step = String(d.step);
      const slider = rangeEl;
      slider.setAttribute('aria-label', d.label);
      preview(slider, () => slider.value);
      inw.appendChild(rangeEl);
    }
    el.querySelector('.db-reset')!.addEventListener('click', () => this.P.reset(d.id));
    this.rows.set(d.id, { el, range: rangeEl, num, chk, seg, color });
    this.sync(d.id);
    return el;
  }

  private sync(id: string) {
    const r = this.rows.get(id), d = this.P.defs.get(id);
    if (!r || !d) return;
    const v = d.get();
    if (r.range && document.activeElement !== r.range) r.range.value = String(v);
    if (r.num && document.activeElement !== r.num) r.num.value = fmtNum(v, d.step);
    if (r.chk) r.chk.checked = v >= 0.5;
    if (r.color) r.color.value = colorHex(v);
    if (r.seg) for (const b of r.seg.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', Number(b.dataset.v) === v);
    r.el.classList.toggle('changed', Math.abs(v - d.def) > 1e-9);
  }

  private refresh(ids: readonly string[]) {
    for (const id of ids) this.sync(id);
    // 分類の「変えた」印
    if (this.state === 'open' && this.tab === 'tune') {
      for (const b of this.root.querySelectorAll<HTMLButtonElement>('.db-cats button')) {
        const c = b.textContent;
        b.classList.toggle('changed', [...this.P.defs.values()].some((d) => d.cat === c && Math.abs(d.get() - d.def) > 1e-9));
      }
    }
    if (this.tab === 'hist' && this.state === 'open') this.renderHist();
    this.renderAB();
  }

  private renderPresets() {
    const sel = this.root.querySelector<HTMLSelectElement>('.db-psel')!;
    const names = this.P.presetNames();
    sel.innerHTML = names.length ? names.map((n) => `<option>${esc(n)}</option>`).join('') : '<option value="">（保存したプリセットなし）</option>';
  }

  private renderAB() {
    const b = this.root.querySelector<HTMLButtonElement>('.db-ab')!;
    b.textContent = this.P.abActive;
    b.classList.toggle('b', this.P.abActive === 'B');
    const diff = this.P.diffAB();
    const el = this.root.querySelector('.db-abdiff');
    if (el) el.textContent = diff.length ? `A と B の違い ${diff.length} 個：${diff.slice(0, 4).map((x) => `${this.P.defs.get(x.id)?.label ?? x.id} ${fmtNum(x.A, 0.001)} / ${fmtNum(x.B, 0.001)}`).join('・')}${diff.length > 4 ? '…' : ''}` : 'A と B は同じ';
  }

  private renderPerf() {
    const s = this.perf.summary(2);
    const info = this.o.perfInfo();
    const lines = [
      `FPS            ${s.fps.toFixed(1)}`,
      `フレーム時間    平均 ${s.frameAvg.toFixed(1)} ms ・ 95% ${s.frameP95.toFixed(1)} ・ 最大 ${s.frameMax.toFixed(1)}`,
      `CPU の処理      平均 ${s.cpuAvg.toFixed(2)} ms ・ 95% ${s.cpuP95.toFixed(2)}`,
      `GPU の処理      ${s.gpuAvg !== null ? `${s.gpuAvg.toFixed(2)} ms` : s.gpuSupported ? '（結果待ち）' : 'この環境では取得できません'}`,
      ...Object.entries(info).map(([k, v]) => `${k.padEnd(12, '　')}${v}`),
      '',
      '（端末の温度・GPU の使用率はブラウザから取得できないため表示しません）',
    ];
    this.root.querySelector('.db-perf')!.textContent = lines.join('\n');
  }

  private renderHist() {
    const ol = this.root.querySelector('.db-hist')!;
    const h = [...this.P.history].reverse().slice(0, 60);
    ol.innerHTML = h.length ? h.map((e) => `<li><b>${esc(e.label)}</b> <small>${new Date(e.t).toLocaleTimeString()}</small><br>${e.changes.slice(0, 6).map((c) => `${esc(this.P.defs.get(c.id)?.label ?? c.id)} ${fmtNum(c.from, 0.0001)} → ${fmtNum(c.to, 0.0001)}`).join('・')}${e.changes.length > 6 ? ` ほか ${e.changes.length - 6} 個` : ''}</li>`).join('') : '<li>まだ変えていません</li>';
  }

  // ---------------- 記録 ----------------

  private startRecord() {
    const sec = Number(this.root.querySelector<HTMLSelectElement>('.db-rsec')!.value) || 30;
    const label = this.root.querySelector<HTMLInputElement>('.db-rlabel')!.value.trim() || `記録 ${this.records.length + 1}`;
    if (this.perf.recording) this.perf.cancel();
    this.o.toast(`性能の記録を始めました（${sec} 秒）`);
    void this.perf.record(sec, { label, ...this.o.meta(), params: this.P.overrides() }).then((r) => {
      this.records.push({ label, r });
      this.o.toast(`記録「${label}」：平均 ${r.summary.fps.toFixed(1)} FPS・CPU ${r.summary.cpuAvg.toFixed(2)} ms`);
      this.renderRecTable();
    });
  }

  private renderRecProgress() {
    const R = this.perf.recording;
    const bar = this.root.querySelector<HTMLElement>('.db-rprog i')!;
    bar.style.width = R ? `${Math.min(100, (R.elapsed / R.seconds) * 100).toFixed(1)}%` : '0%';
  }

  private renderRecTable() {
    const t = this.root.querySelector('.db-rtab')!;
    t.innerHTML = `<tr><th>名前</th><th>FPS</th><th>フレーム平均 / 95% ms</th><th>CPU ms</th><th>GPU ms</th></tr>${this.records.map(({ label, r }) => `<tr><td>${esc(label)}</td><td>${r.summary.fps.toFixed(1)}</td><td>${r.summary.frameAvg.toFixed(1)} / ${r.summary.frameP95.toFixed(1)}</td><td>${r.summary.cpuAvg.toFixed(2)}</td><td>${r.summary.gpuAvg === null ? '—' : r.summary.gpuAvg.toFixed(2)}</td></tr>`).join('')}`;
  }

  private async saveRecord(all: boolean) {
    const data = all ? this.records.map((x) => x.r) : this.records[this.records.length - 1]?.r;
    if (!data || (Array.isArray(data) && !data.length)) return this.o.toast('まだ記録がありません');
    if (await this.o.save(JSON.stringify(data), `perf-record-${stamp()}.json`)) this.o.toast('記録を保存しました');
  }

  /** 自動検証・外から：記録の結果 */
  get recordList(): { label: string; r: PerfRecord }[] {
    return this.records;
  }

  // ---------------- 入出力 ----------------

  private importText(text: string) {
    try {
      const r = this.P.importJson(text);
      this.o.toast(`読み込みました：${r.applied} 個を変更${r.skipped.length ? `・使えない ${r.skipped.length} 個を飛ばした` : ''}`);
      this.renderTune();
    } catch (e) {
      this.o.toast(`読み込めません：${(e as Error).message}`);
    }
  }

  /** 不具合報告のデータ：調整値・ゲームの状態・性能・端末・最近のエラー */
  bugReport(): Record<string, unknown> {
    return {
      format: 'ppp-bug-report',
      version: 1,
      at: new Date().toISOString(),
      url: location.href,
      params: this.P.exportJson(),
      ab: this.P.abActive,
      perf: { summary: this.perf.summary(5), info: this.o.perfInfo() },
      meta: this.o.meta(),
      state: this.o.state(),
      errors: this.o.errors(),
      history: this.P.history.slice(-20),
    };
  }

  private async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.o.toast('クリップボードへコピーしました');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand?.('copy');
      ta.remove();
      this.o.toast(ok ? 'クリップボードへコピーしました' : 'コピーできませんでした（入出力の欄の貼り付け先を使ってください）');
      if (!ok) this.root.querySelector<HTMLTextAreaElement>('.db-json')!.value = text;
    }
  }
}

/**
 * 隠した開発用設定を出す・開発者モードへ入る画面の操作：画面の左上（48 × 48 px）を 2 秒以内に 5 回たたく
 * （アプリ版は URL の ?dev を使えないので）。onTrigger を呼ぶ
 */
export function secretGesture(onTrigger: () => void) {
  let n = 0, t0 = 0;
  window.addEventListener('pointerdown', (e) => {
    if (e.clientX > 48 || e.clientY > 48 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0)) return;
    const now = performance.now();
    if (now - t0 > 2000) n = 0;
    if (n === 0) t0 = now;
    if (++n >= 5) {
      n = 0;
      onTrigger();
    }
  }, true);
}

function colorHex(v: number): string {
  return `#${v.toString(16).padStart(6, '0')}`;
}

function fmtNum(v: number, step: number): string {
  if (!Number.isFinite(v)) return String(v);
  const dec = Math.max(0, Math.min(5, -Math.floor(Math.log10(step || 1) + 1e-9)));
  return v.toFixed(dec).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function filterCat(filter: string, d: ParamDef): string {
  return filter ? ` ・ ${esc(d.cat)}` : '';
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
