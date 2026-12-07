import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import type { V3 } from './AquaGrab';

export function amphibianMesh() {
  const mb = new MeshBuilder();
  function join(a: number[], b: number[]) {
    for (let j=0; j<a.length; j++) {
      const k=(j+1)%a.length;
      mb.triByNormals(a[j],a[k],b[k]); mb.triByNormals(a[j],b[k],b[j]);
    }
  }
  function tube(path: V3[], radii: number[], mask: number, weights: number[], color: V3, facets=5) {
    let prev: number[]=[];
    path.forEach((p,i) => {
      const a=path[Math.max(0,i-1)], b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2], flat=Math.hypot(dx,dz)||1, len=Math.hypot(dx,dy,dz)||1;
      const ring: number[]=[];
      for (let j=0;j<facets;j++) {
        const c=Math.cos(j*2*Math.PI/facets),s=Math.sin(j*2*Math.PI/facets);
        const nx=c*dz/flat-s*dx*dy/(flat*len), ny=s*flat/len, nz=-c*dx/flat-s*dz*dy/(flat*len);
        ring.push(mb.vertex(p[0]+radii[i]*nx,p[1]+radii[i]*ny,p[2]+radii[i]*nz,nx,ny,nz,...color,mask,weights[i]));
      }
      if (prev.length) join(prev,ring);
      prev=ring;
    });
  }
  return { mb, join, tube };
}
