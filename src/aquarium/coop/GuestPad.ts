import { PadResolver, PAD_TUNE, radialDead } from '../AquaPadMap';
import { PanelPad } from '../PanelPad';
import type { Controls } from './Link';

// 参加者も本編と同じ同時押しの判定を使い、通信には既存の操作だけを送る。
export class GuestPad {
  constructor(private settings: { speed:number; dead:number; invert:boolean }) {}
  private resolver = new PadResolver();
  private menu = new PanelPad();
  private frame?: ReturnType<PadResolver['resolve']>;
  private show = false;
  private bury = false;
  private index = -1;
  private waiting = true;

  reset() {
    this.frame = undefined;
    this.resolver.reset();
    this.waiting = true;
  }

  poll(focus: boolean, dialog: HTMLDialogElement | null, action: (id:string)=>void) {
    if (document.hidden || !document.hasFocus()) { this.reset(); return; }
    if (this.menu.poll(dialog, () => dialog?.close(), this.index)) { this.reset(); return; }
    const pads = [...navigator.getGamepads?.() ?? []].filter((g): g is Gamepad => !!g?.connected);
    const active = (g: Gamepad) => g.buttons.some(b => b.pressed) || g.axes.some(a => Math.abs(a) > .35);
    const pad = pads.find(active) ?? pads.find(g => g.index === this.index) ?? pads[0];
    if (!pad) { if (this.index >= 0) this.reset(); this.index = -1; return; }
    if (this.index !== pad.index) { this.reset(); this.index = pad.index; }
    if (this.waiting && active(pad)) return;
    this.waiting = false;
    const stick = (i:number, dead:number) => radialDead(pad.axes[i] ?? 0, -(pad.axes[i+1] ?? 0), dead);
    const raw = {btn:pad.buttons.map(b=>b.value), down:pad.buttons.map(b=>b.pressed),
      ls:stick(0,this.settings.dead), rs:stick(2,this.settings.dead)};
    this.show = !!raw.down[8];
    this.bury = !!raw.down[10];
    const f = this.frame = this.resolver.resolve(raw, focus?'focus':'normal', .03,
      id => ['creative','crabList','status','breed','autotomy','clawAim','bodyMove'].includes(id));
    if (f.fired.has('help')) { action('help'); return; }
    if (f.fired.has('focusToggle')) { action('focus'); return; }
    if (f.fired.has('toolToggle') || f.fired.has('schemeCycle')) action('tool');
    if (f.fired.has('camReset')) action('next');
    if (f.fired.has('camPrev') || f.fired.has('camNext')) action('camera');
    if (f.fired.has('gripLockL')) action('left');
    if (f.fired.has('gripLockR')) action('right');
  }

  apply(s: Controls) {
    const f = this.frame;
    if (!f) return;
    const v = (id:string) => f.vec.get(id) ?? {x:0,y:0};
    const move = v(s.focus?'armL':'move');
    s.x += move.x; s.y += move.y;
    s.left ||= (f.axis.get('closeL') ?? 0) > PAD_TUNE.trigOn;
    s.right ||= (f.axis.get('closeR') ?? 0) > PAD_TUNE.trigOn;
    s.eat ||= f.on.has('eat');
    s.work ||= f.on.has('dig');
    s.aimX += v('digAim').x; s.aimY += v('digAim').y;
    if (s.focus) {
      s.rx += v('armR').x; s.ry += v('armR').y;
      s.liftL += v('liftL').y; s.rollL += v('liftL').x;
      s.liftR += v('liftR').y; s.rollR += v('liftR').x;
    } else {
      s.show ||= this.show;
      s.bury ||= this.bury;
      s.jump ||= f.on.has('jump');
      s.run ||= f.on.has('run') && !s.eat;
      s.dx += v('look').x * PAD_TUNE.lookX * .03 * this.settings.speed;
      s.dy -= v('look').y * PAD_TUNE.lookY * .03 * this.settings.speed * (this.settings.invert ? -1 : 1);
      s.zoom += (+f.on.has('zoomOut') - +f.on.has('zoomIn')) * .12;
    }
  }
}
