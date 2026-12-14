import { clawShape, type CrabShape } from '../crabModel';

export const CLAW_AUDIO = { pitch: 1.09, size: 1, spread: .026, level: 1 };
export const STEP_AUDIO = { level: .65, spread: .10, frequency: .5 };
export const MUSIC_AUDIO = { air: .7 };
const limit = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

// 甲幅と、把持で使う鋏の先端・支点・厚みを対数で合成。左右の見た目倍率は一度だけ掛ける。
export function clawVoice(shape: CrabShape, side: 'R' | 'L') {
  const c = clawShape(shape, side);
  const palm = shape.palm[side];
  const body = Math.log(Math.max(.1, shape.radius / .267));
  const length = Math.log(Math.max(.1, c.pinchZ * palm / .17));
  const lever = Math.log(Math.max(.1, c.gripLever * palm / .1));
  const depth = Math.log(Math.max(.1, c.gripContact * palm / .005));
  const size = (.25 * body + .35 * length + .25 * lever + .15 * depth) * CLAW_AUDIO.size;
  return {
    pitch: limit(CLAW_AUDIO.pitch * Math.exp(-.17 * size), .8, 1.24),
    level: limit(Math.exp(.31 * size), .56, 1.45) * CLAW_AUDIO.level,
  };
}

export function bodyVoice(radius: number, mass = 0) {
  const scale = limit(radius / .267, .35, 4);
  const weight = Math.max(0, mass) / (.3 + Math.max(0, mass));
  return { level: limit(Math.pow(scale, .42) * (1 + .25 * weight), .54, 1.6),
    pitch: limit(Math.pow(scale, -.16) * (1 - .13 * weight), .8, 1.22) };
}
