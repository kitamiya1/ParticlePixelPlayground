// 水槽の外側の見た目（CPU 側。Three.js に依存しない）：AquariumStand の定義から三角形メッシュを作る。
// - stand：底板・台の天板（管の丸い穴あき）、水槽台の内側の面、濾過槽の中のろ材・ポンプ、段の箱、部屋の家具、
//   管が砂を貫く所の断面（管の内側から見える砂の層）、管の付け根の黒い留め具
// - cabinetOuter：水槽台の外側の面と扉（箱庭カメラでは手前の面を透かして中の濾過槽を見せる）
// - emissive：台の中の照明（LED の帯。照明の影響を受けずに光る）
// 透明な物（管・アクリル・水面）は AquariumPlumbingFx が Three.js で作る。

import { recordRange } from './AquaField';
import { clamp, hash2, hex, mixRGB, mulberry32, noise3, type RGB } from '../core/math';
import { MeshBuilder, surfaceNets, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { TANK } from './aquaConst';
import { CABINET, DECK, POWER_STRIP, ROOM, SUMP, type Box, type BoxPart, type OrientedPart, type TiltPart } from './AquariumStand';
import type { AquariumWorld } from './AquariumWorld';

export const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

export interface StandMeshes {
  stand: TriMesh;
  cabinetOuter: TriMesh;
  emissive: TriMesh;
}

type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => RGB;

/** 面を細かい格子に分けた箱（頂点ごとに色を変えられる：かごの格子・スポンジの気泡など） */
function gridBox(mb: MeshBuilder, b: Box, cell: number, color: ColorFn, sun: number, grain: number, keep: (face: string) => boolean = () => true) {
  const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
  const face = (name: string, o: [number, number, number], u: [number, number, number], v: [number, number, number], n: [number, number, number]) => {
    if (!keep(name)) return;
    const lu = Math.hypot(...u), lv = Math.hypot(...v);
    const nu = Math.max(1, Math.round(lu / cell)), nv = Math.max(1, Math.round(lv / cell));
    const ids: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const x = o[0] + (u[0] * i) / nu + (v[0] * j) / nv, y = o[1] + (u[1] * i) / nu + (v[1] * j) / nv, z = o[2] + (u[2] * i) / nu + (v[2] * j) / nv;
      const c = color(x, y, z, n[0], n[1], n[2]);
      ids.push(mb.vertex(x, y, z, n[0], n[1], n[2], u8(c[0]), u8(c[1]), u8(c[2]), sun, grain));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = ids[j * (nu + 1) + i], bb = ids[j * (nu + 1) + i + 1], c = ids[(j + 1) * (nu + 1) + i], d = ids[(j + 1) * (nu + 1) + i + 1];
      mb.tri(a, bb, d, n[0], n[1], n[2]);
      mb.tri(a, d, c, n[0], n[1], n[2]);
    }
  };
  face('top', [x0, y1, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, 1, 0]);
  face('bottom', [x0, y0, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, -1, 0]);
  face('front', [x0, y0, z1], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, 1]);
  face('back', [x0, y0, z0], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, -1]);
  face('right', [x1, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], [1, 0, 0]);
  face('left', [x0, y0, z0], [0, 0, z1 - z0], [0, y1 - y0, 0], [-1, 0, 0]);
}

/** 単色の箱（面ごとの色）。face の向きを keep で選べる */
export function flatBox(mb: MeshBuilder, b: Box, colorOf: (face: string) => RGB, sun: number, keep: (face: string, n: [number, number, number], center: [number, number, number]) => boolean = () => true, grain = 0.15) {
  const [x0, y0, z0] = b.min, [x1, y1, z1] = b.max;
  const face = (name: string, p: [number, number, number][], n: [number, number, number]) => {
    const cx = (p[0][0] + p[2][0]) / 2, cy = (p[0][1] + p[2][1]) / 2, cz = (p[0][2] + p[2][2]) / 2;
    if (!keep(name, n, [cx, cy, cz])) return;
    const c = colorOf(name);
    const ids = p.map((q) => mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2], u8(c[0]), u8(c[1]), u8(c[2]), sun, grain));
    mb.tri(ids[0], ids[1], ids[2], n[0], n[1], n[2]);
    mb.tri(ids[0], ids[2], ids[3], n[0], n[1], n[2]);
  };
  face('top', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
  face('bottom', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  face('front', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  face('back', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
  face('right', [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
  face('left', [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
}

/** y 軸まわりに回した箱（開いた扉） */
function orientedBox(mb: MeshBuilder, o: OrientedPart, color: ColorFn, sun: number) {
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  const w = (lx: number, ly: number, lz: number): [number, number, number] => [o.c[0] + lx * c + lz * s, o.c[1] + ly, o.c[2] - lx * s + lz * c];
  const rn = (nx: number, ny: number, nz: number): [number, number, number] => [nx * c + nz * s, ny, -nx * s + nz * c];
  const [hx, hy, hz] = o.half;
  const quads: [[number, number, number][], [number, number, number]][] = [
    [[w(-hx, hy, -hz), w(hx, hy, -hz), w(hx, hy, hz), w(-hx, hy, hz)], rn(0, 1, 0)],
    [[w(-hx, -hy, hz), w(hx, -hy, hz), w(hx, hy, hz), w(-hx, hy, hz)], rn(0, 0, 1)],
    [[w(-hx, -hy, -hz), w(hx, -hy, -hz), w(hx, hy, -hz), w(-hx, hy, -hz)], rn(0, 0, -1)],
    [[w(hx, -hy, -hz), w(hx, hy, -hz), w(hx, hy, hz), w(hx, -hy, hz)], rn(1, 0, 0)],
    [[w(-hx, -hy, -hz), w(-hx, hy, -hz), w(-hx, hy, hz), w(-hx, -hy, hz)], rn(-1, 0, 0)],
  ];
  for (const [p, n] of quads) {
    const ids = p.map((q) => {
      const cc = color(q[0], q[1], q[2], n[0], n[1], n[2]);
      return mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2], u8(cc[0]), u8(cc[1]), u8(cc[2]), sun, 0.2);
    });
    mb.tri(ids[0], ids[1], ids[2], n[0], n[1], n[2]);
    mb.tri(ids[0], ids[2], ids[3], n[0], n[1], n[2]);
  }
}

/**
 * 向きの付いた箱（中心 c・3 本の単位の軸 ax / ay / az・半分の大きさ）。face は 'top' / 'bottom' / '+x' / '-x' / '+z' / '-z'（箱の軸で）。
 * 棚に立てかけた板・スイッチのシーソー（AquaEquip の見た目）
 */
export function frameBox(mb: MeshBuilder, c: readonly number[], ax: readonly number[], ay: readonly number[], az: readonly number[], half: readonly number[], color: (face: string) => RGB, sun: number, keep: (face: string) => boolean = () => true, grain = 0.15) {
  const [hx, hy, hz] = half;
  const w = (a: number, b: number, d: number): [number, number, number] => [c[0] + ax[0] * a + ay[0] * b + az[0] * d, c[1] + ax[1] * a + ay[1] * b + az[1] * d, c[2] + ax[2] * a + ay[2] * b + az[2] * d];
  const faces: [string, [number, number, number][], readonly number[]][] = [
    ['top', [w(-hx, hy, -hz), w(hx, hy, -hz), w(hx, hy, hz), w(-hx, hy, hz)], ay],
    ['bottom', [w(-hx, -hy, -hz), w(hx, -hy, -hz), w(hx, -hy, hz), w(-hx, -hy, hz)], [-ay[0], -ay[1], -ay[2]]],
    ['+z', [w(-hx, -hy, hz), w(hx, -hy, hz), w(hx, hy, hz), w(-hx, hy, hz)], az],
    ['-z', [w(-hx, -hy, -hz), w(hx, -hy, -hz), w(hx, hy, -hz), w(-hx, hy, -hz)], [-az[0], -az[1], -az[2]]],
    ['+x', [w(hx, -hy, -hz), w(hx, hy, -hz), w(hx, hy, hz), w(hx, -hy, hz)], ax],
    ['-x', [w(-hx, -hy, -hz), w(-hx, hy, -hz), w(-hx, hy, hz), w(-hx, -hy, hz)], [-ax[0], -ax[1], -ax[2]]],
  ];
  for (const [name, p, n] of faces) {
    if (!keep(name)) continue;
    const cc = color(name);
    const ids = p.map((q) => mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2], u8(cc[0]), u8(cc[1]), u8(cc[2]), sun, grain));
    mb.tri(ids[0], ids[1], ids[2], n[0], n[1], n[2]);
    mb.tri(ids[0], ids[2], ids[3], n[0], n[1], n[2]);
  }
}

/** z 軸まわりに傾けた箱（棚に立てかけた板） */
function tiltBox(mb: MeshBuilder, o: TiltPart, color: (face: string) => RGB, sun: number) {
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  frameBox(mb, o.c, [c, -s, 0], [s, c, 0], [0, 0, 1], o.half, color, sun, () => true, 0.3);
}

/** 縦の円柱（inward = true なら内向きの面：管の内側から見る砂の断面） */
function cylinder(mb: MeshBuilder, cx: number, cz: number, r: number, y0: number, y1: number, color: ColorFn, sun: number, opts: { inward?: boolean; caps?: boolean; seg?: number; topAt?: (x: number, z: number) => number } = {}) {
  const seg = opts.seg ?? 28;
  const sgn = opts.inward ? -1 : 1;
  const rows = Math.max(1, Math.ceil((y1 - y0) / 0.15));
  const cols: number[][] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const nx = Math.cos(a), nz = Math.sin(a);
    const x = cx + nx * r, z = cz + nz * r;
    const top = opts.topAt ? Math.min(y1, opts.topAt(x, z)) : y1;
    const col: number[] = [];
    for (let k = 0; k <= rows; k++) {
      const y = y0 + ((top - y0) * k) / rows;
      const c = color(x, y, z, nx * sgn, 0, nz * sgn);
      col.push(mb.vertex(x, y, z, nx * sgn, 0, nz * sgn, u8(c[0]), u8(c[1]), u8(c[2]), sun, 0.4));
    }
    cols.push(col);
  }
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const ex = Math.cos(a) * sgn, ez = Math.sin(a) * sgn;
    for (let k = 0; k < rows; k++) {
      mb.tri(cols[i][k], cols[i + 1][k], cols[i + 1][k + 1], ex, 0, ez);
      mb.tri(cols[i][k], cols[i + 1][k + 1], cols[i][k + 1], ex, 0, ez);
    }
  }
  if (opts.caps !== false && !opts.inward) {
    for (const [y, ny] of [[y1, 1], [y0, -1]] as const) {
      const c0 = color(cx, y, cz, 0, ny, 0);
      const center = mb.vertex(cx, y, cz, 0, ny, 0, u8(c0[0]), u8(c0[1]), u8(c0[2]), sun, 0.3);
      const ring: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        const c = color(x, y, z, 0, ny, 0);
        ring.push(mb.vertex(x, y, z, 0, ny, 0, u8(c[0]), u8(c[1]), u8(c[2]), sun, 0.3));
      }
      for (let i = 0; i < seg; i++) mb.tri(center, ring[i], ring[i + 1], 0, ny, 0);
    }
  }
}

/** 管の周りの輪（留め具・吸い込み口の縁）。中心線の向き u の回りの、内径 r0・外径 r1・長さ len の筒 */
function collar(mb: MeshBuilder, c: [number, number, number], u: [number, number, number], r0: number, r1: number, len: number, col: RGB, sun: number) {
  // u に直交する 2 軸
  const t: [number, number, number] = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const a: [number, number, number] = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]];
  const al = Math.hypot(...a);
  a[0] /= al; a[1] /= al; a[2] /= al;
  const b: [number, number, number] = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]];
  const seg = 24;
  const ring = (r: number, h: number, outward: number) => {
    const ids: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const ang = (i / seg) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const n: [number, number, number] = [(a[0] * ca + b[0] * sa) * outward, (a[1] * ca + b[1] * sa) * outward, (a[2] * ca + b[2] * sa) * outward];
      const p = [c[0] + u[0] * h + (a[0] * ca + b[0] * sa) * r, c[1] + u[1] * h + (a[1] * ca + b[1] * sa) * r, c[2] + u[2] * h + (a[2] * ca + b[2] * sa) * r];
      ids.push(mb.vertex(p[0], p[1], p[2], n[0], n[1], n[2], u8(col[0]), u8(col[1]), u8(col[2]), sun, 0.2));
    }
    return ids;
  };
  const strip = (A: number[], B: number[], dir: (i: number) => [number, number, number]) => {
    for (let i = 0; i < seg; i++) {
      const d = dir(i);
      mb.tri(A[i], A[i + 1], B[i + 1], d[0], d[1], d[2]);
      mb.tri(A[i], B[i + 1], B[i], d[0], d[1], d[2]);
    }
  };
  const radial = (sgn: number) => (i: number): [number, number, number] => {
    const ang = ((i + 0.5) / seg) * Math.PI * 2;
    return [(a[0] * Math.cos(ang) + b[0] * Math.sin(ang)) * sgn, (a[1] * Math.cos(ang) + b[1] * Math.sin(ang)) * sgn, (a[2] * Math.cos(ang) + b[2] * Math.sin(ang)) * sgn];
  };
  const h0 = -len / 2, h1 = len / 2;
  strip(ring(r1, h0, 1), ring(r1, h1, 1), radial(1));
  strip(ring(r0, h0, -1), ring(r0, h1, -1), radial(-1));
  strip(ring(r0, h1, 1), ring(r1, h1, 1), () => u);
  strip(ring(r0, h0, 1), ring(r1, h0, 1), () => [-u[0], -u[1], -u[2]]);
}

/**
 * 丸い穴の開いた板（上下の面・外周の側面・穴の内側の面）。穴は正方形の区画の中で、円と正方形の間を三角形でつなぐ。
 * 板の残りは、穴の区画の縁の座標で切った長方形の格子から作る。
 */
function slabWithHoles(mb: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, holes: { x: number; z: number; r: number }[], top: RGB, side: RGB, inner: RGB, sun: number) {
  const H = holes.map((h) => ({ ...h, s: h.r + 0.4 }));
  const xs = [x0, x1, ...H.flatMap((h) => [h.x - h.s, h.x + h.s])].sort((a, b) => a - b);
  const zs = [z0, z1, ...H.flatMap((h) => [h.z - h.s, h.z + h.s])].sort((a, b) => a - b);
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], n: [number, number, number], col: RGB) => {
    const ids = [a, b, c, d].map((q) => mb.vertex(q[0], q[1], q[2], n[0], n[1], n[2], u8(col[0]), u8(col[1]), u8(col[2]), sun, 0.15));
    mb.tri(ids[0], ids[1], ids[2], n[0], n[1], n[2]);
    mb.tri(ids[0], ids[2], ids[3], n[0], n[1], n[2]);
  };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const ax = xs[i], bx = xs[i + 1], az = zs[j], bz = zs[j + 1];
    if (bx - ax < 1e-4 || bz - az < 1e-4) continue;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (H.some((h) => Math.abs(mx - h.x) < h.s && Math.abs(mz - h.z) < h.s)) continue;
    quad([ax, y1, az], [bx, y1, az], [bx, y1, bz], [ax, y1, bz], [0, 1, 0], top);
    quad([ax, y0, az], [bx, y0, az], [bx, y0, bz], [ax, y0, bz], [0, -1, 0], side);
  }
  const N = 32;
  for (const h of H) {
    const circle: [number, number][] = [], square: [number, number][] = [];
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      circle.push([h.x + ca * h.r, h.z + sa * h.r]);
      const t = h.s / Math.max(Math.abs(ca), Math.abs(sa));
      square.push([h.x + ca * t, h.z + sa * t]);
    }
    for (let k = 0; k < N; k++) {
      const c0 = circle[k], c1 = circle[k + 1], s0 = square[k], s1 = square[k + 1];
      quad([c0[0], y1, c0[1]], [s0[0], y1, s0[1]], [s1[0], y1, s1[1]], [c1[0], y1, c1[1]], [0, 1, 0], top);
      quad([c0[0], y0, c0[1]], [s0[0], y0, s0[1]], [s1[0], y0, s1[1]], [c1[0], y0, c1[1]], [0, -1, 0], side);
      // 穴の内側の面（軸を向く。透明な管の中から板の厚みが見える）
      const ma = ((k + 0.5) / N) * Math.PI * 2;
      quad([c0[0], y0, c0[1]], [c1[0], y0, c1[1]], [c1[0], y1, c1[1]], [c0[0], y1, c0[1]], [-Math.cos(ma), 0, -Math.sin(ma)], inner);
    }
  }
  // 外周の側面
  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], side);
  quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], side);
  quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], side);
  quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], side);
}

/** 小さな輪（リングろ材）。中心 c、軸 n、輪の半径 R・太さ r */
function ring(mb: MeshBuilder, c: [number, number, number], n: [number, number, number], R: number, r: number, col: RGB, sun: number) {
  const t: [number, number, number] = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const a: [number, number, number] = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const al = Math.hypot(...a);
  a[0] /= al; a[1] /= al; a[2] /= al;
  const b: [number, number, number] = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const U = 8, V = 4;
  const ids: number[] = [];
  for (let i = 0; i <= U; i++) {
    const u = (i / U) * Math.PI * 2;
    const dx = a[0] * Math.cos(u) + b[0] * Math.sin(u), dy = a[1] * Math.cos(u) + b[1] * Math.sin(u), dz = a[2] * Math.cos(u) + b[2] * Math.sin(u);
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * Math.PI * 2;
      const nx = dx * Math.cos(v) + n[0] * Math.sin(v), ny = dy * Math.cos(v) + n[1] * Math.sin(v), nz = dz * Math.cos(v) + n[2] * Math.sin(v);
      const shade = 0.85 + 0.15 * Math.cos(v);
      ids.push(mb.vertex(c[0] + dx * R + nx * r, c[1] + dy * R + ny * r, c[2] + dz * R + nz * r, nx, ny, nz, u8(col[0] * shade), u8(col[1] * shade), u8(col[2] * shade), sun, 0.5));
    }
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
    const p = i * (V + 1) + j, q = (i + 1) * (V + 1) + j;
    mb.triByNormals(ids[p], ids[q], ids[q + 1]);
    mb.triByNormals(ids[p], ids[q + 1], ids[p + 1]);
  }
}

// ---------------- 色 ----------------

const WOOD = { top: hex('#5a4030'), side: hex('#3f2c21'), inner: hex('#33251c'), door: hex('#4a3427'), door2: hex('#523a2b'), dark: hex('#2a1d17') };
const PLATE = hex('#202225');
const SPONGE = [hex('#2c3a4c'), hex('#36485e'), hex('#1f2a38')];
const WOOL = [hex('#e8e6e0'), hex('#d4d2cc'), hex('#f4f2ec')];
const RING = [hex('#d8cfb8'), hex('#c4b89a'), hex('#e6dfcc'), hex('#a89c80')];
const BASKET = hex('#2b3a33');
const PUMP = [hex('#23272b'), hex('#3a4148')];
const BOXES = [hex('#b08a5c'), hex('#6a8fa6'), hex('#c9c3b5')];

function standColor(p: BoxPart): ColorFn {
  const tint = p.tint ?? 0;
  switch (p.look) {
    case 'sponge': {
      const base = SPONGE[tint % SPONGE.length];
      return (x, y, z) => {
        const n = noise3(x * 9, y * 9, z * 9, 71) * 0.5 + 0.5;
        const pore=hash2(Math.floor(x*13+z*9),Math.floor(y*13-z*7),82);
        return mixRGB(base,pore>.85?hex('#201f20'):n>.62?SPONGE[2]:SPONGE[1],pore>.85?.52:n*.6);
      };
    }
    case 'wool':
      return (x, y, z) => {
        const n = noise3(x * 6, y * 14, z * 6, 72) * 0.5 + 0.5;
        return mixRGB(WOOL[0],WOOL[n>.5?1:2],Math.abs(n-.5)*1.5+.19*Math.sin(x*5+y*19+z)**2);
      };
    case 'basket':
      return (x, y, z, nx, ny, nz) => {
        // 格子の目（0.3 間隔。頂点の間隔 0.1 の 3 つに 1 つが格子）の向こうにリングろ材の色
        const ax = Math.abs(nx) > 0.5 ? z : x, ay = Math.abs(ny) > 0.5 ? z : y;
        const fx = ((ax / 0.3 + 0.05) % 1 + 1) % 1, fy = ((ay / 0.3 + 0.05) % 1 + 1) % 1;
        if (fx < 0.3 || fy < 0.3) return BASKET;
        const h = hash2(Math.floor(x * 11), Math.floor(y * 11 + z * 11), 73);
        return mixRGB(RING[Math.floor(h * RING.length)], hex('#6b6350'), 0.3);
      };
    case 'pump':
      return () => PUMP[tint % PUMP.length];
    case 'box': {
      const base = BOXES[tint % BOXES.length];
      return (x, y, z, nx, ny) => mixRGB(base, hex('#2a2420'), ny > 0.5 ? 0 : 0.18);
    }
    case 'rug':
      return (x, y, z) => {
        const stripe = Math.floor((x + 40) / 1.6) % 2;
        const border = Math.min(Math.abs(x + 16), Math.abs(x - 16), Math.abs(z - 13), Math.abs(z - 26)) < 0.8;
        return border ? hex('#5a3a2e') : stripe ? hex('#7a5a46') : hex('#6a4c3c');
      };
    case 'book':
      return (x, y) => [hex('#5c3a3a'), hex('#3a4a5c'), hex('#5c5a3a'), hex('#3a5c46')][Math.floor((y + 12) / 0.28 + tint) % 4];
    case 'door':
      return () => (tint ? WOOD.door2 : WOOD.door);
    // 水槽の外の物（2026-12-02）：棚（明るい木）・エサの袋（黄色の袋に赤い帯と魚の絵の白い窓）・電源タップ（白）とスイッチ（赤 = 入）・
    // コード・別の水槽の砂と岩
    case 'rack':
      return (x, y, z, nx, ny) => mixRGB(hex('#b48a5e'), hex('#7a5a3c'), ny > 0.5 ? (noise3(x * 3, 0, z * 0.6, 81) * 0.5 + 0.5) * 0.25 : 0.35);
    // （エサの袋・電源タップ・スイッチ・プラグの形と色は foodBag / powerStrip が作る）
    case 'sand2':
      return (x, y, z) => mixRGB(hex('#c9b48a'), hex('#a8936c'), noise3(x * 4, y * 4, z * 4, 83) * 0.5 + 0.5);
    case 'rock2':
      return (x, y, z) => mixRGB(tint ? hex('#5f5a52') : hex('#6e6a62'), hex('#3e3a34'), noise3(x * 2.5, y * 2.5, z * 2.5, 84) * 0.5 + 0.5);
    default:
      return (_x, _y, _z, _nx, ny) => (ny > 0.5 ? WOOD.top : WOOD.side);
  }
}

// ---------------- 組み立て ----------------

export function buildStandMeshes(world: AquariumWorld): StandMeshes {
  const S = world.stand;
  const mb = new MeshBuilder();
  const outer = new MeshBuilder();
  const emissive = new MeshBuilder();
  const holes = S.columns.map((c) => ({ x: c.x, z: c.z, r: c.r + 0.005 }));

  // 水槽の底板（黒）と台の天板（木）
  slabWithHoles(mb, DECK.plate.minX, DECK.plate.maxX, DECK.plate.minZ, DECK.plate.maxZ, DECK.boardTop, DECK.top, holes, PLATE, PLATE, hex('#2c2f33'), 0.6);
  slabWithHoles(mb, DECK.board.minX, DECK.board.maxX, DECK.board.minZ, DECK.board.maxZ, DECK.y0, DECK.boardTop, holes, WOOD.top, WOOD.side, WOOD.side, 0.6);

  // 水槽台：内側を向く面は stand、外側を向く面は cabinetOuter（箱庭カメラで透かす）
  const C = CABINET;
  const insideCab = (p: [number, number, number]) => p[0] > C.minX + C.wall - 1e-3 && p[0] < C.maxX - C.wall + 1e-3 && p[2] > C.minZ + C.wall - 1e-3 && p[2] < C.maxZ - C.wall + 1e-3 && p[1] > C.floorTop - 1e-3 && p[1] < C.maxY + 1e-3;
  for (const p of S.opaque) {
    if (p.look !== 'cabinet' && p.look !== 'door') continue;
    const col = standColor(p);
    const colorOf = (f: string): RGB => (p.look === 'door' ? col(0, 0, 0, 0, 0, 0) : f === 'top' ? WOOD.top : WOOD.side);
    const probe = (n: [number, number, number], c: [number, number, number]): [number, number, number] => [c[0] + n[0] * 0.05, c[1] + n[1] * 0.05, c[2] + n[2] * 0.05];
    const a0 = mb.indexCount, b0 = outer.indexCount;
    flatBox(mb, p, (f) => (f === 'top' && p.name === 'floor' ? WOOD.inner : mixRGB(colorOf(f), WOOD.inner, 0.5)), 0.25, (_f, n, c) => insideCab(probe(n, c)));
    flatBox(outer, p, colorOf, 0.6, (_f, n, c) => !insideCab(probe(n, c)));
    recordRange(p.fid, 'stand', a0, mb.indexCount);
    recordRange(p.fid, 'outer', b0, outer.indexCount);
  }
  for (const o of S.oriented) {
    const b0 = outer.indexCount;
    orientedBox(outer, o, () => WOOD.door, 0.6);
    recordRange(o.fid, 'outer', b0, outer.indexCount);
  }
  // 棚に立てかけた板（明るい木。上面は少し明るく）
  for (const o of S.tilted) {
    const a0 = mb.indexCount;
    tiltBox(mb, o, (f) => (f === 'top' ? hex('#c49a6a') : hex('#9a744c')), 0.7);
    recordRange(o.fid, 'stand', a0, mb.indexCount);
  }
  // 扉の取っ手
  const hy = (C.floorTop + C.railY) / 2;
  const dw = (C.maxX - C.minX - C.wall * 2) / 3;
  for (const x of [C.minX + C.wall + dw - 0.6, C.minX + C.wall + dw + 0.6]) flatBox(outer, { min: [x - 0.12, hy - 1.0, C.maxZ], max: [x + 0.12, hy + 1.0, C.maxZ + 0.18] }, () => hex('#b8a888'), 0.7);

  // 濾過槽の中身・段の箱・部屋の家具
  for (const p of S.opaque) {
    if (p.look === 'cabinet' || p.look === 'door') continue;
    const col = standColor(p);
    const sun = p.look === 'rug' || p.look === 'book' || p.name === 'carton' ? 0.7 : 0.75;
    // 底面は床に接していて見えないので張らない（三角形の数を抑える）
    const noBottom = (f: string) => f !== 'bottom';
    const a0 = mb.indexCount;
    if (p.look === 'basket') {
      gridBox(mb, p, 0.1, col, sun, 0.4, noBottom);
      // 成形かごの上縁と補強リブ。かごの登録範囲に含める。
      const [x,y,z]=p.min,[u,v,w]=p.max;
      for(const edge of [z,w-.04]){
        flatBox(mb,{min:[x,v-.1,edge-.014],max:[u,v,edge+.054]},()=>BASKET,sun);
        const steps=Math.max(1,Math.floor((u-x)/.78));
        for(let j=0;j<=steps;j++){
          const a=x+(u-x-.043)*j/steps;
          flatBox(mb,{min:[a,y,edge-.01],max:[a+.043,v-.09,edge+.05]},()=>BASKET,sun);
        }
      }
      // 上面にこぼれたリングろ材
      const rng = mulberry32(Math.round((p.min[0] + 20) * 100 + p.min[2] * 7));
      const area = (p.max[0] - p.min[0]) * (p.max[2] - p.min[2]);
      for (let i = 0; i < area * 5; i++) {
        const x = p.min[0] + 0.12 + rng() * (p.max[0] - p.min[0] - 0.24), z = p.min[2] + 0.12 + rng() * (p.max[2] - p.min[2] - 0.24);
        const tilt = rng() * 1.2, a = rng() * Math.PI * 2;
        const n: [number, number, number] = [Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)];
        ring(mb, [x, p.max[1] + 0.03, z], n, 0.085, 0.035, RING[Math.floor(rng() * RING.length)], sun);
      }
    } else if (p.look === 'sponge' || p.look === 'wool') {
      gridBox(mb, p, 0.18, col, sun, 0.7, noBottom);
    } else if (p.look === 'rug') {
      gridBox(mb, p, 0.8, col, sun, 0.5, (f) => f === 'top');
    } else if (p.look === 'book') {
      gridBox(mb, p, 0.14, col, sun, 0.3, noBottom);
    } else if (p.look === 'bag') {
      foodBag(mb, p, [0, 0, 1]);
    } else if (p.look === 'strip' || p.look === 'switch' || p.look === 'plug') {
      // （powerStrip がまとめて作る）
    } else if (p.look === 'sand2' || p.look === 'rock2') {
      gridBox(mb, p, 0.5, col, sun, 0.6, noBottom);
    } else {
      flatBox(mb, p, (f) => col(0, 0, 0, 0, f === 'top' ? 1 : 0, 0), sun);
    }
    recordRange(p.fid, 'stand', a0, mb.indexCount);
  }
  // 段の箱のラベル（前面の白い札）
  for (const p of S.opaque.filter((q) => q.name.startsWith('step'))) {
    const cx = (p.min[0] + p.max[0]) / 2, cy = p.max[1] - 0.3;
    const a0 = mb.indexCount;
    flatBox(mb, { min: [cx - 0.45, cy - 0.18, p.max[2]], max: [cx + 0.45, cy + 0.12, p.max[2] + 0.02] }, () => hex('#e8e2d4'), 0.75);
    recordRange(p.fid, 'stand', a0, mb.indexCount);
  }
  for (const c of S.cyls) {
    const col: ColorFn = c.look === 'bucket' ? (_x, y) => (y > c.y1 - 0.25 ? hex('#3c6a8a') : hex('#4a7a9a')) : (_x, y) => (y > c.y1 - 0.12 || y < c.y0 + 0.12 ? hex('#c9c3b5') : y > c.y0 + 0.4 && y < c.y1 - 0.4 ? hex('#d06a3e') : hex('#ea9a62'));
    const a0 = mb.indexCount;
    cylinder(mb, c.c[0], c.c[1], c.r, c.y0, c.y1, col, 0.7, { seg: 32 });
    recordRange(c.fid, 'stand', a0, mb.indexCount);
  }

  // 管の付け根の黒い留め具（天板の下）・吸い込み口の縁・ポンプの吐出口
  const black = hex('#1a1c1f');
  for (const h of holes) collar(mb, [h.x, DECK.y0 - 0.14, h.z], [0, 1, 0], h.r - 0.004, h.r + 0.17, 0.28, black, 0.4);
  const p0 = S.ret.pts[0], u0 = S.ret.tangentAt(0);
  collar(mb, [p0[0] + u0[0] * 0.12, p0[1] + u0[1] * 0.12, p0[2] + u0[2] * 0.12], u0, S.ret.outer, S.ret.outer + 0.16, 0.26, hex('#2f4a3a'), 0.75);
  collar(mb, [S.outlet[0], S.outlet[1], S.outlet[2] - 0.12], S.outletDir, S.ret.outer, S.ret.outer + 0.1, 0.22, hex('#2f4a3a'), 0.8);
  // 排水管の下端の落水口（短い黒い筒の縁）
  const de = S.drain.pts[1];
  collar(mb, [de[0], de[1] + 0.12, de[2]], [0, 1, 0], S.drain.outer, S.drain.outer + 0.1, 0.24, black, 0.6);

  // 滝へ戻る管（管そのものは AquariumPlumbingFx の透明な管）：吸い込み口の縁と、頂上の口の灰色の縁
  {
    const q0 = S.fall.pts[0], v0 = S.fall.tangentAt(0);
    collar(mb, [q0[0] + v0[0] * 0.12, q0[1] + v0[1] * 0.12, q0[2] + v0[2] * 0.12], v0, S.fall.outer, S.fall.outer + 0.14, 0.24, hex('#2f4a3a'), 0.75);
  }
  collar(mb, [S.fall.pts[S.fall.pts.length - 1][0], S.fall.pts[S.fall.pts.length - 1][1] + 0.1, S.fall.pts[S.fall.pts.length - 1][2]], [0, -1, 0], S.fall.inner, S.fall.outer + 0.06, 0.2, hex('#6c757a'), 0.7);

  // 管が砂を貫く所：管の内側から見える砂の層（内向きの円筒。外からは裏面で見えない）
  for (const c of S.columns) sandSleeve(mb, world, c.x, c.z, c.r + SLEEVE_PAD);

  // 台の中の照明：濾過槽の真上、天板の裏の LED の帯
  flatBox(emissive, { min: [SUMP.minX + 0.5, DECK.y0 - 0.1, -0.35], max: [SUMP.maxX - 0.5, DECK.y0 - 0.01, 0.35] }, () => hex('#fff4dc'), 1);
  flatBox(mb, { min: [SUMP.minX + 0.3, DECK.y0 - 0.06, -0.5], max: [SUMP.maxX - 0.3, DECK.y0, 0.5] }, () => hex('#9a9da0'), 0.5, (f) => f !== 'top');

  // 電源タップ（本体・差込口・プラグ・コード）は 1 つの範囲（タップを動かすと編集中の影ごと動く）
  const ps0 = mb.indexCount;
  powerStrip(mb, emissive, S.opaque);
  recordRange(S.opaque.find((q) => q.name === 'powerStrip')?.fid, 'stand', ps0, mb.indexCount);
  // 自作の置き物（AquaFieldProps）：当たり判定と同じ距離関数から三角形を作る
  for (const p of S.props) {
    if (p.physics || p.model) continue; // 材質を切り替える模型は個別の描画範囲へ
    const a0 = mb.indexCount, c = p.color, m = 0.08;
    if (p.draw) {
      p.draw(mb);
      recordRange(p.fid, 'stand', a0, mb.indexCount);
      continue;
    }
    const rgb: RGB = [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
    const size = Math.max(p.box.max[0] - p.box.min[0], p.box.max[1] - p.box.min[1], p.box.max[2] - p.box.min[2]);
    surfaceNets(p.sd, { min: [p.box.min[0] - m, p.box.min[1] - m, p.box.min[2] - m], max: [p.box.max[0] + m, p.box.max[1] + m, p.box.max[2] + m] }, clamp(size / 40, 0.04, 0.2), mb, (x, y, z, nx, ny, nz) => {
      const k = 0.88 + 0.12 * ny;
      return mb.vertex(x, y, z, nx, ny, nz, u8(rgb[0] * k), u8(rgb[1] * k), u8(rgb[2] * k), 0.7, 0.15);
    });
    recordRange(p.fid, 'stand', a0, mb.indexCount);
  }
  return { stand: mb.finish(), cabinetOuter: outer.finish(), emissive: emissive.finish() };
}

/**
 * 折れ線に沿った不透明な管（外面だけ）。色は面の上向きの度合い u（−1..1）で決める（上側に明るい光沢の筋）
 */
export function smoothTube(mb: MeshBuilder, pts: readonly (readonly number[])[], r: number, color: (u: number) => RGB, sun: number, seg = 16) {
  let prev: number[] | null = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    // 断面の基準（管の向きに垂直）：水平の向きを優先
    let ux = -tz, uy = 0, uz = tx;
    let ul = Math.hypot(ux, uy, uz);
    if (ul < 1e-3) { ux = -1; uy = 0; uz = 0; ul = 1; }
    ux /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const ids: number[] = [];
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      const col = color(ny);
      ids.push(mb.vertex(pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, u8(col[0]), u8(col[1]), u8(col[2]), sun, 0.05));
    }
    if (prev) for (let k = 0; k < seg; k++) {
      mb.triByNormals(prev[k], ids[k], ids[k + 1]);
      mb.triByNormals(prev[k], ids[k + 1], prev[k + 1]);
    }
    prev = ids;
  }
}

// ---------------- 水槽の外の物（2026-12-03 作り直し） ----------------

/**
 * 観賞魚のエサの袋：中身でふくらんだ袋（縁は薄く、真ん中が厚い）・上の熱で閉じた封（細かなギザギザの筋）・黄色の地に赤い帯と
 * 白い文字の印・白い窓に描いた魚の絵（橙色の魚と水色の水）。face = 絵の面の向き（箱の薄い向き）。当たり判定は箱のまま
 */
export function foodBag(mb: MeshBuilder, p: Box, face: [number, number, number], opened = false, outputScale = 1) {
  const cx = (p.min[0] + p.max[0]) / 2, cz = (p.min[2] + p.max[2]) / 2;
  const alongX = Math.abs(face[2]) > 0.5;
  // 袋の座標：u = 横（幅）、v = 上、w = 絵の面の向き（厚み）
  const W = alongX ? p.max[0] - p.min[0] : p.max[2] - p.min[2];
  const T = alongX ? p.max[2] - p.min[2] : p.max[0] - p.min[0];
  const H = p.max[1] - p.min[1], seal = Math.min(0.5, H * 0.12);
  const hw = W / 2, hb = (H - seal) / 2, vb = p.min[1] + hb;
  const toLocal = (x: number, y: number, z: number): [number, number, number] => {
    const dx = x - cx, dz = z - cz;
    // u は絵の面を正面から見て右（face × 上）
    const ux = -face[2], uz = face[0];
    return [dx * ux + dz * uz, y, dx * face[0] + dz * face[2]];
  };
  const sdf = (x: number, y: number, z: number) => {
    const [u, yy, w] = toLocal(x, y, z);
    const v = yy - vb;
    // ふくらみ：縁ほど薄い（横は 4 乗・縦は 6 乗の丸み）
    const fu = Math.max(0, 1 - Math.pow(Math.abs(u) / hw, 4)), fv = Math.max(0, 1 - Math.pow(Math.abs(v) / hb, 6));
    const half = 0.04 + (T / 2 - 0.04) * Math.sqrt(fu * fv);
    const body = Math.max(Math.abs(w) - half, Math.abs(u) - hw, Math.abs(v) - hb);
    // 上の封（薄い板。上の縁は細かなギザギザ）
    const sv = yy - (p.min[1] + H - seal / 2);
    const jag = 0.025 * Math.abs((((u * 9) % 1) + 1) % 1 - 0.5);
    const sealD = Math.max(Math.abs(w) - 0.05, Math.abs(u) - hw * 0.98, Math.abs(sv) - seal / 2 + jag);
    // 開封した袋（2026-12-03）：封は破れて根元の不揃いな切れ端だけ。口（袋の上の端）は開いて中が暗く見える
    if (opened) {
      const rag = 0.06 + 0.1 * Math.abs(Math.sin(u * 23) * Math.cos(u * 7));
      const stub = Math.max(Math.abs(w) - 0.05, Math.abs(u) - hw * 0.98, Math.abs(sv + seal / 2 - rag / 2) - rag / 2);
      return Math.min(body, stub);
    }
    return Math.min(body, sealD);
  };
  const Y = hex('#ecbd2c'), Y2 = hex('#d9a41e'), RED = hex('#c8322a'), WHITE = hex('#f4f0e4'), INK = hex('#26334a');
  const color = (x: number, y: number, z: number): RGB => {
    const [u, yy, w] = toLocal(x, y, z);
    const v = (yy - p.min[1]) / H; // 0 = 下, 1 = 上
    const un = u / hw; // −1..1
    if (opened && v > 1 - seal / H - 0.06 && Math.abs(w) < T * 0.3) return hex('#3a2a1c');
    if (v > 1 - seal / H - 0.01) return ((((u * 18) % 1) + 1) % 1) < 0.5 ? hex('#d8d2c2') : hex('#b9b2a2');
    if (w < 0) {
      // 裏：黄色の地に白い表示の欄と細い文字の行
      if (Math.abs(un) < 0.62 && v > 0.25 && v < 0.62) return Math.floor(v * 40) % 3 === 0 && Math.abs(un) < 0.5 ? INK : WHITE;
      return mixRGB(Y, Y2, noise3(x * 2, y * 2, z * 2, 91) * 0.5 + 0.5);
    }
    // 表：上寄りの赤い帯（白い太字の印）
    if (v > 0.64 && v < 0.82) {
      const lx = un * 3.2, ly = (v - 0.73) / 0.09;
      const glyph = Math.abs(ly) < 0.55 && Math.abs(lx) < 2.6 && (Math.floor((lx + 3) * 2.2) % 2 === 0 || Math.abs(ly) < 0.15);
      return glyph ? WHITE : RED;
    }
    // 白い窓の中の魚の絵：水色の水・橙の魚（胴・尾・背びれ・目）
    const wx = un, wy = (v - 0.4) / 0.22;
    if ((wx * wx) / 0.62 + wy * wy < 1) {
      const bx = (wx + 0.08) / 0.42, by = wy / 0.5;
      const bodyIn = bx * bx + by * by < 1;
      const tailIn = wx > 0.3 && wx < 0.62 && Math.abs(wy) < (wx - 0.3) * 2.2;
      const finIn = Math.abs(wx + 0.05) < 0.16 && wy > 0.4 && wy < 0.75 - Math.abs(wx + 0.05) * 1.6;
      if (Math.hypot(wx + 0.32, wy - 0.12) < 0.06) return hex('#151515');
      if (bodyIn || tailIn || finIn) return bx < -0.2 ? hex('#f08a2c') : by < -0.35 ? hex('#f6d0a0') : hex('#e8642a');
      if (wy < -0.62) return hex('#58a8c8');
      return mixRGB(WHITE, hex('#bfe4ee'), 0.5 + 0.5 * Math.sin((wx + wy) * 9));
    }
    // 下の小さな印（紺の帯）
    if (v > 0.06 && v < 0.12 && Math.abs(un) < 0.7) return INK;
    return mixRGB(Y, Y2, noise3(x * 2, y * 2, z * 2, 91) * 0.5 + 0.5);
  };
  const m = 0.08;
  surfaceNets(sdf, { min: [p.min[0] - m, p.min[1] - m, p.min[2] - m], max: [p.max[0] + m, p.max[1] + m, p.max[2] + m] }, 0.06, mb, (x, y, z, nx, ny, nz) => {
    const c = color(x, y, z);
    return mb.vertex(x * outputScale, y * outputScale, z * outputScale, nx, ny, nz, u8(c[0]), u8(c[1]), u8(c[2]), 0.75, 0.15);
  });
}

/**
 * スイッチ付きの電源タップ（日本で一般的な、口ごとにスイッチの付いた白いタップ）：白い本体・上面の差込口（少し盛り上がった枠と
 * 縦の 2 本の穴）・口ごとの赤いスイッチ（入 = 赤く光る：emissive。切 = 暗い赤）・差したプラグとそのコード（台の中のポンプへ）・
 * 本体の電源コード（部屋の壁の方へ）。部品の箱（当たり判定）は AquaStand.opaque の powerStrip / switchN / plug
 */
function powerStrip(mb: MeshBuilder, emissive: MeshBuilder, parts: readonly BoxPart[]) {
  const P = POWER_STRIP, fl = P.y0, top = fl + P.h;
  const body = parts.find((q) => q.name === 'powerStrip');
  if (!body) return;
  const WHITE = hex('#f1eee6'), SIDE = hex('#d9d4c8'), PLATE = hex('#e6e2d8'), HOLE = hex('#1c1c1e');
  // 本体：上面は白、側面は少し影。下の縁に細い灰色の帯（滑り止め）
  flatBox(mb, { min: [P.x0, fl + 0.06, P.z0], max: [P.x1, top, P.z1] }, (f) => (f === 'top' ? WHITE : SIDE), 0.8, (f) => f !== 'bottom', 0.05);
  flatBox(mb, { min: [P.x0 + 0.05, fl, P.z0 + 0.05], max: [P.x1 - 0.05, fl + 0.06, P.z1 - 0.05] }, () => hex('#9a958a'), 0.7, (f) => f !== 'bottom' && f !== 'top', 0.05);
  const zc = (P.z0 + P.z1) / 2;
  for (let i = 0; i < P.n; i++) {
    const cx = P.x0 + P.pitch * (i + 0.5) - 0.12;
    // 差込口の枠と、縦（z 向き）の 2 本の穴（左が少し長い）
    flatBox(mb, { min: [cx - 0.36, top, zc - 0.4], max: [cx + 0.36, top + 0.04, zc + 0.4] }, () => PLATE, 0.8, (f) => f !== 'bottom', 0.03);
    flatBox(mb, { min: [cx - 0.2, top + 0.04, zc - 0.17], max: [cx - 0.14, top + 0.046, zc + 0.17] }, () => HOLE, 0.5, (f) => f === 'top');
    flatBox(mb, { min: [cx + 0.14, top + 0.04, zc - 0.13], max: [cx + 0.2, top + 0.046, zc + 0.13] }, () => HOLE, 0.5, (f) => f === 'top');
    // （スイッチ（シーソー）は手前の側面の動く部品：AquaEquip の見た目）
  }
  // 差したプラグ（灰色の箱・刃は口の中）とそのコード：プラグの奥から床へ下り、濾過槽の右の壁を上ってポンプ室のポンプへ
  const pl = parts.find((q) => q.name === 'plug');
  const CORD = hex('#2c2e32');
  // 照明のプラグ（白。コードは AquaEquip の見た目：照明の位置で引き直す）
  const pl2 = parts.find((q) => q.name === 'plug2');
  if (pl2) flatBox(mb, pl2, (f) => (f === 'top' ? hex('#f4f2ec') : hex('#d8d4ca')), 0.75, (f) => f !== 'bottom', 0.05);
  // エアポンプのプラグ（白。コードは AquaAirView：エアポンプの位置で引き直す）
  const pl3 = parts.find((q) => q.name === 'plug3');
  if (pl3) flatBox(mb, pl3, (f) => (f === 'top' ? hex('#f2f0ea') : hex('#d4d0c6')), 0.75, (f) => f !== 'bottom', 0.05);
  if (pl) {
    flatBox(mb, pl, (f) => (f === 'top' ? hex('#5a5d62') : hex('#46494e')), 0.75, (f) => f !== 'bottom', 0.05);
    const px = (pl.min[0] + pl.max[0]) / 2, py = pl.max[1] - 0.12;
    const cord: number[][] = [
      [px, py, pl.min[2] + 0.02], [px, py - 0.05, pl.min[2] - 0.35], [px - 0.2, fl + 0.07, pl.min[2] - 0.9],
      [SUMP.maxX + 0.25, fl + 0.07, -4.6], [SUMP.maxX + 0.1, fl + 0.5, -5.2], [SUMP.maxX + 0.1, SUMP.rimY + 0.15, -5.3],
      [SUMP.maxX - 0.7, SUMP.rimY + 0.2, -5.3], [7.6, -9.0, -5.1],
    ];
    smoothTube(mb, cord, 0.07, (u) => mixRGB(CORD, hex('#5a5e66'), Math.max(0, u) * 0.6), 0.7, 8);
  }
  // 本体の電源コード：右の端から台の床を手前へ → 開いた扉から部屋の床へ下り、壁の方へ
  const rf = ROOM.floorY + 0.08;
  const pc: number[][] = [[P.x1 + 0.02, fl + 0.3, zc], [P.x1 + 0.5, fl + 0.08, zc + 0.6], [17.3, fl + 0.08, 8.0], [16.8, fl + 0.08, CABINET.maxZ - 0.5], [16.4, rf, CABINET.maxZ + 0.6], [14.0, rf, 15.5], [8.0, rf, 19.0]];
  smoothTube(mb, pc, 0.075, (u) => mixRGB(hex('#e8e4da'), hex('#ffffff'), Math.max(0, u) * 0.5), 0.75, 8);
}

/** 管が砂を貫く所の穴の半径の、管の外径からの余白（砂の網の丸い穴と砂の断面の円筒が同じ円になるように共有する） */
export const SLEEVE_PAD = 0.012;

/** 砂の断面（地表から底板まで、層の色）。管の内側から見える */
function sandSleeve(mb: MeshBuilder, world: AquariumWorld, cx: number, cz: number, r: number) {
  const sand = [hex('#c5b085'), hex('#a48f6a'), hex('#dccba0')], gravel = hex('#3a322b');
  cylinder(
    mb,
    cx,
    cz,
    r,
    DECK.top,
    TANK.waterY,
    (x, y, z) => {
      if (y < 0.3) return gravel;
      const band = Math.sin(y * 9 + noise3(x * 0.7, y, z * 0.7, 9) * 3) * 0.5 + 0.5;
      const top = world.groundAt(x, z);
      // 管の中の陰（光が届きにくい）なので暗めに
      const c = y > top - 0.12 ? sand[2] : mixRGB(sand[0], sand[1], clamp(band, 0, 1) * 0.6);
      return [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55] as RGB;
    },
    0.15,
    { inward: true, caps: false, seg: 32, topAt: (x, z) => world.groundAt(x, z) },
  );
}
