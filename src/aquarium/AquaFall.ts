// 滝の水量・見た目と、着水点の砂の侵食（ゲームロジック側。Three.js に依存しない）。2026-12-03。
//
// - 見た目（AquariumRenderer が FALL_TUNE を毎フレーム読む）：帯の幅・流れる速さ・白く泡立つ量・着水点の水しぶき・巻き込んだ泡・水面の波紋。
// - 侵食：落ちる水が着水点の砂をえぐる。既存の穴掘り（DigField）の空洞（球）で着水点のまわりの砂を少し削り、削った量（測った体積）を
//   そのまま下流側の周りへ砂山として置く（砂は消えも増えもしない）。低い頻度（erodeEvery 秒に 1 回）・着水点のまわり（erodeR の 2 倍以内）だけ。
//   元の底床（高さ場）から erodeDepth より深くは削らない＝えぐれた滝壺ができたら止まる。カニが着水点に砂を盛ると、また少しずつ押しのける。
//   形は穴掘りの空洞・砂山として保存される（初期の地形・高さ場は変えない。古いセーブもそのまま読める）。
// - 開発用設定ボードの「滝・水流」の欄で調整する。

import { DIG, FILL } from './AquariumDig';
import { setCurrent } from './AquaCurrent';
import { collapseLoose, keepOutMaxR, sandFillEnv, sandFlowRef } from './AquaSand';
import { TANK, type AquariumWorld } from './AquariumWorld';

/**
 * 滝の調整（開発用設定ボード「滝・水流」）
 * - flow：水量（帯の濃さ・しぶき・泡・侵食の速さに掛ける）・width：帯の幅の倍率・speed：流れる速さの倍率・foam：白く泡立つ量
 * - spray：着水点の水しぶきの量・bubbles：巻き込んだ泡の量・ripple：水面の波紋と乱れの強さ
 * - erode：侵食する（0 / 1）・erodeR：1 回に削る球の半径・erodeDepth：元の底床から削れる深さの上限・erodeEvery：何秒に 1 回か・
 *   pushOut：削った砂を置く距離（削る半径の倍率。下流側へ）
 */
export const FALL_TUNE = {
  flow: 1,
  width: 1.5,
  speed: 1.4,
  foam: 1,
  spray: 1,
  bubbles: 1,
  ripple: 1,
  erode: 1,
  erodeR: 0.42,
  erodeDepth: 0.55,
  erodeEvery: 3.5,
  pushOut: 2.2,
};

type V3 = [number, number, number];
/** 置く砂山の最小の量の目安（これだけ削って貯まってから置く） */
const DEP_MIN = 0.06;

export class FallErosion {
  /** 計測（自動検証・開発用設定ボード）：削った回数・削った量・置いた量・置ききれず次へ持ち越した量 */
  readonly stats = { events: 0, removed: 0, placed: 0, carry: 0, skipped: 0, lastMs: 0 };
  private t = 0;
  private clock = 1e4;
  /** 削った量を測っている途中（測り終えたら次の update で置く） */
  private measuring = false;
  private pending = 0;
  private depT = 0;
  private seed = 9173;

  /**
   * @param onChange 地形が変わった（保存の印を付ける）
   * @param keepOut 砂を置いてはいけない物（カニ・仲間：中心と半径）。近ければ今回は置かずに持ち越す
   */
  constructor(private readonly world: AquariumWorld, private readonly onChange: () => void, private readonly keepOut: () => { x: number; y: number; z: number; r: number }[] = () => []) {}

  /** 着水点（x, z）と、下流の向き（崖から離れる水平の単位ベクトル） */
  private landing(): { x: number; z: number; dx: number; dz: number } {
    const wf = this.world.waterfall;
    const dx = wf.bottom[0] - wf.top[0], dz = wf.bottom[2] - wf.top[2];
    const l = Math.hypot(dx, dz) || 1;
    return { x: wf.bottom[0], z: wf.bottom[2], dx: dx / l, dz: dz / l };
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** 砂の面の高さ（穴掘り・盛った砂を含む）。岩など砂でなければ null */
  private sandTop(x: number, z: number): number | null {
    const w = this.world;
    const y = w.contactSurfaceBelow(x, TANK.waterY - 0.05, z);
    if (y < TANK.floorY + 0.05) return null;
    return w.surfaceMaterial(x, y - 0.03, z) === 'sand' ? y : null;
  }

  /** 着水点の底の高さ（ときどき測り直す）・水流の中の砂山を調べ直す間 */
  private bedY = NaN;
  /** 最後に砂を調べ直した時の流れ（速さ・着水点・半径） */
  private wakeSig: number[] | null = null;
  private bedT = 0;

  /**
   * 着水点の水流を共通の水流（AquaCurrent）へ登録する（毎フレーム）：底で外へ広がり、下流へ片寄る。ポンプの電源・水量で強さが変わる。
   * 砂煙り（AquaSiltFx）・通常の砂山の運ばれ方（AquaSand.SandFlow）・落ちている砂の粒が、この流れを使う
   */
  private updateCurrent(dt: number) {
    const T = FALL_TUNE, w = this.world;
    const L = this.landing();
    this.bedT -= dt;
    if (this.bedT <= 0 || !Number.isFinite(this.bedY)) {
      this.bedT = 1.5;
      this.bedY = w.contactSurfaceBelow(L.x, TANK.waterY - 0.05, L.z);
      // 流れが強くなった・着水点が動いたときだけ、流れの中の通常の砂山を調べ直す（強ければ運ばれる）。
      // 同じ流れの中で止まった砂山は調べ直さない（2026-12-05：以前は 1.5 秒ごとに調べ直し、止まった砂の計算が続いていた）。
      // 侵食で形が変わった所は、侵食の編集（erode）が調べ直す
      const sp = 1.6 * T.flow * w.stand.power.pumpK;
      const R = this.currentR();
      const sig = [sp, L.x, L.z, R];
      if (sp > 0.3 && (!this.wakeSig || sp > this.wakeSig[0] * 1.1 + 0.02 || Math.hypot(L.x - this.wakeSig[1], L.z - this.wakeSig[2]) > 0.2 || Math.abs(R - this.wakeSig[3]) > 0.1)) {
        sandFlowRef.cur?.activateBox([L.x - R, this.bedY - 1, L.z - R], [L.x + R, this.bedY + 1.5, L.z + R], 0);
        this.wakeSig = sig;
      } else if (sp <= 0.3) this.wakeSig = null;
    }
    setCurrent({ id: 'waterfall', x: L.x, y: this.bedY, z: L.z, dir: [L.dx, 0, L.dz], speed: 1.6 * T.flow * w.stand.power.pumpK, radius: this.currentR(), height: 1.6, shape: 'radial', stir: T.erode > 0.5 ? 1 : 0.6 });
  }

  private currentR(): number {
    const T = FALL_TUNE;
    return Math.max(1.1, Math.min(DIG.rMax - 0.03, Math.max(0.15, T.erodeR)) * Math.max(1.2, T.pushOut) * 1.5);
  }

  update(dt: number) {
    const T = FALL_TUNE, w = this.world, D = w.dig;
    this.updateCurrent(dt);
    if (this.measuring) return;
    // 削って貯まった量を置く（周りへ押しのける）。砂山はいちばん小さくても DEP_MIN ほどになるので、それだけ貯まってから置き、
    // 置いた量（測った体積）が多ければ次に削る分で埋め合わせる（pending が負＝置きすぎ。長い目で削った量 = 置いた量）
    this.depT -= dt;
    if (this.pending >= DEP_MIN && this.depT <= 0) {
      this.depT = 0.5;
      this.deposit();
      return;
    }
    // （ポンプが止まっている間は滝が流れない：侵食も止まる。2026-12-03）
    const pk = w.stand.power.pumpK;
    if (T.erode < 0.5 || T.flow * pk <= 0.01) return;
    this.t += dt * Math.max(0.05, T.flow * pk);
    if (this.t < Math.max(0.5, T.erodeEvery)) return;
    this.t = 0;
    if (D.prims.length > DIG.maxPrims - 50 || D.measuring) return;
    const t0 = performance.now();
    const L = this.landing();
    const r = Math.min(DIG.rMax - 0.03, Math.max(0.15, T.erodeR));
    // 着水点と、その周り（落ちる水の幅の分）のうち、いちばん高い砂の所を削る
    let best: { x: number; z: number; y: number; lim: number } | null = null;
    const offs: [number, number][] = [[0, 0], [r * 0.9, 0], [-r * 0.9, 0], [0, r * 0.9], [0, -r * 0.9]];
    for (const [ox, oz] of offs) {
      const x = L.x + ox, z = L.z + oz;
      const y = this.sandTop(x, z);
      if (y === null) continue;
      // 削れる深さの下限：元の底床から erodeDepth（中心ほど深く、外ほど浅い）
      const lim = w.groundAt(x, z) - T.erodeDepth * (ox || oz ? 0.6 : 1);
      if (y - lim < 0.04) continue;
      if (!best || y - lim > best.y - best.lim) best = { x, z, y, lim };
    }
    if (!best) {
      this.stats.skipped++;
      return;
    }
    // 球の底が下限より下へ行かない高さ（1 回にえぐる深さは半径の 0.4 まで）
    const cy = Math.max(best.y + r * 0.6, best.lim + r);
    if (cy - r >= best.y - 0.01) return;
    D.beginEdit();
    D.carveSphere([best.x, cy, best.z], r);
    // えぐった所の上の通常の砂（カニが盛った砂など）は支えを失えば落ちる（同じ編集の中で測る）
    collapseLoose(w, D.editBox.min, D.editBox.max);
    this.measuring = true;
    w.startMeasureEdit((v) => {
      this.measuring = false;
      const removed = Math.max(0, -v);
      this.stats.removed += removed;
      this.pending += removed;
    });
    this.stats.events++;
    this.stats.lastMs = performance.now() - t0;
    this.onChange();
  }

  /** 削って、まだ地形へ返していない砂の体積（保存する。読み込み直した後も返し続ける：操作している個体の手持ちに数えない） */
  get owed(): number {
    return Math.max(0, this.pending);
  }

  /** 保存してあった返していない砂を戻す（読み込み直した直後） */
  restoreOwed(v: number) {
    const x = Number.isFinite(v) ? Math.max(0, v) : 0;
    this.pending = x;
    this.stats.removed = x;
    this.stats.placed = 0;
    this.stats.carry = x;
  }

  /** 押しのけた砂を、着水点の下流側の周りへ置く（量 = 削って測った体積。置ききれなければ次へ持ち越す） */
  private deposit() {
    const T = FALL_TUNE, w = this.world, D = w.dig;
    if (D.measuring) return;
    const L = this.landing();
    const r = Math.min(DIG.rMax - 0.03, Math.max(0.15, T.erodeR));
    // 下流の向き ± 70° のどこか、削る半径の pushOut 倍の距離
    const a = (this.rnd() - 0.5) * 2.4;
    const ca = Math.cos(a), sa = Math.sin(a);
    const ux = L.dx * ca - L.dz * sa, uz = L.dx * sa + L.dz * ca;
    const dist = r * Math.max(1.2, T.pushOut) * (0.85 + this.rnd() * 0.4);
    const x = L.x + ux * dist, z = L.z + uz * dist;
    const g = this.sandTop(x, z);
    if (g === null || !w.insideTank(x, z, 0.6)) {
      // 置けない所（岩・ガラス際）：次の回に別の向きで置く
      this.stats.carry = this.pending;
      return;
    }
    for (const b of this.keepOut()) if (Math.hypot(b.x - x, b.y - g, b.z - z) < b.r + FILL.rMax + FILL.clearance) {
      this.stats.carry = this.pending;
      return;
    }
    // 押しのけた砂は通常の砂（AquaSand）：置いた所から安息角に従って転がる。着水点のえぐれへ転がり戻る所には置かない
    // （戻ると、えぐる → 置く → 戻るが止まらない）：次の回に別の向きで置く
    const env = sandFillEnv(w, false);
    const rest = env.rest!;
    env.rest = (p) => {
      const q = rest(p);
      return q && Math.hypot(q[0] - L.x, q[2] - L.z) < r * 1.3 ? null : q;
    };
    D.beginEdit();
    this.clock += 10;
    const res = D.place([x, g, z] as V3, [0, 1, 0] as V3, this.clock, keepOutMaxR(this.keepOut(), FILL.rMax * 0.8), [uz, 0, -ux], this.pending, env);
    if (!res.changed) {
      D.endEdit();
      this.stats.carry = this.pending;
      return;
    }
    // （置いた砂山は、まわりの傾き・水流に従ってこれから少しずつ動く）
    sandFlowRef.cur?.activateBox(D.editBox.min, D.editBox.max, 0.05);
    this.measuring = true;
    w.startMeasureEdit((v) => {
      this.measuring = false;
      const put = Math.max(0, v);
      this.stats.placed += put;
      this.pending -= put;
      this.stats.carry = this.pending;
    });
    this.onChange();
  }
}
