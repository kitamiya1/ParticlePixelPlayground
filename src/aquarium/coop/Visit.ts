import type { SaveData, SaveStore, WorldSlot } from '../AquaSave';
import { readCrabDevelopment } from '../AquaCrabBody';
import { readPattern } from '../AquaGenetics';
import { FOOD_KINDS } from '../AquaEat';
import { eachPeriod, recordFood } from '../AquaLifeRecord';
import { LIMB_IDS } from '../AquaLimbs';
import { speciesOf } from '../HabitatPlan';

export type Source = WorldSlot | 'coop' | 'habitats';
export const sourceName = (slot: Source) => slot === 'coop' ? '以前の協力用' : slot === 'habitats' ? '水槽めぐり' : '水槽 ' + slot;
const token = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const within = (v: number, max: number) => Number.isFinite(v) && v >= 0 && v <= max;
const stage = (n: number, max: number) => Number.isInteger(n) && within(n,max);
const validId = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,16}$/.test(v);

// Only this allowlist goes over the connected peer channel. No save, location, bag or family tree.
export function passport(v: any) {
  if (!v || !token(v.world) || !token(v.owner) || !validId(v.individual) ||
      typeof v.name !== 'string' || v.name.length > 24 ||
      !stage(v.molts,10) || !stage(v.juv,3) || !within(v.soft,1) || !within(v.total,1e9) ||
      (v.species !== undefined && !speciesOf(v.species)) ||
      (v.size !== undefined && (!within(v.size,8) || v.size < .1))) throw Error('個体の情報を確認できません。');
  const a = v.abilities;
  const colors: number[] | undefined = Array.isArray(v.colors) && v.colors.length === 3 &&
    v.colors.every((n:number)=>stage(n,0xffffff)) ? v.colors.slice() : undefined;
  return { world:String(v.world), owner:String(v.owner), individual:String(v.individual),
    lost:LIMB_IDS.filter(id=>Array.isArray(v.lost) && v.lost.includes(id)),
    name:String(v.name).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim() || '旅のカニ',
    species:speciesOf(v.species), molts:Number(v.molts), juv:Number(v.juv), soft:Number(v.soft), total:Number(v.total),
    size:v.size as number | undefined, development:readCrabDevelopment(v.development), colors, pattern:readPattern(v.pattern),
    abilities:{ landJump:a?.landJump===true, sandBridge:a?.sandBridge===true, swimLegs:a?.swimLegs===true, climbHooks:a?.climbHooks===true } };
}
export type Passport = ReturnType<typeof passport>;
export type Traveler = { slot:Source; base:string; crab:Passport };
export function candidates(d: SaveData | undefined, slot: Source): Traveler[] {
  const h = d?.lineage?.heritage;
  if (!d || !h || !d.saveId || !Array.isArray(d.lineage.crabs)) return [];
  return d.lineage.crabs.slice(0,20).flatMap(c=>{
    try {
      const b = c.id===d.lineage.active ? d.player : c.body;
      if (!b) return [];
      const g = b.growth;
      const crab = passport({ world:h.world, owner:h.owner, individual:c.id, name:c.name, species:c.species,
        lost:b.limbs.lost, colors:c.colors, pattern:c.pattern, molts:g.molts, juv:g.juv??0, soft:g.soft, total:b.nutrition.total,
        abilities:g.abilities, size:g.adultSize, development:g.development });
      return [{ slot, base:d.saveId, crab }];
    } catch { return []; }
  });
}

// Shared home tabs retain SaveStore's normal conflict handling. A trip needs exclusive use, even across restored slots.
export function reserve(world: string, home: boolean) {
  return new Promise<()=>void>((resolve,reject)=>{
    if (!navigator.locks) {
      if (home) resolve(()=>{});
      else reject(Error('この環境では貸し出しのカニで参加してください。'));
      return;
    }
    void navigator.locks.request('crab-world:'+world,{ mode:home?'shared':'exclusive', ifAvailable:true }, lock=>{
      if (!lock) { reject(Error('この世界は別のタブで使用中です。先に退出してください。')); return; }
      return new Promise<void>(release=>resolve(release));
    }).catch(reject);
  });
}

export const progress = () => ({ seconds:0, walk:0, swim:0, climb:0, carried:0, food:FOOD_KINDS.map(()=>0) });
type Progress = ReturnType<typeof progress>;
const fields = ['seconds','walk','swim','climb','carried'] as const;
const valid = (p:Progress) => p && fields.every(k=>within(p[k],1e7)) && Array.isArray(p.food) &&
  p.food.length===FOOD_KINDS.length && p.food.every(n=>within(n,1e6));
const key = (world:string) => 'crab-return:1:'+world;
type Receipt = { base:string; owner:string; individual:string; earned:Progress };
const read = (world:string):Receipt|undefined => {
  const raw = localStorage.getItem(key(world));
  if (raw) return JSON.parse(raw);
};
const matches = (r:Receipt, t:Traveler) => r.base===t.base && r.owner===t.crab.owner && r.individual===t.crab.individual;

export class Trip {
  private previous = progress();
  private latest = progress();
  private start = performance.now();
  constructor(readonly t:Traveler, readonly release:()=>void) {
    const r = read(t.crab.world);
    if (r && r.base===t.base) {
      if (!matches(r,t) || !valid(r.earned)) throw Error('先に自分の世界を開いて、前の旅の記録を受け取ってください。');
      this.previous = r.earned;
    }
  }
  // Cumulative counters tolerate repeated and missed packets. Bound untrusted gains by elapsed real time.
  checkpoint(p:Progress) {
    const elapsed = (performance.now()-this.start)/1000;
    if (!valid(p) || p.seconds > 5+elapsed*2 || p.walk+p.swim+p.climb > 30*p.seconds+1 ||
        p.food.reduce((a,b)=>a+b,0) > 30+20*p.seconds || p.carried>p.walk+p.swim+p.climb+.01 ||
        fields.some(k=>p[k]<this.latest[k]) || p.food.some((n,i)=>n<this.latest.food[i])) return;
    const earned = progress();
    for (const k of fields) earned[k] = this.previous[k]+p[k];
    earned.food = p.food.map((n,i)=>this.previous.food[i]+n);
    if (!valid(earned)) return;
    const { base, crab:{owner,individual,world} } = this.t;
    localStorage.setItem(key(world),JSON.stringify({ base,owner,individual,earned } satisfies Receipt));
    this.latest = p;
  }
}

// Apply exactly once to the existing active or resting body, through the normal compare-and-swap write.
// After a crash between commit and cleanup the new saveId no longer matches the receipt.
export async function comeHome(store:SaveStore,d:SaveData) {
  const h = d.lineage.heritage;
  if (!h) return;
  let r:Receipt|undefined;
  try { r = read(h.world); } catch { return; }
  if (!r || r.base!==d.saveId || r.owner!==h.owner || !valid(r.earned)) return;
  const rec = d.lineage.crabs.find(c=>c.id===r.individual);
  const b = rec?.id===d.lineage.active ? d.player : rec?.body;
  if (!rec || !b) return;
  const p = r.earned, n = b.nutrition;
  FOOD_KINDS.forEach((kind,i)=>{
    const gain = Math.min(p.food[i],1e9-n.total,1e9-(n.byKind[kind]??0));
    if (gain<=0) return;
    n.total+=gain;
    n.byKind[kind]=(n.byKind[kind]??0)+gain;
    recordFood(rec.life,kind,0,gain);
  });
  eachPeriod(rec.life,period=>{
    period.seconds+=p.seconds;
    period.carryDistance+=p.carried;
    for (const k of ['walk','swim','climb'] as const) period.distance[k]=(period.distance[k]??0)+p[k];
  });
  d.savedAt = Date.now();
  if (await store.save(store.stamp(d))!=='ok') throw Error('帰還の記録を保存できません。保存先を確認してから読み直してください。');
  try { localStorage.removeItem(key(h.world)); } catch { /* Consumed by the generation change. */ }
  return rec.name+' が帰りました。旅の経験と栄養を受け取りました。';
}
