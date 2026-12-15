import { GrabSystem, type HoldReq, type HoldRes, type Prop, type PropSystem } from './AquaGrab';
import { LifeTransport, type CrabLifeRecord } from './AquaLifeRecord';
import type { NpcCrab } from './AquaLineage';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';

// One extra spring, in the same batch as the human players. Never write a prop pose.
export class FriendGrip {
  readonly hand: GrabSystem;
  private readonly left: boolean;
  private readonly travel = new LifeTransport();
  private request: HoldReq | null = null;
  private joined: GrabSystem[] = [];
  private dx = 0;
  private dz = 0;
  private retry = 0;
  private caught = false;
  private facing = 0;
  private initial?: number[];
  moved = false;
  counted = false;
  brace = false;

  constructor(readonly n: NpcCrab, readonly target: Prop, world: AquariumWorld, props: PropSystem,
    private readonly leader: CrabController, private readonly host: GrabSystem[]) {
    const c = n.ctrl;
    const right = -(target.p[0]-c.x)*Math.cos(c.heading) + (target.p[2]-c.z)*Math.sin(c.heading);
    this.left = !c.digRight || (c.digLeft && right < 0);
    this.hand = new GrabSystem(world, props);
    this.hand.setClawShape(c.shape, this.left ? 'L' : 'R');
    this.hand.requestedProp = target;
  }

  get held() { return this.hand.holding === this.target; }
  get lost() { return this.caught && !this.held; }

  // Maintain existing host/guest associations through a join or disconnect.
  connect(guest?: GrabSystem[]) {
    if (this.joined.length === this.host.length + (guest?.length ?? 0) &&
        !guest?.some((h,i) => h !== this.joined[i+this.host.length]) && this.host[0].partners.includes(this.hand)) return;
    this.disconnect();
    this.joined = guest ? [...this.host, ...guest] : [...this.host];
    for (const h of this.joined) h.partners = [...h.partners, this.hand];
    this.hand.partners = this.joined;
  }

  private disconnect() {
    for (const h of this.joined) h.partners = h.partners.filter(other => other !== this.hand);
    this.joined = [];
  }

  private pose() {
    const rig = this.n.rig;
    Object.assign(this.left ? rig.gripL : rig.grip, this.hand.rigGrip());
  }

  plan() {
    const { n, hand, target, leader } = this;
    const [x,,z] = target.p;
    const dist = Math.hypot(n.x-x,n.z-z);
    let ax = x-n.x, az = z-n.z;
    if (this.held) {
      ax = this.brace ? 0 : leader.x+this.dx-n.x;
      az = this.brace ? 0 : leader.z+this.dz-n.z;
    } else if (dist < 1.65*n.radius + Math.min(.09,target.rb*.35)) ax = az = 0;
    const scale = Math.min(3.5, .68/Math.max(.001,Math.hypot(ax,az)));
    // Once both claws close, keep a steady shoulder direction. Turning towards
    // the moving centre of a rod feeds the spring back into the next turn.
    const face = this.held ? { x:n.x+Math.sin(this.facing), z:n.z+Math.cos(this.facing) } : {x,z};
    n.assist = { face, tow: hand.bodyTow, move: { x:ax*scale, y:-az*scale } };
    this.pose();
  }

  before(dt: number, requests: HoldReq[]) {
    const { n, hand, target } = this;
    const d = Math.hypot(target.p[0]-n.x,target.p[2]-n.z);
    // A fresh close can grasp gravel. After a miss, open before trying the same target again.
    this.retry -= dt;
    if (hand.state === 'empty' && this.retry <= 0) this.retry = .12;
    this.request = hand.pre(dt, this.held || (this.retry <= 0 && d < n.radius*2.25+target.rb), n.ctrl, this.left ? n.rig.left : n.rig);
    if (this.request) requests.push(this.request);
    if (this.held && !this.caught) {
      this.caught = true;
      this.facing = n.ctrl.heading;
      this.align();
      this.initial = [...target.p];
    }
  }

  align() {
    this.dx = this.n.x - this.leader.x;
    this.dz = this.n.z - this.leader.z;
  }

  owner(req: HoldReq) { return req === this.request ? this.hand : undefined; }

  after(dt: number, requests: HoldReq[], results: HoldRes[], record?: CrabLifeRecord) {
    const { n, hand, target } = this;
    hand.post(dt, n.ctrl, this.left ? n.rig.left : n.rig,
      this.request ? results[requests.indexOf(this.request)] : { force:[0,0,0], stretch:0 });
    hand.drainEvents();
    this.pose();
    n.rig.reaimGrip();
    n.syncPose();
    this.travel.update(record, this.left ? null : hand.holding, this.left ? hand.holding : null);
    const p = this.initial;
    if (p && this.held && Math.hypot(target.p[0]-p[0],target.p[1]-p[1],target.p[2]-p[2]) > .25) this.moved = true;
  }

  release() {
    this.disconnect();
    this.hand.release();
    this.pose();
    this.n.assist = undefined;
  }
}
