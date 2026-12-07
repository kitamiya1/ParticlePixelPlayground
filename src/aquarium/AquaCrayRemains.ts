import * as THREE from 'three';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { CRAY_REMAINS_MAX, type Crayfish } from './AquaCrayfish';
import { CrayView, crayLimbMask } from './AquaCrayView';
import { Prop, type PropSystem, type Q4, type V3 } from './AquaGrab';
import { LIMB_LABEL, type LimbId } from './AquaLimbs';
import { DEATH_TUNE } from './AquaDeath';
import { buildCrayfishMesh, CRAY_BONE_COUNT, type CrayShape } from './crayfishModel';
import type { AquariumRenderer } from './AquariumRenderer';

export interface CrayRemainSave {
  part: LimbId | 'body' | 'shell';
  shape: CrayShape;
  keep: number;
  bones: number[][];
  off: V3;
  at: V3;
  q: Q4;
  left: number;
  age: number;
}

export interface CraySave {
  at: V3;
  heading: number;
  lost: LimbId[];
  regenT: number;
  moltT: number;
  deadT: number | null;
  remains: CrayRemainSave[];
}

/** 切れた部位・遺体・抜け殻は同じ物理とボーン描画を使う。 */
export class CrayRemains {
  private readonly entries = new Map<Prop, CrayRemainSave>();
  private readonly parts = new WeakMap<TriMesh, Map<number, TriMesh>>();
  private serial = 0;
  readonly props: Prop[] = [];

  constructor(private readonly physics: PropSystem, private readonly render: AquariumRenderer, private readonly view: CrayView) {}

  spawn(cf: Crayfish, part: CrayRemainSave['part']): Prop {
    const pose = this.view.snapshot(cf);
    const single = part !== 'body' && part !== 'shell';
    let keep = single ? crayLimbMask(part) : (1 << CRAY_BONE_COUNT) - 1;
    if (!single) for (const id of cf.limbs.lost) keep &= ~crayLimbMask(id);
    const off: V3 = [0, 0, 0];
    cf.gripCenter(single ? part : 'body', off);
    if (!single) off[2] -= 0.18 * cf.s;
    const at = cf.toWorld(off, undefined, false);
    const q: Q4 = [0, Math.sin(cf.heading / 2), 0, Math.cos(cf.heading / 2)];
    const shape = CrayView.shape();
    let tri = pose.tri;
    if (single) {
      let parts = this.parts.get(tri);
      if (!parts) this.parts.set(tri, parts = new Map());
      let piece = parts.get(keep);
      if (!piece) parts.set(keep, piece = buildCrayfishMesh(shape, keep));
      tri = piece;
    }
    return this.add({ part, shape, keep, bones: pose.bones.slice(0, CRAY_BONE_COUNT).map((m) => m.toArray()), off, at, q, left: 1, age: 0 }, tri);
  }

  private add(data: CrayRemainSave, tri: TriMesh): Prop {
    const { part, at, q, shape, keep, off } = data, s = shape.s;
    const shell = part === 'shell', whole = part === 'body' || shell;
    const claw = part === 'clawL' || part === 'clawR';
    const semi: V3 = whole ? [0.25 * s, 0.1 * s, (0.34 + 0.13 * shape.tail) * s] : claw
      ? [0.105 * s * shape.claw, 0.055 * s * shape.claw, 0.15 * s * shape.claw]
      : [0.12 * s * shape.leg, 0.035 * s, 0.065 * s * shape.leg];
    const mass = (shell ? 0.06 : whole ? 0.95 : claw ? 0.08 : 0.035) * s ** 3;
    const name = part === 'shell' ? 'ザリガニの抜け殻' : part === 'body' ? 'ザリガニの遺体' : `ザリガニの${LIMB_LABEL[part]}`;
    const p = new Prop(`cray-remain-${this.serial++}`, whole ? 'corpse' : 'limb', s, at, 0, { semi, mass, name, q });
    this.physics.props.push(p);
    p.wake();
    if (!shell) p.food = { kind: 'crayfish', size: (whole ? 1 : claw ? 0.28 : 0.13) * s ** 2 };
    p.left = data.left;
    this.entries.set(p, data);
    this.props.push(p);
    if (this.entries.size > CRAY_REMAINS_MAX) {
      const oldest = this.props.find((entry) => entry !== p && !entry.held);
      if (oldest) this.remove(oldest);
    }
    const bones = data.bones.map((b) => new THREE.Matrix4().fromArray(b));
    const tint: [number, number] | undefined = shell ? [0xd4a286, 0.6] : whole ? [DEATH_TUNE.tint, DEATH_TUNE.tintK] : undefined;
    this.render.setLimbPose(p, bones, keep, off, tri, { tint });
    return p;
  }

  remove(p: Prop) {
    if (!this.entries.delete(p)) return;
    this.props.splice(this.props.indexOf(p), 1);
    this.physics.remove(p);
  }

  update(dt: number, pieceLife: number) {
    for (const [p, data] of this.entries) {
      data.age += dt;
      if (p.held) continue;
      const life = data.part === 'body' ? DEATH_TUNE.corpseLife : pieceLife;
      if (data.age >= life) this.remove(p);
    }
  }

  toSave(): CrayRemainSave[] {
    return [...this.entries].map(([p, data]) => ({ ...data, at: [...p.p], q: [...p.q], left: p.left }));
  }

  restore(list: CrayRemainSave[]) {
    for (const p of this.entries.keys()) this.remove(p);
    const meshes = new Map<string, TriMesh>();
    for (const data of list) {
      const key = JSON.stringify([data.shape, data.keep]);
      let tri = meshes.get(key);
      if (!tri) meshes.set(key, tri = buildCrayfishMesh(data.shape, data.keep));
      this.add({ ...data }, tri);
    }
  }
}
