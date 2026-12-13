// レッドビーシュリンプ（Caridina cf. cantonensis の改良品種）の新しい模型。本編の頂点色メッシュ（TriMesh）で作る。
// ※ 2026-12-13 の実機の確認で不採用（比較ページ model-lab.html の「不採用」の欄でだけ使う）。脚・触角が節も関節も無いベジェ曲線の管で、
//   脚先が地面に着かず、触角は硬い棒のように揺れた。本編の ?redbee は配布の骨つき glb と shrimp-kit.js の逆運動学をそのまま使う（KitShrimp.ts）。
//   理由と改善した手法は docs/aquarium/creature-model-method/report.md 12 章。
// 輪郭：なちゃっと水族館の Squid & Shrimp Kit（CC0 1.0）が写真から測った表（横から見た背・腹の高さ SIDE、上から見た半幅 TOP、
//   腹節の境 SEG、歩脚の付け根と長さ LEGS。単位 mm、全長 26 mm の個体）。断面は同じ超楕円（指数 2/2.7、腹側を細める）。
// 色：同じキットの写真 2 枚（横・上。CC0）を静止姿勢の殻へ投影し、頂点色へ一度だけ焼く（テクスチャを持たない）。
//   脚・触角・腹肢は写真では細すぎて取れないので、キットの塗り分け（赤い帯・白い関節・透ける地）を簡単にして頂点色で塗る。
// 動き：頂点ごとの部位（bone）と付け根からの距離（misc.x）を頂点シェーダー（REDBEE_GLSL）が読む。腹節 6 つは背の蝶番で順に曲げ、
//   歩脚は左右交互に運び、触角は先ほど遅れて揺らし、腹肢は泳ぐときに波打たせる。骨・アニメーションのクリップは無い。
// 画素に残す工夫：本編の 1 mm は約 1 画素。実寸の脚（直径 0.3 mm）は消えるので、付属肢の太さを thick 倍（既定 2.2）にする。
// 手法と比較は docs/aquarium/creature-model-method/report.md。
import { MeshBuilder, type TriMesh } from '../render/pixelmesh/MeshBuild';

// ---- キットの測定値（mm）。d は頭胸甲の前の端からの距離、x = 4.4 − d が前向きの座標、y は床からの高さ ----
const SIDE: readonly (readonly [number, number, number])[] = [[1.45,7.45,7.3],[1.55,7.85,6.95],[1.8,8.11,6.71],[2,8.27,6.38],[2.2,8.42,6.13],[2.5,8.53,5.91],[2.8,8.62,5.73],[3,8.69,5.56],[3.2,8.78,5.4],[3.5,8.84,5.25],[3.8,8.91,5.13],[4,8.96,5],[4.2,9,4.89],[4.5,9.02,4.78],[4.8,9.05,4.69],[5,9.07,4.62],[5.5,9.07,4.5],[6,9.05,4.42],[6.5,9.02,4.38],[7,8.98,4.38],[7.5,8.84,4.38],[8,8.69,4.42],[8.5,8.56,4.49],[8.8,8.6,4.5],[9.2,8.71,4.3],[9.8,8.75,4.2],[10.2,8.78,4.27],[10.8,8.95,4.33],[11.5,9.13,4.35],[12.2,9.2,4.47],[12.8,9.33,4.6],[13.2,9.36,4.82],[13.8,9.31,4.89],[14.5,9.2,5],[15,9.13,5.25],[15.5,9.02,5.42],[16.2,8.98,5.55],[16.8,8.96,5.8],[17.2,8.87,5.95],[17.8,8.8,6.15],[18.2,8.84,6.45],[18.8,8.78,6.55],[19.5,8.67,6.62],[20,8.6,6.67],[20.5,8.45,6.58],[21,8.2,6.51],[21.5,7.95,6.44],[22,7.75,6.42],[22.3,7.66,6.42],[22.45,7.3,6.75]];
const TOP: readonly (readonly [number, number])[] = [[1.45,.4],[1.55,.7],[1.8,.85],[2.2,.93],[2.5,1],[2.8,1.23],[3,1.42],[3.5,1.63],[4,1.77],[4.5,1.88],[5,1.97],[5.5,2.06],[6,2.11],[6.5,2.14],[7,2.15],[7.5,2.12],[8,2.08],[8.5,2],[9,1.95],[9.5,1.98],[10,1.96],[10.5,1.91],[11,1.94],[11.5,1.95],[12,1.92],[12.5,1.86],[13,1.83],[13.5,1.84],[14,1.82],[14.5,1.75],[15,1.62],[15.5,1.59],[16,1.53],[16.5,1.42],[17,1.33],[17.5,1.3],[18,1.23],[18.5,1.08],[19,1.06],[19.5,.98],[20,.91],[20.5,.86],[21,.81],[21.5,.75],[22,.7],[22.3,.66],[22.45,.35]];
/** 頭胸甲と腹節 1〜6 の境（d） */
const SEG = [8.75, 10.9, 13.6, 16.15, 18, 19.8] as const;
const D0 = 1.45, D1 = 22.45;
/** 歩脚 5 対：付け根の d、節の長さ（座節〜指節）、太さ、鋏の有無、足先の前後・横（キットの home） */
const LEGS = [
  { d: 3.6, len: [.3, .3, .9, 1.9, 1, .9, .6], r: .14, chela: true, home: [1.8, .8] },
  { d: 4.4, len: [.35, .3, 1.1, 2.6, 2.3, .9, .6], r: .12, chela: true, home: [2.6, 1.6] },
  { d: 5.5, len: [.4, .35, 1.1, 3, 1.5, 2.4, .8], r: .165, chela: false, home: [2.6, 5.4] },
  { d: 7.3, len: [.4, .35, 1.1, 3, 1.5, 2.5, .85], r: .165, chela: false, home: [-3.5, 6.3] },
  { d: 9, len: [.4, .35, 1, 2.8, 1.4, 2.4, .8], r: .155, chela: false, home: [-7.8, 4.8] },
] as const;
/** キットの写真の対応：画素 = (ax − k·x, by − k·y)（横）、(ax − k·x, by − k·z)（上）。k は 1 mm の画素数 */
const PHOTO = { side: { ax: 712, by: 785, k: 55 }, top: { ax: 765.2, by: 393, k: 53.46 } } as const;

/** 部位の番号（TriMesh.bone）。シェーダーと揃える */
export const RB = { shell: 0, seg1: 1, fan: 7, rostrum: 8, eye: 9, antenna: 10, antennule: 11, leg0: 12, pleo0: 22 } as const;

const table = (rows: readonly (readonly number[])[], col: number) => (d: number) => {
  if (d <= rows[0][0]) return rows[0][col];
  for (let i = 1; i < rows.length; i++) if (d <= rows[i][0]) {
    const a = rows[i - 1], b = rows[i], t = (d - a[0]) / (b[0] - a[0]);
    return a[col] + (b[col] - a[col]) * t;
  }
  return rows[rows.length - 1][col];
};
const topAt = table(SIDE, 1), botAt = table(SIDE, 2), halfW = table(TOP, 1);
const sm = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const dX = (d: number) => 4.4 - d;
const axisY = (d: number) => botAt(d) + 0.4 * (topAt(d) - botAt(d));
/** 腹節の番号（0 = 頭胸甲、1..6） */
const segOf = (d: number) => { let k = 0; while (k < SEG.length && d >= SEG[k]) k++; return k; };

/** 写真（ImageData）。無ければ帯の手続きの色で塗る */
export interface RedBeePhotos { side: ImageData; top: ImageData }

export async function loadRedBeePhotos(base: string): Promise<RedBeePhotos> {
  const read = async (name: string) => {
    const blob = await (await fetch(base + name)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height);
  };
  const [side, top] = await Promise.all([read('body_side.webp'), read('body_top.webp')]);
  return { side, top };
}

type RGBA = [number, number, number, number];
function sample(img: ImageData, px: number, py: number): RGBA {
  const x = Math.round(px), y = Math.round(py);
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return [0, 0, 0, 0];
  // 3×3 の平均（写真の細かな粒を 1 頂点に寄せる。頂点の間隔は約 0.4 mm = 22 画素）
  let r = 0, g = 0, b = 0, a = 0, n = 0;
  for (let j = -3; j <= 3; j += 3) for (let i = -3; i <= 3; i += 3) {
    const xx = Math.min(img.width - 1, Math.max(0, x + i)), yy = Math.min(img.height - 1, Math.max(0, y + j));
    const o = (yy * img.width + xx) * 4, al = img.data[o + 3] / 255;
    r += img.data[o] * al; g += img.data[o + 1] * al; b += img.data[o + 2] * al; a += al; n++;
  }
  return a > 0.01 ? [r / a, g / a, b / a, a / n] : [0, 0, 0, 0];
}

// 品種の色（写真の無い部分。キットの RED・WHITE・GLASS・LEGRED に近い sRGB の値）
const RED: RGBA = [190, 30, 34, 1], WHITE: RGBA = [240, 236, 230, 1], GLASS: RGBA = [222, 214, 214, 1], LEGRED: RGBA = [205, 92, 92, 1], BLACK: RGBA = [16, 14, 18, 1];
const mixC = (a: RGBA, b: RGBA, t: number): RGBA => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), 1];

/** 殻の色：横の写真と上の写真を面の向きで混ぜる（キットの shellMaterial と同じ重み）。写真が無ければ品種の帯 */
function shellColor(ph: RedBeePhotos | null, x: number, y: number, z: number, ny: number, d: number): RGBA {
  if (ph) {
    const s = sample(ph.side, PHOTO.side.ax - PHOTO.side.k * x, PHOTO.side.by - PHOTO.side.k * y);
    const t = sample(ph.top, PHOTO.top.ax - PHOTO.top.k * x, PHOTO.top.by - PHOTO.top.k * z);
    const wT = sm((ny - 0.2) / 0.25) * t[3], wS = (1 - wT) * (0.15 + 0.85 * s[3]) + 0.001;
    if (s[3] + t[3] > 0.05) return [(s[0] * wS + t[0] * wT) / (wS + wT), (s[1] * wS + t[1] * wT) / (wS + wT), (s[2] * wS + t[2] * wT) / (wS + wT), 1];
  }
  // 写真なし：頭の後ろ・腹節 2〜3・尾の付け根を白く（品種「日の丸」ではなく典型的な帯）
  const band = (d > 6.5 && d < 9) || (d > 12 && d < 15.2) || d > 20.2;
  return band ? WHITE : RED;
}

export interface RedBeeOptions {
  /** 付属肢（脚・触角・腹肢）の太さの倍率。1 = 実寸、本編は 2.2（1 mm ≒ 1 画素で消えないよう） */
  thick?: number;
  /** 殻の輪の分割数・前後の刻み（mm） */
  ring?: number;
  step?: number;
  /** 本編の模型の長さ（額角の先〜尾扇の先）。CREATURE_SCALE.shrimp.model */
  length?: number;
}

/** 静止姿勢の長さ（mm）：額角の先 x = 4.4 + 2.6、尾扇の先 x = dX(D1) − 3.6 */
const X_FRONT = dX(D0) + 2.6, X_BACK = dX(D1) - 3.6;
export const REDBEE_LENGTH_MM = X_FRONT - X_BACK;

export function buildRedBeeMesh(ph: RedBeePhotos | null, opt: RedBeeOptions = {}): TriMesh {
  const thick = opt.thick ?? 2.2, ring = opt.ring ?? 18, step = opt.step ?? 0.42;
  const s = (opt.length ?? 0.41) / REDBEE_LENGTH_MM;
  const zc = (X_FRONT + X_BACK) / 2;
  const mb = new MeshBuilder();
  // mm（x 前・y 上・z 横）→ 本編（頭 +z・体側 x・上 y）
  const V = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGBA, part: number, w: number, tail: number) =>
    mb.vertex(-z * s, y * s, (x - zc) * s, -nz, ny, nx, c[0], c[1], c[2], w, tail, part);
  const tailW = (x: number) => sm((dX(SEG[0]) - x) / (dX(D1) - dX(SEG[0])) * 1.0);

  // ---- 殻：断面の輪を前後に並べた筒（前と後ろは点で閉じる） ----
  const ds: number[] = [];
  for (let d = D0; d < D1; d += step) ds.push(d);
  ds.push(D1);
  const pts: number[][] = [];
  const sect = (d: number, a: number) => {
    const t = topAt(d), b = botAt(d), ax = axisY(d), w = halfW(d);
    const narrow = lerp(0.12, 0.28, sm((d - 8.2) / 1.2)), e = 2 / 2.7;
    const c = Math.cos(a), sn = Math.sin(a);
    const yy = (c >= 0 ? t - ax : ax - b) * Math.sign(c) * Math.abs(c) ** e;
    const bot = Math.max(0, -c);
    return [dX(d), ax + yy, w * Math.sign(sn) * Math.abs(sn) ** e * (1 - narrow * bot * bot)];
  };
  for (const d of ds) for (let j = 0; j < ring; j++) pts.push(sect(d, (j / ring) * Math.PI * 2));
  const idx: number[] = [];
  const nS = ds.length;
  for (let i = 0; i < nS; i++) for (let j = 0; j < ring; j++) {
    const p = pts[i * ring + j];
    const pa = pts[Math.min(nS - 1, i + 1) * ring + j], pb = pts[Math.max(0, i - 1) * ring + j];
    const qa = pts[i * ring + (j + 1) % ring], qb = pts[i * ring + (j + ring - 1) % ring];
    const u = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]], v = [qa[0] - qb[0], qa[1] - qb[1], qa[2] - qb[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    // 外向き（軸から離れる向き）にそろえる
    const out = [0, p[1] - axisY(ds[i]), p[2]];
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((x) => -x);
    const ln = Math.hypot(n[0], n[1], n[2]) || 1;
    const d = ds[i];
    idx.push(V(p[0], p[1], p[2], n[0] / ln, n[1] / ln, n[2] / ln, shellColor(ph, p[0], p[1], p[2], n[1] / ln, d), segOf(d), 0, tailW(p[0])));
  }
  const base = 0;
  for (let i = 0; i < nS - 1; i++) for (let j = 0; j < ring; j++) {
    const a = base + i * ring + j, b = base + i * ring + (j + 1) % ring, c = a + ring, e = b + ring;
    const p = pts[i * ring + j];
    const ex = 0, ey = p[1] - axisY(ds[i]), ez = p[2];
    // 本編の座標での外向き（x = −z、z = x）
    mb.tri(idx[a - base], idx[c - base], idx[b - base], -ez, ey, ex);
    mb.tri(idx[b - base], idx[c - base], idx[e - base], -ez, ey, ex);
  }
  // 前後のふた
  for (const [i, dir] of [[0, 1], [nS - 1, -1]] as const) {
    const d = ds[i], ax = axisY(d), cx = dX(d);
    const col = shellColor(ph, cx, ax, 0, 0, d);
    const c = V(cx, ax, 0, dir, 0, 0, col, segOf(d), 0, tailW(cx));
    for (let j = 0; j < ring; j++) mb.tri(c, idx[i * ring + j], idx[i * ring + (j + 1) % ring], 0, 0, dir);
  }

  // ---- 細い管（脚・触角・額角）：中心線の点列と半径の列。色は t（0 付け根 … 1 先）の関数 ----
  const tube = (line: number[][], rad: (t: number) => number, color: (t: number) => RGBA, part: number, sides = 5, tail = 0) => {
    const n = line.length;
    const rings: number[][] = [];
    for (let i = 0; i < n; i++) {
      const p = line[i], q = line[Math.min(n - 1, i + 1)], o = line[Math.max(0, i - 1)];
      let t = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
      const lt = Math.hypot(t[0], t[1], t[2]) || 1; t = t.map((x) => x / lt);
      let a = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let b = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]];
      const lb = Math.hypot(b[0], b[1], b[2]); b = b.map((x) => x / lb);
      a = [b[1] * t[2] - b[2] * t[1], b[2] * t[0] - b[0] * t[2], b[0] * t[1] - b[1] * t[0]];
      const tt = i / (n - 1), r = rad(tt), col = color(tt);
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        const nn = [a[0] * ca + b[0] * sa, a[1] * ca + b[1] * sa, a[2] * ca + b[2] * sa];
        rings.push([V(p[0] + nn[0] * r, p[1] + nn[1] * r, p[2] + nn[2] * r, nn[0], nn[1], nn[2], col, part, tt, tail), ...nn]);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
      const A = rings[i * sides + k], B = rings[i * sides + (k + 1) % sides], C = rings[(i + 1) * sides + k], D = rings[(i + 1) * sides + (k + 1) % sides];
      mb.tri(A[0], C[0], B[0], -A[3], A[2], A[1]);
      mb.tri(B[0], C[0], D[0], -B[3], B[2], B[1]);
    }
    // 先端は点で閉じる
    const end = line[n - 1], prev = line[n - 2];
    const tx = end[0] - prev[0], ty = end[1] - prev[1], tz = end[2] - prev[2];
    const cEnd = V(end[0], end[1], end[2], tx, ty, tz, color(1), part, 1, tail);
    for (let k = 0; k < sides; k++) mb.tri(rings[(n - 1) * sides + k][0], rings[(n - 1) * sides + (k + 1) % sides][0], cEnd, -tz, ty, tx);
  };
  const band = (t: number, a: number, b: number) => (t >= a && t <= b ? 1 : 0);

  // 額角：頭の前の上から、やや上向きに細く
  {
    const d = D0 + 0.15, x0 = dX(d), y0 = topAt(d) - 0.25;
    const line = [0, 0.33, 0.66, 1].map((t) => [x0 + 2.75 * t, y0 + 0.35 * t, 0]);
    tube(line, (t) => Math.max(0.12, 0.28 * (1 - t)) * Math.min(thick, 1.6), (t) => mixC(RED, GLASS, t * 0.6), RB.rostrum, 4);
  }
  // 眼：短い眼柄の先の黒い球（4 段 × 6 の低い球）
  for (const sd of [-1, 1]) {
    const cx = dX(1.95) + 0.25, cy = 7.75, cz = sd * 1.05, r = 0.48;
    const rows: number[][] = [];
    const st = 4, sl = 6;
    for (let i = 0; i <= st; i++) {
      const ph = (i / st) * Math.PI;
      for (let k = 0; k < sl; k++) {
        const th = (k / sl) * Math.PI * 2;
        const nx = Math.sin(ph) * Math.cos(th), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(th);
        rows.push([V(cx + nx * r, cy + ny * r, cz + nz * r * 0.9, nx, ny, nz, BLACK, RB.eye, 0, 0), nx, ny, nz]);
      }
    }
    for (let i = 0; i < st; i++) for (let k = 0; k < sl; k++) {
      const A = rows[i * sl + k], B = rows[i * sl + (k + 1) % sl], C = rows[(i + 1) * sl + k], D = rows[(i + 1) * sl + (k + 1) % sl];
      mb.tri(A[0], C[0], B[0], -A[3], A[2], A[1]);
      mb.tri(B[0], C[0], D[0], -B[3], B[2], B[1]);
    }
  }
  // 第 2 触角（長いむち）：頭の前の下から前へ出て、外へ開きながら後ろへ流れる。体長と同じくらい
  for (const sd of [-1, 1]) {
    const x0 = dX(1.6), y0 = 6.9, z0 = sd * 0.75;
    const line: number[][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, a = t * 2.6;
      line.push([x0 + 6.5 * Math.sin(a) * (1 - 0.35 * t) - 7 * t * t, y0 + 1.2 * Math.sin(t * 2.2), z0 + sd * (1.2 + 7.5 * t)]);
    }
    tube(line, (t) => Math.max(0.07, 0.17 * (1 - 0.8 * t)) * thick, (t) => mixC(LEGRED, GLASS, 0.35 + 0.4 * t), RB.antenna, 4);
  }
  // 第 1 触角（短い二又）
  for (const sd of [-1, 1]) for (const br of [0, 1]) {
    const x0 = dX(1.5), y0 = 7.35, z0 = sd * 0.45;
    const line = [0, 0.25, 0.5, 0.75, 1].map((t) => [x0 + 3.8 * t, y0 + (br ? 1.3 : 0.5) * Math.sin(t * 1.8), z0 + sd * (0.4 + (br ? 1.5 : 0.7) * t)]);
    tube(line, (t) => Math.max(0.07, 0.15 * (1 - 0.7 * t)) * thick, (t) => (t < 0.35 ? mixC(RED, WHITE, 0.3) : mixC(GLASS, LEGRED, 0.25)), RB.antennule, 4);
  }
  // 歩脚 5 対：付け根 → 膝（上・外）→ 足先（床）。第 1・2 脚は前へ伸ばした小さな鋏
  LEGS.forEach((L, li) => {
    for (const sd of [-1, 1]) {
      const d = L.d, x0 = dX(d), y0 = botAt(d) + 0.35, z0 = sd * halfW(d) * 0.55;
      const total = L.len.reduce((a, b) => a + b, 0);
      const fx = x0 + L.home[0] * 0.55, fz = sd * (halfW(d) + 0.5 + L.home[1] * 0.55);
      const kx = (x0 + fx) / 2 + (L.chela ? 0.4 : 0), kz = sd * (halfW(d) + 1.3 + 0.25 * total / 6);
      const ky = L.chela ? y0 + 0.3 : y0 + 1.1 + 0.08 * total;
      const fy = L.chela ? y0 - 1.3 : 0.08;
      const line: number[][] = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, u = 1 - t;
        // 2 次のベジエ（付け根・膝・足先）
        line.push([u * u * x0 + 2 * u * t * kx + t * t * fx, u * u * y0 + 2 * u * t * ky + t * t * fy, u * u * z0 + 2 * u * t * kz + t * t * fz]);
      }
      const r0 = Math.max(L.r * thick, 0.13);
      tube(line, (t) => r0 * (1 - 0.45 * t), (t) => {
        // 長節・腕節の赤い帯と白い関節、先の透ける指節（キットの appPaint を簡単に）
        if (L.chela) return mixC(WHITE, LEGRED, band(t, 0.3, 0.75) * 0.8);
        if (t > 0.82) return GLASS;
        return band(t, 0.18, 0.5) || band(t, 0.6, 0.78) ? LEGRED : mixC(WHITE, GLASS, 0.5);
      }, RB.leg0 + li * 2 + (sd > 0 ? 1 : 0), 4);
    }
  });
  // 腹肢 5 対：腹節 1〜5 の下に下がる小さな葉（泳ぐときに前から順に波打つ）
  for (let k = 0; k < 5; k++) {
    const d = (SEG[k] + SEG[k + 1]) / 2, x0 = dX(d), y0 = botAt(d) + 0.2;
    for (const sd of [-1, 1]) {
      const z0 = sd * halfW(d) * 0.45;
      const line = [0, 0.5, 1].map((t) => [x0 + 0.5 * t, y0 - 1.9 * t, z0 + sd * 0.25 * t]);
      tube(line, (t) => 0.22 * (1 - 0.5 * t) * Math.min(thick, 1.6), () => mixC(GLASS, WHITE, 0.3), RB.pleo0 + k, 3, tailW(x0));
    }
  }
  // 尾扇：尾節と左右の尾肢（薄い葉）。根元は殻の写真の色、先は透ける
  {
    const x0 = dX(D1) + 0.2, y0 = 6.95;
    const leaf = (ang: number, len: number, wid: number) => {
      const segs = 4, cols: number[][] = [];
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, w = wid * Math.sin(Math.PI * (0.15 + 0.85 * t)) * (1 - 0.25 * t);
        const cx = x0 - len * t * ca, cz = len * t * sa;
        const c = ph ? shellColor(ph, cx, y0, cz, 1, D1 + t * 3) : RED;
        const col = mixC(c, GLASS, sm((t - 0.55) / 0.45) * 0.6);
        for (const side of [-1, 1]) {
          const px = cx + side * w * sa, pz = cz + side * w * ca;
          cols.push([V(px, y0 - 0.25 * t, pz, 0, 1, 0, col, RB.fan, t, 1)]);
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = cols[i * 2][0], b = cols[i * 2 + 1][0], c = cols[i * 2 + 2][0], d = cols[i * 2 + 3][0];
        mb.tri(a, c, b, 0, 1, 0); mb.tri(b, c, d, 0, 1, 0);
        mb.tri(a, b, c, 0, -1, 0); mb.tri(b, d, c, 0, -1, 0);
      }
    };
    leaf(0, 3.6, 0.45);
    for (const sd of [-1, 1]) { leaf(sd * 0.32, 3.3, 0.6); leaf(sd * 0.6, 3.0, 0.55); }
  }
  return mb.finish(true);
}

/** 腹節の蝶番（本編の座標の z と y）。シェーダーの定数にする */
function hinges(length: number) {
  const s = length / REDBEE_LENGTH_MM, zc = (X_FRONT + X_BACK) / 2;
  return SEG.map((d) => [(dX(d) - zc) * s, (topAt(d) - 0.15 * (topAt(d) - botAt(d))) * s]);
}

/**
 * 頂点シェーダーの部品。redBee(p, n, ph, act)：ph = 位相（ラジアン。時間とともに増える）、act = 0 待機・歩き … 1 跳ねて逃げる。
 * aBone = 部位、aMisc.x = 付け根からの距離（0..1）。
 */
export function redBeeGlsl(length = 0.41): string {
  const h = hinges(length);
  const f = (v: number) => v.toFixed(5);
  return /* glsl */ `
attribute float aBone;
const vec2 RB_HINGE[6] = vec2[6](${h.map((v) => `vec2(${f(v[0])}, ${f(v[1])})`).join(', ')});
vec3 rbRotX(vec3 v, vec2 c, float a) {
  float cs = cos(a), sn = sin(a);
  vec2 q = v.zy - c;
  return vec3(v.x, c.y + q.x * sn + q.y * cs, c.x + q.x * cs - q.y * sn);
}
void redBee(inout vec3 p, inout vec3 n, float ph, float act, float walk) {
  float part = floor(aBone + 0.5), w = aMisc.x;
  float L = ${f(length)};
  // 歩脚：左右交互・前後の脚で位相をずらす（足先ほど大きく。脚は付け根の前後の揺れと持ち上げ）
  if (part >= 12.0 && part < 22.0) {
    float li = floor((part - 12.0) * 0.5), sd = mod(part - 12.0, 2.0);
    float q = ph * 1.6 + li * 1.3 + sd * 3.14159;
    float lift = max(0.0, sin(q));
    p.z += w * L * 0.035 * cos(q) * walk;
    p.y += w * L * 0.022 * lift * walk;
    if (li < 2.0) p.y += w * L * 0.02 * sin(ph * 2.3 + li) * (1.0 - walk);
  }
  // 触角：先ほど遅れて大きく揺れる（第 1 触角は細かく速く）
  if (part == 10.0) {
    float sx = sign(p.x);
    p.x += sx * w * w * L * 0.06 * sin(ph * 0.9 - w * 2.4);
    p.y += w * w * L * 0.05 * sin(ph * 0.7 - w * 2.0 + sx);
  } else if (part == 11.0) {
    p.y += w * L * 0.02 * sin(ph * 3.1 + sign(p.x));
  }
  // 腹肢：前から順に波打つ（泳ぐ・逃げるときに速く強く）
  if (part >= 22.0 && part < 27.0) {
    float k = part - 22.0;
    p.z += w * L * (0.012 + 0.03 * act) * sin(ph * (2.0 + 4.0 * act) - k * 0.9);
  }
  // 腹を曲げる：尾から順に、背の蝶番で下へ（逃げるときは強く打つ）。尾扇・腹肢はつながる腹節と一緒に動く
  float seg = part <= 6.0 ? part : (part == 7.0 ? 6.0 : (part >= 22.0 && part < 27.0 ? part - 21.0 : 0.0));
  if (seg > 0.5) {
    float flick = act * (0.5 + 0.5 * sin(ph * 2.0));
    float bend = 0.035 + 0.025 * sin(ph * 0.5) + 0.32 * flick;
    for (int i = 5; i >= 0; i--) {
      if (seg >= float(i + 1)) {
        float a = bend * (0.6 + 0.12 * float(i));
        p = rbRotX(p, RB_HINGE[i], a);
        n = rbRotX(n, vec2(0.0), a);
      }
    }
  }
  if (part == 7.0) p.y -= w * L * 0.01 * act;
}
`;
}
