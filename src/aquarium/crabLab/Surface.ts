import { Vector3 } from 'three';
import type { Scan } from './Scan';
import { MeshBuilder } from '../../render/pixelmesh/MeshBuild';

export type Point = [number,number,number];
// 中心、断面の二つの半径、色。各リングで形と材色を独立に決める。
export type Ring = [...Point,number,number,number];
const tau = 2*Math.PI;

export function tint(a:number,b:number,k:number) {
  k = Math.max(0,Math.min(1,k));
  const channel = (s:number) => Math.round(((a>>s)&255)*(1-k)+((b>>s)&255)*k);
  return channel(16)<<16 | channel(8)<<8 | channel(0);
}

export class Surface {
  private builder = new MeshBuilder();
  bone = 0;
  constructor(readonly scan?:Scan){}

  // 断面間も周方向も実際の接線から法線を作る。両端は極を共有する。
  skin(rings:Vector3[][], colors:number[][], start:Vector3, end:Vector3, patch?:number) {
    if(patch!==undefined) this.scan?.transfer(patch,rings,colors,this.builder.vertexCount);
    const seam=patch!==undefined && this.scan?.photo;
    const n = rings[0].length;
    const vertex = (p:Vector3, normal:Vector3, c:number) =>
      this.builder.vertex(p.x,p.y,p.z,normal.x,normal.y,normal.z,c>>16,c>>8&255,c&255,1,0,this.bone);
    const center = (ring:Vector3[]) => ring.reduce((p,q)=>p.add(q),new Vector3()).divideScalar(n);
    const cap = (p:Vector3,i:number) => vertex(p,p.clone().sub(center(rings[i])).normalize(),colors[i][0]);
    const a = cap(start,0), b = cap(end,rings.length-1);
    let prev = Array<number>(n).fill(a);
    rings.forEach((ring,i)=>{
      const point = (p:Vector3,j:number)=>{
        const u = ring[(j+1)%n].clone().sub(ring[(j+n-1)%n]);
        const v = (rings[i+1]?.[j]??end).clone().sub(rings[i-1]?.[j]??start);
        const normal = u.cross(v).normalize();
        return vertex(p,normal,colors[i][j]);
      };
      const next=ring.map(point);
      if(seam) next.push(point(ring[0],0));
      for(let j=0;j<n;j++) {
        const k=seam?j+1:(j+1)%n;
        if(i) this.builder.triByNormals(prev[j],prev[k],next[j]);
        this.builder.triByNormals(next[j],i?prev[k]:a,next[k]);
        if(i===rings.length-1) this.builder.triByNormals(next[j],next[k],b);
      }
      prev=next;
    });
  }

  sweep(rows:Ring[], n=10, axis:Point=[0,1,0], parallelZ=false, patch?:number) {
    const path=rows.map(r=>new Vector3(r[0],r[1],r[2]));
    const along=(i:number)=>path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
    const rings=rows.map((r,i)=>{
      const d=parallelZ?new Vector3(0,0,1):along(i);
      const u=new Vector3(...axis).cross(d).normalize(), v=d.cross(u);
      return Array.from({length:n},(_,j)=>path[i].clone()
        .addScaledVector(u,r[3]*Math.cos(j*tau/n)).addScaledVector(v,r[4]*Math.sin(j*tau/n)));
    });
    const pole=(i:number,sign:number)=>path[i].clone().addScaledVector(along(i),sign*Math.min(rows[i][3],rows[i][4])*.55);
    this.skin(rings,rows.map(r=>Array(n).fill(r[5])),pole(0,-1),pole(path.length-1,1),patch);
  }

  oval(x:number,y:number,z:number,w:number,h:number,d:number,c:number,n=10) {
    const rows:Ring[]=[];
    const steps=Math.max(4,Math.floor(n*.55));
    for(let j=0;j<steps;j++) {
      const a=Math.PI*((j+.5)/steps-.5);
      rows.push([x,y,z+d*Math.sin(a),w*Math.cos(a),h*Math.cos(a),c]);
    }
    this.sweep(rows,n);
  }
  finish(){return this.builder.finish(true);}
}
