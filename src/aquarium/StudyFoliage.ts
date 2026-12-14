import type { Assembly } from './StudyHousehold';
import type { Point } from './StudyParts';
import { blend, filament, sheet, type Sheet } from './StudySurface';

const sin=Math.sin,pi=Math.PI;
const pulse=(x:number,c:number,w:number)=>Math.max(0,1-Math.abs(x-c)/w);

// コナラの倒卵形の葉。葉柄を含めて100 mm。葉脈の終点と鋸歯を同じ間隔に置く。
export function oakLeaf(b:Assembly) {
  const centre=(t:number)=>2.4*sin(5*t)-1.1*sin(8*t);
  const span=(t:number,s:number)=>{
    const q=t*12+(s>0?.25:0);
    const tooth=q-Math.floor(q);
    const tear=s>0?pulse(t,.61,.029)*.39+pulse(t,.32,.02)*.12:pulse(t,.78,.035)*.21;
    return .12+Math.pow(Math.max(0,sin(pi*t)),.77)*(14+11*t)*(1+.06*sin(16*t+s*3)+.079*tooth-tear);
  };
  const height=(t:number,u:number)=>1.2+7*sin(t*pi)+6*t**8+Math.min(1,12*t,12*(1-t))*(u*(2.3*sin(8*t)-1)
    +u*u*(4+2.6*sin(12*t+u)+3*t)+u**6*(2.2*sin(26*t+u)+1.3*sin(53*t)))+.081*sin(75*t-6*Math.abs(u));
  const at:Sheet=(t,u)=>[11+89*t,height(t,u),centre(t)+u*span(t,u)];
  const colour=(t:number,u:number,side:number)=>{
    const v=Math.abs(u),x=89*t,z=20*u;
    const grain=sin(2.73*x+17*z)*sin(.62*x-z*2);
    const stain=sin(.2*x+sin(z*.4))+sin(.39*z+.08*x)+.5*sin(.68*x+.93*z);
    let c=blend(0x69361a,0xca8331,.62+.21*stain+.11*grain-.36*v**6);
    if(side<0)c=blend(c,0xceb378,.38);
    if(stain+grain*.52<-1.73)c=blend(c,0x432219,.68);
    return blend(c,0x51270f,v>.96?.57:0);
  };
  sheet(b.mb,144,32,at,.23,colour);
  const vein=(t:number,u:number):Point=>{const p=at(t,u);p[1]+=.135;return p;};
  filament(b.mb,t=>vein(t,0),96,.63,.09,t=>blend(0xc39658,0x955622,t),0,8);
  for(const s of [-1,1])for(let j=2;j<=11;j++){
    const tip=(j-(s>0?.25:0)-.02)/12,start=tip-.095-.045*sin(pi*tip);
    const path=(f:number)=>start+(tip-start)*(.74*f+.26*f*f);
    filament(b.mb,f=>vein(path(f),s*f),28,.29,.071,f=>blend(0xe4b26a,0x986032,f));
    for(const a of [.35,.59])filament(b.mb,f=>vein(path(a+.24*f)+.039*f,s*(a+.24*f)),7,.085,.027,()=>0xc08441);
  }
  b.rod([.85,1,0],[11.5,1.4,0],.85,.64,0x895729);
  b.panels.push({bone:0,box:{min:[10,-2,-30],max:[101,26,30]},sdf:(x,y,z)=>{
    const t=Math.max(0,Math.min(1,(x-11)/89)),v=z-centre(t),r=span(t,v);
    return Math.max(11-x,x-100,Math.abs(v)-r,Math.abs(y-height(t,Math.max(-1,Math.min(1,v/r))))-.47);
  }});
}

export function fern(b:Assembly,size:number) {
  for(let j=0;j<6;j++){
    const a=pi*j/3,dx=Math.cos(a),dz=sin(a);
    const stem=(t:number):Point=>[dx*t*size*145,size*(250*t-147*t*t),dz*t*size*145];
    for(let i=1;i<=18;i++){
      const t=i/18,p=stem(t);
      b.rod(stem((i-1)/18),p,1.36-.8*t,1.31-.8*t,0x72893e);
      if(i<3)continue;
      const len=size*(4+18*sin(pi*t)**.7);
      for(const s of [-1,1]){
        const at:Sheet=(f,u)=>{
          const along=f*(5+4*t)+u*(.17+3.55*sin(pi*f)**.6)*(1+.09*sin(34*f));
          const out=s*len*f;
          return [p[0]+dx*along-dz*out,p[1]+f*5+1.3*sin(4*f)+u*u*.91,p[2]+dz*along+dx*out];
        };
        sheet(b.mb,10,4,at,.27,(f,u,side)=>blend(side>0?0x295839:0x548342,0x9fbc53,
          (u===0?.53:.07)+.24*f+.13*sin(i*6.7+j)));
        const tip=at(1,0);
        const min=p.map((x,k)=>Math.min(x,tip[k])-5) as Point,max=p.map((x,k)=>Math.max(x,tip[k])+5) as Point;
        b.panels.push({bone:0,box:{min,max},sdf:(x,y,z)=>{
          const f=Math.max(0,Math.min(1,((z-p[2])*dx-(x-p[0])*dz)*s/len));
          const q=at(f,0);
          return Math.max(Math.abs(y-q[1]-.45)-.63,Math.hypot(x-q[0],z-q[2])-.32-3.55*sin(pi*f)**.6);
        }});
      }
    }
  }
}
