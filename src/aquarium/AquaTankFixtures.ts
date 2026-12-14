import { clamp } from '../core/math';
import { ownEdit, attrOf, boxCenter, clonesOf, editOf, effXf, FIELD, FIELD_LIVE_LAYOUT, FIELD_MIGRATE,
  mapPoint, migrateLayout, registerField, unregisterField, xfBox, xfMatrix, type FieldAttr, type FieldLayout, type FieldXf,
  type V3 } from './AquaField';
import { RACK, sdBox, type AquaStand, type Box, type Mover } from './AquariumStand';
import { TANK } from './aquaConst';

export const FIRST_TANK_LIGHT = 'equip:light';
export const TANK_LIGHT_DEFAULTS = { power: 1, color: 0xf2dcc0, range: 30, angle: 120, decay: 1.5, on: true };
const ALL: [boolean, boolean, boolean] = [true, true, true];
const LIGHT = { x: 6.3, width: 3.4, y: TANK.topY+.11, height: .35, z0: Math.min(RACK.z1+.06, TANK.minZ-TANK.glass-.1), z1: TANK.maxZ+TANK.glass+.18 };
const LED: Box = { min: [LIGHT.x-LIGHT.width/2+.12, LIGHT.y-.004, TANK.minZ+.2],
  max: [LIGHT.x+LIGHT.width/2-.12, LIGHT.y-.004, TANK.maxZ-.2] };

const lightAttrs: FieldAttr[] = [
  { key: 'power', label: '光量', kind: 'num', def: TANK_LIGHT_DEFAULTS.power, min: 0, max: 5, step: .01 },
  { key: 'color', label: '光の色', kind: 'color', def: TANK_LIGHT_DEFAULTS.color },
  { key: 'range', label: '照射範囲', kind: 'num', def: TANK_LIGHT_DEFAULTS.range, min: 1, max: 52, step: .5, unit: 'wu' },
  { key: 'angle', label: '照射角度', kind: 'num', def: TANK_LIGHT_DEFAULTS.angle, min: 20, max: 170, step: 1, unit: '度' },
  { key: 'decay', label: '距離減衰', kind: 'num', def: TANK_LIGHT_DEFAULTS.decay, min: .5, max: 4, step: .1 },
  { key: 'on', label: '点灯', kind: 'bool', def: true },
];

export type TankFixtureSpec = { id: string; label: string; box: Box; pivot?: V3; panel?: Box };
const baseFixtures: TankFixtureSpec[] = [
  { id: FIRST_TANK_LIGHT, label: '水槽照明', panel: LED, pivot: [LIGHT.x, LIGHT.y, (LIGHT.z0+LIGHT.z1)/2],
    box: { min: [LIGHT.x-LIGHT.width/2, LIGHT.y, LIGHT.z0], max: [LIGHT.x+LIGHT.width/2, LIGHT.y+LIGHT.height, LIGHT.z1] } },
  { id: 'equip:lightLegBack', label: '照明の支持脚（奥）', box: {
    min: [LIGHT.x-LIGHT.width/2+.25, TANK.topY, TANK.minZ-TANK.glass-.12],
    max: [LIGHT.x+LIGHT.width/2-.25, LIGHT.y, TANK.minZ+.14],
  } },
  { id: 'equip:lightLegFront', label: '照明の支持脚（手前）', box: {
    min: [LIGHT.x-LIGHT.width/2+.25, TANK.topY, TANK.maxZ-.14],
    max: [LIGHT.x+LIGHT.width/2-.25, LIGHT.y, TANK.maxZ+TANK.glass+.12],
  } },
];

const dot = (a: V3, b: V3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

export type EmitterFace = { centre: V3; x: V3; up: V3; z: V3; width: number; depth: number; box: Box };
type LightSettings = Omit<typeof TANK_LIGHT_DEFAULTS, 'on'>;

/** 明るさの計算、発光メッシュ、筐体の接触判定が同じ姿勢を使う。 */
export class TankFixture implements Mover {
  readonly name: string;
  readonly box: Box;
  readonly face?: EmitterFace;
  readonly cable?: V3;
  readonly label: string;
  readonly axes: [V3, V3, V3];
  private readonly centre: V3;
  private readonly half: V3;
  readonly prefs: Partial<LightSettings>;
  readonly defaultOn: boolean;
  gain = 0;
  private shapeKey: string;

  constructor(readonly id: string, readonly spec: TankFixtureSpec, readonly xf: FieldXf, layout: FieldLayout) {
    this.name = id;
    this.label = id === spec.id ? spec.label : spec.label + '（複製 ' + id.split('~')[1] + '）';
    const scale = xf.s.map(s => clamp(s,.01,100)) as V3;
    this.xf = { ...xf, s: scale };
    this.shapeKey = JSON.stringify(this.xf);
    const m = xfMatrix(this.xf, spec.pivot ?? boxCenter(spec.box));
    const point = (p: V3) => mapPoint(m,...p);
    this.axes = [[m[0],m[4],m[8]],[m[1],m[5],m[9]],[m[2],m[6],m[10]]];
    this.axes.forEach((axis,i) => axis.forEach((value,j) => axis[j] = value/scale[i]));
    this.box = xfBox(spec.box,m);
    this.centre = point(boxCenter(spec.box));
    this.half = spec.box.max.map((v,i) => (v-spec.box.min[i])*scale[i]/2) as V3;
    const panel = spec.panel;
    if (panel) {
      const [x,up,z] = this.axes;
      this.face = { centre: point(boxCenter(panel)), x, up, z, width: (panel.max[0]-panel.min[0])*scale[0]/2,
        depth: (panel.max[2]-panel.min[2])*scale[2]/2, box: xfBox(panel,m) };
      this.cable = point([spec.box.min[0]+(spec.box.max[0]-spec.box.min[0])*.8, spec.box.min[1]+.05, spec.box.min[2]]);
    }
    this.prefs = {};
    for (const a of lightAttrs) {
      if (a.key === 'on') continue;
      const key = a.key as keyof LightSettings;
      const value = attrOf(id,key,NaN,layout);
      if (Number.isFinite(value)) this.prefs[key] = clamp(value,a.min ?? 0,a.max ?? 0xffffff);
    }
    this.defaultOn = attrOf(id,'on',true,layout);
  }

  sameShape(other: TankFixture) { return this.shapeKey === other.shapeKey; }

  sd(x: number, y: number, z: number) {
    const { centre: c, axes: [a,b,e], half: h } = this;
    const px = x-c[0], py = y-c[1], pz = z-c[2];
    const dx = Math.abs(px*a[0]+py*a[1]+pz*a[2])-h[0];
    const dy = Math.abs(px*b[0]+py*b[1]+pz*b[2])-h[1];
    const dz = Math.abs(px*e[0]+py*e[1]+pz*e[2])-h[2];
    return Math.hypot(Math.max(0,dx),Math.max(0,dy),Math.max(0,dz)) + Math.min(0,Math.max(dx,dy,dz));
  }
}

export function facePoint(face: EmitterFace, x: number, y: number, z: number): V3 {
  return face.centre.map((c,i) => c+x*face.x[i]+y*face.up[i]+z*face.z[i]) as V3;
}

export function faceLocal(face: EmitterFace, x: number, y: number, z: number): V3 {
  const delta: V3 = [x-face.centre[0],y-face.centre[1],z-face.centre[2]];
  return [dot(delta,face.x),dot(delta,face.up),dot(delta,face.z)];
}

function migrateFixtures(l: FieldLayout) {
  const { lightX, lightY, lightW } = l.equip;
  const edit = l.objects[FIRST_TANK_LIGHT] ?? {};
  if (lightX !== undefined || lightY !== undefined || lightW !== undefined) {
    edit.t ??= [(lightX ?? LIGHT.x)-LIGHT.x,(lightY ?? LIGHT.y)-LIGHT.y,0];
    if (lightW !== undefined) edit.s ??= [lightW/LIGHT.width,1,1];
    l.objects[FIRST_TANK_LIGHT] = edit;
    delete l.equip.lightX;
    delete l.equip.lightY;
    delete l.equip.lightW;
  }
  if (l.version === 2) return;
  const [dx,dy] = edit.t ?? [0,0,0], sx = edit.s?.[0] ?? 1;
  for (const leg of baseFixtures.slice(1)) {
    if (l.objects[leg.id] || (!dx && !dy && sx === 1)) continue;
    const height = LIGHT.y-TANK.topY, width = LIGHT.width-.5;
    l.objects[leg.id] = { t: [dx,dy/2,0], s: [(LIGHT.width*sx-.5)/width,(height+dy)/height,1] };
  }
  if (typeof edit.a?.thick === 'number') {
    edit.s = [sx,edit.a.thick/LIGHT.height,edit.s?.[2] ?? 1];
    delete edit.a.thick;
  }
  l.version = 2;
}
FIELD_MIGRATE.push(migrateFixtures);

/** A layout supplies the fixture geometry; the outlet and each local switch supply its power. */
export class TankFixtures {
  readonly parts = new Map<string,TankFixture>();
  readonly switches = new Map<string,boolean>();
  geometryRevision = 0;
  private preview = false;
  private readonly installed = new Set<Mover>();

  constructor(private readonly stand: AquaStand, private readonly specs: readonly TankFixtureSpec[] = baseFixtures) {
    this.apply(migrateLayout(FIELD.layout));
    FIELD_LIVE_LAYOUT.add((l,preview) => {
      this.preview = preview;
      this.apply(l);
    });
  }

  *lights() {
    for (const part of this.parts.values()) if (part.face) yield part;
  }

  get on() {
    for (const lamp of this.lights()) if (this.isOn(lamp.id)) return true;
    return false;
  }

  isOn(id: string) { return (this.preview ? undefined : this.switches.get(id)) ?? this.parts.get(id)?.defaultOn ?? false; }

  set(id: string,on: boolean) {
    if (this.parts.get(id)?.face) this.switches.set(id,on);
  }

  update(power: boolean, fraction: number) {
    for (const lamp of this.lights()) {
      const target = Number(power && this.isOn(lamp.id));
      lamp.gain += clamp(target-lamp.gain,-fraction,fraction);
    }
  }

  snapshot() {
    return Object.fromEntries([...this.switches].filter(([id]) => this.parts.has(id)));
  }

  restore(on?: Record<string,boolean>) {
    this.switches.clear();
    for (const [id, value] of Object.entries(on ?? {})) this.set(id,value);
  }

  private readonly applied = new Map<string,string>();
  private apply(layout: FieldLayout) {
    let changed = false;
    const keep = new Set<string>();
    for (const spec of this.specs) {
      for (const id of [spec.id,...clonesOf(spec.id,layout).map(c => c.id)]) {
        const old = this.parts.get(id);
        const exists = !editOf(id,layout)?.deleted;
        const xf = effXf(id,layout);
        const key = JSON.stringify([xf,exists,ownEdit(id,layout)?.a]);
        if (this.applied.get(id) === key) {
          if (exists) keep.add(id);
          continue;
        }
        changed = true;
        this.applied.set(id,key);
        const part = new TankFixture(id,spec,xf,layout);
        if (exists) {
          keep.add(id);
          part.gain = old?.gain ?? Number(this.stand.power.lampK > .5 && ((this.preview ? undefined : this.switches.get(id)) ?? part.defaultOn));
          this.parts.set(id,part);
        }
        if (exists && (!old || !part.sameShape(old))) this.geometryRevision++;
        const current = () => this.parts.get(id);
        registerField({ id, src: id === spec.id ? undefined : spec.id,
          label: part.label, kind: 'equip', cat: '設備', parent: 'tank:home', localToParent: true, adapter: 'live', box: spec.box, pivot: spec.pivot,
          liveBox: () => current()?.box ?? spec.box,
          surfaceXf: () => current()?.xf ?? part.xf,
          sd: (x,y,z) => current()?.sd(x,y,z) ?? sdBox(x,y,z,spec.box),
          ops: { create: true, rot: ALL, scale: ALL, dup: true, del: true },
          attrs: spec.panel ? lightAttrs.map(a => ({ ...a, apply: 'live' })) : undefined,
          note: spec.panel ? '支持脚は別の設備です。電源タップの照明口が入っていると、点灯した器具に電源が入ります。' : undefined,
        });
      }
    }
    for (const id of this.parts.keys()) if (!keep.has(id)) {
      changed = true;
      if (id.includes('~')) this.applied.delete(id);
      this.parts.delete(id);
      this.geometryRevision++;
      if (id.includes('~')) unregisterField(id);
    }
    // Keep other equipment in its original order and use the current parts for collision and shadow rays.
    if (!changed) return;
    const movers = this.stand.movers;
    for (let i=movers.length-1; i>=0; i--) if (this.installed.has(movers[i])) movers.splice(i,1);
    this.installed.clear();
    for (const part of this.parts.values()) {
      this.installed.add(part);
      movers.push(part);
    }
  }
}
