import type { DevParams } from '../dev/DevParams';
import type { SwimSpecies } from './AquaSwim';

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
  // 本編のメダカ。実機で確認した小魚枠の全長を維持する（標本室の medaka は 35 mm）。
  fish: { mm: 40, model: 0.38 },
  // タカハヤ（2026-12-14 本編へ導入）：全長 90 mm の成魚。配布キットの手順で作った模型を小魚と同じ長さ 0.38 に揃えて描く（AquaModelTrial）
  takahaya: { mm: 90, model: 0.38 },
  // 主水槽のエビはレッドビー（2026-12-13 正式採用）。配布の redbee.glb（26 mm）を体長 25 mm＝0.41 × 種の倍率で描く（KitShrimp）。
  shrimp: { mm: 25, model: 0.41 },
  gokai: { mm: 45, model: 0.87 },
  sunamogri: { mm: 35, model: 0.52 },
  caddis: { mm: 12, model: 0.187 },
  mayfly: { mm: 13, model: 0.205 },
  snail: { mm: 23, model: 0.181 },
  planaria: { mm: 22, model: 0.313 },
  // テナガエビ（2026-12-16）：体長 70 mm の雄（額角の先から尾節の先。資料は docs/aquarium/creature-shrimp-hermit/report.md）。
  // 模型は配布の tenaga.glb（体長 70 mm）を、体長 1 × 倍率で描く（KitShrimpHerd。AquaTenaga の体の寸法も体長 1 あたり）
  tenaga: { mm: 70, model: 1 },
  // ホンヤドカリ（2026-12-16）：甲長 7 mm（頭胸甲の前の硬い盾。成体の中ほど）。模型は甲長 1（AquaHermit の体・殻の大きさも甲長あたり）
  hermit: { mm: 7, model: 1 },
} as const;

// 候補を通常の生息数・設定・保存の列挙に混ぜない。手足や触角を除いた代表長。
// star（標本室の回転体の試作）は腕長 60 mm、starSpecimen（ffish 標本）は腕の先から先 82 mm。測る部位が違う別の個体で、食い違いではない（2026-12-14 確認）。
export const STUDY_SCALE = {
  rockGoby: { mm: 60, model: 1 }, bayGoby: { mm: 150, model: 1 }, blenny: { mm: 50, model: 1 },
  watchman: { mm: 60, model: 1 }, betta: { mm: 70, model: 1.066 }, guppy: { mm: 35, model: 1.015 },
  discus: { mm: 160, model: 1 }, oto: { mm: 33, model: 1 }, cave: { mm: 90, model: 1 },
  apisto: { mm: 70, model: 1 }, shellDweller: { mm: 40, model: 1 }, sowbug: { mm: 12, model: 12 },
  star: { mm: 60, model: 60 }, urchin: { mm: 64, model: 64 }, anemone: { mm: 30, model: 30 },
  clam: { mm: 40, model: 40 }, clown: { mm: 100, model: 1 }, tetra: { mm: 40, model: 40 / 48 },
  axolotl: { mm: 200, model: 1 }, woodlouse: { mm: 12, model: 12 }, clockfish: { mm: 120, model: 1 },
  daphnia: { mm: 2, model: 2 }, pondSnail: { mm: 25, model: 26.4 }, isopod: { mm: 10, model: 10 },
  amphipod: { mm: 10, model: 10 }, pistolShrimp: { mm: 45, model: 45 }, seaSlug: { mm: 30, model: 30 },
  coral: { mm: 100, model: 100 }, worms: { mm: 40, model: 40 }, amano: { mm: 45, model: CREATURE_SCALE.shrimp.model },
  gecko: { mm: 220, model: 221 }, earthworm: { mm: 100, model: 104 }, landSnail: { mm: 33, model: 33 },
  millipede: { mm: 20, model: 103 }, mantid: { mm: 80, model: 79 }, cricket: { mm: 30, model: 52 },
  fly: { mm: 7, model: 55 }, mosquito: { mm: 5, model: 58 }, roach: { mm: 34, model: 49 },
  octopus: { mm: 600, model: 600 }, moray: { mm: 800, model: 800 }, mantis: { mm: 150, model: 150 },
  coastalMantis: { mm: 110, model: 138 }, turtle: { mm: 130, model: 130 }, tadpole: { mm: 50, model: 50 },
  centipede: { mm: 120, model: 120 }, beetle: { mm: 50, model: 50 }, stag: { mm: 65, model: 73 },
  ant: { mm: 10, model: 50 }, spider: { mm: 7, model: 51 }, radiodont: { mm: 600, model: 600 },
  trilobite: { mm: 60, model: 60 },
  mitten: { mm: 60, model: .58 }, redhand: { mm: 30, model: .58 }, fiddler: { mm: 35, model: .58 },
  swimmer: { mm: 150, model: .78 }, box: { mm: 120, model: .58 }, sponge: { mm: 100, model: .58 },
  rock: { mm: 35, model: .58 }, mosaic: { mm: 45, model: .58 },
  // タスマニアキングクラブ雄（若い成体、甲幅 200 mm。最大 460 mm）。docs/aquarium/crab-giant.md
  giant: { mm: 200, model: .58 },
  soldier: { mm: 10, model: .58 }, // 琉球列島の Mictyris guinotae
  ranina: { mm: 95, model: .58 }, // アサヒガニ雌雄の原本比較のみ
  boxer: { mm: 8, model: .58 }, shore: { mm: 28, model: .58 },
  redBee: { mm: 25, model: .41 }, cherry: { mm: 23, model: .41 }, medaka: { mm: 35, model: .38 },
  // タカハヤ：配布キットの手順で作った試作（?kitfish=takahaya。docs/aquarium/creature-model-method/report.md）。全長 90 mm の成魚、模型は小魚と同じ長さ
  takahaya: CREATURE_SCALE.takahaya,
  // 2026-12-13 カニ以外の生き物の制作（AquaCreatureRoster.ts・docs/aquarium/creature-batch/report.md）。キットの魚は比較ページ・?kitfish= で小魚と同じ長さの模型
  dojou: { mm: 65, model: .38 }, guppyKit: { mm: 35, model: .38 }, cardinal: { mm: 40, model: .38 }, kakurekumanomi: { mm: 100, model: .38 }, mahaze: { mm: 150, model: .38 },
  // 配布のテナガエビ（glb は mm）・アオリイカ（外套長 m）、ffish 標本（軽量化した glb は cm。標本の実測）
  tenaga: { mm: 70, model: 70 }, aori: { mm: 300, model: .3 },
  crayfishSpecimen: { mm: 94, model: 9.4 }, kawaninaSpecimen: { mm: 36, model: 3.59 }, starSpecimen: { mm: 82, model: 8.19 },
  mudskipper: { mm: 80, model: .8 }, hermit: { mm: 10, model: .2 },
  clay: { mm: 28, model: .58 }, ivy: { mm: 24, model: .58 }, flat: { mm: 21, model: .58 },
  titan: { mm: 44, model: .58 }, firefly: { mm: 17, model: .58 }, thorn: { mm: 32, model: .58 },
  wing: { mm: 31, model: .58 }, micro: { mm: 4, model: .58 }, leviathan: { mm: 280, model: 1 },
} as const;

/**
 * 2026-12-15 に足した配布キットの魚（比較用水槽の「小魚の種」・生き物検証場。標準の水槽には未導入）。基準個体の全長（mm）と、
 * 小魚の模型の長さ 0.38。成長段階は生態とカニとの大きさの釣り合いから選んだ（ヤマメ・ボラ・ゴンズイ・カマツカ・ドンコは若い個体）。
 * 資料と理由は docs/aquarium/creature-roster/report.md
 */
export const KIT_FISH_SCALE = {
  kawamutsu: { mm: 100, model: .38 }, oikawa_male: { mm: 130, model: .38 }, yoshinobori: { mm: 60, model: .38 },
  kamatsuka: { mm: 100, model: .38 }, shimadojou: { mm: 90, model: .38 }, donko: { mm: 100, model: .38 },
  yamame: { mm: 120, model: .38 }, motsugo: { mm: 70, model: .38 }, kusafugu: { mm: 100, model: .38 },
  bora: { mm: 80, model: .38 }, gonzui: { mm: 70, model: .38 }, chinanago: { mm: 350, model: .38 },
  kyusen: { mm: 150, model: .38 },
  // 2026-12-16 大きな魚（若魚。成魚はカニの 10〜30 倍になり水槽に収まらない。docs/aquarium/creature-fish1216/report.md）
  blackbass: { mm: 150, model: .38 }, silverarowana: { mm: 180, model: .38 }, asianarowana: { mm: 180, model: .38 },
  magoi: { mm: 150, model: .38 }, nishikigoi: { mm: 150, model: .38 }, koi_kohaku: { mm: 150, model: .38 },
  koi_showa: { mm: 150, model: .38 }, koi_ogon: { mm: 150, model: .38 },
  // イシガキカエルウオ：全長 50 mm の成魚（最大約 60 mm。FishBase・Australian Museum）。配布キットの手順で作った形（docs/aquarium/creature-fish1216/report.md）
  ishigakikaeruuo: { mm: 50, model: .38 },
} as const satisfies Partial<Record<SwimSpecies, { mm: number; model: number }>>;
type KitFishScaleId = keyof typeof KIT_FISH_SCALE;

export function sizeRatio({ mm, model }: { mm: number; model: number }): number {
  return mm * WORLD_PER_MM / model;
}

export function baseCreatureSize(species: keyof typeof CREATURE_SCALE): number {
  return sizeRatio(CREATURE_SCALE[species]);
}

// カニとザリガニは既存のモデル設定と更新処理から baseCreatureSize を使う。
const labels = {
  loach: 'ドジョウ', catfish: 'ナマズ', frog: 'トウキョウダルマガエル', newt: 'アカハライモリ',
  fish: '小魚', takahaya: 'タカハヤ', shrimp: 'エビ', gokai: 'ゴカイ', sunamogri: 'スナモグリ', caddis: 'トビケラの幼虫',
  mayfly: 'カゲロウの幼虫', snail: 'カワニナ', planaria: 'プラナリア', tenaga: 'テナガエビ', hermit: 'ホンヤドカリ',
} satisfies Record<Exclude<keyof typeof CREATURE_SCALE, 'sawagani' | 'crayfish'>, string>;
type TunableSpecies = keyof typeof labels;
const tunableSpecies = Object.keys(labels) as TunableSpecies[];
export const CREATURE_SIZE = Object.fromEntries(tunableSpecies.map(species => [species, baseCreatureSize(species)])) as Record<TunableSpecies, number>;

/**
 * 小魚の枠に入る種の倍率（模型の計測長 0.38 × 倍率 = 本編の全長）。メダカは小魚の枠（fish）の倍率、本編に導入した種は自分の枠、
 * まだ本編に置いていない種（?kitfish= の試し）は標本室の実寸（STUDY_SCALE）から。個体差（Fish.size）はさらに掛け合わせる。
 */
const FISH_SCALE_KEY: Record<Exclude<SwimSpecies, KitFishScaleId>, keyof typeof STUDY_SCALE | 'fish' | 'takahaya'> = {
  medaka: 'fish', takahaya: 'takahaya', dojou: 'dojou', guppy: 'guppyKit', cardinal: 'cardinal', kakurekumanomi: 'kakurekumanomi', mahaze: 'mahaze',
};
const kitScaleOf = (species: SwimSpecies) => (KIT_FISH_SCALE as Partial<Record<SwimSpecies, { mm: number; model: number }>>)[species];
export function fishScale(species: SwimSpecies): number {
  const kit = kitScaleOf(species);
  if (kit) return sizeRatio(kit);
  const key = FISH_SCALE_KEY[species as Exclude<SwimSpecies, KitFishScaleId>];
  return key === 'fish' || key === 'takahaya' ? CREATURE_SIZE[key] : sizeRatio(STUDY_SCALE[key]);
}
/** 小魚の枠の種の実寸（mm。倍率 1 のときの基準個体） */
export function fishMm(species: SwimSpecies): number {
  const kit = kitScaleOf(species);
  if (kit) return kit.mm;
  const key = FISH_SCALE_KEY[species as Exclude<SwimSpecies, KitFishScaleId>];
  return key === 'fish' || key === 'takahaya' ? CREATURE_SCALE[key].mm : STUDY_SCALE[key].mm;
}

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
