// 比較用の小部品。ボーンのローカル座標で SDF、外接箱、塗りを一緒に作る。
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { sdCapsule, sdEllipsoid, type Sdf } from '../visual/sdf/sdf';
import type { RGB } from '../core/math';
import type { CrabPart } from './crabModel';

export type Point = [number, number, number];
type Paint = number | ((x: number, y: number, z: number) => number);
export const bytes = (c: number): RGB => [c >> 16, (c >> 8) & 255, c & 255];
export const rgb = (c: number): RGB => [(c >> 16)/255, ((c >> 8) & 255)/255, (c & 255)/255];

export class StudyParts {
  readonly mb=new MeshBuilder();
  constructor(readonly parts: CrabPart[] = []) {}

  solid(center: Point, half: Point, cell: number, sdf: Sdf, paint: Paint, bone = 0) {
    const bound = (side: number) => center.map((c, i) => c + side * (Math.ceil(half[i] / cell) + 2.5) * cell) as Point;
    this.parts.push({
      box: { min: bound(-1), max: bound(1) }, cell, sdf, bone, grain: .25,
      color: typeof paint === 'number' ? () => rgb(paint) : (x,y,z) => rgb(paint(x,y,z)),
    });
  }

  oval(center: Point, radii: Point, paint: Paint, bone = 0) {
    const h = Math.max(Math.min(...radii) * .53, Math.max(...radii) / 22);
    this.solid(center, radii, h, (x,y,z) => sdEllipsoid(x,y,z,...center,...radii), paint, bone);
  }

  rod(a: Point, b: Point, r: number, end: number, paint: Paint, bone = 0) {
    const c = a.map((v,i) => (v+b[i])/2) as Point;
    const half = a.map((v,i) => Math.abs(v-c[i])+Math.max(r,end)) as Point;
    const h = Math.max(Math.min(r,end)*.66, Math.max(...half)/36, Math.max(r,end)*.32);
    this.solid(c, half, h, (x,y,z) => sdCapsule(x,y,z,...a,...b,r,end), paint, bone);
  }

  block(center: Point, half: Point, radius: number, paint: Paint, bone = 0) {
    const [cx,cy,cz] = center, [w,h,d] = half;
    const step = Math.max(Math.max(...half)/34, Math.min(...half)*.42);
    this.solid(center,half,step,(x,y,z) => {
      const a = Math.abs(x-cx)-w+radius, b = Math.abs(y-cy)-h+radius, c = Math.abs(z-cz)-d+radius;
      return Math.hypot(Math.max(0,a), Math.max(0,b), Math.max(0,c)) + Math.min(0,Math.max(a,b,c))-radius;
    },paint,bone);
  }

  tube(center: Point, radius: number, height: number, wall: number, paint: Paint, bone = 0) {
    const [cx,cy,cz] = center;
    this.solid(center,[radius,height/2,radius],Math.max(Math.min(wall,height)*.48, radius/30, height/100),(x,y,z) => {
      const d = Math.hypot(x-cx,z-cz);
      return Math.max(d-radius, radius-wall-d, Math.abs(y-cy)-height/2);
    },paint,bone);
  }
}
