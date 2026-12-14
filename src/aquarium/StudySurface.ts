// 葉身・翅膜など薄い面。座標を共有した表裏と縁を張り、法線は局所の接線から求める。
import type { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { bytes, type Point } from './StudyParts';

export type Sheet=(t:number,u:number)=>Point;
const sub=(a:Point,b:Point)=>a.map((x,i)=>x-b[i]) as Point;
export function blend(a:number,b:number,k:number) {
  const t=Math.max(0,Math.min(1,k));
  const c=(i:number)=>Math.round(((a>>i)&255)*(1-t)+((b>>i)&255)*t);
  return c(16)*65536+c(8)*256+c(0);
}

export function sheet(m:MeshBuilder,n:number,w:number,at:Sheet,thick:number,
  paint:(t:number,u:number,side:number)=>number,bone=0) {
  const layer=(n+1)*(w+1),start=m.vertexCount;
  function quad(a:number,b:number,c:number,d:number) {
    m.triByNormals(a,b,c);m.triByNormals(a,c,d);
  }
  for(const side of [1,-1])for(let i=0;i<=n;i++)for(let j=0;j<=w;j++){
    const t=i/n,u=j*2/w-1,p=at(t,u);
    const [x,y,z]=sub(at(Math.min(1,t+.002),u),at(Math.max(0,t-.002),u));
    const [a,b,c]=sub(at(t,Math.min(1,u+.002)),at(t,Math.max(-1,u-.002)));
    const nx=b*z-c*y,ny=c*x-a*z,nz=a*y-b*x;
    const k=side/(Math.hypot(nx,ny,nz)||1);
    const v=m.vertex(p[0]+nx*k*thick/2,p[1]+ny*k*thick/2,p[2]+nz*k*thick/2,
      nx*k,ny*k,nz*k,...bytes(paint(t,u,side)),1,.14,bone);
    if(i&&j)quad(v-w-2,v-w-1,v,v-1);
  }
  // 外周の巻き順は表側の辺と逆にする。
  function edge(a:number,b:number){
    a+=start;b+=start;
    m.tri(a,b,b+layer,0,0,0);m.tri(a,b+layer,a+layer,0,0,0);
  }
  for(let i=0;i<n;i++){
    const v=i*(w+1);
    edge(v,v+w+1);edge(v+2*w+1,v+w);
  }
  for(let j=0;j<w;j++){edge(j+1,j);edge(layer-w-1+j,layer-w+j);}
}

// 節間を細く連続させる。方向が変わっても輪の開始点を同じ側に置く。
export function filament(m:MeshBuilder,at:(t:number)=>Point,n:number,r:number,end:number,
  color:(t:number)=>number,bone=0,sides=5) {
  let axis:Point=[0,1,0];
  for(let i=0;i<=n;i++){
    const t=i/n,p=at(t),d=sub(at(Math.min(1,t+.001)),at(Math.max(0,t-.001)));
    const cross=(a:Point,b:Point):Point=>{
      const x=a[1]*b[2]-a[2]*b[1],y=a[2]*b[0]-a[0]*b[2],z=a[0]*b[1]-a[1]*b[0];
      const f=Math.hypot(x,y,z);
      return f?[x/f,y/f,z/f]:[1,0,0];
    };
    const lateral=cross(axis,d);
    axis=cross(d,lateral);
    const radius=r+(end-r)*t,base=m.vertexCount;
    for(let j=0;j<sides;j++){
      const a=2*Math.PI*j/sides;
      const v=axis.map((x,k)=>x*Math.cos(a)+lateral[k]*Math.sin(a)) as Point;
      m.vertex(p[0]+radius*v[0],p[1]+radius*v[1],p[2]+radius*v[2],...v,...bytes(color(t)),1,.14,bone);
      if(i){
        const a=base+j,b=base+(j+1)%sides;
        if(j>0){m.triByNormals(a-1,a,a-sides);m.triByNormals(a-1,a-sides,a-1-sides);}
        if(j===sides-1){m.triByNormals(a,b,b-sides);m.triByNormals(a,b-sides,a-sides);}
      }
    }
    if(i===0||i===n){
      const sign=i?1:-1;
      for(let j=1;j<sides-1;j++)m.tri(base,base+j,base+j+1,sign*d[0],sign*d[1],sign*d[2]);
    }
  }
}
