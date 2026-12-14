import { clamp } from '../core/math';
import { attrOf, type FieldAttr } from './AquaField';
import type { Box } from './AquariumStand';
import type { BufferAttribute } from 'three';

export const indentAttrs:FieldAttr[]=[
  {key:'hardness',kind:'num',label:'硬さ',def:.4,min:.08,max:1,step:.01},
  {key:'rebound',kind:'num',label:'弾性',def:.25,min:0,max:1,step:.01},
  {key:'recovery',kind:'num',label:'復元速度',def:12,min:1,max:32,step:.1},
];

/** 中身や芯に支えられた表皮。押した位置からの距離で変位を弱める。
 * 接触・把持・元のメッシュの頂点で同じ変位を読む。 */
export class Indent {
  depth=0;
  private speed=0;
  private u=0;
  private v=0;
  private radius=1;
  private force=0;
  hardness=.4;
  rebound=.25;
  recovery=12;
  press(u:number,v:number,r:number,force:number){
    if(force<=this.force) return;
    this.u=u; this.v=v;
    this.radius=r;
    this.force=force;
  }
  at(u:number,v:number){
    if(!this.depth) return 0;
    const du=u-this.u,dv=v-this.v,f=Math.max(0,1-(du*du+dv*dv)/(this.radius*this.radius));
    return this.depth*f*f;
  }
  step(dt:number,limit:number){
    if(!this.depth && !this.force && !this.speed) return false;
    const k=clamp(this.recovery,1,32),damping=2*k*(1-clamp(this.rebound,0,1)*.67);
    const target=limit*(1-Math.exp(-this.force/(.5+8*clamp(this.hardness,.08,1))));
    this.force=0;
    const n=Math.max(1,Math.ceil(dt*120)),h=dt/n;
    for(let i=0;i<n;i++){
      this.speed+=((target-this.depth)*k*k-damping*this.speed)*h;
      this.depth=clamp(this.depth+this.speed*h,-limit*.08,limit);
    }
    if(!target && Math.abs(this.depth)+Math.abs(this.speed)<.00015) this.depth=this.speed=0;
    return true;
  }
}

/** 固定した座面やろ材では元の網目を残し、荷重のある範囲だけ更新する。 */
export class SoftTop extends Indent {
  start=0;
  end=0;
  private heights?:Float32Array;
  limit:number;
  constructor(readonly box:Box,readonly label:string,id:string,readonly inside?:(x:number,z:number)=>boolean){
    super();
    this.limit=Math.min(.21,(box.max[1]-box.min[1])*.45);
    this.hardness=attrOf(id,'hardness',this.hardness);
    this.rebound=attrOf(id,'rebound',this.rebound);
    this.recovery=attrOf(id,'recovery',this.recovery);
  }
  height(x:number,z:number){ return this.box.max[1]-this.at(x,z); }
  contains(x:number,z:number){
    const b=this.box;
    return x>=b.min[0] && x<=b.max[0] && z>=b.min[2] && z<=b.max[2] && (!this.inside || this.inside(x,z));
  }
  load(x:number,y:number,z:number,r:number,force:number) {
    if(!this.contains(x,z) || Math.abs(y-this.height(x,z))>.07) return;
    this.press(x,z,Math.max(.48,r*2.4),force);
  }
  deform(dt:number,position:BufferAttribute){
    if(!this.step(dt,this.limit) || this.end<=this.start) return;
    if(!this.heights){
      this.heights=new Float32Array(this.end-this.start);
      for(let i=this.start;i<this.end;i++) this.heights[i-this.start]=position.getY(i);
    }
    const b=this.box;
    for(let i=this.start;i<this.end;i++){
      const y=this.heights[i-this.start],w=clamp((y-b.min[1])/(b.max[1]-b.min[1]),0,1);
      position.setY(i,y-w*this.at(position.getX(i),position.getZ(i)));
    }
    position.addUpdateRange(3*this.start,3*(this.end-this.start));
    position.needsUpdate=true;
  }
}
