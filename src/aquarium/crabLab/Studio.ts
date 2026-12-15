import * as THREE from 'three';
import type { Travel } from './SpeciesMotion';
import { PixelPipeline } from '../../render/PixelPipeline';
import { triGeometry, crabSkinVertex, crabPigment, type CrabSurface } from '../AquariumRenderer';
import { AquariumWorld } from '../AquariumWorld';
import { CrabRig } from '../CrabRig';
import { CrabController, strideLen } from '../CrabController';
import { limbMask } from '../AquaEnemy';
import { Limbs } from '../AquaLimbs';
import { CRAB_BONE_COUNT } from '../crabModel';
import type { CrabShape } from '../crabModel';

import { displayColor } from '../AquaPixel';
import { swimmerColor } from './SwimmerColor';
export { displayColor } from '../AquaPixel';

const post={palette:'aquarium55',dither:.4,ditherMatrix:4,colorLevels:6,outline:.75,outlineThresh:.35,outlineDarken:.55};
let stage:AquariumWorld|undefined;
export const limbs=new Limbs();

// 比較用の可変長の骨格の位置と法線を標準材質へ渡す。光源、金属度、粗さを原本と共有する。
function comparisonMaterial(pose:THREE.Matrix4[],atlas?:THREE.Texture, photograph=false, blue?:{value:boolean}){
  const material=new THREE.MeshStandardMaterial({metalness:.6,roughness:1,side:THREE.DoubleSide});
  displayColor(material);
  const output=material.onBeforeCompile;
  const real=pose.length>CRAB_BONE_COUNT;
  material.customProgramCacheKey=()=>(photograph?'specimen':atlas?'lab-atlas':'lab-color')+pose.length+(blue?'-swimmer':'');
  material.onBeforeCompile=(shader,renderer)=>{
    output(shader,renderer);
    if(blue)shader.uniforms.vividBlue=blue;
    shader.uniforms.uBones={value:pose};
    shader.vertexShader=`attribute float aBone;
      attribute vec3 aColor;
      ${blue?'varying float plate;':''}
      varying vec3 baseRGB;
      varying vec2 patchUV;
      uniform mat4 uBones[${pose.length}];
      ${real?crabSkinVertex:''}
    `+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        mat4 part=uBones[int(aBone+.5)];
        ${real?'part=blendedPose(part);':''}
        vec3 objectNormal=mat3(part)*normal;
        ${blue?'plate=aJoint.x;':''}
        baseRGB=aColor;
        patchUV=uv;`)
      .replace('#include <begin_vertex>','vec3 transformed=(part*vec4(position,1.)).xyz;');
    shader.uniforms.atlas={value:atlas??null};
    shader.fragmentShader=`varying vec3 baseRGB; varying vec2 patchUV; uniform sampler2D atlas; ${blue?swimmerColor:''} ${real?crabPigment:''}\n`+
      shader.fragmentShader.replace('#include <color_fragment>',`
        vec3 pigment=baseRGB;
        ${photograph?'pigment=texture2D(atlas,patchUV).rgb;':real?'pigment=crabPigment(texture2D(atlas,patchUV).rgb,baseRGB);':atlas?'if(patchUV.x>=0.)pigment=texture2D(atlas,patchUV).rgb;':''}
        ${blue?'if(vividBlue)pigment=blueSwimmer(pigment);':''}
        diffuseColor.rgb=sRGBTransferEOTF(vec4(pigment,1.)).rgb;`);
  };
  return material;
}

export function model(data:{tri:CrabSurface,shape:CrabShape,uv?:Float32Array,photograph?:boolean,blue?:{value:boolean},pace?:{walk:number,run:number}},atlas?:THREE.Texture,parts=limbs, floor?:number, world=stage??=new AquariumWorld()) {
  const {tri,shape}=data;
  const rig=new CrabRig(shape), crab=new CrabController(world,shape);
  rig.armAimL={x:0,y:0};
  crab.heading=0;
  crab.limbGrowth=parts.mul;
  const pose=rig.bones.map(()=>new THREE.Matrix4());
  const material=comparisonMaterial(pose,atlas,data.photograph,data.blue);
  const mesh=new THREE.Mesh(triGeometry(tri),material);
  if(data.uv) mesh.geometry.setAttribute('uv',new THREE.BufferAttribute(data.uv,2));
  mesh.frustumCulled=false;
  const pivot=new THREE.Group();
  mesh.position.set(0,floor ?? -shape.bodyHeight,-.04);
  pivot.add(mesh);
  // A body-following camera. The floor moves by exactly the controller
  // displacement, including sideways and backward travel during a turn.
  let floorDots:THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>|undefined;
  function track(move?:Travel){
    if(!move){mesh.rotation.y=0;if(floorDots)floorDots.visible=false;return;}
    mesh.rotation.y=move.yaw;
    const spacing=.115;
    if(!floorDots){
      const coords=[];
      for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++)if(i*i+j*j<42)coords.push(i*spacing,0,j*spacing);
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
      floorDots=new THREE.Points(geo,new THREE.PointsMaterial({size:2,color:0x426c64,sizeAttenuation:false,transparent:true,opacity:.45,depthWrite:false}));
      pivot.add(floorDots);
    }
    floorDots.visible=true;
    floorDots.position.set(Math.round(move.x/spacing)*spacing-move.x,-shape.bodyHeight,Math.round(move.z/spacing)*spacing-move.z+mesh.position.z);
  }
  const bytes=tri.pos.byteLength+tri.nrm.byteLength+tri.col.byteLength+tri.misc.byteLength+tri.index.byteLength+tri.bone!.byteLength;
  return {pivot,pose,rig,mesh,shape,track,bytes:bytes+(data.uv?.byteLength??0)+(tri.skin?tri.skin.weights.byteLength+tri.skin.joints.byteLength:0),triangles:tri.triCount,
    step(dt:number,t:number,walk:boolean,left:number,right:number,ready:boolean,wave:boolean,run=false,drive?:(rig:CrabRig)=>void,travel?:Travel){
      crab.state=run?'run':walk?'walk':'idle';
      crab.heading=travel?.yaw??0;
      if(travel){
        crab.localVX=travel.airborne?0:travel.vx;
        crab.localVZ=travel.airborne?0:travel.vz;
        crab.speed=Math.hypot(crab.localVX,crab.localVZ);
        crab.x=travel.x;crab.z=travel.z;
      }else{
        crab.localVZ=0;
        crab.localVX=crab.speed=run?(data.pace?.run??4):walk?(data.pace?.walk??.72):0;
        if(shape.articulate)crab.x+=crab.speed*dt;
      }
      // 比較室では同一の移動速度を与え、模型ごとの歩幅で位相を決める。
      crab.stridePhase=floor!==undefined&&crab.speed ? t*crab.speed/(.64*strideLen(crab.speed)) : t*5;
      const lift=wave&&parts.has('clawR')?(1-Math.cos(t*3.6))*.5:0;
      rig.armAim.y=lift;
      rig.armAim.x=.6*lift;
      rig.grip.tilt=-.68*lift;
      for(const [g,open,side] of [[rig.gripL,left,'clawL'],[rig.grip,right,'clawR']] as const){
        g.on=(ready||wave&&side==='clawR')&&parts.has(side);
        g.close=1-open;g.analog=true;
      }
      crab.digLeft=parts.has('clawL');
      crab.digRight=parts.has('clawR');
      drive?.(rig);
      rig.update(dt,crab);
      rig.updateDisplay(crab,shape.radius/.267,1,1);
      const mask=parts.lost.reduce((bits,id)=>bits|limbMask(id),0);
      pose.forEach((p,i)=>{if(i<CRAB_BONE_COUNT&&mask&(1<<i)) p.makeScale(0,0,0);else p.copy(rig.bones[i]);});
    },
    dispose(){floorDots?.geometry.dispose();floorDots?.material.dispose();pivot.removeFromParent();mesh.geometry.dispose();material.dispose();}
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
    this.renderer.localClippingEnabled=true;
    this.camera.position.z=5;
    this.backdrop.frustumCulled=false;
    this.scene.add(this.backdrop,this.photo);
    const key=new THREE.DirectionalLight(0xfff1df,2.6);
    key.position.set(-3,5,4);
    const rim=new THREE.DirectionalLight(0xd9ecff,2.1);
    rim.position.set(3,4,-4);
    this.scene.add(new THREE.HemisphereLight(0xffffff,0xffeadb,2.5),key,rim);
  }
  setPhoto(image:HTMLImageElement) {
    const pic=this.photo.material.uniforms.pic;
    pic.value?.dispose();
    pic.value=new THREE.Texture(image);
    pic.value.needsUpdate=true;
  }
  draw(models:{pivot:THREE.Group}[],pixel:boolean,reference=false,compareRender=false){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const pair=compareRender||models.length===2, stack=pair && h>w;
    const r=this.renderer, aspect=w/h;
    const ratio=pixel||compareRender?1:Math.min(2,devicePixelRatio,1550/Math.max(w,h));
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
      const slot=compareRender?1:i;
      pivot.position.set(pair&&!stack?(2*slot-1)*dx:0,stack?(.5-slot):0,0);
      pivot.rotation.set(this.pitch,this.yaw,0,'XYZ');
      // 全250コマで原点から最遠の頂点は1.016。文字と輪郭用の余白も残す。
      const fit=reference?Math.min(dx*.88,dy*.91):Math.min(dx*1.38,dy*1.7);
      pivot.scale.setScalar(this.zoom*fit);
      this.scene.add(pivot);
    });
    r.info.reset();
    if(pixel||compareRender) {
      this.pipe.ensureSize(W,H,w<700?2:3);
      this.pipe.renderScene(r,this.scene,camera);
      this.pipe.composite(r,post,camera,zero);
      if(compareRender){
        // 同じ姿勢のまま先頭の枠だけ通常描画で上書きする。WebGLコンテキストも模型も共有。
        models[0].pivot.position.negate();
        r.setScissor(0,stack?Math.floor(H/2):0,stack?W:Math.floor(W/2),stack?Math.ceil(H/2):H);
        r.setScissorTest(true);
        r.render(this.scene,camera);
        r.setScissorTest(false);
      }
    } else r.render(this.scene,camera);
    for(const {pivot} of models) pivot.removeFromParent();
    return r.info.render.calls;
  }
}
