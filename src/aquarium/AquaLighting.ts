import { clamp, lerp, smoothstep } from '../core/math';
import { HOME_BOUNDS } from './ApartmentField';
import { METRE, PAINT } from './ApartmentPlan';
import { clawGrip, EQUIP_TUNE, SwitchRocker } from './AquaEquip';
import { clawSpring, type GrabCreature, type Prop } from './AquaGrab';
import { boxCenter, mapPoint, type V3 } from './AquaField';
import { bodyPose } from './AquaFieldBodies';
import { LOOK } from './AquaLook';
import type { AquariumWorld } from './AquariumWorld';
import { TANK } from './aquaConst';
import { faceLocal, facePoint, TANK_LIGHT_DEFAULTS,
  type EmitterFace, type TankFixture, type TankFixtures } from './AquaTankFixtures';

export const LIGHT_TUNE = {
  ambient: .19, ambientColor: 0xe8f1ff, ambientRange: 10,
  tankAngle: TANK_LIGHT_DEFAULTS.angle, tankDecay: TANK_LIGHT_DEFAULTS.decay,
  tankDiffuse: .42, tankBounce: 1.16,
  roomPower: 1.22, roomColor: 0xfff2e1, roomRange: 4.2,
  windowPower: .28, windowColor: 0x91b7ed, windowRange: 2.5,
  response: 1, threshold: .30,
  /**
   * 夜の部屋（家の時計がある本編だけ）：nightRoom = 夜にカニから離れた部屋で画面補正（lowLightFloor）を弱める割合。
   * nightNear = 足元の見やすさをそのまま保つ半径（m。半分の距離までは昼と同じ、そこから外へ弱める）
   */
  nightRoom: .62, nightNear: 1.8,
  showSources: false,
};

export type LightSampler = (x: number, y: number, z: number) => number;
export type RoomLightsSave = Record<string, boolean>;

export function brightResponse(light: number): number {
  const { response, threshold } = LIGHT_TUNE;
  return clamp((light - threshold) * 3 + .5, 0, 1) * response;
}

type RoomSource = { id: string; name: string; p: V3; normal: V3; face: V3[]; extent: number };
export type LightSource = { p: V3; normal: V3; radius: number; power: number; color: number; kind: 'room' | 'window' | 'tank'; panel?: TankPanel };
export type LitShaft = { dir: V3; length: number; gain: number; color: V3 };
type Influence = { indices: Uint32Array; strengths: Float32Array };
type Reflection = { p: V3; normal: V3; spread: number; gain: number };
type LightWaterBody = { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number; waterY: number; topY: number;
  groundAt(x: number,z: number): number };
export type TankPanel = { face: EmitterFace; up: V3; slopeX: number; slopeZ: number; radius: number; range: number;
  outer: number; inner: number; decay: number; angle: number; color: number; rgb: V3; power: number };
export type PanelGrid = { coarse?: Uint8Array; detail?: Uint8Array; detailMin: V3 };
type PanelBake = { panel: TankPanel; grid: PanelGrid; key: string; shadow: number; pending?: Generator<void> };
type TankRay = { p: V3; dir: V3; distance: number; spread: number; face: number; cone: number };
const BAKE_BUDGET_MS = 3;
const RAY_CACHE_CELL = 2;
const CELL = METRE * .20;
export const AMBIENT_CENTRE: V3 = [
  (HOME_BOUNDS.minX + HOME_BOUNDS.maxX)*.5,
  (HOME_BOUNDS.floorY + HOME_BOUNDS.ceilY)*.5,
  (HOME_BOUNDS.minZ + HOME_BOUNDS.maxZ)*.5,
];

export function ambientInvRadiusSq() {
  return LIGHT_TUNE.ambientRange >= 10 ? 0 : 1/(LIGHT_TUNE.ambientRange*METRE)**2;
}

/** 色 a に色 b を掛ける（0xffffff は a のまま） */
function tintColor(a: number, b: number): number {
  if (b === 0xffffff) return a;
  const ch = (s: number) => Math.round(((a >> s) & 255) * ((b >> s) & 255) / 255) << s;
  return ch(16) | ch(8) | ch(0);
}

function rgb(c: number): V3 {
  return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
}
const luma = ([r,g,b]: V3) => .2126*r + .7152*g + .0722*b;

function unit(x: number, y: number, z: number): V3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x/l, y/l, z/l];
}

export function tankPhotometry(part: TankFixture) {
  const pref = part.prefs, E = EQUIP_TUNE, T = LIGHT_TUNE;
  return {
    power: pref.power ?? E.lightPower,
    color: pref.color ?? E.lightColor,
    range: pref.range ?? E.lightRange,
    angle: pref.angle ?? T.tankAngle,
    decay: pref.decay ?? T.tankDecay,
  };
}

function tankPanel(part: TankFixture): TankPanel {
  const face = part.face!, { x, up: normal, z } = face;
  const settings = tankPhotometry(part);
  const az = LOOK.sunAz*Math.PI/180, el = LOOK.sunEl*Math.PI/180;
  const a = Math.sin(az)*Math.cos(el), b = Math.sin(el), c = Math.cos(az)*Math.cos(el);
  const up = normal.map((v,i) => a*x[i]+b*v+c*z[i]) as V3;
  const half = settings.angle*Math.PI/360;
  return { ...settings, power: settings.power*part.gain, rgb: rgb(settings.color), face, up,
    slopeX: a/b, slopeZ: c/b, radius: settings.range+Math.hypot(face.width,face.depth),
    outer: Math.cos(half), inner: Math.cos(half*.65) };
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
  /** 本編の窓光だけを変える。手動の照明設定・スイッチの保存値には掛けない。 */
  windowGain = 1;
  /** 本編の窓光の色味（時刻と天気。AquaHomeTime.houseClock）。調整の窓の色に掛ける。0xffffff = そのまま */
  windowTint = 0xffffff;
  readonly rockers = new Map<string, SwitchRocker>();
  readonly remotes = new Map<string, LightRemote>();
  readonly lamps: RoomSource[] = [];
  readonly windows: { p: V3; normal: V3 }[] = [];
  private ambientLuma = 1;
  private readonly on = new Set<string>();
  private readonly occlusion = new Map<string, Influence>();
  private readonly mix: Float32Array;
  private key = '';
  private shadow = 0;
  private fixtureRevision = -1;
  private atten = -1;
  private nextPanel = 0;
  private shadowCache: typeof this.occluderDistance | undefined;
  private readonly bakes = new Map<string,PanelBake>();
  panels: readonly PanelBake[] = [];
  private occluders: readonly Prop[] = [];
  private occluderPoses: ReturnType<typeof bodyPose>[] = [];
  readonly min: V3;
  readonly size: V3;
  readonly data: Uint8Array;
  revision = 0;
  tankRevision = 0;
  bakeMs = 0;

  get tankUpdating() { return this.panels.some(b => b.shadow !== this.shadow || b.pending); }
  get tankPower() { return this.panels.reduce((sum,b) => sum+b.panel.power,0); }
  get panelGrids() { return this.bakes.values(); }

  constructor(private readonly world: AquariumWorld, private readonly fixtures: TankFixtures,
    private readonly water: readonly LightWaterBody[] = [{ ...TANK, groundAt: (x,z) => world.groundAt(x,z) }]) {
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
    const T = LIGHT_TUNE;
    this.refreshTank();
    const key = [T.roomRange,T.roomPower,T.roomColor,T.windowRange,T.windowPower,T.windowColor,this.windowGain,this.windowTint,T.ambientColor,...this.on].join(',');
    if (key === this.key) return;
    this.key = key;
    this.ambientLuma = luma(rgb(T.ambientColor));
    const t = performance.now();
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
    const T = LIGHT_TUNE;
    return [
      ...this.lamps.map((l): [string, LightSource] => [l.id, {
        p: l.p, normal: l.normal, radius: T.roomRange*METRE + l.extent,
        power: this.isOn(l.id) ? T.roomPower : 0, color: T.roomColor, kind: 'room',
      }]),
      ...this.windows.map((w, i): [string, LightSource] => ['window'+i, {
        ...w, radius: T.windowRange*METRE, power: T.windowPower*this.windowGain, color: tintColor(T.windowColor, this.windowTint), kind: 'window',
      }]),
      ...[...this.fixtures.lights()].map((part): [string,LightSource] => {
        const panel = tankPanel(part);
        return [part.id,{ p: panel.face.centre, normal: panel.up.map(v => -v) as V3, radius: panel.range,
          power: panel.power, color: panel.color, kind: 'tank', panel }];
      }),
    ];
  }

  watchTankOccluders(bodies: readonly Prop[]) {
    this.occluders = bodies;
  }

  private refreshTank() {
    const moved = !this.tankUpdating && (this.occluderPoses.length !== this.occluders.length || this.occluders.some((body,i) => {
      const last = this.occluderPoses[i];
      return !last || Math.hypot(body.p[0]-last.p[0],body.p[1]-last.p[1],body.p[2]-last.p[2]) > CELL*.06 ||
        Math.abs(body.q.reduce((dot,v,k) => dot+v*last.q[k],0)) < .9998;
    }));
    if (moved || this.fixtures.geometryRevision !== this.fixtureRevision || this.atten !== LOOK.atten) {
      this.shadow++;
      this.fixtureRevision = this.fixtures.geometryRevision;
      this.atten = LOOK.atten;
      this.occluderPoses = this.occluders.map(bodyPose);
      this.shadowCache = undefined;
    }
    for (const id of this.bakes.keys()) if (!this.fixtures.parts.has(id)) {
      this.bakes.delete(id);
      this.tankRevision++;
    }
    const panels: PanelBake[] = [];
    for (const part of this.fixtures.lights()) {
      const panel = tankPanel(part);
      let state = this.bakes.get(part.id);
      const f = panel.face;
      const key = [panel.range,panel.decay,panel.angle,panel.slopeX,panel.slopeZ,...f.centre,...f.up,...f.x,...f.z,f.width,f.depth].join(',');
      if (state?.key !== key && state) {
        this.bakes.delete(part.id);
        state = undefined;
        this.tankRevision++;
      }
      if (panel.power <= .001 || !panel.color) continue;
      if (!state) {
        state = { panel, key, shadow: -1, grid: { detailMin: [0,0,0] } };
        this.bakes.set(part.id,state);
        this.tankRevision++;
      } else state.panel = panel;
      panels.push(state);
    }
    this.panels = panels;
    if (!panels.length) return;
    const start = performance.now();
    // All light sources share this budget. An interrupted bake never replaces a completed grid.
    for (let n=0; n<panels.length; n++) {
      const i = (this.nextPanel+n)%panels.length, state = panels[i];
      if (state.shadow !== this.shadow) {
        this.shadowCache ??= this.cachedOccluderDistance();
        state.pending = this.bakeTank(state,this.shadowCache);
        state.shadow = this.shadow;
      }
      if (!state.pending) continue;
      do {
        if (state.pending.next().done) state.pending = undefined;
      } while (state.pending && performance.now()-start < BAKE_BUDGET_MS);
      if (performance.now()-start >= BAKE_BUDGET_MS) {
        this.nextPanel = (i+1)%panels.length;
        break;
      }
    }
    this.bakeMs = performance.now()-start;
  }

  private tankRay(x: number,y: number,z: number, panel: TankPanel): TankRay {
    const { face, slopeX, slopeZ, up, range, decay, outer, inner } = panel;
    const [tx,ty,tz] = faceLocal(face,x,y,z), dy = -ty;
    const sx = clamp(tx+dy*slopeX,-face.width,face.width), sz = clamp(tz+dy*slopeZ,-face.depth,face.depth);
    const dx = sx-tx, dz = sz-tz, distance = Math.hypot(dx,dy,dz);
    const scale = 1/Math.max(.0001,distance);
    const dir = face.up.map((v,i) => (dx*face.x[i]+dy*v+dz*face.z[i])*scale) as V3;
    return { dir, distance, p: facePoint(face,sx,-.025,sz), spread: Math.max(0,1-(distance/range)**2)**decay,
      face: smoothstep(0,.45,dy*scale), cone: smoothstep(outer,inner,dir[0]*up[0]+dir[1]*up[1]+dir[2]*up[2]) };
  }

  private readonly occluderDistance = (x: number,y: number,z: number) => this.world.lightSolid(x,y,z);

  private clearTankPath(from: V3, to: V3, solid = this.occluderDistance) {
    const dx = to[0]-from[0], dy = to[1]-from[1], dz = to[2]-from[2];
    const distance = Math.hypot(dx,dy,dz);
    if (distance <= .18) return true;
    const dir: V3 = [dx/distance,dy/distance,dz/distance];
    if (this.world.stand.apartment.blocksLight(from,...dir,distance-.12)) return false;
    // Trace backwards, so a cell inside a rock stops immediately and the emitter
    // housing cannot slow down the beginning of every ray.
    const end = distance-.12;
    return this.march(to,[-dir[0],-dir[1],-dir[2]],end,solid) >= end;
  }

  private march(p: V3, dir: V3, end: number, solid: (x: number,y: number,z: number) => number) {
    let s = .06;
    for (let i = 0; i < 160 && s < end; i++) {
      const d = solid(p[0]+dir[0]*s,p[1]+dir[1]*s,p[2]+dir[2]*s);
      if (d < .015) break;
      s += clamp(d*.8,.035,2);
    }
    return Math.min(end,s);
  }

  private waterAt(x: number,y: number,z: number) {
    return this.water.find(w => x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ && y >= w.floorY-.05);
  }

  private waterTransmission(x: number,y: number,z: number) {
    const w = this.waterAt(x,y,z);
    return w ? Math.exp(-Math.max(0,w.waterY-y)*LOOK.atten) : 1;
  }

  private reflections(panel: TankPanel): Reflection[] {
    const {face,up,range} = panel, [cx,y] = face.centre;
    const candidates: Reflection[] = [];
    for (const w of this.water) {
      const inside = (p: V3) => p[0] > w.minX+.25 && p[0] < w.maxX-.25 && p[2] > w.minZ+.25 && p[2] < w.maxZ-.25;
      if (up[1] > .02) for (const z of [-face.depth*.5,face.depth*.5]) {
        const origin = facePoint(face,0,0,z);
        const project = (height: number): V3 =>
          [origin[0]-(origin[1]-height)*up[0]/up[1],height,origin[2]-(origin[1]-height)*up[2]/up[1]];
        const surface = project(w.waterY+.04), bed = project(w.floorY+.5);
        if (inside(surface)) candidates.push({ p: surface, normal: [0,1,0], spread: 13, gain: .42 });
        if (inside(bed)) {
          bed[1] = Math.min(w.waterY-.3,w.groundAt(bed[0],bed[2])+.23);
          candidates.push({ p: bed, normal: [0,1,0], spread: 12, gain: .82 });
        }
      }
      if (cx > w.minX && cx < w.maxX) for (const [z,sign] of [[w.minZ+.24,1],[w.maxZ-.24,-1]]) {
        candidates.push({ p: [cx,(y+w.waterY)*.5,z], normal: [0,0,sign], spread: 12, gain: .23 });
      }
    }
    return candidates.filter(s => {
      const ray = this.tankRay(...s.p,panel);
      const incidence = Math.max(0,s.normal[0]*ray.dir[0]+s.normal[1]*ray.dir[1]+s.normal[2]*ray.dir[2]);
      s.spread = Math.min(s.spread,range-ray.distance);
      s.gain *= ray.spread*ray.face*(.35+.65*ray.cone)*incidence*this.waterTransmission(...s.p);
      return s.spread > .1 && s.gain > .003 && this.clearTankPath(ray.p,s.p);
    });
  }

  /** Keep the fine shadow grid near the panel and finish the coarse room grid afterward. */
  private *bakeTank(state: PanelBake, solid: typeof this.occluderDistance) {
    const {panel} = state, [x,y,z] = panel.face.centre;
    const reflectors = this.reflections(panel);
    const detailMin: V3 = [Math.round(x)-Math.floor(TANK_DETAIL_SIZE[0]/2),Math.round(y)-8,
      Math.round(z)-Math.floor(TANK_DETAIL_SIZE[2]/2)];
    const detail = new Uint8Array(TANK_DETAIL_SIZE[0]*TANK_DETAIL_SIZE[1]*TANK_DETAIL_SIZE[2]*2);
    yield* this.bakeTankGrid(panel,reflectors,detailMin,TANK_DETAIL_SIZE,TANK_DETAIL_CELL,detail,solid);
    state.grid.detailMin = detailMin;
    state.grid.detail = detail;
    this.tankRevision++;
    yield;
    const coarse = new Uint8Array(this.data.length/2);
    yield* this.bakeTankGrid(panel,reflectors,this.min,this.size,CELL,coarse,solid);
    state.grid.coarse = coarse;
    this.tankRevision++;
  }

  private cachedOccluderDistance() {
    const [mx,my,mz] = this.min;
    const nx = Math.ceil(this.size[0]*CELL/RAY_CACHE_CELL), ny = Math.ceil(this.size[1]*CELL/RAY_CACHE_CELL);
    const nz = Math.ceil(this.size[2]*CELL/RAY_CACHE_CELL);
    const distances = new Map<number,number>();
    return (x: number,y: number,z: number) => {
      const i = Math.round((x-mx)/RAY_CACHE_CELL), j = Math.round((y-my)/RAY_CACHE_CELL), k = Math.round((z-mz)/RAY_CACHE_CELL);
      if (i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz) {
        const index = (k*ny+j)*nx+i;
        let d = distances.get(index);
        if (d === undefined) {
          d = this.occluderDistance(mx+i*RAY_CACHE_CELL,my+j*RAY_CACHE_CELL,mz+k*RAY_CACHE_CELL);
          distances.set(index,d);
        }
        // このセルのどこからでも固体から離れている場合だけ距離を再利用。
        const lower = d-Math.sqrt(3)*RAY_CACHE_CELL*.5;
        if (lower > .5) return lower;
      }
      return this.occluderDistance(x,y,z);
    };
  }

  private *bakeTankGrid(panel: TankPanel, reflectors: Reflection[],
    min: V3, size: V3, step: number, buffer: Uint8Array, solid: typeof this.occluderDistance) {
    const {face,range,slopeX,slopeZ} = panel, {box} = face;
    const [nx,ny,nz] = size, [mx,my,mz] = min;
    const start = (p: number,m: number) => Math.max(0,Math.ceil((p-range-step-m)/step));
    const end = (p: number,m: number,n: number) => Math.min(n-1,Math.floor((p+range+step-m)/step));
    const imin = start(box.min[0],mx), imax = end(box.max[0],mx,nx);
    const jmax = end(box.max[1],my,ny), kmax = end(box.max[2],mz,nz);
    const target: V3 = [0,0,0];
    for (let k=start(box.min[2],mz); k<=kmax; k++) for (let j=start(box.min[1],my); j<=jmax; j++) {
      const y = my+j*step, z = mz+k*step;
      for (let i=imin; i<=imax; i++) {
        const x = mx+i*step, [tx,ty,tz] = faceLocal(face,x,y,z);
        const nearest = Math.hypot(Math.max(0,Math.abs(tx)-face.width),ty,Math.max(0,Math.abs(tz)-face.depth));
        if (nearest > range+step) continue;
        target[0] = x; target[1] = y; target[2] = z;
        const index = ((k*ny+j)*nx+i)*2;
        if (ty < step) {
          // The first row behind the panel supplies visibility for interpolation on the lit side.
          const h = ty < 0 ? -ty : .08;
          const origin = facePoint(face,clamp(tx+h*slopeX,-face.width,face.width),-.025,
            clamp(tz+h*slopeZ,-face.depth,face.depth));
          if (this.clearTankPath(origin,ty < 0 ? target : facePoint(face,tx,-h,tz),solid)) buffer[index] = 255;
        }
        let indirect = 0;
        for (const s of reflectors) {
          const dx = x-s.p[0], dy = y-s.p[1], dz = z-s.p[2];
          const distanceSq = dx*dx+dy*dy+dz*dz;
          if (distanceSq >= s.spread**2) continue;
          const cosine = (dx*s.normal[0]+dy*s.normal[1]+dz*s.normal[2])/Math.max(.1,Math.sqrt(distanceSq));
          const bounce = s.gain*falloff(distanceSq,s.spread)*clamp(cosine,0,1);
          if (bounce > .002 && this.clearTankPath(s.p,target,solid)) indirect += bounce;
        }
        buffer[index+1] = Math.round(Math.min(1,indirect*this.waterTransmission(x,y,z))*255);
        if ((i-imin)%4 === 0) yield;
      }
      yield;
    }
  }

  /** Keep one shaft per aperture, choosing the strongest unoccluded contributor. */
  shaft(at: V3, maxLength: number, pipe = false): LitShaft | null {
    let best: LitShaft | null = null;
    let strength = 0;
    for (const {panel} of this.panels) {
      const ray = this.tankRay(...at,panel);
      const gain = ray.spread*ray.face*ray.cone;
      const score = gain*panel.power*luma(panel.rgb);
      if (gain < .015 || score <= strength || !this.clearTankPath(ray.p,at)) continue;
      const dir: V3 = [-ray.dir[0],-ray.dir[1],-ray.dir[2]];
      const length = this.march(at,dir,Math.min(maxLength,panel.range-ray.distance),
        (x,y,z) => pipe ? this.world.contactSolid(x,y,z) : this.world.solid(x,y,z));
      if (length > .27) {
        strength = score;
        best = { dir, length, gain, color: panel.rgb.map(c => c*panel.power) as V3 };
      }
    }
    return best;
  }

  private interpolate(a: Uint8Array, cell: number, nx: number, ny: number, u: number, v: number, w: number, channel = 0) {
    const p = cell*2+channel, r = nx*2, s = r*ny;
    return lerp(lerp(lerp(a[p],a[p+2],u),lerp(a[p+r],a[p+r+2],u),v),
      lerp(lerp(a[p+s],a[p+s+2],u),lerp(a[p+s+r],a[p+s+r+2],u),v),w)/255;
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
    const water = this.waterAt(x,y,z), transmission = this.waterTransmission(x,y,z);
    const interior = water && y <= water.topY+.5 ? 1 : .32;
    for (const {panel,grid} of this.panels) {
      const [cx,cy,cz] = panel.face.centre;
      if ((x-cx)**2+(y-cy)**2+(z-cz)**2 >= panel.radius**2) continue;
      let visibility = grid.coarse ? this.interpolate(grid.coarse,cell,nx,ny,u,v,w) : 0;
      let indirect = grid.coarse ? this.interpolate(grid.coarse,cell,nx,ny,u,v,w,1) : 0;
      const [dx,dy,dz] = TANK_DETAIL_SIZE, [mx,my,mz] = grid.detailMin;
      const tx = (x-mx)/TANK_DETAIL_CELL, ty = (y-my)/TANK_DETAIL_CELL, tz = (z-mz)/TANK_DETAIL_CELL;
      const blend = clamp(Math.min(tx,ty,tz,dx-1-tx,dy-1-ty,dz-1-tz),0,1);
      if (blend > 0 && grid.detail) {
        const ix = Math.floor(tx), iy = Math.floor(ty), iz = Math.floor(tz), detail = (iz*dy+iy)*dx+ix;
        visibility = lerp(visibility,this.interpolate(grid.detail,detail,dx,dy,tx-ix,ty-iy,tz-iz),blend);
        indirect = lerp(indirect,this.interpolate(grid.detail,detail,dx,dy,tx-ix,ty-iy,tz-iz,1),blend);
      }
      const ray = this.tankRay(x,y,z,panel), power = panel.power*luma(panel.rgb);
      tank += power*(ray.spread*ray.face*transmission*visibility*(ray.cone*interior+LIGHT_TUNE.tankDiffuse)+
        LIGHT_TUNE.tankBounce*indirect);
    }
    const room = lerp(lerp(lerp(this.texel(i),this.texel(i+4),u),lerp(this.texel(i+row),this.texel(i+row+4),u),v),
      lerp(lerp(this.texel(i+slice),this.texel(i+slice+4),u),lerp(this.texel(i+slice+row),this.texel(i+slice+row+4),u),v),w);
    const [ax,ay,az] = AMBIENT_CENTRE;
    const coverage = 1 - smoothstep(.64, 1, ((x-ax)**2 + (y-ay)**2 + (z-az)**2)*ambientInvRadiusSq());
    return clamp(LIGHT_TUNE.ambient*this.ambientLuma*coverage + room + tank, 0, 1);
  };
}

export const LIGHT_CELL = CELL;
export const TANK_DETAIL_CELL = 1;
export const TANK_DETAIL_SIZE: V3 = [21,12,27];
