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
import * as THREE from 'three';
import { meanEdge, pickLevel, SCALE, type ScaleView } from './AquaScale';
import type { ShrimpActor } from '../vendor/creature-kit/shrimp-kit';

type Kit = typeof import('../vendor/creature-kit/shrimp-kit');
let kitP: Promise<Kit> | null = null;
/** 配布の shrimp-kit.js（使う時だけ読む） */
export const shrimpKit = (): Promise<Kit> => (kitP ??= import('../vendor/creature-kit/shrimp-kit'));

/** キットの殻の写真の投影（shrimp-kit.js の PHOTO：画素 = (ax − k·x, by − k·y)、x・y・z は静止姿勢の mm） */
const PHOTO = { side: { ax: 712, by: 785, k: 55, W: 1942, H: 809 }, top: { ax: 765.2, by: 393, k: 53.46, W: 1983, H: 793 } };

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
varying vec3 vRest;
varying vec3 vRestN;
varying float vKitA;
varying vec2 vKitUv;
`;

/** meshFragment の本体（KIT_SHRIMP）：殻の写真の投影（キットの shellMaterial と同じ式）、透明度はディザ。base・n を書き換える */
export const KIT_SHRIMP_FRAG = /* glsl */ `
  {
    float ka = vKitA;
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
#ifdef KIT_FEATHER
    ka *= texture2D(uKitMap, vKitUv).a;
#endif
    if (ka < 0.995 && ka <= bayer4(gl_FragCoord.xy) * 0.96 + 0.02) discard;
    if (!gl_FrontFacing) n = -n;
  }
`;

/** 本編の材質を作る関数（AquariumRenderer が meshFragment と光の uniforms で作る） */
export type KitMaterialMaker = (o: { defines: Record<string, string>; uniforms: Record<string, THREE.IUniform>; vertexColors?: boolean; side?: THREE.Side }) => THREE.Material;

/** 1 匹ぶんの本編の状態（AquaLife の Shrimp から） */
export interface HerdShrimp {
  x: number; y: number; z: number;
  heading: number;
  state: 'idle' | 'walk' | 'dart';
  airborne: boolean;
  /** 0 なら描かない（食べ終えた・出していない）。食べられている間は小さく */
  scale: number;
}

interface Drive { speed: number; turn: number; px: number; pz: number; ph: number; seen: boolean; base: number; level: number }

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
  private readonly sideTex: THREE.Texture;
  private readonly topTex: THREE.Texture;
  /** 地面の高さ（本編の座標）：x, z, 探し始める高さ */
  floor: (x: number, z: number, yFrom: number) => number = () => 0;

  /** worldPerM = キットの 1 m が本編の何単位か（模型の長さ ÷ キットのエビの全長） */
  constructor(private readonly kit: Kit, private readonly base: string, readonly worldPerM: number) {
    this.group.scale.setScalar(worldPerM);
    this.group.name = 'kit-shrimp-herd';
    const tl = new THREE.TextureLoader();
    const load = (f: string) => {
      const t = tl.load(`${base}shrimp/${f}`);
      t.colorSpace = THREE.NoColorSpace;
      return t;
    };
    this.sideTex = load('body_side.webp');
    this.topTex = load('body_top.webp');
  }

  /** 本編の材質で描く（作ってある個体と、これから作る個体の両方） */
  setMaterials(make: KitMaterialMaker) {
    const S = PHOTO.side, T = PHOTO.top;
    const shell = { tKitSide: { value: this.sideTex }, tKitTop: { value: this.topTex }, uKitSide: { value: new THREE.Vector4(S.ax, S.by, S.k, 0) }, uKitTop: { value: new THREE.Vector4(T.ax, T.by, T.k, 0) }, uKitWH: { value: new THREE.Vector4(S.W, S.H, T.W, T.H) } };
    const col = (r: number, g: number, b: number, a: number) => ({ uKitColor: { value: new THREE.Vector4(r, g, b, a) } });
    const app = make({ defines: {}, uniforms: col(1, 1, 1, 1), vertexColors: true });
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
    const a = await this.kit.createShrimp('redbee', { folder: this.base });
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
    a.object.visible = false;
    this.group.add(a.object);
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
    this.want(list.length);
    this.group.updateMatrixWorld();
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
      a.update(dt);
      // 跳ねている間は本編の高さ（底からの浮き）を足す
      if (s.airborne) o.position.y += Math.max(0, s.y - gc) / S;
      o.scale.setScalar(d.base * s.scale);
      d.seen = true;
    }
  }

  /** 描く直前：視野外は描かず、画面の大きさで近景・遠景の形を選ぶ（本編の共通の仕組み） */
  applyScale(v: ScaleView, on: boolean) {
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

  get count() { return this.actors.length; }
  get triangles() { return this.actors.reduce((n, a) => n + (a.object.visible ? a.triangles : 0), 0); }

  dispose() {
    for (const a of this.actors) a.dispose();
    for (const m of Object.values(this.mats ?? {})) m.dispose();
    this.sideTex.dispose();
    this.topTex.dispose();
  }
}

/** 本編のエビを配布のレッドビーにする：模型の長さ length（CREATURE_SCALE.shrimp.model）をキットの全長に合わせる */
export async function loadKitShrimpHerd(base: string, length: number, first = 4): Promise<KitShrimpHerd> {
  const kit = await shrimpKit();
  const mm = kit.SHRIMP_LIST.find((s) => s.id === 'redbee')?.lengthMm ?? 26;
  const herd = new KitShrimpHerd(kit, base, length / (mm / 1000));
  await herd.ready(first);
  return herd;
}
