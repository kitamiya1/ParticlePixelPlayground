import type { Clip, Library } from '../../audio/SoundBank';
import files from './releases.json';

export const library: Library = files;
export const musicOptions: Record<string, string> = {
  exploreWater: 'C', exploreRoom: 'B', evening: 'A', unknown: 'F', memory: 'E', theme: 'D',
};
export const pilotIds = ['shut', 'walk-sand', 'tank', 'daily'];
export function takeLabel(id: string, c: Clip, index: number) {
  if (c.edition === 4) return '水音 ' + (1 + library[id].slice(0, index).filter(x => x.edition === 4).length);
  if (c.edition === 3) return '追加 ' + (1 + library[id].slice(0, index).filter(x => x.edition === 3).length);
  if (c.edition !== 2) return '前回 ' + (index + 1);
  const i = library[id].slice(0, index).filter(x => x.edition === 2).length;
  return '第2回 ' + (id === 'daily' ? 'ABCDEF'[i] : i + 1);
}
export const reviewKey = 'ppp-aquarium:audio-review-v1';
export const labels = { sfx: '効果音', ambience: '環境音', music: 'BGM' };
export type Reviews = Record<string, '採用' | '保留' | '再制作'>;
export function reviews(): Reviews {
  try {
    const data = JSON.parse(localStorage.getItem(reviewKey) ?? '{}');
    return data && typeof data === 'object' ? data : {};
  } catch { return {}; }
}
export function selected(scores = reviews()) {
  const active: Library = {};
  const defaults: Library = {};
  const provisional: Library = {};
  for (const [id, clips] of Object.entries(library)) for (const c of clips) {
    const key = c.role ?? id;
    if (scores[c.file] === '採用') (active[key] ??= []).push(c);
    else if (c.approved && !scores[c.file]) (defaults[key] ??= []).push(c);
    else if (c.provisional && !scores[c.file]) (provisional[key] ??= []).push(c);
  }
  for (const [key, pool] of Object.entries(defaults)) active[key] ??= pool;
  // 承認済みの鋏の開閉・左右と歩行から派生する走行も優先する。
  playable(active);
  for (const [key, pool] of Object.entries(provisional)) active[key] ??= pool;
  return active;
}

export function playable(active: Library) {
  if (active['walk-sand']) active['run-sand'] ??= active['walk-sand'];
  if (active['walk-rock']) active['run-rock'] ??= active['walk-rock'];
  // 試聴時は開閉を一組で聴く。操作時は同じバッファの該当区間だけを鳴らす。
  const pairs = active.shut?.filter(c => c.closeAt && c.closeAt < c.seconds);
  if (pairs?.length) {
    active.shut = active.shut.map(c => c.closeAt ? { ...c, start: c.closeAt } : c);
    active.open ??= pairs.map(c => ({ ...c, end: c.closeAt }));
    active.shutSmall ??= active.shut;
  }
  return active;
}
