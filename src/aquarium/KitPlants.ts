/**
 * 配布の Objects Kit（なちゃっと水族館・CC0）の水草 13 種を本編の水草にする（2026-12-15。docs/aquarium/kit-plants/report.md）。
 *
 * - 形と質感：配布の glb をそのまま（葉の切り抜き・両面・頂点色の陰）。実寸（m）を本編の縮尺（WORLD_PER_MM）で描く。
 * - 登録：フィールドエディターの分類「水草」に未配置の原型（`plant:kit-<id>`）として出す。ユーザーが「新規配置」で置く（AI は置かない）。
 *   根元は置いた所の真下の面（砂・岩・流木）に合わせる（属性「下の面に植える」）。
 * - 既存の水草の仕組みにつなぐ：置いた株は植物の表（PlantTable）に 1 本として入り、カニ・挟んだ物が押すとしなる（PlantField）、
 *   鋏で茎を挟んで引く・抜く・ちぎる（AquaCatch の PlantGrab）が同じ。抜いた株・ちぎった上の部分は挟んだまま運べるかけら
 *   （WeedPieces の模型のかけら）になり、砂の上で放すとそこに根付く（移植）。
 * - 揺れ：水の流れ（AquaCurrent.currentAt）の向きへ高さの 2 乗でなびき、静かな水でも葉先がゆっくり揺れる。曲げは円盤の水草と同じ式
 *   （render/surfel/plantBend.ts）。
 * - 読み込み：置いた種だけ読む。生き物検証場では `?kitplants=all`（または `?kitplants=vallis,rotala`）で見本の列を植える。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_PER_MM } from './AquaCreatureSize';
import { attrOf, clonesOf, effXf, FIELD, hiddenField, mapPoint, registerField, xfMatrix, type FieldAttr, type FieldLayout, type V3 } from './AquaField';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { PLANT_BEND_DECL, PLANT_BEND_FN } from '../render/surfel/plantBend';
import type { KitMaterialMaker } from './KitShrimp';
import type { PlantField } from './AquaPlants';
import type { AquariumWorld } from './AquariumWorld';
import type { PointsOut } from './AquariumBuild';

/** 植物の種類（AquaPlants.PLANT_PARAMS・AquaCatch.PLANT_PULL の番号）：しなり方・抜く強さ・ちぎれるか */
const KIND = { tape: 0, stem: 1, fern: 2, broad: 3, fine: 4 } as const;

export interface KitPlantDef {
  id: string;
  label: string;
  sci: string;
  /** 配布の大きさ（砂の上。幅 × 高さ × 奥行、cm）。配布の README の値 */
  cm: readonly [number, number, number];
  kind: number;
  /** 岩・流木に着生する（根元は置いた所の真下の面。砂でも岩でも） */
  epiphyte?: boolean;
  /** 静かな水での葉先の揺れ（世界の長さ。草の高さに対して） */
  sway: number;
  /** 水流でのなびきやすさ（流れの速さに掛ける） */
  drag: number;
}

export const KIT_PLANTS: readonly KitPlantDef[] = [
  { id: 'vallis', label: 'バリスネリア', sci: 'Vallisneria spiralis 相当', cm: [55, 62, 44], kind: KIND.tape, sway: 0.05, drag: 1.2 },
  { id: 'sword', label: 'アマゾンソード', sci: 'Echinodorus grisebachii 相当', cm: [62, 30, 55], kind: KIND.broad, sway: 0.015, drag: 0.35 },
  { id: 'swordUp', label: 'アマゾンソード（立つ）', sci: 'Echinodorus grisebachii 相当', cm: [33, 33, 24], kind: KIND.broad, sway: 0.015, drag: 0.35 },
  { id: 'rotala', label: 'ロタラ', sci: 'Rotala rotundifolia 相当', cm: [17, 22, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'ludwigia', label: 'ルドウィジア・ルビン', sci: 'Ludwigia repens × arcuata', cm: [21, 22, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'hygro', label: 'ハイグロフィラ', sci: 'Hygrophila polysperma 相当', cm: [18, 24, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'crypt', label: 'クリプトコリネ', sci: 'Cryptocoryne wendtii 相当', cm: [26, 14, 20], kind: KIND.broad, sway: 0.012, drag: 0.3 },
  { id: 'anubias', label: 'アヌビアス・ナナ', sci: 'Anubias barteri var. nana', cm: [12, 7, 11], kind: KIND.broad, epiphyte: true, sway: 0.006, drag: 0.15 },
  { id: 'fern', label: 'ミクロソリウム', sci: 'Leptochilus pteropus（旧 Microsorum pteropus）', cm: [20, 9, 28], kind: KIND.fern, epiphyte: true, sway: 0.012, drag: 0.3 },
  { id: 'moss', label: 'ウィローモス', sci: 'Taxiphyllum barbieri 相当', cm: [14, 2, 15], kind: KIND.fine, epiphyte: true, sway: 0.004, drag: 0.2 },
  { id: 'hair', label: 'ショートヘアーグラス', sci: 'Eleocharis acicularis 相当', cm: [14, 8, 14], kind: KIND.fine, sway: 0.012, drag: 0.6 },
  { id: 'hc', label: 'キューバパールグラス', sci: 'Hemianthus callitrichoides', cm: [14, 2, 14], kind: KIND.fine, sway: 0.003, drag: 0.15 },
  { id: 'montecarlo', label: 'ニューラージパールグラス', sci: 'Micranthemum tweediei', cm: [16, 3, 16], kind: KIND.fine, sway: 0.004, drag: 0.2 },
];

/** 配布の 1 m を本編の長さへ */
const WU_PER_M = WORLD_PER_MM * 1000;
const SRC = 'plant:kit-';
const CAT = '水草';

const ATTRS: FieldAttr[] = [
  { key: 'snap', label: '下の面に植える', kind: 'bool', def: true, desc: '根元を置いた所の真下の面（砂・岩・流木）に合わせる。外すと置いた高さのまま' },
];

function dims(d: KitPlantDef): [number, number, number] {
  return [d.cm[0] / 100 * WU_PER_M, d.cm[1] / 100 * WU_PER_M, d.cm[2] / 100 * WU_PER_M];
}

/** エディターの影：草の広がりを表す 2 枚の交差した板と、根元の菱形（本物の形はプレイ中に描く） */
function preview(d: KitPlantDef) {
  const [w, h, dd] = dims(d), mb = new MeshBuilder();
  const g = [70, 140, 60] as const;
  for (const [ax, az] of [[w / 2, 0], [0, dd / 2]] as const) {
    const a = mb.vertex(-ax, 0, -az, az, 0, -ax, ...g, 0.8, 0), b = mb.vertex(ax, 0, az, az, 0, -ax, ...g, 0.8, 0);
    const c = mb.vertex(ax * 0.7, h, az * 0.7, az, 0, -ax, ...g, 0.8, 0), e = mb.vertex(-ax * 0.7, h, -az * 0.7, az, 0, -ax, ...g, 0.8, 0);
    mb.tri(a, b, c, az, 0, -ax); mb.tri(a, c, e, az, 0, -ax);
    mb.tri(a, c, b, -az, 0, ax); mb.tri(a, e, c, -az, 0, ax);
  }
  return mb.finish();
}

function shapeOf(d: KitPlantDef) {
  const [w, h, dd] = dims(d);
  const box = { min: [-w / 2, 0, -dd / 2] as V3, max: [w / 2, h, dd / 2] as V3 };
  // 選ぶときの形：草の広がりの楕円柱
  const sd = (x: number, y: number, z: number) => Math.max(Math.hypot(x / (w / 2), z / (dd / 2)) - 1, Math.abs(y - h / 2) - h / 2) * Math.min(w, dd) / 2;
  return { box, sd, preview: () => preview(d), noContact: true };
}

/** 登録（起動時に 1 回）：種ごとの未配置の原型と、配置データにある複製 */
export function registerKitPlants(layout: FieldLayout = FIELD.layout) {
  for (const d of KIT_PLANTS) {
    const src = SRC + d.id;
    for (const id of [src, ...clonesOf(src, layout).map((c) => c.id)]) {
      registerField({
        id, src: id === src ? undefined : src, kind: 'prop', cat: CAT, adapter: 'static', catalogOnly: id === src,
        label: `${d.label}${id === src ? '' : ' ' + id.split('~')[1]}`, attrs: ATTRS, pivot: [0, 0, 0],
        variant: () => shapeOf(d),
        ops: { create: true, dup: true, del: true, rot: [true, true, true], scale: [true, true, true] },
        ...shapeOf(d),
        note: `${d.sci}。配布の Objects Kit（CC0）の模型。実寸 ${d.cm.join(' × ')} cm（幅・高さ・奥行）。` +
          (d.epiphyte ? '岩・流木の上に置くとそこに着生する。' : '砂の上に植える。') + 'カニが押すとしなり、鋏で抜く・移植できる。',
      });
    }
  }
}

/** 置いた 1 株 */
export interface KitPlantPlaced {
  fid: string;
  def: KitPlantDef;
  /** 根元（世界） */
  root: V3;
  /** 模型の座標 → 世界（向き・大きさ。平行移動は root） */
  basis: THREE.Matrix4;
  /** 本編の高さ（世界） */
  height: number;
  /** 植物の表の番号（PlantField） */
  pid: number;
}

/** 生き物検証場の見本の列（?kitplants=all・?kitplants=vallis,rotala）。カニの出る所の前、左から右へ */
function sampleIds(): string[] {
  const q = new URLSearchParams(location.search).get('kitplants');
  if (!q) return [];
  return q === 'all' ? KIT_PLANTS.map((d) => d.id) : q.split(',').filter((id) => KIT_PLANTS.some((d) => d.id === id));
}

/**
 * 置いた株の根元を決め、植物の表へ 1 本ずつ足す（AquariumBuild.buildAquariumSurfels から。円盤は足さない）。
 * 表の高さは模型の高さ（水面を越える分は水面の少し下まで縮める：長い葉は水面に沿って伸びる代わり）
 */
export function anchorKitPlants(P: PointsOut, world: AquariumWorld): KitPlantPlaced[] {
  const out: KitPlantPlaced[] = [];
  const waterTop = world.bounds.waterY - 0.15;
  const add = (fid: string, d: KitPlantDef, m: THREE.Matrix4, at: V3, snap: boolean) => {
    const root: V3 = [...at];
    if (snap) root[1] = world.surfaceBelow(at[0], at[1] + 0.3, at[2]);
    const up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    let height = dims(d)[1] * up.length();
    // 水面を越える株は、形を保ったまま小さく（若い株）。縦だけ縮めると葉の形が崩れる
    if (root[1] + height > waterTop && height > 0.5) {
      const k = Math.max(0.25, (waterTop - root[1]) / height);
      m.multiply(new THREE.Matrix4().makeScale(k, k, k));
      height *= k;
    }
    P.anchor(root[0], root[1], root[2], d.kind);
    const pid = P.plants.kind.length - 1;
    P.plants.top[pid] = root[1] + height;
    P.noAnchor();
    out.push({ fid, def: d, root, basis: m, height, pid });
  };
  for (const d of KIT_PLANTS) {
    for (const c of clonesOf(SRC + d.id)) {
      if (hiddenField(c.id)) continue;
      const xf = xfMatrix(effXf(c.id), [0, 0, 0]);
      const at = mapPoint(xf, 0, 0, 0);
      const m = new THREE.Matrix4().set(xf[0], xf[1], xf[2], 0, xf[4], xf[5], xf[6], 0, xf[8], xf[9], xf[10], 0, 0, 0, 0, 1);
      add(c.id, d, m, at, !!attrOf(c.id, 'snap', true as boolean));
    }
  }
  // 見本の列（保存しない）。生き物検証場ではカニの出る所（−5.9, 4.9。+x を向く）のまわり、本編の水槽では砂の広場（−9.2, 6.6）のまわり。
  // 水の中の底（水面より 1 以上深い所）に、左から順に詰め、越えたら次の列へ
  const ids = sampleIds();
  const lab = world.stand.lab;
  const xc = lab ? -5.9 : -9.2, zc = lab ? 4.9 : 6.6;
  const rows = [zc + 2.6, zc - 2.6, zc + 7.2, zc - 7.2];
  let r = 0, x = xc - 9;
  for (const [n, id] of ids.entries()) {
    const d = KIT_PLANTS.find((k) => k.id === id)!, w = Math.max(1.2, dims(d)[0] * 0.55);
    for (let tries = 0; tries < 80 && r < rows.length; tries++) {
      const px = x + w / 2, z = rows[r];
      const ok = world.insideTank(px, z, 0.4) && world.groundAt(px, z) < waterTop - 1;
      if (ok || px > world.bounds.maxX) {
        if (ok) break;
        r++;
        x = xc - 9;
        continue;
      }
      x += 0.5;
    }
    if (r >= rows.length) break;
    const px = x + w / 2, z = rows[r];
    add(`sample:${id}`, d, new THREE.Matrix4().makeRotationY(0.4 * n), [px, world.groundAt(px, z), z], true);
    x += w;
  }
  return out;
}

/** 頂点：模型の座標 → 世界、水流と揺れ、かき分けの曲げ（円盤の水草と同じ式）。かけら（uPlantI < 0）は曲げない */
const KIT_PLANT_VERT = /* glsl */ `
uniform vec4 uKitColor;
uniform float uPlantI;
uniform vec4 uSway;   // xz = 草の先のなびき（世界）、z = 静かな水での揺れの大きさ、w = 位相
uniform float uKitH;  // 模型の高さ（模型の座標）
uniform vec2 uClip;   // x = 0 切らない / 1 下だけ描く / 2 上だけ描く、y = 切った高さ（模型の座標）
uniform float uTime;
${PLANT_BEND_DECL}
${PLANT_BEND_FN}
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vMisc;
varying vec3 vRest;
varying vec3 vRestN;
varying float vKitA;
varying vec2 vKitUv;
varying float vKitClip;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  float f = clamp(position.y / max(uKitH, 1e-4), 0.0, 1.0);
  if (uPlantI >= 0.0) {
    // 水流へなびく（高さの 2 乗）＋ 静かな水でもゆっくり揺れる（葉ごとに少しずれる）
    float f2 = f * f;
    vec2 wob = vec2(sin(uTime * 0.83 + uSway.w + wp.x * 1.7 + wp.y * 0.9), cos(uTime * 0.61 + uSway.w * 1.3 + wp.z * 1.5 + wp.y * 0.7));
    wp.xz += (uSway.xy + wob * uSway.z) * f2;
    wp.xyz = pppPlantBend(wp.xyz, uPlantI, normalize(modelMatrix[1].xyz));
  }
  vWorld = wp.xyz;
#if defined(USE_COLOR_ALPHA)
  vColor = pow(max(color.rgb * uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#elif defined(USE_COLOR)
  vColor = pow(max(color * uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#else
  vColor = pow(max(uKitColor.rgb, 0.0), vec3(1.0 / 2.2));
#endif
  vKitA = uKitColor.a;
  vRest = position;
  vRestN = normal;
  vKitUv = uv;
  vMisc = vec2(1.0, 0.25);
  vKitClip = uClip.x < 0.5 ? 1.0 : uClip.x < 1.5 ? uClip.y - position.y : position.y - uClip.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

interface Part { geo: THREE.BufferGeometry; map?: THREE.Texture; color: THREE.Color; mask: boolean; cut: number; double: boolean; local: THREE.Matrix4 }
interface Loaded { parts: Part[]; h: number }

const loaded = new Map<string, Promise<Loaded>>();
function loadPlant(id: string): Promise<Loaded> {
  let p = loaded.get(id);
  if (!p) {
    p = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}creature-kit/plants/${id}.glb`).then((g) => {
      const parts: Part[] = [];
      g.scene.updateMatrixWorld(true);
      let h = 0;
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.map) mat.map.colorSpace = THREE.NoColorSpace;
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
        h = Math.max(h, bb.max.y);
        // 揺れ・曲げで外へ出る分、見える範囲の判定を広げる
        m.geometry.computeBoundingSphere();
        m.geometry.boundingSphere!.radius *= 1.35;
        parts.push({ geo: m.geometry, map: mat.map ?? undefined, color: mat.color.clone(), mask: mat.alphaTest > 0 || mat.transparent,
          cut: mat.alphaTest > 0 ? mat.alphaTest : 0.5, double: mat.side === THREE.DoubleSide, local: m.matrixWorld.clone() });
      });
      return { parts, h: Math.max(h, 0.01) };
    });
    loaded.set(id, p);
  }
  return p;
}

interface Drawn { placed: KitPlantPlaced; group: THREE.Group; mats: THREE.ShaderMaterial[]; uniforms: { uSway: THREE.IUniform<THREE.Vector4>; uClip: THREE.IUniform<THREE.Vector2>; uPlantI: THREE.IUniform<number> }; h: number; phase: number; cut: boolean }

/** 置いた株の描画・揺れ・抜いたかけら・移植 */
export class KitPlantView {
  private readonly drawn: Drawn[] = [];
  private readonly flow = [0, 0, 0];
  readonly stats = { plants: 0, tris: 0, replanted: 0 };
  /** 抜いて運んでいる株（かけら）：植物の番号 → かけら */
  private readonly carried = new Map<number, { prop: { p: number[]; q: number[]; held: boolean }; rootLocal: THREE.Vector3; held: boolean; piece: THREE.Group; drop: () => void }>();

  constructor(private readonly scene: THREE.Object3D, private readonly make: KitMaterialMaker, private readonly field: PlantField,
    readonly placed: readonly KitPlantPlaced[], private readonly world: AquariumWorld,
    private readonly currentAt: (x: number, y: number, z: number, out: number[]) => number[]) {}

  /** 置いた種を読み、株ごとに描く物を作る（読めない種は描かない：当たり・しなりの表はそのまま） */
  async load(diag: (m: string) => void) {
    await Promise.all(this.placed.map(async (pl, n) => {
      const L = await loadPlant(pl.def.id).catch((e) => { diag(`水草 ${pl.def.id} を読めない：${e}`); return null; });
      if (!L) return;
      const d = this.build(pl, L, pl.pid, 0);
      d.phase = n * 2.39;
      this.drawn.push(d);
      this.scene.add(d.group);
      this.stats.plants++;
    }));
  }

  private build(pl: KitPlantPlaced, L: Loaded, pid: number, clipMode: number, clipY = 0): Drawn {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const uSway = { value: new THREE.Vector4(0, 0, 0, 0) }, uClip = { value: new THREE.Vector2(clipMode, clipY) }, uPlantI = { value: pid };
    const mats: THREE.ShaderMaterial[] = [];
    for (const part of L.parts) {
      const defines: Record<string, string> = { KIT_PLANT: '' };
      if (part.map) defines.KIT_TEX_VC = '';
      if (part.mask) defines.KIT_MASK = '';
      if (clipMode) defines.KIT_CLIP = '';
      const mat = this.make({
        defines, vertexColors: !!part.geo.getAttribute('color'), side: part.double ? THREE.DoubleSide : THREE.FrontSide, vertex: KIT_PLANT_VERT,
        uniforms: { ...this.field.uniforms, uKitColor: { value: new THREE.Vector4(part.color.r, part.color.g, part.color.b, 1) }, uKitMap: { value: part.map ?? null },
          uKitCut: { value: part.cut }, uKitH: { value: L.h }, uSway, uClip, uPlantI },
      }) as THREE.ShaderMaterial;
      mats.push(mat);
      const mesh = new THREE.Mesh(part.geo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(part.local);
      group.add(mesh);
      this.stats.tris += (part.geo.index ? part.geo.index.count : part.geo.getAttribute('position').count) / 3;
    }
    const m = new THREE.Matrix4().makeTranslation(pl.root[0], pl.root[1], pl.root[2]).multiply(pl.basis).multiply(new THREE.Matrix4().makeScale(WU_PER_M, WU_PER_M, WU_PER_M));
    group.matrix.copy(m);
    group.updateMatrixWorld(true);
    return { placed: pl, group, mats, uniforms: { uSway, uClip, uPlantI }, h: L.h, phase: 0, cut: false };
  }

  /** 毎フレーム：抜いた株を隠す・ちぎった株を切る・水流のなびき・運んでいる株の移植 */
  update() {
    const F = this.field;
    for (const d of this.drawn) {
      const i = d.placed.pid;
      // 抜いた株は根元に描かない（運んでいる間はかけらが描く）
      d.group.visible = !F.removed[i];
      if (F.removed[i]) continue;
      // ちぎった：残った根元の側だけ描く（模型の座標の高さで切る）
      const cutH = F.cutH[i];
      if (!d.cut && cutH < d.placed.height - 1e-3) {
        d.cut = true;
        for (const m of d.mats) { m.defines.KIT_CLIP = ''; m.needsUpdate = true; }
        d.uniforms.uClip.value.set(1, d.h * cutH / d.placed.height);
      }
      const [x, y, z] = d.placed.root, H = d.placed.height;
      const c = this.currentAt(x, y + H * 0.6, z, this.flow);
      const k = d.placed.def.drag;
      // なびき：流れの速さに比例（草の高さの 4 割まで）
      let ox = c[0] * k * H * 0.5, oz = c[2] * k * H * 0.5;
      const ol = Math.hypot(ox, oz), lim = H * 0.4;
      if (ol > lim) { ox *= lim / ol; oz *= lim / ol; }
      d.uniforms.uSway.value.set(ox, oz, d.placed.def.sway * H, d.phase);
    }
    for (const [i, c] of this.carried) {
      if (c.held && !c.prop.held) this.tryReplant(i, c);
      c.held = c.prop.held;
    }
  }

  /**
   * 抜いた・ちぎった株を、挟んで運べるかけらにする（WeedPieces の模型のかけら）。i = 植物の番号、cutY = ちぎった高さ（世界。null = 抜いた）。
   * かけらの原点は at（つかみ点）、描く物は株の形（ちぎったら切った所より上だけ）
   */
  piece(i: number, cutY: number | null, at: readonly number[]): { mesh: THREE.Group; semi: V3; dispose: () => void; bind: (prop: { p: number[]; q: number[]; held: boolean }) => void } | null {
    const d = this.drawn.find((x) => x.placed.pid === i);
    if (!d) return null;
    const pl = d.placed;
    const clipY = cutY === null ? 0 : d.h * Math.max(0, cutY - pl.root[1]) / pl.height;
    const L = { parts: d.group.children.map((o, n) => {
      const mesh = o as THREE.Mesh, mat = d.mats[n];
      return { geo: mesh.geometry, map: mat.uniforms.uKitMap.value ?? undefined, color: new THREE.Color(mat.uniforms.uKitColor.value.x, mat.uniforms.uKitColor.value.y, mat.uniforms.uKitColor.value.z),
        mask: 'KIT_MASK' in mat.defines, cut: mat.uniforms.uKitCut.value, double: mat.side === THREE.DoubleSide, local: mesh.matrix.clone() };
    }), h: d.h };
    const p = this.build(pl, L, -1, cutY === null ? 0 : 2, clipY);
    // 株の世界の形 → かけらの原点（つかみ点）からの相対へ
    const inner = new THREE.Group();
    inner.matrixAutoUpdate = false;
    inner.matrix.copy(new THREE.Matrix4().makeTranslation(-at[0], -at[1], -at[2]).multiply(p.group.matrix));
    for (const ch of [...p.group.children]) inner.add(ch);
    const piece = new THREE.Group();
    piece.matrixAutoUpdate = false;
    piece.add(inner);
    this.scene.add(piece);
    const [w, , dd] = dims(pl.def);
    const len = cutY === null ? pl.height : Math.max(0.05, pl.root[1] + pl.height - cutY);
    const semi: V3 = [Math.min(0.14, w * 0.15), Math.min(0.14, len * 0.25), Math.min(0.14, dd * 0.15)];
    const rootLocal = new THREE.Vector3(pl.root[0] - at[0], pl.root[1] - at[1], pl.root[2] - at[2]);
    const dispose = () => {
      this.scene.remove(piece);
      for (const m of p.mats) m.dispose();
      this.carried.delete(i);
    };
    return { mesh: piece, semi, dispose, bind: (prop) => {
      // 根ごと抜いた株だけ移植できる（ちぎった上の部分は根が無い）
      if (cutY === null) this.carried.set(i, { prop, rootLocal, held: prop.held, piece, drop: dispose });
    } };
  }

  /** 運んでいた株を放した：根元が砂（・岩）の面の近くで、株が立っていればそこに植え直す */
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private tryReplant(i: number, c: { prop: { p: number[]; q: number[] }; rootLocal: THREE.Vector3; drop: () => void }) {
    const d = this.drawn.find((x) => x.placed.pid === i);
    if (!d) return;
    this.q.set(c.prop.q[0], c.prop.q[1], c.prop.q[2], c.prop.q[3]);
    const up = this.v.set(0, 1, 0).applyQuaternion(this.q).y;
    const r = c.rootLocal.clone().applyQuaternion(this.q).add(new THREE.Vector3(c.prop.p[0], c.prop.p[1], c.prop.p[2]));
    if (!this.world.insideTank(r.x, r.z, 0.1)) return;
    const ground = this.world.surfaceBelow(r.x, r.y + 0.25, r.z);
    if (up < 0.4 || Math.abs(r.y - ground) > Math.max(0.35, d.placed.height * 0.25)) return;
    const root: V3 = [r.x, ground, r.z];
    this.field.replant(i, root);
    d.placed.root = root;
    d.group.matrix.copy(new THREE.Matrix4().makeTranslation(...root).multiply(d.placed.basis).multiply(new THREE.Matrix4().makeScale(WU_PER_M, WU_PER_M, WU_PER_M)));
    d.group.updateMatrixWorld(true);
    c.drop();
    this.replanted?.(c.prop);
    this.stats.replanted++;
  }

  /** 植え直した株のかけら（物）を片づける（main が WeedPieces から外す） */
  replanted?: (prop: { p: number[]; q: number[] }) => void;
}
