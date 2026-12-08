import { clamp } from '../core/math';
import { currentAt } from './AquaCurrent';
import { easeOut, MovementRecovery } from './CreatureMotion';
import { TANK, type AquariumWorld } from './AquariumWorld';

/** +Z が頭。寸法と接地点はモデル原寸で定義する。 */
export interface AmphibiousBody {
  x: number; y: number; z: number; heading: number; pitch: number; size: number;
  phase: number; activity: number; held: boolean; contact: AmphibiousContact;
}
export type WaterRoute = 'shore' | 'enter' | 'rise';
export type BreathingPhase = 'rise' | 'breathe' | 'dive';
export type BodySphere = readonly [x: number, y: number, z: number, radius: number];
export type Foot = readonly [x: number, y: number, z: number];
interface BodyShape {
  clearance: number;
  spheres: readonly BodySphere[];
  feet: readonly [fore: Foot, hind: Foot];
  bendReach?: number;
  bend?: (f: AmphibiousBody, z: number) => number;
  stride?: (f: AmphibiousBody, side: number, fore: boolean) => number;
}

export class AmphibiousContact {
  /** 左前、右前、左後、右後。モデル原寸でのワールドY補正。 */
  readonly feet = [0, 0, 0, 0] as [number, number, number, number];
  planted = false;
  fallSpeed = 0;
  readonly recovery = new MovementRecovery();
}

export const gripRoll = (f: AmphibiousBody) => f.held ? Math.sin(f.phase) * .48 : 0;

/** A lung breather surfaces, holds its nostrils clear for a breath, then descends. */
export function nextBreathingPhase(state: string, y: number, air: number, timer: number): BreathingPhase | undefined {
  if (state === 'rise') return y >= TANK.waterY - .042 ? 'breathe' : undefined;
  if (state === 'breathe') return timer <= 0 ? 'dive' : undefined;
  if (state !== 'flee' && y < TANK.waterY - .01 && air <= 0) return 'rise';
}

export class AmphibiousMotion {
  private readonly flow = [0, 0, 0];
  private hitX = 0;
  private hitY = 0;
  private hitZ = 0;
  private readonly bodyReach: number;
  constructor(readonly world: AquariumWorld, private readonly shape: BodyShape) {
    this.bodyReach = Math.max(...shape.spheres.map(([x,y,z,r]) => Math.hypot(x,y,z) + r)) + (shape.bendReach ?? 0);
  }

  top(x: number, z: number) { return this.world.surfaceBelow(x, TANK.topY, z); }

  fits(f: AmphibiousBody, x: number, y: number, z: number, heading: number, pitch: number) {
    // 空いた水柱では体を包む球で候補を除外し、岸・障害物の近くでは従来の部位ごとの球を使う。
    const reach = (this.bodyReach + .06) * f.size;
    if (!f.contact.planted && Math.min(x - TANK.minX, TANK.maxX - x, z - TANK.minZ, TANK.maxZ - z,
      y - TANK.floorY, TANK.topY - y) > reach && this.world.contactSolid(x,y,z,reach) > reach) return true;
    return this.clearance(f, x, y, z, heading, pitch, false) >= 0;
  }

  canRestore(f: AmphibiousBody, pose: Pick<AmphibiousBody, 'x'|'y'|'z'|'heading'|'pitch'>) {
    const {x,y,z,heading,pitch} = pose;
    return this.world.insideTank(x,z) && y >= TANK.floorY && y < TANK.topY &&
      this.clearance(f,x,y,z,heading,pitch,true) > -.22*f.size;
  }

  private clearance(f: AmphibiousBody, x: number, y: number, z: number, heading: number, pitch: number, deepest: boolean) {
    const sx = Math.sin(heading), sz = Math.cos(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const roll = gripRoll(f), cr = Math.cos(roll), sr = Math.sin(roll);
    const size = f.size;
    let gap = Infinity;
    for (const [lx, ly, lz, radius] of this.shape.spheres) {
      const bx = lx + (this.shape.bend?.(f, lz) ?? 0);
      const side = bx * cr - ly * sr, up = bx * sr + ly * cr;
      const axial = lz * cp - up * sp;
      const px = x + size * (side * sz + axial * sx), py = y + size * (up * cp + lz * sp);
      const pz = z + size * (axial * sz - side * sx), r = radius * size;
      const wall = Math.min(px - TANK.minX, TANK.maxX - px, pz - TANK.minZ, TANK.maxZ - pz);
      const limit = Math.min(wall, py - TANK.floorY - r, TANK.topY - py - r);
      const d = !deepest && limit < 0 ? limit : Math.min(limit, this.world.contactSolid(px, py, pz, r) - r);
      if (d < gap) { gap = d; this.hitX = px; this.hitY = py; this.hitZ = pz; }
      if (!deepest && gap < 0) break;
    }
    return gap;
  }

  /** 可動物が割り込んだときだけ、現在の面の法線へ押し出す。 */
  separate(f: AmphibiousBody, dt = 1 / 60) {
    const recovery = f.contact.recovery;
    const gap = this.clearance(f, f.x, f.y, f.z, f.heading, f.pitch, true);
    recovery.separating = gap < 0;
    if (gap >= 0) return true;
    recovery.contact(this.hitX, this.hitY, this.hitZ);
    const n = this.world.contactNormal(this.hitX, this.hitY, this.hitZ, .05 * f.size);
    const step = Math.min(.045 * f.size, 1.8 * dt);
    easeOut(f, gap, step, n, (x, y, z) => this.clearance(f, x, y, z, f.heading, f.pitch, true));
    return this.fits(f, f.x, f.y, f.z, f.heading, f.pitch);
  }

  placement(f: AmphibiousBody, x: number, z: number) {
    const floor = this.top(x, z), r = this.shape.clearance * f.size;
    for (const lift of [0, .2, .5, 1]) {
      const y = floor + r * (1 + lift);
      if (this.fits(f, x, y, z, f.heading, 0)) return y;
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

  /** 足が届く高さの下向き交差だけを支持にする。側面や探索開始点の内部は除外する。 */
  private supportAt(x: number, z: number, high: number, low: number) {
    let y = high, d = this.world.contactSolid(x, y, z);
    if (d <= 0) return undefined;
    for (let i = 0; i < 20 && y > low; i++) {
      const next = Math.max(low, y - Math.max(.010, d * .9));
      const dn = this.world.contactSolid(x, next, z);
      if (dn <= 0) {
        const surface = next + (y - next) * (-dn / (d - dn));
        const below = this.world.contactSolid(x, surface - .018, z);
        return below < -.007 ? surface : undefined;
      }
      y = next;
      d = dn;
    }
    return undefined;
  }

  ground(f: AmphibiousBody) {
    const r = this.shape.clearance * f.size;
    const local = this.supportAt(f.x, f.z, f.y - r + .07 * f.size, f.y - r - .06 * f.size);
    if (local !== undefined && Math.abs(f.y - local - r) < .055 * f.size) return { floor: local, supported: true };
    // 胴の下が空いたときも、前後の足が同じ高さ帯を支えていれば歩行や踏み切りを続けられる。
    const front = this.supportRow(f, f.x, f.z, f.heading, 0);
    const rear = this.supportRow(f, f.x, f.z, f.heading, 2);
    if (front !== undefined && rear !== undefined) {
      const floor = (front + rear) * .5;
      if (Math.abs(f.y - floor - r * Math.cos(f.pitch)) < .045 * f.size) return { floor, supported: true };
    }
    const floor = local ?? this.world.surfaceBelow(f.x, f.y, f.z);
    return { floor, supported: false };
  }

  private footAt(f: AmphibiousBody, x: number, y: number, z: number, heading: number, pitch: number, i: number) {
    const side = i % 2 ? 1 : -1;
    const fore = i < 2, [lx, ly, lz] = this.shape.feet[fore ? 0 : 1];
    const size = f.size, bx = (lx * side + (this.shape.bend?.(f, lz) ?? 0)) * size;
    const bz = (lz + (this.shape.stride?.(f, side, fore) ?? 0)) * size;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), sx = Math.sin(heading), sz = Math.cos(heading);
    const axial = bz * cp - ly * size * sp;
    const footY = y + ly * size * cp + bz * sp;
    const floor = this.supportAt(x + bx * sz + axial * sx, z + axial * sz - bx * sx,
      footY + .105 * size, footY - .095 * size);
    return floor === undefined ? undefined : { floor, footY };
  }

  private feet(f: AmphibiousBody, planted: boolean) {
    const contact = f.contact;
    contact.planted = planted;
    for (let i = 0; i < 4; i++) {
      const foot = planted ? this.footAt(f, f.x, f.y, f.z, f.heading, f.pitch, i) : undefined;
      contact.feet[i] = foot ? clamp((foot.floor - foot.footY) / f.size + .005, -.085, .10) : 0;
    }
  }

  private supportRow(f: AmphibiousBody, x: number, z: number, heading: number, i: number) {
    const left = this.footAt(f, x, f.y, z, heading, f.pitch, i)?.floor;
    const right = this.footAt(f, x, f.y, z, heading, f.pitch, i + 1)?.floor;
    return left === undefined ? right : right === undefined ? left : (left + right) * .5;
  }

  private advance(f: AmphibiousBody, dt: number, x: number, z: number, heading: number, swimY?: number, swimPitch?: number) {
    const size = f.size, r = this.shape.clearance * size;
    // 探索帯の上端より十分高い遊泳目標なら、支持面の有無で結果は変わらない。
    const floor = swimY !== undefined && swimY > f.y + .15 * size ? undefined
      : this.supportAt(x, z, f.y - r + .105 * size, f.y - r - .115 * size);
    let height = floor === undefined ? -Infinity : floor + r;
    const swimming = swimY !== undefined && swimY > height + .045 * size;
    const fall = Math.max(f.contact.fallSpeed - 8 * dt, -4.2);
    let pitch = 0;
    if (swimming) {
      pitch = swimPitch ?? clamp((swimY - f.y) * 2.8, -.72, .72);
    } else {
      const front = this.supportRow(f, x, z, heading, 0);
      const rear = this.supportRow(f, x, z, heading, 2);
      if (front !== undefined && rear !== undefined) {
        const span = (this.shape.feet[0][2] - this.shape.feet[1][2]) * size;
        pitch = clamp(Math.atan2(front - rear, span), -.55, .61);
        height = Math.max(height, (front + rear) * .5 + r * Math.cos(pitch));
      }
    }
    const desiredY = Math.max(height, swimY ?? -Infinity);
    const y = f.y + clamp(desiredY - f.y, swimming ? -1.1 * dt : fall * dt, dt * (swimming ? 1 : .9) + .012 * size);
    pitch = f.pitch + (pitch - f.pitch) * Math.min(1, dt * 10);
    for (const lift of [0, .018, .04]) {
      if (lift && (swimming || !Number.isFinite(height) || y < f.y - .008 * size)) break;
      const py = y + lift * size;
      if (!this.fits(f, x, py, z, heading, pitch)) continue;
      f.x = x; f.y = py; f.z = z; f.heading = heading; f.pitch = pitch;
      f.contact.fallSpeed = !swimming && py > height + .006 * size ? fall : 0;
      f.contact.planted = !swimming && py <= height + .055 * size;
      return true;
    }
    return false;
  }

  move(f: AmphibiousBody, dt: number, tx: number, tz: number, speed: number, swimY?: number, swimPitch?: number) {
    const contact = f.contact;
    const recovery = contact.recovery;
    // LOD でまとめられた更新も、小さな並進・回転に分ける。
    const steps = Math.max(1, Math.ceil(dt * 45)), t = dt / steps;
    for (let i = 0; i < steps; i++) {
      const dx = tx - f.x, dz = tz - f.z, distance = Math.hypot(dx, dz);
      const steer = speed > 0 && distance > .025;
      recovery.tickDetour(f, t, .2 * f.size);
      const escaping = steer && recovery.detourFor > 0;
      const aim = escaping ? recovery.detourHeading : Math.atan2(dx, dz);
      const turn = steer ? Math.atan2(Math.sin(aim - f.heading), Math.cos(aim - f.heading)) : 0;
      const limit = t * (escaping ? 8 : 5) / Math.sqrt(f.size);
      const heading = f.heading + clamp(turn, -limit, limit);
      const step = Math.min(speed * Math.sqrt(f.size) * t, distance);
      const drift = f.y < TANK.waterY && speed > 0 ? (swimY === undefined ? .015 : .18) * t : 0;
      const flow = drift ? currentAt(f.x, f.y, f.z, this.flow) : this.flow;
      const stride = step * (escaping ? (Math.abs(turn) > 1.0 ? -.65 : .95) : Math.max(0, Math.cos(turn)));
      const x = f.x + Math.sin(heading) * stride + flow[0] * drift;
      const z = f.z + Math.cos(heading) * stride + flow[2] * drift;
      if (this.advance(f, t, x, z, heading, swimY, swimPitch)) { recovery.separating = false; continue; }
      if (steer && !escaping) {
        recovery.contact(this.hitX, this.hitY, this.hitZ);
        recovery.detour(f, Math.atan2(dx, dz), clamp(.35 + .38 * Math.sqrt(f.size) / speed, 1, 2.8));
      }
      // 進行先の障害物を足場として使わず、その場での旋回・浮上・落下は続ける。
      if ((steer || drift) && this.advance(f, t, f.x, f.z, heading, swimY, swimPitch)) continue;
      if (escaping && Math.abs(turn) > .9 && this.advance(f, t,
          f.x - Math.sin(f.heading) * step * .65, f.z - Math.cos(f.heading) * step * .65, f.heading, swimY, swimPitch)) continue;
      if (swimY !== undefined && (x !== f.x || z !== f.z) && this.fits(f, x, f.y, z, heading, f.pitch)) {
        f.x = x; f.z = z; f.heading = heading; contact.planted = false; continue;
      }
      if (escaping) {
        // 岩の張り出しでは向きを変える余裕がない。今の姿勢のまま後方・横へずれて旋回の余地を作る。
        for (const a of [f.heading + Math.PI, recovery.detourHeading, recovery.detourHeading + Math.PI]) {
          const px = f.x + Math.sin(a) * step * .65, pz = f.z + Math.cos(a) * step * .65;
          if (this.fits(f, px, f.y, pz, f.heading, f.pitch)) { f.x = px; f.z = pz; break; }
        }
      }
      if (heading !== f.heading && this.fits(f, f.x, f.y, f.z, heading, f.pitch)) f.heading = heading;
      if (steer && this.advance(f, t, f.x, f.z, f.heading, swimY, swimPitch)) continue;
      if (!this.separate(f, t)) contact.planted = false;
      else contact.planted &&= this.ground(f).supported;
    }
    this.feet(f, contact.planted);
  }
}
