import { clamp, lerp } from '../core/math';
import { HOME_BOUNDS } from './ApartmentField';
import { METRE, PAINT } from './ApartmentPlan';
import { clawGrip, EQUIP_TUNE, SwitchRocker } from './AquaEquip';
import { clawSpring, type GrabCreature } from './AquaGrab';
import { boxCenter, mapPoint, type V3 } from './AquaField';
import type { LightGrid } from './AquariumBuild';
import type { AquariumWorld } from './AquariumWorld';
import { TANK } from './aquaConst';

export const LIGHT_TUNE = {
  ambient: .035,
  roomPower: .95, roomColor: 0xfff2e1, roomRange: 4.2,
  windowPower: .28, windowColor: 0x91b7ed, windowRange: 2.5,
  response: 1, threshold: .30,
};

export type LightSampler = (x: number, y: number, z: number) => number;
export type RoomLightsSave = Record<string, boolean>;

export function brightResponse(light: number): number {
  const { response, threshold } = LIGHT_TUNE;
  return clamp((light - threshold) * 3 + .5, 0, 1) * response;
}

type RoomSource = { id: string; name: string; p: V3; normal: V3; face: V3[] };
type LightSource = { p: V3; radius: number; power: number; color: number; kind: 'room' | 'window' | 'tank' };
type Influence = { indices: Uint32Array; strengths: Float32Array };
const CELL = METRE * .20;
export const TANK_HALF_LENGTH = (TANK.maxZ - TANK.minZ) / 2;

function rgb(c: number): V3 {
  return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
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
  readonly windows: V3[] = [];
  private readonly on = new Set<string>();
  private readonly occlusion = new Map<string, Influence>();
  private readonly mix: Float32Array;
  private key = '';
  readonly min: V3;
  readonly size: V3;
  readonly data: Uint8Array;
  revision = 0;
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
        const p = mapPoint(matrix, (min[0]+max[0])/2, min[1]-.20, (min[2]+max[2])/2);
        this.lamps.push({ id: lighting.room, name: lighting.name, p, normal: [0, -1, 0], face });
      } else if (/(Sash|Window)$/.test(shape.id)) {
        for (const pane of shape.pieces.filter(p => p.color === PAINT.glass)) {
          const [x, y, z] = boxCenter(pane.box);
          const inside = z < (HOME_BOUNDS.minZ + HOME_BOUNDS.maxZ) * .5;
          const offset = (inside ? 1 : -1) * METRE * .11;
          this.windows.push(mapPoint(matrix, x, y, z + offset));
        }
      }
    }
    const pad = CELL * 2;
    this.min = [HOME_BOUNDS.minX-pad, HOME_BOUNDS.floorY-pad, HOME_BOUNDS.minZ-pad];
    const max: V3 = [HOME_BOUNDS.maxX+pad, HOME_BOUNDS.ceilY+CELL, HOME_BOUNDS.maxZ+pad];
    this.size = max.map((v, i) => Math.ceil((v - this.min[i]) / CELL) + 1) as V3;
    const cells = this.size[0] * this.size[1] * this.size[2];
    this.data = new Uint8Array(cells * 4);
    this.mix = new Float32Array(cells * 4);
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
      if (d >= r || (s.kind === 'room' && y > sy + CELL)) continue;
      const visibility = d < .01 ? 1 : this.visible(s.p, x, y, z, d);
      const falloff = (1 - (d/r)**2)**2;
      // A は水槽の直射の遮蔽だけ。距離・色・電源は毎フレーム既存の LED と同期する。
      const kLight = s.kind === 'tank' ? visibility : visibility * falloff;
      indices.push((k*ny+j)*nx+i);
      strengths.push(kLight);
    }
    return { indices: Uint32Array.from(indices), strengths: Float32Array.from(strengths) };
  }

  /** 照明の状態や調整が変わった時にだけ RGB を合成する。遮蔽は位置と範囲が変わるまで再使用。 */
  refresh() {
    const T = LIGHT_TUNE, E = EQUIP_TUNE;
    const key = [T.roomRange,T.roomPower,T.roomColor,T.windowRange,T.windowPower,T.windowColor,E.lightX,E.lightY,E.lightRange,...this.on].join(',');
    if (key === this.key) return;
    this.key = key;
    const t = performance.now();
    this.mix.fill(0);
    const sources: [string, LightSource][] = [
      ...this.lamps.filter(l => this.isOn(l.id)).map((l): [string, LightSource] => [l.id, { p: l.p, radius: T.roomRange*METRE, power: T.roomPower, color: T.roomColor, kind: 'room' }]),
      ...this.windows.map((p, i): [string, LightSource] => ['window'+i, { p, radius: T.windowRange*METRE, power: T.windowPower, color: T.windowColor, kind: 'window' }]),
      ['tank', { p: [E.lightX, E.lightY, 0], radius: E.lightRange + TANK_HALF_LENGTH + CELL, power: 1, color: 0, kind: 'tank' }],
    ];
    for (const [id, s] of sources) {
      if (s.power <= 0 || s.radius <= 0) continue;
      const cacheKey = [id, ...s.p, s.radius].join(':');
      let b = this.occlusion.get(cacheKey);
      if (!b) {
        for (const old of this.occlusion.keys()) if (old.startsWith(id + ':')) this.occlusion.delete(old);
        b = this.bake(s);
        this.occlusion.set(cacheKey, b);
      }
      const [r, g, bColor] = rgb(s.color);
      for (let i = 0; i < b.indices.length; i++) {
        const j = b.indices[i]*4, gain = b.strengths[i]*s.power;
        if (s.kind === 'tank') this.mix[j + 3] = gain;
        else {
          this.mix[j] += r*gain;
          this.mix[j + 1] += g*gain;
          this.mix[j + 2] += bColor*gain;
        }
      }
    }
    for (let i = 0; i < this.data.length; i++) this.data[i] = Math.round(Math.min(1, this.mix[i]) * 255);
    this.revision++;
    this.bakeMs = performance.now() - t;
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
    const i = 4*((iz*ny+iy)*nx+ix), row = 4*nx, slice = row*ny;
    const E = EQUIP_TUNE, [r,g,b] = rgb(E.lightColor);
    const inside = this.world.insideTank(x, z) && y >= TANK.floorY-.05 && y <= TANK.topY+.5;
    const visibility = inside ? .14+.86*this.shade.sample(x,y,z) :
      lerp(lerp(lerp(this.data[i+3],this.data[i+7],u),lerp(this.data[i+row+3],this.data[i+row+7],u),v),
        lerp(lerp(this.data[i+slice+3],this.data[i+slice+7],u),lerp(this.data[i+slice+row+3],this.data[i+slice+row+7],u),v),w)/255;
    const d = Math.hypot(x-E.lightX, y-E.lightY, Math.max(0, Math.abs(z)-TANK_HALF_LENGTH));
    const falloff = Math.max(0, 1-(d/E.lightRange)**2)**2;
    const water = inside ? Math.exp(-Math.max(0, TANK.waterY-y)*.05) : 1;
    const tank = falloff * visibility * water * E.lightPower * this.world.stand.power.lampK * (.2126*r+.7152*g+.0722*b) * (inside ? 1 : .32);
    const room = lerp(lerp(lerp(this.texel(i),this.texel(i+4),u),lerp(this.texel(i+row),this.texel(i+row+4),u),v),
      lerp(lerp(this.texel(i+slice),this.texel(i+slice+4),u),lerp(this.texel(i+slice+row),this.texel(i+slice+row+4),u),v),w);
    return clamp(LIGHT_TUNE.ambient + room + tank, 0, 1);
  };
}

export const LIGHT_CELL = CELL;
