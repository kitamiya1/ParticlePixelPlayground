import { smoothstep } from '../core/math';

export const STROKE_TUNE = {
  kick: 1, interval: 1.15, glide: .52, floatPose: 1, bob: 1, ripples: 1,
};

/** Elapsed seconds within a pull / thrust / glide cycle; thrust is the change
 * in extension, so a coarse simulation tick still delivers the same impulse. */
export class FrogStroke {
  age = 0;
  period = 1;
  speed = 0;
  extension = 0;
  impulse = 0;
  wakeDistance = 0;
  private count = 0;
  private active = false;
  private foldedFrom = 0;

  step(dt: number, swimming: boolean, escape: boolean, marking: number, swimSpeed: number) {
    this.impulse = 0;
    this.speed *= Math.exp(-dt / (STROKE_TUNE.glide * (swimming ? 1 : .62)));
    if (!swimming) {
      this.active = false;
      this.extension *= Math.exp(-dt * 5);
      return;
    }
    const pull = escape ? .15 : .26, drive = escape ? .12 : .17;
    if (!this.active || this.age >= this.period) {
      this.age = this.active ? this.age - this.period : 0;
      this.foldedFrom = this.extension;
      this.active = true;
      const variation = .96 + .15 * Math.sin(++this.count * 2.4 + marking * 13);
      this.period = Math.max(pull + drive + .09,
        (Math.max(STROKE_TUNE.interval, pull + drive + STROKE_TUNE.glide) * variation) * (escape ? .72 : 1));
    }
    const before = this.age;
    this.age += dt;
    const push = smoothstep(pull, pull + drive, this.age);
    const delta = push - smoothstep(pull, pull + drive, before);
    this.speed += swimSpeed * (escape ? 2.95 : 2.15) * STROKE_TUNE.kick * delta;
    // The folding legs offer little area during recovery; the feet trail during the glide.
    this.extension = this.age < pull ? this.foldedFrom * (1 - smoothstep(0, pull, this.age))
      : push * (1 - .14 * smoothstep(pull + drive, this.period, this.age));
    if (before < pull + drive * .5 && this.age >= pull + drive * .5)
      this.impulse = STROKE_TUNE.kick * (escape ? 1.35 : 1);
  }
}
