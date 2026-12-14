import { clawSpring, GRIP_FORCE, HOLD_CTX, holdLimit, type GrabCreature, type HeldStep, type V3 } from './AquaGrab';
import type { AmphibiousBody, AmphibiousMotion } from './AmphibiousMotion';

interface GrippedAmphibian extends AmphibiousBody { held: boolean; phase: number; activity: number }

/** Each claw shares the same per-animal target, so the other claw sees the actual hold. */
export class AmphibianGrip<T extends GrippedAmphibian> implements GrabCreature {
  /** 生き物（長押し中の自動の把持の候補。GrabCreature.alive） */
  readonly alive = true;
  readonly grip = GRIP_FORCE * .55;
  readonly bonus = 0;
  readonly prey = true;
  private readonly velocity: V3 = [0,0,0];
  constructor(readonly life: { motion: AmphibiousMotion; active(f: T): boolean }, readonly animal: T,
    readonly name: string, private readonly width: number, private readonly struggle: () => number,
    private readonly release: (f: T) => void) {}
  get rb() { return this.width * this.animal.size; }
  /** 重さ（把持を保つつなぎで、カニと分け合う） */
  get mass() { return .11 * this.animal.size ** 3; }
  get p(): V3 { const f = this.animal; return [f.x,f.y,f.z]; }
  grabbable() { return this.life.active(this.animal); }
  nearest(from: readonly number[]) {
    if (this.animal.held || !this.grabbable()) return null;
    const p = this.p, d = Math.hypot(p[0]-from[0],p[1]-from[1],p[2]-from[2]) - this.rb;
    return d <= .35 ? {p,d: Math.max(0,d)} : null;
  }
  gripPoint() { return this.p; }
  aim() {}
  onGrab() {
    this.animal.held = true;
    this.animal.contact.planted = false;
    this.animal.contact.fallSpeed = 0;
    this.velocity.fill(0);
  }
  onRelease() {
    const f = this.animal;
    f.held = false; this.release(f);
  }
  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]): HeldStep {
    const f = this.animal, v = this.velocity, mass = this.mass, force: V3 = [0,0,0];
    // （2026-12-14：ばねの上限は腕の力。暴れても鋏から抜けず、腕の伸びの上限で重さの比に引き合う）
    const grip = Math.max(this.grip, HOLD_CTX.arm);
    const steps = Math.max(1,Math.ceil(dt*120)), t = dt/steps;
    this.life.motion.separate(f);
    let over = 0, stretch = 0;
    for (let i=1; i<=steps; i++) {
      const e = this.p.map((p,j) => a0[j]+(a1[j]-a0[j])*i/steps-p);
      const rv = v.map((u,j) => (a1[j]-a0[j])/Math.max(.001,dt)-u);
      over = Math.max(over,clawSpring(e[0],e[1],e[2],rv[0],rv[1],rv[2],mass,grip,force)/grip);
      stretch = Math.hypot(...e);
      const phase = (f.phase + t*17) % (2 * Math.PI);
      const kick = Math.sin(phase) * .85 * this.struggle() * f.size ** 2;
      v[0] += (force[0]+kick*Math.cos(f.heading))*t/mass;
      v[1] += (force[1]-.12*f.size**3)*t/mass;
      v[2] += (force[2]-kick*Math.sin(f.heading))*t/mass;
      const x=f.x+v[0]*t, y=f.y+v[1]*t, z=f.z+v[2]*t;
      const previousPhase=f.phase, previousActivity=f.activity;
      f.phase=phase; f.activity=1.25;
      if (this.life.motion.fits(f,x,y,z,f.heading,f.pitch)) { f.x=x; f.y=y; f.z=z; }
      else {
        if (!this.life.motion.fits(f,f.x,f.y,f.z,f.heading,f.pitch)) { f.phase=previousPhase; f.activity=previousActivity; }
        v.fill(0);
      }
    }
    const drag = holdLimit(a1, f, v, mass, undefined, (x,y,z) => this.life.motion.fits(f,x,y,z,f.heading,f.pitch));
    return {force,over,tugOver: over*Math.abs(Math.sin(f.phase)),stretch,done:false,drag};
  }
}
