// 部位欠損と再生（ゲームロジック側。Three.js に依存しない）。2026-12-03。
//
// - プレイヤーのカニの左右 4 本ずつの歩脚と左右のハサミを、10 個の独立した部位（LimbId）として持つ。
//   外敵（いまはアメリカザリガニ：AquaCrayfish）に挟まれた部位へ強い力が掛かり続けると、損傷で取れる（stress が 1 に届く）。
//   挟まれている歩脚・ハサミは、プレイヤーが自分で切り離せる（自切：autotomy）。甲羅（体）は切れない。
// - 失った部位の扱い（main が LIMB_MUL・mask を各機能へ渡す）：
//   描画 = そのボーンを 0 にする（AquariumRenderer.crabMiss）・接地 IK = その足を足場の探索と支えから外す（CrabFeet.missing）・
//   ハサミ = 挟む・食べる・ノック・集中モードの押しを止める（GrabSystem.disabled）・外敵が狙う点から外す。
//   切り離した部位は物理の物（Prop 'limb'）として残す（数の上限 pieceMax・寿命 pieceLife。挟んでいない古い物から消える）。
// - 歩脚を失うほど遅く・段を越えにくく、片側の脚が少ないほど体が傾き、壁・天井に張り付けなくなる（LIMB_MUL）。
// - 再生：次の脱皮で全部戻る（抜け殻には脱皮の前の欠損が残る）。部位が欠けていれば、最大の段階でも、栄養の段階に届いていなくても、
//   前の脱皮から regenNutrition だけ食べれば「再生のための脱皮」（大きさは変えない）ができる。両方のハサミが無い間は、
//   口元で底・岩の表面の餌をついばめる（graze：詰まない）。
// - ほかの外敵でも使えるよう、部位の名前・力の受け方（applyLoad）・自切（autotomy）は外敵に依存しない。

/** 部位：歩脚 L0〜L3（左 = カニの +X の側、0 = 最前）・R0〜R3（右）と、左右のハサミ */
export type LimbId = 'L0' | 'L1' | 'L2' | 'L3' | 'R0' | 'R1' | 'R2' | 'R3' | 'clawL' | 'clawR';
export const LEG_IDS: readonly LimbId[] = ['L0', 'L1', 'L2', 'L3', 'R0', 'R1', 'R2', 'R3'];
export const LIMB_IDS: readonly LimbId[] = [...LEG_IDS, 'clawL', 'clawR'];
export const LIMB_LABEL: Record<LimbId, string> = {
  L0: '左の第 1 歩脚', L1: '左の第 2 歩脚', L2: '左の第 3 歩脚', L3: '左の第 4 歩脚',
  R0: '右の第 1 歩脚', R1: '右の第 2 歩脚', R2: '右の第 3 歩脚', R3: '右の第 4 歩脚',
  clawL: '左のハサミ', clawR: '右のハサミ',
};
/** 歩脚の向き（+1 = 左 = 体の +X、−1 = 右）と番号 */
export function legOf(id: LimbId): { sx: 1 | -1; i: number } | null {
  if (id === 'clawL' || id === 'clawR') return null;
  return { sx: id[0] === 'L' ? 1 : -1, i: Number(id[1]) };
}
/** CrabFeet の足の番号（左 0〜3・右 4〜7） */
export const footIndex = (id: LimbId): number => {
  const l = legOf(id);
  return l ? (l.sx === 1 ? 0 : 4) + l.i : -1;
};

/**
 * 部位欠損の調整値（開発用設定ボード「部位欠損」）
 * - breakForce：部位が傷み始める力（N。硬い殻）。これを越えた分に比例して stress が溜まり、breakTime 秒（越えた量が breakForce と同じとき）で取れる
 * - softMul：ソフトシェルの間の、傷み始める力・引っ張る力の倍率（柔らかいほど取れやすく、抵抗が弱い）
 * - heal：力が抜けている間に stress が戻る速さ（/秒）
 * - legSpeed：歩脚 1 本ごとの速さの低下・sideSpeed：片側が 2 本以下のときの追加の低下・minSpeed：下限
 * - legStep：歩脚 1 本ごとの、段を越える高さの低下
 * - climbSide：壁・天井に張り付くのに要る片側の脚の数・climbPerLeg：脚 1 本ごとの登る速さの低下
 * - tilt：左右の脚の数の差 1 本あたりの体の傾き（rad）
 * - pullPerLeg：歩脚 1 本ごとの、引っ張る力の低下（外敵に挟まれた時の抵抗）
 * - pieceMax / pieceLife：切り離した部位の物の数の上限・残る時間（秒）
 * - regenNutrition：再生のための脱皮に要る、前の脱皮からの栄養
 * - grazeRate：両方のハサミが無いとき、口元でついばむ栄養（/秒）
 */
export const LIMB_TUNE = {
  breakForce: 6,
  breakTime: 1.0,
  softMul: 0.55,
  heal: 0.25,
  legSpeed: 0.07,
  sideSpeed: 0.12,
  minSpeed: 0.35,
  legStep: 0.06,
  climbSide: 2,
  climbPerLeg: 0.1,
  tilt: 0.05,
  pullPerLeg: 0.08,
  pieceMax: 6,
  pieceLife: 120,
  regenNutrition: 10,
  grazeRate: 0.35,
};

/** 欠損による倍率（main が毎フレーム Limbs から決める。CrabController・CrabRig・外敵が読む） */
const limbMultipliers = () => ({ speed: 1, step: 1, climb: 1, canClimb: true, tilt: 0, pull: 1 });
export const LIMB_MUL = limbMultipliers();

export type LimbEvent = { kind: 'lost'; id: LimbId; why: 'autotomy' | 'torn' | 'debug' } | { kind: 'regen'; ids: LimbId[] };

export interface LimbSave {
  /** 失っている部位 */
  lost: string[];
  /** 前の脱皮の時の栄養の合計（再生のための脱皮の条件） */
  regenFrom: number;
}

export class Limbs {
  constructor(readonly mul = limbMultipliers(), readonly tune = LIMB_TUNE) {}

  /** 後方の背負い脚・遊泳脚は接地と地上の欠損補正から除く。 */
  supportRows = 4;
  private readonly lostSet = new Set<LimbId>();
  /** 傷み（0..1。1 で取れる） */
  readonly stress: Record<LimbId, number> = Object.fromEntries(LIMB_IDS.map((id) => [id, 0])) as Record<LimbId, number>;
  /** このフレームに受けた力（N。外敵が applyLoad で書く。表示用） */
  readonly load: Record<LimbId, number> = Object.fromEntries(LIMB_IDS.map((id) => [id, 0])) as Record<LimbId, number>;
  regenFrom = 0;
  readonly events: LimbEvent[] = [];
  readonly stats = { autotomy: 0, torn: 0, regen: 0 };

  has(id: LimbId): boolean {
    return !this.lostSet.has(id);
  }
  get lost(): LimbId[] {
    return LIMB_IDS.filter((id) => this.lostSet.has(id));
  }
  get anyLost(): boolean {
    return this.lostSet.size > 0;
  }
  /** 残っている歩脚の数（全体・左・右） */
  legs(): { n: number; L: number; R: number } {
    let L = 0, R = 0;
    for (const id of LEG_IDS) if (footIndex(id) % 4 < this.supportRows && this.has(id)) id[0] === 'L' ? L++ : R++;
    return { n: L + R, L, R };
  }
  /** CrabFeet の順（左 0〜3・右 4〜7）の欠損 */
  footMissing(out: boolean[]): boolean[] {
    for (const id of LEG_IDS) out[footIndex(id)] = footIndex(id) % 4 >= this.supportRows || !this.has(id);
    return out;
  }

  /** 部位を失う（もう無ければ何もしない） */
  lose(id: LimbId, why: 'autotomy' | 'torn' | 'debug'): boolean {
    if (this.lostSet.has(id)) return false;
    this.lostSet.add(id);
    this.stress[id] = 0;
    if (why === 'autotomy') this.stats.autotomy++;
    if (why === 'torn') this.stats.torn++;
    this.events.push({ kind: 'lost', id, why });
    this.applyMul();
    return true;
  }

  /** 部位を戻す（開発用設定ボード） */
  restore(id: LimbId) {
    if (!this.lostSet.delete(id)) return;
    this.applyMul();
  }

  /** 脱皮で全部戻す。戻した部位を返す */
  regenerate(total: number): LimbId[] {
    const ids = this.lost;
    this.lostSet.clear();
    for (const id of LIMB_IDS) this.stress[id] = 0;
    this.regenFrom = total;
    if (ids.length) {
      this.stats.regen++;
      this.events.push({ kind: 'regen', ids });
    }
    this.applyMul();
    return ids;
  }

  /** 再生のための脱皮ができるか（部位が欠けていて、前の脱皮から regenNutrition 以上食べた） */
  canRegen(total: number): boolean {
    return this.anyLost && total - this.regenFrom >= this.tune.regenNutrition;
  }

  /**
   * 外敵に挟まれた部位へ力を掛ける（1 フレーム。force = 引っ張る力 N、soft = ソフトシェルの柔らかさ 0..1）。
   * 傷み始める力を越えた分に比例して傷みが溜まり、1 に届いたら true（取る処理 = lose は呼ぶ側：物を残す・外敵に持たせる）
   */
  applyLoad(id: LimbId, force: number, dt: number, soft: number, size = 1): boolean {
    if (!this.has(id)) return false;
    this.load[id] = force;
    const T = this.tune;
    const lim = T.breakForce * size ** 2 * (1 - soft * (1 - T.softMul));
    const over = (force - lim) / Math.max(0.1, lim);
    if (over > 0) this.stress[id] += (dt * over) / Math.max(0.05, T.breakTime);
    else this.stress[id] = Math.max(0, this.stress[id] - dt * T.heal);
    return this.stress[id] >= 1;
  }

  /** 力が掛かっていない部位の傷みを少しずつ戻す */
  update(dt: number, loaded: ReadonlySet<LimbId>) {
    for (const id of LIMB_IDS) {
      if (loaded.has(id)) continue;
      this.load[id] = 0;
      if (this.stress[id] > 0) this.stress[id] = Math.max(0, this.stress[id] - dt * this.tune.heal);
    }
  }

  /** 欠損による倍率を LIMB_MUL へ書く */
  applyMul() {
    const T = this.tune, M = this.mul;
    const g = this.legs(), lostLegs = this.supportRows * 2 - g.n;
    const side = +(g.L <= this.supportRows / 2) + +(g.R <= this.supportRows / 2);
    M.speed = Math.max(T.minSpeed, 1 - T.legSpeed * lostLegs - T.sideSpeed * side * (lostLegs ? 1 : 0));
    M.step = Math.max(0.4, 1 - T.legStep * lostLegs);
    const need = Math.min(this.supportRows, T.climbSide);
    M.canClimb = g.L >= need && g.R >= need;
    M.climb = Math.max(0.3, 1 - T.climbPerLeg * lostLegs);
    // 脚の少ない側へ傾く（+ = 左が下がる：左の脚が少ない）
    M.tilt = (g.R - g.L) * T.tilt;
    M.pull = Math.max(0.3, 1 - T.pullPerLeg * lostLegs);
  }

  drainEvents(): LimbEvent[] {
    return this.events.splice(0, this.events.length);
  }

  toSave(): LimbSave {
    return { lost: this.lost, regenFrom: this.regenFrom };
  }

  restoreSave(s: LimbSave | undefined, total: number) {
    this.lostSet.clear();
    for (const id of LIMB_IDS) this.stress[id] = this.load[id] = 0;
    if (s) for (const id of s.lost) if ((LIMB_IDS as readonly string[]).includes(id)) this.lostSet.add(id as LimbId);
    this.regenFrom = s ? Math.min(s.regenFrom, total) : total;
    this.applyMul();
  }
}

/** 切り離した部位（物）の管理：数の上限と寿命。挟んでいる物・外敵が持っている物は消さない */
export class LimbPieces<T extends { held: boolean }> {
  readonly list: { obj: T; age: number; id: LimbId; keep: () => boolean }[] = [];

  constructor(private readonly drop: (obj: T) => void) {}

  add(obj: T, id: LimbId, keep: () => boolean = () => false) {
    this.list.push({ obj, age: 0, id, keep });
    this.trim();
  }

  update(dt: number) {
    for (const e of this.list) e.age += dt;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e.age > LIMB_TUNE.pieceLife && !e.obj.held && !e.keep()) {
        this.drop(e.obj);
        this.list.splice(i, 1);
      }
    }
  }

  /** 上限を越えたら、挟んでいないいちばん古い物から消す */
  private trim() {
    const max = Math.max(1, Math.round(LIMB_TUNE.pieceMax));
    for (let i = 0; i < this.list.length && this.list.length > max; ) {
      const e = this.list[i];
      if (e.obj.held || e.keep() || i === this.list.length - 1) {
        i++;
        continue;
      }
      this.drop(e.obj);
      this.list.splice(i, 1);
    }
  }

  remove(obj: T) {
    const k = this.list.findIndex((e) => e.obj === obj);
    if (k >= 0) {
      this.drop(obj);
      this.list.splice(k, 1);
    }
  }

  clear() {
    for (const e of this.list) this.drop(e.obj);
    this.list.length = 0;
  }
}
