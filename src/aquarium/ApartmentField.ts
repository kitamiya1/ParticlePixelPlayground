import { applyLayoutTo, boxCenter, IDENT, registerField, xfBox, xfMatrix, xfSdf, type FieldLayout, type V3 } from './AquaField';
import { apartmentPlan, APARTMENT, PAINT, planPoint, type Fixture } from './ApartmentPlan';
import { sdBox } from './aquaConst';
import type { Box } from './AquariumStand';

export const HOME_BOUNDS = {
  minX: planPoint(0, 0, 0)[0], maxX: planPoint(APARTMENT.width, 0, 0)[0],
  minZ: planPoint(0, 0, -APARTMENT.balcony)[2], maxZ: planPoint(0, 0, APARTMENT.depth)[2],
  floorY: APARTMENT.floor, minY: planPoint(0, -0.24, 0)[1], ceilY: planPoint(0, APARTMENT.height, 0)[1],
};
function union(boxes: Box[]): Box {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i], b.min[i]); max[i] = Math.max(max[i], b.max[i]);
  }
  return { min, max };
}
interface HousePiece {
  box: Box;
  color: string;
  detail?: boolean;
  rise?: 'x' | 'z' | '-z';
}

// 水切り・スロープは箱の上部を一枚の斜面で落とした三角柱。描画側も同じ面を使う。
export function rampPlane(p: HousePiece) {
  if (!p.rise) return null;
  const { min, max } = p.box, axis = p.rise === 'x' ? 0 : 2;
  const slope = (max[1] - min[1]) / (max[axis] - min[axis]) * (p.rise === '-z' ? -1 : 1);
  const base = slope < 0 ? max[axis] : min[axis];
  return { axis, slope, base, normalFactor: 1 / Math.hypot(1, slope) };
}

function pieceDistance(pieces: HousePiece[]) {
  const parts = pieces.map(p => ({ box: p.box, plane: rampPlane(p) }));
  return (x: number, y: number, z: number) => {
    let distance = Infinity;
    for (const { box, plane } of parts) {
      let d = sdBox(x, y, z, box);
      if (plane) {
        const run = (plane.axis === 0 ? x : z) - plane.base;
        d = Math.max(d, (y - box.min[1] - plane.slope * run) * plane.normalFactor);
      }
      distance = Math.min(distance, d);
    }
    return distance;
  };
}

function fixtureShape(f: Fixture) {
  const pieces = f.pieces.map(p => ({
    box: { min: planPoint(p.x, p.y, p.z), max: planPoint(p.x + p.w, p.y + p.h, p.z + p.d) },
    color: PAINT[p.finish], detail: p.detail, rise: p.rise,
  }));
  const box = union(pieces.map(p => p.box));
  return { ...f, fid: f.id, pieces, box, sd: pieceDistance(pieces), matrix: xfMatrix(IDENT, boxCenter(box)) };
}
type Shape = ReturnType<typeof fixtureShape>;
interface Branch { box: Box; left?: Branch; right?: Branch; shapes?: Shape[] }

// 符号付きの箱距離の下界で枝を飛ばす。変換・複製を適用した実際の外接箱で一度だけ構築。
function tree(shapes: Shape[]): Branch {
  const box = union(shapes.map(s => s.box));
  if (shapes.length <= 3) return { box, shapes };
  const axis = [0, 1, 2].sort((a, b) => (box.max[b]-box.min[b])-(box.max[a]-box.min[a]))[0];
  shapes.sort((a, b) => (a.box.min[axis] + a.box.max[axis]) - (b.box.min[axis] + b.box.max[axis]));
  const mid = shapes.length >> 1;
  return { box, left: tree(shapes.slice(0, mid)), right: tree(shapes.slice(mid)) };
}
function bound(b: Box, x: number, y: number, z: number) {
  return Math.max(b.min[0]-x, x-b.max[0], b.min[1]-y, y-b.max[1], b.min[2]-z, z-b.max[2]);
}
function nearest(n: Branch, x: number, y: number, z: number, d: number): number {
  if (bound(n.box, x, y, z) >= d) return d;
  if (n.shapes) {
    for (const s of n.shapes) if (bound(s.box, x, y, z) < d) d = Math.min(d, s.sd(x, y, z));
    return d;
  }
  const l = n.left!, r = n.right!;
  const leftFirst = bound(l.box, x, y, z) < bound(r.box, x, y, z);
  d = nearest(leftFirst ? l : r, x, y, z, d);
  return nearest(leftFirst ? r : l, x, y, z, d);
}
export class ApartmentField {
  readonly shapes = apartmentPlan().map(fixtureShape);
  private readonly root: Branch;
  constructor(layout?: FieldLayout) {
    applyLayoutTo(this.shapes, s => s.id, (s, id) => registerField({
      id, label: s.label, cat: s.cat, kind: 'home', adapter: 'static', box: s.box, sd: s.sd,
      ops: { rot: [false, true, false], scale: [true, true, true], dup: true, del: true },
    }), (s, xf) => {
      const pivot = boxCenter(s.box), matrix = xfMatrix(xf, pivot);
      // 箱に各軸の倍率を焼いてから剛体変換する。薄い壁・机の脚まで接触距離が実寸になる。
      const resized = xf.s.some(v => v !== 1);
      const scale = xfMatrix({ ...IDENT, s: xf.s }, pivot);
      const sd = resized ? pieceDistance(s.pieces.map(p => ({ ...p, box: xfBox(p.box, scale) }))) : s.sd;
      return { ...s, matrix, box: xfBox(s.box, matrix), sd: xfSdf(sd, { ...xf, s: [1, 1, 1] }, pivot) };
    }, layout);
    this.root = tree([...this.shapes]);
  }
  distance(x: number, y: number, z: number, limit: number) {
    return nearest(this.root, x, y, z, limit);
  }
}
