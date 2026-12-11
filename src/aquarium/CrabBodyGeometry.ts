import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { CRAB_BONE, type CrabShape } from './crabModel';
import type { ClawSide, CrabDimensions } from './AquaCrabBody';

function armLength(d: CrabDimensions | undefined, side: ClawSide): number {
  return d?.[`armLength${side}`] ?? 1;
}

function clawSize(d: CrabDimensions | undefined, side: ClawSide): number {
  return d?.[`clawSize${side}`] ?? 1;
}

export function bodyClawShape(base: CrabShape, d?: CrabDimensions): CrabShape {
  const L = clawSize(d, 'L'), R = clawSize(d, 'R');
  if (L === 1 && R === 1 && armLength(d, 'L') === 1 && armLength(d, 'R') === 1) return base;
  const claw = (side: ClawSide, size: number) => ({
    armLength: base.armLength * armLength(d, side),
    fingerHinge: base.fingerHinge.map(n => n * size) as CrabShape['fingerHinge'],
    pinchZ: base.pinchZ * size,
    gripLever: base.gripLever * size,
    gripContact: base.gripContact * size,
  });
  return {
    ...base, claws: { L: claw('L', L), R: claw('R', R) },
    pressRadius: { L: base.pressRadius.L * L, R: base.pressRadius.R * R },
  };
}

/** Surface Nets の頂点はボーンの付け根からの相対座標。描画・IK・接触で同じ寸法を使う。 */
export function crabBodyMesh(mesh: TriMesh, scale: number, d?: CrabDimensions): TriMesh {
  const thicknessL = d?.armThicknessL ?? 1, thicknessR = d?.armThicknessR ?? 1;
  const lengthL = armLength(d, 'L'), lengthR = armLength(d, 'R');
  const sizeL = clawSize(d, 'L'), sizeR = clawSize(d, 'R');
  const bones = mesh.bone;
  if (!bones || [thicknessL, thicknessR, lengthL, lengthR, sizeL, sizeR].every(n => n === 1)) {
    return scale === 1 ? mesh : { ...mesh, pos: mesh.pos.map(v => v * scale) };
  }
  const pos = mesh.pos.map(v => v * scale);
  const nrm = mesh.nrm.slice();
  for (let v = 0; v < mesh.vertexCount; v++) {
    const bone = bones[v];
    if (bone < CRAB_BONE.armL || bone > CRAB_BONE.fingerR) continue;
    const left = bone <= CRAB_BONE.fingerL;
    const arm = bone === CRAB_BONE.armL || bone === CRAB_BONE.armR;
    const xy = arm ? (left ? thicknessL : thicknessR) : (left ? sizeL : sizeR);
    const z = arm ? (left ? lengthL : lengthR) : xy;
    const i = v * 3;
    pos[i] *= xy;
    pos[i + 1] *= xy;
    pos[i + 2] *= z;
    if (xy !== z) {
      const x = nrm[i] / xy, y = nrm[i + 1] / xy, nz = nrm[i + 2] / z;
      const len = Math.hypot(x, y, nz) || 1;
      nrm[i] = x / len;
      nrm[i + 1] = y / len;
      nrm[i + 2] = nz / len;
    }
  }
  return { ...mesh, pos, nrm };
}
