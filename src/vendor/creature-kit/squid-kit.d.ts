// 配布の squid-kit.js（なちゃっと水族館 Squid & Shrimp Kit・CC0 1.0）の型（比較ページで使う所だけ）。中身は squid-kit.js（改変なし）。
import type * as THREE from 'three';

export class SquidActor {
  object: THREE.Group;
  readonly id: string;
  readonly mantleLength: number;
  readonly triangles: number;
  readonly label: string;
  motion: string;
  setMotion(m: string): void;
  spitInk(): void;
  getCenter(out?: THREE.Vector3): THREE.Vector3;
  update(dt: number): void;
  dispose(): void;
}
export const SQUID_LIST: { id: string; ja: string; en: string; mantleCm: number }[];
export const SQUID_MOTIONS: { id: string; ja: string; en: string; noteJa: string; place: string; only?: string }[];
export function loadSquids(folder: string | ((file: string) => string), ids?: string[]): Promise<void>;
export function createSquid(id: string, opt?: { detail?: 'low' | 'full'; home?: THREE.Vector3; floorY?: number }): SquidActor;
