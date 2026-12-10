// 水槽の設備と生活用品（ゲームロジック側。Three.js に依存しない）。2026-12-03。
//
// - 水槽の照明（EquipLight）：水槽の上に載せた LED 照明。前後のガラスの上縁に脚で載り、後ろの端は裏の棚の天板まで届く。
//   上に乗れる足場（登れない面）。電源タップの 3 口目のスイッチで点く / 消える（消すと水槽の照明の光・光の網・光の筋が消え、
//   室内灯と窓明かりは独立。AquariumRenderer が AquaStand.power.lampK を読む）。
// - 電源タップのスイッチ（SwitchBank / SwitchRocker）：口ごとのシーソー（手前の側面）。ハサミで挟んで引く・押すと、
//   挟んだ点に掛かる力のトルクで板が傾き、真ん中を越えるとカチッと反対側へ倒れる（抵抗 → 越えた瞬間に切り替わる）。
//   切り替えた後は、鋏を離して 1.8 秒経つまでもう切り替わらない（触れているだけ・滑って挟み直しただけで行き来しない）。どの操作（通常・集中・4 本指・パッド）も
//   同じ鋏の仕組み（GrabCreature）なので同じように使える。部品は口ごとに同じ作り（ほかのスイッチ・生活用品にも使える）。
// - ポンプの連動（AquaStand.power.pumpK）：2 口目のスイッチを切ると、ポンプの流れが pumpRamp 秒かけて弱まり止まる
//   （管の中・吸い込み口・吐き出し口・排水口の渦・滝の帯・しぶき・泡・波紋・着水点の侵食が止まる）。
//   止まっていても管の中のカニは脚で管の中を進める（crawl：閉じ込められない）。
// - エサの袋（FoodBag）：台の中に立てて置いた袋。体を挟んで引くと傾き、重心を越えると倒れる。倒れると封（上の端）が床の高さに来る。
//   封を挟んで引くと、袋ごと引きずられる（張力は袋の摩擦まで）。もう片方の鋏で袋の体を押さえていると張力が上がり、
//   開封の力（bagTear）を越えて少し続くと封が破れる（抵抗 → 破れた瞬間に鋏が外れて後ろへ転ぶ）。開いた袋は動かす・倒すと
//   口から粒の餌（Prop 'pellet'）がこぼれる。中身の数は有限（pellets）で、床に出ている粒の数にも上限（pelletMax）がある。
// - 保存（版 9：AquaSave の equip）：スイッチの入 / 切・袋の位置・傾き・開封・残り・床の粒の位置・滝の侵食で返していない砂。

import { clamp } from '../core/math';
import { CLAW_TUNE, clawSpring, GRIP_FORCE, Prop, type GrabCreature, type PropSystem, type V3 } from './AquaGrab';
import { GROWTH_MUL } from './AquaGrowth';
import { TANK } from './aquaConst';
import { CABINET, POWER_STRIP, RACK, ROOM, SUMP, sdBox, type AquaStand, type Box, type Mover } from './AquariumStand';
import type { RoomLightsSave } from './AquaLighting';
import { boxCenter, FIELD_MIGRATE, ownEdit, registerField, type FieldLayout } from './AquaField';

/**
 * 設備・エサの袋の調整（開発用設定ボード「設備・エサの袋」）
 * - lightX / lightW / lightY / lightH：照明の中心・幅・下面・厚み。岩頂と裏棚へ渡れる高さは共通の当たり判定で決まる。
 * - lightPower / lightColor / lightRange：水槽灯の強さ・色・照射距離（「調整 → 照明」）
 * - lampFade：点く / 消えるまでの時間（秒）
 * - swAngle：スイッチの板の傾き（rad。入 / 切の位置）・swResist：板を倒すのに要るトルク（大きいほど固い）・swSnap：板が動く速さ
 * - pumpRamp：ポンプを止める / 動かしたときに流れが変わりきるまで（秒）・crawl：止まっている間に管の中を脚で進む速さ（流れの割合）
 * - bagMass：袋の重さ（倒れやすさ・引きずりやすさ）・bagG：袋に掛かる重力・bagFric：床との摩擦の係数
 * - bagTear：封が破れる張力（鋏の力の上限は GRIP_FORCE × 成長の握る力 × 腕の力）・bagTearT：破れるまで張り続ける時間（秒）
 * - bagX / bagZ：袋を置く所（袋の −x の面の x・−z の端の z。「袋を戻す」で使う）
 * - pellets：袋の中の粒の数・pelletSize：粒の大きさ（倍率）・pelletNutri：粒 1 個の栄養・pelletMax：床に出ている粒の上限
 * - spill：こぼれる速さの倍率・burst：破れた瞬間にこぼれる数
 *
 * 照射範囲は lightRange。旧 roomLight は室内全体に残す一律の光を表した履歴で、現在は AquaLighting で各位置の照度を求める。
 */
export const EQUIP_LIGHT_ORIGIN: Readonly<{ lightX: number; lightW: number; lightY: number }> =
  { lightX: 6.3, lightW: 3.4, lightY: 13.11 };
export const EQUIP_TUNE = {
  ...EQUIP_LIGHT_ORIGIN,
  lightH: 0.35,
  lightPower: 1,
  lightColor: 0xf2dcc0,
  lightRange: 30,
  lampFade: 0.18,
  swAngle: 0.3,
  swResist: 2.2,
  swSnap: 18,
  pumpRamp: 2.5,
  crawl: 0.35,
  bagMass: 0.18,
  bagG: 24,
  bagFric: 0.55,
  bagTear: 5.8,
  bagTearT: 0.3,
  bagX: 10.0,
  bagZ: -3.2,
  pellets: 36,
  pelletSize: 1,
  pelletNutri: 3,
  pelletMax: 24,
  spill: 1,
  burst: 7,
};

/** 照明の前後の端（後ろは棚の天板の手前の縁まで、前はガラスの上縁の少し先） */
export const LIGHT_Z = { z0: RACK.z1 + 0.06, z1: TANK.maxZ + TANK.glass + 0.18 } as const;
export const LIGHT_EMIT_Z = { z0: TANK.minZ + .2, z1: TANK.maxZ - .2 } as const;
const LIGHT_EMIT_INSET = .12;

/** LED の拡散板。発光メッシュと配光が同じ位置・寸法を使う。 */
export function lightEmitterFace() {
  const { lightX, lightY, lightW } = EQUIP_TUNE;
  const w = Math.max(0,lightW*.5-LIGHT_EMIT_INSET), y = lightY-.004;
  return { min: [lightX-w,y,LIGHT_EMIT_Z.z0] as V3, max: [lightX+w,y,LIGHT_EMIT_Z.z1] as V3 };
}

/** 旧フィールドの固有属性を、照明設定の標準値として読めるようにする。 */
export function legacyTankLightDefaults(layout: FieldLayout): Record<string, number> {
  const attrs = ownEdit('equip:light', layout)?.a;
  const defaults: Record<string, number> = {};
  for (const [key, id] of [['power','lightPower'], ['color','lightColor'], ['range','lightRange']]) {
    const value = attrs?.[key];
    if (typeof value === 'number') defaults[`equip.${id}`] = value;
  }
  return defaults;
}

/** 電源タップの口の機器の名前（スイッチの案内） */
const OUTLET_NAME = (i: number): string => (i === POWER_STRIP.plug ? 'ポンプ' : i === POWER_STRIP.light ? '照明' : i === POWER_STRIP.air ? 'エアポンプ' : '空き');

/** 口の機器（スイッチの出来事） */
export type OutletDevice = 'pump' | 'light' | 'air' | 'none';
const OUTLET_DEVICE = (i: number): OutletDevice => (i === POWER_STRIP.plug ? 'pump' : i === POWER_STRIP.light ? 'light' : i === POWER_STRIP.air ? 'air' : 'none');

export type EquipEvent =
  | { kind: 'switch'; i: number; on: boolean; device: OutletDevice; at: V3 }
  | { kind: 'thud'; at: V3; power: number }
  | { kind: 'rip'; at: V3 }
  | { kind: 'spill'; at: V3; n: number }
  | { kind: 'strain'; at: V3; k: number };

// ---------------- 照明 ----------------

/** 水槽の照明の当たり判定（本体 + 前後の脚）。調整値の位置からそのつど作る（設定ボードで動かせる） */
export class EquipLight implements Mover {
  readonly name = 'light';
  readonly box: Box = { min: [0, 0, 0], max: [0, 0, 0] };
  readonly body: Box = { min: [0, 0, 0], max: [0, 0, 0] };
  readonly legs: Box[] = [{ min: [0, 0, 0], max: [0, 0, 0] }, { min: [0, 0, 0], max: [0, 0, 0] }];

  constructor() {
    this.refresh();
  }

  /** 調整値から形を作り直す（毎フレーム呼んでも軽い） */
  refresh() {
    const T = EQUIP_TUNE, x0 = T.lightX - T.lightW / 2, x1 = T.lightX + T.lightW / 2, y0 = T.lightY, y1 = T.lightY + T.lightH;
    set(this.body, x0, y0, LIGHT_Z.z0, x1, y1, LIGHT_Z.z1);
    // 脚：ガラスの上縁（TANK.topY）から本体の下面まで（前後のガラスにまたがる）
    const g = TANK.glass;
    set(this.legs[0], x0 + 0.25, TANK.topY, TANK.minZ - g - 0.12, x1 - 0.25, y0, TANK.minZ + 0.14);
    set(this.legs[1], x0 + 0.25, TANK.topY, TANK.maxZ - 0.14, x1 - 0.25, y0, TANK.maxZ + g + 0.12);
    set(this.box, x0, TANK.topY, LIGHT_Z.z0, x1, y1, LIGHT_Z.z1);
  }

  sd(x: number, y: number, z: number): number {
    return Math.min(sdBox(x, y, z, this.body), sdBox(x, y, z, this.legs[0]), sdBox(x, y, z, this.legs[1]));
  }

  /** 上面の高さ */
  get top(): number {
    return this.body.max[1];
  }
}

function set(b: Box, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  b.min[0] = x0; b.min[1] = y0; b.min[2] = z0;
  b.max[0] = x1; b.max[1] = y1; b.max[2] = z1;
}

/** 鋏の力の上限（成長の握る力・腕の力） */
export function clawGrip(): number {
  return GRIP_FORCE * GROWTH_MUL.grip * CLAW_TUNE.arm;
}

// ---------------- スイッチ ----------------

/** シーソーの板の半分の大きさ（x = 横、y = 縦、z = 厚み。手前の面から外へ） */
export const ROCKER = { hx: 0.24, hy: 0.22, z0: -0.03, z1: 0.09 } as const;

/**
 * 電源タップの口ごとのシーソー（ハサミで挟んで倒す）。板は手前の側面の口の下にあり、横の軸（x）まわりに回る。
 * 角度が正 = 上の半分が手前へ出ている = 入。挟んだ点に掛かる鋏のばねの力のトルクで傾き、真ん中を越えると反対側へ倒れる
 */
export class SwitchRocker implements GrabCreature {
  readonly p: V3 = [0, 0, 0];
  readonly rb = 0.12;
  readonly bonus = 0.04;
  readonly soft = 0;
  readonly touchSound = 'shell' as const;
  readonly slipReach = 0.09;
  /** 回る軸の点（手前の面の上、板の真ん中） */
  readonly pivot: V3;
  readonly yaw: number;
  readonly size: number;
  private readonly cy: number;
  private readonly sy: number;
  /** 角度（rad）・倒れている側（+1 = 入, −1 = 切）・挟まれている・切り替えた後（離すまで切り替えない） */
  ang: number;
  side: 1 | -1;
  held = false;
  latched = false;
  /** 離してから切り替えの止めを外すまで（秒）：倒れた瞬間に鋏が滑って挟み直しても、行き来しない */
  unlatchT = 0;
  /** このフレームに鋏から受けたトルク（x 軸まわり） */
  tau = 0;
  /** 挟んだ点（板の座標） */
  private readonly local: V3 = [0, 0, 0];
  private readonly tmp: V3 = [0, 0, 0];

  constructor(readonly i: number, on: boolean, private readonly wall?: { pivot: V3; yaw: number; label: string }) {
    const P = POWER_STRIP;
    const cx = P.x0 + P.pitch * (i + 0.5) - 0.12;
    this.pivot = wall?.pivot ?? [cx, P.y0 + 0.07 + ROCKER.hy + 0.02, P.z1];
    this.yaw = wall?.yaw ?? 0;
    this.cy = Math.cos(this.yaw);
    this.sy = Math.sin(this.yaw);
    this.size = wall ? 1.7 : 1;
    this.side = on ? 1 : -1;
    this.ang = this.side * EQUIP_TUNE.swAngle;
    this.toWorld([0, 0, .05], this.p);
  }

  get name(): string {
    return `スイッチ（${this.wall?.label ?? OUTLET_NAME(this.i)}）`;
  }

  get grip(): number {
    return clawGrip();
  }

  get on(): boolean {
    return this.side > 0;
  }

  thick(): number {
    return 0.08 * this.size;
  }

  set(on: boolean) {
    this.side = on ? 1 : -1;
    this.ang = this.side * EQUIP_TUNE.swAngle;
  }

  /** 板の座標 → 世界 */
  toWorld(l: readonly number[], out: V3): V3 {
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    const z = l[1] * s + l[2] * c;
    out[0] = this.pivot[0] + this.size * (this.cy * l[0] + this.sy * z);
    out[1] = this.pivot[1] + this.size * (l[1] * c - l[2] * s);
    out[2] = this.pivot[2] + this.size * (-this.sy * l[0] + this.cy * z);
    return out;
  }

  /** 世界 → 板の座標 */
  toLocal(x: number, y: number, z: number, out: V3): V3 {
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    const dx = x - this.pivot[0], dy = y - this.pivot[1], dz = z - this.pivot[2];
    const localZ = dx * this.sy + dz * this.cy;
    out[0] = (dx * this.cy - dz * this.sy) / this.size;
    out[1] = (dy * c + localZ * s) / this.size;
    out[2] = (-dy * s + localZ * c) / this.size;
    return out;
  }

  grabbable(): boolean {
    return true;
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    const l = this.toLocal(from[0], from[1], from[2], this.tmp);
    const qx = clamp(l[0], -ROCKER.hx, ROCKER.hx), qy = clamp(l[1], -ROCKER.hy, ROCKER.hy), qz = clamp(l[2], ROCKER.z0, ROCKER.z1);
    const d = Math.hypot(l[0] - qx, l[1] - qy, l[2] - qz) * this.size;
    if (d > 0.6) return null;
    return { p: this.toWorld([qx, qy, qz], [0, 0, 0]), d };
  }

  gripPoint(): readonly number[] {
    return this.toWorld(this.local, this.p);
  }

  aim(at: readonly number[]) {
    const l = this.toLocal(at[0], at[1], at[2], this.tmp);
    this.local[0] = clamp(l[0], -ROCKER.hx, ROCKER.hx);
    // （真ん中の辺りを狙ったときは、手前へ出ている半分の縁にかかる：入なら上・切なら下。出ている側を押し込むと切り替わる。
    //   真ん中ちょうどはトルクが出ず、鋏の高さ（体の中心の辺り）は板の真ん中に近いので、そのままでは倒せない）
    const y = clamp(l[1], -ROCKER.hy, ROCKER.hy);
    this.local[1] = Math.abs(y) < 0.15 ? this.side * 0.15 : y;
    this.local[2] = ROCKER.z1;
    this.toWorld(this.local, this.p);
  }

  onGrab() {
    this.held = true;
  }

  onRelease() {
    this.held = false;
    this.unlatchT = 1.8;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const p = this.toWorld(this.local, this.p);
    const ex = a1[0] - p[0], ey = a1[1] - p[1], ez = a1[2] - p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, 2.0, this.grip, out);
    // x 軸まわりのトルク：板の面に垂直な力（押し込む・引き出す）× 軸からの高さ（板の座標）。
    // （面に沿って持ち上げる・押し下げる力は数えない：鋏の高さは板の真ん中に近く、上下の力が押し込む力を打ち消していた）
    const fn = -out[1] * Math.sin(this.ang) + (out[0] * this.sy + out[2] * this.cy) * Math.cos(this.ang);
    this.tau += this.local[1] * fn;
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
  }

  update(dt: number): boolean {
    const T = EQUIP_TUNE, A = T.swAngle;
    // 切り替え後、鋏が同じ場所で滑っても離すまでは行き来しない。
    if (this.latched && !this.held && (this.unlatchT -= dt) <= 0) this.latched = false;
    const push = this.held && !this.latched ? clamp(this.tau / Math.max(0.05, T.swResist), -2.4 * A, 2.4 * A) : 0;
    const target = clamp(this.side * A + push, -A * 1.05, A * 1.05);
    this.ang += (target - this.ang) * (1 - Math.exp(-dt * T.swSnap));
    this.tau = 0;
    if (!this.held || this.latched || this.ang * this.side >= -0.12 * A) return false;
    this.set(!this.on);
    this.ang *= 0.7;
    this.latched = true;
    return true;
  }
}

/** 電源タップのスイッチ全部（口の数だけのシーソー）。入 / 切の出来事を返す */
export class SwitchBank {
  readonly rockers: SwitchRocker[] = [];

  constructor(on: readonly boolean[]) {
    for (let i = 0; i < POWER_STRIP.n; i++) this.rockers.push(new SwitchRocker(i, on[i] ?? !POWER_STRIP.off.includes(i)));
  }

  get states(): boolean[] {
    return this.rockers.map((r) => r.on);
  }

  set(i: number, on: boolean) {
    this.rockers[i]?.set(on);
  }

  update(dt: number, out: EquipEvent[]) {
    for (const r of this.rockers) {
      if (r.update(dt)) {
        const at = r.toWorld([0, 0, ROCKER.z1], [0, 0, 0]);
        out.push({ kind: 'switch', i: r.i, on: r.on, device: OUTLET_DEVICE(r.i), at });
      }
    }
  }
}

// ---------------- エサの袋 ----------------

/** 袋の大きさ（W = 厚み（x）、H = 高さ、D = 幅（z）、seal = 上の封の高さ） */
export const BAG = { W: 1.3, H: 4.6, D: 3.6, seal: 0.5 } as const;

/**
 * 台の中のエサの袋。袋の座標：u = 厚み（−W..0。0 = 倒れる側の面）、v = 高さ（0..H。H = 封）、w = 幅（−D/2..D/2）。
 * 倒れる側の下の辺（px, 床, pz）を軸に z 軸まわりへ phi だけ +x 側へ傾く（π/2 = 横に倒れて封が +x を向く）
 */
export class FoodBag implements Mover {
  readonly name = 'cabinetBag';
  readonly box: Box = { min: [0, 0, 0], max: [0, 0, 0] };
  readonly y0 = CABINET.floorTop;
  px = 0;
  pz = 0;
  phi = 0;
  /** 傾きの速さ（rad/秒）・床の上を滑る速さ */
  w = 0;
  vx = 0;
  vz = 0;
  open = false;
  /** 封の破れの進み（0..1） */
  tear = 0;
  /** 中に残っている粒の数 */
  left = EQUIP_TUNE.pellets;
  /** このフレームに鋏から受けたトルク（z 軸まわり）・力（水平） */
  tau = 0;
  fx = 0;
  fz = 0;
  /** 体と封の両方を挟まれている（片方の鋏で押さえている：滑らない） */
  bodyHeld = false;
  sealHeld = false;
  /** 封を引いている張力（表示・音） */
  tension = 0;

  constructor() {
    this.reset();
  }

  reset() {
    const T = EQUIP_TUNE;
    this.px = T.bagX + BAG.W;
    this.pz = T.bagZ + BAG.D / 2;
    this.phi = this.w = this.vx = this.vz = this.tear = this.tension = 0;
    this.open = false;
    this.left = Math.max(0, Math.round(T.pellets));
    this.refreshBox();
  }

  get lying(): boolean {
    return this.phi >= Math.PI / 2 - 1e-4;
  }

  /** 袋の座標 → 世界 */
  toWorld(u: number, v: number, w: number, out: V3): V3 {
    const c = Math.cos(this.phi), s = Math.sin(this.phi);
    out[0] = this.px + u * c + v * s;
    out[1] = this.y0 - u * s + v * c;
    out[2] = this.pz + w;
    return out;
  }

  /** 世界 → 袋の座標 */
  toLocal(x: number, y: number, z: number, out: V3): V3 {
    const c = Math.cos(this.phi), s = Math.sin(this.phi);
    const dx = x - this.px, dy = y - this.y0;
    out[0] = dx * c - dy * s;
    out[1] = dx * s + dy * c;
    out[2] = z - this.pz;
    return out;
  }

  private readonly lt: V3 = [0, 0, 0];

  sd(x: number, y: number, z: number): number {
    const l = this.toLocal(x, y, z, this.lt);
    return sdBox(l[0], l[1], l[2], LOCAL_BOX);
  }

  refreshBox() {
    const b = this.box, c: V3 = [0, 0, 0];
    b.min[0] = b.min[1] = b.min[2] = Infinity;
    b.max[0] = b.max[1] = b.max[2] = -Infinity;
    for (const u of [-BAG.W, 0]) for (const v of [0, BAG.H]) for (const w of [-BAG.D / 2, BAG.D / 2]) {
      this.toWorld(u, v, w, c);
      for (let k = 0; k < 3; k++) {
        b.min[k] = Math.min(b.min[k], c[k]);
        b.max[k] = Math.max(b.max[k], c[k]);
      }
    }
  }

  /** 袋の口（封の真ん中）と、口の向き（袋の高さの向き） */
  mouth(out: V3): V3 {
    return this.toWorld(-BAG.W / 2, BAG.H + 0.05, 0, out);
  }

  axis(): [number, number] {
    return [Math.sin(this.phi), Math.cos(this.phi)];
  }

  /**
   * 1 フレーム：鋏のトルクで傾く（重心が倒れる側の辺を越えたら倒れる）・倒れた後は鋏の力で床を滑る。
   * blockers（カニの体の球）に当たる所へは傾かない（袋がカニに寄りかかって止まる。どくと倒れる）
   */
  update(dt: number, blockers: readonly { x: number; y: number; z: number; r: number }[], out: EquipEvent[]) {
    const T = EQUIP_TUNE, m = Math.max(0.02, T.bagMass), g = T.bagG;
    if (!this.lying) {
      const I = (m * (BAG.W * BAG.W + BAG.H * BAG.H)) / 3;
      const c = Math.cos(this.phi), s = Math.sin(this.phi);
      // 重心の、倒れる側の辺からの水平の位置（負 = 辺の内側：起き上がる向きへ戻る）
      const rcx = (-BAG.W / 2) * c + (BAG.H / 2) * s;
      const alpha = (rcx * m * g - this.tau) / I;
      this.w += alpha * dt;
      this.w *= Math.exp(-dt * 1.4);
      if (this.phi <= 0 && this.w < 0) this.w = 0;
      const prev = this.phi;
      this.phi = clamp(this.phi + this.w * dt, 0, Math.PI / 2);
      if (this.phi > prev) for (const b of blockers) {
        if (this.sd(b.x, b.y, b.z) < b.r * 0.92) {
          this.phi = prev;
          this.w = 0;
          break;
        }
      }
      if (this.phi >= Math.PI / 2 - 1e-4) {
        this.phi = Math.PI / 2;
        const at = this.toWorld(-BAG.W / 2, BAG.H * 0.6, 0, [0, 0, 0]);
        out.push({ kind: 'thud', at, power: clamp(Math.abs(this.w) / 3, 0.2, 1) });
        this.w = 0;
      }
    } else if (this.bodyHeld && this.sealHeld) {
      // 片方の鋏で押さえて、もう片方で封を引いている：滑らない（張力が上がる）
      this.vx = this.vz = 0;
    } else {
      // 床の上を滑る（鋏の力 − 摩擦）
      this.vx += (this.fx / m) * dt;
      this.vz += (this.fz / m) * dt;
      const sp = Math.hypot(this.vx, this.vz), dec = T.bagFric * g * dt;
      if (sp <= dec) this.vx = this.vz = 0;
      else {
        this.vx -= (this.vx / sp) * dec;
        this.vz -= (this.vz / sp) * dec;
      }
      const nx = this.px + this.vx * dt, nz = this.pz + this.vz * dt;
      // 台の中に収める（濾過槽・電源タップ・段の箱に重ならない）
      const C = CABINET;
      // （封の側は台の壁から 1 m 空ける：封の前にカニが立てる）
      const cx = clamp(nx, SUMP.maxX + 0.1, C.maxX - C.wall - BAG.H - 1.0), cz = clamp(nz, C.minZ + C.wall + BAG.D / 2 + 0.05, POWER_STRIP.z0 - BAG.D / 2 - 0.08);
      if (cx !== nx) this.vx = 0;
      if (cz !== nz) this.vz = 0;
      let blocked = false;
      const opx = this.px, opz = this.pz;
      this.px = cx;
      this.pz = cz;
      for (const b of blockers) if (this.sd(b.x, b.y, b.z) < b.r * 0.85 && this.sdAt(opx, opz, b) > this.sd(b.x, b.y, b.z)) blocked = true;
      if (blocked) {
        this.px = opx;
        this.pz = opz;
        this.vx = this.vz = 0;
      }
    }
    this.tau = this.fx = this.fz = 0;
    this.refreshBox();
  }

  private sdAt(px: number, pz: number, b: { x: number; y: number; z: number }): number {
    const sx = this.px, sz = this.pz;
    this.px = px;
    this.pz = pz;
    const d = this.sd(b.x, b.y, b.z);
    this.px = sx;
    this.pz = sz;
    return d;
  }

  /** いま動いている速さ（こぼれる量に使う） */
  get agitation(): number {
    return Math.hypot(this.vx, this.vz) + Math.abs(this.w) * 1.5;
  }
}

const LOCAL_BOX: Box = { min: [-BAG.W, 0, -BAG.D / 2], max: [0, BAG.H, BAG.D / 2] };

/** 袋の体（封以外）を挟む：立っている間は引くと傾く、倒れた後は引きずる・押さえる */
export class BagBodyGrip implements GrabCreature {
  readonly name = 'エサの袋';
  readonly p: V3 = [0, 0, 0];
  readonly rb = 0.3;
  readonly bonus = 0.03;
  readonly soft = 0.35;
  readonly touchSound = 'plant' as const;
  readonly slipReach = 0.1;
  private readonly local: V3 = [0, 0, 0];
  private readonly tmp: V3 = [0, 0, 0];

  constructor(readonly bag: FoodBag) {}

  get grip(): number {
    return clawGrip();
  }

  thick(): number {
    return 0.05;
  }

  grabbable(): boolean {
    return true;
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    const B = this.bag, l = B.toLocal(from[0], from[1], from[2], this.tmp);
    // （封のすぐ脇も袋の体として挟める：封の側から近づいたカニが、片方の鋏で封・もう片方で袋を押さえられる。
    //   同じ物を左右の鋏で取り合わないので、先に挟んだ鋏と違う方を、もう片方の鋏が挟む）
    const qu = clamp(l[0], -BAG.W, 0), qv = clamp(l[1], 0, BAG.H - 0.05), qw = clamp(l[2], -BAG.D / 2, BAG.D / 2);
    const d = Math.hypot(l[0] - qu, l[1] - qv, l[2] - qw);
    if (d > 0.6) return null;
    return { p: B.toWorld(qu, qv, qw, [0, 0, 0]), d };
  }

  gripPoint(): readonly number[] {
    return this.bag.toWorld(this.local[0], this.local[1], this.local[2], this.p);
  }

  aim(at: readonly number[]) {
    const l = this.bag.toLocal(at[0], at[1], at[2], this.tmp);
    this.local[0] = clamp(l[0], -BAG.W, 0);
    this.local[1] = clamp(l[1], 0, BAG.H - 0.05);
    this.local[2] = clamp(l[2], -BAG.D / 2, BAG.D / 2);
    this.gripPoint();
  }

  onGrab() {
    this.bag.bodyHeld = true;
  }

  onRelease() {
    this.bag.bodyHeld = false;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const B = this.bag, p = this.gripPoint();
    const ex = a1[0] - p[0], ey = a1[1] - p[1], ez = a1[2] - p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, Math.max(0.3, EQUIP_TUNE.bagMass * 4), this.grip, out);
    if (!B.lying) {
      // 倒れる側の下の辺まわりのトルク（z 軸）：τz = rx Fy − ry Fx
      const rx = p[0] - B.px, ry = p[1] - B.y0;
      B.tau += rx * out[1] - ry * out[0];
    } else {
      B.fx += out[0];
      B.fz += out[2];
    }
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
  }
}

/** 袋の封（上の端の薄い帯）を挟む：引くと張力がかかり、袋を押さえていると破れる */
export class BagSealGrip implements GrabCreature {
  readonly name = 'エサの袋の封';
  readonly p: V3 = [0, 0, 0];
  readonly rb = 0.15;
  readonly bonus = 0.05;
  readonly soft = 0.2;
  readonly touchSound = 'plant' as const;
  readonly slipReach = 0.1;
  private readonly local: V3 = [0, 0, 0];
  private readonly tmp: V3 = [0, 0, 0];
  /** 破れた（次の stepHeld で鋏を外す） */
  private ripped = false;
  /** 挟んでからの時間（挟んだ瞬間の鋏のばねの揺れでは破れない） */
  private heldT = 0;

  constructor(readonly bag: FoodBag, private readonly onRip: () => void) {}

  get grip(): number {
    return clawGrip();
  }

  thick(): number {
    return 0.02;
  }

  grabbable(): boolean {
    return !this.bag.open;
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    if (this.bag.open) return null;
    const B = this.bag, l = B.toLocal(from[0], from[1], from[2], this.tmp);
    // （倒れた袋の封は柔らかい帯で、床の側まで垂れている：どの高さでも挟める。立っている袋は真ん中の継ぎ目だけ）
    const uw = B.lying ? BAG.W / 2 : 0.05;
    const qu = clamp(l[0], -BAG.W / 2 - uw, -BAG.W / 2 + uw), qv = clamp(l[1], BAG.H - BAG.seal, BAG.H), qw = clamp(l[2], -BAG.D / 2 + 0.1, BAG.D / 2 - 0.1);
    const d = Math.hypot(l[0] - qu, l[1] - qv, l[2] - qw);
    if (d > 0.6) return null;
    return { p: B.toWorld(qu, qv, qw, [0, 0, 0]), d };
  }

  gripPoint(): readonly number[] {
    // 張っている間は封が伸びて鋏の側へ寄る（破れる直前の手応え。伸びた分だけ鋏のばねが緩み、引き続けられる）
    return this.bag.toWorld(this.local[0], this.local[1] + this.bag.tear * 0.06, this.local[2], this.p);
  }

  aim(at: readonly number[]) {
    const l = this.bag.toLocal(at[0], at[1], at[2], this.tmp);
    this.local[0] = this.bag.lying ? clamp(l[0], -BAG.W + 0.05, -0.05) : -BAG.W / 2;
    this.local[1] = clamp(l[1], BAG.H - BAG.seal, BAG.H - 0.05);
    this.local[2] = clamp(l[2], -BAG.D / 2 + 0.1, BAG.D / 2 - 0.1);
    this.gripPoint();
  }

  onGrab() {
    this.bag.sealHeld = true;
    this.ripped = false;
    this.heldT = 0;
  }

  onRelease() {
    this.bag.sealHeld = false;
    this.bag.tension = 0;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const B = this.bag, T = EQUIP_TUNE, p = this.gripPoint();
    const ex = a1[0] - p[0], ey = a1[1] - p[1], ez = a1[2] - p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, 0.5, this.grip, out);
    if (this.ripped) return { force: [0, 0, 0] as V3, over: 0, tugOver: 0, stretch: 0, done: true };
    const [axx, axy] = B.axis();
    // 袋の高さの向き（口の向き）の張力
    const tension = Math.max(0, out[0] * axx + out[1] * axy);
    B.tension = tension;
    if (B.lying) {
      B.fx += out[0];
      B.fz += out[2];
    } else {
      const rx = p[0] - B.px, ry = p[1] - B.y0;
      B.tau += rx * out[1] - ry * out[0];
    }
    // 開封の力を越えて張っている間だけ破れが進む（挟んだ直後の 0.35 秒は数えない）
    this.heldT += dt;
    if (tension > T.bagTear && this.heldT > 0.35) B.tear += (dt / Math.max(0.05, T.bagTearT)) * Math.min(2, tension / T.bagTear);
    // （緩めたとき（張力が開封の力の半分より下）だけ戻る：引き続けている間の小さな緩みでは戻らない）
    else if (tension < T.bagTear * 0.5) B.tear = Math.max(0, B.tear - dt * 0.6);
    if (B.tear >= 1) {
      B.tear = 0;
      B.open = true;
      this.ripped = true;
      this.onRip();
      // 破れた瞬間：抵抗が消えて鋏が外れる（後ろへ転ぶ）
      return { force: out, over: 0, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: true };
    }
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
  }
}

// ---------------- 全体 ----------------

export interface EquipSave {
  /** 電源タップの口ごとのスイッチ（入 = true） */
  sw: boolean[];
  bag: { x: number; z: number; phi: number; open: boolean; left: number };
  /** 床に出ている粒の餌（位置） */
  pellets: [number, number, number][];
  /** 滝の侵食で削って、まだ地形へ返していない砂の体積 */
  fallSand: number;
  /** 時間をかけて流れる砂（AquaSand.SandFlow）の、落ちている粒・積もる待ち・返す砂の体積（2026-12-04。無い = 0） */
  flowSand?: number;
  /** エアレーション（AquaAir。2026-12-04。無い = 初期配置・初期設定）：風量のダイヤルの位置（0..1）・エアストーンの位置と向き */
  air?: AirSave;
  /** 省略時は全室消灯。水槽灯は sw のまま。 */
  rooms?: RoomLightsSave;
}

export interface AirSave {
  dial: number;
  stone: { p: [number, number, number]; q: [number, number, number, number] };
}

export class Equip {
  readonly light = new EquipLight();
  readonly switches: SwitchBank;
  readonly bag = new FoodBag();
  readonly bagBody: BagBodyGrip;
  readonly bagSeal: BagSealGrip;
  /** 床・水槽に出ている粒の餌 */
  readonly pellets: Prop[] = [];
  readonly events: EquipEvent[] = [];
  /** 照明・ポンプの電源（スイッチの状態） */
  get pumpOn(): boolean {
    return this.switches.rockers[POWER_STRIP.plug].on;
  }
  get lightOn(): boolean {
    return this.switches.rockers[POWER_STRIP.light].on;
  }
  /** エアポンプの電源（1 口目のスイッチ。2026-12-04。AquaAir が読む） */
  get airOn(): boolean {
    return this.switches.rockers[POWER_STRIP.air].on;
  }
  /** 照明の明るさ（0..1。点く / 消えるの途中も） */
  get lampK(): number {
    return this.stand.power.lampK;
  }
  /** 計測（設定ボードの表示）：こぼれた・食べた粒の数・開封した回数 */
  readonly stats = { spilled: 0, eaten: 0, opened: 0, clicks: 0 };
  private spillAcc = 0;
  private n = 0;
  private burstLeft = 0;

  constructor(private readonly stand: AquaStand, private readonly props: PropSystem) {
    this.switches = new SwitchBank([]);
    this.bagBody = new BagBodyGrip(this.bag);
    this.bagSeal = new BagSealGrip(this.bag, () => {
      this.stats.opened++;
      this.burstLeft = Math.round(EQUIP_TUNE.burst);
      this.events.push({ kind: 'rip', at: this.bag.mouth([0, 0, 0]) });
    });
    stand.movers.push(this.light, this.bag);
    this.registerField();
  }

  /**
   * フィールドエディターの共通の登録（live：調整値で位置を持つ物）。配置データの変換（標準からの移動・倍率）を調整値へ写す。
   * 固有属性は開発用設定ボードの調整値（param）と同じ値（名前・範囲・単位は調整値の登録から）
   */
  private registerField() {
    const T = EQUIP_TUNE, L = this.light, B = this.bag;
    const std = { x: T.lightX, y: T.lightY, w: T.lightW, bx: T.bagX, bz: T.bagZ };
    const copy = (b: Box): Box => ({ min: [...b.min] as V3, max: [...b.max] as V3 });
    registerField({
      id: 'equip:light', label: '水槽の照明', kind: 'equip', cat: '設備', adapter: 'live', box: copy(L.box), pivot: boxCenter(L.body),
      sd: (x, y, z) => L.sd(x, y, z), liveBox: () => L.box,
      ops: { move: [true, true, false], scale: [true, false, false] },
      place: (x) => {
        T.lightX = std.x + x.t[0];
        T.lightY = std.y + x.t[1];
        T.lightW = std.w * x.s[0];
        L.refresh();
      },
      attrs: [{ key: 'thick', param: 'equip.lightH', apply: 'live' }],
      note: '移動 x = 中心の x・移動 y = 下面の高さ・倍率 x = 幅。色や照射範囲は「調整 → 照明」',
    });
    registerField({
      id: 'equip:bag', label: '台の中のエサの袋（置き場所）', kind: 'equip', cat: '設備', adapter: 'live', box: copy(B.box),
      sd: (x, y, z) => B.sd(x, y, z), liveBox: () => B.box,
      ops: { move: [true, false, true] },
      place: (x) => {
        T.bagX = std.bx + x.t[0];
        T.bagZ = std.bz + x.t[2];
        this.resetBag();
      },
      attrs: [{ key: 'pellets', param: 'equip.pellets', apply: 'live' }, { key: 'mass', param: 'equip.bagMass', apply: 'live' }],
      note: '「袋を戻す」の置き場所（設備の調整値 bagX / bagZ）。動かすと袋を戻す（中身も満タン）',
    });
    // 旧形式（PR #46 の equip: lightX…bagZ の絶対値）→ 共通の変換（objects）
    FIELD_MIGRATE.push((l: FieldLayout) => {
      const e = l.equip;
      const take = (id: string, t: [number, number, number], sx: number) => {
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const o = { ...l.objects[id] };
        if (t.some((v) => Math.abs(v) > 1e-6)) o.t = t.map(r3) as V3;
        if (Math.abs(sx - 1) > 1e-6) o.s = [r3(sx), 1, 1];
        if (o.t || o.s || o.a) l.objects[id] = o;
      };
      if (e.lightX !== undefined || e.lightY !== undefined || e.lightW !== undefined) take('equip:light', [(e.lightX ?? std.x) - std.x, (e.lightY ?? std.y) - std.y, 0], (e.lightW ?? std.w) / std.w);
      if (e.bagX !== undefined || e.bagZ !== undefined) take('equip:bag', [(e.bagX ?? std.bx) - std.bx, 0, (e.bagZ ?? std.bz) - std.bz], 1);
      l.equip = {};
    });
  }

  /** 鋏で挟める部品（GrabSystem.creatures へ足す） */
  get grabbables(): GrabCreature[] {
    return [...this.switches.rockers, this.bagSeal, this.bagBody];
  }

  update(dt: number, blockers: readonly { x: number; y: number; z: number; r: number }[]) {
    const T = EQUIP_TUNE;
    this.light.refresh();
    this.switches.update(dt, this.events);
    for (const e of this.events) if (e.kind === 'switch') this.stats.clicks++;
    this.updatePower(dt);
    this.bag.update(dt, blockers, this.events);
    // 粒の餌：食べられた・取り除かれた物を外し、開いた袋からこぼす
    for (let i = this.pellets.length - 1; i >= 0; i--) if (!this.props.props.includes(this.pellets[i])) this.pellets.splice(i, 1);
    const B = this.bag;
    if (B.open && B.left > 0 && dt > 0) {
      // 口の向き：立っている（上向き）ほどこぼれない。倒れていると動かした分だけこぼれる
      const [, ay] = B.axis();
      const tilt = clamp(1.15 - ay * 1.3, 0, 1);
      this.spillAcc += dt * T.spill * tilt * (B.agitation * 2.5 + (this.burstLeft > 0 ? 14 : 0));
      let n = 0;
      while (this.spillAcc >= 1 && B.left > 0 && this.pellets.length < T.pelletMax && n < 4) {
        this.spillAcc -= 1;
        this.spawnPellet();
        if (this.burstLeft > 0) this.burstLeft--;
        n++;
      }
      if (this.pellets.length >= T.pelletMax) this.spillAcc = Math.min(this.spillAcc, 1);
      if (n > 0) this.events.push({ kind: 'spill', at: B.mouth([0, 0, 0]), n });
    }
  }

  /** 出来事を取り出す（main が音・表示へ） */
  drain(): EquipEvent[] {
    return this.events.splice(0);
  }

  private spawnPellet(at?: readonly number[], vel?: readonly number[]): Prop {
    const B = this.bag, T = EQUIP_TUNE;
    const s = clamp(T.pelletSize, 0.4, 2) * (0.85 + Math.random() * 0.3);
    const m = at ?? B.mouth([0, 0, 0]);
    const [ax, ay] = B.axis();
    const x = at ? m[0] : m[0] + ax * 0.05, y = at ? m[1] : m[1] + ay * 0.05 + (Math.random() - 0.5) * 0.25 * ax, z = at ? m[2] : m[2] + (Math.random() - 0.5) * BAG.D * 0.6;
    const pr = this.props.add(`pellet${this.n++}`, 'pellet', x, z, y + 0.5, s, Math.random() * Math.PI * 2);
    pr.p[0] = x;
    pr.p[1] = Math.max(y, ROOM.floorY + pr.semi[1]);
    pr.p[2] = z;
    pr.food = { kind: 'pellet', size: s };
    if (vel) pr.v.splice(0, 3, vel[0], vel[1], vel[2]);
    else if (!at) {
      const sp = 0.8 + Math.random() * 1.2;
      pr.v[0] = ax * sp + (Math.random() - 0.5) * 0.6;
      pr.v[1] = ay * sp + Math.random() * 0.5;
      pr.v[2] = (Math.random() - 0.5) * 0.9;
    }
    pr.awake = !at;
    this.pellets.push(pr);
    if (!at) {
      B.left--;
      this.stats.spilled++;
    }
    return pr;
  }

  /** 粒を食べ終えた（main の食べ物の窓口） */
  removePellet(pr: Prop) {
    const k = this.pellets.indexOf(pr);
    if (k >= 0) this.pellets.splice(k, 1);
    this.props.remove(pr);
    this.stats.eaten++;
  }

  /** 袋を元の所へ戻す（中身も満タン・床の粒は消す）：開発用設定ボード */
  resetBag() {
    for (const pr of this.pellets.splice(0)) this.props.remove(pr);
    this.bag.reset();
    this.spillAcc = 0;
    this.burstLeft = 0;
  }

  setPower(device: 'pump' | 'light' | 'air', on: boolean) {
    this.switches.set(device === 'pump' ? POWER_STRIP.plug : device === 'air' ? POWER_STRIP.air : POWER_STRIP.light, on);
  }

  updatePower(dt: number) {
    const T = EQUIP_TUNE, P = this.stand.power;
    P.pumpK = approach(P.pumpK, Number(this.pumpOn), dt / Math.max(0.05, T.pumpRamp));
    P.lampK = approach(P.lampK, Number(this.lightOn), dt / Math.max(0.02, T.lampFade));
    P.crawl = T.crawl;
  }

  toSave(fallSand: number, flowSand = 0): EquipSave {
    const B = this.bag;
    return {
      sw: this.switches.states,
      bag: { x: B.px, z: B.pz, phi: B.phi, open: B.open, left: B.left },
      pellets: this.pellets.slice(0, Math.max(0, Math.round(EQUIP_TUNE.pelletMax))).map((p) => [p.p[0], p.p[1], p.p[2]] as [number, number, number]),
      fallSand: Math.max(0, fallSand),
      ...(Number.isFinite(flowSand) && flowSand !== 0 ? { flowSand } : {}),
    };
  }

  restore(s: EquipSave) {
    s.sw.forEach((on, i) => this.switches.set(i, on));
    const P = this.stand.power;
    P.pumpK = this.pumpOn ? 1 : 0;
    P.lampK = this.lightOn ? 1 : 0;
    for (const pr of this.pellets.splice(0)) this.props.remove(pr);
    const B = this.bag;
    B.reset();
    // （袋の状態が壊れていた：元の所・閉じた袋のまま）
    if (Number.isFinite(s.bag.x) && Number.isFinite(s.bag.z) && s.bag.left >= 0) {
      B.px = s.bag.x;
      B.pz = s.bag.z;
      B.phi = clamp(s.bag.phi, 0, Math.PI / 2);
      // （倒れかけの途中で保存した：立てて置く）
      if (B.phi < Math.PI / 2 - 1e-3) B.phi = 0;
      B.open = s.bag.open;
      B.left = Math.max(0, Math.round(s.bag.left));
      B.refreshBox();
    }
    for (const p of s.pellets) this.spawnPellet(p);
  }
}

function approach(v: number, target: number, step: number): number {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}
