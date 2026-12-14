import { clamp } from '../core/math';
import { POWER_STRIP as P, type AquaStand, type BoxPart } from './AquariumStand';
import { handlePair } from './AquaHandle';
import type { V3 } from './AquaGrab';
import type { FlexBody } from './AquaFlex';
import type { Blocker } from './AquaJoint';

const appliances=[
  ['air','エアポンプ','plug3','airCord',P.air],
  ['pump','濾過ポンプ','plug','filterCord',P.plug],
  ['light','水槽照明','plug2','lightCord',P.light],
] as const;
export type Appliance=typeof appliances[number][0];
export type PlugState={slot:number;offset:V3};
export const socket=(i:number):V3=>[P.x0+P.pitch*(i+.5)-.12,P.y0+P.h+.21,(P.z0+P.z1)/2];
const pins=.19;

// 刃が抜けるまでは口の軸に拘束。抜けた後はコードが届く範囲で運べ、空き口だけに入る。
export class Plug {
  readonly hands;
  readonly home:V3;
  readonly center:V3;
  readonly cordId:string;
  readonly device:Appliance;
  readonly label:string;
  slot:number;
  private fall=0;
  private resting=false;
  private extracted=-1;
  private seated=false;
  private readonly reach:number;
  constructor(readonly box:BoxPart,[device,label,,cord,slot]:typeof appliances[number]){
    this.device=device;this.label=label;this.slot=slot;
    this.home=socket(slot);this.center=[...this.home];
    this.hands=handlePair(label+'のプラグ',this.center,[.26,.21,.3]);
    this.cordId='equip:'+cord;
    this.reach=P.pitch*(P.n-1)+.65;
  }
  attach(b:FlexBody){
    const rear=this.device==='pump',pin=rear?b.pins[0]:b.pins[b.pins.length-1];
    pin.update=at=>{
      at[0]=this.center[0];at[1]=this.center[1]+.09;at[2]=this.center[2]+(rear?-.28:.31);
    };
  }
  private place(p:V3){
    const {min,max}=this.box;
    for(let i=0;i<3;i++){
      const half=this.hands[0].half[i];
      this.center[i]=p[i]; min[i]=p[i]-half; max[i]=p[i]+half;
    }
    for(const h of this.hands)h.gripPoint();
  }
  standard():PlugState{
    return {slot:appliances.find(q=>q[0]===this.device)![4],offset:[0,0,0]};
  }
  snapshot():PlugState{
    return {slot:this.slot,offset:this.center.map((x,i)=>x-this.home[i]) as V3};
  }
  restore(state:PlugState){
    this.fall=0;this.resting=false;
    this.extracted=-1;this.seated=false;
    this.slot=state.slot;
    this.place(state.slot>=0?socket(state.slot):state.offset.map((x,i)=>x+this.home[i]) as V3);
  }
  private clear(p:V3,stand:AquaStand,blockers:readonly Blocker[]){
    if(Math.hypot(p[0]-this.home[0],p[1]-this.home[1],p[2]-this.home[2])>this.reach)return false;
    for(const b of blockers){
      const gap=(q:V3)=>Math.hypot(Math.max(0,Math.abs(q[0]-b.x)-.26),Math.max(0,Math.abs(q[1]-b.y)-.21),Math.max(0,Math.abs(q[2]-b.z)-.3));
      if(gap(p)<Math.min(b.r*.9,gap(this.center))-.001)return false;
    }
    for(const x of [-.25,.25])for(const z of [-.29,.29])for(const y of [-.2,.2]){
      if(stand.opaqueSolid(p[0]+x,p[1]+y,p[2]+z,true,.01,this.box)<0)return false;
    }
    return true;
  }
  step(dt:number,all:Plug[],stand:AquaStand,blockers:readonly Blocker[]){
    const [a,b]=this.hands,c=this.center;
    const held=a.held||b.held;
    if(!held){this.extracted=-1;this.seated=false}
    if(this.slot>=0&&(!held||this.seated))return false;
    if(held)this.resting=false;
    else if(this.resting)return false;
    const force=a.force.map((v,i)=>v+b.force[i]);
    if(this.slot>=0){
      if(force[1]<2.4)return false;
      const p:V3=[c[0],c[1]+pins+.045,c[2]];
      if(!this.clear(p,stand,blockers))return false;
      this.extracted=this.slot;
      this.slot=-1;
      this.place(p);
      return true;
    }
    this.fall=held?0:Math.min(this.fall+dt*18,4);
    const p=[...c] as V3;
    for(const i of [1,0,2]){
      const v=held?clamp((force[i]-(i===1?.55:0))*.52,-3.4,3.4):i===1?-this.fall:0;
      if(!v)continue;
      p[i]+=v*dt;
      if(!this.clear(p,stand,blockers))p[i]=c[i];
    }
    // 刃先は差込口以外ではタップの上面に載る。手を離すだけでは通電しない。
    if(p[0]>P.x0-.16&&p[0]<P.x1+.16&&p[2]>P.z0-.12&&p[2]<P.z1+.12&&p[1]>this.home[1]-.45){
      p[1]=Math.max(p[1],this.home[1]+pins+.045);
      if(held&&force[1]<-1.1&&p[1]<this.home[1]+.35){
        for(let i=0;i<P.n;i++){
          const s=socket(i);
          if(Math.hypot(s[0]-p[0],s[2]-p[2])>.28||all.some(q=>q.slot===i))continue;
          if(!this.clear(s,stand,blockers))continue;
          // 抜いた瞬間、腕の目標がまだ低くても同じ口へ往復させない。
          if(i===this.extracted)continue;
          this.seated=true;
          this.slot=i;this.place(s);return true;
        }
      }
    }
    if(this.extracted>=0){
      const s=socket(this.extracted);
      if(Math.hypot(s[0]-p[0],s[2]-p[2])>.38)this.extracted=-1;
    }
    if(p.every((v,i)=>v===c[i])){
      this.resting=!held;
      return false;
    }
    this.place(p);
    return true;
  }
}

export function makePlugs(stand:AquaStand){
  const out:Plug[]=[];
  for(const spec of appliances){
    const box=stand.opaque.find(q=>q.name===spec[2]);
    if(box)out.push(new Plug(box,spec));
  }
  return out;
}
