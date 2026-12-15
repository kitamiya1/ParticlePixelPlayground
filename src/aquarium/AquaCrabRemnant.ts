import { speciesOf } from './HabitatPlan';
import type { PlayId } from './crabLab/Playable';
import { Matrix4 } from 'three';
import { CRAB_BONE_COUNT } from './crabModel';
import { isRealSkin, SAWAGANI_POSE_COUNT, type RealSkinColor } from './AquaSawagani';
import { readCrabDevelopment, type CrabDimensions } from './AquaCrabBody';
import { sawaganiSettings, type SawaganiSettings } from './SawaganiModel';
import type { PalSpec } from './AquariumRenderer';

/** ボーンはモデル内座標。物理オブジェクトの位置・回転とは別に保存する。 */
export interface CrabRemnant {
  scale: number;
  dimensions: CrabDimensions;
  bones: number[][];
  off: [number, number, number];
  paddle?: boolean;
  lowPoly?: SawaganiSettings;
  skin?: RealSkinColor;
  species?:PlayId;
  pal?: PalSpec;
}

export function remnantBones(pose: CrabRemnant) {
  return pose.bones.map(b => new Matrix4().fromArray(b));
}
export function remnantLowPoly(value: unknown): SawaganiSettings | undefined {
  if (!value || typeof value !== 'object') return;
  const result = sawaganiSettings();
  for (const [part, settings] of Object.entries(result)) {
    const source = (value as Record<string, unknown>)[part];
    if (!source || typeof source !== 'object') continue;
    const target: Record<string, number> = settings;
    for (const key of Object.keys(target)) {
      const n = (source as Record<string, unknown>)[key];
      if (typeof n !== 'number' || !Number.isFinite(n)) continue;
      if (key === 'color' || key === 'tip' && part === 'claw' || key === 'rim') target[key] = Math.round(Math.max(0, Math.min(0xffffff, n)));
      else if (key === 'sides') target[key] = Math.round(Math.max(3, Math.min(32, n)));
      else if (key === 'angle') target[key] = Math.max(-180, Math.min(180, n));
      else target[key] = Math.max(.001, Math.min(3, n));
    }
  }
  return result;
}

const vector = (v: unknown, size: number): v is number[] => Array.isArray(v) && v.length === size
  && v.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 64);

export function readCrabRemnant(value: unknown): CrabRemnant | undefined {
  if (!value || typeof value !== 'object') return;
  const v = value as Partial<CrabRemnant>;
  const species=speciesOf(v.species);
  const skin = isRealSkin(v.skin) ? v.skin : undefined;
  if (v.skin !== undefined && (!skin || v.lowPoly !== undefined)) return;
  if (typeof v.scale !== 'number' || !Number.isFinite(v.scale) || v.scale < .05 || v.scale > (species ? 24 : 8)
    || !Array.isArray(v.bones) || (species ? v.bones.length<66 || v.bones.length>90 : v.bones.length !== (skin ? SAWAGANI_POSE_COUNT : CRAB_BONE_COUNT)) || !v.bones.every(b => vector(b, 16))
    || !vector(v.off, 3)) return;
  const pal = v.pal && Array.isArray(v.pal.c) && v.pal.c.length === 3
    && v.pal.c.every(c => Number.isInteger(c) && c >= 0 && c <= 0xffffff)
    && Number.isFinite(v.pal.k) && v.pal.k >= 0 && v.pal.k <= 1
    ? { c: v.pal.c, k: v.pal.k, ...(Array.isArray(v.pal.p) && v.pal.p.length === 4 && v.pal.p.every(Number.isFinite) && v.pal.p[0] >= 0 && v.pal.p[0] <= 3
      ? { p: v.pal.p } : {}) } : undefined;
  return { scale: v.scale, dimensions: readCrabDevelopment({ dimensions: v.dimensions }).dimensions, bones: v.bones, off: v.off,
    ...(v.paddle === true ? {paddle:true} : {}), lowPoly: remnantLowPoly(v.lowPoly), species, skin, pal };
}
