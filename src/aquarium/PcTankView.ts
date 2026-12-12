import * as THREE from 'three';
import { PixelPipeline } from '../render/PixelPipeline';
import { studyById, type Study } from './StudyCatalog';
import { studyCrab } from './StudyCrabs';
import { specimen } from './StudyView';
import { activePc, beacon, Drift, idOfKind, virtualMorph, type PcWorld, type VirtualCrab } from './PcWorld';

const post={palette:'levels',outline:.83,outlineThresh:.09,outlineDarken:.51,dither:.22,ditherMatrix:4,colorLevels:24};
const zero=new THREE.Vector2();
type Figure=ReturnType<typeof specimen>;

function crabStudy(crab:VirtualCrab):Study {
  const base=studyById('pc',idOfKind(crab.kind))!;
  return {...base,id:[base.id,crab.organ,+crab.variant].join('/'),build:()=>studyCrab(virtualMorph(crab))};
}

export class PcTankView {
  private readonly renderer:THREE.WebGLRenderer;
  private readonly pipeline=new PixelPipeline();
  private readonly scene=new THREE.Scene();
  private readonly camera=new THREE.OrthographicCamera(-4,4,2.4,-2.4,.1,40);
  private readonly light=new THREE.Mesh(new THREE.OctahedronGeometry(.118),new THREE.MeshBasicMaterial({color:0xffe975}));
  private readonly floor=new THREE.Mesh(new THREE.BoxGeometry(7.6,.18,4.25),new THREE.ShaderMaterial({
    uniforms:{water:{value:new THREE.Color()},center:{value:new THREE.Vector2()},particle:{value:new THREE.Vector2()},time:{value:0}},
    vertexShader:`varying vec2 p; void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform vec3 water;
      uniform vec2 center,particle;
      uniform float time;
      varying vec2 p;
      void main(){
        float wave=sin(6.*p.x+p.y*3.+time*.43)+sin(p.y*9.-time*.32+p.x);
        float ripple=step(1.73,wave)*.062+.045*sin(p.x*3.-p.y*1.7);
        vec3 c=water*(.89-p.y*.12)+vec3(.4,1.,1.)*ripple;
        float d=length(p-center);
        c*=.68+.32*smoothstep(.08,.49,d);
        c+=vec3(.58,.86,.59)*step(abs(d-.56),.019);
        c+=vec3(.53,.35,.044)*(1.-smoothstep(.02,.46,length(p-particle)));
        gl_FragColor=vec4(c,1.);
      }`
  }));
  private readonly rocks=new THREE.Group();
  private readonly plant=new THREE.Group();
  private readonly actors=new Map<string,Figure>();
  private readonly decor:Figure[]=[];
  private time=0;
  readonly drift=new Drift();
  destination?: {x:number;z:number};

  constructor(private readonly canvas:HTMLCanvasElement) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'low-power'});
    this.pipeline.lowPost=true;
    this.camera.position.set(0,8,5.3);
    this.camera.lookAt(0,.28,0);
    this.floor.position.y=-.105;
    this.scene.add(this.floor,this.light,this.rocks,this.plant);
    const stone=new THREE.DodecahedronGeometry(1);
    for(let j=0;j<6;j++) {
      const m=new THREE.Mesh(stone,new THREE.MeshBasicMaterial({color:[0x658f91,0x567479,0x9ea491][j%3]}));
      m.scale.set(.4-j%3*.05,.31+j%2*.15,.3);
      m.rotation.set(.32*j,.4*j,.55);
      m.position.set(j%2?3.42:-3.4,.04,Math.floor(j/2)*1.3-1.58);
      this.rocks.add(m);
    }
    const leaf=new THREE.ConeGeometry(.076,.82,5);
    for(let j=0;j<15;j++) {
      const m=new THREE.Mesh(leaf,new THREE.MeshBasicMaterial({color:[0xbaf796,0x76eab6,0x4bce9e][j%3]}));
      m.rotation.z=Math.sin(j*2)*.5;
      m.position.set(Math.floor(j/5)*2.3-2.3+Math.sin(j)*.19,.21,-1.73+.1*Math.cos(j));
      m.scale.y=.68+.32*Math.cos(j);
      this.plant.add(m);
    }
    const bars=new THREE.BoxGeometry(),rim=new THREE.MeshBasicMaterial({color:0x55b5b3});
    for(const s of [1,-1]) {
      for(const side of [true,false]){
        const m=new THREE.Mesh(bars,rim);
        m.scale.set(side ? .044 : 7.62,.14,side?4.28:.044);
        m.position.set(side?s*3.8:0,.015,side?0:s*2.125);
        this.scene.add(m);
      }
    }
    const grain=new THREE.BoxGeometry(.047,.015,.034);
    for(let j=0;j<84;j++){
      const m=new THREE.Mesh(grain,rim);
      m.position.set(3.68*Math.sin(j*453.7),-.01,2*Math.sin(j*134.12));
      this.scene.add(m);
    }
    this.decor.push(specimen(studyById('pc','pc:ruin')!,true));
    const gate=this.decor[0].pivot;
    gate.scale.setScalar(.005);
    gate.position.set(0,.65,-1.65);
    this.scene.add(gate);
  }

  sync(s:PcWorld) {
    const tank=s.tanks[s.room];
    for(const [id,actor] of this.actors)if(!tank.residents.some(c=>c.id===id)){
      this.scene.remove(actor.pivot);actor.dispose();this.actors.delete(id);
    }
    for(const c of tank.residents)if(!this.actors.has(c.id)){
      const model=specimen(crabStudy(c),true);
      this.actors.set(c.id,model);this.scene.add(model.pivot);
    }
    this.rocks.children.forEach((r,i)=>r.visible=i<tank.rocks);
    this.decor[0].pivot.visible=s.room===2;
    this.floor.material.uniforms.water.value.setHex(tank.light?[0x407e83,0x59588d,0x6d7b5c][s.room]:0x284057,THREE.LinearSRGBColorSpace);
    const u=this.pipeline.post.uniforms;
    u.uSkyHorizon.value.setHex(tank.light?0x123444:0x091524);
    u.uSkyTop.value.setHex(tank.light?[0x277478,0x47456e,0x50695a][s.room]:0x163043);
  }

  aim(clientX:number,clientY:number) {
    const rect=this.canvas.getBoundingClientRect();
    const x=(clientX-rect.left)/rect.width-.5,z=(clientY-rect.top)/rect.height-.5;
    this.destination={x:x*this.camera.right*2,z:z*this.camera.top*2/.834};
  }

  draw(s:PcWorld,dt:number,x:number,z:number) {
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!w||!h)return;
    if(this.canvas.width!==w || this.canvas.height!==h)this.renderer.setSize(w,h,false);
    this.pipeline.ensureSize(w,h,Math.max(1,Math.round(w/330)));
    const half=Math.max(4.12,2.28*w/h);
    this.camera.left=-half;this.camera.right=half;
    this.camera.top=half*h/w;this.camera.bottom=-this.camera.top;
    this.camera.updateProjectionMatrix();
    const tank=s.tanks[s.room],d=this.drift,t=this.time+=dt;
    if(x||z)this.destination=undefined;
    if(this.destination){
      x=(this.destination.x-d.x)*3.2;
      z=(this.destination.z-d.z)*3.2;
      if(Math.hypot(x,z)<.1)this.destination=undefined;
    }
    d.step(dt,x,z,tank.gravity);
    const current=activePc(s);
    let j=0;
    for(const c of tank.residents){
      const f=this.actors.get(c.id)!,selected=c===current;
      const u=(selected?1.34:1)*(.52+.48*c.growth);
      f.pivot.scale.setScalar(u/f.span);
      const offset=(1-tank.gravity)*(.34+.19*Math.sin(2*t+j));
      if(selected){
        f.pivot.position.set(d.x,.19*u+offset,d.z);
        f.pivot.rotation.y=d.yaw;
      }else{
        const a=(j++*2.4+t*.24);
        f.pivot.position.set(Math.cos(a)*2.36,.18*u+offset,Math.sin(a)*1.28);
        f.pivot.rotation.y=-a;
      }
      f.step(t,dt,!selected||Math.hypot(d.vx,d.vz)>.1);
    }
    const light=beacon(s.found[s.room]);
    this.light.position.set(light.x,.21+.08*Math.cos(t*3),light.z);
    this.light.rotation.y=t*1.8;
    this.light.visible=s.found[s.room]<12;
    const floor=this.floor.material.uniforms;
    floor.center.value.set(d.x,d.z);
    floor.particle.value.set(this.light.visible?light.x:20,light.z);
    floor.time.value=t;
    this.plant.scale.y=.28+tank.plants*.87;
    if(s.room===2)this.decor[0].step(t,dt,false);
    this.pipeline.renderScene(this.renderer,this.scene,this.camera);
    this.pipeline.composite(this.renderer,post,this.camera,zero);
  }
}
