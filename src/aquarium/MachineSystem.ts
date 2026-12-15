import { clamp } from '../core/math';
import { Prop, qmul, qrot, qconj, type PropSystem, type Q4, type V3, PROP_TUNE } from './AquaGrab';
import { kind } from './MachineParts';
import { MachineBody, delta, distance, sum } from './MachineBody';
import { FlexBody, MATERIALS } from './AquaFlex';
import type { FlexSystem } from './AquaFlexSystem';
import type { Equip } from './AquaEquip';
import { socket } from './AquaPlugs';

export interface MachineSave {
  links:[string,string][];
  controls:[string,number][];
  lines:[string,string,number][];
}
export function readMachines(v:unknown):MachineSave|undefined {
  if(!v||typeof v!=='object')return;
  const {links,controls,lines}=v as MachineSave;
  const valid=(s:unknown)=>typeof s==='string'&&/^[a-z]+:[\w-]+(~\d+)?$/.test(s);
  if(![links,controls,lines].every(a=>Array.isArray(a)&&a.length<=600))return;
  return {
    links:links.filter(t=>Array.isArray(t)&&valid(t[0])&&valid(t[1])),
    controls:controls.filter(t=>Array.isArray(t)&&valid(t[0])&&[-1,0,1].includes(t[1])),
    lines:lines.filter(t=>Array.isArray(t)&&valid(t[0])&&valid(t[1])&&Number.isFinite(t[2])&&t[2]>=.36&&t[2]<=4),
  };
}

export interface Operator { id:string; at:V3; hands:readonly (Prop|null)[]; radius:number }
export interface MachineCommand {
  actor:string; revision:number; action:'join'|'detach'|'power'|'hook'|'unhook';
  item:string; target?:string; slot?:number;
}
export interface Choice { command:MachineCommand; label:string; at:V3; score:number }
type Line={load:Prop;rope:FlexBody;length:number};
const type=(p:Prop)=>kind(p.id);
const label=(p:Prop)=>p.name.split('（複製')[0];
const corner:Q4=[0,0,Math.SQRT1_2,Math.SQRT1_2];
const identity:Q4=[0,0,0,1];

// 接続だけが木。駆動・電源は同じフレームに固定した物で共有し、ひもは別の剛体同士を結ぶ。
export class MachineSystem {
  readonly links=new Map<Prop,Prop>();
  readonly groups=new Map<Prop,MachineBody>();
  readonly controls=new Map<Prop,number>();
  readonly lines=new Map<Prop,Line>();
  readonly items:Prop[];
  revision=0;
  constructor(private props:PropSystem,private flex:FlexSystem,private equip:Equip){
    this.items=[...props.fieldBodies.values()].filter(p=>!p.field!.tearable&&!p.fixed&&
      (type(p)!=='material'||p.id.startsWith('prop:trial-')||p.baseMass<=2));
  }
  snapshot():MachineSave{
    return {links:[...this.links].map(([p,q])=>[p.id,q.id]),controls:[...this.controls].map(([p,v])=>[p.id,v]),
      lines:[...this.lines].map(([p,l])=>[p.id,l.load.id,l.length])};
  }
  root(p:Prop){
    while(this.links.has(p))p=this.links.get(p)!;
    return p;
  }
  group(p:Prop){return this.groups.get(this.root(p))}
  restore(data:MachineSave){
    const get=(id:string)=>this.items.find(p=>p.id===id);
    for(const l of this.lines.values())this.flex.remove(l.rope);
    this.lines.clear();this.links.clear();this.controls.clear();
    for(const [id,parent] of data.links){
      const p=get(id),q=get(parent);
      if(p&&q&&!this.links.has(p)&&this.root(q)!==p&&distance(p.p,q.p)<p.rb+q.rb+.45)this.links.set(p,q);
    }
    for(const [id,v] of data.controls){
      const p=get(id);
      if(p&&type(p)==='switch')this.controls.set(p,v);
    }
    this.rebuild();
    for(const [id,load,n] of data.lines){
      const p=get(id),q=get(load);
      if(p&&q&&this.canHook(p,q))this.hook(p,q,n);
    }
  }
  private rebuild(){
    this.revision++;
    for(const [p] of this.props.assembly)p.wake();
    this.props.assembly.clear();
    this.props.compounds.clear();
    this.groups.clear();
    const trees=new Map<Prop,Prop[]>();
    for(const p of this.links.keys()){
      const root=this.root(p);
      if(!trees.has(root))trees.set(root,[root]);
      trees.get(root)!.push(p);
    }
    for(const [root,list] of trees)this.groups.set(root,new MachineBody(this.props,root,list,this.links));
  }

  power(g:MachineBody){
    const wire=g.parts.find(p=>type(p)==='wire');
    const control=g.parts.find(p=>type(p)==='switch');
    const external=wire && this.equip.switches.rockers.some(r=>r.on&&r.device==='none'&&distance(wire.p,socket(r.i))<.46);
    const missing=!g.motors?'モーター':!wire?'配線':!external&&!g.parts.some(p=>type(p)==='cell')?'電池':!control?'スイッチ':'';
    const setting=control?this.controls.get(control)??0:0;
    return {control,missing,setting,direction:missing?0:setting,external};
  }

  private canHook(p:Prop,q:Prop){
    return type(p)==='pulley'&&!this.lines.has(p)&&this.root(p)!==this.root(q)&&distance(p.p,q.p)<=4 &&
      ![...this.lines.values()].some(l=>this.root(l.load)===this.root(q));
  }
  private hook(p:Prop,q:Prop,n=clamp(distance(p.p,q.p),.36,4)){
    const start=()=>sum(p.p,[0,-.14,0]), end=()=>sum(q.p,[0,q.semi[1],0]);
    const rope=this.flex.add(new FlexBody('hoist:'+p.id,'滑車のひも',{...MATERIALS.rope,thickness:.043,mass:.036},
      {path:[start(),end()],fixed:[0,1],tail:n,spacing:.22}));
    rope.pins[0].update=v=>v.splice(0,3,...start());
    rope.pins[1].update=v=>v.splice(0,3,...end());
    this.lines.set(p,{load:q,rope,length:n});
    this.revision++;
  }
  private wind(p:Prop,l:Line,dt:number){
    const g=this.group(p),a=g?.body??p,b=this.group(l.load)?.body??l.load;
    const dir=g?.direction??0,ratio=g?.reduction??1;
    const capacity=18*ratio*Math.max(1,g?.motors??0);
    const slack=dir>0 && b.mass*PROP_TUNE.gAir>capacity;
    const next=clamp(l.length-(slack?0:dir)*dt*.87/ratio,.36,4);
    if(next!==l.length){
      l.length=next;
      const {arc,edges}=l.rope;
      for(let i=1;i<arc.length;i++)arc[i]=i*next/(arc.length-1);
      for(const e of edges)e.rest=e.restChord=arc[e.b]-arc[e.a];
      l.rope.wake();
    }
    const u=delta(p.p,l.load.p);
    u[1]-=.14+l.load.semi[1];
    const d=Math.hypot(...u);
    if(d<=next)return;
    const dv=delta(a.v,b.v);
    const rate=(dv[0]*u[0]+dv[1]*u[1]+dv[2]*u[2])/d;
    const impulse=clamp((d-next)*220+rate*12,0,capacity)*dt/d;
    for(let i=0;i<3;i++){
      b.v[i]+=u[i]*impulse/b.mass;
      a.v[i]-=u[i]*impulse/a.mass;
    }
    b.wake();a.wake();
  }

  // 鋏が触れている部品から見て、自由な面と機能付きの差し込み口を同時に提示する。
  private slots(p:Prop,t:Prop){
    const [x,y,z]=t.semi,[w,h,d]=p.semi,k=type(p),m=type(t);
    const list:{offset:V3;rotation:Q4;name:string;priority:number}[]=[];
    const add=(name:string,offset:V3,priority=0,rotation=identity)=>list.push({name,offset,rotation,priority});
    if(k==='wheel'&&m==='axle')for(const s of [-1,1])add('軸端',[s*(x-w),0,0],-4);
    if(k==='axle'&&(m==='deck'||m==='material'))for(const s of [-1,1])add('軸受け',[0,m==='deck' ? .04 : -y,s*z*.68],-3);
    if(k==='pontoon')for(const s of [-1,1])add('船底',[s*(x-w),-y-h,0],-2);
    if(m==='deck'&&w<x&&d<z){
      const a=x-w-.06,b=z-d-.075;
      for(const v of [0,-b,b])for(const u of [0,-a,a])add('天板',[u,y+h,v],-1.2);
    }else add('上',[0,y+h,0]);
    if(k==='beam')add('横木',[0,y+w,0],-.2,corner);
    add('下',[0,-y-h,0]);
    for(const s of [-1,1]){
      add(s<0?'左':'右',[s*(x+w),0,0]);
      add(s<0?'前':'後ろ',[0,0,s*(z+d)]);
    }
    add('縦に回す',[0,y+w,0],.3,corner);
    // その場の角度も残せる。二本の鋏で任意の姿勢に合わせてから固定。
    return list;
  }
  private pose(p:Prop,t:Prop,i:number){
    const s=this.slots(p,t)[i];
    return {pos:this.props.toWorld(t,s.offset),q:qmul(t.q,s.rotation)};
  }
  choices(actor:Operator){
    const list:Choice[]=[];
    const add=(p:Prop,action:MachineCommand['action'],text:string,score:number,t?:Prop,slot?:number,at=p.p)=>{
      list.push({command:{actor:actor.id,revision:this.revision,action,item:p.id,target:t?.id,slot},label:text,at,score});
    };
    const held=actor.hands.filter((p):p is Prop=>!!p&&this.items.includes(p));
    const near=(p:Prop)=>this.props.surfaceDist(p,...actor.at);
    for(const g of this.groups.values()){
      const {control,setting}=this.power(g);
      if(!control||!g.parts.some(p=>held.includes(p)||near(p)<actor.radius+.34))continue;
      const name=g.parts.some(p=>this.lines.has(p))?['巻く','下ろす','停止']:['正転','逆転','停止'];
      add(control,'power',name[setting===0?0:setting>0?1:2],held.length?3:near(control));
    }
    for(const p of new Set(held)){
      const k=type(p), parent=this.links.get(p);
      if(parent)add(p,'detach',label(p)+'を外す',-6);
      for(const [pulley,l] of this.lines)if((p===pulley||p===l.load)&&!l.rope.held)add(pulley,'unhook','ひもを外す',-7);
      if(parent)continue;
      const family=this.group(p)?.parts??[p];
      for(const t of this.items){
        if(this.root(t)===p)continue;
        if(this.group(t)&&this.canHook(t,p)&&Math.hypot(t.p[0]-p.p[0],t.p[2]-p.p[2])<1.2)add(p,'hook','ひもを掛ける',-5,t,undefined,t.p);
        if(distance(p.p,t.p)>p.rb+t.rb+1.1)continue;
        if(k==='material'&&type(t)==='material'&&!this.group(t))continue;
        const bonus=held.includes(t)?-3:0;
        const slots=this.slots(p,t);
        for(let i=0;i<=slots.length;i++){
          const free=i===slots.length, s=slots[i];
          if(free && this.props.surfaceDist(t,...p.p)>Math.min(...p.semi)+.13)continue;
          const pos=free?p.p:this.props.toWorld(t,s.offset);
          const dist=distance(p.p,pos);
          if(dist>1.24 || distance(actor.at,pos)>actor.radius+1.42)continue;
          if(!free && (this.group(t)?.parts??[t]).some(q=>q!==t&&this.props.surfaceDist(q,...pos)<Math.min(...p.semi)*.76))continue;
          if(family.length>1&&!free&&dist>.85)continue;
          add(p,'join',free?'今の位置で固定':label(t)+'・'+s.name,bonus+dist+(free ? .24 : s.priority),t,free?-1:i,pos);
        }
      }
    }
    return list.sort((a,b)=>a.score-b.score);
  }

  // コマンドに座標や「成功」を持たせない。適用側の実際の把持・距離・接続版から再判定。
  apply(actor:Operator,c:MachineCommand){
    if(actor.id!==c.actor||this.revision!==c.revision||!this.choices(actor).some(({command:d})=>
      d.action===c.action&&d.item===c.item&&d.target===c.target&&d.slot===c.slot))return false;
    const p=this.items.find(q=>q.id===c.item)!,t=this.items.find(q=>q.id===c.target)!;
    if(c.action==='power'){
      const v=this.controls.get(p)??0;
      this.controls.set(p,v===0?1:v>0?-1:0);
      this.revision++;
    }else if(c.action==='hook')this.hook(t,p);
    else if(c.action==='unhook'){
      this.flex.remove(this.lines.get(p)!.rope);
      this.lines.delete(p);this.revision++;
    }else{
      if(c.action==='detach')this.links.delete(p);
      else{
        if([...this.lines].some(([a,b])=>[this.root(a),this.root(b.load)].includes(p)&&[this.root(a),this.root(b.load)].includes(this.root(t))))return false;
        if(c.slot!==-1){
          const {pos,q}=this.pose(p,t,c.slot!);
          const rel=qmul(q,qconj(p.q));
          const moves=(this.group(p)?.parts??[p]).map(part=>({part,at:sum(pos,qrot(rel,...delta(part.p,p.p))),q:qmul(rel,part.q)}));
          // 下に回り込む車輪などは、持てる重さのときだけ相手も浮かせて差し込む。
          const base=this.group(t)?.parts??[t];
          const points=moves.flatMap(({part,at,q})=>{
            const pts=part.samples,list:V3[]=[];
            for(let i=0;i<pts.length;i+=6)list.push(sum(at,qrot(q,pts[i],pts[i+1],pts[i+2])));
            return list;
          });
          const clear=(v:V3)=>this.flex.world.staticContactSolid(...v)>=-.012 && distance(v,actor.at)>actor.radius*.84;
          let lift=0;
          if(!points.every(clear)){
            if(!this.props.liftable(t))return false;
            for(const b of base)for(let i=0;i<b.samples.length;i+=9)
              points.push(this.props.toWorld(b,[b.samples[i],b.samples[i+1],b.samples[i+2]]));
            while(lift<.4 && !points.every(clear)){
              lift+=.025;
              for(const v of points)v[1]+=.025;
            }
            if(!points.every(clear))return false;
            for(const b of base)this.props.place(b,sum(b.p,[0,lift,0]),b.q);
          }
          for(const m of moves)this.props.place(m.part,sum(m.at,[0,lift,0]),m.q);
        }
        this.links.set(p,t);
      }
      this.rebuild();
    }
    return true;
  }

  step(dt:number,rider:Prop|null,mass:number,steer:number){
    if(dt<=0)return;
    for(const g of this.groups.values()){
      const onBoard=rider&&this.group(rider)===g;
      g.drive(dt,this.power(g).direction,onBoard?steer:0,onBoard?mass:0);
    }
    for(const [p,l] of this.lines)this.wind(p,l,dt);
    for(const m of this.items){
      if(type(m)!=='magnet')continue;
      for(const p of this.items){
        if(!['axle','bolt','motor','magnet'].includes(type(p))||this.root(m)===this.root(p))continue;
        const d=distance(m.p,p.p);
        if(d>.83||d<.02)continue;
        const a=this.group(m)?.body??m,b=this.group(p)?.body??p;
        const f=dt*4*(1-d/.83)**2/d;
        for(let j=0;j<3;j++){
          const impulse=(p.p[j]-m.p[j])*f;
          a.v[j]+=impulse/a.mass;b.v[j]-=impulse/b.mass;
        }
        a.wake();b.wake();
      }
    }
  }
}

