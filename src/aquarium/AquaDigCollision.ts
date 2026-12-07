import { Triangle, Vector3 } from 'three';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { DIG, type DigField } from './AquariumDig';
import { TANK } from './aquaConst';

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
      const bx = TANK.minX + i * DIG.chunk, bz = TANK.minZ + j * DIG.chunk;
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
