import type { AquaAudio } from '../AquaAudio';
import type { CrabController } from '../CrabController';
import type { CrabRig } from '../CrabRig';
import type { AquariumWorld } from '../AquariumWorld';
import type { GrabSystem, Prop } from '../AquaGrab';
import { houseClock } from '../AquaHomeTime';
import { SUMP } from '../AquariumStand';
import { FALL_TUNE } from '../AquaFall';
import { distanceGain } from '../../audio/SoundBank';
import { bodyVoice, MUSIC_AUDIO, STEP_AUDIO } from './size';
import type { WaterMotion } from './WaterMotion';
import { AIR_TUNE, type AirSystem } from '../AquaAir';

export function waterMix(eyeY: number, waterY: number) {
  const t = Math.max(0, Math.min(1, .5 + (waterY - eyeY) / .48));
  return t * t * (3 - 2 * t);
}

function surface(c: CrabController, w: AquariumWorld, m: string = w.surfaceMaterial(c.x, c.y, c.z)) {
  switch (m) {
    case 'soil': return 'sand';
    case 'acrylic': case 'pipe': return 'plastic';
    case 'opaque': case 'deck': case 'none': return 'floor';
    default: return m;
  }
}

// 多脚の接地を一音で代表する。半分の頻度でも同じ側・同じ脚ばかりを拾わない。
function stepSurface(rig: CrabRig, c: CrabController, w: AquariumWorld, step: number) {
  const first = Math.floor(step / 2);
  for (let side = 0; side < 2; side++) {
    const offset = ((step + side) % 2) * 4;
    for (let i = 0; i < 4; i++) {
      const mat = rig.footMaterial(offset + (first + i) % 4);
      if (mat && mat !== 'none') return surface(c, w, mat);
    }
  }
  return surface(c, w);
}

// 描画側が drainEvents する直前に読む。物理・移動・イベントの所有権を変えない。
export class CrabSoundscape {
  private stride = 0;
  private phase = 0;
  private elapsed = 0;
  private next = 0;
  private nextListen = 0;
  private readonly npcSteps = new WeakMap<CrabController, number>();
  private material = '';
  private hands: { empty: boolean; prop?: Prop; velocity: number; distance: number }[] = [
    { empty: false, velocity: 0, distance: 0 }, { empty: false, velocity: 0, distance: 0 },
  ];
  constructor(private audio: AquaAudio, private motion: WaterMotion, private air: AirSystem) {}

  // 直前に持った物だけを追い、落下中の速さと実際の接触を使う。
  hand(grab: GrabSystem, side: 0 | 1, dt: number) {
    const a = this.audio;
    if (!a.useClips || !a.ready || a.prefs.muted || !a.prefs.volume) return;
    const hand = this.hands[side], pan = side ? -.28 : .28;
    if (hand.empty && grab.state === 'idle') a.clawSample(side ? 'L' : 'R', true, .31, pan);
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
          a.cue('drop', (.16 + .32 * weight) * Math.min(1, hand.velocity), pan,
            bodyVoice(a.shape?.().radius ?? .267, p.mass).pitch);
        if (p.contact || p.held || hand.distance > 8 || !p.awake) hand.prop = undefined;
        hand.velocity = -p.v[1];
      }
    }
    a.bank!.loop('drag', drag, 'sfx', side ? 'dragL' : 'dragR', pan);
  }

  update(c: CrabController, w: AquariumWorld, time: number, hidden: boolean, danger: boolean, yaw: number,
         eye: readonly number[], npcs: ReadonlyMap<unknown, { ctrl: CrabController; rig: CrabRig }>, rig: CrabRig) {
    const a = this.audio;
    if (!a.ready || a.prefs.muted || !a.prefs.volume) return;
    const b = a.bank!;
    const tank = c.region === 'tank';
    if (b.ctx.currentTime >= this.nextListen) {
      this.nextListen = b.ctx.currentTime + .05;
      b.follow(distanceGain(eye, c.x, c.y + c.radius, c.z));
      const wet = waterMix(eye[1], w.waterLevelAt(eye[0], eye[1], eye[2]));
      b.underwater(wet);
      b.musicLevel(MUSIC_AUDIO.air + (1 - MUSIC_AUDIO.air) * wet);
      const pump = this.air.pump, s = this.air.stone.p;
      const pan = (x: number, z: number) => ((x-eye[0])*Math.cos(yaw) - (z-eye[2])*Math.sin(yaw)) /
        (1 + Math.hypot(x-eye[0], z-eye[2]));
      a.setAir(pump.vib * AIR_TUNE.hum * distanceGain(eye, pump.x, pump.y, pump.z, 5),
        this.air.curK * AIR_TUNE.hum * distanceGain(eye, s[0], s[1], s[2], 6),
        pan(pump.x, pump.z), pan(s[0], s[2]), Math.min(1, pump.air / Math.max(.1, AIR_TUNE.flowMax)));
      if (a.useClips) {
        this.motion.listen(a, w, eye, yaw, wet, b.ctx.currentTime);
        const paired = !!a.prefs.mix.ambience && tank && !!b.library.underwater && !!b.library.tank;
        const level = hidden && b.library.hide ? .12 : .36;
        // 水際を行き来してもループの位相を保つ。2本の電力の和を一定にする。
        b.loop('tank', paired ? level * Math.sqrt(1 - wet) : 0, 'ambience', 'surface', 0, paired);
        b.loop('underwater', paired ? level * Math.sqrt(wet) : 0, 'ambience', 'submerged', 0, paired);
      }
    }
    if (!a.useClips) return;
    const { level: size, pitch: rate } = bodyVoice(c.radius);
    // 多脚の一群をまとめる。回数を変更しても、静止中に位相が飛んで発音しない。
    this.elapsed += Math.max(0, c.stridePhase - this.phase) * STEP_AUDIO.frequency;
    this.phase = c.stridePhase;
    const step = Math.floor(this.elapsed / Math.PI);
    if (step !== this.stride && c.speed > .05 && (c.grounded || c.climbing)) {
      const action = c.climbing ? 'climb' : c.state === 'run' ? 'run' : 'walk';
      const id = action + '-' + stepSurface(rig, c, w, step);
      const sand = id === 'walk-sand' || id === 'run-sand';
      const level = sand ? (.18 + Math.min(.14, c.speed * .038)) * (.80 + .32 * Math.random())
        : .12 + Math.min(.18, c.speed * .05);
      a.cue(id, level * size * STEP_AUDIO.level, step % 2 ? .14 : -.14, rate, 'sfx', STEP_AUDIO.spread);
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
    a.warm('shut');
    a.warm('walk-sand');
    let nearby = 0;
    for (const {ctrl: other, rig: otherRig} of npcs.values()) {
      if (other.speed < .05 || !other.grounded || other === c) continue;
      const v = distanceGain(eye, other.x, other.y + other.radius, other.z);
      if (v < .15) continue;
      const phase = Math.floor(other.stridePhase * STEP_AUDIO.frequency / Math.PI);
      if (phase !== this.npcSteps.get(other)) {
        this.npcSteps.set(other, phase);
        const voice = bodyVoice(other.radius);
        a.cue('walk-' + stepSurface(otherRig, other, w, phase), v * .16 * voice.level * STEP_AUDIO.level,
          ((other.x-eye[0])*Math.cos(yaw)-(other.z-eye[2])*Math.sin(yaw))/6, voice.pitch, 'world', STEP_AUDIO.spread);
      }
      if (++nearby === 3) break;
    }
    const clock = houseClock(time);
    const dark = clock.minute < 360 || clock.minute > 1110;
    const room = c.region === 'room';
    const water = eye[1] < w.waterLevelAt(eye[0], eye[1], eye[2]);
    const pipe = c.region === 'drain' || c.region === 'return';
    const bed = hidden ? 'hide' : pipe ? 'pipe' : water ? 'underwater' :
      c.region === 'stand' ? 'nook' : room ? (dark ? 'night' : 'room') : 'tank';
    const layer = b.library[bed] ? bed : tank ? 'tank' : bed;
    const paired = tank && b.library.underwater && b.library.tank;
    b.loop(layer, !a.prefs.mix.ambience || (paired && layer !== 'hide') ? 0 : .32, 'ambience', 'bed');
    const outside = clock.weather === '雨' ? 'rain' : dark ? 'insects' : clock.weather === '晴れ' ? 'birds' : 'wind';
    b.loop(outside, a.prefs.mix.ambience && room && !hidden ? .16 : 0, 'ambience', 'outside');
    const music = danger ? 'danger' : dark ? 'evening' : room ? 'exploreRoom' : water ? 'exploreWater' : 'daily';
    a.music(a.trial || (!danger && tank && !b.library[music]) ? 'daily' : music);

    // 既存の配置とポンプの減速を参照。近い発音中の設備だけ遮蔽を粗く調べる。
    const s = w.stand;
    const source = (id: string, x: number, y: number, z: number) => {
      if (!b.library[id] || !a.prefs.mix.ambience) { b.loop(id, 0); return; }
      const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
      const distance = Math.hypot(dx, dy, dz);
      const fall = id === 'waterfall';
      const flow = fall ? Math.min(1.3, FALL_TUNE.flow) : 1;
      let level = (fall ? .42 : id === 'filter' ? .25 : .19) * s.power.pumpK * flow *
        distanceGain(eye, x, y, z, fall ? 4.5 : 3.5);
      if (distance >= 24) level = 0;
      if (level > .001 && distance > 1) {
        for (let n = 1; n <= 5; n++) {
          const u = n / 6;
          if (w.contactSolid(eye[0] + dx * u, eye[1] + dy * u, eye[2] + dz * u) < 0) {
            level *= .38;
            break;
          }
        }
      }
      // 遠くの微かな機械音で、手元のきしみや引きずりの枠を占有しない。
      if (!fall) level *= Math.min(1, Math.max(0, (level - .006) / .01));
      b.loop(id, level, 'ambience', id, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (1 + distance),
        false, fall ? 1 : .8 + .2*s.power.pumpK);
    };
    const fall = w.waterfall.bottom;
    source('waterfall', fall[0], fall[1], fall[2]);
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
