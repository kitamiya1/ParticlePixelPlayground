import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import { recordRange } from './AquaField';
import { cutDistance, type FractureEvent, type FracturePiece, type FractureSystem } from './AquaFracture';
import type { V3 } from './AquaGrab';
import type { LightGrid } from './AquariumBuild';
import type { AquariumRenderer } from './AquariumRenderer';

function mesh(piece: FracturePiece, light: LightGrid, cell: number) {
  const { body, root, cuts, center, box } = piece;
  const mb = new MeshBuilder();
  const bounds = { min: box.min.map(v => v - cell) as V3, max: box.max.map(v => v + cell) as V3 };
  surfaceNets((x, y, z) => body.field!.sd(x - center[0], y - center[1], z - center[2]), bounds, cell, mb, (x, y, z, nx, ny, nz) => {
    const [wx, wy, wz] = [x + body.home[0] - center[0], y + body.home[1] - center[1], z + body.home[2] - center[2]];
    const fresh = cuts.some(c => Math.abs(cutDistance(c, x, y, z)) < cell * 0.85 && root.sd(x, y, z) < -cell * 0.35);
    const rgb = root.material.color(x, y, z, fresh);
    return mb.vertex(wx, wy, wz, nx, ny, nz, ...rgb, Math.max(0.62, light.sample(wx, wy, wz)), 0.3);
  });
  return mb.finish();
}

export class FractureView {
  readonly stats = { lastMeshMs: 0, maxMeshMs: 0 };

  constructor(private readonly view: AquariumRenderer, private readonly light: LightGrid) {}

  add(piece: FracturePiece, template = false) {
    const { body, center } = piece;
    // 同じ板の破片では格子幅を保ち、分割するたびに解像度が上がるのを防ぐ。
    const cell = Math.max(0.027, piece.root.grain * 0.91);
    const fine = mesh(piece, this.light, cell);
    const coarse = mesh(piece, this.light, cell * 2.1);
    this.view.addFractureMesh(body.id, fine, coarse, body.home, center, template);
    if (template) recordRange(body.id, `body:${body.id}`, 0, fine.index.length);
  }

  split(event: FractureEvent) {
    const t = performance.now();
    this.view.removeFractureMesh(event.old.body.id);
    for (const p of event.pieces) this.add(p);
    this.view.digFx.chips(event.at, event.axis, event.dust, event.old.root.material.color(0, 0, 0, true));
    this.stats.lastMeshMs = performance.now() - t;
    this.stats.maxMeshMs = Math.max(this.stats.maxMeshMs, this.stats.lastMeshMs);
  }

  update(fractures: FractureSystem) {
    for (const p of fractures.pieces.values()) this.view.setFractureStrain(p.body.id, fractures.strains.get(p.body));
  }
}
