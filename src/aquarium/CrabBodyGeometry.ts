import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { CRAB_BONE, legBone, clawShape, type CrabShape } from './crabModel';
import { legWidth, type ClawSide, type CrabDimensions } from './AquaCrabBody';

function armLength(d: CrabDimensions | undefined, side: ClawSide): number {
  return d?.[`armLength${side}`] ?? 1;
}

function clawSize(d: CrabDimensions | undefined, side: ClawSide): number {
  return d?.[`clawSize${side}`] ?? 1;
}

export function bodyClawShape(base: CrabShape, d?: CrabDimensions): CrabShape {
  const L = clawSize(d, 'L'), R = clawSize(d, 'R');
  const leg = d?.legLength ?? 1, shell = d?.shellThickness ?? 1;
  if (L === 1 && R === 1 && armLength(d, 'L') === 1 && armLength(d, 'R') === 1 && leg === 1 && shell === 1) return base;
  const claw = (side: ClawSide, size: number) => {
    const c = clawShape(base, side);
    return {
      armLength: c.armLength * armLength(d, side),
      fingerHinge: c.fingerHinge.map(n => n * size) as CrabShape['fingerHinge'],
      pinchZ: c.pinchZ * size,
      gripLever: c.gripLever * size,
      gripContact: c.gripContact * size,
    };
  };
  return {
    ...base,
    bodyHeight: base.bodyHeight * shell,
    radius: base.radius * (1 + (shell - 1) * 0.25),
    legs: leg === 1 ? base.legs : base.legs.map(l => ({ ...l, l1: l.l1 * leg, a: l.a * leg, b: l.b * leg,
      rest: { out: l.hip[0] + (l.rest.out - l.hip[0]) * leg, fwd: l.hip[2] + (l.rest.fwd - l.hip[2]) * leg } })),
    claws: { L: claw('L', L), R: claw('R', R) },
    pressRadius: { L: base.pressRadius.L * L, R: base.pressRadius.R * R },
  };
}

/** Surface Nets の頂点はボーンの付け根からの相対座標。描画・IK・接触で同じ寸法を使う。 */
export function crabBodyMesh(mesh: TriMesh, scale: number, d?: CrabDimensions, paddle = false): TriMesh {
  const thicknessL = d?.armThicknessL ?? 1, thicknessR = d?.armThicknessR ?? 1;
  const lengthL = armLength(d, 'L'), lengthR = armLength(d, 'R');
  const sizeL = clawSize(d, 'L'), sizeR = clawSize(d, 'R');
  const leg = d?.legLength ?? 1, legThickness = d?.legThickness ?? 1, shell = d?.shellThickness ?? 1;
  const bones = mesh.bone;
  const widths = Array.from({length:8},(_,i)=>legWidth(d,i));
  if (!bones || !paddle && [...widths,thicknessL, thicknessR, lengthL, lengthR, sizeL, sizeR, leg, legThickness, shell].every(n => n === 1)) {
    return scale === 1 ? mesh : { ...mesh, pos: mesh.pos.map(v => v * scale) };
  }
  const pos = mesh.pos.map(v => v * scale);
  const nrm = mesh.nrm.slice();
  for (let v = 0; v < mesh.vertexCount; v++) {
    const bone = bones[v];
    const left = bone <= CRAB_BONE.fingerL;
    const arm = bone === CRAB_BONE.armL || bone === CRAB_BONE.armR;
    const claw = arm ? (left ? thicknessL : thicknessR) : (left ? sizeL : sizeR);
    let x = 1, y = 1, z = 1;
    if (bone === CRAB_BONE.body) y = shell;
    else if (bone <= CRAB_BONE.fingerR) { x = y = claw; z = arm ? (left ? lengthL : lengthR) : claw; }
    else if (bone < CRAB_BONE.mxpL) {
      const width=widths[(bone-legBone(1,0,false)) >> 1];
      x = leg; y = bone % 2 === 0 ? leg : width; z = width;
    }
    // 後脚の先だけを扁平に広げる。支点・脚長・接地点は共通のまま。
    const i = v * 3;
    if (paddle && (bone === legBone(1,3,true) || bone === legBone(-1,3,true))) {
      z *= 1 + 2.8 * Math.min(1,Math.max(0,(Math.abs(mesh.pos[i])-.03)*10));
    }
    pos[i] *= x;
    pos[i + 1] *= y;
    pos[i + 2] *= z;
    if (x !== y || y !== z) {
      const nx = nrm[i] / x, ny = nrm[i + 1] / y, nz = nrm[i + 2] / z;
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm[i] = nx / len;
      nrm[i + 1] = ny / len;
      nrm[i + 2] = nz / len;
    }
  }
  return { ...mesh, pos, nrm };
}
