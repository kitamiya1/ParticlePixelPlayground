import { smoothstep } from '../core/math';

/** World-space disturbance at the free surface. Any swimming animal can use this sink. */
export interface SwimmerSurfaceEvent {
  kind: 'kick' | 'wake' | 'entry';
  x: number; z: number; level: number; heading: number; power: number; size: number; waveGain?: number;
}
export type SurfaceEmitter = (event: SwimmerSurfaceEvent) => void;

export function surfaceCoupling(level: number, sourceY: number, size: number) {
  return 1 - smoothstep(.035 * size, .52 * size, Math.abs(level - sourceY));
}

// A fixed history for the main tank, separate from the two player/impact rings.
export const SWIM_WAVE_SLOTS = 10;
