import type { Mesh, ShaderMaterial } from 'three';
import { clamp } from '../../core/math';
import type { FractureSystem } from '../AquaFracture';
import { AquaCamera } from '../AquaCamera';
import { LifeGrab } from '../AquaCatch';
import { baseCreatureSize, CREATURE_SCALE } from '../AquaCreatureSize';
import { fieldRider } from '../AquaFieldBodies';
import { FlexGrip } from '../AquaFlex';
import { FreshGrab, type FreshLife } from '../AquaFresh';
import { CLAW_TUNE, GrabSystem, type GrabCreature, type HoldReq, type HoldRes, type Prop, type PropSystem, type Tow } from '../AquaGrab';
import { Growth, growthMultipliers, rearSupportOf, JUV_TUNE } from '../AquaGrowth';
import type { AquaLife } from '../AquaLife';
import { Limbs } from '../AquaLimbs';
import { buildCrabMesh } from '../AquariumBuild';
import { AquariumRenderer } from '../AquariumRenderer';
import type { AquariumWorld } from '../AquariumWorld';
import { CrabController } from '../CrabController';
import { CrabAbility, type AbilityContext } from '../CrabAbility';
import { ClawFocus, emptyCtl } from '../AquaClawFocus';
import { EatSystem, type EatTarget } from '../AquaEat';
import type { Resident } from '../AquaSave';
import { CrabRig } from '../CrabRig';
import { scaledLegacyShape } from '../crabModel';
import { bodyClawShape, crabBodyMesh } from '../CrabBodyGeometry';
import type { playable } from '../crabLab/Playable';
import { isTravel, seatLabel, type SeatId, type Controls } from './Link';
import { progress, type Passport } from './Visit';
import { FOOD_KINDS } from '../AquaEat';
import { palOf, missMask } from '../AquaLineage';
import type { MachineSystem, Operator, Choice } from '../MachineSystem';
import { benchMode, machineStart } from '../MachineBench';

interface Shared {
  world: AquariumWorld;
  view: AquariumRenderer;
  props: PropSystem;
  life: AquaLife;
  fresh: FreshLife;
  host: CrabController;
  members: Partner[];
  hands: GrabSystem[];
  fixtures: GrabCreature[];
  machines: MachineSystem | null;
  mergeTow: (a: Tow | null, b: Tow | null) => Tow | null;
  greet: (crab:CrabController)=>void;
  moved: () => void;
  changed: () => void;
  meal: (hand: GrabSystem, prey: LifeGrab) => EatTarget | null;
}

// Use an existing saved rod. Never move the prop, reset the pile or detach a claw to make the example work.
export function besideRod(c: CrabController, camera: AquaCamera, rod: Prop, side: -1 | 1) {
  c.teleport(rod.p[0] - side * .28, rod.p[2] - .37, rod.p[1] + .04);
  c.heading = 0;
  camera.frameSubject(c, 2.45, 1.02);
}

const blocker = (c: CrabController) => ({ x: c.x, y: c.y + c.radius, z: c.z, r: c.radius });

export class Partner {
  readonly earned = progress();
  private lostMask = 0;
  private lastHit = -Infinity;
  onThreat() {
    this.notice('ザリガニが狙っている！ 横へかわそう');
    this.cue('threat');
  }
  onStrike(x:number,z:number) {
    if (this.ability.deflect('body',x,z)) { this.notice('殻で受け流した'); return; }
    if (performance.now()-this.lastHit < 600) return;
    this.lastHit = performance.now();
    const c=this.crab, d=Math.max(.01,Math.hypot(c.x-x,c.z-z));
    const impulse = Math.min(2.5,1.35/Math.max(.5,c.bodyGrowth.bulk));
    c.vx += (c.x-x)/d*impulse;
    c.vz += (c.z-z)/d*impulse;
    this.notice('ザリガニに押された！ 横へかわそう');
    this.cue('threat');
  }
  private allowed = true;
  get editable() { return this.allowed; }
  set editable(value: boolean) {
    this.allowed = value;
    if (!value) {
      this.eat.reset();
      this.ability.active = this.ability.bury = false;
      this.ability.unload();
      for (const hand of this.hands) hand.release();
      this.selection = undefined;
    }
  }
  get label() { return this.visitor ? this.visitor.name+'（'+seatLabel(this.body)+'）' : seatLabel(this.body); }
  readonly crab: CrabController;
  readonly camera: AquaCamera;
  readonly rig: CrabRig;
  readonly hands: GrabSystem[];
  mesh: Mesh;
  readonly focus: ClawFocus;
  readonly growth = new Growth();
  readonly ability: CrabAbility;
  private showing = false;
  private burying = false;
  private cameraRequest = 0;
  private soundId = 0;
  sound = { id: 0, kind: '' };
  private cue(kind: string) { this.sound = { id: ++this.soundId, kind }; }
  readonly eat = new EatSystem();
  private readonly prey: LifeGrab[];
  private eating = false;
  private molting = false;
  private message = '';
  private until = 0;
  private readonly limbs = new Limbs();
  private readonly freshHands: FreshGrab[];
  private hole: number;
  private ride: ReturnType<typeof fieldRider> = null;
  private requests: (HoldReq | null)[] = [];
  private busy = false;
  private selection?: Choice;
  private ticket = 0;
  private more = false;
  private missing = '';
  private refresh = 0;
  rider?: { ride: Prop | null; mass: number; steer: number };

  get prompt() {
    return this.editable && this.selection && { ticket: this.ticket, label: this.missing ? this.missing+'が必要' : this.selection.label,
      disabled: !!this.missing, more: this.more };
  }

  // The guest can select only the current on-screen option. MachineSystem checks
  // the actual claw contents, assembly revision, range and fit before committing.
  private operate(system: MachineSystem, dt: number, action: number) {
    const c = this.crab;
    const actor: Operator = { id: 'visitor-' + this.body, at: [c.x,c.y+c.radius,c.z], radius: c.radius,
      hands: this.hands.map(h => h.holding), others: [blocker(this.shared.host), ...this.shared.members.filter(p => p !== this).map(p => p.blocker)] };
    const use = !!this.selection && Math.abs(action) === this.ticket;
    this.refresh -= dt;
    if (this.refresh > 0 && !use) return;
    this.refresh = .1;
    if (use && action > 0 && !this.missing) {
      if (system.apply(actor, this.selection!.command)) this.shared.changed();
      else this.notice('部品が動きました。もう一度位置を合わせてください');
    }
    const choices = system.choices(actor);
    const same = choices.findIndex(x => {
      const a = this.selection?.command, b = x.command;
      return a && a.item === b.item && a.action === b.action && a.target === b.target &&
        a.slot === b.slot && a.revision === b.revision;
    });
    const cycle = use && action < 0 && same >= 0 && choices.length > 1;
    if (use || same < 0 && (this.selection || choices.length)) this.ticket++;
    this.selection = choices[cycle ? (same+1)%choices.length : Math.max(0, same)];
    this.more = choices.length > 1;
    const command = this.selection?.command;
    const part = command?.action === 'power' && system.items.find(p => p.id === command.item);
    const group = part && system.group(part);
    this.missing = group ? system.power(group).missing : '';
  }

  constructor(private readonly shared: Shared, readonly body: SeatId, private readonly model: Awaited<ReturnType<typeof playable>>,
    rod: Prop | null, sand: number, resident: Resident | undefined, resume: boolean, readonly visitor?: Passport,
    last: Pick<Resident,'x'|'y'|'z'|'heading'> | undefined = resident) {
    const { world, view, props, host, hands, life, fresh } = shared;
    // Do not call Growth.restore/applyMul: their output is the host's global ability table.
    this.ability = model?.skill ?? new CrabAbility('sawagani');
    const stage = this.growth;
    stage.molts = resident?.molts ?? (body === 'large' ? 3 : 0);
    stage.juv = resident?.juv ?? (body === 'young' ? 2 : 0);
    stage.soft = resident?.soft ?? 0;
    if (resident) this.eat.nutrition.restore(resident.nutrition);
    if (visitor) {
      stage.molts = visitor.molts;
      stage.juv = visitor.juv;
      stage.soft = visitor.soft;
      stage.development = visitor.development;
      stage.adultSize = visitor.size;
      this.eat.nutrition.total = visitor.total;
    }
    const size = stage.size;
    const scale = baseCreatureSize('sawagani') * size;
    this.hole = stage.juv ? Math.pow(size, JUV_TUNE.holePow) : 1;
    const dims = stage.development.dimensions;
    const shape = model ? model.shape(model.scale*size,dims) : bodyClawShape(scaledLegacyShape(scale),dims);
    const c = this.crab = new CrabController(world, shape);
    c.bodyGrowth = growthMultipliers(stage, size, undefined, visitor?.abilities, rearSupportOf(visitor?.lost??[]));
    c.abilities = visitor?.abilities ?? { landJump: false, sandBridge: false };
    if (model) {
      this.limbs.supportRows = model.support;
      this.limbs.applyMul();
    }
    if (visitor) {
      this.limbs.restoreSave({lost:visitor.lost,regenFrom:visitor.total},visitor.total);
      this.lostMask = missMask(visitor.lost);
    }
    c.limbGrowth = this.limbs.mul;
    c.sandHeld = sand;
    c.sandElsewhere = () => host.sandElsewhere() - c.sandHeld + host.sandHeld;
    c.fillBlockers = () => [blocker(host), ...host.fillBlockers().filter(b => b.x !== c.x || b.z !== c.z || b.r !== c.radius)];
    const rig = this.rig = new CrabRig(shape);
    rig.attachFeet(world);
    if (rig.feet) this.limbs.footMissing(rig.feet.missing);
    const camera = this.camera = new AquaCamera(world);
    const [mx,my,mz] = machineStart;
    // Stand beside the chassis, clear of the wheels. It can roll forward when
    // the host seats the battery, beyond the reach of someone standing behind it.
    const sideX = mx - 1.15, sideZ = mz - 1.87;
    const clear = (x: number, y: number, z: number, r = c.radius) =>
      shared.members.every(({ crab: p }) => Math.hypot(x-p.x, y+r-p.y-p.radius, z-p.z) > r+p.radius);
    if (resume && last && clear(last.x,last.y,last.z) && world.contactSolid(last.x,last.y+c.radius,last.z) >= c.radius*.91 &&
        Math.hypot(last.x-host.x,last.y-host.y,last.z-host.z) > c.radius+host.radius) {
      c.teleport(last.x, last.z, last.y);
      c.heading = last.heading;
      camera.placeBehind(c);
    } else if (shared.machines && benchMode === 'car' && Math.hypot(host.x-mx,host.z-mz) < .2 &&
        clear(sideX,my,sideZ) && world.contactSolid(sideX,my+c.radius,sideZ) > .95*c.radius) {
      c.teleport(sideX, sideZ, my);
      c.heading = Math.PI / 2;
      camera.frameSubject(c, 3.8, .96);
      camera.adventure.yaw = -.28;
    } else if (rod && clear(rod.p[0]-.28,rod.p[1]+.04,rod.p[2]-.37) && c.radius+host.radius < .56 && Math.hypot(host.x - rod.p[0] - .28, host.z - rod.p[2] + .37) < .12) {
      besideRod(c, camera, rod, 1);
    } else {
      // Rejoin near the host, checking headroom on slopes and under roofs.
      let found = false;
      for (let i = 0; i < 36; i++) {
        const a = host.heading + Math.PI/2 + i * Math.PI/6;
        const d = host.radius + c.radius + .18 + Math.floor(i/12)*(2*c.radius+.12);
        const x = host.x + d * Math.sin(a), z = host.z + d * Math.cos(a);
        const y = world.contactSurfaceBelow(x, host.y + host.radius, z) + .02;
        if (!clear(x,y,z) || Math.abs(y-host.y) > .62 || world.contactSolid(x, y+c.radius, z) < .93*c.radius) continue;
        c.teleport(x, z, y);
        found = true;
        break;
      }
      if (!found) {
        c.teleport(world.spawn.x, world.spawn.z);
        if (!clear(c.x,c.y,c.z) || Math.hypot(c.x-host.x,c.y-host.y,c.z-host.z) < c.radius+host.radius)
          throw Error('合流する空間がありません');
      }
      c.heading = host.heading;
      camera.placeBehind(c);
    }
    // Match the host's spawn. Blending from the default tank region can show
    // the underside of the table instead of the room on the first remote frames.
    camera.region = c.region = world.regionAt(c.x, c.y + c.radius, c.z);
    this.mesh = view.addBonedMesh(model?.mesh() ?? crabBodyMesh(buildCrabMesh(), scale, dims, visitor?.abilities.swimLegs), rig.bones);
    if (!model) {
      const uniforms = (this.mesh.material as ShaderMaterial).uniforms;
      if (visitor) AquariumRenderer.setPal(uniforms.uCrabPal.value,palOf(visitor.colors,visitor.pattern));
      else uniforms.uCrabSoft.value.set(.14,.66,.81,.63);
    }
    const prey = this.prey = hands.map(() => new LifeGrab(life, world, () => (model?.mm ?? CREATURE_SCALE.sawagani.mm) * stage.size));
    prey[0].partner = prey[1];
    prey[1].partner = prey[0];
    this.freshHands = hands.map(() => new FreshGrab(fresh));
    this.hands = hands.map((source, i) => {
      const hand = new GrabSystem(world, props);
      hand.disabled = !this.limbs.has(i?'clawL':'clawR');
      hand.setClawShape(shape, i ? 'L' : 'R');
      hand.ghosts = source.ghosts;
      hand.promote = source.promote;
      hand.creatures.push(...shared.fixtures, prey[i], this.freshHands[i]);
      // Both ends of a line are independent grip sites. Never run the rope solver twice.
      for (const h of hands) for (const g of h.creatures) if (g instanceof FlexGrip) hand.creatures.push(g);
      return hand;
    });
    const [r, l] = this.hands;
    this.focus = new ClawFocus(world, props, rig, c, camera, r, l);
    r.other = l;
    l.other = r;
    // Keep the NPC helper and other visitors linked through joins and departures.
    r.partners = l.partners = [...hands, ...shared.members.flatMap(p => p.hands)];
    for (const hand of r.partners) hand.partners = [...hand.partners,r,l];
  }

  snapshot(): Resident {
    if (isTravel(this.body)) throw Error('旅の個体は住民として保存できません。');
    const { x, y, z, heading } = this.crab, { juv, molts, soft } = this.growth;
    return { x, y, z, heading, juv, molts, soft, body: this.body, sand: Math.max(0,this.crab.sandHeld), nutrition: this.eat.nutrition.toSave() };
  }

  get status() {
    const { growth, eat, crab } = this;
    return { stage: growth.stage, nutrition: Math.floor(eat.nutrition.total), need: this.model || this.visitor ? null : growth.nextAt(),
      ready: !this.model && !this.visitor && growth.canMolt(eat.nutrition.total), focus: this.focus.on, soft: growth.soft > 0,
      message: performance.now() < this.until ? this.message : eat.phase === 'chew' ? '食事中' :
        crab.digAim.active && crab.tool === 'fill' && !crab.digAim.fillOk ? '盛る位置を変えてみよう' :
          this.showing || this.burying ? this.ability.note : '' };
  }

  visit(index:number,move:(c:CrabController,index:number,edit:boolean)=>string) {
    if (this.hands.some(h=>h.busy) || this.ability.cargo || this.focus.on || this.eat.phase!=='idle' || this.crab.pulling)
      return this.notice('集中を解除して鋏と背中を空けよう');
    const message = move(this.crab,index,this.editable);
    if (!message) return;
    if (index>=0) {
      this.camera.region=this.crab.region;
      this.rig.feet?.reset();
      this.camera.placeBehind(this.crab);
      this.shared.moved();
    }
    this.notice(message);
  }

  private notice(text: string) {
    this.message = text;
    this.until = performance.now()+2400;
  }

  private molt() {
    const { growth, crab: c, rig, hands, eat, shared: { view, world, host } } = this;
    if (this.visitor || this.model || !growth.canMolt(eat.nutrition.total)) return;
    if (!c.grounded || c.climbing || hands.some(h => h.busy) || this.focus.on || this.eating) {
      this.notice('鋏を空けて平らな場所で脱皮しよう');
      return;
    }
    const juvenile = growth.juv > 0;
    if (juvenile) growth.juv--;
    else growth.molts++;
    const scale = baseCreatureSize('sawagani') * growth.size;
    const shape = scaledLegacyShape(scale), r = shape.radius;
    if (this.shared.members.some(p => p !== this && Math.hypot(c.x-p.crab.x,c.y+r-p.crab.y-p.crab.radius,c.z-p.crab.z) < r+p.crab.radius) ||
        world.contactSolid(c.x, c.y+r, c.z) < r*.95 ||
        Math.hypot(c.x-host.x, c.y+r-host.y-host.radius, c.z-host.z) < r+host.radius) {
      if (juvenile) growth.juv++;
      else growth.molts--;
      this.notice('もう少し広い場所で脱皮しよう');
      return;
    }
    if (juvenile) eat.nutrition.total = Math.max(0, eat.nutrition.total - JUV_TUNE.need);
    growth.soft = 1;
    this.hole = growth.juv ? Math.pow(growth.size, JUV_TUNE.holePow) : 1;
    c.shape = shape;
    rig.setShape(shape);
    hands.forEach((hand, i) => hand.setClawShape(shape, i ? 'L' : 'R'));
    const mesh = view.addBonedMesh(crabBodyMesh(buildCrabMesh(), scale), rig.bones);
    (mesh.material as ShaderMaterial).uniforms.uCrabSoft.value.set(.14, .66, .81, .63);
    view.removeBonedMesh(this.mesh);
    this.mesh = mesh;
    this.shared.changed();
    this.notice('脱皮した！　殻が固まるまで休もう');
  }

  private living(dt: number, input: Controls) {
    const { growth, crab, eat, rig, hands } = this;
    this.eating = input.eat && !input.focus;
    if (input.molt && !this.molting) this.molt();
    this.molting = input.molt;
    if (growth.soft > 0) {
      growth.paused = crab.region === 'drain' || crab.region === 'return' || crab.region === 'sump';
      growth.update(dt);
      growthMultipliers(growth, growth.size, crab.bodyGrowth,this.visitor?.abilities,rearSupportOf(this.visitor?.lost??[]));
      this.shared.moved();
    }
    if (this.editable && growth.juv > 0 && crab.grounded && crab.speed < .05 && crab.region === 'tank' && eat.phase === 'idle') {
      eat.nutrition.add('algae', JUV_TUNE.graze*dt);
      this.shared.moved();
    }
    Object.assign(rig.feed, { side: eat.side === 'R' ? -1 : eat.side === 'L' ? 1 : 0,
      w: eat.feedW, push: eat.push, twist: eat.twist, mouth: eat.mouth, palp: eat.palp });
    hands.forEach((hand,i) => {
      hand.feeding = eat.side === (i ? 'L' : 'R') && eat.feedW > .02;
      this.prey[i].subdued = this.freshHands[i].subdued = hand.feeding;
      if (hand.holding && hand.holding.holders === 1) hand.holding.eating = hand.feeding && eat.feedW > .3;
    });
  }

  tips() {
    if (!this.editable || !this.focus.on || this.focus.w < .95) return [];
    return this.hands.flatMap((hand,i) => hand.held || hand.disabled ? [] : [{
      p: i ? this.rig.pinchL : this.rig.pinch, r: this.crab.shape.pressRadius[i ? 'L' : 'R'],
      skip: (hand.state === 'closing' ? hand.target : null) ?? hand.justReleased,
    }]);
  }

  get blocker() { return blocker(this.crab); }
  get threat() {
    const c = this.crab;
    return { x: c.x, y: c.y + c.radius, z: c.z, speed: c.speed,
      display: this.rig.display, concealment: this.ability.concealment };
  }
  get sharing() {
    return this.hands.find(hand => hand.holding && hand.partners.some(h => h.holding === hand.holding))?.holding;
  }

  // Run the second controller in the same tick. Restore the shared collision query parameters
  // before the host or any NPC can make another query.
  before(dt: number, input: Controls, requests: HoldReq[]) {
    const { world, props, mergeTow, machines } = this.shared;
    const { crab: c, camera, rig, hands: [r, l] } = this;
    const oldRadius = world.contactRadius, oldHole = world.dig.radiusScale;
    const skip = props.skipHeld;
    try {
      if (!this.editable) input = { ...input, left:false, right:false, work:false, eat:false, show:false, bury:false, molt:false, action:0 };
      if (input.camera > this.cameraRequest) {
        const turns = (input.camera-this.cameraRequest)%3;
        this.cameraRequest = input.camera;
        if (!input.focus) for (let i=0; i<turns; i++) camera.toggle(c);
      }
      const changedMode = this.focus.on !== input.focus;
      if (changedMode) {
        if (input.focus) this.eat.reset();
        this.focus.set(input.focus);
        if (!input.focus) r.squeeze = l.squeeze = 1;
      }
      this.living(dt, input);
      const drag = { dragDX: input.dx, dragDY: input.dy, wheel: input.zoom };
      this.focus.update(dt,
        { ...emptyCtl(), mx: input.rx, my: input.ry, roll: input.rollR, lift: input.liftR, close: +input.right },
        { ...emptyCtl(), mx: input.x, my: input.y, roll: input.rollL, lift: input.liftL, close: +input.left }, drag);
      if (input.focus && !c.climbing) c.heading += this.focus.bodyTurn * dt;
      world.contactRadius = c.radius;
      world.dig.radiusScale = this.hole;
      props.skipHeld = true;
      c.tool = input.fill ? 'fill' : 'dig';
      c.digRight = !r.disabled && !r.held;
      c.digLeft = !l.disabled && !l.held;
      rig.lifting = !input.focus && input.work && !!r.held && !!l.held;
      rig.liftStrain = Math.max(r.strain, l.strain);
      this.busy = input.focus || this.eating || input.work || input.right || input.left || r.busy || l.busy;
      rig.displayTarget = input.show && !this.busy ? 1 : 0;
      const moving = Math.hypot(input.x, input.y) > .05 && !input.focus;
      const ctx: AbilityContext = {
        props, freeL: !input.left && !l.busy, freeR: !input.right && !r.busy, right: r.holding,
        stopped: this.eating, jump: input.jump, dig: input.work && !input.fill && !input.focus && !this.eating,
        graze: amount => { this.eat.nutrition.add('algae', amount); this.shared.changed(); },
      };
      let swim = false;
      // Use the species implementation, without mounting its local keyboard or lab UI.
      if (this.model) {
        if (input.show && !this.showing) this.ability.toggle();
        if (!input.show) this.ability.active = false;
        if (input.bury && !this.burying) this.ability.sand();
        if (!input.bury) this.ability.bury = false;
        swim = this.model.prepare(dt, c, rig, this.limbs, world, this.busy, input.show, moving, ctx);
      } else if (ctx.dig || this.ability.flipping) this.ability.update(dt,c,rig,this.limbs,world,this.busy,moving,ctx);
      if (input.show && !this.showing && !this.busy) this.shared.greet(c);
      this.showing = input.show;
      this.burying = input.bury;
      const near = (input.right ? r.near : null)?.at ?? (input.left ? l.near : null)?.at;
      const aiming = Math.hypot(input.aimX, input.aimY) > .15;
      const target = near && !r.held && !l.held && !aiming ? { x: near[0], z: near[2] } : null;
      const aim = (hand: GrabSystem, on: boolean, side: number) => {
        hand.aiming = aiming;
        const p = hand.near?.at;
        if (!p || aiming || hand.held || !on) return { x: input.aimX, y: input.aimY };
        const lateral = -(p[0]-c.x)*Math.cos(c.heading) + (p[2]-c.z)*Math.sin(c.heading);
        const k = Math.min(CLAW_TUNE.snap, 1.5);
        return { x: clamp(k*(lateral-.06*side)/.13, -1, 1), y: clamp(k*(p[1]-c.y-.33)/.12, -1, 1) };
      };
      Object.assign(rig.armAim, aim(r, input.right, 1));
      rig.armAimL = aim(l, input.left, -1);
      if (machines) {
        if (this.editable) this.operate(machines, dt, input.action);
        const ride = c.grounded ? props.fieldAt([c.x,c.y,c.z], .1) : null;
        const driver = ride && machines.group(ride);
        const steer = this.editable && !input.focus && driver?.direction && driver.wheels.length ? input.x : 0;
        this.rider = { ride, steer, mass: .85*(c.radius/.24)**3 };
      }
      const [ax,az] = this.focus.bodyMove, co = Math.cos(camera.yaw), si = Math.sin(camera.yaw);
      const move = input.focus ? { x: ax*co-az*si, y: -ax*si-az*co } : { x: this.rider?.steer ? 0 : input.x, y: input.y };
      c.update(dt, { move, cameraYaw: camera.yaw, run: !input.focus && input.run,
        jumpHeld: !input.focus && (input.jump || swim), dig: !input.focus && !input.eat && input.work && (c.digRight || c.digLeft), digAim: { x: input.aimX, y: input.aimY },
        face: input.focus ? { x: c.x + Math.sin(c.heading), z: c.z + Math.cos(c.heading) } : target, tow: mergeTow(r.bodyTow, l.bodyTow), lead: true, support: rig.feet?.support });
      for (const event of c.drainEvents()) this.cue(event.kind);
      if (c.speed > .05) this.shared.moved();
      camera.update(dt, drag, c);
      this.pose();
      rig.update(dt, c);
      props.skipHeld = false;
      for (const g of this.freshHands) { g.crab.x = c.x; g.crab.z = c.z; }
      this.requests = [r.pre(dt, input.right, c, rig), l.pre(dt, input.left, c, rig.left)];
      for (const req of this.requests) if (req) requests.push(req);
      const rear = this.editable && this.ability.rearGrip(c,dt);
      if (rear) requests.push(rear);
      this.ride = fieldRider(world, props, c, dt, rig.feet ?? undefined);
    } finally {
      world.contactRadius = oldRadius;
      world.dig.radiusScale = oldHole;
      props.skipHeld = skip;
    }
  }

  private pose() {
    Object.assign(this.rig.grip, this.hands[0].rigGrip());
    Object.assign(this.rig.gripL, this.hands[1].rigGrip());
  }

  crush(requests: HoldReq[], fractures: FractureSystem) {
    return this.editable ? this.ability.crush(this.crab, this.rig, this.requests[0], requests, fractures, this.shared.props) : null;
  }

  // FractureSystem transfers up to two grips. Do not strand a third hand, or
  // enable cutting an unrelated object just because the other player is focused.
  cutting(requests: HoldReq[], forces: HoldRes[], hostFocus: boolean) {
    const focused = new Set(requests.filter(r => {
      const owner = this.shared.members.find(p => p.owner(r));
      return owner ? owner.focus.on && owner.focus.w > .95 : hostFocus;
    }).map(r => r.prop));
    const selected = requests.filter(r => focused.has(r.prop) && r.prop.holders <= 2);
    return { holds: selected, forces: selected.map(r => forces[requests.indexOf(r)]) };
  }

  owner(req: HoldReq) {
    return this.hands[this.requests.indexOf(req)];
  }

  after(dt: number, requests: HoldReq[], results: HoldRes[]) {
    const { crab: c, rig } = this;
    const carried = this.ride?.();
    for (const [i, hand] of this.hands.entries()) {
      const req = this.requests[i];
      hand.post(dt, c, i ? rig.left : rig, req ? results[requests.indexOf(req)] : { force: [0,0,0], stretch: 0 });
      if (hand.drainEvents().length || hand.held) this.shared.moved();
    }
    if (this.visitor) {
      const dist = Math.min(30,Math.max(0,c.speed))*dt;
      this.earned.seconds += dt;
      this.earned[c.climbing?'climb':c.submerged?'swim':'walk'] += dist;
      if (this.hands.some(h=>h.held)) this.earned.carried += dist;
      FOOD_KINDS.forEach((k,i)=>this.earned.food[i]=this.eat.nutrition.byKind[k]);
    }
    if (this.eating || this.eat.phase !== 'idle') {
      this.eat.update(dt, this.eating, this.hands.map((hand,i) => ({
        side: i ? 'L' : 'R', target: this.shared.meal(hand, this.prey[i]),
      })), c.bodyGrowth);
      for (const event of this.eat.drainEvents()) {
        if (event.kind === 'bite' || event.kind === 'finish') { this.cue(event.kind); this.shared.changed(); }
        if (event.kind === 'refuse') this.notice(event.why === 'lively' ? '暴れている間は待とう' : '今は食べられません');
      }
    }
    this.pose();
    if (carried) rig.update(0, c);
    else rig.reaimGrip();
    this.model?.finish(dt, c, rig, this.busy);
    const size = (this.model?.scale ?? baseCreatureSize('sawagani')) * this.growth.size;
    rig.updateDisplay(c, size, c.bodyGrowth.armL, c.bodyGrowth.armR, !this.busy);
    if (this.ability.signal > 0) {
      rig.display.power = Math.max(rig.display.power, Math.min(1,this.ability.signal*c.bodyGrowth.armR));
      rig.display.size = size*1.55;
      rig.display.heading = c.heading;
    }
    if (this.lostMask) for (let i=0;i<25;i++) if (this.lostMask & (1<<i)) rig.bones[i]?.makeScale(0,0,0);
    this.mesh.matrix.copy(rig.root);
    this.mesh.matrixWorld.copy(rig.root);
  }

  dispose() {
    this.ability.unload();
    for (const hand of this.hands) hand.release();
    for (const other of this.hands[0].partners)
      other.partners = other.partners.filter(h => !this.hands.includes(h));
    this.shared.view.removeBonedMesh(this.mesh);
  }
}
