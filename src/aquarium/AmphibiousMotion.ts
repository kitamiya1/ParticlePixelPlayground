import { clamp } from '../core/math';
import { currentAt } from './AquaCurrent';
import { TANK, type AquariumWorld } from './AquariumWorld';

/** +Z が頭。胴の高さ・歩幅を種ごとに与え、足場と水位から移動を解く。 */
export interface AmphibiousBody {
  x: number; y: number; z: number; heading: number; pitch: number; size: number;
}
export type WaterRoute = 'shore' | 'enter' | 'rise';
export type BreathingPhase = 'rise' | 'breathe' | 'dive';

/** A lung breather surfaces, holds its nostrils clear for a breath, then descends. */
export function nextBreathingPhase(state: string, y: number, air: number, timer: number): BreathingPhase | undefined {
  if (state === 'rise') return y >= TANK.waterY - .042 ? 'breathe' : undefined;
  if (state === 'breathe') return timer <= 0 ? 'dive' : undefined;
  if (state !== 'flee' && y < TANK.waterY - .01 && air <= 0) return 'rise';
}

export class AmphibiousMotion {
  private flow = [0, 0, 0];
  constructor(readonly world: AquariumWorld, readonly half: number, readonly clearance: number,
    private readonly glassContact = false) {}

  top(x: number, z: number) { return this.world.surfaceBelow(x, TANK.topY, z); }

  routeScore(route: WaterRoute, groundY: number, bodyY: number) {
    // An open water column is preferable to a ledge over a surfacing animal.
    if (route === 'rise') return -4 * (Math.max(0, groundY - bodyY) + Math.max(0, groundY - TANK.waterY + .2));
    const goal = TANK.waterY + (route === 'shore' ? .4 : -.65);
    return -Math.abs(groundY - goal);
  }

  move(f: AmphibiousBody, dt: number, tx: number, tz: number, speed: number, swimY?: number) {
    const dx = tx - f.x, dz = tz - f.z, distance = Math.hypot(dx, dz);
    const r = this.clearance * f.size, reach = this.half * f.size;
    if (distance > .025 && speed > 0) {
      const turn = Math.atan2(dx, dz) - f.heading;
      f.heading += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -dt * 5, dt * 5);
    }
    const sx = Math.sin(f.heading), sz = Math.cos(f.heading);
    const underwater = f.y < TANK.waterY, swimming = swimY !== undefined && underwater;
    const flow = underwater ? currentAt(f.x, f.y, f.z, this.flow) : [0, 0, 0];
    const drift = swimming ? .18 : .015;
    const step = Math.min(speed * dt, distance);
    let x = f.x + sx * step + flow[0] * drift * dt, z = f.z + sz * step + flow[2] * drift * dt;
    let wall = false;
    if (this.glassContact) {
      wall = this.world.panelSolid(x + sx * reach * .75, f.y, z + sz * reach * .75, 'tank') < r ||
          this.world.panelSolid(x, f.y, z, 'tank') < r;
      if (wall) { x = f.x; z = f.z; }
    } else if (!this.world.insideTank(x, z, reach)) return false;
    const floor = this.world.surfaceBelow(x, f.y + r + .10, z);
    const nose = this.world.surfaceBelow(x + reach * sx * .72, f.y + reach + r, z + reach * sz * .72);
    const slope = clamp(Math.atan2(nose - floor, reach * .72), -.8, .8);
    const supportY = floor + r / Math.cos(slope);
    const desiredY = Math.max(supportY, swimY ?? supportY);
    const rise = clamp(desiredY - f.y, -dt * 1.1, dt * (swimming ? 1 : .85));
    const y = f.y + rise;
    const free = swimY !== undefined && y > supportY + .04;
    const pitch = free ? clamp((desiredY - f.y) * 2.8, -.85, .85) : slope;
    // Check the trunk and snout at the proposed incline. A vertical wall cannot become a stair.
    const forward = reach * .79 * Math.cos(pitch);
    if (this.world.solid(x, y, z) < r * .24 ||
        this.world.solid(x + sx * forward, y + Math.sin(pitch) * reach * .79, z + sz * forward) < r * .14) {
      // Still allow a swimmer to rise or settle when its horizontal path is blocked.
      if (swimY !== undefined) {
        if (this.world.solid(f.x, y, f.z) > r * .4) f.y = y;
        // Beneath an overhang, keep a horizontal escape route while the rise is obstructed.
        else if (this.world.solid(x, f.y, z) > r * .7 &&
                 this.world.solid(x + sx * forward, f.y, z + sz * forward) > r * .45) {
          f.x = x; f.z = z;
          f.pitch *= Math.max(0, 1 - dt * 8);
        }
      }
      return false;
    }
    f.x = x; f.y = y; f.z = z;
    f.pitch += (pitch - f.pitch) * Math.min(1, dt * 9);
    return !wall;
  }
}
