import type { AquaLife, Fish, Shrimp } from './AquaLife';
import type { TankSpace } from './AquaTankSpace';
import type { AquariumWorld } from './AquariumWorld';
import type { V3 } from './AquaField';
import { HOME_TANK } from './AquaPopulation';

// 生まれた水槽と元の番号が個体の識別子。引っ越し先では既存の捕食・位置保存に専用番号を使う。
type Kind='fish'|'shrimp';
export type Move={kind:Kind; from:string; original:number; to:string; slot:number; x:number; y:number; z:number; heading:number; fed?:number};
export const immigrantSlots=[100,101,102,103];
export function readMoves(raw:unknown,ids:ReadonlySet<string>):Move[] {
  const out:Move[]=[];
  if(Array.isArray(raw))for(const m of raw.slice(0,64)){
    if(!m || !['fish','shrimp'].includes(m.kind) || !ids.has(m.from) || !ids.has(m.to) || m.from===m.to ||
      !Number.isInteger(m.original) || m.original<0 || m.original>=100 || !immigrantSlots.includes(m.slot) ||
      ![m.x,m.y,m.z,m.heading].every(v=>Number.isFinite(v)&&Math.abs(v)<1e5) ||
      out.some(a=>a.kind===m.kind && ((a.from===m.from && a.original===m.original) || (a.to===m.to && a.slot===m.slot))))continue;
    const {kind,from,original,to,slot,x,y,z,heading}=m;
    out.push({kind,from,original,to,slot,x,y,z,heading,fed:Number.isFinite(m.fed)?Math.max(0,Math.min(900,m.fed)):0});
  }
  return out;
}
export type Passenger={kind:'fish'; animal:Fish}|{kind:'shrimp'; animal:Shrimp};
export const animalName=(p:Passenger)=>p.kind==='fish'?'メダカ':'親エビ';

export class HabitatFerry {
  constructor(private home:AquaLife,private world:AquariumWorld,private tanks:TankSpace) {}
  private life(id:string){return id===HOME_TANK?this.home:this.tanks.instances.get(id)?.life;}
  private eligible(id:string,p:Passenger) {
    const l=this.life(id),a=p.animal;
    if(!l || a.slot===undefined || a.debug || a.eat || l.caught.has(a) || this.tanks.instances.get(id)?.previewFish)return false;
    if(p.kind==='fish')return l.fish.includes(p.animal) && !p.animal.species && l.fishSpecies==='medaka' && l.fishActive(p.animal);
    return l.shrimp.includes(p.animal) && l.shrimpOn && (id===HOME_TANK || a.slot<3 || a.slot>=100);
  }
  nearby(id:string,point:V3,reach:number) {
    const l=this.life(id);
    if(!l)return [];
    const dist=({animal:a}:Passenger)=>Math.hypot(a.x-point[0],a.y-point[1],a.z-point[2]);
    const list:Passenger[]=[];
    for(const animal of l.fish)list.push({kind:'fish',animal});
    for(const animal of l.shrimp)list.push({kind:'shrimp',animal});
    return list.filter(p=>dist(p)<=reach && this.eligible(id,p)).sort((a,b)=>dist(a)-dist(b));
  }
  // 移送は同じ個体を一度だけ移す。条件をすべて確かめるまで元の群れを変更しない。
  transfer(moves:Move[],p:Passenger,from:string,to:string,at:V3,restore?:Move) {
    const src=this.life(from),dst=this.life(to),t=this.tanks.instances.get(to);
    if(!src || !dst || from===to || !this.eligible(from,p))return '運ぶ個体をもう一度選んでください';
    const fish=p.kind==='fish';
    if(t?.placement.land || t?.previewFish || (fish? !dst.fishOn || dst.fishSpecies!=='medaka' : !dst.shrimpOn))
      return fish?'メダカが泳げる淡水の水槽を選んでください':'エビが暮らせる淡水か汽水を選んでください';
    if(!restore && t && (t.garden.temperature<14 || t.garden.temperature>28))return '移送先を14〜28℃に整えてください';
    const a=p.animal,old=moves.find(m=>m.kind===p.kind && m.to===from && m.slot===a.slot);
    const original=old?.original??a.slot!,origin=old?.from??from;
    const slot=restore?.slot??(origin===to?original:immigrantSlots.find(i=>!dst[p.kind].some(b=>b.slot===i)));
    if(slot===undefined || dst[p.kind].some(b=>b.slot===slot) || (!old && moves.length>=64))return 'この群れの引っ越し枠がいっぱいです';
    const w=t?.world??this.world,water=w.bounds.waterY;
    let position:V3|undefined;
    for(let i=0;i<48;i++){
      const d=i===0?0:.32*Math.sqrt(i);
      const x=at[0]+d*Math.sin(i*2.4),z=at[2]+d*Math.cos(i*2.4);
      if(!w.insideTank(x,z,.5))continue;
      const floor=w.contactSurfaceBelow(x,water-.05,z);
      const y=fish?Math.max(floor+.32,Math.min(at[1]+(restore?0:.55),water-.35)):floor+.02;
      if(!Number.isFinite(y) || y>water-(fish?.29:.15) || y<w.bounds.floorY || w.contactSolid(x,y+(fish?0:.1),z)<(fish?.24:.05))continue;
      position=[x,y,z];break;
    }
    if(!position)return '放せる水深と空間がありません';
    const [x,y,z]=position;
    if(p.kind==='fish'){
      const f=p.animal;
      src.fish.splice(src.fish.indexOf(f),1);
      Object.assign(f,{school:0,meal:undefined,tgt:undefined,act:undefined,fed:restore?.fed??f.fed});
      dst.fish.push(f);
    } else {
      const s=p.animal;
      src.shrimp.splice(src.shrimp.indexOf(s),1);
      Object.assign(s,{home:[x,z],tx:x,tz:z,state:'idle',timer:.6,rb:undefined,airborne:false});
      dst.shrimp.push(s);
    }
    Object.assign(a,{slot,x,y,z,heading:restore?.heading??a.heading,vx:0,vy:0,vz:0,recovery:undefined,land:undefined,clk:undefined});
    if(old)moves.splice(moves.indexOf(old),1);
    if(origin!==to)moves.push({kind:p.kind,from:origin,original,to,slot,x,y,z,heading:a.heading});
    return '';
  }
  restore(saved:Move[]) {
    const moves:Move[]=[];
    for(const m of saved){
      const l=this.life(m.from);
      if(!l)continue;
      const at:V3=[m.x,m.y,m.z];
      if(m.kind==='fish'){
        const animal=l.fish.find(a=>a.slot===m.original);
        if(animal)this.transfer(moves,{kind:'fish',animal},m.from,m.to,at,m);
      } else {
        const animal=l.shrimp.find(a=>a.slot===m.original);
        if(animal)this.transfer(moves,{kind:'shrimp',animal},m.from,m.to,at,m);
      }
    }
    return moves;
  }
  snapshot(moves:Move[]) {
    for(const m of moves) {
      const a=this.life(m.to)?.[m.kind].find(a=>a.slot===m.slot);
      if(a)Object.assign(m,{x:a.x,y:a.y,z:a.z,heading:a.heading,fed:'pitch' in a?a.fed:undefined});
    }
  }
}
