// 操作するカニの一覧・繁殖の種類の選択（2026-12-03）。PC（クリック・↑↓・Enter・Esc）・スマホ（タップ）・ゲームパッド（十字キー / 左スティック・A・B）。
// 外見は 2D の小さな絵（体色・体の大きさ・失った脚 / ハサミ）。開いている間、main はカニの操作とパッドの通常の割り当てを止める。

import type { CrabPattern } from './AquaGenetics';
import { legWidth, type CrabDimensions } from './AquaCrabBody';

export interface PanelRow {
  id: string;
  name: string;
  /** 2 行目以降（世代・成長段階・能力・欠損・状態） */
  lines: string[];
  /** 外見：体色（0xRRGGBB）・体の大きさ（初期のカニ = 1）・失った部位の id（L0..R3・clawL・clawR）。無ければ絵を出さない */
  look?: { color: number; size: number; lost: readonly string[]; pal?: [number, number, number]; dimensions?: CrabDimensions; pattern?: CrabPattern; paddle?: boolean };
  /** 操作中などの印 */
  tag?: string;
  disabled?: boolean;
}

/** 体色の基準（従来モデルの甲羅の色に近い赤褐色）へ、能力・ソフトシェルの色を寄せる */
const BASE = 0xa4583a;
export function mixColor(c: number, k: number): number {
  const ch = (v: number, s: number) => (v >> s) & 255;
  const m = (s: number) => Math.round(ch(BASE, s) + (ch(c, s) * (0.62 + 0.75 * 0.45) - ch(BASE, s)) * Math.min(1, k));
  return (Math.max(0, Math.min(255, m(16))) << 16) | (Math.max(0, Math.min(255, m(8))) << 8) | Math.max(0, Math.min(255, m(0)));
}

export function drawCrab(cv: HTMLCanvasElement, look: NonNullable<PanelRow['look']>) {
  const g = cv.getContext('2d');
  if (!g) return;
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const s = Math.max(0.3, Math.min(W / 52, look.size)) * 0.95;
  const d = look.dimensions;
  const cx = W / 2, cy = H * 0.58, rx = 13 * s, ry = 9.5 * s;
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
  // （個体の体色：甲羅・ハサミ・歩脚。無ければ 1 色）
  const col = hex(look.pal ? look.pal[0] : look.color), colC = hex(look.pal ? look.pal[1] : look.color), colL = hex(look.pal ? look.pal[2] : look.color);
  g.strokeStyle = colL;
  g.lineCap = 'round';
  // 歩脚（左 L0..L3・右 R0..R3。前から後ろへ）
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const id = `${side < 0 ? 'L' : 'R'}${i}`;
    if (look.lost.includes(id)) continue;
    g.lineWidth = Math.max(1.5,2.6*s*legWidth(d,i+(side<0?0:4)));
    const a = (-0.55 + i * 0.42) * Math.PI * 0.5;
    const x0 = cx + side * rx * 0.85, y0 = cy + Math.sin(a) * ry * 0.7;
    const leg = s * (d?.legLength ?? 1);
    const x1 = x0 + side * 9 * leg, y1 = y0 - 3 * leg + i * 1.2 * leg, x2 = x1 + side * 4 * leg, y2 = y1 + 7 * leg;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
    if (look.paddle && i === 3) {
      g.fillStyle=colL;
      g.beginPath();
      g.ellipse(x2, y2, 3*s, 6*s, -.58*side, 0, Math.PI*2);
      g.fill();
    }
  }
  // ハサミ（体の前 = 上）
  for (const side of [-1, 1]) {
    if (look.lost.includes(side < 0 ? 'clawL' : 'clawR')) continue;
    g.strokeStyle = colC;
    const hand = side < 0 ? 'L' : 'R';
    const arm = s * (d?.[`armLength${hand}`] ?? 1);
    const claw = s * (d?.[`clawSize${hand}`] ?? 1);
    g.lineWidth = Math.max(1.5, 2.6 * s * (d?.[`armThickness${hand}`] ?? 1));
    const x0 = cx + side * rx * 0.6, y0 = cy - ry * 0.7, x1 = x0 + side * 5 * arm, y1 = y0 - 7 * arm;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.fillStyle = colC;
    g.beginPath();
    g.ellipse(x1 + side * 1.5 * claw, y1 - 2.5 * claw, 3.4 * claw, 4.2 * claw, side * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  // 甲羅
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
  if (look.pattern) {
    const {kind,seed,strength,scale}=look.pattern;
    g.save();
    g.clip();
    g.globalAlpha=strength;
    g.fillStyle='#fff3cd';
    if (kind===2) {
      for (let i=-1;i<=1;i++) g.fillRect(cx-rx,cy+ry*.58*i,rx*2,1.8*s);
    } else {
      for (let i=0;i<Math.round(scale*.55);i++) {
        g.beginPath();
        g.arc(cx+rx*Math.cos(seed+i*1.7)*.9,cy+ry*Math.sin(seed+i*3.7)*.9,(kind===1?1.2:2.9)*s,0,Math.PI*2);
        g.fill();
      }
    }
    g.restore();
  }
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.ellipse(cx - rx * 0.2, cy - ry * 0.3, rx * 0.5, ry * 0.35, 0, 0, Math.PI * 2);
  g.fill();
  // 目
  g.fillStyle = '#111';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.arc(cx + side * rx * 0.3, cy - ry * 0.95, Math.max(1, 1.6 * s), 0, Math.PI * 2);
    g.fill();
  }
}

export class LineagePanel {
  readonly el: HTMLDivElement;
  private readonly list: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly note: HTMLDivElement;
  private rows: PanelRow[] = [];
  private sel = 0;
  private onPick: ((id: string) => void) | null = null;
  /** 開いている（main はこの間カニを動かさない） */
  isOpen = false;
  /** 閉じた後、パッドのボタンが全部離されるまで通常の割り当てへ戻さない（閉じた B が集中モードへ届かない） */
  padHold = false;
  private padPrev: boolean[] = [];
  private axisLatch = 0;

  constructor(parent: HTMLElement, private releaseInput?: () => void) {
    const el = (this.el = document.createElement('div'));
    el.id = 'crab-panel';
    el.innerHTML = `<div class="head"><div class="ttl"></div><button type="button" class="close" aria-label="閉じる">×</button></div><div class="note"></div><div class="rows"></div><div class="keys"></div>`;
    parent.appendChild(el);
    this.title = el.querySelector('.ttl')!;
    this.note = el.querySelector('.note')!;
    this.list = el.querySelector('.rows')!;
    el.querySelector('.keys')!.textContent = 'PC：クリック・↑↓・Enter・Esc ／ パッド：十字キー・A で選ぶ・B で閉じる';
    el.querySelector('.close')!.addEventListener('click', () => this.close());
    for (const ev of ['pointerdown', 'touchstart', 'wheel'] as const) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const k = e.code;
      if (e.repeat && !k.startsWith('Arrow')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown') this.move(k === 'ArrowUp' ? -1 : 1);
      else if (k === 'Enter' || k === 'Space') this.choose();
      else if (k === 'Escape' || k === 'KeyL' || k === 'KeyP') this.close();
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  /** 開く：title・rows・note。pick = 選んだ行の id（閉じた後に呼ぶ）。sel = はじめに選んでいる行 */
  open(title: string, rows: PanelRow[], pick: (id: string) => void, note = '', sel = 0) {
    if (!this.isOpen) this.releaseInput?.();
    this.title.textContent = title;
    this.note.textContent = note;
    this.note.style.display = note ? '' : 'none';
    this.rows = rows;
    this.onPick = pick;
    this.sel = Math.max(0, Math.min(rows.length - 1, sel));
    this.render();
    this.isOpen = true;
    this.el.classList.add('show');
    this.el.scrollTop = 0;
    this.padPrev = [];
  }

  /** 開いたまま中身だけ新しくする（状態の表示） */
  refresh(rows: PanelRow[], note?: string) {
    if (!this.isOpen) return;
    this.rows = rows;
    if (note !== undefined) {
      this.note.textContent = note;
      this.note.style.display = note ? '' : 'none';
    }
    this.sel = Math.min(this.sel, rows.length - 1);
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.padHold = true;
    this.el.classList.remove('show');
  }

  private render() {
    this.list.textContent = '';
    this.rows.forEach((r, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `crab-row${i === this.sel ? ' sel' : ''}${r.disabled ? ' off' : ''}`;
      if (r.look) {
        const cv = document.createElement('canvas');
        cv.width = 64;
        cv.height = 48;
        drawCrab(cv, r.look);
        b.appendChild(cv);
      }
      const t = document.createElement('div');
      t.className = 'txt';
      const nm = document.createElement('div');
      nm.className = 'nm';
      nm.textContent = r.name;
      if (r.tag) {
        const tg = document.createElement('span');
        tg.className = 'tag';
        tg.textContent = r.tag;
        nm.appendChild(tg);
      }
      t.appendChild(nm);
      for (const l of r.lines) {
        const d = document.createElement('div');
        d.textContent = l;
        t.appendChild(d);
      }
      b.appendChild(t);
      b.addEventListener('click', () => {
        this.sel = i;
        this.choose();
      });
      this.list.appendChild(b);
    });
    (this.list.children[this.sel] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  }

  private move(d: number) {
    if (!this.rows.length) return;
    this.sel = (this.sel + d + this.rows.length) % this.rows.length;
    this.render();
  }

  private choose() {
    const r = this.rows[this.sel];
    if (!r || r.disabled) return;
    const f = this.onPick;
    this.close();
    f?.(r.id);
  }

  /** 毎フレーム：ゲームパッド（開いている間の操作・閉じた後に全部離されたか） */
  pollPad(index = -1) {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = pads[index]?.connected ? pads[index] : [...pads].find((p) => p && p.connected);
    if (!gp) {
      this.padHold = false;
      return;
    }
    const now = gp.buttons.map((b) => b.pressed);
    if (!this.isOpen) {
      if (this.padHold && !now.some((v) => v) && Math.hypot(gp.axes[0] ?? 0, gp.axes[1] ?? 0) < 0.3) this.padHold = false;
      this.padPrev = now;
      return;
    }
    const edge = (i: number) => now[i] && !this.padPrev[i];
    if (edge(12)) this.move(-1);
    if (edge(13)) this.move(1);
    const ay = gp.axes[1] ?? 0;
    if (Math.abs(ay) > 0.6 && this.axisLatch === 0) {
      this.move(ay < 0 ? -1 : 1);
      this.axisLatch = 1;
    } else if (Math.abs(ay) < 0.3) this.axisLatch = 0;
    // （開いた瞬間に押されていたボタンは、いったん離すまで使わない：padPrev は開いたときに空 → 1 フレーム目は記録だけ）
    if (this.padPrev.length) {
      if (edge(0)) this.choose();
      else if (edge(1)) this.close();
    }
    this.padPrev = now;
  }
}
