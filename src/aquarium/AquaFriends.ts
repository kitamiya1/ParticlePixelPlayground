import { tend, type Garden } from './HabitatLife';
import { sociable, markTrail } from './AquaHeritage';
import { NPC_TUNE, ORDERS, type CrabOrder, type Lineage, type NpcCrab } from './AquaLineage';
import { FILL, SAND } from './AquariumDig';
import { bracing, guardArm } from './AquaDuel';
import { crayClawId, type Crayfish } from './AquaCrayfish';
import { FriendGrip } from './FriendGrip';
import { closeness, readFriends, type Friendship } from './Friendship';
import { addTotal, clawWork, eachPeriod, type LifeEnvironment } from './AquaLifeRecord';
import type { Prop, GrabSystem, PropSystem } from './AquaGrab';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import type { Equip } from './AquaEquip';
import type { Choice, MachineSystem, Operator } from './MachineSystem';
import type { DiscoveryTracker } from './AquariumSpots';
import type { BuddySystem } from './AquaBuddy';
import type { WormSystem } from './AquaWorm';

export const FRIEND_TUNE = { greet: 1.65, work: 2.6, search: 3.5, warning: 4.5 };
type Point = { x:number; y:number; z:number };
type Context = {
  lineage: Lineage; world: AquariumWorld; player: CrabController; props: PropSystem;
  host: GrabSystem[]; guest: () => GrabSystem[] | undefined;
  machines: MachineSystem | null; equip: Pick<Equip, 'joints'>;
  tracker: DiscoveryTracker; buddy: BuddySystem; worms: WormSystem;
  found?:()=>void;
  toast: (s:string) => void; dirty: () => void; recording: () => boolean; life: LifeEnvironment;
  allowed: () => boolean; home: () => boolean; foe: () => Crayfish | null;
};
const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const at = (p: readonly number[]) => ({x:p[0],y:p[1],z:p[2]});
type Role = 'garden' | 'rescue' | 'guard' | 'seek' | 'pedal' | 'dig' | 'fill' | 'place' | 'carry';
type Task = {
  n:NpcCrab; version:number; role:Role; time:number; strokes:number; goal?:Point; found?:Prop;
  edits:number;
  leaveGarden?:()=>void;
  alert?: boolean;
  contact?: boolean;
};
const labels: Record<Role,string> = { garden:'株と稚エビの世話',rescue:'救助に同行', guard:'見張り',seek:'探し物',pedal:'踏み板へ',dig:'掘る',fill:'盛る',place:'目印へ',carry:'挟みに行く' };

export class AquaFriends {
  readonly bonds = new Map<string,Friendship>();
  readonly tasks = new Map<string,Task>();
  private wave = new Map<NpcCrab,number>();
  private visitorWave = new Map<NpcCrab,Point>();
  private leader: string;
  private clock = 0;
  grip?: FriendGrip;
  trail?: { point: number[]; label:string; time:number };

  constructor(readonly d: Context, saved?: Friendship[]) {
    for (const b of saved ?? []) this.bonds.set(b.id,{...b});
    this.leader = d.lineage.activeId;
  }

  save() {
    return readFriends([...this.bonds.values()], this.d.lineage.recs.filter(c=>!c.test));
  }

  // 先回りで未発見の場所を開放しない。実際に両方が訪れた場所だけを覚える。
  private remember(n:NpcCrab,b:Friendship) {
    const {tracker}=this.d;
    const spot=tracker.current;
    if (!spot || !tracker.visited.has(spot.id) || b.places?.includes(spot.id) ||
        tracker.locate(n.x,n.y+n.radius,n.z)?.id!==spot.id) return;
    const places=b.places??=[];
    places.push(spot.id);
    if (places.length>12) places.shift();
    this.d.dirty();
  }

  get canSniff() {
    const b=this.d.buddy;
    return this.available && !b.absent && b.found && b.mode==='follow' && distance(b,this.d.player)<2;
  }

  sniff() {
    if (!this.canSniff) return;
    const {buddy, worms, toast}=this.d;
    let best=FRIEND_TUNE.search, mouth:number[]|undefined;
    for (const w of worms.worms) {
      if (w.absent || !w.anchored || w.life==='dead') continue;
      const p=w.mouth, d=distance(buddy,at(p));
      if (d<best) { best=d; mouth=p; }
    }
    if (!mouth) return toast('近くに巣穴の気配はないみたい');
    this.trail={point:mouth,label:'砂の下に気配',time:7};
    toast('スナモグリが砂の動きに気付いた');
  }

  npc(id:string) { return id==='mate' ? this.d.lineage.mate : this.d.lineage.npcs.get(id); }
  name(n:NpcCrab) { return n.id==='mate' ? '青いサワガニ' : this.d.lineage.nameOf(n.id) ?? n.id; }
  get roster() {
    const l=this.d.lineage;
    return l.mate ? [l.mate,...l.npcs.values()] : [...l.npcs.values()];
  }
  sameTank(n:NpcCrab) {
    const {world,player}=this.d,t=world.tanks;
    return !t || t.at(n.x,n.y+n.radius,n.z)===t.at(player.x,player.y+player.radius,player.z);
  }
  preferred(id:string) {
    const previous=this.npc(id);
    if(previous && (this.tasks.has(id) || this.sameTank(previous) && this.near(previous)))return previous;
    const p=this.d.player;
    let nearest:NpcCrab|undefined,best=Infinity;
    for(const n of this.roster) {
      if(!this.sameTank(n))continue;
      const gap=distance(n,p)-n.radius;
      if(gap<best){nearest=n;best=gap;}
    }
    return nearest??previous;
  }
  get available() { return this.d.allowed() && (this.d.home() || this.d.lineage.mate?.practiceFloor !== undefined); }
  near(n:NpcCrab, r=FRIEND_TUNE.work) { return distance(n,this.d.player) <= r; }
  private life(n:NpcCrab) {
    const rec=this.d.lineage.rec(n.id);
    return rec && !rec.test && this.d.recording() ? rec.life : undefined;
  }
  traits(n:NpcCrab) {
    const social = sociable(n.id);
    const c=n.ctrl;
    const skill = c.bodyGrowth.paddle?'遊泳脚で追い込み':n.species?.id==='soldier'||n.species?.id==='fiddler'?'株の世話':
      n.species?.id==='box'||n.species?.id==='sponge'?'稚エビの守り':c.abilities.sandBridge ? '固め砂' : c.bodyGrowth.armL+c.bodyGrowth.armR>2.1 ? '力もち' : n.size<.9 ? '小回り' : '散歩好き';
    return { social, text: (social?'人なつこい':'慎重')+'・'+skill+'・鋏'+(+c.digLeft + +c.digRight)+'本' };
  }
  state(n:NpcCrab) {
    const t=this.tasks.get(n.id);
    if (n.mode==='shy') return '避難中';
    if (!t) return ORDERS[n.order];
    if (t.role==='rescue' && t.alert) return t.contact?'鋏を押さえ中':'救助へ';
    if (t.role==='guard' && t.alert) return '外敵に注意';
    if (t.role==='carry' && this.grip?.held) return this.grip.brace ? '押さえ中' : this.grip.target.holders>1 ? '一緒に運搬中' : '運搬中';
    if (t.found) return t.found.name+'を発見';
    return labels[t.role];
  }
  private ready(n:NpcCrab) {
    if (!this.available || !this.sameTank(n) || this.npc(n.id)!==n || n.mode==='shy') return false;
    const f=this.d.foe();
    return !f || distance(n,f)>NPC_TUNE.foeR;
  }

  // Respond to a nearby visitor without changing the host's bonds or interrupting a task.
  greetVisitor(at:Point) {
    for (const id of this.bonds.keys()) {
      const n = this.npc(id);
      if (!n || this.tasks.has(id) || this.wave.has(n) || n.mode==='shy' || distance(n,at)>FRIEND_TUNE.greet) continue;
      this.visitorWave.set(n,{x:at.x,y:at.y,z:at.z});
      this.wave.set(n,1.6);
    }
  }

  inReach(n:NpcCrab) {
    return this.near(n,FRIEND_TUNE.greet+n.radius+this.d.player.radius) && this.sameTank(n);
  }

  greet(n:NpcCrab) {
    if (!this.ready(n) || !this.inReach(n)) return this.d.toast('近くまでゆっくり歩いてみよう');
    if (this.wave.has(n) || this.grip?.n===n || this.tasks.has(n.id)) return;
    let b=this.bonds.get(n.id);
    const first=!b;
    if (!b) {
      b={id:n.id,together:0,waves:0,carries:0,scoops:0,finds:0};
      this.bonds.set(n.id,b);
    }
    b.waves++;
    this.wave.set(n,1.6);
    this.d.dirty();
    this.d.toast(this.name(n)+(first?'と顔なじみになった。もう呼べるよ':b.together>=45?'が両手を振り返した':'がこちらを向いた'));
  }

  private stop(n:NpcCrab) {
    if (this.grip?.n===n) {
      this.grip.release();
      this.grip=undefined;
    }
    this.wave.delete(n);
    this.visitorWave.delete(n);
    if (n.assistingRescue) {
      n.assistingRescue=false;
      for (const arm of [n.rig.grip,n.rig.gripL]) Object.assign(arm,{on:false,close:0,target:null});
    }
    n.rig.displayTarget=0;
    n.assist=undefined;
    this.tasks.get(n.id)?.leaveGarden?.();
    this.tasks.delete(n.id);
  }

  order(n:NpcCrab, order:CrabOrder) {
    if (!this.bonds.has(n.id) || this.npc(n.id)!==n) return;
    if (order!=='free' && order!=='stay' && !this.ready(n)) return this.d.toast('同じ水槽で落ち着いたら呼んでね');
    this.stop(n);
    n.direct(order);
    this.d.toast(this.name(n)+'・'+ORDERS[order]);
  }

  relax() {
    for (const n of this.roster) if (this.bonds.has(n.id)) {
      this.stop(n);
      n.direct('free');
    }
  }

  private task(n:NpcCrab,role:Role,goal?:Point) {
    this.stop(n);
    n.direct('stay');
    const task:Task={n,role,version:n.orderVersion,time:0,strokes:n.ctrl.digStrokes,goal,edits:this.digCount(n)};
    this.tasks.set(n.id,task);
    return task;
  }

  get cargo() { return this.d.host[0].holding ?? this.d.host[1].holding; }
  get pedal() {
    for (const joint of this.d.equip.joints.values()) if (joint.kind==='pedalBin' && joint.press) return at(joint.press.center);
  }
  private operator(n:NpcCrab): Operator {
    return { id:'friend-'+n.id, at:[n.x,n.y+n.radius,n.z], radius:n.radius, hands:[] };
  }
  power(n:NpcCrab) {
    return this.d.machines?.choices(this.operator(n)).find(o=>o.command.action==='power');
  }
  switch(n:NpcCrab, choice:Choice) {
    if (!this.ready(n) || !this.bonds.has(n.id) || !this.near(n,6) || this.tasks.has(n.id) ||
        !this.canWork(n) || !this.d.machines?.apply(this.operator(n),choice.command))
      return this.d.toast('スイッチの近くで、もう一度確認してね');
    this.d.dirty();
    this.wave.set(n,.8);
    this.d.toast(this.name(n)+'・'+choice.label);
  }
  canWork(n:NpcCrab) {
    return (n.ctrl.digRight || n.ctrl.digLeft) && !this.d.lineage.eggOf(n.id);
  }

  tendGarden(n:NpcCrab,g:Garden,x:number,z:number) {
    if(!this.bonds.has(n.id) || !this.ready(n) || !this.canWork(n) || !this.near(n) || this.tasks.has(n.id))return false;
    const t=this.task(n,'garden',{x:n.x,y:n.y,z:n.z});
    const id=n.species?.id;
    const cultivate=id==='soldier' || id==='fiddler' || n.ctrl.abilities.sandBridge;
    const shelter=id==='box' || id==='sponge' || !sociable(n.id);
    t.leaveGarden=tend(g,{x,z,grow:cultivate?.9:.45,guard:shelter?.42:.22});
    return true;
  }

  ask(n:NpcCrab,role:Exclude<Role,'garden'>, target?:Prop) {
    if (role==='rescue' && this.bonds.has(n.id) && this.available && this.npc(n.id)===n &&
        this.canWork(n) && n.mode!=='shy' && this.grip?.n!==n && this.near(n,5)) {
      this.task(n,role);
      n.assistingRescue=true;
      return this.d.toast(this.name(n)+'が同行。挟まれたら相手の鋏を押さえるよ');
    }
    if (role==='rescue' || !this.bonds.has(n.id) || !this.ready(n)) return this.d.toast('今は手を休めよう');
    const {player:p,world,props,host,toast}=this.d;
    if (role==='guard') { this.task(n,role); return toast('ここで見張るよ。危なくなったら逃げるね'); }
    if (role==='place') { this.task(n,role,{x:p.x,y:p.y,z:p.z}); return toast('今立っている場所を覚えたよ。道をあけてね'); }
    if (!this.near(n)) return toast('もう少しそばで頼んでね');
    if (role==='seek') {
      const t=this.task(n,role);
      let best=FRIEND_TUNE.search;
      for (const prop of props.props) {
        if (prop.held || !['shell','snailShell','pellet','weed','molt'].includes(prop.kind)) continue;
        const d=distance(n,at(prop.p));
        if (d<best) { best=d; t.found=prop; }
      }
      if (!t.found) { this.stop(n); return toast('この辺りには落ちていないみたい'); }
      this.bonds.get(n.id)!.finds++;
      this.d.found?.();
      this.d.dirty();
      return toast(t.found.name+'を見つけたよ。拾うのは任せたよ');
    }
    if (!this.canWork(n)) return toast('卵を抱えている間や鋏が使えないときはお休み');
    if (role==='pedal') {
      const goal=this.pedal;
      if (!goal || distance(n,goal)>3) return toast('踏み板の近くで頼んでね');
      this.task(n,role,goal);
    } else if (role==='carry') {
      if (this.grip) return toast('先に運んでいる物を置いてね');
      if (!target || !host.some(h=>h.holding===target) || target.fixed || !props.props.includes(target))
        return toast('手伝ってほしい物を鋏で挟んでね');
      this.task(n,role);
      this.grip=new FriendGrip(n,target,world,props,p,host);
      this.grip.connect(this.d.guest());
      return toast(target.name+'を一緒に。挟むまでそのまま待ってね');
    } else {
      const c=n.ctrl;
      if (!this.d.home() || !c.grounded || (c.region!=='tank' && !world.tanks?.at(c.x,c.y+c.radius,c.z))) return toast('水槽の底に足をつけてね');
      if (role==='fill' && c.sandHeld<SAND.minPlace) return toast('この子の砂が足りないよ。ひとかき掘ってみよう');
      if (role==='dig' && c.sandHeld>=c.sandCap-1e-6) return toast('手持ちがいっぱい。砂を盛ってみよう');
      this.task(n,role,{x:n.x+Math.sin(p.heading), y:n.y, z:n.z+Math.cos(p.heading)});
      c.tool=role;
      c.fillBlockers=()=>[{x:p.x,y:p.y+p.radius,z:p.z,r:p.radius},...p.fillBlockers()];
      c.onSandWork=(kind,v,side,load=1)=>{
        const rec=this.d.lineage.rec(n.id);
        if (rec?.body) rec.body.sand=Math.max(0,c.sandHeld);
        const record=this.life(n);
        if (record) {
          const tank=this.d.world.tanks?.at(n.x,n.y+n.radius,n.z);
          markTrail(this.d.lineage.heritage,n.id,tank?'tank:'+tank.placement.id:'',kind,c,v);
          eachPeriod(record,a=>{ a[kind]+=v; if(side)addTotal(clawWork(a,side),'sand',v*load); });
          this.d.life.work(record,c,v*load*4);
        }
        this.bonds.get(n.id)!.scoops++;
        this.d.dirty();
      };
    }
  }

  private guide(t:Task) {
    const {n,goal:g}=t;
    if (!g) return;
    const dx=g.x-n.x,dz=g.z-n.z,l=Math.hypot(dx,dz);
    const k=Math.min(2,.5/Math.max(.01,l));
    if (l<.09 && Math.abs(n.y-g.y)<.38) {
      this.stop(n);
      this.d.toast(t.role==='place'?'ここで待っているよ':'踏み板に着いたよ');
    } else n.assist={face:g,move:{x:dx*k,y:-dz*k}};
  }

  // 担当を左右に分ける。空いている間は後ろを歩き、捕獲された時だけ鋏に向かう。
  private rescue(t:Task, foe:Crayfish|null, index:number, dt:number) {
    const n=t.n, p=this.d.player, w=this.d.world;
    const holds=foe?.claws.filter(k=>k.hold)??[];
    const claw=holds[index];
    const point=foe && claw ? foe.tipWorld(claw) : undefined;
    const side=index%2===0 ? 1 : -1;
    const x=point?.[0] ?? p.x-.64*Math.sin(p.heading)+side*.64*Math.cos(p.heading);
    const z=point?.[2] ?? p.z-.64*Math.cos(p.heading)-side*.64*Math.sin(p.heading);
    const dx=x-n.x,dz=z-n.z,d=Math.max(.001,Math.hypot(dx,dz));
    const speed=d<(point?n.radius*1.58:.32) ? 0 : Math.min(.94,d*1.4)/d;
    n.assist={face:{x,z},move:{x:dx*speed,y:-dz*speed}};
    t.alert=!!point;
    const left=n.ctrl.digLeft && (!n.ctrl.digRight || dx*Math.cos(n.ctrl.heading)-dz*Math.sin(n.ctrl.heading)>0);
    for (const arm of [n.rig.grip,n.rig.gripL]) Object.assign(arm,{on:false,close:0,target:null});
    if (!point || !foe || d>n.radius*3.3 || !foe.lineClear([n.x,n.y+n.radius,n.z],point)) {
      t.contact=false;
      return;
    }
    const arm=guardArm(n.ctrl,n.rig,left?'L':'R',bracing(n.ctrl,n.rig,w,dx/d,dz/d));
    if (!arm) return;
    const contact=Math.hypot(arm.tip[0]-x,arm.tip[1]-point[1],arm.tip[2]-z)<arm.reach+.11*foe.s;
    Object.assign(left?n.rig.gripL:n.rig.grip,{on:true,close:contact?.8:0,target:point});
    if (contact) {
      // 与える力は届いた腕の分だけ。外敵が緩めた瞬間に本人が引けば逃れやすい。
      foe.pinched(crayClawId(claw.side),9*arm.strength,dt);
      if (!t.contact) this.d.toast(this.name(n)+'が鋏を押さえた。今のうちに引こう');
      t.contact=true;
    }
  }

  before(dt:number) {
    if (dt<=0) return;
    if (this.trail && (this.trail.time-=dt)<=0) this.trail=undefined;
    if (!this.bonds.size && !this.tasks.size) return;
    const {lineage:l,player:p,world,toast}=this.d;
    const changed=this.leader!==l.activeId;
    this.leader=l.activeId;
    const foe=this.d.foe();
    let rescuer=0;
    for (const [id,t] of this.tasks) {
      const {n,role}=t;
      const physical=role==='rescue'||role==='dig'||role==='fill'||role==='carry'||role==='pedal';
      if (this.npc(id)!==n || n.orderVersion!==t.version || (role!=='garden' && (changed || !this.available)) ||
          (physical && !this.canWork(n)) || (role!=='rescue' && foe && distance(n,foe)<NPC_TUNE.foeR) || n.mode==='shy') {
        if (role==='guard' && foe && !t.alert) toast(this.name(n)+'がザリガニに気付いた！');
        this.stop(n);
        continue;
      }
      t.time+=dt;
      if (role==='garden') {
        if(!this.canWork(n) || !t.goal || distance(n,t.goal)>.8)this.stop(n);
        else n.rig.displayTarget=(t.time%5)<.75?.7:0;
      } else if (role==='rescue') {
        if (distance(n,p)>8) this.stop(n);
        else this.rescue(t,foe,rescuer++,dt);
      } else if (role==='guard') {
        const alert=!!foe && distance(n,foe)<FRIEND_TUNE.warning+(this.traits(n).social?0:.75);
        if (alert && !t.alert) toast(this.name(n)+'がザリガニに気付いた！');
        t.alert=alert;
        n.rig.displayTarget=alert?1:0;
        n.assist=alert && foe ? {face:foe}:undefined;
      } else if (role==='seek') {
        if (t.time>8 || !t.found || t.found.held || !this.d.props.props.includes(t.found)) this.stop(n);
        else n.assist={face:at(t.found.p)};
      } else if (role==='place'||role==='pedal') {
        if (t.time>14) { this.stop(n); toast('ここで待っているよ。通れる場所でまた呼んでね'); }
        else this.guide(t);
      } else if (role==='carry') {
        const g=this.grip!;
        if (g.lost || !this.d.props.props.includes(g.target) ||
            (!g.held && (t.time>6 || !this.d.host.some(h=>h.holding===g.target)))) {
          this.stop(n);
          toast('いったん待機。反対側に並んで、もう一度挟んでね');
        } else {
          g.connect(this.d.guest());
          g.plan();
        }
      } else if (n.ctrl.digStrokes!==t.strokes || t.time>1.5 || !this.near(n)) {
        this.stop(n);
      } else if (t.goal && t.time<.65) {
        n.assist={face:t.goal};
      } else if (!world.dig.measuring && !world.dig.auditing) {
        // A single stroke starts immediately. Aim before the first contact,
        // as the normal held input would after settling into the digging pose.
        t.edits=world.dig.count;
        n.ctrl.digPitch=role==='fill' ? FILL.pitch : -.48;
        n.assist={dig:true};
      } else n.assist=undefined;
    }
    for (const [n,time] of this.wave) {
      if (time<=dt || changed || this.npc(n.id)!==n || n.mode==='shy') {
        this.wave.delete(n); this.visitorWave.delete(n); n.assist=undefined; n.rig.displayTarget=0;
        continue;
      }
      n.assist={face:this.visitorWave.get(n)??p};
      n.rig.displayTarget=time>.9||time<.55?1:0;
      this.wave.set(n,time-dt);
    }
    this.clock+=dt;
    if (this.clock>=1) {
      this.clock-=1;
      for (const [id,b] of this.bonds) {
        const n=this.npc(id);
        if (!n || !this.available || !this.near(n,1.8)) continue;
        const before=closeness(b);
        b.together++;
        if (n.order==='follow' || n.order==='gather') this.remember(n,b);
        if (before!==closeness(b)) toast(this.name(n)+'と'+closeness(b)+'になった');
        if (b.together%15===0) this.d.dirty();
        if (b.together% (this.traits(n).social?27:43)===0 && n.mode==='idle' && !this.tasks.has(id)) this.wave.set(n,1.1);
      }
    }
  }

  private digCount(n:NpcCrab) {
    const w=this.d.world;
    return (w.tanks?.at(n.x,n.y+n.radius,n.z)?.world??w).dig.count;
  }

  afterMove() {
    for (const t of this.tasks.values()) {
      const {n}=t;
      if (n.orderVersion!==t.version || n.mode==='shy') this.stop(n);
      else if (n.ctrl.digStrokes!==t.strokes) {
        this.stop(n);
        this.d.dirty();
        this.d.toast(this.digCount(n)>t.edits ? 'ひとかきして、ひと休み' :
          t.role==='fill' ? '盛れる場所に向きを変えてみよう' : 'ここでは届かなかったよ');
      }
    }
  }

  recordCarry() {
    const g=this.grip!;
    if (g.moved && !g.counted) {
      g.counted=true;
      this.bonds.get(g.n.id)!.carries++;
      this.d.dirty();
    }
    return this.life(g.n);
  }
}
