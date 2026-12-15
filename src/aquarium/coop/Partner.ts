import type { Mesh, ShaderMaterial } from 'three';
import { clamp } from '../../core/math';
import { AquaCamera } from '../AquaCamera';
import { LifeGrab } from '../AquaCatch';
import { baseCreatureSize, CREATURE_SCALE } from '../AquaCreatureSize';
import { fieldRider } from '../AquaFieldBodies';
import { FlexGrip } from '../AquaFlex';
import { FreshGrab, type FreshLife } from '../AquaFresh';
import { CLAW_TUNE, GrabSystem, type GrabCreature, type HoldReq, type HoldRes, type Prop, type PropSystem, type Tow } from '../AquaGrab';
import { growthMultipliers, growthSize, JUV_TUNE } from '../AquaGrowth';
import type { AquaLife } from '../AquaLife';
import { Limbs } from '../AquaLimbs';
import { buildCrabMesh } from '../AquariumBuild';
import type { AquariumRenderer } from '../AquariumRenderer';
import type { AquariumWorld } from '../AquariumWorld';
import { CrabController } from '../CrabController';
import { CrabRig } from '../CrabRig';
import { scaledLegacyShape } from '../crabModel';
import { crabBodyMesh } from '../CrabBodyGeometry';
import type { playable } from '../crabLab/Playable';
import type { Body, Controls } from './Link';
import type { MachineSystem, Operator, Choice } from '../MachineSystem';
import { benchMode, machineStart } from '../MachineBench';

interface Shared {
  world: AquariumWorld;
  view: AquariumRenderer;
  props: PropSystem;
  life: AquaLife;
  fresh: FreshLife;
  host: CrabController;
  hands: GrabSystem[];
  fixtures: GrabCreature[];
  machines: MachineSystem | null;
  mergeTow: (a: Tow | null, b: Tow | null) => Tow | null;
  moved: () => void;
}

// Use an existing saved rod. Never move the prop, reset the pile or detach a claw to make the example work.
export function besideRod(c: CrabController, camera: AquaCamera, rod: Prop, side: -1 | 1) {
  c.teleport(rod.p[0] - side * .28, rod.p[2] - .37, rod.p[1] + .04);
  c.heading = 0;
  camera.frameSubject(c, 2.45, 1.02);
}

const blocker = (c: CrabController) => ({ x: c.x, y: c.y + c.radius, z: c.z, r: c.radius });

export class Partner {
  readonly crab: CrabController;
  readonly camera: AquaCamera;
  readonly rig: CrabRig;
  readonly hands: GrabSystem[];
  readonly mesh: Mesh;
  private readonly limbs = new Limbs();
  private readonly freshHands: FreshGrab[];
  private readonly hole: number;
  private ride: ReturnType<typeof fieldRider> = null;
  private requests: (HoldReq | null)[] = [];
  private busy = false;
  private selection?: Choice;
  private ticket = 0;
  private more = false;
  private refresh = 0;
  rider?: { ride: Prop | null; mass: number; steer: number };

  get prompt() {
    return this.selection && { ticket: this.ticket, label: this.selection.label, more: this.more };
  }

  // The guest can select only the current on-screen option. MachineSystem checks
  // the actual claw contents, assembly revision, range and fit before committing.
  private operate(system: MachineSystem, dt: number, action: number) {
    const c = this.crab;
    const actor: Operator = { id: 'visitor', at: [c.x,c.y+c.radius,c.z], radius: c.radius,
      hands: this.hands.map(h => h.holding), other: blocker(this.shared.host) };
    const use = !!this.selection && Math.abs(action) === this.ticket;
    this.refresh -= dt;
    if (this.refresh > 0 && !use) return;
    this.refresh = .1;
    if (use && action > 0 && system.apply(actor, this.selection!.command)) this.shared.moved();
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
  }

  constructor(private readonly shared: Shared, readonly body: Body, private readonly model: Awaited<ReturnType<typeof playable>>,
    rod: Prop | null, sand: number) {
    const { world, view, props, host, hands, life, fresh } = shared;
    const stage = { molts: body === 'large' ? 3 : 0, soft: 0, juv: body === 'young' ? 2 : 0 };
    const size = growthSize(stage);
    const scale = baseCreatureSize('sawagani') * size;
    this.hole = stage.juv ? Math.pow(size, JUV_TUNE.holePow) : 1;
    const shape = model ? model.shape(model.scale, {}) : scaledLegacyShape(scale);
    const c = this.crab = new CrabController(world, shape);
    c.bodyGrowth = growthMultipliers(stage, size);
    c.abilities = { landJump: false, sandBridge: false };
    if (model) {
      this.limbs.supportRows = model.support;
      this.limbs.applyMul();
    }
    c.limbGrowth = this.limbs.mul;
    c.sandHeld = sand;
    c.sandElsewhere = () => host.sandElsewhere() - c.sandHeld + host.sandHeld;
    c.fillBlockers = () => [blocker(host), ...host.fillBlockers().filter(b => b.x !== c.x || b.z !== c.z || b.r !== c.radius)];
    const rig = this.rig = new CrabRig(shape);
    rig.attachFeet(world);
    const camera = this.camera = new AquaCamera(world);
    const [mx,my,mz] = machineStart;
    if (shared.machines && benchMode === 'car' && Math.hypot(host.x-mx,host.z-mz) < .2 &&
        world.contactSolid(mx-.68,my+c.radius,mz-.5) > .9*c.radius) {
      c.teleport(mx-.68, mz-.5, my);
      c.heading = Math.PI;
      camera.frameSubject(c, 3.8, .85);
    } else if (rod && Math.hypot(host.x - rod.p[0] - .28, host.z - rod.p[2] + .37) < .12) {
      besideRod(c, camera, rod, 1);
    } else {
      // Rejoin near the host, checking headroom on slopes and under roofs.
      let found = false;
      for (let i = 0; i < 12; i++) {
        const a = host.heading + Math.PI/2 + i * Math.PI/6;
        const d = host.radius + c.radius + .18;
        const x = host.x + d * Math.sin(a), z = host.z + d * Math.cos(a);
        const y = world.contactSurfaceBelow(x, host.y + host.radius, z) + .02;
        if (Math.abs(y-host.y) > .62 || world.contactSolid(x, y+c.radius, z) < .93*c.radius) continue;
        c.teleport(x, z, y);
        found = true;
        break;
      }
      if (!found) c.teleport(world.spawn.x, world.spawn.z);
      c.heading = host.heading;
      camera.placeBehind(c);
    }
    this.mesh = view.addBonedMesh(model?.mesh() ?? crabBodyMesh(buildCrabMesh(), scale), rig.bones);
    if (!model) (this.mesh.material as ShaderMaterial).uniforms.uCrabSoft.value.set(.14, .66, .81, .63);
    const prey = hands.map(() => new LifeGrab(life, world, () => model?.mm ?? CREATURE_SCALE.sawagani.mm * size));
    prey[0].partner = prey[1];
    prey[1].partner = prey[0];
    this.freshHands = hands.map(() => new FreshGrab(fresh));
    this.hands = hands.map((source, i) => {
      const hand = new GrabSystem(world, props);
      hand.setClawShape(shape, i ? 'L' : 'R');
      hand.partners = hands;
      hand.ghosts = source.ghosts;
      hand.promote = source.promote;
      hand.creatures.push(...shared.fixtures, prey[i], this.freshHands[i]);
      // Both ends of a line are independent grip sites. Never run the rope solver twice.
      for (const h of hands) for (const g of h.creatures) if (g instanceof FlexGrip) hand.creatures.push(g);
      return hand;
    });
    const [r, l] = this.hands;
    r.other = l;
    l.other = r;
    for (const hand of hands) hand.partners = this.hands;
  }

  get blocker() { return blocker(this.crab); }
  get threat() {
    const c = this.crab;
    return { x: c.x, y: c.y + c.radius, z: c.z, speed: c.speed };
  }
  get sharing() {
    return this.hands.find(hand => hand.holding && this.shared.hands.some(h => h.holding === hand.holding))?.holding;
  }

  // Run the second controller in the same tick. Restore the shared collision query parameters
  // before the host or any NPC can make another query.
  before(dt: number, input: Controls, requests: HoldReq[]) {
    const { world, props, mergeTow, machines } = this.shared;
    const { crab: c, camera, rig, hands: [r, l] } = this;
    const oldRadius = world.contactRadius, oldHole = world.dig.radiusScale;
    const skip = props.skipHeld;
    try {
      world.contactRadius = c.radius;
      world.dig.radiusScale = this.hole;
      props.skipHeld = true;
      c.tool = input.fill ? 'fill' : 'dig';
      c.digRight = !r.held;
      c.digLeft = !l.held;
      rig.lifting = input.work && !!r.held && !!l.held;
      rig.liftStrain = Math.max(r.strain, l.strain);
      this.busy = input.work || input.right || input.left || r.busy || l.busy;
      this.model?.prepare(dt, c, rig, this.limbs, world, this.busy, false, !!(input.x || input.y));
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
        this.operate(machines, dt, input.action);
        const ride = c.grounded ? props.fieldAt([c.x,c.y,c.z], .1) : null;
        const driver = ride && machines.group(ride);
        const steer = driver?.direction && driver.wheels.length ? input.x : 0;
        this.rider = { ride, steer, mass: .85*(c.radius/.24)**3 };
      }
      c.update(dt, { move: { x: this.rider?.steer ? 0 : input.x, y: input.y }, cameraYaw: camera.yaw, run: input.run,
        jumpHeld: input.jump, dig: input.work && (c.digRight || c.digLeft), digAim: { x: input.aimX, y: input.aimY },
        face: target, tow: mergeTow(r.bodyTow, l.bodyTow), lead: true, support: rig.feet?.support });
      c.drainEvents();
      camera.update(dt, { dragDX: input.dx, dragDY: input.dy, wheel: input.zoom }, c);
      this.pose();
      rig.update(dt, c);
      props.skipHeld = false;
      for (const g of this.freshHands) { g.crab.x = c.x; g.crab.z = c.z; }
      this.requests = [r.pre(dt, input.right, c, rig), l.pre(dt, input.left, c, rig.left)];
      for (const req of this.requests) if (req) requests.push(req);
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
    this.pose();
    if (carried) rig.update(0, c);
    else rig.reaimGrip();
    this.model?.finish(dt, c, rig, this.busy);
    this.mesh.matrix.copy(rig.root);
    this.mesh.matrixWorld.copy(rig.root);
  }

  dispose() {
    for (const hand of this.hands) hand.release();
    for (const hand of this.shared.hands) hand.partners = [];
    this.shared.view.removeBonedMesh(this.mesh);
  }
}
