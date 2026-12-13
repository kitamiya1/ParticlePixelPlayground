/** 生息環境の適性と、水槽ごとに実際に置く種・個体数は別に定義する。 */
export type Habitat = 'fresh' | 'brackish' | 'marine';
export const HABITATS: readonly Habitat[] = ['fresh', 'brackish', 'marine'];
export const HABITAT_LABEL: Record<Habitat, string> = { fresh: '淡水', brackish: '汽水', marine: '海水' };

/** 生き物の種類と、想定する実在の生き物・生息環境 */
export const SPECIES = {
  sawagani: { name: 'サワガニ', model: '渓流・沢', habitat: ['fresh'] },
  frog: { name: 'トウキョウダルマガエル', model: 'トウキョウダルマガエル（Pelophylax porosus porosus）', habitat: ['fresh'] },
  newt: { name: 'アカハライモリ', model: 'アカハライモリ（Cynops pyrrhogaster）', habitat: ['fresh'] },
  loach: { name: 'ドジョウ', model: 'ドジョウ（Misgurnus anguillicaudatus）', habitat: ['fresh'] },
  catfish: { name: 'ナマズ', model: 'ナマズ（Silurus asotus）', habitat: ['fresh'] },
  fish: { name: '小魚', model: 'メダカ（Oryzias latipes）', habitat: ['fresh'] },
  shrimp: { name: 'エビ', model: 'レッドビーシュリンプ（Caridina cantonensis の改良品種）', habitat: ['fresh', 'brackish'] },
  gokai: { name: 'ゴカイ', model: '河口の干潟のゴカイ（ヤマトカワゴカイなど）', habitat: ['brackish', 'marine'] },
  sunamogri: { name: 'スナモグリ', model: '干潟・内湾の砂泥', habitat: ['brackish', 'marine'] },
  caddis: { name: 'トビケラの幼虫', model: '砂粒の筒巣を作るトビケラ（ニンギョウトビケラなど）', habitat: ['fresh'] },
  mayfly: { name: 'カゲロウの幼虫', model: '石の下の平たいカゲロウ（ヒラタカゲロウなど）', habitat: ['fresh'] },
  snail: { name: 'カワニナ', model: '川・水路の巻貝', habitat: ['fresh'] },
  planaria: { name: 'プラナリア', model: '川の石の下のナミウズムシ', habitat: ['fresh'] },
  crayfish: { name: 'アメリカザリガニ', model: '水路・池の外来のザリガニ（外敵：AquaCrayfish）', habitat: ['fresh'] },
} as const satisfies Record<string, { name: string; model: string; habitat: readonly Habitat[] }>;
export type SpeciesId = keyof typeof SPECIES;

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
  get schoolRadius() { return this.stock.schoolRadius; }
  get distance() { return this.stock.distance; }
  get habitat(): Habitat { return HABITATS[this.environment.env] ?? this.stock.habitat; }

  count(id: SpeciesId): number {
    return id === 'fish' || id === 'shrimp' ? this.preySlots[id].length : this.stock.counts[id] ?? 0;
  }

  allows(id: SpeciesId): boolean {
    if (id==='fish' && this.schoolRadius) return this.count(id)>0 && this.habitat===this.stock.habitat;
    return this.count(id) > 0 && (SPECIES[id].habitat as readonly Habitat[]).includes(this.habitat);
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
    preyRespawn: { fish: 60, shrimp: 45 },
    freshRespawn: { caddisRespawn: 25, mayflyRespawn: 35, snailRespawn: 50, planRespawn: 40 },
    planMax: 8,
    distance: { prey: 4, caddis: 2, mayfly: 3, snail: 3, planaria: 4 },
  },
} as const satisfies Record<string, TankStock>;

export function createTankPopulation(id: string, habitat?: Habitat, protectedStock=false, school?: { count:1|3; radius:number }): TankPopulation {
  const home: TankStock = TANK_STOCK[HOME_TANK];
  if (id === HOME_TANK) return new TankPopulation(habitat ? { ...home, habitat } : home);
  return new TankPopulation({
    ...home, habitat: habitat ?? 'fresh', counts: {},
    schoolRadius: protectedStock ? undefined : school?.radius,
    preySlots: protectedStock ? {fish:[],shrimp:[]} : school ? {fish:school.count===1?[0]:[0,1,2],shrimp:[]} :
      { fish: habitat === 'fresh' ? [0, 1, 2, 3] : [], shrimp: habitat === 'marine' ? [] : [0, 1, 2] },
  });
}
