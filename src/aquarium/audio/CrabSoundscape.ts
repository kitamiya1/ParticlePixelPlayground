import type { AquaAudio } from '../AquaAudio';
import type { CrabController } from '../CrabController';
import type { AquariumWorld } from '../AquariumWorld';
import type { GrabSystem, Prop } from '../AquaGrab';
import { houseClock } from '../AquaHomeTime';
import { SUMP } from '../AquariumStand';

function surface(c: CrabController, w: AquariumWorld) {
  const m = w.surfaceMaterial(c.x, c.y, c.z);
  switch (m) {
    case 'soil': return 'sand';
    case 'acrylic': case 'pipe': return 'plastic';
    case 'opaque': case 'deck': case 'none': return 'floor';
    default: return m;
  }
}

// 描画側が drainEvents する直前に読む。物理・移動・イベントの所有権を変えない。
export class CrabSoundscape {
  private stride = 0;
  private phase = 0;
  private elapsed = 0;
  private next = 0;
  private material = '';
  private hands: { empty: boolean; prop?: Prop; velocity: number; distance: number }[] = [
    { empty: false, velocity: 0, distance: 0 }, { empty: false, velocity: 0, distance: 0 },
  ];
  constructor(private audio: AquaAudio) {}

  // 直前に持った物だけを追い、落下中の速さと実際の接触を使う。
  hand(grab: GrabSystem, side: 0 | 1, dt: number) {
    const a = this.audio;
    if (!a.useClips || !a.ready || a.prefs.muted || !a.prefs.volume) return;
    const hand = this.hands[side], pan = side ? -.28 : .28;
    if (hand.empty && grab.state === 'idle') a.cue('open', .18, pan);
    hand.empty = grab.state === 'empty';
    const held = grab.holding;
    if (held) {
      hand.prop = held;
      hand.distance = 0;
      hand.velocity = 0;
    }
    const p = hand.prop;
    let drag = 0;
    if (p) {
      const weight = Math.min(1, Math.sqrt(p.mass));
      if (held && p.contact) drag = Math.min(.45, Math.hypot(p.v[0], p.v[2]) * (.16 + .3 * weight));
      if (!held) {
        hand.distance += Math.hypot(...p.v) * dt;
        if (p.contact && !p.held && hand.velocity > .25 && hand.distance > .01)
          a.cue('drop', (.16 + .32 * weight) * Math.min(1, hand.velocity), pan, 1.12 - .27 * weight);
        if (p.contact || p.held || hand.distance > 8 || !p.awake) hand.prop = undefined;
        hand.velocity = -p.v[1];
      }
    }
    a.bank!.loop('drag', drag, 'sfx', side ? 'dragL' : 'dragR', pan);
  }

  update(c: CrabController, w: AquariumWorld, time: number, hidden: boolean, danger: boolean, yaw: number) {
    const a = this.audio;
    if (!a.useClips || !a.ready || a.prefs.muted || !a.prefs.volume) return;
    const b = a.bank!;
    const size = Math.min(1.7, Math.max(.55, c.radius / .18));
    const rate = 1 / Math.pow(size, .25);
    // 多脚の一群をまとめる。回数を変更しても、静止中に位相が飛んで発音しない。
    this.elapsed += Math.max(0, c.stridePhase - this.phase) * a.stepFrequency;
    this.phase = c.stridePhase;
    const step = Math.floor(this.elapsed / Math.PI);
    if (step !== this.stride && c.speed > .05 && (c.grounded || c.climbing)) {
      const action = c.climbing ? 'climb' : c.state === 'run' ? 'run' : 'walk';
      const id = action + '-' + surface(c, w);
      const sand = id === 'walk-sand' || id === 'run-sand';
      const level = sand ? (.18 + Math.min(.14, c.speed * .038)) * (.80 + .32 * Math.random())
        : .12 + Math.min(.18, c.speed * .05);
      a.cue(id, level * size, step % 2 ? .14 : -.14, rate);
    }
    this.stride = step;
    for (const e of c.events) {
      const id = e.kind === 'land' ? 'land-' + surface(c, w) : e.kind;
      a.cue(id, (.18 + .35 * Math.min(1, e.power)) * size, 0, rate);
      if (id === 'enterWater' && e.power > .7) a.cue('splash', .2 * e.power);
      if (id === 'exitWater') a.cue('drip', .14);
      if (id === 'fill' && e.power <= .25) a.cue('sandFall', .12);
      if (id === 'dig' && e.power > .7) a.cue('scoop', .14);
    }
    if (b.ctx.currentTime < this.next) return;
    this.next = b.ctx.currentTime + .25;
    b.underwater(c.submerged);
    const clock = houseClock(time);
    const dark = clock.minute < 360 || clock.minute > 1110;
    const room = c.region === 'room';
    const water = c.submerged > .5;
    const pipe = c.region === 'drain' || c.region === 'return';
    const bed = hidden ? 'hide' : pipe ? 'pipe' : water ? 'underwater' :
      c.region === 'stand' ? 'nook' : room ? (dark ? 'night' : 'room') : 'tank';
    const tank = c.region === 'tank' && !hidden && !pipe;
    const layer = b.library[bed] ? bed : tank ? 'tank' : bed;
    b.loop(layer, layer === 'tank' ? .32 * (1 - .45 * c.submerged) : .32, 'ambience', 'bed');
    const outside = clock.weather === '雨' ? 'rain' : dark ? 'insects' : clock.weather === '晴れ' ? 'birds' : 'wind';
    b.loop(outside, room && !hidden ? .16 : 0, 'ambience', 'outside');
    const music = danger ? 'danger' : dark ? 'evening' : room ? 'exploreRoom' : water ? 'exploreWater' : 'daily';
    a.music(a.trial || (!danger && tank && !b.library[music]) ? 'daily' : music);

    // 既存の配置とポンプの減速を参照。近い発音中の設備だけ遮蔽を粗く調べる。
    const s = w.stand;
    const source = (id: string, x: number, y: number, z: number) => {
      if (!b.library[id]) return;
      const dx = x - c.x, dy = y - c.y - c.radius, dz = z - c.z;
      const distance = Math.hypot(dx, dy, dz);
      let level = .4 * s.power.pumpK * Math.max(0, 1 - distance / 16) ** 2;
      if (level > .001 && distance > 1) {
        for (let n = 1; n <= 5; n++) {
          const u = n / 6;
          if (w.contactSolid(c.x + dx * u, c.y + c.radius + dy * u, c.z + dz * u) < 0) {
            level *= .38;
            break;
          }
        }
      }
      b.loop(id, level, 'ambience', id, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (1 + distance));
    };
    const drain = s.drain.pts[s.drain.pts.length - 1];
    if (b.library.flow) source('flow', s.outlet[0], s.outlet[1], s.outlet[2]);
    else b.loop('flow', 0);
    if (drain) source('waterfall', drain[0], drain[1], drain[2]);
    const filter = SUMP.chambers[2];
    source('filter', (filter.x0 + filter.x1) / 2, filter.level, (SUMP.minZ + SUMP.maxZ) / 2);
    const pump = s.pumpHousing;
    source('return', (pump.min[0] + pump.max[0]) / 2, pump.max[1], (pump.min[2] + pump.max[2]) / 2);
    if (c.speed > .05 && (c.grounded || c.climbing)) {
      const material = surface(c, w);
      if (material !== this.material) {
        this.material = material;
        b.warm('walk-' + material);
      }
    }
  }
}
