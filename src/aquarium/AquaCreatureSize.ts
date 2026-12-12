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

// 候補を通常の生息数・設定・保存の列挙に混ぜない。手足や触角を除いた代表長。
export const STUDY_SCALE = {
  mitten: { mm: 60, model: .58 }, redhand: { mm: 30, model: .58 }, fiddler: { mm: 35, model: .58 },
  swimmer: { mm: 150, model: .78 }, box: { mm: 120, model: .58 }, sponge: { mm: 100, model: .58 },
  boxer: { mm: 8, model: .58 }, shore: { mm: 28, model: .58 },
  redBee: { mm: 25, model: .41 }, cherry: { mm: 23, model: .41 }, medaka: { mm: 35, model: .38 },
  mudskipper: { mm: 80, model: .8 }, hermit: { mm: 10, model: .2 },
  clay: { mm: 28, model: .58 }, ivy: { mm: 24, model: .58 }, flat: { mm: 21, model: .58 },
  titan: { mm: 44, model: .58 }, firefly: { mm: 17, model: .58 }, thorn: { mm: 32, model: .58 },
  wing: { mm: 31, model: .58 }, micro: { mm: 4, model: .58 }, leviathan: { mm: 280, model: 1 },
} as const;

export function sizeRatio({ mm, model }: { mm: number; model: number }): number {
  return mm * WORLD_PER_MM / model;
}

export function baseCreatureSize(species: keyof typeof CREATURE_SCALE): number {
  return sizeRatio(CREATURE_SCALE[species]);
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
