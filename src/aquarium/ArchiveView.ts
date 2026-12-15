import * as T from 'three';
import type { AquariumRenderer } from './AquariumRenderer';
import type { V3 } from './AquaField';
import { specimen } from './StudyView';
import { studyById } from './StudyCatalog';
import { BED, chimes, gates, inks, seal, inkCount, type ArchiveState } from './ArchiveMap';

const palette=[0x46ffdf,0xff9959,0xd6adff,0xffe7ac];
const axis=new T.Vector3(0,1,0);
const dome = `
varying vec3 ray;
uniform float time;
uniform float tide;
void main(){
  vec3 d=normalize(ray);
  float a=atan(d.x,-d.z);
  float h=max(0.,d.y);
  vec3 c=mix(vec3(.16,.11,.33),vec3(.008,.012,.062),smoothstep(.0,.47,h));
  c+=vec3(.04,.24,.32)*exp(-abs(d.y+.02)*9.);
  float band=.17+.055*sin(a*6.+time*.13)+.08*cos(a*3.-time*.23);
  float silk=.44+.2*sin(a*81.+time)+.14*cos(a*134.+time*.3)+.08*sin(a*337.);
  c+=mix(vec3(.03,.64,.59),vec3(.94,.25,.5),.5+.5*sin(4.*a+time*.24))
    *exp(-abs(h-band)*10.)*silk*smoothstep(band-.04,band+.01,h)*(.55+tide);
  vec2 uv=d.xy+vec2(d.z*.6,0.);
  float dust=fract(sin(dot(floor(uv*210.),vec2(53.87,61.25)))*12671.);
  c+=step(.996,dust)*smoothstep(.04,.3,h)*vec3(.8,.95,1.);
  vec3 moon=normalize(vec3(.37,.21,-1.));
  float r=length(d-moon);
  c+=vec3(.63,.34,.46)*exp(-r*8.);
  if(r<.128)c=mix(vec3(1.,.44,.41),vec3(1.,.92,.64),smoothstep(.08,.33,d.y))
      *(.78+.22*smoothstep(.1,.3,fract(d.y*115.)));
  c+=vec3(.6,.41,.57)*(1.-smoothstep(.001,.003,abs(r-.153)));
  gl_FragColor=vec4(c,1.);
}`;

export class ArchiveView {
  private time=0;
  private sky={time:{value:0},tide:{value:0}};
  private rings:T.Group[]=[];
  private lights:T.Mesh[]=[];
  private fruit:T.Mesh[]=[];
  private buds:T.Group[]=[];
  private glyph=new T.Group();
  private shaft=new T.Mesh(new T.CylinderGeometry(.025,.055,1,8),new T.MeshBasicMaterial({color:0xffed9a}));
  private flash=0;
  private fish=specimen(studyById('pc','pc:clockfish')!,true);
  private keeper=specimen(studyById('pc','pc:leviathan')!,true);
  constructor(view:AquariumRenderer){
    const scene=view.meshScene;
    const sky=new T.Mesh(new T.SphereGeometry(66,40,20),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:true,uniforms:this.sky,fragmentShader:dome,
      vertexShader:`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`
    }));
    sky.frustumCulled=false;
    sky.renderOrder=-20;
    scene.add(sky,this.fish.pivot,this.keeper.pivot,this.shaft,this.glyph);
    this.shaft.visible=false;
    const gem=new T.OctahedronGeometry(.15);
    const solid=(color:number)=>new T.MeshBasicMaterial({color});
    const torus=(r:number,w:number,color:number)=>new T.Mesh(new T.TorusGeometry(r,w,6,64),solid(color));
    gates.forEach(([x,y,z],i)=>{
      const ring=new T.Group();
      ring.position.set(x,y+1.28,z);
      const rim=torus(1.18,.054,palette[i]);
      const orbit=torus(1.31,.013,palette[i]);
      orbit.rotation.y=.46;
      ring.add(rim,orbit);
      for(let j=0;j<8;j++){
        const a=Math.PI*j/4;
        const m=new T.Mesh(gem,rim.material);
        m.position.set(1.17*Math.cos(a),1.17*Math.sin(a),0);
        m.scale.set(.6,j%2?.85:1.5,.7);
        m.rotation.z=a+Math.PI*.5;
        ring.add(m);
      }
      this.rings.push(ring);
      const pool=torus(1.08,.023,palette[i]);
      pool.position.set(x,y+.06,z);
      pool.rotation.x=Math.PI/2;
      scene.add(ring,pool);
    });
    for(const [x,y,z] of inks){
      const o=new T.Mesh(gem,solid(0xffdb65));
      o.position.set(x,y+.45,z);
      o.scale.y=1.65;
      o.add(torus(.28,.013,0xffcd63));
      this.fruit.push(o);
      scene.add(o);
    }
    for(const [i,[x,y,z]] of chimes.entries()){
      const base=torus(.39,.03,0xe296ff);
      base.rotation.x=Math.PI*.5;
      base.position.set(x,y+.08,z);
      scene.add(base);
      for(let k=0;k<=i;k++){
        const m=new T.Mesh(gem,solid(0xff91ec));
        m.scale.set(.88,1.8,.88);
        m.position.set(x+(k-i/2)*.36,y+.55,z);
        m.userData.index=i;
        this.lights.push(m);
        scene.add(m);
      }
    }
    this.glyph.position.set(...seal);
    for(let i=0;i<3;i++){
      const ring=torus(.36+i*.23,.024,0xffac52);
      ring.rotation.x=Math.PI/2;
      ring.position.y=.045+i*.05;
      this.glyph.add(ring);
    }
    // 1 回の描画で遠景の光柱。内側は通り抜けられるホログラムの草原。
    const city=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial(),480);
    const o=new T.Object3D();
    const color=new T.Color();
    let seed=712;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<city.count;i++){
      const a=i*2.39996,r=30+rand()*21,h=3+rand()**3*10;
      const neon=i%4===0;
      o.position.set(Math.sin(a)*r,h*.5-2,Math.cos(a)*r);
      o.scale.set(neon?.052:.6+rand()*1.7,h,neon?.052:1.8);
      o.updateMatrix();
      city.setMatrixAt(i,o.matrix);
      city.setColorAt(i,color.setHex(neon?palette[i%3]:[0x424a89,0x4663ac,0x60368f][i%3]));
    }
    city.computeBoundingSphere();
    scene.add(city);
    const grass=new T.InstancedMesh(gem,new T.MeshBasicMaterial(),720);
    for(let i=0;i<grass.count;i++){
      if(i%9===0)o.position.set((rand()-.5)*37,BED,(rand()-.5)*19);
      const h=.4+rand()**3*1.5;
      o.position.x+=rand()*.52-.26;
      o.position.z+=rand()*.52-.26;
      if(Math.abs(o.position.x)<2.4 || (o.position.z>4 && o.position.x<6 && o.position.x>0))o.position.x+=7;
      o.scale.set(.36,h*3,.36);
      o.rotation.set(rand()*.6-.3,rand(),rand()-.5);
      o.updateMatrix();
      grass.setMatrixAt(i,o.matrix);
      grass.setColorAt(i,color.setHex(o.position.x< -6?0xff9059:o.position.x>7?0xc190ff:0x43ffe2).multiplyScalar(.2+rand()*.65));
    }
    grass.computeBoundingSphere();
    scene.add(grass);
    // 回復した砂庭に咲く放射状の花。
    const petal=solid(0xffba70);
    for(let i=0;i<8;i++){
      const bloom=new T.Group();
      bloom.position.set(-12.5+Math.cos(i*.785)*4,BED+.55,-5+Math.sin(i*.785)*3.5);
      for(let k=0;k<6;k++){
        const p=new T.Mesh(gem,petal),a=k*Math.PI/3;
        p.rotation.set(.9,a,0,'YXZ');
        p.scale.set(1,3,.7);
        p.position.set(.32*Math.sin(a),0,.32*Math.cos(a));
        bloom.add(p);
      }
      this.buds.push(bloom);
      scene.add(bloom);
    }
  }
  beam(from:readonly number[],to:V3){
    const end=new T.Vector3(to[0],to[1]+1,to[2]),start=new T.Vector3(...from);
    this.shaft.position.copy(start).lerp(end,.5);
    this.shaft.scale.y=end.distanceTo(start);
    this.shaft.quaternion.setFromUnitVectors(axis,end.sub(start).normalize());
    this.flash=.32;
  }
  step(dt:number,s:ArchiveState,p:V3){
    const t=this.time+=dt;
    this.sky.time.value=t;
    this.sky.tide.value=s.awake===15?1:.12;
    this.shaft.visible=(this.flash-=dt)>0;
    this.rings.forEach((ring,i)=>{
      ring.rotation.z=t*(s.awake&(1<<i)?1.1:.09);
      ring.rotation.y=(i===1?-.5:i===2?.7:0)+.11*Math.sin(t+i);
      ring.scale.setScalar(s.awake&(1<<i)?1.17:1+.024*Math.sin(2*t));
      (ring.children[0] as T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>).material.color.setHex(s.awake&(1<<i)?0xfaffdc:palette[i]);
    });
    this.fruit.forEach((o,i)=>{
      o.visible=!(s.ink&(1<<i));
      o.rotation.y=t+i;
      o.position.y=inks[i][1]+.48+.11*Math.sin(i+t*2);
    });
    for(const bulb of this.lights){
      bulb.rotation.y=t;
      (bulb.material as T.MeshBasicMaterial).color.setHex(s.melody>bulb.userData.index?0x57ffce:0xff91ec);
    }
    this.glyph.visible=!s.unearthed;
    this.glyph.position.y=BED+.06*Math.sin(3*t);
    for(const b of this.buds){b.visible=!!(s.awake&2); b.rotation.y=t*.36}
    const fish=this.fish.pivot;
    const active=!!(s.awake&1);
    const x=active?p[0]+Math.cos(t)*1.25:1.5*Math.cos(t);
    const z=active?p[2]+Math.sin(t)*1.25:4+Math.sin(t);
    fish.position.lerp(new T.Vector3(x,(active?p[1]:BED)+.94+.16*Math.sin(t*3),z),1-Math.exp(-dt*3));
    fish.scale.setScalar((.88+.055*inkCount(s))/this.fish.span);
    fish.rotation.y=-t;
    this.fish.step(t,dt,true);
    const giant=this.keeper.pivot,awake=s.awake===15;
    giant.position.set(awake?Math.sin(t*.24)*13:0,awake?9+3*Math.sin(t*.48):13,-9+(awake?5*Math.cos(t*.24):0));
    giant.rotation.y=awake?t*.24:0;
    giant.scale.setScalar((awake?9:5)/this.keeper.span);
    this.keeper.step(t,dt,awake);
  }
}
