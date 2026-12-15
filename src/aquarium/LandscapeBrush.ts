import { clamp, mulberry32 } from '../core/math';
import type { FieldClone, FieldLayout, V3 } from './AquaField';
import type { AquariumWorld } from './AquariumWorld';
import type { TankInstance } from './AquaTankSpace';
import { KIT_PLANTS, kitDef, growthRate } from './KitPlantDefs';
import { Landscape, LITTER, MAX_CUTS, MAX_LITTER, round, SOILS, type Sculpt } from './Landscape';

export const TOOLS={
  raise:'盛る',lower:'削る',level:'均す',smooth:'滑らか',slope:'斜面',paint:'底質',tunnel:'穴掘り',reset:'造成を戻す',
  grow:'混植',single:'ひとつ',erase:'消す',replace:'植え替え',copy:'範囲保存',paste:'スタンプ',inspect:'環境',start:'開始点',look:'視点'
};
export type Tool=keyof typeof TOOLS;
export const mixes=[
  ['岸辺','crypt','rotala','0','1'],
  ['木陰','moss','fern','2','3'],
  ['河原','0','0','1','2','3'],
  ['草原','hair','montecarlo','crypt'],
  ['紅葉','ludwigia','rotala','2'],
];
export const plantPrefix='plant:kit-';
const cap=80,triLimit=580000;
const plants=(l:FieldLayout)=>l.clones.filter(c=>c.src.startsWith(plantPrefix)&&c.t);
const cost=(c:FieldClone)=>kitDef(c.src.slice(plantPrefix.length))?.triangles??0;
const dist=(x:number,z:number)=>Math.hypot(x,z);
const sameArea=(a:V3,b:V3,r:number,square:boolean)=>(square?Math.max(Math.abs(a[0]-b[0]),Math.abs(a[2]-b[2])):dist(a[0]-b[0],a[2]-b[2]))<=r;
const stampKey='aqua.landscape.stamp.1.';
export class BrushSettings {
  tool:Tool='raise';
  radius=1.6; amount=.36; hardness=.32; material=0; depth=.42; bore=.52;
  scale=.54; density=.65; angle=0; variation=.6; cluster=.55;
  square=false; assisted=true; attach=false; slot=1; lockLevel=false; level=1.25;
  mix=mixes[0].slice(1);
}
type Site={p:V3;light:number;depth:number;flow:number;hard:boolean;soil:number;room:boolean};
export class LandscapeBrush {
  readonly bed:Landscape;
  note='';
  private rng;
  private budget=0;
  private stems:FieldClone[];
  private occupied:V3[]=[];
  constructor(readonly w:AquariumWorld,readonly layout:FieldLayout,readonly s:BrushSettings,
    private light:(x:number,y:number,z:number)=>number,private tank?:TankInstance,readonly room=false){
    this.bed=w.landscape;
    this.stems=plants(layout);
    this.budget=this.stems.reduce((n,c)=>n+cost(c),0);
    this.rng=mulberry32(this.stems.length*2377+this.bed.details.length*91+37);
    this.index();
  }
  local(v:V3):V3{return this.tank?this.tank.toLocal(...v):v;}
  global(v:V3):V3{return this.tank?this.tank.toWorld(...v):v;}
  private index(){
    this.occupied=this.bed.details.map(d=>[d[1],d[2],d[3]]);
    for(const c of this.stems)this.occupied.push(this.local(c.t!));
  }
  inside(x:number,z:number){
    const b=this.w.bounds;
    return this.room?!this.w.insideTank(x,z):x>b.minX+.08&&x<b.maxX-.08&&z>b.minZ+.08&&z<b.maxZ-.08;
  }
  site(x:number,z:number,y:number):Site{
    const w=this.w,b=w.bounds;
    const h=this.room?w.contactSurfaceBelow(x,y+.35,z):w.groundAt(x,z);
    let top=h,hard=false;
    if(!this.room&&this.s.attach){
      top=w.surfaceBelow(x,b.topY,z);
      hard=w.hardSolid(x,top,z)<.055;
    }
    const light=this.room?0:this.light(x,top+.1,z);
    const flow=this.room?0:Math.hypot(...w.currents.flowAt(x,top+.2,z,0));
    return {p:[x,top,z],hard,light,flow,depth:this.room?0:b.waterY-top,soil:this.bed.material(x,z),room:this.room};
  }
  check(at:V3,r:number){
    const v=this.site(at[0],at[2],at[1]),[x,y,z]=v.p,w=this.w;
    const clear=(a:number,b:number)=>{
      const h=this.room?w.contactSurfaceBelow(a,y+.35,b):w.surfaceBelow(a,w.bounds.topY,b);
      return this.inside(a,b)&&Math.abs(h-y)<r*.85&&w.contactSolid(a,h+r+.04,b)>r*.87;
    };
    let n=0;
    for(let i=0;i<8;i++)if(clear(x+Math.cos(i*Math.PI/4)*2*r,z+Math.sin(i*Math.PI/4)*2*r))n++;
    const ok=clear(x,z);
    const mat=this.room?'室内':v.hard?'岩・木':v.soil?SOILS[v.soil]:v.depth>0?'砂':'土';
    const dry=this.tank?.placement.land||v.depth<=0;
    const habitat=this.room?'':dry?'陸地':this.tank&&this.tank.placement.habitat!=='fresh'?'淡水草は休眠':
      v.hard?'着生向き':v.light<.2?'日陰 · 苔向き':v.flow>.7?'流れが強い':'水草向き';
    const climb=w.footClimbAllowed(x,y,z,w.surfaceMaterial(x,y,z));
    const text=this.room?'室内':(v.depth>0?'水深 '+round(v.depth):'陸上')+' · 光 '+Math.round(v.light*100)+'% · 流速 '+round(v.flow);
    this.note=text+' · '+mat+' '+habitat+(climb?' · 登攀面':'')+' · '+(ok?'周囲 '+n+'/8 方向に足場':'狭い・急斜面')+'（目安）';
    return {ok,p:this.global(v.p)};
  }
  sculpt(tool:Sculpt,p:V3,start:V3,end?:V3){
    const s=this.s,w=this.w;
    const to=end??start;
    const dx=to[0]-start[0],dz=to[2]-start[2];
    const target=(x:number,z:number)=>s.lockLevel&&tool==='level'?s.level:
      start[1]+(to[1]-start[1])*clamp(((x-start[0])*dx+(z-start[2])*dz)/Math.max(.001,dx*dx+dz*dz),0,1);
    this.bed.sculpt(tool,p,s.radius,s.amount,s.hardness,s.material,s.square,w.bounds,(x,z)=>w.rawHeight(x,z),target);
    w.updateBed(p[0],p[2],s.radius+.4);
  }
  tunnel(a:V3,b:V3,level:number){
    const s=this.s,w=this.w;
    const y=round(Math.max(w.bounds.floorY+s.bore*.55+.06,level-s.depth));
    if(this.bed.cuts.length>=MAX_CUTS){this.note='穴の上限です';return;}
    if(w.dig.clip(b[0],y,b[2])>=0){this.note='底板・配管の保護範囲です';return;}
    this.bed.cuts.push([round(a[0]),y,round(a[2]),round(b[0]),y,round(b[2]),s.bore]);
  }
  private matches(c:FieldClone,p:V3){
    const t=this.local(c.t!);
    return sameArea(t,p,this.s.radius,this.s.square)&&this.inside(t[0],t[2])&&
      (this.room?Math.abs(t[1]-p[1])<1:t[1]>=this.w.bounds.floorY&&t[1]<=this.w.bounds.topY);
  }
  erase(p:V3){
    const s=this.s;
    this.bed.details=this.bed.details.filter(([,x,y,z])=>!sameArea([x,y,z],p,s.radius,s.square)||!this.inside(x,z)||(this.room&&Math.abs(y-p[1])>1));
    const removed=new Set(this.stems.filter(c=>this.matches(c,p)));
    this.layout.clones=this.layout.clones.filter(c=>!removed.has(c));
    this.stems=this.stems.filter(c=>!removed.has(c));
    for(const c of removed)this.budget-=cost(c);
    this.index();
  }
  private add(kind:string,v:Site,scale:number,angle:number,force=false){
    const [x,y,z]=v.p,def=kitDef(kind);
    if(!Number.isFinite(y)||!this.inside(x,z))return false;
    if(!v.room&&!v.hard&&(this.w.hardSolid(x,y+.04,z)<.025||this.w.sandSolid(x,y-.07,z)>0))return false;
    if(def){
      if(v.hard&&!def.epiphyte)return false;
      if(!force&&this.s.assisted&&(v.room||this.tank?.placement.land||this.tank&&this.tank.placement.habitat!=='fresh'
        ||v.depth<.2||growthRate(kind,v.light>=.19,v.flow)<.13||v.light<(def.epiphyte?.04:.19)
        ||(v.soil===4&&!def.epiphyte&&v.flow>.45)))return false;
      if(this.budget+def.triangles>triLimit||this.stems.length>=cap){this.note='水草の描画上限です。小物は追加できます';return false;}
      const src=plantPrefix+kind;
      let n=1;
      while(this.layout.clones.some(c=>c.id===src+'~'+n))n++;
      const c:FieldClone={id:src+'~'+n,src,t:this.global(v.p).map(round) as V3,r:[0,round(angle),0],s:[scale,scale,scale],a:{snap:!v.room}};
      this.layout.clones.push(c);this.stems.push(c);this.budget+=def.triangles;
    }else{
      if(v.hard||!LITTER[Number(kind)])return false;
      if(this.bed.details.length>=MAX_LITTER){this.note='小物の上限です';return false;}
      this.bed.details.push([Number(kind),round(x),round(y),round(z),scale,round(-angle*Math.PI/180)]);
    }
    this.occupied.push(v.p);
    return true;
  }
  grow(p:V3,first:boolean){
    const s=this.s,r=s.radius,one=s.tool==='single',rng=this.rng;
    const count=one?1:Math.ceil((s.square?4:Math.PI)*r*r*s.density*2.6*(first?1:.32));
    let done=0,cx=0,cz=0;
    for(let i=0;i<Math.min(750,count*4)&&done<count;i++){
      const kind=s.mix[Math.floor(rng()*s.mix.length)];
      const def=kitDef(kind);
      let dx=0,dz=0;
      if(!one&&i>0){
        if(rng()>s.cluster){cx=(2*rng()-1)*r;cz=(2*rng()-1)*r;}
        dx=cx+(rng()-.5)*r*.88;dz=cz+(rng()-.5)*r*.88;
        if((s.square?Math.max(Math.abs(dx),Math.abs(dz)):dist(dx,dz))>r)continue;
      }
      const scale=round(clamp(s.scale*(def?1:1.8)*(1+(rng()-.5)*s.variation),.1,4));
      const gap=one?.035:def?Math.max(.2,scale*def.cm[0]*.014):(.105+.07*Number(kind))*scale;
      const x=p[0]+dx,z=p[2]+dz;
      if(!this.inside(x,z)||this.occupied.some(q=>(x-q[0])**2+(z-q[2])**2<gap*gap))continue;
      const v=this.site(x,z,p[1]);
      if(v.room&&Math.abs(v.p[1]-p[1])>.65)continue;
      if(this.add(kind,v,scale,s.angle+(rng()-.5)*360*s.variation))done++;
    }
    if(!done&&!this.note)this.note='空き・着生先・水深を確認してください';
    if(done&&!this.note.includes('上限'))this.note='';
  }
  settle(points:V3[]){
    if(this.room||this.s.tool==='paint')return;
    for(const c of this.stems){
      const t=this.local(c.t!);
      if(!points.some(p=>sameArea(t,p,this.s.tool==='paste'?6:this.s.radius+.2,this.s.square)))continue;
      if(c.a?.snap===false||!this.inside(t[0],t[2])||t[1]<this.w.bounds.floorY||t[1]>this.w.bounds.topY)continue;
      t[1]=this.w.surfaceBelow(t[0],this.w.bounds.topY,t[2]);
      c.t=this.global(t).map(round) as V3;
    }
  }
  copy(p:V3){
    const s=this.s,bed=new Landscape();
    if(!this.room)this.bed.each(p[0],p[2],s.radius,s.square,(x,z)=>{
      if(this.inside(x,z))bed.put(x-p[0],z-p[2],this.w.groundAt(x,z),this.bed.material(x,z));
    });
    bed.details=this.bed.details.filter(([,x,y,z])=>this.inside(x,z)&&sameArea([x,y,z],p,s.radius,s.square)&&(!this.room||Math.abs(y-p[1])<1))
      .map(([k,x,y,z,v,a])=>[k,round(x-p[0]),round(y-p[1]),round(z-p[2]),v,a]);
    if(!this.room)for(const [x,y,z,u,v,w,r] of this.bed.cuts){
      if(sameArea([x,y,z],p,s.radius,s.square)&&sameArea([u,v,w],p,s.radius,s.square))bed.cuts.push([x-p[0],y-p[1],z-p[2],u-p[0],v-p[1],w-p[2],r]);
    }
    const stems=this.stems.filter(c=>this.matches(c,p)).map(c=>{
      const [x,,z]=this.local(c.t!);
      return [c.src.slice(plantPrefix.length),x-p[0],z-p[2],c.s?.[0]??1,c.r?.[1]??0];
    });
    localStorage.setItem(stampKey+s.slot,JSON.stringify([bed.encode(),p[1],s.radius,s.square,stems]));
    this.note='景観 '+s.slot+' を端末に保存 · 水草 '+stems.length+' 株 / 小物 '+bed.details.length;
  }
  paste(p:V3){
    const raw=localStorage.getItem(stampKey+this.s.slot);
    if(!raw){this.note='先に範囲を保存してください';return;}
    const [data,base,r,square,stems]=JSON.parse(raw);
    const b=Landscape.read(data),w=this.w;
    if(!Number.isFinite(base)||!(r>0&&r<=6)||!Array.isArray(stems)||stems.length>500)throw Error();
    if(!this.room){
      b.each(0,0,r,square,(dx,dz)=>{
        const x=p[0]+dx,z=p[2]+dz;
        if(!this.inside(x,z)||b.get(dx,dz)===undefined)return;
        this.bed.put(x,z,clamp(b.height(dx,dz,base)-base+p[1],w.bounds.floorY+.12,w.bounds.topY-.15),b.material(dx,dz));
      });
      w.updateBed(p[0],p[2],r+.4);
      for(const [x,y,z,u,v,a,radius] of b.cuts)if(this.bed.cuts.length<MAX_CUTS&&this.inside(x+p[0],z+p[2])&&this.inside(u+p[0],a+p[2]))
        this.bed.cuts.push([x+p[0],y+p[1],z+p[2],u+p[0],v+p[1],a+p[2],radius]);
    }
    for(const [k,x,,z,s,a] of b.details){
      const v=this.site(p[0]+x,p[2]+z,p[1]);
      if(!v.room||Math.abs(p[1]-v.p[1])<1)this.add(String(k),v,s,-a*180/Math.PI,true);
    }
    for(const [k,x,z,s,a] of stems)if(kitDef(k)&&[x,z,s,a].every(Number.isFinite)&&s>0&&s<=4)
      this.add(k,this.site(p[0]+x,p[2]+z,p[1]),s,a,true);
  }
  status(){return this.note||('水草 '+this.stems.length+' 株 · 小物 '+this.bed.details.length+' · '+SOILS[this.s.material]);}
}
export const palette=[...KIT_PLANTS.map(d=>[d.id,d.label]),...LITTER.map((v,i)=>[String(i),v])];
