import { clamp, smoothstep } from '../core/math';
import type { CrabController } from './CrabController';
import type { CrabRig } from './CrabRig';
import type { AquariumWorld } from './AquariumWorld';
import type { Limbs } from './AquaLimbs';
import type { CrabPartId } from './AquaCrayfish';
import { clawLeverage, GRIP_FORCE, type HoldReq, type Prop, type PropSystem, type V3 } from './AquaGrab';
import type { FractureSystem } from './AquaFracture';
import { stir } from './AquaStir';

export const actions = {
  sawagani:'石返し', fiddler:'招き', swimmer:'遊泳', sponge:'背負う', shore:'踏ん張る',
  box:'防御', soldier:'採餌', mosaic:'鋏をしまう', giant:'大鋏で砕く',
};
export type CrabSpecies = keyof typeof actions;
export type AbilityContext = {
  props: PropSystem; graze: (amount:number)=>void; stopped:boolean;
  right: Prop|null; dig:boolean; jump:boolean; freeL:boolean; freeR:boolean;
};

// Per body. Inventory, food and fragments remain in their original systems.
// No specimen ID or transient pose needs to be written into a lineage.
export class CrabAbility {
  constructor(readonly id:CrabSpecies) {}
  get canBury() { return this.id==='soldier'||this.id==='swimmer'||this.id==='box'; }
  active=false;
  bury=false;
  depth=0;
  elapsed=0;
  concealment=0;
  signal=0;
  group=0;
  note='';
  cargo:Prop|null=null;
  private anchor:V3=[0,0,0];
  private hooks=0;
  private guard=0;
  private origin:V3=[0,0,0]; // x, heading, z
  private crushForce=0;
  private clock=0;
  private dug=false;
  private nextFlip=0;
  get flipping(){return this.dug || this.clock<this.nextFlip}
  private spent=new Map<string,number>();
  private message='';
  private until=0;
  private say(text:string) { this.message=text; this.until=this.clock+1.3; }

  toggle = () => { this.active=!this.active; this.bury=false; };
  sand = () => { if(this.canBury){ this.bury=!this.bury; this.active=false; } };

  // Direction is from the protected body to the attacker. Existing holds
  // still resolve through partAt, including when protection is switched on.
  deflect = (part:CrabPartId,x:number,z:number) => {
    if(this.guard<=0) return false;
    if(this.id==='mosaic') return this.guard>.45 && (part==='body'||part==='clawL'||part==='clawR');
    const dx=x-this.origin[0], dz=z-this.origin[2], h=this.origin[1];
    return dx*Math.sin(h)+dz*Math.cos(h) > Math.hypot(dx,dz)*(1-this.guard);
  };

  private unload(){
    const p=this.cargo;
    if(!p) return;
    this.cargo=null;
    if(p.holders>0){
      p.held=--p.holders>0;
      if(!p.held) p.anchored=false;
      p.wake();
    }
  }

  // A separate rear grip. Never take an object out of either claw.
  private carry(c:CrabController, parts:Limbs, props:PropSystem, world:AquariumWorld) {
    const l=+parts.has('L2') + +parts.has('L3'), r=+parts.has('R2') + +parts.has('R3');
    this.hooks=(l+r)*.25*c.bodyGrowth.legStrength*clamp(c.radius/1.07,.6,1.5);
    if(!l||!r){ this.active=false; if(this.cargo) this.say('左右の背負い脚が必要'); }
    if(this.cargo && (!this.active||!this.cargo.held||!props.props.includes(this.cargo))) this.unload();
    if(!this.active) return;
    const R=c.radius;
    if(!this.cargo){
      let best=R*1.92;
      for(const p of props.props){
        if(p.held||p.fixed||p.field||p.eating||props.assembly.has(p)||p.rb>R ||
          !['shell','pebble','snailShell','stone','slab','block','rod','weed'].includes(p.kind)) continue;
        const [x,y,z]=p.p;
        const d=Math.hypot(x-c.x,y-c.y,z-c.z)-p.rb;
        if(d>=best||!props.liftable(p,this.hooks)||world.hardSolid((x+c.x)/2,(y+c.y+R)/2,(z+c.z)/2)<p.rb*.5) continue;
        best=d;
        this.cargo=p;
      }
      const p=this.cargo;
      if(!p){this.active=false;this.say('軽い物のそばで背負う');return;}
      p.held=true;
      p.holders++;
      p.wake();
      this.anchor=[...p.p];
    }
    const p=this.cargo!;
    const load=p.mass/Math.max(.1,this.hooks);
    const lag=Math.hypot(p.p[0]-c.x,p.p[2]-c.z)/R;
    c.strideFactor=(1-.92*smoothstep(1.7,2.6,lag))/(1+.24*load);
    if(p.p[1]>c.y+R*1.3 && Math.hypot(p.p[0]-c.x,p.p[2]-c.z)<R)
      this.concealment=clamp(p.rb/R,.06,.68);
    this.note=lag>2.2?'荷物が引っかかった':this.concealment?p.name+'を運搬中':'持ち上げ中';
  }

  rearGrip(c:CrabController,dt:number):HoldReq|null {
    const p=this.cargo;
    if(!p) return null;
    const R=c.radius, a0=this.anchor;
    const goal=[c.x-.64*R*Math.sin(c.heading),c.y+R*2.05+p.semi[1],c.z-.64*R*Math.cos(c.heading)];
    // Move the spring anchor up before drawing it over the carapace.
    const u=smoothstep(1.12,1.92,(p.p[1]-c.y)/R);
    const a1=this.anchor=a0.map((v,i)=>v+(goal[i]-v)*(1-Math.exp(-dt*(i===1?8:6*u)))) as V3;
    return {prop:p,a0,a1,local:[0,0,0],armStrength:this.hooks,gripCapacity:this.hooks,grip:1};
  }

  private turnStone(c:CrabController,parts:Limbs,ctx:AbilityContext,world:AquariumWorld){
    const dx=Math.sin(c.heading), dz=Math.cos(c.heading), R=c.radius;
    let target:Prop|undefined, best=R*2.5, effort=0;
    for(const p of ctx.props.props){
      if(p.held||p.fixed||p.field||ctx.props.assembly.has(p)||!['pebble','stone','shell','snailShell'].includes(p.kind)) continue;
      const x=p.p[0]-c.x,z=p.p[2]-c.z;
      const d=Math.hypot(x,p.p[1]-c.y,z)-p.rb;
      if(d>best||x*dx+z*dz<0||world.hardSolid(c.x+x*.5,c.y+R,c.z+z*.5)<.02) continue;
      const side=x*dz-z*dx>0?'L':'R';
      if(!(side==='L'?ctx.freeL:ctx.freeR)||!parts.has(side==='L'?'clawL':'clawR')) continue;
      effort=Math.min(c.bodyGrowth[side==='L'?'armL':'armR'],c.bodyGrowth[side==='L'?'gripL':'gripR']);
      target=p; best=d;
    }
    if(!target){this.say('小石を鋏の前へ');return;}
    const v=clamp(.53*effort/target.mass,0,2.3);
    this.nextFlip=this.clock+.7;
    target.wake();
    target.v[0]+=dx*v*.65; target.v[1]+=v; target.v[2]+=dz*v*.65;
    target.w[0]+=dz*v*4; target.w[2]-=dx*v*4;
    this.say(target.name+'を返した');
  }

  update(dt:number,c:CrabController,rig:CrabRig,parts:Limbs,world:AquariumWorld,
    busy:boolean,moving:boolean,ctx?:AbilityContext) {
    const {id}=this, g=c.bodyGrowth, R=c.radius;
    this.clock+=dt;
    const stop=ctx?.stopped||c.tumbleT>0;
    const grounded=c.grounded&&!c.climbing&&!c.frameMode&&c.tumbleT<=0;
    if(id==='sawagani'&&ctx){
      if(!stop&&grounded&&this.clock>=this.nextFlip&&(this.active||ctx.dig&&!this.dug)) this.turnStone(c,parts,ctx,world);
      this.dug=ctx.dig;
      this.active=false;
      this.note=this.clock<this.until?this.message:'小石の下を探る';
      return;
    }
    const legs=parts.legs();
    const tank=world.tanks?.at(c.x,c.y+c.radius,c.z);
    const bottom=tank?.world ?? world, point=tank?.toLocal(c.x,c.y,c.z) ?? [c.x,c.y,c.z] as [number,number,number];
    const onSand=(!tank || tank.placement.bed<2) && grounded && (this.canBury||id==='shore') && Math.abs(bottom.sandSolid(...point))<Math.max(.035,R*.21)
      && bottom.hardSolid(...point)>.015;
    const both=parts.has('clawR')&&parts.has('clawL');
    const power=clamp(Math.min(legs.n,rig.feet?.support.planted??legs.n)/8*g.legStrength,.0,1.35);
    this.note=onSand?'砂地':c.climbing?'登攀中':'';
    this.guard=this.concealment=this.signal=this.crushForce=0;
    c.strideFactor=c.footing=1;
    const handsFree=id==='shore'||id==='sponge'||(id==='giant'&&ctx?.right?.field?.tearable&&grounded);
    if(stop||(!handsFree && (busy||c.climbing||c.frameMode))) this.active=false;
    if(stop||moving||busy||ctx?.jump||!onSand||!both||legs.n<3||!legs.L||!legs.R) {
      if(this.bury && !moving && !busy && !ctx?.jump) this.say(!both||legs.n<3?'両鋏と歩脚が必要':'砂地で止まると潜れる');
      this.bury=false;
    }
    const old=this.depth;
    this.depth=(!grounded||busy||stop||ctx?.jump)?0:clamp(old+dt*(this.bury?.55*g.dig:-1.55),0,1);
    if(this.depth!==old && (old===0 || Math.floor(old*4)!==Math.floor(this.depth*4)))
      stir('creatureBurrow',c.x,c.y,c.z,.6,{radius:R*1.2});
    if(this.depth){
      this.concealment=this.bury?.94*smoothstep(.12,.92,this.depth):0;
      this.note=this.depth===1?'砂に隠れた':this.bury?'潜砂中':'浮上';
    }
    if((id==='giant'||id==='fiddler')&&!parts.has('clawR') || (id==='box'||id==='soldier'||id==='mosaic')&&!both){
      if(this.active) this.say('必要な鋏がない');
      this.active=false;
    }
    if(id==='swimmer' && ((!parts.has('L3')&&!parts.has('R3'))||c.submerged<.25||c.swimStamina===0)) this.active=false;
    if(id==='sponge'&&ctx) this.carry(c,parts,ctx.props,world);
    const prev=this.elapsed;
    this.elapsed=this.active&&!this.depth?prev+dt:0;
    if(id==='giant'&&!this.active) this.note=ctx?.right?.field?.tearable?'大鋏で砕ける':'右鋏で殻を挟む';
    if(this.elapsed){
      if(id==='fiddler') this.note='右大鋏で合図';
      if(id==='shore'&&grounded&&legs.L&&legs.R){
        c.footing+=power*(onSand?1.8:3.2);
        c.strideFactor=.42;
        this.note='支持 '+Math.min(legs.n,rig.feet?.support.planted??legs.n)+'脚';
      }
      if((id==='box'||id==='mosaic') && grounded){
        this.origin=[c.x,c.heading,c.z];
        this.guard=smoothstep(.05,.35,this.elapsed)*clamp(g.shellHardness-g.soft,0,1);
        c.strideFactor=id==='box'?.22:.82;
        this.note=this.guard<.25?'構え中':id==='box'?'正面を守る':'甲で受け流す';
        if(id==='mosaic'&&c.speed<.1) this.concealment=this.guard*.42;
      }
      if(id==='soldier' && ctx){
        c.strideFactor=.68;
        const beat=Math.floor(this.elapsed*5.4/Math.PI);
        const key=Math.floor(c.x/.21)+','+Math.floor(c.z/.21);
        let remaining=this.spent.get(key)??4;
        if(onSand && remaining>0 && beat!==Math.floor(prev*5.4/Math.PI)){
          this.spent.set(key,--remaining);
          ctx.graze(.23*g.biteSize*(1+.25*this.group));
          stir('creatureBurrow',c.x,c.y,c.z,.25,{radius:R});
        }
        this.note=!onSand?'砂地で採餌':!remaining?'次の砂地へ':(this.group+1)+'匹で採餌・残り'+remaining;
      }
      if(id==='giant'){
        const t=this.elapsed%2.6;
        if(t>=1.56&&t-dt<1.56 && grounded)
          this.crushForce=GRIP_FORCE*clawLeverage(c.shape,'R')*Math.min(g.armR,g.gripR)*clamp(R/2.13,.5,1.6)*(1-.75*g.soft);
        this.note=t<1.56?'大鋏に力を溜める':'噛み合わせ';
      }
    }
    if(c.state==='swim') this.note='遊泳中';
    if(this.clock<this.until) this.note=this.message;
  }

  crush(c:CrabController,rig:CrabRig,req:HoldReq|null,holds:HoldReq[],f:FractureSystem,props:PropSystem) {
    if(!this.crushForce) return null;
    const effort=this.crushForce*(req?.grip??1);
    this.crushForce=0;
    if(req) this.active=false;
    const [x,y,z]=rig.pinch;
    for(const [p] of f.pieces){
      if(req ? p!==req.prop : p.held) continue;
      const at:V3=req?props.toWorld(p,req.local):[x,y,z];
      const e=f.crush(p,at,[Math.cos(c.heading),0,-Math.sin(c.heading)],effort,holds);
      if(e){this.say('割れた！');return e;}
    }
    this.say('割れる物を右鋏に');
    return null;
  }
}
