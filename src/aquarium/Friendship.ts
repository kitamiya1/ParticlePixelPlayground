// 関係は水槽の家族と個体の間に残す。作業・把持・指示・危険情報は保存しない。
export interface Friendship {
  id: string;
  together: number;
  waves: number;
  carries: number;
  scoops: number;
  finds: number;
  places?: string[];
}

export function readFriends(raw: unknown, crabs: readonly { id: string }[], known?: ReadonlySet<string>): Friendship[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(['mate', ...crabs.map(c => c.id)]);
  const out: Friendship[] = [];
  const count = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? Math.floor(Math.max(0, Math.min(x, 1e9))) : 0;
  for (const row of raw.slice(0, 21)) {
    if (!row || typeof row.id !== 'string' || !ids.delete(row.id)) continue;
    const places = Array.isArray(row.places) ? [...new Set<string>(row.places.slice(0,12)
      .filter((id:unknown)=>typeof id==='string' && id.length<=64 && (!known || known.has(id))))] : [];
    out.push({ id: row.id, together: count(row.together), waves: count(row.waves), ...(places.length?{places}:{}),
      carries: count(row.carries), scoops: count(row.scoops), finds: count(row.finds) });
  }
  return out;
}

export function closeness(b: Friendship) {
  if (b.together >= 300 && b.carries + b.scoops + b.finds + b.waves >= 3) return '息ぴったり';
  return b.together >= 45 || b.carries + b.scoops + b.finds > 0 ? 'なかよし' : '顔なじみ';
}
