// エアレーション（ゲームロジック側。Three.js に依存しない）。2026-12-04。
//
// 実在の機器を参考にした（出典・寸法の根拠は docs/aquarium/aeration/report.md）：
// - エアポンプ：水作「水心 SSPP-3S」（エア量ダイヤル調整式。販売店の表記で 約 幅 75〜80 × 奥行 145〜155 × 高さ 45〜50 mm・約 290 g・
//   最大吐出量 2.5 L/分（水深 25 cm で 1.5 L/分）・消費電力 2.8 W・吐出口 1・消音室・防振の脚ゴム）。裏の棚の天板（以前エサの袋を置いていた所）に置く。
// - エアストーン：いぶきエアストーン 23φ×60（セラミックの円柱。一方の端に継ぎ手）。AquaGrab の Prop（種類 airstone・円柱の剛体）。
// - 半透明のエアチューブ（内径 4 / 外径 6 mm）・ガラスに留める吸盤・電源コード（電源タップの 1 口目）。
//
// 縮尺：1 mm = MM（0.0177）。エビ（全長 26 mm）= 0.46、カニの甲羅（約 27 mm）= 0.48 と同じ縮尺。
//
// 仕組み（共通の仕組みの再利用）：
// - 電源：電源タップの 1 口目のスイッチ（AquaEquip の SwitchBank。照明・濾過のポンプとは別の口）。切ると新しい泡が止まり、出た泡は水面まで上って消え、
//   上昇流はゆっくり弱まって止まる。ダイヤルの位置は電源と関係なく保つ（最小の風量 ≠ 電源の切）。
// - ダイヤル：鋏で挟んで回す（GrabCreature。スイッチ・袋と同じ鋏の仕組み）。挟んだ点に掛かる力の、軸まわりのトルクが固さを越えると回る。
//   回せる範囲 DIAL_SPAN（3/4 回転）。位置 0..1 が風量（最小 flowMin 〜 最大 flowMax）に一致する。
// - 水流：AquaCurrent の setCurrent（上昇流の柱・水面で外へ広がる流れ・底の流れ）。カニ・仲間・小魚・エビ・物（水の抵抗）・砂・砂煙りが同じ流れを読む。
//   水流の強さは実際の風量（ダイヤル × 電源 × 水深による減り）だけで決まり、泡の描画の品質・数（AquaAirView）とは独立。
// - エアストーン：チューブの長さ（最後の吸盤から tubeLen）より遠くへは行かない（引き戻す。鋏の把持は保つ）。水面より上では泡・流れを出さない。
// - フィールドエディター：共通の登録（live）。エアポンプ・エアストーン（置き場所）・吸盤（ガラスの上）・チューブ（属性）。

import { clamp } from '../core/math';
import { CLAW_TUNE, clawSpring, GRIP_FORCE, PROP_KIND, qrot, type GrabCreature, type Prop, type PropSystem, type V3 } from './AquaGrab';
import { GROWTH_MUL } from './AquaGrowth';
import { TANK } from './aquaConst';
import { RACK, sdBox, type AquaStand, type Box, type Mover } from './AquariumStand';
import { setCurrent } from './AquaCurrent';
import { registerField } from './AquaField';
import type { AirSave } from './AquaEquip';

/** 1 mm（ワールドの単位） */
export const MM = 0.0177;

/**
 * エアレーションの調整（開発用設定ボード「エアレーション」）
 * - flowMin / flowMax：ダイヤルの最小 / 最大の位置の風量（L/分。最大 = 製品の最大吐出量 2.5）・depthLoss：水深 1 m あたりの風量の減り（25 cm で 1.5 L/分 → 1.6）
 * - dialResist：ダイヤルを回すのに要るトルク・dialSpeed：トルクに対する回る速さ
 * - current：水流の強さ（倍率）・currentR：水流の届く範囲（倍率）・stir：底を洗う強さ（砂煙りの倍率）・fade：電源を切った後に水流が弱まる時間（秒）
 * - stoneMass / stoneSink：エアストーンの重さ（カニ = 1）・水中で沈む強さ（浮力の逆）・tubeLen：最後の吸盤からエアストーンまでのチューブの長さ（m）
 * - hum：作動音の大きさ（0..1）
 * - 描画（AquaAirView。水流・物理は変わらない）：bubbleOn・bubbleRate（数）・bubbleMax（同時に出ている泡の上限）・bubbleSize・bubbleRise・
 *   bubbleWobble・bubbleAlpha（透明度：ディザで抜く）・ripple（水面の波紋）・quality（品質：数と波紋の細かさに掛ける。遠い・画面外は自動で減らす）
 */
export const AIR_TUNE = {
  flowMin: 0.5,
  flowMax: 2.5,
  depthLoss: 1.6,
  dialResist: 0.3,
  dialSpeed: 1.8,
  current: 1,
  currentR: 1,
  stir: 1,
  fade: 2.2,
  stoneMass: 0.9,
  stoneSink: 5.0,
  tubeLen: 4.2,
  hum: 0.5,
  bubbleOn: 1,
  bubbleRate: 1,
  bubbleMax: 240,
  bubbleSize: 1,
  bubbleRise: 1,
  bubbleWobble: 1,
  bubbleAlpha: 0.85,
  ripple: 1,
  quality: 1,
};

/** 計測（開発用設定ボードの「設備」・デバッグ表示）：ロジック・描画の時間（ms、平均）・泡の数 */
export const AIR_STATS = { logicMs: 0, viewMs: 0, bubbles: 0, emitted: 0, pulls: 0, sandWakes: 0 };

/** ダイヤルの回る範囲（rad。3/4 回転：製品の資料で確かめられなかったので一般的な可変の弁のつまみの範囲） */
export const DIAL_SPAN = Math.PI * 1.5;

/**
 * エアポンプの形（ポンプの座標：原点 = 底の中心、+z = 吐出口の側（長い向き）、+y = 上）。
 * 本体 = 角の丸い箱（脚ゴムの上）、ダイヤル = 前の面（水槽の側）の右寄りのつまみ（軸 = +z）、吐出口 = 前の面の左寄りのノズル、コード = 後ろの面の下。
 * （ダイヤルの位置は製品の写真で確かめられなかった。本体は登れない樹脂なので、棚の天板に立つカニの鋏が届く前の面に置いた）
 */
export const PUMP = {
  w: 78 * MM,
  d: 150 * MM,
  h: 48 * MM,
  feet: 4 * MM,
  corner: 18 * MM,
  edge: 7 * MM,
  dialR: 15 * MM,
  dialH: 8 * MM,
  /** ダイヤルの中心（前の面の上：横の位置・底からの高さ） */
  dialX: 18 * MM,
  dialY: 26 * MM,
  nipR: 3 * MM,
  nipL: 11 * MM,
  /** 吐出口の高さ（底から）・横の位置 */
  nipY: 18 * MM,
  nipX: -21 * MM,
} as const;

/** エアストーンの形（Prop の座標：軸 = x、+x の端に継ぎ手）。継ぎ手の長さ・ノズル */
export const STONE = {
  half: PROP_KIND.airstone.semi[0],
  r: PROP_KIND.airstone.semi[1],
  cap: 7 * MM,
  nipL: 8 * MM,
  nipR: 2.6 * MM,
} as const;

/** チューブの外径の半分（外径 6 mm） */
export const TUBE_R = 3 * MM;
/** 吸盤の半径（直径 約 20 mm）・ガラスから外へ出る厚み */
export const CUP = { r: 10 * MM, t: 9 * MM } as const;
/** 後ろのガラスの内側の面の z（チューブ・吸盤はここに沿う） */
const GLASS_Z = TANK.minZ;

/** 標準の配置（フィールドエディターの基準）：ポンプの底の中心・向き、エアストーンの置き場所、吸盤（後ろのガラスの x, y） */
const STD = {
  pump: { x: 2.35, z: -13.6, yaw: 0 },
  // （エアストーン：後ろのガラス際の開けた砂地。水草の森（x −15〜−4）と滝の崖（x > 2）の間で、照明の下の水がよく動く所。
  //   飼い主が後ろの角寄りにチューブを垂らして置く、よくある置き方。カニのために置いた物ではない）
  stone: { x: -1.6, z: -9.0, yaw: 0.35 },
  cups: [[0.95, 12.2], [0.55, 9.4], [0.05, 6.6], [-0.35, 3.9]] as [number, number][],
};

/** エアポンプ（棚の天板に置いた本体。当たり判定 = 本体の角の丸い箱）と、電源・風量の状態 */
export class AirPump implements Mover {
  readonly name = 'airPump';
  readonly box: Box = { min: [0, 0, 0], max: [0, 0, 0] };
  /** 底の中心・向き（y 軸まわり。0 = 吐出口が +z） */
  x = STD.pump.x;
  y: number = RACK.top;
  z = STD.pump.z;
  yaw = STD.pump.yaw;
  /** ダイヤルの位置（0..1 = 最小..最大の風量）・回った角度（rad。表示）・このフレームのトルク */
  dial = 0.6;
  tau = 0;
  /** 挟まれている */
  held = false;
  /** 電源（スイッチ）・いま出ている風量（L/分。電源・ダイヤル・水深で決まる）・振動（0..1） */
  on = true;
  air = 0;
  vib = 0;
  /** 形が変わった回数（AquaAirView が作り直す） */
  rev = 0;

  constructor() {
    this.refresh();
  }

  /** ポンプの座標 → 世界 */
  toWorld(lx: number, ly: number, lz: number, out: V3 = [0, 0, 0]): V3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    out[0] = this.x + lx * c + lz * s;
    out[1] = this.y + ly;
    out[2] = this.z - lx * s + lz * c;
    return out;
  }

  /** 世界 → ポンプの座標 */
  toLocal(x: number, y: number, z: number, out: V3 = [0, 0, 0]): V3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = x - this.x, dz = z - this.z;
    out[0] = dx * c - dz * s;
    out[1] = y - this.y;
    out[2] = dx * s + dz * c;
    return out;
  }

  refresh() {
    const P = PUMP, b = this.box, c: V3 = [0, 0, 0];
    b.min[0] = b.min[1] = b.min[2] = Infinity;
    b.max[0] = b.max[1] = b.max[2] = -Infinity;
    for (const lx of [-P.w / 2, P.w / 2]) for (const lz of [-P.d / 2 - 0.1, P.d / 2 + P.nipL]) for (const ly of [0, P.feet + P.h]) {
      this.toWorld(lx, ly, lz, c);
      for (let k = 0; k < 3; k++) {
        b.min[k] = Math.min(b.min[k], c[k]);
        b.max[k] = Math.max(b.max[k], c[k]);
      }
    }
    this.rev++;
  }

  private readonly lt: V3 = [0, 0, 0];

  /** 当たり判定：本体（角の丸い箱）・ダイヤル（円柱）。脚ゴムの分だけ浮いている（脚は細いので本体の下面まで埋める） */
  sd(x: number, y: number, z: number): number {
    const P = PUMP, l = this.toLocal(x, y, z, this.lt);
    const body = sdRoundBox(l[0], l[1] - P.feet - P.h / 2 + P.feet / 2, l[2], P.w / 2, (P.h + P.feet) / 2, P.d / 2, P.corner, P.edge);
    const dx = l[0] - P.dialX, dy = l[1] - P.feet - P.dialY;
    const dial = Math.max(Math.hypot(dx, dy) - P.dialR, Math.abs(l[2] - P.d / 2 - P.dialH / 2 + 0.01) - P.dialH / 2 - 0.01);
    return Math.min(body, dial);
  }

  /** ダイヤルの中心（つまみの表の面）の世界の位置 */
  dialCenter(out: V3 = [0, 0, 0]): V3 {
    return this.toWorld(PUMP.dialX, PUMP.feet + PUMP.dialY, PUMP.d / 2 + PUMP.dialH, out);
  }

  /** 吐出口のノズルの先（チューブの付け根）と、ノズルの向き */
  outlet(out: V3 = [0, 0, 0]): V3 {
    return this.toWorld(PUMP.nipX, PUMP.feet + PUMP.nipY, PUMP.d / 2 + PUMP.nipL, out);
  }

  outletDir(): [number, number, number] {
    return [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
  }

  /** 電源コードの出る所（後ろの面の下） */
  cordOut(out: V3 = [0, 0, 0]): V3 {
    return this.toWorld(PUMP.w * 0.25, PUMP.feet + 6 * MM, -PUMP.d / 2 - 0.02, out);
  }

  /** 設定の風量（L/分。ダイヤルの位置から） */
  get setFlow(): number {
    const T = AIR_TUNE;
    return T.flowMin + (Math.max(T.flowMin, T.flowMax) - T.flowMin) * clamp(this.dial, 0, 1);
  }
}

/** 角の丸い箱（半分の大きさ hx, hy, hz、平面の角の丸み rc、上下の縁の丸み re）の距離 */
export function sdRoundBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, rc: number, re: number): number {
  // 平面（xz）の角の丸い長方形
  const qx = Math.abs(x) - hx + rc, qz = Math.abs(z) - hz + rc;
  const d2 = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - rc;
  // 高さと合わせて、上下の縁を丸める
  const qy = Math.abs(y) - hy + re, qp = d2 + re;
  return Math.hypot(Math.max(qp, 0), Math.max(qy, 0)) + Math.min(Math.max(qp, qy), 0) - re;
}

/** 鋏の力の上限（成長の握る力・腕の力） */
function clawGrip(): number {
  return GRIP_FORCE * GROWTH_MUL.grip * CLAW_TUNE.arm;
}

/**
 * 風量調整のダイヤル（鋏で挟んで回す）。挟む所はつまみの側面のぎざぎざ（と表の面の縁）。挟んだ点はつまみの座標（角度・表の面からの深さ）で持ち、
 * つまみと一緒に回る。鋏のばねの力の、つまみの軸（ポンプの前向き）まわりのトルクを AirPump.tau へ足す
 */
export class AirDial implements GrabCreature {
  readonly name = 'エアポンプのダイヤル';
  readonly p: V3 = [0, 0, 0];
  readonly rb = PUMP.dialR + 0.02;
  readonly bonus = 0.05;
  readonly soft = 0;
  readonly touchSound = 'shell' as const;
  readonly slipReach = 0.09;
  /** 挟んだ点：つまみの座標の角度（回る前の基準）・表の面からの深さ */
  private ang = 0;
  private dy = 0;
  private readonly c: V3 = [0, 0, 0];

  constructor(readonly pump: AirPump) {}

  get grip(): number {
    return clawGrip();
  }

  thick(): number {
    return 0.06;
  }

  grabbable(): boolean {
    return true;
  }

  /**
   * つまみの回転（ポンプの座標の xy 平面の角度 t = atan2(y, x) に足す量。前（+z）から見て t が減る向き = 時計回り）。
   * 時計回りに回すと風量が増える（ダイヤルの位置 0..1 × DIAL_SPAN）
   */
  private rot(): number {
    return -this.pump.dial * DIAL_SPAN;
  }

  /** つまみの座標（角度 a・表の面からの深さ dz）→ 世界 */
  private point(a: number, dz: number, out: V3): V3 {
    const P = PUMP, t = a + this.rot();
    return this.pump.toWorld(P.dialX + Math.cos(t) * P.dialR, P.feet + P.dialY + Math.sin(t) * P.dialR, P.d / 2 + P.dialH - dz, out);
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    const P = PUMP, l = this.pump.toLocal(from[0], from[1], from[2], this.c);
    const a = Math.atan2(l[1] - P.feet - P.dialY, l[0] - P.dialX) - this.rot();
    const dz = clamp(P.d / 2 + P.dialH - l[2], 0.01, P.dialH - 0.01);
    const p = this.point(a, dz, [0, 0, 0]);
    const d = Math.hypot(from[0] - p[0], from[1] - p[1], from[2] - p[2]);
    if (d > 0.6) return null;
    return { p, d };
  }

  gripPoint(): readonly number[] {
    return this.point(this.ang, this.dy, this.p);
  }

  aim(at: readonly number[]) {
    const P = PUMP, l = this.pump.toLocal(at[0], at[1], at[2], this.c);
    this.ang = Math.atan2(l[1] - P.feet - P.dialY, l[0] - P.dialX) - this.rot();
    this.dy = clamp(P.d / 2 + P.dialH - l[2], 0.01, P.dialH - 0.01);
    this.gripPoint();
  }

  onGrab() {
    this.pump.held = true;
  }

  onRelease() {
    this.pump.held = false;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const p = this.gripPoint();
    const ex = a1[0] - p[0], ey = a1[1] - p[1], ez = a1[2] - p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, 1.2, this.grip, out);
    // 軸（ポンプの前向き a）まわりのトルク τ = (r × F)·a（r = つまみの中心から挟んだ点）。前から見て時計回り = 風量が増える向き = −τ
    const c = this.pump.dialCenter(this.c), ax = this.pump.outletDir();
    const rx = p[0] - c[0], ry = p[1] - c[1], rz = p[2] - c[2];
    const tx = ry * out[2] - rz * out[1], ty = rz * out[0] - rx * out[2], tz = rx * out[1] - ry * out[0];
    this.pump.tau += -(tx * ax[0] + ty * ax[1] + tz * ax[2]);
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
  }
}

/** 吸盤（後ろのガラスの内側の面。x, y） */
export interface AirCup {
  x: number;
  y: number;
  /** ガラスの面の中での向き（z 軸まわり・ラジアン。0 = チューブを抱える爪の輪が x 向き）。フィールドエディターの回転 z で変える */
  a: number;
}

/**
 * 吸盤の形（ガラスに付く円盤・チューブを挟む爪・チューブを抱える輪）の距離。見た目（AquaAirView）とフィールドエディターの選択が
 * 同じ形を使う（2026-12-05）
 */
export function cupSd(c: AirCup, x: number, y: number, z: number): number {
  const ca = Math.cos(c.a), sa = Math.sin(c.a), dx = x - c.x, dy = y - c.y;
  const lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca, lz = z - GLASS_Z;
  const disc = Math.max(Math.hypot(lx, ly) - CUP.r + lz * 0.6, Math.abs(lz - 0.02) - 0.02);
  const clip = Math.max(Math.abs(lx) - 0.05, Math.abs(ly) - 0.035, Math.abs(lz - CUP.t * 0.5 - 0.02) - CUP.t * 0.5 - 0.02);
  const ring = Math.max(Math.abs(Math.hypot(ly, lz - (CUP.t + TUBE_R)) - TUBE_R - 0.012) - 0.014, Math.abs(lx) - 0.05);
  return Math.min(disc, clip, ring);
}

/** 吸盤の外接箱（輪の先まで） */
export function cupBox(c: AirCup): Box {
  return { min: [c.x - CUP.r - 0.04, c.y - CUP.r - 0.04, GLASS_Z - 0.02], max: [c.x + CUP.r + 0.04, c.y + CUP.r + 0.04, GLASS_Z + CUP.t + 2 * TUBE_R + 0.08] };
}

export type AirEvent = { kind: 'dialStop'; at: V3 } | { kind: 'tubeTaut'; at: V3 };

export class AirSystem {
  readonly pump = new AirPump();
  readonly dial: AirDial;
  readonly cups: AirCup[] = STD.cups.map(([x, y]) => ({ x, y, a: 0 }));
  /** エアストーンの置き場所（「エアストーンを戻す」・フィールドエディター）：中心 x, z と向き（y まわり） */
  readonly home = { ...STD.stone };
  private readonly tmpU: V3 = [0, 0, 0];
  /** チューブの形の版（吸盤・ポンプ・置き場所が変わった：AquaFlexSystem が経路を作り直す） */
  tubeRev = 0;
  tubeFlow = 1;
  /** 水流の強さ（0..1。電源を切ると fade 秒かけて弱まる）・エアストーンが水中か・水深による風量の割合 */
  curK = 0;
  submerged = true;
  depthK = 1;
  readonly events: AirEvent[] = [];
  /** 計測（開発用設定ボード）：ダイヤルが端で止まった回数・チューブが張った回数 */
  readonly stats = { dialTurns: 0, taut: 0 };
  private sandT = 0;
  private lastSand: V3 = [1e9, 0, 0];
  private lastBed = 0;
  private atStop = 0;
  private taut = false;
  private readonly tmp: V3 = [0, 0, 0];

  constructor(
    private readonly stand: AquaStand,
    private readonly props: PropSystem,
    readonly stone: Prop,
    private readonly hooks: { power: () => boolean; waterLevel: (x: number, y: number, z: number) => number; sandWake: (min: V3, max: V3) => void },
  ) {
    this.dial = new AirDial(this.pump);
    if (stand.lab) return;
    stand.movers.push(this.pump);
    this.applyStoneTune();
    this.registerField();
    this.resetStone();
  }

  /** 鋏で挟める部品（GrabSystem.creatures へ足す）。エアストーンは物（Prop）として挟む */
  get grabbables(): GrabCreature[] {
    return [this.dial];
  }

  /** 最後の吸盤の所のチューブ（エアストーンへ垂れる付け根） */
  lastCup(out: V3 = [0, 0, 0]): V3 {
    const c = this.cups[this.cups.length - 1];
    out[0] = c.x;
    out[1] = c.y;
    out[2] = GLASS_Z + CUP.t + TUBE_R;
    return out;
  }

  /** エアストーンの継ぎ手のノズルの先（チューブの先） */
  stoneNipple(out: V3 = [0, 0, 0]): V3 {
    const s = this.stone, l = qrot(s.q, STONE.half + STONE.nipL, 0, 0, out);
    out[0] += s.p[0];
    out[1] += s.p[1];
    out[2] += s.p[2];
    return out;
  }

  /** エアストーンの重さ・沈む強さを調整値に合わせる */
  applyStoneTune() {
    const T = AIR_TUNE;
    PROP_KIND.airstone.sinkG = T.stoneSink;
    this.stone.setBaseMass(T.stoneMass);
  }

  /** エアストーンを置き場所へ戻す（開発用設定ボード・フィールドエディター） */
  resetStone() {
    const H = this.home, s = this.stone;
    // （中心と両端の下の面のうち最も高い所に載せる：斜面で片方の端が埋まると、最初の当たりで弾かれて転がり出した）
    const ax = Math.cos(H.yaw), az = -Math.sin(H.yaw), e = STONE.half - 0.04;
    let g = -Infinity;
    for (const k of [-1, 0, 1]) g = Math.max(g, this.props.surfaceBelow(H.x + ax * e * k, TANK.waterY, H.z + az * e * k, [s]));
    const p = [H.x, g + STONE.r + 0.01, H.z], q = [0, Math.sin(H.yaw / 2), 0, Math.cos(H.yaw / 2)];
    // （水槽の外へ出てしまったときに戻す所も置き場所に合わせる）
    s.home.splice(0, 3, p[0], p[1], p[2]);
    s.homeQ.splice(0, 4, q[0], q[1], q[2], q[3]);
    this.props.place(s, p, q);
  }

  update(dt: number) {
    const t0 = performance.now();
    const T = AIR_TUNE, P = this.pump;
    this.applyStoneTune();
    // ---- ダイヤル：トルクが固さを越えた分だけ回る（端で止まる）----
    if (P.held && Math.abs(P.tau) > T.dialResist) {
      const w = (P.tau - Math.sign(P.tau) * T.dialResist) * T.dialSpeed;
      const before = P.dial;
      P.dial = clamp(P.dial + (w * dt) / DIAL_SPAN, 0, 1);
      if (P.dial !== before) this.stats.dialTurns++;
      const stop = P.dial <= 0 ? -1 : P.dial >= 1 ? 1 : 0;
      if (stop && stop !== this.atStop) this.events.push({ kind: 'dialStop', at: P.dialCenter() });
      this.atStop = stop;
    } else if (P.dial > 0 && P.dial < 1) this.atStop = 0;
    P.tau = 0;
    // ---- 電源・風量（ダイヤルの風量 × 水深による減り。泡・水流はこの値だけで決まる）----
    P.on = this.hooks.power();
    const s = this.stone, N = this.stoneNipple(this.tmp);
    const level = this.hooks.waterLevel(s.p[0], s.p[1], s.p[2]);
    this.submerged = s.p[1] < level - STONE.r * 0.5 && level < 500;
    const depth = this.submerged ? Math.max(0, level - s.p[1]) / (1000 * MM) : 0;
    this.depthK = clamp(1 - T.depthLoss * depth, 0.3, 1);
    const target = P.on ? P.setFlow * this.depthK * this.tubeFlow : 0;
    // （ダイヤフラム式：入れればすぐ、切ればすぐ止まる。少しだけならす）
    P.air += (target - P.air) * (1 - Math.exp(-dt / 0.15));
    if (P.air < 1e-3) P.air = 0;
    P.vib += ((P.on ? 1 : 0) - P.vib) * (1 - Math.exp(-dt / 0.08));
    // 水流：電源・水面の上で泡が止まると fade 秒かけて弱まる（入れたときは 0.8 秒で育つ）
    const k = this.submerged ? P.air / Math.max(0.1, T.flowMax) : 0;
    this.curK += (k - this.curK) * (1 - Math.exp(-dt / (k > this.curK ? 0.8 : Math.max(0.1, T.fade))));
    if (this.curK < 1e-3) this.curK = 0;
    this.updateCurrents();
    // ---- チューブの長さ：最後の吸盤からノズルまでがチューブの長さを越えたら、エアストーンを引き戻す ----
    const C = this.lastCup();
    const dx = N[0] - C[0], dy = N[1] - C[1], dz = N[2] - C[2], d = Math.hypot(dx, dy, dz), L = Math.max(0.5, T.tubeLen);
    if (d > L) {
      const ux = dx / d, uy = dy / d, uz = dz / d, over = d - L;
      // （当たり判定を通して引き戻す：ガラス・管の中へ押し込まない。2026-12-05：以前は位置を直接書き換え、ガラス際で引くと
      //  エアストーンがガラス・管に入り、次の押し戻しで向こう側へ抜けた）
      this.props.moveSafe(s, [-ux * over, -uy * over, -uz * over]);
      const vn = s.v[0] * ux + s.v[1] * uy + s.v[2] * uz;
      if (vn > 0) {
        s.v[0] -= ux * vn;
        s.v[1] -= uy * vn;
        s.v[2] -= uz * vn;
      }
      s.wake();
      AIR_STATS.pulls++;
      if (over > 0.03 && !this.taut) {
        this.taut = true;
        this.stats.taut++;
        this.events.push({ kind: 'tubeTaut', at: [N[0], N[1], N[2]] });
      }
    } else if (d < L - 0.1) this.taut = false;
    // ---- 底の砂：底を洗う流れが砂を動かせる強さの間は、ときどき近くの通常の砂を「動く砂」へ入れる（AquaSand。弱い流れでは調べない）----
    this.sandT -= dt;
    const bed = this.bedSpeed();
    const moved = Math.hypot(s.p[0] - this.lastSand[0], s.p[2] - this.lastSand[2]) > 0.4;
    // （エアストーンが動いた・流れが強くなったときだけ。同じ流れの中で止まった砂は調べ直さない：2026-12-05。以前は 2.5 秒ごと）
    const stronger = bed > this.lastBed * 1.1 + 0.02;
    if (bed <= 0.35) this.lastBed = 0;
    if (this.sandT <= 0 && bed > 0.35 && (moved || stronger)) {
      this.sandT = 0;
      this.lastBed = bed;
      this.lastSand = [s.p[0], s.p[1], s.p[2]];
      const R = 0.9 * T.currentR;
      this.hooks.sandWake([s.p[0] - R, s.p[1] - 0.6, s.p[2] - R], [s.p[0] + R, s.p[1] + 0.8, s.p[2] + R]);
      AIR_STATS.sandWakes++;
    }
    const ms = performance.now() - t0;
    AIR_STATS.logicMs += (ms - AIR_STATS.logicMs) * 0.05;
  }

  /** 底を洗う流れの速さ（m/秒） */
  bedSpeed(): number {
    return 0.5 * this.curK * AIR_TUNE.current;
  }

  /** 上昇流の速さ（m/秒。柱の中心） */
  upSpeed(): number {
    return 0.9 * Math.sqrt(this.curK) * AIR_TUNE.current;
  }

  /**
   * 共通の水流（AquaCurrent）：エアストーンの位置に追従する 3 つの流れ。
   * - air:col：泡の柱（エアストーン → 水面）の上昇流。柱の太さは風量で太くなる（中心から離れると弱い）
   * - air:top：水面のそばで外へ広がる流れ（泡が水面へ着いて押し広げる）
   * - air:bed：エアストーンのまわりの底を洗う流れ（強い風量のときだけ、底砂を少し巻き上げる・動かす）
   */
  private updateCurrents() {
    const T = AIR_TUNE, s = this.stone, k = this.curK;
    const wl = TANK.waterY, x = s.p[0], z = s.p[2], y0 = s.p[1];
    const on = k > 0 && y0 < wl;
    const colH = Math.max(0.3, (wl - y0) / 2);
    setCurrent({ id: 'air:col', x, y: y0 + colH, z, dir: [0, 0, 0], speed: on ? 0.04 : 0, radius: (0.55 + 0.4 * k) * T.currentR, height: colH + 0.25, shape: 'radial', stir: 0, up: this.upSpeed() });
    setCurrent({ id: 'air:top', x, y: wl - 0.35, z, dir: [0, 0, 0], speed: on ? 0.55 * k * T.current : 0, radius: (1.4 + 1.4 * k) * T.currentR, height: 0.55, shape: 'radial', stir: 0 });
    setCurrent({ id: 'air:bed', x, y: y0 - STONE.r, z, dir: [0, 0, 0], speed: on ? this.bedSpeed() : 0, radius: 0.85 * T.currentR, height: 0.5, shape: 'radial', stir: 0.7 * T.stir });
  }

  /** 出来事を取り出す（main が音・表示へ） */
  drain(): AirEvent[] {
    return this.events.splice(0);
  }

  toSave(): AirSave {
    const s = this.stone, r = (v: number) => Math.round(v * 1e4) / 1e4;
    return { dial: r(this.pump.dial), stone: { p: [r(s.p[0]), r(s.p[1]), r(s.p[2])], q: [r(s.q[0]), r(s.q[1]), r(s.q[2]), r(s.q[3])] } };
  }

  restore(a: AirSave | undefined | null) {
    if (!a) {
      this.pump.dial = 0.6;
      this.resetStone();
      return;
    }
    this.pump.dial = clamp(a.dial, 0, 1);
    this.props.place(this.stone, a.stone.p, a.stone.q);
  }

  /**
   * フィールドエディターの共通の登録（live）：エアポンプ（棚の上で動かす・向き）・エアストーンの置き場所・吸盤（後ろのガラスの上）。
   * チューブ・電源コードの経路は、これらの位置からそのつど作る（接続の追従）。固有属性は開発用設定ボードの調整値（param）と同じ値
   */
  private registerField() {
    const P = this.pump, H = this.home, copy = (b: Box): Box => ({ min: [...b.min] as V3, max: [...b.max] as V3 });
    const std = { ...STD.pump, y: RACK.top };
    registerField({
      id: 'equip:airPump', label: 'エアポンプ（水心 SSPP-3S）', kind: 'equip', cat: '設備', adapter: 'live', box: copy(P.box),
      pivot: [P.x, P.y + PUMP.h / 2, P.z], sd: (x, y, z) => P.sd(x, y, z), liveBox: () => P.box,
      ops: { move: [true, true, true], rot: [false, true, false] },
      place: (xf) => {
        P.x = std.x + xf.t[0];
        P.y = std.y + xf.t[1];
        P.z = std.z + xf.t[2];
        P.yaw = std.yaw + (xf.r[1] * Math.PI) / 180;
        P.refresh();
        this.tubeRev++;
      },
      attrs: [{ key: 'flowMax', param: 'air.flowMax', apply: 'live' }, { key: 'flowMin', param: 'air.flowMin', apply: 'live' }, { key: 'hum', param: 'air.hum', apply: 'live' }],
      anchors: { outlet: P.outlet(), cord: P.cordOut() },
      note: '移動・向き（y）。吐出口のチューブ・電源コードはポンプの位置へ引き直す（すぐ反映）。棚の天板（y 13.4）の上に置く',
    });
    const sb = (): Box => ({ min: [H.x - 0.6, TANK.floorY, H.z - 0.6], max: [H.x + 0.6, TANK.floorY + 3, H.z + 0.6] });
    const stoneStd = { ...STD.stone };
    registerField({
      id: 'equip:airStone', label: 'エアストーン（置き場所）', kind: 'equip', cat: '設備', adapter: 'live', box: sb(),
      liveBox: () => {
        const s = this.stone, R = STONE.half + STONE.nipL;
        return { min: [s.p[0] - R, s.p[1] - R, s.p[2] - R], max: [s.p[0] + R, s.p[1] + R, s.p[2] + R] };
      },
      // 選ぶ形：今の円柱（2026-12-05）
      sd: (x, y, z) => {
        const s = this.stone, u = qrot(s.q, 1, 0, 0, this.tmpU);
        const dx = x - s.p[0], dy = y - s.p[1], dz = z - s.p[2], ax = dx * u[0] + dy * u[1] + dz * u[2];
        const rad = Math.hypot(dx - ax * u[0], dy - ax * u[1], dz - ax * u[2]);
        const qa = Math.abs(ax) - STONE.half, qr = rad - STONE.r;
        return Math.min(Math.max(qa, qr), 0) + Math.hypot(Math.max(qa, 0), Math.max(qr, 0));
      },
      ops: { move: [true, false, true], rot: [false, true, false] },
      place: (xf) => {
        H.x = stoneStd.x + xf.t[0];
        H.z = stoneStd.z + xf.t[2];
        H.yaw = stoneStd.yaw + (xf.r[1] * Math.PI) / 180;
        this.resetStone();
      },
      attrs: [{ key: 'mass', param: 'air.stoneMass', apply: 'live' }, { key: 'sink', param: 'air.stoneSink', apply: 'live' }, { key: 'tube', param: 'air.tubeLen', apply: 'live' }],
      note: '「エアストーンを戻す」の置き場所（底の砂の上へ置き直す）。チューブの長さ（最後の吸盤から）より遠くへは置けない',
    });
    this.cups.forEach((c, i) => {
      const s0 = { x: c.x, y: c.y, a: c.a };
      registerField({
        id: `equip:airCup${i + 1}`, label: `エアチューブの吸盤 ${i + 1}`, kind: 'equip', cat: '設備', adapter: 'live',
        box: cupBox(c),
        liveBox: () => cupBox(c),
        sd: (x, y, z) => cupSd(c, x, y, z),
        ops: { move: [true, true, false], rot: [false, false, true], dup: false, del: false },
        place: (xf) => {
          c.x = clamp(s0.x + xf.t[0], TANK.minX + 0.3, TANK.maxX - 0.3);
          c.y = clamp(s0.y + xf.t[1], TANK.floorY + 0.5, TANK.topY - 0.3);
          c.a = s0.a + (xf.r[2] * Math.PI) / 180;
          this.tubeRev++;
        },
        note: '後ろのガラスの内側の面に沿って動かす（x・y）・ガラスの面の中で回す（回転 z：チューブを抱える輪の向き）。チューブは順に吸盤を通る。最後の吸盤からエアストーンまでがチューブの長さ',
      });
    });
  }
}
