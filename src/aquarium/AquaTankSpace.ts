import { advance, age, garden, type Garden } from './HabitatLife';
import { qmul } from './AquaGrab';
import { FIELD, FIELD_TRIAL, type BoxLike, xfBox, xfMatrix, type V3 } from './AquaField';
import { AquaLife, type Threat } from './AquaLife';
import { COMPARISON_TANK, registerTankPlacements, standBottom, tankBox, tankHardware, tankPlacements, type TankPlacement } from './AquaTankPlacement';
import { createTankPopulation, HOME_TANK, tankFishGroup, TANK_FISH, TANK_FISH_NONE } from './AquaPopulation';
import { CREATURE_SCALE, fishScale } from './AquaCreatureSize';
import { SWIM_STYLE, type SwimStyle } from './AquaSwim';
import type { Study } from './StudyCatalog';
import { SandFlow } from './AquaSand';
import { SimClock, simTier, SIM } from './AquaScale';
import type { PropSave, ResidentSave, TankSave } from './AquaSave';
import { AquariumWorld } from './AquariumWorld';
import type { Box } from './AquariumStand';
import { stir } from './AquaStir';
import { tankPhotometry } from './AquaLighting';
import { faceLocal, TankFixture } from './AquaTankFixtures';
import { sdBox } from './aquaConst';
import type { DigView } from './AquariumDig';

const envelope = (box: BoxLike, x: number, y: number, z: number) => Math.max(
  box.min[0]-x, x-box.max[0], box.min[1]-y, y-box.max[1], box.min[2]-z, z-box.max[2],
);

/** 別の水槽の魚がカニに触れた時の受け口（main が CrabController.stagger へつなぐ） */
export const tankCrabHit: { fn?: (kind: import('./AquaLife').CrabHitKind, dx: number, dz: number, power: number) => void } = {};

export class TankInstance {
  readonly world: AquariumWorld;
  garden: Garden;
  readonly life: AquaLife;
  readonly sand: SandFlow;
  readonly box: BoxLike;
  readonly lamp: TankFixture;
  /** 飼育比較時の保護区画。水槽のローカル X で示す。 */
  readonly divider?: number;
  readonly previewFish?: Study;
  private readonly c: number;
  private readonly s: number;
  private readonly clock = new SimClock();
  lastStep = 0;

  constructor(readonly placement: TankPlacement, house: AquariumWorld, dirty: () => void, keep: () => { point: V3; radius: number }, fish?: Study) {
    this.garden=garden(placement);
    this.c = Math.cos(placement.yaw);
    this.s = Math.sin(placement.yaw);
    const { bounds: b, origin } = placement;
    this.world = new AquariumWorld(placement, house.stand);
    // 架台の天板と支柱も水槽の剛体変換に従う。ガラスや砂とは別の部材。
    const bottom = standBottom(origin[1]);
    const {panels,lamp:box}=tankHardware(b,bottom);
    this.world.panels.push(...panels);
    const lampId = 'equip:tankLamp:' + placement.id;
    const panel: Box = { min: [-.86, b.topY, b.minZ+.16], max: [.86, b.topY, b.maxZ-.16] };
    this.lamp = new TankFixture(lampId, { id: lampId, label: '水槽灯', box, panel }, { t: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }, FIELD.layout);
    this.lamp.gain = Number(placement.lampOn && this.lamp.defaultOn);
    this.world.panels.push({ material: 'fixture', box: this.lamp.box });
    if (b.waterY > placement.substrate + .8) {
      const y = b.waterY - .65, x = b.minX + .45, z = b.maxZ - .45;
      this.world.panels.push({ material: 'fixture', box: { min: [b.minX, y-.32, z-.3], max: [x, y+.25, z+.3] } });
      this.world.currents.setCurrent({ id: 'circulation', x, y, z, dir: [1, -.15, -.15], speed: placement.circulation,
        radius: Math.min(6, b.maxX-b.minX), height: 1.1, shape: 'jet', stir: 0 });
    }
    const localBox = tankBox(b);
    this.box = xfBox({
      min: [localBox.min[0]-.6, Math.min(bottom, -.55), localBox.min[2]-.6],
      max: [localBox.max[0]+.6, b.topY+.6, localBox.max[2]+.6],
    }, xfMatrix({ t: origin, r: [0, placement.yaw * 180 / Math.PI, 0], s: [1, 1, 1] }, [0, 0, 0]));
    const care=FIELD_TRIAL==='nursery' && placement.id===COMPARISON_TANK;
    if(care) {
      this.divider=b.maxX-Math.min(2.3,b.maxX*.32);
      this.world.panels.push({material:'glass',box:{
        min:[this.divider-.04,b.floorY,b.minZ],max:[this.divider+.04,b.topY,b.maxZ],
      }});
    }
    const shoal=FIELD_TRIAL==='shoal' && placement.id===COMPARISON_TANK;
    // 尾を振ったときの外接範囲も含める。編集後に水域が違う、小さい、浅い場合は空槽。
    const radius=(fish?.scale??0)*.64;
    const fits=2*radius+1.5 < Math.min(b.maxX-b.minX,b.maxZ-b.minZ,b.waterY-placement.substrate);
    if(shoal && fish?.world==='home' && fish.school && fish.habitat?.includes(placement.habitat) && fits)this.previewFish=fish;
    const school=this.previewFish?.school ? { count:this.previewFish.school,radius } : undefined;
    const kind=TANK_FISH[placement.fish]?.species;
    // 砂の巣穴から体の前だけを出す魚（チンアナゴ）は、出している長さが水槽に収まればよい
    const group=kind ? tankFishGroup(placement.fish,b,placement.substrate,CREATURE_SCALE.fish.model*fishScale(kind)*((SWIM_STYLE[kind] as SwimStyle).garden?.out ?? 1)) : undefined;
    this.life = new AquaLife(this.world, createTankPopulation(placement.id,placement.habitat,placement.land||care||(shoal&&!school),school,
      { group, nursery:placement.habitat==='fresh' && !!placement.crop, none: placement.fish===TANK_FISH_NONE || (!!kind && !group) }));
    if(placement.habitat==='fresh' && placement.adults!==undefined && placement.adults<3)
      this.life.shrimp.splice(placement.adults,3-placement.adults);
    this.life.shrimpAge=s=>age(this.garden,s);
    // 魚が砂を巻き上げる（潜る・跳び出す・巣穴を掘る）：水槽の座標を世界へ直す
    this.life.stirOut = (kind, x, y, z, power) => stir(kind, ...this.toWorld(x, y, z), power);
    // 大きな魚がカニに触れた（SwimStyle.strike・leap・grub）：押す向きを世界へ直して main へ
    this.life.crabHit = (kind, dx, dz, power) => { const v = this.toWorldVector(dx, 0, dz); tankCrabHit.fn?.(kind, v[0], v[2], power); };
    this.sand = new SandFlow(this.world, dirty, () => {
      const { point, radius: r } = keep();
      const [x, y, z] = this.toLocal(...point);
      return [{ x, y, z, r }];
    }, (kind, x, y, z, power, options) => {
      const dir = options?.dir;
      return stir(kind, ...this.toWorld(x, y, z), power, options && dir ? { ...options, dir: this.toWorldVector(dir[0], dir[1], dir[2]) } : options);
    });
  }

  toLocal(x: number, y: number, z: number): V3 {
    const [a, b, c] = this.placement.origin;
    return this.toLocalVector(x-a, y-b, z-c);
  }

  toLocalVector(x: number, y: number, z: number): V3 {
    return [this.c*x-this.s*z, y, this.s*x+this.c*z];
  }

  toWorld(x: number, y: number, z: number): V3 {
    const [a, b, c] = this.placement.origin;
    const p = this.toWorldVector(x, y, z);
    return [p[0]+a, y+b, p[2]+c];
  }

  toWorldVector(x: number, y: number, z: number): V3 {
    return [this.c*x+this.s*z, y, -this.s*x+this.c*z];
  }

  lightSample = (x: number, y: number, z: number): number => {
    const { face, gain } = this.lamp;
    if (!face || !gain) return .22;
    const { range, power } = tankPhotometry(this.lamp);
    const [lx, ly, lz] = faceLocal(face, x, y, z);
    const distance = Math.hypot(Math.max(0, Math.abs(lx)-face.width), ly, Math.max(0, Math.abs(lz)-face.depth));
    const effective = Math.max(0, 1 - distance / range);
    return Math.min(1, .22 + .7 * power * effective);
  };

  propPose(prop: PropSave, toWorld: boolean): PropSave {
    const [x, y, z] = toWorld ? this.toWorld(prop.x, prop.y, prop.z) : this.toLocal(prop.x, prop.y, prop.z);
    const half = (toWorld ? 1 : -1) * this.placement.yaw / 2;
    const q = qmul([0, Math.sin(half), 0, Math.cos(half)], prop.q);
    const rotate = (v: V3) => toWorld ? this.toWorldVector(...v) : this.toLocalVector(...v);
    const fracture = prop.fracture;
    return { ...prop, x, y, z, q, ...(fracture ? { fracture: { ...fracture, v: rotate(fracture.v), w: rotate(fracture.w) } } : {}) };
  }

  contains(x: number, y: number, z: number, tolerance = 0) {
    const [lx, ly, lz] = this.toLocal(x, y, z);
    return this.world.insideTank(lx, lz, 0) && ly >= -tolerance && ly <= this.world.bounds.topY + tolerance;
  }

  step(dt: number, time: number, threat: Threat, tier: 0 | 1 | 2, frame: number, others: readonly Threat[] = []) {
    const step = this.clock.step(dt, tier, 0, frame);
    if (!step) return false;
    const elapsed = time - this.lastStep;
    this.lastStep = time;
    const [x, y, z] = this.toLocal(threat.x, threat.y, threat.z);
    const visitors = others.map(t=>{
      const [x,y,z] = this.toLocal(t.x,t.y,t.z);
      return {...t,x,y,z};
    });
    this.life.update(step, { ...threat, x, y, z }, elapsed, !!this.lamp.gain, visitors);
    advance(this.garden,elapsed,this.life);
    this.sand.update(step);
    this.world.dig.measureStep(1);
    return true;
  }

  snapshot(): TankSave {
    const residents: ResidentSave[] = [];
    if(!this.previewFish) for (const kind of ['fish', 'shrimp'] as const) {
      for (const a of this.life[kind]) if (!a.eat && a.slot !== undefined) {
        residents.push({ kind, slot: a.slot, x: a.x, y: a.y, z: a.z, heading: a.heading });
      }
    }
    const { dig } = this.world;
    return {
      garden:structuredClone(this.garden),
      dig: { prims: dig.exportPrims() }, food: { critters: this.previewFish?[]:this.life.eatenList() }, sandOwed: this.sand.owed, residents,
      props: [], crayfish: null, bottomFish: [], newts: [], frogs: [],
    };
  }

  adjust() {
    this.lamp.gain=Number(this.garden.light);
    const currents=this.world.currents, jet=currents.sources.get('circulation');
    if(jet) currents.setCurrent({...jet,speed:this.garden.flow});
  }

  restore(data: TankSave) {
    if(data.garden) {
      this.garden=structuredClone(data.garden);
      this.adjust();
    }
    this.world.dig.restore(data.dig.prims);
    this.sand.restoreOwed(data.sandOwed ?? 0);
    for (const r of data.residents ?? []) {
      const a = this.life[r.kind].find(a => a.slot === r.slot);
      if (a && this.world.insideTank(r.x, r.z, .15) && r.y < this.world.bounds.waterY && this.world.contactSolid(r.x, r.y + .1, r.z) > 0) {
        Object.assign(a, { x: r.x, y: r.y, z: r.z, heading: r.heading });
      }
    }
    this.life.restoreEaten(data.food.critters);
  }
}

type Node = { box: BoxLike; tank: TankInstance } | { box: BoxLike; left: Node; right: Node };
function tree(tanks: TankInstance[]): Node {
  if (tanks.length === 1) return { box: tanks[0].box, tank: tanks[0] };
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const { box } of tanks) for (let axis=0; axis<3; axis++) {
    min[axis] = Math.min(min[axis], box.min[axis]); max[axis] = Math.max(max[axis], box.max[axis]);
  }
  let axis = max[0]-min[0] >= max[2]-min[2] ? 0 : 2;
  if (max[1]-min[1] > max[axis]-min[axis]) axis = 1;
  tanks.sort((a,b) => a.box.min[axis]+a.box.max[axis]-b.box.min[axis]-b.box.max[axis]);
  const mid = tanks.length >> 1;
  return { box: { min, max }, left: tree(tanks.slice(0, mid)), right: tree(tanks.slice(mid)) };
}

/** 同じ住戸の当たり判定から近傍の水槽を参照する。水槽内の計算にはローカル座標を使う。 */
export class TankSpace {
  readonly instances = new Map<string, TankInstance>();
  private readonly scheduled: TankInstance[];
  private readonly root: Node | null;
  private time = 0;
  private frame = 0;
  private next = 0;
  readonly stats = { near: 0, distant: 0 };
  readonly dirty = new Set<string>();
  editedSubstrate = false;

  visitVisible(visible: (box: BoxLike) => boolean, accept: (tank: TankInstance) => void) {
    const visit = (node: Node) => {
      if (!visible(node.box)) return;
      if ('tank' in node) accept(node.tank);
      else { visit(node.left); visit(node.right); }
    };
    if (this.root) visit(this.root);
  }

  constructor(house: AquariumWorld, dirty: () => void, crab: () => { point: V3; radius: number }, fish?: Study) {
    registerTankPlacements();
    this.scheduled = tankPlacements().map(p => new TankInstance(p, house, dirty, crab, fish));
    for (const tank of this.scheduled) this.instances.set(tank.placement.id, tank);
    this.root = this.scheduled.length ? tree([...this.scheduled]) : null;
  }

  at(x: number, y: number, z: number) {
    const find = (node: Node): TankInstance | undefined => {
      if (envelope(node.box, x, y, z) > 0) return;
      if ('tank' in node) return node.tank.contains(x, y, z) ? node.tank : undefined;
      return find(node.left) ?? find(node.right);
    };
    return this.root ? find(this.root) : undefined;
  }

  distance(x: number, y: number, z: number, initial: number, type: 'contact' | 'view' | 'climb' | 'terrain',
    reach = 0, view: DigView = 'live', bedAllowance = 0) {
    let d = initial;
    const visit = (node: Node) => {
      if (envelope(node.box, x, y, z) >= d) return;
      if (!('tank' in node)) {
        visit(node.left); visit(node.right);
        return;
      }
      const { tank } = node, w = tank.world;
      const [lx, ly, lz] = tank.toLocal(x, y, z);
      if (type === 'terrain') {
        d = Math.min(d,w.cameraBed(lx,ly,lz));
        return;
      }
      if (type === 'climb') {
        for (const p of w.panels) if ((p.material === 'stand' || p.material === 'frame')) d = Math.min(d, sdBox(lx, ly, lz, p.box));
        if (ly >= 0 && w.insideTank(lx, lz)) d = Math.min(d, w.sandSolid(lx, ly, lz));
        return;
      }
      d = Math.min(d, w.staticContactSolid(lx, ly, lz, view, undefined, bedAllowance, reach));
    };
    if (this.root) visit(this.root);
    return type === 'climb' && d === initial ? Infinity : d;
  }

  update(dt: number, p: Threat, others: readonly Threat[] = []) {
    if (dt <= 0) return;
    this.time += dt;
    ++this.frame;
    this.stats.near = this.stats.distant = 0;
    const step = (tank: TankInstance, elapsed: number, tier: 0 | 1 | 2) => {
      if (tank.world.dig.dirty.size) {
        this.editedSubstrate = true;
        this.dirty.add(tank.placement.id);
      }
      return tank.step(elapsed, this.time, p, tier, this.frame, others);
    };
    const near = (node: Node) => {
      let distance = envelope(node.box, p.x, p.y, p.z);
      for (const t of others) distance = Math.min(distance,envelope(node.box,t.x,t.y,t.z));
      if (distance >= SIM.far) return;
      if ('tank' in node) {
        if (step(node.tank, dt, simTier(distance))) this.stats.near++;
      } else { near(node.left); near(node.right); }
    };
    if (this.root) near(this.root);
    // 遠方の水槽は順番に一基ずつ簡易更新する。
    if (this.scheduled.length) {
      const tank = this.scheduled[this.next];
      this.next = (this.next+1) % this.scheduled.length;
      if (this.time - tank.lastStep >= .5 && step(tank, .1, 0)) this.stats.distant++;
    }
  }

  finishMeasures() {
    for (const tank of this.instances.values()) tank.world.dig.measureStep(Infinity);
  }

  restore(id: string, state: TankSave) {
    const tank = this.instances.get(id);
    if (!tank) return;
    tank.restore(state);
    if (tank.world.dig.count) this.editedSubstrate = true;
  }

  idAt(x: number, y: number, z: number) {
    return this.at(x, y, z)?.placement.id ?? HOME_TANK;
  }

  get comparison() { return this.instances.get(COMPARISON_TANK); }
}
