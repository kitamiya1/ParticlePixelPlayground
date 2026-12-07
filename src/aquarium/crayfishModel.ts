// アメリカザリガニの形（2026-12-03）。カニ（crabModel）と同じく、部位ごとの SDF を「そのボーンのローカル座標」で定義し、
// Surface Nets で三角形にして、ボーン行列で剛体として動かす（描画は AquariumRenderer.addBonedMesh：カニと同じシェーダー）。
// - 頭胸部（甲）：前後に長い円筒形。額角（前の尖り）・頸溝（甲の中ほどの溝）・柄のある眼・第 1 触角（短い 2 本）・口の部分。
// - 腹部：6 節。前の 3 節（abd1）と後ろの 3 節（abd2）の 2 ボーン + 尾扇（尾節と左右の尾肢：fan）。後ろへ跳ねるときに下へ曲げる。
// - ハサミ（左右）：腕（長節＋腕節：arm）→ 掌部と不動指（hand）→ 可動指（finger。掌の外側の付け根を軸に、水平に開く）。
//   表面の粒（白っぽい疣）は色で。
// - 歩脚（左右 4 本）：1 ボーンずつ。付け根から外・上へ膝 → 下へ足先。向きと長さ（拡大縮小）で足先を地面へ置く。
// - 第 2 触角（左右）：体長ほどの長い鞭。根元の 1 ボーンで揺らす。
// 寸法は size = 1・各倍率 1 のとき（m）。ローカル座標：+X = 左, +Y = 上, +Z = 前（AquaCrayfish の体の座標と同じ）。
// 色は実物（赤〜赤褐色、ハサミは鮮やかな赤で白い疣、腹側は淡い）を参考にした。

import { hex, mixRGB, noise3, type RGB } from '../core/math';
import { MeshBuilder, surfaceNets, type TriMesh } from '../render/pixelmesh/MeshBuild';
import { sdCapsule, sdEllipsoid, sdSphere, smin, type Box3Like, type Sdf } from '../visual/sdf/sdf';

export const CRAY_BONE = { body: 0, armL: 1, handL: 2, fingerL: 3, armR: 4, handR: 5, fingerR: 6, abd1: 15, abd2: 16, fan: 17, antL: 18, antR: 19 } as const;
/** 歩脚のボーン（sx = +1 左 / −1 右、i = 0 最前 … 3 最後） */
export const crayLegBone = (sx: 1 | -1, i: number) => 7 + (sx === 1 ? 0 : 4) + i;
export const CRAY_BONE_COUNT = 20;

/** 形の寸法（体の大きさ・各倍率から） */
export interface CrayShape {
  s: number;
  claw: number;
  tail: number;
  leg: number;
  ant: number;
  colors: { body: number; claw: number; dark: number; belly: number };
}

/** 歩脚の付け根（体の座標）・休みの足先（根の座標：付け根からの外向き・前後。y = 地面）。体の大きさ 1 */
export const CRAY_LEGS = [
  { hip: [0.075, 0.11, 0.19], out: 0.27, fwd: 0.33 },
  { hip: [0.085, 0.1, 0.11], out: 0.3, fwd: 0.16 },
  { hip: [0.09, 0.1, 0.03], out: 0.31, fwd: 0.0 },
  { hip: [0.085, 0.1, -0.05], out: 0.28, fwd: -0.15 },
] as const;
/** 歩脚の休みの形の、付け根 → 足先（ボーンの座標。外向き = sx·X） */
export const crayLegRest = (sx: 1 | -1, L: number): [number, number, number] => [sx * 0.27 * L, -0.11 * L, 0];

/** 腹部の付け根（体の座標）・節の長さ */
export const CRAY_ABD = { base: [0, 0.17, -0.13] as const, seg1: 0.21, seg2: 0.19, fold1: 0.36, fold2: 0.42 };
/** 第 2 触角の根元（体の座標） */
export const CRAY_ANT = [0.045, 0.235, 0.33] as const;
/** 可動指の付け根（手のボーンの座標。外 = sx·X） */
export const crayFingerHinge = (sx: 1 | -1, k: number): [number, number, number] => [sx * 0.03 * k, 0.004 * k, 0.15 * k];

interface Part {
  bone: number;
  sdf: Sdf;
  box: Box3Like;
  cell: number;
  color: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => RGB;
}

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box3Like => ({ min: [x0, y0, z0], max: [x1, y1, z1] });
const col = (c: number): RGB => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

function parts(S: CrayShape): Part[] {
  const s = S.s, k = S.claw * s, tl = S.tail, lg = S.leg * s;
  const BODY = col(S.colors.body), CLAW = col(S.colors.claw), DARK = col(S.colors.dark), BELLY = col(S.colors.belly);
  const LIGHT = mixRGB(CLAW, hex('#f0c090'), 0.45);
  const WART = hex('#f2e2c8');
  const EYE = hex('#120806');
  const out: Part[] = [];
  const shade = (base: RGB, x: number, y: number, z: number, ny: number, f = 14) => {
    const m = noise3(x * f / s, y * f / s, z * f / s, 31) * 0.5 + 0.5;
    let c = mixRGB(mixRGB(base, DARK, 0.35), base, Math.min(1, m * 1.5));
    if (ny > 0.3) c = mixRGB(c, mixRGB(base, hex('#ffb090'), 0.3), (ny - 0.3) * 0.5);
    return c;
  };

  // ---------------- 頭胸部 ----------------
  const body: Sdf = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0.19 * s, 0.1 * s, 0.135 * s, 0.115 * s, 0.25 * s);
    // 胸の下（歩脚の付け根）
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.12 * s, 0.07 * s, 0.1 * s, 0.055 * s, 0.2 * s), 0.03 * s);
    // 額角
    d = smin(d, sdCapsule(x, y, z, 0, 0.22 * s, 0.3 * s, 0, 0.215 * s, 0.43 * s, 0.03 * s, 0.006 * s), 0.02 * s);
    for (const sx of [1, -1]) {
      // 眼（柄）
      d = smin(d, sdCapsule(x, y, z, sx * 0.03 * s, 0.22 * s, 0.31 * s, sx * 0.055 * s, 0.245 * s, 0.36 * s, 0.014 * s, 0.012 * s), 0.01 * s);
      d = Math.min(d, sdSphere(x, y, z, sx * 0.058 * s, 0.248 * s, 0.365 * s, 0.022 * s));
      // 第 1 触角（短い 2 本ずつ）
      d = Math.min(d, sdCapsule(x, y, z, sx * 0.02 * s, 0.2 * s, 0.36 * s, sx * 0.04 * s, 0.24 * s, 0.52 * s, 0.009 * s, 0.006 * s));
      // 第 2 触角の付け根の板（鱗片）
      d = smin(d, sdEllipsoid(x, y, z, sx * 0.06 * s, 0.215 * s, 0.37 * s, 0.022 * s, 0.01 * s, 0.05 * s), 0.01 * s);
      // 口の部分（顎脚）
      d = smin(d, sdCapsule(x, y, z, sx * 0.025 * s, 0.12 * s, 0.3 * s, sx * 0.02 * s, 0.1 * s, 0.37 * s, 0.014 * s, 0.009 * s), 0.012 * s);
    }
    return d - noise3(x * 70 / s, y * 70 / s, z * 70 / s, 8) * 0.0025 * s;
  };
  const bodyColor = (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
    for (const sx of [1, -1]) if (Math.hypot(x - sx * 0.058 * s, y - 0.248 * s, z - 0.365 * s) < 0.026 * s) return EYE;
    if (y < 0.13 * s || ny < -0.4) return mixRGB(BELLY, BODY, 0.25);
    let c = shade(BODY, x, y, z, ny);
    // 頸溝（甲の中ほどの溝）・背の線
    if (Math.abs(z - 0.13 * s) < 0.012 * s && y > 0.2 * s) c = mixRGB(c, DARK, 0.7);
    if (Math.abs(x) < 0.008 * s && z < 0.13 * s && y > 0.28 * s) c = mixRGB(c, DARK, 0.35);
    // 粒（暗い点）
    if (noise3(x * 90 / s, y * 90 / s, z * 90 / s, 3) > 0.55) c = mixRGB(c, DARK, 0.5);
    if (z > 0.3 * s) c = mixRGB(c, CLAW, 0.35);
    return c;
  };
  out.push({ bone: CRAY_BONE.body, sdf: body, box: box(-0.18 * s, 0.03 * s, -0.18 * s, 0.18 * s, 0.33 * s, 0.56 * s), cell: 0.014 * s, color: bodyColor });

  // ---------------- 腹部 ----------------
  const seg = (z0: number, n: number, len: number, w0: number, w1: number, h0: number) => (x: number, y: number, z: number) => {
    let d = Infinity;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const w = w0 + (w1 - w0) * t, h = h0 * (1 - 0.2 * t);
      d = smin(d, sdEllipsoid(x, y, z, 0, -0.005 * s, z0 - len * t, w, h, (len / n) * 0.72), 0.012 * s);
    }
    return d;
  };
  const segColor = (len: number, n: number) => (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
    if (ny < -0.35) return BELLY;
    let c = shade(BODY, x, y, z, ny);
    const u = ((-z / len) * n) % 1;
    if (u > 0.78 || u < 0.06) c = mixRGB(c, DARK, 0.55);
    if (Math.abs(x) > 0.07 * s && ny < 0.2) c = mixRGB(c, BELLY, 0.3);
    return c;
  };
  const L1 = CRAY_ABD.seg1 * s * tl, L2 = CRAY_ABD.seg2 * s * tl;
  out.push({ bone: CRAY_BONE.abd1, sdf: seg(0, 3, L1, 0.11 * s, 0.095 * s, 0.08 * s), box: box(-0.14 * s, -0.11 * s, -L1 - 0.06 * s, 0.14 * s, 0.11 * s, 0.05 * s), cell: 0.013 * s, color: segColor(L1, 3) });
  out.push({ bone: CRAY_BONE.abd2, sdf: seg(0, 3, L2, 0.09 * s, 0.065 * s, 0.065 * s), box: box(-0.12 * s, -0.09 * s, -L2 - 0.05 * s, 0.12 * s, 0.09 * s, 0.05 * s), cell: 0.012 * s, color: segColor(L2, 3) });
  // 尾扇：尾節（中）と尾肢（左右）。平たく広がる
  const fan: Sdf = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0, -0.07 * s, 0.04 * s, 0.012 * s, 0.075 * s);
    for (const sx of [1, -1]) {
      d = smin(d, sdEllipsoid(x, y, z, sx * 0.045 * s, -0.002 * s, -0.065 * s, 0.032 * s, 0.01 * s, 0.07 * s), 0.008 * s);
      d = smin(d, sdEllipsoid(x, y, z, sx * 0.08 * s, -0.004 * s, -0.055 * s, 0.03 * s, 0.009 * s, 0.065 * s), 0.008 * s);
    }
    return smin(d, sdEllipsoid(x, y, z, 0, 0, -0.005 * s, 0.05 * s, 0.03 * s, 0.03 * s), 0.015 * s);
  };
  out.push({ bone: CRAY_BONE.fan, sdf: fan, box: box(-0.13 * s, -0.05 * s, -0.17 * s, 0.13 * s, 0.05 * s, 0.04 * s), cell: 0.009 * s, color: (x, y, z, _nx, ny) => (z < -0.11 * s ? mixRGB(BODY, DARK, 0.5) : ny < -0.4 ? BELLY : shade(BODY, x, y, z, ny, 20)) });

  // ---------------- ハサミ ----------------
  const A = 0.24 * k, H = 0.27 * k;
  for (const [sx, arm, hand, finger] of [[1, CRAY_BONE.armL, CRAY_BONE.handL, CRAY_BONE.fingerL], [-1, CRAY_BONE.armR, CRAY_BONE.handR, CRAY_BONE.fingerR]] as const) {
    // 腕：長節（細め）→ 腕節（太い節）
    const armSdf: Sdf = (x, y, z) => smin(sdCapsule(x, y, z, 0, 0, 0, 0, 0, A * 0.85, 0.022 * k, 0.03 * k), sdEllipsoid(x, y, z, 0, 0.004 * k, A * 0.92, 0.036 * k, 0.03 * k, 0.045 * k), 0.015 * k);
    const armColor = (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
      if (ny < -0.4) return mixRGB(BELLY, CLAW, 0.4);
      let c = shade(CLAW, x, y, z, ny, 18);
      if (noise3(x * 120 / k, y * 120 / k, z * 120 / k, 5) > 0.5 && ny > 0) c = mixRGB(c, WART, 0.55);
      return c;
    };
    out.push({ bone: arm, sdf: armSdf, box: box(-0.06 * k, -0.06 * k, -0.04 * k, 0.06 * k, 0.06 * k, A + 0.06 * k), cell: 0.01 * k, color: armColor });
    // 掌部（上下に平たく幅広）と、内側の不動指
    const handSdf: Sdf = (x, y, z) => {
      const palm = sdEllipsoid(x, y, z, sx * 0.004 * k, 0, 0.085 * k, 0.052 * k, 0.03 * k, 0.1 * k);
      const fixed = sdCapsule(x, y, z, -sx * 0.018 * k, 0, 0.15 * k, -sx * 0.008 * k, 0.002 * k, H, 0.024 * k, 0.006 * k);
      return smin(palm, fixed, 0.02 * k) - noise3(x * 80 / k, y * 80 / k, z * 80 / k, 6) * 0.002 * k;
    };
    const handColor = (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
      if (z > H - 0.04 * k) return hex('#e88a4a');
      if (ny < -0.45) return mixRGB(BELLY, CLAW, 0.45);
      let c = shade(CLAW, x, y, z, ny, 16);
      if (z > 0.16 * k && sx * x < 0) c = mixRGB(c, LIGHT, 0.3);
      // 白い疣（上面の粒）
      if (ny > 0.2 && noise3(x * 140 / k, y * 140 / k, z * 140 / k, 9) > 0.42) c = mixRGB(c, WART, 0.7);
      return c;
    };
    out.push({ bone: hand, sdf: handSdf, box: box(-0.08 * k, -0.05 * k, -0.04 * k, 0.08 * k, 0.05 * k, H + 0.04 * k), cell: 0.009 * k, color: handColor });
    // 可動指：付け根（ボーンの原点）から前へ、先が内へ曲がる
    const fingerSdf: Sdf = (x, y, z) => smin(sdCapsule(x, y, z, 0, 0, 0, sx * 0.004 * k, 0, 0.07 * k, 0.022 * k, 0.016 * k), sdCapsule(x, y, z, sx * 0.004 * k, 0, 0.07 * k, -sx * 0.01 * k, 0, 0.125 * k, 0.016 * k, 0.005 * k), 0.008 * k);
    const fingerColor = (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
      if (z > 0.1 * k) return hex('#e88a4a');
      let c = shade(CLAW, x, y, z, ny, 16);
      if (ny > 0.2 && noise3(x * 140 / k, y * 140 / k, z * 140 / k, 12) > 0.45) c = mixRGB(c, WART, 0.6);
      return c;
    };
    out.push({ bone: finger, sdf: fingerSdf, box: box(-0.05 * k, -0.035 * k, -0.035 * k, 0.05 * k, 0.035 * k, 0.15 * k), cell: 0.008 * k, color: fingerColor });
  }

  // ---------------- 歩脚 ----------------
  for (const sx of [1, -1] as const) {
    for (let i = 0; i < 4; i++) {
      const L = lg * (i === 0 ? 0.92 : 1);
      const kx = sx * 0.13 * L, ky = 0.07 * L;
      const [fx, fy] = crayLegRest(sx, L);
      const legSdf: Sdf = (x, y, z) => smin(sdCapsule(x, y, z, 0, 0, 0, kx, ky, 0, 0.018 * s, 0.014 * s), sdCapsule(x, y, z, kx, ky, 0, fx, fy, 0, 0.013 * s, 0.005 * s), 0.008 * s);
      const legColor = (x: number, y: number, z: number, _nx: number, ny: number): RGB => {
        const u = (x * sx) / (0.27 * L);
        if (u > 0.85) return mixRGB(CLAW, hex('#e88a4a'), 0.5);
        if (ny < -0.3) return mixRGB(BELLY, BODY, 0.4);
        return shade(mixRGB(BODY, CLAW, 0.35), x, y, z, ny, 20);
      };
      const x0 = Math.min(0, fx, kx) - 0.03 * s, x1 = Math.max(0, fx, kx) + 0.03 * s;
      out.push({ bone: crayLegBone(sx, i), sdf: legSdf, box: box(x0, fy - 0.03 * s, -0.03 * s, x1, ky + 0.03 * s, 0.03 * s), cell: 0.008 * s, color: legColor });
    }
  }

  // ---------------- 第 2 触角 ----------------
  const al = S.ant * s;
  for (const [sx, bone] of [[1, CRAY_BONE.antL], [-1, CRAY_BONE.antR]] as const) {
    const p1: [number, number, number] = [sx * 0.07 * al, 0.05 * al, 0.28 * al], p2: [number, number, number] = [sx * 0.2 * al, 0.06 * al, 0.55 * al], p3: [number, number, number] = [sx * 0.34 * al, 0.02 * al, 0.78 * al];
    const antSdf: Sdf = (x, y, z) => Math.min(
      sdCapsule(x, y, z, 0, 0, 0, p1[0], p1[1], p1[2], 0.013 * s, 0.009 * s),
      sdCapsule(x, y, z, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.009 * s, 0.0065 * s),
      sdCapsule(x, y, z, p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.0065 * s, 0.005 * s),
    );
    const antColor = (_x: number, _y: number, z: number): RGB => (Math.sin((z / s) * 90) > 0.6 ? DARK : mixRGB(BODY, CLAW, 0.4));
    out.push({ bone, sdf: antSdf, box: box(Math.min(0, p3[0]) - 0.02 * s, -0.02 * s, -0.02 * s, Math.max(0, p3[0]) + 0.02 * s, 0.08 * al + 0.02 * s, p3[2] + 0.02 * s), cell: 0.0065 * s, color: antColor });
  }
  return out;
}

const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

/** ザリガニのメッシュ（ボーン番号つき） */
export function buildCrayfishMesh(S: CrayShape, keep = (1 << CRAY_BONE_COUNT) - 1): TriMesh {
  const mb = new MeshBuilder();
  for (const part of parts(S)) {
    if (!(keep & (1 << part.bone))) continue;
    surfaceNets(part.sdf, part.box, part.cell, mb, (x, y, z, nx, ny, nz) => {
      const l = Math.hypot(nx, ny, nz) || 1;
      const c = part.color(x, y, z, nx / l, ny / l, nz / l);
      return mb.vertex(x, y, z, nx, ny, nz, u8(c[0]), u8(c[1]), u8(c[2]), 1, 0.35, part.bone);
    });
  }
  return mb.finish(true);
}
