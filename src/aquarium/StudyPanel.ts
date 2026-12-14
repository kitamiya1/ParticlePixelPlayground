import type { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { bytes, type Point } from './StudyParts';
import { blend } from './StudySurface';

// 板金・樹脂・木の板の角だけを内側に丸める。板の外寸と可動部の境界は元のまま。
export function trimmedPanel(m:MeshBuilder,lo:Point,hi:Point,color:number,wood:boolean,mm=1,soft=false){
  const span=hi.map((x,i)=>x-lo[i]);
  const r=Math.min((soft?39:wood?2.2:1.45)*mm,Math.min(...span)*(soft?.4:.2),Math.max(...span)*.08);
  const axis=span.map((d,i)=>{
    const a=lo[i],b=hi[i],s=r/Math.sqrt(2);
    const steps=soft?Math.min(26,Math.ceil(d/(47*mm))):wood?Math.max(1,Math.min(12,Math.round(d/(34*mm)))):1;
    return [a,a+r-s,...Array.from({length:steps+1},(_,k)=>a+r+(d-2*r)*k/steps),b-r+s,b];
  });
  const long=span.indexOf(Math.max(...span));
  for(let face=0;face<3;face++)for(const side of [-1,1]){
    const u=(face+1)%3,v=(face+2)%3,step=axis[v].length;
    for(let i=0;i<axis[u].length;i++)for(let j=0;j<step;j++){
      const p:Point=[0,0,0];
      p[face]=side<0?lo[face]:hi[face];p[u]=axis[u][i];p[v]=axis[v][j];
      const core=p.map((x,k)=>Math.max(lo[k]+r,Math.min(hi[k]-r,x)));
      const n=p.map((x,k)=>x-core[k]) as Point;
      const k=r/Math.hypot(...n);
      const q=core.map((x,i)=>x+n[i]*k) as Point;
      const a=(q[long]-lo[long])/mm,b=(q[(long+1)%3]-lo[(long+1)%3]+q[(long+2)%3]-lo[(long+2)%3])/mm;
      if(soft){
        const x=(q[0]-lo[0])/span[0],z=(q[2]-lo[2])/span[2],h=(q[1]-lo[1])/span[1];
        const quilt=Math.max(0,Math.cos(27*x+2*z))**8+Math.max(0,Math.cos(39*z-3*x))**8;
        q[1]-=h*r*(.14*quilt+.06*(1+Math.sin(11*x+15*z)));
        q[0]+=Math.sin(6*h+18*z)*r*.044;
      }
      const grain=soft?.066*Math.cos(a*.017+b*.083):wood?.077*Math.sin(.42*b+.57*Math.cos(a*.013))+.044*Math.cos(.89*b+.007*a):0;
      const tint=blend(color,grain>0?0xffe8bc:0x381d14,Math.abs(grain));
      const t=m.vertex(...q,...n,...bytes(tint),1,.15);
      if(i&&j){m.triByNormals(t-step-1,t-1,t);m.triByNormals(t-step-1,t,t-step);}
    }
  }
}
