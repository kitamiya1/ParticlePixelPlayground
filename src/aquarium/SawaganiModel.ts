import { clamp, type RGB } from '../core/math';
import { MeshBuilder, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { BODY_RADIUS, CRAB_BONE, legBone, legTip, type CrabShape, type LegSpec } from './crabModel';

export const SAWAGANI_DEFAULTS = {
  shell: { width: 0.56, depth: 0.45, height: 0.125, angle: 14, sides: 8, color: 0xac422b, rim: 0xe5632f },
  belly: { width: 0.46, depth: 0.405, height: 0.105, angle: 12, sides: 8, color: 0xeeb374 },
  mouth: { width: 0.067, height: 0.079, thickness: 0.027, angle: 6, sides: 8, color: 0xf8c98b },
  stalk: { spread: 0.65, length: 0.077, thickness: 0.038, angle: 23, sides: 6, color: 0xd66b29 },
  eye: { width: 0.077, height: 0.072, depth: 0.075, angle: 10, sides: 6, color: 0x211710 },
  arm: { length: 0.145, width: 0.094, thickness: 0.076, angle: 6, sides: 6, color: 0xe45e1b },
  claw: { length: 0.15, width: 0.113, thickness: 0.124, blade: 0.104, angle: -8, sides: 6, color: 0xf16a22, tip: 0xffd28c },
  legs: { upper: 0.215, lower: 0.143, tip: 0.101, width: 0.075, thickness: 0.071, angle: 34, spread: 1, sides: 6, color: 0xe76821 },
};
export type SawaganiSettings = typeof SAWAGANI_DEFAULTS;
export function sawaganiSettings(): SawaganiSettings {
  return {
    shell: { ...SAWAGANI_DEFAULTS.shell }, belly: { ...SAWAGANI_DEFAULTS.belly },
    mouth: { ...SAWAGANI_DEFAULTS.mouth }, stalk: { ...SAWAGANI_DEFAULTS.stalk }, eye: { ...SAWAGANI_DEFAULTS.eye },
    arm: { ...SAWAGANI_DEFAULTS.arm }, claw: { ...SAWAGANI_DEFAULTS.claw }, legs: { ...SAWAGANI_DEFAULTS.legs },
  };
}

type V3 = [number, number, number];
type Side = 1 | -1;
const sides = [1, -1] as const;
const rad = (deg: number) => deg * Math.PI / 180;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: V3): V3 => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};
const tone = (color: number, brightness = 1): RGB => [
  Math.round(clamp((color >> 16) * brightness, 0, 255)),
  Math.round(clamp(((color >> 8) & 255) * brightness, 0, 255)),
  Math.round(clamp((color & 255) * brightness, 0, 255)),
];

export function sawaganiShape(p: SawaganiSettings): CrabShape {
  const { shell, belly, mouth, arm, claw, legs } = p;
  const bodyHeight = 0.174 + 0.35 * (belly.height - 0.105) + 0.22 * (shell.height - 0.125);
  const hips: readonly [number, number][] = [[0.43, 0.27], [0.46, 0.08], [0.445, -0.12], [0.38, -0.30]];
  const fan = [0.58, 0.15, -0.39, -0.91];
  const knees = [0.68, 0.67, -0.55, -0.78];
  const lengths = [0.94, 1.06, 1, 0.86];
  const specs = hips.map(([x, z], i): LegSpec => {
    const k = lengths[i];
    const spec: LegSpec = {
      hip: [shell.width * x, -belly.height * 0.28, shell.depth * z],
      l1: legs.upper * k, a: legs.lower * k, b: legs.tip * k, bend: rad(legs.angle),
      splay: knees[i] * legs.spread,
      rest: { out: 0, fwd: 0 },
    };
    const tip = legTip(spec);
    const reach = spec.l1 + Math.hypot(tip.u, tip.v);
    const run = 0.89 * Math.sqrt(Math.max(0.001, reach ** 2 - (bodyHeight + spec.hip[1]) ** 2));
    const yaw = fan[i] * legs.spread;
    spec.rest.out = spec.hip[0] + run * Math.cos(yaw);
    spec.rest.fwd = spec.hip[2] + run * Math.sin(yaw);
    return spec;
  });
  const mouthHinge: V3 = [mouth.width + 0.003, -belly.height * 0.29, shell.depth * 0.475];
  const mouthFront = mouthHinge[2] + mouth.thickness * 0.5;
  const fingerHinge: V3 = [0, claw.thickness * 0.25, claw.length * 0.88];
  const pressure = clamp(claw.width * 0.075, 0.005, 0.011);
  return {
    radius: BODY_RADIUS * Math.max(shell.width / 0.56, shell.depth / 0.45, belly.width / 0.46, belly.depth / 0.405,
      0.82 + 0.18 * (belly.height + shell.height) / 0.23),
    bodyHeight, legs: specs, mouthHinge,
    mouth: { x: mouth.width * 0.18, y: mouthHinge[1] + 0.008, z0: mouthFront + 0.06, dz: 0.036 },
    mouthRestAngle: rad(mouth.angle),
    shoulder: [shell.width * 0.365, -belly.height * 0.24, shell.depth * 0.325],
    armLength: arm.length, armYaw: rad(arm.angle), clawFold: rad(claw.angle),
    palm: { L: 1, R: 1 }, fingerHinge,
    pinchZ: claw.length + claw.blade * 0.58,
    gripLever: claw.length * 0.12 + claw.blade * 0.58, gripContact: claw.thickness * 0.07,
    idleOpen: 0.14, pressRadius: { L: pressure, R: pressure },
  };
}

/** 外向き法線を面ごとに与え、反転時は頂点順序も反転する。 */
function face(m: MeshBuilder, a: V3, b: V3, c: V3, out: V3, color: RGB, bone: number, side: Side) {
  let n = cross(sub(b, a), sub(c, a));
  if (dot(n, out) < 0) {
    [b, c] = [c, b];
    n = [-n[0], -n[1], -n[2]];
  }
  if (dot(n, n) < 1e-14) return;
  const vertex = (v: V3) => m.vertex(v[0] * side, v[1], v[2], n[0] * side, n[1], n[2], ...color, 1, 0, bone);
  if (side === -1) [b, c] = [c, b];
  m.tri(vertex(a), vertex(b), vertex(c), n[0] * side, n[1], n[2]);
}

function quad(m: MeshBuilder, a: V3, b: V3, c: V3, d: V3, out: V3, color: RGB, bone: number, side: Side) {
  face(m, a, b, c, out, color, bone, side);
  face(m, a, c, d, out, color, bone, side);
}

interface Section {
  center: V3;
  width: number;
  height: number;
  color: RGB;
}

/** 断面を中心線に沿って配置する。ref は断面の幅方向（中心線にほぼ直交）。 */
function sweep(m: MeshBuilder, sections: Section[], count: number, ref: V3, bone: number, side: Side,
  facet?: (ring: number, index: number, base: RGB) => RGB) {
  const rings = sections.map((s, i) => {
    if (s.width === 0) return [s.center];
    const tangent = unit(sub(sections[Math.min(i + 1, sections.length - 1)].center, sections[Math.max(i - 1, 0)].center));
    const up = unit(cross(tangent, ref));
    const across = cross(up, tangent);
    return Array.from({ length: count }, (_, j): V3 => {
      const a = 2 * Math.PI * (j + 0.5) / count;
      const u = 0.5 * s.width * Math.cos(a), v = 0.5 * s.height * Math.sin(a);
      return [s.center[0] + across[0] * u + up[0] * v, s.center[1] + across[1] * u + up[1] * v, s.center[2] + across[2] * u + up[2] * v];
    });
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a, b] = [rings[i], rings[i + 1]];
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      const ring = a.length === 1 ? b : a;
      const center = sections[a.length === 1 ? i + 1 : i].center;
      const out = sub([(ring[j][0] + ring[k][0]) / 2, (ring[j][1] + ring[k][1]) / 2, (ring[j][2] + ring[k][2]) / 2], center);
      const color = facet?.(i, j, sections[i].color) ?? sections[i].color;
      if (a.length === 1) face(m, a[0], b[j], b[k], out, color, bone, side);
      else if (b.length === 1) face(m, a[j], b[0], a[k], out, color, bone, side);
      else quad(m, a[j], b[j], b[k], a[k], out, color, bone, side);
    }
  }
  for (const i of [0, rings.length - 1]) {
    const ring = rings[i];
    if (ring.length === 1) continue;
    const center = sections[i].center;
    const out = sub(center, sections[i === 0 ? 1 : i - 1].center);
    for (let j = 0; j < count; j++) face(m, center, ring[j], ring[(j + 1) % count], out, sections[i].color, bone, side);
  }
}

interface BodyRing {
  width: number;
  depth: number;
  y: number;
  color: RGB;
}

/** X≧0 の半分だけ組み立てる。甲羅の前後と中心線でも三角形の分割が左右対称になる。 */
function body(m: MeshBuilder, layers: BodyRing[], count: number, exponent: number, flare: number) {
  const n = count / 2 + 1;
  const points = layers.map((r) => Array.from({ length: n + 1 }, (_, i): V3 => {
    // 偶数断面の前後を平らに切り、中央線上の頂点を共有できる位置に置く。
    const a = Math.PI * (i - 0.5) / (n - 1);
    const z = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** exponent;
    const x = i === 0 || i === n ? 0 : Math.sin(a) ** exponent;
    return [r.width * 0.5 * x * (1 + flare * z), r.y, r.depth * 0.5 * z];
  }));
  for (const side of sides) {
    for (let i = 0; i + 1 < layers.length; i++) {
      const a = points[i], b = points[i + 1];
      for (let j = 0; j < n; j++) {
        quad(m, a[j], b[j], b[j + 1], a[j + 1], [a[j][0] + a[j + 1][0], 0, a[j][2] + a[j + 1][2]], layers[i].color, CRAB_BONE.body, side);
      }
    }
    for (const i of [0, layers.length - 1]) {
      const ring = points[i], r = layers[i];
      for (let j = 0; j < n; j++) {
        face(m, [0, r.y, 0], ring[j], ring[j + 1], [0, i === 0 ? -1 : 1, 0], r.color, CRAB_BONE.body, side);
      }
    }
  }
}

const xAxis: V3 = [1, 0, 0];
const zAxis: V3 = [0, 0, 1];

export function buildSawaganiMesh(p: SawaganiSettings, shape: CrabShape): TriMesh {
  const m = new MeshBuilder();
  const { shell, belly, mouth, stalk, eye, arm, claw, legs } = p;
  const bevel = (angle: number) => 0.11 + 0.87 * Math.tan(rad(angle));
  const shellBevel = bevel(shell.angle);
  body(m, [
    { width: shell.width * 0.81, depth: shell.depth * 0.88, y: -shell.height * 0.22, color: tone(shell.rim, 0.76) },
    { width: shell.width, depth: shell.depth, y: shell.height * 0.12, color: tone(shell.rim) },
    { width: shell.width * (1 - shellBevel * 0.46), depth: shell.depth * (1 - shellBevel * 0.30), y: shell.height * 0.43, color: tone(shell.color, 0.98) },
    { width: shell.width * (1 - shellBevel), depth: shell.depth * (1 - shellBevel * 0.69), y: shell.height * 0.78, color: tone(shell.color) },
  ], shell.sides, 0.59, 0.07);
  const bellyBevel = bevel(belly.angle);
  body(m, [
    { width: belly.width * (1 - bellyBevel), depth: belly.depth * (1 - bellyBevel), y: -belly.height * 0.88, color: tone(belly.color, 0.83) },
    { width: belly.width, depth: belly.depth, y: -belly.height * 0.55, color: tone(belly.color) },
    { width: belly.width, depth: belly.depth, y: -belly.height * 0.08, color: tone(belly.color, 1.08) },
  ], belly.sides, 0.40, 0.03);

  const orange = tone(arm.color), palm = tone(claw.color), blade = tone(claw.tip);
  const leg = tone(legs.color), toe = tone(legs.color, 0.77);
  for (const side of sides) {
    const front = side === 1 ? CRAB_BONE.mxpL : CRAB_BONE.mxpR;
    const snip = side === 1 ? [CRAB_BONE.armL, CRAB_BONE.handL, CRAB_BONE.fingerL] : [CRAB_BONE.armR, CRAB_BONE.handR, CRAB_BONE.fingerR];
    const section = (center: V3, width: number, height: number, color: RGB): Section => ({ center, width, height, color });
    const plate = tone(mouth.color);
    sweep(m, [
      section([-mouth.width * 0.49, 0, -0.062], mouth.width * 0.74, mouth.height * 0.84, tone(mouth.color, 0.92)),
      section([-mouth.width * 0.49, 0, mouth.thickness * 0.15], mouth.width, mouth.height, plate),
      section([-mouth.width * 0.49, 0, mouth.thickness * 0.54], mouth.width * 0.76, mouth.height * 0.79, plate),
    ], mouth.sides, xAxis, front, side);

    const root: V3 = [shell.width * stalk.spread * 0.5, -shell.height * 0.05, shell.depth * (0.5 - stalk.spread * 0.08)];
    const eyeCenter: V3 = [root[0] + stalk.length * 0.19, root[1] + stalk.length * Math.cos(rad(stalk.angle)), root[2] + stalk.length * Math.sin(rad(stalk.angle))];
    const stem = tone(stalk.color), iris = tone(eye.color);
    sweep(m, [
      section(root, stalk.thickness * 1.33, stalk.thickness, stem),
      section(eyeCenter, stalk.thickness * 0.74, stalk.thickness * 0.74, stem),
    ], stalk.sides, xAxis, CRAB_BONE.body, side);

    const eyeSection = (t: number, scale: number) => section([
      eyeCenter[0], eyeCenter[1] + Math.sin(rad(eye.angle)) * t * eye.depth, eyeCenter[2] + Math.cos(rad(eye.angle)) * t * eye.depth,
    ], eye.width * scale, eye.height * scale, iris);
    const glint = Math.max(0, Math.round(eye.sides * 0.23) - 1);
    sweep(m, [eyeSection(-0.50, 0.46), eyeSection(-0.16, 1), eyeSection(0.23, 0.93), eyeSection(0.50, 0.44)],
      eye.sides, xAxis, CRAB_BONE.body, side, (band, j) => band === 2 && j === glint ? tone(0xffeed4, 0.88) : iris);

    sweep(m, [
      section([0, 0, -arm.length * 0.14], arm.width * 0.67, arm.thickness * 0.72, orange),
      section([0, 0, arm.length * 0.24], arm.width, arm.thickness, orange),
      section([0, 0, arm.length * 0.86], arm.width * 0.81, arm.thickness * 0.92, orange),
      section([0, 0, arm.length * 1.12], arm.width * 0.55, arm.thickness * 0.63, orange),
    ], arm.sides, xAxis, snip[0], side);

    const h = claw.thickness, w = claw.width, l = claw.length, d = claw.blade;
    // 掌と不動刃は掌ボーンで一緒に動く。可動刃の座標はヒンジを原点とする。
    sweep(m, [
      section([0, 0, -l * 0.08], w * 0.55, h * 0.65, palm),
      section([0, 0, l * 0.27], w, h, palm),
      section([0, -h * 0.03, l * 0.73], w * 0.93, h * 0.93, palm),
      section([0, -h * 0.10, l], w * 0.64, h * 0.70, palm),
      section([0, -h * 0.22, l + d * 0.14], w * 0.52, h * 0.33, blade),
      section([0, -h * 0.15, l + d * 0.58], w * 0.34, h * 0.23, blade),
      section([0, -h * 0.025, l + d], 0, 0, blade),
    ], claw.sides, xAxis, snip[1], side);
    const [hx, hy, hz] = shape.fingerHinge;
    const movable = (z: number, y: number, width: number, height: number, color: RGB) => section([-hx, y - hy, z - hz], width, height, color);
    sweep(m, [
      movable(l * 0.77, h * 0.24, w * 0.62, h * 0.36, palm),
      movable(l + d * 0.14, h * 0.32, w * 0.49, h * 0.32, blade),
      movable(l + d * 0.55, h * 0.14, w * 0.30, h * 0.22, blade),
      movable(l + d * 0.91, h * 0.035, 0, 0, blade),
    ], claw.sides, xAxis, snip[2], side);

    shape.legs.forEach((L, i) => {
      const k = L.l1 / legs.upper;
      const w = legs.width * k, h = legs.thickness * k;
      const tip = legTip(L);
      sweep(m, [
        section([-L.l1 * 0.12, 0, 0], w * 0.72, h * 0.72, leg),
        section([L.l1 * 0.20, 0, 0], w, h, leg),
        section([L.l1 * 0.82, 0, 0], w * 0.86, h * 0.79, leg),
        section([L.l1 * 1.05, 0, 0], w * 0.69, h * 0.68, leg),
      ], legs.sides, zAxis, legBone(side, i, false), side);
      sweep(m, [
        section([-L.a * 0.10, 0, 0], w * 0.76, h * 0.77, leg),
        section([L.a * 0.87, 0, 0], w * 0.61, h * 0.65, leg),
        section([L.a + (tip.u - L.a) * 0.40, tip.v * 0.32, 0], w * 0.42, h * 0.53, toe),
        section([tip.u, tip.v, 0], 0, 0, toe),
      ], legs.sides, zAxis, legBone(side, i, true), side);
    });
  }
  return m.finish(true);
}
