// 配布の fish-kit.js（CC0 1.0）の型（本編で使う所だけ）。中身は fish-kit.js の 10 章と末尾の入口を参照。
import type * as THREE from 'three';

export interface KitFishSpecies {
  name: string; id: string; en: string; lengthCm: [number, number]; bodyHeight: number;
  cruise: number; burst: number; glide: number; hoverPitch: number;
  finFlutter?: number; finFlag?: number; finMove?: number;
}
export interface KitFishAssetRaw {
  hi: THREE.BufferGeometry; lo: THREE.BufferGeometry | null; map: THREE.Texture;
  swim: { snout: number; length: number; lambda: number; amp: number; env?: [number, number, number]; glass?: boolean; [k: string]: unknown };
  fileTris: { hi: number; lo: number };
  [k: string]: unknown;
}
export interface KitFishMesh {
  root: THREE.Group;
  uniforms: Record<string, THREE.IUniform>;
}
export class FishActor {
  static softFins: boolean;
  object: THREE.Group;
  body: THREE.Group;
  mesh: KitFishMesh;
  length: number;
  p: { glide: number };
  speed: number;
  thrust: number;
  motion: string;
  drive: { speed: number; turnRate: number } | null;
  pectAuto: boolean;
  readonly currentSpeed: number;
  constructor(id: string, lengthCm?: number);
  setMotion(m: string): void;
  setDetail(d: 'auto' | 'high' | 'low'): void;
  update(dt: number): void;
  dispose(): void;
}
export const SOFT_FINS: { k: { value: number }; kPect: { value: number }; root: { value: number }; rootTail: { value: number }; [k: string]: unknown };
export const MOTIONS: { id: string; ja: string; en: string }[];
export const FISH: { id: string; file: string; ja: string; en: string; lengthCm: [number, number]; typicalCm: number }[];
export function loadFish(baseUrl: string, ids: string[]): Promise<void>;
export function createFish(id: string, lengthCm?: number): FishActor;
export function fishStats(id: string): { hiTris: number; loTris: number; texture: string } | null;
export function refreshFish(): void;
export const SWIM_HEAD: string;
export const SWIM_BODY: string;
export const KIT_ASSETS: Map<string, KitFishAssetRaw>;
export function swimMaterial(a: KitFishAssetRaw, instanced?: boolean): { material: THREE.Material; uniforms: Record<string, THREE.IUniform> };
export function registerFish(id: string, file: string, species?: KitFishSpecies): void;
