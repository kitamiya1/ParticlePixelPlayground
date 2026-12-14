// カニの見た目側のアニメーション：ゲーム状態（速度・位相・接地・遊泳）からボーン行列を作る（既存の CharacterRig と同じ役割）。
// - 歩脚：足先の目標位置を決めて、長節と下の節を 2 関節の IK で曲げる（膝が上に来るカニらしい形）。
//   歩行は交互の 4 脚組（左 1・3 と右 2・4 / 左 2・4 と右 1・3）で、足先は体の進む向き（横歩きなら真横）に振る。
// - 待機：呼吸の上下、ときどき鋏を開閉し、脚を 1 本ずつ踏み直す。
// - ジャンプ：脚を下へ伸ばし、鋏を上げて開く。遊泳：後脚を大きく漕ぎ、他の脚も交互に掻く。沈降：脚を広げてゆっくり。
// - 穴掘り：体を掘る向きへ傾け、左右の鋏で交互に砂をすくっては後ろへかき出す（位相は CrabController.digPhase）。
//   前脚も交互に砂を後ろへ蹴り、進んでいるときは歩行と同じ足運びを重ねる。照準の先に何も無いとき（digWhiff）は
//   すくわずに、鋏を掘る向きへ伸ばして宙で振る（空振り）。
// - 壁登り・天井歩き：体は張り付いた面の向き（groundN = CrabController.climbN）と体の前（bodyF）の座標軸で向け
//   （逆さでも向きが飛ばない）、根を球の中心から面の側へ半径だけ下げた所に置く。
//   進んでいる間は面に沿った歩行の足運び（体の座標の速度は面を床に起こして計算済み）、止まっている間は脚を広げて
//   足先を面へ押し付け、ゆっくり踏ん張り直す。鋏は前へ伸ばして面をつかむ。
// - 挟む（AquaGrab）：右の大きな鋏を前の上へ構え（構えた鋏の先 = anchor。物をつなぐばねの目標）、grip.target
//   （挟む物のつかみ点）があれば、鋏の先がそこへ来るよう腕の 3 つの角（付け根の左右・上下、掌の折り）を
//   減衰付き最小二乗の IK で解く。物がばねで遅れても、鋏はいつも物の表面を挟んで見える（重い物は腕が引っ張られる）。
//   閉じ具合（grip.close）で可動指を開閉し、挟んでいる間は物の厚みの分だけ少し開いたまま。

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import { CLING_TUNE, GAIT_TUNE, runBlend, strideLen, type CrabController } from './CrabController';
import type { AquariumWorld } from './AquariumWorld';
import { CrabFeet } from './CrabFeet';
import { displayPose, type Display } from './AquaThreat';
import { clawReach, clawShape, CRAB_BONE, CRAB_BONE_COUNT, LEGACY_SHAPE, legBone, legTip, type CrabShape } from './crabModel';

export type GaitStyleRig = 'cycle' | 'ik' | 'lead' | 'hybrid';

/**
 * ハイブリッド歩行（第 10 段階）：B へ切り替える複雑さ・A へ戻す複雑さ（ヒステリシス）・A へ戻すまでに下回り続ける秒・
 * B へ寄せる / A へ戻す速さ（/ 秒）・A の足先の高さを足場へ合わせる上限
 */
export const HYBRID = { on: 0.55, off: 0.3, hold: 0.7, rise: 4, fall: 1.6, hMax: 0.06 } as const;

interface Weights {
  idle: number;
  walk: number;
  run: number;
  air: number;
  swim: number;
  sink: number;
  dig: number;
  climb: number;
  /** 穴の生き物を引っ張る（鋏で前の穴をつかみ、後ろへ体を反らして踏ん張る） */
  pull: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * 体の傾き（地面・壁の向きへの追従）の回る速さの上限（rad/秒）。壁へ張り付く・壁の上端を越える時に面の向きが急に替わると、
 * 割合だけの追従では 1 フレームに 10〜15° 回り、体がカクついた（K3・K4）
 */
const BODY_TURN_MAX = 6.5;
/** q を target へ割合 k だけ寄せる。ただし回る角度は maxAngle（rad）まで */
function slerpCapped(q: THREE.Quaternion, target: THREE.Quaternion, k: number, maxAngle: number) {
  const ang = q.angleTo(target);
  if (ang < 1e-6) return;
  q.slerp(target, Math.min(k, maxAngle / ang));
}

/** 右の鋏（大きい方）の向きと大きさ・挟む所（掌の座標。不動指と可動指の間） */
const GRIP_SX = -1;
/**
 * 挟む構え（腕の付け根の左右・上下、掌の折り）。この姿勢の鋏の先が anchor：口の前の少し上（体の座標で約 (−0.06, 0.05, 0.36)）。
 * 付け根から 0.27（伸ばしきると 0.35）なので、物が遅れても 8 cm ほどは鋏を伸ばして挟んだままでいられる。
 * 体の球（半径 0.24）の中心から 0.36 離れていて、挟んだ物が甲羅に食い込まない
 */
const HOLD = { yaw: 0.3, pitch: -0.45, fold: 1.4 };
/** 鋏の IK：解き直した解へ乗り換えるのに要る、届かない距離の差（m） */
const IK_SWITCH = 0.01;
/**
 * 腕の向きで構え（anchor）をずらす量（体の座標。右・上・下・下へ向けたときに前へ・横へ向けたときに手前へ）。
 * 付け根から 0.33 以内に収まる大きさ（伸ばしきれない所は IK が届く所まで）
 */
const ARM_AIM = { side: 0.13, up: 0.1, down: 0.12, fwd: 0.03, pull: 0.04 };
/**
 * 食事（AquaEat）：食べ物のつかみ点を寄せる口元（体の座標。左 = +x。押し込むほど口へ近づく z0 − dz·push）と、
 * 第 3 顎脚の開き（rad）・震え（rad）
 */
const MOUTH = { open: 0.95, flutter: 0.22, rest: 0.035 };
/**
 * 腕（鋏脚）の可動範囲（開発用設定ボード「カニの脚・歩行」。挟む・集中モード・ノックの IK が使う角の範囲）：
 * 付け根の左右（yaw。+ = 外へ）・上下（pitch。+ = 下へ）・掌の折り（fold。+ = 内へ折る）の下限 / 上限（rad）
 */
export const ARM_TUNE = { yawMin: -0.9, yawMax: 1.25, pitchMin: -1.45, pitchMax: 1.35, foldMin: 0.05, foldMax: 2.1 };
const ikMin = (j: number) => (j === 0 ? ARM_TUNE.yawMin : j === 1 ? ARM_TUNE.pitchMin : ARM_TUNE.foldMin);
const ikMax = (j: number) => Math.max(ikMin(j) + 0.05, j === 0 ? ARM_TUNE.yawMax : j === 1 ? ARM_TUNE.pitchMax : ARM_TUNE.foldMax);

/**
 * 歩脚の関節の可動域（開発用設定ボード「カニの脚・歩行」。従来・接地のどちらの足運びにも掛ける）：
 * - yawRange：付け根の前後の振り（休みの向き ± rad。となりの脚と交差・反転しない）
 * - hipMin / hipMax：長節の上下の角（rad。+ = 膝を上へ。大きすぎると膝が高く上がりクモのように見える）
 * - kneeMin / kneeMax：膝の曲がり（rad。0 = まっすぐ。伸ばしきらない・折りたたみすぎない）
 * - outMin：足先を付け根から外へ出す最小（脚の届く長さに対する割合。体の下へ入れない）
 * 宙・水中・沈む・転ぶ間は（脚を大きく漕ぐので）制限を緩める
 */
const ESCAPE_ANGLES = [1.5,1.64,1.83,2.08];
/** 脚の回避の候補へ寄せる速さ（1 秒に脚の届く長さの何倍・畳みは 1 秒に何） */
const ESCAPE_RATE = 10;
/** 従来の足運びの支持脚が届く範囲を越えた時の踏み替えの長さ（秒） */
const PIN_RESTEP = 0.15;
const ESCAPE_SPANS = [.77,.46,.86,.86,.45,.45,.73,.73,.73,.73,.46,.46,.46,.46,.15,.15,.15];

export const LEG_TUNE = { yawRange: 0.34, hipMin: -0.45, hipMax: 0.85, kneeMin: 0.3, kneeMax: 2.5, outMin: 0.25 };
/**
 * 脚ごとの足先の目標（休みの位置）のずれ（m。左右対称。0 = 前脚 … 3 = 後脚）：out = 外へ・fwd = 前へ。
 * 従来の足運びの休みの位置と、接地の足運びの理想の位置の両方に足す
 */
export const LEG_OFFSET = { out0: 0, fwd0: 0, out1: 0, fwd1: 0, out2: 0, fwd2: 0, out3: 0, fwd3: 0 };
const offKey = () => Object.values(LEG_OFFSET).join(',');

/**
 * 従来の足運び（'cycle'）の地形への追従（2026-12-04。開発用設定ボード「カニの脚・歩行」）。従来は足先を体の面（地面の向きへ
 * 傾けた 1 枚の平面）の上に置くだけだったので、凹凸・細い岩・流木の上では足先が宙に浮く・岩にめり込む・坂の下側の脚が
 * 持ち上がって見えた。足運び（位相・歩幅・持ち上げ）と移動はそのままで、脚ごとに足先の下の地形の高さを測って合わせる：
 * - up / down：足先を体の面から上げる / 下げる上限（m。体の大きさに比例。届かない所へは伸ばさない）
 * - inMin：休みの位置に足場が無いとき、足先を付け根の方へ寄せて探す最小（付け根から休みの位置までに対する割合）
 * - droop：寄せても足場が無い脚を、宙で少し垂らす量（m。持ち上げない）
 * - body：胴体の高さ・傾きを足先の面へ寄せる割合（0 = 従来のまま）・tiltMax：その傾きの上限（度）・
 *   lower / raise：胴体を下げる / 上げる上限（m）
 */
/** ぶら下がりの体の傾き（実機レビュー 2026-12-14）：k = 支点の下へ振れる割合・max = 上限（rad）・in / out = 寄る・戻る速さ（/秒） */
export const HANG = { k: 0.85, max: 1.2, in: 5, out: 3 };
/**
 * 従来の足運びの支持脚の固定（K1）：on = 支持脚を着地した所に留める。lo / hi = 歩行の位相の 1 フレームの進み（rad）がこの範囲で
 * 固定を弱めて切る（走りの速い足運びでは 1 歩が 3 フレームほどになり、固定した脚の関節が 2 フレームおきに折り返して震えて見える）
 */
export const CYCLE_PIN = { on: true, lo: 0.6, hi: 0.95 };
export const CYCLE_FIT = { on: true, up: 0.09, down: 0.2, inMin: 0.55, droop: 0.05, body: 0.5, tiltMax: 14, lower: 0.04, raise: 0.05 };

/** 挟む鋏の状態（AquaGrab.rigGrip が毎フレーム書く） */
export interface RigGrip {
  on: boolean;
  /** 閉じ具合（0 = 開き、1 = 閉じ） */
  close: number;
  /** 物を挟んでいる */
  hold: boolean;
  /** 鋏の先を伸ばす所（世界）。null = 構えの位置 */
  target: [number, number, number] | null;
  /** 滑りそうな度合い（0..1。鋏が震える） */
  shake: number;
  /**
   * 指の開き（AquaGrab.fitWidth）：物に触れる開き・近づく間の開き（rad）・握る強さ（0..1。強いほど少し食い込む）・
   * analog = 開閉が close に連続で従う（ハサミ集中モード。c0 = 物に触れる閉じ具合）
   */
  width?: number;
  pre?: number;
  grip?: number;
  analog?: boolean;
  c0?: number;
  /** 挟んでいる物の柔らかさ（0..1。指が食い込み、少し揺れる） */
  soft?: number;
  /** 壁のノック（AquaKnock）：手首の返し（掌の傾きに足す rad。− = 鋏の先を上へ）・体の乗り出し（rad。+ = 前へ） */
  tilt?: number;
  lean?: number;
  /** つかんだ所にぶら下がっている（足が着かず、把持が体を支えている。AquaGrab.leash）：体を支点の下へ振る */
  hang?: boolean;
}

/** 鋏の目標（ハサミ集中モード。AquaClawFocus が毎フレーム書く）：w = 寄せる重み（0..1）・p = 鋏の先を置く所（世界）・roll = 手首のひねり（rad） */
export interface ClawFocusTarget {
  w: number;
  p: [number, number, number];
  roll: number;
}

/**
 * 腕と鋏の見た目の調整値（開発用設定ボードで変える。ここの値が標準）：
 * - ikSpeed：鋏を目標へ動かす速さの上限（m / 秒。狙いの補助・集中モードで腕が瞬間移動しない。変更前 2.4）
 * - openMax：開ききった指の角度（rad。遠くからでも開いているのが形で分かるよう大きく。変更前 0.62）
 * - aimSmooth：腕の向き（通常のモードのマウス・右スティック）を追う速さ（1 / 秒。変更前 12）
 * - softSink：柔らかい物に指が食い込む量（触れた開きに対する割合）
 */
export const RIG_TUNE = { ikSpeed: 3.4, openMax: 0.95, aimSmooth: 22, softSink: 0.35, liftHeight: 0.18, liftSpeed: 0.38, lowerSpeed: 0.52 };

/** 指の開き（rad）：挟んでいる = 物の太さ、閉じていく途中 = 近づく開き → 触れる開き、それ以外 = 閉じ具合のまま */
function gripOpen(G: RigGrip, sink = 0): number {
  const width = G.width ?? 0.16;
  const OM = RIG_TUNE.openMax;
  // 挟んでいる：硬い物は太さで止まる（強く握るほど少し食い込む）。柔らかい物は深く食い込む（sink：食い込んでいく途中の値）
  if (G.hold) return Math.max(0.02, width * (1 - 0.12 * (G.grip ?? 1) - sink));
  if (G.analog) return G.target ? lerp(OM, width, clamp(G.close / Math.max(0.05, G.c0 ?? 0.5), 0, 1)) : OM * (1 - G.close);
  if (G.target) return lerp(Math.max(G.pre ?? OM, OM * 0.9), width, G.close);
  return OM * (1 - G.close);
}

export class CrabRig {
  lifting = false;
  liftStrain = 0;
  workBlocked = false;
  private lift = 0;
  readonly bones: THREE.Matrix4[] = Array.from({ length: CRAB_BONE_COUNT }, () => new THREE.Matrix4());
  readonly root = new THREE.Matrix4();
  private readonly w: Weights = { idle: 1, walk: 0, run: 0, air: 0, swim: 0, sink: 0, dig: 0, climb: 0, pull: 0 };
  private t = 0;
  private readonly tilt = new THREE.Quaternion();
  private readonly qTmp = new THREE.Quaternion();
  private readonly qYaw = new THREE.Quaternion();
  private readonly vTmp = new THREE.Vector3();
  private readonly vF = new THREE.Vector3();
  private readonly vL = new THREE.Vector3();
  /** 体の座標軸から作った向き（平滑化）と、前のフレームでそれを使ったか */
  private readonly qFrame = new THREE.Quaternion();
  private wasFrame = false;
  /** ぶら下がりの重み（0..1。なめらかに）・支点（つかみ点。世界）・傾けた回転 */
  private hangW = 0;
  private readonly hangAt = new THREE.Vector3();
  private readonly qHang = new THREE.Quaternion();
  private readonly m1 = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly body = new THREE.Matrix4();
  /** 待機中の脚の踏み直し（脚ごとの残り時間） */
  private readonly tap = new Float32Array(8);
  private tapNext = 1.2;
  private clawT = 0;
  private clawOpen = 0;
  // 通常操作は関節の目標だけを指定。集中操作では IK 後の姿勢だけを見る。
  displayTarget = 0;
  stanceOffset = 0;
  private extension = 0;
  private rise = 0;
  private readonly raised = { L: 0, R: 0 };
  readonly display: Display = { heading: 0, size: 1, power: 0 };

  updateDisplay(c: CrabController, size: number, armL: number, armR: number, enabled = true) {
    const d = this.display;
    d.heading = c.heading;
    d.size = size;
    const claws = this.shape.claws;
    if (!enabled || !claws || !this.articulation?.gait) {
      d.power = 0;
      return;
    }
    const l = c.digLeft ? this.raised.L : 0, r = c.digRight ? this.raised.R : 0;
    // 両方ある時は両方で示す。片鋏の個体でも残った側で弱く示せる。
    const pose = c.digLeft && c.digRight ? Math.sqrt(l * r) : .58 * (l + r);
    const strength = (l * claws.L.pinchZ * Math.sqrt(armL) + r * claws.R.pinchZ * Math.sqrt(armR))
      / (Math.max(.001, l + r) * .281 * size);
    d.power = pose * strength;
  }
  /** 移動方向（体の座標）の平滑値 */
  private dirX = 1;
  private dirZ = 0;
  /** 挟む（右の鋏）：AquaGrab が書く状態・構えの重み（平滑）・IK の解（前のフレームから続けて解く） */
  readonly grip: RigGrip = { on: false, close: 0, hold: false, target: null, shake: 0 };
  /** 引っ張っている生き物が引き戻す強さ（0..1。main が AquaTug.env から書く。体が前へ揺すられる） */
  tugShake = 0;
  /**
   * 食事（AquaEat。main が毎フレーム書く）：食べている鋏（1 = 左、−1 = 右、0 = なし）・口元へ運ぶ重み・押し込み（−1..1）・
   * ひねり（−1..1）・顎脚の開き（0..1）・震え（0..1）
   */
  readonly feed = { side: 0 as 0 | 1 | -1, w: 0, push: 0, twist: 0, mouth: 0, palp: 0 };
  /** 腕の向き（x = 右, y = 上、長さ 0〜1。Input.armAim）と、その平滑値。armAimL = 左の鋏（null = 右と同じ） */
  readonly armAim = { x: 0, y: 0 };
  private readonly aimS = { x: 0, y: 0 };
  armAimL: { x: number; y: number } | null = null;
  private readonly aimSL = { x: 0, y: 0 };
  /** ハサミ集中モードの鋏の目標（右・左） */
  readonly focusR: ClawFocusTarget = { w: 0, p: [0, 0, 0], roll: 0 };
  readonly focusL: ClawFocusTarget = { w: 0, p: [0, 0, 0], roll: 0 };
  /** 鋏を伸ばす目標（体の座標。速さの上限で追う。null = 次に構えたときに今の鋏の先から始める） */
  private tS: [number, number, number] | null = null;
  private tSL: [number, number, number] | null = null;
  /** 手首のひねり（平滑値） */
  private rollR = 0;
  private rollL = 0;
  /** 掌の向き（世界の四元数。挟んだ物を一緒に回す：AquaGrab の ClawView.handQ） */
  readonly handQR: [number, number, number, number] = [0, 0, 0, 1];
  readonly handQL: [number, number, number, number] = [0, 0, 0, 1];
  private readonly qHand = new THREE.Quaternion();
  private readonly mHand = new THREE.Matrix4();
  private gw = 0;
  /** 柔らかい物への指の食い込み（右・左。rad の割合） */
  private sinkR = 0;
  private sinkL = 0;
  private readonly ik = [HOLD.yaw, HOLD.pitch, HOLD.fold];
  /** 構えた鋏の先・いま描いている鋏の先・鋏の付け根（世界）と、鋏を目標へ伸ばしきれなかった距離 */
  readonly anchor: [number, number, number] = [0, 0, 0];
  readonly pinch: [number, number, number] = [0, 0, 0];
  readonly shoulder: [number, number, number] = [0, 0, 0];
  reachErr = 0;
  private readonly bodyW = new THREE.Matrix4();
  private readonly bodyInv = new THREE.Matrix4();
  private readonly t3: [number, number, number] = [0, 0, 0];
  /**
   * 挟む（左の小さな鋏。ゲームパッドの左トリガー）：右と同じ構え・IK を左右反転して使う。AquaGrab の 2 本目の GrabSystem が書く
   */
  readonly gripL: RigGrip = { on: false, close: 0, hold: false, target: null, shake: 0 };
  private gwL = 0;
  private readonly ikL = [HOLD.yaw, HOLD.pitch, HOLD.fold];
  readonly anchorL: [number, number, number] = [0, 0, 0];
  readonly pinchL: [number, number, number] = [0, 0, 0];
  readonly shoulderL: [number, number, number] = [0, 0, 0];
  reachErrL = 0;
  private lBase = [0, 0, 0, 0, 0];
  /** 左の鋏の見た目（AquaGrab の ClawView として渡す） */
  readonly left = ((self: CrabRig) => ({
    anchor: self.anchorL,
    pinch: self.pinchL,
    shoulder: self.shoulderL,
    handQ: self.handQL,
    get reachErr() {
      return self.reachErrL;
    },
  }))(this);

  /** 右の鋏の掌の向き（AquaGrab の ClawView として rig 自身を渡すときの handQ） */
  get handQ(): readonly number[] {
    return this.handQR;
  }

  /**
   * 歩き方（第 4 段階）：'ik' = 接地 IK（CrabFeet が足場を探して足先を固定し、胴体の高さ・傾きを足先から決める）、
   * 'cycle' = 従来（歩行周期と体の向きから足先を決める）。空中・遊泳・沈降・転倒・掘る前脚は、どちらでも従来の動き
   */
  // 'lead' = 接地主導（第 7 段階）：脚は接地 IK と同じ。CrabController が脚の接地から崖・段差の降り方を決める（縁の状態を脚へ渡す）
  // 'hybrid' = ハイブリッド（第 10 段階。既定）：移動・支え・縁 / 面の手がかりは接地主導と同じ（CrabFeet は毎フレーム足場を探し、
  // 支えを CrabController へ返す）。見た目の足運びだけを、単純な地形では従来の足運び A（歩行の位相で足先を振る）、複雑な所
  // （縁・壁 / 天井・面の移り・足場の高さがそろわない・足場が消えた）では接地の足運び B へ、なめらかに混ぜて切り替える（footW）
  gait: GaitStyleRig = 'hybrid';
  feet: CrabFeet | null = null;
  /** 接地 IK（足場を探す・支え）を使う割合（平滑化。見た目の混ぜ具合ではない：CrabController へ支えを渡すかもこれで決める） */
  ikW = 0;
  /**
   * ハイブリッド：見た目の足運びを B（接地）へ寄せる割合（0 = A、1 = B）。複雑さ（hyNeed）が HYBRID.on を越えたら 1 へ、
   * HYBRID.off を下回った状態が HYBRID.hold 秒続いたら 0 へ、上げは速く・下げはゆっくり（境目で行ったり来たりしない）
   */
  footW = 0;
  hyNeed = 0;
  private hyTarget = 0;
  private hyHold = 0;
  /** 見た目の重み（ikW × footW。'lead' / 'ik' では ikW）と、A の足運びの足先の高さを足場へ合わせる量（脚ごと、平滑化） */
  visW = 0;
  private readonly hOff = new Float32Array(8);
  /** 切り替えの数え（自動検証用）：B へ / A へ切り替えた回数・B で過ごした時間 */
  readonly hyStats = { toB: 0, toA: 0, bT: 0, t: 0 };
  private readonly rootInv = new THREE.Matrix4();
  private readonly fv = new THREE.Vector3();

  /** 脚ごとの目標のずれ（LEG_OFFSET）を足した脚（ずれが変わったときだけ作り直す） */
  private legsC: { src: readonly CrabShape['legs'][number][]; key: string; legs: CrabShape['legs'][number][] } | null = null;
  /** 関節の制限の強さ（1 = 地上・壁。宙・水中では 0 へ） */
  private limW = 1;

  /**
   * 従来の足運びの地形への追従（CYCLE_FIT）：使う割合（接地で 1、宙・水中で 0。平滑化）・脚ごとの足場（世界）・
   * 状態（−1 = まだ測っていない、0 = 足場が無い、1 = 足場がある、2 = 足先が固体の中（壁際・狭い所。従来のまま））・
   * 付け根の方へ寄せる割合（目標・平滑値）・足先の高さ（根の座標。平滑値）・胴体の補正（上へ・傾き。平滑値）
   */
  private world: AquariumWorld | null = null;
  fitW = 0;
  private readonly fitHit = new Float32Array(24);
  private readonly fitOk = new Int8Array(8).fill(-1);
  private readonly fitPullT = new Float32Array(8).fill(1);
  private readonly fitPull = new Float32Array(8).fill(1);
  private readonly fitY = new Float32Array(8);
  private fitUp = 0;
  private braceWeight = 0;
  private readonly braceSlip = new Float32Array(8);
  private readonly braceHands = [new THREE.Vector3(), new THREE.Vector3()];
  private braceR = false;
  private braceL = false;
  private readonly fitQ = new THREE.Quaternion();
  private fitTick = 0;
  private readonly fitLast = new THREE.Vector3();
  /** 数え（検証用）：距離関数を引いた回数・時間（ms。このフレーム）・足場が無かった脚・寄せた脚 */
  readonly fitStats = { evals: 0, ms: 0, none: 0, pulled: 0 };

  private articulation?: import('./crabModel').CrabArticulation;
  constructor(private shape: CrabShape = LEGACY_SHAPE) {
    this.articulation = shape.articulate?.(this.bones);
  }

  private shoulderAt(sx: number) {
    return this.shape.shoulders?.[sx === 1 ? 'L' : 'R'] ?? this.shape.shoulder;
  }

  private get legs(): readonly CrabShape['legs'][number][] {
    const src = this.shape.legs, key = offKey();
    if (this.legsC?.src !== src || this.legsC.key !== key) {
      const O = LEG_OFFSET as Record<string, number>;
      this.legsC = { src, key, legs: src.map((L, i) => (O[`out${i}`] || O[`fwd${i}`] ? { ...L, rest: { out: L.rest.out + O[`out${i}`], fwd: L.rest.fwd + O[`fwd${i}`] } } : L)) };
    }
    return this.legsC.legs;
  }

  setShape(shape: CrabShape) {
    this.shape = shape;
    this.raised.L = this.raised.R = this.display.power = 0;
    if (!shape.articulate) this.rise = this.extension = 0;
    const previous = this.articulation?.gait;
    this.bones.length = CRAB_BONE_COUNT;
    this.articulation = shape.articulate?.(this.bones);
    if (previous) this.articulation?.gait?.resume(previous);
    this.feet?.reset();
    this.hOff.fill(0);
    this.evade.fill(0);
    this.evadeGoal.fill(0);
    for (const v of this.escapeGoal) v.setScalar(0);
    for (const v of this.legPull) v.setScalar(0);
    this.escapeCost.fill(Infinity);
    this.fitOk.fill(-1);
    this.braceWeight = 0;
    this.braceR = this.braceL = false;
    this.tS = this.tSL = null;
  }

  /** 右の鋏の先（体の座標）：付け根の左右 yaw・上下 pitch・掌の折り fold・掌の傾き c（CrabRig の行列と同じ順） */
  private clawTip(yaw: number, pitch: number, fold: number, c: number, out: [number, number, number]): [number, number, number] {
    return this.clawTipS(GRIP_SX, this.shape.palm.R, yaw, pitch, fold, c, out);
  }

  /** 左右どちらかの鋏の先（sx = 1 左・−1 右、k = 鋏の大きさ） */
  private clawTipS(sx: 1 | -1, k: number, yaw: number, pitch: number, fold: number, c: number, out: [number, number, number]): [number, number, number] {
    const claw = clawShape(this.shape, sx === 1 ? 'L' : 'R');
    const pz = claw.pinchZ * k;
    // 掌の座標 → 腕の座標：RotX(c) → RotY(−sx·fold) → 腕の長さだけ前へ
    let x = 0, y = -pz * Math.sin(c), z = pz * Math.cos(c);
    const fa = -sx * fold, cf = Math.cos(fa), sf = Math.sin(fa);
    [x, z] = [x * cf + z * sf, -x * sf + z * cf];
    z += claw.armLength * k;
    // 腕の座標 → 体の座標：RotX(pitch) → RotY(sx·yaw) → 付け根へ
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    const ya = sx * yaw, cy = Math.cos(ya), sy = Math.sin(ya);
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    out[0] = x + sx * this.shoulderAt(sx)[0];
    out[1] = y + this.shoulderAt(sx)[1];
    out[2] = z + this.shoulderAt(sx)[2];
    return out;
  }

  /** 現在の支持脚の材質。振り出し中の次の足場は返さない。 */
  footMaterial(k: number) {
    if (!this.feet || this.feet.missing[k]) return null;
    if (this.gait !== 'cycle') {
      const f = this.feet.feet[k];
      return f.valid && !f.swing && f.mat !== 'none' ? f.mat : null;
    }
    if (!this.world || this.pinMode[k] === 2 || this.pinMode[k] === 3) return null;
    if (this.pinMode[k] === 1) {
      const p = this.pinAt[k];
      return this.world.surfaceMaterial(p.x, p.y, p.z);
    }
    if (this.fitOk[k] !== 1) return null;
    const i = k * 3;
    return this.world.surfaceMaterial(this.fitHit[i], this.fitHit[i + 1], this.fitHit[i + 2]);
  }

  attachFeet(world: AquariumWorld) {
    this.feet = new CrabFeet(world);
    this.world = world;
  }

  private readonly thoraxInv = new THREE.Matrix4();

  // 横歩きは左右交互の四脚支持。同じ組の中でも前後の脚をわずかにずらす。
  private stepAngle(ph: number, sx: number, i: number) {
    const alternate = ((i + (sx === 1 ? 0 : 1)) % 2) * Math.PI;
    return ph + alternate + (this.shape.streamGait ? (i - 1.5) * .115 * sx * this.dirX : 0);
  }

  private strideAt(phi: number) {
    if (!this.shape.streamGait) return Math.sin(phi);
    // 支持中は移動距離を逆向きに相殺（stridePhase は距離 / 0.64歩幅）。
    const t = ((phi / (2 * Math.PI) + .25) % 1 + 1) % 1;
    if (t >= .5) return (.75 - t) * 2 * Math.PI * .64;
    return (smoothstep(0, .5, t) - .5) * Math.PI * .64;
  }

  update(dt: number, c: CrabController) {
    this.t += dt;
    const t = this.t;
    // 状態の重み（なめらかに切り替える）
    const target: Weights = { idle: 0, walk: 0, run: 0, air: 0, swim: 0, sink: 0, dig: 0, climb: 0, pull: 0 };
    if (c.state === 'climb') target.climb = 1;
    else if (c.state === 'idle') target.idle = 1;
    else if (c.state === 'walk') target.walk = 1;
    else if (c.state === 'run') target.run = 1;
    else if (c.state === 'swim') target.swim = 1;
    else if (c.state === 'sink') target.sink = 1;
    else if (c.state === 'dig') target.dig = 1;
    else target.air = 1;
    // 生き物を引っ張る：ほかの状態（歩く・待機）に重ねる。強く張っているほど深く踏ん張る
    target.pull = c.pulling ? 0.4 + 0.6 * clamp(c.pullT, 0, 1) : 0;
    const k = 1 - Math.exp(-dt * 9);
    for (const key of Object.keys(target) as (keyof Weights)[]) this.w[key] += (target[key] - this.w[key]) * k;
    const W = this.w;
    // 引っこ抜いた反動で後ろへ転ぶ（c.tumbleT：TUMBLE_T から 0 へ）：すぐ仰向けに近く倒れ、着地してから起き上がる
    const tp = c.tumbleT > 0 ? 1 - c.tumbleT / 0.9 : 1;
    const tumble = c.tumbleT > 0 ? (tp < 0.3 ? smoothstep(0, 0.3, tp) : 1 - smoothstep(0.45, 1, tp)) : 0;
    const move = W.walk + W.run;
    // 穴掘り中に進んでいる分（歩行の足運びを重ねる）
    const digMove = W.dig * clamp(c.speed / 1.0, 0, 1);
    const dph = c.digPhase;
    // 空振りの度合い（掘っている間だけ）
    const wh = clamp(c.digWhiff, 0, 1);
    // 壁登り：面に沿って進んでいる分（歩行の足運び）と、止まって踏ん張っている分
    this.braceWeight += ((c.clinging ? 1 : 0) - this.braceWeight) * (1 - Math.exp(-dt * 18));
    const climbMove = W.climb * clamp(c.speed / 0.9, 0, 1) * (1 - this.braceWeight);
    const cling = W.climb - climbMove;

    // 根：位置 + 向き + 地面の傾き（なめらかに追従）。壁では傾きが大きいので、根は球の中心から「体の上」の逆へ
    // 半径だけ下げた所（面に接する所）に置く（平らな床では従来と同じ、足元 = 中心の真下）
    this.qYaw.setFromAxisAngle(UP, c.heading);
    const R = c.radius;
    if (c.frameMode) {
      // 張り付いている・逆さから起き上がっている途中：体の向きは 体の上 = groundN・前 = bodyF の座標軸から作る
      // （「上 → 法線」の最小の回転 + 方位では、真逆さの近くで回転の軸が決まらず体が急に回る）
      if (!this.wasFrame) this.qFrame.copy(this.tilt).multiply(this.qYaw);
      const n = this.vTmp.set(c.groundN[0], c.groundN[1], c.groundN[2]).normalize();
      const f = this.vF.set(c.bodyF[0], c.bodyF[1], c.bodyF[2]);
      const l = this.vL.crossVectors(n, f).normalize();
      f.crossVectors(l, n);
      this.m1.makeBasis(l, n, f);
      this.qTmp.setFromRotationMatrix(this.m1);
      slerpCapped(this.qFrame, this.qTmp, 1 - Math.exp(-dt * 14), BODY_TURN_MAX * dt);
      this.root.makeRotationFromQuaternion(this.qFrame);
      this.vTmp.set(0, 1, 0).applyQuaternion(this.qFrame);
      this.wasFrame = true;
    } else {
      // 従来：傾き（上 → groundN の最小の回転、平滑化）× 方位。体の座標軸の向きから戻ったときは、いまの向きから続ける
      if (this.wasFrame) this.tilt.copy(this.qFrame).multiply(this.qTmp.copy(this.qYaw).invert());
      this.wasFrame = false;
      this.vTmp.set(c.groundN[0], c.groundN[1], c.groundN[2]).normalize();
      this.qTmp.setFromUnitVectors(UP, this.vTmp);
      // ぶら下がり（実機レビュー 2026-12-14）：水草など細い物につかまって足が浮いている間は、体の中心から支点（つかみ点）への向きが
      // 真上に近づくよう体を傾ける（重さの中心が支点の下へ振れる）。HANG.k = 振れる割合・max = 上限（rad）
      const hg = this.grip.hold && this.grip.hang && this.grip.target ? this.grip.target : this.gripL.hold && this.gripL.hang && this.gripL.target ? this.gripL.target : null;
      if (hg) this.hangAt.set(hg[0], hg[1], hg[2]);
      this.hangW += ((hg ? 1 : 0) - this.hangW) * (1 - Math.exp(-dt * (hg ? HANG.in : HANG.out)));
      if (this.hangW > 0.002) {
        const d = this.vL.set(this.hangAt.x - c.x, this.hangAt.y - (c.y + R), this.hangAt.z - c.z);
        if (d.lengthSq() > 1e-6 && d.y > 0) {
          this.qHang.setFromUnitVectors(d.normalize(), UP);
          const ang = 2 * Math.acos(clamp(this.qHang.w, -1, 1));
          const k = ang > 1e-4 ? Math.min(ang * HANG.k, HANG.max) / ang : 0;
          this.qHang.slerp(this.qTmp.set(0, 0, 0, 1), 1 - k * this.hangW);
          this.qTmp.setFromUnitVectors(UP, this.vTmp).premultiply(this.qHang);
        }
      }
      // 張り付いた直後・離れた直後は傾きが大きく変わるので、壁登りの間は少し速く追う
      slerpCapped(this.tilt, this.qTmp, 1 - Math.exp(-dt * (8 + 4 * W.climb)), BODY_TURN_MAX * dt);
      this.vTmp.set(0, 1, 0).applyQuaternion(this.tilt);
      this.root.makeRotationFromQuaternion(this.qTmp.copy(this.tilt).multiply(this.qYaw));
    }
    this.root.setPosition(c.x - this.vTmp.x * R, c.y + R - this.vTmp.y * R, c.z - this.vTmp.z * R);

    // 体：歩行の上下・左右の揺れ、呼吸、着地の沈み込み、遊泳の前傾
    const gait = this.articulation?.gait;
    if (this.world) gait?.beginPose(dt,c.positionRevision);
    gait?.advance(dt, c);
    const ph = gait?.phase ?? c.stridePhase;
    const stream = this.shape.streamGait;
    const bob = (stream ? .55 * Math.cos(ph) ** 2 : Math.abs(Math.cos(ph))) * (0.008 * W.walk + 0.014 * W.run + 0.008 * digMove + 0.006 * climbMove) + Math.sin(t * 2.1) * 0.004 * (W.idle + 0.5 * cling) + Math.abs(Math.sin(dph)) * 0.012 * W.dig;
    // 壁では体を面へ寄せる（脚を広げて踏ん張る）
    // 食べている：少し身を低くして、頭（口）を食べ物へ下げる。噛み取るたびに小さくうなずく
    const fd = this.feed.w;
    const free = gait && (c.digLeft || c.digRight) && !this.grip.hold && !this.gripL.hold
      && (c.state === 'idle' || c.state === 'walk' || c.state === 'run') && fd < .02;
    const focus = Math.max(this.focusR.w, this.focusL.w);
    const goal = free && focus < .001 ? this.displayTarget : 0;
    this.extension += (goal - this.extension) * (1 - Math.exp(-dt * (goal > this.extension ? 8 : 10)));
    const height = free ? Math.max(this.extension, focus * Math.min(1, this.display.power)) : 0;
    this.rise += (height - this.rise) * (1 - Math.exp(-dt * 10));
    const squat = c.landImpact * 0.06 + 0.03 * W.sink + 0.025 * W.climb + 0.022 * this.braceWeight * (this.shape.radius / LEGACY_SHAPE.radius) + 0.03 * W.pull + 0.012 * fd;
    // 引っ張り：強く張っているほど体を後ろへ反らし、生き物が引き戻すたび（tugShake）に前へ揺すられる
    const pt = clamp(c.pullT, 0, 1), sh = this.tugShake;
    const tug = (Math.sin(t * 31) * 0.018 + Math.sin(t * 19.7) * 0.012) * W.pull * (0.35 + sh) + 0.07 * sh * W.pull;
    // （部位欠損：脚の少ない側へ少し傾き、歩くと揺れが大きい：LIMB_MUL.tilt）
    const roll = c.limbGrowth.tilt * (1 + 0.6 * move) + (stream ? .48 : 1) * Math.sin(ph) * (0.035 * W.walk + 0.05 * W.run) * (1 + Math.abs(c.limbGrowth.tilt) * 6) + Math.sin(c.swimPhase * 0.5) * 0.08 * W.swim + Math.sin(dph) * 0.045 * W.dig + Math.sin(t * 23) * 0.03 * sh * W.pull;
    // 穴掘り：掘る向きへ頭を下げる（上へ掘るときは上げる）。かき出すたびに小さく前へのめる（空振りではのめらず、少し伸び上がる）
    // 壁のノック：振りかぶると少し反り、叩くと前へ乗り出す（AquaKnock が grip.lean に書く）
    const knockLean = (this.grip.lean ?? 0) + (this.gripL.lean ?? 0);
    const effort = this.workBlocked ? Math.sin(t * 13) * 0.07 : this.lifting ? this.liftStrain * (0.05 + 0.025 * Math.sin(t * 18)) : 0;
    const pitch = effort + knockLean - 0.12 * W.swim + clamp(c.vy * 0.03, -0.12, 0.12) * (W.air + W.swim) + W.dig * (0.14 - c.digPitch * 0.4 + Math.abs(Math.sin(dph)) * 0.06 * (1 - wh) - 0.05 * wh) - W.pull * (0.06 + 0.22 * pt) + tug - 0.95 * tumble + fd * (0.06 + 0.025 * this.feed.push);
    const shift = this.articulation
      ? -.036 * this.shape.bodyHeight * Math.sin(ph - .16) * move * this.dirX
      : stream ? -.006 * Math.sin(ph) * move * this.dirX : 0;
    const raisedHeight = this.shape.bodyHeight * (1 + .29 * this.rise);
    this.body.makeTranslation(shift, raisedHeight + bob - squat + 0.03 * W.air + 0.06 * tumble, 0).multiply(this.m1.makeRotationZ(roll)).multiply(this.m2.makeRotationX(pitch - .115 * this.rise + (gait?.pitch ?? 0) + (this.shape.travel?.restPitch ?? 0)));
    this.bones[CRAB_BONE.body].copy(this.body);

    // 接地 IK：足場を探して足先を置く（根の補正の前の向きで探す）→ 胴体の高さ・傾きの補正を根に掛ける
    // （一瞬だけ浮いた間も接地のまま：接地 IK の足場を全部置き直して脚が跳ばない）
    const grounded = c.nearGround && c.state !== 'swim' && c.tumbleT <= 0;
    const ik = this.gait !== 'cycle';
    const ikWant = ik && this.feet ? Math.max(0, 1 - W.air - W.swim - W.sink - tumble) * (grounded ? 1 : 0) : 0;
    this.ikW += (ikWant - this.ikW) * (1 - Math.exp(-dt * 10));
    const hybrid = this.gait === 'hybrid';
    const leadLike = this.gait === 'lead' || hybrid;
    if (this.feet && ik) {
      // ハイブリッド：歩いている間は B の踏み替えの番を A の位相に合わせる（A の組 0 が上がり始める ph = −π/2 を 0 にする）
      const sync = hybrid ? { phase: (((ph + Math.PI / 2) / (2 * Math.PI)) % 1 + 1) % 1, stride: gait?.stride ?? Math.PI * 0.64 * strideLen(c.speed), lift: gait?.lift, swing: gait?.swing } : null;
      this.feet.update(dt, this.root, this.body.elements[13], [c.vx, c.vy, c.vz], grounded, c.climbing ? c.climbN : null, leadLike ? c.ledge : null, leadLike ? c.faceHint : null, sync, this.legs, this.shape.leftLegs);
    }
    if (hybrid && this.feet && ik) this.updateHybrid(dt, c, W.dig);
    else {
      this.footW = ik ? 1 : 0;
      this.hyNeed = 0;
    }
    this.visW = this.ikW * this.footW;
    if (this.feet && ik && this.visW > 1e-3) {
      const o = this.feet.bodyOffset;
      this.qTmp.identity().slerp(o.q, this.visW);
      this.root.multiply(this.m1.makeTranslation(0, o.up * this.visW, 0)).multiply(this.m2.makeRotationFromQuaternion(this.qTmp));
    }

    // 移動方向（体の座標）
    const sp = Math.hypot(c.localVX, c.localVZ);
    if (sp > 0.15) {
      const kd = 1 - Math.exp(-dt * 10);
      this.dirX += (c.localVX / sp - this.dirX) * kd;
      this.dirZ += (c.localVZ / sp - this.dirZ) * kd;
      const l = Math.hypot(this.dirX, this.dirZ) || 1;
      this.dirX /= l;
      this.dirZ /= l;
    }
    // 歩幅・持ち上げは速さでなめらかに（歩き ↔ 走りの状態の重みでは変えない：境目で脚の動きが跳ばない。GAIT_TUNE）
    const G = GAIT_TUNE, rb = runBlend(c.speed);
    const amp = strideLen(c.speed) * move + 0.06 * digMove + 0.07 * climbMove;
    const lift = lerp(G.liftWalk, G.liftRun, rb) * move + 0.045 * digMove + 0.06 * climbMove;
    // 前後へ歩くときは振れを小さく（前後に並んだ脚が交差しない）
    const ampF = amp * lerp(1, G.fwdScale, Math.abs(this.dirZ));

    // 従来の足運び：脚ごとに足先の下の地形を測り、胴体の高さ・傾きを足先の面へ少し寄せる（CYCLE_FIT）
    if (this.gait === 'cycle') this.fitCycle(dt, c, W, tumble, ph, ampF);
    else this.fitW = 0;
    this.rootInv.copy(this.root).invert();
    // 脚の IK は胴体（body：歩行の上下・左右の揺れ・傾き）の座標で解く。以前は流れ歩きの種だけで、従来の骨格は胴体の高さだけを
    // 引いていたので、胴体の傾き・揺れの分だけ描いた足先が目標からずれ、接地中の足先が揺れて滑り・めり込んだ（K1・K2）
    this.thoraxInv.copy(this.body).invert();

    // 待機中の脚の踏み直し
    for (let i = 0; i < 8; i++) this.tap[i] = Math.max(0, this.tap[i] - dt);
    this.tapNext -= dt;
    if (this.tapNext <= 0) {
      this.tapNext = 0.6 + ((t * 7.31) % 1.7);
      this.tap[Math.floor((t * 13.7) % 8)] = 0.35;
    }

    // 歩脚
    this.limW = clamp(1 - W.air - W.swim - W.sink - tumble, 0, 1);
    for (const sx of [1, -1] as const) {
      (sx === 1 && this.shape.leftLegs || this.legs).forEach((L, i) => {
        const phi = this.stepAngle(ph, sx, i), stride = this.strideAt(phi);
        const restX = sx * L.rest.out, restZ = L.rest.fwd;
        // 歩行：足先を進む向きに振り、前へ戻す間だけ持ち上げる
        let fx = restX + this.dirX * ampF * stride;
        let fz = restZ + this.dirZ * ampF * stride;
        const swing = Math.max(0, Math.cos(phi));
        let fy = lift * (stream ? swing * swing * (.84 + .16 * sx * this.dirX) : swing);
        const step = gait?.target(c, this.root, this.rootInv, sx, i, restX, restZ);
        if (step) { fx = step.x; fy = step.y; fz = step.z; }
        // 待機：踏み直し
        const tp = this.tap[(sx === 1 ? 0 : 4) + i];
        if (!this.feet?.feet[(sx === 1 ? 0 : 4) + i].valid) fy += Math.sin((tp / 0.35) * Math.PI) * 0.035 * W.idle * (tp > 0 ? 1 : 0);
        fx = fx * (1 - W.air - W.swim - W.sink) + W.air * sx * L.rest.out * 0.9 + W.sink * sx * L.rest.out * 1.06;
        fz = fz * (1 - W.air - W.swim - W.sink) + W.air * L.rest.fwd * 0.85 + W.sink * L.rest.fwd * 1.05;
        fy = fy * (1 - W.air - W.swim - W.sink) + W.air * -0.07 + W.sink * (0.0 + 0.02 * Math.sin(t * 2.2 + i));
        // 壁登り：脚を広げ（前脚は前へ・後脚は後ろへ）、足先を面へ押し付けて爪を掛ける。止まっている間は
        // ゆっくり踏ん張り直す（前後の脚が交互にわずかに掛け直す）
        if (W.climb > 0.001) {
          fx += W.climb * sx * L.rest.out * 0.12;
          fz += W.climb * L.rest.fwd * 0.18;
          fy -= W.climb * 0.014;
          fy += cling * 0.012 * Math.max(0, Math.sin(t * 1.7 + i * 1.6 + (sx === 1 ? 0 : 2.1)));
        }
        // 引っ張り：脚を広げて後ろへ踏ん張る
        if (W.pull > 0.001) {
          fx += W.pull * sx * 0.035;
          fz -= W.pull * (0.04 + 0.04 * pt);
        }
        // 転んだ：脚を宙でばたつかせる
        if (tumble > 0.001) {
          fy += tumble * (0.05 + 0.03 * Math.sin(t * 17 + i * 1.7 + (sx === 1 ? 0 : 1.3)));
          fx += tumble * sx * 0.03;
        }
        // 穴掘り：前脚で砂を後ろへ蹴る（左右交互）。他の脚は少し広げて踏ん張る
        if (W.dig > 0.001) {
          const kp = dph + (sx === 1 ? 0 : Math.PI);
          if (i === 0) {
            fz += W.dig * (0.02 - 0.07 * Math.sin(kp));
            fy += W.dig * 0.035 * Math.max(0, Math.cos(kp));
          } else fx += W.dig * sx * 0.03;
        }
        // 遊泳：後脚は大きく漕ぎ、他の脚は交互に掻く
        if (W.swim > 0.001) {
          const sph = c.swimPhase + i * 0.9 + (sx === 1 ? 0 : Math.PI);
          const rear = i === 3;
          const sxs = sx * (rear ? 0.34 : L.rest.out * 0.92);
          const szs = rear ? -0.22 + Math.cos(sph) * 0.14 : L.rest.fwd + Math.cos(sph) * 0.07;
          const sys = rear ? 0.1 + Math.sin(sph) * 0.09 : 0.03 + Math.sin(sph) * 0.05;
          fx += W.swim * sxs;
          fz += W.swim * szs;
          fy += W.swim * sys;
        }
        // ハイブリッドで A の足運びを使っている間：足先の高さだけ、接地している足場の高さへ合わせる（浮き・めり込みを抑える。
        // 前後・左右の振りは A のまま）
        const k8 = (sx === 1 ? 0 : 4) + i;
        // 従来の足運び：足先の高さを足先の下の地形へ合わせ、足場の無い脚は付け根の方へ寄せる・宙で少し垂らす（fitCycle）。
        // 前後・左右の振り（位相・歩幅）と持ち上げは従来のまま。掘っている間の前脚は従来の動きのまま
        const kF = this.fitW * (i === 0 ? 1 - W.dig : 1);
        if (kF > 1e-3) {
          const p = 1 + (this.fitPull[k8] - 1) * kF, hx = sx * L.hip[0], hz = L.hip[2];
          fx = hx + (fx - hx) * p;
          fz = hz + (fz - hz) * p;
          fy += this.fitY[k8] * kF;
        }
        if (this.gait === 'hybrid' && this.feet) {
          const ly = this.feet.localY[k8];
          if (Number.isFinite(ly)) this.hOff[k8] += (clamp(ly, -HYBRID.hMax, HYBRID.hMax) - this.hOff[k8]) * (1 - Math.exp(-dt * 12));
          fy += this.hOff[k8] * this.ikW * (1 - this.footW) * (1 - W.dig);
        }
        // 従来の足運びの支持脚を地面に留める（K1）：位相で振る足先は体に対して正弦で動くので、支持の間も地面の上を滑っていた。
        // 着地した所を世界に固定し、離地から次の着地までに位相どおりの足先へ戻す（振り出し・歩幅・持ち上げ・周期は従来のまま）。
        // 壁・段を登る間も同じ（登っている間の支持脚が面の上を滑らない・壁で止まっている脚が動かない：K3・K4）
        if (!step && CYCLE_PIN.on) {
          const rate = (c.speed * dt) / (0.64 * strideLen(c.speed));
          const pw = (1 - smoothstep(CYCLE_PIN.lo, CYCLE_PIN.hi, rate)) * this.limW * (W.walk + W.run + W.climb) * (1 - W.dig) * (1 - W.pull) * (grounded || c.climbing ? 1 : 0);
          [fx, fy, fz] = this.pinCycle(k8, phi, pw, strideLen(c.speed), ampF, fx, fy, fz, dt);
        }
        // 接地 IK：足先を世界に固定した足場（根の座標へ直す）へ。掘っている間の前脚は従来の動きのまま
        const kI = this.visW * (i === 0 ? 1 - W.dig : 1);
        if (kI > 1e-3 && this.feet) {
          const P = this.feet.feet[(sx === 1 ? 0 : 4) + i].pos;
          this.fv.set(P[0], P[1], P[2]).applyMatrix4(this.rootInv);
          fx += (this.fv.x - fx) * kI;
          fy += (this.fv.y - fy) * kI;
          fz += (this.fv.z - fz) * kI;
        }
        const planted = this.gait === 'cycle' && this.fitOk[k8] === 1 ? this.braceWeight * this.fitW : 0;
        if (planted > 0.001) {
          this.fv.fromArray(this.fitHit, k8 * 3).applyMatrix4(this.rootInv);
          fx = lerp(fx, this.fv.x, planted);
          fy = lerp(fy, this.fv.y, planted);
          fz = lerp(fz, this.fv.z, planted);
        }
        if (this.world && !this.feet?.missing[k8]) this.placeLeg(dt, sx, i, k8, fx, fy, fz, planted);
        else this.solveLeg(sx, i, fx, fy, fz, planted);
      });
    }

    // 鋏脚
    this.clawT -= dt;
    if (this.clawT <= 0) this.clawT = 2.2 + ((t * 3.7) % 2.4);
    const pulse = this.clawT < 0.5 ? Math.sin((this.clawT / 0.5) * Math.PI) : 0;
    // 壁登り：鋏を少し開いて前へ伸ばし、面をつかむ（進んでいる間は歩みに合わせて開閉）
    const openTarget = W.idle * pulse * 0.55 + W.air * 0.45 + W.sink * 0.3 + (move * Math.max(0, Math.sin(ph * 0.5)) * 0.1) + W.climb * (0.18 + 0.2 * climbMove * Math.max(0, Math.sin(ph * 0.5)));
    this.clawOpen += (openTarget - this.clawOpen) * (1 - Math.exp(-dt * 14));
    const breathe = Math.sin(t * 2.1) * 0.03 * W.idle;
    const yawA0 = this.shape.armYaw + 0.55 + 0.3 * W.air + 0.2 * W.sink - 0.1 * W.swim - 0.25 * W.dig + 0.12 * W.climb;
    const pitchA0 = (this.shape.armPitch ?? (stream ? .105 : .28)) + breathe - 0.65 * W.air - 0.2 * W.sink - 0.1 * W.run + Math.sin(ph) * 0.05 * (move + climbMove) - 0.18 * W.climb;
    const fold0 = this.shape.clawFold + 1.75 - 0.6 * W.air - 0.35 * W.sink + 0.15 * W.swim - 0.3 * W.climb;
    // 挟む：右の鋏の構え（anchor）と、鋏の先を grip.target へ伸ばす IK（体の座標で解く）
    const handTilt = -0.12 - 0.3 * W.air;
    const targetLift = this.lifting ? RIG_TUNE.liftHeight : 0;
    this.lift += clamp(targetLift - this.lift, -dt * RIG_TUNE.lowerSpeed, dt * RIG_TUNE.liftSpeed);
    const freePoseR = c.digRight && c.state === 'dig';
    const freePoseL = c.digLeft && c.state === 'dig';
    this.bodyW.multiplyMatrices(this.root, this.body);
    this.bodyInv.copy(this.bodyW).invert();
    const anchorL = this.clawTip(HOLD.yaw + this.shape.armYaw, HOLD.pitch, HOLD.fold + this.shape.clawFold, handTilt, [0, 0, 0]);
    // 腕の向き（armAim）：構えた鋏の先を体の右・上・下へずらす（体を回さなくても横・上・下の物へ鋏を向けられる）。
    // 左の鋏は armAimL（無ければ右と同じ向き：右スティックで両腕が同じ向きを指す）
    const ka = 1 - Math.exp(-dt * RIG_TUNE.aimSmooth);
    // 柔らかい物：触れてから指が食い込んでいく（硬い物は太さで止まる。抵抗の違いを動きに出す）・脈打つように少し揺れる
    const ks = 1 - Math.exp(-dt * 7);
    const sinkR = this.grip.hold ? (this.grip.soft ?? 0) * RIG_TUNE.softSink * (this.grip.grip ?? 1) : 0;
    const sinkL = this.gripL.hold ? (this.gripL.soft ?? 0) * RIG_TUNE.softSink * (this.gripL.grip ?? 1) : 0;
    this.sinkR += (sinkR - this.sinkR) * ks + (this.grip.hold ? Math.sin(this.t * 9.5) * 0.004 * (this.grip.soft ?? 0) : 0);
    this.sinkL += (sinkL - this.sinkL) * ks + (this.gripL.hold ? Math.sin(this.t * 8.7) * 0.004 * (this.gripL.soft ?? 0) : 0);
    this.aimS.x += (this.armAim.x - this.aimS.x) * ka;
    this.aimS.y += (this.armAim.y - this.aimS.y) * ka;
    const aL = this.armAimL ?? this.armAim;
    this.aimSL.x += (aL.x - this.aimSL.x) * ka;
    this.aimSL.y += (aL.y - this.aimSL.y) * ka;
    anchorL[0] -= this.aimS.x * ARM_AIM.side;
    anchorL[1] += this.aimS.y * (this.aimS.y > 0 ? ARM_AIM.up : ARM_AIM.down);
    anchorL[2] += ARM_AIM.fwd * Math.max(0, -this.aimS.y) - ARM_AIM.pull * Math.abs(this.aimS.x);
    // ハサミ集中モード：構えを目標（世界）へ寄せる。手首のひねり
    this.toFocus(this.focusR, anchorL);
    this.rollR += (this.focusR.roll * this.focusR.w - this.rollR) * ka;
    // 食事：食べている鋏の構え（= 食べ物のつかみ点を寄せる所）を口元へ。手首を少しひねって食べ物をちぎる
    const F = this.feed;
    if (this.grip.hold) this.liftAnchor(anchorL, GRIP_SX);
    this.feedTo(GRIP_SX, anchorL);
    const tiltR = handTilt + (F.side === GRIP_SX ? F.twist * 0.32 * F.w : 0) + (this.grip.tilt ?? 0);
    this.toWorld(anchorL, this.anchor);
    const shR = this.shoulderAt(-1);
    this.toWorld([-shR[0], shR[1], shR[2]], this.shoulder);
    this.braceR = c.clinging && c.digRight && !this.grip.on && this.focusR.w < 0.001 && this.braceClaw(anchorL, 0, this.braceR);
    this.gw += (((this.grip.on && !freePoseR) || this.braceR ? 1 : 0) - this.gw) * (1 - Math.exp(-dt * 16));
    if (this.gw > 0.001) {
      if (this.gw < 0.05) {
        this.ik.splice(0, 3, HOLD.yaw, HOLD.pitch, HOLD.fold);
        this.tS = null;
      }
      const T = this.grip.target;
      const tl: [number, number, number] = T ? (this.vTmp.set(T[0], T[1], T[2]).applyMatrix4(this.bodyInv), [this.vTmp.x, this.vTmp.y, this.vTmp.z]) : anchorL;
      this.tS = this.limitT(this.tS, tl, dt * (this.braceR ? CLING_TUNE.claws : 1), GRIP_SX, this.shape.palm.R, this.ik, tiltR, this.grip.hold);
      this.reachErr = this.solveGrip(this.tS, tiltR);
    } else {
      this.reachErr = 0;
      this.tS = null;
    }
    // 左の鋏：右の構えを左右反転し、腕の向き（armAimL）だけずらす
    const anchorLL = this.clawTipS(1, this.shape.palm.L, HOLD.yaw + this.shape.armYaw, HOLD.pitch, HOLD.fold + this.shape.clawFold, handTilt, [0, 0, 0]);
    anchorLL[0] -= this.aimSL.x * ARM_AIM.side;
    anchorLL[1] += this.aimSL.y * (this.aimSL.y > 0 ? ARM_AIM.up : ARM_AIM.down);
    anchorLL[2] += ARM_AIM.fwd * Math.max(0, -this.aimSL.y) - ARM_AIM.pull * Math.abs(this.aimSL.x);
    this.toFocus(this.focusL, anchorLL);
    this.rollL += (this.focusL.roll * this.focusL.w - this.rollL) * ka;
    if (this.gripL.hold) this.liftAnchor(anchorLL, 1);
    this.feedTo(1, anchorLL);
    const tiltL = handTilt + (F.side === 1 ? F.twist * 0.32 * F.w : 0) + (this.gripL.tilt ?? 0);
    this.toWorld(anchorLL, this.anchorL);
    this.toWorld(this.shoulderAt(1), this.shoulderL);
    this.braceL = c.clinging && c.digLeft && !this.gripL.on && this.focusL.w < 0.001 && this.braceClaw(anchorLL, 1, this.braceL);
    this.gwL += (((this.gripL.on && !freePoseL) || this.braceL ? 1 : 0) - this.gwL) * (1 - Math.exp(-dt * 16));
    if (this.gwL > 0.001) {
      if (this.gwL < 0.05) {
        this.ikL.splice(0, 3, HOLD.yaw, HOLD.pitch, HOLD.fold);
        this.tSL = null;
      }
      const T = this.gripL.target;
      const tl: [number, number, number] = T ? (this.vTmp.set(T[0], T[1], T[2]).applyMatrix4(this.bodyInv), [this.vTmp.x, this.vTmp.y, this.vTmp.z]) : anchorLL;
      this.tSL = this.limitT(this.tSL, tl, dt * (this.braceL ? CLING_TUNE.claws : 1), 1, this.shape.palm.L, this.ikL, tiltL, this.gripL.hold);
      this.reachErrL = this.solveGripS(1, this.shape.palm.L, this.ikL, this.tSL, tiltL);
    } else {
      this.reachErrL = 0;
      this.tSL = null;
    }
    for (const sx of [1, -1] as const) {
      // 穴掘り：左右交互に、鋏を前の下へ伸ばして開き（すくう）→ 閉じて手前へ引き上げる（かき出す）
      // 空振り（照準の先に何も無い）：すくわずに、鋏を掘る向きへ伸ばしたまま左右に大きく振り、宙をつまむように開閉する
      const sp = dph + (sx === 1 ? 0 : Math.PI);
      const scoop = Math.sin(sp);
      const free = sx === GRIP_SX ? c.digRight : c.digLeft;
      const digging = free ? W.dig : 0;
      const dg = digging * (1 - wh), wf = digging * wh;
      // 引っ張り：両方の鋏を前の下（穴）へ伸ばして閉じ、抜けてくるほど持ち上げる
      let yawA = yawA0 + dg * 0.1 * scoop + wf * (0.05 + 0.32 * scoop) - W.pull * 0.32;
      // 左右対称の鋏は静止時の高さをそろえ、歩行中だけ交互に振る。
      const carry = stream ? sx * ((gait ? 0 : .052) * W.idle + .042 * Math.cos(ph - .35) * move) : 0;
      let pitchA = pitchA0 + carry + dg * (0.2 - c.digPitch * 0.5 + 0.38 * scoop) + wf * (0.08 - c.digPitch * 0.65 + 0.16 * Math.cos(sp)) + W.pull * (0.55 - 0.45 * pt + tug * 1.6);
      let fold = fold0 - dg * (0.55 + 0.4 * scoop) - wf * (0.85 + 0.2 * scoop) - W.pull * 0.8;
      // 初期の左右対称個体では呼吸時の開度もそろえる。
      let open = this.clawOpen * (stream ? (gait ? .58 : sx === 1 ? .66 : .37) : sx === 1 || this.shape.palm.R === this.shape.palm.L ? 1 : 0.85) * (1 - W.dig) * (1 - W.pull) + this.shape.idleOpen + dg * 0.5 * Math.max(0, Math.sin(sp + 0.9)) + wf * 0.55 * Math.max(0, Math.sin(sp * 2));
      if (gait) {
        const side = sx === 1 ? 'L' : 'R';
        const claw = clawShape(this.shape, side);
        // 大きな掌・短い腕では指同士が交差しないよう手首を外へ逃がす。
        const clearance = clamp((claw.pinchZ - claw.armLength - .035 * this.shape.radius / .267) / this.shape.radius, 0, .6);
        const step = sx * Math.sin(ph) * move;
        yawA += clearance * .65 + this.stanceOffset + .045 * step - .065 * W.run + .12 * fd;
        fold += .055 * W.walk + .13 * W.run - .25 * clearance - .16 * fd;
        pitchA += .06 * W.run + .055 * fd;
        const spread = smoothstep(0, .92, this.extension);
        yawA = lerp(yawA, 1.19 + .45 * this.stanceOffset, spread);
        pitchA = lerp(pitchA, -.72 + .025 * Math.sin(t * 3), this.extension);
        fold = lerp(fold, .44, spread);
        open = lerp(open, this.shape.maxOpen![side], smoothstep(.14, 1, this.extension));
      }
      // 右の鋏：挟む構え・IK の解へ寄せる（poseGripClaw。物を動かした後にも呼び直す）
      if (sx === GRIP_SX) {
        this.rBase = [yawA, pitchA, fold, open, tiltR];
        this.poseGripClaw();
        continue;
      }
      // 左の鋏：挟む構え・IK の解へ寄せる（構えていなければ、ふだんの動きのまま poseClaw と同じ）
      this.lBase = [yawA, pitchA, fold, open, tiltL];
      this.poseGripClawL();
    }
    this.poseMouth();
    this.articulation?.mouth();
  }

  /** 空いた鋏の下の実面へ、手動の把持目標とは独立して構えを寄せる。 */
  private braceClaw(anchor: [number, number, number], side: number, planted: boolean): boolean {
    if (!this.world || CLING_TUNE.claws <= 0) return false;
    const hit = this.braceHands[side], scale = this.shape.radius / LEGACY_SHAPE.radius;
    const p = this.fv.fromArray(anchor).applyMatrix4(this.bodyW);
    if (!planted || hit.distanceTo(p) > 0.29 * scale || Math.abs(this.world.contactSolid(hit.x, hit.y, hit.z)) > 0.02 * scale) {
      p.applyMatrix4(this.rootInv);
      const y = this.groundAt(p.x, p.z, 0.15 * scale, 0.16 * scale);
      if (y === null || !Number.isFinite(y)) return false;
      hit.set(p.x, y + 0.008 * scale, p.z).applyMatrix4(this.root);
    }
    p.copy(hit).applyMatrix4(this.bodyInv);
    const sx = side === 0 ? -1 : 1, sh = this.shoulderAt(sx);
    const reach = clawReach(this.shape, side === 0 ? 'R' : 'L');
    if (Math.hypot(p.x - sx * sh[0], p.y - sh[1], p.z - sh[2]) > reach) return false;
    const weight = Math.min(1, CLING_TUNE.claws);
    anchor[0] = lerp(anchor[0], p.x, weight);
    anchor[1] = lerp(anchor[1], p.y, weight);
    anchor[2] = lerp(anchor[2], p.z, weight);
    return true;
  }

  private liftAnchor(a: [number, number, number], side: 1 | -1) {
    if (this.lift <= 0) return;
    const scale = this.shape.radius / LEGACY_SHAPE.radius;
    const s = this.shoulderAt(side);
    const x = a[0] - side*s[0], y = a[1] + this.lift*scale - s[1], z = a[2] - s[2];
    const k = Math.min(1, clawReach(this.shape, side === 1 ? 'L' : 'R') / Math.max(0.001, Math.hypot(x,y,z)));
    a[0] = side*s[0] + k*x;
    a[1] = s[1] + k*y;
    a[2] = s[2] + k*z;
  }

  private toFocus(f: ClawFocusTarget, a: [number, number, number]) {
    if (f.w <= 0.001) return;
    this.vTmp.set(f.p[0], f.p[1], f.p[2]).applyMatrix4(this.bodyInv);
    const w = smoothstep(0, 1, f.w);
    a[0] = lerp(a[0], this.vTmp.x, w);
    a[1] = lerp(a[1], this.vTmp.y, w);
    a[2] = lerp(a[2], this.vTmp.z, w);
  }

  /**
   * 鋏を伸ばす目標（体の座標）を速さの上限 IK_SPEED で追う（腕が瞬間移動しない）。挟んでいる間は物の動きにそのまま合わせる
   * （物はばねでなめらかに動くので）。prev = null（構え始め）は、いまの鋏の先から始める
   */
  private limitT(prev: [number, number, number] | null, t: readonly number[], dt: number, sx: 1 | -1, k: number, ik: number[], c: number, hold: boolean): [number, number, number] {
    if (hold) return [t[0], t[1], t[2]];
    const p = prev ?? this.clawTipS(sx, k, ik[0], ik[1], ik[2], c, [0, 0, 0]);
    const dx = t[0] - p[0], dy = t[1] - p[1], dz = t[2] - p[2], l = Math.hypot(dx, dy, dz), m = RIG_TUNE.ikSpeed * Math.max(dt, 1e-3)
      * (this.shape.travel ? clamp(clawReach(this.shape,sx===1?'L':'R')/clawReach(LEGACY_SHAPE,'R'),.65,4) : 1);
    if (l <= m) return [t[0], t[1], t[2]];
    return [p[0] + (dx * m) / l, p[1] + (dy * m) / l, p[2] + (dz * m) / l];
  }

  /**
   * 食事：鋏の構え（体の座標）を、食べている鋏なら口元へ寄せる（重み feed.w。押し込みで口へ近づき、ひねりで少し横へ）。
   * 食べ物のつかみ点はばねでこの構えへ引かれる（AquaGrab。物・生き物の体ごと口元へ来る）
   */
  private feedTo(sx: 1 | -1, a: [number, number, number]) {
    const F = this.feed;
    if (F.side !== sx || F.w <= 0) return;
    const w = smoothstep(0, 1, F.w);
    const mx = sx * this.shape.mouth.x + sx * 0.008 * F.twist, my = this.shape.mouth.y + 0.006 * F.push, mz = this.shape.mouth.z0 - this.shape.mouth.dz * F.push;
    a[0] = lerp(a[0], mx, w);
    a[1] = lerp(a[1], my, w);
    a[2] = lerp(a[2], mz, w);
  }

  /** 口元（押し込んでいないとき）の世界の位置（手伝う鋏・かけら・泡の出る所） */
  mouthPoint(out: [number, number, number] = [0, 0, 0], ahead = 0): [number, number, number] {
    this.toWorld([0, this.shape.mouth.y, this.shape.mouth.z0 - this.shape.mouth.dz + ahead], out);
    return out;
  }

  /**
   * 第 3 顎脚：外側の縁を軸に前へ開く（feed.mouth）・小刻みに震える（feed.palp）。食べていないときも呼吸の水流のように
   * ごく小さく震える
   */
  private poseMouth() {
    const F = this.feed, t = this.t;
    for (const [sx, bone] of [[1, CRAB_BONE.mxpL], [-1, CRAB_BONE.mxpR]] as const) {
      const ph = sx === 1 ? 0 : 1.3;
      const open = this.shape.mouthRestAngle + MOUTH.rest * (1 + Math.sin(t * 3.1 + ph)) * 0.5 + MOUTH.open * F.mouth;
      const flutter = Math.sin(t * 38 + ph) * MOUTH.flutter * F.palp + Math.sin(t * 9 + ph) * 0.04;
      this.bones[bone].copy(this.body).multiply(this.m1.makeTranslation(sx * this.shape.mouthHinge[0], this.shape.mouthHinge[1], this.shape.mouthHinge[2])).multiply(this.m2.makeRotationY(sx * open)).multiply(this.m1.makeRotationX(flutter));
    }
  }

  /**
   * ハイブリッド：見た目の足運びの混ぜ具合（footW）を決める。B を使う場面（1）：崖・段差の縁の近く（縁を見つけて近づいている・
   * 縁で待っている・脚で支えて下ろしている）、壁・天井に張り付いている・逆さから起き上がっている、面の移り・次の面を探している・
   * 縁を回り込んでいる。それ以外は足場の複雑さ（CrabFeet.rough）。掘っている間は前脚が掘る動きなので、足場の複雑さだけ
   */
  private updateHybrid(dt: number, c: CrabController, dig: number) {
    const L = c.ledge;
    const scene = c.climbing || c.frameMode || !!c.xfer || !!c.faceHint || c.mantling || (!!L && (L.lowering || L.committed || L.holdT > 0 || L.over > -0.35));
    const need = dig > 0.5 ? this.feet!.rough : scene ? 1 : this.feet!.rough;
    this.hyNeed = need;
    if (need >= HYBRID.on) {
      if (this.hyTarget === 0) this.hyStats.toB++;
      this.hyTarget = 1;
      this.hyHold = HYBRID.hold;
    } else if (need <= HYBRID.off) {
      this.hyHold -= dt;
      if (this.hyHold <= 0 && this.hyTarget === 1) {
        this.hyTarget = 0;
        this.hyStats.toA++;
      }
    } else this.hyHold = HYBRID.hold;
    const k = 1 - Math.exp(-dt * (this.hyTarget > this.footW ? HYBRID.rise : HYBRID.fall));
    this.footW += (this.hyTarget - this.footW) * k;
    this.hyStats.t += dt;
    if (this.footW > 0.5) this.hyStats.bT += dt;
  }

  /**
   * 従来の足運びの地形への追従（CYCLE_FIT）。足先の休みの位置 + 歩幅の振り（体の面の上）ごとに、体の上の向きの少し上から
   * 下へ距離関数を進めて地形の高さを測る（1 フレームに 4 本ずつ交互。初めと瞬間移動の後は 8 本）。
   * - 足場が上げ / 下げの範囲（up / down）にある：その高さ。無い：付け根の方へ寄せた所（inMin まで 2 段）で探し直す。
   *   それでも無い：寄せたまま宙で少し垂らす（droop。持ち上げない）。足先が固体の中（壁際・狭い穴）なら従来のまま
   * - 胴体：測れた足場（3 本以上）へ平面を当てはめ、その高さ・傾きへ body の割合だけ寄せる（上限 lower / raise・tiltMax。平滑化）
   * 足場（世界）は胴体を補正した後の根の座標へ直して fitY に平滑化して持つ（脚の IK の目標の高さに足す）
   */
  private fitCycle(dt: number, c: CrabController, W: Weights, tumble: number, ph: number, ampF: number) {
    const F = CYCLE_FIT, wd = this.world;
    const want = F.on && wd && (c.nearGround || c.climbing) && c.state !== 'swim' && c.tumbleT <= 0 ? clamp(1 - W.air - W.swim - W.sink - tumble, 0, 1) : 0;
    this.fitW += (want - this.fitW) * (1 - Math.exp(-dt * 10));
    const st = this.fitStats;
    st.evals = 0;
    st.ms = 0;
    if (!wd || this.fitW < 1e-3) {
      this.fitOk.fill(-1);
      this.fitUp = 0;
      this.fitQ.identity();
      return;
    }
    const t0 = performance.now();
    const e = this.root.elements;
    // 瞬間移動・大きく飛んだ：全部の脚を測り直し、平滑化せずに置く
    const jumped = this.fitLast.distanceTo(this.vTmp.set(e[12], e[13], e[14])) > 0.5;
    this.fitLast.copy(this.vTmp);
    if (jumped) this.fitOk.fill(-1);
    const s = this.shape.radius / LEGACY_SHAPE.radius;
    const upM = F.up * s, dnM = F.down * s, inMin = clamp(F.inMin, 0.2, 1);
    const scales = [1, (1 + inMin) / 2, inMin];
    const fatigue = c.clinging ? 1 - c.clingLeft / Math.max(0.001, CLING_TUNE.duration) : 0;
    if (!c.clinging || jumped) this.braceSlip.fill(0);
    if (c.clinging) this.rootInv.copy(this.root).invert();
    this.fitTick++;
    let none = 0, pulled = 0;
    for (let k = 0; k < 8; k++) {
      const sx = k < 4 ? 1 : -1, i = k % 4, L = (sx === 1 && this.shape.leftLegs || this.legs)[i];
      if (this.fitOk[k] >= 0 && (k + this.fitTick) % 2) {
        if (this.fitOk[k] === 0) none++;
        if (this.fitPullT[k] < 1) pulled++;
        continue;
      }
      const first = this.fitOk[k] < 0;
      // 足先の休みの位置 + 歩幅の振り（体の面の上。CrabRig.update の歩脚と同じ式）
      const stride = this.strideAt(this.stepAngle(ph, sx, i));
      let bx = sx * L.rest.out + this.dirX * ampF * stride, bz = L.rest.fwd + this.dirZ * ampF * stride;
      if (c.clinging) {
        bx = sx * L.rest.out * 1.06;
        bz = L.rest.fwd * 1.05;
        // 左右交互に荷重に負ける。最後の一本は落下まで保つ。
        const rank = 2 * i + ((i + (sx === 1 ? 0 : 1)) % 2);
        const slip = rank < 7 ? smoothstep(0.48 + rank * 0.065, 0.63 + rank * 0.06, fatigue) * 0.075 * s * CLING_TUNE.legs : 0;
        const advance = slip - this.braceSlip[k];
        this.braceSlip[k] = slip;
        if (this.fitOk[k] === 1) {
          const p = this.vTmp.fromArray(this.fitHit, k * 3);
          const contact = wd.contactSolid(p.x, p.y, p.z);
          st.evals++;
          p.applyMatrix4(this.rootInv);
          if (Math.abs(contact) < 0.018 * s && Math.hypot(p.x - bx, p.z - bz) < 0.095 * s) {
            if (advance <= 0.00001) continue;
            // 重力の接線成分に沿って滑り、動いた脚だけ実際の面へ掛け直す。
            const g = Math.hypot(e[1], e[9]);
            bx = p.x - advance * (g > 0.12 ? e[1] / g : sx);
            bz = p.z - advance * (g > 0.12 ? e[9] / g : 0);
          }
        }
      }
      const hx = sx * L.hip[0], hz = L.hip[2];
      let ok = 2, pull = 1, gap = false;
      for (const sc of scales) {
        const px = hx + (bx - hx) * sc, pz = hz + (bz - hz) * sc;
        const h = this.groundAt(px, pz, upM, dnM);
        // 範囲に面が無い（gap）・始めが固体の中（寄せた所も全部固体なら従来のまま：ok = 2）
        if (h === null) gap = true;
        if (h === null || Number.isNaN(h)) continue;
        this.vTmp.set(px, h, pz).applyMatrix4(this.root);
        this.fitHit[k * 3] = this.vTmp.x;
        this.fitHit[k * 3 + 1] = this.vTmp.y;
        this.fitHit[k * 3 + 2] = this.vTmp.z;
        ok = 1;
        pull = sc;
        break;
      }
      if (ok === 2 && gap) ok = 0;
      if (ok === 0) {
        pull = inMin;
        none++;
      }
      if (pull < 1) pulled++;
      this.fitOk[k] = ok;
      this.fitPullT[k] = pull;
      if (first) this.fitPull[k] = pull;
    }
    st.none = none;
    st.pulled = pulled;
    // 胴体：測れた足場（根の座標）へ平面 y = a + gx·x + gz·z を当てはめる（最小二乗）
    let n = 0, sx_ = 0, sz_ = 0, sy_ = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0;
    this.m1.copy(this.root).invert();
    for (let k = 0; k < 8; k++) {
      if (this.fitOk[k] !== 1) continue;
      const v = this.vTmp.set(this.fitHit[k * 3], this.fitHit[k * 3 + 1], this.fitHit[k * 3 + 2]).applyMatrix4(this.m1);
      n++;
      sx_ += v.x; sz_ += v.z; sy_ += v.y;
      sxx += v.x * v.x; szz += v.z * v.z; sxz += v.x * v.z; sxy += v.x * v.y; szy += v.z * v.y;
    }
    let upT = 0;
    const qT = this.qTmp.identity();
    if (n >= 3 && F.body > 0) {
      // 正規方程式 [n sx sz; sx sxx sxz; sz sxz szz][a gx gz] = [sy sxy szy]（クラメルの公式）
      const A = [n, sx_, sz_, sx_, sxx, sxz, sz_, sxz, szz], b = [sy_, sxy, szy];
      const det3 = (M: number[]) => M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]);
      const D = det3(A);
      if (Math.abs(D) > 1e-6) {
        const sol = [0, 0, 0];
        for (let j = 0; j < 3; j++) {
          const M = A.slice();
          for (let r = 0; r < 3; r++) M[r * 3 + j] = b[r];
          sol[j] = det3(M) / D;
        }
        upT = clamp(sol[0] * F.body, -F.lower * s, F.raise * s);
        const nx = -sol[1], nz = -sol[2], nl = Math.hypot(nx, 1, nz);
        const tilt = Math.min(Math.acos(1 / nl) * F.body, (F.tiltMax * Math.PI) / 180);
        const hl = Math.hypot(nx, nz);
        if (hl > 1e-6 && tilt > 1e-4) qT.setFromAxisAngle(this.vF.set(nz / hl, 0, -nx / hl), tilt);
      }
    }
    const kb = 1 - Math.exp(-dt * 8);
    this.fitUp += (upT - this.fitUp) * kb;
    this.fitQ.slerp(qT, kb);
    this.qTmp.identity().slerp(this.fitQ, this.fitW);
    this.root.multiply(this.m1.makeTranslation(0, this.fitUp * this.fitW, 0)).multiply(this.m2.makeRotationFromQuaternion(this.qTmp));
    // 足場を補正した後の根の座標の高さへ（足場の無い脚は宙で少し垂らす・固体の中は従来のまま 0）
    this.m1.copy(this.root).invert();
    const ky = 1 - Math.exp(-dt * 14), kp = 1 - Math.exp(-dt * 8);
    for (let k = 0; k < 8; k++) {
      const ok = this.fitOk[k];
      const ty = ok === 1 ? this.vTmp.set(this.fitHit[k * 3], this.fitHit[k * 3 + 1], this.fitHit[k * 3 + 2]).applyMatrix4(this.m1).y : ok === 0 ? -F.droop * s : 0;
      if (jumped) this.fitY[k] = ty;
      else this.fitY[k] += (ty - this.fitY[k]) * ky;
      this.fitPull[k] += (this.fitPullT[k] - this.fitPull[k]) * kp;
    }
    st.ms = performance.now() - t0;
  }

  /**
   * 根の座標の (x, z) の真上（体の上の向き）から下へ、上げの上限 + 少しの所から下げの上限まで距離関数を進め、最初の面の
   * 高さ（根の座標の y）を返す。範囲に面が無ければ null、始めの所が固体の中なら NaN
   */
  private groundAt(x: number, z: number, upM: number, dnM: number): number | null {
    const w = this.world!, e = this.root.elements;
    const top = upM + 0.04;
    const ox = e[0] * x + e[4] * top + e[8] * z + e[12], oy = e[1] * x + e[5] * top + e[9] * z + e[13], oz = e[2] * x + e[6] * top + e[10] * z + e[14];
    const ux = e[4], uy = e[5], uz = e[6];
    const st = this.fitStats;
    let prev = w.contactSolid(ox, oy, oz);
    st.evals++;
    if (prev <= 0) return NaN;
    const total = top + dnM;
    let d = 0;
    while (d < total) {
      const step = Math.max(0.01, Math.min(0.04, prev * 0.9));
      d = Math.min(total, d + step);
      const q = w.contactSolid(ox - ux * d, oy - uy * d, oz - uz * d);
      st.evals++;
      if (q <= 0) {
        let lo = d - step, hi = d;
        for (let b = 0; b < 4; b++) {
          const mid = (lo + hi) / 2;
          st.evals++;
          if (w.contactSolid(ox - ux * mid, oy - uy * mid, oz - uz * mid) > 0) lo = mid;
          else hi = mid;
        }
        return top - (lo + hi) / 2;
      }
      prev = q;
      if (d >= total) break;
    }
    return null;
  }

  /** 右の鋏の、挟む構えを混ぜる前の角（このフレームのふだんの動き）と掌の傾き */
  private rBase = [0, 0, 0, 0, 0];

  /**
   * 鋏脚 1 本のボーン（腕節 → 掌 → 可動指）。roll = 手首のひねり（掌の前後の軸まわり。鋏の先の位置は変わらない）。
   * q = 掌の向き（世界）を書く先
   */
  private poseClaw(sx: 1 | -1, k: number, arm: number, hand: number, finger: number, yawA: number, pitchA: number, fold: number, open: number, tilt: number, roll = 0, q: number[] | null = null) {
    const sh = this.shoulderAt(sx);
    const a = this.bones[arm];
    a.copy(this.body).multiply(this.m1.makeTranslation(sx * sh[0], sh[1], sh[2])).multiply(this.m2.makeRotationY(sx * yawA)).multiply(this.m1.makeRotationX(pitchA));
    const h = this.bones[hand];
    const claw = clawShape(this.shape, sx === 1 ? 'L' : 'R');
    h.copy(a).multiply(this.m1.makeTranslation(0, 0, claw.armLength * k)).multiply(this.m2.makeRotationY(-sx * fold)).multiply(this.m1.makeRotationX(tilt));
    if (roll !== 0) h.multiply(this.m1.makeRotationZ(sx * roll));
    const f = this.bones[finger];
    if (this.shape.maxOpen) open = clamp(open, 0, this.shape.maxOpen[sx === 1 ? 'L' : 'R']);
    const [fingerX, fingerY, fingerZ] = claw.fingerHinge;
    f.copy(h).multiply(this.m1.makeTranslation(sx * fingerX * k, fingerY * k, fingerZ * k)).multiply(this.m2.makeRotationX(-open));
    if (this.articulation?.gait) {
      const side = sx === 1 ? 'L' : 'R';
      const tip = this.clawTipS(sx, k, yawA, pitchA, fold, tilt, this.t3);
      const reach = clawReach(this.shape, side);
      this.raised[side] = displayPose((tip[1] - sh[1]) / reach, (sx * tip[0] - sh[0]) / reach,
        open / this.shape.maxOpen![side]);
    }
    this.articulation?.claw(sx);
    if (q) {
      this.mHand.multiplyMatrices(this.root, h);
      this.qHand.setFromRotationMatrix(this.mHand.extractRotation(this.mHand));
      q[0] = this.qHand.x; q[1] = this.qHand.y; q[2] = this.qHand.z; q[3] = this.qHand.w;
    }
  }

  /**
   * 右の鋏：ふだんの角（rBase）を、挟む構え・IK の解へ構えの重みだけ寄せて描く。指は閉じ具合で開閉し、
   * 挟んでいる間は物の厚みの分だけ少し開く。描いた鋏の先を pinch に書く
   */
  private poseGripClaw() {
    let [yawA, pitchA, fold, open] = this.rBase;
    const tilt = this.rBase[4], gw = this.gw;
    if (gw > 0.001) {
      yawA = lerp(yawA, this.ik[0], gw);
      pitchA = lerp(pitchA, this.ik[1], gw);
      fold = lerp(fold, this.ik[2], gw);
      // 指の開き：物の太さに合わせて開いて近づき、触れた所で止まる（強く握るほど少し食い込む）
      open = lerp(open, this.braceR ? 0.12 : gripOpen(this.grip, this.sinkR), gw);
      // 滑りそう：鋏が小刻みに震え、少し開きかける（離せば止まる）
      // （鋏の先の位置は震える前の姿勢で決める：震えは見た目だけ。震えた先を集中モードの目標の補正・挟む判定に戻さない）
      this.toWorld(this.clawTip(yawA, pitchA, fold, tilt, this.t3), this.pinch);
      const sh = this.grip.hold ? this.grip.shake : 0;
      if (sh > 0.01) {
        yawA += Math.sin(this.t * 47) * 0.035 * sh;
        pitchA += Math.cos(this.t * 53) * 0.035 * sh;
        open += 0.12 * sh;
      }
    }
    if (gw <= 0.001) this.toWorld(this.clawTip(yawA, pitchA, fold, tilt, this.t3), this.pinch);
    this.poseClaw(GRIP_SX, this.shape.palm.R, CRAB_BONE.armR, CRAB_BONE.handR, CRAB_BONE.fingerR, yawA, pitchA, fold, open, tilt, this.rollR * gw, this.handQR);
  }

  /**
   * 物を動かした後（AquaGrab.update の後）に、右の鋏を新しいつかみ点へ伸ばし直す（物と鋏が 1 フレームずれない）。
   * 体の姿勢はこのフレームの update のまま
   */
  reaimGrip() {
    // （挟んでいる物だけ新しいつかみ点へ。伸ばしている途中は update で速さの上限をかけた目標のまま：瞬間移動しない）
    if (this.gwL > 0.001) {
      const T = this.gripL.target;
      if (T && this.gripL.hold) {
        this.vTmp.set(T[0], T[1], T[2]).applyMatrix4(this.bodyInv);
        this.tSL = [this.vTmp.x, this.vTmp.y, this.vTmp.z];
        this.reachErrL = this.solveGripS(1, this.shape.palm.L, this.ikL, this.tSL, this.lBase[4]);
      }
      this.poseGripClawL();
    }
    if (this.gw <= 0.001) return;
    const T = this.grip.target;
    if (T && this.grip.hold) {
      this.vTmp.set(T[0], T[1], T[2]).applyMatrix4(this.bodyInv);
      this.tS = [this.vTmp.x, this.vTmp.y, this.vTmp.z];
      this.reachErr = this.solveGrip(this.tS, this.rBase[4]);
    }
    this.poseGripClaw();
  }

  /** 体の座標の点 → 世界（AquaClawFocus が鋏の届く範囲を決めるのに使う） */
  bodyToWorld(l: readonly number[], out: [number, number, number]): [number, number, number] {
    this.toWorld(l, out);
    return out;
  }

  /** 世界の点 → 体の座標 */
  worldToBody(p: readonly number[], out: [number, number, number]): [number, number, number] {
    this.vTmp.set(p[0], p[1], p[2]).applyMatrix4(this.bodyInv);
    out[0] = this.vTmp.x; out[1] = this.vTmp.y; out[2] = this.vTmp.z;
    return out;
  }

  /** 体の座標の点 → 世界（このフレームの根 × 体） */
  private toWorld(l: readonly number[], out: [number, number, number]) {
    this.vTmp.set(l[0], l[1], l[2]).applyMatrix4(this.bodyW);
    out[0] = this.vTmp.x;
    out[1] = this.vTmp.y;
    out[2] = this.vTmp.z;
  }

  /**
   * 右の鋏の先を体の座標の点 t へ伸ばす角（付け根の左右・上下、掌の折り）を、減衰付き最小二乗（Levenberg 型）で解く。
   * 前のフレームの解から数回だけ進める（毎フレーム続けて解くので、少ない回数でなめらかに追う）。届かない所へは
   * 届く範囲でいちばん近い姿勢になる。返り値は解いた後に残った距離
   */
  private solveGrip(t: readonly number[], c: number): number {
    return this.solveGripS(GRIP_SX, this.shape.palm.R, this.ik, t, c);
  }

  /** 左の鋏：ふだんの角（lBase）を、挟む構え・IK の解へ構えの重みだけ寄せて描く（右の poseGripClaw の左右反転） */
  private poseGripClawL() {
    let [yawA, pitchA, fold, open] = this.lBase;
    const tilt = this.lBase[4], gw = this.gwL, k = this.shape.palm.L;
    if (gw > 0.001) {
      yawA = lerp(yawA, this.ikL[0], gw);
      pitchA = lerp(pitchA, this.ikL[1], gw);
      fold = lerp(fold, this.ikL[2], gw);
      open = lerp(open, this.braceL ? 0.12 : gripOpen(this.gripL, this.sinkL), gw);
      // （鋏の先の位置は震える前の姿勢で決める：震えは見た目だけ。震えた先を集中モードの目標の補正・挟む判定に戻さない）
      this.toWorld(this.clawTipS(1, k, yawA, pitchA, fold, tilt, this.t3), this.pinchL);
      const sh = this.gripL.hold ? this.gripL.shake : 0;
      if (sh > 0.01) {
        yawA += Math.sin(this.t * 43) * 0.035 * sh;
        pitchA += Math.cos(this.t * 51) * 0.035 * sh;
        open += 0.12 * sh;
      }
    }
    if (gw <= 0.001) this.toWorld(this.clawTipS(1, k, yawA, pitchA, fold, tilt, this.t3), this.pinchL);
    this.poseClaw(1, k, CRAB_BONE.armL, CRAB_BONE.handL, CRAB_BONE.fingerL, yawA, pitchA, fold, open, tilt, this.rollL * gw, this.handQL);
  }

  /** 左右どちらかの鋏の IK（sx・大きさ k・解の角 ik） */
  private solveGripS(sx: 1 | -1, k: number, ik: number[], t: readonly number[], c: number): number {
    const err = this.solveFrom(sx, k, ik, t, c);
    if (err < 0.015) return err;
    // 角の範囲の端で止まった（体が急に回った・壁へ張り付いた直後）：構えから解き直して、近い方を使う
    const prev = ik.slice();
    ik.splice(0, 3, HOLD.yaw, HOLD.pitch, HOLD.fold);
    const err2 = this.solveFrom(sx, k, ik, t, c);
    // 構えから解き直した方が、はっきり近いときだけ乗り換える（届かない物を引きずっている間、2 つの解の間を毎フレーム行き来して
    // 鋏が裏返る・急に向きを変えるのを防ぐ。2026-12-14 実機レビュー）
    if (err2 < err - IK_SWITCH) return err2;
    ik.splice(0, 3, ...prev);
    return err;
  }

  private solveFrom(sx: 1 | -1, k: number, ik: number[], t: readonly number[], c: number): number {
    const x = ik, p = this.t3, q: [number, number, number] = [0, 0, 0];
    const J = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const h = 1e-3, lam2 = 0.03 * 0.03;
    let err = 0;
    for (let it = 0; it < 6; it++) {
      this.clawTipS(sx, k, x[0], x[1], x[2], c, p);
      const ex = t[0] - p[0], ey = t[1] - p[1], ez = t[2] - p[2];
      err = Math.hypot(ex, ey, ez);
      if (err < 1e-3) break;
      for (let j = 0; j < 3; j++) {
        const s = x[j];
        x[j] = s + h;
        this.clawTipS(sx, k, x[0], x[1], x[2], c, q);
        x[j] = s;
        J[j] = (q[0] - p[0]) / h;
        J[3 + j] = (q[1] - p[1]) / h;
        J[6 + j] = (q[2] - p[2]) / h;
      }
      // Δ = Jᵀ (J Jᵀ + λ² I)⁻¹ e
      const A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) A[r * 3 + k] = J[r * 3] * J[k * 3] + J[r * 3 + 1] * J[k * 3 + 1] + J[r * 3 + 2] * J[k * 3 + 2] + (r === k ? lam2 : 0);
      const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
      if (Math.abs(det) < 1e-12) break;
      const e = [ex, ey, ez];
      // y = A⁻¹ e（クラメルの公式）
      const y = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const M = A.slice();
        for (let r = 0; r < 3; r++) M[r * 3 + k] = e[r];
        y[k] = (M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6])) / det;
      }
      for (let j = 0; j < 3; j++) {
        const d = J[j] * y[0] + J[3 + j] * y[1] + J[6 + j] * y[2];
        x[j] = clamp(x[j] + clamp(d, -0.35, 0.35), ikMin(j), j === 2 && this.shape.maxFold ? this.shape.maxFold : ikMax(j));
      }
    }
    this.clawTipS(sx, k, x[0], x[1], x[2], c, p);
    return Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]);
  }

  private readonly legJoints = Array.from({length: 7}, () => new THREE.Vector3());
  private readonly legPull = Array.from({length: 8}, () => new THREE.Vector3());
  private readonly evade = new Float32Array(8);
  private readonly escapeCost = new Float32Array(8).fill(Infinity);
  private readonly escapeTarget = Array.from({length:8}, () => new THREE.Vector3());
  /**
   * 脚の回避の目標（K2・K3）：選んだ候補（ずれ・畳み）。描くずれ（legPull・evade）はこの目標へ速さの上限つきで寄せる。候補は離散的
   * （踏み直す・前後へ逃がす・脚を上げる）なので、そのまま使うと候補が替わったフレームに足先が瞬間移動し、関節が跳ねた
   */
  private readonly escapeGoal = Array.from({length:8}, () => new THREE.Vector3());
  private readonly evadeGoal = new Float32Array(8);
  private readonly probeJoint = new THREE.Vector3();

  /**
   * 従来の足運びの支持脚の固定（K1）：脚ごとの状態（0 = 使わない、1 = 支持中で世界に固定、2 = 振り出し中）・固定した足場（世界）・
   * 位相どおりの足先からのずれ（根の座標）・離地した時のずれ。3 = 届く範囲を越えて踏み替え中
   */
  private readonly pinMode = new Int8Array(8);
  /** 支持脚の固定のずれに掛けて描いた重み（固定を外す時に、描いていた所から戻す） */
  private readonly pinK = new Float32Array(8).fill(1);
  /** 踏み替え（状態 3）の進み 0..1 */
  private readonly pinT = new Float32Array(8);
  private readonly pinAt = Array.from({ length: 8 }, () => new THREE.Vector3());
  private readonly pinOff = Array.from({ length: 8 }, () => new THREE.Vector3());
  private readonly pinLift = Array.from({ length: 8 }, () => new THREE.Vector3());

  /**
   * 位相どおりの足先（根の座標）を、支持の間は着地した所へ固定した足先にする。支持（cos φ ≤ 0）へ入ったら足先を世界に留め、
   * 振り出し（cos φ > 0）の間に離地のずれを 0 へ戻す（着地は位相どおりの所）。ずれは歩幅の 0.9 倍まで（それを越える速さ・回転では
   * 足場をずらす。届かない所へ脚を伸ばさない）。pw（歩く・走るの重み）が無い間は、ずれをなめらかに 0 へ戻す
   */
  private pinCycle(k: number, phi: number, pw: number, amp: number, ampF: number, fx: number, fy: number, fz: number, dt: number): [number, number, number] {
    const off = this.pinOff[k], P = this.pinAt[k];
    if (pw < 0.05) {
      // 重みで薄めて描いていた分から戻し始める（薄める前のずれへ跳ばない。段・壁へ登り始めた所の足先の飛び：K2）
      if (this.pinMode[k] !== 0) off.multiplyScalar(this.pinK[k]);
      this.pinMode[k] = 0;
      this.pinK[k] = 1;
      off.multiplyScalar(Math.exp(-dt * 8));
      if (off.lengthSq() < 1e-10) off.setScalar(0);
      return [fx + off.x, fy + off.y, fz + off.z];
    }
    const swing = Math.cos(phi) > 0;
    const TAU = 2 * Math.PI, travel = 0.64 * amp;
    if (swing) {
      const u = Math.min(1, ((((phi + Math.PI / 2) / Math.PI) % 2) + 2) % 2), s = smoothstep(0, 1, u);
      // 離地：支持の最後のフレームの足場からのずれを、次の着地（位相どおりの足先）までに 0 へ戻す
      if (this.pinMode[k] !== 2) {
        if (this.pinMode[k] === 1) off.copy(P).applyMatrix4(this.rootInv).sub(this.fv.set(fx, fy, fz));
        this.pinLift[k].copy(off);
      }
      this.pinMode[k] = 2;
      off.copy(this.pinLift[k]).multiplyScalar(1 - s);
    } else {
      // 着地（振り出しから支持へ）：着地の瞬間（位相 π/2。振り出しの終わり = 位相どおりの足先）の所から、着地の後に体が進んだ分だけ
      // 後ろを足場にする（フレームの刻みの途中で着いた分。着地のフレームに足先が体と一緒に進まない）。使い始め：いまの足先を固定する
      if (this.pinMode[k] === 3) {
        // 踏み替え中：離した所から位相どおりの足先へ、少し持ち上げて運ぶ。運び終えたら、そこを新しい足場にする
        const T = (this.pinT[k] = Math.min(1, this.pinT[k] + dt / PIN_RESTEP)), s = smoothstep(0, 1, T);
        off.copy(this.pinLift[k]).multiplyScalar(1 - s);
        off.y += Math.sin(Math.PI * T) * 0.5 * this.pinLift[k].length();
        if (T >= 1) this.pinMode[k] = 0;
      } else {
        if (this.pinMode[k] === 2) {
          const d = (((phi - Math.PI / 2) % TAU) + TAU) % TAU, back = ampF * (this.strideAt(Math.PI / 2) - this.strideAt(phi)) - travel * d;
          P.set(fx + this.dirX * back, fy, fz + this.dirZ * back).applyMatrix4(this.root);
        } else if (this.pinMode[k] !== 1) P.set(fx + off.x, fy + off.y, fz + off.z).applyMatrix4(this.root);
        off.copy(P).applyMatrix4(this.rootInv).sub(this.fv.set(fx, fy, fz));
        const lim = Math.max(0.9 * amp, 1e-4), l = off.length();
        if (l > lim && this.pinMode[k] === 1) {
          // 足場が届く範囲（歩幅の 0.9 倍）を越えた：足先を地面の上で引きずらず、持ち上げて踏み替える（段・壁へ登り始めて体が
          // 急に上がる・速く回るなど。K2・K3）。届く範囲の端（前のフレームまで描いていた所）から始める
          off.multiplyScalar(lim / l);
          this.pinLift[k].copy(off);
          this.pinT[k] = 0;
          this.pinMode[k] = 3;
        } else {
          this.pinMode[k] = 1;
          if (l > lim) {
            off.multiplyScalar(lim / l);
            P.set(fx + off.x, fy + off.y, fz + off.z).applyMatrix4(this.root);
          }
        }
      }
    }
    // 歩き始め・止まる間は重みで混ぜる（重みが 1 なら固定どおり）
    const k2 = Math.min(1, pw);
    this.pinK[k] = k2;
    return [fx + off.x * k2, fy + off.y * k2, fz + off.z * k2];
  }

  /** 接地面を保ったまま同じ IK で候補を解く。骨行列の伸縮や胴体の補正はしない。 */
  private placeLeg(dt:number, side:1|-1, row:number, index:number, x:number, y:number, z:number, planted:number) {
    const world = this.world!, joints = this.legJoints, offset = this.legPull[index];
    const leg = (side === 1 && this.shape.leftLegs || this.legs)[row];
    const reach = leg.l1 + leg.a + leg.b;
    const hip = this.probeJoint.set(side*leg.hip[0],leg.hip[1],leg.hip[2]).applyMatrix4(this.body);
    const hx = hip.x, hz = hip.z;
    hip.applyMatrix4(this.root);
    // 薄いガラスの反対側で距離が再び正になっても、内側の解を優先する。
    const bounds=world.bounds, root=this.root.elements;
    const inside=world.insideTank(root[12],root[14]) && root[13]>=bounds.floorY && root[13]<bounds.topY;
    const distance=(p:THREE.Vector3) => {
      const d=world.contactWithoutSubstrate(p.x,p.y,p.z);
      return !inside || p.y>=bounds.topY ? d : Math.min(d,p.x-bounds.minX,bounds.maxX-p.x,p.z-bounds.minZ,bounds.maxZ-p.z);
    };
    const clear = distance(hip);
    const relax=Math.exp(-dt*10);
    const goal = this.escapeGoal[index];
    const settle = () => {
      offset.multiplyScalar(relax);
      this.evade[index] *= relax;
      if (this.evade[index]<.001) this.evade[index]=0;
      if (offset.lengthSq()<1e-8) offset.setScalar(0);
      goal.copy(offset);
      this.evadeGoal[index]=this.evade[index];
    };
    // 選んだ候補へ寄せる（1 秒に脚の届く長さの ESCAPE_RATE 倍・畳みは 1 秒に ESCAPE_RATE）
    const approach = () => {
      const d=offset.distanceTo(goal), max=reach*dt*ESCAPE_RATE;
      if (d>max) offset.lerp(goal,max/d); else offset.copy(goal);
      this.evade[index]+=clamp(this.evadeGoal[index]-this.evade[index],-dt*ESCAPE_RATE,dt*ESCAPE_RATE);
    };
    const moving = () => offset.distanceToSquared(goal)>1e-10 || this.evade[index]!==this.evadeGoal[index];
    if (clear > reach*1.12) {
      this.escapeCost[index]=Infinity;
      settle();
      return this.solveLeg(side,row,x+offset.x,y+offset.y,z+offset.z,planted,undefined,this.evade[index]);
    }

    // 節の両端の距離で棄却し、薄い板をまたぐ区間だけを内側から細分する。
    const check = (dx:number,dy:number,dz:number,fold:number) => {
      this.solveLeg(side,row,x+dx,y+dy,z+dz,planted,joints,fold);
      let count = (this.articulation?.legSegments ?? 4)+1;
      if (!this.articulation) {
        const upper = this.bones[legBone(side,row,false)], lower = this.bones[legBone(side,row,true)];
        const tip = legTip(leg);
        joints[0].setFromMatrixPosition(upper);
        joints[1].setFromMatrixPosition(lower);
        joints[2].set(side*leg.a,0,0).applyMatrix4(lower);
        joints[3].set(side*tip.u,tip.v,0).applyMatrix4(lower);
        count = 4;
      }
      joints[0].applyMatrix4(this.root);
      let penalty = 0, prev = this.articulation?.legSegments ? distance(joints[0]) : clear;
      for (let j=1; j<count; j++) {
        const a=joints[j-1], b=joints[j].applyMatrix4(this.root);
        const gap=distance(b);
        const len=a.distanceTo(b), thickness=reach*(j===1?.042:.025);
        const tip=j===count-1;
        let depth=(tip ? -.002 : thickness)-gap;
        if (prev+gap < len+2*thickness) {
          const n=Math.min(12,Math.max(2,Math.ceil(len/Math.max(.035,reach*.065))));
          for (let k=1;k<n;k++) {
            const t=k/n, p=this.probeJoint.lerpVectors(a,b,t);
            const d=distance(p);
            depth=Math.max(depth,(tip ? thickness*(1-t) : thickness)-d);
          }
        }
        penalty+=Math.max(0,depth);
        prev=gap;
      }
      return penalty;
    };
    // 直前の解を先に検査。呼吸で変わるわずかな隙間では回避を解除しない。
    const last=this.escapeTarget[index], target=this.probeJoint.set(x,y,z).applyMatrix4(this.root);
    const moved=target.distanceToSquared(last) > (reach*.025)**2;
    const tx=target.x, ty=target.y, tz=target.z;
    const active=offset.lengthSq()>0 || this.evade[index]>0;
    const margin=Math.min(.003,reach*.004);
    let best=check(offset.x,offset.y,offset.z,this.evade[index]);
    if (best<=margin) {
      this.escapeCost[index]=Infinity;
      if (!active || (!moved && !this.feet?.feet[index].swing)) return;
      // 離れた時も、次の一歩分の復帰が可能なときだけ戻す。
      if (check(offset.x*relax,offset.y*relax,offset.z*relax,this.evade[index]*relax)<=0) {
        settle();
        return;
      }
      last.set(tx,ty,tz);
      return this.solveLeg(side,row,x+offset.x,y+offset.y,z+offset.z,planted,undefined,this.evade[index]);
    }
    // 支点自体が壁に近く全候補が接触する時も、状況の変わらない全探索を繰り返さない。
    if (!moved && Math.abs(best-this.escapeCost[index])<=margin) {
      if (!moving()) return;
      approach();
      return this.solveLeg(side,row,x+offset.x,y+offset.y,z+offset.z,planted,undefined,this.evade[index]);
    }
    last.set(tx,ty,tz);
    let bx=offset.x, by=offset.y, bz=offset.z, fold=this.evade[index];
    const ux=side*(x-hx), uz=z-hz, span=Math.hypot(ux,uz);
    const rest=Math.atan2(leg.rest.fwd-leg.hip[2],leg.rest.out-leg.hip[0]);
    const yaw=Math.atan2(uz,ux), sign=rest<0?-1:1;
    // 短く踏み直す → 前後へ逃がす → 支持できない場合だけ脚を上げる。
    for (let k=0;k<ESCAPE_SPANS.length;k++) {
      const direction=sign*(k%2 ? -1 : 1);
      const angle = k<2 ? yaw : k<6 ? rest+direction*.76
        : k<14 ? direction*ESCAPE_ANGLES[(k-6)>>1] : rest;
      const length=span*ESCAPE_SPANS[k];
      const dx=side*(length*Math.cos(angle)-ux), dz=length*Math.sin(angle)-uz;
      const dy=k<14 ? 0 : reach*(k-13)*.16;
      const swivel=k>=6 && k<14 ? 1 : 0;
      const cost=check(dx,dy,dz,swivel);
      if (cost<best) {
        bx=dx; by=dy; bz=dz; best=cost; fold=swivel;
        if (cost<=0) break;
      }
    }
    this.escapeCost[index]=best;
    goal.set(bx,by,bz);
    this.evadeGoal[index]=fold;
    approach();
    this.solveLeg(side,row,x+offset.x,y+offset.y,z+offset.z,planted,undefined,this.evade[index]);
  }

  private solveLeg(sx: 1 | -1, i: number, fx: number, fy: number, fz: number, planted: number, joints?: THREE.Vector3[], avoidance=0) {
    const L = (sx === 1 && this.shape.leftLegs || this.legs)[i];
    // 足先の目標を胸板の座標へ戻してから曲げる。胴の揺れを足先へ二重に足さない。
    this.fv.set(fx, fy, fz).applyMatrix4(this.thoraxInv);
    if (this.shape.streamGait && this.articulation) return this.articulation.leg(sx, i, this.fv, joints, avoidance);
    fx = this.fv.x; fy = this.fv.y; fz = this.fv.z;
    const hipX = sx * L.hip[0], hipY = L.hip[1], hipZ = L.hip[2];
    const out = (fx - hipX) * sx;
    const fwd = fz - hipZ;
    const tip = legTip(L);
    const l2 = Math.hypot(tip.u, tip.v);
    const delta = Math.atan2(tip.v, tip.u);
    const l1 = L.l1;
    // 関節の可動域（LEG_TUNE）：付け根の前後の振りは休みの向き ± yawRange（となりの脚と交差・体の内へ反転しない）。
    // 宙・水中（limW → 0）は大きく漕ぐので緩める
    const T = LEG_TUNE, slack = (1 - this.limW) * 1.6;
    // 掛かりを失って横へ畳む脚だけ、非支持時と同じ振りの上限で逃がす。
    const yawLimit = T.yawRange + Math.max(slack,1.6*avoidance);
    const psiRest = Math.atan2(L.rest.fwd - L.hip[2], Math.max(L.rest.out - L.hip[0], 0.02));
    const psiRaw = Math.atan2(fwd, lerp(Math.max(out, 0.02), out, avoidance));
    const psi = clamp(psiRaw, psiRest - yawLimit, psiRest + yawLimit);
    // 振りを制限した向きへ足先を写し、付け根から外へ outMin より近づけない（体の下へ入れない）
    let u = Math.max(0, out * Math.cos(psi) + fwd * Math.sin(psi));
    u = Math.max(u, T.outMin * (l1 + l2) * this.limW);
    const v = fy - hipY;
    // 膝の曲がりの範囲から、付け根 → 足先の距離の範囲（伸ばしきらない・たたみすぎない）
    const kMin = clamp(T.kneeMin, 0, 1.5), kMax = clamp(Math.max(T.kneeMax, kMin + 0.1), 0.2, 3);
    const dMax = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(kMin));
    const dMin = Math.sqrt(Math.max(1e-6, l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(kMax)));
    const D = clamp(Math.hypot(u, v), Math.max(Math.abs(l1 - l2) + 1e-3, dMin), Math.min(l1 + l2 - 1e-3, dMax));
    const phi = Math.atan2(v, u);
    const a1 = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1));
    const up = this.bones[legBone(sx, i, false)];
    const lo = this.bones[legBone(sx, i, true)];
    up.copy(this.body)
      .multiply(this.m1.makeTranslation(hipX, L.hip[1], hipZ))
      .multiply(this.m2.makeRotationY(-sx * psi));
    if (L.splay) {
      // 足先への軸を中心に膝を開き、真上からも節の折れが見えるようにする。
      const along = l1 * Math.cos(a1), across = l1 * Math.sin(a1);
      const h = across * Math.cos(L.splay);
      const ku = along * Math.cos(phi) - h * Math.sin(phi);
      const kv = along * Math.sin(phi) + h * Math.cos(phi);
      const kw = across * Math.sin(L.splay);
      const du = D * Math.cos(phi) - ku, dv = D * Math.sin(phi) - kv;
      lo.copy(up)
        .multiply(this.m1.makeTranslation(sx * ku, kv, kw))
        .multiply(this.m2.makeRotationY(-sx * Math.atan2(-kw, du)))
        .multiply(this.m1.makeRotationZ(sx * (Math.atan2(dv, Math.hypot(du, kw)) - delta)));
      up.multiply(this.m2.makeRotationY(-sx * Math.atan2(kw, ku)))
        .multiply(this.m1.makeRotationZ(sx * Math.atan2(kv, Math.hypot(ku, kw))));
      return;
    }
    // 膝を上に。長節の上下の角は LEG_TUNE の範囲まで（膝を高く上げすぎない）。制限した分は下の節が足先の方を向く
    // 張り出しに踏ん張る脚は膝を深く折れる。歩行の角度で止めると足先が支持点の外へ突き抜ける。
    const beta0 = phi + a1, beta = clamp(beta0, T.hipMin - slack, T.hipMax + slack + 1.3 * planted);
    const ku = l1 * Math.cos(beta), kv = l1 * Math.sin(beta);
    // 制限した（膝を上げきれない）ときは、足先の高さを目標に合わせる向きへ下の節を向ける（足先が地面へめり込まない。
    // 届かない高さなら目標の方へ）
    const sv = (v - kv) / l2;
    const alphaT = beta !== beta0 && Math.abs(sv) <= 1 ? Math.asin(sv) : Math.atan2(v - kv, u - ku);
    const alpha2 = alphaT - delta;
    up.multiply(this.m1.makeRotationZ(sx * beta));
    lo.copy(up).multiply(this.m1.makeTranslation(sx * l1, 0, 0)).multiply(this.m2.makeRotationZ(sx * (alpha2 - beta)));
  }
}
