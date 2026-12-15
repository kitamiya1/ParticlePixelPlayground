/**
 * 配布の Objects Kit（なちゃっと水族館・CC0）の水草 13 種を本編の水草にする（2026-12-15。docs/aquarium/kit-plants/report.md）。
 *
 * - 形と質感：配布の glb をそのまま（葉の切り抜き・両面・頂点色の陰）。実寸（m）を本編の縮尺（WORLD_PER_MM）で描く。
 * - 栽培：HabitatLife の株・苗に品種を持たせ、配置株は複製 ID で保存と結ぶ。
 * - 登録：フィールドエディターの分類「水草」に未配置の原型（`plant:kit-<id>`）として出す。ユーザーが「新規配置」で置く（AI は置かない）。
 *   根元は置いた所の真下の面（砂・岩・流木）に合わせる（属性「下の面に植える」）。
 * - 既存の水草の仕組みにつなぐ：置いた株は植物の表（PlantTable）に 1 本として入り、カニ・挟んだ物が押すとしなる（PlantField）、
 *   鋏で茎を挟んで引く・抜く・ちぎる（AquaCatch の PlantGrab）が同じ。抜いた株・ちぎった上の部分は挟んだまま運べるかけら
 *   （WeedPieces の模型のかけら）になり、砂の上で放すとそこに根付く（移植）。
 * - 揺れ：水の流れ（AquaCurrent.currentAt）の向きへ高さの 2 乗でなびき、静かな水でも葉先がゆっくり揺れる。曲げは円盤の水草と同じ式
 *   （render/surfel/plantBend.ts）。
 * - 読み込み：置いた種だけ読む。生き物検証場では `?kitplants=all`（または `?kitplants=vallis,rotala`）で見本の列を植える。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_PER_MM } from './AquaCreatureSize';
import { SCALE, type ScaleView } from './AquaScale';
import { replaced, attrOf, clonesOf, effXf, FIELD, hiddenField, mapPoint, registerField, xfMatrix, type FieldAttr, type FieldLayout, type V3 } from './AquaField';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { PLANT_BEND_DECL, PLANT_BEND_FN } from '../render/surfel/plantBend';
import type { KitMaterialMaker } from './KitShrimp';
import type { PlantField } from './AquaPlants';
import type { AquariumWorld } from './AquariumWorld';
import type { PointsOut } from './AquariumBuild';

import { KIT_PLANTS, kitDef, care, type KitPlantDef } from './KitPlantDefs';
import { bedCount, carriedPlants, dormantPlants, type Garden, type Patch } from './HabitatLife';
import type { TankInstance, TankSpace } from './AquaTankSpace';
import type { Prop, PropSystem } from './AquaGrab';

/** 配布の 1 m を本編の長さへ */
const WU_PER_M = WORLD_PER_MM * 1000;
const SRC = 'plant:kit-';
const CAT = '水草';

const ATTRS: FieldAttr[] = [
  { key: 'snap', label: '下の面に植える', kind: 'bool', def: true, desc: '根元を置いた所の真下の面（砂・岩・流木）に合わせる。外すと置いた高さのまま' },
];

function dims(d: KitPlantDef): [number, number, number] {
  return [d.cm[0] / 100 * WU_PER_M, d.cm[1] / 100 * WU_PER_M, d.cm[2] / 100 * WU_PER_M];
}

/** 読み込み前・配置編集中の影。原寸の外形、株元、葉の開きが分かる軽い葉束。 */
export function plantPreview(d:KitPlantDef){
  const [w,h,depth]=dims(d),mb=new MeshBuilder();
  const carpet=d.kind===4, broad=d.kind===2||d.kind===3;
  const red=d.id==='rotala'||d.id==='ludwigia';
  for(let j=0;j<20;j++){
    const a=j*Math.PI*.5+Math.floor(j/4)*.39, c=Math.cos(a),s=Math.sin(a);
    const r=1-Math.floor(j/4)*.205, tall=1-(r-.18)*(carpet ? .18 : broad ? .56 : .27);
    let l=0,b=0;
    for(let k=0;k<=5;k++){
      const f=k/5, reach=r*(carpet ? .8+.2*f : broad ? f*f : .62*f+.38*f*f);
      const spread=(broad ? .105 : carpet ? .045 : .029)*(.09+Math.sin(Math.PI*f));
      const vert=(side:number)=>mb.vertex(w*(c*reach*.5+side*s*spread),h*tall*f,depth*(s*reach*.5-side*c*spread),
        -c,.45,-s,red?100+88*f:33+48*f,red?72+37*f:81+85*f,red?51:43+26*f,.48+.42*f,0);
      const left=vert(-1),right=vert(1);
      if(k){
        mb.tri(l,b,left,-c,.45,-s);mb.tri(b,right,left,-c,.45,-s);
        mb.tri(l,left,b,c,-.45,s);mb.tri(b,left,right,c,-.45,s);
      }
      l=left;b=right;
    }
  }
  return mb.finish();
}

function shapeOf(d: KitPlantDef) {
  const [w, h, dd] = dims(d);
  const box = { min: [-w / 2, 0, -dd / 2] as V3, max: [w / 2, h, dd / 2] as V3 };
  // 選ぶときの形：草の広がりの楕円柱
  const sd = (x: number, y: number, z: number) => Math.max((Math.hypot(x / (w / 2), z / (dd / 2)) - 1) * Math.min(w, dd) / 2, Math.abs(y - h / 2) - h / 2);
  return { box, sd, preview: () => plantPreview(d), noContact: true };
}

/** 登録（起動時に 1 回）：種ごとの未配置の原型と、配置データにある複製 */
export function registerKitPlants(layout: FieldLayout = FIELD.layout) {
  for (const d of KIT_PLANTS) {
    const src = SRC + d.id;
    for (const id of [src, ...clonesOf(src, layout).map((c) => c.id)]) {
      registerField({
        id, src: id === src ? undefined : src, kind: 'prop', cat: CAT, adapter: 'static', catalogOnly: id === src,
        label: `${d.label}${id === src ? '' : ' ' + id.split('~')[1]}`, attrs: ATTRS, pivot: [0, 0, 0],
        variant: () => shapeOf(d),
        ops: { create: true, dup: true, del: true, rot: [true, true, true], scale: [true, true, true] },
        ...shapeOf(d),
        note: `${d.sci}。配布の Objects Kit（CC0）の模型。実寸 ${d.cm.join(' × ')} cm（幅・高さ・奥行）。` +
          care(d) + 'カニが押すとしなり、鋏で抜く・移植できる。',
      });
    }
  }
}

/** 置いた 1 株。root は世界座標、Garden では各槽の座標に変換する。 */
export interface KitPlantPlaced {
  fid: string;
  snap?:boolean;
  def: KitPlantDef;
  /** 根元（世界） */
  root: V3;
  /** 模型の座標 → 世界（向き・大きさ。平行移動は root） */
  basis: THREE.Matrix4;
  /** 本編の高さ（世界） */
  height: number;
  /** 植物の表の番号（PlantField） */
  pid: number;
}

/** 生き物検証場の見本の列（?kitplants=all・?kitplants=vallis,rotala）。 */
function sampleIds(): string[] {
  const q = new URLSearchParams(location.search).get('kitplants');
  if (!q) return [];
  return q === 'all' ? KIT_PLANTS.map((d) => d.id) : [...new Set(q.split(','))].filter(id=>kitDef(id));
}

/**
 * 置いた株の根元を決め、植物の表へ 1 本ずつ足す（AquariumBuild.buildAquariumSurfels から。円盤は足さない）。
 * 表の高さは模型の高さ（水面を越える分は水面の少し下まで縮める：長い葉は水面に沿って伸びる代わり）
 */
export function anchorKitPlants(P: PointsOut, world: AquariumWorld): KitPlantPlaced[] {
  const out: KitPlantPlaced[] = [];
  const add = (fid: string, d: KitPlantDef, m: THREE.Matrix4, at: V3, snap: boolean) => {
    const root: V3 = [...at];
    const tank=world.tanks?.at(...at), w=tank?.world??world;
    const [x,y,z]=tank?tank.toLocal(...at):at;
    if(snap){
      const bottom=w.surfaceBelow(x,Math.min(y+.3,w.bounds.topY),z);
      root[1]=bottom+(tank?.placement.origin[1]??0);
    }
    const height=dims(d)[1]*new THREE.Vector3().setFromMatrixColumn(m,1).length();
    P.anchor(root[0], root[1], root[2], d.kind);
    const pid = P.plants.kind.length - 1;
    P.plants.top[pid] = root[1] + height;
    P.noAnchor();
    out.push({ fid, def: d, root, basis: m, height, pid, snap });
  };
  for (const d of KIT_PLANTS) {
    for (const c of clonesOf(SRC + d.id)) {
      if (hiddenField(c.id)) continue;
      const xf = xfMatrix(effXf(c.id), [0, 0, 0]);
      const at = mapPoint(xf, 0, 0, 0);
      const m = new THREE.Matrix4().set(xf[0], xf[1], xf[2], 0, xf[4], xf[5], xf[6], 0, xf[8], xf[9], xf[10], 0, 0, 0, 0, 1);
      add(c.id, d, m, at, !!attrOf(c.id, 'snap', true as boolean));
    }
  }
  // 見本は保存なしの検証専用。
  const ids = world.stand.lab||new URLSearchParams(location.search).has('nosave')?sampleIds():[];
  // 出現点 (-4,5) の後方を空け、まず正面に低い株。背の高い列は奥。
  for(const [n,id] of ids.entries()){
    const d=kitDef(id)!;
    const x=n<6?-12+n*3.05:-10+(n-6)*2.05, z=n<6?-3.8:.65;
    const k=Math.min(1,3/dims(d)[0],3.6/dims(d)[1]);
    const m=new THREE.Matrix4().makeRotationY(n*2.4).scale(new THREE.Vector3(k,k,k));
    add('sample:'+id,d,m,[x,world.groundAt(x,z),z],true);
  }
  return out;
}

/** 頂点：模型の座標 → 世界、水流と揺れ、かき分けの曲げ（円盤の水草と同じ式）。かけら（uPlantI < 0）は曲げない */
const KIT_PLANT_VERT = /* glsl */ `
uniform vec4 uKitColor;
uniform float uPlantI;
uniform vec4 uSway;   // xz = 草の先のなびき（世界）、z = 静かな水での揺れの大きさ、w = 位相
uniform float uKitH;  // 模型の高さ（模型の座標）
uniform vec2 uClip;   // 残す高さの下限と上限（模型の座標）。二度目の切断でも上を復元しない
uniform float uTime;
${PLANT_BEND_DECL}
${PLANT_BEND_FN}
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
varying vec3 vRest;
varying vec3 vRestN;
varying float vKitA;
varying vec2 vKitUv;
varying vec2 vKitClip;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // 非一様な拡縮でも葉の陰を保つ（直交する三軸の逆転置）。
  mat3 m = mat3(modelMatrix);
  vNormal = normalize(m * (normal / vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  float f = clamp(position.y / max(uKitH, 1e-4), 0.0, 1.0);
  if (uPlantI >= 0.0) {
    // 水流へなびく（高さの 2 乗）＋ 静かな水でもゆっくり揺れる（葉ごとに少しずれる）
    float f2 = f * f;
    vec2 wob = vec2(sin(uTime * 0.83 + uSway.w + wp.x * 1.7 + wp.y * 0.9), cos(uTime * 0.61 + uSway.w * 1.3 + wp.z * 1.5 + wp.y * 0.7));
    vec2 drift = (uSway.xy + wob * uSway.z) * f2;
    wp.xz += drift;
    float h = max(.05, uKitH * length(m[1]));
    wp.y -= dot(drift, drift) / (2.0 * h * max(.05,f));
    vNormal = normalize(vec3(vNormal.x, vNormal.y - 2.0 * dot(drift,vNormal.xz) / (h * max(.05,f)), vNormal.z));
    wp.xyz = pppPlantBend(wp.xyz, uPlantI, normalize(modelMatrix[1].xyz));
  }
  vWorld = wp.xyz;
#if defined(USE_COLOR_ALPHA)
  vColor = pow(max(color.rgb * uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#elif defined(USE_COLOR)
  vColor = pow(max(color * uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#else
  vColor = pow(max(uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#endif
  vKitA = uKitColor.a;
  vRest = position;
  vRestN = normal;
  vKitUv = uv;
  vMisc = vec2(1.0, 0.25);
  vKitClip = vec2(position.y-uClip.x,uClip.y-position.y);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

interface Part { geo: THREE.BufferGeometry; map?: THREE.Texture; color: THREE.Color; mask: boolean; cut: number; double: boolean; local: THREE.Matrix4 }
interface Loaded { parts: Part[]; h: number }

const loaded = new Map<string, Promise<Loaded>>();
export function loadPlant(id: string): Promise<Loaded> {
  let p = loaded.get(id);
  if (!p) {
    p = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}creature-kit/plants/${id}.glb`).then((g) => {
      const parts: Part[] = [];
      g.scene.updateMatrixWorld(true);
      let h = 0;
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.map) mat.map.colorSpace = THREE.NoColorSpace;
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
        h = Math.max(h, bb.max.y);
        // 揺れ・曲げで外へ出る分、見える範囲の判定を広げる
        m.geometry.computeBoundingSphere();
        m.geometry.boundingSphere!.radius *= 1.35;
        parts.push({ geo: m.geometry, map: mat.map ?? undefined, color: mat.color.clone(), mask: mat.alphaTest > 0 || mat.transparent,
          cut: mat.alphaTest > 0 ? mat.alphaTest : 0.5, double: mat.side === THREE.DoubleSide, local: m.matrixWorld.clone() });
      });
      return { parts, h: Math.max(h, 0.01) };
    });
    loaded.set(id, p);
    p.catch(()=>loaded.delete(id));
  }
  return p;
}

interface Drawn { placed: KitPlantPlaced; group: THREE.Group; mats: THREE.ShaderMaterial[]; uniforms: { uSway: THREE.IUniform<THREE.Vector4>; uClip: THREE.IUniform<THREE.Vector2>; uPlantI: THREE.IUniform<number> }; h: number; phase: number; asset:Loaded; bed:Bed; size:number; cut:number; radius:number }

interface Bed { support?:Prop; sandRevision?:number; patch:Patch; garden:Garden; tank?:TankInstance; basis:THREE.Matrix4; height:number }

export class KitPlantView {
  private readonly drawn = new Map<number,Drawn>();
  private readonly flow = [0,0,0];
  private readonly carried = new Map<Prop,{d:Drawn;offset:THREE.Vector3;held:boolean}>();
  readonly stats={plants:0,tris:0,replanted:0};
  private home!:Garden;
  private diag!:(message:string)=>void;
  private changed!:(id:string,planted:boolean)=>void;
  private feedback!:(message:string)=>void;
  private water!:()=>string;
  replanted?:(prop:Prop)=>void;

  constructor(private readonly scene:THREE.Object3D, private readonly make:KitMaterialMaker, private readonly field:PlantField,
    readonly placed:KitPlantPlaced[],private readonly world:AquariumWorld,private readonly props:PropSystem) {}

  // 保存と各水槽の復元が終わってから、配置 ID が同じ株を対応させる。
  connect(home:Garden,tanks:TankSpace,water:()=>string,diag:(s:string)=>void,feedback:(s:string)=>void,changed:(id:string,planted:boolean)=>void){
    this.home=home; this.water=water; this.diag=diag; this.feedback=feedback; this.changed=changed;
    const saved=new Map<string,{patch:Patch;tank?:TankInstance}>();
    for(const tank of [undefined,...tanks.instances.values()]){
      const g=tank?.garden??home;
      for(const patch of g.patches){
        if(patch.source)saved.set(patch.source,{patch,tank});
        else if(patch.kit)this.sow(patch,tank);
      }
    }
    for(const pl of this.placed){
      this.field.removed[pl.pid]=1; // 読み込み中は見えない茎を掴ませない
      if(home.retired?.includes(pl.fid))continue;
      const old=saved.get(pl.fid);
      const tank=old?old.tank:tanks.at(...pl.root);
      const g=tank?.garden??home;
      const [x,,z]=tank?tank.toLocal(...pl.root):pl.root;
      const patch:Patch=old?.patch??{kind:1,kit:pl.def.id,water:'fresh',size:1,x,z,source:pl.fid};
      if(!old)g.patches.push(patch);
      void this.load(pl,patch,tank);
    }
    for(const {patch,tank} of saved.values()){
      if(!this.placed.some(p=>p.fid===patch.source)){
        const list=(tank?.garden??home).patches;
        list.splice(list.indexOf(patch),1);
      }
    }
  }

  sow(patch:Patch,tank?:TankInstance){
    const def=kitDef(patch.kit);
    if(!def)return;
    const pid=this.field.vacant.pop();
    if(pid===undefined){this.diag('水草の栽培枠が不足');return;}
    const y=patch.y??(tank?.world??this.world).sandSurfaceBelow(patch.x,(tank?.world??this.world).bounds.topY,patch.z);
    const root:V3=tank?tank.toWorld(patch.x,y,patch.z):[patch.x,y,patch.z];
    const basis=new THREE.Matrix4().makeRotationY((tank?.placement.yaw??0)+Math.sin(patch.x*43+patch.z*17)*Math.PI);
    void this.load({pid,def,root,basis,height:dims(def)[1],fid:'bed:'+pid},patch,tank);
  }

  private async load(pl:KitPlantPlaced,patch:Patch,tank?:TankInstance){
    const asset=await loadPlant(pl.def.id).catch(e=>{this.diag('水草 '+pl.def.id+' を読めない：'+e);return null;});
    if(!asset)return;
    if(patch.y!==undefined)pl.root=tank?tank.toWorld(patch.x,patch.y,patch.z):[patch.x,patch.y,patch.z];
    const bed:Bed={patch,garden:tank?.garden??this.home,tank,basis:pl.basis.clone(),height:pl.height};
    const d=this.build(pl,asset,bed,pl.pid);
    this.drawn.set(pl.pid,d);
    this.anchor(d);
    this.scene.add(d.group);
    this.stats.plants++;
  }

  private build(pl:KitPlantPlaced,L:Loaded,bed:Bed,pid:number,lo=-10,hi=10):Drawn {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const uSway = { value: new THREE.Vector4(0, 0, 0, 0) }, uClip = { value: new THREE.Vector2(lo,hi) }, uPlantI = { value: pid };
    const mats: THREE.ShaderMaterial[] = [];
    for (const part of L.parts) {
      const defines: Record<string, string> = { KIT_PLANT: '' };
      if (part.map) defines.KIT_TEX_VC = '';
      if (part.mask) defines.KIT_MASK = '';
      defines.KIT_CLIP = '';
      const mat = this.make({
        defines, vertexColors: !!part.geo.getAttribute('color'), side: part.double ? THREE.DoubleSide : THREE.FrontSide, vertex: KIT_PLANT_VERT,
        uniforms: { ...this.field.uniforms, uKitColor: { value: new THREE.Vector4(part.color.r, part.color.g, part.color.b, 1) }, uKitMap: { value: part.map ?? null },
          uKitCut: { value: part.cut }, uKitH: { value: L.h }, uSway, uClip, uPlantI },
      }) as THREE.ShaderMaterial;
      mats.push(mat);
      const mesh = new THREE.Mesh(part.geo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(part.local);
      group.add(mesh);
      this.stats.tris += (part.geo.index ? part.geo.index.count : part.geo.getAttribute('position').count) / 3;
    }
    const m = new THREE.Matrix4().makeTranslation(pl.root[0], pl.root[1], pl.root[2]).multiply(pl.basis).multiply(new THREE.Matrix4().makeScale(WU_PER_M, WU_PER_M, WU_PER_M));
    group.matrix.copy(m);
    group.updateMatrixWorld(true);
    return {placed:pl,group,mats,uniforms:{uSway,uClip,uPlantI},h:L.h,phase:pl.pid*2.39,asset:L,bed,size:-1,cut:-1,radius:0};
  }

  private anchor(d:Drawn){
    const {pid,root,def}=d.placed;
    const {patch,tank}=d.bed;
    if(patch.yaw!==undefined){
      const scale=new THREE.Vector3().setFromMatrixScale(d.bed.basis);
      d.bed.basis.makeRotationY(patch.yaw+(tank?.placement.yaw??0)).scale(scale);
    }
    const axis=new THREE.Vector3().setFromMatrixColumn(d.bed.basis,1).normalize();
    const w=tank?.world??this.world;
    const [x,y,z]=tank?tank.toLocal(...root):root;
    const surface=w.surfaceMaterial(x,y,z);
    d.bed.support=undefined;
    d.bed.sandRevision=undefined;
    if(d.placed.snap!==false||patch.y!==undefined){
      if(surface==='sand'||surface==='soil')d.bed.sandRevision=w.dig.revision;
      else if(def.epiphyte&&!tank&&(surface==='rock'||surface==='wood')){
        for(const pr of this.props.fieldBodies.values()){
          if(pr.field?.material===surface&&Math.abs(this.props.surfaceDist(pr,x,y,z))<.06){d.bed.support=pr;break;}
        }
      }
    }
    if(tank?.placement.land || (tank?.placement.habitat??this.water())!=='fresh' || y>=w.bounds.waterY ||
      (!def.epiphyte && (surface==='rock'||surface==='wood')))dormantPlants.add(patch);
    else dormantPlants.delete(patch);
    this.field.table.kind[pid]=def.kind;
    this.field.kit.set(pid,{id:def.id,name:def.label,radius:.1});
    this.field.replant(pid,root,[axis.x,axis.y,axis.z]);
    this.grow(d);
    d.group.visible=true;
  }

  /** 可動の着生先を追い、柔らかい葉は水中で上を向いたままにする。 */
  follow(body:Prop,point:(v:V3)=>V3){
    for(const d of this.drawn.values()){
      if(d.bed.support!==body||this.field.removed[d.placed.pid])continue;
      const root=point(d.placed.root);
      const p=d.bed.patch;
      [p.x,p.y,p.z]=root;
      d.placed.root=root;
      this.field.moveRoot(d.placed.pid,root,[0,1,0]);
      this.grow(d);
    }
  }

  private grow(d:Drawn){
    const {placed:pl,bed}=d, {patch,tank}=bed;
    const [x,y,z]=tank?tank.toLocal(...pl.root):pl.root;
    const w=tank?.world??this.world;
    const b=w.bounds;
    const room=Math.min(x-b.minX,b.maxX-x,z-b.minZ,b.maxZ-z);
    const span=new THREE.Vector3().setFromMatrixScale(bed.basis);
    const [width,,depth]=dims(pl.def);
    const radius=.5*Math.hypot(width*span.x,depth*span.z);
    // 浅い場所では若い姿を維持し、深い場所に移したら本来の丈まで育つ。
    const fit=pl.snap===false && patch.y===undefined?1:Math.min(1,(b.waterY-y-.08)/bed.height,room/radius);
    const scale=(.3+.7*patch.size)*Math.max(.08,fit);
    pl.basis.copy(bed.basis).scale(span.setScalar(scale));
    pl.height=Math.max(.05,bed.height*scale);
    d.group.matrix.makeTranslation(...pl.root).multiply(pl.basis).scale(span.setScalar(WU_PER_M));
    d.group.matrixWorldNeedsUpdate=true;
    d.radius=Math.hypot(radius*scale,pl.height)+Math.max(.5,pl.height*.4);
    d.size=patch.size;
    d.cut=patch.cut??1;
    d.uniforms.uClip.value.y=d.cut<1?d.h*d.cut:10;
    this.field.resize(pl.pid,pl.height,d.cut);
    this.field.kit.get(pl.pid)!.radius=Math.max(.06,Math.min(.39,radius*scale*.29));
  }

  /** 水流は水槽内の座標で採り、向きだけ世界に戻す。 */
  private sway(d:Drawn){
    const {tank}=d.bed, {root,height:H,def}=d.placed;
    const [x,y,z]=tank?tank.toLocal(...root):root;
    const w=tank?.world??this.world;
    const c=w.currents.currentAt(x,y+H*.6,z,this.flow);
    const v=tank?tank.toWorldVector(c[0],c[1],c[2]):c;
    const k=H*Math.min(def.drag*.5,.38/Math.max(.001,Math.hypot(v[0],v[2])));
    const a=d.uniforms.uSway.value;
    const wet=y<w.bounds.waterY?1:0;
    a.set(v[0]*k*wet,v[2]*k*wet,def.sway*H*wet,d.phase);
  }

  draw(view:ScaleView,editing:boolean){
    for(const d of this.drawn.values()){
      const {pid,root,fid}=d.placed;
      d.group.visible=!this.field.removed[pid] && !(editing&&replaced(fid)) &&
        (editing||!SCALE.on||view.sphereVisible(...root,d.radius));
      if(d.group.visible)this.sway(d);
    }
  }

  update(){
    for(const d of this.drawn.values()){
      const i=d.placed.pid, p=d.bed.patch;
      if(this.field.removed[i])continue;
      if(this.field.held?.i===i)continue;
      const {tank,sandRevision}=d.bed,w=tank?.world??this.world;
      if(sandRevision!==undefined&&sandRevision!==w.dig.revision){
        d.bed.sandRevision=w.dig.revision;
        const y=w.sandSurfaceBelow(p.x,w.bounds.topY,p.z);
        const wy=y+(tank?.placement.origin[1]??0);
        if(Math.abs(wy-d.placed.root[1])>.025&&y>=w.bounds.floorY){
          d.placed.root[1]=wy; p.y=y;
          this.field.moveRoot(i,d.placed.root,[0,1,0]);
          this.grow(d);
        }
      }
      if(d.size!==p.size||d.cut!==(p.cut??1))this.grow(d);
    }
    for(const [prop,c] of this.carried){
      if(c.held&&!prop.held)this.tryReplant(prop,c.d,c.offset);
      c.held=prop.held;
    }
  }

  private drop(d:Drawn){
    this.scene.remove(d.group);
    for(const m of d.mats)m.dispose();
    this.stats.tris-=d.asset.parts.reduce((n,p)=>n+(p.geo.index?.count??p.geo.getAttribute('position').count)/3,0);
  }

  piece(i:number,cutY:number|null,at:readonly number[]){
    const d=this.drawn.get(i);
    if(!d)return null;
    const {placed:pl,bed}=d, {patch}=bed;
    const cut=cutY===null?0:Math.max(.01,(cutY-pl.root[1])/pl.height);
    const part=this.build(pl,d.asset,bed,-1,cut?cut*d.h:-10,d.cut<1?d.cut*d.h:10);
    if(cut){
      patch.cut=cut;
      // 生育度と切り口を分けて幹の太さを保つ。
      d.cut=cut; d.size=patch.size;
      d.uniforms.uClip.value.y=cut*d.h;
    }else carriedPlants.add(patch);
    this.changed(pl.def.id,false);
    // 曲がっていた茎をまっすぐに戻しても掴み点を鋏の間に保つ。
    const h=this.field.stemHeight(i,at[0],at[1],at[2]);
    const off=this.field.offsetAt(i,h);
    const offset=new THREE.Vector3(pl.root[0]-at[0]+off[0],pl.root[1]-at[1]+off[1],pl.root[2]-at[2]+off[2]);
    part.group.matrix.setPosition(offset);
    const mesh=new THREE.Group();
    mesh.add(part.group);
    this.scene.add(mesh);
    const radius=Math.min(.15,this.field.kit.get(i)!.radius);
    const semi:V3=[radius,Math.max(.035,Math.min(.15,pl.height*(d.cut||1)*.22)),radius];
    let bound:Prop|undefined;
    return {mesh,semi,bind:(prop:Prop)=>{
      if(!cut){
        bound=prop;
        this.carried.set(prop,{d,offset,held:true});
      }
    },dispose:()=>{
      this.scene.remove(mesh);
      this.drop(part);
      if(!bound||!this.carried.delete(bound))return;
      // 食べ終えた根株または漂流後に消えた株。切れ端の破棄は親株に触れない。
      carriedPlants.delete(patch);
      const list=bed.garden.patches;
      list.splice(list.indexOf(patch),1);
      if(patch.source)(this.home.retired??=[]).push(patch.source);
      else this.field.vacant.push(i);
      this.field.kit.delete(i);
      this.drawn.delete(i);
      this.drop(d);
      this.stats.plants--;
      this.changed(pl.def.id,false);
    }};
  }

  private tryReplant(prop:Prop,d:Drawn,offset:THREE.Vector3){
    const {placed:pl,bed}=d,{patch}=bed;
    const q=new THREE.Quaternion().fromArray(prop.q);
    const base=offset.clone().multiplyScalar(Math.cbrt(prop.left)).applyQuaternion(q).add(new THREE.Vector3().fromArray(prop.p));
    const tank=this.world.tanks?.at(prop.p[0],prop.p[1],prop.p[2]), w=tank?.world??this.world, g=tank?.garden??this.home;
    const [x,y,z]=tank?tank.toLocal(base.x,base.y,base.z):base.toArray();
    const b=w.bounds;
    if(!w.insideTank(x,z,.18)||tank?.placement.land||(tank?.placement.habitat??this.water())!=='fresh')
      return this.feedback('淡水の水槽に根を下ろそう');
    const handY=prop.p[1]-(tank?.placement.origin[1]??0);
    const ground=w.surfaceBelow(x,Math.min(b.topY,Math.max(handY+.1,y+.25)),z);
    if(ground>b.waterY-.22||Math.abs(y-ground)>.68||new THREE.Vector3(0,1,0).applyQuaternion(q).y<.35)
      return this.feedback('根元を下にして水中の底に近づけよう');
    const surface=w.surfaceMaterial(x,ground,z);
    if(surface!=='sand' && surface!=='soil' && !(pl.def.epiphyte && (surface==='rock'||surface==='wood')))
      return this.feedback(pl.def.epiphyte?'砂・岩・流木の上で放そう':'砂の上で放そう');
    if(g!==bed.garden && !patch.source && bedCount(g)>=12)return this.feedback('植えられるのは1槽12株まで');
    if(g.patches.some(p=>p!==patch&&!carriedPlants.has(p)&&Math.hypot(p.x-x,p.z-z)<.38))
      return this.feedback('隣の株と少し離そう');
    if(g!==bed.garden){
      bed.garden.patches.splice(bed.garden.patches.indexOf(patch),1);
      g.patches.push(patch);
      bed.garden=g;
    }
    const axis=new THREE.Vector3().setFromMatrixColumn(pl.basis,2).applyQuaternion(q);
    const yaw=Math.atan2(axis.x,axis.z)-(tank?.placement.yaw??0);
    patch.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
    patch.x=x; patch.z=z; patch.y=ground;
    patch.size=Math.max(.18,patch.size*prop.left);
    bed.tank=tank;
    pl.root=tank?tank.toWorld(x,ground,z):[x,ground,z];
    carriedPlants.delete(patch);
    this.carried.delete(prop);
    this.anchor(d);
    this.replanted?.(prop);
    this.stats.replanted++;
    this.changed(pl.def.id,true);
    this.feedback(pl.def.label+(surface==='sand'||surface==='soil'?'を植え直した':'を着生させた'));
  }
}
