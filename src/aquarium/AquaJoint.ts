import { clamp } from '../core/math';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import { mapPoint, xfBox, xfInverse, xfMatrix, type FieldXf, type M34, type V3 } from './AquaField';
import { Handle, handlePair } from './AquaHandle';
import type { PropSystem } from './AquaGrab';
import type { StudyJoint } from './StudyHousehold';

// 踏み板の寸法は模型と荷重判定で共用する（mm）。
export const PEDAL = { z:147, bottom:4, height:2.4, width:113, depth:63 };
export type JointPhase='press'|'release'|'move'|'blocked'|'open'|'closed';
export type Blocker={x:number;y:number;z:number;r:number};
type Box={min:V3;max:V3};
type MeshData={pos:Float32Array;nrm:Float32Array;bone?:ArrayLike<number>|null};
const dist=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

export function pose(j:StudyJoint|undefined, open:number):FieldXf {
  const t:V3=[0,0,0], r:V3=[0,0,0];
  if(j) {
    const v=j.amount*open;
    if(j.axis==='slide') t[2]=v;
    else if(j.axis==='lift') t[1]=v;
    else r['xyz'.indexOf(j.axis)]=v;
  }
  return {t,r,s:[1,1,1]};
}

// 取っ手の軌道に沿う成分だけで動かす。配置倍率が不均一でも軌道の接線はワールドで求める。
export class FieldJoint {
  readonly hands:Handle[];
  readonly press?:Handle;
  readonly center:V3=[0,0,0];
  readonly placement:M34;
  readonly unplace:M34;
  readonly scale:number;
  readonly box:Box;
  private readonly pedalRadius:number;
  localBox:Box;
  value:number;
  readonly pull:V3=[0,0,0];
  private pressed=false;
  private travel=0;
  private tripped=false;
  private blockedT=0;
  private readonly bar:V3=[0,0,0];
  private readonly secondCenter:V3=[0,0,0];
  private readonly secondBar:V3=[0,0,0];
  get controlShift(){return -3.5*this.travel}
  private blocked=false;
  revision=0;

  constructor(readonly kind:string,readonly joint:StudyJoint,readonly initial:number,readonly drag:number,
    readonly spring:boolean,readonly origin:V3,xf:FieldXf,pivot:V3,readonly forward:M34,
    private readonly bounds:()=>Box,private readonly setLocal:(open:number,shift:number)=>void,
    private readonly movingDistance:(x:number,y:number,z:number)=>number,
    private readonly mesh:()=>MeshData) {
    this.value=initial;
    this.placement=xfMatrix(xf,pivot);
    this.unplace=xfInverse(xf,pivot);
    this.scale=Math.min(...xf.s);
    this.pedalRadius=mm*Math.max(...xf.s)*Math.hypot(PEDAL.width/2,PEDAL.depth/2,4);
    this.localBox=bounds();
    this.box=xfBox(this.localBox,this.placement);
    this.updateCenter();
    const r=mm*this.scale*(joint.bar?.radius??(kind==='pencilTin'?5:10));
    this.hands=handlePair(joint.label,this.center,[r,r,r],joint.axis==='slide'?'wood':'shell');
    if(joint.bar)for(const h of this.hands)h.span=this.bar;
    if(joint.second){
      const r=mm*this.scale*joint.second.radius;
      const more=handlePair(joint.label,this.secondCenter,[r,r,r],this.hands[0].touchSound);
      for(const h of more)h.span=this.secondBar;
      this.hands.push(...more);
    }
    if(kind==='pedalBin'||kind==='pencilTin'){
      const pedal=kind==='pedalBin', k=mm*this.scale;
      this.press=new Handle(pedal?'踏み板':'留め金',this.world(pedal?[0,PEDAL.bottom+PEDAL.height,PEDAL.z]:[-22,15,38]),
        pedal?[PEDAL.width*k/2,3*k,PEDAL.depth*k/2]:[8*k,3*k,5*k]);
      this.hands.push(this.press);
    }
  }
  private world(p:V3){
    const o=this.origin;
    return mapPoint(this.placement,o[0]+mm*p[0],o[1]+mm*p[1],o[2]+mm*p[2]);
  }
  private updateCenter(){
    const at=this.world(mapPoint(this.forward,...this.joint.grip));
    for(let i=0;i<3;i++)this.center[i]=at[i];
    if(this.joint.bar){
      const edge=this.joint.grip.map((x,i)=>x+this.joint.bar!.half[i]) as V3;
      const tip=this.world(mapPoint(this.forward,...edge));
      for(let i=0;i<3;i++)this.bar[i]=tip[i]-at[i];
    }
    if(this.joint.second){
      const {at,half}=this.joint.second;
      const center=this.world(mapPoint(this.forward,...at));
      const tip=this.world(mapPoint(this.forward,...at.map((x,i)=>x+half[i]) as V3));
      for(let i=0;i<3;i++){
        this.secondCenter[i]=center[i];
        this.secondBar[i]=tip[i]-center[i];
      }
    }
    if(this.press){
      const pos:V3=this.kind==='pedalBin'?[0,PEDAL.bottom+PEDAL.height,PEDAL.z]:[-22,15,38];
      pos[1]+=this.controlShift;
      Object.assign(this.press.center,this.world(pos));
    }
  }
  set(open:number){
    this.travel=0;
    this.pressed=this.blocked=this.tripped=false;
    this.blockedT=0;
    this.setLocal(clamp(open,0,1),0);
    this.commit(clamp(open,0,1));
  }
  private commit(open:number){
    this.value=open;
    this.updateCenter();
    this.localBox=this.bounds();
    Object.assign(this.box,xfBox(this.localBox,this.placement));
    for(const h of this.hands)h.gripPoint();
    this.revision++;
  }
  // 頂点色版は可動頂点だけを原形から写す。描画間に何度動いても再構築しない。
  write(pos:ArrayLike<number> & {[i:number]:number},nrm:ArrayLike<number> & {[i:number]:number}){
    const src=this.mesh(),m=this.placement,n=this.unplace,f=this.forward,o=this.origin;
    for(let i=0;i<src.pos.length;i+=3){
      if(!src.bone?.[i/3])continue;
      if(src.bone[i/3]===2){
        const x=o[0]+mm*src.pos[i],y=o[1]+mm*(src.pos[i+1]+this.controlShift),z=o[2]+mm*src.pos[i+2];
        for(let j=0;j<3;j++)pos[i+j]=m[j*4]*x+m[j*4+1]*y+m[j*4+2]*z+m[j*4+3];
        continue;
      }
      const x=src.pos[i],y=src.pos[i+1],z=src.pos[i+2],u=src.nrm[i],v=src.nrm[i+1],w=src.nrm[i+2];
      const a=o[0]+mm*(f[0]*x+f[1]*y+f[2]*z+f[3]),b=o[1]+mm*(f[4]*x+f[5]*y+f[6]*z+f[7]),c=o[2]+mm*(f[8]*x+f[9]*y+f[10]*z+f[11]);
      const l=f[0]*u+f[1]*v+f[2]*w,h=f[4]*u+f[5]*v+f[6]*w,k=f[8]*u+f[9]*v+f[10]*w;
      for(let j=0;j<3;j++){
        pos[i+j]=m[j*4]*a+m[j*4+1]*b+m[j*4+2]*c+m[j*4+3];
        nrm[i+j]=n[j]*l+n[4+j]*h+n[8+j]*k;
      }
      const len=Math.hypot(nrm[i],nrm[i+1],nrm[i+2])||1;
      for(let j=0;j<3;j++)nrm[i+j]/=len;
    }
  }
  private gap(x:number,y:number,z:number){
    const [u,v,w]=mapPoint(this.unplace,x,y,z);
    return this.scale*this.movingDistance(u,v,w);
  }
  // 動く面と取っ手のそばは固定の足掛かりとして二重に選ばない。
  controlsAt(p:V3) {
    return this.gap(...p)<.035 || this.hands.some(h=>(h.nearest(p)?.d ?? Infinity)<.12);
  }
  private down(blockers:readonly Blocker[],props:PropSystem){
    const p=this.press!,c=p.center;
    if(this.kind==='pencilTin')return p.held;
    if(p.held && p.force[1]<-.25)return true;
    const on=(x:number,y:number,z:number,r:number)=>{
      const [u,v,w]=mapPoint(this.unplace,x,y,z);
      const extra=r*.4/this.scale;
      return Math.abs(u-this.origin[0])<PEDAL.width*mm/2+extra &&
        Math.abs(w-this.origin[2]-PEDAL.z*mm)<PEDAL.depth*mm/2+extra &&
        Math.abs(v-this.origin[1]-(PEDAL.bottom+PEDAL.height+this.controlShift)*mm)<.093;
    };
    if(blockers.some(b=>on(b.x,b.y-b.r,b.z,b.r)))return true;
    for(const q of props.props){
      if(q.held||q.fixed||q.mass<=.008||dist(q.p,c)>q.rb+this.pedalRadius)continue;
      if(!q.field){
        if(on(q.p[0],props.lowest(q),q.p[2],q.rb))return true;
        continue;
      }
      // 標本の外接箱にはメッシュ生成用の余白がある。足を載せた実面で荷重を見る。
      const samples=q.samples,at:V3=[0,0,0],local:V3=[0,0,0];
      for(let i=0;i<samples.length;i+=3){
        for(let k=0;k<3;k++)local[k]=samples[i+k];
        props.toWorld(q,local,at);
        if(at[1]<=q.p[1]&&on(...at,0))return true;
      }
    }
    return false;
  }
  step(dt:number,blockers:readonly Blocker[],props:PropSystem,sound:(p:V3,phase:JointPhase,joint:FieldJoint)=>void){
    const old=this.value;
    const holding=this.hands.some(h=>h!==this.press&&h.held);
    const pressed=!!this.press&&this.down(blockers,props);
    const pedal=this.kind==='pedalBin',tin=this.kind==='pencilTin';
    if(pressed!==this.pressed){
      this.pressed=pressed;
      if(tin&&pressed&&!this.spring && old<.028)this.tripped=true;
      sound(this.press!.center,pressed?'press':'release',this);
    }
    if(this.tripped && (old>=.028 || holding&&!pressed))this.tripped=false;
    const travel=clamp(this.travel+dt*(pressed||this.tripped?9:-6),0,1);
    const controlMoved=travel!==this.travel;
    if(controlMoved){
      this.travel=travel;
      this.setLocal(old,this.controlShift);
      this.commit(old);
    }
    this.blockedT=Math.max(0,this.blockedT-dt);
    const held=holding||Math.hypot(...this.pull)>.01;
    // 片手でボタンを押し切ればばねで開く。縁も持っていればその手で開き加減を調整できる。
    const pop=tin&&!this.spring&&(old>=.028 || (this.tripped && travel>=.6));
    if(!held&&!(pedal&&pressed)&&(pop?old===1:!this.spring||old===0)){
      this.pull.fill(0);this.blocked=false;return controlMoved;
    }
    const j=this.joint;
    const next=this.world(mapPoint(xfMatrix(pose(j,old+.001),j.pivot),...j.grip));
    const length=Math.max(.00001,dist(next,this.center));
    let effort=0;
    for(let i=0;i<3;i++){
      let force=this.pull[i];
      for(const hand of this.hands)if(hand!==this.press)force+=hand.force[i];
      effort+=(next[i]-this.center[i])*force/length;
    }
    this.pull.fill(0);
    if(tin&&old<.028&&!pressed&&!this.tripped&&effort>0){
      if(!this.blocked && !this.blockedT){sound(this.center,'blocked',this);this.blockedT=.4}
      this.blocked=true;
      return controlMoved;
    }
    const assist=pedal&&pressed?9:pop&&!held?3.6:this.spring&&!holding?(pedal?-5:-2):0;
    const cap=pedal?9:4;
    const speed=clamp(assist+Math.sign(effort)*Math.max(0,Math.abs(effort)-this.drag)*.48,-cap,cap);
    const open=clamp(old+speed*dt/(1000*length),0,1);
    if(open===old){
      if(held && Math.abs(effort)>this.drag && !this.blockedT && !this.blocked){
        sound(this.center,'blocked',this);this.blockedT=.65;this.blocked=true;
      }
      return controlMoved;
    }

    this.blocked=false;
    // 挟み込みを防ぐ。すでに接している物から離れる方向へは戻せる。
    const nearby=blockers.slice();
    const {min,max}=this.box;
    for(const q of props.props){
      const r=q.rb,[x,y,z]=q.p;
      if(x<min[0]-r-.1||x>max[0]+r+.1||z<min[2]-r-.1||z>max[2]+r+.1||y<min[1]-r-.1||y>max[1]+r+.1)continue;
      nearby.push({x,y,z,r:Math.min(r,...q.semi)});
    }
    const gaps=nearby.map(q=>Math.min(q.r*.93,this.gap(q.x,q.y,q.z)));
    // 挟んだ点はボーンの局所座標に戻して、軸と一緒に回す。
    const inv=xfInverse(pose(j,old),j.pivot);
    const heldPoints=this.hands.map(h=>{
      if(!h.held || h===this.press)return;
      const p=mapPoint(this.unplace,...h.gripPoint());
      return mapPoint(inv,(p[0]-this.origin[0])/mm,(p[1]-this.origin[1])/mm,(p[2]-this.origin[2])/mm);
    });
    this.setLocal(open,this.controlShift);
    if(nearby.some((q,i)=>this.gap(q.x,q.y,q.z)<gaps[i]-.001)){
      this.setLocal(old,this.controlShift);
      if(!this.blockedT){sound(this.center,'blocked',this);this.blockedT=.65}
      return controlMoved;
    }
    this.commit(open);
    heldPoints.forEach((p,i)=>{
      if(p)this.hands[i].aim(this.world(mapPoint(this.forward,...p)));
    });
    props.wakeNear((min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2,dist(min,max)/2+.2);
    if(open===0||open===1||old===0||old===1)
      sound(this.center,open===0?'closed':open===1?'open':'move',this);
    return true;
  }
}
