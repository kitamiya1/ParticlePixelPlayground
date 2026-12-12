import * as THREE from 'three';
import { FIELD_LIVE_LAYOUT, type BoxLike, type FieldLayout } from './AquaField';
import { buildDigChunk } from './AquariumBuild';
import { DIG } from './AquariumDig';
import { tankPanels, tankPlacements, type TankPlacement } from './AquaTankPlacement';
import type { TankInstance, TankSpace } from './AquaTankSpace';
import type { ScaleView } from './AquaScale';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';

type Geometry = (mesh: TriMesh) => THREE.BufferGeometry;
const weathered = new THREE.MeshBasicMaterial({ color: 0x6d5846 });
const frame = new THREE.MeshBasicMaterial({ color: 0x4c5759 });
const litPanel = new THREE.MeshBasicMaterial({ color: 0xffefcf });
const bed = new THREE.MeshBasicMaterial({ color: 0x887352 });

/** 飼育用の粒と明暗は面上で作り、底床の接触・掘削は他の槽と共通にする。 */
function nurseryBed(lit:boolean) {
  return new THREE.ShaderMaterial({
    uniforms:{light:{value:lit?1:.42}},
    vertexShader:`varying vec2 grain;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        grain=p.xz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`varying vec2 grain; uniform float light;
      float hash(vec2 v){return fract(sin(dot(v,vec2(63.23,19.59)))*3568.41);}
      void main(){
        vec2 p=grain*14.;
        p.x+=step(.5,fract(floor(p.y)*.5))*.5;
        float n=hash(floor(p));
        float ridge=length(fract(p)-vec2(.47,.43));
        float patchiness=sin(grain.x*2.65+1.37*cos(grain.y*3.))+cos(grain.y*3.+grain.x);
        vec3 sand=mix(vec3(.29,.34,.31),vec3(.49,.46,.34),.48+patchiness*.13);
        sand*=.94+n*.12-.105*smoothstep(.35,.55,ridge);
        gl_FragColor=vec4(sand*light,1.);
      }`,
  });
}
const glass = new THREE.MeshBasicMaterial({ color: 0x88b6b8, transparent: true, opacity: .12, depthWrite: false });
const water = new THREE.MeshBasicMaterial({ color: 0x55898d, transparent: true, opacity: .26, depthWrite: false, side: THREE.DoubleSide });

function addBox(group: THREE.Group, box: { min: number[]; max: number[] }, mat: THREE.Material) {
  const { min: a, max: b } = box;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(b[0]-a[0], b[1]-a[1], b[2]-a[2]), mat);
  mesh.position.set((a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2);
  group.add(mesh);
  return mesh;
}

function fillShell(solid: THREE.Group, alpha: THREE.Group, p: TankPlacement, panels = tankPanels(p.bounds)) {
  const { bounds: t, origin, yaw } = p;
  for (const group of [solid, alpha]) {
    group.position.set(...origin);
    group.rotation.y = yaw;
  }
  for (const { box, material } of panels) {
    if (material === 'glass') addBox(alpha, box, glass).renderOrder = 1.7;
    else addBox(solid, box, material === 'stand' || material === 'bottom' ? weathered : frame);
  }
  if (t.waterY > p.substrate) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(t.maxX-t.minX, t.maxZ-t.minZ).rotateX(-Math.PI/2), water);
    mesh.position.y = t.waterY;
    mesh.renderOrder = 2;
    alpha.add(mesh);
  }
}

class TankDrawing {
  readonly solid = new THREE.Group();
  readonly alpha = new THREE.Group();
  private readonly creatures: THREE.Mesh[] = [];
  private readonly terrain: THREE.Mesh[];
  private work: { todo: number[]; built: Map<number, { geo: THREE.BufferGeometry; collision: ReturnType<TankInstance['world']['digCollision']['prepare']> }> } | null = null;
  private lastStep = -1;

  constructor(readonly tank: TankInstance, private readonly material: THREE.Material,
    private readonly geometry: Geometry, fish: THREE.BufferGeometry, shrimp: THREE.BufferGeometry) {
    const { world, placement } = tank;
    fillShell(this.solid, this.alpha, placement, world.panels);
    if (tank.lamp.gain && tank.lamp.face) {
      const { box } = tank.lamp.face;
      addBox(this.solid, { min: [box.min[0], box.min[1]-.015, box.min[2]], max: box.max }, litPanel);
    }
    const { dig, bounds: b } = world;
    const floor = tank.divider===undefined?bed.clone():nurseryBed(tank.lamp.gain>0);
    if(floor instanceof THREE.MeshBasicMaterial) floor.color.multiplyScalar(.55 + tank.lightSample(0, placement.substrate, 0) * .6);
    this.terrain = Array.from({ length: dig.ncx*dig.ncz }, (_, i) => {
      const x = b.minX+(i%dig.ncx)*DIG.chunk, z = b.minZ+Math.floor(i/dig.ncx)*DIG.chunk;
      return addBox(this.solid, { min: [x, -.02, z],
        max: [Math.min(x+DIG.chunk, b.maxX), placement.substrate, Math.min(z+DIG.chunk, b.maxZ)] }, floor);
    });
    if (tank.life.fishOn) for (const _ of tank.life.fish) this.creatures.push(new THREE.Mesh(fish, material));
    if (tank.life.shrimpOn) for (const _ of tank.life.shrimp) this.creatures.push(new THREE.Mesh(shrimp, material));
    for (const mesh of this.creatures) this.solid.add(mesh);

  }

  rebuild(limit: number) {
    const { world } = this.tank, d = world.dig;
    if (!this.work && d.dirty.size) {
      d.snapshot();
      this.work = { todo: [...d.dirty], built: new Map() };
      d.dirty.clear();
    }
    const w = this.work;
    if (!w) return false;
    while (limit-- > 0 && w.todo.length) {
      const id = w.todo.pop()!;
      const mesh = buildDigChunk(world, { sample: this.tank.lightSample }, id % d.ncx, Math.floor(id / d.ncx), 'snap');
      w.built.set(id, { geo: this.geometry(mesh), collision: world.digCollision.prepare(mesh) });
    }
    if (w.todo.length) return true;
    for (const [id, chunk] of w.built) {
      const mesh = this.terrain[id];
      mesh.geometry.dispose();
      mesh.geometry = chunk.geo;
      mesh.material = this.material;
      mesh.position.set(0,0,0);
      world.digCollision.commit(id, chunk.collision);
    }
    d.commit();
    this.work = null;
    return d.dirty.size > 0;
  }

  draw() {
    if (this.lastStep === this.tank.lastStep) return;
    this.lastStep = this.tank.lastStep;
    const { life } = this.tank;
    let i = 0;
    for (const list of [life.fishOn ? life.fish : [], life.shrimpOn ? life.shrimp : []]) for (const a of list) {
      const m = this.creatures[i++];
      m.visible = !a.eat?.gone;
      m.position.set(a.x, a.y, a.z);
      m.rotation.y = a.heading;
      m.scale.setScalar(a.eat?.left ?? 1);
    }
  }
}

/** カメラの区画判定を水槽のまとまりにも使う。編集中は下書きの形を描く。 */
export class AquaTankView {
  private readonly drawings = new Map<string, TankDrawing>();
  private readonly previewSolid = new THREE.Group();
  private readonly previewAlpha = new THREE.Group();
  private preview = false;
  private previewKey = '';
  private visible = new Set<TankDrawing>();
  private visibleNext = new Set<TankDrawing>();
  private readonly box = new THREE.Box3();
  private readonly previewEntries = new Map<string, { key: string; solid: THREE.Group; alpha: THREE.Group }>();

  constructor(private readonly space: TankSpace, geometry: Geometry, private readonly solid: THREE.Scene, private readonly alpha: THREE.Scene,
    material: THREE.Material, fish: THREE.BufferGeometry, shrimp: THREE.BufferGeometry) {
    for (const [id, tank] of space.instances) this.drawings.set(id, new TankDrawing(tank, material, geometry, fish, shrimp));
    solid.add(this.previewSolid);
    alpha.add(this.previewAlpha);
    this.previewSolid.visible = this.previewAlpha.visible = false;
    FIELD_LIVE_LAYOUT.add((layout, preview) => this.showDraft(layout, preview));
  }

  draw(view: ScaleView) {
    const next = this.visibleNext;
    next.clear();
    if (!this.preview) this.space.visitVisible((box: BoxLike) => {
      this.box.min.fromArray(box.min);
      this.box.max.fromArray(box.max);
      return view.boxVisible(this.box);
    }, tank => {
      const d = this.drawings.get(tank.placement.id)!;
      next.add(d);
      d.draw();
      if (this.visible.has(d)) return;
      this.solid.add(d.solid);
      this.alpha.add(d.alpha);
    });
    for (const d of this.visible) if (!next.has(d)) {
      d.solid.removeFromParent();
      d.alpha.removeFromParent();
    }
    this.visibleNext = this.visible;
    this.visible = next;
  }

  updateTerrain(active?: string) {
    const dirty = this.space.dirty;
    const id = active && dirty.has(active) ? active : dirty.values().next().value;
    if (id && !this.drawings.get(id)?.rebuild(2)) dirty.delete(id);
  }

  restoreTerrain() {
    for (const d of this.drawings.values()) d.rebuild(Infinity);
  }

  private showDraft(l: FieldLayout, editing: boolean) {
    this.preview = editing;
    this.previewSolid.visible = this.previewAlpha.visible = editing;
    if (!editing) return;
    const placements = tankPlacements(l);
    const key = JSON.stringify(placements);
    if (this.previewKey === key) return;
    this.previewKey = key;
    const keep = new Set<string>();
    const dispose = (group: THREE.Group) => {
      group.removeFromParent();
      for (const mesh of group.children as THREE.Mesh[]) mesh.geometry.dispose();
    };
    for (const p of placements) {
      keep.add(p.id);
      const key = JSON.stringify(p), before = this.previewEntries.get(p.id);
      if (before?.key === key) continue;
      if (before) {
        dispose(before.solid);
        dispose(before.alpha);
      }
      const solid = new THREE.Group(), alpha = new THREE.Group();
      fillShell(solid, alpha, p);
      const { bounds: b } = p;
      addBox(solid, { min: [b.minX, 0, b.minZ], max: [b.maxX, p.substrate, b.maxZ] }, bed);
      this.previewSolid.add(solid);
      this.previewAlpha.add(alpha);
      this.previewEntries.set(p.id, { key, solid, alpha });
    }
    for (const [id, e] of this.previewEntries) if (!keep.has(id)) {
      dispose(e.solid);
      dispose(e.alpha);
      this.previewEntries.delete(id);
    }
  }
}
