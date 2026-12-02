// 壁のノック：登れない壁（ガラス・管・アクリル）へ向かって押し続けると、壁の方を向いてから、空いている鋏で壁をコンコンと叩く。
// 1 回の叩く動き = 振りかぶる（鋏の先を壁から離して上げる）→ 叩く（壁の面まで速く伸ばす）→ 当てたまま一瞬 → 引き戻す。
// 押し続けている間は interval ごとに繰り返す。
// 鋏は CrabRig の挟む構え（RigGrip の target・IK）をそのまま使って伸ばす（AquaGrab が書いた後に上書きする）。
// 音は AquaAudio.clawTouch（壁の材質に合わせる：ガラス・管 = 'glass'）。描いている鋏の先（CrabRig.pinch）が壁の面に届いた瞬間に鳴らす。
// 向きを変えた・壁から離れた・手で鋏を使った（挟む・食べる）・集中モードでは、すぐやめる。挟んでいる鋏は使わない
import type { RigGrip } from './CrabRig';
import type { ClawTouchSound } from './AquaGrab';

/**
 * 開発用設定ボード（ハサミの反応）：on = 使う・delay = 押し続けてから叩き始めるまで（秒）・interval = コンコンの組の間隔（秒）・
 * speed = 叩く動きの速さ（倍）・taps = 1 組で叩く回数・windup / strike / hold / recoil = 振りかぶる・叩く・当てたまま・引き戻す時間（秒）・
 * back = 振りかぶったときの鋏の先と壁の間（m）・lift = 振りかぶって上げる高さ（m）・into = 入力が壁へ向かう度合いの下限（cos）・
 * flick = 手首の返し（振りかぶると鋏の先を上へ起こし、叩くと下へ振り下ろす。rad）・lean = 体の反らし / 乗り出し（rad）。
 * 腕は伸ばせる長さが決まっていて、壁から離す振り幅は約 9 cm まで（無理に伸ばさない）。手首の返しと体の動き・上げる高さで
 * 叩く動きを大きく見せる
 */
export const KNOCK_TUNE = { on: true, delay: 0.5, interval: 1.3, speed: 1, taps: 2, windup: 0.15, strike: 0.07, hold: 0.05, recoil: 0.12, back: 0.075, lift: 0.07, into: 0.75, flick: 0.45, lean: 0.06 };

interface KnockCrab {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly heading: number;
  readonly wallBlocked: boolean;
  readonly wallDir: readonly [number, number];
  readonly wallInto: number;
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
/** 左右の鋏の構えた先（CrabRig.anchor・anchorL）といま描いている先（pinch・pinchL）。世界 */
export interface KnockTips {
  anchorR: readonly number[];
  anchorL: readonly number[];
  pinchR: readonly number[];
  pinchL: readonly number[];
}

/** 鋏を構える（上げて壁へ向ける）時間（秒）・叩いた先と壁の間（m）・体が壁の方を向いたとみなす角度（rad）・壁から離れても続ける時間（秒） */
const RAISE = 0.22, HIT = 0.004, FACE_OK = 0.22, LOST = 0.15;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (u: number) => u * u * (3 - 2 * u);

export class WallKnock {
  /** 叩いている鋏（null = 叩いていない） */
  side: 'R' | 'L' | null = null;
  /** 叩いた回数（鋏の先が壁に届いて音を鳴らした回数。自動検証） */
  knocks = 0;
  /** 壁の方を向かせる点（CrabInput.face。null = 向かせない） */
  face: { x: number; z: number } | null = null;
  /** いまの動き（自動検証）：'' = 叩いていない・turn = 壁の方を向いている・raise・windup・strike・hold・recoil・wait */
  phase = '';
  private blockT = 0;
  private lostT = 0;
  private ct = 0;
  private ang = 0;
  private hitTap = -1;
  private readonly target: [number, number, number] = [0, 0, 0];
  /** 手首の返し（rad。− = 鋏の先を上へ）・体の乗り出し（rad。+ = 前へ） */
  private tilt = 0;
  private lean = 0;
  private readonly dir: [number, number] = [0, 0];

  constructor(private readonly world: KnockWorld, private readonly sound: (kind: ClawTouchSound, pan: number) => void) {}

  /** やめる（叩き始めるまでの時間も最初から） */
  cancel() {
    this.side = null;
    this.face = null;
    this.phase = '';
    this.blockT = this.ct = this.lostT = 0;
    this.hitTap = -1;
  }

  /**
   * 毎フレーム（カニを動かした後・鋏の構えを渡す前）。moveAng = 移動の入力の向き（rad）・manual = 手で鋏を使っている（挟む・食べる・集中）・
   * free = 空いている鋏・tips = 鋏の構えた先といま描いている先（前のフレームの CrabRig）
   */
  update(dt: number, crab: KnockCrab, moveAng: number, manual: boolean, free: KnockClaws, tips: KnockTips) {
    const T = KNOCK_TUNE;
    if (!T.on || manual) return this.cancel();
    // 壁へ押している（真っすぐに近い向きで）。一瞬外れても（壁の継ぎ目など）すぐにはやめない
    const pushing = crab.wallBlocked && crab.wallInto >= T.into;
    if (!pushing) {
      this.lostT += dt;
      if (this.blockT === 0 || this.lostT > LOST) return this.cancel();
    } else this.lostT = 0;
    // 向きを変えた（同じ壁へ押していても）：やめる
    if (this.blockT > 0 && Math.abs(wrap(moveAng - this.ang)) > 0.35) return this.cancel();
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
    // 壁の面（体の中心から壁の向きへ）：中心からの距離 t
    const d0 = this.dir[0], d1 = this.dir[1];
    const cx = crab.x, cy = crab.y + crab.radius, cz = crab.z;
    let t = 0;
    for (let i = 0; i < 24 && t < 0.8; i++) {
      const d = this.world.contactSolid(cx + d0 * t, cy, cz + d1 * t);
      if (d < 0.004) break;
      t += d;
    }
    if (t >= 0.8) return this.cancel();
    // 壁の方を向く（横向き・後ろ向きのまま叩かない）。向くまでは鋏を構えるだけ
    this.face = { x: cx + d0, z: cz + d1 };
    const faced = Math.abs(wrap(crab.heading - Math.atan2(d0, d1))) < FACE_OK;
    // 鋏の構えた先を壁の面へ真っすぐ寄せた所が叩く所（左右・高さは構えのまま）
    const a = side === 'R' ? tips.anchorR : tips.anchorL;
    const ad = (a[0] - cx) * d0 + (a[2] - cz) * d1;
    const wx = a[0] + d0 * (t - ad), wy = a[1], wz = a[2] + d1 * (t - ad);
    // 動きの位相：構える（RAISE）→ [振りかぶる・叩く・当てたまま・引き戻す] × taps → 構えたまま待つ（interval まで）
    const sp = Math.max(0.2, T.speed);
    const wu = T.windup / sp, st = T.strike / sp, ho = T.hold / sp, rc = T.recoil / sp, tap = wu + st + ho + rc;
    let off = T.back, up = T.lift * 0.4, k = -1;
    let tilt = 0, lean = 0;
    if (!faced) {
      this.phase = 'turn';
      this.ct = 0;
    } else {
      const cycle = Math.max(T.interval, T.taps * tap);
      this.ct += dt;
      if (this.ct >= RAISE + cycle) this.ct = RAISE + ((this.ct - RAISE) % cycle);
      const c = this.ct - RAISE;
      this.phase = c < 0 ? 'raise' : 'wait';
      if (c >= 0 && c < T.taps * tap) {
        k = Math.floor(c / tap);
        const u = c - k * tap;
        if (u < wu) {
          // 振りかぶる：壁から少し離して上げる
          const e = ease(u / wu);
          off = T.back + 0.02 * e;
          up = T.lift * (0.4 + 0.6 * e);
          tilt = -T.flick * e;
          lean = -0.6 * T.lean * e;
          this.phase = 'windup';
        } else if (u < wu + st) {
          // 叩く：加速しながら壁の面へ（上げた高さから少し下ろしながら）
          const e = ((u - wu) / st) ** 2;
          off = T.back + 0.02 - (T.back + 0.02 - HIT) * e;
          up = T.lift * (1 - 0.8 * e);
          tilt = -T.flick + 1.3 * T.flick * e;
          lean = T.lean * (-0.6 + 1.6 * e);
          this.phase = 'strike';
        } else if (u < wu + st + ho) {
          off = HIT;
          up = T.lift * 0.2;
          tilt = 0.3 * T.flick;
          lean = T.lean;
          this.phase = 'hold';
        } else {
          // 引き戻す：構えへ
          const e = ease((u - wu - st - ho) / rc);
          off = HIT + (T.back - HIT) * e;
          up = T.lift * (0.2 + 0.2 * e);
          tilt = 0.3 * T.flick * (1 - e);
          lean = T.lean * (1 - e);
          this.phase = 'recoil';
        }
      }
    }
    this.tilt = tilt;
    this.lean = lean;
    this.target[0] = wx - d0 * off;
    this.target[1] = wy + up;
    this.target[2] = wz - d1 * off;
    // 音：叩く・当てたままの間に、描いている鋏の先が壁の面に届いた瞬間（1 回の叩く動きで 1 回）
    if (k >= 0 && (this.phase === 'strike' || this.phase === 'hold') && this.hitTap !== k) {
      const p = side === 'R' ? tips.pinchR : tips.pinchL;
      const gap = t - ((p[0] - cx) * d0 + (p[2] - cz) * d1);
      if (gap < 0.015 || (this.phase === 'hold' && gap < 0.035)) {
        this.hitTap = k;
        this.knocks++;
        const m = this.world.surfaceMaterial(wx, cy, wz);
        this.sound(m === 'glass' || m === 'acrylic' || m === 'pipe' ? 'glass' : m === 'wood' ? 'wood' : 'stone', side === 'R' ? 0.3 : -0.3);
      }
    }
    if (k < 0) this.hitTap = -1;
  }

  /** 叩いている鋏の構えを上書きする（AquaGrab.rigGrip を書いた後） */
  apply(grip: { R: RigGrip; L: RigGrip }) {
    // （手首の返し・体の乗り出しは叩いている間だけ：毎フレーム消してから書く）
    grip.R.tilt = grip.L.tilt = grip.R.lean = grip.L.lean = 0;
    // （壁の方を向いている途中は鋏を伸ばさない：横を向いたまま壁へ腕を伸ばさない）
    if (!this.side || this.phase === 'turn') return;
    const g = grip[this.side];
    g.tilt = this.tilt;
    g.lean = this.lean;
    g.on = true;
    g.close = 0.85;
    g.hold = false;
    g.target = [this.target[0], this.target[1], this.target[2]];
    g.shake = 0;
  }
}
