import { clamp, mulberry32 } from '../core/math';
import { AmphibiousMotion, nextBreathingPhase } from './AmphibiousMotion';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import { livesHere, type Critter, type FreshLife } from './AquaFresh';
import { clawSpring, GRIP_FORCE, type GrabCreature, type Prop, type V3 } from './AquaGrab';
import type { Threat } from './AquaLife';
import type { PlantField } from './AquaPlants';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';

export const NEWT_TUNE = { walkSpeed: .18, swimSpeed: .48, airTime: 36, struggle: 1 };
export const NEWT_BODY = { half: .33, width: .057, height: .045, clearance: .066 };
export const NEWT_STATES = { walk: '四足歩行', swim: '遊泳', rise: '呼吸へ浮上', breathe: '水面で呼吸', dive: '潜水', shore: '上陸', enter: '入水', hide: '物陰へ移動', rest: '休息', hunt: '探餌', bite: '食いつき', flee: '逃走' };
type Mode = keyof typeof NEWT_STATES;
export interface NewtSave {
  id: string; x: number; y: number; z: number; heading: number; pitch: number; phase: number;
  state: Mode; timer: number; air: number; tx: number; tz: number; satiated: number;
}
export interface Newt extends NewtSave {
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
  constructor(readonly world: AquariumWorld, private readonly light: (x: number, y: number, z: number) => number) {
    this.motion = new AmphibiousMotion(world, NEWT_BODY.half, NEWT_BODY.clearance);
    const homes: Home[] = [
      { fid: 'newt:adult1', x: -3.8, z: -1.7, heading: .8, state: 'walk', size: 1 },
      { fid: 'newt:adult2', x: 3, z: 1.85, heading: -.8, state: 'shore', size: 1 },
    ];
    applyLayoutTo(homes, h => h.fid, (h, id) => {
      const y = this.motion.top(h.x, h.z);
      return registerField({ id, kind: 'newt', label: 'アカハライモリの出現地点', cat: '生き物', adapter: 'static',
        box: { min: [h.x - .12, y, h.z - .33], max: [h.x + .12, y + .11, h.z + .33] },
        ops: { move: [true,false,true], rot: [false,true,false], dup: true, del: true },
        attrs: [{ key: 'size', label: '成体の大きさ', kind: 'num', def: 1, min: .5, max: 2, step: .05 },
          { key: 'start', label: '初期行動', kind: 'enum', def: starts.findIndex(s => s === h.state),
            options: starts.map((s, i) => [i, NEWT_STATES[s]]) }] });
    }, (h, xf, id) => ({ ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      size: clamp(attrOf(id, 'size', 1), .5, 2), state: starts[attrOf(id, 'start', starts.findIndex(s => s === h.state))] ?? 'walk' }));
    for (const h of homes) this.spawn(h.x, h.z, h.size, h.fid, h.heading, h.state, false);
  }

  active(f: Newt) { return f.debug || livesHere('newt'); }
  place(f: Newt, x: number, z: number) {
    if (f.held || !this.world.insideTank(x, z, NEWT_BODY.half * f.size)) return false;
    const y = this.motion.top(x, z) + NEWT_BODY.clearance * f.size;
    if (y >= TANK.topY || this.world.solid(x, y, z) <= 0) return false;
    Object.assign(f, { x, y, z, pitch: 0, tx: x + Math.sin(f.heading), tz: z + Math.cos(f.heading) });
    return true;
  }
  spawn(x: number, z: number, size: number, id: string, heading: number, state: Mode = 'walk', debug = true) {
    let hash = 2166136261;
    for (const c of id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const f: Newt = { id, debug, size, state, x, y: 0, z, heading, pitch: 0, phase: this.rng() * angle,
      activity: 0, tx: x, tz: z, timer: 4, air: NEWT_TUNE.airTime * (.22 + this.rng() * .56), satiated: 0, marking: mulberry32(hash)(), held: false, clock: new SimClock() };
    if (!this.place(f, x, z)) return null;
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
      if (s && this.world.insideTank(s.x, s.z, NEWT_BODY.half * f.size) && this.world.solid(s.x,s.y,s.z) >= 0) Object.assign(f,s);
      else this.place(f,f.x,f.z);
    }
  }

  private target(f: Newt, state: Mode, plants?: PlantField) {
    let best = -Infinity;
    const start = this.rng() * angle;
    const cover = state === 'hide' ? plants?.nearestStem([f.x,f.y,f.z], 1.8) : null;
    if (cover) { f.tx = cover.p[0]; f.tz = cover.p[2]; return; }
    for (let i = 0; i < 8; i++) {
      const a = start + i * angle / 8, d = 1 + this.rng() * .9;
      const x = f.x + Math.sin(a)*d, z = f.z + Math.cos(a)*d;
      if (!this.world.insideTank(x,z,NEWT_BODY.half * f.size)) continue;
      const floor = this.motion.top(x,z);
      let score = this.rng() * .25;
      if (state === 'shore' || state === 'enter' || state === 'rise') score += this.motion.routeScore(state, floor, f.y);
      else if (state === 'hide') score -= this.light(x,floor+.08,z) + .3 * Math.min(1, this.world.hardSolid(x,floor+.08,z));
      else score -= .22 * Math.abs(floor - f.y);
      if (score > best) { best = score; f.tx = x; f.tz = z; }
    }
  }

  update(dt: number, threat: Threat, lamp: boolean, plants: PlantField, fresh: FreshLife, pellets: readonly Prop[], eatPellet: (p: Prop) => void) {
    this.frame++;
    for (const [i,f] of this.animals.entries()) {
      if (!this.active(f) || f.held) continue;
      const dist = Math.hypot(f.x-threat.x, f.y-threat.y, f.z-threat.z);
      const t = f.clock.step(dt, simTier(dist), i, this.frame);
      if (!t) continue;
      const r = NEWT_BODY.clearance * f.size, wet = f.y < TANK.waterY - .01;
      const floor = this.world.surfaceBelow(f.x, f.y + r, f.z);
      const grounded = f.y < floor + r + .075;
      f.air = wet ? f.air - t : NEWT_TUNE.airTime * .8;
      f.timer -= t;
      f.satiated = Math.max(0, f.satiated - t);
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
          : p < .24 ? 'shore' : p < (lamp ? .64 : .32) ? 'hide' : p < .78 ? 'swim' : 'walk';
        f.timer = (f.state === 'rest' ? (lamp ? 6 : 1.5) : 3) + this.rng()*3;
        this.target(f, f.state, plants);
      }
      // Food is selected from the live lists so two newts cannot take the same bite.
      let prey: Critter | undefined, pellet: Prop | undefined;
      if (f.satiated === 0 && wet && ['walk','swim','hide','rest','hunt','bite'].includes(f.state)) {
        let nearest = 1.15 * f.size;
        const consider = (x: number,y: number,z: number) => {
          const d = Math.hypot(f.x-x,f.y-y,f.z-z);
          if (d >= nearest) return false;
          nearest = d; f.tx = x; f.tz = z; return true;
        };
        for (const p of pellets) if (!p.held && consider(p.p[0],p.p[1],p.p[2])) pellet=p;
        for (const list of [fresh.mayflies, fresh.planaria]) for (const c of list) {
          if (fresh.active(c) && !c.eat && !fresh.caught.has(c) && c.state !== 'hidden' && consider(c.x,c.y,c.z)) { prey=c; pellet=undefined; }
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
        : state === 'rise' || state === 'dive' ? .27 : state === 'swim' || state === 'hunt' ? NEWT_TUNE.swimSpeed : NEWT_TUNE.walkSpeed * (lamp ? 1 : 1.55);
      f.activity = state === 'rest' || state === 'breathe' ? .035 : swimY !== undefined && (!grounded || state !== 'hunt') ? .95 : -.76;
      f.phase = (f.phase + t * (speed ? 3.2 + speed*7 : .9)) % angle;
      const moved = this.motion.move(f,t,f.tx,f.tz,speed,swimY);
      if (state === 'breathe') f.pitch += (.32 - f.pitch) * Math.min(1, t * 12);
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
      } else if ((!moved || Math.hypot(f.tx-f.x,f.tz-f.z) < .08) && speed && f.timer > .6 && state !== 'rise' && state !== 'dive') {
        f.timer = .55;
      } else if (state === 'rise' && (f.timer <= 0 || (!moved && f.timer > 2))) {
        this.target(f,'rise'); f.timer = 1.8;
      }
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.animals.some(f => !f.debug && this.active(f));
  }
}

/** Each claw shares the same per-animal target, so the other claw sees the actual hold. */
export class NewtGrip implements GrabCreature {
  readonly name = 'アカハライモリ';
  readonly grip = GRIP_FORCE * .55;
  readonly bonus = 0;
  readonly prey = true;
  private readonly velocity: V3 = [0,0,0];
  constructor(readonly life: NewtLife, readonly animal: Newt) {}
  get rb() { return NEWT_BODY.width * this.animal.size; }
  get p(): V3 { const f = this.animal; return [f.x,f.y,f.z]; }
  grabbable() { return this.life.active(this.animal); }
  nearest(from: readonly number[]) {
    if (this.animal.held || !this.grabbable()) return null;
    const p = this.p, d = Math.hypot(p[0]-from[0],p[1]-from[1],p[2]-from[2]) - this.rb;
    return d <= .35 ? {p,d: Math.max(0,d)} : null;
  }
  gripPoint() { return this.p; }
  aim() {}
  onGrab() { this.animal.held = true; this.velocity.fill(0); }
  onRelease() {
    const f = this.animal;
    f.held = false; f.state = 'flee'; f.timer = 1.1;
    f.tx = f.x + Math.sin(f.heading)*2; f.tz = f.z + Math.cos(f.heading)*2;
  }
  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const f = this.animal, v = this.velocity, mass = .11 * f.size ** 3, force: V3 = [0,0,0];
    const steps = Math.max(1,Math.ceil(dt*120)), t = dt/steps;
    let over = 0, stretch = 0;
    for (let i=1; i<=steps; i++) {
      const e = this.p.map((p,j) => a0[j]+(a1[j]-a0[j])*i/steps-p);
      const rv = v.map((u,j) => (a1[j]-a0[j])/Math.max(.001,dt)-u);
      over = Math.max(over,clawSpring(e[0],e[1],e[2],rv[0],rv[1],rv[2],mass,this.grip,force)/this.grip);
      stretch = Math.hypot(...e);
      f.phase = (f.phase + t*17) % angle; f.activity = 1.25;
      const kick = Math.sin(f.phase) * .85 * NEWT_TUNE.struggle;
      v[0] += (force[0]+kick*Math.cos(f.heading))*t/mass;
      v[1] += (force[1]-.12)*t/mass;
      v[2] += (force[2]-kick*Math.sin(f.heading))*t/mass;
      const x=f.x+v[0]*t, y=f.y+v[1]*t, z=f.z+v[2]*t;
      if (this.life.world.contactSolid(x,y,z)>this.rb*.55) { f.x=x; f.y=y; f.z=z; }
      else v.fill(0);
    }
    return {force,over,tugOver: over*Math.abs(Math.sin(f.phase)),stretch,done:false};
  }
}
