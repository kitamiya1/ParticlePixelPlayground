// 第 5 段階：環境との相互作用。ハサミ（GrabSystem）で挟める「生き物」（GrabCreature）として、
// - 水草（PlantGrab）：茎・葉を直接挟む。引くと植物が大きくしなり（AquaPlants の held。種類ごとの上限 cap まで）、引くほど抵抗が
//   増えて（張力が距離の 3 乗で硬くなる）カニが引き戻される（ばねの力がカニへ返る：GrabSystem の tow）。離すと曲がっていた分だけ
//   ビヨーンと跳ね返って何度か揺れ戻る（AquaPlants.fling）。上へ引くほど・強く引くほど葉が震える。
//   第 6 段階（iPhone の確認から）：引くだけでは抜けない・ちぎれない。強く引きすぎる（握る力を越える）と先にハサミが滑る。
//   抜く・ちぎるは、挟んだまま食事ボタン（「抜く」「ちぎる」。J・タッチの食事ボタン）で意図して行う（twist）：高い所を挟んでいて、ちぎれる種類なら切る。
//   そうでなければ種類ごとの強さ以上に引いている間だけ、根をゆすって抜ける（足りなければ草が震えるだけ）。
//   抜けた・ちぎれた部分は「かけら」（WeedPieces：円盤の集まり + 軽い物理の物 PropKind 'weed'）になり、つかんだ所の近くは
//   そのまま挟んで運べ、その先（長い葉の先）は離れたかけらとして漂う（消さない）。離すと水中を漂ってゆっくり沈む。
//   長い葉は柔らかく大きくしなり、有茎草は中くらい、シダ・葉の広い草は硬く・根が強い（抜くには強く引く）。
// - エビ・小魚（LifeGrab）：近づくと逃げる（AquaLife の従来の動き）。ハサミが届けば挟める。挟まれた生き物は体を動かして抵抗し
//   （エビ = 尾で跳ねる強い一打ち、小魚 = 尾を振る小刻みな力・尾を挟まれた魚は泳いで逃げようとする）。2026-12-14 から、挟んだら
//   ハサミを開くまで離さない。挟めるかは獲物全体の大きさではなく、挟む部位の太さ（体の軸の上の幅）と指の開き：大きな魚でも尾柄・
//   尾びれなら挟める。力の差は重さの比で引きずり合う（大きな魚にはカニが引かれる）。暴れると弱り、弱るまで大きな魚は口へ運べない。
//   弱く挟むと、挟んだ所が体の上を滑り、尾びれの先・吻端から抜けることがある。離すと従来の動きへ戻る（逃げる）。
//   地形・ガラスにはめり込ませない。
// 名前や「挟める」は常には出さない（触れて・挟んでみると、動き・抵抗・音で分かる）。

import * as THREE from 'three';
import { CLAW_TUNE, clawSpring, GRIP_FORCE, HOLD_CTX, holdLimit, Prop, stepPreySpring, type GrabCreature, type GrabSystem, type PropSystem, type V3 } from './AquaGrab';
import { SHRIMP_GRIP_Y, type AquaLife, type Fish, type Shrimp } from './AquaLife';
import { newSwimBody } from './AquaSwim';
import { redBeeStartle } from './AquaRedBee';
import { FISH_KINDS } from './AquaPopulation';
import { CREATURE_SCALE, CREATURE_SIZE, preyPhysicsSize } from './AquaCreatureSize';
import { PLANT_PARAMS, type PlantField } from './AquaPlants';
import type { AquariumWorld } from './AquariumWorld';
import type { SurfelRenderer } from '../render/surfel/SurfelRenderer';

/**
 * 種類ごとの引っ張りの手応え（PLANT_KIND の順）。
 * cap = 挟んでいる間の曲がりの上限（ふだんの押された上限より大きくしなる）、k = 引く強さ（張力 / 引いた距離）、
 * soft = これを越えて引くと急に硬くなる距離（引くほど抵抗が増える）、boing = 離したときの跳ね返り、quiver = 張ったときの震え、
 * uproot = 抜くのに要る張りの割合（握る力に対して。「抜く」を押したときにこれだけ引いていれば根元から抜ける）、
 * cut = ちぎれる種類か・cutAbove = ちぎれる高さ（根元からの距離）の下限、mass = かけらの重さ
 * （第 6 段階：引くだけでは抜けない・ちぎれない。2026-12-14 からハサミは滑らない。抜く・ちぎるは食事ボタンで意図して行い、押したまま引けば張りが届いた所で抜ける）
 */
const PLANT_PULL = [
  { name: 'テープ状の葉', cap: 1.05, k: 2.6, soft: 0.85, boing: 2.2, quiver: 0.9, uproot: 0.3, cut: true, cutAbove: 0.16, mass: 0.03 },
  { name: '有茎草', cap: 0.8, k: 4.0, soft: 0.62, boing: 1.8, quiver: 0.7, uproot: 0.38, cut: true, cutAbove: 0.2, mass: 0.05 },
  { name: 'シダ', cap: 0.45, k: 6.0, soft: 0.45, boing: 1.2, quiver: 0.5, uproot: 0.62, cut: false, cutAbove: 1, mass: 0.12 },
  { name: '葉の広い草', cap: 0.4, k: 6.8, soft: 0.4, boing: 1.0, quiver: 0.45, uproot: 0.68, cut: false, cutAbove: 1, mass: 0.12 },
  { name: '汀線の草', cap: 0.45, k: 3.2, soft: 0.5, boing: 2.0, quiver: 0.8, uproot: 0.22, cut: false, cutAbove: 1, mass: 0.02 },
] as const;
/** 植物の握る力（物と同じ）。茎は細いので少し小さく */
const PLANT_GRIP = GRIP_FORCE * 0.95;
/** ちぎる（ハサミで切る）・抜く（引きながら根をゆする）の長さ */
const CUT_T = 0.14;
const UPROOT_T = 0.3;
/** 両方のハサミで引き裂く：挟んだときより鋏の間をこれだけ広げるとちぎれる・2 本目のばねの強さ */
const TEAR_D = 0.06;
const SECOND_K = 60;

export interface Detach {
  i: number;
  cutY: number | null;
  at: V3;
}

/** 食事ボタンを押したときの結果：ちぎり始めた・抜き始めた・引きが足りない（抜けない）・水草を挟んでいない */
export type TwistResult = 'cut' | 'uproot' | 'weak' | null;

export class PlantGrab implements GrabCreature {
  readonly manualOnly = true;
  name = '水草';
  readonly p: V3 = [0, 0, 0];
  readonly rb = 0.04;
  readonly grip = PLANT_GRIP;
  readonly bonus = 0;
  /** 柔らかさ・接触の音（クシュッ） */
  readonly soft = 0.45;
  readonly touchSound = 'plant' as const;
  /** 大きくしなるので、鋏が届かない量は広めに許す（引いても鋏がすぐ外れない） */
  readonly slipReach = 0.15;
  /** 引くほど歩みが重くなる（ふつうに歩いて引くと握る力の手前で止まる） */
  readonly slow = 0.92;
  private cand: { i: number; f: number } | null = null;
  i = -1;
  /** 挟んだ高さ（根元からの高さの割合） */
  fg = 0;
  private prevL = -1;
  /** 張り（張力 / 握る力。約 0.15 秒でならす）・曲がり（表示・検証用） */
  tension = 0;
  bend = 0;
  /** ちぎる・抜くの途中（残り時間） */
  private act: { kind: 'cut' | 'uproot'; t: number } | null = null;
  private result: Detach | null = null;
  readonly stats = { grabs: 0, uproots: 0, cuts: 0, slips: 0, releases: 0, weak: 0, maxTension: 0, maxBend: 0, tears: 0 };
  /**
   * 両方のハサミで同じ株を挟む（2026-11-28）：もう 1 本の鋏の窓口（main が組にする）。後から挟んだ方は secondary（株のしなりは
   * 先に挟んだ方が決める）。2 本の鋏の間を、挟んだときより TEAR_D 以上広げると、ちぎれる種類の株は 2 つのつかみ点の間で
   * ちぎれる（上のかけらは上を挟んでいた鋏へ、根の付いた方は下の鋏に残る）
   */
  partner: PlantGrab | null = null;
  secondary = false;
  /** 挟んだときの、もう 1 本の鋏との間（世界）・このフレームの鋏の構え */
  private sep0 = 0;
  readonly lastA: V3 = [0, 0, 0];
  /** もう 1 本の鋏から頼まれた、ちぎれ（上のかけらを受け取る：次の stepHeld で done） */
  private tearReq: Detach | null = null;

  constructor(private readonly field: PlantField, private readonly onDetach: (d: Detach) => void) {}

  grabbable(): boolean {
    return this.field.mode === 'dyn';
  }

  nearest(from: readonly number[]): { p: V3; d: number } | null {
    // （0.6 まで探す：挟めるかは GrabSystem が距離で決める。体の中心から探す狙いの補助（near）にも見つかるように）
    // もう 1 本の鋏が株を挟んでいる：同じ株の別の所だけ挟める（ほかの株を挟むと、その鋏の株のしなりを奪ってしまう）
    const P = this.partner;
    const n = this.field.nearestStem(from, 0.6, this.i < 0 && P && P.holding ? P.i : -1);
    if (!n) return null;
    this.cand = { i: n.i, f: n.f };
    this.from[0] = from[0];
    this.from[1] = from[1];
    this.from[2] = from[2];
    if (this.i < 0) this.name = this.field.kit.get(n.i)?.name ?? PLANT_PARAMS[this.field.table.kind[n.i]].name;
    return { p: n.p, d: n.d };
  }

  /** いまのつかみ点（茎の、挟んだ高さの点 + 曲がり） */
  gripPoint(): readonly number[] {
    if (this.i < 0) return this.p;
    const T = this.field.table, i = this.i;
    const y = T.root[i * 3 + 1] + this.fg * T.height[i];
    const o = this.field.offsetAt(i, y);
    const p = this.field.stemPoint(i, y);
    this.p[0] = p[0] + o[0] + this.side[0];
    this.p[1] = p[1] + o[1];
    this.p[2] = p[2] + o[2] + this.side[1];
    return this.p;
  }

  /**
   * 茎の中心から、挟んだ側の面へのずれ（水平）。太い株（シダ・葉の広い草）は中心ではなく手前の葉の所を挟む
   * （中心までは鋏が届かない）。細い茎では小さい
   */
  private readonly side: [number, number] = [0, 0];

  aim(at: readonly number[]) {
    if (!this.cand) return;
    // 探索中は同じ鋏が肩や口元でも nearest を呼ぶ。採用された点の株と高さを取り直す。
    const other=this.partner;
    const chosen=this.field.nearestStem(at,.05,other?.holding?other.i:-1)??this.cand;
    this.i = chosen.i;
    this.fg = Math.min(0.98, Math.max(0.04, chosen.f));
    this.p[0] = at[0];
    this.p[1] = at[1];
    this.p[2] = at[2];
    const T = this.field.table, kp = PLANT_PARAMS[T.kind[this.i]];
    this.name = this.field.kit.get(this.i)?.name ?? kp.name;
    // 鋏の付け根の側（この時点の狙う点 = 茎の中心の点。鋏の構えの側は GrabSystem が知っている：from に近い向き）
    const fx = this.from[0] - at[0], fz = this.from[2] - at[2], fl = Math.hypot(fx, fz);
    const s = fl > 1e-4 ? Math.min((this.field.kit.get(this.i)?.radius??kp.thick) * 0.42, fl * 0.5) / fl : 0;
    this.side[0] = fx * s;
    this.side[1] = fz * s;
  }

  /** nearest を最後に呼んだ所（鋏の構えの先・付け根。aim で挟む側を決める） */
  private readonly from: V3 = [0, 0, 0];

  onGrab() {
    this.result = null;
    this.act = null;
    this.tearReq = null;
    this.prevL = -1;
    this.tension = this.bend = 0;
    this.stats.grabs++;
    this.stats.maxTension = 0;
    this.stats.maxBend = 0;
    const P = this.partner;
    // （鋏の構えの最初の値：もう 1 本の鋏が引き裂きの間を測る基準。stepHeld で毎フレーム書き直す）
    const g0 = this.gripPoint();
    this.lastA[0] = g0[0];
    this.lastA[1] = g0[1];
    this.lastA[2] = g0[2];
    // もう 1 本の鋏が同じ株を挟んでいる：2 本目（株のしなりは 1 本目のまま）
    this.secondary = !!P && P.holding && P.i === this.i;
    if (this.secondary && P) {
      // （2 本の鋏の構えの間は、最初の stepHeld で測る：構えはつかみ点から少し離れているので）
      this.sep0 = -1;
      return;
    }
    this.field.held = { i: this.i, dx: 0, dz: 0, fc: this.fg, cap: PLANT_PULL[this.field.table.kind[this.i]].cap, fl: 0 };
  }

  /**
   * 2 本目の鋏（同じ株の別の所）：つかみ点（株のしなりは 1 本目が決める）と鋏の構えをばねでつなぐ。鋏の間を広げると
   * ちぎれる種類の株は 2 つのつかみ点の間（真ん中の高さ）でちぎれ、上を挟んでいた鋏が上のかけらを受け取る
   */
  private stepSecondary(a1: readonly number[]) {
    const gp = this.gripPoint();
    const ex = a1[0] - gp[0], ey = a1[1] - gp[1], ez = a1[2] - gp[2], L = Math.hypot(ex, ey, ez);
    const raw = SECOND_K * L, F = Math.min(raw, this.grip);
    const out: V3 = L > 1e-6 ? [(ex / L) * F, (ey / L) * F, (ez / L) * F] : [0, 0, 0];
    const P = this.partner;
    const T = this.field.table, i = this.i, S = PLANT_PULL[T.kind[i]];
    if (P && P.holding && P.i === i && (S.cut || this.field.kit.has(i))) {
      const pa = P.lastA, sep = Math.hypot(a1[0] - pa[0], a1[1] - pa[1], a1[2] - pa[2]);
      if (this.sep0 < 0) this.sep0 = sep;
      if (sep - this.sep0 > TEAR_D * CLAW_TUNE.tear) {
        const lo = Math.min(this.fg, P.fg), hi = Math.max(this.fg, P.fg);
        const ry = T.root[i * 3 + 1], cutY = ry + ((lo + hi) / 2) * T.height[i];
        if (cutY - ry >= (this.field.kit.has(i)?Math.max(.065,T.height[i]*.16):S.cutAbove * 0.5) && cutY < ry + this.field.cutH[i] - 0.03) {
          const upperIsMe = this.fg >= P.fg;
          const g = (upperIsMe ? this : P).gripPoint();
          const d: Detach = { i, cutY, at: [g[0], g[1], g[2]] };
          this.stats.tears++;
          if (upperIsMe) {
            this.result = d;
            return { force: out, over: 0, tugOver: 0, stretch: L, done: true };
          }
          P.tearReq = d;
        }
      }
    }
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: L, done: false };
  }

  /** 1 本目の鋏が離した：2 本目がこの株のしなりを受け持つ */
  private promote() {
    this.secondary = false;
    this.prevL = -1;
    this.field.held = { i: this.i, dx: 0, dz: 0, fc: this.fg, cap: PLANT_PULL[this.field.table.kind[this.i]].cap, fl: 0 };
  }

  onRelease(kind: 'release' | 'slip' | 'pop') {
    const i = this.i;
    const P = this.partner;
    if (this.secondary) {
      // 2 本目を離した：株はそのまま（1 本目が引いている）。ちぎれた上のかけらは受け取る（pop）
      this.secondary = false;
      const r = kind === 'pop' ? this.result ?? this.tearReq : null;
      this.i = -1;
      this.result = this.tearReq = null;
      this.act = null;
      if (r) this.pending = r;
      return;
    }
    // 1 本目を離した：もう 1 本が同じ株を挟んでいれば、そちらが株のしなりを受け持つ
    if (P && P.secondary && P.i === i && kind !== 'pop') {
      this.field.held = null;
      P.promote();
      this.i = -1;
      this.result = null;
      this.act = null;
      this.tension = this.bend = 0;
      return;
    }
    if (P && P.secondary && P.i === i && kind === 'pop') {
      // （1 本目が上のかけらを受け取って離れる：2 本目が根の付いた方を受け持つ）
      this.field.held = null;
      P.promote();
      const r = this.result ?? this.tearReq;
      this.i = -1;
      this.result = this.tearReq = null;
      this.act = null;
      this.tension = this.bend = 0;
      if (r) this.pending = r;
      return;
    }
    if (this.field.held?.i === i) this.field.held = null;
    if (kind === 'slip') this.stats.slips++;
    else if (kind === 'release') this.stats.releases++;
    // 離した・滑った：しなっていた分だけビヨーンと跳ね返る（滑ったときは強く）
    if (i >= 0 && kind !== 'pop') {
      const S = PLANT_PULL[this.field.table.kind[i]];
      this.field.fling(i, S.boing * (kind === 'slip' ? 1.5 : 1), S.quiver * (kind === 'slip' ? 1 : 0.6));
    }
    const r = this.result;
    this.i = -1;
    this.result = null;
    this.act = null;
    this.tension = this.bend = 0;
    // （かけらを鋏に渡すのは、鋏の状態の更新が終わってから：flush。release の途中で渡すと、その後 idle に戻される）
    if (kind === 'pop' && r) this.pending = r;
  }

  /** 最後に nearest で見つけた植物（狙っている植物。無ければ −1） */
  get candIndex(): number {
    return this.cand?.i ?? -1;
  }

  /** 挟んでいるか */
  get holding(): boolean {
    return this.i >= 0 && this.field.held?.i === this.i;
  }

  /**
   * 食事ボタン（挟んでいる間）：意図して抜く・ちぎる。高い所を挟んでいて、ちぎれる種類ならハサミで切る（CUT_T 後）。
   * そうでなければ、種類ごとの強さ（uproot）以上に引いていれば根をゆすって抜く（UPROOT_T の間引き続ける）。
   * 引きが足りなければ抜けない（草が震えるだけ：'weak'）
   */
  twist(): TwistResult {
    if (!this.holding || this.act) return null;
    // 両鋏のときは根側を残し、上の鋏へ渡す。抜く場合は一方を開く。
    if(this.field.kit.has(this.i) && this.partner?.holding && this.partner.i===this.i){
      const upper=this.fg>=this.partner.fg?this:this.partner;
      if(!upper.cutsHere)return 'weak';
      if(upper.tearReq)return null;
      const y=this.field.table.root[this.i*3+1]+this.field.table.height[this.i]*(this.fg+this.partner.fg)*.5;
      upper.tearReq={i:this.i,cutY:y,at:[...upper.gripPoint()] as V3};
      return 'cut';
    }
    if (this.cutsHere) {
      this.act = { kind: 'cut', t: CUT_T };
      return 'cut';
    }
    const S = PLANT_PULL[this.field.table.kind[this.i]];
    if (this.tension >= S.uproot) {
      this.act = { kind: 'uproot', t: UPROOT_T };
      return 'uproot';
    }
    this.stats.weak++;
    if (this.field.held) this.field.held.fl = 1;
    return 'weak';
  }

  /** 抜くのに要る張りの割合（いま挟んでいる植物。案内・検証用） */
  get uprootNeed(): number {
    return this.i >= 0 ? PLANT_PULL[this.field.table.kind[this.i]].uproot : 1;
  }

  /** いま挟んでいる所で食事ボタンを押すと ちぎる か（そうでなければ抜く） */
  get cutsHere(): boolean {
    if (this.i < 0) return false;
    const T = this.field.table, S = PLANT_PULL[T.kind[this.i]], h = this.fg * T.height[this.i];
    // （もうちぎった株の残りで、挟んだ所より上に葉が無ければ、ちぎらずに抜く）
    if(this.field.kit.has(this.i))return h>=Math.max(.15,Math.min(.32,T.height[this.i]*.32)) && h<this.field.cutH[this.i]-.035;
    return S.cut && h >= S.cutAbove && h < this.field.cutH[this.i] - 0.04;
  }

  private pending: Detach | null = null;

  /** 抜けた・ちぎれた植物をかけらにして鋏に渡す（GrabSystem.post の後に毎フレーム呼ぶ） */
  flush() {
    const r = this.pending;
    this.pending = null;
    if (r) this.onDetach(r);
  }

  stepHeld(dt: number, _a0: readonly number[], a1: readonly number[]) {
    this.lastA[0] = a1[0];
    this.lastA[1] = a1[1];
    this.lastA[2] = a1[2];
    // もう 1 本の鋏が引き裂いた：上のかけらを受け取る（pop で離して、かけらを挟み直す）
    if (this.tearReq) {
      this.result = this.tearReq;
      this.tearReq = null;
      return { force: [0, 0, 0] as V3, over: 0, tugOver: 0, stretch: 0, done: true };
    }
    if (this.secondary) return this.stepSecondary(a1);
    const T = this.field.table, i = this.i;
    const S = PLANT_PULL[T.kind[i]];
    const restY = T.root[i * 3 + 1] + this.fg * T.height[i];
    const [rx, ry, rz] = this.field.stemPoint(i, restY);
    // 引いている量：挟んだ所（曲がっていない位置）から鋏の構えまで。横はしなり、上は根を引く（硬い）、下へ押しても張らない
    const px = a1[0] - rx, pz = a1[2] - rz, py = a1[1] - ry;
    const ph = Math.hypot(px, pz);
    // しなり：上限（cap）の 8 割までは鋏について曲がり、そこから上限へなめらかに近づく。上限を越えて引いた分は鋏が茎から離れる
    const knee = S.cap * 0.8;
    const bl = ph <= knee ? ph : knee + (S.cap - knee) * Math.tanh((ph - knee) / (S.cap - knee));
    // 曲がりの形（AquaPlants.offsetAt）：根元のすぐ近く（高さの 12% 未満）を挟んだときは、挟んだ所のずれが曲がりより小さい。
    // その分だけ曲がりを大きくして、挟んだ所が鋏について行くようにする
    const fcc = Math.min(1, Math.max(0.12, this.fg)), u = Math.min(1, this.fg / fcc), sG = Math.max(0.3, u * u * (3 - 2 * u));
    const bx = ph > 1e-5 ? (px / ph) * bl / sG : 0, bz = ph > 1e-5 ? (pz / ph) * bl / sG : 0;
    const lv = Math.max(0, py - 0.04) * 1.4;
    const L = Math.hypot(ph, lv);
    // 張力：引いた距離に比例 + soft を越えると急に硬く（引くほど抵抗が増える）+ 上限を越えて引いた分はとても硬く（それ以上は
    // 離れられない：引き続けると握る力を越えて鋏が滑る）+ 急に引いた分（勢いで引くと強く張る）。根元の近くを挟むほど硬い（てこ）
    const kE = S.k * (1.35 - 0.6 * this.fg);
    const dL = this.prevL >= 0 && dt > 0 ? (L - this.prevL) / dt : 0;
    this.prevL = L;
    let F = kE * L * (1 + (L / S.soft) ** 2) + Math.max(0, ph - S.cap) * 28 + Math.max(0, dL) * kE * 0.35;
    // ちぎる・抜くの途中：ハサミで茎をゆする（小刻みな力）
    let done = false;
    if (this.act) {
      this.act.t -= dt;
      F += this.grip * 0.18 * Math.abs(Math.sin(this.act.t * 70));
      if (this.act.kind === 'uproot' && this.tension < S.uproot * 0.5) {
        // 途中で緩めた：抜けない（草が震えて戻る）
        this.act = null;
        this.stats.weak++;
      } else if (this.act.t <= 0) {
        const cuts = this.act.kind === 'cut';
        const p = this.gripPoint();
        this.result = { i, cutY: cuts ? restY - 0.02 : null, at: [p[0], p[1], p[2]] };
        if (cuts) this.stats.cuts++;
        else this.stats.uproots++;
        this.act = null;
        done = true;
      }
    }
    this.tension += (F / this.grip - this.tension) * (1 - Math.exp(-dt / 0.15));
    this.bend = bl;
    this.stats.maxTension = Math.max(this.stats.maxTension, F);
    this.stats.maxBend = Math.max(this.stats.maxBend, bl);
    if (this.field.held) {
      const H = this.field.held;
      H.dx = bx;
      H.dz = bz;
      H.cap = S.cap / sG;
      // 張っている震え：強く引くほど、上へ引くほど（根が張って葉先が細かく震える）。ゆすっている間は強く
      H.fl = this.act ? 1 : S.quiver * Math.min(1, this.tension) * (0.45 + 0.55 * (L > 1e-4 ? lv / L : 0));
    }
    // 鋏にかける力：つかみ点から鋏の構えへ（引いた向き）。握る力で頭打ち（越えた分 over で GrabSystem が鋏を滑らせる）
    const out: V3 = [0, 0, 0];
    if (L > 1e-5) {
      const f = Math.min(F, this.grip) / L;
      out[0] = px * f;
      out[1] = lv * f;
      out[2] = pz * f;
    }
    const gp = this.gripPoint();
    const stretch = Math.hypot(a1[0] - gp[0], a1[1] - gp[1], a1[2] - gp[2]);
    return { force: out, over: F / this.grip, tugOver: 0, stretch, done };
  }
}

/** 挟んだまま運ぶかけらにする範囲（つかんだ所からの距離）。これより先は離れたかけらとして漂う（消さない） */
const PIECE_R = 1.0;
/** 片づけるかけらが小さくなって消えるまでの時間 */
const FADE_T = 0.8;

/** 抜いた・ちぎった水草のかけら（円盤の集まり + 軽い物理の物） */
export class WeedPieces {
  readonly list: { prop: Prop; mesh: THREE.Object3D; die: number; dispose?: () => void }[] = [];
  /**
   * 円盤の無い植物（配布キットの水草：KitPlants）のかけら：株の模型をかけらの形にして返す（つかみ点 at が原点）。
   * bind で物を渡すと、根ごと抜いた株は放した所に植え直せる（移植）
   */
  meshPiece: ((i: number, cutY: number | null, at: readonly number[]) => { mesh: THREE.Object3D; semi: V3; dispose: () => void; bind: (prop: Prop) => void } | null) | null = null;
  private n = 0;
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1, 1, 1);
  /** 一度に残すかけらの数（越えたら古いもの（挟んでいない）から、小さくしてから片づける） */
  max = 12;
  readonly stats = { spawned: 0, drifting: 0, faded: 0, eaten: 0 };

  constructor(private readonly field: PlantField, private readonly surfel: SurfelRenderer, private readonly props: PropSystem) {}

  private readonly point = new THREE.Vector3();

  /**
   * 円盤 idx のかけら（pivot = かけらの原点、at = 置く所。円盤は pos − pivot + at に見える）。food = 食べ物の種類と大きさ
   * （AquaEat。水草のかけら・むしった藻）
   */
  make(idx: number[], pivot: readonly number[], at: readonly number[], mass: number, name: string, food: Prop['food'] = null): Prop {
    const mesh = this.surfel.addPiece(idx, pivot);
    // 当たりの楕円体：かけらの広がり（原点まわり）の半分。細長い葉でも大きくしすぎない
    let ex = 0.03, ey = 0.03, ez = 0.03;
    for (const k of idx) {
      const p = this.surfel.worldPoint(k, this.point);
      ex = Math.max(ex, Math.abs(p.x - pivot[0]));
      ey = Math.max(ey, Math.abs(p.y - pivot[1]));
      ez = Math.max(ez, Math.abs(p.z - pivot[2]));
    }
    const semi: V3 = [Math.min(0.14, ex * 0.5), Math.min(0.14, ey * 0.35), Math.min(0.14, ez * 0.5)];
    const prop = new Prop(`weed${this.n++}`, 'weed', 1, [at[0], at[1], at[2]], 0, { semi, mass, name });
    // 食べ物：水草のかけらは重さで大きさを決める（有茎草の 1 本分 0.05 = 1）
    prop.food = food ?? { kind: 'plant', size: Math.min(2.5, Math.max(0.4, mass / 0.05)) };
    this.list.push({ prop, mesh, die: -1 });
    this.stats.spawned++;
    return prop;
  }

  /**
   * かけらを作って、鋏 claw に挟ませる。つかんだ所から PIECE_R までを挟むかけらに、その先（長い葉の先など）は
   * 離れたかけらにして、その場から漂わせる（突然消えたように見せない）。どちらも曲がっていた位置から始める
   */
  spawn(d: Detach, claw: GrabSystem): Prop | null {
    const T = this.field.table, S = PLANT_PULL[T.kind[d.i]];
    if (this.field.kit.has(d.i) && this.meshPiece) return this.spawnMesh(d, claw);
    // 曲がり（切り離す前に読む：detach で消える）
    const offG = this.field.offsetAt(d.i, this.field.stemHeight(d.i, ...d.at));
    const all = this.field.detach(d.i, d.cutY, k => {
      const p = this.surfel.worldPoint(k, this.point);
      return this.field.stemHeight(d.i, p.x, p.y, p.z);
    });
    if (!all.length) return null;
    const near: number[] = [], far: number[] = [];
    for (const k of all) {
      const p = this.surfel.worldPoint(k, this.point);
      (Math.hypot(p.x - d.at[0] + offG[0], p.y - d.at[1], p.z - d.at[2] + offG[2]) <= PIECE_R ? near : far).push(k);
    }
    // 離れたかけら：原点は円盤の重心、置く所はその高さの曲がりを足した所
    let farOff: V3 | null = null, farC: V3 = [0, 0, 0];
    if (far.length) {
      for (const k of far) {
        const p = this.surfel.worldPoint(k, this.point);
        for (let j = 0; j < 3; j++) farC[j] += p.getComponent(j) / far.length;
      }
      farOff = this.field.offsetAt(d.i, this.field.stemHeight(d.i, ...farC));
    }
    this.surfel.hideWorldPoints(all);
    const mass = S.mass * (d.cutY === null ? 1 : 0.6);
    let held: Prop | null = null;
    if (near.length) {
      // 鋏が挟んでいるかけら：原点 = つかみ点から曲がりを引いた所（円盤は曲がっていた位置に見える）
      held = this.make(near, [d.at[0] - offG[0], d.at[1] - offG[1], d.at[2] - offG[2]], d.at, mass * Math.min(1, near.length / all.length + 0.3), S.name);
      claw.forceHold(held, d.at);
    }
    if (far.length && farOff) {
      const at: V3 = [farC[0] + farOff[0], farC[1] + farOff[1], farC[2] + farOff[2]];
      const pr = this.make(far, farC, at, mass * 0.5, S.name);
      this.props.props.push(pr);
      // 切り離された勢いで少し浮く（ゆっくり沈んでいく）
      pr.v[1] = 0.12;
      pr.wake();
      this.stats.drifting++;
    }
    this.trim();
    this.update(0);
    return held;
  }

  /** 円盤の無い株（配布キットの水草）：株の模型のかけらを挟ませる。抜いた株は丸ごと、ちぎったら上の部分 */
  private spawnMesh(d: Detach, claw: GrabSystem): Prop | null {
    const T = this.field.table, S = PLANT_PULL[T.kind[d.i]];
    const made = this.meshPiece!(d.i, d.cutY, d.at);
    if (!made) return null;
    this.field.detach(d.i, d.cutY, () => 0);
    const mass = S.mass * (d.cutY === null ? 1 : 0.6);
    const prop = new Prop(`weed${this.n++}`, 'weed', 1, [d.at[0], d.at[1], d.at[2]], 0, { semi: made.semi, mass, name: this.field.kit.get(d.i)?.name??S.name });
    prop.food = { kind: 'plant', size: Math.min(2.5, Math.max(0.4, mass / 0.05)) };
    made.mesh.matrixAutoUpdate = false;
    this.list.push({ prop, mesh: made.mesh, die: -1, dispose: made.dispose });
    this.stats.spawned++;
    claw.forceHold(prop, d.at);
    made.bind(prop);
    this.trim();
    this.update(0);
    return prop;
  }

  /** かけらの描く物を外す */
  private drop(w: { mesh: THREE.Object3D; dispose?: () => void }) {
    if (w.dispose) w.dispose();
    else this.surfel.removePiece(w.mesh as THREE.Mesh);
  }

  /** 植え直したかけら（物）を、食べた・消えた数に数えずに外す（KitPlants の移植） */
  discard(prop: Prop) {
    const j = this.list.findIndex((w) => w.prop === prop);
    if (j < 0) return;
    this.drop(this.list[j]);
    this.list.splice(j, 1);
    this.props.remove(prop);
  }

  /** 食べ終えたかけらを取り除く（物・円盤） */
  remove(prop: Prop) {
    const j = this.list.findIndex((w) => w.prop === prop);
    if (j < 0) return;
    this.drop(this.list[j]);
    this.list.splice(j, 1);
    this.props.remove(prop);
    this.stats.eaten++;
  }

  /** 多すぎるかけらを、古いもの（挟んでいない）から小さくして片づけ始める（食べかけは片づけない） */
  private trim() {
    let alive = this.list.filter((w) => w.die < 0).length;
    for (const w of this.list) {
      if (alive <= this.max) break;
      if (w.die >= 0 || w.prop.held || w.prop.left < 0.999) continue;
      w.die = 0;
      alive--;
    }
  }

  /** かけらの円盤を物の位置・向きへ（片づけ中のかけらは小さくして、消えたら外す） */
  update(dt = 1 / 60) {
    for (let j = this.list.length - 1; j >= 0; j--) {
      const w = this.list[j], { prop, mesh } = w;
      let sc = 1;
      if (w.die >= 0) {
        // 挟んだ（拾い直した）ら片づけない
        if (prop.held) w.die = -1;
        else {
          w.die += dt;
          if (w.die >= FADE_T) {
            this.drop(w);
            const k = this.props.props.indexOf(prop);
            if (k >= 0) this.props.props.splice(k, 1);
            this.list.splice(j, 1);
            this.stats.faded++;
            continue;
          }
          sc = Math.max(0.02, 1 - w.die / FADE_T);
        }
      }
      // 食べかけ：残りの体積に合わせて小さく
      if (prop.left < 1) sc *= Math.max(0.15, Math.cbrt(prop.left));
      this.q.set(prop.q[0], prop.q[1], prop.q[2], prop.q[3]);
      this.v.set(prop.p[0], prop.p[1], prop.p[2]);
      this.s.set(sc, sc, sc);
      mesh.matrix.compose(this.v, this.q, this.s);
      mesh.matrixWorld.copy(mesh.matrix);
      // 模型のかけら（KitPlants）：子の世界の行列も
      if (w.dispose) mesh.updateMatrixWorld(true);
    }
  }
}

/** 藻をむしる範囲（つかんだ所から）・1 回にむしる円盤の上限・むしれる最小の数・生え戻るまでの時間と、生え戻るのにかかる時間 */
const ALGAE_R = 0.14;
const ALGAE_MAX = 36;
const ALGAE_MIN = 4;
const ALGAE_REGROW: [number, number] = [90, 150];
const ALGAE_GROW_T = 20;
/** 探す格子の一辺 */
const ALGAE_CELL = 0.25;

/**
 * 食べられる藻（水中の岩・流木の苔の円盤。AquariumBuild の SURFEL_TAG.algae）。岩・流木をハサミでつかんだまま「食べる」と、
 * つかんだ所のまわりの藻をむしり取り、そのまま挟んだ「藻のかけら」（WeedPieces の物）にする。むしった跡は隠し、しばらくすると
 * 少しずつ生え戻る（保存はしない：水草と同じく、読み込み直すと元どおり）
 */
export class AlgaeBeds {
  private readonly cells = new Map<string, number[]>();
  private readonly attached = new Set<string>();
  private readonly point = new THREE.Vector3();
  private readonly regrow: { idx: number[]; size: Float32Array; wait: number; grow: number }[] = [];
  private stepT = 0;
  readonly count: number;
  readonly stats = { scrapes: 0, empty: 0, taken: 0, regrown: 0 };

  constructor(private readonly surfel: SurfelRenderer, pos: ArrayLike<number>, tag: ArrayLike<number>, private readonly weeds: WeedPieces, private readonly rng: () => number = Math.random,
    owners?: ReadonlyMap<number, string>, private readonly toHome?: (id: string, p: readonly number[]) => V3) {
    let n = 0;
    for (let i = 0; i < tag.length; i++) {
      if (tag[i] !== 1) continue;
      const owner = owners?.get(i) ?? '';
      if (owner) this.attached.add(owner);
      const k = owner + ':' + this.key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(i);
      n++;
    }
    this.count = n;
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x / ALGAE_CELL)},${Math.floor(y / ALGAE_CELL)},${Math.floor(z / ALGAE_CELL)}`;
  }

  /** p のまわり r の、いま見えている藻の円盤（近い順） */
  near(p: readonly number[], r = ALGAE_R): number[] {
    const out: { i: number; d: number }[] = [];
    const idx: number[] = [];
    const gather = (owner: string, at: readonly number[]) => {
      const cx = Math.floor(at[0] / ALGAE_CELL), cy = Math.floor(at[1] / ALGAE_CELL), cz = Math.floor(at[2] / ALGAE_CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const c = this.cells.get(`${owner}:${cx + dx},${cy + dy},${cz + dz}`);
        if (c) for (const i of c) idx.push(i);
      }
    };
    gather('', p);
    if (this.toHome) for (const id of this.attached) gather(id, this.toHome(id, p));
    if (!idx.length) return [];
    const size = this.surfel.worldSizes(idx);
    idx.forEach((i, o) => {
      if (size[o] <= 0) return;
      const at = this.surfel.worldPoint(i, this.point);
      const d = Math.hypot(at.x - p[0], at.y - p[1], at.z - p[2]);
      if (d <= r) out.push({ i, d });
    });
    out.sort((a, b) => a.d - b.d);
    return out.map((o) => o.i);
  }

  /** つかんだ所 at のまわりの藻をむしって、鋏 claw に挟ませる（無ければ null） */
  scrape(at: readonly number[], claw: GrabSystem): Prop | null {
    this.stats.scrapes++;
    const idx = this.near(at).slice(0, ALGAE_MAX);
    if (idx.length < ALGAE_MIN) {
      this.stats.empty++;
      return null;
    }
    const c: V3 = [0, 0, 0];
    for (const i of idx) {
      const p = this.surfel.worldPoint(i, this.point);
      for (let k = 0; k < 3; k++) c[k] += p.getComponent(k) / idx.length;
    }
    // 隠す前の大きさ（生え戻す）
    const size = this.surfel.worldSizes(idx);
    this.surfel.hideWorldPoints(idx);
    this.regrow.push({ idx, size, wait: ALGAE_REGROW[0] + this.rng() * (ALGAE_REGROW[1] - ALGAE_REGROW[0]), grow: 0 });
    this.stats.taken += idx.length;
    // かけら：原点 = 藻の重心。鋏は藻の重心を挟む（岩の面から少し離れた所）
    const n = idx.length;
    const pr = this.weeds.make(idx, c, c, 0.015 + n * 0.0006, '藻', { kind: 'algae', size: Math.min(2, Math.max(0.5, n / 18)) });
    claw.forceHold(pr, c);
    return pr;
  }

  /** むしった跡を、しばらくしてから少しずつ生え戻す（1 秒ごとにまとめて書く） */
  update(dt: number) {
    this.stepT += dt;
    if (this.stepT < 1 || !this.regrow.length) return;
    const h = this.stepT;
    this.stepT = 0;
    for (let j = this.regrow.length - 1; j >= 0; j--) {
      const g = this.regrow[j];
      if (g.wait > 0) {
        g.wait -= h;
        continue;
      }
      g.grow = Math.min(1, g.grow + h / ALGAE_GROW_T);
      this.surfel.setWorldSizes(g.idx, g.size, g.grow);
      if (g.grow >= 1) {
        this.regrow.splice(j, 1);
        this.stats.regrown++;
      }
    }
  }

  /** 生え戻りを待っている所の数（検証用） */
  get pending(): number {
    return this.regrow.length;
  }
}

type Critter = { kind: 'fish'; c: Fish } | { kind: 'shrimp'; c: Shrimp };

/**
 * 生き物ごとの、体の半径・重さ・暴れる強さ（2026-12-14：握られる力 grip は使わない。挟んだら開くまで離さない。力の差は
 * 腕の伸びの上限と、重さの比で引きずり合う：AquaGrab.holdLimit）。swim = 尾を握られた魚が泳いで逃げようとする力（大きさの 2 乗）
 */
const CRITTER = {
  shrimp: { name: 'エビ', r: 0.07, mass: 0.06, kick: 8.5, kickT: 0.07, every: [0.45, 1.0] as const, swim: 0 },
  fish: { name: '小魚', r: 0.08, mass: 0.08, kick: 4.2, kickT: 0.28, every: [0.25, 0.6] as const, swim: 1.4 },
};
/**
 * 魚の体の半分の幅（全長に対する割合）。s = 吻端 0 … 尾びれの先 1。メダカ・タカハヤとも、胴の最も太い所で全長の約 12%、
 * 尾柄（尾の付け根の細い所）で約 3.6%、尾びれは薄い膜（2026-12-14。体長あたりの幅は図鑑の側面・背面の図から。種ごとの実測ではない）
 */
const FISH_HALF_W: readonly (readonly [number, number])[] = [[0, 0.022], [0.08, 0.055], [0.25, 0.062], [0.5, 0.054], [0.68, 0.03], [0.78, 0.018], [0.86, 0.008], [1, 0.004]];
export function fishHalfWidth(s: number): number {
  const P = FISH_HALF_W;
  if (s <= 0) return P[0][1];
  for (let i = 1; i < P.length; i++) if (s <= P[i][0]) {
    const [s0, w0] = P[i - 1], [s1, w1] = P[i];
    return w0 + (w1 - w0) * (s - s0) / (s1 - s0);
  }
  return P[P.length - 1][1];
}
/** 挟んだ所が滑って止まる体の端（吻端の口先・尾びれの縁。全長に対する位置） */
const FISH_EDGE = [0.02, 0.97] as const;
/** 体の上で挟んだ所を探す刻み（吻端〜尾びれの先を何等分するか） */
const FISH_SAMPLES = 28;
/**
 * 獲物の体力（暴れる強さ。挟まれて暴れ続けると減り、放すとゆっくり戻る）：減る速さ（/秒）・戻る速さ（/秒）。
 * 口元へ運べるのは、カニに対して軽い獲物か、弱った（PREY_TUNE.weak 未満の）獲物だけ（暴れる大きな魚を口へ運べない）
 */
/**
 * 獲物の抵抗の調整値（開発用設定ボード「つかむ力」）：resist = 暴れる・泳いで逃げる力の倍率・tire = 体力の減る速さ（/秒）・
 * recover = 放した後に戻る速さ（/秒）・weak = 口元へ運べる弱り方（体力がこれ未満）・bring = 弱らせずに運べる重さ（カニの重さに対する割合）・
 * squash = 魚の体に指が食い込む割合（挟める太さ = 開ききった指の間 × これ）
 */
export const PREY_TUNE = { resist: 1, tire: 0.06, recover: 0.02, weak: 0.25, bring: 0.5, squash: 1.35 };
/** 2 本目の鋏が、1 本目と同じ魚を挟むときに空ける間（全長に対する割合） */
const SECOND_GAP = 0.15;

export class LifeGrab implements GrabCreature {
  /** 生き物（長押し中の自動の把持の候補。GrabCreature.alive） */
  readonly alive = true;
  name = '生き物';
  readonly p: V3 = [0, 0, 0];
  get rb(): number { const c = this.held ?? this.cand?.c; return 0.07 * (c ? this.sizeOf(c) : CREATURE_SIZE.shrimp); }
  /** （互換のため残す。2026-12-14 から把持の頭打ちは腕の力 HOLD_CTX.arm） */
  grip = GRIP_FORCE;
  readonly bonus = 0;
  /** 獲物（狙いで優先・少し遠くから挟める）・柔らかさ・接触の音（柔らかく湿った音） */
  readonly prey = true;
  readonly soft = 0.6;
  readonly touchSound = 'soft' as const;
  private cand: { c: Critter; s: number } | null = null;
  held: Critter | null = null;
  /** 挟んでいる所（魚：吻端 0 … 尾びれの先 1。エビは体の中心 0.5） */
  s = 0.5;
  /** 挟まれた生き物の速さ（つかみ点）・暴れの残り時間と次の暴れまで・暴れる向き */
  private readonly v: V3 = [0, 0, 0];
  private kickT = 0;
  private nextT = 0.3;
  private readonly kd: V3 = [0, 0, 0];
  private t = 0;
  readonly stats = { grabs: 0, escapes: 0, releases: 0, kicks: 0, slid: 0, maxDrag: 0, tailGrabs: 0 };
  /**
   * 口元へ運ばれている（AquaEat。main が毎フレーム書く）：暴れない（1 口目の前にやめれば、離すと生きたまま逃げる）
   */
  subdued = false;
  /** もう 1 本の鋏（main が組にする）。同じ魚を両方の鋏で挟める：後から挟んだ方（secondary）は力を 1 本目へ渡す */
  partner: LifeGrab | null = null;
  secondary = false;
  /** 2 本目から渡された力（次の stepHeld で体に掛ける）・寄せる量 */
  private readonly extF: V3 = [0, 0, 0];
  private readonly extShift: V3 = [0, 0, 0];
  /** 獲物ごとの体力と、放した時刻（ゆっくり戻る） */
  private static readonly stamina = new WeakMap<object, { v: number; at: number }>();
  private static clock = 0;

  /** crabMm：カニの今の甲幅（mm）。口元へ運べる獲物の重さの基準 */
  constructor(private readonly life: AquaLife, private readonly world: AquariumWorld, private readonly crabMm: () => number = () => CREATURE_SCALE.sawagani.mm) {}

  /** 獲物の大きさ（倍率）：小魚は種と個体差（AquaLife.fishSize）、エビは種の倍率 */
  private sizeOf(c: Critter): number { return c.kind === 'fish' ? this.life.fishSize(c.c) : CREATURE_SIZE.shrimp; }
  /** 表示の名前：小魚は種の名前（メダカ・タカハヤ） */
  private nameOf(c: Critter): string { return c.kind === 'fish' ? FISH_KINDS[this.life.fishKind(c.c)].name : CRITTER[c.kind].name; }
  /** 物理の大きさ（重さ・暴れる力）。基準はメダカの調整値 */
  private physOf(c: Critter): number { return preyPhysicsSize(c.kind) * this.sizeOf(c) / CREATURE_SIZE[c.kind]; }
  /** 重さ（把持のつなぎで、カニと分け合う） */
  get mass(): number | undefined {
    const c = this.held;
    return c ? CRITTER[c.kind].mass * this.physOf(c) ** 3 * (c.c.eat ? Math.max(0.05, c.c.eat.left) : 1) : undefined;
  }
  /** 食べかけの縮み */
  private eatScale(c: Critter): number { return c.c.eat ? Math.cbrt(Math.max(0.05, c.c.eat.left)) : 1; }
  /** 魚の全長（世界） */
  private lengthOf(c: Critter): number { return this.life.fishLength(c.c as Fish) * this.eatScale(c); }
  /** 体の前の向き（世界） */
  private fwd(b: { heading: number; pitch?: number }): V3 {
    const cp = Math.cos(b.pitch ?? 0);
    return [Math.sin(b.heading) * cp, Math.sin(b.pitch ?? 0), Math.cos(b.heading) * cp];
  }
  /** 魚の体の上の点（s：吻端 0 … 尾びれの先 1。体の中心は全長の中ほど） */
  private bodyPoint(c: Critter, s: number, out: V3 = [0, 0, 0]): V3 {
    const b = c.c, f = this.fwd(b), k = this.lengthOf(c) * (0.5 - s);
    out[0] = b.x + f[0] * k; out[1] = b.y + f[1] * k; out[2] = b.z + f[2] * k;
    return out;
  }
  /** 体力（0..1） */
  private staminaOf(c: Critter): number {
    const st = LifeGrab.stamina.get(c.c);
    return st ? Math.min(1, st.v + (LifeGrab.clock - st.at) * PREY_TUNE.recover) : 1;
  }
  /** 暴れていて口元へ運べない（大きく、まだ弱っていない） */
  get tooLively(): boolean {
    const c = this.held, m = this.mass;
    if (!c || c.c.eat || m === undefined) return false;
    const crabM = (this.crabMm() / CREATURE_SCALE.sawagani.mm) ** 3;
    return m > PREY_TUNE.bring * crabM && this.staminaOf(c) >= PREY_TUNE.weak;
  }
  /** 体力（表示・検証用） */
  get vigor(): number { return this.held ? this.staminaOf(this.held) : 1; }

  grabbable(): boolean {
    // Another crab may have secured this fish while our claw was still closing.
    const c = this.cand?.c;
    if (!this.held && c && this.life.caught.has(c.c) &&
      !(c.kind === 'fish' && this.partner?.held?.c === c.c && !this.partner.secondary)) {
      this.cand = null;
      return false;
    }
    return true;
  }

  nearest(from: readonly number[], gap?: number): { p: V3; d: number; } | null {
    let best: { p: V3; d: number; c: Critter; s: number } | null = null;
    const L = this.life, P = this.partner;
    const allow = (gap ?? HOLD_CTX.gap) * PREY_TUNE.squash;
    const pt: V3 = [0, 0, 0];
    const test = (c: Critter) => {
      const b = c.c;
      // もう 1 本の鋏が 1 本目として挟んでいる魚は、別の所を挟める（両方の鋏で持つ）。それ以外の捕まっている個体は挟まない
      const shared = !!P && !P.secondary && P.held?.c === b && c.kind === 'fish';
      if ((L.caught.has(b) && !shared) || b.eat?.gone) return;
      if (c.kind === 'shrimp') {
        const r = CRITTER.shrimp.r * this.sizeOf(c) * this.eatScale(c);
        const y = b.y + SHRIMP_GRIP_Y * CREATURE_SIZE.shrimp;
        const d = Math.hypot(b.x - from[0], y - from[1], b.z - from[2]) - r;
        if (d > 0.35 * HOLD_CTX.reach || (best && d >= best.d)) return;
        best = { p: [b.x, y, b.z], d: Math.max(0, d), c, s: 0.5 };
        return;
      }
      // 小魚：体の軸（吻端〜尾びれの先）の上で、鋏の指が開いて挟める太さの所のうち、いちばん近い所
      const Lw = this.lengthOf(c);
      if (Math.hypot(b.x - from[0], b.y - from[1], b.z - from[2]) > Lw * 0.5 + 0.4 * HOLD_CTX.reach) return;
      for (let i = 0; i <= FISH_SAMPLES; i++) {
        const s = i / FISH_SAMPLES, hw = fishHalfWidth(s) * Lw;
        if (2 * hw > allow) continue;
        if (shared && Math.abs(s - P!.s) < SECOND_GAP) continue;
        this.bodyPoint(c, s, pt);
        const d = Math.hypot(pt[0] - from[0], pt[1] - from[1], pt[2] - from[2]) - hw;
        if (d > 0.35 * HOLD_CTX.reach || (best && d >= best.d)) continue;
        best = { p: [pt[0], pt[1], pt[2]], d: Math.max(0, d), c, s };
      }
    };
    for (const f of L.fish) if (L.fishActive(f)) test({ kind: 'fish', c: f });
    for (const s of L.shrimp) if (L.shrimpOn || s.debug) test({ kind: 'shrimp', c: s });
    if (!best) return null;
    const B = best as { p: V3; d: number; c: Critter; s: number };
    this.cand = { c: B.c, s: B.s };
    if (!this.held) this.name = this.nameOf(B.c);
    return { p: B.p, d: B.d };
  }

  gripPoint(): readonly number[] {
    const c = this.held ?? this.cand?.c;
    const s = this.held ? this.s : this.cand?.s ?? 0.5;
    if (c) {
      if (c.kind === 'fish') this.bodyPoint(c, s, this.p);
      else {
        this.p[0] = c.c.x;
        this.p[1] = c.c.y + SHRIMP_GRIP_Y * CREATURE_SIZE.shrimp;
        this.p[2] = c.c.z;
      }
    }
    return this.p;
  }

  aim(_at: readonly number[]) {
    // 狙った時点の生き物と部位（閉じる間に逃げても、届けば挟む）
  }

  onGrab() {
    const cand = this.cand;
    if (!cand) return;
    const c = cand.c;
    this.held = c;
    this.s = cand.s;
    const P = this.partner;
    this.secondary = !!P && !P.secondary && P.held?.c === c.c;
    this.life.caught.add(c.c);
    this.name = this.nameOf(c);
    this.v[0] = this.v[1] = this.v[2] = 0;
    this.extF.fill(0);
    this.extShift.fill(0);
    this.kickT = 0;
    this.nextT = 0.15;
    this.stats.grabs++;
    if (c.kind === 'fish' && this.s > 0.62) this.stats.tailGrabs++;
    if (!this.secondary) LifeGrab.stamina.set(c.c, { v: this.staminaOf(c), at: LifeGrab.clock });
  }

  onRelease(kind: 'release' | 'slip' | 'pop') {
    const c = this.held;
    this.held = null;
    if (!c) return;
    const P = this.partner;
    if (this.secondary) {
      // 2 本目を離した：魚は 1 本目が持ったまま
      this.secondary = false;
      return;
    }
    // 1 本目を離した：もう 1 本が同じ魚を挟んでいれば、そちらが 1 本目になる（魚は逃げない）
    if (P && P.secondary && P.held?.c === c.c) {
      P.secondary = false;
      P.v[0] = this.v[0]; P.v[1] = this.v[1]; P.v[2] = this.v[2];
      return;
    }
    this.life.caught.delete(c.c);
    const st = LifeGrab.stamina.get(c.c);
    if (st) LifeGrab.stamina.set(c.c, { v: this.staminaOf(c), at: LifeGrab.clock });
    if (kind === 'slip') this.stats.escapes++;
    else this.stats.releases++;
    const b = c.c;
    // 食べかけ：逃げない（その場から底へ沈む。食べ終えて消えた個体は何もしない）
    if (b.eat) {
      b.eat.vy = this.v[1] * 0.3;
      return;
    }
    // 離れた：勢いのまま逃げる（エビは後ろへ跳ねる・小魚は怖がって速く泳ぐ）
    if (c.kind === 'shrimp') {
      const s = b as Shrimp;
      // 放した所を住みかにする（遠くへ運んで放したエビが、住みかの範囲の外として元の所へ瞬間移動して消えて見えた）
      s.home[0] = s.x;
      s.home[1] = s.z;
      s.vx = this.v[0] * 0.5 + this.kd[0] * 2.5;
      s.vz = this.v[2] * 0.5 + this.kd[2] * 2.5;
      s.vy = 1.1;
      s.airborne = true;
      s.state = 'dart';
      s.timer = 0.7;
      // レッドビー（主水槽の標準）：同じ勢いで、尾を打つ逃避と固まるへつなぐ
      redBeeStartle(s, s.vx, s.vz);
    } else {
      const f = b as Fish;
      if (f.speed === undefined) Object.assign(f, newSwimBody());
      f.vx = this.v[0] + this.kd[0] * 3;
      f.vy = this.v[1];
      f.vz = this.v[2] + this.kd[2] * 3;
      // 泳ぎは次の更新で速度を作り直す。離した勢いを最初の方向へ反映する。
      f.escYaw = Math.hypot(f.vx, f.vz) > 0.01 ? Math.atan2(f.vx, f.vz) : f.heading;
      f.escT = 0;
      f.act = 'flee';
      f.actT = 1.5;
      f.alarm = 1;
      f.fear = 1;
    }
  }

  /** 2 本目の鋏：つかみ点（1 本目が動かす魚の体の上）と鋏の構えをばねでつなぎ、その力を 1 本目へ渡す */
  private stepSecondary(dt: number, a0: readonly number[], a1: readonly number[]) {
    const c = this.held!, P = this.partner;
    const g = this.gripPoint();
    const ex = a1[0] - g[0], ey = a1[1] - g[1], ez = a1[2] - g[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, this.mass ?? 0.1, HOLD_CTX.arm, out);
    let drag: V3 = [0, 0, 0];
    if (P && P.held?.c === c.c) {
      for (let j = 0; j < 3; j++) P.extF[j] += out[j];
      // 腕の伸びの上限：越えた分は重さの比で、魚を 2 本目の鋏へ寄せる（次の 1 本目の更新）とカニを寄せる
      const gp = { x: g[0], y: g[1], z: g[2] };
      drag = holdLimit(a1, gp, null, this.mass ?? 0.1);
      for (let j = 0; j < 3; j++) P.extShift[j] += [gp.x, gp.y, gp.z][j] - g[j];
    }
    return { force: out, over: raw / HOLD_CTX.arm, tugOver: 0, stretch: Math.min(CLAW_TUNE.holdMax, Math.hypot(ex, ey, ez)), done: !P || P.held?.c !== c.c, drag };
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    LifeGrab.clock += this.secondary ? 0 : dt;
    if (this.secondary) return this.stepSecondary(dt, a0, a1);
    const c = this.held!, C = CRITTER[c.kind], b = c.c;
    // 小魚は種と個体差の大きさ（重さ・暴れる強さ・半径が大きさに合う。基準はメダカの調整値）
    const size = this.sizeOf(c), physicsSize = this.physOf(c);
    this.t += dt;
    // 体力：暴れるほど減り、弱ると暴れる力・泳ぐ力が落ちる
    const st = LifeGrab.stamina.get(b) ?? { v: 1, at: LifeGrab.clock };
    const dead = !!b.eat || this.subdued;
    if (!dead) st.v = Math.max(0, st.v - dt * PREY_TUNE.tire * (this.kickT > 0 ? 2 : 1));
    st.at = LifeGrab.clock;
    LifeGrab.stamina.set(b, st);
    const vigor = dead ? 0 : 0.25 + 0.75 * st.v;
    // 暴れる：エビは間をおいて尾で強く跳ね（後ろ・上へ）、小魚は尾を左右に振り続けて、ときどき強く身をよじる
    // （食べられ始めた個体・口元へ運ばれている間は動かない）
    this.nextT -= dt;
    if (dead) {
      this.nextT = 1;
      this.kickT = 0;
    }
    const g = this.gripPoint();
    if (this.nextT <= 0) {
      this.nextT = (C.every[0] + Math.random() * (C.every[1] - C.every[0])) / Math.max(0.4, vigor);
      this.kickT = C.kickT;
      const a = Math.random() * Math.PI * 2;
      // 向き：鋏から離れる向き + 横へ（体を振る）
      const ax = g[0] - a1[0], az = g[2] - a1[2], al = Math.hypot(ax, az) || 1;
      this.kd[0] = (ax / al) * 0.6 + Math.cos(a) * 0.8;
      this.kd[1] = c.kind === 'shrimp' ? 0.6 : (Math.random() - 0.5) * 0.4;
      this.kd[2] = (az / al) * 0.6 + Math.sin(a) * 0.8;
      const l = Math.hypot(...this.kd) || 1;
      for (let j = 0; j < 3; j++) this.kd[j] /= l;
      this.stats.kicks++;
    }
    let kick = 0;
    if (this.kickT > 0) {
      this.kickT -= dt;
      kick = C.kick * physicsSize ** 2 * vigor * PREY_TUNE.resist;
    }
    const wig = (dead ? 0 : c.kind === 'fish' ? Math.sin(this.t * 55) * 1.6 : Math.sin(this.t * 30) * 0.6) * physicsSize ** 2 * vigor;
    const fw = this.fwd(b);
    // 尾・尾柄を挟まれた魚は頭の向きへ泳いで逃げようとし、頭の側を挟まれた魚は体をよじって後ろへ下がろうとする
    const swim = dead ? 0 : C.swim * physicsSize ** 2 * vigor * PREY_TUNE.resist * (0.75 + 0.25 * Math.sin(this.t * 7)) * (this.s >= 0.5 ? 1 : -0.35);
    const resistance: V3 = [
      this.kd[0] * kick + this.kd[2] * wig + fw[0] * swim + this.extF[0],
      this.kd[1] * kick + fw[1] * swim + this.extF[1],
      this.kd[2] * kick - this.kd[0] * wig + fw[2] * swim + this.extF[2],
    ];
    this.extF.fill(0);
    // つかみ点を体として進める（魚の体の向き・位置は、つかみ点から決め直す）。エビは体の中心を挟む
    const fish = c.kind === 'fish';
    const L = fish ? this.lengthOf(c) : 0;
    const hw = fish ? fishHalfWidth(this.s) * L : 0;
    const lift = c.kind === 'shrimp' ? 0.04 * size : 0;
    const body = fish ? { x: g[0] + this.extShift[0], y: g[1] + this.extShift[1], z: g[2] + this.extShift[2] } : b;
    if (!fish) { b.x += this.extShift[0]; b.y += this.extShift[1]; b.z += this.extShift[2]; }
    this.extShift.fill(0);
    const r = stepPreySpring(dt, a0, a1, body, this.v, [0, lift, 0], resistance, this.world, {
      mass: C.mass * physicsSize ** 3, grip: HOLD_CTX.arm, radius: fish ? Math.max(0.02, hw + 0.01) : C.r * size, lift,
    });
    this.stats.maxDrag = Math.max(this.stats.maxDrag, Math.hypot(...r.drag));
    const slip = false;
    if (fish) {
      const f = b as Fish;
      // 体の向き：挟まれた所から、鋏と反対の側へ体が伸びる（尾を挟まれたら頭が外へ、頭を挟まれたら尾が外へ）。ゆっくり回る
      const ax = body.x - a1[0], az = body.z - a1[2];
      const away = Math.hypot(ax, az) > 1e-4 ? Math.atan2(ax, az) : f.heading;
      const want = (this.s >= 0.5 ? away : away + Math.PI) + (dead ? 0 : Math.sin(this.t * 22) * 0.25 * vigor);
      const dh = Math.atan2(Math.sin(want - f.heading), Math.cos(want - f.heading));
      const turn = Math.min(1, dt * 5 / Math.sqrt(Math.max(1, physicsSize)));
      const h0 = f.heading, p0 = f.pitch;
      const place = (h: number, pt: number) => {
        f.heading = h; f.pitch = pt;
        const fv = this.fwd(f), k = L * (0.5 - this.s);
        f.x = body.x - fv[0] * k; f.y = body.y - fv[1] * k; f.z = body.z - fv[2] * k;
        return this.world.contactSolid(f.x, f.y, f.z) >= 0.4 * fishHalfWidth(0.3) * L;
      };
      if (!place(h0 + dh * turn, p0 + (0 - p0) * Math.min(1, dt * 3))) place(h0, p0);
      f.phase += dt * 30 * Math.max(0.3, vigor);
      f.fear = 1;
      // 挟んだ所が体の上を滑る：体の軸に沿って引く力が、挟む力の摩擦（HOLD_CTX.friction）を越えた分だけ。
      // 尾びれの縁・吻端で止まる（閉じた指が膜・口先を挟んだまま。抜けはしない：把持を保つ原則）。それ以上の引きはカニを引きずる
      const clamped = Math.hypot(...r.drag) > 1e-5;
      const pull = clamped ? resistance[0] * fw[0] + resistance[1] * fw[1] + resistance[2] * fw[2] : -(r.force[0] * fw[0] + r.force[1] * fw[1] + r.force[2] * fw[2]);
      const fr = HOLD_CTX.friction;
      if (!dead && Math.abs(pull) > fr) {
        let ds = ((Math.abs(pull) - fr) / fr) * 0.35 * dt * Math.sign(pull);
        const ns = this.s + ds;
        // 太すぎる所へは滑らない（指がそれ以上開かない）。体の端（尾びれの縁・吻端）で止まる
        const edge = Math.min(FISH_EDGE[1], Math.max(FISH_EDGE[0], ns));
        if (edge !== this.s && 2 * fishHalfWidth(edge) * L <= HOLD_CTX.gap * PREY_TUNE.squash) {
          ds = edge - this.s;
          this.s = edge;
          this.s = ns;
          this.stats.slid += Math.abs(ds);
        }
      }
    } else {
      const s = b as Shrimp;
      s.phase += dt * 24;
      s.heading += kick > 0 ? 0.3 : 0;
    }
    // 暴れて握る力を越えた分：over（鋏の震え）
    return { ...r, tugOver: kick > 0 ? r.over : 0, done: slip, slip };
  }
}
