import { clamp } from '../core/math';
import { Prop, propSd, qconj, qmul, qrot, type PropSystem, type Q4, type V3 } from './AquaGrab';
import { kind } from './MachineParts';

export const distance=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const sum=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const delta=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const spin=(a:number):Q4=>[Math.sin(a/2),0,0,Math.cos(a/2)];

// 結合を変更した時だけ質量中心・接触点・浮力分布を再構成する。
// 子の ID は不変。関節や柔軟物、左右の鋏、足先は実物の表面を参照し続ける。
export class MachineBody {
  readonly body:Prop;
  readonly wheels:Prop[];
  readonly gears:number;
  readonly motors:number;
  readonly reduction:number;
  readonly members;
  private angle=0;
  rpm=0;
  direction=0;
  constructor(readonly system:PropSystem,readonly root:Prop,readonly parts:Prop[],links:Map<Prop,Prop>){
    const count=(k:string)=>parts.filter(p=>kind(p.id)===k).length;
    this.wheels=parts.filter(p=>kind(p.id)==='wheel' && kind(links.get(p)?.id??'')==='axle');
    this.gears=count('gear');
    this.reduction=Math.min(4,1.65**this.gears);
    this.motors=count('motor');
    const mass=parts.reduce((a,p)=>a+p.baseMass,0), center:V3=[0,0,0], velocity:V3=[0,0,0];
    const displacement=(p:Prop)=>p.baseMass*Math.max(0,p.field!.buoyancy-p.field!.absorption*p.field!.wet);
    const volume=parts.reduce((a,p)=>a+displacement(p),0);
    for(const p of parts)for(let j=0;j<3;j++){
      center[j]+=p.p[j]*p.baseMass/mass;
      velocity[j]+=p.v[j]*p.baseMass/mass;
    }
    const basis=qconj(root.q), half:V3=[.04,.04,.04], samples:number[]=[], hydro:number[]=[];
    this.members=parts.map(p=>{
      const q=qmul(basis,p.q), pos=qrot(basis,...delta(p.p,center)), inv=qconj(q);
      // 端・底・角の代表点。多数の同一パーツでも衝突解決の上限を守る。
      const sm=p.samples, points:V3[]=[];
      for(let i=0;i<sm.length;i+=3){
        const v=sum(pos,qrot(q,sm[i],sm[i+1],sm[i+2]));
        for(let j=0;j<3;j++)half[j]=Math.max(half[j],Math.abs(v[j])+.01);
        points.push(v);
      }
      const chosen=new Set<V3>();
      for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1]){
        if(!points.length||(!x&&!y&&!z))continue;
        const dot=(v:V3)=>x*v[0]+y*v[1]+z*v[2];
        chosen.add(points.reduce((a,b)=>dot(a)>dot(b)?a:b));
      }
      for(const v of chosen)samples.push(...v);
      for(const s of [-1,1])for(const t of [-1,1])hydro.push(...sum(pos,qrot(q,s*p.semi[0]*.74,0,t*p.semi[2]*.74)),displacement(p)/Math.max(.001,volume)/4);
      return {p,q,pos,inv,roll:this.wheels.includes(p),gear:kind(p.id)==='gear',pulley:kind(p.id)==='pulley'};
    });
    const local:V3=[0,0,0];
    const sd=(x:number,y:number,z:number)=>{
      let d=Infinity;
      for(const {p,pos,inv} of this.members){
        const u=x-pos[0], v=y-pos[1], w=z-pos[2];
        if(Math.hypot(u,v,w)-p.rb>d)continue;
        qrot(inv,u,v,w,local);
        d=Math.min(d,propSd(p,...local));
      }
      return d;
    };
    const mu=parts.reduce((a,p)=>a+p.baseMass*p.spec.mu,0)/mass;
    this.body=new Prop('assembly:'+root.id,'stone',1,center,0,{semi:half,q:root.q,mass,field:{
      sd,samples:new Float32Array(samples),buried:new Float32Array(samples.length/3),
      hydro:new Float32Array(hydro),hydroBand:.21,material:'wood',mass,buoyancy:volume/mass,
      friction:mu,wet:0,soaked:0,absorption:0,
    }});
    this.body.v.splice(0,3,...velocity);
    for(const p of parts)system.assembly.set(p,this.body);
    system.compounds.set(this.body,h=>this.follow(h));
    this.follow(0);
  }

  private follow(dt:number){
    const b=this.body;
    const forward=qrot(b.q,0,0,-1);
    this.angle-=dt*(forward[0]*b.v[0]+forward[2]*b.v[2])/.31;
    this.rpm+=this.direction*dt*12/this.reduction;
    for(const {p,q,pos,roll,gear,pulley} of this.members){
      const offset=qrot(b.q,...pos);
      for(let j=0;j<3;j++){
        p.p[j]=b.p[j]+offset[j];
        p.v[j]=b.v[j];
      }
      qmul(b.q,q,p.q);
      if(roll||gear||pulley)qmul(p.q,spin(roll?this.angle:gear?-this.rpm:this.rpm),p.q);
      p.contact=b.contact;
      if(b.awake)p.awake=true;
    }
  }

  drive(dt:number,direction:number,steer:number,rider:number){
    const b=this.body;
    this.direction=direction;
    if(!b.awake&&(this.parts.some(p=>p.awake)||direction))b.wake();
    if(!b.awake)return;
    const f=qrot(b.q,0,0,-1), v=b.v;
    const running=this.wheels.filter(p=>p.p[1]-p.semi[1] < b.p[1]-b.semi[1]+.095);
    const traction=running.reduce((a,p)=>a+p.spec.mu,0);
    const rolling=b.contact && traction>0 && qrot(b.q,0,1,0)[1]>.68;
    const parked=!direction && this.parts.some(p=>kind(p.id)==='switch') && !b.holders;
    b.spec.mu=rolling && !parked ? .024 : this.parts.some(p=>kind(p.id)==='bolt') ? 1.4 : b.field!.friction;
    if(rolling){
      const speed=v[0]*f[0]+v[2]*f[2], lateral=v[2]*f[0]-v[0]*f[2];
      const slip=clamp(dt*traction*3,0,1)*lateral;
      const power=Math.min(traction*3,6*this.motors*this.reduction)/(b.mass+rider);
      const thrust=direction ? clamp(direction*3.4/this.reduction-speed,-power*dt,power*dt):0;
      v[0]+=f[0]*thrust+f[2]*slip;
      v[2]+=f[2]*thrust-f[0]*slip;
      b.w[1]+=(-steer*1.6-b.w[1])*Math.min(1,dt*12);
    }
    if(!direction&&!b.holders && b.contact && Math.hypot(...v)<.025 && Math.hypot(...b.w)<.04){
      b.restT+=dt;
      if(b.restT>.55){b.awake=false;v.fill(0);b.w.fill(0);for(const p of this.parts){p.awake=false;p.v.fill(0)}}
    }else b.restT=0;
  }
}

