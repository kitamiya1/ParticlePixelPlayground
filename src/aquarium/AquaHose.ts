import type { FlexBody } from './AquaFlex';
import type { AquariumWorld } from './AquariumWorld';
import type { CurrentSource } from './AquaCurrent';
import { sandFlowRef } from './AquaSand';

// 給水口から分けた掃除用ホース。末端の向きを 3 区間でならし、先端を持つときは水を通す。
export class ReturnHose {
  private last=[Infinity,Infinity,Infinity];
  private strength=0;
  constructor(readonly body:FlexBody,readonly reverse:boolean){}
  update(world:AquariumWorld,count:number){
    const b=this.body,points=b.pos,end=this.reverse?0:points.length-1;
    const [x,y,z]=points[end],q=points[this.reverse?Math.min(3,points.length-1):Math.max(0,end-3)];
    const len=Math.hypot(x-q[0],y-q[1],z-q[2]);
    const wet=y<world.bounds.waterY && world.insideTank(x,z);
    let flow=wet&&len>.01?world.stand.power.pumpK*2.9/count:0;
    for(const g of b.grips)if(g.held){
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
    this.strength=flow;
  }
  clear(world:AquariumWorld){
    world.stand.hoseJets.delete(this.body.id);
    world.currents.removeCurrent(this.body.id);
    this.strength=0;
  }
}
