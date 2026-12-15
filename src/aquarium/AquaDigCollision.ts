import { Triangle, Vector3 } from 'three';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { DIG, type DigField } from './AquariumDig';

type Chunk = { pos: Float32Array; index: Uint32Array; bounds: Float32Array; rows: Map<number, number[]> };
const ROW = DIG.chunk / 4;

/** 掘削の CSG は内外を表せるが、空洞の重なりでは最も近い表面までの距離を小さく見積もる。 */
export class AquaDigCollision {
  private readonly chunks = new Map<number, Chunk>();
  private readonly point = new Vector3();
  private readonly closest = new Vector3();
  private readonly triangle = new Triangle();

  constructor(private readonly dig: DigField) {}

  prepare(mesh: TriMesh): Chunk {
    const { pos, index } = mesh;
    const rows = new Map<number, number[]>();
    const bounds = new Float32Array(index.length * 2);
    for (let k = 0; k < index.length; k += 3) {
      const offset = k * 2;
      for (let axis = 0; axis < 3; axis++) {
        const a = pos[3 * index[k] + axis], b = pos[3 * index[k + 1] + axis], c = pos[3 * index[k + 2] + axis];
        bounds[offset + axis] = Math.min(a, b, c);
        bounds[offset + axis + 3] = Math.max(a, b, c);
      }
      for (let row = Math.floor(bounds[offset + 1] / ROW); row <= Math.floor(bounds[offset + 4] / ROW); row++) {
        const list = rows.get(row);
        if (list) list.push(k);
        else rows.set(row, [k]);
      }
    }
    return { pos, index, bounds, rows };
  }

  commit(id: number, chunk: Chunk) {
    this.chunks.set(id, chunk);
  }

  // 高さ差×法線Yは坂の端で不連続になる。造成した急斜面だけ、描画と同じ対角線で
  // 分けた隣の格子面も接触候補にする。頂点配列は世界の高さ場をそのまま参照。
  private steep?:Uint8Array;
  markSlopes(height:Float32Array,nx:number,nz:number,cell:number){
    const flags=this.steep=new Uint8Array(height.length);
    for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){
      const k=j*nx+i,a=height[k],b=height[k+1],c=height[k+nx],d=height[k+nx+1];
      if(Math.max(a,b,c,d)-Math.min(a,b,c,d)<1.5*cell)continue;
      for(let v=Math.max(0,j-4);v<=Math.min(nz-1,j+4);v++)
        flags.fill(1,v*nx+Math.max(0,i-4),v*nx+Math.min(nx,i+5));
    }
  }

  slopeDistance(x:number,y:number,z:number,d:number,h:Float32Array,nx:number,nz:number,s:number){
    if(!this.steep)return d;
    const u=x-this.dig.tank.minX,v=z-this.dig.tank.minZ;
    const i=Math.floor(u/s),j=Math.floor(v/s);
    if(i<0||j<0||i>=nx-1||j>=nz-1||!this.steep[j*nx+i])return d;
    const p=this.point.set(u,y,v),t=this.triangle;
    let best=.65**2;
    for(let b=Math.max(0,j-4);b<=Math.min(nz-2,j+4);b++){
      const z0=b*s,dz=Math.max(0,z0-v,v-z0-s);
      if(dz*dz>=best)continue;
      for(let a=Math.max(0,i-4);a<=Math.min(nx-2,i+4);a++){
        const x0=a*s,dx=Math.max(0,x0-u,u-x0-s);
        const planar=dx*dx+dz*dz;
        if(planar>=best)continue;
        const k=b*nx+a,y0=h[k],y1=h[k+1],y2=h[k+nx],y3=h[k+nx+1];
        const dy=Math.max(0,Math.min(y0,y1,y2,y3)-y,y-Math.max(y0,y1,y2,y3));
        if(planar+dy*dy>=best)continue;
        t.a.set(x0,y0,z0);t.b.set(x0+s,y1,z0);t.c.set(x0+s,y3,z0+s);
        best=Math.min(best,p.distanceToSquared(t.closestPointToPoint(p,this.closest)));
        t.b.set(x0,y2,z0+s);
        best=Math.min(best,p.distanceToSquared(t.closestPointToPoint(p,this.closest)));
      }
    }
    return Math.sign(d)*(best===.65**2?Math.max(.65,Math.abs(d)):Math.sqrt(best));
  }

  hasChunk(x: number, z: number): boolean {
    return this.chunks.has(this.dig.chunkId(this.dig.ci(x), this.dig.cj(z)));
  }

  /** 描画メッシュの近傍だけを調べる。未編集区画の奥には距離を広げない。 */
  refine(d: number, x: number, y: number, z: number, reach: number): number {
    const limit = reach + 0.025;
    let best = limit * limit;
    const i0 = this.dig.ci(x - limit), i1 = this.dig.ci(x + limit);
    const j0 = this.dig.cj(z - limit), j1 = this.dig.cj(z + limit);
    const row0 = Math.floor((y - limit) / ROW), row1 = Math.floor((y + limit) / ROW);
    const p = this.point.set(x, y, z), tri = this.triangle;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const bx = this.dig.tank.minX + i * DIG.chunk, bz = this.dig.tank.minZ + j * DIG.chunk;
      const dx = Math.max(bx - x, 0, x - bx - DIG.chunk);
      const dz = Math.max(bz - z, 0, z - bz - DIG.chunk);
      const bound = dx * dx + dz * dz;
      if (bound > best) continue;
      const chunk = this.chunks.get(this.dig.chunkId(i, j));
      if (!chunk) {
        best = bound;
        continue;
      }
      const { pos, index, bounds } = chunk;
      for (let row = row0; row <= row1; row++) {
        const list = chunk.rows.get(row);
        if (!list) continue;
        for (const k of list) {
          const offset = k * 2;
          const tx = Math.max(bounds[offset] - x, 0, x - bounds[offset + 3]);
          const ty = Math.max(bounds[offset + 1] - y, 0, y - bounds[offset + 4]);
          const tz = Math.max(bounds[offset + 2] - z, 0, z - bounds[offset + 5]);
          if (tx * tx + ty * ty + tz * tz > best) continue;
          tri.a.fromArray(pos, 3 * index[k]);
          tri.b.fromArray(pos, 3 * index[k + 1]);
          tri.c.fromArray(pos, 3 * index[k + 2]);
          const distance = p.distanceToSquared(tri.closestPointToPoint(p, this.closest));
          if (distance < best) best = distance;
        }
      }
    }
    // Surface Nets の格子で丸まる縁の分だけ余裕を取る。SDF 本来の接触面は残す。
    return Math.max(d, Math.sqrt(best) - 0.025);
  }
}
