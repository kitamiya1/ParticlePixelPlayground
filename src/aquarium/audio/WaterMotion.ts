import type { AquaAudio } from '../AquaAudio';
import type { AquaLife, Shrimp } from '../AquaLife';
import type { BottomFish, BottomFishLife } from '../AquaBottomFish';
import type { AquariumWorld } from '../AquariumWorld';
import type { TankSpace } from '../AquaTankSpace';
import { CREATURE_SCALE, CREATURE_SIZE } from '../AquaCreatureSize';
import { clamp } from '../../core/math';

type Point = { x: number; y: number; z: number };
type Pass = { body: Point; level: number; pan: number; end: number; pitch: number };

// カメラの旋回やワープで静止した魚を鳴らさない。魚自身の速度から最接近を先読みする。
export function passage(body: Point, eye: readonly number[], yaw: number, length: number,
                        vx: number, vy: number, vz: number, threshold = 1.35 + .85 * Math.min(2, length)): Pass | undefined {
  const x = body.x-eye[0], y = body.y-eye[1], z = body.z-eye[2];
  const v2 = vx*vx + vy*vy + vz*vz;
  if (v2 < threshold*threshold) return;
  const t = -(x*vx + y*vy + z*vz) / v2;
  if (t < -.04 || t > .16) return;
  const distance = Math.hypot(x+t*vx, y+t*vy, z+t*vz);
  const size = clamp(Math.sqrt(length/.93), .55, 1.65);
  const reach = .85 + 1.4*size;
  if (distance >= reach) return;
  const force = Math.min(1, Math.sqrt(v2)/threshold - .85);
  const level = .46 * size * force * (1 - (distance/reach)**2)**2;
  if (level < .025) return;
  const right = (dt: number) => ((x+vx*dt)*Math.cos(yaw) - (z+vz*dt)*Math.sin(yaw)) / (.75+distance);
  return { body, level, pan: right(0), end: right(.32), pitch: clamp(1 + .12*force - .32*(size-1), .78, 1.26) };
}

export class WaterMotion {
  private nextFish = 0;
  private nextShrimp = 0;
  private readonly heard = new WeakMap<Point, number>();
  private readonly flips = new WeakMap<Shrimp, number>();
  private readonly previous = new WeakMap<BottomFish, Point & { time: number }>();

  constructor(private main: AquaLife, private bottom: BottomFishLife, private tanks: TankSpace) {}

  listen(a: AquaAudio, world: AquariumWorld, eye: readonly number[], yaw: number, wet: number, time: number) {
    if (!a.prefs.mix.sfx || a.trial) return;
    const tank = this.tanks.at(eye[0], eye[1], eye[2]);
    const life = tank?.life ?? this.main;
    const p = tank ? tank.toLocal(eye[0], eye[1], eye[2]) : eye;
    const w = tank?.world ?? world;
    yaw -= tank?.placement.yaw ?? 0;
    const medium = .21 + .79*wet;
    let best: Pass | undefined;
    let near = false;
    for (const f of life.fish) {
      if (Math.abs(f.x-p[0]) > 6 || Math.abs(f.y-p[1]) > 6 || Math.abs(f.z-p[2]) > 6 ||
          f.eat || life.caught.has(f) || !life.fishActive(f)) continue;
      near = true;
      if (time < this.nextFish || time < (this.heard.get(f) ?? 0)) continue;
      const pass = passage(f, p, yaw, life.fishLength(f), f.vx, f.vy, f.vz);
      if (pass && (!best || pass.level > best.level)) best = pass;
    }
    // 底魚は速度を保持しない。前回から連続した退避・浮上だけを拾う。
    if (!tank) for (const f of this.bottom.fish) {
      if (!this.bottom.active(f) || Math.abs(f.x-p[0]) > 6 || Math.abs(f.z-p[2]) > 6) continue;
      if (f.state === 'flee' || f.state === 'rise') near = true;
      const last = this.previous.get(f);
      const dt = last ? time-last.time : 0;
      if (last && dt > 0 && dt < .18 && (f.state === 'flee' || f.state === 'rise') &&
          time >= this.nextFish && time >= (this.heard.get(f) ?? 0)) {
        const threshold = (f.kind === 'loach' ? .62 : 1.05) * Math.sqrt(f.size);
        const pass = passage(f, p, yaw, CREATURE_SCALE[f.kind].model*f.size,
          (f.x-last.x)/dt, (f.y-last.y)/dt, (f.z-last.z)/dt, threshold);
        if (pass && (!best || pass.level > best.level)) best = pass;
      }
      if (last) { last.x = f.x; last.y = f.y; last.z = f.z; last.time = time; }
      else this.previous.set(f, { x: f.x, y: f.y, z: f.z, time });
    }
    if (near) a.warm('fish');
    if (best) {
      const f = best.body;
      const blocked = w.contactSolid((f.x+p[0])/2, (f.y+p[1])/2, (f.z+p[2])/2) < 0;
      a.cue('fish', best.level*medium*(blocked ? .32 : 1), best.pan, best.pitch, 'world', .045, best.end);
      this.heard.set(f, time + 1.25);
      this.nextFish = time + .26;
    }

    const size = clamp(Math.sqrt(CREATURE_SCALE.shrimp.model*CREATURE_SIZE.shrimp/.58), .6, 1.6);
    let level = 0, pan = 0, pitch = 1;
    near = false;
    const shrimpOn = life.shrimpOn;
    for (const s of life.shrimp) {
      if (s.state !== 'dart' && !s.rb) this.flips.delete(s);
      if (s.land || s.eat || life.caught.has(s) || (!s.debug && !shrimpOn)) continue;
      const dx = s.x-p[0], dy = s.y-p[1], dz = s.z-p[2];
      const d2 = dx*dx+dy*dy+dz*dz;
      if (d2 > 25) continue;
      near = true;
      if (s.state !== 'dart') continue;
      const flip = s.rb?.flipN ?? 0;
      if (this.flips.get(s) === flip) continue;
      this.flips.set(s, flip);
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      if (speed < .65 || time < this.nextShrimp) continue;
      const power = Math.min(1, speed/5);
      const gain = .32*size*power / (1+d2/(1.7*size));
      if (gain > level) {
        level = gain;
        pan = (dx*Math.cos(yaw)-dz*Math.sin(yaw))/(.55+Math.sqrt(d2));
        pitch = 1.06 + .1*power - .26*(size-1);
      }
    }
    if (near) a.warm('shrimp');
    if (level*medium > .012) {
      a.cue('shrimp', level*medium, pan, pitch, 'world', .06);
      this.nextShrimp = time + .14;
    }
  }
}
