import type { DevParams } from '../dev/DevParams';

// 初期の従来モデルの甲幅 0.58 を、サワガニ成体の甲幅 25 mm に対応させる。
export const WORLD_PER_MM = 0.58 / 25;

// model は倍率 1 の計測長。魚は尾びれまで、甲殻類・昆虫は触角と付属肢を除く。
// 生体の範囲、採用した成長段階、計測点の詳細は docs/aquarium/creature-scale/report.md。
export const CREATURE_SCALE = {
  sawagani: { mm: 25, model: 0.58 },
  loach: { mm: 65, model: 0.60 },
  catfish: { mm: 125, model: 1.10 },
  frog: { mm: 45, model: 0.405 },
  newt: { mm: 75, model: 0.66 },
  crayfish: { mm: 70, model: 1.05 },
  fish: { mm: 40, model: 0.38 },
  shrimp: { mm: 25, model: 0.41 },
  gokai: { mm: 45, model: 0.87 },
  sunamogri: { mm: 35, model: 0.52 },
  caddis: { mm: 12, model: 0.187 },
  mayfly: { mm: 13, model: 0.205 },
  snail: { mm: 23, model: 0.181 },
  planaria: { mm: 22, model: 0.313 },
} as const;

export function baseCreatureSize(species: keyof typeof CREATURE_SCALE): number {
  const { mm, model } = CREATURE_SCALE[species];
  return mm * WORLD_PER_MM / model;
}

// カニとザリガニは既存のモデル設定と更新処理から baseCreatureSize を使う。
const labels = {
  loach: 'ドジョウ', catfish: 'ナマズ', frog: 'トウキョウダルマガエル', newt: 'アカハライモリ',
  fish: '小魚', shrimp: 'エビ', gokai: 'ゴカイ', sunamogri: 'スナモグリ', caddis: 'トビケラの幼虫',
  mayfly: 'カゲロウの幼虫', snail: 'カワニナ', planaria: 'プラナリア',
} satisfies Record<Exclude<keyof typeof CREATURE_SCALE, 'sawagani' | 'crayfish'>, string>;
type TunableSpecies = keyof typeof labels;
const tunableSpecies = Object.keys(labels) as TunableSpecies[];
export const CREATURE_SIZE = Object.fromEntries(tunableSpecies.map(species => [species, baseCreatureSize(species)])) as Record<TunableSpecies, number>;

/** 小さな獲物の質量・抵抗は、共通縮尺導入前の標準倍率 1.2 で調整した値を基準にする。 */
export function preyPhysicsSize(species: 'fish' | 'shrimp' | 'caddis' | 'mayfly' | 'snail' | 'planaria'): number {
  return 1.2 * CREATURE_SIZE[species] / baseCreatureSize(species);
}

export function registerCreatureSizes(P: DevParams, apply: (species: TunableSpecies) => void) {
  for (const species of tunableSpecies) {
    const { mm, model } = CREATURE_SCALE[species];
    P.bind(CREATURE_SIZE, 'creatureSize', { [species]: {
      label: labels[species], cat: '生き物の大きさ', min: 0.5, max: Math.max(2, Math.ceil(baseCreatureSize(species) * 1.3 * 10) / 10),
      step: 0.05, unit: '倍', desc: `基準 ${mm} mm。モデルの計測長 ${model} × 倍率。個体差はさらに掛け合わせる。`, apply: () => apply(species),
    } });
  }
}
