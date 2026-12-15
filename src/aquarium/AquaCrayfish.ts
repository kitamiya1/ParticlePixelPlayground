// 最初の外敵：アメリカザリガニ（ゲームロジック側。Three.js に依存しない）。2026-12-03。
//
// 同じ水槽で暮らす危険な隣人。淡水の水槽に 1 匹。岩陰に住処を持ち、ふだんは休む・巡回する・餌を探す（底をハサミで
// つまんで口へ運ぶ）・住処へ帰る。カニを常に追うのではなく、距離・視界（視野の角度と、地形に遮られない見通し）・触角で感じる近さ・
// 縄張り・空腹・カニとの力関係で反応する。
//
// - 遭遇の流れ：警戒（向く・触角を振る）→ 発見 → 威嚇（体を起こしてハサミを広げて構える）→ 接近 → 追跡 → 攻撃（短い突進でハサミを
//   伸ばす）→ 捕獲（届いた部位を挟む）。見えなくなると見失い（最後に見た所を探す）、しばらくで追跡を終えて住処へ帰る。
//   追跡は住処から leash まで。地形の段・岩・水の外は越えない。体の当たり判定の球（clear）が通れない狭い穴・隙間にカニが入ると
//   追えない（掘った小さな穴・岩の割れ目へ逃げられる）。カニが大きい（力関係 ratio）と、威嚇して後退し、近づかれる・挟まれると
//   水中では腹を曲げて尾を打ち、後ろへ泳いで逃げる。陸上では脚で後退する。
// - 捕獲：左右のハサミは別々に動き、閉じた瞬間にハサミの先の近くにあるカニの部位（歩脚・ハサミ・体）を挟む。挟んだ部位と、口の前の
//   引き寄せる所（アンカー）を、ばね（K・減衰）でつなぐ。力の上限は把持力（grip。挟まれているハサミは、カニに挟み返されると
//   pinchPain だけ弱まる）。カニは自分の脚で踏ん張る・引く力（drive：カニの体の大きさ・脚の数・柔らかさで決まる）の範囲でしか
//   逆らえない（main が CrabController の driveCap に渡す）。カニが把持力より強く引く（走る・岩や流木を挟んで支点にする・
//   相手のハサミを挟んで弱める）と、ばねが伸びきって把持力を越え、ハサミが滑って外れる。ザリガニは住処の方へ後ろ歩きで引きずり、
//   長く挟んでいると部位を引きちぎろうとする（tear）。部位への力は AquaLimbs.applyLoad（傷みが溜まると取れる）。
//   挟まれた歩脚・ハサミはカニが自分で切り離せる（自切）。切れた部位はザリガニが持ち帰って食べる（その間は追わない）。
//   捕食（2026-12-03）：体の大きさがザリガニに対して PREY_TUNE.maxSize 以下なら、挟んでいる間に捕食の進み（prey）が溜まり、1 で捕食
//   （カニの死亡。main が遺体を残す）。進みは甲羅を挟んでいる・両方のハサミ・小さい・柔らかいほど速く、カニが引いて抵抗している
//   （把持力に対する力の比 strain）ほど遅い。進むにつれて体を起こし、口元へ引き寄せてかじる動き＋知らせ（danger）。
//   捕食できない大きさなら、従来どおり holdMax 秒で放し、cooldown 秒は興味を失う。捕食できても giveUp 秒で放す（無限に拘束しない）。
//   遺体（meal）があれば、そこへ行って食べる（eat）。
// - プレイヤーのハサミで挟める（CrayGrip：左右のハサミ・甲羅・腹）。挟んだ力は痛み（pain）として溜まり、力関係に応じて放して逃げる。
// 見た目は crayfishModel（SDF の部位・ボーン）と CrayView（main）。関節・当たり判定・把持の位置は、ここの体の座標の計算を共有する。

import { clamp, lerp, mulberry32 } from '../core/math';
import { DISPLAY_TUNE, perceivedDisplay, type Display } from './AquaThreat';
import type { DevParams } from '../dev/DevParams';
import { clawSpring, gripFriction, type GrabCreature, type V3 } from './AquaGrab';
import type { AquariumWorld } from './AquariumWorld';
import type { Flow } from './AquariumStand';
import { stir } from './AquaStir';
import { TANK } from './aquaConst';
import { CRAY_ABD, CRAY_LEGS, crayLegRest } from './crayfishModel';
import { baseCreatureSize } from './AquaCreatureSize';
import { easeOut, MovementRecovery } from './CreatureMotion';
import { LEG_IDS, LIMB_LABEL, LIMB_TUNE, Limbs, legOf, type LimbId } from './AquaLimbs';

// ---------------- 調整値 ----------------

/**
 * ザリガニの調整値（開発用設定ボード「外敵：ザリガニ」）。長さは体の大きさ size = 1 のとき（体長 約 1.05 m。初期のカニの甲羅の幅 0.58）
 */
export const CRAY_TUNE = {
  // 体・見た目
  size: baseCreatureSize('crayfish'), clawSize: 1.0, tailLen: 1.0, legLen: 1.0, antLen: 1.0,
  colorBody: 0x7a2418, colorClaw: 0xb02c1a, colorDark: 0x3a0f0a, colorBelly: 0xc9795a,
  // 移動
  walk: 0.5, chase: 1.45, lunge: 3.4, back: 0.7, turn: 3.2, step: 0.2,
  // 知覚・縄張り
  sight: 4.5, fov: 1.15, feel: 1.1, hear: 2.6, territory: 3.6, leash: 7.5, loseT: 2.2, searchT: 3.5,
  // 威嚇・攻撃
  noticeT: 0.6, threatTime: 1.4, attackCool: 2.2, lungeR: 0.95, reachMul: 1.0,
  // 把持
  grip: 9, bodyGrip: 0.9, spring: 70, damp: 5, slipT: 0.55, traction: 16, pullSpeed: 0.32, holdMax: 7, tearAfter: 2.5, tearMul: 1.5, cooldown: 25,
  // カニの抵抗（脱出の条件）
  crabPull: 7, runPull: 1.25, passiveHold: 0.35, pinchPain: 0.7, painFlee: 2.2, courage: 1.12, softBonus: 0.4,
  // 暮らし
  hungerRate: 0.004, restMin: 8, restMax: 20, eatTime: 18,
};

export const CRAY_SWIM = {
  thrust: 4.8, flip: 6, lift: 2.15, interval: 0.34, strokes: 3,
  angle: 115, fold: 0.075, drag: 2.5, resistance: 1, silt: 1,
};
const TAIL_HOLD = 0.045;
const TAIL_RETURN = 0.13;
export const CRAY_LIMBS = { ...LIMB_TUNE, breakForce: 4, breakTime: 0.24 };
export const CRAY_REMAINS_MAX = 12;
export const CRAY_BODY = {
  autoForce: 3, autoTime: 1.1, resistance: 4, preyOn: true, preySize: 0.95, preyForce: 4.5, preyTime: 4,
  regenTime: 90, moltTime: 2.5, respawn: true, respawnTime: 120, respawnDistance: 3,
};

/**
 * 捕食の調整（開発用設定ボード「外敵：ザリガニ」の捕食）。2026-12-03
 * - time：捕食までの時間（秒。甲羅を片方のハサミで挟み、抵抗していない・体の大きさの比 1・硬い殻のとき）
 * - maxSize：捕食できる体の大きさ（カニの大きさ ÷ ザリガニの大きさ）の上限。越えると捕食せず holdMax 秒で放す
 * - limbK：歩脚・ハサミだけを挟んでいるときの進みの倍率・bothK：両方のハサミで挟んでいるとき
 * - softK：柔らかさ 1 のときに足す倍率（脱皮の直後ほど速い）・resistK：カニが引いて把持力いっぱいのときに減らす割合
 * - decay：挟んでいない間に戻る速さ（1 / 秒）・warn / warn2：知らせる進み・giveUp：捕食できても放すまでの時間（秒）
 * - on：捕食する（切ると従来の解放だけ）
 */
export const PREY_TUNE = { on: true, time: 6, maxSize: 1.5, limbK: 0.35, bothK: 1.5, softK: 1.2, resistK: 0.75, decay: 0.3, warn: 0.4, warn2: 0.75, giveUp: 24 };

export type ReleaseWhy = 'slip' | 'tired' | 'pain' | 'lost' | 'cut' | 'torn' | 'debug' | 'prey';

/** 状態の名前（デバッグ表示） */
export const CRAY_STATE_LABEL = {
  rest: '休息', patrol: '巡回', forage: '餌探し', eat: '食事', home: '住処へ帰る', alert: '警戒', notice: '発見', threat: '威嚇',
  approach: '接近', chase: '追跡', windup: '狙いを定める', lunge: '突進', bait: '餌の匂いを追う', hold: '捕獲', lost: '見失う', giveup: '追跡終了', retreat: '後退', flee: '逃走',
} as const;
export type CrayState = keyof typeof CRAY_STATE_LABEL;

export type CrayEvent =
  | { kind: 'state'; from: CrayState; to: CrayState }
  | { kind: 'grab'; side: 'L' | 'R'; part: CrabPartId }
  | { kind: 'release'; side: 'L' | 'R'; part: CrabPartId; why: ReleaseWhy }
  | { kind: 'danger'; level: 1 | 2 }
  | { kind: 'prey' }
  | { kind: 'tear'; part: LimbId }
  | { kind: 'miss'; side: 'L' | 'R' }
  | { kind: 'flip' }
  | { kind: 'threat' };

/** カニの部位（歩脚・ハサミ = LimbId、体 = 'body'） */
export type CrabPartId = LimbId | 'body';
export type CrayPartId = CrabPartId | 'tail';
export const crayClawId = (side: ClawSide): LimbId => side === 'L' ? 'clawL' : 'clawR';
const GRIP_PARTS: readonly CrayPartId[] = ['clawL', 'clawR', ...LEG_IDS, 'body', 'tail'];

/** main が毎フレーム渡すカニの状態 */
export interface CrabSense {
  concealment?: number;
  light?: number;
  night?: number;
  intercept?: (side: ClawSide, tip: readonly number[]) => boolean;
  deflect?: (id: CrabPartId, x: number, z: number) => boolean;
  display?: Display;
  x: number;
  y: number;
  z: number;
  /** 体の中心の高さ（y + 半径）・半径・速さ */
  cy: number;
  r: number;
  speed: number;
  inTank: boolean;
  /** 体の大きさ（成長の倍率）・殻の柔らかさ */
  size: number;
  soft: number;
  /** 狙える部位（いまある部位だけ。世界の点と太さ） */
  parts: { id: CrabPartId; p: readonly number[]; r: number }[];
  /** カニが引っ張れる力（N。体の大きさ・脚の数・柔らかさ・走っている）と体の重さ */
  pull: number;
  mass: number;
  grippingCray: boolean;
}

/** 捕獲の結果（カニへ返す力） */
export interface CrayTug {
  ax: number;
  ay: number;
  az: number;
  /** 引っ張られている力（N）と把持力の比（表示・振動） */
  force: number;
  strain: number;
}

type ClawSide = 'L' | 'R';

export interface CrayClaw {
  side: ClawSide;
  /** 1 = 左（体の +X）・−1 = 右 */
  sx: 1 | -1;
  /** 体の座標の、肩・いまのハサミの先・目標 */
  readonly shoulder: V3;
  readonly tip: V3;
  readonly target: V3;
  /** 開き（0 = 閉 … 1 = 大きく開く） */
  open: number;
  openT: number;
  /** 挟んでいる部位（null = 空）と、挟んでいる時間・滑りの溜まり・ばねの伸び（前のフレーム）・力 */
  hold: CrabPartId | null;
  holdT: number;
  slipT: number;
  prevStretch: number;
  force: number;
  /** カニに挟み返されている強さ（0..1。このフレーム） */
  pinch: number;
  counter: number;
  /** 閉じる途中（攻撃）・閉じる時刻 */
  closing: number;
  /** ちぎった部位を持っている（食べる） */
  carry: LimbId | null;
}

export class Crayfish {
  readonly limbs = new Limbs(undefined, CRAY_LIMBS);
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  /** 体を起こす角（威嚇）と坂の傾き（rad。前が上がる = +） */
  raise = 0;
  slope = 0;
  /** 腹を曲げる量（0..1）・歩行の位相・速さ */
  curl = 0;
  phase = 0;
  speed = 0;
  /** 体の上下（底を離れている間） */
  vy = 0;
  air = false;
  present = true;
  heldByCrab = 0;
  /** 離れた部位を二点で押さえられた間だけ、尾打ちの可動域が小さくなる。 */
  restraint = 0;
  state: CrayState = 'rest';
  stateT = 0;
  /** 住処（岩陰）と、巡回・餌探しの目標 */
  readonly home: V3 = [0, 0, 0];
  homeYaw = 0;
  private tx = 0;
  private tz = 0;
  hunger = 0.3;
  pain = 0;
  cooldown = 0;
  /** カニを最後に見た所・見えなくなってからの時間・見えているか */
  readonly lastSeen: V3 = [0, 0, 0];
  unseenT = 99;
  sees = false;
  senseT = 0;
  attackT = 0;
  /** 水中での逃走速度・尾打ちの経過時間と回数 */
  readonly swimV: V3 = [0, 0, 0];
  swimming = false;
  private strokeT = 0;
  private displayCooldown = 0;
  private strokes = 0;
  private strokeHeading = 0;
  private testSwim = false;
  private readonly flow: Flow = { vx: 0, vy: 0, vz: 0, k: 0, ride: false };
  readonly recovery = new MovementRecovery();
  private walked = false;
  private side = 1;
  /** 引っ張られた・押された外からの力（N。カニのハサミ・体の押し合い。毎フレーム 0 へ） */
  readonly extF: V3 = [0, 0, 0];
  readonly drag: V3 = [0, 0, 0];
  readonly claws: [CrayClaw, CrayClaw];
  readonly events: CrayEvent[] = [];
  readonly stats = { grabs: 0, slips: 0, tears: 0, flees: 0, tailStrokes: 0, swimContacts: 0, misses: 0, notices: 0, lost: 0, maxForce: 0, preys: 0 };
  private readonly rng = mulberry32(4242);
  /** 捕獲の時間の合計（直近。長く捕まえていたら興味を失う） */
  private holdSum = 0;
  /** 捕食の進み（0..1。1 で捕食）・捕食できる大きさか（挟んでいる間）・知らせた段階 */
  prey = 0;
  preyable = false;
  private warned = 0;
  /** 食べに行く遺体（x, z。main が決める。無ければ null） */
  meal: [number, number] | null = null;
  bait?: { point: readonly number[]; eat: () => boolean };
  private sniffWait = 0;
  private pursuit = 0;
  private aim: V3 = [0,0,0];
  /** 住処ごとの気質。同じ場所での再開時にも一定。 */
  temperament?: number;
  get boldness() { return this.temperament ?? (.5 + .5 * Math.sin(this.home[0]*13 + this.home[2]*7)); }
  readonly blocked = new Set<ClawSide>();

  constructor(private readonly world: AquariumWorld, home: readonly number[]) {
    const mk = (side: ClawSide, sx: 1 | -1): CrayClaw => ({ side, sx, shoulder: [0, 0, 0], tip: [0, 0, 0], target: [0, 0, 0], open: 0.2, openT: 0.2, hold: null, holdT: 0, slipT: 0, prevStretch: 0, force: 0, pinch: 0, counter: 0, closing: -1, carry: null });
    this.claws = [mk('L', 1), mk('R', -1)];
    this.setHome(home[0], home[2]);
    this.placeHome();
  }

  get s(): number {
    return CRAY_TUNE.size;
  }
  get mass(): number {
    return 3 * this.s ** 3;
  }
  get canHunt(): boolean {
    return this.limbs.has('clawL') || this.limbs.has('clawR');
  }
  /** 当たり判定の球の半径（狭い所を通れるか） */
  get clearR(): number {
    return 0.27 * this.s;
  }
  /** ハサミの届く長さ（肩から） */
  get reach(): number {
    return 0.5 * this.s * CRAY_TUNE.clawSize * CRAY_TUNE.reachMul;
  }
  /** 腕の長さ（肩 → 肘）・手の長さ（肘 → 先） */
  get armLen(): number {
    return 0.24 * this.s * CRAY_TUNE.clawSize;
  }
  get handLen(): number {
    return 0.27 * this.s * CRAY_TUNE.clawSize;
  }
  get holding(): boolean {
    return this.claws.some((c) => c.hold !== null);
  }

  /** 標準の胴体で、保存位置や住処から頭と尾を出せるか。 */
  fits(x: number, y: number, z: number, yaw: number) {
    const r = this.clearR;
    if (!this.world.insideTank(x, z, r)) return false;
    for (const a of [-.55 * CRAY_TUNE.tailLen, 0, .4]) {
      const px = x + Math.sin(yaw) * a * this.s, pz = z + Math.cos(yaw) * a * this.s;
      if (!this.world.insideTank(px, pz, r * .5) ||
          this.world.contactSolid(px, y + r, pz) < r * (a === 0 ? .76 : .43)) return false;
    }
    return true;
  }

  setHome(x: number, z: number) {
    const w = this.world;
    this.home[0] = x;
    this.home[2] = z;
    this.home[1] = w.surfaceBelow(x, 8, z);
  }

  /** 住処へ戻す（開発用設定ボード・生成） */
  placeHome() {
    this.x = this.home[0];
    this.z = this.home[2];
    this.y = this.home[1];
    this.heading = this.homeYaw;
    this.vy = 0;
    this.air = false;
    this.swimming = this.testSwim = false;
    this.swimV.fill(0);
    this.extF.fill(0);
    this.drag.fill(0);
    this.curl = this.raise = this.slope = this.speed = this.restraint = 0;
    this.displayCooldown = this.pursuit = this.sniffWait = this.senseT = 0;
    this.sees = false;
    this.bait = undefined;
    this.blocked.clear();
    this.prey = this.warned = this.attackT = this.holdSum = 0;
    for (const c of this.claws) {
      c.hold = null;
      c.carry = null;
      c.closing = -1;
      this.restTip(c, c.tip);
    }
    this.setState('rest');
    this.stateT = 0;
  }

  resizeClaws() {
    for (const c of this.claws) this.clampTip(c);
  }

  // ---------------- 体の座標 ----------------

  get tailBend(): number {
    return this.curl * CRAY_SWIM.angle * Math.PI / 180;
  }

  /** 腹部の中央・尾扇の基部（体の座標。描画と同じ節の回転） */
  tailLocal(out: V3, fan = false): V3 {
    const s = this.s, tl = CRAY_TUNE.tailLen;
    const a = 0.05 + this.tailBend * CRAY_ABD.fold1;
    const b = a + this.tailBend * CRAY_ABD.fold2;
    const l1 = CRAY_ABD.seg1 * s * tl, l2 = CRAY_ABD.seg2 * s * tl;
    out[0] = 0;
    out[1] = CRAY_ABD.base[1] * s - Math.sin(a) * l1 - Math.cos(a) * 0.005 * s;
    out[2] = CRAY_ABD.base[2] * s - Math.cos(a) * l1 + Math.sin(a) * 0.005 * s;
    if (fan) {
      out[1] -= Math.sin(b) * l2 + Math.cos(b) * 0.005 * s;
      out[2] -= Math.cos(b) * l2 - Math.sin(b) * 0.005 * s;
    }
    return out;
  }

  /** 体の座標 → 世界（体を起こす角・坂の傾きは後ろの付け根のまわり。脚は根の座標なので pitch = false） */
  toWorld(l: readonly number[], out: V3 = [0, 0, 0], pitch = true): V3 {
    let lx = l[0], ly = l[1], lz = l[2];
    if (pitch) {
      const a = this.raise + this.slope, s = this.s;
      const py = 0.14 * s, pz = -0.12 * s;
      const qy = ly - py, qz = lz - pz, c = Math.cos(a), sn = Math.sin(a);
      ly = py + qy * c + qz * sn;
      lz = pz - qy * sn + qz * c;
    }
    const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
    out[0] = this.x + lx * ch + lz * sh;
    out[1] = this.y + ly;
    out[2] = this.z - lx * sh + lz * ch;
    return out;
  }

  /** 世界 → 体の座標（toWorld の逆） */
  toLocal(p: readonly number[], out: V3 = [0, 0, 0]): V3 {
    const dx = p[0] - this.x, dy = p[1] - this.y, dz = p[2] - this.z;
    const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
    const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;
    const a = this.raise + this.slope, s = this.s;
    const py = 0.14 * s, pz = -0.12 * s;
    const qy = dy - py, qz = lz - pz, c = Math.cos(a), sn = Math.sin(a);
    out[0] = lx;
    out[1] = py + qy * c - qz * sn;
    out[2] = pz + qy * sn + qz * c;
    return out;
  }

  /** 肩の位置（体の座標） */
  shoulderLocal(c: CrayClaw, out: V3): V3 {
    const s = this.s;
    out[0] = c.sx * 0.1 * s;
    out[1] = 0.15 * s;
    out[2] = 0.27 * s;
    return out;
  }

  /** ハサミの構え（体の座標）：ふだんは前へ少し下げて揃える */
  private restTip(c: CrayClaw, out: V3): V3 {
    const s = this.s * CRAY_TUNE.clawSize;
    this.shoulderLocal(c, out);
    out[0] += c.sx * 0.13 * s;
    out[1] -= 0.06 * s;
    out[2] += 0.36 * s;
    return out;
  }

  /** 口の前の、挟んだ物を引き寄せる所（体の座標） */
  private mouthPoint(c: CrayClaw, out: V3): V3 {
    const s = this.s;
    out[0] = c.sx * 0.11 * s;
    out[1] = 0.12 * s;
    out[2] = 0.52 * s;
    return out;
  }

  /** 当たり判定の球（世界）：頭胸部・腹の前・腹の後ろ・左右のハサミ */
  spheres(): { p: V3; r: number; part: 'body' | 'tail' | 'clawL' | 'clawR' }[] {
    const s = this.s;
    const out: { p: V3; r: number; part: 'body' | 'tail' | 'clawL' | 'clawR' }[] = [
      { p: this.toWorld([0, 0.19 * s, 0.13 * s]), r: 0.16 * s, part: 'body' },
      { p: this.toWorld(this.tailLocal([0, 0, 0])), r: 0.12 * s, part: 'tail' },
      { p: this.toWorld(this.tailLocal([0, 0, 0], true)), r: 0.08 * s, part: 'tail' },
    ];
    for (const c of this.claws) {
      if (!this.limbs.has(crayClawId(c.side))) continue;
      const h = this.handCenter(c);
      out.push({ p: this.toWorld(h), r: 0.07 * s * CRAY_TUNE.clawSize, part: c.side === 'L' ? 'clawL' : 'clawR' });
    }
    return out;
  }

  /** 根の座標での歩脚姿勢。把持点と描画で同じ歩幅・巻き込みを使う。 */
  legPose(sx: 1 | -1, i: number, hip: V3, foot: V3): number {
    const L = CRAY_LEGS[i], s = this.s, len = s * CRAY_TUNE.legLen * (i === 0 ? 0.92 : 1);
    const a = this.raise + this.slope, py = 0.14 * s, pz = -0.12 * s;
    const y = L.hip[1] * s - py, z = L.hip[2] * s - pz;
    hip[0] = sx * L.hip[0] * s;
    hip[1] = py + y * Math.cos(a) + z * Math.sin(a);
    hip[2] = pz - y * Math.sin(a) + z * Math.cos(a);
    const moving = this.air ? 0 : Math.min(1, this.speed / (0.15 * s));
    const ph = this.phase + ((i + (sx > 0 ? 0 : 1)) % 2) * Math.PI;
    const tuck = this.air ? 0.4 + this.curl * 0.6 : this.curl;
    foot[0] = sx * L.out * len * (1 - 0.35 * tuck);
    foot[1] = Math.max(0, Math.cos(ph)) * 0.05 * s * moving + (this.air ? 0.04 * s : 0) + tuck * 0.06 * s;
    foot[2] = L.fwd * len + Math.sin(ph) * 0.07 * s * moving + tuck * 0.1 * s;
    return len;
  }

  /** 部位の中心と半径。中心は体の根の座標（体の傾きを織り込み済み）。 */
  gripCenter(part: CrayPartId, out: V3): number {
    const s = this.s, leg = part === 'body' || part === 'tail' ? null : legOf(part);
    if (leg) {
      const foot: V3 = [0, 0, 0], len = this.legPose(leg.sx, leg.i, out, foot);
      const reach = Math.hypot(...crayLegRest(leg.sx, len));
      const d = Math.hypot(foot[0] - out[0], foot[1] - out[1], foot[2] - out[2]);
      const k = 0.62 * clamp(d / reach, 0.7, 1.35) * reach / Math.max(1e-4, d);
      for (let i = 0; i < 3; i++) out[i] = lerp(out[i], foot[i], k);
      return 0.035 * s;
    }
    let r: number;
    if (part === 'clawL' || part === 'clawR') {
      this.handCenter(this.claws[part === 'clawL' ? 0 : 1], out);
      r = 0.06 * s * CRAY_TUNE.clawSize;
    } else if (part === 'tail') {
      this.tailLocal(out);
      r = 0.11 * s;
    } else {
      out[0] = 0;
      out[1] = 0.19 * s;
      out[2] = 0.13 * s;
      r = 0.15 * s;
    }
    const a = this.raise + this.slope, py = 0.14 * s, pz = -0.12 * s;
    const y = out[1] - py, z = out[2] - pz;
    out[1] = py + y * Math.cos(a) + z * Math.sin(a);
    out[2] = pz - y * Math.sin(a) + z * Math.cos(a);
    return r;
  }

  /** 手（掌）の中ほど（体の座標）：肘と先の間 */
  handCenter(c: CrayClaw, out: V3 = [0, 0, 0]): V3 {
    const e = this.elbow(c);
    for (let i = 0; i < 3; i++) out[i] = e[i] + (c.tip[i] - e[i]) * 0.45;
    return out;
  }

  /** 肘（体の座標）：肩 → 先の 2 関節。肘は外・上へ張る */
  elbow(c: CrayClaw, out: V3 = [0, 0, 0]): V3 {
    const S = this.shoulderLocal(c, [0, 0, 0]), T = c.tip;
    const dx = T[0] - S[0], dy = T[1] - S[1], dz = T[2] - S[2];
    const d = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const a = this.armLen, b = this.handLen;
    const dd = clamp(d, Math.abs(a - b) + 1e-3, a + b - 1e-3);
    const x = (a * a - b * b + dd * dd) / (2 * dd);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    const ux = dx / d, uy = dy / d, uz = dz / d;
    // 張る向き：外（sx·X）と上の混ぜ合わせを、肩 → 先に直交させる
    let px = c.sx * 0.8, py = 0.6, pz = 0;
    const k = px * ux + py * uy + pz * uz;
    px -= ux * k;
    py -= uy * k;
    pz -= uz * k;
    const pl = Math.hypot(px, py, pz) || 1;
    out[0] = S[0] + ux * x + (px / pl) * h;
    out[1] = S[1] + uy * x + (py / pl) * h;
    out[2] = S[2] + uz * x + (pz / pl) * h;
    return out;
  }

  // ---------------- 移動 ----------------

  private wet(y: number): boolean {
    return y + 0.35 * this.s < TANK.waterY;
  }

  /** (nx, nz) へ進めるか：水の中・水槽の中・段が低い・体の球が通る隙間がある。進めるなら床の高さ */
  canStep(nx: number, nz: number, stepLen: number, land = false): number | null {
    const w = this.world, s = this.s;
    if (!land && (!w.insideTank(nx, nz, 0.45 * s) || w.pipeClear(nx, nz) < 0.3 * s)) return null;
    const fy = land ? w.contactSurfaceBelow(nx, this.y + 0.45 * s, nz) : w.surfaceBelow(nx, this.y + 0.45 * s, nz);
    const rise = fy - this.y;
    if (rise > Math.max(CRAY_TUNE.step * s * this.limbs.mul.step, stepLen * 1.2)) return null;
    if (this.y - fy > 0.6 * s) return null;
    if (!land && !this.wet(fy)) return null;
    const R = this.clearR;
    if (w.contactSolid(nx, fy + R + 0.03 * s, nz) < R * 0.92) return null;
    return fy;
  }

  /** (tx, tz) の向きへ speed で歩く（back = 後ろ向きに下がる：顔は faceX, faceZ へ）。進めなければ左右にずらす。進めたか */
  private walk(tx: number, tz: number, speed: number, dt: number, back = false, land = false): boolean {
    const dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return true;
    const step = Math.min(speed * this.limbs.mul.speed * dt, d);
    const base = Math.atan2(dx, dz);
    const recovery = this.recovery;
    this.walked = true;
    recovery.tickDetour(this,dt,.18*this.s);
    const aim = recovery.detourFor > 0 && !back ? recovery.detourHeading : base;
    for (const off of [0, this.side * 0.5, -this.side * 0.5, this.side * 1.0, -this.side * 1.0, this.side * 1.5, -this.side * 1.5]) {
      const a = aim + off;
      const nx = this.x + Math.sin(a) * step, nz = this.z + Math.cos(a) * step;
      const fy = this.canStep(nx, nz, step, land);
      if (fy === null) continue;
      if (off !== 0) this.side = off > 0 ? 1 : -1;
      this.x = nx;
      this.z = nz;
      if (this.y - fy > 0.06 * this.s) this.air = true;
      else this.y += (fy - this.y) * (1 - Math.exp(-dt * 18));
      if (!back) this.face(Math.sin(a), Math.cos(a), dt);
      this.speed = step / Math.max(1e-4, dt);
      this.phase += (step / (0.18 * this.s)) * (back ? -1 : 1);
      recovery.watch(this,dt,true,.06*this.s);
      return true;
    }
    recovery.contact(this.x+Math.sin(aim)*step,this.y+this.clearR,this.z+Math.cos(aim)*step);
    if (recovery.watch(this,dt,true,.06*this.s,false,.55) && !back && recovery.detourFor===0) recovery.detour(this,base,1.1);
    this.speed = 0;
    return false;
  }

  /** 向きを (dx, dz) へ（turn の速さまで） */
  face(dx: number, dz: number, dt: number, k = 1) {
    if (Math.hypot(dx, dz) < 1e-4) return;
    const h = Math.atan2(dx, dz);
    let e = h - this.heading;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    const m = CRAY_TUNE.turn * k * dt;
    this.heading += clamp(e, -m, m);
    this.heading = Math.atan2(Math.sin(this.heading), Math.cos(this.heading));
    if (Math.abs(e) > 0.05) this.phase += Math.min(Math.abs(e), m) * 2;
  }

  /** 床へ寄せる・落ちる・固体から出す */
  private settle(dt: number, land = false) {
    const w = this.world, s = this.s;
    const surface = land ? w.contactSurfaceBelow : w.surfaceBelow;
    const fy = surface.call(w, this.x, this.y + 0.45 * s, this.z);
    if (this.air || this.y > fy + 0.06 * s) {
      this.air = true;
      this.vy -= 4.5 * dt;
      this.vy = Math.max(this.vy, -3);
      this.y += this.vy * dt;
      if (this.y <= fy) {
        this.y = fy;
        this.vy = 0;
        this.air = false;
      }
    } else {
      this.vy = 0;
      this.y += (fy - this.y) * (1 - Math.exp(-dt * 18));
    }
    const cy = this.y+this.clearR, gap = w.contactSolid(this.x,cy,this.z)-this.clearR*.5;
    this.recovery.separating = gap<0;
    if (gap<0) {
      this.recovery.contact(this.x,cy,this.z);
      easeOut(this,gap,dt*1.4,w.contactNormal(this.x,cy,this.z),
        (x,y,z) => w.contactSolid(x,y+this.clearR,z)-this.clearR*.5);
    }
    // 坂：頭と尾の下の床の高さから
    const ch = Math.sin(this.heading), cz = Math.cos(this.heading), L = 0.3 * s;
    const fa = surface.call(w, this.x + ch * L, this.y + 0.4 * s, this.z + cz * L), fb = surface.call(w, this.x - ch * L, this.y + 0.4 * s, this.z - cz * L);
    const sl = clamp(Math.atan2(fa - fb, 2 * L), -0.45, 0.45);
    this.slope += (sl - this.slope) * (1 - Math.exp(-dt * 6));
  }

  /** 外からの力（カニのハサミで引かれた・体で押された）で滑る（踏ん張る力を越えた分だけ） */
  private applyExternal(dt: number, land = false) {
    const F = this.extF, s = this.s;
    const fl = Math.hypot(F[0], F[2]);
    // 横からの力、突進の踏み替え、二点での押さえ込みには弱い。
    const across=Math.abs(F[0]*Math.cos(this.heading)-F[2]*Math.sin(this.heading))/Math.max(.001,fl);
    const stance=(this.state==='lunge'?.55:1)*(1-.44*across)*(1-.4*this.restraint);
    const tr = CRAY_TUNE.traction * s ** 3 * this.limbs.mul.pull * stance;
    const m = this.mass;
    if (fl > tr) {
      const k = (fl - tr) / fl / m;
      this.drag[0] += F[0] * k * dt;
      this.drag[2] += F[2] * k * dt;
    }
    this.drag[0] *= Math.exp(-dt * 6);
    this.drag[2] *= Math.exp(-dt * 6);
    const sp = Math.hypot(this.drag[0], this.drag[2]);
    if (sp > 1e-3) {
      const nx = this.x + this.drag[0] * dt, nz = this.z + this.drag[2] * dt;
      if (this.canStep(nx, nz, sp * dt + 0.02, land) !== null) {
        this.x = nx;
        this.z = nz;
      } else this.drag[0] = this.drag[2] = 0;
    }
    F[0] = F[1] = F[2] = 0;
  }

  private get swimCeiling(): number {
    return this.world.waterLevelAt(this.x, this.y, this.z) - this.clearR - 0.03 * this.s;
  }

  /** 水中は底の高さで移動を決めず、今いる高さで胴と尾の余白を調べる。 */
  private swimClearance(x: number, y: number, z: number, bx: number, bz: number): number {
    const w = this.world, s = this.s, r = this.clearR;
    const body = w.contactSolid(x, y + r + 0.025 * s, z) - r * 0.93;
    if (body < 0) return body;
    const tail = (0.18 + (1 - this.curl) * 0.34 * CRAY_TUNE.tailLen) * s;
    return Math.min(body, w.contactSolid(x + bx * tail, y + 0.16 * s, z + bz * tail) - 0.10 * s);
  }

  private beginStroke(c: CrabSense, first: boolean) {
    const dx = this.x - c.x, dz = this.z - c.z, d = Math.hypot(dx, dz) || 1;
    const bx = -Math.sin(this.heading), bz = -Math.cos(this.heading);
    const away = this.testSwim ? 0 : first ? 0.35 : 0.6;
    const desired = Math.atan2(lerp(bx, dx / d, away), lerp(bz, dz / d, away));
    const y = Math.min(this.swimCeiling, this.y + 0.13 * this.s);
    let best = -Infinity, direction = this.heading + Math.PI;
    for (const offset of [0, this.side * 0.65, -this.side * 0.65, this.side * 1.25, -this.side * 1.25]) {
      const a = desired + offset, x = Math.sin(a), z = Math.cos(a);
      const reach = 0.34 * this.s;
      const room = this.swimClearance(this.x + x * reach, y, this.z + z * reach, x, z);
      const score = Math.min(0.25 * this.s, room) - Math.abs(offset) * 0.12 * this.s;
      if (score > best) {
        direction = a;
        best = score;
      }
    }
    // 体の旋回は尾打ちと滑走の間に少しずつ追従する。
    this.strokeHeading = direction;
    this.strokeT = 0;
    this.strokes++;
    this.stats.tailStrokes++;
    this.events.push({ kind: 'flip' });
    if (CRAY_SWIM.silt > 0) {
      const p = this.toWorld(this.tailLocal(this.tmp, true), this.tmp2);
      const fy = this.world.surfaceBelow(p[0], p[1] + 0.12 * this.s, p[2]);
      const near = clamp(1 - Math.max(0, p[1] - fy) / (0.36 * this.s), 0, 1);
      if (near > 0) stir('creatureThrash', p[0], fy, p[2], CRAY_SWIM.silt * near, { dir: [-Math.sin(direction), 0.4, -Math.cos(direction)] });
    }
  }

  private swimEscape(dt: number, c: CrabSense, threatened: boolean) {
    const T = CRAY_SWIM, s = this.s, V = this.swimV;
    const recovery = T.fold + TAIL_HOLD + TAIL_RETURN;
    const interval = Math.max(T.interval, recovery);
    if (!this.strokes || (this.strokes < Math.round(T.strokes) && (threatened || this.testSwim) && this.strokeT >= interval)) {
      this.beginStroke(c, this.strokes === 0);
    }
    this.face(-Math.sin(this.strokeHeading), -Math.cos(this.strokeHeading), dt, 3);
    const before = clamp(this.strokeT / T.fold, 0, 1);
    this.strokeT += dt;
    const fold = clamp(this.strokeT / T.fold, 0, 1);
    const extend = clamp((this.strokeT - T.fold - TAIL_HOLD) / TAIL_RETURN, 0, 1);
    this.curl = fold * (2 - fold) * (1 - extend * extend * (3 - 2 * extend));

    // 水流に対する抵抗と、脚が底を離れたときの把持・押し合いの力。
    const flow = this.world.flowAt(this.x, this.y + this.clearR, this.z, this.flow);
    const blend = 1 - Math.exp(-T.drag * dt);
    const follow = Math.min(1, flow.k * 0.2);
    const mass = this.mass;
    const stroke = 1 - this.restraint * 0.85;
    const kick = (fold * (2 - fold) - before * (2 - before)) * T.thrust * s * stroke;
    V[0] += (flow.vx * follow - V[0]) * blend + Math.sin(this.strokeHeading) * kick + this.extF[0] / mass * dt;
    V[2] += (flow.vz * follow - V[2]) * blend + Math.cos(this.strokeHeading) * kick + this.extF[2] / mass * dt;
    const lift = (1 - before) ** 3 - (1 - fold) ** 3;
    V[1] = this.vy + (flow.vy * follow - this.vy) * blend + lift * T.lift * s * stroke + (this.extF[1] / mass - 4.5 * s) * dt;
    this.extF.fill(0);
    const speed = Math.hypot(V[0], V[2]);
    const cap = T.flip * s;
    if (speed > cap) {
      V[0] *= cap / speed;
      V[2] *= cap / speed;
    }
    V[1] = clamp(V[1], -3 * s, 3 * s);
    this.moveSwim(dt);
    this.vy = V[1];
    this.speed = Math.hypot(V[0], V[2]);
    this.slope *= Math.exp(-dt * 8);
    if (!this.air && this.strokeT >= interval && this.speed < 0.28 * s) this.finishFlee();
  }

  private moveSwim(dt: number) {
    const V = this.swimV, w = this.world, s = this.s;
    const steps = Math.max(1, Math.ceil(Math.hypot(...V) * dt / (0.12 * s)));
    const h = dt / steps, ceiling = this.swimCeiling;
    const bx = -Math.sin(this.heading), bz = -Math.cos(this.heading);
    for (let i = 0; i < steps; i++) {
      const y = Math.min(ceiling, this.y + V[1] * h);
      const cy = y + this.clearR + 0.025 * s;
      if (w.contactSolid(this.x, cy, this.z) >= this.clearR * 0.93) {
        this.air ||= y > this.y;
        this.y = y;
        if (y === ceiling && V[1] > 0) V[1] = 0;
      } else if (V[1] < 0 && w.contactNormal(this.x, cy, this.z)[1] > 0.45) {
        if (this.air) {
          const floor = w.contactSurfaceBelow(this.x, this.y + 0.1 * s, this.z);
          if (Math.abs(floor - this.y) < 0.15 * s && this.swimClearance(this.x, floor, this.z, bx, bz) >= 0) this.y = floor;
        }
        this.air = false;
        V[1] = 0;
      } else V[1] = 0;

      const x = this.x + V[0] * h, z = this.z + V[2] * h;
      if (this.swimClearance(x, this.y, z, bx, bz) >= 0) {
        this.x = x;
        this.z = z;
      } else if (Math.abs(V[0]) + Math.abs(V[2]) > 0.01) {
        // 接線方向へ滑らせる。塞がれた軸を落とし、次の尾打ちで空いた方を選ぶ。
        this.stats.swimContacts++;
        if (this.swimClearance(x, this.y, this.z, bx, bz) >= 0) this.x = x;
        else V[0] = 0;
        if (this.swimClearance(this.x, this.y, z, bx, bz) >= 0) this.z = z;
        else V[2] = 0;
      }
    }
  }

  private finishFlee() {
    this.swimming = this.testSwim = false;
    this.swimV.fill(0);
    this.pain = 0;
    this.setState('home');
  }

  // ---------------- 知覚 ----------------

  /** 目の位置（世界） */
  eye(out: V3 = [0, 0, 0]): V3 {
    return this.toWorld([0, 0.28 * this.s, 0.36 * this.s], out);
  }

  /** a → b の見通し（地形の中を通らない） */
  lineClear(a: readonly number[], b: readonly number[]): boolean {
    const w = this.world;
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const d = Math.hypot(dx, dy, dz);
    const n = Math.max(2, Math.ceil(d / 0.15));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (w.solid(a[0] + dx * t, a[1] + dy * t, a[2] + dz * t) < -0.03) return false;
    }
    return true;
  }

  /** カニが見える・感じるか（視野・距離・見通し・触角・動き） */
  private perceive(c: CrabSense): boolean {
    if (!c.inTank && this.y < this.swimCeiling) return false;
    const T = CRAY_TUNE, s = this.s;
    const E = this.eye();
    const dx = c.x - this.x, dz = c.z - this.z;
    const d = Math.hypot(dx, dz);
    if (Math.abs(c.cy - this.y) > 2.5) return false;
    const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - this.heading), Math.cos(Math.atan2(dx, dz) - this.heading)));
    const moving = c.speed > 0.4;
    const hidden = c.concealment ?? 0;
    const feel = Math.hypot(d, c.cy - E[1]) < T.feel * s * (1 - hidden*.8) + c.r;
    const sightR = T.sight * (moving ? 1 : 0.55) * (1 - hidden) * (.48 + .62 * clamp((c.light ?? .45)/.55,0,1));
    const inView = ang < T.fov && d < sightR;
    const heard = moving && c.speed > 2.5 && d < T.hear;
    if (!feel && !inView && !heard) return false;
    return this.lineClear(E, [c.x, c.cy, c.z]) || (feel && this.lineClear([this.x, this.y + 0.15 * s, this.z], [c.x, c.cy, c.z]));
  }

  // ---------------- 状態 ----------------

  private setState(s: CrayState) {
    if (s === this.state) return;
    this.events.push({ kind: 'state', from: this.state, to: s });
    this.state = s;
    this.stateT = 0;
  }

  /** カニとの力関係（> 1 = カニの方が大きい） */
  ratio(c: CrabSense): number {
    return (c.size * (1 - c.soft * CRAY_TUNE.softBonus)) / Math.max(0.2, this.s);
  }

  private pickRoam(r: number) {
    const a = this.rng() * Math.PI * 2, rr = (0.35 + 0.65 * Math.sqrt(this.rng())) * r;
    this.tx = this.home[0] + Math.cos(a) * rr;
    this.tz = this.home[2] + Math.sin(a) * rr;
  }

  /**
   * 1 フレーム進める（捕獲の力は hold で別に計算する）
   */
  update(dt: number, c: CrabSense) {
    if (!this.present || dt <= 0) return;
    const T = CRAY_TUNE, s = this.s;
    this.stateT += dt;
    this.sniffWait = Math.max(0,this.sniffWait-dt);
    if (this.holding && this.state!=='hold' && this.state!=='lunge') this.setState('hold');
    if (['approach','chase','windup','lunge','lost'].includes(this.state)) this.pursuit += dt;
    else if (['home','rest','retreat','bait'].includes(this.state)) this.pursuit = 0;
    this.hunger = clamp(this.hunger + dt * T.hungerRate, 0, 1);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.attackT = Math.max(0, this.attackT - dt);
    this.holdSum = Math.max(0, this.holdSum - dt * 0.15);
    this.pain = Math.max(0, this.pain - dt * 0.6);
    this.speed = 0;
    this.walked = false;
    // 知覚（0.12 秒ごと）
    this.senseT -= dt;
    if (this.senseT <= 0) {
      this.senseT = 0.12;
      this.sees = this.perceive(c);
    }
    if (this.sees) {
      this.unseenT = 0;
      this.lastSeen[0] = c.x;
      this.lastSeen[1] = c.y;
      this.lastSeen[2] = c.z;
    } else this.unseenT += dt;
    const dx = c.x - this.x, dz = c.z - this.z;
    const dist = Math.hypot(dx, dz);
    const homeD = Math.hypot(c.x - this.home[0], c.z - this.home[2]);
    const meHome = Math.hypot(this.x - this.home[0], this.z - this.home[2]);
    const ratio = this.ratio(c);
    const shown = this.sees && c.inTank ? DISPLAY_TUNE.crayfish * perceivedDisplay(c.display, -dx, this.y - c.y, -dz, this.heading) : 0;
    const pressure = ratio * (1 + shown * (.95 - .4 * this.hunger) / Math.max(.5, T.clawSize));
    const afraid = pressure > T.courage * (.87 + .26*this.boldness) || !this.canHunt;
    const inTerr = homeD < T.territory;
    // 痛み：挟まれて痛い（力関係で我慢の限度が変わる）→ 放して逃げる
    if (this.pain > T.painFlee / Math.max(0.5, ratio) && this.state !== 'flee') this.startFlee('pain');

    // 構えに驚いて一拍止まり、退くか示し返す。攻撃中・捕獲中や逃走は中断しない。
    this.displayCooldown = Math.max(0, this.displayCooldown - dt);
    if (shown > .32 && this.displayCooldown === 0 && !c.grippingCray && !this.holding
        && ['rest','patrol','forage','home','alert','approach','chase'].includes(this.state)) {
      if (afraid || pressure > T.courage * .66) {
        this.setState('notice');
        this.displayCooldown = T.noticeT + T.threatTime + 2;
      }
    }
    // 体を起こす角の目標。
    let raiseT = 0;
    const st = this.state;
    const scent = this.bait;
    const distracted = scent && !this.meal && !this.holding && !c.grippingCray && !this.claws.some(k=>k.carry) &&
      this.sniffWait<=0 && this.hunger>.28 && (!this.sees || dist>(st==='bait'?.62:1.08)*s+c.r);
    if (distracted && ['rest','patrol','forage','alert','lost','chase','approach','notice','threat'].includes(st)) {
      this.setState('bait');
    } else if (this.goMeal(dt, st, c, dist)) {
      // （遺体へ向かっている：ほかの行動はしない）
    } else switch (st) {
      case 'bait': {
        if (!distracted || this.stateT>7 || this.recovery.blockedFor>1.25) {
          this.sniffWait=5;
          this.setState(this.sees ? 'alert':'home');
          break;
        }
        const p=scent.point;
        if (Math.hypot(p[0]-this.x,p[2]-this.z) < .45*s && Math.abs(p[1]-this.y)<.42*s) {
          if (scent.eat()) {
            this.hunger=Math.max(0,this.hunger-.38);
            this.cooldown=Math.max(this.cooldown,6);
            this.setState('eat');
          } else this.setState('alert');
        } else this.walk(p[0],p[2],T.walk*s*1.4,dt);
        break;
      }
      case 'rest': {
        this.face(Math.sin(this.homeYaw), Math.cos(this.homeYaw), dt, 0.5);
        if (this.sees && this.reacts(c, dist, inTerr, afraid)) break;
        if (this.stateT > T.restMin + (1-this.boldness) * (T.restMax-T.restMin) * (1-.65*(c.night??0)) + (this.hunger > 0.55 ? 0 : 6)) {
          if (this.hunger > 0.5) {
            this.pickRoam(T.territory * 0.8);
            this.setState('forage');
          } else {
            this.pickRoam(T.territory * 0.9);
            this.setState('patrol');
          }
        }
        break;
      }
      case 'patrol':
      case 'forage': {
        if (this.sees && this.reacts(c, dist, inTerr, afraid)) break;
        const forage = st === 'forage';
        // 餌探し：歩いては止まり、ハサミで底をつまんで口へ運ぶ
        const pause = forage && Math.sin(this.stateT * 1.3) > 0.35;
        if (!pause) this.walk(this.tx, this.tz, T.walk * s * (forage ? 0.6 : 1), dt);
        if (forage) this.hunger = Math.max(0, this.hunger - dt * (pause ? 0.012 : 0.003));
        if (Math.hypot(this.tx - this.x, this.tz - this.z) < 0.15 || this.recovery.blockedFor > 1.4) {
          this.recovery.watch(this,dt,false,0);
          if (this.stateT > (forage ? 22 : 14)) this.setState('home');
          else this.pickRoam(T.territory * (forage ? 0.8 : 0.95));
        }
        break;
      }
      case 'home': {
        if (this.sees && this.cooldown <= 0 && this.reacts(c, dist, inTerr, afraid)) break;
        this.walk(this.home[0], this.home[2], T.walk * s, dt, false, this.y > this.swimCeiling);
        if (meHome < 0.2 || this.recovery.blockedFor > 3) {
          this.recovery.watch(this,dt,false,0);
          this.setState(this.claws.some((k) => k.carry) ? 'eat' : 'rest');
        }
        break;
      }
      case 'eat': {
        // 持ち帰った部位・底の餌・遺体を食べる（ハサミを交互に口へ）
        this.hunger = Math.max(0, this.hunger - dt * 0.03);
        if (this.meal) this.face(this.meal[0] - this.x, this.meal[1] - this.z, dt, 0.8);
        else if (this.sees && dist < 0.9 * s && !afraid) {
          raiseT = 0.15;
          this.face(dx, dz, dt, 0.6);
        }
        if (this.stateT > T.eatTime) {
          for (const k of this.claws) k.carry = null;
          this.events.push({ kind: 'state', from: 'eat', to: 'eat' });
          this.setState('rest');
        }
        break;
      }
      case 'alert': {
        this.face(this.lastSeen[0] - this.x, this.lastSeen[2] - this.z, dt);
        raiseT = 0.08;
        if (this.sees && this.reacts(c, dist, inTerr, afraid, true)) break;
        if (this.stateT > 2.5) this.setState(meHome > 0.5 ? 'home' : 'rest');
        break;
      }
      case 'notice': {
        this.face(dx, dz, dt, 1.4);
        raiseT = 0.12;
        if (!this.sees && this.unseenT>.35) this.setState('alert');
        else if (this.stateT > T.noticeT) {
          this.events.push({ kind: 'threat' });
          this.setState(afraid ? 'retreat' : 'threat');
        }
        break;
      }
      case 'threat': {
        // 威嚇：体を起こし、ハサミを広げて構える（カニへ向いたまま）
        this.face(dx, dz, dt, 1.2);
        raiseT = 0.42;
        if (!this.sees && this.unseenT>.35) {
          this.setState('lost');
          break;
        }
        if (afraid && dist < 1.3) {
          this.setState('retreat');
          break;
        }
        if (this.stateT > T.threatTime) {
          if (afraid || this.cooldown > 0 || (!inTerr && this.hunger < 0.4)) this.setState(dist < 1.6 ? 'retreat' : 'alert');
          else this.setState('approach');
        }
        break;
      }
      case 'approach':
      case 'chase': {
        raiseT = st === 'approach' ? 0.22 : 0.12;
        if (homeD > T.leash || meHome > T.leash || this.pursuit > 6+4*this.boldness+2*this.hunger) {
          this.setState('giveup');
          break;
        }
        if (!this.sees && this.unseenT > T.loseT) {
          this.stats.lost++;
          this.setState('lost');
          break;
        }
        const tx = this.sees ? c.x : this.lastSeen[0], tz = this.sees ? c.z : this.lastSeen[2];
        const near = this.sees && dist < T.lungeR * s + c.r;
        if (near && this.attackT <= 0) {
          this.aim = [c.x,c.cy,c.z];
          this.blocked.clear();
          this.setState('windup');
          break;
        }
        if (!near) {
          this.walk(tx, tz, (st === 'approach' ? T.walk * 1.4 : T.chase) * s, dt);
          // 狭い所へ入られた：追えない
          if (this.recovery.blockedFor > 1.5) {
            this.recovery.watch(this,dt,false,0);
            this.stats.lost++;
            this.setState('lost');
            break;
          }
          if (st === 'approach' && this.stateT > 1.2) this.setState('chase');
        } else this.face(dx, dz, dt, 1.3);
        break;
      }
      case 'windup': {
        // 狙いを固定。横へ抜ければ空振りし、物陰へ入れば追跡を切れる。
        raiseT=.34;
        this.face(this.aim[0]-this.x,this.aim[2]-this.z,dt,1.5);
        if (!this.sees || !this.lineClear(this.eye(),this.aim)) this.setState('lost');
        else if (afraid) this.setState('retreat');
        else if (this.stateT>.68-.2*this.boldness) this.lunge();
        break;
      }
      case 'lunge': {
        // 突進：短く前へ・ハサミを伸ばして閉じる（閉じる瞬間に先の近くの部位を挟む）
        raiseT = 0.1;
        const k = clamp(1 - this.stateT / 0.32, 0, 1);
        const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        this.walk(this.x + fx, this.z + fz, T.lunge * s * (0.3 + 0.7 * k), dt);
        if (this.stateT > 0.34) {
          this.attackT = T.attackCool;
          this.setState(this.holding ? 'hold' : this.blocked.size ? 'retreat' : 'approach');
        }
        break;
      }
      case 'hold': {
        // （捕食が進むほど体を起こす：口元へ持ち上げる）
        raiseT = 0.05 + 0.3 * this.prey;
        // 住処の方へ後ろ歩きで引きずる（顔はカニへ。向きはごくゆっくり：口の前のアンカーが回ってカニを振り回さない）
        const hx = this.home[0] - this.x, hz = this.home[2] - this.z, hl = Math.hypot(hx, hz);
        const awayX = hl > 0.3 ? hx / hl : -Math.sin(this.heading), awayZ = hl > 0.3 ? hz / hl : -Math.cos(this.heading);
        this.face(dx, dz, dt, 0.06);
        this.walk(this.x + awayX, this.z + awayZ, T.pullSpeed * s, dt, true);
        this.holdSum += dt;
        if (!this.holding) {
          this.attackT = T.attackCool;
          this.setState(this.claws.some((k) => k.carry) ? 'home' : afraid || this.cooldown>0 ? 'retreat' : 'threat');
        }
        break;
      }
      case 'lost': {
        // 見失う：最後に見た所へ行き、見回す
        const moved = Math.hypot(this.lastSeen[0] - this.x, this.lastSeen[2] - this.z) > 0.4 ? this.walk(this.lastSeen[0], this.lastSeen[2], T.walk * s, dt) : false;
        if (!moved) this.heading += Math.sin(this.stateT * 1.6) * dt * 1.2;
        raiseT = 0.08;
        if (this.sees && this.stateT > 0.3) {
          this.setState('chase');
          break;
        }
        if (this.stateT > T.searchT) this.setState('giveup');
        break;
      }
      case 'giveup': {
        // 追跡終了：しばらくは追わずに住処へ
        this.cooldown = Math.max(this.cooldown, 6);
        if (this.stateT > 0.6) this.setState('home');
        break;
      }
      case 'retreat': {
        // 後退：カニへ向いたまま、住処の方・カニと反対へ下がる
        raiseT = 0.3;
        this.face(dx, dz, dt, 1.2);
        const bx = -dx / Math.max(1e-3, dist), bz = -dz / Math.max(1e-3, dist);
        if (dist < 3) this.walk(this.x + bx, this.z + bz, T.back * s, dt, true, this.y > this.swimCeiling);
        if (afraid && dist < 0.75 * s + c.r) this.startFlee('close');
        else if (dist > 3 || this.stateT > 6 || !this.sees) this.setState(meHome > 0.5 ? 'home' : 'rest');
        break;
      }
      case 'flee': {
        if (this.swimming && this.y <= this.swimCeiling + 0.02 * s) {
          const threatened = c.grippingCray || (this.sees && dist < 3 * s + c.r && Math.abs(c.cy - this.y) < 1.4 * s);
          this.swimEscape(dt, c, threatened);
          raiseT = clamp(-this.vy * 0.14, -0.22, 0.16);
        } else {
          this.swimming = false;
          const bx = -Math.sin(this.heading), bz = -Math.cos(this.heading);
          if (!this.testSwim) this.face(dx, dz, dt, 1.6);
          if (!this.air) this.walk(this.x + bx, this.z + bz, T.back * 2.3 * s, dt, true, true);
          this.applyExternal(dt, true);
          this.settle(dt, true);
          if (this.stateT >= 0.85 && !this.air) this.finishFlee();
        }
        break;
      }
    }
    this.raise += (raiseT - this.raise) * (1 - Math.exp(-dt * 6));
    if (st !== 'flee') {
      const land = this.y > this.swimCeiling;
      this.applyExternal(dt, land);
      this.settle(dt, land);
    }
    if (!this.swimming) this.curl *= Math.exp(-dt * 14);
    if (!this.walked) this.recovery.watch(this,dt,false,0);
    this.updateClaws(dt, c);
  }

  /** 見えたカニへの反応（反応したら true） */
  private reacts(c: CrabSense, dist: number, inTerr: boolean, afraid: boolean, alerted = false): boolean {
    const T = CRAY_TUNE;
    if (this.cooldown > 0 && dist > 1.0) return false;
    // 遠い・縄張りの外・空腹でない：向くだけ（警戒）
    const hungry = this.hunger > .59-.16*this.boldness-.12*(c.night??0) || c.soft > 0.3;
    const close = dist < 1.6 + c.r;
    if (!inTerr && !hungry && !close) {
      if (!alerted && dist < T.sight) this.setState('alert');
      return !alerted;
    }
    if (afraid && !close) {
      if (!alerted) this.setState('alert');
      return !alerted;
    }
    this.stats.notices++;
    this.setState('notice');
    return true;
  }

  /** 遺体があれば食べに行く（着いたら食事）。カニが近くで見えている・攻撃の途中は行かない。行ったら true */
  private goMeal(dt: number, st: CrayState, c: CrabSense, dist: number): boolean {
    const m = this.meal;
    if (!m || !(st === 'rest' || st === 'patrol' || st === 'forage' || st === 'home' || st === 'alert')) return false;
    if (this.sees && dist < 1.0 * this.s + c.r && this.cooldown <= 0) return false;
    const d = Math.hypot(m[0] - this.x, m[1] - this.z);
    if (d < 0.42 * this.s) {
      this.setState('eat');
      return true;
    }
    if (st !== 'home' && st !== 'patrol' && st !== 'forage') this.setState('forage');
    this.walk(m[0], m[1], CRAY_TUNE.walk * this.s, dt);
    // 行けない（岩・段の向こう）：あきらめる
    if (this.recovery.blockedFor > 3) {
      this.recovery.watch(this,dt,false,0);
      this.meal = null;
    }
    return true;
  }

  private lunge() {
    this.setState('lunge');
    for (const c of this.claws) if (this.limbs.has(crayClawId(c.side)) && !c.hold && !c.carry) c.closing = 0.26;
  }

  /** ボードからは現在の向きへ、設定した回数まで泳ぐ。 */
  testEscape() {
    this.startFlee('test');
  }

  escape() {
    if (this.state !== 'flee') this.startFlee('pain');
  }

  private startFlee(why: 'pain' | 'close' | 'test') {
    for (const k of this.claws) {
      k.closing = -1;
      if (k.hold) this.release(k, why === 'pain' ? 'pain' : 'lost');
    }
    this.swimming = this.y <= this.swimCeiling;
    this.testSwim = why === 'test';
    this.swimV[0] = this.drag[0];
    this.swimV[2] = this.drag[2];
    this.drag.fill(0);
    this.strokeT = this.strokes = this.curl = 0;
    this.pain = 0;
    this.cooldown = Math.max(this.cooldown, CRAY_TUNE.cooldown * 0.6);
    this.stats.flees++;
    this.setState('flee');
    this.stateT = 0;
  }

  // ---------------- ハサミ ----------------

  private readonly tmp: V3 = [0, 0, 0];
  private readonly tmp2: V3 = [0, 0, 0];

  /** ハサミの目標と開閉（状態ごと）。挟んでいる間の先は hold が決める */
  private updateClaws(dt: number, c: CrabSense) {
    const s = this.s * CRAY_TUNE.clawSize, st = this.state;
    for (const k of this.claws) {
      if (!this.limbs.has(crayClawId(k.side))) continue;
      const T = k.target;
      this.restTip(k, T);
      let open = 0.15;
      if (st === 'threat' || st === 'notice' || st === 'retreat') {
        // 広げて上げる（威嚇）
        const sh = this.shoulderLocal(k, this.tmp);
        T[0] = sh[0] + k.sx * 0.3 * s;
        T[1] = sh[1] + 0.16 * s;
        T[2] = sh[2] + 0.24 * s;
        open = st === 'notice' ? 0.5 : 0.95;
      } else if (st === 'approach' || st === 'chase' || st === 'lost') {
        // 構えて前へ（少し開く）
        T[0] += k.sx * 0.06 * s;
        T[1] += 0.06 * s;
        open = 0.55;
      } else if (st === 'windup') {
        T[0] += k.sx*.13*s;
        T[1] += .16*s;
        T[2] -= .12*s;
        open=1;
      } else if (st === 'lunge') {
        // カニへ伸ばす（体の座標へ写し、届く長さまで）
        const p = this.toLocal(this.aim, this.tmp2);
        p[0] += k.sx * 0.08 * this.s;
        const sh = this.shoulderLocal(k, this.tmp);
        const vx = p[0] - sh[0], vy = p[1] - sh[1], vz = p[2] - sh[2], vl = Math.hypot(vx, vy, vz) || 1, r = Math.min(vl, this.reach);
        T[0] = sh[0] + (vx / vl) * r;
        T[1] = sh[1] + (vy / vl) * r;
        T[2] = sh[2] + (vz / vl) * r;
        open = k.closing > 0.12 ? 1 : 0;
      } else if (st === 'forage' || st === 'eat' || k.carry) {
        // 底をつまむ → 口へ運ぶ（左右交互）
        const ph = this.stateT * (st === 'eat' ? 1.1 : 0.8) + (k.sx > 0 ? 0 : Math.PI);
        const u = (Math.sin(ph) + 1) * 0.5;
        const m = this.mouthPoint(k, this.tmp);
        const gx = k.sx * 0.12 * s, gy = 0.02 * s, gz = 0.5 * s;
        T[0] = lerp(gx, m[0] * 0.6, u);
        T[1] = lerp(gy, m[1], u);
        T[2] = lerp(gz, m[2] - 0.08 * this.s, u);
        open = u < 0.2 ? 0.6 : 0.05;
        if (k.carry) open = 0;
      }
      if (k.hold) {
        open = 0;
      } else {
        // 先を目標へ（速さの上限）
        const v = st === 'lunge' ? 4 : 1.6;
        const ex = T[0] - k.tip[0], ey = T[1] - k.tip[1], ez = T[2] - k.tip[2], el = Math.hypot(ex, ey, ez);
        const mv = Math.min(el, v * this.s * dt);
        if (el > 1e-5) {
          k.tip[0] += (ex / el) * mv;
          k.tip[1] += (ey / el) * mv;
          k.tip[2] += (ez / el) * mv;
        }
        this.clampTip(k);
      }
      // 攻撃で閉じる
      if (k.closing >= 0) {
        k.closing -= dt;
        if (k.closing < 0) {
          k.closing = -1;
          open = 0;
          this.tryGrab(k, c);
        }
      }
      k.openT = open;
      k.open += (k.openT - k.open) * (1 - Math.exp(-dt * (k.openT < k.open ? 26 : 9)));
    }
  }

  /** 先を肩から届く範囲に */
  private clampTip(k: CrayClaw) {
    const sh = this.shoulderLocal(k, this.tmp);
    const vx = k.tip[0] - sh[0], vy = k.tip[1] - sh[1], vz = k.tip[2] - sh[2], vl = Math.hypot(vx, vy, vz);
    const mx = this.armLen + this.handLen - 1e-3, mn = 0.12 * this.s;
    if (vl > mx || vl < mn) {
      const r = clamp(vl, mn, mx) / Math.max(1e-5, vl);
      k.tip[0] = sh[0] + vx * r;
      k.tip[1] = sh[1] + vy * r;
      k.tip[2] = sh[2] + vz * r;
    }
  }

  /** ハサミの先（世界） */
  tipWorld(k: CrayClaw, out: V3 = [0, 0, 0]): V3 {
    return this.toWorld(k.tip, out);
  }

  /** 閉じた瞬間：先の近くの部位を挟む（もう 1 本が挟んでいる部位は除く） */
  private tryGrab(k: CrayClaw, c: CrabSense) {
    const tip = this.tipWorld(k);
    const other = this.claws[k.side === 'L' ? 1 : 0];
    let best: { id: CrabPartId; d: number } | null = null;
    const reach = 0.16 * this.s * CRAY_TUNE.clawSize;
    if (c.intercept?.(k.side,tip)) {
      this.blocked.add(k.side);
      this.stats.misses++;
      return;
    }
    for (const p of c.parts) {
      if (other.hold === p.id || c.deflect?.(p.id, this.x, this.z)) continue;
      const d = Math.hypot(p.p[0] - tip[0], p.p[1] - tip[1], p.p[2] - tip[2]) - p.r;
      if (d < reach && (!best || d < best.d) && this.lineClear(this.eye(),p.p)) best = { id: p.id, d };
    }
    if (!best) {
      this.stats.misses++;
      this.events.push({ kind: 'miss', side: k.side });
      return;
    }
    k.hold = best.id;
    k.counter = 0;
    k.holdT = 0;
    k.slipT = 0;
    k.prevStretch = -1;
    k.force = 0;
    this.stats.grabs++;
    this.events.push({ kind: 'grab', side: k.side, part: best.id });
  }

  /** 放す（why：滑った・疲れた・痛い・見失った・自切・ちぎった） */
  release(k: CrayClaw, why: ReleaseWhy) {
    if (!k.hold) return;
    const part = k.hold;
    k.hold = null;
    k.force = 0;
    k.slipT = 0;
    if (why === 'slip') this.stats.slips++;
    this.events.push({ kind: 'release', side: k.side, part, why });
    if (why === 'tired' || why === 'slip') this.cooldown = Math.max(this.cooldown, why === 'tired' ? CRAY_TUNE.cooldown : 3);
    if (this.holdSum > CRAY_TUNE.holdMax * 1.6) this.cooldown = Math.max(this.cooldown, CRAY_TUNE.cooldown);
  }

  releaseAll(why: ReleaseWhy) {
    for (const k of this.claws) this.release(k, why);
  }

  /**
   * 捕獲の力（update の後）：挟んだ部位の点（世界。main が姿勢から決める）と、口の前のアンカーをばねでつなぐ。
   * 返り値：カニへの加速度の合計と、部位ごとの力（AquaLimbs.applyLoad へ）
   */
  hold(dt: number, c: CrabSense, partAt: (id: CrabPartId) => readonly number[] | null): { tug: CrayTug | null; loads: { id: CrabPartId; f: number }[] } {
    const T = CRAY_TUNE, s = this.s;
    let ax = 0, ay = 0, az = 0, fmax = 0, strain = 0;
    const loads: { id: CrabPartId; f: number }[] = [];
    if (!this.present || dt <= 0) return { tug: null, loads };
    for (const k of this.claws) {
      k.pinch = Math.max(0, k.pinch - dt * 4);
      if (!k.hold) continue;
      const P = partAt(k.hold);
      if (!P || !c.inTank) {
        this.release(k, 'lost');
        continue;
      }
      k.holdT += dt;
      // 押さえられた側だけ自分から開く。プレイヤーの把持には作用しない。
      k.counter = Math.max(0,k.counter + dt*(k.pinch-.22));
      if (k.counter>.44) {
        this.release(k,'pain');
        this.cooldown=Math.max(this.cooldown,4);
        continue;
      }
      // 長く挟んだ：放す（捕食できない大きさなら holdMax 秒、捕食できても giveUp 秒）
      if (k.holdT > (this.preyable ? Math.max(T.holdMax, PREY_TUNE.giveUp) : T.holdMax)) {
        this.release(k, 'tired');
        if (!this.holding) this.setState('home');
        continue;
      }
      // アンカー：口の前（引きちぎろうとしている間は、ぐいっと後ろへ）
      const tear = k.hold !== 'body' && k.holdT > T.tearAfter;
      const A = this.toWorld(this.mouthPoint(k, this.tmp), this.tmp2);
      // （挟んだ部位の太さの分だけ前：体を挟んだとき、カニの体がザリガニの体に当たったまま引かれ続けない）
      const pr = c.parts.find((q) => q.id === k.hold)?.r ?? 0;
      A[0] += Math.sin(this.heading) * pr;
      A[2] += Math.cos(this.heading) * pr;
      if (tear) {
        const j = 0.5 + 0.5 * Math.sin(k.holdT * 9);
        A[0] -= Math.sin(this.heading) * 0.08 * s * j;
        A[2] -= Math.cos(this.heading) * 0.08 * s * j;
      }
      // 捕食が進むほど口元へ引き寄せ、かじるように小刻みに揺する
      if (this.prey > 0.02) {
        const j = this.prey * (0.7 + (this.prey > PREY_TUNE.warn ? 0.3 * Math.sin(k.holdT * 14) : 0));
        A[0] -= Math.sin(this.heading) * 0.1 * s * j;
        A[1] += 0.06 * s * this.prey;
        A[2] -= Math.cos(this.heading) * 0.1 * s * j;
      }
      // （上下のずれは弱く数える：ハサミの関節で上下には曲がるので。底に押し付けられた体を下へ引き続けない）
      // （アンカーより体の側（近い側）にある分は、ほとんど数えない：近すぎる部位をばねで押し返して把持力を越え、滑って外れない）
      const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
      let dx = P[0] - A[0], dz = P[2] - A[2];
      const dy = (P[1] - A[1]) * 0.4, fw = dx * hx + dz * hz;
      if (fw < 0) {
        dx -= hx * fw * 0.85;
        dz -= hz * fw * 0.85;
      }
      const st = Math.hypot(dx, dy, dz);
      const rate = k.prevStretch < 0 || dt <= 0 ? 0 : (st - k.prevStretch) / dt;
      k.prevStretch = st;
      const G = T.grip * s * s * (1 - T.pinchPain * clamp(k.pinch, 0, 1)) * (tear ? T.tearMul : 1) * (k.hold === 'body' ? T.bodyGrip : 1);
      const raw = Math.max(0, T.spring * st + T.damp * rate);
      const F = Math.min(raw, G);
      k.force = F;
      fmax = Math.max(fmax, F);
      this.stats.maxForce = Math.max(this.stats.maxForce, F);
      strain = Math.max(strain, F / Math.max(0.1, G));
      // 滑る：把持力を越えて引かれ続けた
      const over = raw / Math.max(0.1, G);
      if (over > 1.02) k.slipT += dt * Math.min(3, 0.6 + (over - 1) * 3);
      else k.slipT = Math.max(0, k.slipT - dt * 1.5);
      if (k.slipT > T.slipT) {
        this.release(k, 'slip');
        continue;
      }
      // カニへ：アンカーの向きへ F（体の重さで割る）。ザリガニへ：反作用
      if (st > 1e-4) {
        const ux = -dx / st, uy = -dy / st, uz = -dz / st;
        ax += (ux * F) / c.mass;
        ay += (uy * F) / c.mass;
        az += (uz * F) / c.mass;
        this.extF[0] -= ux * F;
        this.extF[2] -= uz * F;
      }
      loads.push({ id: k.hold, f: F });
      // 先は挟んだ部位（届く範囲で）
      this.toLocal(P, k.tip);
      this.clampTip(k);
    }
    this.preyStep(dt, c, strain);
    return { tug: fmax > 0 || this.holding ? { ax, ay, az, force: fmax, strain } : null, loads };
  }

  /** 捕食の進み（hold の後）。1 になったら捕食（放して、その場で食事） */
  private preyStep(dt: number, c: CrabSense, strain: number) {
    const P = PREY_TUNE, held = this.claws.filter((k) => k.hold);
    const r = c.size / Math.max(0.1, this.s);
    this.preyable = P.on && r <= P.maxSize;
    if (!held.length || !this.preyable || !c.inTank) {
      this.prey = Math.max(0, this.prey - dt * P.decay);
      if (this.prey < P.warn * 0.5) this.warned = 0;
      return;
    }
    const part = held.some((k) => k.hold === 'body') ? 1 : P.limbK;
    const rate = part * (held.length > 1 ? P.bothK : 1) * clamp(1.6 - r / P.maxSize, 0.3, 1.6) * (1 + c.soft * P.softK) * Math.max(0, 1 - P.resistK * clamp(strain, 0, 1));
    this.prey = Math.min(1, this.prey + (dt * rate) / Math.max(0.5, P.time));
    if (this.warned < 1 && this.prey >= P.warn) {
      this.warned = 1;
      this.events.push({ kind: 'danger', level: 1 });
    }
    if (this.warned < 2 && this.prey >= P.warn2) {
      this.warned = 2;
      this.events.push({ kind: 'danger', level: 2 });
    }
    if (this.prey >= 1) {
      this.releaseAll('prey');
      this.prey = 0;
      this.warned = 0;
      this.cooldown = Math.max(this.cooldown, CRAY_TUNE.cooldown);
      this.stats.preys++;
      this.events.push({ kind: 'prey' });
      this.setState('eat');
    }
  }

  /** 挟んでいた部位が取れた（自切・ちぎれた）：その部位を持ち帰って食べる */
  partGone(id: CrabPartId, why: 'cut' | 'torn') {
    for (const k of this.claws) {
      if (k.hold !== id) continue;
      this.release(k, why);
      k.carry = id === 'body' ? null : id;
      if (why === 'torn') {
        this.stats.tears++;
        this.events.push({ kind: 'tear', part: id as LimbId });
      }
      this.cooldown = Math.max(this.cooldown, CRAY_TUNE.cooldown);
      this.hunger = Math.max(0, this.hunger - 0.4);
      this.setState(this.holding ? 'hold' : 'home');
    }
  }

  /** プレイヤーのハサミに挟まれた（CrayGrip から）：力・どこを */
  pinched(part: CrayPartId, force: number, dt: number) {
    const g = CRAY_TUNE.grip * this.s * this.s;
    const k = clamp(force / Math.max(0.1, g * 0.5), 0, 1.5);
    if (part === 'clawL' || part === 'clawR') {
      const cl = this.claws[part === 'clawL' ? 0 : 1];
      cl.pinch = Math.max(cl.pinch, k);
    }
    this.pain += dt * k * (part === 'tail' ? 1.3 : 1);
    // 挟まれた：休んでいても気づく
    if (!this.holding && ['rest','patrol','forage','home','bait'].includes(this.state)) this.setState('notice');
  }

  drainEvents(): CrayEvent[] {
    return this.events.splice(0, this.events.length);
  }

  /** 開発用：状態の要約 */
  debugText(c: CrabSense | null): string {
    const k = this.claws;
    const d = c ? Math.hypot(c.x - this.x, c.z - this.z) : NaN;
    return `${CRAY_STATE_LABEL[this.state]}（${this.stateT.toFixed(1)} 秒）・距離 ${d.toFixed(2)}・${this.sees ? '見えている' : `見えない ${this.unseenT.toFixed(1)} 秒`}・空腹 ${(this.hunger * 100).toFixed(0)}%・痛み ${this.pain.toFixed(2)}・興味なし ${this.cooldown.toFixed(0)} 秒` +
      `\n${this.swimming ? `後方遊泳 ${this.strokes} 打・${this.speed.toFixed(1)} m/秒` : '尾打ち待機'}・尾打ち累計 ${this.stats.tailStrokes}・水泳中の接触 ${this.stats.swimContacts}` +
      `${c ? `・力関係 ${this.ratio(c).toFixed(2)}` : ''}・捕食の進み ${(this.prey * 100).toFixed(0)}%${this.preyable ? '' : '（捕食できない大きさ）'}${this.meal ? '・遺体を食べに行く' : ''}\n` +
      k.map((x) => `${x.side === 'L' ? '左' : '右'}のハサミ：${x.hold ? `挟んでいる ${x.hold}（${x.holdT.toFixed(1)} 秒・力 ${x.force.toFixed(1)} N・滑り ${(x.slipT / CRAY_TUNE.slipT * 100).toFixed(0)}%・挟み返され ${(x.pinch * 100).toFixed(0)}%）` : x.carry ? `持ち帰り ${x.carry}` : `開き ${(x.open * 100).toFixed(0)}%`}`).join('\n');
  }
}

// ---------------- プレイヤーのハサミで挟む ----------------

/** ザリガニの体の一部を、プレイヤーのハサミで挟む窓口（GrabCreature）。左右の鋏に 1 つずつ */
export class CrayGrip implements GrabCreature {
  /** 生き物（長押し中の自動の把持の候補。GrabCreature.alive） */
  readonly alive = true;
  name = 'ザリガニ';
  readonly p: V3 = [0, 0, 0];
  get rb(): number {
    const part = this.part;
    return part ? this.cf.gripCenter(part, this.center) : 0.09 * this.cf.s;
  }
  get grip(): number {
    return 9 * this.strength();
  }
  readonly soft = 0.12;
  readonly touchSound = 'shell' as const;
  readonly slipReach = 0.12;
  /** 挟んでいる部位と、その部位の中心からのずれ（体の座標） */
  part: CrayPartId | null = null;
  private readonly off: V3 = [0, 0, 0];
  private readonly center: V3 = [0, 0, 0];
  private readonly point: V3 = [0, 0, 0];
  private readonly aimParts = new WeakMap<readonly number[], CrayPartId>();
  held = false;
  /** 直近の力（N） */
  force = 0;
  pressure = 0;
  holdTime = 0;
  dangerT = 0;
  get capacity(): number {
    const s = this.squeeze();
    return this.grip * (s >= 0.999 ? 1 : Math.min(1, gripFriction(s)));
  }

  constructor(private readonly cf: Crayfish, private readonly strength: () => number, private readonly squeeze: () => number) {}

  grabbable(): boolean {
    return this.cf.present && (this.cf.state !== 'flee' || this.cf.heldByCrab > 0);
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    if (!this.grabbable()) return null;
    const cf = this.cf;
    // 狙いが届かない距離では歩脚の姿勢を計算しない。
    if (Math.hypot(from[0] - cf.x, from[1] - cf.y, from[2] - cf.z) > 2 + cf.s * (0.8 + cf.reach / cf.s + CRAY_TUNE.tailLen + CRAY_TUNE.legLen)) return null;
    let best: { p: V3; d: number; part: CrayPartId; centerD: number } | null = null;
    for (const part of GRIP_PARTS) {
      if (part !== 'body' && part !== 'tail' && !cf.limbs.has(part)) continue;
      const r = cf.gripCenter(part, this.center);
      const w = cf.toWorld(this.center, this.point, false);
      const dx = from[0] - w[0], dy = from[1] - w[1], dz = from[2] - w[2], l = Math.hypot(dx, dy, dz);
      const d = Math.max(0, l - r), k = l > r ? r / l : 1;
      if (!best || d < best.d || (d === best.d && l < best.centerD)) best = { p: [w[0] + dx * k, w[1] + dy * k, w[2] + dz * k], d, part, centerD: l };
    }
    if (!best) return null;
    // 到達経路の判定でも nearest が呼ばれるので、選ばれた点そのものに部位を対応させる。
    this.aimParts.set(best.p, best.part);
    if (!this.held) this.name = `ザリガニの${best.part === 'body' ? '甲羅' : best.part === 'tail' ? '腹' : LIMB_LABEL[best.part]}`;
    return { p: best.p, d: best.d };
  }

  gripPoint(): readonly number[] {
    if (this.part) {
      this.cf.gripCenter(this.part, this.center);
      for (let i = 0; i < 3; i++) this.center[i] += this.off[i];
      this.cf.toWorld(this.center, this.p, false);
    }
    return this.p;
  }

  aim(at: readonly number[]) {
    const cf = this.cf;
    const selected = this.aimParts.get(at) ?? this.aimParts.get(this.nearest(at)?.p ?? at);
    if (!selected) return;
    this.part = selected;
    cf.gripCenter(this.part, this.center);
    const dx = at[0] - cf.x, dz = at[2] - cf.z, a = cf.heading;
    this.off[0] = dx * Math.cos(a) - dz * Math.sin(a) - this.center[0];
    this.off[1] = at[1] - cf.y - this.center[1];
    this.off[2] = dx * Math.sin(a) + dz * Math.cos(a) - this.center[2];
    this.p[0] = at[0];
    this.p[1] = at[1];
    this.p[2] = at[2];
  }

  onGrab() {
    if (!this.held) this.cf.heldByCrab++;
    this.held = true;
    this.holdTime = 0;
  }

  onRelease() {
    if (this.held) this.cf.heldByCrab--;
    this.held = false;
    this.part = null;
    this.force = this.pressure = this.holdTime = this.dangerT = 0;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    const p = this.gripPoint();
    const ex = a1[0] - p[0], ey = a1[1] - p[1], ez = a1[2] - p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const cf = this.cf, grip = this.grip, squeeze = this.squeeze();
    const resist = cf.swimming ? CRAY_SWIM.resistance * cf.limbs.mul.pull : 0;
    const V = cf.swimV;
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k - V[0] * resist, (a1[1] - a0[1]) * k - V[1] * resist,
      (a1[2] - a0[2]) * k - V[2] * resist, cf.mass, this.capacity, out);
    const fl = Math.hypot(out[0], out[1], out[2]);
    this.force = fl;
    this.pressure = (fl + 3 * squeeze) * squeeze;
    this.holdTime += dt;
    this.dangerT = this.pressure >= CRAY_BODY.autoForce * cf.s ** 2 ? this.dangerT + dt : 0;
    // ザリガニへ：引かれた力（踏ん張る力を越えた分だけ動く）と、挟まれた痛み（握る強さ・力）
    for (let i = 0; i < 3; i++) cf.extF[i] += out[i];
    if (this.part) cf.pinched(this.part, this.pressure, dt);
    const tugOver = Math.max(0, -(out[0] * V[0] + out[1] * V[1] + out[2] * V[2])) * resist / (2 * grip);
    return { force: out, over: raw / grip, tugOver, stretch: Math.hypot(ex, ey, ez), done: false };
  }
}

// ---------------- 住処を探す ----------------

/**
 * 岩陰の住処：岩（center のまわり）の根元の、水中で、体の球が通り、岩の面に近い所（最も守られた所）
 */
export function findShelter(world: AquariumWorld, cx: number, cz: number, rMin: number, rMax: number, clearR: number,
  avoid: { x: number; z: number; r: number }[] = [], fits?: Crayfish['fits']): { x: number; z: number; yaw: number } | null {
  let best: { x: number; z: number; yaw: number; score: number } | null = null;
  for (let a = 0; a < Math.PI * 2; a += 0.12) {
    for (let r = rMin; r <= rMax; r += 0.1) {
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (!world.insideTank(x, z, Math.max(.8, clearR * 2))) continue;
      if (avoid.some((o) => Math.hypot(x - o.x, z - o.z) < o.r)) continue;
      const fy = world.surfaceBelow(x, 8, z);
      if (fy + clearR * 2 > TANK.waterY) continue;
      const free = world.contactSolid(x, fy + clearR + 0.03, z);
      if (free < clearR * 1.05) continue;
      // 前（岩から離れる向き）に開けている
      const yaw = Math.atan2(x - cx, z - cz);
      const reach = Math.max(.6, clearR * 2);
      const fx = x + Math.sin(yaw) * reach, fz = z + Math.cos(yaw) * reach;
      const nextY = world.surfaceBelow(fx, 8, fz);
      if (Math.abs(nextY - fy) > reach * .55 || world.contactSolid(fx, nextY + clearR, fz) < clearR ||
          (fits && (!fits(x, fy, z, yaw) || !fits(fx, nextY, fz, yaw)))) continue;
      // 岩の面への近さ（小さいほど守られている）と、張り出し（上に岩がある）
      const roof = world.solid(x, fy + 0.7, z) < 0.25 ? -0.3 : 0;
      const score = free + roof;
      if (!best || score < best.score) best = { x, z, yaw, score };
    }
  }
  return best ? { x: best.x, z: best.z, yaw: best.yaw } : null;
}

/** 開発用設定ボードへ登録 */
export function registerCrayTunables(P: DevParams, onModel: () => void, onLimbs: () => void) {
  const B = '外敵：ザリガニの体';
  const M = '外敵：ザリガニの行動';
  const G = '外敵：捕獲と脱出';
  const S = '外敵：ザリガニの後方遊泳';
  const D = '外敵：ザリガニの欠損と再生';
  const F = '外敵：カニによるザリガニの捕食';
  P.bind(CRAY_LIMBS, 'crayLimb', {
    breakForce: { label: '脚・ハサミが傷み始める力（体格 1）', cat: D, min: 0.5, max: 25, step: 0.1, unit: 'N' },
    breakTime: { label: '力が切断基準の 2 倍のときに取れる時間', cat: D, min: 0.05, max: 5, step: 0.01, unit: '秒' },
    pullPerLeg: { label: '歩脚 1 本の欠損で落ちる抵抗力', cat: D, min: 0, max: 0.2, step: 0.01, apply: onLimbs },
  });
  P.bind(CRAY_BODY, 'crayBody', {
    autoForce: { label: '自切を始める圧力（体格 1）', cat: D, min: 0.5, max: 30, step: 0.1, unit: 'N' },
    autoTime: { label: '自切まで圧力を受け続ける時間', cat: D, min: 0.1, max: 10, step: 0.1, unit: '秒' },
    regenTime: { label: '欠損してから脱皮が可能になる時間', cat: D, min: 0, max: 3600, step: 1, unit: '秒' },
    moltTime: { label: '脱皮にかかる時間', cat: D, min: 0.2, max: 30, step: 0.1, unit: '秒' },
    resistance: { label: '捕食に対するザリガニの抵抗（体格 1）', cat: F, min: 0, max: 25, step: 0.1, unit: 'N' },
    preyOn: { label: 'カニがザリガニを捕食できる', cat: F, kind: 'bool' },
    preySize: { label: '捕食できる体格比の上限（ザリガニ ÷ カニ）', cat: F, min: 0.2, max: 3, step: 0.05, unit: '倍' },
    preyForce: { label: '抵抗を引いた後に必要な把持力（体格 1）', cat: F, min: 0.5, max: 30, step: 0.1, unit: 'N' },
    preyTime: { label: '捕食に必要な拘束の基準時間', cat: F, min: 0.25, max: 30, step: 0.25, unit: '秒' },
    respawn: { label: '死亡後に新しい個体が出現する', cat: F, kind: 'bool' },
    respawnTime: { label: '再出現までの時間', cat: F, min: 0, max: 3600, step: 1, unit: '秒' },
    respawnDistance: { label: '再出現時にカニが住処から離れている距離', cat: F, min: 0, max: 20, step: 0.25, unit: 'm' },
  });
  P.bind(CRAY_TUNE, 'cray', {
    size: { label: 'ザリガニ', cat: '生き物の大きさ', min: 0.5, max: 2, step: 0.05, unit: '倍', desc: '体長 約 1.05 m × 倍率。長さは体格に比例し、把持力は 2 乗、質量は 3 乗に比例', apply: onModel },
    clawSize: { label: 'ハサミの大きさ', cat: B, min: 0.6, max: 1.6, step: 0.05, unit: '倍', apply: onModel },
    tailLen: { label: '腹部の長さ', cat: B, min: 0.6, max: 1.5, step: 0.05, unit: '倍', apply: onModel },
    legLen: { label: '歩脚の長さ', cat: B, min: 0.6, max: 1.5, step: 0.05, unit: '倍', apply: onModel },
    antLen: { label: '触角の長さ', cat: B, min: 0.3, max: 1.6, step: 0.05, unit: '倍', apply: onModel },
    colorBody: { label: '体の色', cat: B, kind: 'color', apply: onModel },
    colorClaw: { label: 'ハサミの色', cat: B, kind: 'color', apply: onModel },
    colorDark: { label: '斑点・縁の色', cat: B, kind: 'color', apply: onModel },
    colorBelly: { label: '腹側の色', cat: B, kind: 'color', apply: onModel },
    walk: { label: '歩く速さ', cat: M, min: 0.1, max: 2, step: 0.05, unit: 'm/秒' },
    chase: { label: '追う速さ', cat: M, min: 0.3, max: 4, step: 0.05, unit: 'm/秒', desc: 'カニの歩き 2.3・走り 4.4' },
    lunge: { label: '突進の速さ', cat: M, min: 0.5, max: 8, step: 0.1, unit: 'm/秒' },
    back: { label: '後退の速さ', cat: M, min: 0.1, max: 2, step: 0.05, unit: 'm/秒' },
    turn: { label: '向きを変える速さ', cat: M, min: 0.5, max: 8, step: 0.1, unit: 'rad/秒' },
    step: { label: '越えられる段', cat: M, min: 0.02, max: 0.6, step: 0.01, unit: 'm' },
    sight: { label: '警戒距離（見える距離）', cat: M, min: 0.5, max: 10, step: 0.1, unit: 'm', desc: '止まっているカニは 55%' },
    fov: { label: '視野の半角', cat: M, min: 0.3, max: 3.1, step: 0.05, unit: 'rad' },
    feel: { label: '触角で感じる距離', cat: M, min: 0, max: 3, step: 0.05, unit: 'm', desc: '見えていなくても、この中は感じる（向きに関係なく）' },
    hear: { label: '走る音で気づく距離', cat: M, min: 0, max: 8, step: 0.1, unit: 'm' },
    territory: { label: '縄張りの半径', cat: M, min: 0.5, max: 10, step: 0.1, unit: 'm', desc: 'この中のカニには空腹でなくても向かっていく' },
    leash: { label: '追跡の範囲（住処から）', cat: M, min: 1, max: 20, step: 0.1, unit: 'm' },
    loseT: { label: '見失うまで', cat: M, min: 0.2, max: 10, step: 0.1, unit: '秒' },
    searchT: { label: '見失った所を探す時間', cat: M, min: 0.5, max: 20, step: 0.1, unit: '秒' },
    noticeT: { label: '発見してから威嚇まで', cat: M, min: 0, max: 3, step: 0.05, unit: '秒' },
    threatTime: { label: '威嚇の時間', cat: M, min: 0.1, max: 6, step: 0.1, unit: '秒' },
    attackCool: { label: '攻撃の間隔', cat: M, min: 0.2, max: 10, step: 0.1, unit: '秒' },
    lungeR: { label: '突進を始める距離', cat: M, min: 0.3, max: 2.5, step: 0.05, unit: 'm' },
    reachMul: { label: 'ハサミの届く長さ', cat: M, min: 0.5, max: 2, step: 0.05, unit: '倍' },
    hungerRate: { label: '空腹の増え方', cat: M, min: 0, max: 0.05, step: 0.001, unit: '/秒' },
    restMin: { label: '休む時間', cat: M, min: 1, max: 60, step: 1, unit: '秒' },
    eatTime: { label: '持ち帰った物を食べる時間', cat: M, min: 2, max: 120, step: 1, unit: '秒' },
    courage: { label: '強気（逃げ始める力関係）', cat: M, min: 0.5, max: 3, step: 0.02, desc: 'カニの大きさ ÷ ザリガニの大きさ がこれを越えると、威嚇して後退・近づかれると逃げる' },
    softBonus: { label: '柔らかいカニを弱く見る割合', cat: M, min: 0, max: 1, step: 0.05 },
    grip: { label: '把持力', cat: G, min: 1, max: 40, step: 0.5, unit: 'N', desc: 'カニの引く力がこれを越えるとハサミが滑る（大きさの 2 乗を掛ける）' },
    bodyGrip: { label: '甲羅を挟んだときの把持力の倍率', cat: G, min: 0.2, max: 1.5, step: 0.05, unit: '倍', desc: '甲羅は丸く滑りやすい。初期のカニは岩などを支点にするか、ハサミを挟み返すと脱出しやすい' },
    spring: { label: '挟んだ所のばね', cat: G, min: 10, max: 300, step: 5, unit: 'N/m' },
    damp: { label: '挟んだ所の減衰', cat: G, min: 0, max: 40, step: 0.5 },
    slipT: { label: '滑って外れるまで', cat: G, min: 0.05, max: 3, step: 0.05, unit: '秒' },
    traction: { label: 'ザリガニの踏ん張る力', cat: G, min: 1, max: 60, step: 0.5, unit: 'N', desc: 'これを越えて引くとザリガニが引きずられる（大きさの 3 乗を掛ける）' },
    pullSpeed: { label: '引きずる速さ', cat: G, min: 0, max: 1.5, step: 0.02, unit: 'm/秒' },
    holdMax: { label: '捕まえていられる最長（捕食できない大きさのとき）', cat: G, min: 1, max: 60, step: 0.5, unit: '秒' },
    tearAfter: { label: '引きちぎろうとし始める', cat: G, min: 0.2, max: 20, step: 0.1, unit: '秒' },
    tearMul: { label: '引きちぎる力の倍率', cat: G, min: 1, max: 3, step: 0.05, unit: '倍' },
    cooldown: { label: '放した後に興味を失う時間', cat: G, min: 0, max: 180, step: 1, unit: '秒' },
    crabPull: { label: 'カニの引く力（初期の体）', cat: G, min: 1, max: 40, step: 0.5, unit: 'N', desc: '成長の握る力・脚の数・柔らかさを掛ける。把持力より強いと振りほどける' },
    passiveHold: { label: '動かしていない間の踏ん張り', cat: G, min: 0, max: 1, step: 0.05, unit: '割', desc: '移動の入力が無い間は、引く力のこの割合までしか踏ん張らない（じっとしているとザリガニの口元へ引き寄せられる）' },
    runPull: { label: '走って引く倍率', cat: G, min: 1, max: 3, step: 0.05, unit: '倍' },
    pinchPain: { label: '挟み返したときの把持力の低下', cat: G, min: 0, max: 1, step: 0.05, unit: '割' },
    painFlee: { label: '痛みで逃げ出す限度', cat: G, min: 0.2, max: 10, step: 0.1, desc: '挟まれた痛みがこれ ÷ 力関係 を越えると、放して逃げる' },
  });
  P.bind(CRAY_SWIM, 'cray', {
    thrust: { label: '尾打ちの推進力', cat: S, min: 0, max: 12, step: 0.1, unit: 'm/秒', desc: '尾打ち 1 回で増える速さ（体の大きさ 1）' },
    flip: { label: '後方遊泳の最高速度', cat: S, min: 0.5, max: 12, step: 0.1, unit: 'm/秒' },
    lift: { label: '浮き上がる強さ', cat: S, min: 0, max: 4, step: 0.05, unit: 'm/秒' },
    interval: { label: '尾打ちの間隔', cat: S, min: 0.18, max: 1, step: 0.01, unit: '秒', desc: '腹部を伸ばし終えるまで次の尾打ちは待つ' },
    strokes: { label: '連続する尾打ちの上限', cat: S, min: 1, max: 8, step: 1, kind: 'int', unit: '回' },
    angle: { label: '腹部と尾扇を曲げる角度', cat: S, min: 30, max: 150, step: 1, unit: '度' },
    fold: { label: '腹部を曲げきる時間', cat: S, min: 0.025, max: 0.18, step: 0.005, unit: '秒' },
    drag: { label: '水中抵抗', cat: S, min: 0.8, max: 8, step: 0.1, unit: '/秒' },
    resistance: { label: '捕獲時の抵抗力', cat: S, min: 0, max: 3, step: 0.05, unit: '倍' },
    silt: { label: '尾打ちの砂煙りの強さ', cat: S, min: 0, max: 3, step: 0.05, unit: '倍' },
  });
  const E = '外敵：捕食と死亡';
  P.bind(PREY_TUNE, 'prey', {
    on: { label: '捕食する（切ると放すだけ）', cat: E, kind: 'bool' },
    time: { label: '捕食までの時間', cat: E, min: 0.5, max: 60, step: 0.5, unit: '秒', desc: '甲羅を片方のハサミで挟み、抵抗していない・大きさの比 1・硬い殻のとき。下の倍率で速く・遅くなる' },
    maxSize: { label: '捕食できる大きさの上限', cat: E, min: 0.2, max: 3, step: 0.05, unit: '倍', desc: 'カニの体の大きさ ÷ ザリガニの大きさ。越えると捕食せず「捕まえていられる最長」で放す' },
    limbK: { label: '脚・ハサミだけを挟んでいるときの倍率', cat: E, min: 0, max: 2, step: 0.05, unit: '倍' },
    bothK: { label: '両方のハサミで挟んでいるときの倍率', cat: E, min: 1, max: 4, step: 0.05, unit: '倍' },
    softK: { label: '柔らかい殻で足す倍率', cat: E, min: 0, max: 4, step: 0.05, desc: '柔らかさ 1（脱皮の直後）で 1 + これ 倍' },
    resistK: { label: '抵抗で遅らせる割合', cat: E, min: 0, max: 1, step: 0.05, unit: '割', desc: 'カニが引いて把持力いっぱい（ばねが伸びきる）のとき、進みをこの割合だけ減らす' },
    decay: { label: '放した後に戻る速さ', cat: E, min: 0, max: 2, step: 0.05, unit: '/秒' },
    warn: { label: '知らせる進み（1 回目）', cat: E, min: 0.05, max: 0.95, step: 0.05 },
    warn2: { label: '知らせる進み（2 回目）', cat: E, min: 0.05, max: 0.99, step: 0.05 },
    giveUp: { label: '捕食できても放す時間', cat: E, min: 1, max: 120, step: 1, unit: '秒', desc: '抵抗を続けると進みが遅く、この時間で放す（無限に拘束しない）' },
  });
}
