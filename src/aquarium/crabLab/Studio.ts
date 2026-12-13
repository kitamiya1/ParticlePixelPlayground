import * as THREE from 'three';
import { PixelPipeline } from '../../render/PixelPipeline';
import { triGeometry } from '../AquariumRenderer';
import { AquariumWorld } from '../AquariumWorld';
import { CrabRig } from '../CrabRig';
import { CrabController } from '../CrabController';
import { limbMask } from '../AquaEnemy';
import { Limbs } from '../AquaLimbs';
import type { TriMesh } from '../../render/pixelmesh/MeshBuild';
import type { CrabShape } from '../crabModel';

const post={palette:'aquarium55',dither:.4,ditherMatrix:4,colorLevels:6,outline:.75,outlineThresh:.35,outlineDarken:.55};
const world=new AquariumWorld();
export const limbs=new Limbs();

// 両世代に同じ照明。座標は骨ごとのローカルなので斑点が歩行に追従する。
const vertexShader=`
  attribute vec3 aColor;
  attribute float aBone;
  uniform mat4 pose[25];
  #ifdef SCAN_PHOTO
    varying vec2 tex;
  #endif
  varying vec3 albedo, n, localPos;
  void main(){
    mat4 bone=pose[int(aBone+.5)];
    n=normalMatrix*mat3(bone)*normal;
    localPos=position;
    albedo=aColor;
    #ifdef SCAN_PHOTO
      tex=uv;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*bone*vec4(position,1.);
  }`;
const fragmentShader=`
  #ifdef SCAN_PHOTO
    uniform sampler2D atlas;
    varying vec2 tex;
  #endif
  varying vec3 albedo, n, localPos;
  float hash(vec3 p){
    p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
  }
  void main(){
    vec3 N=normalize(n);
    float grit=hash(floor(localPos*400.))-.5;
    float light=max(0.,dot(N,normalize(vec3(-.54,.85,.48))));
    float rim=max(0.,dot(N,normalize(vec3(.75,.54,-.38))));
    float shine=max(0.,dot(N,normalize(vec3(-.31,.44,.85))));
    float gloss=pow(shine,43.)*.24+pow(shine,155.)*.37;
    vec3 base=albedo;
    #ifdef SCAN_PHOTO
      if(tex.x>=0.) base=texture2D(atlas,tex).rgb;
    #endif
    vec3 c=base*(vec3(.55,.53,.56)+vec3(.62,.59,.55)*light+.09*grit);
    c+=vec3(.78,.92,1.)*(gloss*(1.+grit*.5)+.31*rim*rim);
    c+=.1*pow(1.-abs(N.z),4.);
    gl_FragColor=vec4(c,1.);
  }`;

export function model(data:{tri:TriMesh,shape:CrabShape,uv?:Float32Array},atlas?:THREE.Texture,parts=limbs) {
  const {tri,shape}=data;
  const rig=new CrabRig(shape), crab=new CrabController(world,shape);
  rig.armAimL={x:0,y:0};
  crab.heading=0;
  crab.limbGrowth=parts.mul;
  const pose=rig.bones.map(()=>new THREE.Matrix4());
  const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,
    defines:atlas?{SCAN_PHOTO:1}:{},uniforms:{pose:{value:pose},atlas:{value:atlas??null}}});
  const mesh=new THREE.Mesh(triGeometry(tri),material);
  if(data.uv) mesh.geometry.setAttribute('uv',new THREE.BufferAttribute(data.uv,2));
  mesh.frustumCulled=false;
  const pivot=new THREE.Group();
  mesh.position.set(0,-shape.bodyHeight,-.04);
  pivot.add(mesh);
  const bytes=tri.pos.byteLength+tri.nrm.byteLength+tri.col.byteLength+tri.misc.byteLength+tri.index.byteLength+tri.bone!.byteLength;
  return {pivot,pose,bytes:bytes+(data.uv?.byteLength??0),triangles:tri.triCount,
    step(dt:number,t:number,walk:boolean,left:number,right:number,ready:boolean,wave:boolean){
      crab.state=walk?'walk':'idle';
      crab.stridePhase=t*5;
      crab.localVX=crab.speed=walk?.72:0;
      const lift=wave&&parts.has('clawR')?(1-Math.cos(t*3.6))*.5:0;
      rig.armAim.y=lift;
      rig.armAim.x=.6*lift;
      rig.grip.tilt=-.68*lift;
      for(const [g,open,side] of [[rig.gripL,left,'clawL'],[rig.grip,right,'clawR']] as const){
        g.on=(ready||wave&&side==='clawR')&&parts.has(side);
        g.close=1-open;g.analog=true;
      }
      rig.update(dt,crab);
      const mask=parts.lost.reduce((bits,id)=>bits|limbMask(id),0);
      pose.forEach((p,i)=>{if(mask&(1<<i)) p.makeScale(0,0,0);else p.copy(rig.bones[i]);});
    },
    dispose(){pivot.removeFromParent();mesh.geometry.dispose();material.dispose();}
  };
}

const zero=new THREE.Vector2();
export class Studio {
  private renderer:THREE.WebGLRenderer;
  private pipe=Object.assign(new PixelPipeline(),{lowPost:true});
  private camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,20);
  private scene=new THREE.Scene();
  private backdrop=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{split:{value:new THREE.Vector2()},shadow:{value:1}},
    vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,.96,1.);}',
    fragmentShader:`varying vec2 p;uniform vec2 split;uniform float shadow;
      void main(){
        vec2 q=p+split*(p-sign(p));
        vec3 c=mix(vec3(.68,.78,.76),vec3(.93,.95,.9),1.-.5*length(q));
        vec2 d=(q-vec2(.035,-.25))*vec2(1.,2.1);
        c*=1.-shadow*.25*exp(-dot(d,d)*5.);
        gl_FragColor=vec4(c,1.);
      }`
  }));
  private photo=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.ShaderMaterial({
    uniforms:{pic:{value:null as THREE.Texture|null}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform sampler2D pic; varying vec2 v;void main(){gl_FragColor=texture2D(pic,v);}'
  }));
  yaw=.29;
  pitch=.65;
  zoom=1;

  constructor(private canvas:HTMLCanvasElement){
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true});
    this.renderer.info.autoReset=false;
    this.camera.position.z=5;
    this.backdrop.frustumCulled=false;
    this.scene.add(this.backdrop,this.photo);
  }
  setPhoto(image:HTMLImageElement) {
    const pic=this.photo.material.uniforms.pic;
    pic.value?.dispose();
    pic.value=new THREE.Texture(image);
    pic.value.needsUpdate=true;
  }
  draw(models:ReturnType<typeof model>[],pixel:boolean){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const pair=models.length===2, stack=pair && h>w;
    const r=this.renderer, aspect=w/h;
    const ratio=pixel?1:Math.min(2,devicePixelRatio,1550/Math.max(w,h));
    const W=Math.round(w*ratio),H=Math.round(h*ratio);
    if(this.canvas.width!==W||this.canvas.height!==H) r.setSize(W,H,false);
    const camera=this.camera;
    camera.left=-aspect;camera.right=aspect;camera.updateProjectionMatrix();
    this.backdrop.material.uniforms.split.value.set(pair&&!stack?1:0,stack?1:0);
    this.backdrop.material.uniforms.shadow.value=models.length?Math.cos(this.pitch):0;
    const image=this.photo.material.uniforms.pic.value?.image as HTMLImageElement|undefined;
    this.photo.visible=!models.length && !!image;
    if(image){
      const a=image.naturalWidth/image.naturalHeight;
      const s=Math.min(aspect/a,1)*1.98;
      this.photo.scale.set(s*a,s,1);
    }
    models.forEach(({pivot},i)=>{
      const dx=pair&&!stack?aspect*.5:aspect,dy=stack?.5:1;
      pivot.position.set(pair&&!stack?(2*i-1)*dx:0,stack?(.5-i):0,0);
      pivot.rotation.set(this.pitch,this.yaw,0,'XYZ');
      pivot.scale.setScalar(this.zoom*Math.min(dx*1.38,dy*1.7));
      this.scene.add(pivot);
    });
    r.info.reset();
    if(pixel) {
      this.pipe.ensureSize(W,H,w<700?2:3);
      this.pipe.renderScene(r,this.scene,camera);
      this.pipe.composite(r,post,camera,zero);
    } else r.render(this.scene,camera);
    for(const {pivot} of models) pivot.removeFromParent();
    return r.info.render.calls;
  }
}
