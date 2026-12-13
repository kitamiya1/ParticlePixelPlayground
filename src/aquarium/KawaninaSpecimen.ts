/**
 * カワニナの近い段（2026-12-14）：造形承認済みの ffish 標本（public/creature-kit/specimen/kawanina.glb。出典・利用条件は
 * AquaCreatureRoster の kawanina と docs/aquarium/creature-batch/report.md）の殻に、本編の簡易カワニナの柔らかい体（足・頭・触角。
 * creatureVertex の SNAIL が殻の口へ引っ込める部分）を組み合わせた形。
 *
 * - 遠い段は本編の簡易カワニナ（buildSnailMesh）とその粗い段のまま。切り替えは共通の詳細度（AquaScale.InstLod：画面上の細かさ）。
 *   動き・当たり判定・保存・大きさ（CREATURE_SIZE.snail）は変えない：形を簡易版の殻の外形（口〜殻頂の長さ・底の高さ）へ合わせる。
 * - 標本の色は 512² のテクスチャ。本編の描画は頂点の色で塗る（creatureVertex は UV を持たない）ので、各頂点の UV の色を写す。
 *   標本は 3,686 頂点（殻の長さ約 0.22 の模型の単位で頂点の間隔 0.004 前後）で、本編の画素の大きさでは模様の細かさは十分。
 * - 標本は横に寝た殻（口が −Z・殻頂が +Z、Y が上）。本編の形は口が +Z・殻頂が −Z なので Y 軸まわりに半回転する。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';

/**
 * 簡易版の見た目の細かさ（模型の単位）：殻は楕円体 8 つを滑らかにつないだ塔と、巻きの境の縞（周期 約 0.03）で、三角形の辺（0.005）より
 * ずっと粗い。共通の詳細度（InstLod）はこの値で段を選ぶので、殻の長さが画面で約 17 ドットを越えると標本の殻になる
 * （0.02 × k > 許容 1.5 ドット。殻の長さ 0.224 × k）。粗い段（簡易版の格子 2 倍・4 倍）も同じ値以上
 */
export const KAWANINA_SIMPLE_DETAIL = 0.02;

/** 簡易版の殻の外形（AquariumBuild.buildSnailMesh：口の中心 base [0, .04, .005] 半径 .041・殻頂 [0, .085, −.17]） */
const FIT = { front: 0.046, back: -0.178, lift: 0.012 };

export async function buildKawaninaNear(url: string, simple: TriMesh): Promise<TriMesh> {
  const gltf = await new GLTFLoader().loadAsync(url);
  let mesh: THREE.Mesh | undefined;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh; });
  if (!mesh) throw new Error('標本の形が無い');
  const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), UV = g.getAttribute('uv');
  const map = (mesh.material as THREE.MeshStandardMaterial).map;
  // テクスチャの色を読む（glTF の UV は画像の左上が原点）
  let px: Uint8ClampedArray | null = null, w = 0, h = 0;
  const img = map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (img) {
    w = img.width; h = img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(img, 0, 0);
    px = cx.getImageData(0, 0, w, h).data;
  }
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  // 標本の長さ（Z）を簡易版の殻の長さへ。半回転：z → −z・x → −x
  const k = (FIT.front - FIT.back) / (bb.max.z - bb.min.z);
  const zc = (bb.max.z + bb.min.z) / 2, mid = (FIT.front + FIT.back) / 2;
  const nS = P.count;
  // 簡易版の柔らかい体（aMisc.x = 255）の三角形だけ写す（殻の三角形は標本に置き換える）
  const soft = (v: number) => simple.misc[v * 2] > 127;
  const keepTri: number[] = [];
  for (let t = 0; t < simple.triCount; t++) {
    const a = simple.index[t * 3], b = simple.index[t * 3 + 1], c = simple.index[t * 3 + 2];
    if (soft(a) && soft(b) && soft(c)) keepTri.push(t);
  }
  const remap = new Map<number, number>();
  for (const t of keepTri) for (let j = 0; j < 3; j++) { const v = simple.index[t * 3 + j]; if (!remap.has(v)) remap.set(v, nS + remap.size); }
  const n = nS + remap.size;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Uint8Array(n * 3), misc = new Uint8Array(n * 2);
  for (let i = 0; i < nS; i++) {
    pos[i * 3] = -P.getX(i) * k;
    pos[i * 3 + 1] = (P.getY(i) - bb.min.y) * k + FIT.lift;
    pos[i * 3 + 2] = -(P.getZ(i) - zc) * k + mid;
    nrm[i * 3] = -N.getX(i); nrm[i * 3 + 1] = N.getY(i); nrm[i * 3 + 2] = -N.getZ(i);
    if (px && UV) {
      const u = UV.getX(i) - Math.floor(UV.getX(i)), v = UV.getY(i) - Math.floor(UV.getY(i));
      const o = (Math.min(h - 1, Math.floor(v * h)) * w + Math.min(w - 1, Math.floor(u * w))) * 4;
      col[i * 3] = px[o]; col[i * 3 + 1] = px[o + 1]; col[i * 3 + 2] = px[o + 2];
    } else col.set([59, 52, 36], i * 3);
  }
  for (const [v, i] of remap) {
    pos.set(simple.pos.subarray(v * 3, v * 3 + 3), i * 3);
    nrm.set(simple.nrm.subarray(v * 3, v * 3 + 3), i * 3);
    col.set(simple.col.subarray(v * 3, v * 3 + 3), i * 3);
    misc.set(simple.misc.subarray(v * 2, v * 2 + 2), i * 2);
  }
  const si = g.index ? (g.index.array as ArrayLike<number>) : Array.from({ length: nS }, (_, i) => i);
  const index = new Uint32Array(si.length + keepTri.length * 3);
  index.set(si as ArrayLike<number>);
  let o = si.length;
  for (const t of keepTri) for (let j = 0; j < 3; j++) index[o++] = remap.get(simple.index[t * 3 + j])!;
  g.dispose();
  return { vertexCount: n, triCount: index.length / 3, pos, nrm, col, misc, bone: null, index };
}
