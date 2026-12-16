import { AquaTankView } from './AquaTankView';
import type { TankInstance, TankSpace } from './AquaTankSpace';
import { ARCHIVE } from './AquaField';
import type { FieldMeshKind } from './AquaField';
import type { FractureStrain } from './AquaFracture';
// 水槽ゲームの描画。方式 F v2（Hybrid E+C）と同じ組み立て：
// - E 側（三角形メッシュ）：底床・小石・岩・流木・水槽の枠・台と部屋・カニ（ボーンで剛体として動かす）。
//   光は画素ごとに LIGHTING_CHUNK（方式 A〜F と共通）で計算し、水中表現（PPP_WATER）を足す。
// - C 側（法線を向いた不透明な円盤）：既存の SurfelRenderer をそのまま使い、水草・苔・植物の細部を描く。
// - 両方を同じ低解像度ターゲット・同じ深度バッファに続けて描き、後処理（輪郭・ディザ・減色・拡大）は
//   既存の PixelPipeline で 1 回だけかける（F v2 と同じ）。
// - 同じターゲットへ滝・粒・泡、光の筋・ガラスを描く。標準では AquaWaterPass が水面と霞を合成してから後処理へ渡す。
// WATER_CHUNK はコースティクスと、従来方式の材質ごとの水中の色・霞を担当する。
// 水槽の外（水槽台・濾過槽・配管・部屋）：不透明な物は E 側のメッシュ（AquariumStandBuild）、透明な管・アクリル・
// 管の中の水と従来方式の濾過槽の水面は AquariumPlumbingFx。濾過槽の各室の水域は uSumpMin / uSumpMax に持つ。
// 箱庭カメラでは水槽台の外側の面のうちカメラを向く面をディザで透かし（CUTAWAY）、中の濾過槽と配管を見せる。
// 冒険カメラが薄い物（流木の殻・枝・岩の縁・台の板・家具）を越えたときは、カメラとカニの間に入った部分だけを
// ディザで抜く（OCCLUDER_CUT。範囲は AquaCamera.cut）。砂（底床・掘った区画）には使わない（中身の無い断面が見えるので、
// 砂ではカメラが手前で止まる）。
// 穴掘り（AquariumDigFx）：掘った区画は底床と同じマテリアルの別メッシュに差し替え、砂粒・照準を fxScene に描く。

import * as THREE from 'three';
import { AquaShafts } from './AquaShafts';
import { clamp } from '../core/math';
import { AquaTankLightTextures, tankLightUniforms } from './AquaTankLightTextures';
import { AMBIENT_CENTRE, ambientInvRadiusSq, LIGHT_CELL, LIGHT_TUNE,  type AquaLighting } from './AquaLighting';
import { METRE } from './ApartmentPlan';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import { CharacterRig } from '../render/CharacterRig';
import { createSharedUniforms } from '../render/ParticleMaterial';
import { PixelPipeline } from '../render/PixelPipeline';
import { FieldMaterials } from './FieldMaterials';
import { BAYER, LIGHTING_CHUNK, OCCLUDER_CUT_CHUNK } from '../render/shaders';
import type { SplatPointSet } from '../render/shared/PointSet';
import { SurfelRenderer } from '../render/surfel/SurfelRenderer';
import type { RenderSettings } from '../settings';
import type { AquaCamera } from './AquaCamera';
import { GROUP_CAP } from './AquaModelTrial';
import { BOTTOM_BODY, BOTTOM_KINDS, LOACH_DIG, LOACH_WAVE, type BottomFishLife, type BottomKind } from './AquaBottomFish';
import { STROKE_TUNE } from './FrogStroke';
import { SWIM_WAVE_SLOTS, type SwimmerSurfaceEvent } from './SwimmerSurface';
import { frogSkin } from './frogModel';
import { FROG_BODY, type Frog, type FrogLife } from './AquaFrog';
import { gripRoll } from './AmphibiousMotion';
import type { Newt } from './AquaNewt';
import { newtSkin } from './newtModel';
import { NEWT_BODY, NEWT_GAIT, type NewtLife } from './AquaNewt';
import { bottomSkin } from './bottomFishModel';
import { SHRIMP_GRIP_Y, type AquaLife } from './AquaLife';
import type { BuddySystem } from './AquaBuddy';
import type { WormSystem } from './AquaWorm';
import { WormView } from './AquaWormView';
import { freshEatenScale, type FreshLife, type Critter } from './AquaFresh';
import { PROP_KIND, type Prop, type PropKind, type PropSystem, type V3 } from './AquaGrab';
import { GROWTH_TUNE } from './AquaGrowth';
import type { AquariumMeshes, LightGrid } from './AquariumBuild';
import { AquariumDigFx } from './AquariumDigFx';
import type { Find } from './AquariumSpots';
import { LAMP_DIR, TANK, type AquariumWorld } from './AquariumWorld';
import type { CrabController, CrabEvent } from './CrabController';
import { CRAB_BONE, CRAB_BONE_COUNT } from './crabModel';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import { KIT_FISH_FRAG_HEAD } from './KitFish';
import type { SwimSpecies } from './AquaSwim';
import { KIT_SHRIMP_FRAG, KIT_SHRIMP_FRAG_HEAD, KIT_SHRIMP_VERT, type HerdShrimp, type KitMaterialMaker, type KitShrimpHerd } from './KitShrimp';
import type { CrabRig } from './CrabRig';
import { AquariumPlumbingFx } from './AquariumPlumbingFx';
import { SUMP, SUMP_IN } from './AquariumStand';
import { bubbleFragment, bubbleVertex, fallFragment, fallVertex, pointFragment, waterFragment, waterVertex } from './aquaShaders';
import { LOOK, LOOK_DEF, LOOK_ORIG, lookRGB } from './AquaLook';
import { AquaWaterPass } from './AquaWaterPass';
import { FALL_TUNE } from './AquaFall';
import { AquaRenderCompare, COMPARE } from './AquaRenderCompare';
import { STIR_TUNE } from './AquaStir';
import { AquaSiltFx } from './AquaSiltFx';
import { sandFlowRef } from './AquaSand';
import { InstLod, MeshCells, meanEdge, pickLevel, SCALE, SCALE_STATS, ScaleView, simTier, ZONES } from './AquaScale';
import type { NewtRig } from './NewtRig';
import { TENAGA_BODY, type TenagaLife } from './AquaTenaga';
import { APERTURE, TILT, type HermitLife } from './AquaHermit';
import { buildHermitParts, CLAW_L, CLAW_R, HERMIT_JOINTS, type HermitPart } from './hermitModel';
import type { SurfelCell } from '../render/surfel/SurfelRenderer';

import { swimmerColor } from './crabLab/SwimmerColor';

export type CrabSurface = TriMesh & { skin?: {
  uv: Float32Array; texture: THREE.Texture;
  specimen?: 'original' | 'blue';
  joints: Uint8Array; weights: Float32Array; count: number;
} };

// aBone は部位の表示マスク。関節番号にはビット演算を使わない。
export const crabSkinVertex = `
attribute vec4 aJoint, aWeight;
mat4 blendedPose(mat4 visiblePart) {
  if (dot(visiblePart[0].xyz, visiblePart[0].xyz) < 0.000001) return mat4(0.);
  ivec4 j = ivec4(aJoint);
  return aWeight.x * uBones[j.x] + aWeight.y * uBones[j.y]
       + aWeight.z * uBones[j.z] + aWeight.w * uBones[j.w];
}
`;

// 写真の明暗と斑点を保ち、淡い指先と腹面には彩色を弱くかける。
export const crabPigment = `
vec3 crabPigment(vec3 photo, vec3 tint) {
  float light = dot(photo, vec3(.30,.56,.14));
  return mix(photo, min(vec3(1.), tint * (light * 1.72 + .09)), .78);
}
`;

function setSurface(mat: THREE.ShaderMaterial, tri: CrabSurface) {
  if (mat.defines.CRAB_PHOTO !== tri.skin?.count) {
    if (tri.skin) mat.defines.CRAB_PHOTO = tri.skin.count;
    else delete mat.defines.CRAB_PHOTO;
    mat.needsUpdate = true;
  }
  if (mat.defines.SPECIMEN !== tri.skin?.specimen) {
    if (tri.skin?.specimen) mat.defines.SPECIMEN = tri.skin.specimen;
    else delete mat.defines.SPECIMEN;
    if (tri.skin?.specimen === 'blue') mat.defines.SWIMMER_BLUE = 1;
    else delete mat.defines.SWIMMER_BLUE;
    mat.needsUpdate = true;
  }
  if (tri.skin) mat.uniforms.uCrabPhoto = { value: tri.skin.texture };
}

export function triGeometry(m: CrabSurface): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(m.col, 3, true));
  g.setAttribute('aMisc', new THREE.BufferAttribute(m.misc, 2, true));
  if (m.skin) {
    g.setAttribute('uv', new THREE.BufferAttribute(m.skin.uv, 2));
    g.setAttribute('aJoint', new THREE.BufferAttribute(m.skin.joints, 4));
    g.setAttribute('aWeight', new THREE.BufferAttribute(m.skin.weights, 4));
  }
  if (m.bone) g.setAttribute('aBone', new THREE.BufferAttribute(m.bone, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
}

/**
 * 主水槽の標準メダカと、URL で試せる模型。保存・当たり判定・動きの計算は共通。
 * docs/aquarium/creature-model-method/report.md
 */
export interface CreatureModel {
  /** 頂点・画素シェーダーの分岐の名前（KIT_FISH・KIT_SHRIMP） */
  define: string;
  /** 頂点シェーダーへ足す部品（属性・関数） */
  glsl: string;
  /** 描く形（glb）。無ければ渡された TriMesh を描く */
  geo?: THREE.BufferGeometry;
  /** 遠くで使う粗い形（geo と同じ属性） */
  lo?: THREE.BufferGeometry[];
  uniforms?: Record<string, THREE.IUniform>;
  /** ひれのような 1 枚の膜を両面で描く */
  doubleSide?: boolean;
  /** 形の座標から模型の座標への倍率（キットの魚は形をキットの m のまま持ち、シェーダーで直す。詳細度と半径の見積もりに使う） */
  geoScale?: number;
  /** 1 匹ごとの動きを配布の FishActor で作る（KitFish.KitFishSchool）。iAnim.x はテクスチャの行（個体の番号）になる */
  school?: { drive(i: number, bl: number, turn: number, thrust?: number, wave?: readonly [number, number]): void; step(dt: number, count?: number): void };
  /** 模型の長さ（尾の先〜口先。体長あたりの速さに使う） */
  length?: number;
  /** 骨つきの配布モデルを個体ごとに置く（KitShrimp。インスタンスの束は描かない） */
  herd?: KitShrimpHerd;
}

/** BufferGeometry の辺の平均の長さ（AquaScale.meanEdge と同じ測り方） */
function geoEdge(g: THREE.BufferGeometry): number {
  const idx = g.index!;
  return meanEdge({ index: idx.array as Uint32Array, pos: g.getAttribute('position').array as Float32Array, triCount: idx.count / 3 });
}

/** 束の個体の半径（泳ぐ・揺れる・浮かせる分の余裕を足す） */
function instRadius(im: THREE.InstancedMesh, scale = 1): number {
  im.geometry.computeBoundingSphere();
  const bs = im.geometry.boundingSphere!;
  return (bs.center.length() + bs.radius) * scale * 1.3 + 0.02;
}

/** ボーンの組の写し（mask のビットのボーンは 0 にする） */
/** 個体の体色：甲羅・ハサミ・歩脚の色（0xRRGGBB）と寄せる強さ */
export interface PalSpec {
  c: readonly [number, number, number];
  k: number;
  /** 甲羅の模様（2026-12-11。AquaGenetics.CrabPattern）：種類（1 斑点・2 帯・3 まだら）・細かさ・濃さ・ずれ。無ければ模様なし */
  p?: readonly [number, number, number, number];
}
function palVecs(p: PalSpec | null): THREE.Vector4[] {
  const v = [0, 1, 2].map((i) => {
    const c = p ? p.c[i] : 0xffffff;
    return new THREE.Vector4(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, p ? p.k : 0);
  });
  v.push(p?.p ? new THREE.Vector4(p.p[0], p.p[1], p.p[2], p.p[3]) : new THREE.Vector4(0, 0, 0, 0));
  return v;
}

function maskBones(src: readonly THREE.Matrix4[], mask: number): THREE.Matrix4[] {
  return src.map((m, i) => (i < CRAB_BONE_COUNT && mask & (1 << i) ? new THREE.Matrix4().makeScale(0, 0, 0) : m.clone()));
}

/** E 側のメッシュ：aMisc = (日照, 細かな明暗の強さ)。光は画素ごと（方式 E と同じ考え方） */
const _hB = new THREE.Matrix4(), _hJ = new THREE.Matrix4(), _hK = new THREE.Matrix4(), _hC = new THREE.Matrix4();
const _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _hq3 = new THREE.Quaternion(), _he = new THREE.Euler();
const _hv = new THREE.Vector3(), _hp = new THREE.Vector3(), _hs = new THREE.Vector3(), _hx = new THREE.Vector3(1, 0, 0);
const meshVertex = /* glsl */ `
#ifdef CRAB_PHOTO
varying vec2 vCrabUV;
#endif
attribute vec3 aColor;
attribute vec2 aMisc;
#ifdef USE_BONES
attribute float aBone;
#ifdef CRAB_PHOTO
#ifdef SWIMMER_BLUE
varying float plate;
#endif
uniform mat4 uBones[CRAB_PHOTO];
${crabSkinVertex}
#else
uniform mat4 uBones[${CRAB_BONE_COUNT}];
#endif
varying float vBone;
varying vec3 vBind;
#endif
#ifdef SHED
// 抜け殻：x = 甲羅の開き角（rad）、y = 甲羅と胴の切れ目の高さ、z = 前の蝶番の位置（体の座標の z）
uniform vec4 uShed;
varying float vLid;
#endif
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
#ifdef FRACTURE
uniform vec3 uFractureOrigin;
uniform vec4 uFracturePlane;
uniform vec4 uFracturePoint;
varying vec3 vFracturePosition;
#endif
void main() {
  vec3 p = position, n = normal;
#ifdef FRACTURE
  vFracturePosition = p - uFractureOrigin;
  float edge = dot(uFracturePlane.xyz, vFracturePosition) - uFracturePlane.w;
  p += uFracturePlane.xyz * clamp(edge * 7.0, -1.0, 1.0) * uFracturePoint.w * 0.015;
#endif
#ifdef SHED
  // 甲羅（胴のボーンの切れ目より上）は前の蝶番を軸に後ろが持ち上がる（後ろの隙間から中が空なのが見える）
  vLid = 0.0;
  if (aBone < 0.5 && p.y > uShed.y) {
    vLid = 1.0;
    float c = cos(uShed.x), s = sin(uShed.x);
    float qz = p.z - uShed.z, qy = p.y - uShed.y;
    p.z = uShed.z + qz * c + qy * s;
    p.y = uShed.y + qy * c - qz * s;
    n = vec3(n.x, n.y * c - n.z * s, n.z * c + n.y * s);
  }
#endif
#ifdef USE_BONES
  vBone = aBone;
  vBind = position;
  mat4 bm = uBones[int(aBone + 0.5)];
  #ifdef CRAB_PHOTO
    bm = blendedPose(bm);
  #endif
  p = (bm * vec4(p, 1.0)).xyz;
  n = mat3(bm) * n;
#endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * n);
  #ifdef CRAB_PHOTO
    vCrabUV = uv;
    #ifdef SWIMMER_BLUE
      plate = aJoint.x;
    #endif
  #endif
  vColor = aColor;
  vMisc = aMisc;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const meshFragment = /* glsl */ `
uniform float uCharLift;
${LIGHTING_CHUNK}
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
#ifdef BOTTOM_FISH
uniform sampler2D uSkin;
varying vec3 vFin;
varying vec3 vBody;
varying vec3 vAxis;
varying float vSkin;
#if defined(NEWT) || defined(FROG)
varying float vMarking;
#endif
#endif
#ifdef KIT_SHRIMP
// 配布キットのエビ（骨つき）：殻の写真の投影と付属肢の頂点色（KitShrimp）
${KIT_SHRIMP_FRAG_HEAD}
#endif
#ifdef KIT_FISH
// 配布キットの魚の皮（写真から作ったテクスチャ）。体は透明度 0.5 で切り抜き、ひれはキットの柔らかいひれの透明度をディザで
${KIT_FISH_FRAG_HEAD}
#endif
#ifdef FRACTURE
uniform vec4 uFracturePlane;
uniform vec4 uFracturePoint;
uniform vec2 uFractureGrain;
varying vec3 vFracturePosition;
#endif
#if defined(CUTAWAY) || defined(OCCLUDER_CUT) || defined(USE_BONES) || defined(SHED) || defined(BOTTOM_FISH) || defined(KIT_FISH) || defined(KIT_SHRIMP)
${BAYER}
#endif
#ifdef CUTAWAY
uniform float uCutaway;
#endif
#ifdef OCCLUDER_CUT
// 自由追従・腕の最短で抜いている間は 1：地形の中から見た裏面（断面）を暗い土の色で塗る
uniform float uCap;
#endif
#ifdef USE_BONES
// カメラがカニのすぐ近く（地下の近い視点・狭い所）にあるとき、体と脚をディザで透かす（x = 体・脚, y = 鋏。視界を塞がない）
#ifdef CRAB_PHOTO
uniform sampler2D uCrabPhoto;
${crabPigment}
#ifdef SWIMMER_BLUE
${swimmerColor}
#endif
varying vec2 vCrabUV;
#endif
uniform vec2 uCrabFade;
// ソフトシェル（脱皮の直後）：rgb = 寄せる色、w = 強さ（硬化につれて 0 へ）
uniform vec4 uCrabSoft;
// 個体の体色（2026-12-03）：[0] 甲羅・胴・顎脚、[1] ハサミ、[2] 歩脚。rgb = 寄せる色、w = 強さ（0 = 元の色）
// [3] 甲羅の模様（2026-12-11）：x = 種類（0 なし・1 斑点・2 帯・3 まだら）、y = 細かさ、z = 濃さ、w = ずれ。体の座標（ボーン前）で描く
uniform vec4 uCrabPal[4];
varying float vBone;
varying vec3 vBind;
#endif
#ifdef SHED
varying float vLid;
uniform vec4 uShed; // w: 0 従来、1 薄い外骨格、2 薄色のみ
#endif
${OCCLUDER_CUT_CHUNK}
void main() {
#ifdef SHED
  // 甲羅と胴の切れ目をまたぐ三角形（開くと引き伸ばされる）は描かない＝殻の縁が開いて見える
  if (vLid > 0.02 && vLid < 0.98) discard;
  if (uShed.w < 0.5 && bayer4(gl_FragCoord.xy) < 0.13) discard;
#endif
#ifdef USE_BONES
  if (uCrabFade.x > 0.01) {
    float f = vBone > 0.5 && vBone < ${CRAB_BONE.fingerR + 0.5} ? uCrabFade.y : uCrabFade.x;
    if (f > bayer4(gl_FragCoord.xy) * 0.96 + 0.02) discard;
  }
#endif
#ifdef OCCLUDER_CUT
  // 冒険カメラが越えた薄い物のうち、カメラとカニの間に入った部分を抜く
  if (pppOccluderCut(vWorld)) discard;
  // 地形の中から見た裏面（掘っていない砂・岩・流木の中）：中身の無い穴を見せず、暗い断面の色で塗る（明るさは少しだけ揺らす）
  if (uCap > 0.5 && !gl_FrontFacing) {
    float g = hash13(floor(vWorld * 14.0) + 0.5);
    vec4 wp = vec4(vWorld, 1.0);
    gl_FragColor = vec4(pppWorldLit(vec3(0.0), wp, -normalize(vNormal), vColor * (0.32 + 0.08 * g), 0.0, 0.1), 1.0);
    return;
  }
#endif
#ifdef CUTAWAY
  // 箱庭カメラ：カメラを向く外側の面を大きく抜いて、中が見えるようにする（縁の気配は残す）
  if (uCutaway > 0.5 && dot(normalize(vNormal), cameraPosition - vWorld) > 0.0 && bayer4(gl_FragCoord.xy) < 0.82) discard;
#endif
  vec3 n = normalize(vNormal);
  vec3 base = vColor;
  #ifdef CRAB_PHOTO
    #ifdef SPECIMEN
      base = texture2D(uCrabPhoto, vCrabUV).rgb;
      #ifdef SWIMMER_BLUE
        base = blueSwimmer(base);
      #endif
    #else
      base = min(vec3(1.), 1.19 * crabPigment(texture2D(uCrabPhoto, vCrabUV).rgb, vColor));
    #endif
  #endif
#ifdef KIT_FISH
  vec4 kitTex = texture2D(uKitMap, vKitUv);
  if (kitFishAlpha(kitTex.a, bayer4(gl_FragCoord.xy) * 0.96 + 0.02) < 0.5) discard;
  base = kitTex.rgb;
  // ひれは 1 枚の膜（両面）：裏から見たら法線を返す
  if (!gl_FrontFacing) n = -n;
#endif
#ifdef KIT_SHRIMP
${KIT_SHRIMP_FRAG}
#endif
#ifdef BOTTOM_FISH
  vec2 uv = vec2(vBody.z * 0.48 + 0.5, atan(vBody.y, vBody.x + 0.000001) / 6.2831853);
#ifdef FROG
  uv = vec2(.32*vBody.z,.25*vBody.x) + vec2(vMarking,fract(vMarking*7.7));
#elif defined(NEWT)
  uv += vec2(vMarking, fract(vMarking * 7.7));
#endif
  vec4 skin = texture2D(uSkin, uv);
  vec3 axial = vAxis - n * dot(n, vAxis);
  vec3 tangent = axial * inversesqrt(max(dot(axial, axial), 0.00001));
  vec2 slope = (skin.gb * 2.0 - 1.0) * vSkin;
  n = normalize(n + slope.x * tangent + slope.y * cross(tangent, n));
#ifdef FROG
  vec3 dorsal = mix(vec3(.36,.34,.17), vec3(.43,.53,.19), vMarking);
  float back = smoothstep(-.45,.18,vBody.y);
  float stripe = (1.0-smoothstep(.035,.080,abs(vBody.x))) * smoothstep(.35,.75,vBody.y);
  vec3 mottled = mix(dorsal,vec3(.12,.115,.065),skin.r*back*.91);
  vec3 pigment = mix(vec3(.78,.75,.55),mottled,back);
  base = mix(base,mix(pigment,vec3(.68,.71,.37),stripe),vSkin);
#elif defined(NEWT)
  float underside = 1.0 - smoothstep(-0.48, -0.18, vBody.y + 0.07 * skin.r);
  vec3 vermilion = mix(vec3(0.15,0.104,0.083),vec3(0.88,0.19,0.065),skin.r);
  base = mix(base * (0.86 + 0.22 * skin.r), vermilion, underside * step(0.9,vSkin));
#else
  base *= mix(1.0, 0.24 + skin.r, vSkin);
#endif
  float rayWidth = max(fwidth(vFin.x), 0.015);
  if (vFin.z > 0.5) {
    float line = abs(fract(vFin.x + 0.5) - 0.5);
    float ray = (1.0 - smoothstep(0.025, 0.075 + min(rayWidth, 0.16), line))
      * (1.0 - smoothstep(0.15, 0.65, rayWidth));
    base *= 0.96 - 0.32 * ray;
    // Screen-door transmission keeps membranes in the existing opaque instanced pass.
    float coverage = mix(0.98, 0.82 + 0.16 * ray, vFin.y);
    if (bayer4(gl_FragCoord.xy) > coverage) discard;
  }
#endif
#ifdef FRACTURE
  vec3 fp = vFracturePosition;
  vec3 aa = fwidth(fp);
  float detailFoam = 1.0 - smoothstep(0.015, 0.047, max(max(aa.x, aa.y), aa.z));
  float grains = sin(fp.x * 121.0 + fp.z * 53.0) * sin(fp.z * 112.0 - fp.y * 49.0) * sin(fp.y * 117.0 + fp.x * 31.0);
  base *= 1.0 + detailFoam * (0.085 * grains - 0.11 * smoothstep(0.3, 0.74, -grains));
  float strain = uFracturePoint.w;
  if (strain > 0.24) {
    float wave = sin(fp.x * 33.0 + fp.y * 19.0 + uFractureGrain.y) * sin(fp.z * 37.0 - fp.y * 21.0 + uFractureGrain.y * 1.7);
    float edge = abs(dot(uFracturePlane.xyz, fp) - uFracturePlane.w + uFractureGrain.x * wave);
    float line = 1.0 - smoothstep(strain * 0.009, strain * 0.02 + 0.005, edge);
    float spread = 1.0 - smoothstep(strain * 0.77, strain * 1.07, length(fp - uFracturePoint.xyz));
    base *= 1.0 - line * spread * smoothstep(0.24, 0.9, strain) * 0.78;
  }
#endif
#ifdef USE_BONES
  {
    vec4 pal = vBone < 0.5 || vBone > ${CRAB_BONE.mxpL - 0.5} ? uCrabPal[0] : (vBone < ${CRAB_BONE.fingerR + 0.5} ? uCrabPal[1] : uCrabPal[2]);
    if (pal.w > 0.001) base = mix(base, pal.rgb * (0.62 + 0.75 * dot(base, vec3(0.3333))), pal.w);
    vec4 pat = uCrabPal[3];
    if (pat.x > 0.5 && vBone < 0.5 && vBind.y > 0.0) {
      vec3 q = vBind * pat.y + pat.w;
      float m;
      if (pat.x < 1.5) {
        vec3 f = fract(q) - 0.5;
        float h = hash13(floor(q));
        m = step(0.4, h) * (1.0 - step(0.16 + 0.18 * h, length(f.xz)));
      } else if (pat.x < 2.5) m = step(0.58, fract(q.z * 0.45));
      else m = step(0.56, 0.6 * hash13(floor(q * 0.6)) + 0.4 * hash13(floor(q * 1.7)));
      base *= 1.0 - m * pat.z;
    }
  }
  if (uCrabSoft.w > 0.001) base = mix(base, uCrabSoft.rgb * (0.62 + 0.75 * dot(base, vec3(0.3333))), uCrabSoft.w);
#endif
#ifdef SHED
  // 深度・輪郭は残し、薄い歩脚と甲の縁で透過光を近似。乾いた部分は白っぽく、内面は淡い象牙色。
  float dry = smoothstep(uWaterY - .04, uWaterY + .12, vWorld.y);
  float thin = step(${CRAB_BONE.fingerR + 0.5}, vBone);
  if (!gl_FrontFacing) n = -n;
  if (uShed.w > .5) {
    float bleached = .09 + .10 * thin + .16 * dry;
    base = mix(base, vec3(.94,.85,.69), bleached);
    if (!gl_FrontFacing) base = mix(base, vec3(.85,.76,.61), .69) * .76;
  } else if (!gl_FrontFacing) {
    base = mix(base, vec3(0.4, 0.28, 0.18), 0.65) * 0.6;
  }
#endif
  // 画素ごとの細かな 3 段の明暗（砂粒・岩肌・甲羅の粒）。画素より細かくなる遠景では消す（ちらつき防止）
  vec3 fw = fwidth(vWorld);
  float px = max(max(fw.x, fw.y), fw.z);
  float detail = 1.0 - smoothstep(0.025, 0.07, px);
  float gq = hash13(floor(vWorld * 18.0) + 0.5);
  float q = gq < 0.28 ? -1.0 : (gq > 0.8 ? 1.0 : 0.0);
  base *= 1.0 + q * 0.13 * vMisc.y * detail;
  vec4 wp = vec4(vWorld, 1.0);
  vec3 c = pppWorldLit(vec3(0.0), wp, n, base, 0.0, vMisc.x);
#ifdef BOTTOM_FISH
  float facing = clamp(dot(n, normalize(cameraPosition - vWorld)), 0.0, 1.0);
  float wet = 1.0 - skin.a;
#if defined(NEWT) || defined(FROG)
  wet *= mix(1.0, 0.48, smoothstep(uWaterY - 0.04, uWaterY + 0.15, vWorld.y));
#endif
  for (int i=0; i<uTankCount; i++) {
    TankLight l = pppTankLight(i,vWorld,vec3(0));
    vec3 h = normalize(l.dir+normalize(cameraPosition-vWorld));
    float reflection = pow(max(0.0,dot(n,h)),mix(14.0,110.0,wet));
    vec3 specularLamp = l.color*l.direct*pppTankInterior(vWorld);
    c += specularLamp*vSkin*wet*(0.33+0.32*pow(1.0-facing,3.0))*reflection;
    c += vFin.z*base*specularLamp*(0.19+0.43*max(dot(-n,l.dir),0.0));
  }
#endif
#ifdef WORM
  // ゴカイ：柔らかさと半透明（縁を体の色で明るく = 光が薄い体を透ける。全体も少しだけ自ら明るい）
  vec3 vdw = normalize(cameraPosition - vWorld);
  float rimw = pow(1.0 - clamp(abs(dot(n, vdw)), 0.0, 1.0), 1.5);
  c *= 1.1 + rimw * 0.5;
#endif
#if defined(USE_BONES) || defined(USE_LIFT)
  // 方式 F v2 のキャラクターの持ち上げと同じ（背景の岩・砂から浮かせる。小さな生き物にも弱めに使う）
  vec3 vd = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - clamp(dot(n, vd), 0.0, 1.0), 2.0);
#ifdef SHED
  if (uShed.w > .5 && uShed.w < 1.5) {
    for (int i = 0; i < uTankCount; i++) {
      TankLight lamp = pppTankLight(i, vWorld, vec3(0.));
      vec3 incident = lamp.color * lamp.direct * pppTankInterior(vWorld);
      float gloss = pow(max(dot(n, normalize(lamp.dir + vd)), 0.), 34.);
      float through = max(dot(-n, lamp.dir), 0.) * (.12 + .14 * thin + .16 * rim);
      c += incident * (base * through + gloss * mix(.28, .055, dry));
    }
  }
#endif
  c *= 1.0 + uCharLift * (1.0 + rim * 1.5);
#ifdef SHED
  // 陸の強い照明で甲と脚が一面に白く飛ぶのを抑え、縁に透過光を残す。
  if (uShed.w > .5) {
    c /= 1. + .32 * dry * max(c.r, max(c.g,c.b));
    if (uShed.w < 1.5) c += rim * base * (.075 + .065 * thin);
  }
#endif
#endif
#ifdef ARCHIVE_ROCK
  float edge=pow(1.-abs(dot(n,normalize(cameraPosition-vWorld))),3.);
  float seam=step(.89,fract(3.*vWorld.y))*(1.-abs(n.y));
  vec3 tint=mix(vec3(.98,.39,.12),vec3(.45,.37,1.),smoothstep(-12.,4.,vWorld.x));
  c=vec3(.046,.045,.16)+tint*(.18+.33*max(0.,n.y)+.42*edge+.32*seam);
#endif
#ifdef ARCHIVE_BED
  vec2 uv=vWorld.xz;
  vec2 wire=abs(fract(uv+.5)-.5)/max(fwidth(uv),vec2(.007));
  float line=1.-smoothstep(.2,1.2,min(wire.x,wire.y));
  float r=length(uv-vec2(0.,4.));
  float ripple=pow(.5+.5*cos(4.*r-2.*uTime),9.);
  vec3 ink=mix(vec3(.04,.57,.65),vec3(.71,.21,.52),smoothstep(4.,16.,abs(uv.x)));
  c=vec3(.014,.031,.085)+ink*(.05+.14*c.g+.05*sin(uv.x*.54+uv.y*.27)+.035*ripple);
  c+=ink*line*(.16+.23*ripple)*(1.-smoothstep(.01,.115,min(fwidth(uv.x),fwidth(uv.y))));
  c+=ink*.32*(1.-abs(n.y));
  c*=.45+.55*smoothstep(2.58,3.26,vWorld.y);
#endif
  gl_FragColor = vec4(c, 1.0);
}
`;

/**
 * 小さな生き物（インスタンス描画）：体の軸は +z が頭。iAnim = (位相, 強さ)。
 * 小魚は尾ほど大きく体を左右にくねらせ、エビは尾を下へ打つ（逃げるときに強い）。光は E 側と同じ meshFragment。
 */
const creatureVertex = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aMisc;
attribute vec2 iAnim;
// 模型の差し替えの部品（CreatureModel.glsl）が次の行に入る
// @MODEL
#if defined(NEWT) || defined(FROG)
attribute float iMarking;
attribute vec4 iFootY;
float footY(float side, bool fore) {
  return fore ? (side < 0.0 ? iFootY.x : iFootY.y) : (side < 0.0 ? iFootY.z : iFootY.w);
}
#endif
#ifdef BOTTOM_FISH
uniform vec3 uBody;
varying vec3 vFin;
varying vec3 vBody;
varying vec3 vAxis;
varying float vSkin;
#if defined(NEWT) || defined(FROG)
varying float vMarking;
#endif
#endif
#ifdef REGEN
// プラナリアの再生：x = 失った側（1 = 頭・−1 = 尾・0 = 全身）、y = 再生の進み（0..1）
attribute vec2 iRegen;
#endif
#ifdef BUDDY
// 引っこ抜き：x = 節の間の伸び、y = 穴の口（体の座標の z）、z = そこから後ろを真下へ曲げる角
attribute vec3 iTug;
#endif
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
#ifdef FROG
attribute vec4 iFrogPose; // relaxation, extension, forefoot reach, trailing forearms
// Rotate local +Z towards +X, then lower the limb. Work on one side and mirror at the end.
mat3 frogJoint(float sweep, float down, float drop) {
  float c=cos(sweep), s=sin(sweep), v=cos(down), w=sin(down), a=cos(drop), b=sin(drop);
  return mat3(a,-b,0.,b,a,0.,0.,0.,1.) * mat3(1.,0.,0.,0.,v,w,0.,-w,v) * mat3(c,0.,-s,0.,1.,0.,s,0.,c);
}
void frogLimb(inout vec3 p,inout vec3 n,float group,float weight) {
  float side=sign(p.x), relax=iFrogPose.x, ext=iFrogPose.y, reach=iFrogPose.z, trail=iFrogPose.w;
  p.x*=side; n.x*=side;
  vec3 root, joint, end;
  mat3 upper, lower;
  if(group>.5) {
    root=vec3(.077,-.012,-.119); joint=vec3(.158,-.026,-.004); end=vec3(.153,-.061,-.177);
    upper=frogJoint(2.40*ext+.18*relax, .66*relax*(1.-ext), .18*relax);
    lower=frogJoint(.24*ext, -.75*relax*(1.-ext), 0.);
  } else {
    root=vec3(.086,-.003,.069); joint=vec3(.145,-.039,.029); end=vec3(.135,-.074,.126);
    upper=frogJoint(-.75*trail-.38*reach, -.24*relax, .68*relax);
    lower=frogJoint(.22*relax, 1.22*relax+.95*trail-.66*reach, .18*relax);
  }
  vec3 elbow=root+upper*(joint-root);
  float blend=smoothstep(group>.5?.38:.32,group>.5?.58:.53,weight);
  vec3 pos=mix(root+upper*(p-root),elbow+lower*(p-joint),blend);
  vec3 norm=mix(upper*n,lower*n,blend);
  if(group>.5 && weight>.72) {
    vec3 ankle=elbow+lower*(end-joint);
    mat3 paddle=frogJoint(2.64*ext+.45*relax,.65*relax*(1.-ext),.26*ext);
    float heel=smoothstep(.72,.94,weight);
    pos=mix(pos,ankle+paddle*(p-end),heel);
    norm=mix(norm,paddle*n,heel);
  }
  p=pos; n=normalize(norm); p.x*=side; n.x*=side;
}
#endif
void main() {
  vec3 p = position, n = normal;
  float tail = aMisc.y;
#if defined(NEWT) || defined(FROG)
  float footOffset = 0.0;
#endif
#ifdef BUDDY
  // 節の間の伸び：頭・胸（z > 0.10）は伸びの分だけ前へ。腹の 6 節は節ごとに固いまま、継ぎ目（各節の後ろ 30%）だけが伸びる
  // （体の一部だけが引き伸ばされない。節が離れて見える）
  if (iTug.x > 0.0) {
    float su = clamp((0.10 - p.z) / 0.31, 0.0, 1.0) * 6.0;
    float sk = floor(min(su, 5.999));
    float stair = (sk + smoothstep(0.7, 1.0, su - sk)) / 6.0;
    p.z += iTug.x * (1.0 - stair);
  }
#endif
#if defined(FROG)
  vBody = position / uBody;
  vMarking = iMarking;
  vSkin = aMisc.x > .9 ? 1.0 : (abs(aMisc.x-.65)<.02 ? .46 : 0.0);
  vFin = vec3(0.);
  vAxis = normalize(mat3(modelMatrix)*mat3(instanceMatrix)*vec3(0.,0.,1.));
  if(abs(aMisc.x-.65)<.02 || abs(aMisc.x-.55)<.02 || abs(aMisc.x-.35)<.02) {
    frogLimb(p,n,aMisc.x,aMisc.y);
    bool fore = aMisc.x < .5;
    float side = sign(position.x);
    footOffset = aMisc.y * footY(side, fore);
    if (iAnim.y < -.5 && iAnim.y > -1.5) {
      float gait = iAnim.x * 2.0 + (side * (fore ? 1.0 : -1.0) > 0.0 ? 0.0 : 3.14159);
      footOffset += aMisc.y * max(0.0, cos(gait)) * .034;
    }
  } else if(abs(aMisc.x-.8)<.02) {
    float vocal = iAnim.y < -1.5 && iAnim.y > -2.5 ? sin(.5*iAnim.x)*(.90+.10*cos(5.*iAnim.x)) : 0.;
    float throat = .0035*(1.+sin(iAnim.x)) + .047*max(0.,vocal);
    vec3 cheek = vec3(sign(p.x)*.105,-.014,.086);
    p = cheek + (p-cheek)*(1.+max(0.,vocal)*1.18);
    p.x += sign(p.x)*throat*.68;
    p.y -= throat*.35;
  } else if(abs(aMisc.x-.2)<.02 && iAnim.y < -2.5) {
    p.y -= .045*aMisc.y*max(0.,sin(.5*iAnim.x));
    p.z += .018*aMisc.y*max(0.,sin(.5*iAnim.x));
  }
#elif defined(NEWT)
  vBody = position / uBody;
  vMarking = iMarking;
  bool limb = aMisc.x > 0.1 && aMisc.x < 0.9;
  vSkin = aMisc.x > 0.9 ? 1.0 : (limb ? 0.65 : 0.0);
  vFin = vec3(0.0);
  float swim = max(iAnim.y, 0.0), walk = max(-iAnim.y, 0.0);
  float weight = clamp((${NEWT_GAIT.tailStart} - vBody.z) / ${NEWT_GAIT.tailSpan}, 0.0, 1.0);
  float wave = iAnim.x + vBody.z * ${NEWT_GAIT.wave.toFixed(1)};
  float amp = weight * (${NEWT_GAIT.walk} * walk + (${NEWT_GAIT.swim} + ${NEWT_GAIT.tailSwim} * weight) * swim);
  p.x += amp * sin(wave);
  float bend = amp * cos(wave) * 4.0 / uBody.z;
  n.z -= bend * n.x;
  vAxis = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(bend,0.0,1.0));
  if (limb) {
    float gait = iAnim.x + (sign(position.x) * (aMisc.x < 0.5 ? 1.0 : -1.0) > 0.0 ? 0.0 : 3.14159);
    p.z += aMisc.y * (${NEWT_GAIT.stride} * sin(gait) * walk - 0.073 * swim);
    p.y += aMisc.y * (max(0.0,cos(gait)) * 0.035 * walk + 0.029 * swim);
    p.x -= sign(position.x) * aMisc.y * 0.040 * swim;
    footOffset = aMisc.y * footY(sign(position.x), aMisc.x < .5);
  }
#elif defined(BOTTOM_FISH)
  vBody = position / uBody;
  vSkin = step(0.9, aMisc.x);
  bool fin = aMisc.x > 0.6 && aMisc.x < 0.8;
  vFin = fin ? vec3(aColor.r * aColor.b * 255.0, aColor.g, 1.0) : vec3(0.0);
  bool loach = uBody.z < 0.4;
  float weight = loach ? (0.07 + 0.93 * tail) : (0.015 + tail * tail);
  float wave = iAnim.x + vBody.z * (loach ? 4.8 : 2.9);
  float amp = weight * uBody.z * (loach ? 0.22 : 0.15) * iAnim.y;
  p.x += sin(wave) * amp;
  float bend = cos(wave) * amp * (loach ? 4.8 : 2.9) / uBody.z;
  n.z -= bend * n.x;
  vAxis = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(bend, 0.0, 1.0));
  float probe = (1.0 - vSkin - vFin.z) * aMisc.x * uBody.x;
  p.x += probe * 0.55 * sin(iAnim.x * 0.65 + sign(p.x));
  p.y += probe * 0.42 * cos(iAnim.x * 0.53 + sign(p.x));
#elif defined(SNAIL)
  // カワニナ：柔らかい体（aMisc.x = 1）を殻の口へ引っ込める（iAnim.y = 出ている量）。触角はゆっくり揺れる
  float inn = aMisc.x * (1.0 - iAnim.y);
  // 頭と触角から殻口へ。最後に足を畳み、面の法線に沿って殻も下ろす。
  float retract = 1.0 - iAnim.y;
  float lead = smoothstep(0.035, 0.09, p.z);
  p = mix(p, vec3(0.004, 0.043, 0.013), inn * (0.96 + 0.48 * lead * iAnim.y));
  p.y -= 0.011 * retract;
  p.x += sin(iAnim.x + p.z * 30.0) * 0.004 * aMisc.x * iAnim.y * step(0.1, p.z);
#elif defined(SOFTBODY)
  // トビケラ・カゲロウの幼虫・プラナリア：頭から尾へ伝わる横のくねり（尾ほど大きい）。STRETCH は伸び縮み（iAnim.y：−1 … 1）
#ifdef REGEN
  // 切れ端（2026-12-02）：失った側（切り口 z = 0 から先）を切り口へ縮めておき、再生が進むにつれて伸ばす（頭なら矢じりの頭と眼点が
  // だんだん出てくる）。体の見える所の中ほどが原点に来るよう、残った側へ寄せる。再生中の所は淡い色（再生芽）
  float rg = 0.0;
  if (iRegen.x != 0.0) {
    if (p.z * iRegen.x > 0.0) {
      p.z *= mix(0.06, 1.0, iRegen.y);
      p.x *= mix(0.55, 1.0, iRegen.y);
      rg = 1.0 - iRegen.y;
    }
    p.z += iRegen.x * 0.07 * (1.0 - iRegen.y);
  }
#endif
#ifdef STRETCH
  float amp = 0.003 + tail * 0.014;
  p.z *= 1.0 + iAnim.y * 0.14;
  p.x *= 1.0 - iAnim.y * 0.1;
#else
  float amp = (0.002 + tail * 0.016) * (0.4 + iAnim.y);
#endif
  // （波は頭 +z から尾 −z へ伝わる：位相は時間とともに増えるので、山の位置 z = (π/2 − 位相) / 18 が尾の側へ動く。
  //   以前は sin(位相 − z × 18) で山が尾から頭へ進み、逆向きにくねって見えた。2026-12-02）
  p.x += sin(iAnim.x + p.z * 18.0) * amp;
  n.x += cos(iAnim.x + p.z * 18.0) * tail * 0.3;
#elif defined(KIT_FISH)
  // 配布キットの魚（CreatureModel）：配布の頂点シェーダー（SWIM_BODY）をキットの座標で動かし、本編の軸へ直す。
  // iAnim.x = 1 匹ごとの値（FishActor が作る）を入れたテクスチャの行
  kitSwim(iAnim.x, p, n);
  // iAnim.y > 0.5：体の後ろ（本編の軸の z が iAnim.y − 1 より尾の側）を描かない（砂の巣穴の魚。AquaLife.updateGarden）
  if (iAnim.y > 0.5) kvClip = p.z - (iAnim.y - 1.0);
#elif defined(FISH)
  // （小魚も頭から尾へ伝わる波：SOFTBODY と同じ向き）
  float sw = sin(iAnim.x + p.z * 16.0) * (0.012 + tail * 0.05) * (0.7 + iAnim.y * 0.8);
  p.x += sw;
  n.x += cos(iAnim.x + p.z * 16.0) * tail * 0.6;
#else
#ifdef BUDDY
  // 触角（aMisc.x = 先ほど 1）：左右・上下にゆっくり揺らす（もがいている間は速く大きく）
  float aw = aMisc.x * (1.0 + iAnim.y * 1.5);
  p.x += sin(iAnim.x * 0.9 + p.z * 9.0 + sign(p.x) * 1.3) * 0.035 * aw;
  p.y += cos(iAnim.x * 0.7 + sign(p.x) * 2.1) * 0.025 * aw;
#endif
  float bob = sin(iAnim.x) * 0.006 * (1.0 - iAnim.y);
  p.y += bob * (0.5 + tail) - tail * tail * iAnim.y * 0.07 * (0.6 + 0.4 * sin(iAnim.x * 2.0));
  p.z += tail * iAnim.y * 0.035;
#endif
#ifdef BUDDY
  // 穴の口より後ろ（穴の中）を、腹を曲げる向き（−y）へ真下まで曲げる（口から 0.08 の間でなめらかに）。
  // 穴の外は引く向きへ傾いていても、穴の中の体は砂から突き出さない
  if (iTug.z > 0.001 && p.z < iTug.y) {
    float ba = iTug.z * smoothstep(0.0, 0.08, iTug.y - p.z);
    float bc = cos(ba), bs = sin(ba), bz = p.z - iTug.y;
    p.yz = vec2(p.y * bc + bz * bs, -p.y * bs + bz * bc + iTug.y);
    n.yz = vec2(n.y * bc + n.z * bs, -n.y * bs + n.z * bc);
  }
#endif
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
#if defined(NEWT) || defined(FROG)
  wp.y += footOffset * length(instanceMatrix[1].xyz);
#endif
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);
  vColor = aColor;
#if defined(BOTTOM_FISH) && !defined(NEWT) && !defined(FROG)
  if (fin) vColor = loach ? vec3(0.59,0.54,0.40) : vec3(0.42,0.47,0.43);
#endif
#ifdef REGEN
  vColor = mix(vColor, vec3(0.7, 0.62, 0.53), rg * 0.7);
  // 眼点（aMisc.x = 2）：頭の再生が 6 割を越えるまで出ない
  if (aMisc.x > 1.5 && iRegen.x > 0.5) vColor = mix(vec3(0.6, 0.52, 0.44), aColor, smoothstep(0.55, 0.8, iRegen.y));
#endif
  vMisc = vec2(1.0, 0.25);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/** 台の中の照明（LED の帯）：照明の影響を受けずに光る */
const emissiveFragment = /* glsl */ `
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
void main() { gl_FragColor = vec4(vColor * 1.2, 1.0); }
`;

/** 光る石：自ら光る結晶（照明の影響を受けず、ゆっくり明滅する）。aMisc = (明滅の位相, 明るさ) */
const glowFragment = /* glsl */ `
${LIGHTING_CHUNK}
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
void main() {
  float pulse = 0.78 + 0.22 * sin(uTime * 1.7 + vMisc.x * 6.2831);
  vec3 c = vColor * (0.6 + 0.7 * vMisc.y) * pulse * 1.2;
  c = pppWaterTint(c, vWorld);
  gl_FragColor = vec4(c, 1.0);
}
`;

/** 光る石のまわりの淡い光（加算合成の円） */
const haloVertex = /* glsl */ `
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uPxPerUnit;
varying float vA;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vA = 0.7 + 0.3 * sin(uTime * 1.7 + aPhase * 6.2831);
  gl_PointSize = clamp(aSize * uPxPerUnit / max(-mv.z, 0.05), 2.0, 90.0);
  gl_Position = projectionMatrix * mv;
}
`;
const haloFragment = /* glsl */ `
varying float vA;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  float k = pow(1.0 - r, 2.2) * vA;
  gl_FragColor = vec4(vec3(0.45, 0.95, 0.85) * k * 0.55, 1.0);
}
`;

/** 陸地の上を漂う花粉・塵（暖かい色。水中の浮遊粒子と色味を分ける） */
const pollenVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform float uPxPerUnit;
varying vec3 vColor;
void main() {
  float t = uTime;
  vec3 p = position;
  p.x += sin(t * (0.11 + aSeed.x * 0.15) + aSeed.y * 6.28) * 0.8;
  p.y += sin(t * (0.23 + aSeed.y * 0.2) + aSeed.z * 6.28) * 0.35;
  p.z += cos(t * (0.13 + aSeed.z * 0.12) + aSeed.w * 6.28) * 0.6;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float tw = pow(max(0.0, sin(t * (0.8 + aSeed.x) + aSeed.w * 31.0)), 16.0);
  vColor = mix(mix(vec3(0.95, 0.8, 0.62), vec3(0.82, 0.9, 0.6), aSeed.y), vec3(1.0, 0.98, 0.9), tw);
  gl_PointSize = clamp((0.03 + aSeed.z * 0.02) * uPxPerUnit / max(-mv.z, 0.05), 1.0, 2.0) + tw;
  gl_Position = projectionMatrix * mv;
}
`;


/** ガラス：うすい色・フレネル・斜めの映り込みの帯・水面の線（メニスカス） */
const glassVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const glassFragment = /* glsl */ `
uniform float uWaterY;
uniform float uGlassClear;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(normalize(vNormal), V)), 4.0);
  // ガラス越しに観察している間（uGlassClear = 1）は、映り込み（フレネル・斜めの帯）を弱めて中を見やすくする
  float refl = 1.0 - 0.75 * uGlassClear;
  float a = 0.05 * refl + fres * 0.4 * refl;
  vec3 col = vec3(0.78, 0.9, 0.88);
  float s = vWorld.x * 0.3 + vWorld.z * 0.3 + vWorld.y * 0.55;
  a += (smoothstep(0.93, 1.0, sin(s * 0.9)) * 0.12 + smoothstep(0.97, 1.0, sin(s * 2.6 + 1.0)) * 0.07) * refl;
  if (vWorld.y < uWaterY) {
    col = mix(col, vec3(0.32, 0.62, 0.6), 0.55);
    a += 0.05;
  }
  float line = 1.0 - smoothstep(0.0, 0.07, abs(vWorld.y - uWaterY));
  a += line * 0.45;
  col = mix(col, vec3(0.92, 1.0, 1.0), line);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.8));
}
`;


/** 浮遊粒子（水中をゆっくり漂う 1〜2 画素の点） */
const motesVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uPxPerUnit;
${LIGHTING_CHUNK}
varying vec3 vColor;
void main() {
  float t = uTime;
  float H = uWaterY - uTankMin.y - 0.3;
  vec3 p = position;
  p.y = uTankMin.y + 0.15 + mod(p.y - uTankMin.y + t * (0.03 + aSeed.x * 0.06), H);
  p.x += sin(t * (0.2 + aSeed.y * 0.3) + aSeed.z * 6.28) * 0.35;
  p.z += cos(t * (0.17 + aSeed.x * 0.25) + aSeed.w * 6.28) * 0.35;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  // ときどき光を受けてきらめく
  float tw = pow(max(0.0, sin(t * (0.5 + aSeed.y * 0.7) + aSeed.x * 40.0)), 20.0) * step(0.55, aSeed.z);
  vColor = pppWaterTint(mix(mix(vec3(0.62, 0.72, 0.62), vec3(0.9, 0.95, 0.86), aSeed.w), vec3(1.0), tw), p);
  gl_PointSize = clamp((0.025 + aSeed.z * 0.03) * uPxPerUnit / max(-mv.z, 0.05), 1.0, 2.0) + tw;
  gl_Position = projectionMatrix * mv;
}
`;



interface Bubble {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number; life: number; kind: 0 | 1; ph: number;
  /** 消える水面の高さ（水槽・濾過槽の部屋ごと） */
  top: number;
}

/** 開発用設定ボードで生成する物・生き物の、種類ごとの描く数の余裕 */
export const DEBUG_EXTRA = 32;

export class AquariumRenderer {
  /** 暗い場所でも足元を見分けるための画面補正。生態側の照度計には加えない。 */
  lowLightFloor = 0;
  /** 室内の制作表示。消灯中も足元を読めるようにする。生育用の照度は変えない。 */
  landscapeFill=false;
  /** 家の時計の夜の深さ（0 = 昼・時計の無い場面、1 = 夜）。カニから離れた部屋だけ画面補正を弱める（LIGHT_TUNE.nightRoom） */
  nightDim = 0;
  readonly renderer: THREE.WebGLRenderer;
  /** （後処理は低解像度で計算する：PixelPipeline.lowPost。RUNTIME.postLow で切り替える） */
  readonly pipeline = Object.assign(new PixelPipeline(), { lowPost: true });
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.05, 320);
  /**
   * フィールドの確認・編集（AquaFieldEditor）：null でなければ、このカメラで描く（透視投影 / 正投影。通常のカメラは使わない）。
   * frame は低解像度ターゲットの大きさ（余白込み）と画面の部分の大きさを受け取り、描くカメラと重ね描き用のカメラ（画面の部分だけ）を返す
   */
  fieldView: { frame(lowW: number, lowH: number, canvasLowW: number, canvasLowH: number): { cam: THREE.PerspectiveCamera | THREE.OrthographicCamera; overlay: THREE.Camera } } | null = null;
  /** 画面の解像度で最後に重ねて描く物（ギズモ・枠線・格子。フィールドの編集のときだけ） */
  readonly overlay = new THREE.Scene();
  /** フィールドの編集が隠す・写す・表示を切り替えるメッシュ */
  private readonly fieldMaterials: FieldMaterials;
  private readonly fieldBodyMeshes = new Map<string, THREE.Mesh>();

  fieldMesh(kind: FieldMeshKind): THREE.Mesh {
    if (kind === 'rocks' || kind === 'woods' || kind === 'stand' || kind === 'outer' || kind === 'room') return this.fieldMeshes[kind];
    return this.fieldBodyMeshes.get(kind.slice(5))!;
  }

  fieldMeshes!: Record<'terrain' | 'pebbles' | 'rocks' | 'woods' | 'frame' | 'room' | 'stand' | 'outer' | 'led', THREE.Mesh>;
  /** 共有ユニフォーム（方式 A〜F と同じもの）+ 水中表現 */
  readonly uniforms = Object.assign(createSharedUniforms(), {
    uHomeLight: { value: null as THREE.Data3DTexture | null },
    ...tankLightUniforms(),
    uHomeGridMin: { value: new THREE.Vector3() },
    uHomeGridInvSize: { value: new THREE.Vector3() },
    uHomeCell: { value: LIGHT_CELL },
    uHomeAmbient: { value: LIGHT_TUNE.ambient },
    uTankScatterPower: { value: new THREE.Vector2() },
    uHomeAmbientColor: { value: new THREE.Color() },
    uHabitatLamp: { value: new THREE.Vector4(0,0,0,0) },
    uHomeAmbientExtent: { value: new THREE.Vector4(...AMBIENT_CENTRE, 0) },
    uHomeNightDim: { value: new THREE.Vector2() },
    uWaterY: { value: TANK.waterY },
    uTankMin: { value: new THREE.Vector3(TANK.minX, TANK.floorY, TANK.minZ) },
    uTankMax: { value: new THREE.Vector3(TANK.maxX, TANK.topY, TANK.maxZ) },
    uWaterFog: { value: new THREE.Vector3(0.11, 0.34, 0.36) },
    uWaterAbsorb: { value: new THREE.Vector3(0.68, 0.9, 0.86) },
    uWaterDensity: { value: 0.062 },
    uWaterHaze: { value: 1 },
    uWaterScreen: { value: 0 },
    uCaustic: { value: 0.55 },
    uWaterAtten: { value: 0.05 },
    /** 水中の植物を揺らす水の流れの強さ */
    uCurrent: { value: 0.42 },
    /** 陸地の色味（暖かい光）と木漏れ日のまだらの強さ */
    uLandTint: { value: new THREE.Vector3(1.07, 1.02, 0.9) },
    uDapple: { value: 0.16 },
    /** 霞の上限（遠くの見通し = 1 - これ）・水面の揺らぎの強さ（見た目の調整 AquaLook） */
    uWaterFogMax: { value: 0.92 },
    uWaveAmp: { value: 1 },
    /** 濾過槽の部屋ごとの水の箱（max.y = 水面） */
    uSumpMin: { value: SUMP.chambers.map((c) => new THREE.Vector3(c.x0, SUMP.floorTop, SUMP_IN.minZ)) },
    uSumpMax: { value: SUMP.chambers.map((c) => new THREE.Vector3(c.x1, c.level, SUMP_IN.maxZ)) },
  });
  private lightRevision = -1;
  private readonly tankTextures: AquaTankLightTextures;
  private readonly cutU = { uCutaway: { value: 0 }, uCutTo: { value: new THREE.Vector3() }, uCutRange: { value: new THREE.Vector4() }, uCap: { value: 0 } };
  /** 砂（底床・掘った区画・小石・巣穴）を抜く範囲（自由追従・腕の最短で抜いている間だけ w > 0） */
  private readonly cutSandU = { value: new THREE.Vector4() };
  /** 断面を塗るときに両面を描くマテリアル（砂と、抜ける岩・流木など） */
  private capMats: THREE.ShaderMaterial[] = [];
  readonly plumbing: AquariumPlumbingFx | null;
  readonly meshScene = new THREE.Scene();
  readonly fxScene = new THREE.Scene();
  readonly alphaScene = new THREE.Scene();
  readonly surfel: SurfelRenderer;
  private readonly crabMesh: THREE.Mesh;
  private readonly lift = { uCharLift: { value: 0.22 } };
  /** カニを透かす量（AquaCamera.crabFade。x = 体・脚, y = 鋏） */
  private readonly crabFadeU = { value: new THREE.Vector2() };
  /** ソフトシェルの色（rgb）と強さ（w）。main が毎フレーム決める */
  readonly crabSoftU = { value: new THREE.Vector4(1, 1, 1, 0) };
  /** 操作しているカニの体色（甲羅・ハサミ・歩脚。main が個体ごとに書く：setPal） */
  readonly crabPalU = { value: palVecs(null) };
  /** ガラスの映り込みを弱める量（ガラス越しのカメラで 1。なめらかに切り替える） */
  private readonly glassClearU = { value: 0 };
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly waterPass: AquaWaterPass;
  private readonly fallMat: THREE.ShaderMaterial;
  private readonly shafts: AquaShafts;
  private readonly bubbles: Bubble[] = [];
  private readonly bubbleGeo: THREE.BufferGeometry;
  private readonly maxBubbles = 720;
  /**
   * 小魚の束：種ごとに 1 つ（同じ水槽に同居する別種の群れ AquaPopulation.FishGroup。2026-12-14）。最初が水槽の小魚の種（標準はメダカ）。
   * 模型が読めなかった種は従来の形。個体の大きさは AquaLife.fishSize（種の倍率 × 個体差）
   */
  private readonly fishBatches: { species: SwimSpecies; mesh: THREE.InstancedMesh; model?: CreatureModel; n: number }[] = [];
  /**
   * 模型を読んでいない種が描かれた（開発用の生成・生き物検証場の種の切り替え・後から足した水槽など）。
   * main が読み込み、attachFishModel / attachBottomKit で差し込む（読むまでは旧の形）。起動時に居なかった種も同じ経路
   */
  readonly kitWanted = new Set<SwimSpecies | 'loach'>();
  private fishTri?: TriMesh;
  /** 別の水槽（比較用水槽など）：小魚を主水槽と同じ束で描く */
  private tankFish: readonly TankInstance[] = [];
  /** 底魚を配布キットの魚で描く種（ドジョウ）と、速さ・曲がる速さを出すための前のフレームの位置と向き */
  private readonly bottomKit = new Map<BottomKind, CreatureModel>();
  private readonly bottomPrev = new WeakMap<object, [number, number, number]>();
  /** エビの模型（標準：配布のレッドビーを個体ごとに。?redbee=off で旧模型）と、渡す状態の入れ物 */
  private shrimpHerd?: KitShrimpHerd;
  private readonly herdList: HerdShrimp[] = [];
  private readonly shrimpMesh: THREE.InstancedMesh;
  /** 最初の仲間（スナモグリ）の体（1 個のインスタンス）と、その巣穴 */
  private readonly buddyMesh: THREE.InstancedMesh | null = null;
  private readonly buddy: BuddySystem | null = null;
  /** ゴカイ（AquaWorm。体の頂点を毎フレーム作り直す） */
  readonly worms: WormView | null = null;
  /** 淡水の小さな生き物（AquaFresh）：トビケラの巣・幼虫・カゲロウの幼虫・カワニナ・プラナリア */
  private readonly fresh: { sys: FreshLife; caseM: THREE.InstancedMesh; larva: THREE.InstancedMesh; mayfly: THREE.InstancedMesh; snail: THREE.InstancedMesh; plan: THREE.InstancedMesh } | null = null;
  private burrowObj: THREE.Mesh | null = null;
  /** 挟める物（AquaGrab）と、種類ごとのインスタンスの束 */
  private readonly props: PropSystem | null = null;
  private readonly propMeshes: { mesh: THREE.InstancedMesh; list: Prop[]; kind: PropKind }[] = [];
  /** 開発用設定ボードで生成した物（種類ごとの束の後ろに足して描く。DEBUG_EXTRA 個まで） */
  debugProps: readonly Prop[] = [];
  /** 遊びの中で後から出る物（食べ終えたカワニナの空の殻。AquaFresh.shells）。数は出す側が抑える */
  extraProps: readonly Prop[] = [];
  /** いまのカニのメッシュ（三角形）と、それを作った大きさ（抜け殻の描画に写す） */
  private crabTri: TriMesh;
  crabMeshScale = 1;
  /** 抜け殻の描画（挟める物 'molt' ごと）と、読み込んだ殻に使う姿勢（カニが立ち止まっているときに写しておく） */
  private readonly shedViews = new Map<Prop, { mesh: THREE.Mesh; gScale: number; off: number; open: THREE.Vector4 }>();
  private idleShed: { bones: THREE.Matrix4[]; gScale: number; off: number; tri: TriMesh } | null = null;
  private idleShedT = 0;
  /** 脱皮の途中は立ち止まった姿勢を写さない（main が決める） */
  shedCapture = true;
  /** 部位欠損（AquaLimbs）：描かないカニのボーンの印（ビット。main が毎フレーム書く） */
  crabMiss = 0;
  private readonly maskBones: THREE.Matrix4[] = [];
  /** 切り離した部位（挟める物 'limb' ごと）：カニのメッシュの、その部位のボーンだけを描く。off = 物の中心（根の座標） */
  private readonly limbViews = new Map<Prop, { mesh: THREE.Mesh; off: THREE.Vector3; bones: THREE.Matrix4[] }>();
  /** 開発・自動検証用のカメラの位置と注視点（null = 通常） */
  debugPose: { pos: [number, number, number]; target: [number, number, number] } | null = null;
  private readonly springs: { pos: [number, number, number]; scale: number; t: number }[] = [];
  private pearlT = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q4 = new THREE.Quaternion();
  private readonly e4 = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly v4 = new THREE.Vector3();
  private readonly s4 = new THREE.Vector3(1, 1, 1);
  private readonly life: AquaLife;
  private readonly frogs: FrogLife;
  private readonly frogMesh: THREE.InstancedMesh;
  private readonly newts: NewtLife;
  private readonly newtMesh: THREE.InstancedMesh;
  private newtRig?: NewtRig;
  /** テナガエビ（配布の骨つきの tenaga を個体ごとに。居る時に main が読んで attachTenaga で差し込む） */
  private tenagaHerd?: KitShrimpHerd;
  private tenagaLife?: TenagaLife;
  private readonly tenagaList: HerdShrimp[] = [];
  /** ヤドカリ（部位ごとのインスタンス。居る時に作る）。体は背負った殻の口から決める（殻は挟める物として描く） */
  private hermitLife?: HermitLife;
  private hermitMeshes?: Record<HermitPart, THREE.InstancedMesh>;
  /** 群れを読んだ時の体長（世界の単位。個体の倍率 = 今の大きさ ÷ これ） */
  private tenagaLen = 1;
  private readonly bottomLife: BottomFishLife;
  private readonly bottomMeshes = new Map<BottomKind, THREE.InstancedMesh>();
  private bubbleMat!: THREE.ShaderMaterial;
  private mouthT = 2;
  private fallSprayT = 0;
  private fallBubbleT = 0;
  private summitSprayT = 0;
  /** 滝の帯（幅を変えたら作り直す） */
  private fallMesh: THREE.Mesh | null = null;
  private fallBuiltW = -1;
  private rippleSlot = 0;
  private swimmerSlot = 0;
  private frogDraw = new WeakMap<Frog, { x:number; y:number; z:number; heading:number; pitch:number;
    relax:number; extend:number; reach:number; trail:number; afloat:number }>();
  private readonly zero = new THREE.Vector2();
  readonly stats = { tris: 0, surfels: 0, bubbles: 0, passes: 0 };
  /**
   * 描画のパスを丸ごと描かない（開発用：負荷の比較 AquaLoadCompare だけが使う。ふだんはすべて false）。
   * surfel = 水草・葉の円盤・fx = 泡・砂煙り・漂う粒などの効果・alpha = 水面・ガラス・光の筋などの半透明
   */
  readonly passOff = { surfel: false, fx: false, alpha: false };
  /** 水槽の水面（負荷の比較で隠す） */
  waterMesh: THREE.Mesh | null = null;
  /** 起動時の三角形の数（穴掘りで増減する分は digFx.stats から足す） */
  private baseTris = 0;
  readonly digFx: AquariumDigFx;
  /** 砂煙り・濁り（AquaStir の攪拌を描く。2026-12-04） */
  readonly siltFx: AquaSiltFx;
  readonly comparison = new AquaRenderCompare(this.uniforms);
  measureComparison=false;
  readonly compareStats: { method: number; silt: number; cpu: number; calls: number; tris: number; points: number; samples: number; converted: number; ready: boolean }[] = [];
  /** 景色の小石・発見物の貝殻のメッシュ（AquaDecor が挟んだ物の頂点を書き換える） */
  readonly decorGeo: { pebbles: THREE.BufferGeometry; finds: THREE.BufferGeometry };
  /** 描画中の円盤の割合（0..1。間引きで軽くする） */
  surfelDensity = 1;
  /**
   * 描画の負荷の設定（2026-11-29。main が画質の段階・開発用設定ボードから書く）：
   * - dprCap：画面へ出す解像度の上限（端末の画素倍率をこれで頭打ち。ドット絵は低解像度で描いてから拡大するので、見た目のドットの大きさは
   *   変わらない。後処理を画面の全画素で描く負荷が減る。iPhone の 3 倍 → 1 倍で 1/9）
   * - fx：水中の効果（2 = すべて・1 = 光の筋なし・0 = 光の筋・漂う粒・花粉・発見物の光の輪なし）
   * - particles：泡・しぶきの量（湧く間隔と上限の倍率。0.25〜1）
   * - hideBody：一人称の視点で、自分の胴体・脚・口を描かない（左右の腕と鋏・挟んだ物は描く）
   */
  dprCap = 3;
  fx = 2;
  particles = 1;
  hideBody = false;
  /** 一人称の視点の近い切り取り面（鋏が目の前に来ても消えない） */
  near = 0.05;
  private readonly fxObjs: { motes?: THREE.Object3D; pollen?: THREE.Object3D; halos?: THREE.Object3D } = {};
  /** 胴体・脚を描かないときのボーン（鋏のボーンだけ写す。ほかは 0 = 1 点に縮めて見えない） */
  private readonly bodyHidden: THREE.Matrix4[] = [];
  private readonly bonesU: { value: THREE.Matrix4[] };
  /** SurfelRenderer に渡す人型のリグ（キャラクターを持たないので使われない） */
  private readonly noRig = new CharacterRig();
  /**
   * 規模に依存しにくい描画（AquaScale。2026-12-05）：描くカメラの情報・区画に分けた静的なメッシュ（岩・流木・台）・
   * インスタンスの束の詳細度・ボーンで動かすメッシュ（ほかのカニ）の詳細度
   */
  readonly scaleView = new ScaleView();
  plantVisibility?:(view:ScaleView,editing:boolean)=>void;
  mediaVisibility?:(view:ScaleView,editing:boolean)=>void;
  tanks: AquaTankView | null = null;

  attachTanks(space: TankSpace, fish: TriMesh, shrimp: TriMesh) {
    this.tanks = new AquaTankView(space, triGeometry, this.meshScene, this.alphaScene, this.meshMaterial(false), triGeometry(fish), triGeometry(shrimp));
  }
  readonly cellSets: MeshCells[] = [];
  private readonly instLods: InstLod[] = [];
  private readonly instLodSpecs: { im: THREE.InstancedMesh; lods: TriMesh[]; base: TriMesh; done?: boolean }[] = [];
  private readonly bonedLods = new Map<THREE.Mesh, { tris: TriMesh[]; detail: number[]; level: number; held: Set<TriMesh> }>();
  private baseGeos!: Record<'rocks' | 'woods', THREE.BufferGeometry>;
  private baseLods!: AquariumMeshes['lods'];

  /**
   * 遠くで使う粗い形を差し込む（起動の後に少しずつ。起動の時間を延ばさない）：岩・流木を物ごとの区画（段 0・1）に分ける
   */
  attachFieldBodyLod(id: string, tri: TriMesh) {
    const lod = this.bonedLods.get(this.fieldBodyMeshes.get(id)!);
    if (!lod || tri.triCount === 0 || tri.triCount >= lod.tris[0].triCount) return;
    lod.tris.push(tri);
    lod.detail.push(meanEdge(tri));
  }

  private readonly bodyOrigin = new THREE.Vector3();
  private readonly bodyIdentity = new THREE.Matrix4();
  private readonly bodyOne = new THREE.Vector3(1, 1, 1);

  addFractureMesh(id: string, fine: TriMesh, coarse: TriMesh, home: V3, center: V3, template: boolean) {
    const mat = this.meshMaterial(false, { FRACTURE: '', OCCLUDER_CUT: '' });
    mat.uniforms.uFractureOrigin = { value: this.bodyOrigin.clone().set(home[0] - center[0], home[1] - center[1], home[2] - center[2]) };
    mat.uniforms.uFracturePlane = { value: new THREE.Vector4() };
    mat.uniforms.uFracturePoint = { value: new THREE.Vector4() };
    mat.uniforms.uFractureGrain = { value: new THREE.Vector2() };
    const mesh = new THREE.Mesh(this.acquireGeo(fine), mat);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.userData = { tri: fine, fracture: true, template, center, compareCommon: true };
    this.fieldBodyMeshes.set(id, mesh);
    this.meshScene.add(mesh);
    const tris = coarse.triCount > 0 && coarse.triCount < fine.triCount ? [fine, coarse] : [fine];
    this.bonedLods.set(mesh, { tris, detail: tris.map(meanEdge), level: 0, held: new Set([fine]) });
    this.stats.tris += fine.triCount;
  }

  removeFractureMesh(id: string) {
    const mesh = this.fieldBodyMeshes.get(id);
    if (!mesh || mesh.userData.template) return;
    this.fieldBodyMeshes.delete(id);
    this.removeBonedMesh(mesh);
  }

  setFractureStrain(id: string, strain?: FractureStrain) {
    const mesh = this.fieldBodyMeshes.get(id);
    if (!mesh) return;
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    if (!strain) {
      u.uFracturePoint.value.w = 0;
      return;
    }
    const { cut, point, amount } = strain, c = mesh.userData.center as V3;
    u.uFracturePoint.value.set(point[0] + c[0], point[1] + c[1], point[2] + c[2], Math.min(1, amount));
    u.uFracturePlane.value.set(...cut.n, cut.d);
    u.uFractureGrain.value.set(cut.rough, cut.seed);
  }

  /** 描画と苔の区画に同じ剛体変換を掛ける。エディターでは登録済みの配置を表示する。 */
  updateFieldBodies(editing: boolean, alpha = 1) {
    for (const [id, mesh] of this.fieldBodyMeshes) {
      const body = this.props?.fieldBodies.get(id);
      if (mesh.userData.fracture) {
        mesh.visible = editing ? mesh.userData.template : !!body;
        if (editing) (mesh.material as THREE.ShaderMaterial).uniforms.uFracturePoint.value.w = 0;
      } else if (body) mesh.visible = this.fieldMeshes[body.field!.material === 'rock' ? 'rocks' : 'woods'].visible;
      if (!mesh.visible || (!body && !editing)) continue;
      if (editing) {
        mesh.matrix.copy(this.bodyIdentity);
        const lod = this.bonedLods.get(mesh)!;
        mesh.geometry = this.geoCache.get(lod.tris[0])!.geo;
        lod.level = 0;
      } else if (body) {
        this.propPose(body,alpha);
        this.bodyOrigin.set(...body.home).applyQuaternion(this.q4).negate();
        this.bodyOrigin.add(this.v4);
        mesh.matrix.compose(this.bodyOrigin, this.q4, this.bodyOne);
      }
      mesh.updateMatrixWorld(true);
      const attachment = this.surfel.attachedCells.get(id);
      if (attachment) {
        attachment.cell.mesh.matrix.copy(mesh.matrix);
        attachment.cell.mesh.updateMatrixWorld(true);
        attachment.cell.box.copy(attachment.original).applyMatrix4(mesh.matrix);
      }
    }
  }

  attachFieldLod(k: 'rocks' | 'woods', L1: { mesh: TriMesh; groups: { i0: number; n: number }[]; detail: number }) {
    if (this.cellSets.some((c) => c.name === k)) return;
    const L0 = this.baseLods[k][0];
    const cs = new MeshCells(this.fieldMeshes[k], [{ geo: this.baseGeos[k], groups: L0.groups, detail: L0.detail }, { geo: triGeometry(L1.mesh), groups: L1.groups, detail: L1.detail }], 6, 8, k);
    this.cellSets.unshift(cs);
    this.meshScene.add(cs.group);
  }
  /** 小さな生き物・挟める物の束に粗い形の束を付ける（base = 元の形） */
  attachInstLods(inst: Map<TriMesh, TriMesh[]>) {
    for (const sp of this.instLodSpecs) if (!sp.done) sp.lods = inst.get(sp.base) ?? [];
    this.finishInstLods();
  }

  /** ボーンで動かすメッシュに、あとから粗い形を付ける（起動時からいるほかのカニ） */
  setBonedLods(mesh: THREE.Mesh, lods: TriMesh[]) {
    const b = this.bonedLods.get(mesh);
    if (!b || b.tris.length > 1) return;
    b.tris = [b.tris[0], ...lods];
    b.detail = b.tris.map(meanEdge);
  }

  constructor(
    canvas: HTMLCanvasElement,
    private readonly world: AquariumWorld,
    meshes: AquariumMeshes,
    crab: TriMesh,
    plants: SplatPointSet,
    private readonly rig: CrabRig,
    explore: { finds: Find[]; findsMesh: TriMesh; glowMesh: TriMesh; fishMesh: TriMesh; shrimpMesh: TriMesh; fishModel?: CreatureModel; fishModels?: Partial<Record<SwimSpecies, CreatureModel>>; loachModel?: CreatureModel; shrimpModel?: CreatureModel; life: AquaLife; tankFish?: readonly TankInstance[]; bottomLife: BottomFishLife; bottomMeshes: Record<BottomKind, TriMesh>; newts: NewtLife; newtMesh: TriMesh; newtRig?: NewtRig; frogs: FrogLife; frogMesh: TriMesh; buddy?: { sys: BuddySystem; mesh: TriMesh; burrowMesh: TriMesh }; props?: { sys: PropSystem; meshes: Record<PropKind, TriMesh> }; worms?: WormSystem; fresh?: { sys: FreshLife; meshes: Record<'case' | 'caddis' | 'mayfly' | 'snail' | 'planaria', TriMesh>; cap: Record<'case' | 'caddis' | 'mayfly' | 'snail' | 'planaria', number> } },
    dig: { light: LightGrid; plantAnchors: Float32Array; plantOwners: ReadonlyMap<number, string> },
    private readonly lighting: AquaLighting,
  ) {
    this.bonesU = { value: rig.bones };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.autoClear = false;
    const u = this.uniforms;
    const texture = new THREE.Data3DTexture(lighting.data, ...lighting.size);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    u.uHomeLight.value = texture;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.tankTextures = new AquaTankLightTextures(u,gl.getParameter(gl.MAX_3D_TEXTURE_SIZE),this.renderer.capabilities.maxTextureSize);
    this.tankTextures.update(lighting);
    u.uHomeGridMin.value.set(...lighting.min);
    u.uHomeGridInvSize.value.set(...lighting.size.map(s => 1/(s*LIGHT_CELL)) as [number, number, number]);
    u.uSunDir.value.set(...LAMP_DIR);
    u.uSunColor.value.setRGB(0.95, 0.9, 0.78);
    u.uSkyColor.value.setRGB(0.72, 0.8, 0.86);
    u.uGroundColor.value.setRGB(0.36, 0.33, 0.29);
    u.uFogStrength.value = 0; // 既存の霞・島の下の靄は使わない（水中の霞は WATER_CHUNK）
    u.uWindDir.value.set(0.85, 0.5).normalize();
    // 背景（深度の無い所）は部屋の暗い色（部屋の箱で囲むので通常は見えない）
    this.pipeline.post.uniforms.uSkyTop.value.set('#3a3230');
    this.pipeline.post.uniforms.uSkyHorizon.value.set('#5c4f47');

    // E 側
    // 砂も、自由追従・腕の最短で抜いている間だけ抜く（範囲は cutSandU。ふだんは w = 0）
    const worldMat = this.meshMaterial(false, { OCCLUDER_CUT: '' });
    worldMat.uniforms.uCutRange = this.cutSandU;
    // 薄い物を越えたカメラが手前を抜く物（岩・流木・枠・部屋の家具・台と濾過槽の中身）。砂・小石・発見物は抜かない
    const cutMat = this.meshMaterial(false, { OCCLUDER_CUT: '' });
    if(ARCHIVE){
      worldMat.defines.ARCHIVE_BED='';
      cutMat.defines.ARCHIVE_ROCK='';
    }
    this.capMats = [worldMat, cutMat];
    const cuttable = new Set([meshes.rocks, meshes.woods, meshes.frame, meshes.room, meshes.stand]);
    const geos = new Map<TriMesh, THREE.BufferGeometry>();
    const tmesh = new Map<TriMesh, THREE.Mesh>();
    for (const m of [meshes.terrain, meshes.pebbles, meshes.rocks, meshes.woods, meshes.frame, meshes.room, meshes.stand, explore.findsMesh]) {
      const geo = triGeometry(m);
      geos.set(m, geo);
      const mesh = new THREE.Mesh(geo, cuttable.has(m) ? cutMat : worldMat);
      mesh.frustumCulled = false;
      this.meshScene.add(mesh);
      tmesh.set(m, mesh);
      this.stats.tris += m.triCount;
    }
    const partMat=ARCHIVE?this.meshMaterial(false,{OCCLUDER_CUT:''}):cutMat;
    for (const [id, tri] of meshes.fieldBodies) {
      const mesh = new THREE.Mesh(this.acquireGeo(tri), partMat);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.userData.compareCommon = true;
      this.fieldBodyMeshes.set(id, mesh);
      this.meshScene.add(mesh);
      this.bonedLods.set(mesh, { tris: [tri], detail: [meanEdge(tri)], level: 0, held: new Set([tri]) });
      this.stats.tris += tri.triCount;
    }
    this.fieldMaterials = new FieldMaterials(world.stand.props, this.fieldBodyMeshes, this.meshScene, cutMat.uniforms);
    // 穴掘りで底床の区画を隠す・小石を消すので、底床と小石は頂点番号・位置を書き換えられるようにする
    geos.get(meshes.terrain)!.getIndex()!.setUsage(THREE.DynamicDrawUsage);
    (geos.get(meshes.pebbles)!.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    // 景色の小石・発見物の貝殻を挟んで動かす（AquaDecor が頂点と法線を書き換える）
    this.decorGeo = { pebbles: geos.get(meshes.pebbles)!, finds: geos.get(explore.findsMesh)! };
    // 水槽台の外側の面（箱庭カメラで手前を透かす）と台の中の照明
    const outerMesh = new THREE.Mesh(triGeometry(meshes.cabinetOuter), this.meshMaterial(false, { CUTAWAY: '', OCCLUDER_CUT: '' }));
    const ledMesh = new THREE.Mesh(triGeometry(meshes.emissive), new THREE.ShaderMaterial({ vertexShader: meshVertex, fragmentShader: emissiveFragment }));
    for (const m of [outerMesh, ledMesh]) {
      m.frustumCulled = false;
      this.meshScene.add(m);
    }
    this.fieldMeshes = {
      terrain: tmesh.get(meshes.terrain)!, pebbles: tmesh.get(meshes.pebbles)!, rocks: tmesh.get(meshes.rocks)!, woods: tmesh.get(meshes.woods)!,
      frame: tmesh.get(meshes.frame)!, room: tmesh.get(meshes.room)!, stand: tmesh.get(meshes.stand)!, outer: outerMesh, led: ledMesh,
    };
    // 部屋の外殻は大きな遮蔽面。点群で穴を開けて別室が見えることを避け、全方式共通にする。
    this.fieldMeshes.room.userData.compareCommon = true;
    this.stats.tris += meshes.cabinetOuter.triCount + meshes.emissive.triCount;
    // 水槽台・部屋の中身（三角形ごと）を区画に分ける（通常のプレイ。編集中は元のメッシュ）。岩・流木は粗い段ができてから（attachLods）
    this.baseGeos = { rocks: geos.get(meshes.rocks)!, woods: geos.get(meshes.woods)! };
    this.baseLods = meshes.lods;
    this.cellSets.push(new MeshCells(this.fieldMeshes.stand, [{ geo: geos.get(meshes.stand)!, detail: 1 }], 12, 12, 'stand'));
    const roomCells = new MeshCells(this.fieldMeshes.room, [
      { geo: geos.get(meshes.room)!, groups: meshes.roomGroups, detail: 0 },
      { geo: triGeometry(meshes.roomFar), groups: meshes.roomFarGroups, detail: 0.42 },
    ], 32, 64, 'room', 0);
    for (const mesh of roomCells.group.children) mesh.userData.compareCommon = true;
    this.cellSets.push(roomCells);
    for (const cs of this.cellSets) this.meshScene.add(cs.group);
    // 開いた建具とベランダを通して見えるので、閉じた箱の遮蔽は登録しない。
    ZONES.length = 0;
    this.crabTri = crab;
    this.crabMesh = new THREE.Mesh(this.acquireGeo(crab), this.meshMaterial(true));
    setSurface(this.crabMesh.material as THREE.ShaderMaterial, crab);
    this.crabMesh.frustumCulled = false;
    this.crabMesh.matrixAutoUpdate = false;
    this.meshScene.add(this.crabMesh);
    this.stats.tris += crab.triCount;

    // 探索の要素：光る石・小さな生き物
    this.life = explore.life;
    this.newts = explore.newts;
    this.frogs = explore.frogs;
    this.newtMesh = this.amphibianMesh(explore.newtMesh, this.newts.animals.length, 'NEWT', NEWT_BODY, newtSkin());
    // アカハライモリの承認済み可動モデル（NewtRig）：あれば従来の形（インスタンスの束）の代わりに描く。?newt=old で従来の形
    if (explore.newtRig) this.attachNewtRig(explore.newtRig);
    this.frogMesh = this.amphibianMesh(explore.frogMesh, this.frogs.animals.length, 'FROG', FROG_BODY, frogSkin());
    this.bottomLife = explore.bottomLife;
    for (const kind of BOTTOM_KINDS) {
      const b = BOTTOM_BODY[kind];
      const cap = this.bottomLife.fish.filter(f => f.kind === kind).length + DEBUG_EXTRA;
      // ドジョウ：配布キットの dojou（2026-12-14 本編へ）。動き（潜砂・底を這う・逃げる）は AquaBottomFish のまま、体のくねりは配布の FishActor
      const kit = kind === 'loach' ? explore.loachModel : undefined;
      if (kit) {
        const mesh = this.creatureMesh(explore.bottomMeshes[kind], cap, true, {}, kit);
        mesh.count = 0;
        this.bottomMeshes.set(kind, mesh);
        this.bottomKit.set(kind, kit);
        continue;
      }
      const mesh = this.creatureMesh(explore.bottomMeshes[kind], cap, false, { BOTTOM_FISH: '' });
      const mat = mesh.material as THREE.ShaderMaterial;
      mat.uniforms.uSkin = { value: bottomSkin(kind) };
      mat.uniforms.uBody = { value: new THREE.Vector3(b.width, b.height, b.half) };
      mesh.count = 0;
      this.bottomMeshes.set(kind, mesh);
    }
    const glow = new THREE.Mesh(triGeometry(explore.glowMesh), new THREE.ShaderMaterial({ uniforms: { ...this.uniforms }, defines: { PPP_WATER: '' }, vertexShader: meshVertex, fragmentShader: glowFragment }));
    glow.frustumCulled = false;
    this.meshScene.add(glow);
    // （開発用設定ボードで生成する分の余裕 DEBUG_EXTRA を足して作り、描く数 count は毎フレーム今の数にする）
    {
      const L = explore.life, main = L.fishSpecies;
      // 別の水槽の小魚も同じ種の束へ入れる（配布キットの FishActor は束の中の番号と結び付くので、種ごとに 1 つの束）
      this.tankFish = explore.tankFish ?? [];
      const all = [{ L, f: L.fish }, ...this.tankFish.map(t => ({ L: t.life, f: t.life.fish }))];
      const kinds = [main, ...new Set(all.flatMap(a => a.f.map(f => a.L.fishKind(f))).filter(sp => sp !== main))];
      if (world.stand.lab && !kinds.includes('takahaya')) kinds.push('takahaya');
      // 読み込んだ模型の種は、今いなくても束を作る（生き物検証場や開発用の生成で後から出る魚を旧の形で描かない）
      for (const sp of Object.keys(explore.fishModels ?? {}) as SwimSpecies[]) if (!kinds.includes(sp)) kinds.push(sp);
      this.fishTri = explore.fishMesh;
      for (const sp of kinds) {
        const model = explore.fishModels?.[sp] ?? (sp === main ? explore.fishModel : undefined);
        const cap = all.reduce((n, a) => n + a.f.filter(f => a.L.fishKind(f) === sp).length, 0) + (sp === main || sp === 'takahaya' || explore.fishModels?.[sp] ? DEBUG_EXTRA : 4);
        const mesh = this.creatureMesh(explore.fishMesh, cap, true, {}, model);
        mesh.count = 0;
        this.fishBatches.push({ species: sp, mesh, model, n: 0 });
      }
    }
    // （配布のエビ herd は個体ごとに別に描く：インスタンスの束は旧の形のまま、数 0）
    this.shrimpMesh = this.creatureMesh(explore.shrimpMesh, explore.life.shrimp.length + DEBUG_EXTRA, false, {}, explore.shrimpModel?.herd ? undefined : explore.shrimpModel);
    this.shrimpMesh.count = explore.life.shrimp.length;
    const herd = explore.shrimpModel?.herd;
    if (herd) {
      // 本編の光の材質（meshFragment）で、キットの骨つきの形を描く
      herd.setMaterials((o) => this.kitMaterial(o));
      herd.floor = (x, z, y) => explore.life.floorBelow(x, z, y);
      this.meshScene.add(herd.group);
      this.shrimpHerd = herd;
      this.shrimpMesh.count = 0;
    }
    const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    this.stats.tris += explore.glowMesh.triCount + this.fishBatches.reduce((n, b) => n + tris(b.mesh.geometry) * b.mesh.instanceMatrix.count, 0) + tris(this.shrimpMesh.geometry) * explore.life.shrimp.length;
    if (explore.buddy) {
      this.buddy = explore.buddy.sys;
      this.buddyMesh = this.creatureMesh(explore.buddy.mesh, 1, false, { BUDDY: '' });
      this.buddyMesh.geometry.setAttribute('iTug', new THREE.InstancedBufferAttribute(new Float32Array(3), 3).setUsage(THREE.DynamicDrawUsage));
      const burrow = new THREE.Mesh(triGeometry(explore.buddy.burrowMesh), worldMat);
      burrow.frustumCulled = false;
      this.meshScene.add(burrow);
      this.burrowObj = burrow;
      this.stats.tris += explore.buddy.mesh.triCount + explore.buddy.burrowMesh.triCount;
    }
    // 挟める物（小石・貝殻・重い石）：種類ごとに 1 つのインスタンスの束
    if (explore.props) {
      this.props = explore.props.sys;
      for (const kind of Object.keys(explore.props.meshes) as PropKind[]) {
        const list = this.props.props.filter((p) => p.kind === kind && !p.field);
        const m = explore.props.meshes[kind];
        // （開発用設定ボードで生成する物の余裕 DEBUG_EXTRA。最初に無い種類も束を作り、数が 0 の間は描かない）
        const im = this.creatureMesh(m, list.length + DEBUG_EXTRA, false);
        im.count = list.length;
        im.visible = list.length > 0;
        // 浮かせる強さは小さな生き物より弱く（景色の小石と見分けられる程度）
        (im.material as THREE.ShaderMaterial).uniforms.uCharLift.value = 0.12;
        // iAnim = (位相 0, 動き 1)：creatureVertex の上下の揺れを止める（物は揺れない）
        const ia = im.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
        for (let i = 0; i < list.length + DEBUG_EXTRA; i++) ia.setXY(i, 0, 1);
        this.propMeshes.push({ mesh: im, list, kind });
        this.stats.tris += m.triCount * list.length;
      }
    }
    // ゴカイ：両面（触手・疣足は 1 枚の三角）、縁を明るくして半透明に見せる（WORM）
    if (explore.worms) {
      const mat = this.meshMaterial(false, { USE_LIFT: '', WORM: '' });
      mat.uniforms.uCharLift = { value: 0.12 };
      mat.side = THREE.DoubleSide;
      this.worms = new WormView(explore.worms, mat);
      this.meshScene.add(this.worms.mesh);
      this.stats.tris += this.worms.stats.tris;
    }
    if (explore.fresh) {
      const { meshes: M, cap } = explore.fresh;
      const caseM = this.creatureMesh(M.case, cap.case, false);
      (caseM.material as THREE.ShaderMaterial).uniforms.uCharLift.value = 0.08;
      this.fresh = {
        sys: explore.fresh.sys,
        caseM,
        larva: this.creatureMesh(M.caddis, cap.caddis, false, { SOFTBODY: '' }),
        mayfly: this.creatureMesh(M.mayfly, cap.mayfly, false, { SOFTBODY: '' }),
        snail: this.creatureMesh(M.snail, cap.snail, false, { SNAIL: '' }),
        plan: this.creatureMesh(M.planaria, cap.planaria, false, { SOFTBODY: '', STRETCH: '', REGEN: '' }),
      };
      this.fresh.plan.geometry.setAttribute('iRegen', new THREE.InstancedBufferAttribute(new Float32Array(cap.planaria * 2), 2).setUsage(THREE.DynamicDrawUsage));
      for (const m of [caseM, this.fresh.larva, this.fresh.mayfly, this.fresh.snail, this.fresh.plan]) m.count = 0;
    }
    for (const f of explore.finds) if (f.kind === 'spring') this.springs.push({ pos: f.pos, scale: f.scale, t: Math.random() });
    this.baseTris = this.stats.tris;

    // C 側：既存の SurfelRenderer（キャラクターは持たない = 方式 F と同じ）。水中表現だけ定義で足す
    this.surfel = new SurfelRenderer(u, this.noRig, plants, null);
    // 水草・葉の円盤を区画（横 6・縦 8）ごとの束に分ける（視野外を描かない・遠くは間引いて 1 枚を大きく。揺れ・かき分けの余裕 0.6）
    this.surfel.enableCells(6, 8, 0.6, 1500, dig.plantOwners);
    this.surfel.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m?.defines) {
        m.defines.PPP_WATER = '';
        m.defines.PPP_HOME = '';
        // 流木・岩に付いた苔も、メッシュと同じ範囲で抜く（抜かないと、抜いた流木の跡に苔だけが残ってカニを隠す）
        m.defines.OCCLUDER_CUT = '';
        m.uniforms.uCutTo = this.cutU.uCutTo;
        m.uniforms.uCutRange = this.cutU.uCutRange;
      }
    });
    // 巣穴の口を覆う植物（絨毯の水草）の円盤を消す（穴と触角が見えるように）
    if (this.buddy) {
      const [bx, , bz] = this.buddy.burrow, A = dig.plantAnchors, gone: number[] = [];
      for (let i = 0; i < A.length / 3; i++) if (Math.hypot(A[i * 3] - bx, A[i * 3 + 2] - bz) < 0.42) gone.push(i);
      if (gone.length) this.surfel.hideWorldPoints(gone);
    }
    // ゴカイの巣穴の口のまわりも（顔を出した頭と触手が見えるように。狭く）
    if (explore.worms) {
      const A = dig.plantAnchors, gone: number[] = [];
      for (const w of explore.worms.worms) for (let i = 0; i < A.length / 3; i++) if (Math.hypot(A[i * 3] - w.home[0], A[i * 3 + 2] - w.home[2]) < 0.3) gone.push(i);
      if (gone.length) this.surfel.hideWorldPoints(gone);
    }

    // 穴掘り：掘った区画のメッシュ（底床と同じマテリアル）・砂粒・照準
    this.digFx = new AquariumDigFx({
      world, light: dig.light, meshScene: this.meshScene, fxScene: this.fxScene, material: worldMat, toGeometry: triGeometry,
      terrain: { geo: geos.get(meshes.terrain)!, chunks: meshes.terrainChunks },
      pebbles: { geo: geos.get(meshes.pebbles)!, list: meshes.pebbleList },
      surfel: this.surfel, anchors: dig.plantAnchors, uniforms: u,
    });
    this.siltFx = new AquaSiltFx(world, this.fxScene, u);

    // 不透明の効果：滝・浮遊粒子・泡
    this.fallMat = new THREE.ShaderMaterial({ vertexShader: fallVertex, fragmentShader: fallFragment, uniforms: { uTime: u.uTime, uLen: { value: 4 }, uFallFx: { value: new THREE.Vector4(1, 1, 1, 0) } }, side: THREE.DoubleSide });
    if (!world.stand.lab) this.rebuildWaterfall();
    this.fxObjs.motes = this.buildMotes();
    this.fxScene.add(this.fxObjs.motes);
    this.bubbleGeo = new THREE.BufferGeometry();
    this.bubbleGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.maxBubbles * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.bubbleGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(this.maxBubbles), 1).setUsage(THREE.DynamicDrawUsage));
    this.bubbleGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(this.maxBubbles), 1).setUsage(THREE.DynamicDrawUsage));
    this.bubbleMat = new THREE.ShaderMaterial({ vertexShader: bubbleVertex, fragmentShader: bubbleFragment, uniforms: { ...u, uMaxPx: { value: 14 } }, defines: { PPP_WATER: '' } });
    const bubblePts = new THREE.Points(this.bubbleGeo, this.bubbleMat);
    bubblePts.frustumCulled = false;
    this.fxScene.add(bubblePts);

    // 半透明：光の筋 → 水面 → ガラス
    this.shafts = new AquaShafts(world, u.uTime);
    this.alphaScene.add(this.shafts.mesh);
    const halos = this.buildHalos(explore.finds);
    halos.renderOrder = 1;
    this.alphaScene.add(halos);
    this.fxObjs.pollen = this.buildPollen();
    this.fxScene.add(this.fxObjs.pollen);
    this.fxObjs.halos = halos;
    const wf = world.waterfall;
    this.waterMat = new THREE.ShaderMaterial({
      defines: { SWIM_WAVES: SWIM_WAVE_SLOTS },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
      uniforms: {
        ...u, uSurfaceLamp: { value: 1 },
        uSwimWave: { value: Array.from({length:SWIM_WAVE_SLOTS},()=>new THREE.Vector4(0,0,-10,0)) },
        uSwimShape: { value: Array.from({length:SWIM_WAVE_SLOTS},()=>new THREE.Vector3()) },
        uRipple: { value: new THREE.Vector4(0, 0, -10, 0) }, uRipple2: { value: new THREE.Vector4(0, 0, -10, 0) },
        uFall: { value: new THREE.Vector3(wf.bottom[0], wf.bottom[2], world.stand.lab ? 0 : 0.8) },
        // 滝の着水点の波紋・乱れの強さと、泡の広がり（AquaFall の FALL_TUNE。0 なら従来どおり）
        uFallFx: { value: new THREE.Vector2(1, 0.4) },
        // エアレーション（AquaAirView）：泡の柱が水面へ着く所の泡立ち（x, z, 半径, 強さ。0 = 無し）
        uAir: { value: new THREE.Vector4(0, 0, 0.5, 0) },
        // 縦穴式の排水口：水面に丸い穴（この中は水面を描かない）
        uDrain: { value: new THREE.Vector3(world.stand.drainAxis[0], world.stand.drainAxis[1], world.stand.lab ? 0 : world.stand.mouthR) },
        uDrainRim: { value: world.stand.drainRim },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(TANK.maxX - TANK.minX, TANK.maxZ - TANK.minZ).rotateX(-Math.PI / 2), this.waterMat);
    water.position.set((TANK.minX + TANK.maxX) / 2, TANK.waterY, (TANK.minZ + TANK.maxZ) / 2);
    water.renderOrder = 2;
    this.alphaScene.add(water);
    this.waterMesh = water;
    const glassMat = new THREE.ShaderMaterial({ vertexShader: glassVertex, fragmentShader: glassFragment, uniforms: { uWaterY: u.uWaterY, uGlassClear: this.glassClearU }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const H = TANK.topY - TANK.floorY + 0.35, cy = (TANK.topY + TANK.floorY - 0.35) / 2, g = TANK.glass * 0.5;
    const W = TANK.maxX - TANK.minX, D = TANK.maxZ - TANK.minZ;
    for (const [w, x, z, ry] of [[W, 0, TANK.maxZ + g, 0], [W, 0, TANK.minZ - g, 0], [D, TANK.maxX + g, 0, Math.PI / 2], [D, TANK.minX - g, 0, Math.PI / 2]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w + TANK.glass * 2, H), glassMat);
      m.position.set(x, cy, z);
      m.rotation.y = ry;
      m.renderOrder = 3;
      if(!ARCHIVE)this.alphaScene.add(m);
    }

    // 配管・濾過槽
    this.plumbing = world.stand.lab ? null : new AquariumPlumbingFx(world, u, { fx: this.fxScene, alpha: this.alphaScene });
    this.waterPass = new AquaWaterPass(this.pipeline, [
      { min: u.uTankMin.value, max: new THREE.Vector3(TANK.maxX, TANK.waterY, TANK.maxZ), surface: water },
      ...(this.plumbing?.waterSurfaces ?? []).map((surface, i) => ({ min: u.uSumpMin.value[i], max: u.uSumpMax.value[i], surface })),
    ], u);
  }

  /** 観察窓も本編と同じ照明・材質。水槽内の霧、光の筋、足元の影、カメラの透かしだけ外す。 */
  observationMesh(frame?: THREE.BufferGeometry) {
    const portrait = !frame;
    const material = this.meshMaterial(portrait);
    delete material.defines.PPP_WATER;
    delete material.defines.PPP_HOME;
    material.uniforms.uReceiveBlob.value = 0;
    if (portrait) {
      material.uniforms.uCrabFade = { value: new THREE.Vector2() };
      material.uniforms.uBones = { value: this.crabMiss ? this.masked() : this.rig.bones };
      setSurface(material, this.crabTri);
    }
    const mesh = new THREE.Mesh(frame ?? this.crabMesh.geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  private meshMaterial(bones: boolean, extra: Record<string, string> = {}): THREE.ShaderMaterial {
    // 共有ユニフォームは同じオブジェクトを参照させる（方式 A〜F のマテリアルと同じ作り）
    const uniforms: Record<string, THREE.IUniform> = { ...this.uniforms, ...this.lift, ...this.cutU, uReceiveBlob: { value: bones ? 0 : 1 } };
    // BLOB_UP：カニの接地影は上向きの面だけ（ガラス際の断面・壁に縦の帯を落とさない）
    const defines: Record<string, string> = { PPP_WATER: '', PPP_HOME: '', BLOB_UP: '', ...extra };
    if (bones) {
      uniforms.uBones = this.bonesU;
      uniforms.uCrabFade = this.crabFadeU;
      uniforms.uCrabSoft = this.crabSoftU;
      uniforms.uCrabPal = this.crabPalU;
      defines.USE_BONES = '';
    }
    return new THREE.ShaderMaterial({ uniforms, defines, vertexShader: meshVertex, fragmentShader: meshFragment, side: THREE.FrontSide });
  }

  /** 後から読んだ小魚の模型を差し込む：その種の旧の形の束を外し、模型の束に置き換える（無ければ足す） */
  attachFishModel(sp: SwimSpecies, model: CreatureModel) {
    const i = this.fishBatches.findIndex((b) => b.species === sp);
    if (i >= 0 && this.fishBatches[i].model) return;
    const cap = GROUP_CAP;
    const mesh = this.creatureMesh(this.fishTri!, cap, true, {}, model);
    mesh.count = 0;
    const batch = { species: sp, mesh, model, n: 0 };
    if (i >= 0) {
      this.dropInstMesh(this.fishBatches[i].mesh);
      this.fishBatches[i] = batch;
    } else this.fishBatches.push(batch);
  }

  /** 後から読んだ底魚の模型（ドジョウの配布の dojou）を差し込む */
  attachBottomKit(kind: BottomKind, model: CreatureModel) {
    if (this.bottomKit.has(kind)) return;
    const old = this.bottomMeshes.get(kind);
    const cap = GROUP_CAP;
    const mesh = this.creatureMesh(this.fishTri!, cap, true, {}, model);
    mesh.count = 0;
    if (old) this.dropInstMesh(old);
    this.bottomMeshes.set(kind, mesh);
    this.bottomKit.set(kind, model);
  }

  /** インスタンスの束を外す（粗い形の束・詳細度の予定も） */
  private dropInstMesh(im: THREE.InstancedMesh) {
    const li = this.instLods.findIndex((l) => l.base === im);
    if (li >= 0) {
      for (const c of this.instLods[li].lods) {
        this.meshScene.remove(c);
        c.geometry.dispose();
        c.dispose();
      }
      this.instLods.splice(li, 1);
    }
    const si = this.instLodSpecs.findIndex((x) => x.im === im);
    if (si >= 0) this.instLodSpecs.splice(si, 1);
    this.meshScene.remove(im);
    im.geometry.dispose();
    im.dispose();
    (im.material as THREE.Material).dispose();
  }

  /** テナガエビの群れ（配布の tenaga。殻は写真の投影 KIT_SHELL_T、本編の光の材質）を差し込む */
  attachTenaga(herd: KitShrimpHerd, life: TenagaLife, length: number) {
    this.tenagaLen = length;
    if (this.tenagaHerd) return;
    herd.setMaterials((o) => this.kitMaterial(o));
    herd.floor = (x, z, y) => this.world.surfaceBelow(x, y, z);
    this.meshScene.add(herd.group);
    this.tenagaHerd = herd;
    this.tenagaLife = life;
  }

  attachHermits(life: HermitLife) { this.hermitLife = life; }

  private drawHermits() {
    const H = this.hermitLife;
    if (!H) return;
    const live = H.animals.filter((h) => H.active(h));
    if (!this.hermitMeshes) {
      if (!live.length) return;
      const tri = buildHermitParts(), cap = H.animals.length + DEBUG_EXTRA;
      const per: Record<HermitPart, number> = { body: 1, abd: 1, arm: 2, claw: 2, legA: 4, legB: 4 };
      this.hermitMeshes = Object.fromEntries((Object.keys(tri) as HermitPart[]).map((k) => {
        const im = this.creatureMesh(tri[k], cap * per[k], false);
        const ia = im.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
        for (let i = 0; i < cap * per[k]; i++) ia.setXY(i, 0, 1);
        (im.material as THREE.ShaderMaterial).uniforms.uCharLift.value = 0.12;
        return [k, im];
      })) as Record<HermitPart, THREE.InstancedMesh>;
    }
    const M = this.hermitMeshes, n: Record<HermitPart, number> = { body: 0, abd: 0, arm: 0, claw: 0, legA: 0, legB: 0 };
    const B = _hB, J = _hJ, K = _hK, q = _hq, e = _he, v = _hv;
    const put = (k: HermitPart, m: THREE.Matrix4) => {
      const cap = M[k].instanceMatrix.count;
      if (n[k] < cap) M[k].setMatrixAt(n[k]++, m);
    };
    const joint = (base: THREE.Matrix4, x: number, y: number, z: number, yaw: number, pitch: number, s = 1, out = J) =>
      out.multiplyMatrices(base, K.compose(v.set(x, y, z), q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')), _hs.setScalar(s)));
    for (const h of live) {
      // 体の向き：殻があれば殻の口と向き（殻の傾き TILT を戻す）、無ければ体の向き
      const pr = h.shell, s = h.size;
      if (pr) {
        const pq = _hq3.set(pr.q[0], pr.q[1], pr.q[2], pr.q[3]);
        const sq = _hq2.copy(pq).multiply(q.setFromAxisAngle(_hx, -TILT));
        const ap = v.set(APERTURE[0] * pr.scale, APERTURE[1] * pr.scale, APERTURE[2] * pr.scale).applyQuaternion(pq);
        B.compose(_hp.set(pr.p[0] + ap.x, pr.p[1] + ap.y, pr.p[2] + ap.z), sq, _hs.setScalar(s));
        B.multiply(K.makeTranslation(0, -.02, .22));
      } else B.compose(_hp.set(h.x, h.y, h.z), q.setFromEuler(e.set(h.pitch, h.heading, 0, 'YXZ')), _hs.setScalar(s));
      const r = h.retract, back = -1.25 * r;
      put('body', joint(B, 0, -.05 * r, back, 0, 0));
      if (h.bare > .3) put('abd', joint(B, 0, 0, back, 0, 0));
      // 鋏：右（−x）が大きい。引っ込むと大きい鋏で殻の口をふさぐ。調べる時は前・下へ伸ばして口を探る
      for (const side of [-1, 1]) {
        const big = side < 0, k = big ? CLAW_R : CLAW_L, j = HERMIT_JOINTS.arm[big ? 0 : 1];
        const probe = h.probe * (big ? .6 : 1);
        const armYaw = -side * (.25 - .15 * probe) - side * .5 * r, armPitch = .35 + .45 * probe - .2 * r;
        joint(B, side * Math.abs(j[0]), j[1], j[2] + back * (big ? .62 : .9), armYaw, armPitch, k, J);
        put('arm', J);
        put('claw', _hC.copy(J).multiply(K.compose(v.set(0, 0, .55), q.setFromEuler(e.set(-.25 + .2 * probe + .5 * r, side * (.7 - .5 * probe) * (1 - .4 * r), 0, 'YXZ')), _hs.setScalar(1))));
      }
      // 歩脚：左右 2 対。歩くと交互に振る（同じ側の前後・左右で半周期ずらす）
      const walk = h.activity < 0 ? 1 : 0;
      for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
        const [jx, jy, jz] = HERMIT_JOINTS.legs[i], ph = h.phase + i * Math.PI + (side > 0 ? Math.PI / 2 : 0);
        const swing = walk * .28 * Math.sin(ph), lift = walk * Math.max(0, Math.cos(ph)) * .25;
        joint(B, side * jx, jy, jz + back, side * (i ? 1.75 : 1.05) + swing, -.35 - lift - .5 * r, 1, J);
        put('legA', J);
        put('legB', _hC.copy(J).multiply(K.compose(v.set(0, 0, .75), q.setFromEuler(e.set(1.17 - .3 * lift + .4 * r, 0, 0, 'YXZ')), _hs.setScalar(1))));
      }
    }
    for (const k of Object.keys(M) as HermitPart[]) {
      M[k].count = n[k];
      M[k].visible = n[k] > 0;
      M[k].instanceMatrix.needsUpdate = true;
    }
  }

  private drawTenaga(dt: number) {
    const herd = this.tenagaHerd, T = this.tenagaLife;
    if (!herd || !T) return;
    const hl = this.tenagaList;
    hl.length = T.animals.length;
    T.animals.forEach((f, i) => {
      const h = (hl[i] ??= { x: 0, y: 0, z: 0, heading: 0, state: 'idle', airborne: false, scale: 0 });
      // 胴の中心 f.y から立ち姿の底（配布の形は胴の中心を底から体長の 0.2 上に置く）へ
      h.x = f.x; h.y = f.y - TENAGA_BODY.clearance * f.size; h.z = f.z; h.heading = f.heading;
      const moving = f.state === 'walk' || f.state === 'forage' || ((f.state === 'hide' || f.state === 'spar') && f.activity < 0);
      h.state = f.held || f.state === 'flip' ? 'dart' : moving ? 'walk' : 'idle';
      h.airborne = f.held || !f.contact.planted;
      h.threat = f.held ? 0 : f.threat;
      h.reach = f.held ? undefined : f.reach;
      h.pinch = f.pinch;
      h.scale = T.active(f) ? f.size / this.tenagaLen : 0;
    });
    herd.update(dt, hl);
  }

  attachNewtRig(rig: NewtRig) {
    if (this.newtRig) return;
    this.newtRig = rig;
    rig.setMaterial((o) => this.kitMaterial(o));
    this.meshScene.add(rig.group);
  }

  kitMaterial(o: Parameters<KitMaterialMaker>[0]): THREE.Material {
    return new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uCharLift: { value: 0.14 }, uReceiveBlob: { value: 0 }, ...o.uniforms },
      defines: { PPP_WATER: '', PPP_HOME: '', USE_LIFT: '', KIT_SHRIMP: '', ...o.defines },
      vertexShader: o.vertex ?? KIT_SHRIMP_VERT,
      fragmentShader: meshFragment,
      vertexColors: !!o.vertexColors,
      side: o.side ?? THREE.FrontSide,
    });
  }

  private amphibianMesh(base: TriMesh, natural: number, species: string, body: typeof NEWT_BODY, skin: THREE.Texture) {
    const capacity = natural + DEBUG_EXTRA;
    const mesh = this.creatureMesh(base, capacity, false, { BOTTOM_FISH: '', [species]: '' });
    mesh.geometry.setAttribute('iMarking', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1));
    mesh.geometry.setAttribute('iFootY',
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
    if(species==='FROG') mesh.geometry.setAttribute('iFrogPose',
      new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(THREE.DynamicDrawUsage));
    const mat = mesh.material as THREE.ShaderMaterial;
    mat.uniforms.uSkin = { value: skin };
    mat.uniforms.uBody = { value: new THREE.Vector3(body.width,body.height,body.half) };
    mesh.count = 0;
    return mesh;
  }

  private creatureMesh(m: TriMesh, count: number, fish: boolean, extra: Record<string, string> = {}, model?: CreatureModel): THREE.InstancedMesh {
    const g = model?.geo ?? triGeometry(m);
    g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uCharLift: { value: 0.14 }, uReceiveBlob: { value: 0 }, ...(model?.uniforms ?? {}) },
      defines: { PPP_WATER: '', PPP_HOME: '', USE_LIFT: '', ...(fish ? { FISH: '' } : {}), ...extra, ...(model ? { [model.define]: '' } : {}) },
      vertexShader: model ? creatureVertex.replace('// @MODEL', model.glsl) : creatureVertex,
      fragmentShader: meshFragment,
      side: model?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    const im = new THREE.InstancedMesh(g, mat, count);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    this.meshScene.add(im);
    if (model?.geo) {
      // 形が glb のとき：粗い形（キットの _lo）も読み込み済み。同じ材質・同じインスタンスの属性で、すぐに束を作る
      const k = model.geoScale ?? 1;
      if (model.lo?.length) this.instLods.push(new InstLod(im, model.lo.map((lg) => this.coarseInst(im, lg)), [g, ...model.lo].map((x) => geoEdge(x) * k), instRadius(im, k) + (k !== 1 ? 0.05 : 0)));
      return im;
    }
    // 粗い形ができたら、描く直前に遠い個体を移す束を作る（属性が揃ってから：attachLods → finishInstLods）
    this.instLodSpecs.push({ im, lods: [], base: m });
    return im;
  }

  /** 粗い形の束：元の束と同じ材質で、インスタンスの属性（iAnim など）は同じ大きさの入れ物を持つ（InstLod が写す） */
  private coarseInst(im: THREE.InstancedMesh, g: THREE.BufferGeometry): THREE.InstancedMesh {
    const cap = im.instanceMatrix.count;
    for (const [k, a] of Object.entries(im.geometry.attributes)) {
      const ia = a as THREE.InstancedBufferAttribute;
      if (!ia.isInstancedBufferAttribute) continue;
      g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(cap * ia.itemSize), ia.itemSize).setUsage(THREE.DynamicDrawUsage));
    }
    const c = new THREE.InstancedMesh(g, im.material, cap);
    c.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    c.frustumCulled = false;
    this.meshScene.add(c);
    return c;
  }

  /** インスタンスの束の詳細度（粗い形の束は元の束と同じ材質・同じインスタンスの属性を持つ） */
  private finishInstLods() {
    for (const sp of this.instLodSpecs) {
      const { im, lods, base } = sp;
      if (!lods.length || sp.done) continue;
      sp.done = true;
      const coarse = lods.map((t) => this.coarseInst(im, triGeometry(t)));
      // 段の細かさ：三角形の辺の平均。見た目の細かさが三角形より粗い形（色の模様・形の段で作った簡易形）は、その値を持てる（lodDetail）
      this.instLods.push(new InstLod(im, coarse, [base, ...lods].map((t) => Math.max(meanEdge(t), (t as { lodDetail?: number }).lodDetail ?? 0)), instRadius(im)));
    }
    this.instLodSpecs.length = 0;
  }

  private readonly bx = new THREE.Vector3();
  private readonly by = new THREE.Vector3();
  private readonly bz = new THREE.Vector3();

  /** 1 個のインスタンス：位置・上（面の法線）・前・大きさ・動き（位相・強さ） */
  private putBasis(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, up: readonly number[], fw: readonly number[], s: number, ph: number, act: number) {
    this.by.set(up[0], up[1], up[2]);
    this.bz.set(fw[0], fw[1], fw[2]);
    this.bx.crossVectors(this.by, this.bz).normalize();
    this.bz.crossVectors(this.bx, this.by);
    this.m4.makeBasis(this.bx.multiplyScalar(s), this.by.multiplyScalar(s), this.bz.multiplyScalar(s));
    this.m4.setPosition(x, y, z);
    m.setMatrixAt(i, this.m4);
    (m.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute).setXY(i, ph, act);
  }

  /** 淡水の小さな生き物（見えていない個体は描かない：数を詰める） */
  private updateFresh() {
    const F = this.fresh;
    if (!F) return;
    const S = F.sys;
    let n = 0;
    for (const cs of S.cases) if (S.caseActive(cs) && n < F.caseM.instanceMatrix.count) this.putBasis(F.caseM, n++, cs.c[0], cs.c[1], cs.c[2], cs.n, cs.axis, CREATURE_SIZE.caddis, 0, 1);
    F.caseM.count = n;
    const fill = (m: THREE.InstancedMesh, list: readonly Critter[], act: (c: Critter) => number, scale: (c: Critter) => number = () => 1) => {
      let k = 0;
      for (const c of list) {
        if (!S.active(c) || k >= m.instanceMatrix.count) continue;
        // （カワニナは中身だけ食べる：殻は小さくならない。食べ終えたら空の殻が物として出る）
        const s = freshEatenScale(c) * scale(c) * CREATURE_SIZE[c.kind];
        if (s <= 0) continue;
        this.putBasis(m, k++, c.x, c.y, c.z, c.n, c.f, s, c.phase, act(c));
      }
      m.count = k;
      m.visible = k > 0;
      m.instanceMatrix.needsUpdate = true;
      (m.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute).needsUpdate = true;
    };
    F.caseM.visible = n > 0;
    F.caseM.instanceMatrix.needsUpdate = true;
    (F.caseM.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute).needsUpdate = true;
    fill(F.larva, S.larvae, (c) => (c.eat ? 0 : c.act));
    fill(F.mayfly, S.mayflies, (c) => (c.eat ? 0 : c.act));
    // （食べられている間は、出ている体が食べた分だけ引っ込んで見える）
    fill(F.snail, S.snails, (c) => (c.eat ? c.eat.left * 0.8 : c.out));
    fill(F.plan, S.planaria, (c) => (c.eat ? 0 : c.act), (c) => c.size * (c.fade !== undefined ? clamp(c.fade / 6, 0.3, 1) : 1));
    // 切れ端の再生（失った側・進み。fill と同じ順に詰める）
    const rgA = F.plan.geometry.getAttribute('iRegen') as THREE.InstancedBufferAttribute;
    let k = 0;
    for (const c of S.planaria) {
      if (!S.active(c) || k >= F.plan.instanceMatrix.count || freshEatenScale(c) * c.size <= 0) continue;
      rgA.setXY(k++, c.lost === 'head' ? 1 : c.lost === 'tail' ? -1 : 0, c.regen ?? 1);
    }
    rgA.needsUpdate = true;
  }

  /** 描画に渡した個体数（全LOD。遮蔽物の後ろも含む）。ボード表示時だけ数える。 */
  lifeDrawCount(kind: 'fish' | 'shrimp'): number {
    if (kind === 'shrimp' && this.shrimpHerd) return this.shrimpHerd.group.children.filter((o) => o.visible).length;
    const meshes = kind === 'fish' ? this.fishBatches.map((b) => b.mesh) : [this.shrimpMesh];
    let count = 0;
    for (const m of meshes.flatMap((mesh) => [mesh, ...(this.instLods.find((lod) => lod.base === mesh)?.lods ?? [])])) {
      if (!m.visible) continue;
      const a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const j = i * 16;
        if (Math.hypot(a[j], a[j + 1], a[j + 2]) > 1e-6) count++;
      }
    }
    return count;
  }

  private updateAmphibians<T extends Pick<Newt,'x'|'y'|'z'|'pitch'|'heading'|'held'|'phase'|'size'|'activity'|'marking'|'contact'>>(
    life: { animals: T[]; active(f:T): boolean }, mesh: THREE.InstancedMesh,
    pose?: (f:T,index:number)=>void) {
    const markings = mesh.geometry.getAttribute('iMarking') as THREE.InstancedBufferAttribute;
    const gait = mesh.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
    const feet = mesh.geometry.getAttribute('iFootY') as THREE.InstancedBufferAttribute;
    let drawn = 0;
    for (const f of life.animals) {
      if (!life.active(f)) continue;
      if(pose) pose(f,drawn);
      else {
        this.e4.set(-f.pitch, f.heading, gripRoll(f), 'YXZ');
        this.m4.compose(this.v4.set(f.x,f.y,f.z), this.q4.setFromEuler(this.e4), this.s4.setScalar(f.size));
      }
      mesh.setMatrixAt(drawn,this.m4);
      if (f.contact.planted && !f.held) feet.setXYZW(drawn, ...f.contact.feet);
      else feet.setXYZW(drawn, 0, 0, 0, 0);
      markings.setX(drawn,f.marking); gait.setXY(drawn++,f.phase,f.activity);
    }
    mesh.count = drawn;
    mesh.instanceMatrix.needsUpdate = markings.needsUpdate = gait.needsUpdate = feet.needsUpdate = true;
  }

  private updateFrogs(dt:number,time:number) {
    const pose=this.frogMesh.geometry.getAttribute('iFrogPose') as THREE.InstancedBufferAttribute;
    const follow=1-Math.exp(-dt*19), joint=1-Math.exp(-dt*16);
    this.updateAmphibians(this.frogs,this.frogMesh,(f,i)=>{
      let d=this.frogDraw.get(f);
      if(!d || Math.hypot(f.x-d.x,f.y-d.y,f.z-d.z)>f.size) {
        d={x:f.x,y:f.y,z:f.z,heading:f.heading,pitch:f.pitch,relax:f.relax,extend:f.extend,
          reach:f.reach,trail:f.trail,afloat:f.afloat};
        this.frogDraw.set(f,d);
      }
      const planted=f.contact.planted && !f.held, position=f.held || planted?1:follow;
      d.x+=(f.x-d.x)*position; d.y+=(f.y-d.y)*position; d.z+=(f.z-d.z)*position;
      d.heading+=Math.atan2(Math.sin(f.heading-d.heading),Math.cos(f.heading-d.heading))*position;
      d.pitch+=(f.pitch-d.pitch)*position;
      d.relax+=((f.held?.3:f.relax*STROKE_TUNE.floatPose)-d.relax)*joint;
      d.extend+=((f.held?.48+.45*Math.sin(f.phase):f.extend)-d.extend)*joint;
      d.reach+=(f.reach-d.reach)*joint; d.trail+=(f.trail-d.trail)*joint;
      d.afloat+=((f.held?0:f.afloat)-d.afloat)*joint;
      // Same two long waves as waterDetail.waveGrad. The body follows the swell while the nostrils stay clear.
      const w1=(.9*d.x+.4*d.z)*1.3+time*1.1, w2=(-.5*d.x+.8*d.z)*2.1+time*1.6;
      const wave=planted || f.held ? 0 : d.afloat*STROKE_TUNE.bob*Math.min(1.5,this.uniforms.uWaveAmp.value);
      const heave=wave*f.size*(.009*Math.sin(w1)+.005*Math.sin(w2));
      const roll=f.held?gripRoll(f):wave*.048*Math.cos(w2);
      this.e4.set(-d.pitch-wave*.035*Math.cos(w1),d.heading,roll,'YXZ');
      this.m4.compose(this.v4.set(d.x,d.y+heave,d.z),this.q4.setFromEuler(this.e4),this.s4.setScalar(f.size));
      if(planted) pose.setXYZW(i,0,0,0,0);
      else pose.setXYZW(i,d.relax,d.extend,d.reach,d.trail);
    });
    pose.needsUpdate=true;
  }

  private updateCreatures(crab: CrabController, dt:number, time:number) {
    if (this.newtRig) {
      // 可動版：位置・向き・くねり・四肢を骨へ（遠い個体は姿勢を作る回を間引く：共通の更新の細かさ simTier）
      this.newtRig.update(this.newts.animals, (f) => this.newts.active(f),
        (f) => [1, 2, 4][simTier(Math.hypot(f.x - crab.x, f.z - crab.z), f.held)], gripRoll, dt);
      this.newtMesh.count = 0;
    } else this.updateAmphibians(this.newts,this.newtMesh);
    this.updateFrogs(dt,time);
    for (const [kind, mesh] of this.bottomMeshes) {
      const anim = mesh.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
      let count = 0;
      const kit = this.bottomKit.get(kind), school = kit?.school;
      for (const f of this.bottomLife.fish) {
        if (f.kind !== kind || !this.bottomLife.active(f)) continue;
        if (!kit && kind === 'loach') this.kitWanted.add('loach');
        this.e4.set(-f.pitch, f.heading, 0, 'YXZ');
        this.q4.setFromEuler(this.e4);
        this.m4.compose(this.v4.set(f.x, f.y, f.z), this.q4, this.s4.setScalar(f.size));
        mesh.setMatrixAt(count, this.m4);
        if (school && count < mesh.instanceMatrix.count) {
          // 配布の FishActor へ：動いた距離から体長あたりの速さ、向きの変化から曲がる速さ、活発さを推進の強さとして渡す
          const prev = this.bottomPrev.get(f) ?? [f.x, f.z, f.heading];
          const len = (kit.length ?? CREATURE_SCALE.loach.model) * f.size, k = dt > 0 ? 1 / dt : 0;
          const turn = Math.atan2(Math.sin(f.heading - prev[2]), Math.cos(f.heading - prev[2])) * k;
          // ドジョウ：ふだんも体全体を大きくくねらせ、潜砂の間は強く速く（AquaBottomFish.LOACH_WAVE / LOACH_DIG）。潜り終えたら静か
          const wave: readonly [number, number] | undefined = kind !== 'loach' ? undefined
            : f.state === 'burrow' ? (f.dig < 1 ? [LOACH_DIG.wave, LOACH_DIG.hz] : [1, 0]) : [LOACH_WAVE.wave, LOACH_WAVE.hz];
          school.drive(count, Math.hypot(f.x - prev[0], f.z - prev[1]) * k / len, clamp(turn, -6, 6), f.activity, wave);
          prev[0] = f.x; prev[1] = f.z; prev[2] = f.heading;
          this.bottomPrev.set(f, prev);
          anim.setXY(count, count, 0);
          count++;
        } else anim.setXY(count++, f.phase, f.activity);
      }
      school?.step(dt, count);
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = anim.needsUpdate = true;
    }
    const L = this.life;
    this.shrimpMesh.count = Math.min(L.shrimp.length, this.shrimpMesh.instanceMatrix.count);
    // 食べられている生き物（AquaEat）：残りの体積に合わせて小さく、食べ終えたら消す（大きさ 0）。小魚は横に倒れる
    const eatScale = (e: { left: number; gone: boolean } | undefined) => (!e ? 1 : e.gone ? 0 : Math.max(0.18, Math.cbrt(e.left)));
    // 小魚：種ごとの束へ順に入れる（束の中の番号は配列の順で決まり、配布の FishActor の個体と結び付く）。大きさは種の倍率 × 個体差。
    // 配布キットの魚：本編の泳ぐ体（AquaSwim）の水に対する速さ（体長あたり）・曲がる速さ・推進の強さを、個体ごとの FishActor の drive へ渡す
    // （泳ぎの拍・ひれ・体の曲がりと傾きはキットが作る。速さと推進の強さがそろうので、尾の打ち方と進み方が一致する）
    for (const b of this.fishBatches) b.n = 0;
    // 別の水槽の個体は水槽の位置と向き（y 軸の回り）で世界へ移す
    for (const [Lf, tank] of [[L, undefined] as const, ...this.tankFish.map(t => [t.life, t] as const)]) for (const f of Lf.fish) {
      if (!Lf.fishActive(f)) continue;
      const kind=Lf.fishKind(f);
      let batch=this.fishBatches.find(b=>b.species===kind);
      if(!batch){
        // 読み込み中も別種の群れ（とくにメダカ）の模型・個体枠を借りない。
        const mesh=this.creatureMesh(this.fishTri!,GROUP_CAP,true);
        mesh.count=0;
        batch={species:kind,mesh,n:0};
        this.fishBatches.push(batch);
      }
      if (!batch.model) this.kitWanted.add(kind);
      const i = batch.n, mesh = batch.mesh;
      if (i >= mesh.instanceMatrix.count) continue;
      batch.n++;
      const size = Lf.fishSize(f), school = batch.model?.school;
      this.e4.set(-f.pitch, f.heading + (tank?.placement.yaw ?? 0), f.eat ? 1.2 : 0, 'YXZ');
      this.q4.setFromEuler(this.e4);
      if (tank) this.v4.set(...tank.toWorld(f.x, f.y, f.z));
      else this.v4.set(f.x, f.y, f.z);
      // 膨らむ種（フグ。AquaLife.puffUp）：幅と高さだけ大きく、全長はほぼそのまま
      const sc = eatScale(f.eat) * size, girth = f.girth ?? 1;
      this.m4.compose(this.v4, this.q4, this.s4.set(sc * girth, sc * girth, sc * (1 + 0.06 * (girth - 1))));
      mesh.setMatrixAt(i, this.m4);
      const fa = mesh.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
      if (school) {
        const fishLen = (batch.model?.length ?? CREATURE_SCALE.fish.model) * size;
        school.drive(i, f.eat ? 0 : (f.speed ?? Math.hypot(f.vx, f.vy, f.vz)) / fishLen, f.eat ? 0 : f.turn ?? 0, f.eat ? 0.1 : f.thrust);
        // 砂の巣穴の魚：砂から出ている長さより尾の側を描かない（頭の先は模型の z = 長さ/2 − 0.03。KitFish の centerZ）
        const head = (batch.model?.length ?? CREATURE_SCALE.fish.model) / 2 - 0.03;
        fa.setXY(i, i, f.exposed !== undefined && !f.eat && size > 0 ? head - f.exposed / size + 1 : 0);
      } else fa.setXY(i, f.phase, f.fear);
    }
    for (const b of this.fishBatches) {
      b.mesh.count = b.n;
      b.model?.school?.step(dt, b.n);
      b.mesh.instanceMatrix.needsUpdate = true;
      b.mesh.geometry.getAttribute('iAnim').needsUpdate = true;
    }
    this.s4.setScalar(1);
    const herd = this.shrimpHerd;
    if (herd) {
      // 配布のレッドビー：位置・向き・状態を渡し、脚・触角・腹肢はキットが動かす
      const hl = this.herdList;
      hl.length = L.shrimp.length;
      L.shrimp.forEach((s, i) => {
        const h = (hl[i] ??= { x: 0, y: 0, z: 0, heading: 0, state: 'idle', airborne: false, scale: 0 });
        // ハサミに挟まれている間は習性を止め、尾を打って暴れる形（キットの flip）にする
        const held = !s.eat && L.caught.has(s);
        // 陸（水の外）に放された：横倒しで跳ねる（AquaLife.updateStranded）
        const land = !s.eat && !held && s.land ? s.land : undefined;
        h.x = s.x; h.y = s.y; h.z = s.z; h.heading = s.heading; h.state = s.eat ? 'idle' : held || land ? 'dart' : s.state; h.airborne = s.airborne;
        h.rb = s.eat || held || land ? undefined : s.rb;
        // 挟まれている：体の中心（つかみ点の高さ。AquaCatch.LifeGrab.gripPoint と同じ）へ胴を置く
        h.held = held ? s.y + SHRIMP_GRIP_Y * CREATURE_SIZE.shrimp : undefined;
        h.land = land ? { roll: land.roll, vigor: land.vigor } : undefined;
        h.scale = L.shrimpOn || s.debug ? eatScale(s.eat) : 0;
      });
      herd.update(dt, hl);
      this.shrimpMesh.count = 0;
    }
    this.drawTenaga(dt);
    this.drawHermits();
    const sa = this.shrimpMesh.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
    if (!herd) L.shrimp.forEach((s, i) => {
      this.e4.set(0, s.heading, 0, 'YXZ');
      this.q4.setFromEuler(this.e4);
      this.m4.compose(this.v4.set(s.x, s.y, s.z), this.q4, this.s4.setScalar(L.shrimpOn || s.debug ? eatScale(s.eat) * CREATURE_SIZE.shrimp : 0));
      this.shrimpMesh.setMatrixAt(i, this.m4);
      sa.setXY(i, s.phase, s.state === 'dart' && !s.eat ? 1 : 0);
    });
    this.s4.setScalar(1);
    this.shrimpMesh.instanceMatrix.needsUpdate = sa.needsUpdate = true;
    this.updateFresh();
    const B = this.buddy, bm = this.buddyMesh;
    if (bm) {
      bm.visible = !B?.absent;
      bm.count = bm.visible ? 1 : 0;
    }
    if (this.burrowObj) this.burrowObj.visible = !B?.absent;
    if (B && bm && !B.absent) {
      // 体の軸（+z = 頭）を pitch だけ上へ起こし（巣穴の中は頭が上）、横に roll
      this.e4.set(-B.pitch, B.heading, B.roll, 'YXZ');
      this.q4.setFromEuler(this.e4);
      this.m4.compose(this.v4.set(B.x, B.y, B.z), this.q4, this.s4.setScalar(B.size));
      bm.setMatrixAt(0, this.m4);
      const ba = bm.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
      ba.setXY(0, B.phase, B.act);
      const bt = bm.geometry.getAttribute('iTug') as THREE.InstancedBufferAttribute;
      bt.setXYZ(0, B.stretch / B.size, B.bendZ / B.size, B.found ? 0 : B.bendA);
      bm.instanceMatrix.needsUpdate = ba.needsUpdate = bt.needsUpdate = true;
    }
    this.s4.setScalar(1);
    this.updateShedViews(crab);
    this.updateLimbViews();
  }

  private readonly previousProps = new WeakMap<Prop,{p:THREE.Vector3;q:THREE.Quaternion}>();
  private propPose(p:Prop,alpha:number) {
    this.v4.set(...p.p);
    this.q4.set(...p.q);
    const last = this.previousProps.get(p);
    if (alpha<1 && last && this.v4.distanceToSquared(last.p)<1) {
      this.v4.lerp(last.p,1-alpha);
      this.q4.slerp(last.q,1-alpha);
    }
  }
  private drawProps(alpha:number) {
    for (const { mesh, list, kind } of this.propMeshes) {
      // 抜け殻はカニのメッシュで描く（updateShedViews）
      if (kind === 'molt' || kind === 'limb' || kind === 'corpse') {
        mesh.count = 0;
        mesh.visible = false;
        continue;
      }
      const put = (p: Prop, i: number) => {
        this.propPose(p,alpha);
        this.m4.compose(this.v4, this.q4, this.s4.setScalar(p.scale));
        mesh.setMatrixAt(i, this.m4);
      };
      list.forEach(put);
      let n = list.length;
      if (this.debugProps.length) for (const p of this.debugProps) if (p.kind === kind && n < list.length + DEBUG_EXTRA) put(p, n++);
      for (const p of this.extraProps) if (p.kind === kind && n < list.length + DEBUG_EXTRA) put(p, n++);
      mesh.count = n;
      mesh.visible = n > 0;
      this.s4.setScalar(1);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * 砂煙と泡（引っこ抜いた瞬間・仲間が砂に潜って移った所）。strong = 抜けた瞬間（大きく）
   */
  puff(x: number, y: number, z: number, strong: boolean) {
    const n = strong ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.digFx.burst({ kind: 'dig', x, y: y + 0.05, z, power: strong ? 1 : 0.5, dir: [Math.sin(a) * 0.3, 0.9, Math.cos(a) * 0.3], material: 'sand' });
    }
    if (y < TANK.waterY - 0.2) this.spawn(0, x, y + 0.08, z, strong ? 22 : 6, strong ? 0.3 : 0.15, 0.04, strong ? 1.6 : 0.9);
  }

  /**
   * 引っこ抜きの最中の砂粒と泡（main が段階・出来事に合わせて呼ぶ）。
   * crumble = 穴の縁の砂が崩れる（n 粒。toward = 崩れる側）、bubble = 穴の口から泡（生き物が引き戻した）、
   * kick = カニの足もとの砂を蹴る（踏ん張っている。dir = 蹴る向き）
   */
  tugFx(kind: 'crumble' | 'bubble' | 'kick', x: number, y: number, z: number, n: number, dir: readonly number[] | null = null) {
    if (kind === 'crumble') this.digFx.crumble(x, y, z, 0.16, n, dir);
    else if (kind === 'kick') this.digFx.burst({ kind: 'dig', x, y: y + 0.02, z, power: 0.05 * n, dir: dir ? [dir[0], 0.4, dir[1]] : [0, 1, 0], material: 'sand' });
    else if (y < TANK.waterY - 0.2) this.spawn(0, x, y + 0.06, z, n, 0.08, 0.025, 0.8);
  }

  private buildHalos(finds: Find[]): THREE.Points {
    const glows = finds.filter((f) => f.kind === 'glow');
    const pos = new Float32Array(glows.length * 3), ph = new Float32Array(glows.length), size = new Float32Array(glows.length);
    glows.forEach((f, i) => {
      pos.set([f.pos[0], f.pos[1] + 0.15 * f.scale, f.pos[2]], i * 3);
      // 光る石のメッシュと同じ位相（buildGlowMesh の fi * 0.37）
      ph[i] = (finds.indexOf(f) * 0.37) % 1;
      size[i] = 1.3 * f.scale;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: haloVertex, fragmentShader: haloFragment, uniforms: { uTime: this.uniforms.uTime, uPxPerUnit: this.uniforms.uPxPerUnit }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.frustumCulled = false;
    return m;
  }

  private buildPollen(): THREE.Points {
    const n = 420;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    let s = 777;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let k = 0;
    for (let tries = 0; k < n && tries < 20000; tries++) {
      const x = 3 + rnd() * (TANK.maxX - 3.4), z = TANK.minZ + 0.4 + rnd() * (TANK.maxZ - TANK.minZ - 0.8);
      const g = this.world.groundAt(x, z);
      if (g < TANK.waterY + 0.15) continue;
      pos.set([x, g + 0.4 + rnd() * rnd() * 3.5, z], k * 3);
      seed.set([rnd(), rnd(), rnd(), rnd()], k * 4);
      k++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed.subarray(0, k * 4), 4));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: pollenVertex, fragmentShader: pointFragment, uniforms: { uTime: this.uniforms.uTime, uPxPerUnit: this.uniforms.uPxPerUnit } }));
    m.frustumCulled = false;
    return m;
  }

  /** 滝の帯を（幅が変わったら）作り直す */
  private rebuildWaterfall() {
    const W = Math.round(FALL_TUNE.width * 20) / 20;
    if (W === this.fallBuiltW) return;
    this.fallBuiltW = W;
    if (this.fallMesh) {
      this.fxScene.remove(this.fallMesh);
      this.fallMesh.geometry.dispose();
    }
    this.fallMesh = this.buildWaterfall(W);
    this.fxScene.add(this.fallMesh);
  }

  /**
   * 滝：管の口から頂上の岩へ落ちる水 → 崖の上を流れる帯（岩の上面に沿う）→ 落ち口から前へ飛び出して落ちる弧、を 1 本の帯にする。
   * wm = 幅の倍率（FALL_TUNE.width）。uv.y = 流れに沿った位置（0 = 管の口、1 = 滝壺）
   */
  private buildWaterfall(wm: number): THREE.Mesh {
    const w = this.world;
    const wf = w.waterfall;
    const [tx, ty, tz] = wf.top;
    const [bx, by, bz] = wf.bottom;
    const center: [number, number, number][] = [];
    // 崖の上の流れ：上から下へ距離関数を探って岩の上面の高さを求める
    const [sx, sz] = wf.source;
    const topAt = (x: number, z: number) => {
      for (let y = TANK.topY; y > TANK.waterY; y -= 0.02) if (w.solid(x, y, z) < 0) return y + 0.04;
      return ty;
    };
    // 管の口から頂上の岩へ落ちる短い水（2026-12-02）。帯の「流れ」の扱い（幅 0.7）のまま
    const o = wf.outlet;
    const lead = 4;
    for (let i = 0; i < lead; i++) {
      const t = i / lead;
      center.push([o[0] + (sx - o[0]) * t, o[1] + (topAt(sx, sz) - o[1]) * t, o[2] + (sz - o[2]) * t]);
    }
    const streamN = 8 + lead;
    for (let i = 0; i < 8; i++) {
      const t = i / 8;
      const x = sx + (tx - sx) * t, z = sz + (tz - sz) * t;
      center.push([x, Math.max(topAt(x, z), ty), z]);
    }
    // 落ちる弧（水平には平方根で早く進み、縦は一定の速さで落ちる）
    const fallN = 24;
    for (let i = 0; i <= fallN; i++) {
      const s = i / fallN;
      center.push([tx + (bx - tx) * Math.sqrt(s), ty + (by - 0.05 - ty) * s, tz + (bz - tz) * Math.sqrt(s)]);
    }
    const cols = 6;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let len = 0;
    const lens: number[] = [0];
    for (let i = 1; i < center.length; i++) lens.push((len += Math.hypot(center[i][0] - center[i - 1][0], center[i][1] - center[i - 1][1], center[i][2] - center[i - 1][2])));
    center.forEach((p, i) => {
      // 帯の横方向：流れの水平の向きに直交
      const q = center[Math.min(center.length - 1, i + 1)], o = center[Math.max(0, i - 1)];
      const dx = q[0] - o[0], dz = q[2] - o[2];
      const dl = Math.hypot(dx, dz) || 1;
      const ux = -dz / dl, uz = dx / dl;
      const falling = i >= streamN;
      // （管の口では管の太さ、岩の上で広がり、落ちながらさらに広がる）
      const width = i < lead ? 0.6 + (wf.width * 0.7 * wm - 0.6) * (i / lead) : wf.width * wm * (falling ? 0.85 + 0.45 * ((i - streamN) / fallN) : 0.7);
      for (let c = 0; c <= cols; c++) {
        const k = c / cols - 0.5;
        pos.push(p[0] + ux * k * width, p[1], p[2] + uz * k * width);
        uv.push(c / cols, lens[i] / len);
      }
    });
    for (let r = 0; r < center.length - 1; r++) for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.fallMat.uniforms.uLen.value = len;
    const m = new THREE.Mesh(g, this.fallMat);
    m.frustumCulled = false;
    return m;
  }

  private buildMotes(): THREE.Points {
    const n = 2400;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let k = 0;
    while (k < n) {
      const x = TANK.minX + rnd() * (TANK.maxX - TANK.minX), z = TANK.minZ + rnd() * (TANK.maxZ - TANK.minZ);
      if (this.world.groundAt(x, z) > TANK.waterY - 0.3) continue;
      pos.set([x, TANK.floorY + rnd() * TANK.waterY, z], k * 3);
      seed.set([rnd(), rnd(), rnd(), rnd()], k * 4);
      k++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: motesVertex, fragmentShader: pointFragment, uniforms: { ...this.uniforms }, defines: { PPP_WATER: '' } }));
    m.frustumCulled = false;
    return m;
  }

  /** 操作しているカニを描くか（死亡の演出の間は描かない） */
  setCrabVisible(on: boolean) {
    this.crabMesh.visible = on;
  }

  /** 体色（甲羅・ハサミ・歩脚と強さ）を uCrabPal の値へ */
  static setPal(dst: THREE.Vector4[], pal: PalSpec | null) {
    const v = palVecs(pal);
    for (let i = 0; i < v.length; i++) dst[i].copy(v[i]);
  }

  setCrabMesh(mesh: TriMesh) {
    const oldTri = this.crabTri, old = this.crabMesh.geometry;
    this.crabTri = mesh;
    this.crabMesh.geometry = this.acquireGeo(mesh);
    setSurface(this.crabMesh.material as THREE.ShaderMaterial, mesh);
    this.stats.tris += mesh.triCount - (old.index?.count ?? 0) / 3;
    // （抜け殻が同じ形を使っていれば、その殻が消えるまで残る）
    this.releaseGeo(oldTri);
  }

  // ---------------- 抜け殻（2026-12-03） ----------------
  // 操作しているカニのメッシュ（三角形・色・ボーン番号）を、脱皮したときの姿勢（ボーンの行列の写し）で描く。
  // 甲羅は前を軸に後ろが開き（SHED）、裏面は暗い内壁＝中が空。色は古い殻の色を残して淡い琥珀色へ寄せる（新しい白っぽい体と見分ける）。
  // 位置・向きは挟める物（Prop：当たり判定は簡単な楕円体）に従う。姿勢のない旧セーブの殻は立ち止まった姿勢で描く。

  /**
   * いまのカニの姿勢を抜け殻用に写す（脱皮の開始で main が呼ぶ）。feetY = 足元の高さ、scale = いまのメッシュの大きさ（Prop.scale と同じ単位）。
   * 返り値の pos / quat は抜け殻（Prop）を置く中心と向き
   */
  snapshotShed(feetY: number, scale: number): { pose: { bones: THREE.Matrix4[]; gScale: number; off: number; tri: TriMesh }; pos: [number, number, number]; quat: [number, number, number, number] } {
    const root = this.rig.root;
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    root.decompose(pos, q, sc);
    const semiY = PROP_KIND.molt.semi[1] * scale;
    // （殻の中心 = 足元から楕円体の半分の高さ。メッシュの根元はそこから off だけ上）
    const off = Math.max(0, pos.y - feetY) - semiY;
    const pose = { bones: this.rig.bones.map((m) => m.clone()), gScale: scale, off, tri: this.crabTri };
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    return { pose, pos: [pos.x - up.x * off, pos.y - up.y * off, pos.z - up.z * off], quat: [q.x, q.y, q.z, q.w] };
  }

  /** 抜け殻の描画を作る（同じ殻があれば作り直す）。open = 甲羅の開き角 */
  setShedPose(prop: Prop, pose: { bones: THREE.Matrix4[]; gScale: number; off: number; tri: TriMesh }, open = GROWTH_TUNE.moltOpen, pal: PalSpec | null = null) {
    this.dropShedView(prop);
    const mat = this.meshMaterial(true, { SHED: '' });
    mat.side = THREE.DoubleSide;
    // （脱皮の途中、同じ形の新しい体と重なる所は殻を手前に描く：体は殻の中にいるように見える）
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -2;
    const sc = GROWTH_TUNE.shedColor;
    // （脱皮の前に失っていた部位は、殻にも無い：prop.miss）
    mat.uniforms.uBones = { value: prop.miss ? maskBones(pose.bones, prop.miss) : pose.bones };
    mat.uniforms.uCrabFade = { value: new THREE.Vector2(0, 0) };
    mat.uniforms.uCrabSoft = { value: new THREE.Vector4(((sc >> 16) & 255) / 255, ((sc >> 8) & 255) / 255, (sc & 255) / 255, GROWTH_TUNE.shedTint) };
    mat.uniforms.uCrabPal = { value: palVecs(pal) };
    const open4 = new THREE.Vector4(open, 0, 0, 0);
    // 切れ目の高さ・蝶番：胴のボーンの頂点の高さの範囲の 52% の所・前後の長さの前寄り
    let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const T = pose.tri;
    if (T.bone) for (let i = 0; i < T.bone.length; i++) {
      if (T.bone[i] > 0.5) continue;
      const y = T.pos[i * 3 + 1], z = T.pos[i * 3 + 2];
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    if (Number.isFinite(y0)) open4.set(open, y0 + (y1 - y0) * 0.52, z0 + (z1 - z0) * 0.78, 0);
    mat.uniforms.uShed = { value: open4 };
    setSurface(mat, T);
    const mesh = new THREE.Mesh(this.acquireGeo(T), mat);
    mesh.userData.tri = T;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.meshScene.add(mesh);
    this.shedViews.set(prop, { mesh, gScale: pose.gScale, off: pose.off, open: open4 });
  }

  /** 抜け殻の甲羅の開き角（脱皮の演出で少しずつ開く） */
  setShedOpen(prop: Prop, open: number) {
    const v = this.shedViews.get(prop);
    if (v) v.open.x = open;
  }

  private dropShedView(prop: Prop) {
    const v = this.shedViews.get(prop);
    if (!v) return;
    this.meshScene.remove(v.mesh);
    this.releaseGeo(v.mesh.userData.tri as TriMesh);
    (v.mesh.material as THREE.Material).dispose();
    this.shedViews.delete(prop);
  }

  private readonly shedSeen = new Set<Prop>();

  /** 抜け殻の描画を、挟める物の位置・向き・大きさに合わせる（無くなった殻は消し、姿勢の無い殻は立ち止まった姿勢で作る） */
  private updateShedViews(crab: CrabController) {
    // 立ち止まっている姿勢を写しておく（読み込んだ殻用。1 秒に 1 回）
    this.idleShedT -= 1 / 60;
    if (this.shedCapture && this.idleShedT <= 0 && crab.grounded && !crab.climbing && crab.speed < 0.05 && crab.submerged >= 0) {
      this.idleShedT = 1;
      this.idleShed = this.snapshotShed(crab.y, this.crabMeshScale).pose;
    }
    const seen = this.shedSeen;
    seen.clear();
    const take = (p: Prop) => {
      if (p.kind === 'molt') seen.add(p);
    };
    for (const { list, kind } of this.propMeshes) if (kind === 'molt') list.forEach(take);
    this.extraProps.forEach(take);
    for (const p of [...this.shedViews.keys()]) if (!seen.has(p)) this.dropShedView(p);
    for (const p of seen) {
      let v = this.shedViews.get(p);
      if (!v) {
        const pose = this.idleShed ?? this.snapshotShed(crab.y, this.crabMeshScale).pose;
        // （写しの三角形がいまのカニの形なら、カニの形が変わっても残るよう写しの形を作る）
        this.setShedPose(p, pose, GROWTH_TUNE.moltOpen);
        v = this.shedViews.get(p)!;
      }
      const k = p.scale / Math.max(1e-3, v.gScale);
      this.q4.set(p.q[0], p.q[1], p.q[2], p.q[3]);
      this.m4.compose(this.v4.set(p.p[0], p.p[1], p.p[2]), this.q4, this.s4.setScalar(k));
      v.open.w = GROWTH_TUNE.shedStyle;
      const tint = (v.mesh.material as THREE.ShaderMaterial).uniforms.uCrabSoft.value as THREE.Vector4;
      const sc = GROWTH_TUNE.shedColor;
      tint.set(((sc >> 16) & 255) / 255, ((sc >> 8) & 255) / 255, (sc & 255) / 255, GROWTH_TUNE.shedTint);
      v.mesh.matrix.copy(this.m4).multiply(this.shedOff.makeTranslation(0, v.off, 0));
      v.mesh.matrixWorld.copy(v.mesh.matrix);
    }
    this.s4.setScalar(1);
  }

  private readonly shedOff = new THREE.Matrix4();
  /** カニの三角形ごとの GPU の形（カニ本体と抜け殻で同じ形を使い回す。使う物が無くなったら捨てる） */
  private readonly geoCache = new Map<TriMesh, { geo: THREE.BufferGeometry; refs: number }>();
  private acquireGeo(t: TriMesh): THREE.BufferGeometry {
    let e = this.geoCache.get(t);
    if (!e) this.geoCache.set(t, (e = { geo: triGeometry(t), refs: 0 }));
    e.refs++;
    return e.geo;
  }
  private releaseGeo(t: TriMesh) {
    const e = this.geoCache.get(t);
    if (!e || --e.refs > 0) return;
    e.geo.dispose();
    this.geoCache.delete(t);
  }

  setSize(w: number, h: number) {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
  }

  /** 画面へ出す解像度の倍率（端末の画素倍率を dprCap で頭打ち） */
  get pixelRatio(): number {
    return Math.max(0.5, Math.min(window.devicePixelRatio || 1, this.dprCap));
  }

  /**
   * 描画の準備：並列コンパイル対応時だけ少数を先行発行し、非対応時は従来通り一つずつ待つ。
   * 最初のフレームでまとめて作ると、iOS の WebView では作り終わるまでページの主スレッドが GPU 処理の返事を待ち続け、
   * 遅い環境では WebKit が GPU 処理を「応答なし」として止める（iOS シミュレーターの CI の初回起動で起きた。報告 5.3）。
   * 描画の喪失から戻った後（three.js が GL の資源を作り直した後）にも同じことをする。
   * 返り値：作ったシェーダーの数・かかった時間・いちばん遅かったもの。途中で描画を失ったら lost = true で止める
   */
  async prepare(s: RenderSettings, onStep?: (done: number, total: number) => void): Promise<{ programs: number; ms: number; slowest: { label: string; ms: number }[]; lost: boolean }> {
    const r = this.renderer;
    const gl = r.getContext();
    const canvas = r.domElement;
    const p = this.pipeline;
    // 低解像度のターゲットは render と同じ大きさで用意する（最初のフレームで作り直さない）
    p.ensureSize(Math.max(1, canvas.width), Math.max(1, canvas.height), Math.max(1, Math.round(s.pixelScale * r.getPixelRatio())));
    // 低解像度のターゲットへ描く物はターゲットを付けたまま作る（画面へ描く物と出力の色空間が違い、別のシェーダーになるので）
    const jobs: { obj: THREE.Object3D; scene: THREE.Object3D; cam: THREE.Camera; target: THREE.WebGLRenderTarget | null; label: string }[] = [];
    const seen = new Set<THREE.Material>();
    const add = (scene: THREE.Object3D, cam: THREE.Camera, target: THREE.WebGLRenderTarget | null, tag: string, root = scene) => {
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        const list = Array.isArray(m) ? m : [m];
        if (list.every((x) => seen.has(x))) return;
        for (const x of list) seen.add(x);
        const sm = list[0] as THREE.ShaderMaterial;
        const defs = sm.defines ? Object.keys(sm.defines).join(',') : '';
        jobs.push({ obj: o, scene, cam, target, label: `${tag}:${o.type}${o.name ? `(${o.name})` : ''}${defs ? `[${defs}]` : ''}` });
      });
    };
    add(this.meshScene, this.camera, p.rt, 'mesh');
    this.tanks?.warmup((root, scene) => add(scene, this.camera, p.rt, 'tank', root));
    add(this.surfel.scene, this.camera, p.rt, 'surfel');
    add(this.fxScene, this.camera, p.rt, 'fx');
    add(this.alphaScene, this.camera, p.rt, 'alpha');
    if (LOOK.waterScreen) add(this.waterPass.scene, p.postCam, this.waterPass.lowTarget(), 'water');
    // （後処理を低解像度で計算するときは、後処理 = 低解像度のターゲットへ・拡大 = 画面へ。切り替えたときは最初の描画で作る）
    if (p.lowPost) {
      add(p.postScene, p.postCam, p.lowPostTarget(), 'post');
      add(p.blitScene, p.postCam, null, 'blit');
    } else add(p.postScene, p.postCam, null, 'post');
    const t0 = performance.now();
    const times: { label: string; ms: number }[] = [];
    const before = r.info.programs?.length ?? 0;
    type Program = { getUniforms(): unknown; getAttributes(): unknown };
    const ahead = gl.getExtension('KHR_parallel_shader_compile') ? 8 : 1;
    const pending: { label: string; ms: number; programs: Program[] }[] = [];
    let next = 0, slice = t0;
    try {
      while (times.length < jobs.length && !gl.isContextLost()) {
        // リンク待ちの前に後続を発行。別の描画先で同じ材質の currentProgram が変わっても
        // 元のプログラムを準備できるよう、その場で参照を控える。
        while (next < jobs.length && pending.length < ahead && !gl.isContextLost()) {
          const j = jobs[next++], start = performance.now();
          r.setRenderTarget(j.target);
          const programs: Program[] = [];
          for (const m of r.compile(j.obj, j.cam, j.scene as THREE.Scene)) {
            const prog = (r.properties.get(m) as { currentProgram?: Program } | undefined)?.currentProgram;
            if (prog) programs.push(prog);
          }
          pending.push({ label: j.label, ms: performance.now() - start, programs });
          if (performance.now() - slice >= 8) break;
        }
        if (gl.isContextLost()) break;
        const job = pending.shift()!, start = performance.now();
        for (const prog of job.programs) {
          prog.getUniforms();
          prog.getAttributes();
        }
        times.push({ label: job.label, ms: job.ms + performance.now() - start });
        if (ahead === 1 || performance.now() - slice >= 8 || times.length === jobs.length) {
          onStep?.(times.length, jobs.length);
          r.setRenderTarget(null);
          await new Promise(resolve => setTimeout(resolve, 0));
          slice = performance.now();
        }
      }
    } finally {
      r.setRenderTarget(null);
    }
    times.sort((a, b) => b.ms - a.ms);
    return { programs: (r.info.programs?.length ?? 0) - before, ms: performance.now() - t0, slowest: times.slice(0, 5), lost: times.length < jobs.length || gl.isContextLost() };
  }

  // ---------------- 泡・しぶき ----------------

  private spawn(kind: 0 | 1, x: number, y: number, z: number, n: number, spread: number, r0: number, vUp: number) {
    // 泡が消える水面：生まれた所の水の水面（管の中ではすぐ消える。しぶきは少し下の水面で消える）
    let top = this.world.waterLevelAt(x, kind ? y - 0.12 : y, z);
    if (top > 500) top = y + 0.3;
    else if (top < -500) top = kind ? -1e3 : y;
    for (let i = 0; i < n; i++) {
      if (this.bubbles.length >= this.maxBubbles * Math.min(1, this.particles)) this.bubbles.shift();
      const a = Math.random() * Math.PI * 2, rr = Math.random() * spread;
      this.bubbles.push({
        x: x + Math.cos(a) * rr, y: y + Math.random() * spread * 0.5, z: z + Math.sin(a) * rr,
        vx: (Math.random() - 0.5) * (kind ? 2.4 : 0.3), vy: vUp * (0.6 + Math.random() * 0.6), vz: (Math.random() - 0.5) * (kind ? 2.4 : 0.3),
        r: r0 * (0.5 + Math.random()), life: kind ? 0.6 + Math.random() * 0.4 : 6, kind, ph: Math.random() * 6.28, top,
      });
    }
  }

  private ripple(x: number, z: number, power: number, time: number) {
    const u = this.rippleSlot++ % 2 === 0 ? this.waterMat.uniforms.uRipple : this.waterMat.uniforms.uRipple2;
    u.value.set(x, z, time, power);
  }

  swimmerSurface(e:SwimmerSurfaceEvent) {
    const time=this.uniforms.uTime.value;
    if(e.kind==='entry') {
      this.waterCrossing(e.x,e.level,e.z,e.power,true,time,.44*e.size,0);
    }
    const power=e.power*(e.waveGain??1);
    if(power<=.02) return;
    const radius=e.size*Math.min(1.55,.50+.52*Math.sqrt(power))*(e.kind==='entry'?1.35:1);
    const i=this.swimmerSlot++ % SWIM_WAVE_SLOTS, u=this.waterMat.uniforms;
    u.uSwimWave.value[i].set(e.x,e.z,time,power);
    u.uSwimShape.value[i].set(Math.sin(e.heading),Math.cos(e.heading),e.kind==='wake'?-radius:radius);
  }

  private waterCrossing(x:number,y:number,z:number,power:number,enter:boolean,time:number,scale=1,rippleGain=1) {
    if(Math.abs(y-TANK.waterY)<.01 && rippleGain>0) this.ripple(x,z,(.6+power)*scale*rippleGain,time);
    this.spawn(1,x,y+.05*scale,z,Math.round((6+power*14)*scale),.2*scale,.05*scale,(2.6+power*2)*Math.sqrt(scale));
    if(enter) this.spawn(0,x,y-.3*scale,z,Math.round((8+power*12)*scale),.3*scale,.045*scale,1.2);
  }

  private handleEvents(events: CrabEvent[], crab: CrabController, time: number) {
    for (const e of events) {
      if (e.kind === 'enterWater' || e.kind === 'exitWater') {
        this.waterCrossing(e.x,e.y,e.z,e.power,e.kind==='enterWater',time);
      } else if (e.kind === 'swimStart') {
        this.spawn(0, e.x, e.y + 0.2, e.z, 8, 0.25, 0.04, 1.0);
      } else if (e.kind === 'stroke') {
        this.spawn(0, e.x, e.y + 0.15, e.z, 2, 0.2, 0.03, 1.0);
      } else if (e.kind === 'jump' && crab.submerged > 0.5) {
        this.spawn(0, e.x, e.y + 0.05, e.z, 3, 0.25, 0.03, 0.8);
      } else if (e.kind === 'dig' || e.kind === 'digBlocked' || e.kind === 'fill') {
        this.digFx.burst(e);
        // 水中で砂をかき出すと、砂の中の空気が小さな泡になって上る
        if (e.kind === 'dig' && e.y < TANK.waterY - 0.2 && Math.random() < 0.6) this.spawn(0, e.x, e.y + 0.05, e.z, 1 + Math.floor(Math.random() * 2), 0.12, 0.022, 0.7);
      }
    }
  }

  private updateBubbles(dt: number, crab: CrabController) {
    const wl = TANK.waterY;
    // （エアストーンの泡は AquaAirView：エアポンプの電源・風量・エアストーンの位置に合わせて出す。2026-12-04）
    // 泡の湧き場所：砂の底から細かな泡がまとまって上る
    for (const sp of this.springs) {
      sp.t -= dt;
      while (sp.t < 0) {
        sp.t += 0.09 / sp.scale / this.particles;
        this.spawn(0, sp.pos[0], sp.pos[1] + 0.04, sp.pos[2], 1, 0.1 * sp.scale, Math.random() < 0.15 ? 0.05 : 0.028, 0.8);
      }
    }
    // 水草の光合成の泡（森と広場の絨毯から、ときどき小さな泡が離れて上る）
    this.pearlT -= dt;
    while (this.pearlT < 0) {
      this.pearlT += 0.07 / this.particles;
      const inForest = Math.random() < 0.7;
      const x = inForest ? -15.4 + Math.random() * 11 : -11.5 + Math.random() * 6;
      const z = inForest ? -9.4 + Math.random() * 4.8 : 4.6 + Math.random() * 3.8;
      const g = this.world.groundAt(x, z);
      const y = inForest ? g + (wl - g) * (0.45 + Math.random() * 0.45) : g + 0.12;
      if (this.world.solid(x, y, z) > 0.05) this.spawn(0, x, y, z, 1, 0.02, 0.016, 0.35);
    }
    // 待機中のカニは、ときどき口から小さな泡を吐く
    this.mouthT -= dt;
    if (this.mouthT < 0) {
      this.mouthT = 1.8 + Math.random() * 2.5;
      if (crab.submerged > 0.9 && crab.state === 'idle') {
        const fx = Math.sin(crab.heading) * 0.2, fz = Math.cos(crab.heading) * 0.2;
        this.spawn(0, crab.x + fx, crab.y + 0.16, crab.z + fz, 2 + Math.floor(Math.random() * 3), 0.02, 0.025, 0.9);
      }
    }
    // 滝壺：しぶき（落ちる水の幅に散る）・巻き込まれて深く潜ってから浮かび上がる泡・頂上の岩に当たる水しぶき（FALL_TUNE）
    if (!this.world.stand.lab) {
      const FT = FALL_TUNE, wf = this.world.waterfall;
      this.rebuildWaterfall();
      // （ポンプの流れの強さ：止めると数秒かけて帯・しぶき・泡・波紋が消える。2026-12-03）
      const fl = Math.max(0, FT.flow) * this.world.stand.power.pumpK;
      if (this.fallMesh) this.fallMesh.visible = fl > 0.01;
      this.fallMat.uniforms.uFallFx.value.set(FT.speed, FT.foam, Math.min(1.6, fl), 0);
      const wu = this.waterMat.uniforms.uFallFx.value as THREE.Vector2;
      wu.set(FT.ripple * Math.min(1.5, fl), 0.4 + 0.5 * FT.foam * Math.min(1.5, fl) * FT.width / 1.5);
      const [x, , z] = wf.bottom;
      const spread = 0.3 * FT.width;
      const sprayRate = FT.spray * fl * this.particles;
      if (sprayRate > 0.01) {
        this.fallSprayT -= dt;
        while (this.fallSprayT < 0) {
          this.fallSprayT += 0.035 / sprayRate;
          this.spawn(1, x, wl + 0.02, z, 1, spread, 0.04 + Math.random() * 0.03, 2.4 + Math.random() * 1.2);
        }
      }
      const bubRate = FT.bubbles * fl * this.particles;
      if (bubRate > 0.01) {
        this.fallBubbleT -= dt;
        // 水面から砂の上までのどこか（深いほど少なく）へ巻き込まれた泡が、そこから浮かび上がる
        const floor = this.world.groundAt(x, z);
        while (this.fallBubbleT < 0) {
          this.fallBubbleT += 0.03 / bubRate;
          const d = Math.pow(Math.random(), 1.6) * Math.max(0.2, wl - floor - 0.25);
          this.spawn(0, x, wl - 0.15 - d, z, 1, spread * 1.3, 0.022 + Math.random() * 0.035, 0.5 + Math.random() * 0.6);
        }
      }
      // 管の口から頂上の岩へ落ちる所の小さなしぶき（空気中：水面の下限が無いので重力で落ちて消える）
      if (fl > 0.01 && FT.spray > 0.01) {
        this.summitSprayT -= dt;
        if (this.summitSprayT < 0) {
          this.summitSprayT = 0.09 / (FT.spray * fl * this.particles);
          const [sx, sz] = wf.source;
          let sy = wf.outlet[1] - 0.6;
          for (let y = wf.outlet[1] - 0.3; y > wf.top[1]; y -= 0.05) if (this.world.solid(sx, y, sz) < 0) { sy = y + 0.05; break; }
          this.spawn(1, sx, sy, sz, 1, 0.2, 0.03, 1.4);
        }
      }
    }
    const pos = this.bubbleGeo.getAttribute('position') as THREE.BufferAttribute;
    const size = this.bubbleGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const kind = this.bubbleGeo.getAttribute('aKind') as THREE.BufferAttribute;
    let w = 0;
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      b.life -= dt;
      if (b.kind === 0) {
        // 泡：浮力で加速し、揺れながら上る。水面で消える
        b.vy = Math.min(b.vy + dt * 1.5, 1.4 + b.r * 6);
        b.ph += dt * 6;
        b.x += (Math.sin(b.ph) * 0.25 + b.vx) * dt;
        b.z += (Math.cos(b.ph * 0.8) * 0.25 + b.vz) * dt;
        b.y += b.vy * dt;
        if (b.y > b.top - 0.03 || this.world.solid(b.x, b.y, b.z) < 0) b.life = 0;
      } else {
        // しぶき：重力で落ち、水面より下で消える
        b.vy -= 14 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y < b.top && b.vy < 0) b.life = 0;
      }
      if (b.life > 0) this.bubbles[w++] = b;
    }
    this.bubbles.length = w;
    for (let i = 0; i < this.maxBubbles; i++) {
      const b = this.bubbles[i];
      if (b) {
        pos.setXYZ(i, b.x, b.y, b.z);
        size.setX(i, b.r * 2);
        kind.setX(i, b.kind);
      } else size.setX(i, 0);
    }
    pos.needsUpdate = size.needsUpdate = kind.needsUpdate = true;
    this.stats.bubbles = this.bubbles.length;
  }

  // ---------------- 描画 ----------------

  // 描画専用の前コマ。物理の座標、接地点、カメラの入力基準には書き戻さない。
  private readonly previousEye = new THREE.Vector3();
  private readonly previousAim = new THREE.Vector3();
  private readonly previousRoot = new THREE.Vector3();
  private readonly drawAim = new THREE.Vector3();
  private previousRevision = -1;
  private readonly previousRotation = new THREE.Quaternion();
  beforeStep(cam:AquaCamera, crab:CrabController) {
    if (this.props) for (const p of this.props.props) {
      let last = this.previousProps.get(p);
      if (!last) this.previousProps.set(p,last={p:new THREE.Vector3(),q:new THREE.Quaternion()});
      last.p.set(...p.p);
      last.q.set(...p.q);
    }
    this.previousRotation.setFromRotationMatrix(this.rig.root);
    this.previousEye.set(...cam.pose.pos);
    this.previousAim.set(...cam.pose.target);
    this.previousRoot.setFromMatrixPosition(this.rig.root);
    this.previousRevision = crab.positionRevision;
  }

  render(s: RenderSettings, cam: AquaCamera, crab: CrabController, time: number, dt: number, alpha = 1, between = false) {
    const canvas = this.renderer.domElement;
    const cw = canvas.width, ch = canvas.height;
    // （画面の解像度の上限 dprCap をかけた倍率。ドットの大きさ = pixelScale 画面の px のまま）
    const dpr = this.renderer.getPixelRatio();
    const scale = Math.max(1, Math.round(s.pixelScale * dpr));
    // 水中の効果の段階・一人称で胴体を描かない
    const F = this.fxObjs;
    if (F.motes) F.motes.visible = this.fx >= 1;
    if (F.pollen) F.pollen.visible = this.fx >= 1;
    if (F.halos) F.halos.visible = this.fx >= 1;
    this.bonesU.value = this.hideBody ? this.hiddenBones() : this.crabMiss ? this.masked() : this.rig.bones;
    const p = this.pipeline;
    p.ensureSize(cw, ch, scale);

    const u = this.uniforms;
    u.uTime.value = time;
    u.uWind.value = s.wind;
    u.uAmbient.value = s.ambient;
    u.uShadowStrength.value = s.shadowStrength;
    u.uLightSteps.value = s.lightSteps;
    this.applyLook();
    u.uSnap.value = s.pointSnap ? 1 : 0;
    u.uRes.value.set(p.lowW, p.lowH);
    u.uCharPos.value.set(crab.x, crab.y, crab.z);
    // 操作中の別槽の灯具だけを送る。住戸全体の明るさには加えない。
    const habitat=this.world.tanks?.at(crab.x,crab.y+crab.radius,crab.z);
    if(habitat?.lamp.gain){
      const {origin,bounds}=habitat.placement;
      u.uHabitatLamp.value.set(origin[0],origin[1]+bounds.topY,origin[2],habitat.lamp.gain);
    } else u.uHabitatLamp.value.w=0;

    if (!between) {
      this.handleEvents(crab.drainEvents(), crab, time);
      this.updateBubbles(dt, crab);
      this.updateCreatures(crab,dt,time);
      this.worms?.update(time);
      this.digFx.update(dt, crab);
      const cp = this.camera.position;
      this.siltFx.prepareMethods(COMPARE.split ? [STIR_TUNE.method, COMPARE.siltRight] : [STIR_TUNE.method]);
      this.siltFx.update(dt, [cp.x, cp.y, cp.z], sandFlowRef.cur);
    }
    this.stats.tris = this.baseTris + this.digFx.stats.tris - this.digFx.stats.hiddenTris;
    if (!between) this.plumbing?.update(dt, time);
    this.cutU.uCutaway.value = cam.mode === 'diorama' ? 1 : 0;
    const cut = cam.cut;
    this.cutU.uCutTo.value.set(cut.to[0], cut.to[1], cut.to[2]);
    this.cutU.uCutRange.value.set(cut.near, cut.far, cut.radius, cam.mode === 'adventure' ? cut.on : 0);
    // 砂も抜く（自由追従・腕の最短）間は、地形の中から見た裏面を断面の色で塗る（両面を描く。ふだんは表だけ）
    const sandCut = cam.mode === 'adventure' ? cut.on * cut.sand : 0;
    this.cutSandU.value.set(cut.near, cut.far, cut.radius, sandCut);
    const cap = cam.mode === 'adventure' && (sandCut > 0.02 || cam.style === 'free') ? 1 : 0;
    if (this.cutU.uCap.value !== cap) {
      this.cutU.uCap.value = cap;
      for (const m of this.capMats) m.side = cap ? THREE.DoubleSide : THREE.FrontSide;
    }
    if (this.plumbing) this.plumbing.boost.value = cam.mode === 'diorama' ? 1 : 0;
    const fade = cam.mode === 'adventure' ? cam.crabFade : 0;
    this.crabFadeU.value.set(fade, fade * 0.45);
    const clear = cam.mode === 'observe' && crab.region === 'tank' ? 1 : 0;
    if (!between) this.glassClearU.value += (clear - this.glassClearU.value) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);

    // カメラ（低解像度ターゲットの大きさ = キャンバス + 余白。透視投影なので画素スナップのずれは 0）
    this.drawProps(alpha);
    this.updateFieldBodies(!!this.fieldView,alpha);
    const fv = this.fieldView?.frame(p.lowW, p.lowH, p.canvasLowW, p.canvasLowH) ?? null;
    if (fv) {
      // （通常のカメラ用の手前の抜き・台の透かしは使わない）
      this.cutU.uCutRange.value.w = 0;
      this.cutSandU.value.w = 0;
      this.cutU.uCutaway.value = 0;
    }
    const c = this.camera;
    // （開発・自動検証用：決めた位置から見る。null なら通常のカメラ）
    const pose = this.debugPose ? { ...cam.pose, pos: this.debugPose.pos, target: this.debugPose.target } : cam.creativePose ?? cam.pose;
    // 縦長の画面（スマホの縦持ち）では縦の画角を広げ、横に見える範囲が横長の画面と同じくらいになるようにする
    const aspect = p.canvasLowW / p.canvasLowH;
    const wide = 1.3;
    c.fov = aspect >= wide ? pose.fov : Math.min(cam.mode === 'diorama' ? 84 : 72,(2 * Math.atan((Math.tan((pose.fov * Math.PI) / 360) * wide) / aspect) * 180) / Math.PI);
    c.aspect = p.lowW / p.lowH;
    c.near = cam.mode === 'diorama' ? 1 : this.near;
    c.far = 320;
    c.updateProjectionMatrix();
    c.position.set(...pose.pos);
    this.drawAim.set(...pose.target);
    const blend = pose===cam.pose && this.previousRevision===crab.positionRevision &&
      c.position.distanceToSquared(this.previousEye)<1 && this.drawAim.distanceToSquared(this.previousAim)<1 ? 1-alpha : 0;
    if (blend) {
      c.position.lerp(this.previousEye,blend);
      this.drawAim.lerp(this.previousAim,blend);
    }
    c.lookAt(this.drawAim);
    c.updateMatrixWorld();
    u.uPxPerUnit.value = c.projectionMatrix.elements[5] * p.lowH * 0.5;
    u.uIsOrtho.value = 0;
    const rc: THREE.PerspectiveCamera | THREE.OrthographicCamera = fv ? fv.cam : c;
    if (fv) {
      u.uPxPerUnit.value = rc.projectionMatrix.elements[5] * p.lowH * 0.5;
      u.uIsOrtho.value = rc instanceof THREE.OrthographicCamera ? 1 : 0;
    }

    this.crabMesh.matrix.copy(this.rig.root);
    if (blend) {
      const root=this.crabMesh.matrix;
      this.drawAim.setFromMatrixPosition(root).lerp(this.previousRoot,blend);
      root.makeRotationFromQuaternion(this.q4.setFromRotationMatrix(root).slerp(this.previousRotation,blend));
      root.setPosition(this.drawAim);
    }
    this.crabMesh.matrixWorld.copy(this.crabMesh.matrix);
    const sd = { ...s, density: clamp(this.surfelDensity, 0.05, 1) };
    // 規模に依存しにくい描画（AquaScale）：区画・視野外・詳細度を、描くカメラ（編集中は編集のカメラ）で決める
    const restore = this.applyScale(rc, p.lowH, sd.density, !!fv);
    this.surfel.update(sd, this.noRig, this.surfel.cellsOn ? 1 : Math.min(2.2, 1 / Math.sqrt(sd.density)), p.lowW, p.lowH);
    this.stats.surfels = this.surfel.drawn;

    const r = this.renderer;
    const ps = this.postS;
    ps.palette = LOOK.quantOn ? s.palette : 'none';
    ps.outline = LOOK.outlineOn ? s.outline : 0;
    ps.outlineThresh = s.outlineThresh;
    ps.outlineDarken = s.outlineDarken;
    ps.dither = LOOK.ditherOn ? s.dither*(habitat?.45:1) : 0;
    ps.ditherMatrix = s.ditherMatrix;
    ps.colorLevels = habitat ? Math.max(12,s.colorLevels) : s.colorLevels;
    const methods = COMPARE.split ? [COMPARE.method, COMPARE.right] : [COMPARE.method];
    this.comparison.begin(methods);
    // 単独表示の枚数は観察窓でも使う。通常のFでは計時せず、前の行を再利用。
    const measure=this.measureComparison || !!COMPARE.split || COMPARE.method!==5 || this.siltFx.replaying;
    if(this.compareStats.length>methods.length) this.compareStats.length=methods.length;
    this.stats.passes = 0;
    const off = this.passOff;
    try {
      for (let side = 0; side < methods.length; side++) {
        const method = methods[side], silt = side ? COMPARE.siltRight : STIR_TUNE.method;
        const t0 = measure ? performance.now() : 0, {calls,triangles,points} = r.info.render;
        this.siltFx.setMethod(silt);
        const undo = this.comparison.prepare(method, this.meshScene, r, rc);
        // Eは植物も三角形の面で描く。変形・LOD・色は既存SurfelRendererと共通。
        this.surfel.setTriangleFaces(method === 4);
        try {
          r.setScissorTest(false);
          p.renderScene(r, this.meshScene, rc);
          r.setRenderTarget(p.rt);
          if (method < 4 && this.comparison.stats.ready) r.render(this.comparison.scene, rc);
          if (!off.surfel) r.render(this.surfel.scene, rc);
          if (!off.fx) r.render(this.fxScene, rc);
          let sceneColor: THREE.Texture | undefined;
          if (LOOK.waterScreen) {
            this.waterPass.renderAlpha(r, this.alphaScene, rc, !off.alpha);
            sceneColor = this.waterPass.render(r, rc);
          } else if (!off.alpha) r.render(this.alphaScene, rc);
          r.setRenderTarget(null);
          this.stats.passes += 1 + (method < 4 ? 1 : 0) + (off.surfel ? 0 : 1) + (off.fx ? 0 : 1) + (off.alpha ? 0 : 1) + (sceneColor ? 1 : 0) + (p.lowPost ? 2 : 1);
          const width = cw / dpr, height = ch / dpr, split = Math.floor(cw / 2) / dpr;
          r.setViewport(0, 0, width, height);
          p.composite(r, ps, rc, this.zero, null, false, false, sceneColor,
            methods.length === 2 ? { x: side ? split : 0, width: side ? width - split : split, height } : undefined);
          const row=this.compareStats[side]??={method,silt,cpu:0,calls:0,tris:0,points:0,samples:0,converted:0,ready:false};
          row.method=method; row.silt=silt;
          row.cpu=measure?performance.now()-t0:0;
          row.calls=r.info.render.calls-calls;
          row.tris=r.info.render.triangles-triangles;
          row.points=r.info.render.points-points;
          row.samples=this.comparison.stats.samples;
          row.converted=this.comparison.stats.converted;
          row.ready=this.comparison.stats.ready;
        } finally { undo(); this.surfel.setTriangleFaces(false); }
      }
    } finally { restore(); if (COMPARE.split) this.siltFx.setMethod(STIR_TUNE.method); r.setScissorTest(false); }
    // フィールドの編集：ギズモ・枠線・格子を画面の解像度で重ねる（深度は重ね描きの物どうしだけ）
    if (fv && this.overlay.children.length) {
      const ac = r.autoClear;
      r.autoClear = false;
      r.clearDepth();
      r.render(this.overlay, fv.overlay);
      r.autoClear = ac;
    }
  }

  private static readonly KEEP = [1, 0.5, 0.25, 0.125];
  private readonly surfelDetail = new WeakMap<SurfelCell, number[]>();
  /** 大規模化の負荷テスト：水槽の岩・流木・水槽台・水草の写し（scaleTest） */
  private readonly testSurf: SurfelCell[] = [];
  private testSets: MeshCells[] = [];
  /**
   * 大規模化の負荷テスト（開発用。保存・フィールドは変えない）：岩・流木・水槽台・水草の円盤の写しを n 組、部屋の外（奥の壁の向こう）に並べる。
   * 見えない物・区画が増えたときに描く量が増えないかを確かめる（変更前の方式では写しもすべて描く）。n = 0 で消す
   */
  scaleTest(n: number): string {
    for (const cs of this.testSets) {
      this.meshScene.remove(cs.group);
      this.cellSets.splice(this.cellSets.indexOf(cs), 1);
    }
    this.testSets = [];
    for (const c of this.testSurf) this.surfel.removeClone(c);
    this.testSurf.length = 0;
    const base = this.cellSets.slice();
    for (let i = 0; i < n; i++) {
      const dx = ((i % 4) - 1.5) * 40, dz = -42 - 25 - Math.floor(i / 4) * 30;
      for (const cs of base) {
        const c = cs.cloneAt(dx, 0, dz);
        this.meshScene.add(c.group);
        this.cellSets.push(c);
        this.testSets.push(c);
      }
      for (const c of this.surfel.cells) this.testSurf.push(this.surfel.cloneCell(c, dx, 0, dz));
    }
    const tris = this.testSets.reduce((a, c) => a + c.cells.reduce((b, cl) => b + cl.tris[0], 0), 0);
    return `写し ${n} 組：区画 ${this.testSets.reduce((a, c) => a + c.count, 0)}・三角形 ${(tris / 1000).toFixed(0)}k・円盤の区画 ${this.testSurf.length}`;
  }
  private readonly hiddenSrc: THREE.Mesh[] = [];

  /**
   * 区画・視野外の省略・詳細度を決める（描く直前に 1 回）。editing = フィールドの編集中（元のメッシュを描き、段は最も細かく）。
   * 戻り値は描き終えた後に呼ぶ（区画に置き換えた元のメッシュの表示を戻す）
   */
  private applyScale(rc: THREE.PerspectiveCamera | THREE.OrthographicCamera, lowH: number, density: number, editing: boolean): () => void {
    const v = this.scaleView, S = SCALE_STATS;
    S.reset();
    v.set(rc, lowH);
    this.tanks?.draw(v);
    SCALE.freeze = editing;
    const on = SCALE.on;
    // 静的なメッシュの区画（持ち主・編集が決めた元のメッシュの表示を、区画の表示にする）
    const hid = this.hiddenSrc;
    hid.length = 0;
    v.zonesOn = !editing && this.fieldMeshes.room.visible;
    this.plantVisibility?.(v,editing);
    this.mediaVisibility?.(v,editing);
    for (const cs of this.cellSets) {
      const want = cs.src.visible;
      if (cs.copy) {
        // 負荷テストの写し：変更前の方式ではすべて描く
        cs.group.visible = want;
        if (want) on ? cs.update(v) : cs.showAll();
        continue;
      }
      const use = want && on && !editing;
      cs.group.visible = use;
      if (use) {
        cs.update(v);
        cs.src.visible = false;
        hid.push(cs.src);
      }
    }
    // 水草・葉の円盤の区画：視野外は描かない・円盤が画面で小さい区画は間引いて 1 枚を大きく（先頭から描くので選ばれる円盤は毎フレーム同じ）
    const K = AquariumRenderer.KEEP, tol = SCALE.surfelPx * SCALE.bias;
    for (const c of this.testSurf) c.geo.instanceCount = 0;
    for (const c of this.testSurf.length ? [...this.surfel.cells, ...this.testSurf] : this.surfel.cells) {
      S.surfelCells++;
      let L = 0;
      if (on) {
        c.mesh.visible = v.boxVisible(c.box);
        if (!c.mesh.visible) continue;
        const k = v.pxAt(c.box.distanceToPoint(v.cam));
        let detail = this.surfelDetail.get(c);
        if (!detail) this.surfelDetail.set(c, detail = K.map(q => c.size / Math.sqrt(q)));
        L = c.level = pickLevel(c.level, detail, k, tol);
      } else c.mesh.visible = true;
      S.surfelCellsDrawn++;
      S.surfelLod[L]++;
      const frac = density * K[L];
      c.count = Math.min(c.n, Math.max(1, Math.round(c.n * frac)));
      c.k = Math.min(L ? 3 : 2.2, 1 / Math.sqrt(frac));
      if (this.testSurf.length) c.geo.instanceCount = c.count;
    }
    // インスタンスの束（小さな生き物・挟める物）・ボーンで動かすメッシュ（ほかのカニなど）
    for (const il of this.instLods) on ? il.apply(v) : il.off();
    this.shrimpHerd?.applyScale(v, on);
    this.tenagaHerd?.applyScale(v, on);
    this.fieldMaterials.updateJoints();
    this.updateBonedLods(v);
    this.fieldMaterials.draw(v, editing, hid, this.fieldMeshes.stand.visible || hid.includes(this.fieldMeshes.stand));
    return () => {
      for (const m of hid) m.visible = true;
    };
  }

  /** 後処理へ渡す値（見た目の調整の入 / 切をかけた後。毎フレーム作らない） */
  readonly postS = { palette: '', outline: 0, outlineThresh: 0, outlineDarken: 0, dither: 0, ditherMatrix: 4, colorLevels: 6 };

  /** 設備の見た目（AquaEquipView）：動く部品のメッシュを置く場面と材質（ふつうの面・自ら光る面） */
  equipHost(): { scene: THREE.Scene; solid: THREE.Material; glow: THREE.Material } {
    this.equipMats ??= { solid: this.meshMaterial(false, { OCCLUDER_CUT: '' }), glow: new THREE.ShaderMaterial({ vertexShader: meshVertex, fragmentShader: emissiveFragment }) };
    return { scene: this.meshScene, ...this.equipMats };
  }
  private equipMats: { solid: THREE.Material; glow: THREE.Material } | null = null;

  /** エアレーションの見た目（AquaAirView）：不透明・効果・半透明の場面、泡の材質（共有）、水面の泡立ちのユニフォーム、カメラ */
  airHost() {
    const e = this.equipHost();
    return {
      scene: e.scene, solid: e.solid, fx: this.fxScene, alpha: this.alphaScene, uniforms: this.uniforms as Record<string, THREE.IUniform>,
      bubbleMaterial: this.bubbleMat as THREE.Material, water: this.waterMat.uniforms.uAir.value as THREE.Vector4, camera: () => this.camera as THREE.Camera,
    };
  }

  /** 見た目の調整（AquaLook の LOOK）をユニフォームへ書く。標準の値ならこれまでと同じ値になる */
  private applyLook() {
    const L = LOOK, D = LOOK_DEF, O = LOOK_ORIG, u = this.uniforms;
    if (this.lightRevision !== this.lighting.revision) {
      this.lightRevision = this.lighting.revision;
      u.uHomeLight.value!.needsUpdate = true;
    }
    this.tankTextures.update(this.lighting);
    const ambient = Math.max(LIGHT_TUNE.ambient, this.lowLightFloor);
    u.uHomeAmbient.value = this.landscapeFill?Math.max(ambient,.92):ambient;
    u.uHomeAmbientExtent.value.w = this.landscapeFill?0:ambientInvRadiusSq();
    // 夜：カニから離れた部屋では画面補正を LIGHT_TUNE.nightRoom の割合まで弱める（物理の環境光 ambient は下回らない）
    const far = Math.max(LIGHT_TUNE.ambient, this.lowLightFloor * (1 - this.nightDim * LIGHT_TUNE.nightRoom));
    u.uHomeNightDim.value.set(ambient > 0 ? 1 - far / ambient : 0, 1 / (LIGHT_TUNE.nightNear * METRE) ** 2);
    const ambientColor = LIGHT_TUNE.ambientColor;
    u.uHomeAmbientColor.value.setRGB((ambientColor >> 16 & 255)/255, (ambientColor >> 8 & 255)/255, (ambientColor & 255)/255);
    u.uTankScatterPower.value.set(LIGHT_TUNE.tankDiffuse, LIGHT_TUNE.tankBounce);
    u.uSkyColor.value.setRGB(...lookRGB(L.skyColor, D.skyColor, O.sky));
    u.uGroundColor.value.setRGB(...lookRGB(L.groundColor, D.groundColor, O.ground));
    this.shafts.update(this.lighting, L.shaftsOn ? L.shafts : 0, this.fx);
    const room = this.lighting.sample(0, TANK.waterY+.1, 0);
    u.uWaterFog.value.set(...lookRGB(L.waterColor, D.waterColor, O.waterFog, Math.min(1, .14 + room * 1.6)));
    u.uWaterAbsorb.value.set(...lookRGB(L.absorbColor, D.absorbColor, O.absorb));
    u.uWaterDensity.value = L.density;
    u.uWaterHaze.value = L.hazeOn ? L.haze : 0;
    u.uWaterScreen.value = L.waterScreen ? 1 : 0;
    u.uWaterFogMax.value = 1 - L.clarity;
    u.uCaustic.value = L.causticOn && this.lighting.tankPower > .001 ? L.caustic : 0;
    u.uWaterAtten.value = L.atten;
    u.uWaveAmp.value = L.waveOn ? L.wave : 0;
    u.uCurrent.value = L.current;
    if (L.landOn) u.uLandTint.value.set(...lookRGB(L.landColor, D.landColor, O.land, L.landColor === D.landColor ? L.landBright / D.landBright : L.landBright));
    else u.uLandTint.value.set(1, 1, 1);
    u.uDapple.value = L.landOn ? L.dapple * Math.min(1, this.lighting.tankPower) : 0;
    const pu = this.pipeline.post.uniforms;
    pu.uGradeOn.value = L.gradeOn ? 1 : 0;
    if (L.gradeOn) {
      pu.uGrade.value.set(Math.pow(2, L.exposure), L.contrast, L.saturation, L.bright);
      const t = L.temperature;
      pu.uTint.value.set(1 + t * 0.18, 1 + t * 0.03, 1 - t * 0.2);
    }
    pu.uBloom.value.set(L.bloomOn ? L.bloom : 0, L.bloomThresh, L.bloomSpread);
    pu.uVignette.value.set(L.vignetteOn ? L.vignette : 0, L.vignetteRange);
  }

  /** 胴体・脚・口のボーンを 0 にした組（鋏の 1〜6 番だけ写す） */
  private hiddenBones(): THREE.Matrix4[] {
    const B = this.bodyHidden, src = this.rig.bones;
    if (B.length !== src.length) {
      B.length = 0;
      for (let i = 0; i < src.length; i++) B.push(new THREE.Matrix4().makeScale(0, 0, 0));
    }
    for (let i = 1; i <= 6; i++) if (this.crabMiss & (1 << i)) B[i].makeScale(0, 0, 0);
    else B[i].copy(src[i]);
    for (let i = CRAB_BONE_COUNT; i < src.length; i++) B[i].copy(src[i]);
    return B;
  }

  /** 失った部位のボーンを 0 にした組 */
  private masked(): THREE.Matrix4[] {
    const B = this.maskBones, src = this.rig.bones;
    while (B.length < src.length) B.push(new THREE.Matrix4());
    for (let i = 0; i < src.length; i++) if (i < CRAB_BONE_COUNT && this.crabMiss & (1 << i)) B[i].makeScale(0, 0, 0);
    else B[i].copy(src[i]);
    return B;
  }

  /**
   * ボーンで動かすメッシュ（外敵のザリガニなど）：カニと同じシェーダー・光。bones は CRAB_BONE_COUNT 個（足りない分は単位行列で埋める）。
   * 位置・向きは mesh.matrix を呼ぶ側が毎フレーム書く
   */
  addBonedMesh(tri: TriMesh, bones: THREE.Matrix4[], lods: TriMesh[] = []): THREE.Mesh {
    while (bones.length < CRAB_BONE_COUNT) bones.push(new THREE.Matrix4());
    const mat = this.meshMaterial(true);
    mat.uniforms.uBones = { value: bones };
    mat.uniforms.uCrabFade = { value: new THREE.Vector2(0, 0) };
    mat.uniforms.uCrabSoft = { value: new THREE.Vector4(1, 1, 1, 0) };
    mat.uniforms.uCrabPal = { value: palVecs(null) };
    setSurface(mat, tri);
    const mesh = new THREE.Mesh(this.acquireGeo(tri), mat);
    mesh.userData.tri = tri;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.meshScene.add(mesh);
    this.stats.tris += tri.triCount;
    // 視野外を描かない・遠くは粗い形（lods）で描く（updateBonedLods）
    this.bonedLods.set(mesh, { tris: [tri, ...lods], detail: [tri, ...lods].map(meanEdge), level: 0, held: new Set([tri]) });
    return mesh;
  }

  removeBonedMesh(mesh: THREE.Mesh) {
    this.meshScene.remove(mesh);
    const tri = mesh.userData.tri as TriMesh;
    this.stats.tris -= tri.triCount;
    const b = this.bonedLods.get(mesh);
    if (b) for (const t of b.held) this.releaseGeo(t);
    else this.releaseGeo(tri);
    this.bonedLods.delete(mesh);
    (mesh.material as THREE.Material).dispose();
  }

  /** ボーンで動かすメッシュ（ほかのカニ・ザリガニ・卵）：視野外は描かない（three.js の視錐台の判定）・遠くは粗い形 */
  private updateBonedLods(view: ScaleView) {
    const S = SCALE_STATS, c = this.v4;
    for (const [mesh, b] of this.bonedLods) {
      if (!mesh.visible) continue;
      S.boned++;
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const e = mesh.matrixWorld.elements, s = Math.hypot(e[0], e[1], e[2]);
      const prop = mesh.userData.limbProp as Prop | undefined;
      if (prop) c.fromArray(prop.p);
      else c.copy(g.boundingSphere!.center).applyMatrix4(mesh.matrixWorld);
      // （脚・鋏はボーンで動くので、静止姿勢の球より 1.5 倍の余裕）
      const r = Math.max(g.boundingSphere!.radius * s, prop?.rb ?? 0) * 1.5;
      const vis = SCALE.freeze || view.sphereVisible(c.x, c.y, c.z, r);
      // three.js の判定は使わず、描くかを layers で決める（visible は持ち主が決める）
      mesh.layers.set(vis || !SCALE.on ? 0 : 31);
      if (!vis && SCALE.on) {
        S.bonedCulled++;
        continue;
      }
      const L = SCALE.on && !SCALE.freeze ? pickLevel(b.level, b.detail, view.pxAt(Math.max(0, c.distanceTo(view.cam) - r)) * s, SCALE.bodyPx * SCALE.bias) : 0;
      S.bonedLod[Math.min(3, L)]++;
      if (L !== b.level) {
        b.level = L;
        const t = b.tris[L];
        if (!b.held.has(t)) {
          b.held.add(t);
          this.acquireGeo(t);
        }
        mesh.geometry = this.geoCache.get(t)!.geo;
      }
    }
  }

  /** いまのカニの姿勢（全部のボーン。失った部位も含む）と、根（世界）。切り離した部位を作るとき */
  crabPose(): { bones: THREE.Matrix4[]; root: THREE.Matrix4; tri: TriMesh } {
    return { bones: this.rig.bones.map((m) => m.clone()), root: this.rig.root.clone(), tri: this.crabTri };
  }

  /**
   * 切り離した部位の描画を作る：keep のボーンだけを描く。off = 物の中心（根の座標）。物の位置・向きに合わせて動く
   */
  setLimbPose(prop: Prop, bones: THREE.Matrix4[], keep: number, off: readonly number[], tri: TriMesh = this.crabTri, look: { pal?: PalSpec | null; tint?: [number, number] } = {}) {
    this.dropLimbView(prop);
    const B = maskBones(bones, ~keep);
    const mesh = this.addBonedMesh(tri, B);
    mesh.userData.limbProp = prop;
    const mat = mesh.material as THREE.ShaderMaterial;
    const tc = look.tint?.[0] ?? 0xffffff;
    mat.uniforms.uCrabSoft = { value: new THREE.Vector4(((tc >> 16) & 255) / 255, ((tc >> 8) & 255) / 255, (tc & 255) / 255, look.tint?.[1] ?? 0) };
    mat.uniforms.uCrabPal = { value: palVecs(look.pal ?? null) };
    this.limbViews.set(prop, { mesh, off: new THREE.Vector3(off[0], off[1], off[2]), bones: B });
  }

  private dropLimbView(prop: Prop) {
    const v = this.limbViews.get(prop);
    if (!v) return;
    this.removeBonedMesh(v.mesh);
    this.limbViews.delete(prop);
  }

  private readonly limbSeen = new Set<Prop>();
  private readonly limbOff = new THREE.Matrix4();
  /** 切り離した部位の描画を物に合わせる（無くなった物の描画は消す） */
  private updateLimbViews() {
    const seen = this.limbSeen;
    seen.clear();
    for (const p of this.extraProps) if (p.kind === 'limb' || p.kind === 'corpse') seen.add(p);
    for (const p of [...this.limbViews.keys()]) if (!seen.has(p)) this.dropLimbView(p);
    for (const [p, v] of this.limbViews) {
      this.q4.set(p.q[0], p.q[1], p.q[2], p.q[3]);
      this.m4.compose(this.v4.set(p.p[0], p.p[1], p.p[2]), this.q4, this.s4.setScalar(p.food?.kind === 'crayfish' ? 0.45 + 0.55 * Math.cbrt(p.left) : 1));
      v.mesh.matrix.copy(this.m4).multiply(this.limbOff.makeTranslation(-v.off.x, -v.off.y, -v.off.z));
      v.mesh.matrixWorld.copy(v.mesh.matrix);
    }
  }

  /** 世界座標 → 画面（CSS px）。画面外・背後なら null */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const canvas = this.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    // 低解像度ターゲットは端に 2 画素の余白があるので、そのぶん画面の座標に直す
    const p = this.pipeline;
    const sx = (v.x * 0.5 + 0.5) * p.lowW - (p.lowW - p.canvasLowW) / 2;
    const sy = (0.5 - v.y * 0.5) * p.lowH - (p.lowH - p.canvasLowH) / 2;
    return { x: rect.left + (sx / p.canvasLowW) * rect.width, y: rect.top + (sy / p.canvasLowH) * rect.height };
  }
}
