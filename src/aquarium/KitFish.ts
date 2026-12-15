// 配布の Fish Kit（なちゃっと水族館・CC0 1.0）の魚を、配布元と同じ形の準備・同じ頂点シェーダー・同じ 1 匹ごとの動きで本編へ描く。
//
// 2026-12-13 の作り直し：以前は glb だけを読み、体のうねりと胸びれを短い式に書き直していた。そのために
//   ・ひれの付け根を体へ届かせる準備（テクスチャの付け根の塗り足し fillFinBases・尾びれを体へ差し込む reachTailIntoBody・
//     ひれの縁 fixFinEdges・付け根からの重み addFlutterWeights／finH など）が無く、ひれと体の間に隙間が見えた
//   ・背びれ・しりびれ・尾びれ（_FIN.y は付け根も 1）を板ごと横へずらしていたので、ひれが体から離れた
//   ・胸びれの拍を「位相 ×（1.6 − 逃げる強さ）」で決めていたので、強さが変わるたびに拍が飛んでピクピクした
// 今は配布の fish-kit.js（src/vendor/creature-kit。末尾に入口だけ追加）をそのまま使う：
//   形 = loadFish が準備した形（KIT_ASSETS）、頂点シェーダー = SWIM_HEAD／SWIM_BODY（文字列のまま）、
//   動き = 1 匹ごとの FishActor（drive に本編の速さと曲がる速さを渡す）が swimMaterial の uniforms へ書く値。
// 本編はインスタンス描画なので、1 匹ごとに変わる値（uSwim・uFin・uFlut・胸びれの uPectNew* など）を浮動小数のテクスチャの
// 1 行に詰めて、頂点シェーダーが texelFetch で読む（キット自身の FISH_INSTANCED は胸びれ・口・えらを止める軽い版なので使わない）。
// 色と光は本編の meshFragment（写真のテクスチャ・ひれはキットの柔らかいひれと同じ透明度をディザで）。
// 手法と比較は docs/aquarium/creature-model-method/report.md と making/README.md。
import * as THREE from 'three';
import type { FishActor, KitFishAssetRaw, KitFishSpecies } from '../vendor/creature-kit/fish-kit';

type Kit = typeof import('../vendor/creature-kit/fish-kit');
let kitP: Promise<Kit> | null = null;
/** 配布の fish-kit.js（約 62 万字。使う時だけ読む） */
export const fishKit = (): Promise<Kit> => (kitP ??= import('../vendor/creature-kit/fish-kit'));

/** キットの一覧に無い魚（制作キットの fishgen で作った glb）：ファイル名と種の値（泳ぎの値は近い種から） */
export const EXTRA_FISH: Record<string, { file: string; species: KitFishSpecies }> = {
  // タカハヤ（通常 10 cm 前後）。泳ぎの値はキットのカワムツ（同じコイ科の渓流魚）と同じ
  // イシガキカエルウオ（全長 5〜6 cm）。泳ぎの値はキットのヨシノボリ（同じく底に止まって短く跳ぶ小魚）と同じ
  ishigakikaeruuo: { file: 'ishigakikaeruuo', species: { name: 'イシガキカエルウオ', id: 'ishigakikaeruuo', en: 'Palespotted combtooth blenny', lengthCm: [4, 6], bodyHeight: .2, cruise: .3, burst: 2, glide: .2, hoverPitch: 0, finFlutter: .008, finFlag: .035, finMove: 1 } },
  takahaya: { file: 'takahaya', species: { name: 'タカハヤ', id: 'takahaya', en: 'Amur minnow', lengthCm: [6, 12], bodyHeight: .22, cruise: .45, burst: 2.2, glide: .25, hoverPitch: 0, finFlutter: .008, finFlag: .035, finMove: 1 } },
};

/** 1 匹ごとに変わる値（キットの uniforms の名前）。vec4 は 1 画素ずつ、残りは詰めて 4 画素 */
const PER4 = ['uSwim', 'uFin', 'uFlut', 'uFinMove', 'uFinMove2', 'uFinGain', 'uNeck', 'uPect2', 'uPectNew', 'uPectNew2', 'uPectNew3', 'uPectNew4', 'uPectNew5', 'uPectNew6', 'uEyeAim'] as const;
const PERS = ['uHead', 'uPower', 'uGill', 'uMouth', 'uBreathe', 'uLookAt', 'uTime', 'uFloor'];
/** テクスチャの 1 行の画素数（PER4 + 詰めた値 3 + 体の傾きの四元数 1） */
export const KIT_ROW = PER4.length + 4;

/** キットの名前を本編の名前と重ならないようにする（u○○ → ku○○、varying v○○ → kv○○） */
const kitName = (s: string) => s.replace(/\bu([A-Z][A-Za-z0-9]*)\b/g, 'ku$1').replace(/\bv(Model|Nz|BlindView|Part|Rim|EyeBack)\b/g, 'kv$1');

/** SWIM_HEAD の uniform のうち 1 匹ごとの値を、ふつうの変数に変える（kitLoad が行から入れる） */
function perFishHead(head: string): string {
  const per = new Set([...PER4, ...PERS]);
  return head.replace(/uniform\s+(float|vec2|vec3|vec4)\s+([^;]+);/g, (_all, type: string, names: string) => {
    const list = names.split(',').map((s) => s.trim());
    const keep = list.filter((n) => !per.has(n)), mine = list.filter((n) => per.has(n));
    return (keep.length ? `uniform ${type} ${keep.join(', ')};` : '') + (mine.length ? ` ${type} ${mine.join(', ')};` : '');
  });
}

/**
 * 頂点シェーダーの部品（本編の creatureVertex と比較ページで使う）。kitSwim(row, p, n)：row = テクスチャの行（個体の番号）。
 * キットの座標（口先 +X・体側 Z・m）で SWIM_BODY を動かしてから、本編の軸（頭 +z・体側 x・模型の長さ）へ直す。
 */
export function kitFishGlsl(kit: Kit): string {
  const head = kitName(perFishHead(kit.SWIM_HEAD));
  const body = kitName(kit.SWIM_BODY);
  const t = (k: number) => `texelFetch(kuInst, ivec2(${k}, r), 0)`;
  return /* glsl */ `
${head}
uniform sampler2D kuInst;
uniform vec4 kuXf;
varying vec2 vKitUv;
varying float kvSf;
varying float kvTail;
// 体の後ろを描かない境（本編の軸の z。負なら描かない）：砂の巣穴から体の前だけを出す魚（チンアナゴ）。既定は 1 = すべて描く
varying float kvClip;
vec4 kitQ;
void kitLoad(float row) {
  int r = int(row + 0.5);
${PER4.map((n, k) => `  ${kitName(n)} = ${t(k)};`).join('\n')}
  vec4 s0 = ${t(PER4.length)}, s1 = ${t(PER4.length + 1)}, s2 = ${t(PER4.length + 2)};
  kuHead = s0.x; kuPower = s0.y; kuGill = s0.z; kuMouth = s0.w;
  kuBreathe = s1.xy; kuLookAt = s1.z; kuTime = s1.w;
  kuFloor = s2.x;
  kitQ = ${t(PER4.length + 3)};
}
vec3 kitQRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void kitSwim(float row, out vec3 gameP, out vec3 gameN) {
  kitLoad(row);
${body}
  gameP = kitQRot(kitQ, vec3(-fishP.z, fishP.y, fishP.x) * kuXf.x + vec3(0.0, 0.0, kuXf.y));
  gameN = kitQRot(kitQ, vec3(-objectNormal.z, objectNormal.y, objectNormal.x));
  vKitUv = uv;
  kvClip = 1.0;
  kvSf = flutter.x;
  kvTail = abs(part - 1.0) < 0.5 && flutter.z < -0.5 ? 1.0 : 0.0;
}
`;
}

/** テクスチャを長辺 max 画素まで縮めた複製（本編の色の決まり：sRGB の値をそのまま。元のテクスチャは配布の描画用に残す） */
function gameTexture(t: THREE.Texture, max: number): THREE.Texture {
  const img = t.image as CanvasImageSource & { width: number; height: number };
  const s = max && Math.max(img.width, img.height) > max ? max / Math.max(img.width, img.height) : 1;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const out = new THREE.CanvasTexture(c);
  out.flipY = t.flipY;
  out.colorSpace = THREE.NoColorSpace;
  out.generateMipmaps = true;
  out.minFilter = THREE.LinearMipmapLinearFilter;
  out.magFilter = THREE.LinearFilter;
  return out;
}

export interface KitFishLoaded {
  id: string;
  kit: Kit;
  raw: KitFishAssetRaw;
  /** キットの基準の全長（cm。FishActor の大きさ。動きは体長あたりで決まる） */
  lengthCm: number;
  /** 読み込んだファイルの大きさ（glb・遠景・頭の写真） */
  bytes: number;
}

/** 配布の loadFish で読み、形を準備する（base = glb のあるフォルダ。キットの決まりどおり id.glb・id_lo.glb・頭の写真） */
export async function loadKitFishKit(id: string, base: string): Promise<KitFishLoaded> {
  const kit = await fishKit();
  const extra = EXTRA_FISH[id];
  if (extra && !kit.FISH.some((f) => f.id === id)) kit.registerFish(id, extra.file, extra.species);
  if (!kit.KIT_ASSETS.has(id)) await kit.loadFish(base, [id]);
  const raw = kit.KIT_ASSETS.get(id);
  if (!raw) throw new Error(`キットの魚 ${id} を読めない（${base}）`);
  const info = kit.FISH.find((f) => f.id === id);
  const file = info?.file ?? id;
  let bytes = 0;
  for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
    if (e.name.includes(`/${file}.glb`) || e.name.includes(`/${file}_lo.glb`) || e.name.includes(`/${file}_head.webp`) || e.name.includes(`/${file}_cover.webp`)) bytes += e.encodedBodySize || e.transferSize;
  }
  return { id, kit, raw, lengthCm: info?.typicalCm ?? 10, bytes };
}

/**
 * 1 匹ごとの動き：本編の個体ごとに FishActor を 1 つ持ち（描かない。値を作るだけ）、drive に体長あたりの速さと曲がる速さを渡して
 * update する。結果の uniforms をテクスチャの行へ写す。
 */
export class KitFishSchool {
  readonly tex: THREE.DataTexture;
  private readonly data: Float32Array;
  private readonly actors: FishActor[] = [];
  /** 本編の泳ぐ体（AquaSwim）が決めた推進の強さ（undefined = キットに任せる：比較ページの固定の動き） */
  private readonly thrusts: (number | undefined)[] = [];
  /** 体のくねりの大きさの倍率・足す拍（Hz）。本編の体の細長い魚（ドジョウ）が、キットの尾の振りより大きく体全体をくねらせる */
  private readonly waves: (readonly [number, number] | undefined)[] = [];
  private used = 0;

  constructor(private readonly f: KitFishLoaded, readonly capacity: number) {
    this.data = new Float32Array(KIT_ROW * capacity * 4);
    this.tex = new THREE.DataTexture(this.data, KIT_ROW, capacity, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
  }

  actor(i: number): FishActor {
    let a = this.actors[i];
    if (!a) {
      const A = this.f.kit.FishActor;
      const soft = A.softFins;
      A.softFins = false;
      a = this.f.kit.createFish(this.f.id, this.f.lengthCm);
      A.softFins = soft;
      a.drive = { speed: 0, turnRate: 0 };
      this.actors[i] = a;
    }
    return a;
  }

  /**
   * i 番の個体の今の動き：bl = 体長あたりの（水に対する）速さ（/s）、turn = 向きの変わる速さ（rad/s。+y 軸まわり）、
   * thrust = 推進の強さ（0..1。本編の泳ぐ体が決めた値。渡すと、キットの速さと尾の強さがこの値にそろう = 進み方と尾の打ち方が一致する）
   */
  drive(i: number, bl: number, turn: number, thrust?: number, wave?: readonly [gain: number, hz: number]) {
    const a = this.actor(i);
    // FishActor が拍数・ひれの計算で使う体長は最小 5 cm。旧比較は当時の換算を維持。
    a.drive!.speed = Math.max(0, bl) * (thrust === undefined ? a.length : Math.max(a.length, 0.05));
    a.drive!.turnRate = turn;
    this.thrusts[i] = thrust;
    this.waves[i] = wave;
    this.used = Math.max(this.used, i + 1);
  }

  /** 全個体を dt 進めて、値をテクスチャへ写す（count まで） */
  step(dt: number, count = this.used) {
    const d = this.data;
    for (let i = 0; i < Math.min(count, this.capacity); i++) {
      const a = this.actor(i);
      const th = this.thrusts[i];
      const glide = a.p.glide;
      if (th !== undefined) {
        // キットの drive は速さ・推進の強さをそれぞれ dt*1.5・dt*4 で寄せる。寄せた後がちょうど本編の値になるよう先に置く
        a.p.glide = 0;
        a.speed = a.drive!.speed;
        const g = Math.min(0.95, dt * 4);
        a.thrust = (th - g) / (1 - g);
      }
      const wv = this.waves[i];
      // 拍を足す（キットの update が自分の拍を足す前に、位相 phase を進める。FishActor の内部の値）
      if (wv && wv[1] > 0) (a as unknown as { phase: number }).phase += dt * Math.PI * 2 * wv[1];
      a.update(dt);
      a.p.glide = glide;
      const u = a.mesh.uniforms;
      let o = i * KIT_ROW * 4;
      const o0 = o;
      for (const n of PER4) {
        const v = u[n].value as THREE.Vector4;
        d[o] = v.x; d[o + 1] = v.y; d[o + 2] = v.z; d[o + 3] = v.w;
        o += 4;
      }
      const br = u.uBreathe.value as THREE.Vector2;
      d[o] = u.uHead.value; d[o + 1] = u.uPower.value; d[o + 2] = u.uGill.value; d[o + 3] = u.uMouth.value;
      d[o + 4] = br.x; d[o + 5] = br.y; d[o + 6] = u.uLookAt.value; d[o + 7] = u.uTime.value;
      d[o + 8] = u.uFloor.value; d[o + 9] = d[o + 10] = d[o + 11] = 0;
      // くねりの大きさ（uSwim.y = 振れの大きさ）
      if (wv) d[o0 + 1] *= wv[0];
      const q = a.body.quaternion;
      d[o + 12] = q.x; d[o + 13] = q.y; d[o + 14] = q.z; d[o + 15] = q.w;
    }
    this.tex.needsUpdate = true;
  }

  dispose() {
    for (const a of this.actors) a?.dispose();
    this.tex.dispose();
  }
}

export interface KitFishModel {
  /** キットが準備した形（キットの座標のまま。軸の直しはシェーダー） */
  geo: THREE.BufferGeometry;
  lo: THREE.BufferGeometry[];
  glsl: string;
  uniforms: Record<string, THREE.IUniform>;
  school: KitFishSchool;
  map: THREE.Texture;
  /** 模型の長さ（尾の先〜口先） */
  length: number;
  stats: { tris: number; verts: number; loTris: number; texW: number; texH: number; srcW: number; srcH: number; gpuBytes: number; fileBytes: number };
}

/** 形を共有したまま、本編の属性（iAnim）を足せる入れ物にする */
function shallow(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g.attributes)) o.setAttribute(k, v);
  o.setIndex(g.index);
  o.boundingSphere = g.boundingSphere;
  return o;
}

/**
 * 本編の描画へつなぐ：模型の長さ length（CREATURE_SCALE.fish.model）、体の中ほどを centerZ に。capacity は描く個体の上限。
 */
export function kitFishModel(f: KitFishLoaded, opt: { length: number; centerZ?: number; capacity: number; maxTex?: number }): KitFishModel {
  const { kit, raw } = f;
  const consts = kit.swimMaterial(raw).uniforms;
  const uniforms: Record<string, THREE.IUniform> = {};
  for (const [k, v] of Object.entries(consts)) uniforms[kitName(k)] = v;
  const pos = raw.hi.getAttribute('position') as THREE.BufferAttribute;
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pos.count; i++) { x0 = Math.min(x0, pos.getX(i)); x1 = Math.max(x1, pos.getX(i)); }
  const k = opt.length / raw.swim.length;
  const school = new KitFishSchool(f, opt.capacity);
  const map = gameTexture(raw.map, opt.maxTex ?? 512);
  const sf = kit.SOFT_FINS;
  uniforms.kuInst = { value: school.tex };
  uniforms.kuXf = { value: new THREE.Vector4(k, (opt.centerZ ?? -0.03) - (x0 + x1) / 2 * k, 0, 0) };
  uniforms.uKitMap = { value: map };
  uniforms.uKitSoft = { value: new THREE.Vector4(sf.k.value, sf.kPect.value, sf.root.value, sf.rootTail.value) };
  const img = raw.map.image as { width: number; height: number };
  const tw = (map.image as HTMLCanvasElement).width, th = (map.image as HTMLCanvasElement).height;
  const tris = (g: THREE.BufferGeometry | null) => (g ? (g.index ? g.index.count : g.getAttribute('position').count) / 3 : 0);
  return {
    geo: shallow(raw.hi), lo: raw.lo ? [shallow(raw.lo)] : [], glsl: kitFishGlsl(kit), uniforms, school, map, length: opt.length,
    stats: { tris: tris(raw.hi), verts: pos.count, loTris: tris(raw.lo), texW: tw, texH: th, srcW: img.width, srcH: img.height, gpuBytes: Math.round(tw * th * 4 * 4 / 3), fileBytes: f.bytes },
  };
}

/** 画素シェーダーの部品（本編の meshFragment の KIT_FISH）：写真の皮、ひれはキットの柔らかいひれの透明度（付け根ほど濃い）をディザで */
export const KIT_FISH_FRAG_HEAD = /* glsl */ `
uniform sampler2D uKitMap;
uniform vec4 uKitSoft;
varying vec2 vKitUv;
varying float kvPart;
varying float kvSf;
varying float kvTail;
varying float kvClip;
/** 透明度（ひれは SOFT_FINS の式。体・目は 0.5 で切り抜く）。0 なら描かない。kvClip < 0（砂の中）も描かない */
float kitFishAlpha(float a, float dither) {
  if (kvClip < 0.0) return 0.0;
  if (kvPart > 0.5 && kvPart < 5.5) {
    float k = abs(kvPart - 4.0) < 0.5 ? uKitSoft.y : uKitSoft.x;
    float sa = mix(1.0, k, smoothstep(0.0, mix(uKitSoft.z, uKitSoft.w, kvTail), kvSf)) * clamp(a, 0.0, 1.0);
    return sa > dither ? 1.0 : 0.0;
  }
  return a < 0.5 ? 0.0 : 1.0;
}
`;
