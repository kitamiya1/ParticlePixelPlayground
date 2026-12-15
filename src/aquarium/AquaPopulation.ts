/** 生息環境の適性と、水槽ごとに実際に置く種・個体数は別に定義する。 */
import type { SwimSpecies } from './AquaSwim';

export type Habitat = 'fresh' | 'brackish' | 'marine';
export const HABITATS: readonly Habitat[] = ['fresh', 'brackish', 'marine'];
export const HABITAT_LABEL: Record<Habitat, string> = { fresh: '淡水', brackish: '汽水', marine: '海水' };

/**
 * 暮らす場所：water = 水の中だけ（水の無い水槽には置かない）・both = 水と陸を行き来する・land = 陸（水質を問わない）。
 * 水質（Habitat）とは別に持つ。水の無い陸の水槽（TankStock.dry）では water の種を置かない。
 */
export type Realm = 'water' | 'both' | 'land';

/** 生き物の種類と、想定する実在の生き物・生息環境 */
export const SPECIES = {
  sawagani: { name: 'サワガニ', model: '渓流・沢', habitat: ['fresh'], realm: 'both' },
  frog: { name: 'トウキョウダルマガエル', model: 'トウキョウダルマガエル（Pelophylax porosus porosus）', habitat: ['fresh'], realm: 'both' },
  newt: { name: 'アカハライモリ', model: 'アカハライモリ（Cynops pyrrhogaster）', habitat: ['fresh'], realm: 'both' },
  loach: { name: 'ドジョウ', model: 'ドジョウ（Misgurnus anguillicaudatus）', habitat: ['fresh'], realm: 'water' },
  catfish: { name: 'ナマズ', model: 'ナマズ（Silurus asotus）', habitat: ['fresh'], realm: 'water' },
  fish: { name: '小魚', model: 'メダカ（Oryzias latipes）', habitat: ['fresh'], realm: 'water' },
  shrimp: { name: 'エビ', model: 'レッドビーシュリンプ（Caridina cantonensis の改良品種）', habitat: ['fresh', 'brackish'], realm: 'water' },
  gokai: { name: 'ゴカイ', model: '河口の干潟のゴカイ（ヤマトカワゴカイなど）', habitat: ['brackish', 'marine'], realm: 'water' },
  sunamogri: { name: 'スナモグリ', model: '干潟・内湾の砂泥', habitat: ['brackish', 'marine'], realm: 'water' },
  caddis: { name: 'トビケラの幼虫', model: '砂粒の筒巣を作るトビケラ（ニンギョウトビケラなど）', habitat: ['fresh'], realm: 'water' },
  mayfly: { name: 'カゲロウの幼虫', model: '石の下の平たいカゲロウ（ヒラタカゲロウなど）', habitat: ['fresh'], realm: 'water' },
  snail: { name: 'カワニナ', model: '川・水路の巻貝', habitat: ['fresh'], realm: 'water' },
  planaria: { name: 'プラナリア', model: '川の石の下のナミウズムシ', habitat: ['fresh'], realm: 'water' },
  crayfish: { name: 'アメリカザリガニ', model: '水路・池の外来のザリガニ（外敵：AquaCrayfish）', habitat: ['fresh'], realm: 'water' },
  // 2026-12-16（docs/aquarium/creature-shrimp-hermit/report.md）。標準の水槽にはいない：フィールドエディターで出現地点を置く
  tenaga: { name: 'テナガエビ', model: 'テナガエビ（Macrobrachium nipponense）の雄', habitat: ['fresh', 'brackish'], realm: 'water' },
  hermit: { name: 'ホンヤドカリ', model: 'ホンヤドカリ（Pagurus filholi）。巻貝の空の殻を背負う', habitat: ['brackish', 'marine'], realm: 'water' },
} as const satisfies Record<string, { name: string; model: string; habitat: readonly Habitat[]; realm: Realm }>;
export type SpeciesId = keyof typeof SPECIES;

/**
 * 小魚の枠（fish）に入る種。同じ水槽に群れごとに別の種を置ける（FishGroup）。保存・当たり判定・捕食は fish の枠を共通に使い、
 * 種ごとの違いは実寸（AquaCreatureSize.fishScale）・泳ぎ方と生態（AquaSwim.SWIM_STYLE）・模型（AquaModelTrial）で持つ。
 * 承認の状態・素材・置き場所の理由は AquaCreatureRoster.ts。
 */
export const FISH_KINDS = {
  medaka: { name: 'メダカ', habitat: ['fresh'] },
  takahaya: { name: 'タカハヤ', habitat: ['fresh'] },
  dojou: { name: 'ドジョウ', habitat: ['fresh'] },
  guppy: { name: 'グッピー', habitat: ['fresh'] },
  cardinal: { name: 'カージナルテトラ', habitat: ['fresh'] },
  kakurekumanomi: { name: 'カクレクマノミ', habitat: ['marine'] },
  mahaze: { name: 'マハゼ', habitat: ['brackish', 'marine'] },
  // 2026-12-15 出会いの種類を増やす（配布キットの形。docs/aquarium/creature-roster/report.md）
  kawamutsu: { name: 'カワムツ', habitat: ['fresh'] },
  oikawa_male: { name: 'オイカワ', habitat: ['fresh'] },
  yoshinobori: { name: 'ヨシノボリ', habitat: ['fresh'] },
  kamatsuka: { name: 'カマツカ', habitat: ['fresh'] },
  shimadojou: { name: 'シマドジョウ', habitat: ['fresh'] },
  donko: { name: 'ドンコ', habitat: ['fresh'] },
  yamame: { name: 'ヤマメ', habitat: ['fresh'] },
  motsugo: { name: 'モツゴ', habitat: ['fresh'] },
  kusafugu: { name: 'クサフグ', habitat: ['brackish', 'marine'] },
  bora: { name: 'ボラ', habitat: ['brackish', 'marine'] },
  gonzui: { name: 'ゴンズイ', habitat: ['marine'] },
  chinanago: { name: 'チンアナゴ', habitat: ['marine'] },
  kyusen: { name: 'キュウセン', habitat: ['marine'] },
  // 2026-12-16 大きな魚（配布キットの形。docs/aquarium/creature-fish1216/report.md）。錦鯉の 4 品種はコイ（真鯉）と同じ種
  blackbass: { name: 'ブラックバス', habitat: ['fresh'] },
  silverarowana: { name: 'シルバーアロワナ', habitat: ['fresh'] },
  asianarowana: { name: 'アジアアロワナ', habitat: ['fresh'] },
  magoi: { name: 'コイ', habitat: ['fresh'] },
  nishikigoi: { name: '錦鯉（大正三色）', habitat: ['fresh'] },
  koi_kohaku: { name: '錦鯉（紅白）', habitat: ['fresh'] },
  koi_showa: { name: '錦鯉（昭和三色）', habitat: ['fresh'] },
  koi_ogon: { name: '錦鯉（黄金）', habitat: ['fresh'] },
  ishigakikaeruuo: { name: 'イシガキカエルウオ', habitat: ['marine'] },
} as const satisfies Record<SwimSpecies, { name: string; habitat: readonly Habitat[] }>;

/** 小魚の枠に同居させる別種の群れ。slots は保存の番号（従来の群れの番号と重ねない）。school は [中心 x, y, z, 広がり x, z, y, 速さ] */
export interface FishGroup {
  species: SwimSpecies;
  slots: readonly number[];
  school: readonly [number, number, number, number, number, number, number];
  /** 同じ泳ぎ方の品種を混ぜる（錦鯉：番号の順に品種を回す）。群れの泳ぎ方は species のまま */
  mix?: readonly SwimSpecies[];
}

/**
 * 別の水槽（比較用水槽と複製）に入れる小魚の種（フィールドエディターの属性「小魚の種」の選択肢。2026-12-15）。
 * 0 は従来どおり（淡水ならメダカ 4 匹、汽水・海水は魚なし）。種の水質が水槽に合わない時は出さない（allowsFish）。
 * 数・泳ぐ高さの中心（水深の割合）は生態から：グッピーは緩い群れの上層、カージナルテトラは中層の密な群れ、
 * カクレクマノミは隠れ家のそばの 2 匹、マハゼは底に止まる 2 匹。保存の番号は従来の小魚（0〜23）の後ろ。
 * 資料・寸法・承認の状態は AquaCreatureRoster.ts、理由は docs/aquarium/nature-scans/report.md
 */
export const TANK_FISH: readonly { species: SwimSpecies | null; label: string; count: number; level: number; speed: number; mix?: readonly SwimSpecies[] }[] = [
  { species: null, label: '水質に合わせる（淡水はメダカ）', count: 0, level: 0, speed: 0 },
  { species: 'guppy', label: 'グッピー（淡水）', count: 5, level: 0.7, speed: 0.7 },
  { species: 'cardinal', label: 'カージナルテトラ（淡水）', count: 8, level: 0.45, speed: 0.6 },
  { species: 'kakurekumanomi', label: 'カクレクマノミ（海水）', count: 2, level: 0.45, speed: 0.4 },
  { species: 'mahaze', label: 'マハゼ（汽水・海水）', count: 2, level: 0.08, speed: 0.4 },
  { species: null, label: '入れない', count: 0, level: 0, speed: 0 },
  // 2026-12-15 追加。保存済みの配置の番号（0〜5）を変えないよう後ろへ足す（エディターの一覧では「入れない」を最後に並べる）。
  // 数と高さは生態から：表層で待つカワムツ、瀬で群れるオイカワ、石に張り付くヨシノボリ、砂に潜るカマツカ・シマドジョウ、
  // 岩陰で待ち伏せるドンコ（1 匹）、流れに定位するヤマメ（縄張りで 2 匹）、池で群れるモツゴ、砂に潜って膨らむクサフグ、
  // 水面近くの群れのボラの幼魚、玉になるゴンズイの幼魚、砂に巣穴を並べるチンアナゴ、夜に砂で眠るキュウセン
  { species: 'kawamutsu', label: 'カワムツ（淡水・渓流の淵）', count: 4, level: 0.75, speed: 0.6 },
  { species: 'oikawa_male', label: 'オイカワ 雄（淡水・瀬）', count: 5, level: 0.5, speed: 0.8 },
  { species: 'yoshinobori', label: 'ヨシノボリ（淡水・石の上）', count: 3, level: 0.05, speed: 0.3 },
  { species: 'kamatsuka', label: 'カマツカ（淡水・砂底）', count: 2, level: 0.05, speed: 0.3 },
  { species: 'shimadojou', label: 'シマドジョウ（淡水・砂底）', count: 3, level: 0.05, speed: 0.3 },
  { species: 'donko', label: 'ドンコ（淡水・岩陰）', count: 1, level: 0.05, speed: 0.2 },
  { species: 'yamame', label: 'ヤマメ 幼魚（淡水・渓流）', count: 2, level: 0.45, speed: 0.5 },
  { species: 'motsugo', label: 'モツゴ（淡水・池）', count: 6, level: 0.4, speed: 0.6 },
  { species: 'kusafugu', label: 'クサフグ（汽水・海水）', count: 3, level: 0.25, speed: 0.4 },
  { species: 'bora', label: 'ボラ 幼魚（汽水・海水）', count: 8, level: 0.8, speed: 0.8 },
  { species: 'gonzui', label: 'ゴンズイ 幼魚（海水）', count: 12, level: 0.1, speed: 0.5 },
  { species: 'chinanago', label: 'チンアナゴ（海水・砂底）', count: 5, level: 0, speed: 0 },
  { species: 'kyusen', label: 'キュウセン（海水・砂底）', count: 2, level: 0.2, speed: 0.5 },
  // 2026-12-16 大きな魚。物陰で待ち伏せるブラックバス（1 匹）、水面のすぐ下を巡るアロワナ（1 匹。単独で同種を追い払う）、
  // 底をあさるコイの群れ、品種の混ざった錦鯉の池。体が水槽に収まらない時は入れない（tankFishGroup。アロワナは奥行き 9.2 以上）
  { species: 'blackbass', label: 'ブラックバス 若魚（淡水・池）', count: 1, level: 0.35, speed: 0.4 },
  { species: 'silverarowana', label: 'シルバーアロワナ 若魚（淡水・熱帯）', count: 1, level: 0.9, speed: 0.35 },
  { species: 'asianarowana', label: 'アジアアロワナ 紅龍 若魚（淡水・熱帯）', count: 1, level: 0.85, speed: 0.35 },
  { species: 'magoi', label: 'コイ 真鯉（淡水・池）', count: 3, level: 0.2, speed: 0.5 },
  { species: 'koi_kohaku', label: '錦鯉 4 品種（淡水・池）', count: 5, level: 0.3, speed: 0.5, mix: ['koi_kohaku', 'nishikigoi', 'koi_showa', 'koi_ogon'] },
  // 2026-12-16 イシガキカエルウオ：岩の上に止まる 2 匹（縄張りで離れる）
  { species: 'ishigakikaeruuo', label: 'イシガキカエルウオ（海水・岩の上）', count: 2, level: 0.1, speed: 0.4 },
];
/** 「入れない」の番号（保存済みの配置で使う値。後ろへ種を足しても変えない） */
export const TANK_FISH_NONE = 5;

/** 水槽の内寸・底床・水位から、選んだ種の群れの中心と広がりを決める（体が収まらない水槽には入れない） */
export function tankFishGroup(choice: number, b: { minX: number; maxX: number; minZ: number; maxZ: number; waterY: number }, substrate: number, bodyLength: number): FishGroup | undefined {
  const f = TANK_FISH[choice];
  if (!f?.species || !f.count) return undefined;
  const depth = b.waterY - substrate, w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  if (depth < bodyLength * 0.8 || Math.min(w, d) < bodyLength * 2.2) return undefined;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const slots = Array.from({ length: f.count }, (_, i) => 24 + i);
  return { species: f.species, slots, school: [cx, substrate + depth * f.level, cz, w * 0.32, d * 0.3, depth * 0.25, f.speed], ...(f.mix ? { mix: f.mix } : {}) };
}

type PreyKind = 'fish' | 'shrimp';
export interface CrayRespawn {
  respawn: boolean;
  respawnTime: number;
  respawnDistance: number;
}
interface TankStock {
  habitat: Habitat;
  /** 比較槽だけで別種の遊泳を観察。淡水の小魚の標準環境は変えない。 */
  schoolRadius?: number;
  counts: Readonly<Partial<Record<SpeciesId, number>>>;
  /** 小魚の枠に同居させる別種の群れ（従来の群れ preySlots.fish はメダカなど水槽の小魚の種のまま） */
  fishGroups?: readonly FishGroup[];
  /** 水の無い陸の水槽（realm が water の種を置かない） */
  dry?: boolean;
  /** セーブの捕食記録に使う従来の配置番号。配列の添字とは独立。 */
  preySlots: Readonly<Record<PreyKind, readonly number[]>>;
  preyRespawn: Record<PreyKind, number>;
  freshRespawn: { caddisRespawn: number; mayflyRespawn: number; snailRespawn: number; planRespawn: number };
  planMax: number;
  distance: Readonly<Record<'prey' | 'caddis' | 'mayfly' | 'snail' | 'planaria', number>>;
  crayRespawn?: CrayRespawn;
}

export class TankPopulation {
  /** 開発用ボードで水質を切り替える。水質に合うだけでは自然配置に加わらない。 */
  readonly environment: { env: number };
  readonly preyRespawn: TankStock['preyRespawn'];
  readonly fresh: TankStock['freshRespawn'] & { mayflyN: number; snailN: number; planN: number; planMax: number };
  readonly crayRespawn: CrayRespawn | undefined;

  constructor(private readonly stock: TankStock) {
    this.environment = { env: HABITATS.indexOf(stock.habitat) };
    this.preyRespawn = { ...stock.preyRespawn };
    this.fresh = {
      ...stock.freshRespawn,
      mayflyN: this.count('mayfly'), snailN: this.count('snail'), planN: this.count('planaria'), planMax: stock.planMax,
    };
    this.crayRespawn = stock.crayRespawn && { ...stock.crayRespawn };
  }

  get preySlots() { return this.stock.preySlots; }
  get fishGroups(): readonly FishGroup[] { return this.stock.fishGroups ?? []; }
  get schoolRadius() { return this.stock.schoolRadius; }
  get distance() { return this.stock.distance; }
  get habitat(): Habitat { return HABITATS[this.environment.env] ?? this.stock.habitat; }

  count(id: SpeciesId): number {
    return id === 'fish' || id === 'shrimp' ? this.preySlots[id].length : this.stock.counts[id] ?? 0;
  }

  allows(id: SpeciesId): boolean {
    if (id==='fish' && this.schoolRadius) return this.count(id)>0 && this.habitat===this.stock.habitat;
    return this.count(id) > 0 && this.suits(SPECIES[id].habitat, SPECIES[id].realm);
  }

  /** 小魚の枠に同居する別種の群れ：その種の水質が今の水槽に合うか（開発用ボードで水質を変えると消える・戻る） */
  allowsFish(species: SwimSpecies): boolean {
    return this.fishGroups.some(g => (g.species === species || !!g.mix?.includes(species)) && g.slots.length > 0) && this.suits(FISH_KINDS[species].habitat, 'water');
  }

  /**
   * 利用者がフィールドエディターで置いた個体（数の設定 counts に無い種の出現地点。テナガエビ・ヤドカリ）：
   * 数によらず、水質と暮らす場所が今の水槽に合えば出す（開発用ボードで水質を変えると消える・戻る）
   */
  placed(id: SpeciesId): boolean {
    return this.suits(SPECIES[id].habitat, SPECIES[id].realm);
  }

  /** 水質と暮らす場所が今の水槽に合うか。陸の種は水質を問わず、水の無い水槽には水の中の種を置かない */
  private suits(habitat: readonly Habitat[], realm: Realm): boolean {
    if (this.stock.dry) return realm !== 'water';
    return realm === 'land' || habitat.includes(this.habitat);
  }
}

/** 保存データの tanks と同じ ID を使う。 */
export const HOME_TANK = 'home';
const TANK_STOCK = {
  [HOME_TANK]: {
    habitat: 'fresh',
    // ゴカイとスナモグリは従来どおり開発用の汽水・海水切り替えでだけ姿を出す。
    counts: { sawagani: 2, loach: 2, caddis: 6, mayfly: 4, snail: 5, planaria: 3, gokai: 3, sunamogri: 1 },
    preySlots: { fish: [0, 1, 2, 3, 4, 9, 10, 11, 12, 17, 18, 19], shrimp: [0, 1, 3, 5, 7, 9] },
    // タカハヤ（2026-12-14 本編へ導入。造形承認 12-13）：渓流の淵の底層で緩い群れ。滝壺の下流の深み（メダカの第 3 群より東・低い所）。
    // 保存の番号はメダカの 0〜23 の後ろ。寸法・素材・生態の理由は docs/aquarium/creature-intro/report.md
    fishGroups: [{ species: 'takahaya', slots: [24, 25, 26], school: [2.2, 2.9, -6.2, 2.4, 1.5, 0.3, 0.7] }],
    preyRespawn: { fish: 60, shrimp: 45 },
    freshRespawn: { caddisRespawn: 25, mayflyRespawn: 35, snailRespawn: 50, planRespawn: 40 },
    planMax: 8,
    distance: { prey: 4, caddis: 2, mayfly: 3, snail: 3, planaria: 4 },
  },
} as const satisfies Record<string, TankStock>;

export function createTankPopulation(id: string, habitat?: Habitat, protectedStock=false, school?: { count:1|3; radius:number }, fish?: { group?: FishGroup; none?: boolean; nursery?:boolean }): TankPopulation {
  const home: TankStock = TANK_STOCK[HOME_TANK];
  if (id === HOME_TANK) return new TankPopulation(habitat ? { ...home, habitat } : home);
  return new TankPopulation({
    ...home, habitat: habitat ?? 'fresh', counts: {}, fishGroups: !protectedStock && !school && fish?.group ? [fish.group] : [],
    schoolRadius: protectedStock ? undefined : school?.radius,
    preySlots: protectedStock ? {fish:[],shrimp:[]} : school ? {fish:school.count===1?[0]:[0,1,2],shrimp:[]} :
      // 「小魚の種」を選んだ水槽は、従来のメダカの枠を使わない
      { fish: habitat === 'fresh' && !fish?.group && !fish?.none ? [0, 1, 2, 3] : [], shrimp: habitat === 'marine' ? [] : fish?.nursery ? [0,1,2,3,4,5] : [0, 1, 2] },
  });
}
