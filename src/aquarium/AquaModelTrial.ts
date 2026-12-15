/**
 * 主水槽の小魚は標準でメダカ。保存・当たり判定・動きの計算は従来の fish 枠を使う。
 *   ?kitfish=medaka は標準と同じ。?kitfish=takahaya・dojou・guppy・cardinal・kakurekumanomi・mahaze で、その種の模型と
 *   泳ぎ方・生態（AquaSwim の SWIM_STYLE）を試せる（2026-12-13 カニ以外の生き物の制作。品質承認前の試し。体長は小魚の枠のまま）。
 *   承認後に置く水槽は AquaCreatureRoster.ts の habitat。
 * 主水槽のエビは標準でレッドビー（2026-12-13 正式採用）。配布の Squid & Shrimp Kit の骨つき glb・逆運動学・触角・腹肢に、
 *   レッドビーの習性（AquaRedBee）と体の動きの上乗せ（RedBeeBody）を足した改善版。docs/aquarium/redbee/report.md
 *   ?redbee=prev              … 改善前（従来版：本編の今のエビの動きをキットへ渡すだけ）。比べるとき用
 *   ?redbee=off               … 旧模型（キット以前のエビの形と動き）。比べるとき・負荷を測るとき用
 *   （?redbee だけは標準と同じ）
 *   ?kittex=256|512|1024      … キットの魚のテクスチャの長辺（既定 512）
 * 模型の長さはどの魚も小魚の模型（CREATURE_SCALE.fish.model）にそろえ、本編の全長は種の倍率（AquaCreatureSize.fishScale × 個体差）で決める。
 * 同じ水槽に別種の群れ（AquaPopulation.FishGroup。主水槽のタカハヤ）があれば、その種の模型も読む（2026-12-14 共通基盤）。
 * 2026-12-13：短い式で書き直した移植と、ベジェ曲線の管の脚のレッドビー（RedBeeModel.ts）は不採用。
 * docs/aquarium/creature-model-method/report.md
 */
import type { CreatureModel } from './AquariumRenderer';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import { kitFishModel, loadKitFishKit } from './KitFish';
import type { SwimSpecies } from './AquaSwim';

export const KIT_FISH_IDS = ['medaka', 'takahaya', 'dojou', 'guppy', 'cardinal', 'kakurekumanomi', 'mahaze',
  // 2026-12-15 出会いの種類を増やす（docs/aquarium/creature-roster/report.md）。主水槽で試すときも ?kitfish=<id>
  'kawamutsu', 'oikawa_male', 'yoshinobori', 'kamatsuka', 'shimadojou', 'donko', 'yamame', 'motsugo',
  'kusafugu', 'bora', 'gonzui', 'chinanago', 'kyusen',
  // 2026-12-16 大きな魚
  'blackbass', 'silverarowana', 'asianarowana', 'magoi', 'nishikigoi', 'koi_kohaku', 'koi_showa', 'koi_ogon', 'ishigakikaeruuo'] as const satisfies readonly SwimSpecies[];

export interface CreatureModels {
  fishModel?: CreatureModel;
  /** 同じ水槽に同居する別種の群れの模型（種ごと。読めなかった種は旧の小魚の形） */
  fishModels: Partial<Record<SwimSpecies, CreatureModel>>;
  /** 底魚の枠のドジョウ（loach）の模型：配布キットの dojou（造形承認 12-13、2026-12-14 本編へ）。?loach=old で従来の形 */
  loachModel?: CreatureModel;
  shrimpModel?: CreatureModel;
  /** エビをレッドビーの習性で動かす（標準。AquaLife.redBee） */
  redBee?: boolean;
  /** 小魚の枠の種（泳ぎ方・生態。AquaLife.fishSpecies）。模型を読めなかったときはメダカ */
  fishSpecies: SwimSpecies;
}

/** 主水槽のエビ：adopted＝正式採用の改善版（標準）・prev＝従来版（?redbee=prev）・off＝旧模型（?redbee=off） */
export type RedBeeMode = 'adopted' | 'prev' | 'off';
export function redBeeMode(params: URLSearchParams): RedBeeMode {
  const v = params.get('redbee');
  return v === 'prev' ? 'prev' : v === 'off' ? 'off' : 'adopted';
}

/** 本編で描く小魚の上限（群れ + 開発用に足せる数より多め。1 匹ごとの値のテクスチャの行数） */
const FISH_CAP = 512;

/** 同居する別種の群れの模型の上限（群れの数 + 開発用に足せる分） */
export const GROUP_CAP = 64;

/** 配布キットの魚の種か（旧の小魚の形しかない種・試作は false） */
export function isKitFish(sp: string): sp is (typeof KIT_FISH_IDS)[number] {
  return (KIT_FISH_IDS as readonly string[]).includes(sp);
}

/**
 * 配布キットの魚を 1 種読み、本編の描画の形（CreatureModel）にする。失敗は undefined（旧の形のまま）。
 * 起動時（loadCreatureModels）と、後から出た種（開発用の生成・生き物検証場の切り替え：AquariumRenderer.kitWanted）で共通
 */
export function loadKitFishModel(params: URLSearchParams, diag: (message: string) => void, sp: SwimSpecies, capacity: number, length: number = CREATURE_SCALE.fish.model): Promise<CreatureModel | undefined> {
  const maxTex = Number(params.get('kittex')) || 512;
  return loadKitFishKit(sp, `${import.meta.env.BASE_URL}creature-kit/fish/`).then((f): CreatureModel => {
    const m = kitFishModel(f, { length, capacity, maxTex });
    return { define: 'KIT_FISH', glsl: m.glsl, geo: m.geo, lo: m.lo, uniforms: m.uniforms, doubleSide: true, geoScale: m.uniforms.kuXf.value.x, school: m.school, length: m.length };
  }).catch(e => { diag(`fish model ${sp} failed, using legacy mesh: ${e}`); return undefined; });
}

/** groups：同じ水槽に同居する別種の群れの種（AquaPopulation の fishGroups） */
/** loach：水槽に底魚の枠のドジョウがいる（配布の dojou の模型を読む） */
export async function loadCreatureModels(params: URLSearchParams, diag: (message: string) => void, groups: readonly SwimSpecies[] = [], loach = false): Promise<CreatureModels> {
  const base = `${import.meta.env.BASE_URL}creature-kit/`;
  const id = KIT_FISH_IDS.find(key => key === params.get('kitfish')) ?? 'medaka';
  // 読み込み失敗は種ごとに旧模型へ戻す。エビが失敗してもメダカを維持する。
  const kit = (sp: SwimSpecies, capacity: number, length: number = CREATURE_SCALE.fish.model) => loadKitFishModel(params, diag, sp, capacity, length);
  const target = params.get('trial') === 'lab' ? params.get('species') ?? '' : null;
  const fish = target === null || target === 'fish' ? kit(id, FISH_CAP) : undefined;
  const extra = [...new Set(groups)].filter(sp => sp !== id);
  const extraModels = Promise.all(extra.map(sp => kit(sp, GROUP_CAP)));
  // ドジョウは底魚の枠（AquaBottomFish：潜砂・底を這う・ひげで探る）の体の長さ 0.60 にそろえる（大きさは種の倍率 × 個体差のまま）
  const loachModel = loach && params.get('loach') !== 'old' ? kit('dojou', GROUP_CAP, CREATURE_SCALE.loach.model) : undefined;
  const mode = redBeeMode(params);
  const shrimp = (target === null || target === 'shrimp') && mode !== 'off' ? import('./KitShrimp').then(async ({ loadKitShrimpHerd }) => {
    const herd = await loadKitShrimpHerd(base, CREATURE_SCALE.shrimp.model * CREATURE_SIZE.shrimp, 4, mode === 'adopted');
    return { define: 'KIT_SHRIMP', glsl: '', herd };
  }).catch(e => { diag(`redbee model failed, using legacy mesh: ${e}`); return undefined; }) : undefined;
  const [fishModel, shrimpModel, more, loachKit] = await Promise.all([fish, shrimp, extraModels, loachModel]);
  const fishSpecies: SwimSpecies = fishModel ? id : 'medaka';
  const fishModels: Partial<Record<SwimSpecies, CreatureModel>> = {};
  if (fishModel) fishModels[fishSpecies] = fishModel;
  extra.forEach((sp, i) => { if (more[i]) fishModels[sp] = more[i]; });
  return { fishModel, fishModels, loachModel: loachKit, shrimpModel, redBee: mode === 'adopted' && !!shrimpModel, fishSpecies };
}
