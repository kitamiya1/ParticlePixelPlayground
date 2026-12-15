import { sociable } from './AquaHeritage';
import { CRAB_SKINS } from './AquaSawagani';
import { type CrabDevelopment } from './AquaCrabBody';
import { type MoltChange } from './AquaMoltDevelopment';
import { RARE_PALETTES } from './AquaGenetics';
import { ABILITY_LABEL, growthMultipliers, rearSupportOf, type GrowthSave } from './AquaGrowth';
import { PAL_TUNE, PALETTES, type CrabAppearance, type CrabRec, type DeadRec } from './AquaLineage';
import { LIMB_LABEL, Limbs, type LimbId, type LimbSave } from './AquaLimbs';
import { mixColor, type PanelRow } from './AquaLineageUi';

export type StatusState = 'active' | 'alive' | 'dead';
export const STATUS_LABEL: Record<StatusState, string> = { active: '操作中', alive: '生存', dead: '死亡' };
const MODEL_LABEL: Record<CrabAppearance['model'], string> = { ...CRAB_SKINS, lowPoly: 'ローポリ サワガニ' };
const UNKNOWN = '不明';
export const statusNumber = (n: number, digits = 2) => n.toLocaleString('ja-JP', { maximumFractionDigits: digits });

export interface StatusIndividual {
  id: string;
  name: string;
  state: StatusState;
  generation: number;
  parentIds: readonly string[];
  life: CrabRec['life'];
  look?: PanelRow['look'];
  memories?: string[];
  resting?: boolean;
  profile: [string, string][];
  abilities: [string, string][];
  death?: DeadRec['why'];
  /** 遺伝（両親・特殊能力・素質・生まれつきの形・模様・突然変異。AquaGenetics.heredityRows） */
  heredity?: [string, string][];
  forecast?: { reasons: string[]; changes: MoltChange; ready: string };
}

export function statusMultipliers(growth: GrowthSave, limbs: LimbSave, size: number, supportRows = 4) {
  const parts = new Limbs();
  parts.supportRows = supportRows;
  parts.restoreSave(limbs, limbs.regenFrom);
  const { speed, step, ...attributes } = growthMultipliers(growth, size, undefined, growth.abilities, rearSupportOf(limbs.lost));
  const { mul } = parts;
  for (const side of ['L', 'R'] as const) if (!parts.has(`claw${side}`)) {
    attributes[`arm${side}`] = attributes[`grip${side}`] = attributes[`clawSpeed${side}`] = 0;
  }
  return {
    ...attributes, speed: speed * mul.speed, step: step * mul.step,
    climb: attributes.climb * mul.climb, pull: mul.pull, canClimb: Number(mul.canClimb),
  };
}

export function statusIndividual(rec: CrabRec | DeadRec, state: StatusState, body: {
  size: number;
  lost: readonly string[];
  attributes?: Record<string, number>;
  abilities: Record<string, boolean>;
  appearance?: CrabAppearance;
  juvenile?: boolean;
  development?: CrabDevelopment;
}, tint: { c: number; k: number }): StatusIndividual {
  const { size, lost, appearance, attributes, abilities, juvenile } = body;
  const { life, colors } = rec;
  const colorName = colors ? [...PALETTES, ...RARE_PALETTES].find(p => p.c.every((c, i) => c === colors[i]))?.name ?? '両親の色が混ざった個体固有の色'
    : abilities.sandBridge ? '砂色' : abilities.sandBridge === false || state !== 'dead' ? '赤褐色' : UNKNOWN;
  const pal = colors?.map(c => mixColor(c, PAL_TUNE.k)) as [number, number, number] | undefined;
  const shell = attributes?.soft === undefined ? '甲羅の状態は不明' : attributes.soft > 0 ? '柔らかい甲羅' : '硬い甲羅';
  const ratio = (key: string) => attributes?.[key] === undefined ? UNKNOWN : statusNumber(attributes[key]) + ' 倍';
  const moltCount = life.legacy ? (life.molts ? `${life.molts} 回以上` : UNKNOWN) : `${life.molts} 回`;
  return {
    resting: rec.resting, id: rec.id, name: rec.name, state, generation: rec.gen, parentIds: rec.genes?.parents.length ? rec.genes.parents : life.parentIds, life,
    ...('why' in rec ? { death: rec.why } : {}),
    ...(colorName === UNKNOWN ? {} : { look: { color: mixColor(tint.c, tint.k), size, lost, pal, dimensions: body.development?.dimensions, pattern: rec.pattern, paddle: abilities.swimLegs } }),
    profile: [
      ['モデル', appearance ? MODEL_LABEL[appearance.model] : UNKNOWN],
      ['体色', colorName],
      ['甲幅', appearance ? statusNumber(appearance.carapaceMm, 1) + ' mm' : UNKNOWN],
      ['性格', sociable(rec.id) ? '人なつこい・遠くまで散歩する' : '慎重・近くで休むのが好き'],
      ['探索のヒント', [
        abilities.swimLegs && '水中でジャンプ長押し＋移動で深さを保つ。ダッシュで浮上',
        abilities.climbHooks && '鉤爪で岩壁を登り、小さな段を越える',
        abilities.landJump && '陸から高い足場へ跳ぶ',
        abilities.sandBridge && '固めた砂で橋を架ける',
        size<1 ? '狭い管やすき間を探そう' : size>1.08 ? '両腕で重い物を運べる体格' : '脱皮直後は狭い管に入りやすい',
      ].filter(Boolean).join('。')],
      ['世代', `第 ${rec.gen} 世代`],
      ['脱皮回数', moltCount],
      ['身体的特徴', juvenile === undefined ? shell : `${juvenile ? '幼体' : '成体'}・${shell}`],
      ['部位欠損', lost.length ? lost.map(id => LIMB_LABEL[id as LimbId] ?? id).join('、') : 'なし'],
    ],
    abilities: [
      ...Object.entries(ABILITY_LABEL).map(([key, label]): [string, string] =>
        [key === 'landJump' ? '地上の強化ジャンプ' : label, abilities[key] === undefined ? UNKNOWN : abilities[key] ? 'あり' : 'なし']),
      ['移動速度の補正', ratio('speed')],
      ['握力の成長補正', ratio('grip')],
      ['右／左の腕力', [lost.includes('clawR') ? '欠損' : ratio('armR'), lost.includes('clawL') ? '欠損' : ratio('armL')].join(' ／ ')],
      ['右／左の把持補正', [lost.includes('clawR') ? '欠損' : ratio('gripR'), lost.includes('clawL') ? '欠損' : ratio('gripL')].join(' ／ ')],
      ['咀嚼速度／一口量の補正', [ratio('chewRate'), ratio('biteSize')].join(' ／ ')],
      ['砂仕事の範囲補正', ratio('dig')],
      ['脚力／登攀力／遊泳力', [ratio('legStrength'), ratio('climb'), ratio('swim')].join(' ／ ')],
      ['甲羅の硬さ／質量の部位補正', [ratio('shellHardness'), ratio('bulk')].join(' ／ ')],
      ['段差越えの補正', ratio('step')],
      ['壁・天井に張り付く', attributes?.canClimb === undefined ? UNKNOWN : attributes.canClimb ? '可能' : '不可'],
      ['砂の所持上限', attributes?.sandCap === undefined ? UNKNOWN : statusNumber(attributes.sandCap) + ' wu³'],
    ],
  };
}
