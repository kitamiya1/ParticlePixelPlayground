import * as THREE from 'three';
import { visitWorld } from './HabitatPlan';
import { FIELD_LIVE_LAYOUT, type BoxLike, type FieldLayout } from './AquaField';
import { buildDigChunk } from './AquariumBuild';
import { DIG } from './AquariumDig';
import { standBottom, tankHardware, tankPanels, tankPlacements, type TankPlacement } from './AquaTankPlacement';
import type { TankInstance, TankSpace } from './AquaTankSpace';
import type { ScaleView } from './AquaScale';
import { withCellScale, type TriMesh } from '../render/pixelmesh/MeshBuild';

type Geometry = (mesh: TriMesh) => THREE.BufferGeometry;
const weathered = new THREE.MeshBasicMaterial({ color: 0x6d5846 });
const frame = new THREE.MeshBasicMaterial({ color: 0x4c5759 });
const edge = new THREE.MeshBasicMaterial({ color: 0x8ebabe });
const litPanel = new THREE.MeshBasicMaterial({ color: 0xffefcf });
const bed = new THREE.MeshBasicMaterial({ color: 0x887352 });

/** 飼育用の粒と明暗は面上で作り、底床の接触・掘削は他の槽と共通にする。 */
function nurseryBed(lit:boolean,habitat?:TankPlacement['habitat'],ground=0) {
  return new THREE.ShaderMaterial({
    uniforms:{soil:{value:new THREE.Vector3(...[[1,1,1],[.88,.76,.61],[.87,.96,1.06],[.66,.54,.49]][ground])},light:{value:lit?1:.42}, clock:{value:0},
      tint:{value:new THREE.Vector3(...(habitat==='marine'?[.86,1.24,1.48]:habitat==='fresh'?[.76,1.18,1.14]:[1,1,1]))},
      shadows:{value:Array.from({length:3},()=>new THREE.Vector4(0,0,0,0))}},
    defines:habitat?{SCHOOL:1}:{},
    vertexShader:`varying vec2 grain;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        grain=p.xz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`varying vec2 grain; uniform float light; uniform vec3 soil;
      #ifdef SCHOOL
        uniform float clock;
        uniform vec3 tint;
        uniform vec4 shadows[3];
      #endif
      float hash(vec2 v){return fract(sin(dot(v,vec2(63.23,19.59)))*3568.41);}
      void main(){
        vec2 p=grain*14.;
        p.x+=step(.5,fract(floor(p.y)*.5))*.5;
        float n=hash(floor(p));
        float ridge=length(fract(p)-vec2(.47,.43));
        float patchiness=sin(grain.x*2.65+1.37*cos(grain.y*3.))+cos(grain.y*3.+grain.x);
        vec3 sand=mix(vec3(.29,.34,.31),vec3(.49,.46,.34),.48+patchiness*.13);
        sand*=.94+n*.12-.105*smoothstep(.35,.55,ridge);
        #ifdef SCHOOL
          float phase=clock*.78;
          vec2 wave=grain*2.4+sin(grain.yx*3.2+phase)+.46*cos(grain*.92-phase);
          float lace=abs(sin(wave.x+phase)+cos(wave.y-.7*phase));
          sand*=tint*(.92+.20*(1.-smoothstep(.0,.19,lace)));
          for(int i=0;i<3;i++){
            vec4 s=shadows[i];
            if(s.z>0.) {
              vec2 q=grain-s.xy;
              float x=dot(q,vec2(sin(s.w),cos(s.w)));
              float y=dot(q,vec2(cos(s.w),-sin(s.w)));
              sand*=.64+.36*smoothstep(.04,1.,length(vec2(x,y*2.3))/s.z);
            }
          }
        #endif
        gl_FragColor=vec4(sand*soil*light,1.);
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
    if (material === 'glass') {
      addBox(alpha, box, glass).renderOrder = 1.7;
      // 薄いガラスが背景に溶けても、槽の開口と縁に掛かった物を判別できるようにする。
      if (box.max[1]===t.topY) addBox(solid,{min:[box.min[0],t.topY-.1,box.min[2]],max:box.max},edge);
    }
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
  private readonly tails: THREE.Group[] = [];
  private readonly schoolBed?: THREE.ShaderMaterial;
  private readonly terrain: THREE.Mesh[];
  private work: { todo: number[]; built: Map<number, { geo: THREE.BufferGeometry; collision: ReturnType<TankInstance['world']['digCollision']['prepare']> }> } | null = null;
  private lastStep = -1;
  private grow?:ReturnType<typeof import('./HabitatPlants').gardenView>;
  private preparing=false;
  private panel?:THREE.Mesh;
  private floor?:THREE.MeshBasicMaterial;

  constructor(readonly tank: TankInstance, private readonly material: THREE.Material,
    private readonly geometry: Geometry, fish: THREE.BufferGeometry, private readonly shrimp: THREE.BufferGeometry) {
    const { world, placement } = tank;
    fillShell(this.solid, this.alpha, placement, world.panels);
    if (tank.lamp.face) {
      const { box } = tank.lamp.face;
      this.panel=addBox(this.solid, { min: [box.min[0], box.min[1]-.015, box.min[2]], max: box.max }, litPanel);
      this.panel.visible=!!tank.lamp.gain;
    }
    const { dig, bounds: b } = world;
    if(tank.previewFish)this.schoolBed=nurseryBed(tank.lamp.gain>0,placement.habitat);
    if(visitWorld) this.schoolBed=nurseryBed(!!tank.lamp.gain,placement.land?undefined:placement.habitat,placement.bed);
    const floor = this.schoolBed ?? (tank.divider===undefined?bed.clone():nurseryBed(tank.lamp.gain>0));
    if(floor instanceof THREE.MeshBasicMaterial) (this.floor=floor).color.setHex([0x887352,0x715949,0x817e72,0x584335][placement.bed]).multiplyScalar(.55 + tank.lightSample(0, placement.substrate, 0) * .6);
    this.terrain = Array.from({ length: dig.ncx*dig.ncz }, (_, i) => {
      const x = b.minX+(i%dig.ncx)*DIG.chunk, z = b.minZ+Math.floor(i/dig.ncx)*DIG.chunk;
      return addBox(this.solid, { min: [x, -.02, z],
        max: [Math.min(x+DIG.chunk, b.maxX), placement.substrate, Math.min(z+DIG.chunk, b.maxZ)] }, floor);
    });
    if(tank.previewFish && tank.life.fishOn){
      // 標本の尾柄は x=-.24。粗い格子の体と尾を一度だけ作り、個体間で共有。
      const {tri}=withCellScale(1.65,tank.previewFish.build);
      const part=(id:number)=> {
        const index=tri.index.filter(i=>tri.bone?.[i]===id);
        return geometry({...tri,index,triCount:index.length/3});
      };
      const body=part(0), fin=part(1);
      for(const _ of tank.life.fish){
        const m=new THREE.Mesh(body,material), hinge=new THREE.Group(), tail=new THREE.Mesh(fin,material);
        hinge.position.x=-.24;
        tail.position.x=.24;
        hinge.add(tail);
        m.add(hinge);
        this.tails.push(hinge);
        this.creatures.push(m);
      }
    }
    // 遊泳比較の標本以外の小魚は本編の描画が主水槽と同じ配布キットの束で描く（AquariumRenderer.tankFish）
    void fish;
    if (tank.life.shrimpOn) for (const _ of tank.life.shrimp) this.creatures.push(new THREE.Mesh(shrimp, material));
    for (const mesh of this.creatures) this.solid.add(mesh);

  }

  rebuild(limit: number,changed?:(t:TankInstance,ids:Iterable<number>)=>void) {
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
    changed?.(this.tank,w.built.keys());
    this.work = null;
    return d.dirty.size > 0;
  }

  draw() {
    if (this.lastStep === this.tank.lastStep) return;
    this.lastStep = this.tank.lastStep;
    const { life, garden, world, placement, lamp } = this.tank;
    if(this.panel && this.panel.visible!==!!lamp.gain) {
      this.panel.visible=!!lamp.gain;
      if(this.schoolBed)this.schoolBed.uniforms.light.value=lamp.gain?1:.42;
      this.floor?.color.setHex([0x887352,0x715949,0x817e72,0x584335][placement.bed]).multiplyScalar(.55+this.tank.lightSample(0,placement.substrate,0)*.6);
    }
    if(!this.preparing && (garden.patches.length || placement.snail)) {
      this.preparing=true;
      import('./HabitatPlants').then(m=>{this.grow=m.gardenView(this.solid,this.material,world);});
    }
    this.grow?.(garden);
    if(this.schoolBed)this.schoolBed.uniforms.clock.value=this.tank.lastStep;
    let i = 0;
    for (const list of [this.tank.previewFish && life.fishOn ? life.fish : [], life.shrimpOn ? life.shrimp : []]) for (const a of list) {
      if(!this.creatures[i]) {
        const extra=new THREE.Mesh(this.shrimp,this.material);
        this.creatures.push(extra);
        this.solid.add(extra);
      }
      const m = this.creatures[i++];
      const growth='pitch' in a ? 1 : life.shrimpAge?.(a)??1;
      m.visible = growth>0 && !a.eat?.gone;
      m.position.set(a.x, a.y, a.z);
      if(this.tank.previewFish && 'pitch' in a){
        m.rotation.set(0,a.heading-Math.PI/2,a.pitch,'YXZ');
        m.scale.setScalar(this.tank.previewFish.scale);
        this.tails[i-1].rotation.y=.39*Math.sin(a.phase);
        const [x,,z]=this.tank.toWorld(a.x,a.y,a.z);
        this.schoolBed!.uniforms.shadows.value[i-1].set(x,z,m.visible?m.scale.x*.6:0,a.heading+this.tank.placement.yaw);
        continue;
      }
      m.rotation.y = a.heading;
      m.scale.setScalar((a.eat?.left ?? 1)*(.26+.74*growth));
    }
    for(;i<this.creatures.length;i++)this.creatures[i].visible=false;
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

  // 視界に入るまでシーンに加えない水槽も、共有する材質の代表だけ起動時に準備する。
  // 魚がいない最初の槽や、水のない槽だけを見て終わらない。
  warmup(visit: (object: THREE.Object3D, scene: THREE.Scene) => void) {
    let shell=false, surface=false, life=false, special=false;
    for (const d of this.drawings.values()) {
      const wet=d.tank.placement.bounds.waterY>d.tank.placement.substrate;
      const school=d.tank.previewFish || d.tank.divider!==undefined;
      const inhabited=d.tank.life.fishOn || d.tank.life.shrimpOn;
      if (!shell || (inhabited && !life) || (school && !special)) visit(d.solid,this.solid);
      if (!shell || (wet && !surface)) visit(d.alpha,this.alpha);
      shell=true;
      surface ||= wet;
      life ||= inhabited;
      special ||= !!school;
    }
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

  bedChanged?:(t:TankInstance,ids:Iterable<number>)=>void;
  updateTerrain(active?: string) {
    const dirty = this.space.dirty;
    const id = active && dirty.has(active) ? active : dirty.values().next().value;
    if (id && !this.drawings.get(id)?.rebuild(2,this.bedChanged)) dirty.delete(id);
  }

  restoreTerrain() {
    for (const d of this.drawings.values()) d.rebuild(Infinity,this.bedChanged);
  }

  hideDraftBeds(ids:ReadonlySet<string>){
    for(const [key,e] of this.previewEntries){
      const bed=e.solid.getObjectByName('draft-bed');
      if(bed)bed.visible=!ids.has(key);
    }
  }
  hideDraftTank(id?:string){
    for(const [key,e] of this.previewEntries)e.solid.visible=e.alpha.visible=key!==id;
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
      const { bounds: b } = p;
      const {panels,lamp}=tankHardware(b,standBottom(p.origin[1]));
      fillShell(solid, alpha, p, [...tankPanels(b), ...panels, {material:'fixture',box:lamp}]);
      addBox(solid, { min: [b.minX, 0, b.minZ], max: [b.maxX, p.substrate, b.maxZ] }, bed).name='draft-bed';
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
