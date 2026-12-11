import type { FoodKind } from './AquaEat';
import type { CrabController } from './CrabController';
import type { Prop } from './AquaGrab';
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
export interface LifePeriod {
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

export function recordMolt(record: CrabLifeRecord | undefined) {
  if (!record) return;
  record.molts++;
  record.sinceMolt = emptyPeriod();
}

export function addTotal<K extends string>(totals: Totals<K>, key: K, value: number) {
  totals[key] = (totals[key] ?? 0) + value;
}

export function recordFood(record: CrabLifeRecord | undefined, kind: FoodKind, amount: number, nutrition: number, finished = 0) {
  eachPeriod(record, (period) => {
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
    for (const period of [record.lifetime, record.sinceMolt]) {
      period.seconds += dt;
      addTotal(period.light, light, dt);
      addTotal(period.water, water, dt);
      if (newLocation) {
        recordVisit(period, 'rooms', room);
        recordVisit(period, 'tanks', tank);
        recordVisit(period, 'spots', spot);
        recordVisit(period, 'spots', parentSpot);
      }
    }
  }

  resample(crab: CrabController) {
    this.previous.delete(crab);
  }
}

/** 一度の把持を一運搬とする。両腕で同じ物をつかんでも一度だけ数え、静止中の振動を除く。 */
export class LifeTransport {
  private record?: CrabLifeRecord;
  private readonly held = new Map<Prop, { x: number; y: number; z: number; carried: boolean }>();

  update(record: CrabLifeRecord | undefined, right: Prop | null, left: Prop | null) {
    if (this.record !== record) {
      this.record = record;
      this.held.clear();
    }
    if (!record) return;
    for (const prop of this.held.keys()) if (prop !== left && prop !== right) this.held.delete(prop);
    if (right) this.move(record, right);
    if (left && left !== right) this.move(record, left);
  }

  private move(record: CrabLifeRecord, prop: Prop) {
    if (prop.fixed) return;
    const [x, y, z] = prop.p;
    const previous = this.held.get(prop);
    if (!previous) {
      this.held.set(prop, { x, y, z, carried: false });
      return;
    }
    const distance = Math.hypot(x - previous.x, y - previous.y, z - previous.z);
    if (distance < (previous.carried ? 0.02 : 0.1)) return;
    eachPeriod(record, (period) => {
      if (!previous.carried) period.carried++;
      period.carryDistance += distance;
      period.maxCarryKg = Math.max(period.maxCarryKg, prop.mass);
    });
    Object.assign(previous, { x, y, z, carried: true });
  }
}
