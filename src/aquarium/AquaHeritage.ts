import type { CrabSpecies } from './CrabAbility';
import type { CrabDimensions, CrabDevelopment } from './AquaCrabBody';
import type { GeneSource, CrabPattern } from './AquaGenetics';
import type { AbilityKey } from './AquaGrowth';

// 主水槽の出会いは海の系統の形質をもつサワガニ体型。別槽では各種の原型で暮らす。
export const STOCK = {
  sawagani: 'サワガニ', swimmer: 'ガザミ', shore: 'イソガニ',
  fiddler:'シオマネキ', soldier:'ミナミコメツキガニ', box:'トラフカラッパ', sponge:'カイカムリ',
  mosaic:'スベスベマンジュウガニ', giant:'タスマニアキングクラブ',
} satisfies Partial<Record<CrabSpecies, string>>;
export type Stock = keyof typeof STOCK;
export const isStock = (s: unknown): s is Stock => typeof s === 'string' && Object.hasOwn(STOCK, s);

export function offspringBody(a: CrabSpecies, b: CrabSpecies): Stock | undefined {
  if (a===b) return a;
  const coastal = (s:Stock)=>s==='swimmer' || s==='shore';
  if (a === 'sawagani' && coastal(b) || b === 'sawagani' && coastal(a)) return 'sawagani';
  return undefined;
}

export interface Encounter extends GeneSource {
  species: Stock;
  places: string[];
  signature: AbilityKey;
  hint: string;
  colors: [number, number, number];
  pattern: CrabPattern;
}
function visitor(id: string, name: string, species: Stock, places: string[], signature: AbilityKey, hint: string,
  colors: Encounter['colors'], kind: CrabPattern['kind'], innate: CrabDimensions, aptitude: CrabDevelopment['aptitude']): Encounter {
  return { id, name, species, places, signature, hint, colors, gen: 1, molts: 3, abilities: { [signature]: true },
    pattern: { kind, scale: 25, strength: .42, seed: kind * 13 },
    development: { aptitude, acquired: {}, dimensions: innate },
    genes: { parents: [], egg: '', innate, traits: [{ key: signature, from: [] }], mutations: [] } };
}
export const ENCOUNTERS: readonly Encounter[] = [
  visitor('w2','コハク','sawagani',['cave','log','caveRoom'],'sandBridge','小柄で、左の鋏で砂を固める。',
    [0xa65524,0xe48131,0xa35433],1,{ size:.91, clawSizeL:1.09, armThicknessL:1.06 },{ dig:1.24, gripL:1.18, size:.79, dark:1.16 }),
  visitor('w3','アオバ','sawagani',['plateau','mosshill','hut'],'landJump','長い歩脚で陸の段差を跳び越す。',
    [0x577759,0xc8844b,0x878953],3,{ legLength:1.1, legThickness:1.06, armLengthR:1.08 },{ legStrength:1.23, land:1.2, swim:.82 }),
  visitor('w4','ミナモ','swimmer',['forest','forestRoom','fall'],'swimLegs','平たい後脚で遠くまで泳ぐ。',
    [0x337997,0x43b5cf,0x779dc0],1,{ size:.93, legLength:1.08 },{ swim:1.25, marine:1.2, climb:.79 }),
  visitor('w5','シオ','shore',['pillar','pillarTop','ledges','shore'],'climbHooks','岩をつかむ脚と太い右腕を持つ。',
    [0x784e68,0xdc7163,0x9e736e],2,{ shellThickness:1.05, armThicknessR:1.09, clawSizeR:1.08 },{ climb:1.24, armStrengthR:1.19, swim:.84 }),
];
export const encounter = (id: string) => ENCOUNTERS.find(e => e.id === id);
export const sociable = (id: string) => id === 'mate' || id.charCodeAt(id.length-1)%2 === 0;

interface Meeting { visitor: string; by: string; spot: string }
export interface Trail {
  by: string; spot: string; kind: 'dug' | 'filled' | 'built' | 'planted'; x: number; y: number; z: number;
  volume: number; followed: string[];
}
export interface Heritage {
  world: string;
  owner: string;
  meetings: Meeting[];
  trails: Trail[];
}
function token() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), x => x.toString(16).padStart(8,'0')).join('');
}
export function newHeritage(): Heritage {
  return { world: token(), owner: token(), meetings: [], trails: [] };
}
export function meet(book: Heritage, by: string, spot: string, assigned?:Encounter) {
  const guest = assigned ?? ENCOUNTERS.find(v => v.places.includes(spot));
  if (!guest || book.meetings.some(m => m.visitor === guest.id)) return;
  book.meetings.push({ visitor: guest.id, by, spot });
  return guest;
}
export function markTrail(book: Heritage, by: string, spot: string, kind: Trail['kind'], at: Pick<Trail,'x'|'y'|'z'>, volume: number) {
  if (!(volume > 0)) return;
  const {x,y,z} = at;
  const trail = book.trails.find(t => t.by === by && t.kind === kind && Math.hypot(t.x-x,t.y-y,t.z-z)<1.6);
  if (trail) { trail.volume += volume; return; }
  book.trails.push({ by, spot, kind, x,y,z, volume, followed: [] });
  if (book.trails.length > 64) book.trails.shift();
}
export const workLabel = (t: Trail) => ({dug:'掘り道',filled:'盛り砂',built:'工作',planted:'植え込み'})[t.kind];
export function retrace(book: Heritage, id: string, ancestors: Set<string>, at: Pick<Trail,'x'|'y'|'z'>) {
  const t = book.trails.find(t => ancestors.has(t.by) && t.volume >= .015 && !t.followed.includes(id)
    && Math.hypot(t.x-at.x,t.y-at.y,t.z-at.z) < 1.15);
  if (!t) return;
  if (t.followed.length >= 20) t.followed.shift();
  t.followed.push(id);
  return t;
}

export function readHeritage(value: unknown, ids: Set<string>): Heritage {
  const h = value as Partial<Heritage> | undefined;
  const identity = (v:unknown) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v) ? v : token();
  const book:Heritage = { world:identity(h?.world), owner:identity(h?.owner), meetings:[], trails:[] };
  if (Array.isArray(h?.meetings)) for (const m of h.meetings.slice(0,16)) {
    const v=m && encounter(m.visitor);
    if(v && ids.has(m.by) && typeof m.spot==='string' && (v.places.includes(m.spot) || /^tank:[\w~-]{1,80}$/.test(m.spot))) meet(book,m.by,m.spot,v);
  }
  if (Array.isArray(h?.trails)) for (const t of h.trails.slice(-64)) {
    if (!t || !ids.has(t.by) || typeof t.spot !== 'string' || !['dug','filled','built','planted'].includes(t.kind)
      || ![t.x,t.y,t.z,t.volume].every(v => Number.isFinite(v) && Math.abs(v) < 1e6) || t.volume <= 0) continue;
    book.trails.push({ by:t.by, spot:t.spot.slice(0,64), kind:t.kind, x:t.x,y:t.y,z:t.z,volume:t.volume,
      followed:Array.isArray(t.followed) ? [...new Set(t.followed.slice(-20).filter((id:string) => ids.has(id)))] : [] });
  }
  return book;
}
