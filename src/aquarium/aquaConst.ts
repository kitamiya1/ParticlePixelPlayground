import { clamp } from '../core/math';
import { attrOf, FIELD, mapPoint, xfMatrix, xfInverse, xfOf, type FieldLayout, type V3 } from './AquaField';
// 水槽ゲームの寸法の定数（ワールドの定義・水槽台と配管の定義の両方が使う。循環 import を避けるため別ファイル）。
// AquariumWorld からも同じ名前で再公開しているので、既存の import { TANK } from './AquariumWorld' はそのまま使える。

export interface TankBounds {
  minX: number; maxX: number;
  minZ: number; maxZ: number;
  floorY: number; topY: number; waterY: number; glass: number;
}

export const MAIN_TANK_FIELD_ID = 'tank:home';
export const MAIN_DIMENSIONS = [
  ['width', '幅（内寸）', 36, 48, 36, 2],
  ['depth', '奥行き（内寸）', 20, 28, 20, 2],
  ['height', '高さ（内寸）', 13, 20, 13, .1],
  ['glass', 'ガラス厚', .08, .6, .22, .01],
  ['water', '水位（底板から）', 2.5, 9.8, 5.5, .05],
  ['substrate', '水中の基準底床厚', .75, 3, 1.25, .05],
] as const;

export function mainTankDimensions(layout = FIELD.layout) {
  return Object.fromEntries(MAIN_DIMENSIONS.map(([key, , min, max, def, step]) => {
    const n = attrOf(MAIN_TANK_FIELD_ID, key, def as number, layout);
    return [key, Math.round(clamp(Number.isFinite(n) ? n : def, min, max) / step) * step];
  })) as Record<typeof MAIN_DIMENSIONS[number][0], number>;
}

export function mainTankBounds(layout = FIELD.layout): TankBounds {
  const d = mainTankDimensions(layout);
  // 標準値は従来の描画・配管・セーブの座標を引き継ぐ。
  return { minX: -d.width/2, maxX: d.width/2, minZ: -d.depth/2, maxZ: d.depth/2, floorY: 0,
    topY: d.height, waterY: d.water, glass: d.glass };
}

export function mainTankPose(layout: FieldLayout) {
  const { t, r } = xfOf(layout.objects[MAIN_TANK_FIELD_ID]);
  return { t: [clamp(t[0], -230, 230), clamp(t[1], -16, 40), clamp(t[2], -170, 170)] as V3, r: [0, r[1] % 360, 0] as V3, s: [1, 1, 1] as V3 };
}

// 主水槽・濾過槽を原点に保ったまま、住戸と別水槽を同じ剛体変換で組み立てる。
export const HOUSE_FROM_MAIN = xfMatrix(mainTankPose(FIELD.layout), [0, 0, 0]);
export const HOUSE_TO_MAIN = xfInverse(mainTankPose(FIELD.layout), [0, 0, 0]);
export function housePoint(p: V3): V3 { return mapPoint(HOUSE_TO_MAIN, ...p); }

/** ゲームの基準座標で使うメイン水槽の内寸。 */
export const TANK = mainTankBounds();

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
