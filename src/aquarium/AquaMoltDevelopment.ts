import { LEG_BUILD, CRAB_ABILITIES, CRAB_DIMENSIONS, readCrabDevelopment } from './AquaCrabBody';
import { FOOD_KIND, FOOD_KINDS, type FoodKind } from './AquaEat';
import { GROWTH_TUNE, type GrowthSave } from './AquaGrowth';
import { LIGHT_BANDS, WATER_BANDS, type CrabLifeRecord } from './AquaLifeRecord';

export type Materials = [number, number, number, number];
export type Trait = keyof typeof CRAB_ABILITIES | keyof typeof CRAB_DIMENSIONS;
type GrowthBody = Pick<GrowthSave, 'development' | 'juv' | 'molts' | 'adultSize'>;
type Development = NonNullable<GrowthBody['development']>;

export const MOLT_DEVELOPMENT = {
  sizeRate: 0.009, developmentRate: 0.042, adultLimit: 1.76, compactLimit: 1.08,
  compactWork: 16, additionalNutrition: 40, activityForBurst: 0.7, burst: 1.5,
  dietPenalty: 0.18, dietLength: 40, effect: 0.2, waterMinerals: 0.002, traitLimit: 1,
};

export const FOOD_MATERIALS: Record<FoodKind, Materials> = {
  algae: [.20, .25, .20, .35], plant: [.15, .35, .15, .35], shrimp: [.40, .20, .30, .10],
  fish: [.45, .30, .15, .10], worm: [.50, .30, .10, .10], bug: [.40, .25, .25, .10],
  snail: [.45, .30, .15, .10], planaria: [.35, .35, .10, .20], pellet: [.30, .30, .25, .15],
  crayfish: [.35, .20, .40, .05],
};
export const FOOD_EFFECT: Record<FoodKind, string> = {
  algae: '淡水への順応', plant: '咀嚼速度', shrimp: 'ハサミの硬さ', fish: '水中で食べた分が遊泳力',
  worm: '引いて食べた側の腕', bug: '捕った側の開閉速度', snail: '殻から中身を食べた側の把持',
  planaria: '咀嚼速度', pellet: '体格', crayfish: '一口量・ハサミの硬さ',
};

type Snapshot = { size: number; dimensions: Development['dimensions']; effective: Record<string, number>; lost: string[] };
export interface MoltChange {
  number: number;
  before: Snapshot;
  after: Snapshot;
  reasons: string[];
  regenerated: string[];
}
export interface MoltPlan {
  development: Development;
  adultSize: number;
  carry: Materials;
  reasons: string[];
  changed: boolean;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const saturation = (value: number, scale: number) => 1 - Math.exp(-value / scale);

export function moltNutrition(record: CrabLifeRecord): number {
  return sum(Object.values(record.sinceMolt.food).map(food => food.nutrition));
}

function variation(id: string, number: number, key: Trait) {
  let hash = 2166136261;
  for (const c of `${id}/${number}/${key}`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return 0.95 + 0.10 * ((hash >>> 0) / 0xffffffff);
}

/** 保存された素質。素質のない旧個体は個体IDから決まる従来の個体差を使う。 */
export function aptitudeOf(id: string, development: Pick<Development, 'aptitude'>, key: Trait): number {
  return development.aptitude[key] ?? 1 + (variation(id, 0, key) - 1) * 2;
}

export function planMolt(id: string, body: GrowthBody, life: CrabLifeRecord, regenCost = 0, allocate = true): MoltPlan {
  const T = MOLT_DEVELOPMENT, p = life.sinceMolt;
  const development = readCrabDevelopment(body.development);
  const carry: Materials = [...(life.materials ?? [0, 0, 0, 0])];
  const food = FOOD_KINDS.map(kind => ({ kind, n: p.food[kind]?.nutrition ?? 0 }));
  const nutrition = sum(food.map(f => f.n));
  const dominant = food.reduce((a, b) => a.n >= b.n ? a : b);
  const streak = p.dietMax?.[dominant.kind] ?? 0;
  const efficiency = 1 - T.dietPenalty * (dominant.n / Math.max(1, nutrition)) ** 2 * saturation(streak, T.dietLength);
  for (const { kind, n } of food) {
    const profile = FOOD_MATERIALS[kind], total = sum(profile);
    for (let i = 0; i < 4; i++) carry[i] += n * efficiency * (total > 0 ? profile[i] / total : 0.25);
  }
  carry[2] += Math.min(nutrition * 0.08, ((p.water.fresh ?? 0) + (p.water.brackish ?? 0) + (p.water.marine ?? 0)) * T.waterMinerals);
  const available = sum(carry);
  const afterRegen = Math.max(0, available - regenCost);
  for (let i = 0; i < 4; i++) carry[i] *= afterRegen / Math.max(0.0001, available);

  const scores: { key: Trait; work: number; material: number }[] = [];
  const reasons: { label: string; weight: number }[] = [];
  const score = (key: Trait, work: number, material: number) => { if (work > 0) scores.push({ key, work, material }); };
  const reason = (label: string, weight: number) => { if (weight > 0) reasons.push({ label, weight }); };
  const bonus = (kind: FoodKind) => ((p.food[kind]?.nutrition ?? 0) / Math.max(1, nutrition)) * T.effect;
  const walk = saturation(p.distance.walk ?? 0, 25);
  const climb = saturation((p.distance.climb ?? 0) + (p.ascent ?? 0) * 2, 12);
  const swim = saturation((p.distance.swim ?? 0) + (p.againstCurrent ?? 0) * 2, 20);
  const digging = saturation(p.dug + p.filled, 0.65);
  const compact = Math.max(saturation(p.narrow ?? 0, T.compactWork), digging * 0.85);
  const eating = saturation(p.chewWork ?? 0, 16);
  const combat = saturation(p.resistance ?? 0, 28);
  const movement = Math.max(walk, climb, swim);
  const startSize = body.adultSize ?? (1 + GROWTH_TUNE.sizeStep) ** body.molts;
  let adultSize = startSize;
  if (!allocate) return { development, adultSize, carry, reasons: [], changed: false };
  const individualSize = development.dimensions.size ?? 1;

  score('size', (0.75 + bonus('pellet')) * (1 - 0.88 * compact), 1);
  score('legStrength', walk + climb * 0.45 + digging * 0.32 + combat * 0.3, 0);
  score('legLength', movement * 0.52, 1);
  score('legThickness', walk * 0.26 + climb * 0.45 + digging * 0.23, 0);
  // 同じ足で踏み続けても飽和。全脚の配分が食事の予算を奪いすぎないよう分ける。
  for (const key of LEG_BUILD) score(key, .115 * saturation(p.support?.[key] ?? 0, 6), 0);
  score('climb', climb, 0);
  score('swim', swim + T.effect * (p.underwaterFish ?? 0) / Math.max(1, nutrition), 0);
  score('dig', digging, 0);
  score('shellHardness', 0.16 + combat * 0.7 + digging * 0.14, 2);
  score('shellThickness', 0.06 + combat * 0.35 + digging * 0.2, 2);
  score('chewRate', eating * 0.9 + bonus('plant') + bonus('planaria'), 0);
  score('biteSize', eating * 0.58 + bonus('crayfish'), 1);
  reason('狭い場所や穴で過ごした', saturation(p.narrow ?? 0, T.compactWork));
  reason('自力でよく歩いた', walk);
  reason('高い場所へ登った', climb);
  reason('自力でよく泳いだ', swim);
  reason('よく噛んで食べた', eating * 0.9);
  reason('外敵に抵抗した', combat);

  for (const side of ['L', 'R'] as const) {
    const a = p.claw?.[side];
    const work = saturation((a?.carry ?? 0) + (a?.lift ?? 0) * 2 + (a?.load ?? 0) * 0.16, 3);
    const sand = saturation(a?.sand ?? 0, 0.4);
    const precision = saturation(a?.precision ?? 0, 5);
    const name = side === 'L' ? '左' : '右';
    const foodShare = (kind: FoodKind) => (a?.food?.[kind] ?? 0) / Math.max(1, nutrition);
    const hardness = bonus('shrimp') / 2 + bonus('crayfish') / 2;
    score(`armStrength${side}`, work + sand * 0.58 + T.effect * foodShare('worm'), 0);
    score(`armThickness${side}`, (work + sand * 0.65) * 0.64, 0);
    score(`armLength${side}`, saturation(a?.reach ?? 0, 5) * 0.65, 1);
    score(`clawSize${side}`, work * 0.32 + sand * 0.57, 2);
    score(`grip${side}`, work * 0.82 + precision * 0.25 + T.effect * foodShare('snail'), 0);
    score(`clawHardness${side}`, sand * 0.35 + hardness + saturation(a?.chew ?? 0, 9) * 0.25, 2);
    score(`clawSpeed${side}`, precision * 0.7 + T.effect * foodShare('bug'), 1);
    reason(`${name}のハサミで重い物を動かした・支えた`, work);
    reason(`${name}のハサミで砂を掘った・盛った`, sand);
    reason(`${name}のハサミで細かい把持をした`, precision * 0.8);
  }
  for (const band of [...LIGHT_BANDS, ...WATER_BANDS]) {
    const seconds = (p.light as Record<string, number>)[band] ?? (p.water as Record<string, number>)[band] ?? 0;
    const activity = saturation(p.localWork?.[band] ?? 0, 20);
    const meals = saturation(p.localFood?.[band] ?? 0, 30);
    const work = 0.35 * saturation(seconds, 180) + 0.45 * activity + 0.20 * meals;
    score(band, work + (band === 'fresh' ? bonus('algae') : 0), 3);
    reason(CRAB_ABILITIES[band].label + 'につながる場所で活動した', work * 0.68);
  }
  reason(`${FOOD_KIND[dominant.kind].name}をよく食べた`, nutrition > 0 ? 0.45 * dominant.n / nutrition + 0.08 : 0);
  if (efficiency < 0.95) reason('同じ食材が続き、材料の利用効率が下がった', 0.31);

  const candidates = scores.flatMap(({ key, work, material }) => {
    const dimension = key in CRAB_DIMENSIONS;
    const values: Partial<Record<Trait, number>> = dimension ? development.dimensions : development.acquired;
    const spec = dimension ? CRAB_DIMENSIONS[key as keyof typeof CRAB_DIMENSIONS] : CRAB_ABILITIES[key as keyof typeof CRAB_ABILITIES];
    const aptitude = aptitudeOf(id, development, key);
    const current = key === 'size' ? startSize * individualSize : values[key] ?? 1;
    const sizeLimit = T.adultLimit + (Math.min(T.adultLimit, T.compactLimit) - T.adultLimit) * compact;
    const side = key.endsWith('L') ? 'L' : 'R';
    const structure = key.startsWith('armStrength') || key.startsWith('grip')
      ? 0.78 + 0.22 * saturation((development.dimensions[`armThickness${side}`] ?? 1) - 0.8, 0.32)
      : key === 'shellHardness' ? 0.84 + (development.dimensions.shellThickness ?? 1) * 0.12 : 1;
    const limit = key === 'size' ? Math.min(T.adultLimit, 1 + (sizeLimit - 1) * aptitude)
      : Math.min(spec.max, 1 + (spec.max - 1) * aptitude * structure * T.traitLimit);
    const remaining = Math.max(0, limit - current);
    return remaining < 0.0001 || (key === 'size' && body.juv) ? [] : [{ key, values, work, material, aptitude, current, limit, remaining }];
  });
  const weight = sum(candidates.map(x => x.work));
  const initial = [...carry], weights = [0, 0, 0, 0];
  for (const c of candidates) weights[c.material] += c.work;
  let changed = false;
  for (const { key, values, work, material, aptitude, current, limit, remaining } of candidates) {
    // 主用途と相互変換に配分し、使い切れない材料は次回へ残す。
    const portion = initial.map((amount, i) => amount * ((weights[i] > 0 ? 0.28 : 1) * work / weight
      + (i === material ? 0.72 * work / weights[material] : 0)));
    const budget = sum(portion);
    const taper = Math.max(0.15, (remaining / Math.max(.01, limit - 1)) ** 0.6);
    const burst = key !== 'size' && work >= T.activityForBurst && budget >= 5 && remaining >= .12 && aptitude >= .95 ? T.burst : 1;
    const rate = (key === 'size' ? T.sizeRate : T.developmentRate) * aptitude * variation(id, life.molts + 1, key) * taper * burst;
    const delta = Math.min(remaining, budget * rate);
    if (delta < .0001) continue;
    changed = true;
    const used = delta / (budget * rate);
    for (let i = 0; i < 4; i++) carry[i] = Math.max(0, carry[i] - portion[i] * used);
    if (key === 'size') adultSize = (current + delta) / individualSize;
    else values[key] = current + delta;
  }
  return { development, adultSize, carry, changed,
    reasons: reasons.sort((a, b) => b.weight - a.weight).slice(0, 2).map(r => r.label) };
}
