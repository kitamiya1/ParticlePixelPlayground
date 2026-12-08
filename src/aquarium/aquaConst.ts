// 水槽ゲームの寸法の定数（ワールドの定義・水槽台と配管の定義の両方が使う。循環 import を避けるため別ファイル）。
// AquariumWorld からも同じ名前で再公開しているので、既存の import { TANK } from './AquariumWorld' はそのまま使える。

/** 水槽の内寸（ワールド単位。カニの甲羅の幅が約 0.6） */
export const TANK = {
  minX: -18,
  maxX: 18,
  minZ: -10,
  maxZ: 10,
  floorY: 0,
  topY: 13,
  /** 水面の高さ（全域で一定） */
  waterY: 5.5,
  /** ガラスの厚み（見た目用） */
  glass: 0.22,
} as const;

/** 水槽の照明の向き（光が来る向き。真上からやや手前） */
export const LAMP_DIR: [number, number, number] = (() => {
  const v = [0.22, 1, 0.3];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l] as [number, number, number];
})();

/** 箱までの符号付き距離 */
export function sdBox(x: number, y: number, z: number, b: { min: readonly number[]; max: readonly number[] }): number {
  const qx = Math.abs(x - (b.min[0] + b.max[0]) * 0.5) - (b.max[0] - b.min[0]) * 0.5;
  const qy = Math.abs(y - (b.min[1] + b.max[1]) * 0.5) - (b.max[1] - b.min[1]) * 0.5;
  const qz = Math.abs(z - (b.min[2] + b.max[2]) * 0.5) - (b.max[2] - b.min[2]) * 0.5;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0);
}
