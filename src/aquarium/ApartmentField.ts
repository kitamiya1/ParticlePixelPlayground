import { previewDistance, replaced, FIELD_TRIAL, applyLayoutTo, customClimb, boxCenter, IDENT, mapPoint, registerField, xfBox, xfInverse, xfMatrix, type FieldLayout, type V3 } from './AquaField';
import { apartmentPlan, apartmentRoomLocator, APARTMENT, PAINT, planPoint, type Fixture } from './ApartmentPlan';
import { apartmentLightingFixtures } from './ApartmentLightingPlan';
import { HOUSE_TO_MAIN, HOUSE_FROM_MAIN, housePoint, sdBox } from './aquaConst';
import { indentAttrs, SoftTop } from './AquaIndent';
import type { Box } from './AquariumStand';

const lower = planPoint(0, -.24, -APARTMENT.balcony), upper = planPoint(APARTMENT.width, APARTMENT.height, APARTMENT.depth);
const room = xfBox({ min: lower, max: upper }, HOUSE_TO_MAIN);
export const HOME_BOUNDS = {
  minX: room.min[0], maxX: room.max[0], minZ: room.min[2], maxZ: room.max[2],
  floorY: housePoint(planPoint(0, 0, 0))[1], minY: room.min[1], ceilY: room.max[1],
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
  top?:SoftTop;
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
  const parts = pieces.map(p => ({ box: p.box, plane: rampPlane(p), top:p.top }));
  return (x: number, y: number, z: number, wx=x, wz=z) => {
    let distance = Infinity;
    for (const { box, plane, top } of parts) {
      let d = sdBox(x, y, z, box);
      if (top?.depth) d=Math.max(d,y-box.max[1]+top.at(wx,wz));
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
  const pieces:HousePiece[] = f.pieces.map(p => ({
    box: { min: planPoint(p.x, p.y, p.z), max: planPoint(p.x + p.w, p.y + p.h, p.z + p.d) },
    color: PAINT[p.finish], detail: p.detail, rise: p.rise,
  }));
  const box = union(pieces.map(p => p.box));
  return { ...f, fid: f.id, pieces, box, sd: pieceDistance(pieces), matrix: xfMatrix(IDENT, boxCenter(box)) };
}
type Shape = ReturnType<typeof fixtureShape>;
interface Branch<T> { box: Box; left?: Branch<T>; right?: Branch<T>; shapes?: T[] }

// 符号付きの箱距離の下界で枝を飛ばす。変換・複製を適用した実際の外接箱で一度だけ構築。
function tree<T extends { box: Box }>(shapes: T[]): Branch<T> {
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
type Solid = { box: Box; fid?: string; sd: (x:number, y:number, z:number) => number };
function nearest(n: Branch<Solid>, x: number, y: number, z: number, d: number, skip?: Box): number {
  if (bound(n.box, x, y, z) >= d) return d;
  if (n.shapes) {
    for (const s of n.shapes) if (s.box !== skip && !replaced(s.fid) && bound(s.box, x, y, z) < d) d = Math.min(d, s.sd(x, y, z));
    return d;
  }
  const l = n.left!, r = n.right!;
  const leftFirst = bound(l.box, x, y, z) < bound(r.box, x, y, z);
  d = nearest(leftFirst ? l : r, x, y, z, d, skip);
  return nearest(leftFirst ? r : l, x, y, z, d, skip);
}

/** 配置確定時に構築。編集のプレビューによる置き換えは照会時に反映する。 */
export function indexSolids(shapes: Solid[]) {
  const root = tree(shapes);
  return (x:number, y:number, z:number, limit:number, skip?: Box) => nearest(root, x, y, z, limit, skip);
}

export { union as unionBoxes };

interface Segment {
  x: number; y: number; z: number;
  ix: number; iy: number; iz: number;
  end: number;
}

function intersects(b: Box, s: Segment): boolean {
  const x0 = (b.min[0]-s.x)*s.ix, x1 = (b.max[0]-s.x)*s.ix;
  const y0 = (b.min[1]-s.y)*s.iy, y1 = (b.max[1]-s.y)*s.iy;
  const z0 = (b.min[2]-s.z)*s.iz, z1 = (b.max[2]-s.z)*s.iz;
  const enter = Math.max(Math.min(x0,x1), Math.min(y0,y1), Math.min(z0,z1), .12);
  return enter < Math.min(Math.max(x0,x1), Math.max(y0,y1), Math.max(z0,z1), s.end);
}

function blocked(n: Branch<{ box: Box }>, s: Segment): boolean {
  if (!intersects(n.box, s)) return false;
  if (n.shapes) return n.shapes.some(p => intersects(p.box, s));
  return blocked(n.left!, s) || blocked(n.right!, s);
}

export class ApartmentField {
  readonly shapes: Shape[];
  private readonly locateRoom: ReturnType<typeof apartmentRoomLocator>;
  private readonly root: Branch<Shape>;
  private readonly floors: Shape[];
  private readonly climbRoot: Branch<Shape>;
  private readonly lightObstacles: Branch<{ box: Box }>;
  constructor(layout?: FieldLayout) {
    const compose = (a: Float64Array, b: Float64Array) => {
      const out = new Float64Array(12);
      for (let row = 0; row < 12; row += 4) for (let j = 0; j < 4; j++) {
        out[row+j] = a[row]*b[j] + a[row+1]*b[4+j] + a[row+2]*b[8+j] + (j === 3 ? a[row+3] : 0);
      }
      return out;
    };
    const plan = FIELD_TRIAL === 'lab' ? [] : apartmentPlan();
    this.locateRoom = apartmentRoomLocator(plan);
    this.shapes = FIELD_TRIAL === 'lab' ? [] : [...plan, ...apartmentLightingFixtures(plan)].map(fixtureShape);
    const isSoft=(p:HousePiece)=>p.color===PAINT.linen || p.color===PAINT.pillow;
    applyLayoutTo(this.shapes, s => s.id, (s, id) => registerField({
      id, label: s.label, cat: s.cat, kind: 'home', adapter: 'static', nativeClimb:s.climb,
      box: xfBox(s.box, HOUSE_TO_MAIN), pivot: housePoint(boxCenter(s.box)),
      sd: (x, y, z) => s.sd(...mapPoint(HOUSE_FROM_MAIN, x, y, z)),
      parent: s.parent,
      attrs: s.pieces.some(p=>isSoft(p)) ? [...indentAttrs] : undefined,
      ops: { rot: [false, true, false], create: !s.lighting, scale: s.lighting ? [false, false, false] : [true, true, true], dup: !s.lighting, del: true },
    }), (s, xf, id) => {
      const pivot = boxCenter(s.box), actualPivot = housePoint(pivot);
      const matrix = compose(xfMatrix(xf, actualPivot), HOUSE_TO_MAIN);
      // 箱に各軸の倍率を焼いてから剛体変換する。薄い壁・机の脚まで接触距離が実寸になる。
      const resized = xf.s.some(v => v !== 1);
      const scale = xfMatrix({ ...IDENT, s: xf.s }, pivot);
      const inverse = compose(HOUSE_FROM_MAIN, xfInverse({ ...xf, s: [1, 1, 1] }, actualPivot));
      const pieces=s.pieces.map(p=>{
        if(!isSoft(p)) return p;
        const box=xfBox(p.box,matrix), local=xfBox(p.box,scale);
        const inside=(x:number,z:number)=>{
          const q=mapPoint(inverse,x,box.max[1],z);
          return q[0]>=local.min[0] && q[0]<=local.max[0] && q[2]>=local.min[2] && q[2]<=local.max[2];
        };
        return {...p,top:new SoftTop(box,s.label,id,inside)};
      });
      const sd = pieceDistance(resized?pieces.map(p=>({...p,box:xfBox(p.box,scale)})):pieces);
      return { ...s, pieces, matrix, box: xfBox(s.box, matrix), sd: (x:number,y:number,z:number) => sd(...mapPoint(inverse,x,y,z),x,z) };
    }, layout);
    this.root = tree([...this.shapes]);
    this.floors = this.shapes.filter(s => s.id.endsWith("Floor"));
    this.climbRoot = tree(this.shapes.filter(s => s.climb && !customClimb(s.fid)));
    this.lightObstacles = tree(this.shapes.flatMap(s => s.pieces
      .filter(p => !p.rise && p.color !== PAINT.glass)
      .map(p => ({ box: xfBox(p.box, s.matrix) }))));
  }
  distance(x: number, y: number, z: number, limit: number) {
    return nearest(this.root, x, y, z, Math.min(limit,previewDistance(x,y,z,'home')));
  }

  roomAt(x: number, y: number, z: number) {
    return this.locateRoom(...mapPoint(HOUSE_FROM_MAIN, x, y, z));
  }

  /** 玄関・ベランダの段差や移動した床板も反映。床の下へ抜けないよう下方へ延長。 */
  cameraFloor(x: number, y: number, z: number) {
    let d = y - HOME_BOUNDS.minY;
    for (const floor of this.floors) {
      if (replaced(floor.fid)) continue;
      const top = floor.box.max[1];
      if (y-top >= d || bound(floor.box,x,top,z) > .5) continue;
      d = Math.min(d, Math.max(y-top, floor.sd(x,(top+floor.box.min[1])/2,z)));
    }
    return d;
  }

  climbDistance(x: number, y: number, z: number) {
    return nearest(this.climbRoot, x, y, z, Math.min(1,previewDistance(x,y,z,'home',true)));
  }

  /** 照度格子を焼く時だけ使用。戸と家具の箱で遮り、ガラス面は光を通す。 */
  blocksLight([x,y,z]: V3, dx: number, dy: number, dz: number, end: number) {
    const inv = (d: number) => 1/(Math.abs(d) < 1e-8 ? 1e-8 : d);
    return blocked(this.lightObstacles, { x,y,z, ix: inv(dx), iy: inv(dy), iz: inv(dz), end });
  }
}
