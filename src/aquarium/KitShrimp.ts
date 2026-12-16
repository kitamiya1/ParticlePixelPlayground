// 配布の Squid & Shrimp Kit（なちゃっと水族館・CC0 1.0）のレッドビーシュリンプを、配布のモデルと動きのまま本編へ置く。
//
// 2026-12-13 の作り直し：以前は実測の輪郭からロフトの殻と、ベジェ曲線の管の脚・触角を作り（RedBeeModel.ts）、頂点シェーダーの
// 短い式で揺らしていた。脚に節も関節も無く、接地もしないので「関節がないように見える・気持ち悪い」と評価され、不採用にした。
// 今は配布の shrimp-kit.js（src/vendor/creature-kit。改変なし）の Shrimp を個体ごとに作る：
//   骨つきの glb（redbee.glb。脚は 5 対 × 節、触角・小触角はしなる骨の鎖、腹肢・尾扇・顎脚にも骨）を、キットの逆運動学
//   （足先を地面に置く・歩様・踏み替え）、触角の弾み、腹肢の打ち、体の揺れのばねでそのまま動かす。
// 本編の AquaLife が決める位置・向き・状態（休む・歩く・跳ねて逃げる）を、キットの「行動」（graze・walk・flip）と
// 位置・向きへ毎フレーム渡す（キット自身の歩き回りの計画 plan は使わない）。地面の高さは本編の底（AquaLife.floorBelow）から。
// 色と光は本編の meshFragment：殻はキットと同じ写真の投影（横と上）、脚などの付属肢はキットの頂点色と透明度（ディザ）。
// 遠い個体はキットの遠景の形（bodyFar・appFar）。視野外・遠近は本編の共通の仕組み（AquaScale の ScaleView・pickLevel）で決める。
//
// 2026-12-13 の改善版（improved。主水槽の標準として正式採用。従来版は ?redbee=prev）：docs/aquarium/redbee/report.md
// - 行動はレッドビーの習性（AquaRedBee）。HerdShrimp.rb の行動・浮き・触角の向け・流れを、体の上乗せ（RedBeeBody）でキットへ渡す
// - 底：体のまわり 3×3 点の高さの格子（岩・流木の丸みに脚が沿う）。動いたら測り直す（毎フレーム 5 点測っていたのより少ない）
// - 多数飼う時の負荷：骨（キットの Object3D 347 個）を場面の木から外し、姿勢を作った回だけ行列と骨の値を計算する。
//   姿勢は画面の大きさで間引く（近景は毎回・遠景は 2 回に 1 回・小さい・視野外は 4 回に 1 回：AquaScale の SimClock）。
//   作らない回は、最後の姿勢の皮を今の位置・向きへ動かして描く（皮の束ね方を detached にして、骨の値はそのまま）。
import * as THREE from 'three';
import { meanEdge, pickLevel, SCALE, SimClock, type ScaleView } from './AquaScale';
import type { RedBeeMind } from './AquaRedBee';
import { newBodyMemo, postPose, preDrive, type BodyMemo, type KitBody } from './RedBeeBody';
import type { KitShrimpBody, ShrimpActor } from '../vendor/creature-kit/shrimp-kit';

type Kit = typeof import('../vendor/creature-kit/shrimp-kit');
let kitP: Promise<Kit> | null = null;
/** 配布の shrimp-kit.js（使う時だけ読む） */
export const shrimpKit = (): Promise<Kit> => (kitP ??= import('../vendor/creature-kit/shrimp-kit'));

/** キットの殻の写真の投影（shrimp-kit.js の PHOTO：画素 = (ax − k·x, by − k·y)、x・y・z は静止姿勢の mm） */
const PHOTO = { side: { ax: 712, by: 785, k: 55, W: 1942, H: 809 }, top: { ax: 765.2, by: 393, k: 53.46, W: 1983, H: 793 } };
/**
 * テナガエビの殻の写真の投影（shrimp-kit.js の 2 つ目の PHOTO と shellMaterial）：横は額角からの距離 dd = 22.7 − x を 3 点の折れ線で画素へ、
 * 上は ax + k·dd。斜めの写真 body_oblique.webp（1536×1024）と上の写真 body_top.webp（1774×887）
 */
const PHOTO_T = { side: { d: [10.5, 34.9, 69.2], px: [700, 985, 1510], by: 609, k: 15.3, W: 1536, H: 1024 }, top: { ax: 690, by: 425, k: 14.36, W: 1774, H: 887 } };

/** 骨つきの形を本編の光で描く頂点シェーダー（three の骨の部品 + meshFragment が読む varying） */
export const KIT_SHRIMP_VERT = /* glsl */ `
#include <skinning_pars_vertex>
attribute vec3 aRest;
attribute vec3 aRestN;
uniform vec4 uKitColor;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
varying vec3 vRest;
varying vec3 vRestN;
varying float vKitA;
varying vec2 vKitUv;
void main() {
  vec3 objectNormal = dot(normal, normal) > 0.0 ? normal : vec3(0.0, 1.0, 0.0);
#include <skinbase_vertex>
#include <skinnormal_vertex>
  vec3 transformed = position;
#include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * objectNormal);
  // キットの頂点色は線形（three の色）なので、本編の色（sRGB の値）へ戻す
#if defined(USE_COLOR_ALPHA)
  vColor = pow(max(color.rgb, 0.0), vec3(1.0 / 2.2));
  vKitA = color.a * uKitColor.a;
#elif defined(USE_COLOR)
  vColor = pow(max(color, 0.0), vec3(1.0 / 2.2));
  vKitA = uKitColor.a;
#else
  vColor = uKitColor.rgb;
  vKitA = uKitColor.a;
#endif
  vRest = aRest;
  vRestN = aRestN;
  vKitUv = uv;
  vMisc = vec2(1.0, 0.25);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/** meshFragment の宣言（KIT_SHRIMP） */
export const KIT_SHRIMP_FRAG_HEAD = /* glsl */ `
uniform sampler2D tKitSide;
uniform sampler2D tKitTop;
uniform sampler2D uKitMap;
uniform vec4 uKitSide;
uniform vec4 uKitTop;
uniform vec4 uKitWH;
uniform vec4 uKitSideA;
varying vec3 vRest;
varying vec3 vRestN;
varying float vKitA;
varying vec2 vKitUv;
#ifdef KIT_CLIP
varying vec2 vKitClip;
#endif
#ifdef KIT_MASK
uniform float uKitCut;
#endif
`;

/** meshFragment の本体（KIT_SHRIMP）：殻の写真の投影（キットの shellMaterial と同じ式）、透明度はディザ。base・n を書き換える */
export const KIT_SHRIMP_FRAG = /* glsl */ `
  {
    float ka = vKitA;
#ifdef KIT_TEX
    // 配布の glb のテクスチャの色そのまま（アカハライモリの可動版：NewtRig）
    base = texture2D(uKitMap, vKitUv).rgb;
#endif
#ifdef KIT_CLIP
    // ちぎった水草（KitPlants）：切った高さの片側だけ
    if (min(vKitClip.x,vKitClip.y) < 0.0) discard;
#endif
#ifdef KIT_TEX_VC
    // 配布の水草（KitPlants）：テクスチャ × 頂点色（くぼみの陰）。葉の切り抜きは配布の alphaCutoff
    vec4 kitT = texture2D(uKitMap, vKitUv);
    base = kitT.rgb * vColor;
#ifdef KIT_MASK
    if (kitT.a < uKitCut) discard;
#endif
#endif
#ifdef KIT_SHELL
    vec3 rn = normalize(vRestN);
    vec2 uvS = vec2((uKitSide.x - uKitSide.z * vRest.x) / uKitWH.x, 1.0 - (uKitSide.y - uKitSide.z * vRest.y) / uKitWH.y);
    vec2 uvT = vec2((uKitTop.x - uKitTop.z * vRest.x) / uKitWH.z, 1.0 - (uKitTop.y - uKitTop.z * vRest.z) / uKitWH.w);
    vec4 cS = texture2D(tKitSide, uvS), cT = texture2D(tKitTop, uvT);
    float wT = smoothstep(0.2, 0.45, rn.y) * cT.a;
    float wS = (1.0 - wT) * (0.15 + 0.85 * cS.a) + 0.001;
    base = (cS.rgb * wS + cT.rgb * wT) / (wS + wT);
    float fr = 1.0 - abs(dot(n, normalize(cameraPosition - vWorld)));
    float wt = 1.0 - clamp((base.r - base.g) * 2.0, 0.0, 1.0);
    base = mix(base, base * vec3(0.55, 0.62, 0.72), pow(fr, 2.2) * (0.25 + 0.25 * wt));
#endif
#ifdef KIT_SHELL_T
    // テナガエビの殻（キットの tenaga-shell と同じ式。uKitSide = (d1, px1, by, k)・uKitSideA = (d0, px0, 傾き 1, 傾き 2)）
    vec3 rn = normalize(vRestN);
    float dd = 22.7 - vRest.x;
    float pxS = dd < uKitSide.x ? uKitSide.y + (dd - uKitSide.x) * uKitSideA.z : uKitSide.y + (dd - uKitSide.x) * uKitSideA.w;
    vec2 uvS = vec2(pxS / uKitWH.x, 1.0 - (uKitSide.z - uKitSide.w * vRest.y) / uKitWH.y);
    vec2 uvT = vec2((uKitTop.x + uKitTop.z * dd) / uKitWH.z, 1.0 - (uKitTop.y - uKitTop.z * vRest.z) / uKitWH.w);
    vec4 cS = texture2D(tKitSide, uvS), cT = texture2D(tKitTop, uvT);
    float wT = smoothstep(0.2, 0.45, rn.y) * cT.a;
    float wS = (1.0 - wT) * (0.15 + 0.85 * cS.a) + 0.001;
    base = (cS.rgb * wS + cT.rgb * wT) / (wS + wT);
    float fr = 1.0 - abs(dot(n, normalize(cameraPosition - vWorld)));
    base = mix(base, base * vec3(0.62, 0.7, 0.7), pow(fr, 2.2) * 0.35);
#endif
#ifdef KIT_FEATHER
    ka *= texture2D(uKitMap, vKitUv).a;
#endif
    if (ka < 0.995 && ka <= bayer4(gl_FragCoord.xy) * 0.96 + 0.02) discard;
    if (!gl_FrontFacing) n = -n;
  }
`;

/** 本編の材質を作る関数（AquariumRenderer が meshFragment と光の uniforms で作る） */
export type KitMaterialMaker = (o: { defines: Record<string, string>; uniforms: Record<string, THREE.IUniform>; vertexColors?: boolean; side?: THREE.Side; vertex?: string }) => THREE.Material;

/** 1 匹ぶんの本編の状態（AquaLife の Shrimp から） */
export interface HerdShrimp {
  x: number; y: number; z: number;
  heading: number;
  state: 'idle' | 'walk' | 'dart';
  airborne: boolean;
  /** 0 なら描かない（食べ終えた・出していない）。食べられている間は小さく */
  scale: number;
  /** 改善版：レッドビーの行動（AquaRedBee。無ければ state から） */
  rb?: RedBeeMind;
  /**
   * 鋏に挟まれている：つかみ点（体の中心）の世界の高さ。胴をこの高さへ直に置く（底へ下ろさない：以前は底の高さに描き、持ち上げた
   * 鋏から離れて見えた）。尾の一打ちを間をおいて繰り返し、身をよじる（2026-12-14 実機レビュー）
   */
  held?: number;
  /** 陸（水の外）で跳ねている：横倒しの傾き（rad）と跳ねる強さ 0..1（弱るほど一打ちの間が空く） */
  land?: { roll: number; vigor: number };
  /** テナガエビ：威嚇の強さ 0..1（配布の threat：胴を起こし、長い腕を持ち上げて広げ、鋏を開く） */
  threat?: number;
  /** テナガエビ：長い腕の先の行き先（世界の座標。突く・突き合わせる）と鋏を閉じる強さ 0..1 */
  reach?: readonly [number, number, number];
  pinch?: number;
}

interface Drive {
  speed: number; turn: number; px: number; pz: number; ph: number; seen: boolean; base: number; level: number;
  /** 改善版：皮の入れ物（場面の木に入れるのはこちら。骨の木は外す）・骨の値を作り直す回か */
  skin?: THREE.Group; dirty?: boolean;
  /** 改善版：姿勢を作った時の位置・向き（キットの座標）・間引きの時計と段（0 近景・1 遠景・2 小さい／視野外） */
  ux?: number; uz?: number; uy?: number; uh?: number; clock?: SimClock; tier?: 0 | 1 | 2;
  /** 改善版：底の高さの格子（本編の座標。中心・間隔・9 点） */
  gx?: number; gz?: number; gh?: number; grid?: Float32Array;
  memo?: BodyMemo;
  /** 改善版：今の位置（本編の座標。視野の判定用） */
  nx?: number; nz?: number;
  /** 挟まれている・陸で跳ねている間の、次の尾の一打ちまで（キットの actTime と比べる） */
  kickGap?: number;
}

const ACT: Record<HerdShrimp['state'], string> = { idle: 'graze', walk: 'walk', dart: 'flip' };

/**
 * 本編のエビの群れ（キットの Shrimp を個体ごとに 1 匹）。group の中はキットの座標（m・+y が上）で、group の倍率で本編の大きさにする。
 */
export class KitShrimpHerd {
  readonly group = new THREE.Group();
  private readonly actors: ShrimpActor[] = [];
  private readonly drives: Drive[] = [];
  private pending = 0;
  private mats: Record<string, THREE.Material> | null = null;
  private feather: THREE.Texture | null = null;
  /** 近景・遠景の形の細かさ（本編の座標の辺の長さ。pickLevel 用） */
  private detail: number[] = [];
  private readonly sideTex: THREE.Texture | null = null;
  private readonly topTex: THREE.Texture | null = null;
  /** 地面の高さ（本編の座標）：x, z, 探し始める高さ */
  floor: (x: number, z: number, yFrom: number) => number = () => 0;

  /** 改善版の刻み（間引きの通し番号） */
  private frame = 0;
  /** 改善版の統計：この刻みで姿勢を作った数・作らずに皮を動かした数 */
  readonly stats = { posed: 0, moved: 0 };

  /** worldPerM = キットの 1 m が本編の何単位か（模型の長さ ÷ キットのエビの全長）。improved = 改善版（習性・上乗せ・間引き） */
  /** species = 配布のエビ（redbee・tenaga）。本編の色の決め方（setMaterials）はレッドビーの殻の写真の投影だけ。テナガエビは配布の材質のまま */
  constructor(private readonly kit: Kit, private readonly base: string, readonly worldPerM: number, readonly improved = false, readonly species: KitShrimpId = 'redbee') {
    this.group.scale.setScalar(worldPerM);
    this.group.name = `kit-shrimp-herd-${species}`;
    const tl = new THREE.TextureLoader();
    const load = (f: string) => {
      const t = tl.load(`${base}${f}`);
      t.colorSpace = THREE.NoColorSpace;
      return t;
    };
    this.sideTex = load(species === 'redbee' ? 'shrimp/body_side.webp' : 'tenaga/body_oblique.webp');
    this.topTex = load(species === 'redbee' ? 'shrimp/body_top.webp' : 'tenaga/body_top.webp');
  }

  /** 本編の材質で描く（作ってある個体と、これから作る個体の両方） */
  setMaterials(make: KitMaterialMaker) {
    if (!this.sideTex || !this.topTex) throw new Error(`殻の写真が無い（${this.species}）`);
    const col = (r: number, g: number, b: number, a: number) => ({ uKitColor: { value: new THREE.Vector4(r, g, b, a) } });
    const app = make({ defines: {}, uniforms: col(1, 1, 1, 1), vertexColors: true });
    if (this.species === 'tenaga') {
      // テナガエビ：殻は斜め・上の写真の投影（KIT_SHELL_T）、脚・腕は配布が塗った頂点色、目は黒褐色、毛はキットの色（#d8c5aa・#b8a878）
      const S = PHOTO_T.side, T = PHOTO_T.top;
      const shell = { tKitSide: { value: this.sideTex }, tKitTop: { value: this.topTex },
        uKitSide: { value: new THREE.Vector4(S.d[1], S.px[1], S.by, S.k) },
        uKitSideA: { value: new THREE.Vector4(S.d[0], S.px[0], (S.px[1] - S.px[0]) / (S.d[1] - S.d[0]), (S.px[2] - S.px[1]) / (S.d[2] - S.d[1])) },
        uKitTop: { value: new THREE.Vector4(T.ax, T.by, T.k, 0) }, uKitWH: { value: new THREE.Vector4(S.W, S.H, T.W, T.H) } };
      this.mats = {
        shell: make({ defines: { KIT_SHELL_T: '' }, uniforms: { ...shell, ...col(1, 1, 1, 1) }, side: THREE.DoubleSide }),
        app,
        plate: make({ defines: {}, uniforms: col(1, 1, 1, 1), vertexColors: true, side: THREE.DoubleSide }),
        eye: make({ defines: {}, uniforms: col(0.16, 0.1, 0.06, 1) }),
        feather: make({ defines: { KIT_FEATHER: '' }, uniforms: { ...col(0.847, 0.773, 0.667, 0.5), uKitMap: { value: null } }, side: THREE.DoubleSide }),
        setae: make({ defines: {}, uniforms: col(0.722, 0.659, 0.471, 0.35) }),
        setaeFine: make({ defines: {}, uniforms: col(0.722, 0.659, 0.471, 0.25) }),
      };
      for (const a of this.actors) this.dress(a);
      return;
    }
    const S = PHOTO.side, T = PHOTO.top;
    const shell = { tKitSide: { value: this.sideTex }, tKitTop: { value: this.topTex }, uKitSide: { value: new THREE.Vector4(S.ax, S.by, S.k, 0) }, uKitTop: { value: new THREE.Vector4(T.ax, T.by, T.k, 0) }, uKitWH: { value: new THREE.Vector4(S.W, S.H, T.W, T.H) } };
    this.mats = {
      shell: make({ defines: { KIT_SHELL: '' }, uniforms: { ...shell, ...col(1, 1, 1, 1) }, side: THREE.DoubleSide }),
      app,
      plate: make({ defines: {}, uniforms: col(1, 1, 1, 1), vertexColors: true, side: THREE.DoubleSide }),
      // キットの目の色（線形 .035, .022, .016）を sRGB の値に
      eye: make({ defines: {}, uniforms: col(0.2, 0.16, 0.13, 1) }),
      // 羽毛状の毛（色 #f4f0ea・不透明度 .55、形はキットの羽毛のテクスチャの透明度）
      feather: make({ defines: { KIT_FEATHER: '' }, uniforms: { ...col(0.957, 0.941, 0.918, 0.55), uKitMap: { value: null } }, side: THREE.DoubleSide }),
      // 細い毛の線（#f0eae8・不透明度 .2、細い方は .14）
      setae: make({ defines: {}, uniforms: col(0.941, 0.918, 0.91, 0.2) }),
      setaeFine: make({ defines: {}, uniforms: col(0.941, 0.918, 0.91, 0.14) }),
    };
    for (const a of this.actors) this.dress(a);
  }

  private dress(a: ShrimpActor) {
    const m = this.mats;
    if (!m) return;
    const b = a.body;
    const fm = b.featherMeshes[0]?.material as THREE.MeshStandardMaterial | undefined;
    if (fm?.map && !this.feather) {
      this.feather = fm.map;
      (m.feather as THREE.ShaderMaterial).uniforms.uKitMap.value = this.feather;
    }
    for (const x of b.bodyMeshes) x.material = m.shell;
    for (const x of b.appMeshes) x.material = x.userData.part === 'plate' ? m.plate : m.app;
    for (const x of b.eyeMeshes) x.material = m.eye;
    for (const x of b.featherMeshes) x.material = m.feather;
    for (const x of b.setaeLines) x.material = x.userData.fine ? m.setaeFine : m.setae;
  }

  private async create(): Promise<void> {
    const a = await this.kit.createShrimp(this.species, { folder: this.base });
    const b = a.body;
    const d: Drive = { speed: 0, turn: 0, px: 0, pz: 0, ph: 0, seen: false, base: a.object.scale.x, level: 0 };
    // キットの歩き回りの計画の代わり：本編の速さ（mm/s）と曲がる速さ（rad/s）
    b.plan = () => { b.speed = d.speed; b.turn = d.turn; };
    b.blocked = null;
    this.dress(a);
    if (!this.detail.length) {
      const edge = (g: THREE.BufferGeometry | undefined) => {
        if (!g?.index) return 0.001;
        return meanEdge({ index: g.index.array as Uint32Array, pos: g.getAttribute('position').array as Float32Array, triCount: g.index.count / 3 });
      };
      const near = b.bodyMeshes[0]?.geometry, far = b.bodyMeshes[1]?.geometry;
      // glb の形は mm（キットの骨の座標）：本編の単位へ
      this.detail = [edge(near), edge(far)].map((e) => e * 0.001 * this.worldPerM);
    }
    if (this.improved) {
      // 皮（SkinnedMesh・線）を入れ物へ移し、骨の木（a.object）は場面に入れない。皮は detached（束ねた時の行列のまま）
      const skin = new THREE.Group();
      skin.matrixAutoUpdate = false;
      skin.visible = false;
      const parts = [...b.bodyMeshes, ...b.appMeshes, ...b.eyeMeshes, ...b.featherMeshes, ...b.setaeLines] as (THREE.SkinnedMesh)[];
      for (const m of new Set(parts)) {
        m.bindMode = THREE.DetachedBindMode;
        skin.add(m);
      }
      const sk = (b.bodyMeshes[0] as THREE.SkinnedMesh).skeleton;
      const upd = sk.update.bind(sk);
      // 骨の値は姿勢を作った回だけ（描画のたびに three が呼ぶ）
      sk.update = () => { if (d.dirty) { upd(); d.dirty = false; } };
      d.skin = skin;
      d.dirty = true;
      d.clock = new SimClock();
      d.tier = 0;
      d.memo = newBodyMemo(this.actors.length * 7.31 + 1.7);
      this.group.add(skin);
    } else {
      a.object.visible = false;
      this.group.add(a.object);
    }
    this.actors.push(a);
    this.drives.push(d);
  }

  /** 個体の数を n まで増やす（足りない分は読み込みが終わってから描く） */
  private want(n: number) {
    const need = n - this.actors.length - this.pending;
    for (let i = 0; i < need; i++) {
      this.pending++;
      this.create().catch((e) => console.warn('kit shrimp', e)).finally(() => this.pending--);
    }
  }

  /** 読み込みを待つ（最初の n 匹） */
  async ready(n: number) {
    this.want(n);
    while (this.pending > 0) await new Promise((r) => setTimeout(r, 30));
  }

  /** 本編の状態を渡してキットの動きを dt 進める */
  update(dt: number, list: readonly HerdShrimp[]) {
    if (this.improved) return this.updateImproved(dt, list);
    this.want(list.length);
    this.inKitSpace(() => this.updatePlain(dt, list));
  }

  /**
   * キットの計算を、キットの座標（群れの倍率をかけない m）で行う。
   * 配布のテナガエビ（shrimp-kit.js の 2 つ目の体の型）は、脚の接地点・振り出しの起点を世界の座標（o.matrixWorld・localToWorld）で持ち、
   * 振り出しの行き先（predictWorld）と地面の高さ（groundAt）は親の座標で扱う。配布元の場面ではエビを倍率 1 の場面へ直に置くので
   * 両者は同じだが、ここでは群れ（group）の倍率 worldPerM の中に置くので食い違い、接地点が群れの原点へ縮んで、
   * すべての歩脚が原点（比較ページの円の中心）へ伸びていた。キットを進める間だけ群れの世界の行列を単位にし、終わったら戻す
   * （localToWorld は親の行列を計算し直すので、その間は群れの世界の行列の自動更新を止める。子の世界の行列は描画の前の
   * 場面の更新で、倍率つきに計算し直される）。
   * レッドビーの型は親の座標（o.matrix）で計算するので、この扱いの有無で動きは変わらない。改善版は骨の木を場面に入れないので不要。
   */
  private inKitSpace(run: () => void) {
    const g = this.group;
    g.matrixWorldAutoUpdate = false;
    g.matrixWorld.identity();
    try { run(); } finally {
      g.matrixWorldAutoUpdate = true;
      g.updateWorldMatrix(true, false);
    }
  }

  private updatePlain(dt: number, list: readonly HerdShrimp[]) {
    const S = this.worldPerM;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], d = this.drives[i], s = list[i];
      const o = a.object, b = a.body;
      if (!s || s.scale <= 0) {
        o.visible = false;
        d.seen = false;
        continue;
      }
      o.visible = true;
      const kx = s.x / S, kz = s.z / S, kh = s.heading - Math.PI / 2;
      if (!d.seen || dt <= 0) {
        d.speed = d.turn = 0;
      } else {
        // 前へ進んだ速さ（mm/s）：キットの前は (cos h, −sin h)
        const vx = (kx - d.px) / dt, vz = (kz - d.pz) / dt;
        d.speed = (vx * Math.cos(kh) - vz * Math.sin(kh)) * 1000;
        d.turn = Math.atan2(Math.sin(kh - d.ph), Math.cos(kh - d.ph)) / dt;
      }
      d.px = kx; d.pz = kz; d.ph = kh;
      // 地面：体のまわり 5 点（体長の 0.6 倍）で本編の底を測り、平面にする（脚の接地・体の傾きはキットがこの面で決める）
      const r = 0.6 * a.length * S, y0 = s.y + 0.3 * r;
      const gc = this.floor(s.x, s.z, y0);
      const gx = (this.floor(s.x + r, s.z, y0) - this.floor(s.x - r, s.z, y0)) / (2 * r);
      const gz = (this.floor(s.x, s.z + r, y0) - this.floor(s.x, s.z - r, y0)) / (2 * r);
      b.groundAt = (x, z) => (gc + gx * (x * S - s.x) + gz * (z * S - s.z)) / S;
      if (!d.seen) b.baseY = null;
      o.position.set(kx, gc / S, kz);
      b.heading = kh;
      const act = ACT[s.state];
      if (b.act !== act) b.startAct(act);
      b.actLen = 1e9;
      // テナガエビの威嚇（配布の threat：本編の行動が決める。キットの待ち伏せの計画 planLurk は使わない）
      const kb = b as unknown as KitArmBody;
      if (s.threat !== undefined) kb.threat = s.threat;
      a.update(dt);
      if (s.reach && kb.legs) this.reachArms(a, kb, s, dt);
      // 跳ねている間は本編の高さ（底からの浮き）を足す
      if (s.airborne) o.position.y += Math.max(0, s.y - gc) / S;
      o.scale.setScalar(d.base * s.scale);
      d.seen = true;
    }
  }

  /**
   * テナガエビの長い腕（第 2 胸脚・index 1）の先を、本編の座標の点 s.reach へ伸ばす（キットの姿勢を作った後に上書きして脚を組み直す）。
   * 腕の行き先はエビの物体の座標（o.matrix の内側。群れは inKitSpace で単位の行列）。近い方の腕ほど強く伸ばし、鋏は pinch で閉じる
   */
  private reachArms(a: ShrimpActor, b: KitArmBody, s: HerdShrimp, dt: number) {
    const o = a.object, S = this.worldPerM, r = s.reach!;
    o.updateMatrix();
    _inv.copy(o.matrix).invert();
    _aim.set(r[0] / S, r[1] / S, r[2] / S).applyMatrix4(_inv);
    for (const leg of b.legs!) {
      if (!leg.def.chela || leg.index !== 1) continue;
      const side = Math.sign(leg.side * _aim.z) >= 0 ? 1 : .55;
      _p.copy(_aim);
      _p.z += leg.side * 4 * (1 - side);
      leg.target.lerp(_p, Math.min(1, dt * 16 * side));
      leg.open += (((s.pinch ?? 0) > .5 ? .03 : .9) - leg.open) * Math.min(1, dt * 14);
    }
    b.poseLegs?.();
  }

  /** 改善版：底の高さ（本編の座標）。体のまわりの 3×3 の格子を、離れたら測り直して双一次で補う */
  private groundOf(d: Drive, s: HerdShrimp, len: number): (wx: number, wz: number) => number {
    const h = 0.5 * len * this.worldPerM;
    const g = (d.grid ??= new Float32Array(9));
    if (d.gx === undefined || Math.hypot(s.x - d.gx, s.z - (d.gz ?? 0)) > 0.3 * h || Math.abs((d.gh ?? 0) - h) > 1e-6) {
      d.gx = s.x; d.gz = s.z; d.gh = h;
      const y0 = s.y + 0.6 * h;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) g[j * 3 + i] = this.floor(s.x + (i - 1) * h, s.z + (j - 1) * h, y0);
    }
    const cx = d.gx, cz = d.gz!;
    return (wx, wz) => {
      const u = Math.min(2, Math.max(0, (wx - cx) / h + 1)), v = Math.min(2, Math.max(0, (wz - cz) / h + 1));
      const i = Math.min(1, Math.floor(u)), j = Math.min(1, Math.floor(v)), fu = u - i, fv = v - j;
      const a = g[j * 3 + i], b = g[j * 3 + i + 1], c = g[j * 3 + i + 3], e = g[j * 3 + i + 4];
      return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv;
    };
  }

  /** 改善版の更新：習性の値をキットの入力へ・姿勢を作る回だけキットを進めて上乗せ・作らない回は皮を動かす */
  private updateImproved(dt: number, list: readonly HerdShrimp[]) {
    this.want(list.length);
    this.frame++;
    this.stats.posed = this.stats.moved = 0;
    const S = this.worldPerM;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], d = this.drives[i], s = list[i];
      const o = a.object, b = a.body as unknown as KitBody, skin = d.skin!;
      if (!s || s.scale <= 0) {
        skin.visible = false;
        d.seen = false;
        continue;
      }
      skin.visible = true;
      const kx = s.x / S, kz = s.z / S, kh = s.heading - Math.PI / 2;
      d.nx = s.x; d.nz = s.z;
      const struggling = s.held !== undefined || !!s.land;
      const step = d.seen && dt > 0 ? d.clock!.step(dt, s.airborne || struggling || s.rb?.act === 'flee' ? 0 : d.tier!, i, this.frame) : 0;
      if (d.seen && step <= 0) {
        // 姿勢は作らない：最後の姿勢の皮を、今の位置・向きへ動かす（キットの座標で 姿勢の時 → 今）
        const m = skin.matrix, gy = this.groundOf(d, s, a.length)(s.x, s.z) / S;
        m.makeTranslation(-d.ux!, -d.uy!, -d.uz!);
        m.premultiply(_m.makeRotationY(kh - d.uh!));
        m.premultiply(_m.makeTranslation(kx, gy, kz));
        m.multiply(_m.copy((b.bodyMeshes[0] as THREE.SkinnedMesh).bindMatrix));
        skin.matrixWorldNeedsUpdate = true;
        this.stats.moved++;
        continue;
      }
      const len = a.length;
      const ground = this.groundOf(d, s, len);
      const gc = ground(s.x, s.z);
      b.groundAt = (x, z) => ground(x * S, z * S) / S;
      // 速さと曲がる速さ：この回までに動いた分を、なめらかに（遠くの個体は間引かれて動きが飛ぶため）
      if (!d.seen || step <= 0) {
        d.speed = d.turn = 0;
        b.baseY = null;
        d.memo!.vx = d.memo!.vz = 0;
      } else {
        const vx = (kx - d.px) / step, vz = (kz - d.pz) / step;
        const k = 1 - Math.exp(-step / 0.15);
        d.speed += ((vx * Math.cos(kh) - vz * Math.sin(kh)) * 1000 - d.speed) * k;
        d.turn += (Math.atan2(Math.sin(kh - d.ph), Math.cos(kh - d.ph)) / step - d.turn) * k;
        d.memo!.vx += (vx - d.memo!.vx) * k;
        d.memo!.vz += (vz - d.memo!.vz) * k;
      }
      d.px = kx; d.pz = kz; d.ph = kh;
      o.position.set(kx, gc / S, kz);
      b.heading = kh;
      const liftMm = Math.max(0, s.y - gc) / S * 1000;
      const rb = s.rb;
      if (rb) preDrive(b, rb, d.memo!, liftMm);
      else {
        const act = ACT[s.state];
        if (b.act !== act) b.startAct(act);
        // 挟まれている・陸で跳ねている：尾の一打ち（キットの flip）を間をおいて繰り返す（1 回で止まって平然としない）
        if (struggling && b.act === 'flip' && b.actTime > (d.kickGap ??= 0.3)) {
          b.startAct('flip');
          d.kickGap = (s.land ? 0.45 + 2.2 * (1 - s.land.vigor) : 0.22) + Math.random() * 0.35;
        }
        b.actLen = 1e9;
        if (s.airborne) b.lift = liftMm;
      }
      // キットの 1 刻みは 0.05 秒まで（間引いて溜めた時間は分けて進める）
      let left = Math.max(step, 1e-4);
      while (left > 1e-6) { const h = Math.min(0.05, left); a.update(h); left -= h; }
      o.position.set(kx, o.position.y, kz);
      b.heading = kh;
      o.scale.setScalar(d.base * s.scale);
      // 挟まれている：胴（B）をつかみ点の高さへ。身をよじる（体を左右に転がし、頭を上下に振る）。陸：横倒し
      let roll = 0, pitch = 0;
      if (s.held !== undefined) {
        roll = 0.45 * Math.sin(b.time * 13.7) + 0.2 * Math.sin(b.time * 31);
        pitch = 0.3 * Math.sin(b.time * 9.1 + 1);
      } else if (s.land) {
        roll = s.land.roll;
        pitch = 0.12 * s.land.vigor * Math.sin(b.time * 17);
      }
      o.rotation.set(roll, kh, pitch, 'YXZ');
      if (s.held !== undefined) {
        // 胴（B）を支点に回し、胴をつかみ点（世界の x・z と高さ held）へ直に置く：鋏の口から離れて見えない
        _p.copy(b.B.position).multiplyScalar(o.scale.x).applyQuaternion(o.quaternion);
        o.position.set(kx - _p.x, s.held / S - _p.y, kz - _p.z);
      }
      o.updateMatrix();
      if (rb) {
        // 上乗せ：触角の向け（物の座標 mm）・水に対する速さ・底の高さ
        _inv.copy(o.matrix).invert();
        const aim = rb.aimK > 0.02 ? _aim.set(rb.aimX / S, rb.aimY / S, rb.aimZ / S).applyMatrix4(_inv) : null;
        const c = Math.cos(kh), sn = Math.sin(kh);
        const wx = d.memo!.vx - rb.flowX / S, wz = d.memo!.vz - rb.flowZ / S;
        // 物の座標（+x が前）へ：キットの前は (cos h, −sin h)
        _vrel.set((wx * c - wz * sn) * 1000, 0, (wx * sn + wz * c) * 1000);
        const oy = o.position.y;
        postPose(b, rb, d.memo!, b.time, aim, _vrel, (lx, lz) => {
          const x = kx + (lx * c + lz * sn) * 0.001, z = kz + (-lx * sn + lz * c) * 0.001;
          return (ground(x * S, z * S) / S - oy) * 1000;
        });
      }
      o.updateMatrixWorld(true);
      d.dirty = true;
      d.ux = kx; d.uz = kz; d.uy = gc / S; d.uh = kh;
      skin.matrix.copy((b.bodyMeshes[0] as THREE.SkinnedMesh).bindMatrix);
      skin.matrixWorldNeedsUpdate = true;
      d.seen = true;
      this.stats.posed++;
    }
  }

  /** 描く直前：視野外は描かず、画面の大きさで近景・遠景の形を選ぶ（本編の共通の仕組み） */
  applyScale(v: ScaleView, on: boolean) {
    if (this.improved) return this.applyScaleImproved(v, on);
    const S = this.worldPerM, p = new THREE.Vector3();
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], d = this.drives[i], o = a.object;
      if (!o.visible) continue;
      o.getWorldPosition(p);
      const r = a.length * S * 0.8;
      if (on && !v.sphereVisible(p.x, p.y, p.z, r)) {
        o.visible = false;
        continue;
      }
      const dist = Math.max(0, p.distanceTo(v.cam) - r);
      const L = on && this.detail.length ? pickLevel(d.level, this.detail, v.pxAt(dist), SCALE.bodyPx * SCALE.bias) : 0;
      if (L !== d.level || !a.body.merged || a.body.merged.far !== (L > 0)) a.setDetail(L > 0 ? 'low' : 'high');
      d.level = L;
    }
  }

  /** 改善版：視野外は描かない（姿勢は 4 回に 1 回作り続ける）。画面の大きさで近景・遠景の形と、姿勢を作る間隔を選ぶ */
  private applyScaleImproved(v: ScaleView, on: boolean) {
    const S = this.worldPerM;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], d = this.drives[i], skin = d.skin!;
      if (!skin.visible || !d.seen) continue;
      // 皮の位置 = 今の位置（姿勢の時の位置を皮の行列で動かした先）
      const p = _p.set(d.nx ?? 0, (d.uy ?? 0) * S, d.nz ?? 0);
      const r = a.length * S * 0.8;
      if (on && !v.sphereVisible(p.x, p.y, p.z, r)) {
        skin.visible = false;
        d.tier = 2;
        continue;
      }
      const dist = Math.max(0, p.distanceTo(v.cam) - r);
      const px = v.pxAt(dist);
      const L = on && this.detail.length ? pickLevel(d.level, this.detail, px, SCALE.bodyPx * SCALE.bias) : 0;
      if (L !== d.level || !a.body.merged || a.body.merged.far !== (L > 0)) a.setDetail(L > 0 ? 'low' : 'high');
      d.level = L;
      // 体長が画面で何画素か：大きいほど毎回、小さいほど間引く
      const bodyPx = a.length * S * px;
      d.tier = !on ? 0 : bodyPx > REDBEE_PX.near ? 0 : bodyPx > REDBEE_PX.far ? 1 : 2;
    }
  }

  /**
   * 比較ページの「配布」：キット自身の歩き回り（Shrimp.plan・自動の行動）で n 匹を動かす。住みか homes = [x, z, 範囲]（本編の座標）。
   * reset = 置き直す。ground・blocked は本編の座標の底の高さ・入れない所
   */
  kitAuto(n: number, homes: [number, number, number][], reset: boolean, dt = 0, ground?: (x: number, z: number) => number, blocked?: (x: number, z: number) => boolean, speeds?: number[], bl = 1) {
    this.want(n);
    this.inKitSpace(() => this.kitAutoStep(n, homes, reset, dt, ground, blocked, speeds, bl));
  }

  private kitAutoStep(n: number, homes: [number, number, number][], reset: boolean, dt: number, ground?: (x: number, z: number) => number, blocked?: (x: number, z: number) => boolean, speeds?: number[], bl = 1) {
    const S = this.worldPerM;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i], b = a.body, o = a.object, h = homes[i];
      o.visible = i < n && !!h;
      if (!o.visible) continue;
      if (reset || !this.drives[i].seen) {
        b.plan = (Object.getPrototypeOf(b) as KitShrimpBody).plan;
        b.setMode('auto');
        b.home.set(h[0] / S, h[1] / S);
        b.range = h[2] / S;
        o.position.set(h[0] / S, 0, h[1] / S);
        b.heading = i * 2.39;
        b.baseY = null;
        this.drives[i].seen = true;
      }
      if (dt <= 0) continue;
      if (ground) b.groundAt = (x, z) => ground(x * S, z * S) / S;
      b.blocked = blocked ? (x, z) => blocked(x * S, z * S) : null;
      const px = o.position.x, pz = o.position.z;
      a.update(dt);
      if (speeds) speeds[i] = Math.hypot(o.position.x - px, o.position.z - pz) * S / (dt * bl);
    }
    if (speeds) speeds.length = Math.min(n, this.actors.length);
  }

  /** 比較ページの「配布」：1 匹目の位置（本編の座標） */
  kitFocus(out: THREE.Vector3) {
    const o = this.actors[0]?.object;
    return o ? out.set(o.position.x, o.position.y, o.position.z).multiplyScalar(this.worldPerM) : out.set(0, 0, 0);
  }

  /** 比較ページの「配布」：キットの行動の内訳 */
  kitActs() {
    const m = new Map<string, number>();
    for (const a of this.actors) if (a.object.visible) m.set(a.body.act, (m.get(a.body.act) ?? 0) + 1);
    return m;
  }

  get count() { return this.actors.length; }
  get triangles() {
    if (this.improved) {
      let n = 0;
      for (const d of this.drives) {
        if (!d.skin?.visible) continue;
        for (const m of d.skin.children as THREE.Mesh[]) {
          if (!m.visible || !(m as THREE.Mesh).isMesh) continue;
          const g = m.geometry;
          n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        }
      }
      return Math.round(n);
    }
    return this.actors.reduce((n, a) => n + (a.object.visible ? a.triangles : 0), 0);
  }
  /** 描く回数（場面に入っている皮の数） */
  get drawCalls() {
    let n = 0;
    if (this.improved) for (const d of this.drives) { if (d.skin?.visible) for (const m of d.skin.children) if (m.visible) n++; }
    else for (const a of this.actors) if (a.object.visible) for (const m of a.object.children) if (m.visible && ((m as THREE.Mesh).isMesh || (m as THREE.Line).isLine)) n++;
    return n;
  }

  dispose() {
    for (const d of this.drives) d.skin?.removeFromParent();
    for (const a of this.actors) a.dispose();
    for (const m of Object.values(this.mats ?? {})) m.dispose();
    this.sideTex?.dispose();
    this.topTex?.dispose();
  }
}

/** 改善版：体長が画面で何画素から姿勢を毎回作るか（near より大きい）・2 回に 1 回か（far より大きい）。それ以下は 4 回に 1 回 */
export const REDBEE_PX = { near: 48, far: 18 };

/** キットのエビの体（脚の行き先・威嚇の強さ・脚を組む）。型の宣言に無い部分だけ */
interface KitArmBody { threat?: number; legs?: { def: { chela: boolean }; index: number; side: number; target: THREE.Vector3; open: number }[]; poseLegs?: () => void }

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _aim = new THREE.Vector3(), _vrel = new THREE.Vector3(), _p = new THREE.Vector3();

/** 配布のエビの種（shrimp-kit.js の SHRIMP_LIST） */
export type KitShrimpId = 'redbee' | 'tenaga';

/** 本編のエビを配布のレッドビーにする：模型の長さ length（CREATURE_SCALE.shrimp.model）をキットの全長に合わせる。species でテナガエビも（比較ページ） */
export async function loadKitShrimpHerd(base: string, length: number, first = 4, improved = false, species: KitShrimpId = 'redbee'): Promise<KitShrimpHerd> {
  const kit = await shrimpKit();
  const mm = kit.SHRIMP_LIST.find((s) => s.id === species)?.lengthMm ?? 26;
  const herd = new KitShrimpHerd(kit, base, length / (mm / 1000), improved, species);
  await herd.ready(first);
  return herd;
}
