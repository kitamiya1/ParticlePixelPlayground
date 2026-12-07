import * as THREE from 'three';
import { clamp, mulberry32 } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { BOTTOM_BODY, type BottomKind } from './AquaBottomFish';
import type { V3 } from './AquaGrab';

type Ring = [z: number, width: number, height: number, y: number];
type Color = [number, number, number];

// Dimensions relative to half-length, maximum width and height. +Z is the snout.
const PROFILES: Record<BottomKind, Ring[]> = {
  loach: [[-0.88, .04, .10, 0], [-.76, .40, .48, 0], [-.55, .64, .72, .02], [-.26, .84, .96, .05], [.08, 1, 1, .04], [.43, .96, .92, .02], [.68, .87, .80, 0], [.85, .74, .65, -.04], [.97, .41, .43, -.10], [1, .04, .08, -.15]],
  catfish: [[-.91, .04, .12, 0], [-.78, .22, .45, .04], [-.55, .38, .67, .08], [-.28, .53, .88, .12], [.08, .71, 1, .11], [.38, .92, 1, .06], [.60, 1, .83, .01], [.79, .96, .60, -.06], [.95, .68, .37, -.13], [1, .08, .09, -.16]],
};
export function buildBottomFish(kind: BottomKind, coarse = false) {
  const cat = kind === 'catfish', b = BOTTOM_BODY[kind], mb = new MeshBuilder();
  const tail = (z: number) => clamp((0.65 - z / b.half) / 1.6, 0, 1);
  const back: Color = cat ? [65, 75, 69] : [142, 110, 62], belly: Color = cat ? [190, 185, 150] : [218, 193, 136];
  const fin: Color = cat ? [100, 113, 96] : [170, 141, 87];
  const ink: Color = [29, 27, 23];
  const point = (p: V3, n: V3, c: Color, mask = 0) => mb.vertex(...p, ...n, ...c, mask, tail(p[2]));
  function join(a: number[], c: number[]) {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length;
      mb.triByNormals(a[j], a[k], c[k]); mb.triByNormals(a[j], c[k], c[j]);
    }
  }
  function loft(profile: Ring[], sides: number, body: boolean, origin: V3 = [0, 0, 0], color: Color = fin) {
    let last: number[] = [];
    for (let i = 0; i < profile.length; i++) {
      const [z, w, h, y] = profile[i], ring: number[] = [];
      const before = profile[Math.max(0, i - 1)], after = profile[Math.min(profile.length - 1, i + 1)];
      for (let j = 0; j < sides; j++) {
        const a = j * Math.PI * 2 / sides, cx = Math.cos(a), sy = Math.sin(a);
        const t = clamp((0.16 - sy) * 1.25, 0, 1);
        const c: Color = body ? [back[0] + (belly[0] - back[0]) * t, back[1] + (belly[1] - back[1]) * t, back[2] + (belly[2] - back[2]) * t] : color;
        const nx = cx / Math.max(w, .001), ny = sy / Math.max(h, .001);
        const dz = after[0] - before[0];
        const nz = -(nx * cx * (after[1] - before[1]) + ny * (sy * (after[2] - before[2]) + after[3] - before[3])) / dz;
        ring.push(point([origin[0] + w * cx, origin[1] + y + h * sy, origin[2] + z], [nx, ny, nz], c, body ? 1 : 0));
      }
      if (last.length) join(last, ring);
      if (i === 0 || i === profile.length - 1) {
        const tip = point([origin[0], origin[1] + y, origin[2] + z], [0, 0, i === 0 ? -1 : 1], color, body ? 1 : 0);
        for (let j = 0; j < sides; j++) mb.tri(tip, ring[j], ring[(j + 1) % sides], 0, 0, i === 0 ? -1 : 1);
      }
      last = ring;
    }
  }
  const profile = PROFILES[kind].filter((_, i) => !coarse || i % 2 === 0 || i === 9);
  loft(profile.map(([z, w, h, y]) => [z * b.half, w * b.width, h * b.height, y * b.height]), coarse ? 6 : 12, true);
  // Rounded caudal, short dorsal and the catfish's long anal fin.
  const median = (rings: Ring[]) => loft(rings.map(([z, w, h, y]) => [z * b.half, w * b.width, h * b.height, y * b.height]), coarse ? 4 : 8, false);
  median([[-1.10, .018, .22, .03], [-1.06, .05, .59, .04], [-.99, .065, .76, .04], [-.90, .10, .67, .03], [-.81, .14, .43, 0], [-.72, .15, .40, 0]]);
  median([[cat ? .14 : -.34, .04, .12, .65], [cat ? .24 : -.18, .07, cat ? .25 : .59, cat ? .97 : 1.03], [cat ? .33 : .06, .05, .10, .86]]);
  median([[cat ? -.88 : -.56, .04, .12, -.38], [cat ? -.66 : -.45, .08, cat ? .55 : .36, -.67], [cat ? -.12 : -.28, .07, .55, -.74], [cat ? .19 : -.22, .05, .15, -.77]]);

  function filament(start: V3, bend: V3, end: V3, radius: number, color: Color, probe: boolean) {
    let last: number[] = [];
    const segments = probe ? 6 : 3;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, s = 1 - t, ring: number[] = [];
      const p = start.map((v, k) => s * s * v + 2 * s * t * bend[k] + t * t * end[k]);
      const r = radius * (1 - 0.90 * t);
      const dx = s * (bend[0] - start[0]) + t * (end[0] - bend[0]), dz = s * (bend[2] - start[2]) + t * (end[2] - bend[2]);
      const l = Math.hypot(dx, dz) || 1;
      for (let j = 0; j < 4; j++) {
        const a = j * Math.PI / 2, n: V3 = [Math.cos(a) * dz / l, Math.sin(a), -Math.cos(a) * dx / l];
        ring.push(point([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, color, probe ? t * .48 : 0));
      }
      if (last.length) join(last, ring);
      last = ring;
    }
  }
  for (const side of [-1, 1]) {
    for (const [z, w] of [[.45, 1], [-.09, .64]]) {
      const root: V3 = [side * b.width * w * .73, -.27 * b.height, z * b.half];
      const outer: V3 = [side * b.width * (w + 1.0), -.55 * b.height, (z - .17) * b.half];
      const rear: V3 = [side * b.width * w, -.45 * b.height, (z - .25) * b.half];
      const n: V3 = [.25 * side, .85, -.24], shade: Color = cat ? [82, 92, 80] : [143, 125, 86];
      const mid: V3 = [outer[0] - .15 * b.width * side, outer[1] - .08 * b.height, outer[2] - .09 * b.half];
      const a = point(root, n, shade), c = point(outer, n, fin), d = point(rear, n, shade), e = point(mid, n, fin);
      for (const face of [1, -1]) { mb.tri(a, c, e, 0, face, 0); mb.tri(a, e, d, 0, face, 0); }
    }
    if (coarse) continue;
    const eye = b.height * (cat ? .17 : .19);
    const origin: V3 = [side * b.width * (cat ? .82 : .71), b.height * (cat ? .29 : .34), b.half * .79];
    loft([[-eye, .1 * eye, .1 * eye, 0], [-eye * .62, eye * .78, eye * .78, 0], [0, eye, eye, 0], [eye * .62, eye * .78, eye * .78, 0], [eye, .12 * eye, .12 * eye, 0]], 8, false, origin, ink);
    // White glint just above each dark eye.
    const glint: V3 = [origin[0] + side * eye * .72, origin[1] + eye * .38, origin[2] + eye * .18];
    loft([[-eye * .28, .0005, .0005, 0], [0, .28 * eye, .28 * eye, 0], [eye * .28, .0005, .0005, 0]], 5, false, glint, [227, 215, 167]);
    for (let j = 0; j < (cat ? 2 : 5); j++) {
      const start: V3 = [side * (.42 + .06 * j) * b.width, -(.12 + j * .07) * b.height, (.96 - j * .035) * b.half];
      const span = cat ? (j === 0 ? .25 : .13) : .038 + .006 * j;
      filament(start, [start[0] + side * span * .54, start[1] - .012, start[2] + span * (.45 - j * .09)],
        [start[0] + side * span, start[1] - (cat ? .04 : .018), start[2] + span * (.04 - j * .18)], cat ? .005 : .0028, cat ? [143, 141, 109] : [179, 150, 96], true);
    }
    filament([0, -.20 * b.height, .989 * b.half], [side * .36 * b.width, -.22 * b.height, .979 * b.half],
      [side * .65 * b.width, -.16 * b.height, .943 * b.half], cat ? .004 : .002, ink, false);
  }
  return mb.finish();
}

// R = pigment, GB = signed slopes of the microscopic skin relief, A = wet sheen.
export function bottomSkin(kind: BottomKind) {
  const W = 128, H = 64, rgba = new Uint8Array(W * H * 4), relief = new Float32Array(W * H);
  const rng = mulberry32(kind === 'loach' ? 186 : 792), tau = Math.PI * 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = x + W * y, u = x / W * tau, v = y / H * tau, grain = rng();
    const patch = Math.sin(7 * u + 1.8 * Math.sin(3 * v + u) + .7 * Math.sin(3 * u - 4 * v)) * Math.cos(3 * v + Math.sin(2 * u)) + .45 * Math.sin(15 * u - 7 * v + 2 * Math.cos(v + 3 * u));
    const scale = Math.cos(24 * u + .8 * Math.sin(12 * v)) * Math.cos(12 * v);
    const loach = kind === 'loach';
    rgba[4 * i] = clamp(195 + (loach ? 41 : 21) * patch + (grain - .5) * (loach ? 32 : 15), 65, 255);
    relief[i] = loach ? .19 * scale + .16 * grain : .08 * Math.sin(4 * v + 3 * u) + .11 * grain;
    rgba[4 * i + 3] = loach ? 115 + 25 * grain : 176 + 26 * grain;
  }
  const at = (x: number, y: number) => relief[((x + W) % W) + W * ((y + H) % H)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (x + W * y) * 4;
    rgba[i + 1] = 128 + 74 * (at(x - 1, y) - at(x + 1, y));
    rgba[i + 2] = 128 + 74 * (at(x, y - 1) - at(x, y + 1));
  }
  const t = new THREE.DataTexture(rgba, W, H);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}
