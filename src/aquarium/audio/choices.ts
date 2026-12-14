import type { Library } from '../../audio/SoundBank';
import files from './releases.json';

export const library: Library = files;
export const reviewKey = 'ppp-aquarium:audio-review-v1';
export const labels = { sfx: '効果音', ambience: '環境音', music: 'BGM' };
export type Reviews = Record<string, '採用' | '保留' | '再制作'>;
export function reviews(): Reviews {
  try {
    const data = JSON.parse(localStorage.getItem(reviewKey) ?? '{}');
    return data && typeof data === 'object' ? data : {};
  } catch { return {}; }
}
export function selected() {
  const scores = reviews();
  const active: Library = {};
  for (const [id, clips] of Object.entries(library)) {
    const accepted = clips.filter(c => scores[c.file] ? scores[c.file] === '採用' : c.approved);
    if (accepted.length) active[id] = accepted;
  }
  // 試聴時は開閉を一組で聴く。操作時は同じバッファの該当区間だけを鳴らす。
  const pairs = active.shut?.filter(c => c.closeAt && c.closeAt < c.seconds);
  if (pairs?.length) {
    active.shut = active.shut.map(c => c.closeAt ? { ...c, start: c.closeAt } : c);
    active.open ??= pairs.map(c => ({ ...c, end: c.closeAt }));
  }
  return active;
}
