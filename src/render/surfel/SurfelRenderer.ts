// 描画方式 C：サーフェル（法線方向を向いた不透明な円盤 + 深度テスト）。Spark には依存しない。
// 各点を「三角形 2 枚の四角形」のインスタンスとして描き、フラグメントで円の外を捨てる。
// 光・影・風・霞は方式 A と同じ GLSL（LIGHTING_CHUNK）、後処理も方式 A と同じ（深度を書くので
// 奥行き差の輪郭がそのまま使える）。違いは「画面に正対した点」か「面の向きに沿った円盤」かだけ。

import * as THREE from 'three';
import type { RenderSettings } from '../../settings';
import { BONE_COUNT, BONE_PIVOTS } from '../../visual/emitters/character';
import type { CharacterSplatSource } from '../../visual/sdf/sdfObjects';
import type { CharacterRig } from '../CharacterRig';
import type { SharedUniforms } from '../ParticleMaterial';
import { PixelPipeline } from '../PixelPipeline';
import { BAYER, LIGHTING_CHUNK, OCCLUDER_CUT_CHUNK } from '../shaders';
import type { SplatPointSet } from '../shared/PointSet';

const surfelVertex = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iColor;
attribute vec3 iNormal;
attribute vec3 iMisc; // x: サイズ（直径）, y: 風の影響度, z: 焼き込んだ日照

#ifdef USE_BONES
attribute vec2 iBones;   // 2 本のボーン番号
attribute float iWeight; // 1 本目の重み
uniform mat4 uBones[${BONE_COUNT}];
uniform vec3 uPivots[${BONE_COUNT}];
#endif

#ifdef USE_GRASS
// 方式 F の草の層：葉 1 枚単位の順位（0..1。並びはこの昇順）、根元の色合わせ・足元の押し倒し・遠景の間引き
attribute float iRank;
uniform vec3 uGroundTone;
uniform float uGrassBlend;
uniform float uTrample;
uniform float uGrassFar;
uniform float uDrawFrac;
#endif
#ifdef PLANT_BEND
// 水槽ゲーム（第 3 段階）：植物をかき分ける。iPlant = 植物の番号（−1 = 曲がらない）。
// uPlantInfo = (根元 xyz, 種類 × 100 + 高さ)、uPlantBend = (押された量 x, z・押された高さの割合・震え)（植物ごと、1 画素 = 1 本）。
// uPlantMode = 0：植物ごとのばね（CPU が近くの植物だけ計算して uPlantBend に書く）、1：GPU だけ（uPush の球から毎回求める。状態なし）
attribute float iPlant;
uniform sampler2D uPlantInfo;
uniform sampler2D uPlantBend;
uniform float uPlantTexW;
uniform float uPlantTexH;
uniform float uPlantMode;
uniform vec4 uPush[8];      // 押す球（中心, 半径）。半径 0 = 使わない
uniform vec4 uPlantKeep[5]; // 種類ごと：(押された所より上に残る割合, 曲がりの上限, 太さ, 震えの強さ)
#endif
uniform float uSurfelRadius; // 直径 → 半径の換算と「円盤の大きさ」「密度補正」を掛けた係数
uniform float uCellK;        // 区画ごとの円盤の大きさの倍率（区画の間引き enableCells。ふだんは 1）
uniform float uBillboard;
uniform float uSnap;
uniform vec2 uRes;
${LIGHTING_CHUNK}

varying vec3 vColor;
varying vec2 vQ;
#ifdef OCCLUDER_CUT
varying vec3 vCutW;
#endif

void main() {
  vec3 p = iPos;
  vec3 n = iNormal;
#ifdef USE_BONES
  // 静止姿勢（キャラクター座標）→ 各ボーンの支点からの相対 → ボーン行列（線形ブレンド）
  int b0 = int(iBones.x + 0.5), b1 = int(iBones.y + 0.5);
  mat4 m0 = uBones[b0], m1 = uBones[b1];
  vec3 p0 = (m0 * vec4(iPos - uPivots[b0], 1.0)).xyz;
  vec3 p1 = (m1 * vec4(iPos - uPivots[b1], 1.0)).xyz;
  p = mix(p1, p0, iWeight);
  n = mix(mat3(m1) * iNormal, mat3(m0) * iNormal, iWeight);
#endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec3 wn = normalize(mat3(modelMatrix) * n);
  vec3 baseColor = iColor;
#ifdef PLANT_BEND
  if (iPlant >= 0.0) {
    vec2 puv = (vec2(mod(iPlant, uPlantTexW), floor(iPlant / uPlantTexW)) + 0.5) / vec2(uPlantTexW, uPlantTexH);
    vec4 info = texture2D(uPlantInfo, puv);
    float kind = floor(info.w / 100.0);
    float H = info.w - kind * 100.0;
    vec4 kp = uPlantKeep[int(kind + 0.5)];
    vec4 bd = texture2D(uPlantBend, puv);
    if (uPlantMode > 0.5) {
      // GPU だけ：押す球から、根元の位置で押し出す量を毎回求める（ばね・戻りの遅れは無い。跡の球が少しずつ小さくなって戻る）
      bd = vec4(0.0);
      for (int k = 0; k < 8; k++) {
        vec4 P = uPush[k];
        if (P.w <= 0.0) continue;
        float cy = clamp(P.y, info.y + 0.02, info.y + H);
        float dy = P.y - cy;
        float re = sqrt(max(0.0, P.w * P.w - dy * dy));
        vec2 d = info.xz - P.xz;
        float dl = length(d);
        float pen = re + kp.z - dl;
        if (re > 0.0 && pen > 0.0) {
          bd.xy += (dl > 1e-3 ? d / dl : vec2(1.0, 0.0)) * pen;
          bd.z = max(bd.z, (cy - info.y) / H);
        }
      }
      float bl = length(bd.xy);
      if (bl > kp.y) bd.xy *= kp.y / bl;
    }
    // 曲がり方：根元は固定、押された高さ（fc）まで 3 次の曲線で立ち上がり、そこより上は割合 kp.x まで戻る（水の中で葉先が起き上がる）
    float f = clamp(dot(wp.xyz - info.xyz, modelMatrix[1].xyz) / max(H, 0.05), 0.0, 1.0);
    float fc = clamp(bd.z, 0.12, 1.0);
    float u = clamp(f / fc, 0.0, 1.0);
    float s = u * u * (3.0 - 2.0 * u);
    if (f > fc) s = mix(1.0, kp.x, smoothstep(fc, min(1.0, fc + 0.45), f));
    vec2 off = bd.xy * s;
    wp.xz += off;
    // 曲がった分だけ低くなる（長さを保つ近似）と、震え（ダッシュでかき分けたとき）
    wp.y -= min(dot(off, off) / max(2.0 * H * max(f, 0.05), 0.05), 0.6 * H * f);
    float fl = bd.w * kp.w * f;
    wp.xz += vec2(sin(uTime * 17.0 + iPlant * 1.7), cos(uTime * 13.0 + iPlant * 2.3)) * fl * 0.05;
  }
#endif
#ifdef USE_GRASS
  // 草の粒の風の影響度 = 葉の根元からの高さの割合^1.4。根元ほど地面の色へ寄せる
  float hW = iMisc.y;
  baseColor = mix(iColor, uGroundTone, uGrassBlend * (1.0 - hW));
  // キャラクターの足元の草を外側・下へ押し倒す（高い所ほど大きく動く）
  vec2 dc = wp.xz - uCharPos.xz;
  float dist = length(dc);
  float tr = uTrample * (1.0 - smoothstep(0.16, 0.55, dist)) * step(abs(wp.y - uCharPos.y), 1.0);
  wp.xz += dc / max(dist, 1e-4) * tr * hW * 0.16;
  wp.y -= tr * hW * 0.22;
#endif
  vColor = pppWorldLit(iPos, wp, wn, baseColor, iMisc.y, iMisc.z);
#ifdef OCCLUDER_CUT
  vCutW = wp.xyz;
#endif

  // 円盤の面内の 2 軸：法線に垂直（世界の上方向を面に投影した向きを縦に）。比較用に画面正対も選べる
  vec3 T, B;
  if (uBillboard > 0.5) {
    T = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    B = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  } else {
    vec3 ref = abs(wn.y) > 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    T = normalize(cross(ref, wn));
    B = cross(wn, T);
  }
  float r = iMisc.x * uSurfelRadius * uCellK;
  vQ = position.xy;
  vec4 clip = projectionMatrix * viewMatrix * vec4(wp.xyz + (T * position.x + B * position.y) * r, 1.0);
  if (uSnap > 0.5) {
    // 方式 A の「粒を画素グリッドに吸着」と同じ考え方：円盤の中心を画素中心へ寄せ、全頂点を同じだけずらす
    vec4 cc = projectionMatrix * viewMatrix * wp;
    if (cc.w > 0.0) {
      vec2 sp = (cc.xy / cc.w * 0.5 + 0.5) * uRes;
      vec2 d = (floor(sp) + 0.5 - sp) / uRes * 2.0;
      clip.xy += d * clip.w;
    }
  }
#ifdef USE_GRASS
  // 遠景の間引き：1 ワールド単位が画面で少ない画素になるほど、順位の後ろの葉を描かない（三角形をつぶす）
  float pxPerUnit = projectionMatrix[1][1] * uRes.y * 0.5 / max(clip.w, 1e-4);
  float keep = mix(1.0, uGrassFar, smoothstep(16.0, 6.0, pxPerUnit)); // 標準視点（約 18 画素/単位）ではほぼ間引かない
  if (iRank > uDrawFrac * keep) clip = vec4(2.0, 2.0, 2.0, 1.0);
#endif
  gl_Position = clip;
}
`;

const surfelFragment = /* glsl */ `
uniform float uAquaTriangles;
varying vec3 vColor;
varying vec2 vQ;
#ifdef OCCLUDER_CUT
// 水槽ゲーム用（OCCLUDER_CUT を定義したときだけ）：冒険カメラが越えた薄い物に付いた円盤を、メッシュと同じ範囲で抜く
varying vec3 vCutW;
${BAYER}
${OCCLUDER_CUT_CHUNK}
#endif
void main() {
  bool inside = dot(vQ, vQ) <= 1.0;
#ifdef OCCLUDER_CUT
  if (pppOccluderCut(vCutW)) discard;
#endif
#ifdef COUNT_FRAGMENTS
  // 重ね塗り計測：R = ラスタライズされた断片（四角形全体）, G = 円の内側で実際に色を書く断片
  gl_FragColor = vec4(1.0, inside ? 1.0 : 0.0, 0.0, 1.0);
  return;
#endif
  if (uAquaTriangles < 0.5 && !inside) discard;
  gl_FragColor = vec4(vColor, 1.0);
}
`;

/** 1 枚の四角形（-1..1）。インスタンスごとに円盤として配置される */
function quad(): { position: THREE.Float32BufferAttribute; index: number[] } {
  return { position: new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3), index: [0, 1, 2, 0, 2, 3] };
}

function instancedFrom(set: { pos: Float32Array; col: Uint8Array; nrm: Float32Array; count: number }, misc: Float32Array): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const q = quad();
  g.setAttribute('position', q.position);
  g.setIndex(q.index);
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(set.pos, 3));
  g.setAttribute('iColor', new THREE.InstancedBufferAttribute(set.col, 3, true));
  g.setAttribute('iNormal', new THREE.InstancedBufferAttribute(set.nrm, 3));
  g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(misc, 3));
  g.instanceCount = set.count;
  return g;
}

/** 区画の円盤の束（SurfelRenderer.enableCells） */
export interface SurfelCell {
  start: number;
  n: number;
  /** 円盤の中心の外接箱（揺れ・かき分けの余裕込み） */
  box: THREE.Box3;
  /** 円盤の直径の平均（ワールド） */
  size: number;
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  /** 描く数・大きさの倍率・詳細度の段（呼ぶ側が書く） */
  count: number;
  k: number;
  level: number;
}

export class SurfelRenderer {
  readonly scene = new THREE.Scene();
  /** 方式 C 専用の低解像度ターゲットと後処理（中身は方式 A と同じ PixelPipeline） */
  readonly pipeline = new PixelPipeline();
  readonly worldTotal: number;
  readonly charTotal: number;
  readonly buildMs: number;
  private readonly worldGeo: THREE.InstancedBufferGeometry;
  private readonly charGeo: THREE.InstancedBufferGeometry | null;
  private readonly worldMat: THREE.ShaderMaterial;
  private readonly charMat: THREE.ShaderMaterial | null;
  private readonly worldMesh: THREE.Mesh;
  private readonly charMesh: THREE.Mesh | null;
  /** 方式 C だけのユニフォーム（共有ユニフォームとは別に持つ） */
  setTriangleFaces(on: boolean) { this.own.uAquaTriangles.value = on ? 1 : 0; }
  private readonly own = {
    uAquaTriangles: { value: 0 },
    uSurfelRadius: { value: 0.5 },
    uBillboard: { value: 0 },
    uSnap: { value: 1 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uCellK: { value: 1 },
  };
  /**
   * 区画（enableCells）：世界の円盤を空間の区画ごとの束に分けて描く。束の中は元の並び（シャッフル済み）のままなので、
   * 先頭から count 個描けば区画の中で均一に間引ける。k = その区画の円盤の大きさの倍率。呼ぶ側が毎フレーム count・k・visible を決める
   */
  readonly cells: SurfelCell[] = [];
  readonly attachedCells = new Map<string, { cell: SurfelCell; original: THREE.Box3 }>();
  /** 元の番号 → 区画で並べ替えた番号（null = 区画を使わない） */
  private perm: Int32Array | null = null;
  /** 並べ替えた番号 → 区画 */
  private cellOf: Uint16Array | null = null;
  private sorted: Record<string, Float32Array | Uint8Array> = {};
  private disposed = false;
  drawn = 0;

  /** 方式 F の草の層のユニフォーム（grassRanks を渡したときだけ使う） */
  readonly grassU = {
    uGroundTone: { value: new THREE.Vector3(0.36, 0.6, 0.27) },
    uGrassBlend: { value: 0 },
    uTrample: { value: 0 },
    uGrassFar: { value: 1 },
    uDrawFrac: { value: 1 },
  };
  private readonly isGrass: boolean;
  /** 草の層の円盤の大きさ（C の「円盤の大きさ」に掛ける） */
  grassSize = 1;

  /**
   * charSrc = null ならキャラクターを持たない（方式 F：キャラクターは E のメッシュで描く）。
   * grassRanks を渡すと方式 F の草の層になる（worldSet は葉の順位の昇順。先頭から N 個描けば葉 1 枚単位で均一に間引ける）
   */
  constructor(shared: SharedUniforms, rig: CharacterRig, worldSet: SplatPointSet, charSrc: CharacterSplatSource | null, grassRanks?: Float32Array) {
    this.isGrass = !!grassRanks;
    const t0 = performance.now();
    // 浮き島
    const misc = new Float32Array(worldSet.count * 3);
    for (let i = 0; i < worldSet.count; i++) {
      misc[i * 3] = worldSet.size[i];
      misc[i * 3 + 1] = worldSet.wind[i];
      misc[i * 3 + 2] = worldSet.sun[i];
    }
    this.worldGeo = instancedFrom(worldSet, misc);
    if (grassRanks) this.worldGeo.setAttribute('iRank', new THREE.InstancedBufferAttribute(grassRanks, 1));
    this.worldTotal = worldSet.count;
    this.worldMat = this.material(shared, { receiveBlob: true, grass: !!grassRanks });
    this.worldMesh = new THREE.Mesh(this.worldGeo, this.worldMat);
    this.worldMesh.frustumCulled = false;

    this.scene.add(this.worldMesh);
    // キャラクター（静止姿勢 + 2 ボーンの重み。方式 A と同じボーン行列で動かす）
    if (charSrc) {
      const cmisc = new Float32Array(charSrc.count * 3);
      const bones = new Float32Array(charSrc.count * 2);
      for (let i = 0; i < charSrc.count; i++) {
        cmisc[i * 3] = charSrc.size[i];
        cmisc[i * 3 + 2] = 1;
        bones[i * 2] = charSrc.bone0[i];
        bones[i * 2 + 1] = charSrc.bone1[i];
      }
      this.charGeo = instancedFrom(charSrc, cmisc);
      this.charGeo.setAttribute('iBones', new THREE.InstancedBufferAttribute(bones, 2));
      this.charGeo.setAttribute('iWeight', new THREE.InstancedBufferAttribute(charSrc.weight0, 1));
      this.charTotal = charSrc.count;
      this.charMat = this.material(shared, { bones: rig.bones });
      this.charMesh = new THREE.Mesh(this.charGeo, this.charMat);
      this.charMesh.frustumCulled = false;
      this.charMesh.matrixAutoUpdate = false;
      this.scene.add(this.charMesh);
    } else {
      this.charGeo = null;
      this.charMat = null;
      this.charMesh = null;
      this.charTotal = 0;
    }

    this.buildMs = performance.now() - t0;
  }

  private material(shared: SharedUniforms, opts: { bones?: THREE.Matrix4[]; receiveBlob?: boolean; grass?: boolean }) {
    // 方式 A のマテリアルと同じく、共有ユニフォームは同じオブジェクトを参照させる
    const uniforms: Record<string, THREE.IUniform> = { ...shared, ...this.own, uReceiveBlob: { value: opts.receiveBlob ? 1 : 0 } };
    const defines: Record<string, string> = {};
    if (opts.grass) {
      Object.assign(uniforms, this.grassU);
      defines.USE_GRASS = '';
    }
    if (opts.bones) {
      uniforms.uBones = { value: opts.bones };
      uniforms.uPivots = { value: BONE_PIVOTS.map((p) => new THREE.Vector3(...p)) };
      defines.USE_BONES = '';
    }
    return new THREE.ShaderMaterial({
      uniforms,
      defines,
      vertexShader: surfelVertex,
      fragmentShader: surfelFragment,
      side: THREE.DoubleSide, // 円盤は裏から見ても描く（方式 A の点に表裏が無いのと揃える）
      depthTest: true,
      depthWrite: true,
    });
  }

  /**
   * 世界の円盤を空間の区画（横 cell・縦 cellY）ごとの束に分ける（水槽ゲーム。2026-12-05）。margin = 揺れ・かき分けで動く分の余裕。
   * 元の番号で使う関数（hideWorldPoints・worldSizes・setWorldSizes・addPiece・enablePlantBend）はそのまま使える（中で並べ替えた番号へ直す）。
   * 呼ぶ側は毎フレーム cells の count・k・mesh.visible を決める（視野外・遠くの間引き）
   */
  enableCells(cell: number, cellY: number, margin: number, minN = 1500, owners?: ReadonlyMap<number, string>) {
    if (this.perm || this.isGrass) return;
    const g = this.worldGeo, n = this.worldTotal;
    const P = (g.getAttribute('iPos') as THREE.InstancedBufferAttribute).array as Float32Array;
    const keyId = new Map<string, number>(), key = new Int32Array(n);
    const attached = new Map<number, string>();
    for (let i = 0; i < n; i++) {
      const owner = owners?.get(i);
      const k = owner ?? `${Math.floor(P[i * 3] / cell)},${Math.floor(P[i * 3 + 1] / cellY)},${Math.floor(P[i * 3 + 2] / cell)}`;
      let id = keyId.get(k);
      if (id === undefined) keyId.set(k, (id = keyId.size));
      key[i] = id;
      if (owner) attached.set(id, owner);
    }
    // 円盤の少ない区画（minN 未満）は、中心のいちばん近い大きな区画へまとめる（描く回数を増やしすぎない）
    {
      const m0 = keyId.size, c0 = new Int32Array(m0), cx = new Float64Array(m0 * 3);
      for (let i = 0; i < n; i++) {
        c0[key[i]]++;
        for (let k = 0; k < 3; k++) cx[key[i] * 3 + k] += P[i * 3 + k];
      }
      const bigs: number[] = [];
      for (let c = 0; c < m0; c++) if (c0[c] >= minN && !attached.has(c)) bigs.push(c);
      const to = new Int32Array(m0).map((_, c) => c);
      if (bigs.length) for (let c = 0; c < m0; c++) {
        if (c0[c] >= minN || attached.has(c)) continue;
        let best = bigs[0], bd = Infinity;
        for (const b of bigs) {
          let d = 0;
          for (let k = 0; k < 3; k++) d += (cx[c * 3 + k] / c0[c] - cx[b * 3 + k] / c0[b]) ** 2;
          if (d < bd) {
            bd = d;
            best = b;
          }
        }
        to[c] = best;
      }
      // 番号を詰め直す
      const id2 = new Map<number, number>();
      for (let i = 0; i < n; i++) {
        const t = to[key[i]];
        let j = id2.get(t);
        if (j === undefined) id2.set(t, (j = id2.size));
        key[i] = j;
      }
      const mapped = [...attached].map(([i, id]) => [id2.get(i)!, id] as const);
      attached.clear();
      for (const [i, id] of mapped) attached.set(i, id);
      keyId.clear();
      for (const j of id2.values()) keyId.set(String(j), j);
    }
    const nc = keyId.size, cnt = new Int32Array(nc), off = new Int32Array(nc);
    for (let i = 0; i < n; i++) cnt[key[i]]++;
    for (let c = 1; c < nc; c++) off[c] = off[c - 1] + cnt[c - 1];
    const fill = off.slice();
    const perm = new Int32Array(n), cellOf = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      const j = fill[key[i]]++;
      perm[i] = j;
      cellOf[j] = key[i];
    }
    const names = Object.keys(g.attributes).filter((a) => (g.getAttribute(a) as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    for (const a of names) this.sorted[a] = this.permute(g.getAttribute(a) as THREE.InstancedBufferAttribute, perm);
    this.perm = perm;
    this.cellOf = cellOf;
    const M = this.sorted.iMisc as Float32Array, SP = this.sorted.iPos as Float32Array;
    // 元の順序のサイズ・揺れ・日照を束ねた配列は区画化後に使わない。
    // 元の番号からの参照は perm を通し、区画と同じバッファを保持する。
    g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(M, 3));
    const point = new THREE.Vector3();
    for (let c = 0; c < nc; c++) {
      const start = off[c], m = cnt[c];
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', g.getAttribute('position'));
      geo.setIndex(g.getIndex());
      for (const a of names) this.cellAttr(geo, a, start, m);
      geo.instanceCount = m;
      const box = new THREE.Box3();
      let sz = 0, sn = 0, big = 0;
      for (let j = start; j < start + m; j++) {
        box.expandByPoint(point.set(SP[j * 3], SP[j * 3 + 1], SP[j * 3 + 2]));
        if (M[j * 3] > 0) {
          sz += M[j * 3];
          sn++;
          big = Math.max(big, M[j * 3]);
        }
      }
      box.expandByScalar(margin + big);
      const mesh = new THREE.Mesh(geo, this.worldMat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      const cellRec: SurfelCell = { start, n: m, box, size: sn ? sz / sn : 0.08, mesh, geo, count: m, k: 1, level: 0 };
      // 区画ごとの円盤の大きさ（共有の材質のユニフォームを、この区画を描く直前に書き換える）
      mesh.onBeforeRender = () => {
        this.own.uCellK.value = cellRec.k;
        this.worldMat.uniformsNeedUpdate = true;
      };
      this.cells.push(cellRec);
      const owner = attached.get(c);
      if (owner) this.attachedCells.set(owner, { cell: cellRec, original: box.clone() });
      this.scene.add(mesh);
    }
    this.scene.remove(this.worldMesh);
  }

  /** 区画の写し（負荷テスト：形の属性は共有・dx, dy, dz だけずらして描く）。cells には入らない（呼ぶ側が count・k を決める） */
  cloneCell(c: SurfelCell, dx: number, dy: number, dz: number): SurfelCell {
    const geo = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(c.geo.attributes)) geo.setAttribute(k, a);
    geo.setIndex(c.geo.getIndex());
    geo.instanceCount = c.n;
    const mesh = new THREE.Mesh(geo, this.worldMat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeTranslation(dx, dy, dz);
    mesh.matrixWorld.copy(mesh.matrix);
    const rec: SurfelCell = { ...c, box: c.box.clone().translate(new THREE.Vector3(dx, dy, dz)), mesh, geo, level: 0 };
    mesh.onBeforeRender = () => {
      this.own.uCellK.value = rec.k;
      this.worldMat.uniformsNeedUpdate = true;
    };
    this.scene.add(mesh);
    return rec;
  }

  removeClone(c: SurfelCell) {
    // （形の属性は元の区画と共有なので捨てない）
    this.scene.remove(c.mesh);
  }

  /** 区画を使うか */
  get cellsOn(): boolean {
    return this.perm !== null;
  }

  private permute(a: THREE.InstancedBufferAttribute, perm: Int32Array): Float32Array | Uint8Array {
    const src = a.array as Float32Array | Uint8Array, w = a.itemSize;
    const out = new (src.constructor as Float32ArrayConstructor | Uint8ArrayConstructor)(src.length);
    for (let i = 0; i < perm.length; i++) for (let k = 0; k < w; k++) out[perm[i] * w + k] = src[i * w + k];
    return out;
  }

  private cellAttr(geo: THREE.InstancedBufferGeometry, name: string, start: number, m: number) {
    const src = this.worldGeo.getAttribute(name) as THREE.InstancedBufferAttribute, w = src.itemSize;
    const view = this.sorted[name].subarray(start * w, (start + m) * w);
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(view, w, src.normalized));
  }

  /** 元の番号 → 属性の配列と、その中の番号（区画を使うときは並べ替えた配列）。changed を呼ぶと、書き換えた束を送り直す */
  private at(name: string, i: number): { a: ArrayLike<number> & { [k: number]: number }; j: number; changed: () => void } {
    if (!this.perm) {
      const attr = this.worldGeo.getAttribute(name) as THREE.InstancedBufferAttribute;
      return { a: attr.array as Float32Array, j: i, changed: () => (attr.needsUpdate = true) };
    }
    const j = this.perm[i];
    const c = this.cells[this.cellOf![j]];
    return { a: this.sorted[name] as Float32Array, j, changed: () => ((c.geo.getAttribute(name) as THREE.InstancedBufferAttribute).needsUpdate = true) };
  }

  /**
   * 植物をかき分ける変形（PLANT_BEND）を有効にする（水槽ゲーム）。plantId = 円盤ごとの植物の番号（−1 = 曲がらない）、
   * uniforms = uPlantInfo・uPlantBend などのユニフォーム（呼んだ側が値を書き換える）
   */
  enablePlantBend(plantId: Float32Array, uniforms: Record<string, THREE.IUniform>) {
    this.worldGeo.setAttribute('iPlant', new THREE.InstancedBufferAttribute(plantId, 1));
    if (this.perm) {
      this.sorted.iPlant = this.permute(this.worldGeo.getAttribute('iPlant') as THREE.InstancedBufferAttribute, this.perm);
      for (const c of this.cells) this.cellAttr(c.geo, 'iPlant', c.start, c.n);
    }
    Object.assign(this.worldMat.uniforms, uniforms);
    this.worldMat.defines.PLANT_BEND = '';
    this.worldMat.needsUpdate = true;
  }

  private readonly pointTmp = new THREE.Vector3();

  private pointMatrix(index: number): THREE.Matrix4 | undefined {
    const cell = this.cellOf && this.cells[this.cellOf[index]];
    return cell ? cell.mesh.matrix : undefined;
  }

  /** 円盤の中心（付着物は現在のワールド座標）。 */
  worldPoint(index: number, out: THREE.Vector3): THREE.Vector3 {
    const i = this.perm ? this.perm[index] : index;
    const pos = this.perm ? this.sorted.iPos : this.worldGeo.getAttribute('iPos').array;
    out.fromArray(pos, i * 3);
    const m = this.pointMatrix(i);
    return m ? out.applyMatrix4(m) : out;
  }

  /**
   * 世界の円盤のうち indices を写した「かけら」を作る（水槽ゲーム：ちぎった・抜いた水草）。位置は pivot からの相対で持ち、
   * 返した Mesh の matrix（matrixAutoUpdate = false）で動かす。マテリアルは世界の円盤と同じ（植物の番号は −1 = 曲げない）。
   * 元の円盤は呼んだ側が hideWorldPoints で隠す
   */
  addPiece(indices: readonly number[], pivot: readonly number[]): THREE.Mesh {
    const n = indices.length;
    const src = (k: string) => (this.perm ? this.sorted[k] : (this.worldGeo.getAttribute(k) as THREE.InstancedBufferAttribute).array) as ArrayLike<number>;
    const C = src('iColor'), N = src('iNormal'), M = src('iMisc');
    const pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), nrm = new Float32Array(n * 3), misc = new Float32Array(n * 3);
    indices.forEach((i0, o) => {
      const i = this.perm ? this.perm[i0] : i0;
      const pt = this.worldPoint(i0, this.pointTmp);
      for (let k = 0; k < 3; k++) {
        pos[o * 3 + k] = pt.getComponent(k) - pivot[k];
        col[o * 3 + k] = C[i * 3 + k];
        nrm[o * 3 + k] = N[i * 3 + k];
        misc[o * 3 + k] = M[i * 3 + k];
      }
      const m = this.pointMatrix(i);
      if (m) this.pointTmp.fromArray(nrm, o * 3).transformDirection(m).toArray(nrm, o * 3);
      // 風・水流の揺れは弱く（かけらは物として動く）
      misc[o * 3 + 1] *= 0.3;
    });
    const g = instancedFrom({ pos, col, nrm, count: n }, misc);
    if (this.worldGeo.getAttribute('iPlant')) g.setAttribute('iPlant', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-1), 1));
    const mesh = new THREE.Mesh(g, this.worldMat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // （区画の円盤の大きさの倍率を戻す）
    if (this.perm) mesh.onBeforeRender = () => {
      this.own.uCellK.value = 1;
      this.worldMat.uniformsNeedUpdate = true;
    };
    this.scene.add(mesh);
    return mesh;
  }

  removePiece(mesh: THREE.Mesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
  }

  /**
   * 世界の円盤を個別に隠す（直径を 0 にして描かない）。水槽ゲームの穴掘りで、根元の砂が無くなった植物を消すのに使う。
   * 戻り値は新たに隠した数（すでに隠れていたものは数えない）
   */
  hideWorldPoints(indices: Iterable<number>): number {
    let n = 0;
    for (const i of indices) {
      const r = this.at('iMisc', i);
      if (r.a[r.j * 3] === 0) continue;
      r.a[r.j * 3] = 0;
      r.changed();
      n++;
    }
    return n;
  }

  /** 世界の円盤の直径（0 = 隠れている）。水槽ゲーム：食べた藻を隠す前に覚えて、あとで生え戻す */
  worldSizes(indices: readonly number[]): Float32Array {
    return Float32Array.from(indices, (i) => {
      const r = this.at('iMisc', i);
      return r.a[r.j * 3];
    });
  }

  /** 世界の円盤の直径を sizes × k にする（隠した円盤を戻す・少しずつ育てる） */
  setWorldSizes(indices: readonly number[], sizes: ArrayLike<number>, k = 1) {
    indices.forEach((i, o) => {
      const r = this.at('iMisc', i);
      r.a[r.j * 3] = sizes[o] * k;
      r.changed();
    });
  }

  /** 設定・キャラクターの姿勢を反映する（countScale：密度にさらに掛ける割合。方式 F の草の層の密度） */
  update(s: RenderSettings, rig: CharacterRig, densityComp: number, lowW: number, lowH: number, countScale = 1) {
    const frac = Math.max(0, Math.min(1, s.density * countScale));
    this.worldGeo.instanceCount = Math.max(this.isGrass ? 0 : 1, Math.round(this.worldTotal * frac));
    this.worldMesh.visible = this.worldGeo.instanceCount > 0;
    if (this.perm) {
      // 区画：描く数は呼ぶ側が cells に書いた値
      let d = 0;
      for (const c of this.cells) {
        c.geo.instanceCount = c.count;
        if (c.mesh.visible) d += c.count;
      }
      this.drawn = d + this.charTotal;
    } else this.drawn = this.worldGeo.instanceCount + this.charTotal;
    this.grassU.uDrawFrac.value = frac;
    this.own.uSurfelRadius.value = 0.5 * s.surfelScale * densityComp * (this.isGrass ? this.grassSize : 1);
    this.own.uBillboard.value = s.surfelBillboard ? 1 : 0;
    this.own.uSnap.value = s.pointSnap ? 1 : 0;
    this.own.uRes.value.set(lowW, lowH);
    if (this.charMesh) {
      this.charMesh.matrix.copy(rig.root);
      this.charMesh.matrixWorld.copy(rig.root);
    }
  }

  /** 低解像度ターゲットへ描く（ターゲットの大きさは方式 A と同じにする） */
  renderScene(renderer: THREE.WebGLRenderer, camera: THREE.Camera, canvasW: number, canvasH: number, scale: number) {
    this.pipeline.ensureSize(canvasW, canvasH, scale);
    this.pipeline.renderScene(renderer, this.scene, camera);
  }

  /**
   * 重ね塗り計測：計測用シェーダーに差し替え、深度テストなし・加算合成で 1 断片 = 1 として数える。
   * R にラスタライズされた断片数、G に実際に色を書く断片数が積算される。
   */
  renderCount(renderer: THREE.WebGLRenderer, camera: THREE.Camera, target: THREE.WebGLRenderTarget, clear = true) {
    const meshes = this.charMesh ? [this.worldMesh, this.charMesh] : [this.worldMesh];
    const saved = meshes.map((m) => m.material as THREE.ShaderMaterial);
    const counters = saved.map((m) => {
      const c = m.clone();
      c.uniforms = m.uniforms; // ユニフォームは共有のまま
      c.defines = { ...m.defines, COUNT_FRAGMENTS: '' };
      c.blending = THREE.AdditiveBlending;
      c.depthTest = false;
      c.depthWrite = false;
      c.transparent = true;
      return c;
    });
    meshes.forEach((m, i) => (m.material = counters[i]));
    renderer.setRenderTarget(target);
    if (clear) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
    }
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
    meshes.forEach((m, i) => (m.material = saved[i]));
    counters.forEach((c) => c.dispose());
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.worldMesh);
    if (this.charMesh) this.scene.remove(this.charMesh);
    for (const c of this.cells) {
      this.scene.remove(c.mesh);
      c.geo.dispose();
    }
    this.worldGeo.dispose();
    this.charGeo?.dispose();
    this.worldMat.dispose();
    this.charMat?.dispose();
    this.pipeline.dispose();
  }
}
