import { clamp, smoothstep } from '../../core/math';
import type { Specimen } from './Specimen';

// 甲幅を統一した比較室での速度 (wu/s) と旋回角速度 (rad/s)。実測値ではない。
export type Direction = keyof typeof vectors;
export const vectors={
  forward:[0,1],backward:[0,-1],left:[1,0],right:[-1,0],
  frontLeft:[1,1],frontRight:[-1,1],backLeft:[1,-1],backRight:[-1,-1],
  turnLeft:[0,0],turnRight:[0,0],
};
export type Speed={forward:number,backward:number,side:number,diagonal:number};
type TravelProfile=Speed & {
  turn:number,run:number,preferred:Direction, support:number,
  swim?:Speed & {rise:number,roll:number,pitch:number,hz:number,drive:'paddle'}
};
const ground=(forward:number,backward:number,side:number,diagonal:number,turn:number,run:number,
  support=4,preferred:Direction='left'):TravelProfile=>({forward,backward,side,diagonal,turn,run,support,preferred});

export const travelProfiles:Record<Specimen|'sawagani'|'boxer',TravelProfile>={
  sawagani:ground(.39,.33,.72,.55,1.65,4),
  fiddler:ground(.28,.32,.72,.51,1.85,4),
  shore:ground(.38,.4,.72,.62,2,4),
  soldier:ground(.57,.24,.18,.38,1.61,1.48,4,'forward'),
  sponge:ground(.43,.34,.17,.29,1.08,1.05,2,'forward'),
  box:ground(.15,.19,.26,.22,.86,.86),
  redhand:ground(.48,.37,.72,.65,1.74,3.1),
  swimmer:{...ground(.29,.38,.72,.5,1.52,4,3),
    swim:{forward:.44,backward:.65,side:1.32,diagonal:.93,rise:.205,roll:.24,pitch:.17,hz:3.25,drive:'paddle'}},
  mitten:ground(.44,.37,.72,.65,1.28,3.4),
  rock:ground(.33,.44,.72,.61,1.93,3.4),
  mosaic:ground(.18,.22,.72,.34,.98,4),
  // 重い大型種。脚は太いが歩幅が短く、横歩きでもゆっくり。走行は短い突進。
  giant:ground(.2,.22,.5,.38,1.02,1.9),
  boxer:ground(.21,.26,.42,.36,1.54,1.1),
};

// 標本室の架空種。生体値のないため、表現上の機能から決める。
export const atlasProfiles:Record<string,TravelProfile>={
  ...travelProfiles,
  clay:ground(.25,.29,.44,.33,1.1,1.2),
  ivy:ground(.48,.31,.4,.55,1.55,1.5,4,'frontLeft'),
  flat:ground(.21,.3,.77,.56,1.8,2.8),
  titan:ground(.34,.28,.45,.38,.86,1.1),
  firefly:ground(.35,.34,.58,.66,1.9,2,4,'frontLeft'),
  thorn:ground(.23,.41,.55,.38,1.3,1.65),
  wing:ground(.38,.5,.68,.57,1.4,1.9),
  micro:ground(.41,.28,.62,.54,2.3,2.1),
};

export const swimActions=['hover','slow','fast','reverse','land'];
export class Travel {
  direction:Direction;
  x=0; z=0; yaw=0;
  vx=0; vz=0; omega=0;
  depth=0; phase=0; bank=0; lateral=0;
  private immersion=0;
  constructor(readonly profile:TravelProfile){
    this.direction=profile.preferred;
  }
  get speed(){return Math.hypot(this.vx,this.vz);}
  get airborne(){return this.depth>0;}
  startLanding(){
    if(!this.airborne)this.immersion=this.depth=1;
  }
  update(dt:number,action:string,t:number){
    const p=this.profile,water=p.swim;
    const swim=!!water&&swimActions.includes(action);
    const land=action==='land';
    const target=swim&&(!land||t<.85);
    this.immersion=clamp(this.immersion+(target?1:-1)*dt/.65,0,1);
    this.depth=smoothstep(0,1,this.immersion);
    const run=action==='run';
    const move=run||action==='walk'||(swim&&action!=='hover'&&(!land||t<.85||!this.airborne));
    const dir=this.direction, turn=dir==='turnLeft'?1:dir==='turnRight'?-1:0;
    let [x,z]=vectors[dir];
    if(action==='reverse'){x=Math.cos(t*1.6)>=0?1:-1;z=0;}
    const speeds=this.airborne&&water?water:p;
    const base=x&&z?speeds.diagonal:x?speeds.side:z>0?speeds.forward:speeds.backward;
    const rate=this.airborne?(action==='slow'||land?.34:1):run?p.run/Math.max(p.side,p.forward):1;
    const speed=move?base*rate/Math.max(1,Math.hypot(x,z)):0;
    // Velocity crosses zero on reversal. Keep the paddle phase continuous.
    const blend=1-Math.exp(-dt*(this.airborne?6:18));
    const nextX=x*speed, nextZ=z*speed;
    this.bank+=((nextX-this.vx)-this.bank)*(1-Math.exp(-dt*7));
    this.vx+=(nextX-this.vx)*blend;
    this.vz+=(nextZ-this.vz)*blend;
    // The arms trail the change of water velocity. Limit the crossing speed
    // even when the direction button jumps from full left to full right.
    if(water)this.lateral+=clamp(this.vx/water.side-this.lateral,-dt*2.35,dt*2.35);
    this.omega+=((move&&action!=='reverse'?turn*p.turn:0)-this.omega)*blend;
    if(this.speed<.001&&!speed)this.vx=this.vz=0;
    if(Math.abs(this.omega)<.001&&(!turn||!move))this.omega=0;
    this.yaw+=dt*this.omega;
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw);
    this.x+=dt*(this.vx*c+this.vz*s);
    this.z+=dt*(this.vz*c-this.vx*s);
    if(water&&this.airborne)this.phase+=dt*2*Math.PI*(.84+(water.hz-.84)*clamp(this.speed/water.side,0,1));
  }
}
