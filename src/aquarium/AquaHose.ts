import type { FlexBody } from './AquaFlex';
import type { AquariumWorld } from './AquariumWorld';
import type { CurrentSource } from './AquaCurrent';
import { sandFlowRef } from './AquaSand';

// 手押し式と旧配置からの給水。口の向きは先の3区間でならす。
export class ReturnHose {
  private last=[Infinity,Infinity,Infinity];
  private strength=0;
  constructor(readonly body:FlexBody,readonly reverse:boolean){}
  update(world:AquariumWorld,count:number,dt:number){
    const b=this.body,points=b.pos,end=this.reverse?0:points.length-1;
    const [x,y,z]=points[end],q=points[this.reverse?Math.min(3,points.length-1):Math.max(0,end-3)];
    const len=Math.hypot(x-q[0],y-q[1],z-q[2]);
    const wet=y<world.bounds.waterY && world.insideTank(x,z);
    let flow=wet&&len>.01?world.stand.power.pumpK*2.9/count:0;
    if(b.bulb){
      // 一押し一噴射。離すと水を吸い直す。ホースの向きを決める手はポンプを作動させない。
      const pressure=Math.max(...b.grips.map(g=>g.bulbGrip?g.compression:0));
      const stroke=Math.min(pressure-b.squeeze,dt*3.6);
      b.squeeze+=Math.max(-dt*2.2,stroke);
      if(stroke!==0)b.wake();
      flow=wet && len>.01 && dt>0 ? Math.max(0,stroke/dt)*1.15 : 0;
    } else for(const g of b.grips)if(g.held){
      const p=g.gripPoint();
      if(Math.hypot(x-p[0],y-p[1],z-p[2])>.36)flow*=1-g.compression;
    }
    const d=len||1;
    const jet:CurrentSource={id:b.id,x,y,z,dir:[(x-q[0])/d,(y-q[1])/d,(z-q[2])/d],
      speed:flow,radius:1.45,height:.85,shape:'jet',stir:1};
    world.stand.hoseJets.set(b.id,jet);
    world.currents.setCurrent(jet);
    if(flow>.35&&(flow>this.strength+.2||Math.hypot(x-this.last[0],y-this.last[1],z-this.last[2])>.32)){
      sandFlowRef.cur?.activateBox([x-1.45,y-.85,z-1.45],[x+1.45,y+.85,z+1.45]);
      this.last=[x,y,z];
    }
    const puff=b.bulb && flow>.5 && this.strength<=.5;
    this.strength=flow;
    return puff;
  }
  clear(world:AquariumWorld){
    world.stand.hoseJets.delete(this.body.id);
    world.currents.removeCurrent(this.body.id);
    this.strength=0;
  }
}
