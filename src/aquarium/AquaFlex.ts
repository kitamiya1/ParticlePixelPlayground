// 柔軟物の共通制約。長さは世界座標、質量は初期のカニを1とする。
// 1/120 秒の Verlet 積分。隣接辺・せん断・曲げを分け、描画の分割数は参照しない。
import { clamp } from '../core/math';
import { clawSpring, SPRING_K, HOLD_CTX, PROP_TUNE, type GrabCreature, type Prop, type PropSystem, type V3 } from './AquaGrab';
import type { SoftTop } from './AquaIndent';
import { clawGrip } from './AquaEquip';
import { SimClock, simTier } from './AquaScale';
import type { AquariumWorld } from './AquariumWorld';
import type { Box, Flow } from './AquariumStand';

export type Form = 'line' | 'sheet' | 'pad';
export interface Material {
  name: string; form: Form; color: number; thickness: number; mass: number;
  bend: number; stretch: number; friction: number; damping: number; buoyancy: number;
  hardness: number; rebound: number; recovery: number;
  radiusLimit: number; memory: number; shear: number; crease: number; wrinkle: number;
}
function material(name:string, form: Form, color:number, thickness:number, mass:number, bend:number,
  stretch:number, friction:number, damping:number, buoyancy:number, hardness = .5, rebound = .25, recovery = 12): Material {
  return { name, form, color, thickness, mass, bend, stretch, friction, damping, buoyancy, hardness, rebound, recovery,
    radiusLimit:0, memory:0, shear:.35, crease:0, wrinkle:0 };
}
export const MATERIALS = {
  tube: {...material('シリコンチューブ','line',0xb0dfdd,.1062,.095,.29,.035,.73,6,.94),radiusLimit:.28,memory:.26,rebound:.12},
  hose: {...material('軟質ホース','line',0x468681,.15,.28,.53,.014,.74,7,.85),radiusLimit:.52,memory:.52,rebound:.07},
  cord: {...material('電源コード','line',0xe5e1d8,.10,.21,.41,.008,.56,8,.51),radiusLimit:.36,memory:.32,rebound:.045},
  rope: {...material('ひも','line',0xc89a56,.065,.065,.045,.025,.82,4.5,.75),radiusLimit:.08,memory:.015,rebound:.025},
  cloth: {...material('布','sheet',0x5085bd,.034,.085,.012,.065,.66,4,.79),shear:.09,wrinkle:.009,rebound:.04},
  towel: {...material('タオル','sheet',0x62b8ad,.085,.23,.036,.08,.91,5,.72),shear:.15,wrinkle:.007,rebound:.035},
  curtain: {...material('カーテン','sheet',0xc69778,.033,.14,.019,.04,.6,4,.77),shear:.11,wrinkle:.012,rebound:.04},
  paper: {...material('紙','sheet',0xf6ebcc,.019,.04,.32,.012,.48,6,.66),shear:.26,crease:.82,wrinkle:.003,rebound:.05},
  film: {...material('ビニール袋','sheet',0xe2b76e,.016,.021,.004,.055,.39,7,1.05),shear:.045,crease:.54,wrinkle:.019,rebound:.02},
  pouch: material('エサ袋のフィルム','sheet',0xd86e42,.033,.06,.25,.055,.47,4,.85),
  sponge: material('スポンジ','pad',0xdfb156,.46,.14,.13,.3,.85,6,.88,.33,.18,8),
  rubber: material('ゴム','pad',0x52746a,.32,.27,.38,.18,.96,3,.59,.79,.78,23),
  cushion: material('クッション','pad',0xbb7783,.52,.32,.08,.35,.68,7,1.02,.24,.12,4),
};
export type Fabric = keyof typeof MATERIALS;
export const vec = (x=0,y=0,z=0):V3 => [x,y,z];
function length(a:readonly number[], b:readonly number[]) {
  const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];
  return Math.sqrt(x*x+y*y+z*z);
}
const copy = (a:V3,b:readonly number[]) => { a[0]=b[0]; a[1]=b[1]; a[2]=b[2]; };
export function boxGap(b:Box,x:number,y:number,z:number) {
  return Math.max(0,b.min[0]-x,x-b.max[0],b.min[1]-y,y-b.max[1],b.min[2]-z,z-b.max[2]);
}
type Pin = { i:number; at:V3; load:V3; pull?:V3; update?:(v:V3)=>void; body?:Prop };
type Edge = { a:number; b:number; rest:number; bend:boolean; cross:boolean; fold:number; restChord:number };
type Sample = { a:number; b:number; c:number; t:number; w:number; p:V3; d:number };
function sample():Sample { return {a:0,b:0,c:0,t:0,w:0,p:vec(),d:Infinity}; }
interface Tip { p:readonly number[]; r:number }
type Crab = { x:number; y:number; z:number; radius:number };
const H = 1/120;
export interface Pattern {
  path: V3[]; fixed: number[]; width?:V3; depth?:V3; // 幅あり＝面、厚み方向もあり＝弾性格子
  tail?: number; // 最後の途中固定点より先の長さ
  slack?: number;
  spacing?: number;
  fixedEdge?: boolean;
}

/** 静止中の面の距離と接平面。節点が接触領域を離れたら再照会する。 */
class Plane {
  constructor(private phase:number) {}
  origin = vec(1e6);
  normal = vec();
  d = Infinity;
  age = 0;
  scan(w:AquariumWorld,x:number,y:number,z:number,r:number) {
    const o=this.origin,n=this.normal,dx=x-o[0],dy=y-o[1],dz=z-o[2];
    const margin=Math.max(.024,Math.min(.4,this.d-r-.006));
    if (++this.age < 32 && dx*dx+dy*dy+dz*dz < margin*margin)
      return this.d + dx*n[0]+dy*n[1]+dz*n[2];
    this.age=this.phase; this.phase=0; o[0]=x; o[1]=y; o[2]=z;
    const d=this.d=w.staticContactSolid(x,y,z);
    n.fill(0);
    if (d<r+.035 && Number.isFinite(d)) {
      const e=.006;
      n[0]=w.staticContactSolid(x+e,y,z)-w.staticContactSolid(x-e,y,z);
      n[1]=w.staticContactSolid(x,y+e,z)-w.staticContactSolid(x,y-e,z);
      n[2]=w.staticContactSolid(x,y,z+e)-w.staticContactSolid(x,y,z-e);
      const l=Math.hypot(n[0],n[1],n[2]);
      if (l>1e-7) for(let k=0;k<3;k++) n[k]/=l;
      else n[1]=1;
    }
    return d;
  }
}

/** 物の広がりに応じて格子に登録。大きい物は別に絞り込む。 */
export class FlexContacts {
  private cells = new Map<number,Prop[]>();
  private pool:Prop[][]=[];
  private large:Prop[]=[];
  private key(x:number,y:number,z:number) { return x*1048576+y*1024+z; }
  build(props:PropSystem) {
    for(const list of this.cells.values()) { list.length=0; this.pool.push(list); }
    this.cells.clear(); this.large.length=0;
    for(const p of props.props) {
      const r=p.rb+.25;
      if(r>2) { this.large.push(p); continue; }
      for(let x=Math.floor((p.p[0]-r)/2);x<=Math.floor((p.p[0]+r)/2);x++)
        for(let y=Math.floor((p.p[1]-r)/2);y<=Math.floor((p.p[1]+r)/2);y++)
          for(let z=Math.floor((p.p[2]-r)/2);z<=Math.floor((p.p[2]+r)/2);z++){
            const key=this.key(x,y,z);
            let cell=this.cells.get(key);
            if(!cell) this.cells.set(key,cell=this.pool.pop() ?? []);
            cell.push(p);
          }
    }
  }
  private empty:Prop[]=[];
  at(x:number,y:number,z:number) {
    return this.cells.get(this.key(Math.floor(x/2),Math.floor(y/2),Math.floor(z/2))) ?? this.empty;
  }
  get big() { return this.large; }
  // 休止中に荷重が増えた時も、支えていた物が取り除かれた時も検出する。
  clearance(p:V3,r:number,props:PropSystem){
    let d=r+.025;
    for(const pr of this.at(p[0],p[1],p[2])) if(length(p,pr.p)<pr.rb+d)
      d=Math.min(d,props.surfaceDist(pr,p[0],p[1],p[2]));
    for(const pr of this.large) if(length(p,pr.p)<pr.rb+d)
      d=Math.min(d,props.surfaceDist(pr,p[0],p[1],p[2]));
    return d;
  }
}

// 柔軟物同士は節点の近傍だけを照合。隣のセルに届く球だけ複数のセルへ登録する。
// 節点とリストの領域は再利用し、同一物内の辺を相互に押し返さない。
type Particle={body:FlexBody;i:number;checked:number};
export class FlexPairs {
  private cells=new Map<number,Particle[]>();
  private lists:Particle[][]=[];
  private points:Particle[]=[];
  private count=0;

  private insert(b:FlexBody,i:number){
    const p=b.pos[i],r=b.radiusAt(i);
    let entry=this.points[this.count];
    if(!entry) this.points.push(entry={body:b,i,checked:0});
    else {entry.body=b;entry.i=i;}
    entry.checked=0; this.count++;
    const x0=Math.floor((p[0]-r)*3),y0=Math.floor((p[1]-r)*3),z0=Math.floor((p[2]-r)*3);
    const x1=Math.floor((p[0]+r)*3),y1=Math.floor((p[1]+r)*3),z1=Math.floor((p[2]+r)*3);
    for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++) for(let z=z0;z<=z1;z++){
      const key=x*67108864+y*8192+z;
      let cell=this.cells.get(key);
      if(!cell) this.cells.set(key,cell=this.lists.pop()??[]);
      else for(const other of cell){
        const a=other.body,j=other.i;
        if((a.sleeping && b.sleeping) || other.checked===this.count) continue;
        // 面の一つ先までは辺とせん断で結ばれている。離れた折り返しだけを押し分ける。
        if(a===b && (!b.selfContact || (Math.abs(i%b.cols-j%b.cols)<=1 && Math.abs(Math.floor(i/b.cols)-Math.floor(j/b.cols))<=1))) continue;
        other.checked=this.count;
        const q=a.pos[j],dx=p[0]-q[0],dy=p[1]-q[1],dz=p[2]-q[2],rr=r+a.radiusAt(j);
        const dd=dx*dx+dy*dy+dz*dz;
        if(dd>=rr*rr) continue;
        // 複数のセルで同じ対を解かない。位置補正は履歴にも足し、
        // 接近時の相対速度だけを逆質量に応じて両者に分配する。
        const d=Math.sqrt(dd),pen=Math.min(.025,rr-d);
        const nx=d?dx/d:0,ny=d?dy/d:1,nz=d?dz/d:0;
        const op=b.prev[i],oq=a.prev[j];
        const vx=(p[0]-op[0])-(q[0]-oq[0]),vy=(p[1]-op[1])-(q[1]-oq[1]),vz=(p[2]-op[2])-(q[2]-oq[2]);
        const vn=vx*nx+vy*ny+vz*nz;
        if(a!==b && ny>.5) b.supportedBy(i,a,j);
        if(a!==b && ny<-.5) a.supportedBy(j,b,i);
        const impact=pen>.004 || vn<-.002;
        const u=b.blocked(i,nx,ny,nz) || (b.sleeping&&!impact)?0:b.pos.length/b.mat.mass;
        const v=a.blocked(j,-nx,-ny,-nz) || (a.sleeping&&!impact)?0:a.pos.length/a.mat.mass;
        if(!(u+v)) continue;
        const tx=vx-vn*nx,ty=vy-vn*ny,tz=vz-vn*nz;
        const drag=Math.min(1,Math.min(a.mat.friction,b.mat.friction)*pen/(Math.sqrt(tx*tx+ty*ty+tz*tz)+1e-8));
        const impulse=-Math.min(0,vn)*(1+.32*Math.min(a.mat.rebound,b.mat.rebound));
        const move=(axis:number,n:number,t:number)=>{
          const shift=n*pen/(u+v),history=shift-(n*impulse-t*drag)/(u+v);
          p[axis]+=u*shift; op[axis]+=u*history;
          q[axis]-=v*shift; oq[axis]-=v*history;
        };
        move(0,nx,tx);move(1,ny,ty);move(2,nz,tz);
        if(u) b.pushed();
        if(v) a.pushed();
      }
      cell.push(entry);
    }
  }
  solve(bodies:Map<string,FlexBody>){
    if(!bodies.size && !this.count) return;
    let active=false;
    for(const b of bodies.values()) if(!b.sleeping) {active=true;break;}
    if(!active && !this.count) return;
    for(const cell of this.cells.values()){cell.length=0;this.lists.push(cell);}
    this.cells.clear();this.count=0;
    if(!active){ this.points.length=0;return; }
    // 長い配線のうち、他の物の外接箱に届く節点だけを登録。
    for(const b of bodies.values()) for(let i=0;i<b.pos.length;i++){
      if(b.selfContact && !b.sleeping){this.insert(b,i);continue;}
      const p=b.pos[i];
      for(const a of bodies.values()) if(a!==b && !(a.sleeping && b.sleeping) &&
        boxGap(a.box,p[0],p[1],p[2])<=b.radius) {
        this.insert(b,i); break;
      }
    }
    this.points.length=this.count;
  }
}

export class FlexBody {
  readonly pos:V3[]=[];
  readonly prev:V3[]=[];
  readonly before:V3[]=[];
  private readonly environment:number[]=[];
  private readonly clearance:number[]=[];
  private readonly supported:boolean[]=[];
  private readonly supports:{body:FlexBody;i:number}[]=[];
  supportedBy(i:number,body:FlexBody,j:number) {
    const link=this.supports[i]??={body,i:j};
    link.body=body; link.i=j;
  }
  lostSupport(bodies:Map<string,FlexBody>) {
    for(let i=0;i<this.supports.length;i++){
      const s=this.supports[i];
      if(!s) continue;
      if(bodies.get(s.body.id)!==s.body || length(this.pos[i],s.body.pos[s.i])>this.radius+s.body.radius+.004) {
        delete this.supports[i];
        if(this.sleeping) this.wake();
      }
    }
  }
  private readonly wet:number[]=[];
  private paired=false;
  private probe=0;
  private advanced=0;
  readonly edges:Edge[]=[];
  readonly pins:Pin[]=[];
  readonly fixed:boolean[]=[];
  readonly facets:number[]=[];
  readonly box:Box={min:vec(),max:vec()};
  readonly grips=[new FlexGrip(this),new FlexGrip(this)];
  readonly clock = new SimClock();
  readonly mat:Material;
  readonly cellArea:number=0;
  readonly cols:number;
  readonly rows:number;
  readonly layers:number;
  readonly arc:number[]=[0];
  private readonly planes:Plane[]=[];
  private readonly mids:Plane[]=[];
  private readonly flow:Flow={vx:0,vy:0,vz:0,k:0,ride:false};
  private readonly near=sample();
  private readonly checkpoint:V3[]=[];
  private readonly offset=vec();
  private elapsed=0;
  private rest=0;
  private lastChange=0;
  private since=0;
  revision=0;
  sleeping=false;
  enabled=true;
  visible=true;
  tension=0;
  constructor(readonly id:string, readonly label:string, mat:Material, pattern:Pattern) {
    this.mat={...mat};
    const {path,fixed,width,depth,tail,slack=1}=pattern;
    const first=path[0],last=path[path.length-1];
    const add=(p:V3,pin=false)=>{
      const i=this.pos.length;
      this.pos.push(p); this.prev.push([...p]); this.fixed.push(pin);
      this.planes.push(new Plane(i%32)); this.checkpoint.push([...p]); this.before.push([...p]);
      if(pin) this.pins.push({i,at:[...p],load:vec()});
    };
    const edge=(a:number,b:number,bend=false,cross=false,rest=length(this.pos[a],this.pos[b]))=>{
      this.edges.push({a,b,rest:Math.max(.001,rest),bend,cross,fold:0,
        restChord:bend&&!width?length(this.pos[a],this.pos[b]):rest});
    };
    if(!width) {
      const count=path.length;
      let total=0;
      for(let i=1;i<count;i++) total+=length(path[i-1],path[i]);
      const step=Math.max(pattern.spacing ?? .22,total/136);
      add([...first],fixed.includes(0));
      for(let i=1;i<count;i++){
        const a=path[i-1],b=path[i],d=length(a,b);
        // 保存済み配線の節点数と把持点は維持し、経路にない余長で全辺を圧縮しない。
        const L=i===count-1 && tail!==undefined ? tail : d;
        const n=clamp(Math.ceil(Math.max(d*slack,L)/step),1,144);
        for(let j=1;j<=n;j++){
          const t=j/n,k=this.pos.length;
          const p=vec();
          for(let c=0;c<3;c++) p[c]=a[c]+(b[c]-a[c])*t;
          // 余長を圧縮した直線として開始すると初動で暴れるので弧に配る。
          if(L>d && n>1 && tail!==undefined) {
            const arc=Math.sin(Math.PI*t)*Math.sqrt(L*L-d*d)*.39;
            if(Math.abs(b[1]-a[1])>d*.65) p[2]+=arc;
            else p[1]-=arc;
          }
          add(p,j===n && fixed.includes(i));
          edge(k-1,k,false,false,L/n);
          this.arc.push(this.arc[k-1]+L/n);
          // 固定具は折れ点。両側の張力は伝えるが、固定具を挟んだ弦で
          // 経路を一直線に伸ばすと接触反力と交互に働き、振動が続く。
          if(k>1 && !this.fixed[k-1]) edge(k-2,k,true,false,this.arc[k]-this.arc[k-2]);
          this.mids.push(new Plane((k+16)%32));
        }
      }
      this.cols=this.pos.length; this.rows=this.layers=1;
    } else {
      const nx=this.cols=clamp(Math.ceil(length(last,first)/(pattern.spacing ?? .24))+1,3,17);
      const ny=this.rows=clamp(Math.ceil(Math.hypot(...width)/(pattern.spacing ?? .24))+1,3,13);
      this.layers=depth?2:1;
      this.cellArea=length(last,first)*Math.hypot(...width)/((nx-1)*(ny-1));
      const size=nx*ny;
      const quad=(a:number,b:number,c:number,d:number)=>this.facets.push(a,b,c,a,c,d);
      for(let z=0;z<this.layers;z++) for(let y=0;y<ny;y++) for(let x=0;x<nx;x++){
        const i=this.pos.length,p=vec(),u=x/(nx-1),v=y/(ny-1);
        for(let k=0;k<3;k++) p[k]=first[k]+(last[k]-first[k])*u+width[k]*v+(depth?.[k]??0)*z;
        // 薄膜の余長を局所的な凹凸に配り、平らな格子が一枚板のまま落ちる対称性を崩す。
        if(mat.wrinkle>.015 && !depth) {
          const h=mat.wrinkle*Math.sin(x*4.1+y*1.7)*Math.cos(y*2.4-x*.8);
          const dx=last[0]-first[0],dy=last[1]-first[1],dz=last[2]-first[2];
          const nx=dy*width[2]-dz*width[1],ny=dz*width[0]-dx*width[2],nz=dx*width[1]-dy*width[0];
          const k=h/(Math.hypot(nx,ny,nz)||1);
          p[0]+=nx*k;p[1]+=ny*k;p[2]+=nz*k;
        }
        if(slack>1) p[2]+=Math.sin(u*5*Math.PI)*(slack-1)*.65;
        add(p,(!y && (pattern.fixedEdge || (x===0 && fixed.includes(0)) || (x===nx-1 && fixed.includes(1)))) || !!depth && fixed.includes(-1) && !z);
        if(x) edge(i-1,i);
        if(y) edge(i-nx,i);
        if(x>1) edge(i-2,i,true);
        if(y>1) edge(i-2*nx,i,true);
        if(x&&y) {
          edge(i-1-nx,i,false,true); edge(i-1,i-nx,false,true);
          if(z) quad(i,i-nx,i-1-nx,i-1); else quad(i,i-1,i-1-nx,i-nx);
        }
        if(z) {
          edge(i-size,i,false,true);
          if(x) { edge(i-size-1,i,false,true); edge(i-size,i-1,false,true); }
          if(y) { edge(i-size-nx,i,false,true); edge(i-size,i-nx,false,true); }
          if(x && y===0) quad(i,i-1,i-1-size,i-size);
          if(x && y===ny-1) quad(i,i-size,i-1-size,i-1);
          if(y && !x) quad(i,i-size,i-nx-size,i-nx);
          if(y && x===nx-1) quad(i,i-nx,i-nx-size,i-size);
        }
      }
    }
    this.bounds();
  }
  get selfContact(){ return this.mat.form==='sheet' && this.mat.wrinkle>0; }
  // 水中の掃除スポイト。先端からの弧長でゴム球と口の形を共有する。
  bulb=false;
  squeeze=0;
  bulbWeight(i:number){
    return this.bulb ? Math.max(0,1-((this.arc[i]-.36)/.38)**2) : 0;
  }
  radiusAt(i:number){
    if(!this.bulb)return this.radius;
    if(i===0)return .008;
    if(i===this.pos.length-1)return this.radius*1.24;
    return this.radius+this.bulbWeight(i)*.144*(1-.42*this.squeeze);
  }
  get radius(){ return this.layers>1 ? .035 : this.mat.thickness*.5; }
  get held(){ return this.grips[0].held || this.grips[1].held; }
  wake() { this.sleeping=false; this.rest=0; }
  blocked(i:number,x:number,y:number,z:number) {
    const n=this.planes[i].normal;
    return this.fixed[i] || (this.supported[i] && n[0]*x+n[1]*y+n[2]*z<-.5);
  }
  pushed() {
    if(this.sleeping) this.wake();
    this.paired=true;
  }
  bounds() {
    const {min,max}=this.box,r=this.bulb?this.radius+.144:this.radius;
    min.fill(Infinity); max.fill(-Infinity);
    for(const p of this.pos) for(let k=0;k<3;k++){
      min[k]=Math.min(min[k],p[k]-r); max[k]=Math.max(max[k],p[k]+r);
    }
    this.revision++;
  }
  // 面の内側は重心座標、縁と線は二点の内分比でつまむ。
  // 距離を尋ねるだけでは把持点を動かさない。
  closest(x:number,y:number,z:number,out=this.near) {
    let best=Infinity;
    out.c=0;out.w=0;
    const f=this.facets;
    for(let i=0;i<f.length;i+=3){
      const a=this.pos[f[i]],b=this.pos[f[i+1]],c=this.pos[f[i+2]];
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      const u=ux*ux+uy*uy+uz*uz,v=vx*vx+vy*vy+vz*vz,d=ux*vx+uy*vy+uz*vz,det=u*v-d*d;
      if(det<1e-12) continue;
      const px=x-a[0],py=y-a[1],pz=z-a[2],du=px*ux+py*uy+pz*uz,dv=px*vx+py*vy+pz*vz;
      const t=(du*v-dv*d)/det,w=(dv*u-du*d)/det;
      if(t<0 || w<0 || t+w>1) continue;
      const dx=ux*t+vx*w-px,dy=uy*t+vy*w-py,dz=uz*t+vz*w-pz,ds=dx*dx+dy*dy+dz*dz;
      if(ds>=best) continue;
      best=ds;out.a=f[i];out.b=f[i+1];out.c=f[i+2];out.t=t;out.w=w;
      out.p[0]=x+dx;out.p[1]=y+dy;out.p[2]=z+dz;
    }
    for(const e of this.edges){
      if(e.bend || e.cross && this.layers>1 && e.b-e.a>=this.cols*this.rows-1) continue;
      const a=this.pos[e.a],b=this.pos[e.b],u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2];
      const t=clamp(((x-a[0])*u+(y-a[1])*v+(z-a[2])*w)/(u*u+v*v+w*w||1),0,1);
      const dx=a[0]+u*t-x,dy=a[1]+v*t-y,dz=a[2]+w*t-z,d=dx*dx+dy*dy+dz*dz;
      const gap=this.bulb ? Math.sqrt(d)-(1-t)*this.radiusAt(e.a)-t*this.radiusAt(e.b) : d;
      if(gap>=best)continue;
      best=gap; out.a=e.a; out.b=e.b; out.t=t; out.w=0;
      out.p[0]=dx+x; out.p[1]=dy+y; out.p[2]=dz+z;
    }
    out.d=this.bulb?best:Math.sqrt(best)-this.radius;
    return out;
  }
  // パッドは上面でカニや可動物を支える。下に潜り込むときは裏面も同じ格子を参照する。
  supportDistance(x:number,y:number,z:number){
    return this.closest(x,y,z).d;
  }
  private solve(e:Edge) {
    const a=this.pos[e.a],b=this.pos[e.b],ma=+!this.fixed[e.a],mb=+!this.fixed[e.b];
    if(!ma&&!mb) return;
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],d=Math.sqrt(x*x+y*y+z*z);
    if(d<1e-7) return;
    const m=this.mat;
    let rest=e.rest, stiffness=m.bend;
    if(e.bend && this.rows===1){
      // 2辺の長さから円弧に沿える最短の弦を求める。固定具またぎは生成時に除外済み。
      const l=this.arc[e.a+1]-this.arc[e.a],r=rest-l;
      const sin=m.radiusLimit>0?Math.min(.82,rest/(4*m.radiusLimit)):1;
      const limit=Math.sqrt(Math.max(0,rest*rest-4*l*r*sin*sin));
      rest=Math.max(limit,e.restChord);
      if(d<limit) stiffness=Math.max(.9,stiffness);
    } else if(e.bend && m.crease){
      // 降伏を越えた折れだけを残す。元の長さを変えず、折り返した弦の目標を縮める。
      e.fold=Math.max(e.fold,Math.min(.38,Math.max(0,1-d/rest-.045)*m.crease));
      rest*=1-e.fold;
    }
    const strain=d/rest-1;
    const k=e.bend ? (strain<0 ? stiffness : e.fold ? stiffness*.32 : 0)
      : this.layers>1 ? (e.cross?.25:.52)*m.hardness*(1-Math.exp(-m.recovery*.08))
      : e.cross ? m.shear*(1-m.stretch) : strain>m.stretch ? .98 : 1-m.stretch;
    const q=(1-rest/d)*k/(ma+mb);
    if(ma){ a[0]+=x*q; a[1]+=y*q; a[2]+=z*q; }
    if(mb){ b[0]-=x*q; b[1]-=y*q; b[2]-=z*q; }
    if(!e.bend && strain>0 && (!ma || !mb)){
      const f=q*this.mat.mass/this.pos.length/(H*H);
      for(const pin of this.pins) if(pin.i===e.a || pin.i===e.b){
        const sign=pin.i===e.a?f:-f;
        pin.load[0]+=sign*x; pin.load[1]+=sign*y; pin.load[2]+=sign*z;
      }
    }
  }
  private contact(i:number,w:AquariumWorld,props:PropSystem,grid:FlexContacts,crab:Crab,tips:readonly Tip[],partners:readonly Crab[]) {
    const p=this.pos[i],o=this.prev[i],r=this.radiusAt(i),n=this.planes[i];
    const d=n.scan(w,p[0],p[1],p[2],r);
    this.supported[i]=d<r+.001;
    if(d<r) {
      const v=n.normal,pen=Math.min(.08,r-d);
      const vn=(p[0]-o[0])*v[0]+(p[1]-o[1])*v[1]+(p[2]-o[2])*v[2];
      const drag=Math.min(1,this.mat.friction*pen/(length(p,o)+1e-6));
      for(let k=0;k<3;k++) {
        const dv=p[k]-o[k];
        p[k]+=v[k]*pen;
        o[k]=p[k]-(dv-v[k]*vn)*(1-drag)+Math.min(0,vn)*v[k]*this.mat.rebound*.32;
      }
    }
    this.bodyContact(p,o,crab,r);
    for(const partner of partners) this.bodyContact(p,o,partner,r);
    if(!this.held) for(const t of tips) this.ball(p,o,t.p[0],t.p[1],t.p[2],t.r+r);
    this.propsAt(p,o,props,grid.at(p[0],p[1],p[2]),r);
    this.propsAt(p,o,props,grid.big,r);
  }
  private bodyContact(p:V3,o:V3,crab:Crab,r:number){
    this.ball(p,o,crab.x,crab.y+crab.radius,crab.z,crab.radius+r);
    if(this.layers===2 && Math.abs(p[1]+r-crab.y)<.055 && Math.hypot(p[0]-crab.x,p[2]-crab.z)<crab.radius)
      this.project(p,o,0,-1,0,.009*(1-this.mat.hardness));
  }
  private project(p:V3,o:V3,x:number,y:number,z:number,pen:number) {
    const vn=Math.min(0,(p[0]-o[0])*x+(p[1]-o[1])*y+(p[2]-o[2])*z);
    const history=pen+vn*(1+this.mat.rebound*.32);
    p[0]+=x*pen; p[1]+=y*pen; p[2]+=z*pen;
    o[0]+=x*history; o[1]+=y*history; o[2]+=z*history;
  }
  private ball(p:V3,o:V3,x:number,y:number,z:number,r:number){
    const u=p[0]-x,v=p[1]-y,w=p[2]-z,l=u*u+v*v+w*w;
    if(l>=r*r || l<1e-10) return;
    const d=Math.sqrt(l);
    this.project(p,o,u/d,v/d,w/d,Math.min(.07,r-d));
  }
  private propsAt(p:V3,o:V3,props:PropSystem,list:Prop[],r:number){
    for(const pr of list) {
      const x=p[0],y=p[1],z=p[2];
      if(length(p,pr.p)>pr.rb+r+.025) continue;
      const d=props.surfaceDist(pr,x,y,z);
      if(d>r+.015) continue;
      const e=.005,u=props.surfaceDist(pr,x+e,y,z)-d,v=props.surfaceDist(pr,x,y+e,z)-d,w=props.surfaceDist(pr,x,y,z+e)-d;
      const l=Math.hypot(u,v,w)||1;
      const weight=this.layers>1 && v<-.5*l && !pr.held ? Math.min(.025,pr.mass*.006)*(1-this.mat.hardness):0;
      if(d<r || weight) this.project(p,o,u/l,v/l,w/l,clamp(r-d,0,.065)+weight);
    }
  }
  private midContact(w:AquariumWorld){
    // 節点の間にも接触を置き、薄いガラスや縁のすり抜けを抑える。
    for(let i=0;i<this.mids.length;i++){
      const a=this.pos[i],b=this.pos[i+1],plane=this.mids[i],r=(this.radiusAt(i)+this.radiusAt(i+1))*.5;
      const d=plane.scan(w,(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5,r);
      if(d>=r) continue;
      const n=plane.normal,pen=Math.min(.05,r-d);
      if(!this.fixed[i]) this.project(a,this.prev[i],n[0],n[1],n[2],pen);
      if(!this.fixed[i+1]) this.project(b,this.prev[i+1],n[0],n[1],n[2],pen);
    }
  }
  // 弦だけでは小角度の曲げにほとんど抵抗がない。両隣の間の偏りを、
  // 初期の曲率まで戻す。補正を履歴にも反映し、復元から振動を作らない。
  private relaxLine() {
    const m=this.mat;
    for(const e of this.edges) if(e.bend){
      const i=e.a+1,a=this.pos[e.a],p=this.pos[i],b=this.pos[e.b];
      const t=(this.arc[i]-this.arc[e.a])/e.rest;
      const dx=a[0]+(b[0]-a[0])*t-p[0],dy=a[1]+(b[1]-a[1])*t-p[1],dz=a[2]+(b[2]-a[2])*t-p[2];
      const dist=Math.sqrt(dx*dx+dy*dy+dz*dz);
      const home=Math.sqrt(Math.max(0,t*(1-t)*(e.rest*e.rest-e.restChord*e.restChord)));
      if(dist<=home+1e-6) continue;
      const k=.055*m.memory*(1-home/dist),o=this.prev[i];
      p[0]+=dx*k;p[1]+=dy*k;p[2]+=dz*k;
      o[0]+=dx*k;o[1]+=dy*k;o[2]+=dz*k;
    }
  }
  private predict(w:AquariumWorld,h:number) {
    const m=this.mat,f=this.flow;
    for(let i=0;i<this.pos.length;i++){
      if(this.fixed[i]) continue;
      const p=this.pos[i],o=this.prev[i],wet=p[1]<w.waterLevelAt(p[0],p[1],p[2]);
      if(wet) w.flowAt(p[0],p[1],p[2],f);
      this.wet[i]=wet?1+Math.hypot(f.vx,f.vy,f.vz):0;
      const drag=wet ? 5+Math.min(12,f.k):0;
      const damp=Math.exp(-h*(m.damping+drag)),g=PROP_TUNE.gAir*(wet?1-m.buoyancy:1);
      const q=this.offset;
      q[0]=(p[0]-o[0])*damp+f.vx*drag*h*h;
      q[1]=(p[1]-o[1])*damp+(f.vy*drag-g)*h*h;
      q[2]=(p[2]-o[2])*damp+f.vz*drag*h*h;
      const k=Math.min(1,.04/(Math.hypot(q[0],q[1],q[2])||1));
      for(let c=0;c<3;c++) {o[c]=p[c]; p[c]+=q[c]*k;}
    }
  }
  update(dt:number,frame:number,w:AquariumWorld,props:PropSystem,grid:FlexContacts,crab:Crab,tips:readonly Tip[],partners:readonly Crab[]){
    let dist=boxGap(this.box,crab.x,crab.y,crab.z), reach=crab.radius;
    for(const c of partners){
      dist=Math.min(dist,boxGap(this.box,c.x,c.y,c.z));
      reach=Math.max(reach,c.radius);
    }
    let moved=false;
    for(const pin of this.pins) if(pin.update){
      pin.update(pin.at);
      if(length(pin.at,this.pos[pin.i])>.0005) moved=true;
    }
    if(this.held || moved) this.wake();
    const tier=simTier(dist,this.held||moved);
    // 活動時はまとめて8刻み解かず毎回2刻み。休止中は分散して外力だけ調べる。
    if(this.sleeping) {
      if(!this.clock.step(dt,!this.visible&&dist>2?2:tier,this.pos.length,frame)) return;
      const r=this.bulb?this.radius+.144:this.radius,cy=crab.y+crab.radius;
      let hit=false;
      if(dist<reach || tips.length) for(const p of this.pos){
        if(partners.some(c=>Math.hypot(p[0]-c.x,p[1]-c.y-c.radius,p[2]-c.z)<r+c.radius-.002)){hit=true;break;}
        const dx=p[0]-crab.x,dy=p[1]-cy,dz=p[2]-crab.z;
        if(dx*dx+dy*dy+dz*dz<(r+crab.radius-.002)**2){hit=true;break;}
        for(const t of tips) if(length(p,t.p)<r+t.r-.002){hit=true;break;}
        if(hit) break;
      }
      // 支持・流速が変わった場合だけ起こす。毎秒の強制再始動はしない。
      const checks=Math.ceil(this.pos.length/24);
      for(let j=0;j<checks && !hit;j++){
        const i=this.probe++%this.pos.length;
        if(this.fixed[i]) continue;
        const p=this.pos[i],x=p[0],y=p[1],z=p[2],f=this.flow;
        const d=w.staticContactSolid(x,y,z);
        const wet=y<w.waterLevelAt(x,y,z);
        if(wet) w.flowAt(x,y,z,f);
        hit=Math.abs(Math.min(d,r+.04)-this.environment[i])>.008 ||
          Math.abs((wet?1+Math.hypot(f.vx,f.vy,f.vz):0)-this.wet[i])>.015 ||
          Math.abs(grid.clearance(p,r,props)-this.clearance[i])>.004;
      }
      if(!hit) return;
      this.wake();
      for(const plane of this.planes) plane.age=32;
      for(const plane of this.mids) plane.age=32;
    }
    this.clock.acc=0;
    const step=this.clock.step(dt,0,this.pos.length,frame);
    this.advanced=step;
    for(let i=0;i<this.pos.length;i++) copy(this.before[i],this.pos[i]);
    this.elapsed=Math.min(.1,this.elapsed+step);
    for(const g of this.grips) if(g.held && this.rows===1) g.limitReach(step);
    while(this.elapsed>=H-1e-8){
      this.elapsed-=H;
      for(const pin of this.pins) { copy(this.pos[pin.i],pin.at); copy(this.prev[pin.i],pin.at); pin.load.fill(0); }
      this.predict(w,H);
      if(this.rows===1 && this.mat.memory) this.relaxLine();
      const passes=this.held?8:tier===2 && !this.visible?3:4;
      for(let it=0;it<passes;it++){
        for(const g of this.grips) if(g.held) g.constrain(passes);
        const n=this.edges.length;
        for(let i=0;i<n;i++) this.solve(this.edges[it%2?n-1-i:i]);
      }
      if(this.rows===1) {
        // 長い自重区間でも局所的に伸び過ぎた辺にだけ追加の反復を割り当てる。
        for(let pass=0;pass<3;pass++) {
          let changed=false;
          for(let j=0;j<this.edges.length;j++){
            const e=this.edges[pass%2?this.edges.length-1-j:j];
            if(e.bend) continue;
            const a=this.pos[e.a],b=this.pos[e.b],x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];
            if(x*x+y*y+z*z<=e.rest*e.rest*(1.012+this.mat.stretch)**2) continue;
            this.solve(e);
            changed=true;
          }
          if(!changed) break;
        }
        this.midContact(w);
      }
      for(let i=0;i<this.pos.length;i++) if(!this.fixed[i]){
        this.contact(i,w,props,grid,crab,tips,partners);

      }
      this.tension=0;
      for(const pin of this.pins){
        const force=Math.hypot(...pin.load);
        this.tension=Math.max(this.tension,force);
        const end=pin.body;
        if(!end || end.fixed || force<.15 || (!props.props.includes(end)&&!props.compounds.has(end))) continue;
        const pr=props.assembly.get(end)??end;
        // 接地した接続先が静止摩擦で支えられる弱い残留張力では、休止時計を毎刻み戻さない。
        // 把持・固定具の移動・浮上時は従来通り力を伝える。水中重量を保守的な下限とする。
        if(!this.held && !moved && !pr.held && !pr.field && pr.contact &&
           Math.hypot(...pr.v)<PROP_TUNE.restSpeed){
          const load=pr.mass*Math.min(PROP_TUNE.gAir,pr.spec.sinkG*PROP_TUNE.sink)-Math.max(0,pin.load[1]);
          if(Math.hypot(pin.load[0],pin.load[2])<.8*pr.spec.mu*PROP_TUNE.mu*load) continue;
        }
        const k=Math.min(1,12/force)*H/pr.mass;
        for(let c=0;c<3;c++) pr.v[c]+=pin.load[c]*k;
        pr.wake();
      }
    }
    this.bounds();
  }
  finish(w:AquariumWorld,grid:FlexContacts,props:PropSystem) {
    if(this.paired) {
      // 接触の押し分けは長さ制約の後。短い辺の片端だけが動いた場合は、速度を足さずに張りを配る。
      if(this.rows===1 && this.held) for(let pass=0;pass<3;pass++){
        let changed=false;
        for(let j=0;j<this.edges.length;j++){
          const e=this.edges[pass%2?this.edges.length-1-j:j];
          if(e.bend) continue;
          const a=this.pos[e.a],b=this.pos[e.b],d=length(a,b),limit=e.rest*(1.02+this.mat.stretch);
          if(d<=limit) continue;
          const x=(b[0]-a[0])/d,y=(b[1]-a[1])/d,z=(b[2]-a[2])/d;
          const u=+!this.blocked(e.a,x,y,z),v=+!this.blocked(e.b,-x,-y,-z);
          if(!u && !v) continue;
          const t=(d-limit)/(d*(u+v));
          for(let k=0;k<3;k++){
            const step=(b[k]-a[k])*t;
            a[k]+=u*step;this.prev[e.a][k]+=u*step;
            b[k]-=v*step;this.prev[e.b][k]-=v*step;
          }
          changed=true;
        }
        if(!changed) break;
      }
      this.bounds();this.paired=false;
    }
    if(!this.advanced) return;
    this.since+=this.advanced;
    this.advanced=0;
    if(this.since<.2) return;
    this.lastChange=0;
    for(let i=0;i<this.pos.length;i++){
      this.lastChange=Math.max(this.lastChange,length(this.pos[i],this.checkpoint[i]));
      copy(this.checkpoint[i],this.pos[i]);
    }
    this.rest=!this.held && this.lastChange<.014 ? this.rest+this.since:0;
    this.since=0;
    if(this.rest>.45) {
      this.sleeping=true;
      for(let i=0;i<this.pos.length;i++){
        const p=this.pos[i];
        copy(this.prev[i],p); copy(this.before[i],p);
        if(!this.fixed[i]) {
          this.environment[i]=Math.min(w.staticContactSolid(p[0],p[1],p[2]),this.radius+.04);
          this.clearance[i]=grid.clearance(p,this.radius,props);
        }
      }
    }
  }
}

export class FlexGrip implements GrabCreature {
  get thinLine(){return this.body.rows===1}
  get pair():FlexGrip{return this.body.grips[this.body.grips[0]===this?1:0]}
  readonly p=vec();
  get bonus(){return this.thinLine ? .035 : 0}
  readonly slow=.55;
  readonly touchSound='soft' as const;
  readonly target=vec();
  private readonly link=sample();
  private readonly force=vec();
  private budget=0;
  private limit=0;
  held=false;
  anchored=false;
  constructor(readonly body:FlexBody){}
  get name(){ return this.body.label; }
  get grip(){ return clawGrip(); }
  get soft(){ return 1-this.body.mat.hardness*.75; }
  get mass(){ return this.anchored ? undefined : this.body.mat.mass; }
  get rb(){
    const b=this.body,g=this.link;
    return b.bulb && g ? (1-g.t)*b.radiusAt(g.a)+g.t*b.radiusAt(g.b) : b.radius;
  }
  get bulbGrip(){return this.held && this.body.bulb &&
    Math.max(this.body.bulbWeight(this.link.a),this.body.bulbWeight(this.link.b))>.2}
  thick(){ return this.body.layers>1 ? .08 : 2*this.rb; }
  grabbable(){ return this.body.enabled; }
  nearest(from:readonly number[],gap=Infinity){
    const b=this.body;
    if(boxGap(b.box,from[0],from[1],from[2])>1.5 || (b.rows===1 && Math.min(.06,this.thick()*(1-.6*this.soft))>gap)) return null;
    const s=b.closest(from[0],from[1],from[2]);
    if(this.pair.held && length(this.pair.gripPoint(),s.p)<.06)return null;
    return {p:[...s.p] as V3,d:Math.max(0,s.d),radius:b.bulb?length(from,s.p)-s.d:b.radius};
  }
  aim(at:readonly number[]){
    this.body.closest(at[0],at[1],at[2],this.link);
    copy(this.target,this.gripPoint());
  }
  gripPoint(){
    const {a,b,c,t,w}=this.link,p=this.body.pos;
    for(let i=0;i<3;i++) this.p[i]=p[a][i]*(1-t-w)+p[b][i]*t+p[c][i]*w;
    return this.p;
  }
  onGrab(){ this.held=true; this.body.wake(); }
  compression=0;
  onRelease(){ this.compression=0;this.held=this.anchored=false; this.body.wake(); }
  stepHeld(dt:number,a0:readonly number[],a1:readonly number[]){
    const b=this.body,p=this.gripPoint(),m=b.mat;
    // 軟質チューブの内腔。弱く握れば流れを残して持ち替えられる。
    this.compression=clamp(HOLD_CTX.friction/12,0,1);
    const limit=this.limit=Math.min(HOLD_CTX.arm,HOLD_CTX.friction*(.5+m.friction));
    const raw=clawSpring(a1[0]-p[0],a1[1]-p[1],a1[2]-p[2],0,0,0,m.mass,limit,this.force);
    copy(this.target,a1);
    this.budget=limit*H*H/(m.mass/Math.min(8,b.pos.length));
    this.anchored=b.pins.length>0 && (b.tension>limit*.45 || raw>limit);
    return {force:this.force,over:raw/this.grip,tugOver:0,stretch:length(a1,p),done:false};
  }
  // 長い区間は局所的な緩和だけでは張力が届くまでに伸びる。把持点から左右の
  // 次の固定点までの弧長で到達範囲を制限し、動く接続先へは腕の力を上限に力積を渡す。
  limitReach(dt:number) {
    const b=this.body,{a,t}=this.link,u=b.arc[a]+t*(b.arc[a+1]-b.arc[a]);
    let left:Pin|undefined,right:Pin|undefined;
    for(const pin of b.pins){
      if(b.arc[pin.i]<=u) left=pin;
      if(b.arc[pin.i]>=u){right=pin;break;}
    }
    if(left) this.limitPin(left,u,dt);
    if(right && right!==left) this.limitPin(right,u,dt);
  }
  private limitPin(pin:Pin,u:number,dt:number) {
    const b=this.body,p=this.target,at=pin.at,pr=pin.body;
    const l=Math.abs(b.arc[pin.i]-u)*(1+b.mat.stretch*.35),d=length(p,at);
    if(d<=l) return;
    const fraction=(d-l)/d;
    const x=(p[0]-at[0])*fraction,y=(p[1]-at[1])*fraction,z=(p[2]-at[2])*fraction;
    // 取っ手周りの接触補正だけで扉を開けない。鋏から次の固定点まで張った分だけ渡す。
    if(pin.pull){
      const k=Math.min(this.limit,Math.hypot(...this.force),SPRING_K*(d-l))/(d-l);
      pin.pull[0]+=x*k;pin.pull[1]+=y*k;pin.pull[2]+=z*k;
    }
    if(pr && !pr.fixed){
      // 手に残る反力から同じ区間の局所制約で伝えた分を引き、二重に加速しない。
      const pull=Math.max(0,Math.min(this.limit,Math.hypot(...this.force))-Math.hypot(...pin.load));
      const k=pull*dt/(pr.mass*(d-l));
      pr.v[0]+=x*k;pr.v[1]+=y*k;pr.v[2]+=z*k;
      if(pull>0) pr.wake();
    } else this.anchored=true;
    p[0]-=x; p[1]-=y; p[2]-=z;
  }
  constrain(passes:number) {
    const body=this.body,p=this.gripPoint(),s=this.link;
    const wa=body.fixed[s.a]?0:1-s.t-s.w,wb=body.fixed[s.b]?0:s.t,wc=body.fixed[s.c]?0:s.w;
    const den=wa*wa+wb*wb+wc*wc;
    if(den<.01) return;
    if(body.layers===2){
      // つまんだ列だけを押し縮める。解放後は斜材と厚みのばねで戻る。
      const n=body.rows*body.cols,i=(wa>=wb && wa>=wc?s.a:wb>=wc?s.b:s.c)%n;
      const bot=body.pos[i],top=body.pos[i+n];
      const l=length(bot,top),goal=body.mat.thickness*(.58+.4*body.mat.hardness);
      if(l>goal){
        const k=.22*(1-goal/l);
        for(let c=0;c<3;c++){
          const v=(top[c]-bot[c])*k;
          if(!body.fixed[i]) bot[c]+=v;
          top[c]-=v;
        }
      }
    }
    const scale=Math.min(.43,this.budget/(passes*(length(p,this.target)||1)))/den;
    for(let c=0;c<3;c++){
      const q=(this.target[c]-p[c])*scale;
      body.pos[s.a][c]+=q*wa; body.pos[s.b][c]+=q*wb; body.pos[s.c][c]+=q*wc;
    }
  }
}

/** 取り付けたろ材や張り地をつまむ。土台への反力は固定した把持点と同じ扱い。 */
export class SurfaceGrip implements GrabCreature {
  readonly manualOnly=true;
  readonly bonus=0;
  readonly anchored=true;
  readonly rb=.04;
  readonly soft=.78;
  readonly p=vec();
  private top?:SoftTop;
  private force=vec();
  constructor(private tops:SoftTop[]){}
  get name(){ return this.top?.label ?? '柔らかい表面'; }
  get grip(){ return clawGrip(); }
  grabbable(){ return true; }
  private pick(from:readonly number[]){
    const x=from[0],y=from[1],z=from[2];
    let best=.36,top:SoftTop|undefined;
    for(const t of this.tops){
      if(!t.contains(x,z)) continue;
      const d=Math.abs(y-t.height(x,z));
      if(d<best){best=d;top=t;}
    }
    return top;
  }
  nearest(from:readonly number[]){
    const t=this.pick(from);
    if(!t) return null;
    const y=t.height(from[0],from[2]);
    return {p:vec(from[0],y,from[2]),d:Math.abs(y-from[1])};
  }
  aim(at:readonly number[]){ this.top=this.pick(at); copy(this.p,at); }
  gripPoint(){
    if(this.top) this.p[1]=this.top.height(this.p[0],this.p[2]);
    return this.p;
  }
  onGrab(){ this.gripPoint(); }
  onRelease(){ this.top=undefined; }
  stepHeld(dt:number,a0:readonly number[],a1:readonly number[]){
    const p=this.gripPoint();
    const raw=clawSpring(a1[0]-p[0],a1[1]-p[1],a1[2]-p[2],0,0,0,1,HOLD_CTX.arm,this.force);
    this.top?.press(p[0],p[2],.52,Math.min(HOLD_CTX.friction,2+raw));
    return {force:this.force,over:raw/this.grip,tugOver:0,stretch:length(a1,p),done:false};
  }
}
