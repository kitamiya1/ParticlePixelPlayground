import { STATUS_LABEL, statusNumber, type StatusIndividual } from './AquaCrabStatus';
import { DEATH_LABEL } from './AquaLineage';
import { drawCrab } from './AquaLineageUi';
import { lifeCombat, lifeDwell, lifeFood, lifeRoomName } from './AquaLifeRecordUi';

export const STATUS_KEY = 'KeyU';
type Period = 'lifetime' | 'sinceMolt';

function append<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text?: string) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function facts(parent: HTMLElement, rows: readonly [string, string][]) {
  const list = append(parent, 'dl');
  for (const [label, value] of rows) {
    append(list, 'dt', label);
    append(list, 'dd', value);
  }
}

function elapsed(seconds: number) {
  if (seconds < 60) return `${statusNumber(seconds, 1)} 秒`;
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  return `${h ? h + ' 時間 ' : ''}${m} 分 ${s} 秒`;
}

function graph(parent: HTMLElement, title: string, rows: readonly { key: string; label: string; seconds: number; percent: number | null }[]) {
  const group = append(parent, 'section');
  append(group, 'h4', title);
  const list = append(group, 'ul');
  for (const { key, label, seconds, percent } of rows) {
    const li = append(list, 'li');
    const caption = append(li, 'div');
    caption.className = 'status-dwell-caption';
    append(caption, 'span', label);
    append(caption, 'span', percent === null ? '不明' : `${statusNumber(percent, 1)}% · ${elapsed(seconds)}`);
    const track = append(li, 'div');
    track.className = 'status-track';
    track.setAttribute('aria-hidden', 'true');
    const fill = append(track, 'span');
    fill.dataset.band = key;
    fill.style.width = `${percent ?? 0}%`;
  }
}

export class StatusPanel {
  private readonly dialog: HTMLDialogElement;
  private readonly select: HTMLSelectElement;
  private readonly scroll: HTMLElement;
  private readonly profile: HTMLElement;
  private readonly history: HTMLElement;
  private readonly periods: NodeListOf<HTMLButtonElement>;
  private readonly note: HTMLElement;
  private rows: StatusIndividual[] = [];
  private period: Period = 'lifetime';
  private previousButtons: boolean[] = [];
  private padIndex = -1;
  private axisLatched = false;
  padHold = false;

  constructor(private readonly button: HTMLButtonElement, private readonly names: {
    tank: (id: string) => string;
    spot: (id: string) => string;
  }) {
    const el = this.dialog = document.createElement('dialog');
    el.id = 'aqua-status';
    el.setAttribute('aria-labelledby', 'aqua-status-title');
    el.innerHTML = `
      <header class="status-head">
        <h2 id="aqua-status-title">個体記録</h2>
        <button type="button" class="status-close" aria-label="個体記録を閉じる">×</button>
        <select aria-label="閲覧する個体"></select>
        <div class="status-periods" role="group" aria-label="生活履歴の期間">
          <button type="button" data-period="lifetime">生涯</button>
          <button type="button" data-period="sinceMolt">前回の脱皮以降</button>
        </div>
      </header>
      <p class="status-note" hidden></p>
      <div class="status-scroll" tabindex="0" role="region" aria-label="個体と生活履歴">
        <section class="status-profile" aria-label="個体の状態"></section>
        <section class="status-history" aria-label="生活履歴"></section>
      </div>
      <footer class="status-pad">パッド　← → 個体　｜　A 期間　｜　↑ ↓ スクロール　｜　B 閉じる</footer>`;
    document.body.appendChild(el);
    this.select = el.querySelector('select')!;
    this.scroll = el.querySelector('.status-scroll')!;
    this.profile = el.querySelector('.status-profile')!;
    this.history = el.querySelector('.status-history')!;
    this.note = el.querySelector('.status-note')!;
    this.periods = el.querySelectorAll('[data-period]');
    this.select.addEventListener('change', () => this.render());
    this.periods.forEach(b => b.addEventListener('click', () => this.setPeriod(b.dataset.period as Period)));
    el.querySelector('.status-close')!.addEventListener('click', () => this.close());
    el.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === STATUS_KEY && !e.repeat) {
        e.preventDefault();
        this.close();
      }
    });
    for (const evt of ['pointerdown', 'pointerup', 'touchstart', 'wheel'] as const) {
      el.addEventListener(evt, e => e.stopPropagation(), { passive: true });
    }
  }

  get isOpen() {
    return this.dialog.open;
  }

  open(rows: StatusIndividual[], activeId: string, note?: string | null) {
    this.rows = (['active', 'alive', 'dead'] as const).flatMap(state => rows.filter(row => row.state === state));
    this.select.replaceChildren();
    for (const state of ['active', 'alive', 'dead'] as const) {
      const group = this.rows.filter(r => r.state === state);
      if (!group.length) continue;
      const options = append(this.select, 'optgroup');
      options.label = STATUS_LABEL[state];
      for (const row of group) options.append(new Option(`${row.name}（第 ${row.generation} 世代）`, row.id));
    }
    this.select.disabled = !rows.length;
    if (rows.some(r => r.id === activeId)) this.select.value = activeId;
    this.period = 'lifetime';
    this.note.textContent = note ?? '';
    this.note.hidden = !note;
    this.previousButtons = [];
    this.render();
    this.dialog.showModal();
    this.scroll.scrollTop = 0;
    this.button.setAttribute('aria-expanded', 'true');
    (this.select.disabled ? this.dialog.querySelector<HTMLButtonElement>('.status-close')! : this.select).focus({ preventScroll: true });
  }

  close() {
    if (!this.isOpen) return;
    this.dialog.close();
    this.padHold = true;
    this.button.setAttribute('aria-expanded', 'false');
    this.button.focus({ preventScroll: true });
  }

  private setPeriod(period: Period) {
    this.period = period;
    this.renderHistory(this.rows[this.select.selectedIndex]);
    // 縦並びでは、期間を切り替えた履歴の見出しまで移動する。
    if (this.history.offsetTop > this.profile.offsetTop) {
      this.scroll.scrollTop = this.history.offsetTop - this.profile.offsetTop;
    }
  }

  private render() {
    this.profile.replaceChildren();
    const row = this.rows[this.select.selectedIndex];
    if (row) this.renderProfile(row);
    else append(this.profile, 'p', '閲覧できる個体の記録がありません。');
    this.renderHistory(row);
    this.scroll.scrollTop = 0;
  }

  private renderProfile(row: StatusIndividual) {
    const identity = append(this.profile, 'div');
    identity.className = 'status-identity';
    if (row.look) {
      const portrait = append(identity, 'canvas');
      portrait.width = 64;
      portrait.height = 48;
      portrait.setAttribute('aria-hidden', 'true');
      drawCrab(portrait, row.look);
    }
    const title = append(identity, 'div');
    append(title, 'h3', row.name);
    append(title, 'p', STATUS_LABEL[row.state] + (row.death ? ` · ${DEATH_LABEL[row.death]}` : ''));
    facts(this.profile, row.profile);
    append(this.profile, 'h4', row.state === 'dead' ? '死亡時の能力' : '現在の能力');
    facts(this.profile, row.abilities);
  }

  private renderHistory(row: StatusIndividual | undefined) {
    this.history.replaceChildren();
    for (const b of this.periods) {
      b.disabled = !row;
      b.setAttribute('aria-pressed', String(b.dataset.period === this.period));
    }
    if (!row) return;
    const { life } = row;
    const p = life[this.period];
    const lifetime = this.period === 'lifetime';
    const incomplete = !!life.legacy && (lifetime || p.seconds >= life.lifetime.seconds);
    const unknownOrNone = incomplete ? '不明' : '記録なし';
    append(this.history, 'h3', '生活履歴');
    const time = append(this.history, 'p', lifetime ? '生存時間 ' : '記録時間 ');
    time.className = 'status-time';
    const knownSeconds = life.legacy?.seconds;
    const timeValue = incomplete && (lifetime ? knownSeconds === undefined : true) ? '不明' : elapsed(p.seconds + (lifetime ? knownSeconds ?? 0 : 0));
    append(time, 'strong', timeValue);
    if (timeValue === '不明' && p.seconds > 0) time.append(`（記録分 ${elapsed(p.seconds)}）`);
    if (incomplete) append(this.history, 'p', '旧セーブの未計測区間は不明です。行動と滞在割合は記録がある範囲を表示します。').className = 'status-context';
    else if (!lifetime && life.molts === 0) append(this.history, 'p', 'まだ脱皮していないため、誕生からの記録を表示しています。').className = 'status-context';

    append(this.history, 'h4', '滞在環境');
    const graphs = append(this.history, 'div');
    graphs.className = 'status-graphs';
    const { light, water } = lifeDwell(p);
    graph(graphs, '明暗', light);
    graph(graphs, '水質・陸上', water);

    const quantity = (value: number, unit: string) => incomplete && value === 0 ? '不明' : `${statusNumber(value)} ${unit}`;
    const names = (ids: string[], label: (id: string) => string) => ids.length ? ids.map(label).join('、') : unknownOrNone;
    const blocks = append(this.history, 'div');
    blocks.className = 'status-activities';
    const card = (title: string, rows: [string, string][]) => {
      const section = append(blocks, 'section');
      append(section, 'h4', title);
      if (rows.length) facts(section, rows);
      else append(section, 'p', unknownOrNone);
    };
    card('移動', [
      ['歩行', quantity(p.distance.walk ?? 0, 'wu')], ['遊泳', quantity(p.distance.swim ?? 0, 'wu')], ['登攀', quantity(p.distance.climb ?? 0, 'wu')],
    ]);
    card('砂仕事', [['掘削量', quantity(p.dug, 'wu³')], ['盛土量', quantity(p.filled, 'wu³')]]);
    card('運搬', [
      ['運搬回数', quantity(p.carried, '回')], ['運搬距離', quantity(p.carryDistance, 'wu')], ['最大重量', quantity(p.maxCarryKg, 'kg')],
    ]);
    card('探索', [
      ['部屋', names(p.rooms, lifeRoomName)], ['水槽', names(p.tanks, this.names.tank)], ['発見地点', names(p.spots, this.names.spot)],
    ]);
    card('食事', [
      ...lifeFood(p).map((item): [string, string] => [item.name, `摂取量 ${quantity(item.amount, '個分')}・栄養 ${statusNumber(item.nutrition)}・完食 ${item.finished} 回`]),
      ...(lifetime && life.legacy?.nutrition !== undefined
        ? [['移行時の栄養残高', statusNumber(life.legacy.nutrition)] as [string, string]] : []),
    ]);
    const combat = append(this.history, 'section');
    append(combat, 'h4', '戦闘');
    const events = lifeCombat(p);
    if (events.length) {
      const list = append(combat, 'ul');
      events.forEach(event => append(list, 'li', event));
    } else append(combat, 'p', unknownOrNone);
  }

  pollPad(dt: number, index: number) {
    if (!this.isOpen && !this.padHold) return;
    const pads = navigator.getGamepads?.() ?? [];
    const pad = pads[index] ?? [...pads].find(p => p?.connected);
    this.dialog.classList.toggle('has-pad', !!pad);
    if (!pad?.connected) {
      this.padHold = false;
      this.previousButtons = [];
      this.padIndex = -1;
      return;
    }
    const buttons = pad.buttons.map(b => b.pressed);
    if (!this.isOpen) {
      this.padHold = pad.buttons.some(b => b.pressed || b.value > 0.3) || pad.axes.some(a => Math.abs(a) > 0.3);
      return;
    }
    const previous = this.previousButtons;
    this.previousButtons = buttons;
    const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
    if (this.padIndex !== pad.index || !previous.length) {
      this.padIndex = pad.index;
      this.axisLatched = Math.abs(x) > 0.3;
      return;
    }
    const edge = (i: number) => buttons[i] && !previous[i];
    if (edge(1) || (buttons[4] && edge(9))) {
      this.close();
      return;
    }
    const stick = Math.abs(x) > 0.65 && Math.abs(x) > Math.abs(y);
    const dir = edge(14) ? -1 : edge(15) ? 1 : stick && !this.axisLatched ? Math.sign(x) : 0;
    if (stick) this.axisLatched = true;
    else if (Math.abs(x) < 0.3) this.axisLatched = false;
    if (dir && this.rows.length > 1) {
      this.select.selectedIndex = (this.select.selectedIndex + dir + this.rows.length) % this.rows.length;
      this.render();
    }
    if (edge(0)) this.setPeriod(this.period === 'lifetime' ? 'sinceMolt' : 'lifetime');
    const scroll = buttons[12] ? -1 : buttons[13] ? 1 : Math.abs(y) > 0.35 && Math.abs(y) >= Math.abs(x) ? y : 0;
    if (scroll) this.scroll.scrollTop += scroll * 520 * dt;
  }
}
