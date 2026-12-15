// 個体の素質・獲得した能力・身体寸法。値は標準個体に対する倍率。
type Parameter = { label: string; min: number; max: number };

// 左右とも前から後ろへ。足場探索と同じ順で、骨番号は保存しない。
export const LEG_BUILD = ["legL0","legL1","legL2","legL3","legR0","legR1","legR2","legR3"] as const;
export type LegBuild = typeof LEG_BUILD[number];
export const CRAB_DIMENSIONS = {
  legL0: { label: '左第1歩脚の太さ補正', min: 1, max: 1.14 },
  legL1: { label: '左第2歩脚の太さ補正', min: 1, max: 1.14 },
  legL2: { label: '左第3歩脚の太さ補正', min: 1, max: 1.14 },
  legL3: { label: '左第4歩脚の太さ補正', min: 1, max: 1.14 },
  legR0: { label: '右第1歩脚の太さ補正', min: 1, max: 1.14 },
  legR1: { label: '右第2歩脚の太さ補正', min: 1, max: 1.14 },
  legR2: { label: '右第3歩脚の太さ補正', min: 1, max: 1.14 },
  legR3: { label: '右第4歩脚の太さ補正', min: 1, max: 1.14 },
  size: { label: '全身の大きさ', min: 0.55, max: 1.35 },
  shellThickness: { label: '甲羅の厚さ', min: 1, max: 1.24 },
  legLength: { label: '歩脚の長さ', min: 1, max: 1.24 },
  legThickness: { label: '歩脚の太さ', min: 1, max: 1.28 },
  armLengthL: { label: '左腕の長さ', min: 0.75, max: 1.35 },
  armLengthR: { label: '右腕の長さ', min: 0.75, max: 1.35 },
  armThicknessL: { label: '左腕の太さ', min: 0.8, max: 1.45 },
  armThicknessR: { label: '右腕の太さ', min: 0.8, max: 1.45 },
  clawSizeL: { label: '左ハサミの大きさ', min: 0.75, max: 1.35 },
  clawSizeR: { label: '右ハサミの大きさ', min: 0.75, max: 1.35 },
} satisfies Record<string, Parameter>;

export const CRAB_ABILITIES = {
  armStrengthL: { label: '左腕力', min: 1, max: 2 },
  armStrengthR: { label: '右腕力', min: 1, max: 2 },
  gripL: { label: '左把持力', min: 1, max: 2 },
  gripR: { label: '右把持力', min: 1, max: 2 },
  clawHardnessL: { label: '左ハサミの硬さ', min: 1, max: 1.8 },
  clawHardnessR: { label: '右ハサミの硬さ', min: 1, max: 1.8 },
  clawSpeedL: { label: '左ハサミの開閉速度', min: 1, max: 1.8 },
  clawSpeedR: { label: '右ハサミの開閉速度', min: 1, max: 1.8 },
  legStrength: { label: '脚力', min: 1, max: 1.6 },
  climb: { label: '登攀力', min: 1, max: 1.6 },
  swim: { label: '遊泳力', min: 1, max: 1.6 },
  dig: { label: '掘削力', min: 1, max: 1.6 },
  shellHardness: { label: '甲羅の硬さ', min: 1, max: 1.8 },
  chewRate: { label: '咀嚼速度', min: 1, max: 1.8 },
  biteSize: { label: '一口量', min: 1, max: 1.8 },
  bright: { label: '明所への順応', min: 1, max: 1.3 },
  dim: { label: '薄暗さへの順応', min: 1, max: 1.3 },
  dark: { label: '暗所への順応', min: 1, max: 1.3 },
  fresh: { label: '淡水への順応', min: 1, max: 1.3 },
  brackish: { label: '汽水への順応', min: 1, max: 1.3 },
  marine: { label: '海水への順応', min: 1, max: 1.3 },
  land: { label: '陸上への順応', min: 1, max: 1.3 },
} satisfies Record<string, Parameter>;

type Dimension = keyof typeof CRAB_DIMENSIONS;
type Ability = keyof typeof CRAB_ABILITIES;
export type ClawSide = 'L' | 'R';
export type CrabDimensions = Partial<Record<Dimension, number>>;

/** 未記録の項目は 1。素質は将来の成長率・限界の入力で、現在の力には掛けない。 */
export interface CrabDevelopment {
  aptitude: Partial<Record<Dimension | Ability, number>>;
  acquired: Partial<Record<Ability, number>>;
  dimensions: CrabDimensions;
}

const APTITUDE = Object.fromEntries(Object.entries({ ...CRAB_DIMENSIONS, ...CRAB_ABILITIES })
  .map(([key, spec]) => [key, { label: spec.label, min: 0.75, max: 1.25 }])) as Record<Dimension | Ability, Parameter>;
export const CRAB_DEVELOPMENT = { dimensions: CRAB_DIMENSIONS, acquired: CRAB_ABILITIES, aptitude: APTITUDE } as const;
export type DevelopmentLayer = keyof typeof CRAB_DEVELOPMENT;

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readValues<K extends string>(value: unknown, specs: Record<K, Parameter>): Partial<Record<K, number>> {
  const source = object(value);
  const result: Partial<Record<K, number>> = {};
  for (const key of Object.keys(specs) as K[]) {
    const n = source[key];
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const { min, max } = specs[key];
    const bounded = Math.max(min, Math.min(max, n));
    if (bounded !== 1) result[key] = bounded;
  }
  return result;
}

export function readCrabDevelopment(value?: unknown): CrabDevelopment {
  const d = object(value);
  return {
    dimensions: readValues(d.dimensions, CRAB_DIMENSIONS),
    acquired: readValues(d.acquired, CRAB_ABILITIES),
    aptitude: readValues(d.aptitude, APTITUDE),
  };
}

export function legWidth(d: CrabDimensions | undefined, i: number) {
  return Math.min(CRAB_DIMENSIONS.legThickness.max,(d?.legThickness ?? 1)*(d?.[LEG_BUILD[i]] ?? 1));
}
export function legSupport(d: CrabDimensions | undefined, start=0, end=8) {
  let total=0;
  for (let i=start;i<end;i++) total+=legWidth(d,i);
  return total/(end-start);
}

/** 全身の倍率による質量変化は既存の物理式に任せ、腕・鋏の体積差だけを加える。 */
export function limbBulk(d?: CrabDimensions): number {
  const arm = (side: ClawSide) => (d?.[`armLength${side}`] ?? 1) * (d?.[`armThickness${side}`] ?? 1) ** 2;
  const claw = (side: ClawSide) => (d?.[`clawSize${side}`] ?? 1) ** 3;
  return 1 + 0.04 * (arm('L') + arm('R') - 2) + 0.05 * (claw('L') - 1) + 0.07 * (claw('R') - 1)
    + 0.35 * ((d?.shellThickness ?? 1) - 1)
    + 0.15 * ((d?.legLength ?? 1) * legSupport(d) ** 2 - 1);
}
