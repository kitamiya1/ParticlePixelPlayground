import { ROOM_NAMES } from './ApartmentPlan';
import { FOOD_KIND, FOOD_KINDS } from './AquaEat';
import { LIMB_LABEL, type LimbId } from './AquaLimbs';
import { COMBAT_EVENTS, LIGHT_BANDS, WATER_BANDS, type LifePeriod } from './AquaLifeRecord';
import { HABITAT_LABEL } from './AquaPopulation';

const LIGHT_LABEL = { bright: '明所', dim: '薄暗い場所', dark: '暗所' };
const WATER_LABEL = { ...HABITAT_LABEL, land: '陸上' };
const COMBAT_LABEL = {
  grabbed: '捕まった', escaped: '振りほどいた', injured: '負傷', lost: '部位欠損', autotomy: '自切',
  regenerated: '再生', preyedOn: '捕食された', predation: '捕食した', enemyLost: '相手の部位欠損',
};
const number = (n = 0) => n.toLocaleString('ja-JP', { maximumFractionDigits: 2 });
function dwell<K extends string>(keys: readonly K[], times: Partial<Record<K, number>>, labels: Record<K, string>) {
  const total = keys.reduce((n, key) => n + (times[key] ?? 0), 0);
  return keys.map((key) => {
    const seconds = times[key] ?? 0;
    return { key, label: labels[key], seconds, percent: total > 0 ? 100 * seconds / total : null };
  });
}

export function lifeDwell(p: LifePeriod) {
  return { light: dwell(LIGHT_BANDS, p.light, LIGHT_LABEL), water: dwell(WATER_BANDS, p.water, WATER_LABEL) };
}

export function lifeFood(p: LifePeriod) {
  return FOOD_KINDS.flatMap(kind => {
    const item = p.food[kind];
    return item ? [{ name: FOOD_KIND[kind].name, ...item }] : [];
  });
}

export function lifeCombat(p: LifePeriod) {
  return COMBAT_EVENTS.flatMap(event => {
    const count = p.combat[event];
    if (!count) return [];
    const parts = event in p.parts ? Object.entries(p.parts[event as keyof LifePeriod['parts']] ?? {}) : [];
    const detail = parts.map(([id, n]) => `${LIMB_LABEL[id as LimbId] ?? id} ${n}`).join('、');
    return [`${COMBAT_LABEL[event]} ${count} 回${detail ? `（${detail}）` : ''}`];
  });
}

export const lifeRoomName = (id: string) => ROOM_NAMES[id] ?? id;

export function lifePeriodText(p: LifePeriod, tankName: (id: string) => string, spotName: (id: string) => string): string {
  const food = lifeFood(p).map(item => `  ${item.name}  摂取 ${number(item.amount)} 個分 / 栄養 ${number(item.nutrition)} / 完食 ${item.finished} 回`);
  const combat = lifeCombat(p);
  const names = (ids: string[], label: (id: string) => string) => ids.length ? ids.map(label).join('、') : '—';
  const dwellText = (rows: ReturnType<typeof lifeDwell>['light'] | ReturnType<typeof lifeDwell>['water']) => rows.map(({ label, seconds, percent }) =>
    `${label} ${number(seconds)} 秒（${percent === null ? '—' : percent.toFixed(1) + '%'}）`).join(' / ');
  const habitat = lifeDwell(p);
  return [
    `記録時間  ${number(p.seconds)} 秒`,
    `明暗  ${dwellText(habitat.light)}`,
    `水質・陸上  ${dwellText(habitat.water)}`,
    `移動  歩行 ${number(p.distance.walk)} / 遊泳 ${number(p.distance.swim)} / 登攀 ${number(p.distance.climb)} wu`,
    `砂  掘削 ${number(p.dug)} / 盛土 ${number(p.filled)} wu³`,
    `運搬  ${p.carried} 回 / ${number(p.carryDistance)} wu / 最大 ${number(p.maxCarryKg)} kg`,
    `訪問した部屋  ${names(p.rooms, lifeRoomName)}`,
    `訪問した水槽  ${names(p.tanks, tankName)}`,
    `発見地点  ${names(p.spots, spotName)}`,
    food.length ? '食事' : '食事  —', ...food,
    `戦闘  ${combat.join(' / ') || '—'}`,
  ].join('\n');
}
