// 繁殖・遺伝・突然変異（2026-12-11）。ゲームロジックだけ（Three.js に依存しない）。
//
// - 産卵の時点で両親の記録から子の遺伝情報（素質・生まれつきの形・体色・模様・特殊能力・突然変異）を確定し、卵に持たせる。
//   孵化はその値を写すだけ。抽選は親 ID と卵 ID から決まる乱数で、保存と再読み込みで結果は変わらない。
// - 素質は AquaCrabBody の aptitude（0.75〜1.25 倍）を 0〜1 に直して計算する。設計書（growth/report.md 6 章）の
//   `0.80 × 両親の重み付き平均 + 0.12 × 特化実績 + 0.08 × 種の平均 + 変異` を使う。特化実績は 0.5 + 0.5 × 両親が鍛えた割合（限界に対する 0〜1）。
//   鍛えていない親を 0 にすると、何もしない系統の素質が代ごとに平均より下がるため、種の平均と同じ 0.5 を起点にした。親が鍛えた分は割合で入るので、
//   世代を重ねても素質は上限の手前で落ち着き、育成の上限（planMolt の limit）も種のハード上限を越えない。
// - 獲得した寸法・欠損は子の形へ直接写さない。生まれつきの形（innate）だけを両親から受け継ぎ、幼体の範囲（INNATE_BAND）に収める。
// - 特殊能力は ABILITY のキー。体の条件（fits）と、同じ部位を使う特徴の組（group）があり、相反する特徴は同時に持たない。枠は GENE_TUNE.slots。
import { isStock, offspringBody, STOCK, type Stock } from './AquaHeritage';
import type { LifePeriod } from './AquaLifeRecord';
import { CRAB_ABILITIES, CRAB_DEVELOPMENT, CRAB_DIMENSIONS, readCrabDevelopment, type CrabDevelopment, type CrabDimensions } from './AquaCrabBody';
import { aptitudeOf, MOLT_DEVELOPMENT, type Trait } from './AquaMoltDevelopment';
import { ABILITY, ABILITY_LABEL, GROWTH_TUNE, type AbilityKey } from './AquaGrowth';

/**
 * 遺伝の調整（開発用設定ボード「繁殖・遺伝」）。値は設計書の暫定値。
 * - parentShare / trainedShare / speciesShare：子の素質に入る両親の素質・両親が鍛えた実績・種の平均の割合（継承係数）
 * - weightLo / weightHi：形質ごとに両親の比重 w を選ぶ範囲（w × 片親 + (1 − w) × もう片親）
 * - shapeNoise：生まれつきの形の個体差（±）
 * - chosen / oneParent / bothParents：選んだ特徴・片親だけ・両親が持つ特徴を子が受け継ぐ確率（遺伝率）
 * - mutation：孵化 1 匹あたりの突然変異（体色・模様・形・素質のどれか 1 系統）・rareMutation：新しい特殊能力の突然変異
 * - aptitudeStep / shapeStep：突然変異 1 回の素質（0〜1 の尺度）・形（倍率）の変化の大きさ
 * - colorBlend：体色の部位ごとに、選ばれなかった親の色を混ぜる割合・slots：特殊能力の枠
 */
export const GENE_TUNE = {
  parentShare: 0.8, trainedShare: 0.12, speciesShare: 0.08,
  weightLo: 0.35, weightHi: 0.65, shapeNoise: 0.015,
  chosen: 0.7, oneParent: 0.2, bothParents: 0.45,
  mutation: 0.05, rareMutation: 0.005, aptitudeStep: 0.2, shapeStep: 0.08,
  colorBlend: 0.2, slots: 2,
};

/** 生まれつきの形の範囲（種の幼体モデルの許容域。獲得した寸法はこの外へも育つ） */
export const INNATE_BAND = 0.1;

type Dimension = keyof typeof CRAB_DIMENSIONS;
const DIMENSIONS = Object.keys(CRAB_DIMENSIONS) as Dimension[];
const TRAITS_ALL = Object.keys(CRAB_DEVELOPMENT.aptitude) as Trait[];
const APT = { min: 0.75, max: 1.25 };

export interface TraitSpec {
  desc: string;
  /** 同じ部位を使う特徴の組（同じ組は 1 つだけ） */
  group: string;
  /** 子の生まれつきの形で働けるか（無ければいつでも） */
  fits?: (d: CrabDimensions) => boolean;
  misfit?: string;
}
/** 特殊能力（ABILITY のキー）の登録。効果は AquaGrowth.growthMultipliers と既存の ABILITY の分岐 */
export const TRAITS: Record<AbilityKey, TraitSpec> = {
  sandBridge: { group: 'sand', desc: '盛った砂が支えなしでも形を保ち、橋や足場を作れる' },
  landJump: { group: 'jump', desc: '水の外でも強く跳べる' },
  swimLegs: {
    group: 'legTip', desc: '最後の歩脚が平たいかいになり、速く長く泳げる',
    fits: d => (d.size ?? 1) <= 1.06, misfit: '体が大きく、遊泳脚では体を運べない',
  },
  climbHooks: { group: 'legTip', desc: '脚先が鋭い鉤になり、壁や岩を速く登れる' },
};
export const TRAIT_KEYS = Object.keys(TRAITS) as AbilityKey[];

/** 模様（甲羅）：1 斑点・2 帯・3 まだら。scale = 細かさ・strength = 濃さ・seed = 位置のずれ */
export interface CrabPattern { kind: 1 | 2 | 3; scale: number; strength: number; seed: number }
export const PATTERN_LABEL: Record<CrabPattern['kind'], string> = { 1: '斑点', 2: '帯', 3: 'まだら' };

/** 元の色（体色の記録が無い個体）を遺伝で混ぜるときの近似：甲羅・ハサミ・歩脚 */
export const NATURAL_COLORS: [number, number, number] = [0x7a4a30, 0xc0563a, 0x8c6448];
/** 突然変異で現れる珍しい体色。サワガニは地域により赤・青・茶などの色彩型がある */
export const RARE_PALETTES: { name: string; c: [number, number, number] }[] = [
  { name: '瑠璃', c: [0x3b5f9e, 0x6f9fd8, 0x5a7aa8] },
  { name: '乳白', c: [0xe8e2d4, 0xf0d6c8, 0xd8d0c0] },
  { name: '黄金', c: [0xd8a828, 0xf0c040, 0xc89838] },
  { name: '紅', c: [0xb02828, 0xe04030, 0xa83a30] },
];

export type MutationKind = 'color' | 'pattern' | 'shape' | 'aptitude' | 'ability';
export const MUTATION_LABEL: Record<MutationKind, string> = { color: '体色', pattern: '模様', shape: '身体形状', aptitude: '素質', ability: '特殊能力' };

/** 個体の遺伝の記録（保存する。家系図と個体記録の表示に使う） */
export interface CrabGenes {
  /** 実際に受け継いだ種の系統。描画には子の基本体型を使用する。 */
  ancestry?: Stock[];
  latent?: { key: AbilityKey; from: string[] };
  /** 両親の ID（野生の相手も含む。死亡個体の ID も残す） */
  parents: string[];
  egg: string;
  /** 生まれつきの形（両親から受け継いだ分。獲得した寸法は含まない） */
  innate: CrabDimensions;
  /** 受け継いだ特殊能力と、どの親から来たか（'mutation' = 突然変異） */
  traits: { key: string; from: string[] }[];
  /** 産卵時に選んだ特徴と、受け継いだか */
  chosen?: { key: string; ok: boolean };
  mutations: { kind: MutationKind; key: string; label: string }[];
}

/** 産卵時に確定した子の遺伝情報（卵に持たせる） */
export interface ChildGenes {
  genes: CrabGenes;
  development: CrabDevelopment;
  abilities: Record<string, boolean>;
  colors?: [number, number, number];
  pattern?: CrabPattern;
}

/** 親として使う記録（生存・死亡・野生の個体） */
export interface GeneSource {
  species?: Stock;
  id: string;
  name: string;
  gen: number;
  development?: CrabDevelopment;
  adultSize?: number;
  molts: number;
  abilities: Record<string, boolean>;
  colors?: readonly number[];
  pattern?: CrabPattern;
  genes?: CrabGenes;
}

/** 淡水の水槽の繁殖相手（野生の個体）。体色は従来どおり青い色味で描き、砂の固化の特徴を持つ */
export const WILD_MATE: GeneSource = {
  id: 'w1', name: '青いサワガニ（野生）', gen: 1, molts: 2,
  abilities: { sandBridge: true },
  colors: [0x4f6fa8, 0x6f8fc8, 0x5d7ab0],
  development: { aptitude: { swim: 1.12, climb: 1.08, dig: 1.06, fresh: 1.1, legStrength: 1.05 }, acquired: { swim: 1.15, fresh: 1.12 }, dimensions: { size: 1.03 } },
  genes: { parents: [], egg: '', innate: { size: 1.03, legLength: 1.02 }, traits: [{ key: 'sandBridge', from: [] }], mutations: [] },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const norm = (a: number) => clamp((a - APT.min) / (APT.max - APT.min), 0, 1);
const denorm = (n: number) => APT.min + (APT.max - APT.min) * clamp(n, 0, 1);

/** 親 ID・卵 ID から決まる乱数（mulberry32） */
export function geneRandom(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function innateBand(key: Dimension): [number, number] {
  const s = CRAB_DIMENSIONS[key];
  return [Math.max(s.min, 1 - INNATE_BAND), Math.min(s.max, 1 + INNATE_BAND)];
}

/** 生まれつきの形（遺伝の記録が無い個体は標準の形） */
export const innateOf = (p: GeneSource, key: Dimension) => p.genes?.innate[key] ?? 1;

/** 親が鍛えた実績（限界までの割合 0〜1）。獲得値・生まれつきより育った寸法・成体の体格 */
export function trainedOf(p: GeneSource, key: Trait): number {
  const d = readCrabDevelopment(p.development);
  if (key === 'size') {
    const grown = p.adultSize ?? (1 + GROWTH_TUNE.sizeStep) ** p.molts;
    return clamp((grown - 1) / (MOLT_DEVELOPMENT.adultLimit - 1), 0, 1);
  }
  if (key in CRAB_DIMENSIONS) {
    const k = key as Dimension, born = innateOf(p, k), now = d.dimensions[k] ?? 1, max = CRAB_DIMENSIONS[k].max;
    return clamp((now - born) / Math.max(0.01, max - born), 0, 1);
  }
  const spec = CRAB_ABILITIES[key as keyof typeof CRAB_ABILITIES];
  return clamp(((d.acquired[key as keyof typeof CRAB_ABILITIES] ?? 1) - 1) / (spec.max - 1), 0, 1);
}

const traitsOf = (p: GeneSource) => TRAIT_KEYS.filter(k => p.abilities[k]);
const mixRgb = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};

/** 特徴を子の体へ入れられるか（体の条件・同じ組・枠） */
export function canCarry(key: AbilityKey, innate: CrabDimensions, carried: readonly string[], T = GENE_TUNE): boolean {
  const spec = TRAITS[key];
  if (carried.includes(key) || carried.length >= Math.max(0, Math.round(T.slots))) return false;
  if (carried.some(k => TRAITS[k as AbilityKey]?.group === spec.group)) return false;
  return !spec.fits || spec.fits(innate);
}

// 一族で既に発現した特徴を残し、別の親の特徴を暮らしで引き出す組み合わせ。
export function pairOptions(a: GeneSource, b: GeneSource) {
  const choices: { id:string; keep:AbilityKey; learn:AbilityKey }[]=[];
  for (const [family,other] of [[a,b],[b,a]]) {
    if (family.gen<2) continue;
    for (const keep of traitsOf(family)) for (const learn of traitsOf(other)) {
      const id='pair/'+keep+'/'+learn;
      if (TRAITS[keep].group!==TRAITS[learn].group && !choices.some(c=>c.id===id)) choices.push({id,keep,learn});
    }
  }
  return choices;
}

/**
 * 子の遺伝情報を決める（産卵の時点で 1 回だけ呼ぶ）。choice = 継がせたい特殊能力（null = おまかせ）
 */
export function conceive(a: GeneSource, b: GeneSource, egg: string, choice: string | null, T = GENE_TUNE): ChildGenes {
  const body = offspringBody(a.species ?? 'sawagani', b.species ?? 'sawagani');
  if (!body) throw new Error('この組み合わせに対応する子の体型がありません');
  const [p1, p2] = [a, b].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const rnd = geneRandom(`${p1.id}|${p2.id}|${egg}|${choice ?? ''}`);
  const weight = () => T.weightLo + (T.weightHi - T.weightLo) * rnd();
  const d1 = readCrabDevelopment(p1.development), d2 = readCrabDevelopment(p2.development);

  // 生まれつきの形：両親の生まれつきの形を形質ごとの比重で混ぜ、個体差を足す（獲得した寸法は写さない）
  const innate: CrabDimensions = {};
  for (const key of DIMENSIONS) {
    const w = weight(), [lo, hi] = innateBand(key);
    const v = clamp(w * innateOf(p1, key) + (1 - w) * innateOf(p2, key) + (rnd() * 2 - 1) * T.shapeNoise, lo, hi);
    if (Math.abs(v - 1) > 1e-4) innate[key] = v;
  }
  // 素質：両親の素質・鍛えた実績・種の平均
  const aptitude: CrabDevelopment['aptitude'] = {};
  for (const key of TRAITS_ALL) {
    const w = weight();
    const parents = w * norm(aptitudeOf(p1.id, d1, key)) + (1 - w) * norm(aptitudeOf(p2.id, d2, key));
    // 鍛えていない親の実績は種の平均（0.5）として扱う：鍛えない系統は平均の素質を保ち、鍛えた分だけ上の固定点（暫定値で 0.8）へ寄る
    const trained = 0.5 + 0.5 * (trainedOf(p1, key) + trainedOf(p2, key)) / 2;
    aptitude[key] = denorm(T.parentShare * parents + T.trainedShare * trained + T.speciesShare * 0.5);
  }

  // 特殊能力：選んだ特徴 → ほかの特徴（両親が持つ・片親だけ）の順に試す。体に合わない・同じ組・枠が埋まっていれば入らない
  const own1 = traitsOf(p1), own2 = traitsOf(p2);
  const offered = [...new Set([...own1, ...own2])];
  const traits: CrabGenes['traits'] = [];
  const carried: string[] = [];
  const from = (k: AbilityKey) => [own1.includes(k) ? p1.id : '', own2.includes(k) ? p2.id : ''].filter(Boolean);
  const tryTrait = (k: AbilityKey, p: number) => {
    if (rnd() < p && canCarry(k, innate, carried, T)) {
      carried.push(k);
      traits.push({ key: k, from: from(k) });
      return true;
    }
    return false;
  };
  let chosen: CrabGenes['chosen'];
  const pair = T.slots>=2 ? pairOptions(p1,p2).find(c=>c.id===choice) : undefined;
  const pick = pair?.learn ?? (choice && offered.includes(choice as AbilityKey) ? (choice as AbilityKey) : null);
  if (pair) {
    tryTrait(pair.keep,1);
    chosen={key:pair.learn,ok:false};
  } else if (pick) chosen = { key: pick, ok: tryTrait(pick, T.chosen) };
  const rest = offered.filter(k => k !== pick).map(k => ({ k, r: rnd() })).sort((x, y) => x.r - y.r).map(x => x.k);
  if (!pair) for (const k of rest) tryTrait(k, from(k).length > 1 ? T.bothParents : T.oneParent);

  // 体色：部位ごとにどちらかの親の色を選び、もう一方を少し混ぜる。両親とも元の色なら元の色のまま
  let colors: [number, number, number] | undefined;
  if (p1.colors || p2.colors) {
    const c1 = p1.colors ?? NATURAL_COLORS, c2 = p2.colors ?? NATURAL_COLORS;
    colors = [0, 1, 2].map(i => (rnd() < 0.5 ? mixRgb(c1[i], c2[i], T.colorBlend) : mixRgb(c2[i], c1[i], T.colorBlend))) as [number, number, number];
  }
  // 模様：両親が持てば片方を、片親だけなら半分の確率で受け継ぐ
  let pattern: CrabPattern | undefined;
  const pats = [p1.pattern, p2.pattern].filter((x): x is CrabPattern => !!x);
  if (pats.length === 2 || (pats.length === 1 && rnd() < 0.5)) {
    const src = pats[pats.length === 2 && rnd() < 0.5 ? 1 : 0];
    pattern = { ...src, scale: clamp(src.scale * (0.92 + 0.16 * rnd()), 12, 60), seed: Math.floor(rnd() * 97) };
  }

  // 突然変異（体色・模様・形・素質のどれか 1 系統。種・形の範囲の中）
  const mutations: CrabGenes['mutations'] = [];
  if (rnd() < T.mutation) {
    const kinds: MutationKind[] = ['color', 'pattern', 'shape', 'aptitude'];
    const kind = kinds[Math.floor(rnd() * kinds.length) % kinds.length];
    if (kind === 'color') {
      const pal = RARE_PALETTES[Math.floor(rnd() * RARE_PALETTES.length) % RARE_PALETTES.length];
      colors = [...pal.c];
      mutations.push({ kind, key: pal.name, label: `珍しい体色（${pal.name}）` });
    } else if (kind === 'pattern') {
      const k = (1 + Math.floor(rnd() * 3)) as CrabPattern['kind'];
      pattern = { kind: k, scale: 18 + rnd() * 22, strength: 0.32 + rnd() * 0.25, seed: Math.floor(rnd() * 97) };
      mutations.push({ kind, key: String(k), label: `甲羅の模様（${PATTERN_LABEL[k]}）` });
    } else if (kind === 'shape') {
      const key = DIMENSIONS[Math.floor(rnd() * DIMENSIONS.length) % DIMENSIONS.length], [lo, hi] = innateBand(key);
      const before = innate[key] ?? 1;
      const v = clamp(before + (rnd() < 0.5 ? -1 : 1) * T.shapeStep * (0.6 + 0.4 * rnd()), lo, hi);
      if (Math.abs(v - 1) > 1e-4) innate[key] = v;
      else delete innate[key];
      mutations.push({ kind, key, label: `${CRAB_DIMENSIONS[key].label} ${v >= before ? '+' : ''}${(v - before).toFixed(2)}` });
    } else {
      const key = TRAITS_ALL[Math.floor(rnd() * TRAITS_ALL.length) % TRAITS_ALL.length];
      const up = rnd() < 0.65;
      const before = aptitude[key] ?? 1;
      aptitude[key] = denorm(norm(before) + (up ? 1 : -1) * T.aptitudeStep * (0.6 + 0.4 * rnd()));
      mutations.push({ kind, key, label: `${CRAB_DEVELOPMENT.aptitude[key].label}の素質 ${up ? '↑' : '↓'}` });
    }
  }
  // まれな突然変異：両親に無い特殊能力（体に合い、空いた枠と組がある候補から）
  if (!pair && rnd() < T.rareMutation) {
    const fit = TRAIT_KEYS.filter(k => !offered.includes(k) && canCarry(k, innate, carried, T));
    if (fit.length) {
      const k = fit[Math.floor(rnd() * fit.length) % fit.length];
      carried.push(k);
      traits.push({ key: k, from: ['mutation'] });
      mutations.push({ kind: 'ability', key: k, label: `新しい特殊能力（${ABILITY_LABEL[k]}）` });
    }
  }
  // 遊泳脚は形の突然変異で体が大きくなると働かない：最後に体の条件を確かめ直す
  for (let i = traits.length - 1; i >= 0; i--) {
    const spec = TRAITS[traits[i].key as AbilityKey];
    if (spec?.fits && !spec.fits(innate)) {
      if (chosen?.key === traits[i].key) chosen.ok = false;
      traits.splice(i, 1);
    }
  }

  // 選んだ形質が抽選から外れても、使える場所があれば暮らしによって発現可能。
  const latent = pick && !chosen?.ok && canCarry(pick, innate, traits.map(t => t.key), T)
    ? { key: pick, from: from(pick) } : undefined;
  const ancestry = [...new Set([body, ...[p1,p2].flatMap(p => p.genes?.ancestry ?? [p.species ?? 'sawagani'])])];
  const abilities: Record<string, boolean> = {};
  for (const k of Object.keys(ABILITY)) abilities[k] = traits.some(t => t.key === k);
  return {
    genes: { parents: [p1.id, p2.id], ...(ancestry.length > 1 ? { ancestry } : {}), ...(latent ? {latent} : {}), egg, innate: { ...innate }, traits, ...(chosen ? { chosen } : {}), mutations },
    development: readCrabDevelopment({ aptitude, acquired: {}, dimensions: innate }),
    abilities, ...(colors ? { colors } : {}), ...(pattern ? { pattern } : {}),
  };
}

export const AWAKEN: Record<AbilityKey, { hint:string; used:(p: LifePeriod)=>boolean }> = {
  swimLegs: { hint:'水中を泳ぐ', used:p => (p.distance.swim ?? 0) > .4 },
  climbHooks: { hint:'壁や岩に登る', used:p => (p.distance.climb ?? 0) > .2 },
  sandBridge: { hint:'砂を掘るか盛る', used:p => p.dug+p.filled > 0 },
  landJump: { hint:'陸を歩く', used:p => (p.localWork?.land ?? 0) > .3 },
};
export function emerging(g: CrabGenes | undefined, abilities: Record<string, boolean>, period: LifePeriod) {
  const key = g?.latent?.key;
  if (g && key && canCarry(key, g.innate, TRAIT_KEYS.filter(k => abilities[k])) && AWAKEN[key].used(period)) return key;
}
export function expressTrait(g: CrabGenes | undefined, abilities: Record<string, boolean>, period: LifePeriod) {
  const key = emerging(g, abilities, period);
  if (!key || !g?.latent) return;
  abilities[key] = true;
  g.traits.push(g.latent);
  delete g.latent;
  return key;
}

/** 素質の平均（0〜1 の尺度）。比較の要約に使う */
export function aptitudeScore(d: CrabDevelopment, id = ''): number {
  return TRAITS_ALL.reduce((s, k) => s + norm(aptitudeOf(id, d, k)), 0) / TRAITS_ALL.length;
}

export interface BreedStats {
  n: number;
  tune: string;
  mean: number;
  best: number;
  parents: [number, number];
  traits: Record<string, number>;
  mutations: Record<MutationKind, number>;
  chosen: number;
  chosenTried: number;
  colored: number;
  patterned: number;
}

/** 同じ両親で n 匹分の産卵を試算する（卵は作らない。開発用設定ボードの比較） */
export function compareBreeding(a: GeneSource, b: GeneSource, choice: string | null, n = 200, T = GENE_TUNE): BreedStats {
  const s: BreedStats = {
    n, tune: `継承 ${T.parentShare}/${T.trainedShare}/${T.speciesShare}・遺伝率 ${T.chosen}/${T.oneParent}/${T.bothParents}・変異 ${T.mutation}/${T.rareMutation}`,
    mean: 0, best: 0, parents: [aptitudeScore(readCrabDevelopment(a.development), a.id), aptitudeScore(readCrabDevelopment(b.development), b.id)],
    traits: {}, mutations: { color: 0, pattern: 0, shape: 0, aptitude: 0, ability: 0 }, chosen: 0, chosenTried: 0, colored: 0, patterned: 0,
  };
  for (let i = 0; i < n; i++) {
    const c = conceive(a, b, `sim${i}`, choice, T);
    const score = aptitudeScore(c.development);
    s.mean += score / n;
    s.best = Math.max(s.best, score);
    for (const t of c.genes.traits) s.traits[t.key] = (s.traits[t.key] ?? 0) + 1;
    for (const m of c.genes.mutations) s.mutations[m.kind]++;
    if (c.genes.chosen) {
      s.chosenTried++;
      if (c.genes.chosen.ok) s.chosen++;
    }
    if (c.colors) s.colored++;
    if (c.pattern) s.patterned++;
  }
  return s;
}

export function breedStatsText(s: BreedStats, names: [string, string]): string {
  const pct = (x: number) => `${Math.round((x / Math.max(1, s.n)) * 1000) / 10}%`;
  return [
    `${names[0]} × ${names[1]}：${s.n} 匹の試算（${s.tune}）`,
    `素質の平均（0〜1）：親 ${s.parents[0].toFixed(3)} / ${s.parents[1].toFixed(3)} → 子 ${s.mean.toFixed(3)}（最高 ${s.best.toFixed(3)}）`,
    `特殊能力：${TRAIT_KEYS.map(k => `${ABILITY_LABEL[k]} ${pct(s.traits[k] ?? 0)}`).join('・')}${s.chosenTried ? `・選んだ特徴 ${pct(s.chosen)}` : ''}`,
    `突然変異：${(Object.keys(s.mutations) as MutationKind[]).map(k => `${MUTATION_LABEL[k]} ${s.mutations[k]}`).join('・')}・体色あり ${pct(s.colored)}・模様あり ${pct(s.patterned)}`,
  ].join('\n');
}

const signed = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;

/** 個体記録の「遺伝」の行。nameOf = ID から名前（死亡・野生の個体を含む） */
export function heredityRows(rec: { id: string; parent?: string | null; life: { parentIds: readonly string[] }; genes?: CrabGenes; pattern?: CrabPattern },
  development: CrabDevelopment | undefined, abilities: Record<string, boolean>, nameOf: (id: string) => string | undefined): [string, string][] {
  const g = rec.genes, d = readCrabDevelopment(development);
  const ids = g?.parents.length ? g.parents : rec.life.parentIds;
  const name = (id: string) => (id === 'mutation' ? '突然変異' : nameOf(id) ?? `記録なし（${id}）`);
  const rows: [string, string][] = [['両親', ids.length ? ids.map(name).join(' × ') : '初代（親の記録なし）']];
  const traits = TRAIT_KEYS.filter(k => abilities[k]);
  rows.push(['特殊能力', traits.length ? traits.map(k => {
    const t = g?.traits.find(x => x.key === k);
    return `${ABILITY_LABEL[k]}${t ? `（${t.from.length ? t.from.map(name).join('・') : '生まれつき'}から）` : ''}`;
  }).join('、') : 'なし']);
  if (g?.ancestry) rows.push(['系統（創作）', g.ancestry.map(s=>STOCK[s]).join(' × ') + '　'+STOCK[g.ancestry[0]]+'の体型']);
  if (g?.latent) rows.push(['眠る特徴', ABILITY_LABEL[g.latent.key] + '　' + AWAKEN[g.latent.key].hint + 'と次の成長脱皮で発現']);
  if (g?.chosen) rows.push(['選んだ特徴', `${ABILITY_LABEL[g.chosen.key as AbilityKey] ?? g.chosen.key}：${g.chosen.ok ? '生まれつき' : abilities[g.chosen.key] ? '暮らしから発現' : g.latent ? '素質として継承' : '受け継がなかった'}`]);
  const ranked = TRAITS_ALL.map(k => ({ k, v: aptitudeOf(rec.id, d, k) })).sort((x, y) => y.v - x.v);
  const label = (k: Trait) => CRAB_DEVELOPMENT.aptitude[k].label;
  rows.push(['得意な素質', ranked.slice(0, 3).map(x => `${label(x.k)} ${x.v.toFixed(2)}`).join('、')]);
  rows.push(['苦手な素質', ranked.slice(-2).reverse().map(x => `${label(x.k)} ${x.v.toFixed(2)}`).join('、')]);
  rows.push(['素質の平均', `${aptitudeScore(d, rec.id).toFixed(2)}（0〜1）`]);
  const shape = g ? DIMENSIONS.filter(k => Math.abs((g.innate[k] ?? 1) - 1) >= 0.01) : [];
  rows.push(['生まれつきの形', !g ? '記録なし（初代・旧データ）' : shape.length ? shape.map(k => `${CRAB_DIMENSIONS[k].label} ${signed((g.innate[k] ?? 1) - 1)}`).join('、') : '標準']);
  rows.push(['模様', rec.pattern ? PATTERN_LABEL[rec.pattern.kind] : 'なし']);
  rows.push(['突然変異', g?.mutations.length ? g.mutations.map(m => m.label).join('、') : g ? 'なし' : '記録なし']);
  return rows;
}

// ---------- 保存の検証 ----------
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ids = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 16).slice(0, max) : []);

export function readPattern(v: unknown): CrabPattern | undefined {
  if (!isObj(v) || ![1, 2, 3].includes(v.kind as number)) return undefined;
  const n = (x: unknown, lo: number, hi: number, def: number) => (typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : def);
  return { kind: v.kind as CrabPattern['kind'], scale: n(v.scale, 8, 80, 24), strength: n(v.strength, 0, 0.8, 0.4), seed: Math.round(n(v.seed, 0, 1000, 0)) };
}

export function readGenes(v: unknown): CrabGenes | undefined {
  if (!isObj(v)) return undefined;
  const innate = readCrabDevelopment({ dimensions: v.innate }).dimensions;
  for (const key of Object.keys(innate) as Dimension[]) {
    const [lo, hi] = innateBand(key);
    innate[key] = clamp(innate[key]!, lo, hi);
  }
  const traits: CrabGenes['traits'] = [];
  if (Array.isArray(v.traits)) for (const t of v.traits.slice(0, 8)) {
    if (isObj(t) && typeof t.key === 'string' && Object.hasOwn(TRAITS,t.key) && !traits.some(x => x.key === t.key)) {
      traits.push({ key: t.key, from: ids(t.from, 2).map(x => x.slice(0, 16)) });
    }
  }
  const kinds = Object.keys(MUTATION_LABEL);
  const mutations: CrabGenes['mutations'] = [];
  if (Array.isArray(v.mutations)) for (const m of v.mutations.slice(0, 8)) {
    if (isObj(m) && kinds.includes(m.kind as string) && typeof m.key === 'string' && typeof m.label === 'string') {
      mutations.push({ kind: m.kind as MutationKind, key: m.key.slice(0, 32), label: m.label.slice(0, 60) });
    }
  }
  const c = v.chosen;
  const ancestry = Array.isArray(v.ancestry) ? [...new Set(v.ancestry.slice(0,3).filter(isStock))] : [];
  const l = v.latent;
  const key = isObj(l) ? TRAIT_KEYS.find(k=>k===l.key) : undefined;
  const latent = key && isObj(l) && isObj(c) && c.key===key && !c.ok && canCarry(key, innate, traits.map(t=>t.key))
    ? { key, from: ids(l.from,2).map(x=>x.slice(0,16)) } : undefined;
  return {
    ...(ancestry.length ? {ancestry} : {}), ...(latent ? {latent} : {}),
    parents: ids(v.parents, 2), egg: typeof v.egg === 'string' ? v.egg.slice(0, 32) : '', innate, traits,
    ...(isObj(c) && typeof c.key === 'string' && Object.hasOwn(TRAITS,c.key) ? { chosen: { key: c.key, ok: c.ok === true } } : {}), mutations,
  };
}

/** 卵の中の子の遺伝情報の検証（形が違えば undefined：旧来の孵化に戻す） */
export function readChild(v: unknown, readColors: (c: unknown) => { colors?: [number, number, number] }): ChildGenes | undefined {
  if (!isObj(v)) return undefined;
  const genes = readGenes(v.genes);
  if (!genes) return undefined;
  const abilities: Record<string, boolean> = {};
  if (isObj(v.abilities)) for (const [k, b] of Object.entries(v.abilities).slice(0, 16)) if (typeof b === 'boolean' && k.length <= 32) abilities[k] = b;
  const pattern = readPattern(v.pattern);
  return { genes, development: readCrabDevelopment(v.development), abilities, ...readColors(v.colors), ...(pattern ? { pattern } : {}) };
}
