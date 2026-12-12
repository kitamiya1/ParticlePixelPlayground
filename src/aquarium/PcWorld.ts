// PC内だけの進行。本編の個体、能力フラグ、フィールド編集データは受け取らない。
import type { Morph } from './StudyCrabs';
import { morphs } from './StudyCrabs';
import { clamp } from '../core/math';

export const PC_CRABS = ['clay','ivy','flat','titan','firefly','thorn','wing','micro'] as const;
export type Kind = typeof PC_CRABS[number];
export const ROOMS = ['光の泉','無重力の海','遺跡の庭'] as const;
export const LIMIT = 9;
export const MAX_ABSENCE = 6*3600;
export const GROW_SECONDS = 180;
export interface VirtualCrab {
  id:string;
  kind:Kind;
  organ:Kind;
  parents:string[];
  growth:number;
  meal:number;
  variant:boolean;
}
export interface VirtualTank {
  light:boolean;
  gravity:number;
  rocks:number;
  plants:number;
  bulbs:number;
  residents:VirtualCrab[];
}
export interface PcWorld {
  format:'ppp-virtual-aquarium';
  version:1;
  mode:'care'|'creative';
  time:number;
  next:number;
  coins:number;
  room:number;
  selected:string;
  found:number[];
  harmony?:boolean;
  tanks:VirtualTank[];
}
export type Mode = PcWorld['mode'];
export const pcKey = (mode:Mode) => 'ppp.virtual-aquarium.v1.'+mode;
export const idOfKind = (id:Kind)=>'pc:'+id;
export function virtualMorph(crab:VirtualCrab):Morph {
  const shell=morphs[crab.kind],part=morphs[crab.organ];
  return {...shell,organ:part.organ,claw:part.claw,leg:part.leg,
    shell:crab.variant?0xeab860:shell.shell,
    dimensions:{...part.dimensions}};
}
function makeCrab(id:number,kind:Kind,organ=kind,parents:string[]=[]):VirtualCrab {
  return {id:'pc:c'+id,kind,organ,parents,growth:parents.length?0:1,meal:0,variant:false};
}
export function createPc(mode:Mode,now:number):PcWorld {
  const tanks=ROOMS.map((_,i):VirtualTank=>({light:true,gravity:[1,0,.45][i],rocks:3+i,plants:1,bulbs:0,residents:[]}));
  tanks[0].residents.push(makeCrab(1,'firefly'),makeCrab(2,'ivy'));
  return {format:'ppp-virtual-aquarium',version:1,mode,time:now,next:3,coins:24,room:0,selected:'pc:c1',found:[0,0,0],tanks};
}
const int=(v:number,max:number)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const unit=(v:number)=>Number.isFinite(v)&&v>=0&&v<=1;
export function readPc(raw:string,mode:Mode):PcWorld|null {
  try {
    const s=JSON.parse(raw) as PcWorld;
    if(s.format!=='ppp-virtual-aquarium'||s.version!==1||s.mode!==mode||!int(s.time,Number.MAX_SAFE_INTEGER)||
      !int(s.next,1e9)||!int(s.coins,1e9)||!int(s.room,ROOMS.length-1)||!Array.isArray(s.tanks)||s.tanks.length!==ROOMS.length||
      !Array.isArray(s.found)||s.found.length!==ROOMS.length||!s.found.every(v=>int(v,12)))return null;
    if(s.harmony!==undefined && (typeof s.harmony!=='boolean'||(s.harmony && s.mode==='care' && s.found[2]<3)))return null;
    const ids=new Set<string>();
    const validId=(id:string)=>typeof id==='string' && /^pc:c[1-9][0-9]*$/.test(id) && Number(id.slice(4))<s.next;
    for(const t of s.tanks){
      if(typeof t.light!=='boolean'||!unit(t.gravity)||!int(t.rocks,6)||!unit(t.plants)||!int(t.bulbs,8)||
        !Array.isArray(t.residents)||t.residents.length>LIMIT)return null;
      for(const c of t.residents){
        if(!validId(c.id)||ids.has(c.id)||!PC_CRABS.includes(c.kind)||!PC_CRABS.includes(c.organ)||!unit(c.growth)||!unit(c.meal)||
          typeof c.variant!=='boolean'||!Array.isArray(c.parents)||![0,2].includes(c.parents.length)||
          new Set(c.parents).size!==c.parents.length||!c.parents.every(id=>validId(id)&&Number(id.slice(4))<Number(c.id.slice(4))))return null;
        ids.add(c.id);
      }
    }
    return s.tanks[s.room].residents.some(c=>c.id===s.selected)?s:null;
  }catch{return null;}
}
export const activePc = (s:PcWorld)=>s.tanks[s.room].residents.find(c=>c.id===s.selected)!;

// 逆行時は時刻を巻き戻さず、長期離席の残り時間は次回へ持ち越さない。増殖・死亡・売却なし。
export function advancePc(s:PcWorld,now:number) {
  if(!Number.isSafeInteger(now)||now<=s.time)return 0;
  const elapsed=Math.min(MAX_ABSENCE,(now-s.time)/1000);
  s.time=now;
  for(const t of s.tanks){
    if(t.light) t.plants=Math.min(1,t.plants+elapsed/120);
    for(const c of t.residents){
      const delta=Math.min(c.meal,1-c.growth,elapsed/GROW_SECONDS);
      c.growth=Math.min(1,c.growth+delta);
      c.meal=Math.max(0,c.meal-delta);
    }
  }
  return elapsed;
}
export function movePc(s:PcWorld,to:number) {
  const from=s.tanks[s.room],target=s.tanks[to];
  if(!target||target===from||target.residents.length>=LIMIT)return false;
  const crab=activePc(s);
  from.residents.splice(from.residents.indexOf(crab),1);
  target.residents.push(crab);
  s.room=to;
  return true;
}
export type Action = 'feed'|'harvest'|'breed'|'buy'|'sell';
export function carePc(s:PcWorld,action:Action,kind:Kind,organ:Kind,partnerId:string,random=Math.random) {
  const tank=s.tanks[s.room],c=activePc(s),free=s.mode==='creative';
  if(action==='harvest'){
    if(tank.plants<1)return '水草が育つまで、照明をつけて待とう。';
    if(tank.bulbs>=8)return '餌入れがいっぱいです。';
    tank.bulbs=Math.min(8,tank.bulbs+3);
    tank.plants=.17;
    return '水草を刈り取り、餌を補充しました。';
  }
  if(action==='feed'){
    if(c.growth>=1)return '成体です。別の個体と繁殖できます。';
    if(c.meal>.5)return '前の餌がまだ残っています。';
    if(!free && !tank.bulbs)return 'この槽の水草を収穫しよう。';
    if(!free)tank.bulbs--;
    c.meal=Math.min(1,c.meal+.55);
    return '食事中。少しずつ大きくなります。';
  }
  if(action==='sell'){
    if(free)return '自由制作では売買しません。';
    if(tank.residents.length===1)return 'この槽の最後の一匹は手元に残します。';
    if(c.growth<1)return '幼体は育ててから譲れます。';
    const value=c.parents.length ? (c.variant?32:16) : 6;
    s.coins+=value;
    tank.residents.splice(tank.residents.indexOf(c),1);
    s.selected=tank.residents[0].id;
    return '譲渡しました。＋'+value+' 枚';
  }
  if(tank.residents.length>=LIMIT)return 'この槽は満員です。別の槽へ移動できます。';
  if(action==='buy'){
    if(!PC_CRABS.includes(kind)||!PC_CRABS.includes(organ))return '選び直してください。';
    if(!free && s.coins<12)return '光の粒を集めてコインを増やそう。';
    if(!free)s.coins-=12;
    const next=makeCrab(s.next++,kind,free?organ:kind);
    tank.residents.push(next);
    s.selected=next.id;
    return free?'甲と器官を合わせて新しい一匹が生まれました。':'新しい仲間を迎えました。';
  }
  const partner=tank.residents.find(a=>a.id===partnerId && a!==c);
  if(!partner || c.growth<1 || partner.growth<1)return '同じ槽の成体を二匹選ぼう。';
  if(!free && tank.bulbs<1)return '最初の一口分の餌を用意しよう。';
  if(!free)tank.bulbs--;
  const baby=makeCrab(s.next++,random()<.5?c.kind:partner.kind,random()<.5?partner.organ:c.organ,[c.id,partner.id]);
  baby.meal=.5;
  baby.variant=random()<(c.variant || partner.variant ? .23 : .05);
  tank.residents.push(baby);
  s.selected=baby.id;
  return baby.variant?'金色の変異を持つ子が生まれました。':'新しい子が生まれました。両親の記録を残しました。';
}

// 水槽内の光はスロットごとに取り切り。接触判定の位置は描画と共有する。
export function beacon(index:number) {
  return {x:Math.sin(1.9*index+1)*2.85,z:Math.cos(index*2.7+.5)*1.23};
}
export function discoverPc(s:PcWorld,x:number,z:number) {
  const bit=s.found[s.room];
  if(bit>=12)return false;
  const p=beacon(bit);
  if(Math.hypot(x-p.x,z-p.z)>.42)return false;
  s.found[s.room]++;
  if(s.mode==='care')s.coins+=2;
  return true;
}

/** 本編が読むのは飼育モードで得た写真枠だけ。自由制作・破損・未保存を除外する。 */
export function photoFrames(raw:string|null) {
  const s=raw&&readPc(raw,'care');
  return s && s.found.some(n=>n>=3) ? (s.harmony ? 2 : 1) : 0;
}

/** 環灯の主が一周ごとに放つ輪を、三つの灯で受ける。外すと次の輪を待てる。 */
export class Lantern {
  round=0;
  phase=0;
  active=false;
  get radius(){return this.phase*1.18;}
  get target(){return [{x:2.12,z:.5},{x:-1.69,z:-1},{x:-1.12,z:1.12}][Math.min(2,this.round)];}
  restart(on:boolean){
    this.active=on;
    this.round=this.phase=0;
  }
  step(dt:number,x:number,z:number) {
    if(!this.active)return false;
    this.phase=(this.phase+Math.min(.08,Math.max(dt,0)))%3.65;
    const p=this.target;
    if(Math.abs(Math.hypot(p.x,p.z)-this.radius)>.25 || Math.hypot(x-p.x,z-p.z)>.54)return false;
    this.phase=0;
    this.round++;
    if(this.round===3)this.active=false;
    return true;
  }
}

// 操作は水槽内の水平面。重力を切ると慣性で漂う。
export class Drift {
  x=0;z=0;vx=0;vz=0;yaw=0;
  step(dt:number,x:number,z:number,gravity:number) {
    const power=1/Math.max(1,Math.hypot(x,z)),drag=Math.exp(-(1.9+gravity*6)*dt);
    this.vx=this.vx*drag+x*power*2.2*(1-drag);
    this.vz=this.vz*drag+z*power*2.2*(1-drag);
    if(Math.hypot(this.vx,this.vz)>.02)this.yaw=Math.atan2(this.vx,this.vz);
    this.x=clamp(this.x+this.vx*dt,-3.3,3.3);
    this.z=clamp(this.z+this.vz*dt,-1.58,1.58);
  }
}
