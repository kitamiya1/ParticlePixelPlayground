// 実物スキャン（Poly Haven、CC0 1.0）を Blender で軽くし、元の色と陰影を頂点色へ焼いたメッシュ（2026-12-15）。
// 作り方・出典：docs/aquarium/nature-scans/report.md、変換：docs/aquarium/tools/bake_scans.py → pack_scans.mjs。
// 位置は外接箱の中で 16 bit に量子化、色は sRGB の 8 bit、法線は読み込み時に面から求める（頂点色の描画と同じ平滑な陰影）。
// 小石の 8 種は景色の小石（AquariumBuild.buildPebbles）が同期で使うので本体に入れ、配置用の自然物は別のチャンクから読む。

export interface ScanRecord {
  tris: number;
  verts: number;
  /** 量子化の範囲（配置用は mm・底面の中央が原点、小石は [-1, 1] の箱） */
  min: [number, number, number];
  max: [number, number, number];
  pos: string;
  col: string;
  idx: string;
  /** 当たり判定の楕円体：[中心 3, 軸の行列 9（行 = 軸）, 半径 3]（mm） */
  ell?: number[][];
}

export interface ScanMesh {
  pos: Float32Array;
  nrm: Float32Array;
  col: Uint8Array;
  idx: Uint16Array | Uint32Array;
  min: [number, number, number];
  max: [number, number, number];
  ell: number[][];
}

function bytes(b64: string): Uint8Array {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function decodeScan(r: ScanRecord): ScanMesh {
  const q = new Uint16Array(bytes(r.pos).buffer), n = q.length / 3;
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) {
    const k = i % 3;
    pos[i] = r.min[k] + (q[i] / 65535) * (r.max[k] - r.min[k]);
  }
  const raw = bytes(r.idx);
  const idx = n < 65536 ? new Uint16Array(raw.buffer) : new Uint32Array(raw.buffer);
  const nrm = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { nrm[v] += nx; nrm[v + 1] += ny; nrm[v + 2] += nz; }
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
  }
  return { pos, nrm, col: bytes(r.col), idx, min: r.min, max: r.max, ell: r.ell ?? [] };
}

/** 楕円体の和の距離（近似：楕円体ごとに (|p/r| - 1)·最小半径。外側では実距離以下になり、衝突を取りこぼさない） */
export function ellipsoidUnion(ell: number[][]): (x: number, y: number, z: number) => number {
  return (x, y, z) => {
    let d = Infinity;
    for (const e of ell) {
      const px = x - e[0], py = y - e[1], pz = z - e[2];
      const u = (px * e[3] + py * e[4] + pz * e[5]) / e[12];
      const v = (px * e[6] + py * e[7] + pz * e[8]) / e[13];
      const w = (px * e[9] + py * e[10] + pz * e[11]) / e[14];
      d = Math.min(d, (Math.hypot(u, v, w) - 1) * Math.min(e[12], e[13], e[14]));
    }
    return d;
  };
}

let nature: Record<string, ScanMesh> | null = null;
let loading: Promise<void> | null = null;

/** 配置用の自然物（別のチャンク）。標本室・フィールドの組み立ての前に一度待つ */
export function loadNatureScans(): Promise<void> {
  return loading ??= import('./scan/natureScans.json').then(m => {
    const data = (m.default ?? m) as unknown as Record<string, ScanRecord>;
    nature = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, decodeScan(v)]));
  });
}

export function natureScan(id: string): ScanMesh | undefined {
  return nature?.[id];
}
