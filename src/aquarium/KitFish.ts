// 写真から作った魚（なちゃっと水族館の Fish Kit・CC0 1.0 の glb、または同じ工程で作った glb）を本編の座標と描画へ移す。
// glb は口先 +X・背 +Y・体側 Z、実寸の m。本編の小魚は頭 +z・背 +y・体側 x、模型の長さ（CREATURE_SCALE の model）。
// 骨もアニメーションも無い：頂点ごとの _FIN（部位・付け根からの重み・予備）と _PIV（ひれの蝶番。Blender の軸）を頂点シェーダーが読む。
// キットの fish-kit.js（約 3.3 万行）の「読み込み後の形の準備」（唇の切り離し・えらぶた・ひれの縁の整形）と口・えらの動きは移さない：
// 本編の画面で 1 匹は数十画素で、口とえらは 1 画素未満になる。体のうねり・胸びれ・腹びれ・ひれの揺れだけを軽い式で動かす。
// 手法と比較は docs/aquarium/creature-model-method/report.md。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** glb の node.extras.swim（キットの fishgen.py が書く）：口先の位置・全長（m）、うねりの波長（体長）・尾の拍（Hz）・振れ・包絡 A(s) = c0 + c1 s + c2 s² */
export interface KitSwim {
  snout: number;
  length: number;
  lambda: number;
  freq: number;
  amp: number;
  env: [number, number, number];
  name?: string;
  glass?: boolean;
}

export interface KitFishStats {
  tris: number;
  verts: number;
  loTris: number;
  texW: number;
  texH: number;
  /** 読み込んだ画像の元の大きさ（縮める前） */
  srcW: number;
  srcH: number;
  /** GPU に置くテクスチャの目安（RGBA 8bit・ミップマップ込み） */
  gpuBytes: number;
  fileBytes: number;
}

export interface KitFishAsset {
  /** 本編の軸・模型の長さに直した形。属性：position・normal・uv・aColor・aMisc・aFin・aPiv */
  geo: THREE.BufferGeometry;
  /** 遠景用（_lo.glb）。無ければ null */
  lo: THREE.BufferGeometry | null;
  map: THREE.Texture;
  swim: KitSwim;
  /** 本編の座標での口先の z と長さ（シェーダーの uKitSwim.xy） */
  snoutZ: number;
  length: number;
  stats: KitFishStats;
}

export interface KitFishOptions {
  /** 本編の模型の長さ（尾びれまで）。小魚は CREATURE_SCALE.fish.model */
  length: number;
  /** 体の中心の z（旧の小魚 buildFishMesh の z の中ほど −0.03 に合わせる） */
  centerZ?: number;
  loUrl?: string;
  /** テクスチャの長辺をこの画素数まで縮める（0 で元のまま）。本編の 1 匹は数十画素なので 512 で足りる */
  maxTex?: number;
}

const loader = new GLTFLoader();

async function fetchGlb(url: string): Promise<{ root: THREE.Object3D; bytes: number }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = await res.arrayBuffer();
  const g = await loader.parseAsync(buf, '');
  return { root: g.scene, bytes: buf.byteLength };
}

function firstMesh(root: THREE.Object3D): THREE.Mesh {
  let m: THREE.Mesh | null = null;
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; });
  if (!m) throw new Error('glb に形が無い');
  return m;
}

function swimOf(root: THREE.Object3D): KitSwim {
  let s: KitSwim | null = null;
  root.traverse((o) => { if (!s && o.userData?.swim) s = o.userData.swim as KitSwim; });
  return s ?? { snout: 0.5, length: 1, lambda: 1, freq: 2.4, amp: 0.72, env: [0.015, -0.07, 0.16] };
}

/** glb の軸 → 本編の軸（頭 +z・体側 x）。(x, y, z) → (−z, y, x) の回転（行列式 +1）と、長さ・中心の合わせ */
function toGame(mesh: THREE.Mesh, swim: KitSwim, length: number, centerZ: number): { geo: THREE.BufferGeometry; snoutZ: number } {
  const src = mesh.geometry;
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  const nrm = src.getAttribute('normal') as THREE.BufferAttribute;
  const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const fin = (src.getAttribute('_fin') ?? src.getAttribute('_FIN')) as THREE.BufferAttribute | undefined;
  const piv = (src.getAttribute('_piv') ?? src.getAttribute('_PIV')) as THREE.BufferAttribute | undefined;
  const n = pos.count, M = mesh.matrixWorld, N = new THREE.Matrix3().getNormalMatrix(M);
  const k = length / swim.length;
  const P = new Float32Array(n * 3), Q = new Float32Array(n * 3), F = new Float32Array(n * 3), V = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    P[i * 3] = -v.z * k; P[i * 3 + 1] = v.y * k; P[i * 3 + 2] = v.x * k;
    z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]);
    v.fromBufferAttribute(nrm, i).applyMatrix3(N).normalize();
    Q[i * 3] = -v.z; Q[i * 3 + 1] = v.y; Q[i * 3 + 2] = v.x;
    if (fin) { F[i * 3] = fin.getX(i); F[i * 3 + 1] = fin.getY(i); F[i * 3 + 2] = fin.getZ(i); }
    if (piv) {
      // _PIV は Blender の軸（Z が上）：glTF の軸では (x, z, −y)
      const px = piv.getX(i), py = piv.getY(i), pz = piv.getZ(i);
      if (px * px + py * py + pz * pz > 1e-12) {
        v.set(px, pz, -py).applyMatrix4(M);
        V[i * 3] = -v.z * k; V[i * 3 + 1] = v.y * k; V[i * 3 + 2] = v.x * k;
      }
    }
  }
  // 体の中ほどを centerZ に（蝶番も同じだけ動かす。蝶番の無い頂点は 0 のまま＝「蝶番なし」の印）
  const dz = centerZ - (z0 + z1) / 2;
  for (let i = 0; i < n; i++) {
    P[i * 3 + 2] += dz;
    if (V[i * 3] || V[i * 3 + 1] || V[i * 3 + 2]) V[i * 3 + 2] += dz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Q, 3));
  if (uv) g.setAttribute('uv', uv.clone());
  g.setAttribute('aFin', new THREE.BufferAttribute(F, 3));
  g.setAttribute('aPiv', new THREE.BufferAttribute(V, 3));
  // 本編の頂点色の材質と同じ入れ物（色は白＝テクスチャの色をそのまま、aMisc = (日照 1, 尾の重み)）
  const col = new Uint8Array(n * 3).fill(255), misc = new Uint8Array(n * 2);
  const snoutZ = z1 + dz;
  for (let i = 0; i < n; i++) {
    misc[i * 2] = 255;
    misc[i * 2 + 1] = Math.round(255 * Math.min(1, Math.max(0, (snoutZ - P[i * 3 + 2]) / length)));
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3, true));
  g.setAttribute('aMisc', new THREE.BufferAttribute(misc, 2, true));
  if (src.index) g.setIndex(src.index.clone());
  g.computeBoundingSphere();
  return { geo: g, snoutZ };
}

/** テクスチャを長辺 max 画素まで縮める（GPU の量を減らす。透明度＝ひれの形も一緒に縮む） */
function shrinkTexture(t: THREE.Texture, max: number): THREE.Texture {
  const img = t.image as { width: number; height: number };
  if (!max || Math.max(img.width, img.height) <= max) return t;
  const s = max / Math.max(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(t.image as CanvasImageSource, 0, 0, c.width, c.height);
  const out = new THREE.CanvasTexture(c);
  out.flipY = t.flipY;
  t.dispose();
  return out;
}

export async function loadKitFish(url: string, opt: KitFishOptions): Promise<KitFishAsset> {
  const [hi, lo] = await Promise.all([fetchGlb(url), opt.loUrl ? fetchGlb(opt.loUrl).catch(() => null) : Promise.resolve(null)]);
  const mesh = firstMesh(hi.root);
  const swim = swimOf(hi.root);
  const centerZ = opt.centerZ ?? -0.03;
  const { geo, snoutZ } = toGame(mesh, swim, opt.length, centerZ);
  let loGeo: THREE.BufferGeometry | null = null;
  if (lo) {
    // 遠景の形は口先の位置を本体に合わせる（中心で合わせると口先がずれる）
    const r = toGame(firstMesh(lo.root), swim, opt.length, centerZ);
    const p = r.geo.getAttribute('position') as THREE.BufferAttribute, d = snoutZ - r.snoutZ;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + d);
    loGeo = r.geo;
  }
  const mat = mesh.material as THREE.MeshStandardMaterial;
  const src = mat.map;
  if (!src) throw new Error('glb にテクスチャが無い');
  const srcW = (src.image as { width: number }).width, srcH = (src.image as { height: number }).height;
  const map = shrinkTexture(src, opt.maxTex ?? 0);
  // 頂点色と同じく、画像の値をそのまま色に使う（本編の光と減色は sRGB の値の上で組んである）
  map.colorSpace = THREE.NoColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const tw = (map.image as { width: number }).width, th = (map.image as { height: number }).height;
  return {
    geo, lo: loGeo, map, swim, snoutZ, length: opt.length,
    stats: {
      tris: (geo.index ? geo.index.count : (geo.getAttribute('position') as THREE.BufferAttribute).count) / 3,
      verts: (geo.getAttribute('position') as THREE.BufferAttribute).count,
      loTris: loGeo ? (loGeo.index ? loGeo.index.count / 3 : 0) : 0,
      texW: tw, texH: th, srcW, srcH,
      gpuBytes: Math.round(tw * th * 4 * 4 / 3),
      fileBytes: hi.bytes + (lo?.bytes ?? 0),
    },
  };
}

/** シェーダーへ渡す値（uKitSwim = 口先の z・長さ・波長・振れ、uKitEnv = 包絡） */
export function kitFishUniforms(a: KitFishAsset) {
  return {
    uKitMap: { value: a.map },
    uKitSwim: { value: new THREE.Vector4(a.snoutZ, a.length, a.swim.lambda, a.swim.amp) },
    uKitEnv: { value: new THREE.Vector3(...a.swim.env) },
  };
}

/**
 * 頂点シェーダーの部品（本編の creatureVertex と比較ページの両方で使う）。
 * kitSwim(p, n, cyc, act)：cyc = 尾の拍の回数（位相 / 2π）、act = 泳ぎの強さ（0 ゆっくり … 1 全力）。
 * 部位（aFin.x）：0 体・1 背びれ/しりびれ・2 腹側の縦のひれ・3 尾びれ・4 胸びれ・5 腹びれ・6 目（fishgen.py と fish-kit.js の決まり）。
 */
export const KIT_SWIM_GLSL = /* glsl */ `
attribute vec3 aFin;
attribute vec3 aPiv;
uniform vec4 uKitSwim;
uniform vec3 uKitEnv;
varying vec2 vKitUv;
vec3 kitRot(vec3 v, vec3 a, float t) {
  float c = cos(t), s = sin(t);
  return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
}
float kitH(float s, float cyc, float amp) {
  float A = uKitEnv.x + uKitEnv.y * s + uKitEnv.z * s * s;
  return uKitSwim.y * amp * A * sin(6.2831853 * (s / uKitSwim.z - cyc));
}
void kitSwim(inout vec3 p, inout vec3 n, float cyc, float act) {
  float part = floor(aFin.x + 0.5), fw = aFin.y;
  vec3 piv = aPiv;
  bool hasPiv = dot(piv, piv) > 1e-10;
  // 胸びれ：付け根の蝶番で開閉（泳ぐほど畳み、止まると細かく扇ぐ）。キットの軸 (0.2, 1, 0) は本編の (0, 1, 0.2)
  if (part == 4.0 && hasPiv) {
    float sd = -sign(piv.x);
    float flap = 0.5 + 0.5 * sin(6.2831853 * cyc * (1.6 - act) - fw * 0.9);
    float ang = mix(0.55, 0.15, act) + 0.35 * (1.0 - 0.6 * act) * flap;
    vec3 ax = normalize(vec3(0.0, 1.0, 0.2));
    p = piv + kitRot(p - piv, ax, sd * fw * ang);
    n = kitRot(n, ax, sd * fw * ang);
  } else if (part == 5.0 && hasPiv) {
    float sd = -sign(piv.x);
    float ang = 0.2 + 0.05 * sin(6.2831853 * cyc * 0.7);
    p = piv + kitRot(p - piv, vec3(0.0, 0.0, 1.0), -sd * fw * ang);
    n = kitRot(n, vec3(0.0, 0.0, 1.0), -sd * fw * ang);
  }
  float L = uKitSwim.y;
  float fs = (uKitSwim.x - p.z) / L;
  // 縦のひれ：先ほど遅れて揺れる（膜の柔らかさ）
  if (part >= 1.0 && part <= 3.0) p.x += L * 0.018 * fw * sin(6.2831853 * (1.3 * cyc - fs * 2.5) + part);
  // 体のうねり：頭から尾へ伝わる波。包絡 A(s) は種ごとの値（glb の swim.env）
  float amp = uKitSwim.w * (0.45 + 0.85 * act);
  float h = kitH(fs, cyc, amp);
  float dh = (kitH(fs + 0.004, cyc, amp) - kitH(fs - 0.004, cyc, amp)) / 0.008 * (-1.0 / L);
  p.x -= h;
  n = normalize(vec3(n.x, n.y, n.z + n.x * dh));
}
`;
