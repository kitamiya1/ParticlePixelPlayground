import { clamp, smoothstep } from '../core/math';

// 実機での調整用。姿勢の共通判定と通常スワイプの動きは変えない。
export const DISPLAY_TUNE = { range: 2.65, fish: 1, shrimp: 1, crayfish: 1 };

// 体座標で肩から指先までの変位を、同じ側の最大到達長で正規化する。
export function displayPose(up: number, out: number, opening: number): number {
  return smoothstep(.18, .63, up) * smoothstep(.025, .36, out) * smoothstep(.28, .88, opening);
}

export interface Display {
  heading: number;
  size: number;
  power: number;
}

// 見せている正面だけ。側方視野を持つ小魚にも、背後からは伝わりにくい。
export function perceivedDisplay(d: Display | undefined, dx: number, dy: number, dz: number, heading: number) {
  if (!d?.power) return 0;
  const distance = Math.hypot(dx, dy, dz);
  const range = DISPLAY_TUNE.range * d.size;
  if (distance >= range) return 0;
  const horizontal = Math.max(.001, Math.hypot(dx, dz));
  const front = (dx * Math.sin(d.heading) + dz * Math.cos(d.heading)) / horizontal;
  const facing = -(dx * Math.sin(heading) + dz * Math.cos(heading)) / horizontal;
  return d.power * smoothstep(.12, .85, front) * (.52 + .48 * smoothstep(-1, .4, facing))
    * (1 - smoothstep(.65 * d.size, range, distance)) * clamp(1 - Math.abs(dy) / (1.35 * d.size), 0, 1);
}
