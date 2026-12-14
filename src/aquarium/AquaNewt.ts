import { clamp, mulberry32 } from '../core/math';
import { brightResponse } from './AquaLighting';
import { AmphibiousContact, AmphibiousMotion, nextBreathingPhase, type AmphibiousBody, type BodySphere } from './AmphibiousMotion';
import { CREATURE_SIZE } from './AquaCreatureSize';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import { freshRadius, type Critter, type FreshLife } from './AquaFresh';
import type { TankPopulation } from './AquaPopulation';
import type { Prop } from './AquaGrab';
import { AmphibianGrip } from './AmphibianGrip';
import type { Threat } from './AquaLife';
import type { PlantField } from './AquaPlants';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';

export const NEWT_TUNE = { walkSpeed: .18, swimSpeed: .48, airTime: 36, struggle: 1 };
export const NEWT_BODY = { half: .33, width: .057, height: .045, clearance: .066 };
// newtModel の頭・胴・先細りの尾。各点は描画と同じ位相で横に曲がる。
const newtSpheres: readonly BodySphere[] = [
  [0,0,.101,.052], [0,0,.025,.048], [0,.002,.166,.042],
  [0,.007,.252,.054], [-.042,.021,.251,.021], [.042,.021,.251,.021], [0,.003,.301,.030],
  [0,0,-.039,.035], [0,.006,-.103,.029], [0,.008,-.158,.026],
  [0,.008,-.205,.024], [0,.006,-.249,.020], [0,.005,-.288,.016], [0,.004,-.32,.010],
];
/**
 * 体のくねりと歩様。walk / swim / tailSwim / wave / stride は従来の形（?newt=old の頂点シェーダー）も使う。
 * 歩く（2026-12-14 実機レビュー：体と脚が固まったまま進んで見えた）：
 * - strideLen：1 周期（四肢が 1 回ずつ踏み替える）で進む距離（体の大きさ 1 あたり）。歩いている間の位相は進んだ距離から進める
 *   （NewtRig の足が地面に止まって見える）
 * - walkAmp / walkMid / walkSpan：肩と腰が胴の中ほどと逆の側へ振れる定在波（C 字に左右交互に曲がる。サンショウウオ類の歩き）の大きさ・
 *   中ほどの位置（体の軸の座標 z / half）・中ほどから肩・腰までの距離。walkTail：尾が遅れて続く波
 */
export const NEWT_GAIT = { tailStart: .76, tailSpan: 1.76, wave: 4, walk: .018, swim: .018, tailSwim: .093, stride: .036,
  strideLen: .094, walkAmp: .009, walkMid: .34, walkSpan: .30, walkTail: .022 };
function bend(f: AmphibiousBody, z: number) {
  const axis = z / NEWT_BODY.half, g = NEWT_GAIT;
  const weight = clamp((g.tailStart - axis) / g.tailSpan, 0, 1);
  const walk = Math.max(-f.activity, 0), swim = Math.max(f.activity, 0);
  // 泳ぐ：頭から尾へ進む波（尾ほど大きい）
  const wave = weight * (g.swim + g.tailSwim * weight) * swim * Math.sin(f.phase + axis * g.wave);
  // 歩く：sin(phase) = 1（右前・左後ろの肢が前へ出きる。stride）で胴の中ほどが右（+x）、肩・腰が左。尾は遅れて続く
  const q = Math.min(((axis - g.walkMid) / g.walkSpan) ** 2, 2.2);
  const stand = walk * (g.walkAmp * (1 - 2 * q) * Math.sin(f.phase) + g.walkTail * weight * weight * Math.sin(f.phase - 1.4 + axis * g.wave));
  return wave + stand;
}
function stride(f: AmphibiousBody, side: number, fore: boolean) {
  const phase = f.phase + (side * (fore ? 1 : -1) > 0 ? 0 : Math.PI);
  return NEWT_GAIT.stride * Math.sin(phase) * Math.max(-f.activity,0);
}
export const NEWT_CONTACT = {
  clearance: NEWT_BODY.clearance, spheres: newtSpheres, bend, stride,
  bendReach: NEWT_GAIT.swim + NEWT_GAIT.tailSwim,
  // 実際のスキンの足裏中心。後肢は骨盤の少し前で支持する。
  feet: [[.068,-.066,.221],[.074,-.066,.044]],
} as const;
export const NEWT_STATES = { walk: '四足歩行', swim: '遊泳', rise: '呼吸へ浮上', breathe: '水面で呼吸', dive: '潜水', shore: '上陸', enter: '入水', hide: '物陰へ移動', rest: '休息', hunt: '探餌', bite: '食いつき', flee: '逃走' };
type Mode = keyof typeof NEWT_STATES;
export interface NewtSave {
  id: string; x: number; y: number; z: number; heading: number; pitch: number; phase: number;
  state: Mode; timer: number; air: number; tx: number; tz: number; satiated: number;
}
export interface Newt extends NewtSave {
  foodRetry: number;
  contact: AmphibiousContact;
  debug: boolean; size: number; activity: number; marking: number; held: boolean; clock: SimClock;
}
const starts = ['walk', 'swim', 'rise', 'shore', 'enter', 'rest'] as const;
type Home = { fid: string; x: number; z: number; heading: number; size: number; state: Mode };
const angle = Math.PI * 2;

export class NewtLife {
  readonly animals: Newt[] = [];
  readonly motion: AmphibiousMotion;
  private rng = mulberry32(5571);
  private frame = 0;
  private saveTime = 0;
  constructor(readonly world: AquariumWorld, private readonly light: (x: number, y: number, z: number) => number, private readonly population: TankPopulation) {
    this.motion = new AmphibiousMotion(world, NEWT_CONTACT);
    const homes: Home[] = [
      { fid: 'newt:adult1', x: -3.8, z: -1.7, heading: .8, state: 'walk', size: 1 },
      { fid: 'newt:adult2', x: 3, z: 1.85, heading: -.8, state: 'shore', size: 1 },
    ];
    homes.length = Math.min(homes.length, population.count('newt'));
    applyLayoutTo(homes, h => h.fid, (h, id) => {
      const y = this.motion.top(h.x, h.z), size = h.size * CREATURE_SIZE.newt;
      return registerField({ id, parent: 'tank:home', localToParent: true, kind: 'newt', label: 'アカハライモリの出現地点', cat: '生き物', adapter: 'static',
        box: { min: [h.x - .12 * size, y, h.z - NEWT_BODY.half * size], max: [h.x + .12 * size, y + .11 * size, h.z + NEWT_BODY.half * size] },
        ops: { move: [true,false,true], rot: [false,true,false], dup: true, del: true },
        attrs: [{ key: 'size', label: '成体の大きさ', kind: 'num', def: 1, min: .5, max: 2, step: .05 },
          { key: 'start', label: '初期行動', kind: 'enum', def: starts.findIndex(s => s === h.state),
            options: starts.map((s, i) => [i, NEWT_STATES[s]]) }] });
    }, (h, xf, id) => ({ ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      size: clamp(attrOf(id, 'size', 1), .5, 2), state: starts[attrOf(id, 'start', starts.findIndex(s => s === h.state))] ?? 'walk' }));
    for (const h of homes) this.spawn(h.x, h.z, h.size, h.fid, h.heading, h.state, false);
  }

  active(f: Newt) { return f.debug || this.population.allows('newt'); }
  place(f: Newt, x: number, z: number) {
    if (f.held) return false;
    const y = this.motion.placement(f, x, z);
    if (y === undefined) return false;
    Object.assign(f, { x, y, z, pitch: 0, contact: new AmphibiousContact(), tx: x + Math.sin(f.heading), tz: z + Math.cos(f.heading) });
    return true;
  }
  spawn(x: number, z: number, size: number, id: string, heading: number, state: Mode = 'walk', debug = true) {
    let hash = 2166136261;
    for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const f: Newt = { id, debug, get size() { return size * CREATURE_SIZE.newt; }, state, x, y: 0, z, heading, pitch: 0, phase: this.rng() * angle, contact: new AmphibiousContact(),
      activity: 0, tx: x, tz: z, timer: 4, air: NEWT_TUNE.airTime * (.22 + this.rng() * .56), satiated: 0,
      foodRetry: 0, marking: mulberry32(hash)(), held: false, clock: new SimClock() };
    if (!(debug ? this.place(f, x, z) : this.motion.recover(f, (px, pz) => this.place(f, px, pz)))) return null;
    if (state === 'shore' || state === 'enter') this.target(f, state);
    this.animals.push(f);
    return f;
  }
  remove(f: Newt) { const i = this.animals.indexOf(f); if (i >= 0) this.animals.splice(i, 1); }
  snapshot(): NewtSave[] {
    return this.animals.filter(f => !f.debug).map(({id,x,y,z,heading,pitch,phase,state,timer,air,tx,tz,satiated}) =>
      ({id,x,y,z,heading,pitch,phase,state,timer,air,tx,tz,satiated}));
  }
  restore(rows: NewtSave[]) {
    const saved = new Map(rows.map(s => [s.id,s]));
    for (const f of this.animals) {
      const s = saved.get(f.id);
      if (s && this.motion.canRestore(f,s)) {
        Object.assign(f,s,{activity:0,foodRetry:0,contact:new AmphibiousContact()});
      }
      else this.motion.recover(f, (x, z) => this.place(f, x, z));
    }
  }

  resize() {
    for (const f of this.animals) {
      if (!this.motion.fits(f, f.x, f.y, f.z, f.heading, f.pitch)) this.motion.recover(f, (x, z) => this.place(f, x, z));
    }
  }

  private target(f: Newt, state: Mode, plants?: PlantField, avoid?: number) {
    let best = -Infinity;
    const start = this.rng() * angle;
    const cover = state === 'hide' ? plants?.nearestStem([f.x,f.y,f.z], 1.8) : null;
    if (cover) { f.tx = cover.p[0]; f.tz = cover.p[2]; return; }
    f.tx = f.x; f.tz = f.z;
    for (let i = 0; i < 8; i++) {
      const a = start + i * angle / 8, d = 1 + this.rng() * .9;
      const x = f.x + Math.sin(a)*d, z = f.z + Math.cos(a)*d;
      if (!this.world.insideTank(x,z,NEWT_BODY.half * f.size)) continue;
      const floor = this.motion.top(x,z);
      let score = this.rng() * .25 - (avoid === undefined ? 0 : Math.max(0, Math.cos(a-avoid))*2);
      if (state === 'shore' || state === 'enter' || state === 'rise') score += this.motion.routeScore(state, floor, f.y);
      else if (state === 'hide') score -= this.light(x,floor+.08,z) + .3 * Math.min(1, this.world.hardSolid(x,floor+.08,z));
      else score -= .22 * Math.abs(floor - f.y);
      if (score > best) { best = score; f.tx = x; f.tz = z; }
    }
  }

  update(dt: number, threat: Threat, lamp: boolean | undefined, plants: PlantField, fresh: FreshLife, pellets: readonly Prop[], eatPellet: (p: Prop) => void) {
    this.frame++;
    for (const [i,f] of this.animals.entries()) {
      if (!this.active(f) || f.held) continue;
      const dist = Math.hypot(f.x-threat.x, f.y-threat.y, f.z-threat.z);
      const t = f.clock.step(dt, simTier(dist), i, this.frame);
      if (!t) continue;
      const bright = lamp === undefined ? brightResponse(this.light(f.x, f.y, f.z)) : Number(lamp);
      const r = NEWT_BODY.clearance * f.size, wet = f.y < TANK.waterY - .01;
      const { floor, supported: grounded } = this.motion.ground(f);
      f.air = wet ? f.air - t : NEWT_TUNE.airTime * .8;
      f.timer -= t;
      f.satiated = Math.max(0, f.satiated - t);
      f.foodRetry = Math.max(0, f.foodRetry - t);
      const breathing = nextBreathingPhase(f.state, f.y, f.air, f.timer);
      if ((threat.speed ?? 0) > .24 && dist < .92 && f.state !== 'flee') {
        f.state = 'flee'; f.timer = 1;
        const a = Math.atan2(f.x-threat.x, f.z-threat.z);
        f.tx = f.x + 2*Math.sin(a); f.tz = f.z + 2*Math.cos(a);
        if (grounded && wet) stir('creatureKick', f.x, floor, f.z, .55);
      } else if (breathing === 'breathe') {
        f.state = 'breathe'; f.timer = .85; f.air = NEWT_TUNE.airTime * (.8 + this.rng() * .4);
      } else if (breathing === 'dive') {
        f.state = 'dive'; f.timer = 6; this.target(f, 'swim');
      } else if (breathing === 'rise') {
        f.state = 'rise'; f.timer = 4; this.target(f, 'rise');
      } else if (f.state !== 'rise' && f.state !== 'breathe' && f.timer <= 0) {
        const last = f.state, p = this.rng();
        f.state = last === 'hide' ? 'rest' : !wet ? (p < .72 ? 'enter' : 'walk')
          : p < .24 ? 'shore' : p < .32 + .32*bright ? 'hide' : p < .78 ? 'swim' : 'walk';
        f.timer = (f.state === 'rest' ? 1.5 + 4.5*bright : 3) + this.rng()*3;
        this.target(f, f.state, plants);
      }
      // Food is selected from the live lists so two newts cannot take the same bite.
      let prey: Critter | undefined, pellet: Prop | undefined;
      if (f.satiated === 0 && !f.foodRetry && wet && ['walk','swim','hide','rest','hunt','bite'].includes(f.state)) {
        let nearest = (1.15 - .45*bright) * f.size;
        const consider = (x: number,y: number,z: number) => {
          const d = Math.hypot(f.x-x,f.y-y,f.z-z);
          if (d >= nearest) return false;
          nearest = d; f.tx = x; f.tz = z; return true;
        };
        for (const p of pellets) if (!p.held && consider(p.p[0],p.p[1],p.p[2])) pellet=p;
        for (const list of [fresh.mayflies, fresh.planaria]) for (const c of list) {
          if (fresh.active(c) && !c.eat && !fresh.caught.has(c) && c.state !== 'hidden' &&
              freshRadius(c) <= NEWT_BODY.width * f.size && consider(c.x,c.y,c.z)) { prey=c; pellet=undefined; }
        }
        if (pellet || prey) {
          f.state = nearest < NEWT_BODY.half * f.size * 1.65 ? 'bite' : 'hunt'; f.timer = .7;
        }
      }
      const state = f.state;
      let swimY: number | undefined;
      if (state === 'rise' || state === 'breathe') swimY = TANK.waterY - .022;
      if (state === 'dive') swimY = floor + r;
      if (state === 'swim' || (wet && state === 'flee')) swimY = Math.min(TANK.waterY - .09, floor + r + .32);
      if (prey || pellet) swimY = prey ? prey.y + .02 : pellet!.p[1];
      const speed = state === 'rest' || state === 'breathe' ? 0 : state === 'bite' || state === 'flee' ? 1.25
        : state === 'rise' || state === 'dive' ? .27 : state === 'swim' || state === 'hunt' ? NEWT_TUNE.swimSpeed : NEWT_TUNE.walkSpeed * (1.55 - .55*bright);
      f.activity = state === 'rest' || state === 'breathe' ? .035 : swimY !== undefined && (!grounded || state !== 'hunt') ? .95 : -.76;
      // 歩く間の位相は、進んだ距離（と向きを変えた分）から進める（1 周期 = strideLen。足が地面に止まって見える）。泳ぐ・休む間は時間で
      const walking = f.activity < 0, px = f.x, pz = f.z, ph = f.heading;
      if (!walking) f.phase = (f.phase + t * (speed ? 3.2 + speed*7 : .9)) % angle;
      this.motion.move(f,t,f.tx,f.tz,speed,swimY,state === 'breathe' ? .32 : undefined);
      if (walking) {
        const turn = Math.abs(Math.atan2(Math.sin(f.heading - ph), Math.cos(f.heading - ph)));
        f.phase = (f.phase + angle * (Math.hypot(f.x - px, f.z - pz) + .06 * turn * f.size) / (NEWT_GAIT.strideLen * f.size)) % angle;
      }
      if (state === 'bite' && (pellet || prey)) {
        const jaw = NEWT_BODY.half * f.size * .84;
        const mx = f.x + Math.sin(f.heading)*jaw*Math.cos(f.pitch), mz = f.z + Math.cos(f.heading)*jaw*Math.cos(f.pitch);
        const p = pellet?.p ?? [prey!.x,prey!.y,prey!.z];
        if (Math.hypot(mx-p[0],f.y+Math.sin(f.pitch)*jaw-p[1],mz-p[2]) < .14*f.size &&
            this.world.solid((mx+p[0])/2, (f.y+p[1])/2+.02, (mz+p[2])/2) >= -.01) {
          if (pellet) eatPellet(pellet); else fresh.eaten(prey!);
          f.satiated = 18; f.state = 'rest'; f.timer = .55;
        }
      } else if ((state === 'shore' && f.y > TANK.waterY + .07) || (state === 'enter' && f.y < TANK.waterY - .12) || (state === 'dive' && grounded) || (state === 'swim' && !wet)) {
        f.state = 'walk'; f.timer = 2;
      } else if (Math.hypot(f.tx-f.x,f.tz-f.z) < .08 && speed && f.timer > .6 && state !== 'rise' && state !== 'dive') {
        f.timer = .55;
      } else if (state === 'rise' && f.timer <= 0) {
        this.target(f,'rise'); f.timer = 1.8;
      }
      const moving = f.state !== 'rest' && f.state !== 'breathe';
      if (f.contact.recovery.watch(f,t,moving,.045*f.size,state === 'rise' || state === 'dive')) {
        const avoid = Math.atan2(f.tx-f.x,f.tz-f.z);
        if (state === 'hunt' || state === 'bite') { f.foodRetry = 4; f.state = wet ? 'swim' : 'walk'; }
        this.target(f,f.state,undefined,avoid);
        f.timer = Math.max(f.timer,2);
      }
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.animals.some(f => !f.debug && this.active(f));
  }
}

export class NewtGrip extends AmphibianGrip<Newt> {
  constructor(life: NewtLife, animal: Newt) {
    super(life, animal, 'アカハライモリ', NEWT_BODY.width, () => NEWT_TUNE.struggle, f => {
      f.state = 'flee'; f.timer = 1.1;
      f.tx = f.x + Math.sin(f.heading)*2; f.tz = f.z + Math.cos(f.heading)*2;
    });
  }
}
