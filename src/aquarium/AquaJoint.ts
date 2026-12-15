import { clamp } from '../core/math';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import { mapPoint, xfBox, xfInverse, xfMatrix, type FieldXf, type M34, type V3 } from './AquaField';
import { Handle, handlePair } from './AquaHandle';
import type { PropSystem } from './AquaGrab';
import type { StudyJoint } from './StudyHousehold';

// 踏み板の寸法は模型と荷重判定で共用する（mm）。
export const PEDAL = { z:147, bottom:9, height:14, width:113, depth:63 };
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
  private blocked=false;
  revision=0;

  constructor(readonly kind:string,readonly joint:StudyJoint,readonly initial:number,readonly drag:number,
    readonly spring:boolean,readonly origin:V3,xf:FieldXf,pivot:V3,readonly forward:M34,
    private readonly bounds:()=>Box,private readonly setLocal:(open:number)=>void,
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
    const r=mm*this.scale*(kind==='pencilTin'?5:10);
    this.hands=handlePair(joint.label,this.center,[r,r,r],joint.axis==='slide'?'wood':'shell');
    if(kind==='pedalBin'||kind==='pencilTin'){
      const pedal=kind==='pedalBin', k=mm*this.scale;
      this.press=new Handle(pedal?'踏み板':'留め金',this.world(pedal?[0,PEDAL.bottom+PEDAL.height,PEDAL.z]:[-22,16,37]),
        pedal?[PEDAL.width*k/2,3*k,PEDAL.depth*k/2]:[6*k,5*k,3*k]);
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
  }
  set(open:number){
    this.setLocal(clamp(open,0,1));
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
        Math.abs(v-this.origin[1]-(PEDAL.bottom+PEDAL.height)*mm)<.085;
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
  step(dt:number,blockers:readonly Blocker[],props:PropSystem,sound:(p:V3,stop:boolean)=>void){
    const a=this.hands[0],b=this.hands[1],old=this.value;
    const pressed=!!this.press&&this.down(blockers,props);
    if(pressed!==this.pressed){this.pressed=pressed;sound(this.press!.center,true)}
    const pedal=pressed&&this.kind==='pedalBin';
    const held=a.held||b.held||Math.hypot(...this.pull)>.01;
    // 缶のばね蝶番は留め金を越えたら、手を放すと開く。閉じ切れば再び掛かる。
    const pop=this.kind==='pencilTin'&&!this.spring&&old>=.028;
    if(!held&&!pedal&&(pop?old===1:!this.spring||old===0)){
      this.pull.fill(0);this.blocked=false;return false;
    }
    const j=this.joint;
    const next=this.world(mapPoint(xfMatrix(pose(j,old+.001),j.pivot),...j.grip));
    const length=Math.max(.00001,dist(next,this.center));
    let effort=0;
    for(let i=0;i<3;i++)effort+=(next[i]-this.center[i])*(a.force[i]+b.force[i]+this.pull[i])/length;
    this.pull.fill(0);
    if(this.kind==='pencilTin'&&old<.028&&!pressed&&effort>0){
      if(!this.blocked)sound(this.center,true);
      this.blocked=true;
      return false;
    }
    this.blocked=false;
    const assist=pedal?4:pop&&!held?3:this.spring&&!a.held&&!b.held?-2:0;
    const speed=clamp(assist+Math.sign(effort)*Math.max(0,Math.abs(effort)-this.drag)*.48,-4,4);
    const open=clamp(old+speed*dt/(1000*length),0,1);
    if(open===old)return false;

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
    const heldPoints=[a,b].map(h=>{
      if(!h.held)return;
      const p=mapPoint(this.unplace,...h.gripPoint());
      return mapPoint(inv,(p[0]-this.origin[0])/mm,(p[1]-this.origin[1])/mm,(p[2]-this.origin[2])/mm);
    });
    this.setLocal(open);
    if(nearby.some((q,i)=>this.gap(q.x,q.y,q.z)<gaps[i]-.001)){
      this.setLocal(old);
      return false;
    }
    this.commit(open);
    heldPoints.forEach((p,i)=>{
      if(p)this.hands[i].aim(this.world(mapPoint(this.forward,...p)));
    });
    props.wakeNear((min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2,dist(min,max)/2+.2);
    if(open===0||open===1||old===0||old===1)sound(this.center,open===0||open===1);
    return true;
  }
}
