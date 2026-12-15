// 把持点で受けた左右の力を同じ物体へ足す。関節・差込口で動ける方向は物の側が決める。
import { clamp } from '../core/math';
import { clawSpring, GRIP_FORCE, HOLD_CTX, type GrabCreature, type V3 } from './AquaGrab';

export class Handle implements GrabCreature {
  readonly p:V3=[0,0,0];
  readonly force:V3=[0,0,0];
  readonly offset:V3=[0,0,0];
  get bonus(){return this.span?.065:.03}
  readonly grip=GRIP_FORCE;
  readonly anchored=true;
  readonly handle=true;
  readonly soft=0;
  held=false;
  other?:Handle;
  // 横棒・縦棒の中心から端までのベクトル。関節と配置の両方の変換を含む。
  span?:V3;
  get pair(){return this.other}
  constructor(readonly name:string, readonly center:V3, readonly half:V3, readonly touchSound:'wood'|'shell'='shell') {this.gripPoint()}
  get rb(){return Math.max(...this.half)}
  thick(){return Math.min(.1,2*Math.min(...this.half))}
  grabbable(){return true}
  nearest(from:readonly number[]){
    const c=this.center,h=this.half;
    for(let i=0;i<3;i++)if(Math.abs(from[i]-c[i])>h[i]+2+Math.abs(this.span?.[i]??0))return null;
    const p=c.map((v,i)=>clamp(from[i],v-h[i],v+h[i])) as V3;
    if(this.span){
      const [x,y,z]=this.span;
      const t=clamp(((from[0]-c[0])*x+(from[1]-c[1])*y+(from[2]-c[2])*z)/(x*x+y*y+z*z||1),-1,1);
      for(let i=0;i<3;i++)p[i]=c[i]+this.span[i]*t;
      const r=Math.min(1,this.rb/(Math.hypot(from[0]-p[0],from[1]-p[1],from[2]-p[2])||1));
      for(let i=0;i<3;i++)p[i]+=(from[i]-p[i])*r;
    }
    const o=this.other;
    if(o?.held && Math.hypot(...p.map((v,i)=>v-o.p[i]))<.06)return null;
    return {p,d:Math.hypot(p[0]-from[0],p[1]-from[1],p[2]-from[2])};
  }
  aim(at:readonly number[]){
    for(let i=0;i<3;i++)this.offset[i]=at[i]-this.center[i];
    this.gripPoint();
  }
  gripPoint(){
    for(let i=0;i<3;i++)this.p[i]=this.center[i]+this.offset[i];
    return this.p;
  }
  onGrab(){this.held=true}
  onRelease(){this.held=false;this.force.fill(0)}
  stepHeld(_dt:number,_a0:readonly number[],a1:readonly number[]){
    const p=this.gripPoint(),x=a1[0]-p[0],y=a1[1]-p[1],z=a1[2]-p[2];
    const limit=Math.min(HOLD_CTX.arm,HOLD_CTX.friction);
    const raw=clawSpring(x,y,z,0,0,0,1,limit,this.force);
    return {force:this.force,over:raw/Math.max(.01,limit),tugOver:0,stretch:Math.hypot(x,y,z),done:false};
  }
}

export function handlePair(name:string,center:V3,half:V3,sound:'wood'|'shell'='shell'){
  const a=new Handle(name,center,half,sound),b=new Handle(name,center,half,sound);
  a.other=b;b.other=a;
  return [a,b];
}
