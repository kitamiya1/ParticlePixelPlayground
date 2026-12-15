import { CRAB_DIMENSIONS } from './AquaCrabBody';
import type { MoltChange } from './AquaMoltDevelopment';
import { LIMB_LABEL, type LimbId } from './AquaLimbs';
import { STATUS_LABEL, statusNumber, type StatusIndividual } from './AquaCrabStatus';
import { DEATH_LABEL, ORDERS, type CrabOrder, type NpcCrab } from './AquaLineage';
import { familyOf, milestones, type Kin } from './AquaFamily';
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

const EFFECTIVE_LABELS: Record<string, string> = {
  armL: '左腕の実効腕力', armR: '右腕の実効腕力', gripL: '左の把持補正', gripR: '右の把持補正',
  clawSpeedL: '左の開閉速度', clawSpeedR: '右の開閉速度', shellHardness: '甲羅の硬さ', bulk: '部位の質量補正',
  speed: '移動速度', legStrength: '脚力', climb: '登攀力', swim: '遊泳力', step: '段差越え', dig: '掘削範囲', chewRate: '咀嚼速度', biteSize: '一口量',
  bright: '明所への順応', dim: '薄暗さへの順応', dark: '暗所への順応', fresh: '淡水への順応', brackish: '汽水への順応', marine: '海水への順応', land: '陸上への順応',
};

function moltDifference(change: MoltChange): [string, string][] {
  const { before, after } = change;
  const rows: [string, string][] = [];
  const row = (label: string, a: number, b: number) => {
    if (Math.abs(b - a) < .0005) return;
    rows.push([label, `${statusNumber(a, 3)} → ${statusNumber(b, 3)} 倍（${b > a ? '+' : ''}${statusNumber(b - a, 3)}）`]);
  };
  row('体格', before.size, after.size);
  for (const key of Object.keys(CRAB_DIMENSIONS) as (keyof typeof CRAB_DIMENSIONS)[]) {
    if (key !== 'size') row(CRAB_DIMENSIONS[key].label, before.dimensions[key] ?? 1, after.dimensions[key] ?? 1);
  }
  for (const [key, label] of Object.entries(EFFECTIVE_LABELS)) row(label, before.effective[key] ?? 1, after.effective[key] ?? 1);
  return rows;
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
    companion?: (id: string) => Pick<NpcCrab,'order'|'direct'> | undefined;
    rename?: (id:string,name:string)=>boolean;
    rest?: (id:string)=>boolean;
    journal?:()=>void;
    album?: (row: StatusIndividual) => void;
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
      <footer class="status-pad">LB 写真　RB 図鑑　← → 個体　A 期間　Y 家系図　X 仲間の指示　↑ ↓ スクロール　B 閉じる</footer>`;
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
      if (e.target instanceof HTMLInputElement) return;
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

  selectCrab(id:string){
    if(!this.rows.some(r=>r.id===id))return;
    this.select.value=id;
    this.render();
    this.select.focus();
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
    if (row.state !== 'dead' && this.names.rename) {
      const edit = append(title,'button','名前をつける');
      edit.type='button';
      edit.onclick=()=>{
        const form=append(title,'form');
        const input=append(form,'input');
        input.setAttribute('aria-label','新しい名前');
        input.maxLength=24;
        input.value=row.name;
        append(form,'button','決定').type='submit';
        const cancel=append(form,'button','戻る');
        cancel.type='button';
        cancel.onclick=()=>{ form.remove(); edit.hidden=false; };
        form.onsubmit=e=>{
          e.preventDefault();
          const name=input.value.trim();
          if (!name || !this.names.rename?.(row.id,name)) return;
          row.name=name;
          this.select.selectedOptions[0].textContent=name+'（第 '+row.generation+' 世代）';
          this.render();
        };
        edit.hidden=true;
        input.select();
      };
    }
    if (row.resting) append(title,'p','巣ごもり中。「カニ」で選ぶと目を覚まします。');
    if(this.names.journal){
      const b=append(this.profile,'button','水辺の図鑑 ・ 実績');
      b.className='status-guide';
      b.onclick=this.names.journal;
    }
    if (this.names.album) {
      const open = append(this.profile, 'button', row.state === 'active' ? '写真を撮る・アルバムと発見' : 'アルバムと発見');
      open.type = 'button';
      open.onclick = () => this.names.album?.(row);
    }
    this.renderFamily(row);
    const companion = row.state === 'alive' && this.names.companion?.(row.id);
    if (companion) {
      const label = append(this.profile, 'label', '仲間への指示　');
      label.className = 'status-order';
      const select = append(label, 'select');
      for (const order of Object.keys(ORDERS) as CrabOrder[]) select.add(new Option(ORDERS[order], order));
      select.value = companion.order;
      select.onchange = () => companion.direct(select.value as CrabOrder);
      append(this.profile, 'p', '集合するとその場で待ちます。追従はメイン水槽内。操作交代や再開で解除。').className = 'status-context';
    }
    if (companion && this.names.rest) {
      const rest = append(this.profile,'button','巣ごもりさせる');
      rest.type='button';
      const note=append(this.profile,'p','水槽に空きを作ります。交代すると戻れます。');
      note.className='status-context';
      rest.onclick=()=>{
        if (!this.names.rest?.(row.id)) { note.textContent='抱卵やお手伝いを終え、砂を置いて「自由」に戻すと休めます。'; return; }
        row.resting=true;
        this.render();
      };
    }
    if (row.memories?.length) {
      append(this.profile,'h4','一族の思い出');
      for (const memory of row.memories) append(this.profile,'p',memory).className='status-context';
    }
    const awards = milestones(row);
    if (awards.length) {
      append(this.profile, 'h4', '暮らしの実績');
      append(this.profile, 'p', awards.join('　／　')).className = 'status-context';
    }
    facts(this.profile, row.profile);
    if (row.heredity?.length) {
      append(this.profile, 'h4', '遺伝');
      facts(this.profile, row.heredity);
    }
    this.renderMolt(row);
    append(this.profile, 'h4', row.state === 'dead' ? '死亡時の能力' : '現在の能力');
    facts(this.profile, row.abilities);
  }

  private renderFamily(row: StatusIndividual) {
    const family = familyOf(row, this.rows);
    const tree = append(this.profile, 'details');
    tree.className = 'status-tree';
    append(tree, 'summary', `家系図　親 ${family.parents.length}　子 ${family.children.length}`);
    const link = (container: HTMLElement, kin: Kin) => {
      const rec = kin.record;
      if (!rec) { append(container, 'span', kin.name); return; }
      const btn = append(container, 'button', `${rec.name} · 第${rec.generation}世代${rec.state==='dead' ? '（死亡）' : ''}`);
      btn.type = 'button';
      const look=this.rows.find(r=>r.id===rec.id)?.look;
      if (look) {
        const icon=document.createElement('canvas');
        icon.width=64; icon.height=48;
        drawCrab(icon,look);
        btn.prepend(icon);
      }
      btn.onclick = () => {
        this.select.value = rec.id;
        this.render();
        const next = this.profile.querySelector('details')!;
        next.open = true;
        next.querySelector('summary')!.focus({preventScroll:true});
        next.scrollIntoView({block:'nearest'});
      };
    };
    if (!family.parents.length) append(tree, 'p', '親の記録なし');
    family.parents.forEach((parent, i) => {
      const branch = append(tree, 'div');
      if (family.grandparents[i].length) {
        append(branch, 'small', '祖父母');
        for (const kin of family.grandparents[i]) link(branch, kin);
      }
      append(branch, 'small', '親');
      link(branch, parent);
    });
    append(tree, 'strong', '▼　' + row.name);
    if (family.children.length) {
      const children = append(tree, 'div');
      append(children, 'small', '子');
      for (const child of family.children) link(children, child);
    }
  }

  private renderMolt(row: StatusIndividual) {
    const forecast = row.forecast;
    if (forecast) {
      append(this.profile, 'h4', '次の脱皮の傾向');
      append(this.profile, 'p', forecast.ready).className = 'status-context';
      if (forecast.reasons.length) append(this.profile, 'p', forecast.reasons.join('。') + '。');
      const trends = moltDifference(forecast.changes);
      if (trends.length) facts(this.profile, trends.slice(0, 6));
      else append(this.profile, 'p', '材料と生活経験がたまると、発達する部位が見えてきます。');
    }
    const changes = row.life.growthChanges ?? [];
    if (!changes.length) return;
    append(this.profile, 'h4', '脱皮の変化');
    for (const change of changes.slice().reverse()) {
      const details = append(this.profile, 'details');
      details.className = 'status-molt';
      append(details, 'summary', `${change.number} 回目の脱皮`);
      details.open = change === changes.at(-1);
      if (row.look) {
        const look = row.look;
        const pair = append(details, 'div');
        pair.className = 'status-molt-pair';
        for (const [label, shape] of [['脱皮前', change.before], ['脱皮後', change.after]] as const) {
          const cell = append(pair, 'div');
          const portrait = append(cell, 'canvas');
          portrait.width = 108;
          portrait.height = 88;
          portrait.setAttribute('aria-hidden', 'true');
          drawCrab(portrait, { ...look, ...shape, paddle: shape.effective.paddle === undefined ? look.paddle : !!shape.effective.paddle });
          append(cell, 'p', `${label}　${statusNumber(shape.size, 3)} 倍`);
        }
      }
      for (const reason of change.reasons) append(details, 'p', reason);
      if (change.regenerated.length) append(details, 'p', `再生　${change.regenerated.map(id => LIMB_LABEL[id as LimbId] ?? id).join('、')}`);
      const differences = moltDifference(change);
      if (differences.length) facts(details, differences);
      else append(details, 'p', '体格と能力の変化はありません。');
    }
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

  /** 子画面で押していたボタンだけを引き継ぎ、戻った直後の新しい入力は拾う。 */
  resetPad() {
    const pad = navigator.getGamepads?.()[this.padIndex];
    this.previousButtons = pad?.buttons.map(b => b.pressed) ?? [];
    this.axisLatched = Math.abs(pad?.axes[0] ?? 0) > .3;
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
    const current = this.rows[this.select.selectedIndex];
    if (edge(4) && !buttons[9] && current) { this.names.album?.(current); return; }
    if(edge(5)){this.names.journal?.();return;}
    if (edge(0)) this.setPeriod(this.period === 'lifetime' ? 'sinceMolt' : 'lifetime');
    const tree = this.profile.querySelector('details');
    if (edge(3) && tree) {
      tree.open = !tree.open;
      tree.scrollIntoView({block:'nearest'});
    }
    const order = this.profile.querySelector<HTMLSelectElement>('.status-order select');
    if (edge(2) && order) {
      order.selectedIndex = (order.selectedIndex + 1) % order.length;
      order.dispatchEvent(new Event('change'));
      order.scrollIntoView({block:'nearest'});
    }
    const scroll = buttons[12] ? -1 : buttons[13] ? 1 : Math.abs(y) > 0.35 && Math.abs(y) >= Math.abs(x) ? y : 0;
    if (scroll) this.scroll.scrollTop += scroll * 520 * dt;
  }
}
