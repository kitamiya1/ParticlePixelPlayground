import { CRAB_ABILITIES, CRAB_DIMENSIONS } from './AquaCrabBody';
import { growthSize, type GrowthSave } from './AquaGrowth';
import { newLifeRecord, recordFood, type CrabLifeRecord } from './AquaLifeRecord';
import { FOOD_EFFECT, planMolt } from './AquaMoltDevelopment';
import { FOOD_KIND, FOOD_KINDS, type FoodKind } from './AquaEat';
import { statusNumber } from './AquaCrabStatus';

const scenarios: { label: string; food: readonly [FoodKind, number][]; work: Partial<CrabLifeRecord['sinceMolt']> }[] = [
  { label: '穴掘り型', food: [['worm', 22], ['shrimp', 18]], work: { dug: 1.8, claw: { L: { sand: 2 } }, narrow: 20 } },
  { label: '運搬型', food: [['worm', 22], ['shrimp', 18]], work: { claw: { R: { carry: 9, lift: 2, load: 30, reach: 4 } } } },
  { label: '移動型', food: [['fish', 28], ['algae', 12]], work: { distance: { walk: 40, swim: 30, climb: 12 }, ascent: 4, underwaterFish: 28 } },
  { label: '摂食型', food: [['plant', 24], ['planaria', 16]], work: { chewWork: 29 } },
  { label: '小柄型', food: [['plant', 24], ['planaria', 16]], work: { narrow: 100, chewWork: 29, distance: { walk: 16 } } },
];

export function comparisonLife(index: number) {
  const { food, work } = scenarios[index];
  const life = newLifeRecord();
  for (const [kind, nutrition] of food) recordFood(life, kind, 0, nutrition);
  Object.assign(life.sinceMolt, work);
  return life;
}

export function mountMoltComparison(parent: HTMLElement, current: () => { id: string; body: GrowthSave; life: CrabLifeRecord }) {
  const group = document.createElement('details');
  group.className = 'db-group';
  const title = document.createElement('summary');
  title.textContent = '生活履歴で成長結果を比較';
  const note = document.createElement('p');
  note.className = 'db-note';
  note.textContent = '同じ個体で、生活履歴と食事を入れ替えて計算します。体格・各能力は脱皮前からの差です。';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '今の設定で比較';
  const result = document.createElement('pre');
  result.className = 'db-growth';
  result.style.whiteSpace = 'pre-wrap';
  result.setAttribute('aria-live', 'polite');
  group.append(title, note, button, result);
  const foods = document.createElement('details');
  const foodTitle = document.createElement('summary');
  foodTitle.textContent = '食材ごとの固有効果';
  const list = document.createElement('dl');
  for (const kind of FOOD_KINDS) {
    const name = document.createElement('dt'), desc = document.createElement('dd');
    name.textContent = FOOD_KIND[kind].name;
    desc.textContent = FOOD_EFFECT[kind];
    list.append(name, desc);
  }
  foods.append(foodTitle, list);
  group.append(foods);
  const render = () => {
    const { id, body, life } = current();
    const currentSize = growthSize(body);
    result.textContent = [['今の生活履歴', life] as const, ...scenarios.map((s, i) => [s.label, comparisonLife(i)] as const)]
      .map(([label, record]) => {
        const plan = planMolt(id, body, record);
        const size = growthSize({ ...body, juv: Math.max(0, (body.juv ?? 0) - 1), adultSize: plan.adultSize, development: plan.development });
        const changes = [
          ...Object.entries(plan.development.acquired).map(([key, value]) => {
            const k = key as keyof typeof CRAB_ABILITIES;
            return { label: CRAB_ABILITIES[k].label, diff: value - (body.development?.acquired[k] ?? 1) };
          }),
          ...Object.entries(plan.development.dimensions).map(([key, value]) => {
            const k = key as keyof typeof CRAB_DIMENSIONS;
            return { label: CRAB_DIMENSIONS[k].label, diff: value - (body.development?.dimensions[k] ?? 1) };
          }),
        ].filter(c => c.diff >= .001).sort((a, b) => b.diff - a.diff).slice(0, 4);
        const parts = changes.map(c => `${c.label} +${statusNumber(c.diff, 3)}`);
        return `${label}　体格 ${statusNumber(size, 3)} 倍（+${statusNumber(Math.max(0, size - currentSize), 3)}）${parts.length ? '　' + parts.join('、') : ''}`
          + (plan.reasons.length ? '\n  ' + plan.reasons.join('、') : '');
      }).join('\n\n');
  };
  group.addEventListener('toggle', () => { if (group.open) render(); });
  button.addEventListener('click', render);
  parent.append(group);
}
