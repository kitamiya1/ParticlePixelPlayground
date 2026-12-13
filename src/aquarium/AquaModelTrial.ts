/**
 * 生き物の模型の試作を本編で見る（URL 指定のときだけ読み込む。保存・当たり判定・動きの計算は変えない）。
 *   ?kitfish=medaka|takahaya … 小魚を配布キットの魚（glb・写真の皮・部位の動き）に差し替える
 *   ?redbee                   … エビを実測の輪郭と写真の焼き込みで作ったレッドビーに差し替える
 *   ?kittex=256|512|1024      … キットの魚のテクスチャの長辺（既定 512）
 * 体の長さは今の小魚・エビの模型と同じ（CREATURE_SCALE）。食べる・当たる大きさを変えないため。
 * docs/aquarium/creature-model-method/report.md
 */
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import type { CreatureModel } from './AquariumRenderer';
import { CREATURE_SCALE } from './AquaCreatureSize';
import { KIT_SWIM_GLSL, kitFishUniforms, loadKitFish } from './KitFish';
import { buildRedBeeMesh, loadRedBeePhotos, redBeeGlsl } from './RedBeeModel';

export const KIT_FISH_IDS = ['medaka', 'takahaya'] as const;

export interface ModelTrial {
  fishModel?: CreatureModel;
  shrimpModel?: CreatureModel;
  /** エビの形（TriMesh）と遠くの粗い形 */
  shrimp?: { mesh: TriMesh; lods: TriMesh[] };
}

export async function loadModelTrial(params: URLSearchParams): Promise<ModelTrial> {
  const base = `${import.meta.env.BASE_URL}creature-kit/`;
  const out: ModelTrial = {};
  const id = params.get('kitfish');
  const jobs: Promise<void>[] = [];
  if (id && (KIT_FISH_IDS as readonly string[]).includes(id)) {
    jobs.push(loadKitFish(`${base}fish/${id}.glb`, {
      length: CREATURE_SCALE.fish.model,
      loUrl: `${base}fish/${id}_lo.glb`,
      maxTex: Number(params.get('kittex')) || 512,
    }).then((a) => {
      out.fishModel = { define: 'KIT_FISH', glsl: KIT_SWIM_GLSL, geo: a.geo, lo: a.lo ? [a.lo] : [], uniforms: kitFishUniforms(a), doubleSide: true };
    }));
  }
  if (params.has('redbee')) {
    jobs.push(loadRedBeePhotos(`${base}shrimp/`).then((ph) => {
      const length = CREATURE_SCALE.shrimp.model;
      const mesh = buildRedBeeMesh(ph, { length });
      // 遠くの形：輪の分割と節の刻みを粗く（同じ部位の印を持つので動きはそのまま）
      const lods = [buildRedBeeMesh(ph, { length, ring: 8, step: 1.1 })];
      out.shrimp = { mesh, lods };
      out.shrimpModel = { define: 'REDBEE', glsl: redBeeGlsl(length) };
    }));
  }
  await Promise.all(jobs);
  return out;
}
