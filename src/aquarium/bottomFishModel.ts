import * as THREE from 'three';
import { clamp, mulberry32 } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { BOTTOM_BODY, type BottomKind } from './AquaBottomFish';
import type { V3 } from './AquaGrab';

type Ring = [z: number, width: number, height: number, y: number];
type Color = [number, number, number];

// Dimensions relative to half-length, maximum width and height. +Z is the snout.
const PROFILES: Record<BottomKind, Ring[]> = {
  loach: [[-0.88, .04, .10, 0], [-.78, .36, .51, 0], [-.56, .56, .63, .01], [-.26, .73, .76, .02], [.08, .86, .82, .02], [.43, .89, .81, .01], [.68, .78, .69, 0], [.85, .69, .54, -.04], [.95, .49, .35, -.09], [1, .21, .17, -.12]],
  catfish: [[-.91, .04, .12, 0], [-.78, .22, .45, .04], [-.55, .38, .56, .04], [-.28, .56, .76, .06], [.08, .79, .87, .08], [.38, .99, .79, .07], [.60, 1.11, .66, .08], [.79, 1.13, .48, .12], [.93, .89, .29, .12], [.985, .52, .14, .08]],
};
export function buildBottomFish(kind: BottomKind, coarse = false) {
  const cat = kind === 'catfish', b = BOTTOM_BODY[kind], mb = new MeshBuilder();
  const tail = (z: number) => clamp((0.65 - z / b.half) / 1.6, 0, 1);
  const back: Color = cat ? [112, 109, 81] : [164, 145, 97], belly: Color = cat ? [187, 178, 150] : [214, 202, 164];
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
        const tip = point([origin[0], origin[1] + y, origin[2] + z], [0, 0, i === 0 ? -1 : 1], body ? back : color, body ? 1 : 0);
        for (let j = 0; j < sides; j++) mb.tri(tip, ring[j], ring[(j + 1) % sides], 0, 0, i === 0 ? -1 : 1);
      }
      last = ring;
    }
  }
  const profile = PROFILES[kind].filter((_, i) => !coarse || i % 2 === 0 || i === 9);
  loft(profile.map(([z, w, h, y]) => [z * b.half, w * b.width, h * b.height, y * b.height]), coarse ? 6 : 12, true);
  const scaled = (p: V3): V3 => [p[0] * b.width, p[1] * b.height, p[2] * b.half];
  if (cat) {
    // A separate, broad mandibular lip projects beyond the shorter upper jaw.
    const jaw: Ring[] = [[.60, .79, .29, -.24], [.77, 1.02, .25, -.22],
    [.92, .94, .20, -.18], [1.005, .66, .14, -.13], [1.043, .31, .07, -.10]];
    loft(jaw.map(([z, w, h, y]) => [z * b.half, w * b.width, h * b.height, y * b.height]), coarse ? 6 : 10, false, [0, 0, 0], [155, 148, 120]);
  }

  // Root/tip strips form a two-sided membrane. Vertex colour stores the ray coordinate,
  // distance from attachment and ray count. Opposite faces have opposite lighting normals.
  function membrane(roots: V3[], tips: V3[], normal: V3, rays: number) {
    for (const face of [-1, 1]) {
      const n: V3 = [normal[0] * face, normal[1] * face, normal[2] * face];
      let lastRoot = 0, lastTip = 0;
      for (let j = 0; j < roots.length; j++) {
        const u = Math.round(j * 255 / (roots.length - 1));
        const root = point(scaled(roots[j]), n, [u, 0, rays], .72);
        const tip = point(scaled(tips[j]), n, [u, 255, rays], .72);
        if (j) {
          mb.tri(lastRoot, lastTip, tip, ...n);
          mb.tri(lastRoot, tip, root, ...n);
        }
        lastRoot = root; lastTip = tip;
      }
    }
  }
  // Rays spread from the peduncle to the rounded trailing edge.
  membrane([[0, .35, -.79], [0, .23, -.82], [0, 0, -.84], [0, -.23, -.82], [0, -.35, -.79]],
    [[0, .63, -.93], [0, .60, -1.065], [0, .02, -1.135], [0, -.55, -1.07], [0, -.62, -.93]], [1, 0, 0], 15);
  const median = (sections: [number, number, number, number][], rays: number) =>
    membrane(sections.map(([z, y]) => [0, y, z]), sections.map(([, , z, y]) => [0, y, z]), [1, 0, 0], rays);
  if (cat) {
    median([[.34, .83, .33, .90], [.29, .85, .25, 1.17], [.20, .90, .14, 1.10], [.14, .86, .12, .93]], 5);
    median([[.17, -.73, .14, -.80], [.07, -.74, -.02, -1.18], [-.23, -.63, -.34, -1.17],
    [-.51, -.48, -.64, -.99], [-.72, -.31, -.83, -.76], [-.81, -.23, -.94, -.60]], 49);
  } else {
    median([[.00, .74, -.04, .87], [-.08, .71, -.15, 1.36], [-.19, .66, -.29, 1.28], [-.29, .59, -.36, .74]], 8);
    median([[-.33, -.61, -.36, -.69], [-.41, -.54, -.50, -.99], [-.50, -.48, -.59, -.80]], 6);
  }

  function filament(start: V3, bend: V3, end: V3, radius: number, color: Color, probe: boolean) {
    let last: number[] = [];
    const segments = probe ? 4 : 5;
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
      const front = z > 0, root = front ? (cat ? .55 : .60) : -.07;
      const breadth = front ? (cat ? 1.94 : 1.61) : (cat ? 1.14 : 1.24);
      membrane([[side * w * .70, -.21, root], [side * w * .81, -.24, root - .035],
      [side * w * .84, -.28, root - .08], [side * w * .76, -.30, root - .12]],
        [[side * breadth, -.61, root - .10], [side * (breadth + .08), -.69, root - .18],
        [side * (breadth - .08), -.73, root - .25], [side * (w + .12), -.54, root - .27]],
        [side * .22, .91, -.18], front ? 10 : 7);
    }
    if (coarse) continue;
    const eye = b.height * (cat ? .124 : .154);
    const origin: V3 = [side * b.width * (cat ? .99 : .59), b.height * (cat ? .34 : .29), b.half * .79];
    loft([[-eye, .1 * eye, .1 * eye, 0], [-eye * .62, eye * .78, eye * .78, 0], [0, eye, eye, 0], [eye * .62, eye * .78, eye * .78, 0], [eye, .12 * eye, .12 * eye, 0]], 7, false, origin, ink);
    // White glint just above each dark eye.
    const glint: V3 = [origin[0] + side * eye * .72, origin[1] + eye * .38, origin[2] + eye * .18];
    loft([[-eye * .28, .0005, .0005, 0], [0, .28 * eye, .28 * eye, 0], [eye * .28, .0005, .0005, 0]], 5, false, glint, [227, 215, 167]);
    for (let j = 0; j < (cat ? 2 : 5); j++) {
      const start = cat ? scaled([side * (.72 + .10 * j), -.08 - .14 * j, .94 - .08 * j]) :
        scaled([side * (.12 + .105 * j), -.15 - .027 * j, .99 - .024 * j]);
      const span = cat ? (j === 0 ? .21 : .105) : .014 + .006 * j;
      filament(start, [start[0] + side * span * .54, start[1] - .012, start[2] + span * (cat ? .62 : 1.3 - j * .22)],
        [start[0] + side * span, start[1] - (cat ? .046 : .020 + .003 * j), start[2] + span * (cat ? .38 - j * .64 : 1.06 - j * .36)], cat ? .0042 : .0020, cat ? [143, 141, 109] : [179, 150, 96], true);
    }
    if (cat) {
      filament(scaled([0, .024, 1.018]), scaled([side * .98, .025, 1.015]),
        scaled([side * 1.07, -.12, .761]), .0042, [53, 46, 40], false);
    } else {
      filament(scaled([0, -.19, .985]), scaled([side * .35, -.22, .975]), scaled([side * .49, -.16, .946]), .0018, ink, false);
    }
  }
  return mb.finish();
}

// A periodic noise field wraps around the body without a seam at the belly.
export function noiseGrid(cols: number, rows: number, random: () => number) {
  const field = Float32Array.from({ length: cols * rows }, random);
  const at = (x: number, y: number) => field[((y % rows + rows) % rows) * cols + (x % cols + cols) % cols];
  return (u: number, v: number) => {
    const x = u * cols, y = v * rows, i = Math.floor(x), j = Math.floor(y);
    const dx = x - i, dy = y - j, a = dx * dx * (3 - 2 * dx), b = dy * dy * (3 - 2 * dy);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

// R: albedo variation, GB: two normal slopes, A: roughness of the mucus film.
export function bottomSkin(kind: BottomKind) {
  const W = 256, H = 64, data = new Uint8Array(W * H * 4), height = new Float32Array(W * H);
  const loach = kind === 'loach', random = mulberry32(loach ? 186 : 792);
  const cloud = noiseGrid(12, 5, random), broken = noiseGrid(27, 10, random), freckles = noiseGrid(91, 22, random);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = x + y * W, u = x / W, v = y / H;
    const grain = freckles(u, v);
    const broad = cloud(u + .025 * broken(u, v), v + .10 * broken(u + .31, v));
    const medium = broken(u + .018 * broad, v + .06 * broad);
    const dorsal = clamp(.77 + Math.sin(v * 2 * Math.PI) * .82, .04, 1);
    let pigment: number;
    if (loach) {
      const fleck = clamp((grain + .30 * medium - .71) * 3.9, 0, 1);
      const rootSpot = Math.exp(-((u - .101) ** 2 / .000028 + (Math.sin(2 * Math.PI * v) - .34) ** 2 / .024));
      pigment = 210 - dorsal * (20 * broad + 115 * fleck + 70 * rootSpot);
    } else {
      const marbling = clamp((broad * .53 + medium * .38 + grain * .09 - .32) * 3.5, 0, 1);
      pigment = 216 - dorsal * (137 * marbling + 22 * medium + 11 * grain);
    }
    data[4 * i] = pigment;
    height[i] = (loach ? .09 : .04) * grain + .06 * medium + .035 * random();
    data[4 * i + 3] = 255 * ((loach ? .25 : .21) + .19 * medium + .13 * (1 - dorsal));
  }
  const at = (x: number, y: number) => height[((x + W) % W) + W * ((y + H) % H)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (x + y * W) * 4;
    data[i + 1] = 128 + 64 * (at(x - 1, y) - at(x + 1, y));
    data[i + 2] = 128 + 64 * (at(x, y - 1) - at(x, y + 1));
  }
  return packedSkin(data, W, H);
}

export function packedSkin(data: Uint8Array<ArrayBuffer>, width: number, height: number) {
  const t = new THREE.DataTexture(data, width, height);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}
