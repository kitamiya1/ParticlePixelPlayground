// 生き物の模型の比較ページ（model-lab.html）。旧（本編の今の形）・新（写真から作る工程）・配布（キットの原本）・資料を並べ、
// 三角形・テクスチャ・描画回数・描画時間を同じ条件で測る。通常セーブは開かない。
// 本編での見え方は aquarium.html?nosave&kitfish=medaka などで確かめる（下のリンク）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildFishMesh, buildShrimpMesh } from './AquariumBuild';
import { triGeometry } from './AquariumRenderer';
import { CREATURE_SCALE } from './AquaCreatureSize';
import { KIT_SWIM_GLSL, kitFishUniforms, loadKitFish, type KitFishAsset } from './KitFish';
import { buildRedBeeMesh, loadRedBeePhotos, redBeeGlsl, type RedBeePhotos } from './RedBeeModel';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';

const BASE = './creature-kit/';
/** 配布の原本（比較のためだけに読む。リポジトリには入れない。CC0・CORS 可） */
const KIT_SITE = 'https://cda-social.github.io/aquarium/';

type Kind = 'oldFish' | 'oldShrimp' | 'kit' | 'redbee' | 'kitShrimp';
interface Panel {
  label: string;
  note: string;
  kind: Kind;
  make: () => Promise<Built>;
}
interface Built {
  geo: THREE.BufferGeometry | THREE.BufferGeometry[];
  uniforms?: Record<string, THREE.IUniform>;
  glsl?: string;
  stats: { tris: number; verts: number; tex: string; gpu: number; file: string };
  /** 体の向き：+z が頭（本編と同じ）。長さ（尾の先〜頭の先、模型の単位） */
  length: number;
  glass?: boolean;
  textures?: THREE.Texture[];
}
interface Subject {
  id: string;
  name: string;
  real: { src: string; caption: string; link?: [string, string] };
  game?: string;
  panels: Panel[];
  swim: boolean;
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const fmtKB = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
const params = new URLSearchParams(location.search);

// ---------------- 形を作る ----------------
function triStats(m: TriMesh) {
  return { tris: m.triCount, verts: m.vertexCount, tex: 'なし（頂点色）', gpu: 0, file: '起動時に生成' };
}
let texMax = Number(params.get('tex') ?? 512);
let thick = Number(params.get('thick') ?? 2.2);
let photos: Promise<RedBeePhotos> | null = null;

async function kitFish(id: string): Promise<Built> {
  const a: KitFishAsset = await loadKitFish(`${BASE}fish/${id}.glb`, { length: CREATURE_SCALE.fish.model, loUrl: `${BASE}fish/${id}_lo.glb`, maxTex: texMax });
  const s = a.stats;
  return {
    geo: a.geo, uniforms: kitFishUniforms(a), length: a.length, glass: !!a.swim.glass, textures: [a.map],
    stats: { tris: s.tris, verts: s.verts, tex: `${s.texW}×${s.texH}（元 ${s.srcW}×${s.srcH}）`, gpu: s.gpuBytes, file: `${fmtKB(s.fileBytes)}（遠景 ${s.loTris} 三角形を含む）` },
  };
}
async function kitFishRemote(id: string): Promise<Built> {
  const a = await loadKitFish(`${KIT_SITE}fish/v2/${id}.glb`, { length: CREATURE_SCALE.fish.model, maxTex: texMax });
  const s = a.stats;
  return {
    geo: a.geo, uniforms: kitFishUniforms(a), length: a.length, glass: !!a.swim.glass, textures: [a.map],
    stats: { tris: s.tris, verts: s.verts, tex: `${s.texW}×${s.texH}（元 ${s.srcW}×${s.srcH}）`, gpu: s.gpuBytes, file: fmtKB(s.fileBytes) },
  };
}

/** キットのレッドビー（骨つき glb）を静止姿勢で読む。殻は写真を投影（キットの shellMaterial と同じ対応）、他は頂点色 */
async function kitShrimp(): Promise<Built> {
  const res = await fetch(`${KIT_SITE}shrimp/redbee.glb`);
  const buf = await res.arrayBuffer();
  const g = await new GLTFLoader().parseAsync(buf, '');
  g.scene.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  let tris = 0, verts = 0, all = 0;
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name;
    const t = (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    all += t;
    if (/Far$/.test(name)) return;
    tris += t; verts += m.geometry.getAttribute('position').count;
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const n = geo.getAttribute('position').count;
    if (!geo.getAttribute('color')) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    const shell = name === 'body' ? 1 : 0;
    geo.setAttribute('aShell', new THREE.BufferAttribute(new Float32Array(n).fill(shell), 1));
    if (!geo.getAttribute('_arest')) geo.setAttribute('_arest', geo.getAttribute('position').clone());
    parts.push(geo);
  });
  // 口先 +X → 本編の軸（頭 +z）と長さ
  // 体（殻）の前後の中央を原点に。触角と尾扇は外へはみ出してよい
  const box = new THREE.Box3();
  for (const p of parts) if (p.getAttribute('aShell').getX(0) > 0) { p.computeBoundingBox(); box.union(p.boundingBox!); }
  // （キットのエビの glb は mm。全長 26 mm）
  const len = CREATURE_SCALE.shrimp.model, k = len / 26;
  const m = new THREE.Matrix4().makeRotationY(-Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(k, k, k));
  const cx = (box.min.x + box.max.x) / 2;
  for (const p of parts) { p.translate(-cx, 0, 0); p.applyMatrix4(m); }
  const tl = new THREE.TextureLoader();
  const [side, top] = await Promise.all(['body_side.webp', 'body_top.webp'].map((f) => tl.loadAsync(`${BASE}shrimp/${f}`)));
  for (const t of [side, top]) t.colorSpace = THREE.NoColorSpace;
  return {
    geo: parts, length: len, textures: [side, top],
    uniforms: { tSide: { value: side }, tTop: { value: top } },
    stats: { tris, verts, tex: '写真 1942×809・1983×793（殻へ投影）', gpu: Math.round((1942 * 809 + 1983 * 793) * 4 * 4 / 3), file: `${fmtKB(buf.byteLength)}（遠景を含め ${all} 三角形、脚の IK はキットのコード）` },
  };
}

async function redBee(): Promise<Built> {
  photos ??= loadRedBeePhotos(`${BASE}shrimp/`);
  const t0 = performance.now();
  const m = buildRedBeeMesh(await photos, { thick, length: CREATURE_SCALE.shrimp.model });
  const ms = performance.now() - t0;
  const g = triGeometry(m);
  return { geo: g, glsl: redBeeGlsl(CREATURE_SCALE.shrimp.model), length: CREATURE_SCALE.shrimp.model, stats: { ...triStats(m), file: `写真 170 KB から ${ms.toFixed(0)} ms で生成` } };
}

const SUBJECTS: Subject[] = [
  {
    id: 'medaka', name: 'メダカ（配布モデルの移植）', swim: true, game: 'aquarium.html?nosave&kitfish=medaka',
    real: { src: 'atlas:', caption: '配布 glb のテクスチャ（写真から作った体の皮とひれ。2048×1280 を縮小表示）', link: ['国交省 大戸川の調査（メダカの全長）', 'https://www.kkr.mlit.go.jp/daido/gaiyo/about/env-commit/mf3iqs000000046b-att/an_5-1-6-2_kekka_doubutsu-2.pdf#page=43'] },
    panels: [
      { label: '旧', note: '本編の小魚（SDF・頂点色）', kind: 'oldFish', make: async () => { const m = buildFishMesh(); return { geo: triGeometry(m), length: CREATURE_SCALE.fish.model, stats: triStats(m) }; } },
      { label: '新', note: '配布メダカを本編の軸・光・動きへ移植', kind: 'kit', make: () => kitFish('medaka') },
    ],
  },
  {
    id: 'takahaya', name: 'タカハヤ（制作キットで新規制作）', swim: true, game: 'aquarium.html?nosave&kitfish=takahaya',
    real: { src: `${BASE}ref/takahaya_ref.jpg`, caption: 'Codex の生成画像（制作の基準。実物の写真ではない）', link: ['Honda 釣魚図鑑（タカハヤ：通常 10 cm）', 'https://www.honda.co.jp/fishing/picture-book/takahaya/'] },
    panels: [
      { label: '旧', note: '本編の小魚（同じ大きさで比較）', kind: 'oldFish', make: async () => { const m = buildFishMesh(); return { geo: triGeometry(m), length: CREATURE_SCALE.fish.model, stats: triStats(m) }; } },
      { label: '新', note: '生成画像 2 枚 → Blender（キットの fishgen）', kind: 'kit', make: () => kitFish('takahaya') },
    ],
  },
  {
    id: 'redbee', name: 'レッドビーシュリンプ（高品質モデル）', swim: false, game: 'aquarium.html?nosave&redbee',
    real: { src: `${BASE}shrimp/body_side.webp`, caption: '配布キットの写真（横）。新モデルの殻の色はこの写真と上からの写真の投影', link: ['配布キットのギャラリー', `${KIT_SITE}models-gallery.html#other`] },
    panels: [
      { label: '旧', note: '本編のエビ（SDF・頂点色）', kind: 'oldShrimp', make: async () => { const m = buildShrimpMesh(); return { geo: triGeometry(m), length: CREATURE_SCALE.shrimp.model, stats: triStats(m) }; } },
      { label: '新', note: '実測の輪郭＋写真の焼き込み＋部位の動き', kind: 'redbee', make: redBee },
      { label: '配布', note: 'キットの骨つき glb（静止姿勢・外部から読む）', kind: 'kitShrimp', make: kitShrimp },
    ],
  },
  {
    id: 'glasscat', name: 'グラスキャット（透明感の試験）', swim: true,
    real: { src: 'atlas:', caption: '配布 glb のテクスチャ（体の透明度を持つ。ディザで描く）', link: ['キットのギャラリー', `${KIT_SITE}models-gallery.html`] },
    panels: [
      { label: '旧', note: '本編の小魚', kind: 'oldFish', make: async () => { const m = buildFishMesh(); return { geo: triGeometry(m), length: CREATURE_SCALE.fish.model, stats: triStats(m) }; } },
      { label: '配布', note: 'キットのグラスキャット（外部から読む）', kind: 'kit', make: () => kitFishRemote('glasscat') },
    ],
  },
];

// ---------------- 材質 ----------------
const COMMON_V = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aMisc;
attribute vec2 iAnim;
uniform float uTime, uAct, uWalk, uRate;
varying vec3 vColor, vN, vW;
varying float vPart;
`;
function vertexShader(kind: Kind, glsl = ''): string {
  const body: Record<Kind, string> = {
    kit: 'kitSwim(p, n, ph / 6.2831853, uAct); vKitUv = uv;',
    oldFish: `float tail = aMisc.y; float sw = sin(ph + p.z * 16.0) * (0.012 + tail * 0.05) * (0.7 + uAct * 0.8); p.x += sw; n.x += cos(ph + p.z * 16.0) * tail * 0.6;`,
    oldShrimp: `float tail = aMisc.y; float bob = sin(ph) * 0.006 * (1.0 - uAct); p.y += bob * (0.5 + tail) - tail * tail * uAct * 0.07 * (0.6 + 0.4 * sin(ph * 2.0)); p.z += tail * uAct * 0.035;`,
    redbee: 'redBee(p, n, ph, uAct, uWalk); vPart = aBone;',
    kitShrimp: 'vRest = _arest; vShell = aShell; vColor = color;',
  };
  const pre = kind === 'kit' ? KIT_SWIM_GLSL : kind === 'kitShrimp' ? 'attribute vec3 _arest; attribute float aShell; attribute vec3 color; varying vec3 vRest; varying float vShell;' : glsl;
  return `${kind === 'kitShrimp' ? 'attribute vec2 iAnim; uniform float uTime, uAct, uWalk, uRate; varying vec3 vColor, vN, vW; varying float vPart;' : COMMON_V}
${pre}
void main() {
  vec3 p = position, n = normal;
  float ph = uTime * uRate + iAnim.x;
  ${kind === 'kitShrimp' ? '' : 'vColor = aColor;'}
  vPart = 0.0;
  ${body[kind]}
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
}
const FRAG = /* glsl */ `
uniform float uPixel, uGlass;
uniform vec3 uLightDir;
varying vec3 vColor, vN, vW;
varying float vPart;
#ifdef KIT
uniform sampler2D uKitMap;
varying vec2 vKitUv;
#endif
#ifdef KITSHRIMP
uniform sampler2D tSide, tTop;
varying vec3 vRest;
varying float vShell;
#endif
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 base = vColor;
#ifdef KIT
  vec4 t = texture2D(uKitMap, vKitUv);
  // ひれの形は透明度：0.5 で切り抜く（キットの決まり）。ガラスの体は透明度をディザで（本編の減色でも透けて見える）
  // 縁（視線とかすめる所）は濃く：薄い膜が重なって見える分。中央の骨と内臓は絵の透明度のまま
  if (uGlass > 0.5) {
    float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
    if (min(t.a * 1.3 + rim * rim * 0.7, 1.0) < bayer4(gl_FragCoord.xy) * 0.9 + 0.05) discard;
  }
  else if (t.a < 0.5) discard;
  base = t.rgb;
#endif
#ifdef KITSHRIMP
  if (vShell > 0.5) {
    vec2 uvS = vec2((712.0 - 55.0 * vRest.x) / 1942.0, 1.0 - (785.0 - 55.0 * vRest.y) / 809.0);
    vec2 uvT = vec2((765.2 - 53.46 * vRest.x) / 1983.0, 1.0 - (393.0 - 53.46 * vRest.z) / 793.0);
    vec4 cS = texture2D(tSide, uvS), cT = texture2D(tTop, uvT);
    float wT = smoothstep(0.2, 0.45, abs(n.y)) * cT.a, wS = (1.0 - wT) * (0.15 + 0.85 * cS.a) + 0.001;
    base = (cS.rgb * wS + cT.rgb * wT) / (wS + wT);
  }
#endif
#ifdef REDBEE
  // 付属肢（10 以上）の白く透ける所はディザで抜く（赤い帯は残す）。殻は不透明
  if (vPart > 9.5) {
    float pale = 1.0 - clamp((base.r - base.g) * 2.2, 0.0, 1.0);
    if (pale * 0.55 > bayer4(gl_FragCoord.xy)) discard;
  }
#endif
  float sun = max(dot(n, normalize(uLightDir)), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  vec3 c = base * (0.42 + 0.35 * hemi + 0.55 * sun);
  // 水の色へ少し寄せる（本編の水中の霞の代わり）
  c = mix(c, vec3(0.16, 0.36, 0.42), 0.12);
  if (uPixel > 0.5) {
    float d = bayer4(gl_FragCoord.xy) - 0.5;
    c = floor(c * 7.0 + d + 0.5) / 7.0;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

function material(kind: Kind, b: Built, shared: Record<string, THREE.IUniform>) {
  const defines: Record<string, string> = {};
  if (kind === 'kit') defines.KIT = '';
  if (kind === 'redbee') defines.REDBEE = '';
  if (kind === 'kitShrimp') defines.KITSHRIMP = '';
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...(b.uniforms ?? {}), uGlass: { value: b.glass ? 1 : 0 } },
    defines,
    vertexShader: vertexShader(kind, b.glsl),
    fragmentShader: FRAG,
    side: kind === 'kit' || kind === 'kitShrimp' ? THREE.DoubleSide : THREE.FrontSide,
  });
}

// ---------------- 場面 ----------------
const canvas = $<HTMLCanvasElement>('#lab');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setClearColor(0x0f2a33);
const gl = renderer.getContext() as WebGL2RenderingContext;
const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const shared = {
  uTime: { value: 0 }, uAct: { value: 0.3 }, uWalk: { value: 0 }, uRate: { value: 6 },
  uPixel: { value: 0 }, uLightDir: { value: new THREE.Vector3(0.4, 1, 0.6) },
};

interface Live {
  panel: Panel;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  meshes: THREE.InstancedMesh[];
  built: Built | null;
  error?: string;
  gpuMs: number;
  cpuMs: number;
  calls: number;
  queries: WebGLQuery[];
}
let lives: Live[] = [];
let subject = SUBJECTS[0];
let instances = [1, 16, 64, 256].includes(Number(params.get('count'))) ? Number(params.get('count')) : 1;
let yaw = Number(params.get('yaw') ?? 0.55), pitch = Number(params.get('pitch') ?? 0.25), zoom = 1;
let motion = params.get('motion') ?? 'swim';
let pixel = params.has('pixel') ? Number(params.get('pixel')) || 4 : 0;

function placeInstances(l: Live) {
  const m4 = new THREE.Matrix4();
  const n = instances, side = Math.ceil(Math.sqrt(n));
  const gap = (l.built?.length ?? 0.4) * 1.25;
  for (const im of l.meshes) {
    im.count = n;
    const ph = im.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
    for (let i = 0; i < n; i++) {
      const gx = (i % side) - (side - 1) / 2, gz = Math.floor(i / side) - (side - 1) / 2;
      m4.makeTranslation(gx * gap * 0.9, 0, gz * gap * 0.55);
      im.setMatrixAt(i, m4);
      ph.setXY(i, i * 1.7, 0);
    }
    im.instanceMatrix.needsUpdate = true;
    ph.needsUpdate = true;
  }
}

async function buildPanel(p: Panel): Promise<Live> {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const live: Live = { panel: p, scene, cam, meshes: [], built: null, gpuMs: 0, cpuMs: 0, calls: 0, queries: [] };
  try {
    const b = await p.make();
    live.built = b;
    const geos = Array.isArray(b.geo) ? b.geo : [b.geo];
    for (const g of geos) {
      g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(400 * 2), 2));
      const im = new THREE.InstancedMesh(g, material(p.kind, b, shared), 400);
      im.frustumCulled = false;
      scene.add(im);
      live.meshes.push(im);
    }
    placeInstances(live);
  } catch (e) {
    live.error = String((e as Error).message ?? e);
  }
  return live;
}

async function loadSubject(s: Subject) {
  subject = s;
  for (const l of lives) for (const m of l.meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  lives = [];
  $('#title').textContent = s.name;
  $('#panels').innerHTML = s.panels.map((p, i) => `<div class="tag" data-i="${i}"><b>${p.label}</b> ${p.note}<span class="err"></span></div>`).join('');
  $('#stats').innerHTML = '<tr><td colspan="7">読み込み中…</td></tr>';
  const ref = $<HTMLImageElement>('#refimg');
  ref.removeAttribute('src');
  if (!s.real.src.startsWith('atlas:')) ref.src = s.real.src;
  $('#refcap').innerHTML = `${s.real.caption}${s.real.link ? `　<a href="${s.real.link[1]}" target="_blank" rel="noopener">${s.real.link[0]} ↗</a>` : ''}`;
  const g = $<HTMLAnchorElement>('#gamelink');
  g.hidden = !s.game;
  if (s.game) g.href = `./${s.game}`;
  lives = await Promise.all(s.panels.map(buildPanel));
  // 資料が「atlas:」なら、新の形のテクスチャ（写真から作った皮とひれ）をそのまま見せる
  const tex = s.real.src.startsWith('atlas:') ? lives.map((l) => l.built?.textures?.[0]).find(Boolean) : null;
  if (tex) {
    const img = tex.image as CanvasImageSource & { width: number; height: number };
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d')!;
    x.fillStyle = '#556'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0);
    ref.src = c.toDataURL('image/jpeg', 0.85);
  }
  lives.forEach((l, i) => {
    const tag = document.querySelector(`.tag[data-i="${i}"] .err`) as HTMLElement;
    tag.textContent = l.error ? `（読めません：${l.error}）` : '';
  });
  writeStats();
  layout();
}

function writeStats() {
  const rows = lives.map((l) => {
    const s = l.built?.stats;
    if (!s) return `<tr><th>${l.panel.label}</th><td colspan="6">—</td></tr>`;
    return `<tr><th>${l.panel.label}</th><td>${s.tris.toLocaleString()}</td><td>${s.verts.toLocaleString()}</td><td>${s.tex}</td><td>${s.gpu ? fmtKB(s.gpu) : '0'}</td><td>${l.calls * 1}</td><td>${l.gpuMs ? l.gpuMs.toFixed(2) : timerExt ? '計測中' : '—'}</td></tr>`;
  });
  $('#stats').innerHTML = rows.join('') + `<tr><td colspan="7" class="small">${lives.map((l) => l.built ? `${l.panel.label}：${l.built.stats.file}` : '').filter(Boolean).join('　／　')}</td></tr>`;
}

// ---------------- 配置と描画 ----------------
let rects: { x: number; y: number; w: number; h: number }[] = [];
function layout() {
  const wrap = $('#stage');
  const W = wrap.clientWidth;
  const n = Math.max(1, lives.length);
  const cols = W < 640 ? 1 : n;
  const rows = Math.ceil(n / cols);
  const cw = W / cols, ch = Math.min(cols === 1 ? 230 : 340, cw * 0.8);
  // （幅は CSS の 100% のまま：縦のスクロールバーが後から出ても横へはみ出さない）
  canvas.style.height = `${ch * rows}px`;
  const pr = pixel ? 1 / pixel : Math.min(2, devicePixelRatio);
  renderer.setPixelRatio(pr);
  renderer.setSize(W, ch * rows, false);
  canvas.classList.toggle('pixel', !!pixel);
  rects = lives.map((_, i) => ({ x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch }));
  document.querySelectorAll<HTMLElement>('.tag').forEach((t, i) => {
    const r = rects[i];
    if (!r) return;
    t.style.left = `${r.x + 6}px`;
    t.style.top = `${r.y + 6}px`;
    t.style.maxWidth = `${r.w - 12}px`;
  });
}
// 枠の幅が変わったら（回転・スクロールバーの出入りも）並べ直す
let lastW = 0;
new ResizeObserver(() => { const w = $('#stage').clientWidth; if (w !== lastW) { lastW = w; layout(); } }).observe($('#stage'));

let last = performance.now(), frames = 0, acc = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  shared.uTime.value += dt;
  shared.uAct.value = motion === 'dart' ? 1 : motion === 'swim' ? 0.35 : 0;
  shared.uWalk.value = motion === 'walk' ? 1 : 0;
  shared.uRate.value = motion === 'still' ? 1.2 : motion === 'dart' ? 13 : 6;
  const H = renderer.domElement.height / renderer.getPixelRatio();
  renderer.setScissorTest(true);
  for (let i = 0; i < lives.length; i++) {
    const l = lives[i], r = rects[i];
    if (!r) continue;
    const y = H - r.y - r.h;
    renderer.setViewport(r.x, y, r.w, r.h);
    renderer.setScissor(r.x, y, r.w, r.h);
    l.cam.aspect = r.w / r.h;
    const len = l.built?.length ?? 0.4;
    const span = len * (instances > 1 ? Math.ceil(Math.sqrt(instances)) * 1.1 : 1);
    const dist = span * 2.9 / zoom;
    l.cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist + len * 0.1, Math.cos(yaw) * Math.cos(pitch) * dist);
    l.cam.lookAt(0, len * 0.12, 0);
    l.cam.updateProjectionMatrix();
    const q = timerExt && !l.queries.length ? gl.createQuery() : null;
    if (q) gl.beginQuery(timerExt!.TIME_ELAPSED_EXT, q);
    const t0 = performance.now();
    renderer.info.reset();
    renderer.autoClear = true;
    renderer.render(l.scene, l.cam);
    l.calls = renderer.info.render.calls;
    l.cpuMs = performance.now() - t0;
    if (q) { gl.endQuery(timerExt!.TIME_ELAPSED_EXT); l.queries.push(q); }
    const pq = l.queries[0];
    if (pq && gl.getQueryParameter(pq, gl.QUERY_RESULT_AVAILABLE)) {
      const ns = gl.getQueryParameter(pq, gl.QUERY_RESULT) as number;
      l.gpuMs = l.gpuMs ? l.gpuMs * 0.9 + ns / 1e6 * 0.1 : ns / 1e6;
      gl.deleteQuery(pq);
      l.queries.shift();
    }
  }
  renderer.setScissorTest(false);
  frames++;
  acc += dt;
  if (acc > 1) {
    $('#fps').textContent = `${Math.round(frames / acc)} fps（全体）`;
    frames = 0; acc = 0;
    writeStats();
  }
  requestAnimationFrame(frame);
}

// ---------------- 操作 ----------------
const sel = $<HTMLSelectElement>('#subject');
sel.innerHTML = SUBJECTS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
sel.onchange = () => loadSubject(SUBJECTS.find((s) => s.id === sel.value)!);
const bind = (id: string, f: (v: string) => void) => { const e = $<HTMLSelectElement>(id); e.onchange = () => f(e.value); return e; };
bind('#motion', (v) => (motion = v)).value = motion;
bind('#pixel', (v) => { pixel = Number(v); layout(); }).value = String(pixel);
bind('#count', (v) => { instances = Number(v); lives.forEach(placeInstances); }).value = String(instances);
bind('#tex', (v) => { texMax = Number(v); loadSubject(subject); }).value = String(texMax);
bind('#thick', (v) => { thick = Number(v); loadSubject(subject); }).value = String(thick);
for (const [id, y, p] of [['#side', Math.PI / 2, 0.02], ['#angle', 0.55, 0.25], ['#top', 0.01, 1.35]] as const) $(id).onclick = () => { yaw = y; pitch = p; };
$('#zoomin').onclick = () => (zoom = Math.min(4, zoom * 1.3));
$('#zoomout').onclick = () => (zoom = Math.max(0.4, zoom / 1.3));
let drag: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  yaw -= (e.clientX - drag.x) * 0.01;
  pitch = Math.max(-1.2, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.01));
  drag = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => (drag = null));

const first = SUBJECTS.find((s) => s.id === params.get('id')) ?? SUBJECTS[0];
sel.value = first.id;
loadSubject(first).then(() => requestAnimationFrame(frame));
// （検証用）
(window as unknown as { __lab: unknown }).__lab = { lives: () => lives, renderer };
