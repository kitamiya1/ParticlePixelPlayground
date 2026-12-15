import type { Sdf } from '../visual/sdf/sdf';
import type { BoxLike } from './AquaField';
import { surfaceSamples } from './AquaFieldBodies';
import { PROP_TUNE, qconj, qrot, type HoldReq, type HoldRes, type Prop, type PropSystem, type Q4, type V3 } from './AquaGrab';
import type { CutSave, PropSave } from './AquaSave';
import type { AquariumWorld, FieldBodyPhysics } from './AquariumWorld';

export const MAX_CUTS = 12;
const EXTRA_BODIES = 24;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface FractureMaterial {
  surface: FieldBodyPhysics['material'];
  friction: number;
  density(): number;
  displacement(): number;
  strength(): number;
  minSize(): number;
  maxPieces(): number;
  color(x: number, y: number, z: number, fresh: boolean): V3;
}

export interface FractureShape {
  id: string;
  name: string;
  origin: V3;
  box: BoxLike;
  sd: Sdf;
  signature: string;
  material: FractureMaterial;
}

interface Root extends FractureShape {
  grain: number;
  voxels: V3[];
  volume: number;
}

export interface FracturePiece {
  body: Prop;
  root: Root;
  cuts: readonly CutSave[];
  /** 重心。元の物の座標で持つので破断面は再分割でもずれない。 */
  center: V3;
  volume: number;
  box: BoxLike;
}

export interface FractureStrain {
  cut: CutSave;
  amount: number;
  point: V3;
}

export interface FractureEvent {
  old: FracturePiece;
  pieces: FracturePiece[];
  grips: { request: HoldReq; piece: Prop | null; point: V3 }[];
  at: V3;
  axis: V3;
  dust: number;
}

/** 破断面の細かな凹凸。符号を反転した両面は同じ形になる。 */
export function cutDistance(c: CutSave, x: number, y: number, z: number) {
  const wave = Math.sin(x * 33 + y * 19 + c.seed) * Math.sin(z * 37 - y * 21 + c.seed * 1.7);
  return c.n[0] * x + c.n[1] * y + c.n[2] * z - c.d + c.rough * wave;
}

function clipped(root: Root, cuts: readonly CutSave[]): Sdf {
  return (x, y, z) => {
    let d = root.sd(x, y, z);
    for (const cut of cuts) d = Math.max(d, cut.sign * cutDistance(cut, x, y, z));
    return d;
  };
}

function voxelsOf(shape: FractureShape, grain: number): V3[] {
  const { min, max } = shape.box, out: V3[] = [];
  const count = max.map((v, i) => Math.ceil((v - min[i]) / grain));
  for (let i = 0; i < count[0]; i++) for (let j = 0; j < count[1]; j++) for (let k = 0; k < count[2]; k++) {
    const p: V3 = [min[0] + (i + 0.5) * grain, min[1] + (j + 0.5) * grain, min[2] + (k + 0.5) * grain];
    if (shape.sd(...p) < 0) out.push(p);
  }
  return out;
}

function measure(root: Root, voxels: V3[], intact: boolean) {
  const { grain } = root, center: V3 = [0, 0, 0];
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of voxels) for (let i = 0; i < 3; i++) {
    center[i] += p[i];
    min[i] = Math.min(min[i], p[i]);
    max[i] = Math.max(max[i], p[i]);
  }
  const box = intact ? root.box : { min, max };
  const bins = new Float64Array(4 * 3 * 4 * 4);
  for (const p of voxels) {
    const i = Math.min(3, Math.floor(4 * (p[0] - min[0]) / (max[0] - min[0] + grain)));
    const j = Math.min(2, Math.floor(3 * (p[1] - min[1]) / (max[1] - min[1] + grain)));
    const k = Math.min(3, Math.floor(4 * (p[2] - min[2]) / (max[2] - min[2] + grain)));
    const b = (i * 12 + j * 4 + k) * 4;
    for (let a = 0; a < 3; a++) bins[b + a] += p[a];
    bins[b + 3]++;
  }
  for (let i = 0; i < 3; i++) {
    center[i] /= voxels.length;
    if (!intact) {
      min[i] = Math.max(root.box.min[i], min[i] - 1.5 * grain);
      max[i] = Math.min(root.box.max[i], max[i] + 1.5 * grain);
    }
  }
  const hydro: number[] = [];
  for (let i = 0; i < bins.length; i += 4) {
    const n = bins[i + 3];
    if (n) hydro.push(bins[i] / n - center[0], bins[i + 1] / n - center[1], bins[i + 2] / n - center[2], n / voxels.length);
  }
  return { center, box, hydro: new Float32Array(hydro), volume: voxels.length * grain ** 3 };
}

export class FractureSystem {
  readonly pieces = new Map<Prop, FracturePiece>();
  readonly strains = new Map<Prop, FractureStrain>();
  readonly stats = { splits: 0, lastMs: 0, maxMs: 0, peakForce: 0 };
  private readonly roots = new Map<string, Root>();

  constructor(private readonly world: AquariumWorld, private readonly props: PropSystem) {}

  add(shape: FractureShape) {
    const grain = Math.max(0.024, ...shape.box.max.map((v, i) => (v - shape.box.min[i]) / 52));
    const voxels = voxelsOf(shape, grain);
    if (!voxels.length) return null;
    const root = { ...shape, grain, voxels, volume: voxels.length * grain ** 3 };
    this.roots.set(root.id, root);
    return this.create(root, root.id, [], voxels);
  }

  private create(root: Root, id: string, cuts: CutSave[], voxels: V3[], parent?: Prop, parentCenter?: V3) {
    const { center, box, hydro, volume } = measure(root, voxels, !cuts.length);
    const sd = clipped(root, cuts), samples = surfaceSamples(sd, box, center, false);
    const semi: V3 = [0, 1, 2].map(i => Math.max(center[i] - box.min[i], box.max[i] - center[i])) as V3;
    const p = parent && parentCenter ? this.props.toWorld(parent, sub(center, parentCenter)) : root.origin.map((v, i) => v + center[i]) as V3;
    const { material } = root;
    const density = material.density();
    const body = this.props.addFieldBody(id, root.name, p, semi, {
      material: material.surface, mass: volume * density, buoyancy: material.displacement() / density, absorption: 0,
      friction: material.friction, soaked: 0, wet: 0, hydro, hydroBand: Math.max(0.032, root.grain * 1.15),
      tearable: true,
      sd: (x, y, z) => sd(x + center[0], y + center[1], z + center[2]),
      samples, buried: new Float32Array(samples.length / 3),
    }, parent?.q);
    const piece = { body, root, cuts, center, volume, box };
    this.pieces.set(body, piece);
    return piece;
  }

  updateMaterials() {
    for (const { body, root: { material }, volume } of this.pieces.values()) {
      const density = material.density(), mass = volume * density, buoyancy = material.displacement() / density;
      if (body.baseMass === mass && body.field!.buoyancy === buoyancy) continue;
      body.setBaseMass(mass);
      body.field!.buoyancy = buoyancy;
      body.wake();
    }
  }

  private remove(piece: FracturePiece) {
    this.pieces.delete(piece.body);
    this.strains.delete(piece.body);
    this.props.remove(piece.body);
  }

  /** 片腕で引くときは、剛体の表面を実際に止めている固定面を探す。 */
  private brace(body: Prop, grip: V3, force: V3, minSpan: number) {
    if (!body.contact || Math.hypot(...body.v) > 0.45 || Math.hypot(...body.w) > 2.5) return null;
    const axis = unit(force), gripAt = this.props.toWorld(body, grip);
    const solid = (p: V3) => this.world.staticContactSolid(...p, 'latest');
    let best: { at: V3; load: number } | null = null;
    const s = body.samples;
    for (let i = 0; i < s.length; i += 3) {
      const at: V3 = [s[i], s[i + 1], s[i + 2]], delta = sub(gripAt, this.props.toWorld(body, at));
      const span = Math.hypot(...delta);
      if (span < minSpan || dot(delta, axis) < -0.2 * span) continue;
      const p = this.props.toWorld(body, at), d = solid(p);
      if (d > 0.012 || d < -0.05) continue;
      const ahead: V3 = [p[0] + axis[0] * 0.04, p[1] + axis[1] * 0.04, p[2] + axis[2] * 0.04];
      const blocked = clamp((d - solid(ahead)) / 0.04, 0, 1);
      // 向きに沿う接触反力。床の摩擦は自重で支えられる範囲を加える。
      const onFloor = solid([p[0], p[1] - 0.035, p[2]]) < d - 0.02;
      const weight = body.mass * PROP_TUNE.gAir;
      const footing = Math.max(0, weight - force[1]);
      const friction = onFloor ? footing * Math.hypot(axis[0], axis[2]) * body.spec.mu * PROP_TUNE.mu : 0;
      const load = Math.min(Math.hypot(...force), Math.hypot(...force) * blocked + friction * 0.7);
      if (load < 0.1 || (best && load <= best.load)) continue;
      best = { at, load };
    }
    return best;
  }

  step(dt: number, holds: readonly HoldReq[], forces: readonly HoldRes[], focus: boolean): FractureEvent[] {
    if (dt <= 0) return [];
    const active = new Set<Prop>();
    const events: FractureEvent[] = [];
    if (focus) for (let i = 0; i < holds.length; i++) {
      const a = holds[i], body = a.prop, piece = this.pieces.get(body);
      if (!piece || active.has(body) || (a.grip ?? 1) < 0.12 || piece.cuts.length >= MAX_CUTS) continue;
      const { root: { material } } = piece;
      if (this.pieces.size - this.roots.size >= EXTRA_BODIES || this.count(piece.root) >= material.maxPieces()) continue;
      const j = holds.findIndex((h, k) => k !== i && h.prop === body);
      const f = forces[i].force;
      const minSpan = clamp(material.minSize() * 0.55, 0.14, 0.32);
      const brace = j < 0 && Math.hypot(...f) > material.strength() * 0.25 ? this.brace(body, a.local, f, minSpan) : null;
      const b = j >= 0 ? holds[j].local : brace?.at;
      if (!b || Math.hypot(...sub(a.local, b)) < minSpan) continue;
      const span = unit(sub(a.local, b)), axis = qrot(body.q, ...span);
      const load = j >= 0 ? Math.min(dot(f, axis), -dot(forces[j].force, axis)) : Math.min(brace!.load, Math.hypot(...f));
      if (load <= 0) continue;
      const pull = qrot(qconj(body.q), ...unit(j >= 0 ? sub(f, forces[j].force) : f));
      const n = unit(span.map((v, k) => v * 0.72 + pull[k] * 0.28) as V3);
      const bias = j >= 0 ? clamp(0.5 + (dot(f, axis) + dot(forces[j].force, axis)) * 0.018, 0.28, 0.72) : 0.58;
      const point = a.local.map((v, k) => b[k] + (v - b[k]) * bias) as V3;
      const global = point.map((v, k) => v + piece.center[k]) as V3;
      const old = this.strains.get(body);
      const strength = material.strength() * clamp((piece.volume / piece.root.volume) ** 0.35, 0.52, 1);
      const target = clamp((load / strength - 0.24) / 0.76, 0, 1.65);
      const prev = old?.amount ?? 0;
      const amount = prev + (target - prev) * (1 - Math.exp(-dt * (target > prev ? 24 : 12)));
      const cut: CutSave = { n, d: dot(n, global), rough: clamp(piece.root.grain * 0.36, 0.008, 0.022), seed: piece.cuts.length * 31 + 3, sign: 1 };
      const strain = { cut, amount, point };
      this.stats.peakForce = Math.max(this.stats.peakForce, load);
      this.strains.set(body, strain);
      active.add(body);
      if (amount >= 1) {
        const event = this.split(piece, strain, j >= 0 ? [a, holds[j]] : [a]);
        if (event) events.push(event);
        else strain.amount = 0.85;
      }
    }
    for (const [body, strain] of this.strains) if (!active.has(body)) {
      strain.amount *= Math.exp(-dt * 16);
      if (strain.amount < 0.01) this.strains.delete(body);
    }
    return events;
  }

  /** One closing claw loads both jaws. Use the same material budget, fragments
   * and grip handoff as pulling. The contact is measured in world space. */
  crush(body: Prop, at: V3, normal: V3, force: number, holds: readonly HoldReq[]) {
    const piece = this.pieces.get(body);
    if (!piece || piece.cuts.length >= MAX_CUTS || this.pieces.size-this.roots.size >= EXTRA_BODIES) return null;
    const {root, center, cuts, volume} = piece;
    const point = this.props.toLocal(body, at);
    if (body.field!.sd(...point) > .04 || this.count(root) >= root.material.maxPieces()
      || force < root.material.strength()*clamp((volume/root.volume)**.35,.52,1)) return null;
    const n = qrot(qconj(body.q), ...unit(normal));
    // Bias the crack towards the contact while cutting through the interior.
    const d = dot(n,center) + dot(n,point)*.32;
    const cut: CutSave = {n,d,rough:clamp(root.grain*.36,.008,.022),seed:cuts.length*31+3,sign:1};
    return this.split(piece, {cut,amount:1,point}, holds.filter(h=>h.prop===body));
  }

  private count(root: Root) {
    let n = 0;
    for (const p of this.pieces.values()) if (p.root === root) n++;
    return n;
  }

  private split(piece: FracturePiece, strain: FractureStrain, grips: readonly HoldReq[]): FractureEvent | null {
    const t = performance.now();
    const { body, root, cuts, center } = piece, { cut } = strain;
    const sides: [V3[], V3[]] = [[], []];
    for (const v of root.voxels) {
      if (cuts.some(c => c.sign * cutDistance(c, ...v) > 0)) continue;
      sides[cutDistance(cut, ...v) <= 0 ? 0 : 1].push(v);
    }
    if (sides.some(s => s.length < 2)) return null;
    const path = body.id === root.id ? `${root.id}/` : body.id;
    const axis = qrot(body.q, ...cut.n), at = this.props.toWorld(body, strain.point);
    const minVolume = Math.max(root.material.minSize() ** 3, 4 * root.grain ** 3);
    if (sides.every(s => s.length * root.grain ** 3 < minVolume)) return null;
    const children = sides.map((voxels, i) => {
      if (voxels.length * root.grain ** 3 < minVolume) return null;
      const sign = i === 0 ? 1 : -1;
      const child = this.create(root, `${path}${i}`, [...cuts, { ...cut, sign }], voxels, body, center);
      const r = sub(child.body.p, body.p), w = body.w, p = child.body;
      const recoil = Math.min(0.28, 0.07 * body.mass / p.mass);
      const twist = Math.min(3.5, recoil / Math.max(0.06, p.rm));
      p.v.splice(0, 3, body.v[0] + w[1] * r[2] - w[2] * r[1], body.v[1] + w[2] * r[0] - w[0] * r[2], body.v[2] + w[0] * r[1] - w[1] * r[0]);
      for (let k = 0; k < 3; k++) {
        p.p[k] -= axis[k] * sign * 0.003;
        p.v[k] -= axis[k] * sign * recoil;
      }
      p.w.splice(0, 3, w[0] + axis[2] * sign * twist, w[1], w[2] - axis[0] * sign * twist);
      return child;
    });
    const transfer = grips.map(request => {
      const p = request.local.map((v, k) => v + center[k]) as V3;
      return { request, piece: children[cutDistance(cut, ...p) <= 0 ? 0 : 1]?.body ?? null, point: this.props.toWorld(body, request.local) };
    });
    this.remove(piece);
    this.stats.splits++;
    this.stats.lastMs = performance.now() - t;
    this.stats.maxMs = Math.max(this.stats.maxMs, this.stats.lastMs);
    return { old: piece, pieces: children.filter(p => p !== null), grips: transfer, at, axis, dust: children.some(p => p === null) ? 26 : 16 };
  }

  save(): PropSave[] {
    return [...this.pieces.values()].map(({ body, root, cuts }) => ({
      id: body.id, x: body.p[0], y: body.p[1], z: body.p[2], q: [...body.q],
      fracture: { root: root.id, signature: root.signature, cuts: [...cuts], v: [...body.v], w: [...body.w], awake: body.awake },
    }));
  }

  restore(saved: readonly PropSave[]) {
    const spawned: { body: Prop; state: NonNullable<PropSave['fracture']> }[] = [];
    for (const root of this.roots.values()) {
      const group = saved.filter(s => s.fracture?.root === root.id);
      if (!group.length || group.length > MAX_CUTS + 1 || this.pieces.size - this.roots.size + group.length - 1 > EXTRA_BODIES) continue;
      const entries = group.map(s => {
        const f = s.fracture!, path = f.cuts.map(c => c.sign === 1 ? '0' : '1').join('');
        const id = path ? `${root.id}/${path}` : root.id;
        if (s.id !== id || f.signature !== root.signature) return null;
        const voxels = root.voxels.filter(v => f.cuts.every(c => c.sign * cutDistance(c, ...v) <= 0));
        return voxels.length >= 2 ? { s, f, path, voxels } : null;
      });
      if (entries.some(e => !e) || entries.some((a, i) => entries.some((b, j) => i !== j && a && b && b.path.startsWith(a.path)))) continue;
      // 同じ枝から分かれた破片は、共有する破断面の形が一致している必要がある。
      const shared = new Map<string, string>();
      let consistent = true;
      for (const { f, path } of entries.filter(e => e !== null)) for (let i = 0; i < f.cuts.length; i++) {
        const { n, d, rough, seed } = f.cuts[i], key = path.slice(0, i), value = JSON.stringify([n, d, rough, seed]);
        if (shared.has(key) && shared.get(key) !== value) consistent = false;
        shared.set(key, value);
      }
      if (!consistent) continue;
      const original = this.props.fieldBodies.get(root.id);
      if (original) this.remove(this.pieces.get(original)!);
      for (const { s, f, voxels } of entries.filter(e => e !== null)) {
        const { body } = this.create(root, s.id, f.cuts, voxels);
        this.props.place(body, [s.x, s.y, s.z], s.q);
        spawned.push({ body, state: f });
      }
    }
    // 配置と支持の通知を全て終えてから、速度と休止を戻す。
    for (const { body, state } of spawned) {
      body.v.splice(0, 3, ...state.v);
      body.w.splice(0, 3, ...state.w);
      body.awake = state.awake;
    }
  }
}
