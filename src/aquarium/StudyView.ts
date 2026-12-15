import * as THREE from 'three';
import { loadPlant } from './KitPlants';
import { WORLD_PER_MM } from './AquaCreatureSize';
import { PixelPipeline } from '../render/PixelPipeline';
import { withCellScale } from '../render/pixelmesh/MeshBuild';
import { AquariumWorld } from './AquariumWorld';
import { triGeometry } from './AquariumRenderer';
import { CrabController } from './CrabController';
import { atlasProfiles, Travel, type Direction } from './crabLab/SpeciesMotion';
import { CrabRig } from './CrabRig';
import { CRAB_BONE_COUNT } from './crabModel';
import { aquariumPixelScale, aquariumPost, displayColor } from './AquaPixel';
import { pickLevel, SCALE } from './AquaScale';
import { kitUrl, litVertexColors, loadMaterials, meshCost } from './StudyMaterials';
import { kitSource } from './StudyKits';
import type { Study } from './StudyCatalog';

const post = {palette:'levels',outline:.84,outlineThresh:.072,outlineDarken:.44,dither:.25,ditherMatrix:4,colorLevels:28};
const vertexShader = `
  attribute vec3 aColor;
  attribute float aBone;
  attribute vec2 aMisc;
  uniform mat4 pose[25];
  uniform float tail;
  uniform float hip;
  varying vec3 color;
  void main() {
    mat4 transform = pose[int(aBone + .5)];
    vec3 p = (transform * vec4(position,1.)).xyz;
    if(hip>0. && aBone>.5) p=mix(position,p,smoothstep(hip,hip*2.1,abs(position.z)));
    p.x += tail * aMisc.y * aMisc.y;
    vec3 n = normalize(normalMatrix * mat3(transform) * normal);
    float light = max(0.,dot(n,normalize(vec3(-.45,.85,.48))));
    float edge = max(0.,dot(n,normalize(vec3(.74,.68,-.5))));
    float gloss = pow(max(0.,dot(n,normalize(vec3(-.32,.6,.76)))),14.);
    color = aColor * (vec3(.54,.6,.67) + vec3(.67,.62,.54)*light)
      + vec3(.18,.35,.38)*edge*edge + vec3(.2,.17,.11)*gloss;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }`;
const fragmentShader = 'varying vec3 color; void main(){gl_FragColor=vec4(color,1.);}';
let stage: AquariumWorld | undefined;

// キャッシュには形だけを入れ、ポーズは表示個体ごとに保持する。
const shapes = new Map<string,ReturnType<Study['build']>>();
function geometry(row:Study,coarse:boolean) {
  const id=row.id+(coarse?'/far':'');
  let result=shapes.get(id);
  if(!result) {
    result=withCellScale(coarse?1.65:1,row.build);
    shapes.set(id,result);
    if(shapes.size>6) shapes.delete(shapes.keys().next().value!);
  }
  return result;
}

export function specimen(row:Study,coarse=false) {
  const {tri,shape}=geometry(row,coarse);
  const rig=shape?new CrabRig(shape):null;
  const crab=shape?new CrabController(stage??=new AquariumWorld(),shape):null;
  const pose=rig?.bones??Array.from({length:CRAB_BONE_COUNT},()=>new THREE.Matrix4());
  const hip:Record<string,number>={ant:2,spider:7,beetle:7,stag:7,cricket:4,roach:4,mantid:2,
    woodlouse:1.45,sowbug:1.45,isopod:.58,amphipod:.28};
  const uniforms={pose:{value:pose},tail:{value:0},hip:{value:hip[row.id.slice(5)]??0}};
  const material=new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader});
  Object.assign(material.defaultAttributeValues,{aBone:[0]});
  const mesh=new THREE.Mesh<THREE.BufferGeometry,THREE.Material>(triGeometry(tri),material);
  mesh.frustumCulled=false;
  const pivot=new THREE.Group();
  pivot.add(mesh);
  const plantTime={value:0};
  const leaves:THREE.ShaderMaterial[]=[];
  let discarded=false;
  async function showPlant(refresh:()=>void){
    const plant=row.plant;
    if(!plant)return;
    const {parts,h}=await loadPlant(plant.id);
    if(discarded)return;
    const group=new THREE.Group();
    group.scale.setScalar(WORLD_PER_MM*1000);
    group.position.copy(mesh.position);
    for(const p of parts){
      const mat=new THREE.ShaderMaterial({
        side:p.double?THREE.DoubleSide:THREE.FrontSide,vertexColors:!!p.geo.getAttribute('color'),
        defines:p.map?{LEAF_MAP:''}:{},
        uniforms:{clock:plantTime,tint:{value:p.color},tex:{value:p.map},threshold:{value:p.mask?p.cut:0},height:{value:h},sway:{value:plant.sway}},
        vertexShader:`
          uniform float clock,height,sway;
          varying vec2 st; varying vec3 tintV,n;
          void main(){
            st=uv; n=normalMatrix*normal;
            tintV=vec3(1.);
            #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
              tintV=color.rgb;
            #endif
            vec3 p=position;
            float f=clamp(p.y/height,0.,1.);
            p.xz+=height*sway*f*f*vec2(sin(clock*.83+p.x*37.+p.y*20.),cos(clock*.61+p.z*34.+p.y*17.));
            gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          }`,
        fragmentShader:`
          varying vec2 st; varying vec3 tintV,n;
          uniform vec3 tint; uniform sampler2D tex; uniform float threshold;
          void main(){
            vec3 base=pow(max(tintV*tint,vec3(0.)),vec3(.4545));
            #ifdef LEAF_MAP
              vec4 leaf=texture2D(tex,st);
              if(leaf.a<threshold)discard;
              base*=leaf.rgb;
            #endif
            vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
            float l=dot(N,normalize(vec3(-.45,.85,.48)));
            gl_FragColor=vec4(base*(.72+.44*max(l,0.)+.19*abs(l)),1.);
          }`
      });
      leaves.push(mat);
      const leaf=new THREE.Mesh(p.geo,mat);
      leaf.matrixAutoUpdate=false;
      leaf.matrix.copy(p.local);
      group.add(leaf);
    }
    mesh.visible=false;
    pivot.add(group);
    refresh();
  }
  const joint=row.joint;
  const marker=joint?new THREE.Mesh(new THREE.SphereGeometry(row.mm*.035,10,7),
    new THREE.MeshBasicMaterial({color:0xffcf4b,depthTest:false,depthWrite:false})):null;
  if(marker){
    marker.renderOrder=2;
    marker.visible=false;
    mesh.add(marker);
  }
  const v=new THREE.Vector3();
  const profile=atlasProfiles[row.id.split(':')[1]];
  const travel=crab&&profile?new Travel(profile):undefined;
  function step(t:number,dt:number,walking:boolean,opening=0,mark=false,direction?:Direction) {
    if(row.plant){plantTime.value=t;return;}
    if(joint && marker){
      const m=pose[1], value=joint.amount*opening;
      if(joint.axis==='slide')m.makeTranslation(0,0,value);
      else if(joint.axis==='lift')m.makeTranslation(0,value,0);
      else {
        const angle=value*Math.PI/180, [x,y,z]=joint.pivot;
        if(joint.axis==='x')m.makeRotationX(angle);
        else if(joint.axis==='y')m.makeRotationY(angle);
        else m.makeRotationZ(angle);
        v.set(x,y,z).applyMatrix4(m);
        m.setPosition(x-v.x,y-v.y,z-v.z);
      }
      marker.visible=mark;
      marker.position.set(...joint.grip).applyMatrix4(m);
    }
    if(crab && rig){
      if(travel){
        travel.direction=direction??travel.profile.preferred;
        travel.update(dt,walking?'walk':'pause',t);
      }
      mesh.rotation.y=crab.heading=travel?.yaw??0;
      crab.state=walking?'walk':'idle';
      crab.localVX=walking?(travel?.vx??.72):0;
      crab.localVZ=walking?(travel?.vz??0):0;
      crab.speed=Math.hypot(crab.localVX,crab.localVZ);
      if(walking)crab.stridePhase+=dt*(crab.speed+.45*Math.abs(travel?.omega??0))*5/.72;
      rig.update(dt,crab);
    } else if(row.motion==='lid') pose[1].makeRotationX(1.45+1.39*Math.sin(t*1.26));
    else if(row.motion==='float') pose[1].makeTranslation(0,18*Math.sin(t*1.9),0);
    else if(row.motion==='wave') for(let j=1;j<=10;j++) pose[j].makeRotationZ(.24*Math.sin(4*t-j*.82));
    else if(row.motion==='tail') uniforms.tail.value=.047*Math.sin(5*t);
    else if(row.motion==='fin') for(const j of [1,2]) pose[j].makeRotationY(.09*Math.sin(3*t+j*Math.PI));
    else if(row.motion==='paddle') {
      pose[1].makeRotationY(.39*Math.sin(t*5));
      const v=new THREE.Vector3(.24,0,0).applyMatrix4(pose[1]);
      pose[1].setPosition(v.x-.24,0,v.z);
    } else if(row.motion==='fringe') for(const j of [1,2]) pose[j].makeRotationY(.078*Math.sin(1.9*t+j*Math.PI));
    else if(row.motion==='scuttle') for(const j of [1,2]) pose[j].makeTranslation(.29*Math.sin(11*t+j*Math.PI),.3*Math.max(0,Math.cos(11*t+j*Math.PI)),0);
    else if(row.motion==='fan') pose[1].makeRotationY(6*t);
    else if(row.motion==='curl') for(let j=1;j<=8;j++) pose[j].makeRotationY(.089*Math.sin(t*1.68+j));
    else if(row.motion==='eel') for(let j=1;j<=14;j++) pose[j].makeTranslation(0,0,1.53*j*Math.sin(2.65*t-.42*j));
    else if(row.motion==='flick') pose[1].makeRotationY(.28*Math.sin(7*t));
    else if(row.motion==='ripple') for(let j=1;j<=21;j++) pose[j].makeTranslation(0,.43*Math.sin(7*t-.73*j),1.47*Math.sin(t*6-j*.45));
    else if(row.motion==='stride') for(const j of [1,2]) pose[j].makeTranslation(1.7*Math.sin(8*t+j*Math.PI),1.55*Math.max(0,Math.cos(8*t+j*Math.PI)),0);
    else if(row.motion==='flap') for(let j=1;j<=11;j++)pose[j].makeRotationX(.27*Math.sin(t*4-.83*j));
    else if(row.motion==='hover') for(const j of [1,2]){
      // 展示用に遅くし、胸の両端を中心に一対の翅を上下させる。
      const z=j===1?-4:4;
      pose[j].makeRotationX(-Math.sign(z)*.44*Math.sin(t*14));
      v.set(2,20,z).applyMatrix4(pose[j]);
      pose[j].setPosition(2-v.x,20-v.y,z-v.z);
    }
    else if(row.motion==='sway') for(let j=1;j<=7;j++) {
      const x=6*Math.sin((j-1)*2.4);
      pose[j].makeRotationZ(.19*Math.sin(t*3.5-.79*j));
      v.set(x,0,0).applyMatrix4(pose[j]);
      pose[j].setPosition(x-v.x,-v.y,0);
    }
  }
  // 開閉のたびに表示の中心や縮尺が動かないよう、半開と両端を先に含める。
  const box=new THREE.Box3();
  for(const opening of joint?[1,.5,0]:[0]){
    step(0,.18,false,opening);
    for(let i=0;i<tri.vertexCount;i++){
      if(opening && !tri.bone?.[i])continue;
      v.fromArray(tri.pos,i*3).applyMatrix4(pose[tri.bone?.[i]??0]);
      box.expandByPoint(v);
    }
  }
  if(row.motion==='lid') {
    box.expandByPoint(new THREE.Vector3(0,108,-108));
    box.expandByPoint(new THREE.Vector3(0,108,108));
  }
  mesh.position.copy(box.getCenter(v)).multiplyScalar(-1);
  const size=box.getSize(v), span=Math.max(size.y,Math.hypot(size.x,size.z),.001);
  return {pivot,step,span,mesh,marker,material,jointMatrix:pose[1],height:size.y,showPlant,triangles:row.plant?.triangles??tri.triCount,dispose(){
    discarded=true;
    for(const mat of leaves)mat.dispose();
    marker?.geometry.dispose();marker?.material.dispose();
    mesh.geometry.dispose();material.dispose();
  }};
}

/** 比較室だけで取得版 GLB を開く。元のマテリアル・UV・法線を使い、該当する一台だけ表示。 */
async function originalFurniture(row:Study, pivot:THREE.Group) {
  const kit=kitSource(row.id)!;
  const prefix=kit.prefix;
  const url=new URL(kitUrl(row.id),document.baseURI);
  const {GLTFLoader}=await import('three/examples/jsm/loaders/GLTFLoader.js');
  const {scene}=await new GLTFLoader().loadAsync(url.href);
  const group=new THREE.Group(), materials=new Set<THREE.Material>();
  scene.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    for(const m of [node.material].flat()){
      if(m instanceof THREE.MeshStandardMaterial)displayColor(m);
      materials.add(m);
    }
    // 複数材質の場合は親ノードに部品名と蝶番の位置が入る。
    if(node.name.startsWith(prefix)||node.parent?.name.startsWith(prefix)) {
      const mesh=node.clone();
      node.updateWorldMatrix(true,false);
      node.matrixWorld.decompose(mesh.position,mesh.quaternion,mesh.scale);
      group.add(mesh);
    }
    else node.geometry.dispose();
  });
  const destroy=()=>{
    for(const m of materials) {
      for(const v of Object.values(m)) if(v instanceof THREE.Texture)v.dispose();
      m.dispose();
    }
    for(const mesh of group.children as THREE.Mesh[]) mesh.geometry.dispose();
    group.removeFromParent();
  };
  if(!group.children.length) { destroy(); throw new Error('GLB に指定の家具がありません'); }
  group.scale.setScalar(1000);
  const centre=new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
  group.position.copy(centre).negate();
  pivot.add(group);
  return destroy;
}

export interface MaterialReview {
  mode:string;
  surface:string;
  studio:boolean;
  side:boolean;
  stats:(text:string)=>void;
  status:(text:string)=>void;
}

export class StudyView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline=new PixelPipeline();
  private readonly scene=new THREE.Scene();
  private readonly camera=new THREE.OrthographicCamera(-2,2,2,-2,.01,40);
  private readonly zero=new THREE.Vector2();
  private releaseSource?: ()=>void;
  private revision=0;
  private study?:ReturnType<StudyView['materialStudy']>;
  private readonly key=new THREE.DirectionalLight(0xfff3de,2.1);
  private exhibit?:{pivot:THREE.Group;step:(dt:number,t:number)=>void;dispose:()=>void};
  private models: {row:Study; model:ReturnType<typeof specimen>}[]=[];
  private readonly floor:THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>;
  yaw=-.47;
  pitch=.38;
  zoom=1;
  same=false;
  walking=false;
  direction?:Direction;
  spin=false;
  opening=.42;
  showGrip=false;
  t=0;

  constructor(private readonly canvas:HTMLCanvasElement) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'low-power'});
    this.pipeline.lowPost=true;
    this.camera.position.z=10;
    const key=this.key;
    key.position.set(-.45,.85,.48);
    this.scene.add(key,new THREE.HemisphereLight(0xe2f6ff,0xdbc8ac,1.45));
    // 水底の等深線と光。比較の背景だけに使い、SDF の色は変えない。
    this.floor=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      uniforms:{count:{value:1},aspect:{value:1},night:{value:false}},
      vertexShader:`varying vec2 p;
        void main(){ p=position.xy; gl_Position=vec4(p,.99,1.); }`,
      fragmentShader:`varying vec2 p;
        uniform float count,aspect;
        uniform bool night;
        void main(){
          vec2 uv=vec2((p.x-(-1.+(2.*floor((p.x+1.)*.5*count)+1.)/count))*aspect,p.y);
          vec3 dark=night?vec3(.09,.106,.24):vec3(.026,.172,.222);
          vec3 light=night?vec3(.24,.288,.424):vec3(.12,.447,.45);
          float glow=clamp(.48+.24*p.y+.21*cos(p.x*2.)-.17*p.x,0.,1.);
          float ray=p.x*aspect-p.y*.49;
          glow+=.042*step(.6,sin(ray*7.))+.022*step(.7,sin(ray*28.));
          vec3 col=mix(dark,light,glow);
          vec2 q=uv*vec2(1.,2.9)+vec2(0.,1.03);
          float r=length(q);
          col+=.055*step(abs(r-.83),.008)+.022*step(abs(r-1.05),.006);
          col-=.073*(1.-smoothstep(.18,.75,r));
          vec2 cell=floor((p+1.)*vec2(aspect,1.)*56.);
          float dust=fract(sin(dot(cell,vec2(11.1,38.7)))*414.63);
          col+=.14*step(.997,dust);
          gl_FragColor=vec4(col,1.);
        }`
    }));
    this.floor.frustumCulled=false;
    this.floor.renderOrder=-1;
    this.scene.add(this.floor);
  }
  private clearModels(){
    this.releaseSource?.();
    this.releaseSource=undefined;
    this.revision++;
    this.exhibit?.pivot.removeFromParent();
    this.exhibit?.dispose();
    this.exhibit=undefined;
    for(const {model} of this.models) { this.scene.remove(model.pivot);model.dispose(); }
    this.models=[];
  }
  display(item?:StudyView['exhibit']){
    this.clearModels();
    this.t=0;
    if(item){
      this.key.intensity=3.1;
      this.key.position.set(.32,.7,.95);
      this.exhibit=item;this.scene.add(item.pivot);
    }
  }
  dispose(){
    this.clearModels();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
  pixel=true;
  load(rows:Study[],coarse:boolean,original?: (status:string)=>void,review?:MaterialReview) {
    this.key.intensity=2.1;
    this.study=undefined;
    this.key.position.set(-.45,.85,.48);
    this.clearModels();
    const revision=this.revision;
    this.models=rows.map(row=>({row,model:specimen(row,coarse)}));
    for(const {row,model} of this.models){
      this.scene.add(model.pivot);
      if(row.plant)void model.showPlant(()=>this.draw(0)).catch(e=>console.warn(row.label+' の標本を読めません',e));
    }
    if(review){
      this.study=this.materialStudy(this.models[0].model,rows[0],review);
      this.releaseSource=this.study.dispose;
    } else if(original) {
      const {row,model}=this.models[rows.length-2];
      model.pivot.children[0].visible=false;
      original('原本を読込中…');
      originalFurniture(row,model.pivot).then(dispose=>{
        if(revision!==this.revision) return dispose();
        const release=this.releaseSource;
        this.releaseSource=()=>{release?.();dispose();};
        original('原本 GLB');
        this.draw(0);
      }).catch(()=>{ if(revision===this.revision)original('原本の読込失敗'); });
    }
    if(!review&&!coarse)this.usePorts(original?rows.length-2:-1);
    this.floor.material.uniforms.night.value=rows[0].world==='pc';
    this.t=0;
    return this.models.map(({model})=>model.triangles);
  }
  private usePorts(skip:number){
    const controller=new AbortController(),release=this.releaseSource;
    const ports=new Map<string,Promise<Awaited<ReturnType<typeof loadMaterials>>>>();
    const resources=new Set<Awaited<ReturnType<typeof loadMaterials>>>();
    this.releaseSource=()=>{
      controller.abort();
      release?.();
      for(const r of resources)r.dispose();
    };
    for(const [index,{row,model}] of this.models.entries()){
      if(index===skip||!kitSource(row.id))continue;
      let load=ports.get(row.id);
      if(!load){load=loadMaterials(row.id,controller.signal,true);ports.set(row.id,load);}
      load.then(r=>{
        if(controller.signal.aborted){if(!resources.has(r)){resources.add(r);r.dispose();}return;}
        resources.add(r);
        const group=r.port.clone();
        group.position.copy(model.mesh.position);
        const joint=group.children[1];
        joint.matrixAutoUpdate=false;
        joint.matrix=model.jointMatrix;
        model.pivot.add(group);
        model.mesh.visible=false;
        if(model.marker)group.add(model.marker);
        this.draw(0);
      }).catch(e=>{if(!controller.signal.aborted)console.warn('頂点色に切替',row.id,e);});
    }
  }
  private materialStudy(model:ReturnType<typeof specimen>,row:Study,review:MaterialReview){
    const {pivot,mesh,marker,jointMatrix}=model;
    const lit=litVertexColors(jointMatrix);
    const controller=new AbortController();
    const left=new THREE.Group(),right=new THREE.Group();
    this.scene.add(left,right);
    const grips=marker?[marker.clone(),marker.clone()]:[];
    const baked=meshCost(new THREE.Mesh(mesh.geometry,lit));
    let glb:Awaited<ReturnType<typeof loadMaterials>>|undefined;
    let level=0, last='', surface='', failed=false;
    const count=()=>review.mode==='all'?3:1;
    review.stats('旧版　'+baked);
    loadMaterials(row.id,controller.signal).then(result=>{
      if(controller.signal.aborted)return result.dispose();
      glb=result;
      const {original,port}=glb;
      original.position.copy(mesh.position);
      port.position.copy(mesh.position);
      left.add(original);
      right.add(port);
      review.stats(['原本　'+meshCost(original),'旧版　'+baked,'移植　'+meshCost(port),glb.timing].join('\n'));
      if(marker){original.add(grips[0]);port.add(grips[1]);}
      this.draw(0);
    }).catch(e=>{
      if(!controller.signal.aborted){
        failed=true;
        console.error(e);
        this.draw(0);
      }
    });
    return {count,
      dispose:()=>{
        controller.abort();
        glb?.dispose();
        left.removeFromParent();
        right.removeFromParent();
        lit.dispose();
      },
      arrange:(aspect:number,pxPerMM:number)=>{
        const mode=review.mode, all=mode==='all';
        this.key.position.set(review.side?-1:-.45,review.side ? .22:.85,review.side ? .06:.48);
        mesh.material=review.studio?model.material:lit;
        // 画面上で代表長の 1/96 が識別できなくなったら頂点色へ。比較中は固定。
        level=mode==='auto'&&SCALE.on?pickLevel(level,[0,row.mm/96],pxPerMM,SCALE.bodyPx*SCALE.bias):0;
        left.visible=all||mode==='original';
        right.visible=all||mode==='port'||(mode==='auto'&&level===0&&!!glb);
        pivot.visible=all||mode==='current'||(mode==='auto'&&!right.visible);
        for(const [i,group] of [left,right].entries()){
          group.rotation.copy(pivot.rotation);
          group.scale.copy(pivot.scale);
          group.position.x=all?(i?1:-1)*4*aspect/3:0;
          if(marker){
            grips[i].position.copy(marker.position);
            grips[i].visible=marker.visible;
          }
        }
        pivot.position.x=0;
        glb?.pose(jointMatrix);
        if(glb&&surface!==review.surface){
          surface=review.surface;
          glb.surface(surface);
        }
        const status=failed?'GLB 読込失敗':!glb?'GLB 読込中…':mode==='auto'?
          (level?'遠景・現行':'近景・移植'):surface==='full'?'移植':'移植・検証中';
        if(last!==status)review.status(last=status);
      },
    };
  }

  draw(dt:number) {
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!w || !h || (!this.models.length&&!this.exhibit)) return;
    const scale=this.study?aquariumPixelScale():Math.max(1,Math.round(Math.min(w,h)/(this.models.length===3?390:205)));
    if(this.canvas.width!==w||this.canvas.height!==h) this.renderer.setSize(w,h,false);
    this.pipeline.ensureSize(w,h,scale);
    const aspect=w/h, n=this.exhibit?1:this.study?.count()??this.models.length;
    this.floor.material.uniforms.count.value=n;
    this.floor.material.uniforms.aspect.value=aspect;
    this.camera.left=-2*aspect;this.camera.right=2*aspect;
    this.camera.updateProjectionMatrix();
    this.t+=dt;
    if(this.spin) this.yaw+=dt*.44;
    if(this.exhibit){
      const {pivot,step}=this.exhibit;
      pivot.scale.setScalar(this.zoom*3.2*Math.min(1,aspect));
      pivot.rotation.set(this.pitch,this.yaw,0,'XYZ');
      step(dt,this.t);
    }
    const limit=Math.max(...this.models.map(({row,model})=>row.scale*model.span));
    this.models.forEach(({row,model},i)=>{
      const fit = row.group==='カニ' && n===1 ? 3.94 : 3.24;
      const s=this.zoom*fit*Math.min(1,aspect/n)*(this.same?row.scale/limit:1/model.span);
      model.pivot.position.set(2*aspect*((2*i+1)/n-1),0,0);
      model.pivot.scale.setScalar(s);
      model.pivot.rotation.set(this.pitch,this.yaw,0,'XYZ');
      model.step(this.t,dt,this.walking,this.opening,this.showGrip,this.direction);
      this.study?.arrange(aspect,s*h/4/(this.pixel?scale:1));
    });
    if(!this.pixel) {
      this.renderer.render(this.scene,this.camera);
      return;
    }
    this.pipeline.renderScene(this.renderer,this.scene,this.camera);
    this.pipeline.composite(this.renderer,this.study?aquariumPost:post,this.camera,this.zero);
  }
}
