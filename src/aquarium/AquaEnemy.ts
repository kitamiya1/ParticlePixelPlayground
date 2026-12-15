// 外敵と部位欠損のつなぎ（2026-12-03）：アメリカザリガニ（AquaCrayfish・AquaCrayView）とプレイヤーの部位（AquaLimbs）を、
// main のカニ・鋏・物・描画へつなぐ。main は毎フレーム step（カニを動かす前：捕獲の力）→ after（カニを動かした後：体の押し合い・
// 切れた部位の物・見た目）を呼ぶ。
//
// - 捕獲：ザリガニのハサミが挟んだ部位と口の前のアンカーをばねでつなぎ、その力をカニへ（tug）。カニ自身の踏ん張り（driveCap = 引く力 ÷ 重さ）
//   を越える力ではカニは止められない＝大きさ・脚の数・柔らかさ・走る・岩をつかむ（FixedGrip の手応え）・挟み返し（把持力が落ちる）で決まる。
// - 部位：挟まれた部位の力を Limbs.applyLoad へ（取れたら物を残してザリガニが持ち帰る）。自切（T キー・スマホの「自切」・パッド）で
//   挟まれている部位を自分で切り離す。失った部位は描画（crabMiss）・接地 IK（CrabFeet.missing）・鋏（GrabSystem.disabled）から外す。

import * as THREE from 'three';
import { bracing, guardArm, intercepts, scent } from './AquaDuel';
import { clamp } from '../core/math';
import { CRAY_BODY, CRAY_LIMBS, CRAY_TUNE, CrayGrip, Crayfish, crayClawId, findShelter, type CrabPartId, type CrabSense, type CrayEvent } from './AquaCrayfish';
import type { Partner } from './coop/Partner';
import type { CombatEvent } from './AquaLifeRecord';
import { CrayRemains, type CraySave } from './AquaCrayRemains';
import type { TankPopulation } from './AquaPopulation';
import { CrayView } from './AquaCrayView';
import type { DebugDraw } from './AquaDebug';
import { type GrabSystem, type Prop, type PropSystem, type Tow } from './AquaGrab';
import { GROWTH_MUL } from './AquaGrowth';
import { LEG_IDS, LIMB_IDS, LIMB_LABEL, LIMB_MUL, LIMB_TUNE, legOf, LimbPieces, Limbs, type LimbId } from './AquaLimbs';
import type { AquariumRenderer, PalSpec } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import type { CrabRig } from './CrabRig';
import { LEGACY_SHAPE, legBone, type CrabShape } from './crabModel';

/** プレイヤーの体の重さ（AquaGrab の CRAB_MASS と同じ。大きさの 2 乗を掛ける） */
const CRAB_MASS = 0.85;

/** 部位のボーンの印（AquariumRenderer.crabMiss・抜け殻の miss・切れた部位の描画） */
export function limbMask(id: LimbId): number {
  const l = legOf(id);
  if (l) return (1 << legBone(l.sx, l.i, false)) | (1 << legBone(l.sx, l.i, true));
  return id === 'clawL' ? 0b1110 : 0b1110000;
}

export interface EnemyDeps {
  world: AquariumWorld;
  view: AquariumRenderer;
  crab: CrabController;
  rig: CrabRig;
  props: PropSystem;
  light: (x:number,y:number,z:number)=>number;
  pellets: Prop[];
  eatPellet: (p:Prop)=>void;
  /** 右（grab）・左（grabL）の鋏 */
  grabR: GrabSystem;
  grabL: GrabSystem;
  shape: () => CrabShape;
  /** ソフトシェルの柔らかさ（0..1）・体の大きさ（倍率） */
  soft: () => number;
  size: () => number;
  toast: (msg: string) => void;
  sound: (kind: 'grab' | 'slip' | 'tear' | 'cut' | 'threat' | 'flip', pan: number) => void;
  vibrate: (ms: number | number[]) => void;
  /** 捕食された（操作しているカニの死亡。main が遺体を残して次の個体へ） */
  onPrey: () => void;
  onCombat: (event: CombatEvent, part?: LimbId) => void;
  onCrayChange: (important: boolean) => void;
  /** 操作しているカニの体色（切れた部位の色） */
  pal?: () => PalSpec | null;
}

export class EnemySystem {
  readonly limbs = new Limbs(LIMB_MUL);
  readonly cf: Crayfish;
  readonly view: CrayView;
  readonly gripR: CrayGrip;
  readonly gripL: CrayGrip;
  private readonly hands = new Map<GrabSystem, CrayGrip>();
  private readonly owners = new Map<CrayGrip,CrabController>();
  private visitors = new Map<CrabController,Partner>();
  private hunting?: Partner;
  private chooseIn = 0;
  visiting = false;
  private sniffT = 0;
  private brace = 1;
  private guardUsed = new Set<'L'|'R'>();
  private readyArms = new Set<GrabSystem>();
  lastBlock = '';
  // 参加者も同じ部位に力を掛け、切れたら同じ物を挟み続ける。
  join(hands:GrabSystem[], c:CrabController, visitor?:Partner) {
    if (visitor) this.visitors.set(c,visitor);
    hands.forEach((hand,i)=>{
      const grip=new CrayGrip(this.cf,()=>c.bodyGrowth[i?'armL':'armR']*
        (1-c.bodyGrowth.soft*CRAY_TUNE.softBonus/c.bodyGrowth.shellHardness),()=>hand.gripNow);
      hand.creatures.push(grip);
      this.hands.set(hand,grip);
      this.owners.set(grip,c);
    });
  }
  leave(hands:GrabSystem[]) {
    for (const h of hands) {
      const grip=this.hands.get(h);
      if (grip) {
        const c = this.owners.get(grip);
        if (c) this.visitors.delete(c);
        if (this.hunting?.crab===c) this.hunting=undefined;
        this.owners.delete(grip);
      }
      this.hands.delete(h);
    }
  }
  readonly pieces: LimbPieces<Prop>;
  readonly remains: CrayRemains;
  regenT = 0;
  moltT = 0;
  deadT: number | null = null;
  private respawnCheckT = 0;
  private checkInitialSpaceIn = .25;
  crayPrey = 0;
  private readonly crayLoads = new Set<LimbId>();
  /** 開発用設定ボードからの出現・非表示の上書き */
  testOn: boolean | null = null;
  /** ザリガニに持ち帰られている部位の物（ハサミの側 → 物） */
  private readonly carried = new Map<'L' | 'R', Prop>();
  private pieceN = 0;
  private sense: CrabSense | null = null;
  /** このフレームのカニへの力（表示・振動） */
  tug: { force: number; strain: number } = { force: 0, strain: 0 };
  readonly stats = { grabs: 0, escapes: 0, autotomy: 0, torn: 0 };
  private readonly missing: boolean[] = Array(8).fill(false);
  private readonly loaded = new Set<LimbId>();
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(private readonly d: EnemyDeps, private readonly avoid: { x: number; z: number; r: number }[], private readonly population: TankPopulation) {
    const w = d.world;
    // 住処：大きな岩（柱の岩）の根元の、開けた側。見つからなければ水槽の奥の左
    this.cf = new Crayfish(w, [-3.3, 0, -5.6]);
    this.cf.present = this.present;
    this.placeCrayHome(true);
    this.view = new CrayView(d.view);
    this.view.sync();
    this.remains = new CrayRemains(d.props, d.view, this.view);
    const softGrip = () => 1 - d.soft() * CRAY_TUNE.softBonus / GROWTH_MUL.shellHardness;
    this.gripR = new CrayGrip(this.cf, () => GROWTH_MUL.armR * softGrip(), () => d.grabR.gripNow);
    this.gripL = new CrayGrip(this.cf, () => GROWTH_MUL.armL * softGrip(), () => d.grabL.gripNow);
    d.grabR.creatures.push(this.gripR);
    d.grabL.creatures.push(this.gripL);
    this.hands.set(d.grabR,this.gripR);
    this.hands.set(d.grabL,this.gripL);
    this.pieces = new LimbPieces<Prop>((p) => d.props.remove(p));
    this.applyLimbs();
  }

  /** 生活中に希望した時だけ出会う。既存の生息枠・開発用の生成は上書きしない。 */
  visit() {
    const {crab:c,world:w,toast}=this.d, cf=this.cf;
    if (this.testOn!==null || this.population.count('crayfish') || this.deadT!==null) return;
    if (this.visiting) {
      if (cf.holding || cf.heldByCrab || cf.claws.some(k=>k.carry) || [...this.hands].some(([h,g])=>h.creature===g))
        return toast('鋏が離れてから見送ろう');
      this.visiting=false;
      this.setPresent(false);
      return toast('ザリガニを見送った');
    }
    if (this.population.habitat!=='fresh' || !c.grounded || c.y+c.radius>=w.waterLevelAt(c.x,c.y,c.z))
      return toast('主水槽の淡水の底で呼んでみよう');
    for (const r of [3.5,4.3,3]) for (const offset of [0,.42,-.42,.85,-.85,1.3,-1.3]) {
      const a=c.heading+offset, x=c.x+Math.sin(a)*r,z=c.z+Math.cos(a)*r,y=w.surfaceBelow(x,8,z);
      if (w.waterLevelAt(x,y,z)-y<cf.clearR*2 || Math.abs(c.y-y)>.95 ||
          !cf.fits(x,y,z,a+Math.PI) || !cf.lineClear([x,y+cf.clearR,z],[c.x,c.y+c.radius,c.z])) continue;
      cf.setHome(x,z);
      cf.homeYaw=a+Math.PI;
      cf.cooldown=4;
      cf.hunger=.67;
      this.visiting=true;
      this.setPresent(true);
      return toast('ザリガニが来た。近寄らず観察したり、粒餌で誘ったりできるよ');
    }
    toast('前が狭いみたい。開けた水底に向いてみよう');
  }

  /** 出ているか（環境・テスト） */
  get present(): boolean {
    return this.testOn ?? (this.population.allows('crayfish') || (this.visiting && this.population.habitat==='fresh'));
  }

  /** 出す・消す（消すときは放して住処へ戻す） */
  setPresent(on: boolean) {
    on = on && this.deadT === null;
    const was = this.cf.present;
    this.cf.present = on;
    if (!on && was) {
      this.cf.releaseAll('debug');
      for (const [hand,grip] of this.hands) if (hand.creature===grip) hand.release();
      this.placeCrayHome();
    }
    if (on && !was) this.placeCrayHome();
  }

  /** 住処へ戻す・落ち着かせる（開発用設定ボード） */
  reset() {
    this.cf.releaseAll('debug');
    this.cf.cooldown = 0;
    this.cf.pain = 0;
    this.placeCrayHome();
  }

  private placeCrayHome(search = false) {
    const cf = this.cf;
    if (search || !cf.fits(cf.home[0], cf.home[1], cf.home[2], cf.homeYaw)) this.findCrayHome();
    cf.placeHome();
  }

  private findCrayHome() {
    const cf = this.cf, w = this.d.world;
    const fits = (x: number, y: number, z: number, yaw: number) => cf.fits(x, y - .04, z, yaw);
    const sh = findShelter(w, -3.3, -5.6, 2.4, 5, cf.clearR, this.avoid, fits)
      ?? findShelter(w, -3.3, -6.6, .9, 2.4, cf.clearR, this.avoid, fits)
      ?? findShelter(w, -2.2, -5.7, .7, 2.2, cf.clearR, this.avoid, fits)
      ?? findShelter(w, -7, -5.5, .8, 3.1, cf.clearR, this.avoid, fits);
    if (sh) {
      cf.setHome(sh.x, sh.z);
      cf.homeYaw = sh.yaw;
    }
  }

  resizeCray() {
    const cf = this.cf;
    for (const [grab, grip] of this.hands) if (grab.creature === grip) grab.release();
    cf.resizeClaws();
    if (!cf.fits(cf.home[0], cf.home[1], cf.home[2], cf.homeYaw)) this.findCrayHome();
    if (!cf.fits(cf.x, cf.y, cf.z, cf.heading)) {
      cf.releaseAll('debug');
      this.placeCrayHome();
    }
  }

  testEscape() {
    if (this.deadT !== null) return;
    if (!this.present) this.testOn = true;
    this.setPresent(true);
    this.cf.testEscape();
  }

  /** 把持のばねの反作用を、逃走中はカニの重さに応じて体へ伝える。 */
  escapeTow(grab: GrabSystem): Tow | null {
    const held = grab.holdingCreature, t = grab.tow;
    if (this.cf.state !== 'flee' || !t || (held !== this.gripR && held !== this.gripL)) return null;
    const mass = CRAB_MASS * this.d.size() ** 2 * GROWTH_MUL.bulk;
    return { ax: t.ax / mass, ay: t.ay / mass, az: t.az / mass, slow: t.slow };
  }

  // ---------------- プレイヤーの体 ----------------

  /** 部位の世界の位置（ザリガニが狙う点・挟んだ点） */
  partAt(id: CrabPartId, out: number[] = [0, 0, 0]): number[] | null {
    const { crab, rig } = this.d;
    if (id === 'body') {
      out[0] = crab.x;
      out[1] = crab.y + crab.radius * 0.9;
      out[2] = crab.z;
      return out;
    }
    if (!this.limbs.has(id)) return null;
    if (id === 'clawL' || id === 'clawR') {
      const S = id === 'clawL' ? rig.shoulderL : rig.shoulder, P = id === 'clawL' ? rig.pinchL : rig.pinch;
      for (let i = 0; i < 3; i++) out[i] = S[i] + (P[i] - S[i]) * 0.7;
      return out;
    }
    const l = legOf(id)!, shape = this.d.shape();
    const L = (l.sx === 1 && shape.leftLegs || shape.legs)[l.i];
    if (shape.travel) shape.travel.legPoint(l.sx, l.i, rig.bones, this.v);
    else this.v.set(l.sx * L.a * 0.55, 0, 0).applyMatrix4(rig.bones[legBone(l.sx, l.i, true)]);
    this.v.applyMatrix4(rig.root);
    out[0] = this.v.x;
    out[1] = this.v.y;
    out[2] = this.v.z;
    return out;
  }

  private readonly partBuf = LIMB_IDS.map(() => [0, 0, 0]);
  private readonly bodyBuf = [0, 0, 0];

  /** ザリガニへ渡すカニの状態 */
  defense?: Pick<CrabSense, 'concealment' | 'deflect'>;
  // Reuse sight, feel, concealment and line-of-sight tests. Do not redirect an existing grip.
  private hunt(host:CrabSense,dt:number) {
    const cf=this.cf;
    if (!this.visitors.size || cf.holding) { this.hunting=undefined; return host; }
    const sense = (v:Partner):CrabSense=>{
      const c=v.crab, cy=c.y+c.radius;
      return {...v.threat,y:c.y,cy,r:c.radius,inTank:c.region==='tank',soft:v.growth.soft,
        size:c.radius/LEGACY_SHAPE.radius,light:this.d.light(c.x,cy,c.z),night:host.night,
        pull:0,mass:CRAB_MASS,grippingCray:host.grippingCray,
        // Foreign bodies cannot be attached to a host lineage limb or suffer permanent damage.
        parts:[],intercept:(_,tip)=>{
          if (Math.hypot(tip[0]-c.x,tip[1]-cy,tip[2]-c.z)<c.radius+.16*cf.s*CRAY_TUNE.clawSize &&
              cf.lineClear(tip,[c.x,cy,c.z])) v.onStrike(cf.x,cf.z);
          return false;
        }};
    };
    if ((this.chooseIn-=dt)<=0 && cf.state!=='windup' && cf.state!=='lunge') {
      this.chooseIn=.12;
      const distance=(s:CrabSense)=>Math.hypot(cf.x-s.x,cf.y-s.cy,cf.z-s.z);
      let best=cf.perceive(host)?distance(host):Infinity;
      let next:Partner|undefined;
      for (const v of this.visitors.values()) {
        const target=sense(v), d=distance(target)*(this.hunting===v ? .85 : 1);
        if (d<best && cf.perceive(target)) { best=d; next=v; }
      }
      this.hunting=next;
    }
    return this.hunting?sense(this.hunting):host;
  }

  private buildSense(run: boolean): CrabSense {
    const { crab } = this.d;
    const size = this.d.size(), soft = this.d.soft();
    const parts: CrabSense['parts'] = [{ id: 'body', p: this.partAt('body', this.bodyBuf)!, r: crab.radius }];
    LIMB_IDS.forEach((id, i) => {
      const p = this.partAt(id, this.partBuf[i]);
      if (p) parts.push({ id, p, r: (id === 'clawL' || id === 'clawR' ? 0.05 : 0.025) * size });
    });
    const T = CRAY_TUNE;
    const pull = T.crabPull * GROWTH_MUL.grip * GROWTH_MUL.legStrength * LIMB_MUL.pull * (1 - soft * T.softBonus / GROWTH_MUL.shellHardness) * (run ? T.runPull : 1);
    return {
      x: crab.x, y: crab.y, z: crab.z, cy: crab.y + crab.radius, r: crab.radius, speed: crab.speed,
      display: this.d.rig.display,
      light: this.d.light(crab.x,crab.y+crab.radius,crab.z), night:this.d.view.nightDim,
      intercept: (side,tip) => {
        const cf=this.cf, k=cf.claws[side==='L'?0:1];
        const start=cf.toWorld(cf.shoulderLocal(k,[0,0,0]));
        for (const [id,h] of [['L',this.d.grabL],['R',this.d.grabR]] as const) {
          if (this.guardUsed.has(id) || cf.claws.some(a=>a.hold===crayClawId(id))) continue;
          const braced=this.readyArms.has(h) && h.state==='closing' && h.creature===this.hands.get(h);
          const arm=guardArm(crab,this.d.rig,id,this.brace,h,braced);
          if (!arm || arm.strength<.2*cf.s**2 || !intercepts(arm,tip,start,cf.s)) continue;
          this.guardUsed.add(id);
          this.lastBlock=id==='L'?'左で受けた':'右で受けた';
          this.d.sound('threat',id==='L'?-.4:.4);
          this.d.vibrate(32);
          return true;
        }
        return false;
      },
      concealment: this.defense?.concealment, deflect: this.defense?.deflect,
      inTank: crab.region === 'tank', size, soft, parts, pull: pull * this.brace, mass: CRAB_MASS * size * size * GROWTH_MUL.bulk,
      grippingCray: this.cf.heldByCrab>0,
    };
  }

  /**
   * カニを動かす前：ザリガニの行動・捕獲の力。返り値 = カニへの手応え（集中モードでも横へ効く）と、カニの踏ん張りの上限
   */
  step(dt: number, run: boolean, active: boolean): { tow: Tow | null; driveCap: number | null } {
    const cf = this.cf;
    const on = this.present && this.deadT === null;
    if (on !== cf.present) this.setPresent(on);
    this.view.sync();
    this.loaded.clear();
    this.tug = { force: 0, strain: 0 };
    if (!cf.present || dt <= 0) {
      this.limbs.update(dt, this.loaded);
      this.onEvents([]);
      return { tow: null, driveCap: null };
    }
    if (this.checkInitialSpaceIn > 0) {
      this.checkInitialSpaceIn -= dt;
      if (this.checkInitialSpaceIn <= 0) {
        // 保存された物を配置し、最初の剛体更新を終えた後の住処を確認する。
        if (!cf.fits(cf.home[0], cf.home[1], cf.home[2], cf.homeYaw)) this.findCrayHome();
        if (!cf.fits(cf.x, cf.y, cf.z, cf.heading)) this.placeCrayHome();
      }
    }
    const {crab,rig,world,pellets}=this.d;
    const dx=cf.x-crab.x,dz=cf.z-crab.z,distance=Math.max(.001,Math.hypot(dx,dz));
    const nx=dx/distance,nz=dz/distance;
    this.brace=distance<3*cf.s || cf.holding ? bracing(crab,rig,world,nx,nz) : crab.footing;
    if (cf.state!=='lunge') this.guardUsed.clear();
    if (cf.state==='windup') {
      this.lastBlock='';
      this.readyArms.clear();
      for (const h of [this.d.grabR,this.d.grabL])
        if (!h.disabled && !h.held && h.close>.5 && (h.state==='empty' || h.focus)) this.readyArms.add(h);
    }
    this.sniffT-=dt;
    if (this.sniffT<=0 || cf.bait && !pellets.some(p=>p.p===cf.bait?.point && !p.held)) {
      this.sniffT=.18;
      cf.bait=scent(cf,world,pellets,this.d.eatPellet);
    }
    // 閉じた鋏を当てて前へ踏み込む。下がる・空振り・持ち物がある側は押さない。
    const advance=crab.vx*nx+crab.vz*nz;
    if (active && advance>.035 && distance<2*cf.s && !cf.swimming) {
      for (const [id,h] of [['L',this.d.grabL],['R',this.d.grabR]] as const) {
        const arm=guardArm(crab,rig,id,this.brace,h);
        if (!arm || !cf.lineClear(arm.shoulder,arm.tip)) continue;
        if (!cf.spheres().some(b=>Math.hypot(arm.tip[0]-b.p[0],arm.tip[1]-b.p[1],arm.tip[2]-b.p[2])<b.r+arm.reach)) continue;
        const f=arm.strength*(18+Math.min(2,advance)*9);
        cf.extF[0]+=nx*f;
        cf.extF[2]+=nz*f;
        const recoil=Math.min(Math.max(0,crab.vx*nx+crab.vz*nz),f*dt*.65/GROWTH_MUL.bulk);
        crab.vx-=nx*recoil;
        crab.vz-=nz*recoil;
      }
    }
    const c = (this.sense = this.hunt(this.buildSense(run),dt));
    if (!this.stepMolt(dt)) cf.update(dt, c);
    const { tug, loads } = cf.hold(dt, c, (id) => this.partAt(id));
    // 部位へ力：取れたら持ち帰る
    for (const L of loads) {
      if (L.id === 'body') continue;
      this.loaded.add(L.id);
      const before = this.limbs.stress[L.id];
      const torn = this.limbs.applyLoad(L.id, L.f, dt, c.soft);
      if (before < 0.25 && this.limbs.stress[L.id] >= 0.25) this.d.onCombat('injured', L.id);
      if (torn) this.detach(L.id, 'torn');
    }
    this.limbs.update(dt, this.loaded);
    this.onEvents(cf.drainEvents());
    if (!tug) return { tow: null, driveCap: null };
    this.tug = { force: tug.force, strain: tug.strain };
    // 引っ張られている間は少し遅く（重い物を引きずる）。踏ん張れるのは引く力まで（動かしていない間は脚で立っているだけ：passiveHold の割合）
    return { tow: { ax: tug.ax, ay: tug.ay * 0.3, az: tug.az, slow: 1 - 0.35 * clamp(tug.strain, 0, 1) }, driveCap: (c.pull / c.mass) * (active ? 1 : CRAY_TUNE.passiveHold) };
  }

  /** カニを動かした後：体の押し合い・持ち帰られている部位・切れた部位の寿命・見た目 */
  after(dt: number) {
    const cf = this.cf;
    if (cf.present) for (const crab of this.visitors.size ? [this.d.crab,...this.visitors.keys()] : [this.d.crab]) {
      // カニの体はザリガニの胴・腹の球の外へ（めり込まない。押し合いの分の速さを消す）
      for (const sp of cf.spheres()) {
        if (sp.part !== 'body' && sp.part !== 'tail') continue;
        const cy = crab.y + crab.radius;
        // （横へだけ押し出す：上下に離れているほど近づける。上に乗っている・下をくぐるときは押さない）
        const dx = crab.x - sp.p[0], dy = cy - sp.p[1], dz = crab.z - sp.p[2];
        const m3 = sp.r + crab.radius * 0.85;
        if (Math.abs(dy) >= m3) continue;
        const m = Math.sqrt(m3 * m3 - dy * dy), l = Math.hypot(dx, dz);
        if (l >= m) continue;
        const h = l > 1e-5 ? l : 1e-5, push = m - l;
        const nx = dx / h, nz = dz / h;
        const nx2 = crab.x + nx * push, nz2 = crab.z + nz * push;
        if (this.d.world.contactSolid(nx2, cy, nz2) > crab.radius * 0.8) {
          crab.x = nx2;
          crab.z = nz2;
        }
        const vn = crab.vx * nx + crab.vz * nz;
        if (vn < 0) {
          crab.vx -= vn * nx;
          crab.vz -= vn * nz;
        }
        // 反作用：ザリガニも少し押される
        cf.extF[0] -= nx * push * 40;
        cf.extF[2] -= nz * push * 40;
      }
    }
    // 持ち帰られている部位：ハサミの先に付いていく。食べ終えた（持たなくなった）ら消える
    for (const k of cf.claws) {
      const pr = this.carried.get(k.side);
      if (!pr) continue;
      if (!k.carry || !cf.present) {
        this.carried.delete(k.side);
        pr.fixed = false;
        if (cf.present) this.pieces.remove(pr);
        else pr.wake();
        continue;
      }
      const t = cf.tipWorld(k);
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), cf.heading + Math.PI / 2);
      this.d.props.place(pr, t, [this.q.x, this.q.y, this.q.z, this.q.w]);
    }
    this.pieces.update(dt);
    this.view.update(cf, dt);
  }

  /** 切れた部位の物（描画の追加の物へ足す） */
  get pieceProps(): Prop[] {
    return [...this.pieces.list.map((e) => e.obj), ...this.remains.props];
  }

  /** 把持のばねと滑りを両腕分更新してから、切断・自切・捕食を判定する。 */
  stepCrayBody(dt: number) {
    if (dt <= 0) return;
    const cf = this.cf, T = CRAY_BODY;
    const respawn = this.testOn === true ? T : this.population.crayRespawn;
    if (this.remains.props.length || (this.deadT !== null && this.present && respawn?.respawn) || (cf.present && cf.limbs.anyLost)) this.d.onCrayChange(false);
    this.remains.update(dt, CRAY_LIMBS.pieceLife);
    if (this.deadT !== null) {
      if (!this.present || !respawn?.respawn) return;
      const { respawnTime, respawnDistance } = respawn;
      this.deadT = Math.min(3600, this.deadT + dt);
      let [x, , z] = cf.home;
      if (this.deadT < respawnTime || Math.hypot(this.d.crab.x - x, this.d.crab.z - z) < respawnDistance) return;
      this.respawnCheckT -= dt;
      if (this.respawnCheckT > 0) return;
      this.respawnCheckT = 1;
      const w = this.d.world, y = w.surfaceBelow(x, 8, z);
      if (w.waterLevelAt(x, y, z) - y < 0.5 * cf.s || !cf.fits(x, y, z, cf.homeYaw)) {
        // 砂や岩で住処が塞がった場合は、近くの安全な床をときどき探す。
        const sh = findShelter(w, x, z, 0.5, 2.5, cf.clearR, [...this.avoid, { x: this.d.crab.x, z: this.d.crab.z, r: respawnDistance }], cf.fits.bind(cf));
        if (!sh) return;
        ({ x, z } = sh);
        cf.homeYaw = sh.yaw;
      }
      this.deadT = null;
      this.regenT = this.moltT = cf.pain = cf.cooldown = 0;
      cf.limbs.restoreSave(undefined, 0);
      cf.hunger = 0.3;
      cf.setHome(x, z);
      this.setPresent(true);
      this.d.onCrayChange(true);
      return;
    }
    if (!cf.present) return;
    this.crayLoads.clear();
    const grips = [...this.hands.values()];
    for (const grip of grips) {
      const id = grip.part;
      if (!grip.held || !id || id === 'body' || id === 'tail' || this.crayLoads.has(id)) continue;
      this.crayLoads.add(id);
      const same = grips.filter(g=>g.held && g.part===id);
      const force = same.reduce((total,g)=>total+g.force,0);
      if (cf.limbs.applyLoad(id, force, dt, this.moltT > 0 ? 1 : 0, cf.s)) this.detachCray(id, 'torn');
      else if (same.some(g=>g.dangerT>=T.autoTime)) this.detachCray(id, 'autotomy');
    }
    cf.limbs.update(dt, this.crayLoads);
    cf.limbs.drainEvents();
    const held = grips.filter((g) => g.held && g.part);
    const clawBrace = 0.8 + (cf.limbs.has('clawL') ? 0.1 : 0) + (cf.limbs.has('clawR') ? 0.1 : 0);
    const resistance = T.resistance * cf.s ** 2 * cf.limbs.mul.pull * clawBrace * (cf.swimming ? 1.25 : 1) * (this.moltT > 0 ? 0.55 : 1);
    const capacity = held.reduce((sum, g) => sum + g.capacity, 0);
    const pressure = held.reduce((sum, g) => sum + g.pressure, 0);
    const net = Math.min(capacity, pressure) - resistance;
    const core = held.some((g) => g.part === 'body' || g.part === 'tail');
    cf.restraint = core && held.some(g=>g.part!==held[0].part) ? clamp(net / (8 * cf.s ** 2), 0, 1) : 0;
    // 捕獲中は挟み返された側だけが弱る。痛み・滑り・二点拘束で救い出せる。
    if (held.some(g=>g.holdTime>=.2) && (!cf.holding || cf.restraint>.45)) cf.escape();
    const sizeRatio = cf.s / Math.max(.1,...held.map(g=>{
      const visitor=this.owners.get(g);
      return visitor ? visitor.shape.radius / LEGACY_SHAPE.radius : this.d.size();
    }));
    if (!held.length || !T.preyOn || sizeRatio > T.preySize) {
      this.crayPrey = 0;
      return;
    }
    // 締め続けられる力から、姿勢を保つ力と実際の引き返しを差し引く。
    const part = held.some((g) => g.part === 'body') ? 1 : held.some((g) => g.part === 'tail') ? 0.72 : 0.3;
    const threshold = T.preyForce * cf.s ** 2;
    const rate = part * (held.length > 1 ? 1.35 : 1) * clamp(net / threshold - 1, 0, 1.8) * (1.2 - 0.4 * sizeRatio);
    this.crayPrey = rate > 0 ? this.crayPrey + dt * rate / T.preyTime : Math.max(0, this.crayPrey - dt);
    if (this.crayPrey >= 1) this.killCray();
  }

  private detachCray(id: LimbId, why: 'autotomy' | 'torn') {
    const cf = this.cf, p = this.remains.spawn(cf, id);
    cf.limbs.lose(id, why);
    if ([this.gripL,this.gripR].some(g=>g.held && g.part===id)) this.d.onCombat('enemyLost', id);
    const claw = cf.claws.find((k) => crayClawId(k.side) === id);
    if (claw) {
      cf.release(claw, 'lost');
      claw.carry = null;
      claw.closing = -1;
      claw.pinch = 0;
      const carried = this.carried.get(claw.side);
      if (carried) {
        this.carried.delete(claw.side);
        carried.fixed = false;
        carried.wake();
      }
    }
    this.regenT = this.moltT = 0;
    this.swapCrayGrips(p, id);
    cf.escape();
    this.d.sound(why === 'autotomy' ? 'cut' : 'tear', 0);
    this.d.toast(`ザリガニの${LIMB_LABEL[id]}${why === 'autotomy' ? 'が自切で外れた' : 'が取れた'}`);
    this.d.onCrayChange(true);
  }

  private swapCrayGrips(p: Prop, id?: LimbId) {
    for (const [grab, grip] of this.hands) {
      if (id !== undefined && grip.part !== id) continue;
      if (grab.holdingCreature === grip) grab.forceHold(p, [...grip.gripPoint()]);
      else if (grab.creature === grip) grab.release();
    }
  }

  private killCray() {
    const cf = this.cf, p = this.remains.spawn(cf, 'body');
    const participated=this.gripL.held || this.gripR.held;
    this.swapCrayGrips(p);
    this.visiting=false;
    this.deadT = this.crayPrey = this.moltT = 0;
    this.respawnCheckT = 0;
    cf.releaseAll('lost');
    cf.present = false;
    cf.restraint = 0;
    this.view.update(cf, 0);
    if (participated) this.d.onCombat('predation');
    this.d.toast('ザリガニが動かなくなった。ハサミで口元に運んで食べられる');
    this.d.onCrayChange(true);
  }

  private stepMolt(dt: number): boolean {
    const cf = this.cf, T = CRAY_BODY;
    if (!cf.limbs.anyLost) return false;
    this.regenT = Math.min(T.regenTime, this.regenT + dt);
    if (cf.holding || cf.heldByCrab>0 || cf.air || cf.state === 'flee') return false;
    if (this.moltT === 0 && (this.regenT < T.regenTime || cf.state !== 'rest')) return false;
    if (this.moltT === 0) this.d.onCrayChange(false);
    this.moltT += dt;
    const f = Math.min(1, this.moltT / T.moltTime);
    cf.speed = 0;
    cf.curl = Math.sin(f * Math.PI) * 0.37;
    cf.raise = Math.sin(f * Math.PI) * 0.2;
    if (f < 1) return true;
    this.remains.spawn(cf, 'shell');
    cf.limbs.regenerate(0);
    this.regenT = this.moltT = 0;
    this.d.onCrayChange(true);
    return true;
  }

  craySave(): CraySave {
    const cf = this.cf;
    return { at: [cf.x, cf.y, cf.z], heading: cf.heading, lost: cf.limbs.lost, regenT: this.regenT, moltT: this.moltT, deadT: this.deadT, remains: this.remains.toSave() };
  }

  tankSave(): CraySave | null {
    if (this.population.count('crayfish')) return this.craySave();
    if (!this.remains.props.length || this.testOn === true) return null;
    // 旧セーブの拾える残骸を残し、自然個体の状態・再出現待ちはリセットする。
    return { at: this.cf.home, heading: this.cf.homeYaw, lost: [], regenT: 0, moltT: 0, deadT: null, remains: this.remains.toSave() };
  }

  restoreCray(save: CraySave) {
    const cf = this.cf;
    [cf.x, cf.y, cf.z] = save.at;
    cf.heading = save.heading;
    if (!cf.fits(cf.x, cf.y, cf.z, cf.heading)) this.placeCrayHome();
    cf.limbs.restoreSave({ lost: save.lost, regenFrom: 0 }, 0);
    this.regenT = save.regenT;
    this.moltT = save.moltT;
    this.deadT = save.deadT;
    cf.present = this.present && save.deadT === null;
    this.remains.restore(save.remains);
    this.view.update(cf, 0);
  }

  // ---------------- 部位 ----------------

  /** いまザリガニに挟まれている部位（自切できる部位。力の強い方） */
  heldLimb(): LimbId | null {
    let best: { id: LimbId; f: number } | null = null;
    for (const k of this.cf.claws) if (k.hold && k.hold !== 'body' && (!best || k.force > best.f)) best = { id: k.hold, f: k.force };
    return best?.id ?? null;
  }

  /** 自切：挟まれている部位を自分で切り離す（挟まれていなければ何もしない） */
  autotomy(): boolean {
    const id = this.heldLimb();
    if (!id) return false;
    this.detach(id, 'cut');
    return true;
  }

  /** 部位を失う：物を残す（挟んでいたザリガニが持ち帰る）・各機能から外す */
  private detach(id: LimbId, why: 'cut' | 'torn') {
    if (!this.limbs.has(id)) return;
    const pr = this.spawnPiece(id);
    this.limbs.lose(id, why === 'cut' ? 'autotomy' : 'torn');
    this.d.onCombat('lost', id);
    if (why === 'cut') this.d.onCombat('autotomy', id);
    // 挟んでいたハサミがその物を持ち帰る
    const k = this.cf.claws.find((x) => x.hold === id);
    this.cf.partGone(id, why);
    if (k && pr) {
      pr.fixed = true;
      this.carried.set(k.side, pr);
    }
    if (why === 'cut') this.stats.autotomy++;
    else this.stats.torn++;
    this.applyLimbs();
  }

  /** 開発用設定ボード：失う・戻す */
  debugLose(id: LimbId) {
    if (!this.limbs.has(id)) return;
    this.spawnPiece(id);
    if (this.cf.claws.some((k) => k.hold === id)) this.cf.partGone(id, 'cut');
    this.limbs.lose(id, 'debug');
    this.applyLimbs();
  }
  debugRestore(id: LimbId | 'all') {
    if (id === 'all') for (const x of LIMB_IDS) this.limbs.restore(x);
    else this.limbs.restore(id);
    this.applyLimbs();
  }

  /** 切れた部位の物を作る（いまのカニの姿勢・その部位のボーンだけを描く） */
  private spawnPiece(id: LimbId): Prop | null {
    const { view, props, rig } = this.d;
    const pose = view.crabPose();
    const root = pose.root;
    const w = this.partAt(id, [0, 0, 0]);
    if (!w) return null;
    if (id === 'clawL' || id === 'clawR') {
      const S = id === 'clawL' ? rig.shoulderL : rig.shoulder, P = id === 'clawL' ? rig.pinchL : rig.pinch;
      for (let i = 0; i < 3; i++) w[i] = S[i] + (P[i] - S[i]) * 0.55;
    }
    const off = this.v.set(w[0], w[1], w[2]).applyMatrix4(this.m.copy(root).invert());
    const offA = [off.x, off.y, off.z];
    root.decompose(this.v, this.q, new THREE.Vector3());
    const claw = id === 'clawL' || id === 'clawR';
    const pr = props.add(`limb${this.pieceN++}`, 'limb', w[0], w[2], w[1] + 0.3, this.d.size() * (claw ? 1.25 : 1), 0);
    props.place(pr, w, [this.q.x, this.q.y, this.q.z, this.q.w]);
    view.setLimbPose(pr, pose.bones, limbMask(id), offA, undefined, { pal: this.d.pal?.() ?? null });
    this.pieces.add(pr, id, () => pr.fixed);
    return pr;
  }

  /** 失った部位を描画・接地 IK・鋏へ */
  applyLimbs() {
    const { view, rig, grabR, grabL } = this.d;
    let mask = 0;
    for (const id of LIMB_IDS) if (!this.limbs.has(id)) mask |= limbMask(id);
    view.crabMiss = mask;
    if (rig.feet) {
      this.limbs.footMissing(this.missing);
      for (let i = 0; i < 8; i++) rig.feet.missing[i] = this.missing[i];
    }
    for (const [G, id] of [[grabR, 'clawR'], [grabL, 'clawL']] as const) {
      const off = !this.limbs.has(id);
      if (off && G.state !== 'idle') G.release();
      G.disabled = off;
    }
  }

  /** 脱皮：全部戻す（戻した部位を返す） */
  regenerate(total: number): LimbId[] {
    const ids = this.limbs.regenerate(total);
    this.applyLimbs();
    return ids;
  }

  /** 両方のハサミが無い */
  get clawless(): boolean {
    return !this.limbs.has('clawL') && !this.limbs.has('clawR');
  }

  // ---------------- 知らせ ----------------

  private onEvents(list: CrayEvent[]) {
    const { toast, sound, vibrate } = this.d;
    const pan = clamp((this.cf.x - this.d.crab.x) * 0.3, -0.8, 0.8);
    let escaped=false;
    for (const e of list) {
      if (e.kind === 'grab') {
        this.d.onCombat('grabbed');
        this.stats.grabs++;
        sound('grab', pan);
        vibrate([40, 30, 60]);
        const what = e.part === 'body' ? '甲羅' : LIMB_LABEL[e.part];
        toast(`ザリガニに${what}を挟まれた！ 逆へ引く・岩をつかむ・ハサミを挟み返す${e.part === 'body' ? '' : '・自切'}で逃れる`);
      } else if (e.kind === 'release') {
        if (e.why === 'slip' || e.why === 'pain') {
          sound('slip', pan);
          if (this.cf.holding) toast('片方が離れた。もう片方を押さえよう');
          else if (!escaped) {
            escaped=true;
            this.d.onCombat('escaped');
            this.stats.escapes++;
            toast(e.why === 'pain' ? 'ザリガニが放した' : '振りほどいた！');
          }
        } else if (e.why === 'tired') toast('ザリガニが放した');
      } else if (e.kind === 'tear') {
        sound('tear', pan);
        vibrate(120);
        toast(`${LIMB_LABEL[e.part]}をちぎられた…（次の脱皮で戻る）`);
      } else if (e.kind === 'danger') {
        sound('threat', pan);
        vibrate(e.level === 2 ? [80, 40, 80, 40, 80] : [60, 50, 60]);
        toast(e.level === 2 ? '危ない！ このままでは食べられてしまう（逆へ走る・岩をつかむ・挟み返す・自切）' : 'ザリガニが口元へ引き寄せている！ 早く逃れよう');
      } else if (e.kind==='state' && e.to==='windup') {
        sound('threat',pan);
        if (this.hunting) this.hunting.onThreat();
        else toast('鋏を引いた！ 横へかわすか、空いた鋏を閉じて受けよう');
      } else if (e.kind==='state' && e.from==='lunge' && this.cf.blocked.size && !this.cf.holding) {
        toast(this.cf.blocked.size===2?'両方の鋏で受け流した':this.lastBlock);
      } else if (e.kind === 'prey') this.d.onPrey();
      else if (e.kind === 'threat') sound('threat', pan);
      else if (e.kind === 'flip') sound('flip', pan);
    }
    for (const e of this.limbs.drainEvents()) {
      if (e.kind === 'lost' && e.why === 'autotomy') {
        sound('cut', pan);
        toast(`${LIMB_LABEL[e.id]}を自切して逃れた（次の脱皮で戻る）`);
      }
    }
  }

  // ---------------- 開発用 ----------------

  debugText(): string {
    const L = this.limbs, M = LIMB_MUL, g = L.legs();
    const st = LIMB_IDS.filter((id) => L.has(id) && (L.stress[id] > 0.01 || L.load[id] > 0.01)).map((id) => `${LIMB_LABEL[id]} 傷み ${(L.stress[id] * 100).toFixed(0)}%・力 ${L.load[id].toFixed(1)} N`);
    return [
      this.cf.present ? this.cf.debugText(this.sense) : this.deadT === null ? 'ザリガニ：出ていない' : `ザリガニ：死亡・再出現待ち ${this.deadT.toFixed(1)} 秒`,
      `ザリガニの欠損 ${this.cf.limbs.lost.map((id) => LIMB_LABEL[id]).join('・') || 'なし'}・脱皮待ち ${this.regenT.toFixed(1)} 秒・脱皮中 ${this.moltT.toFixed(1)} 秒`,
      `ザリガニを押さえ込んだ割合 ${Math.round(this.crayPrey * 100)}%・遺体／部位／抜け殻 ${this.remains.props.length}`,
      `カニへの力 ${this.tug.force.toFixed(1)} N（把持力との比 ${(this.tug.strain * 100).toFixed(0)}%）・カニの引く力 ${this.sense ? this.sense.pull.toFixed(1) : '—'} N`,
      `失った部位：${L.lost.map((id) => LIMB_LABEL[id]).join('・') || 'なし'}（歩脚 左 ${g.L} / 右 ${g.R}）`,
      `欠損の倍率：速さ ${M.speed.toFixed(2)}・段 ${M.step.toFixed(2)}・登る ${M.canClimb ? M.climb.toFixed(2) : '不可'}・傾き ${M.tilt.toFixed(2)}・引く力 ${M.pull.toFixed(2)}`,
      st.length ? `傷み：${st.join('／')}` : '傷み：なし',
      `切れた部位の物 ${this.pieces.list.length} / ${LIMB_TUNE.pieceMax}・記録：捕まった ${this.stats.grabs}・逃れた ${this.stats.escapes}・自切 ${this.stats.autotomy}・ちぎられた ${this.stats.torn}・再生の脱皮 ${L.stats.regen}`,
    ].join('\n');
  }

  /** デバッグ表示（DEBUG_VIEW.enemy） */
  drawDebug(D: DebugDraw) {
    const cf = this.cf, T = CRAY_TUNE, s = cf.s;
    if (!cf.present) return;
    const y = cf.y + 0.05;
    D.ring(cf.home[0], cf.home[1] + 0.05, cf.home[2], T.territory, 'rgba(255,170,60,0.7)');
    D.ring(cf.home[0], cf.home[1] + 0.05, cf.home[2], T.leash, 'rgba(255,70,60,0.55)');
    D.dot(cf.home, 'rgba(255,170,60,0.9)', 4);
    // 視野（扇形）
    const e = cf.eye(), R = T.sight, pts: number[][] = [[e[0], y, e[2]]];
    for (let i = 0; i <= 12; i++) {
      const a = cf.heading - T.fov + (2 * T.fov * i) / 12;
      pts.push([e[0] + Math.sin(a) * R, y, e[2] + Math.cos(a) * R]);
    }
    D.poly(pts, cf.sees ? 'rgba(255,240,80,0.9)' : 'rgba(255,240,80,0.4)', true);
    D.ring(cf.x, y, cf.z, T.feel * s, 'rgba(120,200,255,0.5)');
    for (const sp of cf.spheres()) D.sphere(sp.p, sp.r, sp.part === 'clawL' || sp.part === 'clawR' ? 'rgba(255,120,120,0.8)' : 'rgba(255,200,200,0.5)');
    for (const k of cf.claws) {
      const t = cf.tipWorld(k);
      D.dot(t, k.hold ? 'rgba(255,60,60,1)' : 'rgba(255,255,255,0.9)', 3.5);
      if (k.hold) {
        const p = this.partAt(k.hold);
        if (p) {
          D.poly([t, p], 'rgba(255,60,60,0.95)');
          D.label(p, `${k.hold} ${k.force.toFixed(1)} N`, 'rgba(255,150,150,1)');
        }
      }
    }
    D.label([cf.x, cf.y + 0.55 * s, cf.z], `ザリガニ：${cf.state}${cf.sees ? '（見えている）' : ''}`, 'rgba(255,210,120,1)');
    for (const id of LEG_IDS) {
      const p = this.partAt(id);
      if (p && this.limbs.stress[id] > 0.01) D.label(p, `${(this.limbs.stress[id] * 100).toFixed(0)}%`, 'rgba(255,120,80,1)');
    }
  }
}
