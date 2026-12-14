import { blend, filament, sheet, type Sheet } from './StudySurface';
import type { StudyParts, Point } from './StudyParts';

const lerp=(a:Point,b:Point,t:number)=>a.map((v,i)=>v+(b[i]-v)*t) as Point;
const dark=0x211a1a;

// 節ごとに外骨格の色を変え、転節と跗節の先を分ける。毛・棘は脚と同じ骨に載せる。
export function walkingLeg(b:StudyParts,hip:Point,knee:Point,ankle:Point,toe:Point,
  r:number,color:number,bone:number,spider=false,jumping=false) {
  const s=Math.sign(hip[2]), light=blend(color,0xd89758,.31);
  const coxa=lerp(hip,knee,.22),base=lerp(hip,knee,.31),shin=lerp(knee,ankle,.21);
  const span=(a:Point,c:Point,start:number,end:number,tint:number,n=5)=>
    filament(b.mb,t=>lerp(a,c,t),n,start,end,t=>blend(tint,dark,t>.87?.58:.19*Math.cos(t*7)+.21),bone,8);
  b.oval(hip,[1.24*r,r,1.2*r],color);
  span(hip,coxa,r*1.1,r*.95,light);
  span(coxa,base,r*.87,r*.76,dark);
  span(base,knee,r*(jumping?3.1:1.18),r*(jumping?1.65:.88),color);
  b.oval(knee,[r,r,r],light,bone);
  span(knee,shin,r*.92,r*(spider?1:.73),spider?light:color);
  span(shin,ankle,r*.79,r*.55,color);
  const foot=lerp(ankle,toe,.53);
  foot[1]-=.27*r;
  span(ankle,foot,r*.55,r*.39,spider?light:color);
  span(foot,toe,r*.42,r*.27,dark);
  for(const k of [-1,1])span(toe,[toe[0]+Math.sign(toe[0]-ankle[0])*r*.58,toe[1]-.23*r,toe[2]+s*k*r*.36],.21*r,.05*r,dark,2);
  for(let i=0;i<7;i++){
    const root=lerp(shin,ankle,(i+.3)/8);
    root[2]+=s*r*.49;
    const tip=lerp(root,ankle,.17);
    tip[2]+=s*r*(jumping?1.7:spider?1.12:.89);
    tip[1]+=(i%2?1:-1)*r*.43;
    span(root,tip,r*(jumping?.29:.13),.024*r,spider?0xd5c5a3:light,1);
  }
}

export function wingPair(b:StudyParts,mosquito:boolean){
  for(const s of [-1,1]){
    const bone=s<0?1:2;
    const at:Sheet=(t,u)=>{
      const width=.12+(mosquito?3.6:7.8)*Math.pow(Math.sin(Math.PI*t),.62)*(.5+.8*t);
      return [2-25*t+u*width,20+5*t+1.42*Math.sin(3*t)-.64*u*u, s*(4+(mosquito?28:36)*t+.57*u*width)];
    };
    sheet(b.mb,26,10,at,.13,(t,u)=>blend(0x75969f,0xd0dcd8,.41+.32*Math.sin(4*t+u)+.16*u),bone);
    for(const [u,v,start,end] of [[-.9,-.96,0,1],[-.5,-.48,0,1],[.18,.36,0,.99],[.21,.92,.22,.85],[-.46,.26,.44,.54],[.31,.84,.65,.71],[.9,.93,0,.78]]){
      filament(b.mb,f=>{
        const p=at(start+f*(end-start),u+f*(v-u));p[1]+=.08;return p;
      },15,mosquito?.12:.18,.064,()=>0x526268,bone);
    }
    // 平均棍は翅の後ろ、胸側に固定。
    const tip:Point=[-3,17,9*s];
    b.rod([1,18,3*s],tip,.49,.37,0xa88a54);
    b.oval(tip,[.93,.78,.83],0xc2ac7a);
  }
}

export function feeler(b:StudyParts,a:Point,k:Point,tip:Point,base:number,bone=0){
  const path=(t:number):Point=>{
    const p=lerp(k,tip,t);p[1]+=Math.sin(Math.PI*t)*1.67;return p;
  };
  filament(b.mb,t=>lerp(a,k,t),6,base,base*.66,()=>0x513526,bone,7);
  b.oval(k,[base*.84,base*.84,base*.84],0x35231f,bone);
  filament(b.mb,path,32,.7*base,.23*base,t=>Math.cos(t*Math.PI*16)>.6?0x986243:0x34252a,bone,6);
}
