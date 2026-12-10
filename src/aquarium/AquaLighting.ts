import { clamp, lerp, smoothstep } from '../core/math';
import { HOME_BOUNDS } from './ApartmentField';
import { METRE, PAINT } from './ApartmentPlan';
import { clawGrip, EQUIP_LIGHT_ORIGIN, EQUIP_TUNE, LIGHT_EMIT_INSET, LIGHT_EMIT_Z, SwitchRocker } from './AquaEquip';
import { clawSpring, type GrabCreature } from './AquaGrab';
import { boxCenter, mapPoint, type V3 } from './AquaField';
import type { LightGrid } from './AquariumBuild';
import { LOOK, LOOK_DEF } from './AquaLook';
import type { AquariumWorld } from './AquariumWorld';
import { LAMP_DIR, TANK } from './aquaConst';

export const LIGHT_TUNE = {
  ambient: .19, ambientColor: 0xe8f1ff, ambientRange: 10,
  tankDiffuse: .42, tankBounce: 1.16,
  roomPower: 1.22, roomColor: 0xfff2e1, roomRange: 4.2,
  windowPower: .28, windowColor: 0x91b7ed, windowRange: 2.5,
  response: 1, threshold: .30,
  showSources: false,
};

export type LightSampler = (x: number, y: number, z: number) => number;
export type RoomLightsSave = Record<string, boolean>;

export function brightResponse(light: number): number {
  const { response, threshold } = LIGHT_TUNE;
  return clamp((light - threshold) * 3 + .5, 0, 1) * response;
}

type RoomSource = { id: string; name: string; p: V3; normal: V3; face: V3[]; extent: number };
export type LightSource = { p: V3; normal: V3; radius: number; power: number; color: number; kind: 'room' | 'window' | 'tank' };
export type LitShaft = { dir: V3; length: number; gain: number };
type Influence = { indices: Uint32Array; strengths: Float32Array };
type Reflection = { p: V3; normal: V3; spread: number; gain: number; rise: number };
const CELL = METRE * .20;
export const AMBIENT_CENTRE: V3 = [
  (HOME_BOUNDS.minX + HOME_BOUNDS.maxX)*.5,
  (HOME_BOUNDS.floorY + HOME_BOUNDS.ceilY)*.5,
  (HOME_BOUNDS.minZ + HOME_BOUNDS.maxZ)*.5,
];

export function ambientInvRadiusSq() {
  return LIGHT_TUNE.ambientRange >= 10 ? 0 : 1/(LIGHT_TUNE.ambientRange*METRE)**2;
}

function rgb(c: number): V3 {
  return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
}
const luma = ([r,g,b]: V3) => .2126*r + .7152*g + .0722*b;

function unit(x: number, y: number, z: number): V3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x/l, y/l, z/l];
}

export function tankEmitter() {
  const E = EQUIP_TUNE, w = E.lightW*.5 - LIGHT_EMIT_INSET;
  return { x0: E.lightX-w, x1: E.lightX+w, y: E.lightY, z0: LIGHT_EMIT_Z.z0, z1: LIGHT_EMIT_Z.z1, range: E.lightRange };
}

function falloff(distanceSq: number, range: number) {
  return Math.max(0, 1 - distanceSq/range**2)**2;
}

/** ベッド脇のホルダーに差した赤外線リモコン。鋏で正面から押し込むと入力が入る。 */
export class LightRemote implements GrabCreature {
  readonly rb = .22;
  readonly touchSound = 'shell' as const;
  readonly soft = 0;
  private pressed = false;
  private travel = 0;
  private force = 0;
  private held = false;
  readonly p: V3;

  constructor(readonly name: string, readonly origin: V3, readonly normal: V3) {
    this.p = [...origin];
  }

  get grip() { return clawGrip(); }
  grabbable() { return true; }
  thick() { return .10; }
  gripPoint() { return this.p; }
  nearest(from: readonly number[]) {
    const d = Math.hypot(from[0]-this.p[0], from[1]-this.p[1], from[2]-this.p[2]);
    return d < .65 ? { p: [...this.p] as V3, d } : null;
  }
  aim() {}
  onGrab() { this.held = true; }
  onRelease() { this.held = false; }
  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const x = a1[0]-this.p[0], y = a1[1]-this.p[1], z = a1[2]-this.p[2];
    const k = dt > 0 ? 1/dt : 0, force: V3 = [0,0,0];
    const raw = clawSpring(x,y,z,(a1[0]-a0[0])*k,(a1[1]-a0[1])*k,(a1[2]-a0[2])*k,1,this.grip,force);
    this.force = Math.max(this.force, -force[0]*this.normal[0] - force[2]*this.normal[2]);
    return { force, over: raw/this.grip, tugOver: 0, stretch: Math.hypot(x,y,z), done: false };
  }
  update(dt: number) {
    const target = this.held ? .08 * clamp(this.force/.55,0,1) : 0;
    this.force = 0;
    this.travel = lerp(this.travel, target, 1-Math.exp(-dt*30));
    this.p[0] = this.origin[0]-this.travel*this.normal[0];
    this.p[2] = this.origin[2]-this.travel*this.normal[2];
    if (this.pressed && this.travel < .014) this.pressed = false;
    if (this.pressed || this.travel < .05) return false;
    this.pressed = true;
    return true;
  }
}

/** 共通の局所照度。天井灯・窓・水槽光の遮蔽を粗い格子に持ち、描画も生態もこれを読む。 */
export class AquaLighting {
  readonly rockers = new Map<string, SwitchRocker>();
  readonly remotes = new Map<string, LightRemote>();
  readonly lamps: RoomSource[] = [];
  readonly windows: { p: V3; normal: V3 }[] = [];
  tankDir: V3 = [...LAMP_DIR];
  tankTint: V3 = [1,1,1];
  usesBakedShade = true;
  private tankLuma = 1;
  private ambientLuma = 1;
  private readonly on = new Set<string>();
  private readonly occlusion = new Map<string, Influence>();
  private readonly mix: Float32Array;
  private key = '';
  private tankKey = '';
  readonly min: V3;
  readonly size: V3;
  readonly data: Uint8Array;
  readonly scatter: Uint8Array;
  revision = 0;
  tankRevision = 0;
  bakeMs = 0;

  constructor(private readonly world: AquariumWorld, private readonly shade: LightGrid) {
    const apt = world.stand.apartment;
    for (const shape of apt.shapes) {
      const { lighting, matrix } = shape;
      if (lighting?.kind === 'switch') {
        const p = shape.pieces[0].box, dir = lighting.dir ?? 1;
        const [x, y] = boxCenter(p), z = (dir === 1 ? p.max : p.min)[2];
        const pivot = mapPoint(matrix, x, y, z + dir * .07);
        const yaw = Math.atan2(matrix[2] * dir, matrix[10] * dir);
        this.rockers.set(lighting.room, new SwitchRocker(-1, false, { pivot, yaw, label: lighting.name + 'の照明' }));
      } else if (lighting?.kind === 'remote') {
        const pane = shape.pieces[0].box;
        const [x,y] = boxCenter(pane);
        const yaw = Math.atan2(matrix[2], matrix[10]);
        const p = mapPoint(matrix, x, y+.65, pane.max[2]+.15);
        this.remotes.set(lighting.room, new LightRemote(shape.label, p, [Math.sin(yaw), 0, Math.cos(yaw)]));
      } else if (lighting?.kind === 'lamp') {
        const { min, max } = shape.pieces[0].box;
        const face = [[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]]
          .map(([x, z]) => mapPoint(matrix, x, min[1] - .015, z));
        const c = mapPoint(matrix, (min[0]+max[0])/2, min[1], (min[2]+max[2])/2);
        const d = mapPoint(matrix, (min[0]+max[0])/2, min[1]-1, (min[2]+max[2])/2);
        const normal = unit(d[0]-c[0], d[1]-c[1], d[2]-c[2]);
        const p = c.map((v, i) => v + normal[i] * .20) as V3;
        const extent = Math.hypot(face[0][0]-face[2][0], face[0][1]-face[2][1], face[0][2]-face[2][2]) * .5;
        this.lamps.push({ id: lighting.room, name: lighting.name, p, normal, face, extent });
      } else if (/(Sash|Window)$/.test(shape.id)) {
        for (const pane of shape.pieces.filter(p => p.color === PAINT.glass)) {
          const [x, y, z] = boxCenter(pane.box);
          const inside = z < (HOME_BOUNDS.minZ + HOME_BOUNDS.maxZ) * .5;
          const offset = (inside ? 1 : -1) * METRE * .11;
          const p = mapPoint(matrix, x, y, z + offset), c = mapPoint(matrix, x, y, z);
          this.windows.push({ p, normal: unit(p[0]-c[0], p[1]-c[1], p[2]-c[2]) });
        }
      }
    }
    const pad = CELL * 2;
    this.min = [HOME_BOUNDS.minX-pad, HOME_BOUNDS.floorY-pad, HOME_BOUNDS.minZ-pad];
    const max: V3 = [HOME_BOUNDS.maxX+pad, HOME_BOUNDS.ceilY+CELL, HOME_BOUNDS.maxZ+pad];
    this.size = max.map((v, i) => Math.ceil((v - this.min[i]) / CELL) + 1) as V3;
    const cells = this.size[0] * this.size[1] * this.size[2];
    this.data = new Uint8Array(cells * 4);
    this.scatter = new Uint8Array(cells * 2);
    this.mix = new Float32Array(cells * 3);
  }

  isOn(id: string): boolean { return this.on.has(id); }

  set(id: string, on: boolean) {
    if (!this.lamps.some(l => l.id === id) && !this.rockers.has(id)) return;
    if (on) this.on.add(id);
    else this.on.delete(id);
    const rocker = this.rockers.get(id);
    if (rocker && rocker.on !== on) rocker.set(on);
  }

  stepSwitches(dt: number, clicked: (id: string, control: SwitchRocker | LightRemote) => void) {
    for (const [id, rocker] of this.rockers) if (rocker.update(dt)) {
      this.set(id, rocker.on);
      clicked(id, rocker);
    }
    for (const [id, remote] of this.remotes) if (remote.update(dt)) {
      this.set(id, !this.isOn(id));
      clicked(id, remote);
    }
  }

  snapshot(): RoomLightsSave {
    return Object.fromEntries([...this.on].map(id => [id, true]));
  }

  restore(saved?: RoomLightsSave) {
    this.on.clear();
    for (const l of this.lamps) this.set(l.id, saved?.[l.id] === true);
    for (const id of this.rockers.keys()) this.set(id, saved?.[id] === true);
  }

  private visible(p: V3, x: number, y: number, z: number, distance: number): number {
    const dx = (x - p[0]) / distance, dy = (y - p[1]) / distance, dz = (z - p[2]) / distance;
    // 末端付近は壁面自身の接触で光が消えないようにする。細い家具と戸は途中で遮光する。
    return this.world.stand.apartment.blocksLight(p, dx, dy, dz, distance - CELL * .15) ? .035 : 1;
  }

  private bake(s: LightSource): Influence {
    const indices: number[] = [], strengths: number[] = [];
    const [nx, ny, nz] = this.size, [mx, my, mz] = this.min;
    const [sx, sy, sz] = s.p, r = s.radius;
    const x0 = Math.max(0, Math.ceil((sx-r-mx)/CELL)), x1 = Math.min(nx-1, Math.floor((sx+r-mx)/CELL));
    const y0 = Math.max(0, Math.ceil((sy-r-my)/CELL)), y1 = Math.min(ny-1, Math.floor((sy+r-my)/CELL));
    const z0 = Math.max(0, Math.ceil((sz-r-mz)/CELL)), z1 = Math.min(nz-1, Math.floor((sz+r-mz)/CELL));
    for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const x = mx + i*CELL, y = my + j*CELL, z = mz + k*CELL;
      const d = Math.hypot(x-sx, y-sy, z-sz);
      const front = (x-sx)*s.normal[0] + (y-sy)*s.normal[1] + (z-sz)*s.normal[2];
      if (d >= r || front < -CELL * .35) continue;
      const visibility = d < .01 ? 1 : this.visible(s.p, x, y, z, d);
      const directional = .48 + .52 * clamp(front / Math.max(.01, d), 0, 1);
      indices.push((k*ny+j)*nx+i);
      strengths.push(visibility * falloff(d*d, r) * directional);
    }
    return { indices: Uint32Array.from(indices), strengths: Float32Array.from(strengths) };
  }

  /** 照明の状態や調整が変わった時にだけ RGB を合成する。遮蔽は位置と範囲が変わるまで再使用。 */
  refresh() {
    const T = LIGHT_TUNE, E = EQUIP_TUNE;
    const tankKey = [E.lightX,E.lightY,E.lightW,E.lightRange,LOOK.sunAz,LOOK.sunEl,LOOK.atten].join(',');
    const key = [tankKey,E.lightColor,T.roomRange,T.roomPower,T.roomColor,T.windowRange,T.windowPower,T.windowColor,T.ambientColor,...this.on].join(',');
    if (key === this.key) return;
    this.key = key;
    this.tankTint = rgb(E.lightColor);
    this.tankLuma = luma(this.tankTint);
    this.ambientLuma = luma(rgb(T.ambientColor));
    const t = performance.now();
    if (tankKey !== this.tankKey) {
      this.tankKey = tankKey;
      const az = LOOK.sunAz * Math.PI / 180, el = LOOK.sunEl * Math.PI / 180;
      const originalDirection = LOOK.sunAz === LOOK_DEF.sunAz && LOOK.sunEl === LOOK_DEF.sunEl;
      this.tankDir = originalDirection ? [...LAMP_DIR] : [Math.sin(az)*Math.cos(el), Math.sin(el), Math.cos(az)*Math.cos(el)];
      const origin = EQUIP_LIGHT_ORIGIN;
      this.usesBakedShade = originalDirection && E.lightX === origin.lightX && E.lightY === origin.lightY && E.lightW === origin.lightW;
      this.bakeTank();
      this.tankRevision++;
    }
    this.mix.fill(0);
    for (const [id, s] of this.sources()) {
      if (s.kind === 'tank') continue;
      if (s.power <= 0 || s.radius <= 0) continue;
      const cacheKey = [id, ...s.p, ...s.normal, s.radius].join(':');
      let b = this.occlusion.get(cacheKey);
      if (!b) {
        for (const old of this.occlusion.keys()) if (old.startsWith(id + ':')) this.occlusion.delete(old);
        b = this.bake(s);
        this.occlusion.set(cacheKey, b);
      }
      const [r, g, bColor] = rgb(s.color);
      for (let i = 0; i < b.indices.length; i++) {
        const j = b.indices[i]*3, gain = b.strengths[i]*s.power;
        this.mix[j] += r*gain;
        this.mix[j + 1] += g*gain;
        this.mix[j + 2] += bColor*gain;
      }
    }
    for (let i = 0, j = 0; i < this.mix.length; i += 3, j += 4) {
      this.data[j] = Math.round(Math.min(1, this.mix[i]) * 255);
      this.data[j+1] = Math.round(Math.min(1, this.mix[i+1]) * 255);
      this.data[j+2] = Math.round(Math.min(1, this.mix[i+2]) * 255);
    }
    this.revision++;
    this.bakeMs = performance.now() - t;
  }

  sources(): [string, LightSource][] {
    const T = LIGHT_TUNE, E = EQUIP_TUNE;
    return [
      ...this.lamps.map((l): [string, LightSource] => [l.id, {
        p: l.p, normal: l.normal, radius: T.roomRange*METRE + l.extent,
        power: this.isOn(l.id) ? T.roomPower : 0, color: T.roomColor, kind: 'room',
      }]),
      ...this.windows.map((w, i): [string, LightSource] => ['window'+i, {
        ...w, radius: T.windowRange*METRE, power: T.windowPower, color: T.windowColor, kind: 'window',
      }]),
      ['tank', { p: [E.lightX, E.lightY, (LIGHT_EMIT_Z.z0 + LIGHT_EMIT_Z.z1)*.5], normal: this.tankDir.map(v => -v) as V3,
        radius: E.lightRange, power: this.tankPower, color: E.lightColor, kind: 'tank' }],
    ];
  }

  get tankPower() { return this.world.stand.power.lampK * EQUIP_TUNE.lightPower; }

  private tankSpread(x: number, y: number, z: number) {
    const { x0,x1,y:sy,z0,z1,range } = tankEmitter();
    const dx = Math.max(0, x0-x, x-x1), dz = Math.max(0, z0-z, z-z1);
    return falloff(dx*dx + (y-sy)**2 + dz*dz, range);
  }

  private insideTank(x: number,y: number,z: number) {
    return this.world.insideTank(x,z) && y >= TANK.floorY-.05 && y <= TANK.topY+.5;
  }

  private tankRay(x: number,y: number,z: number) {
    const { x0,x1,y:sy,z0,z1 } = tankEmitter(), up = this.tankDir;
    const dy = Math.max(0, sy-y);
    const sx = clamp(x+dy*up[0]/up[1], x0,x1);
    const sz = clamp(z+dy*up[2]/up[1], z0,z1);
    const distance = Math.hypot(sx-x, dy, sz-z);
    if (distance < .01) return { dir: up, weight: 1, distance, p: [sx,sy,sz] as V3 };
    const dir = unit(sx-x, dy, sz-z);
    const weight = .28 + .72 * clamp(dir[0]*up[0] + dir[1]*up[1] + dir[2]*up[2], 0, 1)**3;
    return { dir, weight, distance, p: [sx,sy,sz] as V3 };
  }

  private march(x: number, y: number, z: number, dir: V3, end: number, contact = false) {
    let s = .06;
    for (let i = 0; i < 100 && s < end; i++) {
      const px = x+dir[0]*s, py = y+dir[1]*s, pz = z+dir[2]*s;
      const d = contact ? this.world.contactSolid(px,py,pz) : this.world.solid(px,py,pz);
      if (d < .025) break;
      s += clamp(d*.8, .045, 1.5);
    }
    return Math.min(end, s);
  }

  private tankVisibility(x: number,y: number,z: number) {
    if (!this.insideTank(x,y,z)) {
      const ray = this.tankRay(x,y,z);
      return ray.weight * (ray.distance < .01 ? 1 : this.visible(ray.p,x,y,z,ray.distance));
    }
    // 器具を動かしたときだけ、水槽内の遮蔽を新しい拡散板へ引き直す。
    if (this.usesBakedShade) return this.shade.sample(x,y,z) * this.tankRay(x,y,z).weight;
    const d = this.world.solid(x,y,z);
    if (d < .15) {
      const n = this.world.solidNormal(x,y,z);
      x += n[0]*(.15-d); y += n[1]*(.15-d); z += n[2]*(.15-d);
    }
    const ray = this.tankRay(x,y,z);
    const end = ray.distance-.12;
    return this.march(x,y,z,ray.dir,end) < end-.01 ? ray.weight*.08 : ray.weight;
  }

  private reflections(): Reflection[] {
    const { x0,x1,y,z0,z1,range } = tankEmitter(), down = this.tankDir;
    const cx = (x0+x1)*.5, cz = (z0+z1)*.5;
    const point = (height: number, z: number): V3 => [
      clamp(cx-(y-height)*down[0]/down[1], TANK.minX+.5,TANK.maxX-.5),
      height, clamp(z-(y-height)*down[2]/down[1], TANK.minZ+.5,TANK.maxZ-.5),
    ];
    const candidates: Reflection[] = [];
    for (const z of [lerp(z0,z1,.2), lerp(z0,z1,.8)]) {
      const surface = point(TANK.waterY+.1,z);
      candidates.push({ p: surface, normal: [0,1,0], spread: 12, gain: .40, rise: .5 });
      const bed = point(TANK.floorY+.5,z);
      bed[1] = Math.min(TANK.waterY-.5, this.world.groundAt(bed[0], bed[2])+.3);
      candidates.push({ p: bed, normal: [0,1,0], spread: 10, gain: .72, rise: .25 });
    }
    const wallY = (y+TANK.waterY)*.5;
    for (const [z, sign] of [[TANK.minZ+.25,1], [TANK.maxZ-.25,-1]]) {
      const wall = point(wallY,z);
      wall[2] = z;
      candidates.push({ p: wall, normal: [0,0,sign], spread: 10, gain: .26, rise: .6 });
    }
    return candidates.map(s => ({ ...s, spread: Math.min(s.spread, range), gain: s.gain *
      this.tankSpread(...s.p) * this.tankVisibility(...s.p) * Math.exp(-Math.max(0,TANK.waterY-s.p[1])*LOOK.atten) }));
  }

  /** R は拡散板からの広がり、G は水面・底床・ガラス面からの一次反射。色・電源は描画と照度照会で掛ける。 */
  private bakeTank() {
    const { x0,x1,y:sy,z0,z1,range } = tankEmitter();
    const [nx,ny,nz] = this.size, [mx,my,mz] = this.min;
    const reflectors = this.reflections();
    this.scatter.fill(0);
    for (let i = 3; i < this.data.length; i += 4) this.data[i] = 0;
    const start = (p: number, m: number) => Math.max(0,Math.ceil((p-range-m)/CELL));
    const end = (p: number, m: number, n: number) => Math.min(n-1,Math.floor((p+range-m)/CELL));
    const imax = end(x1,mx,nx), jmax = end(sy,my,ny), kmax = end(z1,mz,nz);
    for (let k = start(z0,mz); k <= kmax; k++) for (let j = start(sy,my); j <= jmax; j++) for (let i = start(x0,mx); i <= imax; i++) {
      const x = mx+i*CELL, y = my+j*CELL, z = mz+k*CELL;
      const sx = clamp(x,x0,x1), sz = clamp(z,z0,z1), dy = y-sy;
      const d = Math.hypot(x-sx,dy,z-sz);
      if (d >= range) continue;
      const cell = (k*ny+j)*nx+i, inside = this.insideTank(x,y,z);
      // 格子間を補間するため拡散板の直上にも直射の遮蔽値を入れる。直射の上端は描画と照度照会で切る。
      const visibility = dy <= CELL ? this.tankVisibility(x,Math.min(y,sy-.01),z) : 0;
      this.data[cell*4+3] = Math.round(visibility*255);
      const visible = inside ? .55+.45*visibility : d < .01 ? 1 : this.visible([sx,sy,sz],x,y,z,d);
      const water = inside ? Math.exp(-Math.max(0,TANK.waterY-y)*LOOK.atten*.65) : 1;
      const diffuse = visible * water * (inside ? 1 : dy > 0 ? .38 : .52);
      let indirect = 0;
      for (const s of reflectors) {
        const dx = x-s.p[0], ry = y-s.p[1], dz = z-s.p[2];
        // 広い面を少数の代表点で近似する。上下で急に切らず、底板より下への漏れを抑える。
        const distanceSq = dx*dx + (ry*s.rise)**2 + dz*dz;
        if (distanceSq >= s.spread**2 || y < TANK.floorY-CELL) continue;
        const cosine = (dx*s.normal[0]+ry*s.normal[1]+dz*s.normal[2])/Math.max(.1,Math.hypot(dx,ry,dz));
        const bounce = falloff(distanceSq,s.spread) * (.22+.78*clamp(cosine,0,1));
        if (bounce < .01) continue;
        const distance = Math.hypot(dx,ry,dz);
        const clear = inside || distance < .01 ? 1 : this.visible(s.p,x,y,z,distance);
        indirect += s.gain * bounce * clear;
      }
      this.scatter[cell*2] = Math.round(diffuse*255);
      this.scatter[cell*2+1] = Math.round(Math.min(1,indirect*water)*255);
    }
  }

  /** Actual emitter-to-aperture path for the few visible beams. No tracing per pixel. */
  shaft(at: V3, maxLength: number, pipe = false): LitShaft | null {
    if (this.tankPower <= .001 || this.tankLuma <= .001 || at[1] >= EQUIP_TUNE.lightY) return null;
    const [x,y,z] = at, ray = this.tankRay(x,y,z);
    const gain = this.tankSpread(x,y,z) * ray.weight;
    const end = ray.distance - .12;
    if (gain < .015 || this.march(x,y,z,ray.dir,end) < end-.01) return null;
    const dir = ray.dir.map(v => -v) as V3;
    const { range } = tankEmitter();
    const length = this.march(x,y,z,dir,Math.min(maxLength,range-ray.distance),pipe);
    return length > .27 ? { dir, length, gain } : null;
  }

  private texel(i: number): number {
    return (.2126*this.data[i] + .7152*this.data[i+1] + .0722*this.data[i+2]) / 255;
  }

  readonly sample: LightSampler = (x, y, z) => {
    const [nx, ny, nz] = this.size;
    const fx = clamp((x-this.min[0])/CELL, 0, nx-1.001);
    const fy = clamp((y-this.min[1])/CELL, 0, ny-1.001);
    const fz = clamp((z-this.min[2])/CELL, 0, nz-1.001);
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const u = fx-ix, v = fy-iy, w = fz-iz;
    const cell = (iz*ny+iy)*nx+ix;
    const i = 4*cell, row = 4*nx, slice = row*ny;
    let tank = 0;
    const power = this.tankPower * this.tankLuma;
    const spread = power > 0 ? this.tankSpread(x,y,z) : 0;
    if (spread > 0) {
      const interpolate = (a: Uint8Array, channel: number, stride: number) => {
        const p = cell*stride+channel, r = nx*stride, s = r*ny;
        return lerp(lerp(lerp(a[p],a[p+stride],u),lerp(a[p+r],a[p+r+stride],u),v),
          lerp(lerp(a[p+s],a[p+s+stride],u),lerp(a[p+s+r],a[p+s+r+stride],u),v),w)/255;
      };
      const inside = this.insideTank(x,y,z);
      const water = inside ? Math.exp(-Math.max(0,TANK.waterY-y)*LOOK.atten) : 1;
      const direct = y <= EQUIP_TUNE.lightY ? interpolate(this.data,3,4)*water*(inside ? 1 : .32) : 0;
      tank = power*spread*(direct + LIGHT_TUNE.tankDiffuse*interpolate(this.scatter,0,2) +
        LIGHT_TUNE.tankBounce*interpolate(this.scatter,1,2));
    }
    const room = lerp(lerp(lerp(this.texel(i),this.texel(i+4),u),lerp(this.texel(i+row),this.texel(i+row+4),u),v),
      lerp(lerp(this.texel(i+slice),this.texel(i+slice+4),u),lerp(this.texel(i+slice+row),this.texel(i+slice+row+4),u),v),w);
    const [ax,ay,az] = AMBIENT_CENTRE;
    const coverage = 1 - smoothstep(.64, 1, ((x-ax)**2 + (y-ay)**2 + (z-az)**2)*ambientInvRadiusSq());
    return clamp(LIGHT_TUNE.ambient*this.ambientLuma*coverage + room + tank, 0, 1);
  };
}

export const LIGHT_CELL = CELL;
