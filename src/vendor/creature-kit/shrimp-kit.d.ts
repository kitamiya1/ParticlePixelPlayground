// 配布の shrimp-kit.js（CC0 1.0）の型（本編で使う所だけ）。中身は shrimp-kit.js の Shrimp と ShrimpActor を参照。
import type * as THREE from 'three';

export interface KitShrimpBody {
  object: THREE.Group;
  act: string;
  actTime: number;
  actLen: number;
  mode: string;
  heading: number;
  speed: number;
  turn: number;
  lift: number;
  baseY: number | null;
  home: THREE.Vector2;
  range: number;
  groundAt: ((x: number, z: number) => number) | null;
  blocked: ((x: number, z: number) => boolean) | null;
  bodyMeshes: THREE.SkinnedMesh[];
  appMeshes: THREE.SkinnedMesh[];
  eyeMeshes: THREE.SkinnedMesh[];
  featherMeshes: THREE.SkinnedMesh[];
  setaeLines: THREE.LineSegments[];
  merged: { far: boolean; setFar(f: boolean): void } | null;
  plan(dt: number): void;
  startAct(a: string): void;
  nextAct(): void;
  setMode(m: string): void;
  update(dt: number): void;
}
export class ShrimpActor {
  id: string;
  body: KitShrimpBody;
  object: THREE.Group;
  readonly length: number;
  readonly triangles: number;
  setMotion(m: string): void;
  setDetail(d: 'auto' | 'high' | 'low'): void;
  update(dt: number): void;
  dispose(): void;
}
export const SHRIMP_LIST: { id: string; ja: string; en: string; lengthMm: number }[];
export const SHRIMP_MOTIONS: { id: string; ja: string; en: string }[];
export function createShrimp(id: string, opt?: { folder?: string; home?: THREE.Vector2; range?: number; floorY?: number; groundAt?: (x: number, z: number) => number }): Promise<ShrimpActor>;
