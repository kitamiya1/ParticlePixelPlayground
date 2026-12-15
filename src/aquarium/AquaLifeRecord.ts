import type { FoodKind } from './AquaEat';
import type { CrabController } from './CrabController';
import type { GrabSystem, Prop } from './AquaGrab';
import type { ClawSide, LegBuild } from './AquaCrabBody';
import type { Materials, MoltChange } from './AquaMoltDevelopment';
import type { Habitat } from './AquaPopulation';

export const LIGHT_BANDS = ['bright', 'dim', 'dark'] as const;
export const WATER_BANDS = ['fresh', 'brackish', 'marine', 'land'] as const;
export const TRAVEL_MODES = ['walk', 'swim', 'climb'] as const;
export const COMBAT_EVENTS = ['grabbed', 'escaped', 'injured', 'lost', 'autotomy', 'regenerated', 'preyedOn', 'predation', 'enemyLost'] as const;
export type LightBand = typeof LIGHT_BANDS[number];
export type WaterBand = Habitat | 'land';
export type TravelMode = typeof TRAVEL_MODES[number];
export type CombatEvent = typeof COMBAT_EVENTS[number];

type Totals<K extends string> = Partial<Record<K, number>>;
export const CLAW_WORK = ['carry', 'lift', 'load', 'reach', 'precision', 'sand', 'chew'] as const;
export type ClawWork = Partial<Record<typeof CLAW_WORK[number], number>> & { food?: Totals<FoodKind> };
type LocalBand = LightBand | WaterBand;
export interface LifePeriod {
  support?: Totals<LegBuild>;
  claw?: Partial<Record<ClawSide, ClawWork>>;
  dietMax?: Totals<FoodKind>;
  localWork?: Totals<LocalBand>;
  localFood?: Totals<LocalBand>;
  chewWork?: number;
  underwaterFish?: number;
  narrow?: number;
  ascent?: number;
  againstCurrent?: number;
  resistance?: number;
  seconds: number;
  food: Partial<Record<FoodKind, { amount: number; nutrition: number; finished: number }>>;
  light: Totals<LightBand>;
  water: Totals<WaterBand>;
  distance: Totals<TravelMode>;
  dug: number;
  filled: number;
  carried: number;
  carryDistance: number;
  maxCarryKg: number;
  rooms: string[];
  tanks: string[];
  spots: string[];
  combat: Totals<CombatEvent>;
  parts: Partial<Record<'injured' | 'lost' | 'autotomy' | 'regenerated' | 'enemyLost', Totals<string>>>;
}

export interface CrabLifeRecord {
  parentIds: string[];
  /** 生涯の脱皮回数。旧セーブでは保存されていた成体の回数が下限。 */
  molts: number;
  lifetime: LifePeriod;
  sinceMolt: LifePeriod;
  /** 旧版の観測できなかった区間。生存時間も分かるときだけ加える。 */
  legacy?: { seconds?: number; nutrition?: number };
  materials?: Materials;
  diet?: { kind: FoodKind; amount: number };
  growthChanges?: MoltChange[];
}

function emptyPeriod(): LifePeriod {
  return {
    seconds: 0, food: {}, light: {}, water: {}, distance: {}, dug: 0, filled: 0,
    carried: 0, carryDistance: 0, maxCarryKg: 0, rooms: [], tanks: [], spots: [], combat: {}, parts: {},
  };
}

export function newLifeRecord(parent: string | null = null): CrabLifeRecord {
  return { parentIds: parent ? [parent] : [], molts: 0, lifetime: emptyPeriod(), sinceMolt: emptyPeriod() };
}

export function eachPeriod(record: CrabLifeRecord | undefined, apply: (period: LifePeriod) => void) {
  if (!record) return;
  apply(record.lifetime);
  apply(record.sinceMolt);
}

export const MAX_MOLT_CHANGES = 20;
export function recordMolt(record: CrabLifeRecord | undefined, change: Omit<MoltChange, 'number'>, carry?: Materials) {
  if (!record) return;
  record.molts++;
  record.sinceMolt = emptyPeriod();
  if (carry) record.materials = carry;
  (record.growthChanges ??= []).push({ ...change, number: record.molts });
  if (record.growthChanges.length > MAX_MOLT_CHANGES) record.growthChanges.shift();
}

export function addTotal<K extends string>(totals: Totals<K>, key: K, value: number) {
  totals[key] = (totals[key] ?? 0) + value;
}

export function clawWork(period: LifePeriod, side: ClawSide): ClawWork {
  return (period.claw ??= {})[side] ??= {};
}

export function recordFood(record: CrabLifeRecord | undefined, kind: FoodKind, amount: number, nutrition: number, finished = 0, side?: ClawSide, chewWork = 0, helper?: ClawSide) {
  if (!record) return;
  if (nutrition > 0) {
    record.diet = { kind, amount: (record.diet?.kind === kind ? record.diet.amount : 0) + nutrition };
  }
  eachPeriod(record, (period) => {
    if (nutrition > 0) {
      const streak = period.dietMax ??= {};
      streak[kind] = Math.max(streak[kind] ?? 0, record.diet?.amount ?? 0);
      if (side) addTotal(clawWork(period, side).food ??= {}, kind, nutrition);
    }
    period.chewWork = (period.chewWork ?? 0) + chewWork;
    if (side && chewWork > 0) addTotal(clawWork(period, side), 'chew', chewWork * (helper ? 0.5 : 1));
    if (helper && chewWork > 0) addTotal(clawWork(period, helper), 'chew', chewWork * 0.5);
    const food = period.food[kind] ??= { amount: 0, nutrition: 0, finished: 0 };
    food.amount += amount;
    food.nutrition += nutrition;
    food.finished += finished;
  });
}

export function recordCombat(record: CrabLifeRecord | undefined, event: CombatEvent, part?: string) {
  eachPeriod(record, (period) => {
    addTotal(period.combat, event, 1);
    if (part && (event === 'injured' || event === 'lost' || event === 'autotomy' || event === 'regenerated' || event === 'enemyLost')) {
      addTotal(period.parts[event] ??= {}, part, 1);
    }
  });
}

export const MAX_VISITS = 512;

export function recordVisit(period: LifePeriod, kind: 'rooms' | 'tanks' | 'spots', id: string | undefined) {
  const ids = period[kind];
  if (id && ids.length < MAX_VISITS && !ids.includes(id)) ids.push(id);
}

export function lightBand(value: number): LightBand {
  return value >= 0.45 ? 'bright' : value >= 0.15 ? 'dim' : 'dark';
}

interface Environment {
  light: LightBand;
  water: WaterBand;
  room?: string;
  tank?: string;
  spot?: string;
  parentSpot?: string;
  narrow?: boolean;
}

/** 照度などの照会は1秒ごと。時間はシミュレーションの刻みで加算し、保存・脱皮・死亡の直前まで残す。 */
export class LifeEnvironment {
  private readonly previous = new WeakMap<CrabController, { record: CrabLifeRecord; position: number; next: number; env: Environment }>();

  constructor(private readonly sample: (x: number, y: number, z: number) => Environment) {}

  observe(record: CrabLifeRecord, crab: CrabController, time: number, dt: number) {
    let state = this.previous.get(crab);
    let newLocation = false;
    if (!state || state.record !== record || state.position !== crab.positionRevision || time >= state.next) {
      state = { record, position: crab.positionRevision, next: time + 1, env: this.sample(crab.x, crab.y + crab.radius, crab.z) };
      this.previous.set(crab, state);
      newLocation = true;
    }
    const { light, water, room, tank, spot, parentSpot } = state.env;
    crab.lifeLight = light;
    crab.lifeWater = water;
    for (const period of [record.lifetime, record.sinceMolt]) {
      period.seconds += dt;
      addTotal(period.light, light, dt);
      addTotal(period.water, water, dt);
      if (state.env.narrow) period.narrow = (period.narrow ?? 0) + dt;
      if (newLocation) {
        recordVisit(period, 'rooms', room);
        recordVisit(period, 'tanks', tank);
        recordVisit(period, 'spots', spot);
        recordVisit(period, 'spots', parentSpot);
      }
    }
  }

  work(record: CrabLifeRecord, crab: CrabController, amount: number, food = false, kind?: FoodKind) {
    if (amount <= 0) return;
    const state = this.previous.get(crab);
    const { light, water } = state?.record === record && state.position === crab.positionRevision
      ? state.env : this.sample(crab.x, crab.y + crab.radius, crab.z);
    eachPeriod(record, period => {
      const totals = food ? period.localFood ??= {} : period.localWork ??= {};
      addTotal(totals, light, amount);
      addTotal(totals, water, amount);
      if (kind === 'fish' && water !== 'land') period.underwaterFish = (period.underwaterFish ?? 0) + amount;
    });
  }

  resample(crab: CrabController) {
    this.previous.delete(crab);
  }
}

/** 一度の把持を一運搬とする。両腕で同じ物をつかんでも一度だけ数え、静止中の振動を除く。 */
export class LifeTransport {
  constructor(private readonly placed?:(prop:Prop)=>void) {}
  private record?: CrabLifeRecord;
  private readonly held = new Map<Prop, { x: number; y: number; z: number; carried: boolean; hands: string }>();
  private readonly grips = new Map<ClawSide, { target: object; elapsed: number; bestReach: number }>();

  update(record: CrabLifeRecord | undefined, right: Prop | null, left: Prop | null, dt = 0, grabR?: GrabSystem, grabL?: GrabSystem, crab?: CrabController) {
    if (this.record !== record) {
      this.record = record;
      this.held.clear();
      this.grips.clear();
    }
    if (!record) return;
    for (const [prop,work] of this.held) if (prop !== left && prop !== right) {
      if(work.carried && !prop.held)this.placed?.(prop);
      this.held.delete(prop);
    }
    if (right) this.move(record, right, left === right ? ['R', 'L'] : ['R']);
    if (left && left !== right) this.move(record, left, ['L']);
    if (grabR && grabL && crab && dt > 0) {
      this.grip(record, 'R', grabR, crab, dt);
      this.grip(record, 'L', grabL, crab, dt);
    }
  }

  private grip(record: CrabLifeRecord, side: ClawSide, grab: GrabSystem, crab: CrabController, dt: number) {
    const target = grab.holding ?? grab.holdingCreature;
    if (!target || grab.holding?.fixed || grab.feeding) { this.grips.delete(side); return; }
    let state = this.grips.get(side);
    if (state?.target !== target) {
      state = { target, elapsed: 0, bestReach: 0 };
      this.grips.set(side, state);
    }
    const sample = Math.min(dt, Math.max(0, 5 - state.elapsed));
    const at = grab.gripAt();
    const reach = at ? Math.max(0, (Math.hypot(at[0] - crab.x, at[2] - crab.z) - crab.radius) / Math.max(.01, grab.armReach) - .6) : 0;
    const gained = Math.max(0, Math.min(1, reach) - state.bestReach);
    state.bestReach += gained;
    const first = state.elapsed === 0;
    state.elapsed += dt;
    eachPeriod(record, p => {
      const work = clawWork(p, side);
      addTotal(work, 'load', Math.hypot(...grab.force) * sample);
      addTotal(work, 'reach', gained);
      if (first) addTotal(work, 'precision', grab.holdingCreature || (grab.holding?.scale ?? 1) < 0.25 ? 1 : 0.15);
    });
  }

  private move(record: CrabLifeRecord, prop: Prop, sides: readonly ClawSide[]) {
    if (prop.fixed) return;
    const [x, y, z] = prop.p;
    const previous = this.held.get(prop);
    const hands = sides.join('');
    if (!previous || previous.hands !== hands) {
      this.held.set(prop, { x, y, z, carried: previous?.carried ?? false, hands });
      return;
    }
    const distance = Math.hypot(x - previous.x, y - previous.y, z - previous.z);
    if (distance < (previous.carried ? 0.02 : 0.1)) return;
    eachPeriod(record, (period) => {
      if (!previous.carried) period.carried++;
      period.carryDistance += distance;
      period.maxCarryKg = Math.max(period.maxCarryKg, prop.mass);
      for (const side of sides) {
        const work = clawWork(period, side);
        addTotal(work, 'carry', prop.mass * distance / sides.length);
        addTotal(work, 'lift', prop.mass * Math.max(0, y - previous.y) / sides.length);
      }
    });
    Object.assign(previous, { x, y, z, carried: true });
  }
}
