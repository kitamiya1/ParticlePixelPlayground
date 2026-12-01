// 壁のノック：登れない壁（ガラス・管・アクリル）へ向かって押し続けると、空いている鋏で壁を軽くコンコンと叩く。
// 鋏は CrabRig の挟む構え（RigGrip の target）をそのまま使って伸ばす（AquaGrab が書いた後に上書きする）。
// 音は AquaAudio.clawTouch（壁の材質に合わせる：ガラス・管 = 'glass'）。
// 向きを変えた・壁から離れた・手で鋏を使った（挟む・食べる）・集中モードでは、すぐやめる。挟んでいる鋏は使わない
import type { RigGrip } from './CrabRig';
import type { ClawTouchSound } from './AquaGrab';

/**
 * 開発用設定ボード（ハサミの反応）：on = 使う・delay = 押し続けてから叩き始めるまで（秒）・interval = コンコンの組の間隔（秒）・
 * speed = 叩く動きの速さ（倍）・taps = 1 組で叩く回数
 */
export const KNOCK_TUNE = { on: true, delay: 1.2, interval: 1.1, speed: 1, taps: 2 };

interface KnockCrab {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly wallBlocked: boolean;
  readonly wallDir: readonly [number, number];
}
interface KnockWorld {
  contactSolid(x: number, y: number, z: number): number;
  surfaceMaterial(x: number, y: number, z: number): string;
}
/** 鋏が空いているか（左右） */
export interface KnockClaws {
  R: boolean;
  L: boolean;
}

/** 1 回の叩く動き（秒。speed で割る）・組の中の叩く間 */
const TAP = 0.17, GAP = 0.07;
/** 鋏の先を壁から離しておく距離（叩く前）・当てる距離（m） */
const BACK = 0.085, HIT = 0.012;

export class WallKnock {
  /** 叩いている鋏（null = 叩いていない） */
  side: 'R' | 'L' | null = null;
  /** 叩いた回数（自動検証） */
  knocks = 0;
  private blockT = 0;
  private ct = 0;
  private ang = 0;
  private hitTap = -1;
  private readonly target: [number, number, number] = [0, 0, 0];
  private readonly dir: [number, number] = [0, 0];

  constructor(private readonly world: KnockWorld, private readonly sound: (kind: ClawTouchSound, pan: number) => void) {}

  /** やめる（叩き始めるまでの時間も最初から） */
  cancel() {
    this.side = null;
    this.blockT = this.ct = 0;
    this.hitTap = -1;
  }

  /**
   * 毎フレーム（カニを動かした後・鋏の構えを渡す前）。moveAng = 移動の入力の向き（rad）・manual = 手で鋏を使っている（挟む・食べる・集中）・
   * free = 空いている鋏
   */
  update(dt: number, crab: KnockCrab, moveAng: number, manual: boolean, free: KnockClaws) {
    const T = KNOCK_TUNE;
    if (!T.on || manual || !crab.wallBlocked) return this.cancel();
    // 向きを変えた（同じ壁へ押していても）：やめる
    if (this.blockT > 0 && Math.abs(Math.atan2(Math.sin(moveAng - this.ang), Math.cos(moveAng - this.ang))) > 0.35) return this.cancel();
    if (this.blockT === 0) {
      this.ang = moveAng;
      this.dir[0] = crab.wallDir[0];
      this.dir[1] = crab.wallDir[1];
    }
    this.blockT += dt;
    if (this.blockT < T.delay) return;
    // 叩く鋏：叩いている方が空いていればそのまま、違えば右 → 左
    const side = this.side && free[this.side] ? this.side : free.R ? 'R' : free.L ? 'L' : null;
    if (!side) return this.cancel();
    if (side !== this.side) {
      this.side = side;
      this.ct = 0;
      this.hitTap = -1;
    }
    // 壁の面を探す（体の中心から壁の向きへ）
    const cx = crab.x, cy = crab.y + crab.radius + 0.03, cz = crab.z;
    let t = 0;
    for (let i = 0; i < 24 && t < 0.8; i++) {
      const d = this.world.contactSolid(cx + this.dir[0] * t, cy, cz + this.dir[1] * t);
      if (d < 0.004) break;
      t += d;
    }
    if (t >= 0.8) return this.cancel();
    // 組の中の位相：叩く（TAP）× taps と間（GAP）、残りは止める（interval）
    const sp = Math.max(0.2, T.speed), tap = TAP / sp, gap = GAP / sp;
    const cycle = Math.max(T.interval, T.taps * (tap + gap));
    this.ct = (this.ct + dt) % cycle;
    const k = Math.floor(this.ct / (tap + gap)), u = (this.ct - k * (tap + gap)) / tap;
    const bump = k < T.taps && u < 1 ? Math.sin(Math.PI * u) : 0;
    const off = BACK - (BACK - HIT) * bump;
    this.target[0] = cx + this.dir[0] * (t - off);
    this.target[1] = cy;
    this.target[2] = cz + this.dir[1] * (t - off);
    // 当たった瞬間（叩く動きの真ん中）に音
    if (k < T.taps && u >= 0.5 && u < 1 && this.hitTap !== k) {
      this.hitTap = k;
      this.knocks++;
      const m = this.world.surfaceMaterial(cx + this.dir[0] * t, cy, cz + this.dir[1] * t);
      this.sound(m === 'glass' || m === 'acrylic' || m === 'pipe' ? 'glass' : m === 'wood' ? 'wood' : 'stone', side === 'R' ? 0.3 : -0.3);
    }
    if (k >= T.taps || u >= 1) this.hitTap = -1;
  }

  /** 叩いている鋏の構えを上書きする（AquaGrab.rigGrip を書いた後） */
  apply(grip: { R: RigGrip; L: RigGrip }) {
    if (!this.side) return;
    const g = grip[this.side];
    g.on = true;
    g.close = 0.85;
    g.hold = false;
    g.target = [this.target[0], this.target[1], this.target[2]];
    g.shake = 0;
  }
}
