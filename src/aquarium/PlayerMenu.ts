import type { AquaAudio } from './AquaAudio';
import './player-menu.css';

import { hub } from './hub/access';

// タイトルと休憩を同じ操作で巡る。dialog の外はゲーム画面ごと inert にする。
export function element<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls = '', text = '') {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  parent.append(el);
  return el;
}

const icons = {
  play: 'M7 4L20 12 7 20Z',
  add: 'M12 4V20M4 12H20',
  people: 'M3 20Q3 14 9 14T15 20M9 4a3.5 3.5 0 1 0 .01 0M16 6a3 3 0 0 1 0 6M17 15q4 0 4 5',
  save: 'M3 7H11L13 10H21V20H3ZM3 7V4H11L14 7H20',
  options: 'M3 7H8M14 7H21M3 17H11M17 17H21M11 4a3 3 0 1 0 .01 0M14 14a3 3 0 1 0 .01 0',
  eye: 'M2 12Q12 -2 22 12Q12 26 2 12ZM12 9a3 3 0 1 0 .01 0',
  back: 'M14 5L7 12 14 19',
  sound: 'M3 10H7L12 5V19L7 14H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
  mute: 'M3 10H7L12 5V19L7 14H3ZM16 10L21 15M21 10L16 15',
  book: 'M12 6Q8 3 2 5V19Q8 17 12 20Q16 17 22 19V5Q16 3 12 6V20',
  sun: 'M12 7a5 5 0 1 0 .01 0M12 2V4M12 20V22M2 12H4M20 12H22M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1',
};
export function symbol(id: keyof typeof icons) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[id] + '"/></svg>';
}

type Run = () => unknown;
export class PlayerMenu {
  readonly root = element(document.body, 'dialog', 'sea-menu');
  content: HTMLElement = this.root;
  private back: Run = () => {};
  private previous = new Set<string>();
  private held = false;
  get blockPad() { return this.held || this.root.open; }
  private busy = false;
  private action?: (code: string) => void;
  pad = false;
  constructor(readonly audio: AquaAudio) {
    this.root.addEventListener('cancel', e => { e.preventDefault(); this.goBack(); });
    this.root.addEventListener('wheel', e => e.stopPropagation());
    this.root.addEventListener('click', e => {
      if ((e.target as Element).closest('button')) this.audio.cue('select', .16);
    }, true);
    window.addEventListener('keydown', e => {
      if (!this.root.open || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopImmediatePropagation();
      if (e.code === 'Tab' && !this.action) return;
      if (this.busy) { e.preventDefault(); return; }
      if (this.action) {
        e.preventDefault();
        if (!e.repeat) this.action(e.code);
      } else if (['ArrowUp','ArrowDown','ArrowRight','ArrowLeft','Escape','Enter','Space'].includes(e.code)) {
        e.preventDefault();
        if (!e.repeat || e.code.startsWith('Arrow')) this.key(e.code);
      }
    }, true);
    window.addEventListener('keyup', e => { if (this.root.open) e.stopImmediatePropagation(); }, true);
    this.root.addEventListener('pointerdown', () => { this.pad = false; });
  }
  capture(fn: (code: string) => void) { this.action = fn; }
  private goBack() { if (!this.busy) this.back(); }
  private key(code: string) {
    if (this.busy) return;
    if (code === 'Escape') return this.goBack();
    const body = this.root.querySelector<HTMLElement>('.sea-body');
    if (body && (code === 'ArrowDown' || code === 'ArrowUp') && body.querySelector('.sea-guide')) {
      const delta = code === 'ArrowDown' ? 1 : -1;
      const before = body.scrollTop;
      body.scrollBy(0,delta * Math.max(64, body.clientHeight*.58));
      if (body.scrollTop !== before) return;
    }
    const items = [...this.root.querySelectorAll<HTMLElement>('button:enabled, a[href], input[type=range]')].filter(x => x.offsetWidth);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const current = items[i];
    if (code === 'Space' || code === 'Enter') return (current || items[0])?.click();
    const dir = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1;
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      if (current instanceof HTMLInputElement) {
        current.stepUp(dir);
        current.dispatchEvent(new Event('input'));
        return;
      }
      if (current?.onchange) return current.dispatchEvent(new CustomEvent('change', { detail: dir }));
    }
    items[(i + dir + items.length) % items.length]?.focus();
  }
  /** 選択を決めた A や Menu を本編の最初の入力にしない。 */
  poll() {
    if (hub.open) return true;
    const open = this.root.open;
    if (!open && !this.held) return false;
    const now = new Set<string>();
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g?.connected) continue;
      const down = (i: number) => g.buttons[i]?.pressed;
      if (down(0)) now.add('Enter');
      if (down(1) || down(9)) now.add('Escape');
      if (down(12) || g.axes[1] < -.55) now.add('ArrowUp');
      if (down(13) || g.axes[1] > .55) now.add('ArrowDown');
      if (down(14) || g.axes[0] < -.55) now.add('ArrowLeft');
      if (down(15) || g.axes[0] > .55) now.add('ArrowRight');
    }
    if (open && !this.held) for (const k of now) {
      if (!this.previous.has(k)) {
        this.pad = true;
        if (!this.action || k === 'Escape') this.key(k);
        break;
      }
    }
    this.previous = now;
    if (!now.size) this.held = false;
    return open || this.root.open;
  }
  page(name: string, back: Run, style = '') {
    this.action = undefined;
    this.back = back;
    this.root.replaceChildren();
    this.root.className = 'sea-menu ' + style;
    this.root.setAttribute('aria-label', name);
    if (!this.root.open) {
      this.root.showModal();
      this.held = true;
    }
    this.content = this.root;
    if (!style) {
      const box = element(this.root, 'div', 'sea-sheet');
      const head = element(box, 'header');
      this.content = head;
      this.button('戻る', () => this.goBack(), 'back', 'sea-back');
      element(head, 'h2', '', name);
      this.content = element(box, 'div', 'sea-body');
    }
    queueMicrotask(() => {
      const first = this.content.querySelector<HTMLElement>('button:enabled, input[type=range], a[href]');
      const start = this.content.firstElementChild?.matches('.sea-guide') ? this.root.querySelector<HTMLElement>('button') : first;
      (start ?? this.root.querySelector<HTMLElement>('button'))?.focus({preventScroll:true});
    });
  }
  close() {
    this.held = true;
    this.root.close();
    this.root.replaceChildren();
  }
  note(message: string) { return element(this.content, 'p', '', message); }
  button(text: string, run: Run, icon?: keyof typeof icons, cls = '') {
    const b = element(this.content, 'button', cls);
    b.type = 'button';
    if (icon) b.innerHTML = symbol(icon);
    element(b, 'span', '', text);
    b.onclick = () => {
      if (this.busy) return;
      try {
        const p = run();
        if (p instanceof Promise) {
          this.busy = true;
          p.catch(e => this.error(e)).finally(() => { this.busy = false; });
        }
      } catch (e) { this.error(e); }
    };
    return b;
  }
  error(e: unknown) {
    const msg = this.note(e instanceof Error ? e.message : '処理できませんでした。もう一度お試しください。');
    msg.setAttribute('role','alert');
    msg.scrollIntoView({ block:'nearest' });
  }
  choice<T>(label: string, value: T, choices: [T,string][], set: (v: T) => void) {
    let i = Math.max(0, choices.findIndex(([v]) => v === value));
    const cycle = (dir: number) => {
      i = (i + dir + choices.length) % choices.length;
      set(choices[i][0]);
      out.textContent = choices[i][1];
    };
    const b = this.button(label, () => cycle(1), undefined, 'sea-choice');
    const out = element(b,'strong','',choices[i][1]);
    b.onchange = e => cycle((e as CustomEvent).detail);
  }
  range(label: string, value: number, set: (v: number) => void, min = 0, max = 100, step = 5) {
    const row = element(this.content,'label','sea-range',label);
    const out = element(row,'strong','',Math.round(value * 100) + '%');
    const slider = element(row,'input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(Math.round(value * 100));
    slider.oninput = () => { out.textContent = slider.value + '%'; set(Number(slider.value)/100); };
  }
}
