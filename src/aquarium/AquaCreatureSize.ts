import type { DevParams } from '../dev/DevParams';

export const CREATURE_SIZE = { fish: 1.2, shrimp: 1.2, gokai: 1.2, sunamogri: 1.2, caddis: 1.2, mayfly: 1.2, snail: 1.2, planaria: 1.2 };

export function registerCreatureSizes(P: DevParams, apply: (species: keyof typeof CREATURE_SIZE) => void) {
  const labels = { fish: '小魚', shrimp: 'エビ', gokai: 'ゴカイ', sunamogri: 'スナモグリ', caddis: 'トビケラの幼虫', mayfly: 'カゲロウの幼虫', snail: 'カワニナ', planaria: 'プラナリア' };
  for (const species of Object.keys(labels) as (keyof typeof labels)[]) {
    P.bind(CREATURE_SIZE, 'creatureSize', { [species]: { label: labels[species], cat: '生き物の大きさ', min: 0.5, max: 2, step: 0.05, unit: '倍', apply: () => apply(species) } });
  }
}
