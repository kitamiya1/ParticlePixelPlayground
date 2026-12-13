/**
 * 主水槽の小魚は標準でメダカ。保存・当たり判定・動きの計算は従来の fish 枠を使う。
 *   ?kitfish=medaka は標準と同じ。?kitfish=takahaya でタカハヤの模型を試せる。
 *   ?redbee                   … エビを配布の Squid & Shrimp Kit のレッドビーに差し替える（骨つき glb・逆運動学・触角・腹肢）。
 *                               2026-12-13 の改善版：レッドビーの習性（AquaRedBee）と体の動きの上乗せ（RedBeeBody）。docs/aquarium/redbee/report.md
 *   ?redbee=prev              … 改善前（従来版：本編の今のエビの動きをキットへ渡すだけ）
 *   ?kittex=256|512|1024      … キットの魚のテクスチャの長辺（既定 512）
 * 体の長さは今の小魚・エビの模型と同じ（CREATURE_SCALE）。食べる・当たる大きさを変えないため。
 * 2026-12-13：短い式で書き直した移植と、ベジェ曲線の管の脚のレッドビー（RedBeeModel.ts）は不採用。
 * docs/aquarium/creature-model-method/report.md
 */
import type { CreatureModel } from './AquariumRenderer';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import { kitFishModel, loadKitFishKit } from './KitFish';

export const KIT_FISH_IDS = ['medaka', 'takahaya'] as const;

export interface CreatureModels {
  fishModel?: CreatureModel;
  shrimpModel?: CreatureModel;
  /** エビをレッドビーの習性で動かす（?redbee の改善版。AquaLife.redBee） */
  redBee?: boolean;
}

/** 本編で描く小魚の上限（群れ + 開発用に足せる数より多め。1 匹ごとの値のテクスチャの行数） */
const FISH_CAP = 512;

export async function loadCreatureModels(params: URLSearchParams, diag: (message: string) => void): Promise<CreatureModels> {
  const base = `${import.meta.env.BASE_URL}creature-kit/`;
  const id = KIT_FISH_IDS.find(key => key === params.get('kitfish')) ?? 'medaka';
  // 読み込み失敗は種ごとに旧模型へ戻す。エビの試作が失敗してもメダカを維持する。
  const fish = loadKitFishKit(id, `${base}fish/`).then((f): CreatureModel => {
    const m = kitFishModel(f, { length: CREATURE_SCALE.fish.model, capacity: FISH_CAP, maxTex: Number(params.get('kittex')) || 512 });
    return { define: 'KIT_FISH', glsl: m.glsl, geo: m.geo, lo: m.lo, uniforms: m.uniforms, doubleSide: true, geoScale: m.uniforms.kuXf.value.x, school: m.school, length: m.length };
  }).catch(e => { diag(`fish model ${id} failed, using legacy mesh: ${e}`); return undefined; });
  const improved = params.has('redbee') && params.get('redbee') !== 'prev';
  const shrimp = params.has('redbee') ? import('./KitShrimp').then(async ({ loadKitShrimpHerd }) => {
    const herd = await loadKitShrimpHerd(base, CREATURE_SCALE.shrimp.model * CREATURE_SIZE.shrimp, 4, improved);
    return { define: 'KIT_SHRIMP', glsl: '', herd };
  }).catch(e => { diag(`redbee trial failed: ${e}`); return undefined; }) : undefined;
  const [fishModel, shrimpModel] = await Promise.all([fish, shrimp]);
  return { fishModel, shrimpModel, redBee: improved && !!shrimpModel };
}
