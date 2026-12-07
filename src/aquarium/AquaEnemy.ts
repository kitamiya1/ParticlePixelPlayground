// 外敵と部位欠損のつなぎ（2026-12-03）：アメリカザリガニ（AquaCrayfish・AquaCrayView）とプレイヤーの部位（AquaLimbs）を、
// main のカニ・鋏・物・描画へつなぐ。main は毎フレーム step（カニを動かす前：捕獲の力）→ after（カニを動かした後：体の押し合い・
// 切れた部位の物・見た目）を呼ぶ。
//
// - 捕獲：ザリガニのハサミが挟んだ部位と口の前のアンカーをばねでつなぎ、その力をカニへ（tug）。カニ自身の踏ん張り（driveCap = 引く力 ÷ 重さ）
//   を越える力ではカニは止められない＝大きさ・脚の数・柔らかさ・走る・岩をつかむ（FixedGrip の手応え）・挟み返し（把持力が落ちる）で決まる。
// - 部位：挟まれた部位の力を Limbs.applyLoad へ（取れたら物を残してザリガニが持ち帰る）。自切（T キー・スマホの「自切」・パッド）で
//   挟まれている部位を自分で切り離す。失った部位は描画（crabMiss）・接地 IK（CrabFeet.missing）・鋏（GrabSystem.disabled）から外す。

import * as THREE from 'three';
import { clamp } from '../core/math';
import { CRAY_TUNE, CrayGrip, Crayfish, findShelter, type CrabPartId, type CrabSense, type CrayEvent } from './AquaCrayfish';
import { CrayView } from './AquaCrayView';
import type { DebugDraw } from './AquaDebug';
import { type GrabSystem, type Prop, type PropSystem, type Tow } from './AquaGrab';
import { GROWTH_MUL } from './AquaGrowth';
import { LEG_IDS, LIMB_IDS, LIMB_LABEL, LIMB_MUL, LIMB_TUNE, legOf, LimbPieces, Limbs, type LimbId } from './AquaLimbs';
import type { AquariumRenderer, PalSpec } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import type { CrabRig } from './CrabRig';
import { legBone, type CrabShape } from './crabModel';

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
  /** 操作しているカニの体色（切れた部位の色） */
  pal?: () => PalSpec | null;
}

export class EnemySystem {
  readonly limbs = new Limbs();
  readonly cf: Crayfish;
  readonly view: CrayView;
  readonly gripR: CrayGrip;
  readonly gripL: CrayGrip;
  readonly pieces: LimbPieces<Prop>;
  /** 生き物の環境（淡水）・開発用設定ボードで出しているか */
  envOn = true;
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

  constructor(private readonly d: EnemyDeps, avoid: { x: number; z: number; r: number }[]) {
    const w = d.world;
    // 住処：大きな岩（柱の岩）の根元の、開けた側。見つからなければ水槽の奥の左
    this.cf = new Crayfish(w, [-3.3, 0, -5.6]);
    const sh = findShelter(w, -3.3, -6.6, 0.9, 2.4, this.cf.clearR, avoid) ?? findShelter(w, -2.2, -5.7, 0.7, 2.2, this.cf.clearR, avoid);
    if (sh) {
      this.cf.setHome(sh.x, sh.z);
      this.cf.homeYaw = sh.yaw;
      this.cf.placeHome();
    }
    this.view = new CrayView(d.view);
    this.view.sync();
    const strength = () => GROWTH_MUL.grip * (1 - d.soft() * CRAY_TUNE.softBonus);
    this.gripR = new CrayGrip(this.cf, strength, () => d.grabR.gripNow);
    this.gripL = new CrayGrip(this.cf, strength, () => d.grabL.gripNow);
    d.grabR.creatures.push(this.gripR);
    d.grabL.creatures.push(this.gripL);
    this.pieces = new LimbPieces<Prop>((p) => d.props.remove(p));
    this.applyLimbs();
  }

  /** 出ているか（環境・テスト） */
  get present(): boolean {
    return this.testOn ?? this.envOn;
  }

  /** 出す・消す（消すときは放して住処へ戻す） */
  setPresent(on: boolean) {
    const was = this.cf.present;
    this.cf.present = on;
    if (!on && was) {
      this.cf.releaseAll('debug');
      for (const G of [this.d.grabR, this.d.grabL]) if (G.holdingCreature === this.gripR || G.holdingCreature === this.gripL) G.release();
      this.cf.placeHome();
    }
    if (on && !was) this.cf.placeHome();
  }

  /** 住処へ戻す・落ち着かせる（開発用設定ボード） */
  reset() {
    this.cf.releaseAll('debug');
    this.cf.cooldown = 0;
    this.cf.pain = 0;
    this.cf.placeHome();
  }

  testEscape() {
    if (!this.present) this.testOn = true;
    this.setPresent(true);
    this.cf.testEscape();
  }

  /** 把持のばねの反作用を、逃走中はカニの重さに応じて体へ伝える。 */
  escapeTow(grab: GrabSystem): Tow | null {
    const held = grab.holdingCreature, t = grab.tow;
    if (this.cf.state !== 'flee' || !t || (held !== this.gripR && held !== this.gripL)) return null;
    const mass = CRAB_MASS * this.d.size() ** 2;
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
    const l = legOf(id)!, L = this.d.shape().legs[l.i];
    this.v.set(l.sx * L.a * 0.55, 0, 0).applyMatrix4(rig.bones[legBone(l.sx, l.i, true)]).applyMatrix4(rig.root);
    out[0] = this.v.x;
    out[1] = this.v.y;
    out[2] = this.v.z;
    return out;
  }

  private readonly partBuf = LIMB_IDS.map(() => [0, 0, 0]);
  private readonly bodyBuf = [0, 0, 0];

  /** ザリガニへ渡すカニの状態 */
  private buildSense(run: boolean): CrabSense {
    const { crab } = this.d;
    const size = this.d.size(), soft = this.d.soft();
    const parts: CrabSense['parts'] = [{ id: 'body', p: this.partAt('body', this.bodyBuf)!, r: crab.radius }];
    LIMB_IDS.forEach((id, i) => {
      const p = this.partAt(id, this.partBuf[i]);
      if (p) parts.push({ id, p, r: (id === 'clawL' || id === 'clawR' ? 0.05 : 0.025) * size });
    });
    const T = CRAY_TUNE;
    const pull = T.crabPull * GROWTH_MUL.grip * LIMB_MUL.pull * (1 - soft * T.softBonus) * (run ? T.runPull : 1);
    return {
      x: crab.x, y: crab.y, z: crab.z, cy: crab.y + crab.radius, r: crab.radius, speed: crab.speed,
      inTank: crab.region === 'tank', size, soft, parts, pull, mass: CRAB_MASS * size * size,
      grippingCray: this.gripR.held || this.gripL.held,
    };
  }

  /**
   * カニを動かす前：ザリガニの行動・捕獲の力。返り値 = カニへの手応え（集中モードでも横へ効く）と、カニの踏ん張りの上限
   */
  step(dt: number, run: boolean, active: boolean): { tow: Tow | null; driveCap: number | null } {
    const cf = this.cf;
    const on = this.present;
    if (on !== cf.present) this.setPresent(on);
    this.view.sync();
    this.loaded.clear();
    this.tug = { force: 0, strain: 0 };
    if (!cf.present || dt <= 0) {
      this.limbs.update(dt, this.loaded);
      this.onEvents([]);
      return { tow: null, driveCap: null };
    }
    const c = (this.sense = this.buildSense(run));
    cf.update(dt, c);
    const { tug, loads } = cf.hold(dt, c, (id) => this.partAt(id));
    // 部位へ力：取れたら持ち帰る
    for (const L of loads) {
      if (L.id === 'body') continue;
      this.loaded.add(L.id);
      if (this.limbs.applyLoad(L.id, L.f, dt, c.soft)) this.detach(L.id, 'torn');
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
    const cf = this.cf, { crab } = this.d;
    if (cf.present) {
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
    return this.pieces.list.map((e) => e.obj);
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
    for (const e of list) {
      if (e.kind === 'grab') {
        this.stats.grabs++;
        sound('grab', pan);
        vibrate([40, 30, 60]);
        const what = e.part === 'body' ? '甲羅' : LIMB_LABEL[e.part];
        toast(`ザリガニに${what}を挟まれた！ 逆へ引く・岩をつかむ・ハサミを挟み返す${e.part === 'body' ? '' : '・自切'}で逃れる`);
      } else if (e.kind === 'release') {
        if (e.why === 'slip' || e.why === 'pain') {
          this.stats.escapes++;
          sound('slip', pan);
          toast(e.why === 'pain' ? 'ザリガニが放した' : '振りほどいた！');
        } else if (e.why === 'tired') toast('ザリガニが放した');
      } else if (e.kind === 'tear') {
        sound('tear', pan);
        vibrate(120);
        toast(`${LIMB_LABEL[e.part]}をちぎられた…（次の脱皮で戻る）`);
      } else if (e.kind === 'danger') {
        sound('threat', pan);
        vibrate(e.level === 2 ? [80, 40, 80, 40, 80] : [60, 50, 60]);
        toast(e.level === 2 ? '危ない！ このままでは食べられてしまう（逆へ走る・岩をつかむ・挟み返す・自切）' : 'ザリガニが口元へ引き寄せている！ 早く逃れよう');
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
      this.cf.present ? this.cf.debugText(this.sense) : 'ザリガニ：出ていない',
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
    D.ring(cf.home[0], cf.home[1] + 0.05, cf.home[2], T.territory * s, 'rgba(255,170,60,0.7)');
    D.ring(cf.home[0], cf.home[1] + 0.05, cf.home[2], T.leash * s, 'rgba(255,70,60,0.55)');
    D.dot(cf.home, 'rgba(255,170,60,0.9)', 4);
    // 視野（扇形）
    const e = cf.eye(), R = T.sight * s, pts: number[][] = [[e[0], y, e[2]]];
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
