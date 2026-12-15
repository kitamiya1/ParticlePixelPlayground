import { AquaLife, type Shrimp } from './AquaLife';
import type { TankPlacement } from './AquaTankPlacement';
import type { Habitat } from './AquaPopulation';
import { growthRate, kitDef } from './KitPlantDefs';
import { clamp } from '../core/math';

export type Cutting = { kind:number; water:Habitat|'land'; kit?:string };
export type Patch = Cutting & { x:number; z:number; size:number; source?:string; y?:number; cut?:number; yaw?:number };
// 運搬中は元の場所で収穫・成長させない。途中の保存は最後に根付いた場所から再開する。
export const carriedPlants=new WeakSet<Patch>();
export const dormantPlants=new WeakSet<Patch>();
export const bedCount=(g:Garden)=>g.patches.filter(p=>!p.source).length;
export function cutting(c:Cutting):Cutting {
  return {kind:c.kind,water:c.water,...(c.kit?{kit:c.kit}:{})};
}
export interface Garden {
  patches:Patch[];
  retired?:string[]; // 消費したエディター株の配置 ID
  light:boolean;
  temperature:number;
  flow:number;
  snailPhase:number;
  brood:number;
  young:number[];
  born:number;
  eaten:number;
}
export interface WorldLife {
  moves?:import('./HabitatFerry').Move[];
  // 世界・所有者 ID は lineage.heritage.world / owner を参照する。
  // 参加側の個体を家系の c1 等と混ぜない。枠の発行・照合はホスト側で行う。
  visitors:{owner:string; individual:string; tank:string; world?:string; last?:{x:number;y:number;z:number;heading:number}}[];
  bag:Cutting[];
  layout:'standard'|'habitats';
}
const finite=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number' && Number.isFinite(v) && v>=lo && v<=hi;
export function isCutting(c:Cutting) {
  return !!c && Number.isInteger(c.kind) && finite(c.kind,1,4) && ['land','fresh','brackish','marine'].includes(c.water) &&
    (c.kit===undefined || (c.kind===1 && c.water==='fresh' && !!kitDef(c.kit)));
}
export function readGarden(value:unknown, min:number[], max:number[]):Garden|undefined {
  const g=value as Garden;
  if(!g || !Array.isArray(g.patches) || !finite(g.temperature,6,32) || !finite(g.flow,0,2) || typeof g.light!=='boolean') return;
  const source=(s:unknown):s is string=>typeof s==='string' && s.length<128 && s.startsWith('plant:kit-');
  const used=new Set<string>();
  const patches:Patch[]=[];
  let beds=0;
  for(const p of g.patches) {
    if(!isCutting(p)||!finite(p.size,.1,1)||!finite(p.x,min[0],max[0])||!finite(p.z,min[2],max[2]))continue;
    const a:Patch={...cutting(p),size:p.size,x:p.x,z:p.z};
    if(p.kit){
      if(source(p.source) && p.source.startsWith('plant:kit-'+p.kit+'~')){
        if(used.has(p.source))continue;
        used.add(p.source);
        a.source=p.source;
      }
      if(finite(p.y,min[1],max[1]))a.y=p.y;
      if(finite(p.yaw,-Math.PI,Math.PI))a.yaw=p.yaw;
      if(finite(p.cut,0,1))a.cut=p.cut;
    }
    if(!a.source && ++beds>12)continue;
    patches.push(a);
  }
  const count=(n:number)=>finite(n,0,1e9)?Math.floor(n):0;
  return {temperature:g.temperature,flow:g.flow,light:g.light,born:count(g.born),eaten:count(g.eaten),
    snailPhase:finite(g.snailPhase,0,7)?g.snailPhase:0,
    brood:finite(g.brood,0,1)?g.brood:0, young:[0,1,2].map(i=>finite(g.young?.[i],0,1)?g.young[i]:0),
    patches,...(Array.isArray(g.retired)?{retired:g.retired.filter(source)}:{})};
}
export function garden(p?:TankPlacement):Garden {
  const patches:Patch[]=[];
  if(p?.crop && suits(p.crop,p.land?'land':p.habitat)) {
    for (const [i,[x,z]] of [[-.48,.48],[-.61,.3],[.49,-.53],[.28,-.45]].entries()) {
      patches.push({kind:p.crop,water:p.land?'land':p.habitat,x:x*p.bounds.maxX,z:z*p.bounds.maxZ,size:[.85,.5,.76,.34][i]});
    }
  }
  return {patches,light:p?.lampOn??true,temperature:p?.temperature??21,flow:p?.circulation??.5,snailPhase:0,brood:0,young:[0,0,0],born:0,eaten:0};
}
export function suits(kind:number,water:Cutting['water']) {
  return kind===1 ? water==='fresh' : kind===2 ? water!=='marine' : kind===3 ? water==='marine' || water==='brackish' : water==='land';
}
export function age(g:Garden,s:Shrimp) {
  return s.slot===undefined || s.slot<3 || s.slot>=100 ? 1 : g.young[s.slot-3]??0;
}

// 世話は仲間の現在の指示だけ。保存しない。別槽に出かけても同じ時計で進む。
export type Keeper={x:number;z:number;grow:number;guard:number};
const keepers=new WeakMap<Garden,Set<Keeper>>();
export function tend(g:Garden,k:Keeper) {
  const group=keepers.get(g)??new Set<Keeper>();
  keepers.set(g,group);
  group.add(k);
  return ()=>group.delete(k);
}
function help(g:Garden,p:{x:number;z:number},task:'grow'|'guard') {
  let best=0;
  const nearby=keepers.get(g);
  if(nearby)for(const k of nearby)if(Math.hypot(k.x-p.x,k.z-p.z)<2)best=Math.max(best,k[task]);
  return best;
}

// 水槽の SimClock がまとめた経過時間を使う。草食・繁殖は既存個体を減らさず、稚エビの空き枠だけを使う。
export function advance(g:Garden, elapsed:number, life?:AquaLife) {
  const heat=clamp(1-Math.abs(g.temperature-22)*.065,.24,1);
  const light=g.light?1:.16, flow=clamp(1-Math.abs(g.flow-.4)*.42,.32,1);
  g.snailPhase=(g.snailPhase+elapsed*heat*(g.light?.009:.021))%(2*Math.PI);
  let cover=0;
  for (const p of g.patches) {
    if(carriedPlants.has(p)||dormantPlants.has(p))continue;
    const near=life?.shrimp.filter(s=>!s.eat && (life.shrimpAge?.(s)??1)>0 && Math.hypot(s.x-p.x,s.z-p.z)<1.15).length??0;
    const gain=elapsed*(p.kind===3?.012:.009)*heat*(p.kit?growthRate(p.kit,g.light,g.flow):light)*flow*(1+help(g,p,'grow'));
    p.size=clamp(p.size+gain-elapsed*.0012*near,.18,1);
    if(p.cut!==undefined){
      p.cut+=gain;
      if(p.cut>=1)delete p.cut;
    }
    cover+=Math.min(p.size,p.cut??1);
  }
  if (!life || !life.shrimpOn || !life.shrimpAge || !life.population.preySlots.shrimp.includes(3)) return;
  const breeding=cover>.6 && life.shrimp.filter(s=>!s.eat && age(g,s)===1).length>=2;
  if(breeding)
    g.brood=Math.min(1,g.brood+elapsed*heat*flow*Math.min(1,cover/2)/55);
  for (let i=0;i<3;i++) {
    const s=life.shrimp.find(s=>s.slot===i+3);
    if(!s || s.eat) continue;
    if(!g.young[i]){
      if(!breeding || g.brood<1)continue;
      g.brood=0;
      g.born++;
      g.young[i]=.01;
      s.x=s.home[0]; s.z=s.home[1];
    } else g.young[i]=Math.min(1,g.young[i]+elapsed*heat/95);
    if(g.young[i]>.42 || help(g,s,'guard')>g.young[i] || g.patches.some(p=>!carriedPlants.has(p) && !dormantPlants.has(p) && Math.min(p.size,p.cut??1)>.45 && Math.hypot(p.x-s.x,p.z-s.z)<1.1)) continue;
    const hunter=life.fish.find(f=>life.fishActive(f) && !f.eat && !f.fed && Math.hypot(s.x-f.x,s.y-f.y,s.z-f.z)<life.fishLength(f)*.57);
    if(hunter) { g.young[i]=0; g.eaten++; hunter.fed=AquaLife.FED_T; }
  }
}
