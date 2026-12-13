/**
 * 生き物の模型の試作を本編で見る（URL 指定のときだけ読み込む。保存・当たり判定・動きの計算は変えない）。
 *   ?kitfish=medaka|takahaya … 小魚を配布の Fish Kit の魚に差し替える（キットの形の準備・頂点シェーダー・1 匹ごとの FishActor）
 *   ?redbee                   … エビを配布の Squid & Shrimp Kit のレッドビーに差し替える（骨つき glb・逆運動学・触角・腹肢）
 *   ?kittex=256|512|1024      … キットの魚のテクスチャの長辺（既定 512）
 * 体の長さは今の小魚・エビの模型と同じ（CREATURE_SCALE）。食べる・当たる大きさを変えないため。
 * 2026-12-13：短い式で書き直した移植と、ベジェ曲線の管の脚のレッドビー（RedBeeModel.ts）は不採用。
 * docs/aquarium/creature-model-method/report.md
 */
import type { CreatureModel } from './AquariumRenderer';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import { kitFishModel, loadKitFishKit } from './KitFish';
import { loadKitShrimpHerd } from './KitShrimp';

export const KIT_FISH_IDS = ['medaka', 'takahaya'] as const;

export interface ModelTrial {
  fishModel?: CreatureModel;
  shrimpModel?: CreatureModel;
}

/** 本編で描く小魚の上限（群れ + 開発用に足せる数より多め。1 匹ごとの値のテクスチャの行数） */
const FISH_CAP = 512;

export async function loadModelTrial(params: URLSearchParams): Promise<ModelTrial> {
  const base = `${import.meta.env.BASE_URL}creature-kit/`;
  const out: ModelTrial = {};
  const id = params.get('kitfish');
  const jobs: Promise<void>[] = [];
  if (id && (KIT_FISH_IDS as readonly string[]).includes(id)) {
    jobs.push(loadKitFishKit(id, `${base}fish/`).then((f) => {
      const m = kitFishModel(f, { length: CREATURE_SCALE.fish.model, capacity: FISH_CAP, maxTex: Number(params.get('kittex')) || 512 });
      out.fishModel = { define: 'KIT_FISH', glsl: m.glsl, geo: m.geo, lo: m.lo, uniforms: m.uniforms, doubleSide: true, geoScale: m.uniforms.kuXf.value.x, school: m.school, length: m.length };
    }));
  }
  if (params.has('redbee')) {
    jobs.push(loadKitShrimpHerd(base, CREATURE_SCALE.shrimp.model * CREATURE_SIZE.shrimp).then((herd) => {
      out.shrimpModel = { define: 'KIT_SHRIMP', glsl: '', herd };
    }));
  }
  await Promise.all(jobs);
  return out;
}
