import type { LifePeriod } from './AquaLifeRecord';
import { savePreference } from './AquaPlatform';
import type { AquaFront } from './AquaFront';
import { element } from './PlayerMenu';

type Device = 'keys' | 'pad' | 'touch';
type Moment = { life: LifePeriod; held: boolean; sand: number; focus: boolean; ready: boolean; looking: boolean; pad: boolean };
const ids = ['walk','look','grip','carry','eat','dig','fill','climb','explore','grow','molt','focus','arms'] as const;
type Tip = typeof ids[number];
export class AquaHints {
  private el = element(document.body,'div','sea-hint');
  private shown = new Set<Tip>();
  private readonly key: string;
  private wait = 1.4;
  private device: Device;
  private enabled: boolean;
  private tip?: Tip;
  constructor(private front: AquaFront, touch: boolean, enabled: boolean | null, private created: number, slot: number) {
    this.device = touch ? 'touch' : 'keys';
    this.key = 'ppp-aquarium:hints-' + slot;
    this.enabled = enabled ?? false;
    if (enabled === null) {
      try {
        const record = JSON.parse(localStorage.getItem(this.key) ?? '{}');
        if (record.created === created && Array.isArray(record.shown)) {
          this.enabled = record.enabled === true;
          this.shown = new Set(ids.filter(id => record.shown.includes(id)));
        }
      } catch { /* 以前の記録では案内を強制しない */ }
    } else this.remember();
    this.el.setAttribute('role','status');
    window.addEventListener('pointerdown', e => { this.device = e.pointerType === 'touch' ? 'touch' : 'keys'; },true);
    window.addEventListener('keydown', () => { this.device='keys'; },true);
  }
  private remember() {
    try { savePreference(this.key, JSON.stringify({created:this.created,enabled:this.enabled,shown:[...this.shown]})); } catch { /* この回だけ */ }
  }
  get on() { return this.enabled && (!!this.tip || this.shown.size < ids.length); }
  toggle() {
    this.enabled = !this.on;
    this.wait = 1;
    this.tip = undefined;
    this.shown.clear();
    this.remember();
    this.el.classList.remove('show');
  }
  private tips(device: Device): Record<Tip,string> {
    const k = this.front.options.key;
    const action = (keys: string, pad: string, touch: string) => ({keys,pad,touch})[device];
    const grip = this.front.options.ui.prefs.grabMode === 'hold' ? '長押し' : 'タップ';
    const work = action(k('KeyF'),'X','砂のボタン');
    return {
      walk: action(['KeyW','KeyA','KeyS','KeyD'].map(k).join(' '),'左スティック','左のスティック') + ' で、砂の上をひと歩き。',
      look: action('ドラッグで見回す。ホイール','右スティックで見回す。十字キーの上下','画面をなぞって見回す。２本指') + 'で近くまで。',
      grip: '小石に近づいて、' + action('左は ' + k('KeyQ') + '、右は ' + k('KeyE') + ' を長押し。','左は LT、右は RT を握る。','左右のハサミを' + grip + '。'),
      carry:'挟んだまま、横へ一歩。軽いものなら一緒に動くよ。',
      eat:'岩の苔や水草を挟んで、' + action(k('KeyJ'),'RB ＋ X','食べる') + ' を長押し。',
      dig:'空いたハサミで ' + work + ' を長押し。砂に小さなくぼみを。',
      fill:action(k('KeyG'),'Y','砂の上の切替') + ' で「盛る」にして、' + work + ' で砂山に。',
      climb:'岩や流木に向かって歩き続けると、脚が壁をつかむよ。',
      explore:'泡の向こうへ。' + action('Space','A','ジャンプ') + ' を長押しすると水の中を泳げるよ。',
      grow:'食べたものが次の体をつくる。「個体記録」で育ち具合を見てみよう。',
      molt:'殻が窮屈になったら、' + action(k('KeyN'),'休憩メニューの「脱皮する」','「脱皮する」') + ' でひとまわり大きく。',
      focus:action('Tab','B','「集中」') + ' でハサミに集中。左右の腕を別々に動かせるよ。',
      arms:action(['KeyW','KeyA','KeyS','KeyD'].map(k).join(' ') + ' で左腕、マウスで右腕。Tab で戻る。','左右のスティックで腕を伸ばす。B で戻る。','左右のスティックで腕を伸ばす。「通常へ」で戻る。'),
    };
  }
  guide() {
    const m = this.front.m;
    let device = m.pad ? 'pad' as Device : this.device;
    m.page('遊び方',this.front.guideBack);
    const draw = () => {
      const tips = this.tips(device);
      list.replaceChildren();
      for (const id of ids) element(list,'p','',tips[id]);
      if (device === 'keys') element(list,'p','',`リアルサワガニの威嚇は ${this.front.options.key('KeyY')} を長押し。個体記録は U、図鑑は数字の 0。Esc で戻ります。`);
    };
    m.choice<Device>('操作',device,[['keys','キーボード'],['touch','スマートフォン'],['pad','ゲームパッド']],v => { device=v; draw(); });
    const list = element(m.content,'div','sea-guide');
    list.tabIndex = 0;
    draw();
    m.button('休憩に戻る',this.front.guideBack);
  }
  update(dt: number, s: Moment) {
    if (!this.enabled) return;
    if (s.pad) this.device='pad';
    const count = this.shown.size;
    const p = s.life;
    const eaten = Object.values(p.food).some(f => f.amount > 0);
    if ((p.distance.walk ?? 0) > .75) this.shown.add('walk');
    if (s.looking) this.shown.add('look');
    if (s.held) this.shown.add('grip');
    if (p.carried) this.shown.add('carry');
    if (eaten) this.shown.add('eat');
    if (p.dug) this.shown.add('dig');
    if (p.filled) this.shown.add('fill');
    if (p.distance.climb) this.shown.add('climb');
    if (s.focus) this.shown.add('focus');
    if (count !== this.shown.size) this.remember();
    this.wait -= dt;
    if (this.tip && this.wait < 4) { this.tip = undefined; this.el.classList.remove('show'); }
    if (this.wait > 0) return;
    const candidates: Tip[] = [];
    if (s.ready) candidates.push('molt');
    if (s.focus) candidates.push('arms');
    else {
      if (s.sand > .01) candidates.push('fill');
      if (s.held) candidates.push('carry','eat');
      if (eaten) candidates.push('grow');
      candidates.push('walk','look');
      if ((p.distance.walk ?? 0) > .3) candidates.push('grip','dig','climb','explore','eat','focus');
    }
    const tip = candidates.find(k => !this.shown.has(k));
    if (!tip) { this.wait=1; return; }
    this.shown.add(tip);
    this.remember();
    this.tip = tip;
    this.el.textContent = this.tips(this.device)[tip];
    this.el.classList.add('show');
    this.wait = 10;
  }
}
