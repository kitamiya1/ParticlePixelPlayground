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

  fits(f: AmphibiousBody, x: number, y: number, z: number, heading: number, pitch: number) {
    const r = this.clearance * f.size, reach = this.half * f.size;
    if (y < TANK.floorY || y + r >= TANK.topY || !this.world.insideTank(x, z, r)) return false;
    const dx = Math.sin(heading) * reach * Math.cos(pitch), dz = Math.cos(heading) * reach * Math.cos(pitch);
    const dy = Math.sin(pitch) * reach;
    for (const a of [-.78, 0, .79]) {
      const px = x + a * dx, pz = z + a * dz;
      if (!this.world.insideTank(px, pz, r * .4) ||
          this.world.contactSolid(px, y + a * dy, pz) < r * (a === 0 ? .45 : .22)) return false;
    }
    return true;
  }

  placement(f: AmphibiousBody, x: number, z: number) {
    const r = this.clearance * f.size;
    const y = this.top(x, z) + r;
    for (const lift of [0, r * .55, r]) {
      if (this.fits(f, x, y + lift, z, f.heading, 0)) return y + lift;
    }
    return undefined;
  }

  recover(f: AmphibiousBody, place: (x: number, z: number) => boolean) {
    for (let ring = 0; ring <= 5; ring++) {
      for (let i = 0; i < (ring ? 8 : 1); i++) {
        const a = f.heading + i * Math.PI / 4;
        if (place(f.x + Math.sin(a) * ring * .4, f.z + Math.cos(a) * ring * .4)) return true;
      }
    }
    return false;
  }

  routeScore(route: WaterRoute, groundY: number, bodyY: number) {
    // An open water column is preferable to a ledge over a surfacing animal.
    if (route === 'rise') return -4 * (Math.max(0, groundY - bodyY) + Math.max(0, groundY - TANK.waterY + .2));
    const goal = TANK.waterY + (route === 'shore' ? .4 : -.65);
    return -Math.abs(groundY - goal);
  }

  move(f: AmphibiousBody, dt: number, tx: number, tz: number, speed: number, swimY?: number) {
    const dx = tx - f.x, dz = tz - f.z, distance = Math.hypot(dx, dz);
    const r = this.clearance * f.size, reach = this.half * f.size;
    let heading = f.heading;
    if (distance > .025 && speed > 0) {
      const turn = Math.atan2(dx, dz) - f.heading;
      const limit = dt * 5 / Math.sqrt(f.size);
      heading += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -limit, limit);
    }
    const sx = Math.sin(heading), sz = Math.cos(heading);
    const underwater = f.y < TANK.waterY, swimming = swimY !== undefined && underwater;
    const flow = underwater ? currentAt(f.x, f.y, f.z, this.flow) : [0, 0, 0];
    const drift = swimming ? .18 : .015;
    const step = Math.min(speed * Math.sqrt(f.size) * dt, distance);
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
    // Check the trunk and both ends at the proposed incline.
    if (!this.fits(f, x, y, z, heading, pitch)) {
      if (this.fits(f, f.x, f.y, f.z, heading, f.pitch)) f.heading = heading;
      // Still allow a swimmer to rise or settle when its horizontal path is blocked.
      if (swimY !== undefined) {
        if (this.fits(f, f.x, y, f.z, f.heading, f.pitch)) f.y = y;
        // Beneath an overhang, keep a horizontal escape route while the rise is obstructed.
        else if (this.fits(f, x, f.y, z, heading, 0)) {
          f.x = x; f.z = z; f.heading = heading;
          f.pitch *= Math.max(0, 1 - dt * 8);
        }
      }
      return false;
    }
    f.x = x; f.y = y; f.z = z; f.heading = heading;
    f.pitch += (pitch - f.pitch) * Math.min(1, dt * 9);
    return !wall;
  }
}
