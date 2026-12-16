// 挟む（ハサミで物を直接挟んで、引く・運ぶ・離す）の MVP。ゲームロジック側（Three.js に依存しない）。
// 見た目（右の大きな鋏の構えと、挟んだ所へ鋏を伸ばす IK）は CrabRig、物の描画は AquariumRenderer が担当する。
//
// 物理エンジンは入れず、このゲームに合う軽い作りにする：
// - 物（Prop）：小石・貝殻・重い石。体は楕円体で近似し、当たり判定はカニと同じ AquariumWorld.contactSolid
//   （砂・掘った穴・盛った砂・岩・流木・ガラス・管）。楕円体の「面の向きの最も奥の点」（支点）を距離関数で調べて押し戻す
//   ので、平たい貝殻も砂やガラスに埋まらない。重力・浮力（水中では種類ごとの沈む速さ）・水の抵抗・摩擦（静止摩擦の
//   しきい値つき）を、カニと同じく 1/120 秒の小さな刻みで進める（速く動かしてもすり抜けない・振動しない）。
//   止まったら眠らせ（計算しない）、カニが触れた・掘った・盛った・挟んだときに起こす。
// - 挟む：鋏が届く所（構えた鋏の先 = anchor から GRAB_REACH 以内）の物の表面の 1 点（つかみ点。物の座標で持つ）を挟む。
//   つかみ点と鋏の構えの位置（anchor）をばね + 減衰でつなぐ（瞬間移動しない・吸い付かない）。ばねの力は握る力
//   GRIP_FORCE で頭打ちになり、その反作用をカニへ返す（重い物ほど移動が遅くなる・勢いよく動くと物が遅れてついてきて、
//   止まると引き戻される）。軽い物は持ち上がって運べ、重い石は持ち上がらず砂の上を引きずる。陸の上の重い石は動かない。
//   引っ張りすぎても離さない（2026-12-14：把持を保つ原則。CLAW_TUNE の説明）。腕が伸びきったら、重さの比でカニの体が引かれる。
// - 向き：挟んでいる間は、つかみ点が力の向き（ばねが引く向き）へ来るように回す（ぶら下がる・引きずると傾く）。
//   床に置かれた物は、底を面へ向けて落ち着く。回転の運動方程式（慣性モーメント）は使わない（小さく平たい物で
//   発散しやすいので、目標の角速度へ寄せるだけにする）。
// - 見た目の接触：鋏は物のつかみ点へ伸ばす（CrabRig.grip.target）。物はばねで遅れても、鋏はいつも物の表面を挟んで見える。

import { customClimb, replaced } from './AquaField';
import { clamp, lerp, smoothstep } from '../core/math';
import { ROOM } from './AquariumStand';
import { TANK, type AquariumWorld, type FieldBodyPhysics, type SurfaceMaterial } from './AquariumWorld';
import type { CrabController } from './CrabController';
import { BODY_RADIUS, clawReach, clawShape, LEGACY_SHAPE, type CrabShape } from './crabModel';
import { GROWTH_MUL } from './AquaGrowth';
import type { Sdf } from '../visual/sdf/sdf';
import { anyCurrent, currentAt } from './AquaCurrent';

/**
 * weed = ちぎった・抜いた水草（第 5 段階。形は円盤の集まり：AquaCatch.ts。静的なメッシュは持たない）。
 * block / slab / rod / pillar = 積み木・物理パズルの検証エリアの物（ハサミ集中モード。形は箱：剛体の回転と、箱どうしの積み重ね）
 */
/** snailShell = 食べ終えたカワニナの空の殻（2026-12-02。AquaFresh が出す。数に上限がある・保存しない） */
/** pellet = エサの袋からこぼれた粒の餌（2026-12-03。AquaEquip。水槽の外の台の中にも転がる・数に上限がある） */
/** airstone = エアレーションのエアストーン（2026-12-04。AquaAir。円柱の剛体：転がる・立つ・引きずられる。チューブの長さの範囲で動く） */
export type PropKind = 'pebble' | 'shell' | 'snailShell' | 'stone' | 'weed' | 'block' | 'slab' | 'rod' | 'pillar' | 'floor' | 'molt' | 'limb' | 'corpse' | 'pellet' | 'airstone';

/** 箱の形の物（積み木の検証エリア）。semi は箱の半分の大きさ（x = 横, y = 厚み, z = 前後） */
export const BOX_KINDS: readonly PropKind[] = ['block', 'slab', 'rod', 'pillar', 'floor'];
/** 円柱の縁の丸み（当たり・見た目） */
const CYL_ROUND = 0.012;

export interface PropKindSpec {
  /**
   * 形：省略 = 楕円体（従来の小石・貝殻）、box = 箱（剛体：慣性で回り、角・辺・面で接して積み重なる）、
   * cyl = 円柱（箱と同じ剛体の解き方。軸は物の x、semi = [長さの半分, 半径, 半径]。側面で転がる）
   */
  shape?: 'box' | 'cyl';
  name: string;
  /** 大きさ 1 のときの楕円体の半径（x = 横, y = 厚み, z = 前後） */
  semi: [number, number, number];
  /** 重さ（カニ = 1） */
  mass: number;
  /** 水中で沈む強さ（重力の加速度。水中のカニは 5.2） */
  sinkG: number;
  /** 水の抵抗（速さが 1/e になる割合 / 秒） */
  drag: number;
  /** 摩擦の係数 */
  mu: number;
  /** はね返り */
  bounce: number;
}

export const PROP_KIND: Record<PropKind, PropKindSpec> = {
  // 第 5 段階：全体に軽く（小石・貝殻を軽快に持ち運べる。重さの順は変えない）。以前：貝殻 0.12 / 2.4 / 3.0、小石 0.35 / 4.6 / 1.3 / 0.6、
  // 重い石 1.2 / 7.0 / 1.0 / 0.4（重さ / 沈む強さ / 水の抵抗 / 摩擦）
  shell: { name: '貝殻', semi: [0.092, 0.024, 0.084], mass: 0.08, sinkG: 2.0, drag: 3.2, mu: 0.4, bounce: 0.1 },
  // カワニナの空の殻：細長い巻貝の殻（中身が無いので軽く、水中をゆっくり沈む）
  snailShell: { name: 'カワニナの殻', semi: [0.04, 0.038, 0.1], mass: 0.05, sinkG: 1.8, drag: 3.0, mu: 0.45, bounce: 0.12 },
  // 脱皮の抜け殻（AquaGrowth。大きさ 1 = 最初の体の大きさ。脱皮したときの大きさで置く）：中身が無いのでとても軽く、水中をゆっくり沈む
  molt: { name: '抜け殻', semi: [0.27, 0.085, 0.22], mass: 0.05, sinkG: 1.2, drag: 3.6, mu: 0.55, bounce: 0.05 },
  // 切り離した歩脚・ハサミ（AquaLimbs。2026-12-03）：描くのはカニのメッシュの、その部位のボーンだけ（AquariumRenderer の部位の描画）。
  // 大きさ（semi）は部位ごとに作るときに決める
  limb: { name: '切れた脚', semi: [0.12, 0.03, 0.04], mass: 0.03, sinkG: 1.6, drag: 3.4, mu: 0.6, bounce: 0.05 },
  // 動かなくなったカニ（遺体。AquaDeath・2026-12-03）：描くのは死んだときの姿勢のカニのメッシュ（部位の描画と同じ）。大きさ 1 = 最初の体
  corpse: { name: '動かなくなったカニ', semi: [0.27, 0.1, 0.22], mass: 0.3, sinkG: 2.6, drag: 3.2, mu: 0.6, bounce: 0.03 },
  pebble: { name: '小石', semi: [0.078, 0.052, 0.068], mass: 0.22, sinkG: 3.8, drag: 1.5, mu: 0.5, bounce: 0.15 },
  // 粒の餌（エサの袋の中身）：小さく軽い（子ガニも挟んで食べられる）。水中はゆっくり沈む
  pellet: { name: '粒の餌', semi: [0.042, 0.03, 0.042], mass: 0.02, sinkG: 1.6, drag: 3.0, mu: 0.6, bounce: 0.2 },
  // 重い石：水中ならやっと持ち上がる（重さ × 沈む強さ 0.8 × 6.4 = 5.1 < 握る力 8。ゆっくり）。砂の上なら引きずれる。陸では持ち上がらない
  stone: { name: '重い石', semi: [0.17, 0.115, 0.15], mass: 0.8, sinkG: 6.4, drag: 1.2, mu: 0.35, bounce: 0.05 },
  // ちぎった・抜いた水草：とても軽く、水の抵抗が大きい（離すとゆっくり漂って沈む）
  weed: { name: '水草', semi: [0.08, 0.05, 0.08], mass: 0.04, sinkG: 0.45, drag: 4.5, mu: 0.8, bounce: 0.02 },
  // 積み木の検証エリア（箱）：積み木（10 cm の立方体）・平たい石（板）・細長い棒（42 cm）・石の台（重くて 1 本では持ち上がらない。
  // 水中の重さ 2.2 × 6.4 = 14 > 腕の力 8。両方のハサミなら 8 + 8 = 16 でゆっくり浮く）
  block: { name: '積み木', semi: [0.05, 0.05, 0.05], mass: 0.3, sinkG: 4.5, drag: 1.4, mu: 0.75, bounce: 0.04, shape: 'box' },
  slab: { name: '平たい石', semi: [0.15, 0.024, 0.1], mass: 0.5, sinkG: 4.8, drag: 1.7, mu: 0.8, bounce: 0.02, shape: 'box' },
  rod: { name: '細長い棒', semi: [0.21, 0.017, 0.017], mass: 0.12, sinkG: 3.0, drag: 2.0, mu: 0.65, bounce: 0.03, shape: 'box' },
  pillar: { name: '石の台', semi: [0.075, 0.09, 0.075], mass: 2.2, sinkG: 6.4, drag: 1.2, mu: 0.9, bounce: 0.02, shape: 'box' },
  // 検証エリアの石の床（動かない・挟めない：Prop.fixed。大きさは置くときに決める。平らな床で積み木の安定を確かめる）
  floor: { name: '石の床', semi: [0.8, 0.12, 1.2], mass: 1000, sinkG: 6.4, drag: 1, mu: 0.85, bounce: 0, shape: 'box' },
  // エアストーン（いぶきエアストーン 23φ×60。2026-12-04）：セラミックの円柱（直径 23 mm = 0.41・長さ 60 mm + 端の継ぎ手 = 1.06）。
  // 水中の重さ 0.9 × 5.0 = 4.5 < 腕の力 8：水中ならやっと持ち上がり、砂の上は引きずる・転がす。泡の上昇流（約 0.35 m/秒）では浮かない
  // （沈む速さの上限 = 沈む強さ / 抵抗 ≈ 3.8 m/秒）。重さ・沈む強さは AIR_TUNE（開発用設定ボード）で変える
  airstone: { name: 'エアストーン', semi: [0.53, 0.205, 0.205], mass: 0.9, sinkG: 5.0, drag: 1.3, mu: 0.6, bounce: 0.05, shape: 'cyl' },
};

/** 握る力の上限の倍率（強く握る = 1 で従来どおり。弱いほど物が滑る）：握る強さ s（0..1）→ 摩擦で支えられる力 / 腕の力 */
export function gripFriction(s: number): number {
  return 0.12 + 1.1 * Math.pow(clamp(s, 0, 1), 1.4);
}

/** 小石・石（挟む候補で後回しにする。景色の物・動かした物とも。大きな石 = 重さ 1.5 以上は除く。AquaDecor の名前と同じ境目） */
export function isGravel(pr: Prop): boolean {
  return pr.kind === 'pebble' && pr.baseMass < 1.5;
}

/** 刻み（秒） */
const SUB = 1 / 120;
/** つかみ点 ↔ 鋏の構えのばね（強さ・減衰の割合）と、握る力の上限（ばねの力の頭打ち） */
export const SPRING_K = 140;
const SPRING_ZETA = 0.55;
export const GRIP_FORCE = 8;
/** 反作用を受けるカニの重さ（小さいほど重い物に引っ張られる） */
const CRAB_MASS = 0.85;
/** 挟める距離（構えた鋏の先から物の表面まで。押した瞬間と、押したまま空で閉じているとき） */
export const GRAB_REACH = 0.26; // （標準値。実際に使うのは CLAW_TUNE.grabReach）
/** 鋏の付け根から、伸ばしきった鋏の先までの長さ（CrabRig の腕と掌。少し余裕を引く）。これより遠い所は挟めない */
export const ARM_REACH = 0.33;
/** 鋏を閉じるまでの時間（この間に鋏を物へ伸ばす） */
export const CLOSE_T = 0.13; // （変更前の値。実際に使うのは CLAW_TUNE.closeT / openT）
/** 生き物（巣穴の触角）は物よりこれだけ遠くから挟める（初心者でも狙いやすく） */
/** 生き物へは腕を伸ばしきるところ（CrabRig の 0.35）まで届かせる */
const CREATURE_ARM_EXTRA = 0.02;
/** 狙いの補助：体の中心からこの距離の物へ鋏を向ける・薄い輪を出す */
export const ASSIST_R = 0.8; // （標準値。実際に使うのは CLAW_TUNE.assistR）
/** 滑り落ちる：ばねの伸び・鋏が届かない量の上限と、それが続く時間 */
const SLIP_REACH = 0.05;
/** 当たり判定の皮（これより近づけない） */
const SKIN = 0.002;
/**
 * 鋏が届かない（IK の解の残り）を体の寄せで受け始める距離と、1 フレームに寄せる割合（GrabSystem.leash）。
 * 腕の長さを越えた分（armReach + reachSlack）とは別に、関節の範囲で届かない分。小さな残りは描画の誤差として寄せない
 */
const REACH_TOL = 0.02;
const REACH_PULL = 0.8;

/**
 * 鋏の調整値（開発用設定ボードで変える。ここの値が標準。比較用の変更前の値は AquaTune.ts の「変更前」プリセット）。
 * - closeT：閉じる時間（秒。通常のモードはこの間に鋏を物へ伸ばす。届くまで reachWait 秒まで待つ）・openT：開く時間
 * - grabReach：通常のモードで挟める距離（構えた鋏の先から物の表面まで）・focusReach：集中モード（鋏の口から）
 * - grip：把持力（摩擦で支えられる力の倍率）・arm：腕の筋力（ばねの力の上限の倍率）・slipT / slipStretch：滑り落ちるまでの時間・伸び
 * - creatureBonus：巣穴の触角を物より遠くから挟める分・preyReach：エビ・小魚・ゴカイを遠くから挟める分（届く腕の長さは越えない）
 * - preyPriority：生き物を選ぶときに点数から引く分・pebblePenalty：小石に足す分（下の「挟む候補の選び方」）
 * - assistR：通常のモードで閉じたまま近くの物へ腕を向ける範囲
 */
/**
 * 把持を保つ原則（2026-12-14。docs/aquarium/game-design.md「ハサミの把持」）：挟んだ物・生き物は、プレイヤーがハサミを開くまで離さない。
 * 重さ・抵抗・移動の速さ・張力だけでは外れない。外れるのは、ハサミの自切・欠損、対象の消滅・食べ終え、握りが弱く対象の端から
 * 滑り抜けた（生き物の体の上を滑って体の外へ出た）ときだけ。力が足りない分は、腕が伸びきった所で「つなぎ」（leash）になり、
 * 重さの比でカニの体が引かれる（固定物 = 支点にして体が動く・大きな生き物 = 引きずられる・重い物 = 動かずに止まる）。
 * - pinch：挟む力（生き物の体の上で滑らない摩擦の倍率）・lift：持ち上げる力（腕の力に対する上向きの力の上限の割合）
 * - brace：踏ん張り（引かれる時のカニの重さの倍率。接地中）・reachSlack：腕が伸びきってから体が引かれるまでの余裕
 * - holdMax：生き物を挟んだ鋏の構えとつかみ点の離れの上限（これを越えた分は重さの比でカニと生き物を寄せる）
 * - tear：対象の耐久力の倍率（袋の封・水草の引き裂き。大きいほど千切れにくい）
 * - slipT / slipStretch：滑りそうな警告（鋏の震え・きしみの音）が出るまでの時間・伸び（離しはしない）
 */
export const CLAW_TUNE = {
  closeT: 0.08,
  openT: 0.07,
  reachWait: 0.16,
  grabReach: 0.26,
  focusReach: 0.07,
  grip: 1,
  arm: 1,
  pinch: 1,
  lift: 1,
  brace: 2.5,
  reachSlack: 0.02,
  holdMax: 0.07,
  tear: 1,
  slipT: 0.3,
  slipStretch: 0.3,
  creatureBonus: 0.07,
  preyReach: 0.04,
  preyPriority: 0.03,
  pebblePenalty: 0.08,
  assistR: 0.8,
  aimSide: 1,
  aimWidth: 0.04,
  mouthR: 0.05,
  mouthBonus: 0.06,
  pebbleNear: 0.15,
  touchPebbleAim: 0.5,
  holdLive: 1,
  snap: 1,
};
/**
 * 挟む候補の選び方（2026-12-14。docs/aquarium/claw-target/report.md）。左右の鋏で同じ GrabSystem.pick を通る：
 * - aimSide：鋏の向きの線（付け根 → 構えた鋏の先を水平にした線）から横へ外れた距離 1 m あたりに足す点数（方向の優先度。
 *   構えた鋏の先は砂の 26 cm ほど上にあり、床の物どうしは鋏の先からの距離がほとんど変わらないので、向きで分ける）
 * - aimWidth：向きの線からのずれがこれ以内なら「鋏の先で直接狙っている」（0 = 向きでは狙いとみなさない）
 * - mouthR / mouthBonus：いま描いている鋏の先（指の間の口）からこの距離以内の物は「開口部にある」とみなし、点数から引く
 * - pebblePenalty：小石・石（景色・動かした物とも。大きな石は除く）の点数に足す分。直接狙っている・開口部にある度合いの分だけ
 *   減る（明確に狙った小石は従来どおり挟める）
 * - pebbleNear：狙いの補助（閉じたまま近くの物へ腕を向ける）で、小石を後回しにする距離
 * - touchPebbleAim：閉じたまま歩いて届いた物を挟み直すとき、小石はこの狙いの度合い（0..1）以上でないと挟まない（周りの小石に
 *   吸い付かない。0 = 従来どおりどの小石も）
 * - snap：吸着の強さ。狙いの補助で腕・体を物へ向ける強さ（1 = 従来・0 = 向けない）
 * - holdLive：空振り後も獲物を追う。道具は鋏先か狙いの線上だけで拾い、小石と水草は押し直す。
 */
/**
 * 物（小石・貝殻・重い石・積み木…）の物理の全体の調整値（開発用設定ボード「物の物理」。ここの値が標準 = これまでの挙動）。
 * - gAir：空気中の重力（m/秒²。カニの空気中の重力と同じ 24）
 * - sink / drag / mu / bounce：種類ごとの値（PROP_KIND）に掛ける倍率（水中で沈む強さ・水の抵抗・摩擦・はね返り）
 * - mass：重さの倍率（rescaleMass で今ある物にも掛け直す。腕で持ち上がるか・押せるかが変わる）
 * - restSpeed / restSpin / restT：止まったとみなす速さ（m/秒）・回る速さ（rad/秒）と、その状態が続いたら眠らせる時間（秒）
 * - boxIter：箱（積み木）の当たりの押し戻しの回数（多いほど積み重ねが安定するが重い）
 */
/**
 * maxStep（2026-12-05）：剛体の物（箱・円柱）の表面の点が 1 小刻みに動ける距離の上限（m。並進 + 回転）。いちばん薄い動かない物
 * （ガラス・管の壁）の厚みの半分より小さくする：越えると、表面の点が薄い物の向こう側の半分へ入り、押し戻しが向こう側へ押し出して
 * 貫いた（以前の上限は「いちばん小さな半分の大きさ × 1.5」= エアストーンで 0.3 m）
 */
export const PROP_TUNE = { gAir: 24, sink: 1, drag: 1, mu: 1, bounce: 1, mass: 1, restSpeed: 0.04, restSpin: 0.15, restT: 0.5, boxIter: 2, maxStep: 0.04 };

/** 片腕の上限。軽い物を挟んで跳んだときは、ばねを受け止める余裕を持たせる。 */
function propArmForce(mass: number, muscle = GROWTH_MUL.grip): number {
  return GRIP_FORCE * CLAW_TUNE.arm * muscle * (1 + 1.5 * Math.max(0, 1 - mass / 0.8));
}

/** 地面の近くで調べる支点の向き（真下・横 4 方向・斜め下 4 方向） */
const PROBE_DIRS: readonly (readonly [number, number, number])[] = [
  [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
  [0.7071, -0.7071, 0], [-0.7071, -0.7071, 0], [0, -0.7071, 0.7071], [0, -0.7071, -0.7071],
];

export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

/**
 * 鋏のばね（つかみ点 ↔ 鋏の構え）。物（Prop）と巣穴の生き物（GrabCreature）で共通。
 * e = 構え − つかみ点、rv = 構えの速さ − つかみ点の速さ、mass = つかむ物の重さ、grip = 握る力の上限。
 * out にばねの力（握る力で頭打ち）を書き、頭打ちにする前の力の大きさを返す（握る力を越えて引いている量。生き物の滑りに使う）
 */
export function clawSpring(ex: number, ey: number, ez: number, rvx: number, rvy: number, rvz: number, mass: number, grip: number, out: V3): number {
  const c = 2 * SPRING_ZETA * Math.sqrt(SPRING_K * mass);
  let fx = SPRING_K * ex + c * rvx;
  let fy = SPRING_K * ey + c * rvy;
  let fz = SPRING_K * ez + c * rvz;
  const fl = Math.hypot(fx, fy, fz);
  if (fl > grip) {
    const k = grip / fl;
    fx *= k; fy *= k; fz *= k;
  }
  out[0] = fx; out[1] = fy; out[2] = fz;
  return fl;
}

/**
 * 生き物を挟んでいる鋏の側の値（GrabSystem が stepHeld の直前に書く）。arm = 腕の力（ばねの上限）、friction = 挟んだ所が
 * 体の上で滑らない摩擦の上限、crabMass = 引かれる時のカニの重さ（踏ん張り込み）、gap = 鋏の開ききった指の間（世界）、
 * reach = 挟む物を探す距離の体格の倍率（reachScale。GrabSystem が物を探す前に書く）
 */
export const HOLD_CTX = { arm: GRIP_FORCE, friction: GRIP_FORCE * 1.6, crabMass: 2, gap: 0.08, reach: 1 };

/**
 * 挟む物を探す距離（構えた鋏の先から物の表面まで：grabReach・岩の面・生き物の候補）と、鋏の先が届いたとみなす距離の、体格の倍率（K6）。
 * 距離はリアルサワガニ（初期のサワガニの甲幅 = 共通の縮尺）で決めた世界の長さなので、甲幅に比例させる。それより小さい種は
 * いまの距離のまま（小さな鋏でも、調整済みの狙いやすさを保つ）
 */
export function reachScale(radius: number): number {
  return Math.max(1, radius / BODY_RADIUS);
}

/**
 * 腕の伸びの上限（把持を保つ）：つかみ点 body が鋏の構え a から maxStretch より離れたら、越えた分を重さの比で分ける。
 * 生き物の側は構えへ寄せて外向きの速さを消し、カニの側の分は返り値（カニを寄せる量。世界）。fits = 寄せた先に体が入るか
 */
export function holdLimit(
  a: readonly number[], body: { x: number; y: number; z: number }, v: number[] | null, mass: number, maxStretch = CLAW_TUNE.holdMax,
  fits?: (x: number, y: number, z: number) => boolean,
): V3 {
  const ex = body.x - a[0], ey = body.y - a[1], ez = body.z - a[2], d = Math.hypot(ex, ey, ez);
  if (d <= maxStretch || d < 1e-6) return [0, 0, 0];
  const ux = ex / d, uy = ey / d, uz = ez / d, over = d - maxStretch;
  const w = mass / (mass + HOLD_CTX.crabMass);
  const back = over * (1 - w);
  const nx = body.x - ux * back, ny = body.y - uy * back, nz = body.z - uz * back;
  if (!fits || fits(nx, ny, nz)) {
    body.x = nx; body.y = ny; body.z = nz;
    if (v) {
      const out = v[0] * ux + v[1] * uy + v[2] * uz;
      if (out > 0) { v[0] -= ux * out; v[1] -= uy * out; v[2] -= uz * out; }
    }
    return [ux * over * w, uy * over * w, uz * over * w];
  }
  // 生き物が寄せられない（岩の向こう）：カニの側が全部寄る
  return [ux * over, uy * over, uz * over];
}

/** 挟まれた小動物のばねと衝突。軽い個体や長いフレームでも発散しない刻みに分ける。 */
export function stepPreySpring(
  dt: number, a0: readonly number[], a1: readonly number[], body: { x: number; y: number; z: number },
  v: V3, offset: V3, resistance: V3, world: AquariumWorld,
  { mass, grip, radius, lift }: { mass: number; grip: number; radius: number; lift: number },
): { force: V3; over: number; stretch: number; drag: V3 } {
  const steps = Math.max(1, Math.ceil(dt * Math.max(120, 2 * Math.sqrt(SPRING_K / mass)))), h = dt / steps;
  const av = a1.map((a, i) => (a - a0[i]) / dt), decay = Math.exp(-h * 6);
  const force: V3 = [0, 0, 0], f: V3 = [0, 0, 0];
  let over = 0, stretch = 0;
  for (let i = 1; i <= steps; i++) {
    const ex = a0[0] + av[0] * h * i - body.x - offset[0];
    const ey = a0[1] + av[1] * h * i - body.y - offset[1];
    const ez = a0[2] + av[2] * h * i - body.z - offset[2];
    const raw = clawSpring(ex, ey, ez, av[0] - v[0], av[1] - v[1], av[2] - v[2], mass, grip, f);
    over = Math.max(over, raw / grip);
    stretch = Math.hypot(ex, ey, ez);
    for (let j = 0; j < 3; j++) {
      force[j] += f[j] / steps;
      v[j] = (v[j] + (f[j] + resistance[j]) * h / mass) * decay;
    }
    body.x += v[0] * h;
    body.y += v[1] * h;
    body.z += v[2] * h;
    for (let k = 0; k < 3; k++) {
      const d = world.contactSolid(body.x, body.y + lift, body.z);
      if (d >= radius) break;
      const n = world.contactNormal(body.x, body.y + lift, body.z), depth = radius - d;
      body.x += n[0] * depth;
      body.y += n[1] * depth;
      body.z += n[2] * depth;
      const inward = Math.min(0, v[0] * n[0] + v[1] * n[1] + v[2] * n[2]);
      for (let j = 0; j < 3; j++) v[j] -= n[j] * inward;
    }
  }
  // 把持を保つ：つかみ点（体 + offset）が構えから離れすぎたら、重さの比で体とカニを寄せる（鋏から抜けない）
  const g = { x: body.x + offset[0], y: body.y + offset[1], z: body.z + offset[2] };
  const gx = g.x, gy = g.y, gz = g.z;
  const drag = holdLimit(a1, g, v, mass, CLAW_TUNE.holdMax, (x, y, z) => world.contactSolid(x - offset[0], y - offset[1] + lift, z - offset[2]) >= radius * 0.7);
  body.x += g.x - gx; body.y += g.y - gy; body.z += g.z - gz;
  return { force, over, stretch: Math.min(stretch, CLAW_TUNE.holdMax), drag };
}

export interface FieldBodyShape extends FieldBodyPhysics {
  sd: Sdf;
  samples: Float32Array;
  buried: Float32Array;
  wet: number;
  /** x, y, z, 体積比。実体積を分けて浮力とその作用点を求める。 */
  hydro?: Float32Array;
  hydroBand?: number;
  tearable?: boolean;
}

export class Prop {
  readonly spec: PropKindSpec;
  /** 楕円体の半径（大きさを掛けた後） */
  readonly semi: V3;
  /** 重さ（PROP_TUNE.mass を掛けた値。baseMass = 掛ける前） */
  mass: number;
  readonly baseMass: number;
  /** 外接球・平均の半径（物どうし・カニの体との当たり） */
  readonly rb: number;
  readonly rm: number;
  readonly p: V3;
  readonly v: V3 = [0, 0, 0];
  readonly q: Q4;
  readonly w: V3 = [0, 0, 0];
  awake = true;
  restT = 0;
  /** 床・物に触れている（この刻みで押し戻した）面の向き */
  contact = false;
  readonly cn: V3 = [0, 1, 0];
  /** 挟まれている（左右どちらか・両方の鋏。holders = 挟んでいる鋏の数） */
  held = false;
  holders = 0;
  /**
   * 挟んでいるが持ち上げられない（重さ × 重力が、挟んでいる鋏の持ち上げる力を越える：水槽の岩・流木・柱）。カニ自身の当たり判定から
   * 外さない（skipHeld）。外すと、岩の面を挟んだまま押す・登ると体が岩の中へ入った（2026-12-14 実機レビュー）
   */
  anchored = false;
  /** 箱（積み木の検証エリア）：剛体として解く。invI = 体の座標の慣性モーメントの逆数、samples = 当たりを調べる表面の点（体の座標） */
  readonly box: boolean;
  /** 円柱（箱と同じ剛体の解き方。軸は物の x） */
  readonly cyl: boolean;
  readonly field?: FieldBodyShape;
  readonly invI: V3 = [0, 0, 0];
  readonly samples: Float32Array;
  /** 箱：保存する物（積み木の検証エリアの物） */
  save = false;
  /** 動かない物（検証エリアの石の床）：起きない・挟めない。当たり判定（dist）にだけ入る */
  fixed = false;
  /**
   * 生き物が背負っている（ヤドカリの殻。AquaHermit）：物理で進めず、背負った生き物が毎回置く。鋏で挟まれたら背負った側が外し（null）、
   * 物理の物に戻る（中の生き物は殻に乗って運ばれる）
   */
  carrier: object | null = null;
  /** 水槽の外・固体の中にいる時間（長く続いたら置いた所へ戻す） */
  lostT = 0;
  /** 置いた所（戻す先） */
  readonly home: V3;
  readonly homeQ: Q4;

  /** 景色の小石・貝殻（AquaDecor）から作った物：景色のメッシュの番号（描画は景色のメッシュの頂点を動かす）。それ以外は −1 */
  decor = -1;
  /**
   * 食べ物（AquaEat）：種類（null = 食べられない物）・大きさ（栄養と時間の倍率）・残り（0..1。見た目が縮む）。
   * eating = 口元で食べている（カニの体から押し出さない：口に入っている）
   */
  food: { kind: 'algae' | 'plant' | 'pellet' | 'crayfish'; size: number } | null = null;
  /** 抜け殻・切り離した部位：描かないカニのボーンの印（ビット。AquariumRenderer） */
  miss = 0;
  left = 1;
  eating = false;
  private readonly label: string;

  /**
   * opts：景色の物から作るとき、楕円体の半径（semi）・重さ（mass）・名前・向き（q）を直接決める（種類の値は摩擦・沈む強さ等だけ使う）
   */
  constructor(readonly id: string, readonly kind: PropKind, readonly scale: number, p: V3, yaw: number, opts: { semi?: V3; mass?: number; name?: string; q?: Q4; field?: FieldBodyShape } = {}) {
    this.field = opts.field;
    this.spec = this.field ? { ...PROP_KIND[kind], mu: this.field.friction, bounce: 0.01 } : PROP_KIND[kind];
    this.semi = opts.semi ? [...opts.semi] : [this.spec.semi[0] * scale, this.spec.semi[1] * scale, this.spec.semi[2] * scale];
    this.baseMass = opts.mass ?? this.spec.mass * scale * scale * scale;
    this.mass = this.baseMass * PROP_TUNE.mass;
    this.rb = this.field ? Math.hypot(...this.semi) : Math.max(...this.semi);
    this.rm = (this.semi[0] + this.semi[1] + this.semi[2]) / 3;
    this.p = [...p];
    this.q = opts.q ? [...opts.q] : [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.home = [...p];
    this.homeQ = [...this.q];
    this.label = opts.name ?? this.spec.name;
    this.box = !!this.field || this.spec.shape === 'box' || this.spec.shape === 'cyl';
    this.cyl = this.spec.shape === 'cyl';
    if (this.field) {
      this.setInertia();
      this.samples = this.field.samples;
    } else if (this.cyl) {
      this.setInertia();
      // 表面の点：側面の輪（軸に沿って 5 列 × まわり 12 点）と両端の円板（中心 + 6 点）。端の縁からは少し内側
      const [hl, r] = this.semi, pts: number[] = [];
      const nl = 5, na = 12, ins = Math.min(0.012, hl * 0.2);
      for (let i = 0; i < nl; i++) {
        const x = (i / (nl - 1) * 2 - 1) * (hl - ins);
        for (let j = 0; j < na; j++) {
          const a = (j / na) * Math.PI * 2;
          pts.push(x, Math.cos(a) * r, Math.sin(a) * r);
        }
      }
      for (const sg of [-1, 1]) {
        pts.push(sg * hl, 0, 0);
        for (let j = 0; j < 6; j++) {
          const a = (j / 6) * Math.PI * 2 + 0.26;
          pts.push(sg * hl, Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
        }
      }
      this.samples = new Float32Array(pts);
    } else if (this.box) {
      this.setInertia();
      // 表面の点：6 つの面ごとに、面の中の格子（約 5 cm ごと）。面の縁からは少し内側（ins：角の丸みより内側）に置く
      // （同じ大きさの箱をぴったり重ねたとき、上の箱の点が下の箱の丸い縁に乗ると、押し戻す向きが斜めになって横へ揺れ、
      // 回り始めて崩れた。面の内側の点なら下の箱の平らな面に乗る）
      const h3 = this.semi;
      const pts: number[] = [];
      for (let ax = 0; ax < 3; ax++) {
        const u = (ax + 1) % 3, w = (ax + 2) % 3;
        const nu = Math.max(1, Math.round((2 * h3[u]) / 0.05)), nw = Math.max(1, Math.round((2 * h3[w]) / 0.05));
        const iu = Math.min(0.008, h3[u] * 0.3), iw = Math.min(0.008, h3[w] * 0.3);
        for (const sgn of [-1, 1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) {
          const pt = [0, 0, 0];
          pt[ax] = sgn * h3[ax];
          pt[u] = (i / nu * 2 - 1) * (h3[u] - iu);
          pt[w] = (j / nw * 2 - 1) * (h3[w] - iw);
          pts.push(pt[0], pt[1], pt[2]);
        }
      }
      this.samples = new Float32Array(pts);
    } else this.samples = new Float32Array(0);
  }

  get name() {
    return this.label;
  }

  /** 箱の慣性モーメント（半分の大きさ a, b, c）：I = m / 3 · (b² + c², a² + c², a² + b²) */
  private setInertia() {
    const [a, b, c] = this.semi, m = this.mass;
    if (this.cyl) {
      // 円柱（軸 x）：I = (m r² / 2, m (3 r² + L²) / 12, 同)
      this.invI[0] = 2 / (m * b * b);
      this.invI[1] = this.invI[2] = 12 / (m * (3 * b * b + 4 * a * a));
      return;
    }
    this.invI[0] = 3 / (m * (b * b + c * c));
    this.invI[1] = 3 / (m * (a * a + c * c));
    this.invI[2] = 3 / (m * (a * a + b * b));
  }

  /** 重さ（掛ける前）を変える（エアストーンの重さの調整。開発用設定ボード） */
  setBaseMass(m: number) {
    if (Math.abs(m - this.baseMass) < 1e-9) return;
    (this as { baseMass: number }).baseMass = m;
    this.rescaleMass();
  }

  /** 重さを PROP_TUNE.mass で掛け直す（開発用設定ボード） */
  rescaleMass() {
    if (this.fixed) return;
    this.mass = this.baseMass * PROP_TUNE.mass;
    if (this.box) this.setInertia();
    this.wake();
  }

  wake() {
    if (this.fixed) return;
    this.awake = true;
    this.restT = 0;
  }
}

// ---------------- 小さな数学（四元数と楕円体） ----------------

/** 四元数で回す（out = q v q⁻¹） */
export function qrot(q: Q4, x: number, y: number, z: number, out: V3 = [0, 0, 0]): V3 {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + qw * tx + (qy * tz - qz * ty);
  out[1] = y + qw * ty + (qz * tx - qx * tz);
  out[2] = z + qw * tz + (qx * ty - qy * tx);
  return out;
}

/** 逆に回す（世界 → 物の座標） */
function qinv(q: Q4, x: number, y: number, z: number, out: V3 = [0, 0, 0]): V3 {
  return qrot([-q[0], -q[1], -q[2], q[3]], x, y, z, out);
}

/** 角速度 w で dt 回す */
function qintegrate(q: Q4, w: V3, dt: number) {
  const [x, y, z, s] = q;
  const hx = w[0] * dt * 0.5, hy = w[1] * dt * 0.5, hz = w[2] * dt * 0.5;
  q[0] = x + hx * s + hy * z - hz * y;
  q[1] = y + hy * s + hz * x - hx * z;
  q[2] = z + hz * s + hx * y - hy * x;
  q[3] = s - hx * x - hy * y - hz * z;
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
}

/** 四元数の積 a ⊗ b */
export function qmul(a: readonly number[], b: readonly number[], out: Q4 = [0, 0, 0, 1]): Q4 {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

/** 共役（単位四元数の逆） */
export function qconj(q: readonly number[]): Q4 {
  return [-q[0], -q[1], -q[2], q[3]];
}

/** 箱の角の丸み（当たり・見た目。角で引っかかって止まらない） */
const BOX_ROUND = 0.005;

/** 箱（半分の大きさ h、角の丸み BOX_ROUND）の符号付き距離（物の座標の点） */
export function boxSd(h: readonly number[], x: number, y: number, z: number): number {
  const qx = Math.abs(x) - h[0] + BOX_ROUND, qy = Math.abs(y) - h[1] + BOX_ROUND, qz = Math.abs(z) - h[2] + BOX_ROUND;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return out + Math.min(Math.max(qx, qy, qz), 0) - BOX_ROUND;
}

/** 箱の外向きの法線（物の座標。点がいちばん近い面・辺・角から） */
function boxNormalLocal(h: readonly number[], x: number, y: number, z: number, out: V3): V3 {
  const qx = Math.abs(x) - h[0], qy = Math.abs(y) - h[1], qz = Math.abs(z) - h[2];
  if (qx > 0 || qy > 0 || qz > 0) {
    const nx = Math.max(qx, 0) * Math.sign(x), ny = Math.max(qy, 0) * Math.sign(y), nz = Math.max(qz, 0) * Math.sign(z);
    const l = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
  } else {
    out[0] = out[1] = out[2] = 0;
    if (qx >= qy && qx >= qz) out[0] = Math.sign(x) || 1;
    else if (qy >= qz) out[1] = Math.sign(y) || 1;
    else out[2] = Math.sign(z) || 1;
  }
  return out;
}

/** 円柱（軸 x、半分の長さ h[0]・半径 h[1]、縁の丸み CYL_ROUND）の符号付き距離（物の座標の点） */
export function cylSd(h: readonly number[], x: number, y: number, z: number): number {
  const dx = Math.abs(x) - h[0] + CYL_ROUND, dr = Math.hypot(y, z) - h[1] + CYL_ROUND;
  return Math.min(Math.max(dx, dr), 0) + Math.hypot(Math.max(dx, 0), Math.max(dr, 0)) - CYL_ROUND;
}

/** 円柱の外向きの法線（物の座標） */
function cylNormalLocal(h: readonly number[], x: number, y: number, z: number, out: V3): V3 {
  const rr = Math.hypot(y, z), dx = Math.abs(x) - h[0], dr = rr - h[1];
  const uy = rr > 1e-6 ? y / rr : 1, uz = rr > 1e-6 ? z / rr : 0;
  if (dx > 0 && dr > 0) {
    const l = Math.hypot(dx, dr) || 1;
    out[0] = (Math.sign(x) * dx) / l; out[1] = (uy * dr) / l; out[2] = (uz * dr) / l;
  } else if (dx > dr) {
    out[0] = Math.sign(x) || 1; out[1] = 0; out[2] = 0;
  } else {
    out[0] = 0; out[1] = uy; out[2] = uz;
  }
  return out;
}

/** 剛体の物（箱・円柱）の符号付き距離（物の座標の点） */
export function propSd(pr: Prop, x: number, y: number, z: number): number {
  if (pr.field) return pr.field.sd(x, y, z);
  return pr.cyl ? cylSd(pr.semi, x, y, z) : boxSd(pr.semi, x, y, z);
}

/** 剛体の物（箱・円柱）の外向きの法線（物の座標） */
function propNormalLocal(pr: Prop, x: number, y: number, z: number, out: V3): V3 {
  if (pr.field) {
    const sd = pr.field.sd, e = 0.008;
    const dx = sd(x + e, y, z) - sd(x - e, y, z);
    const dy = sd(x, y + e, z) - sd(x, y - e, z);
    const dz = sd(x, y, z + e) - sd(x, y, z - e);
    const l = Math.hypot(dx, dy, dz);
    out[0] = l ? dx / l : 0;
    out[1] = l ? dy / l : 1;
    out[2] = l ? dz / l : 0;
    return out;
  }
  return pr.cyl ? cylNormalLocal(pr.semi, x, y, z, out) : boxNormalLocal(pr.semi, x, y, z, out);
}

/** 楕円体の面のうち、世界の向き d（単位）へ最も出ている点の、中心からの位置（世界）。箱は角 */
function support(pr: Prop, dx: number, dy: number, dz: number, out: V3 = [0, 0, 0]): V3 {
  const l = qinv(pr.q, dx, dy, dz);
  const [a, b, c] = pr.semi;
  if (pr.cyl) {
    const rr = Math.hypot(l[1], l[2]);
    return qrot(pr.q, Math.sign(l[0]) * a, rr > 1e-6 ? (l[1] / rr) * b : 0, rr > 1e-6 ? (l[2] / rr) * b : 0, out);
  }
  if (pr.box) return qrot(pr.q, Math.sign(l[0]) * a, Math.sign(l[1]) * b, Math.sign(l[2]) * c, out);
  const sx = a * l[0], sy = b * l[1], sz = c * l[2];
  const k = 1 / (Math.hypot(sx, sy, sz) || 1);
  return qrot(pr.q, a * sx * k, b * sy * k, c * sz * k, out);
}

/** 点 (x, y, z) に近い、楕円体の表面の点（物の座標。中心から見た向きで面へ写す近似）。箱はいちばん近い表面の点 */
function surfaceLocal(pr: Prop, x: number, y: number, z: number): V3 {
  const l = qinv(pr.q, x - pr.p[0], y - pr.p[1], z - pr.p[2]);
  const [a, b, c] = pr.semi;
  if (pr.field) {
    const n: V3 = [0, 0, 0];
    for (let i = 0; i < 5; i++) {
      const d = propSd(pr, ...l);
      if (Math.abs(d) < 0.001) break;
      propNormalLocal(pr, ...l, n);
      for (let k = 0; k < 3; k++) l[k] -= n[k] * d;
    }
    return l;
  }
  if (pr.cyl) {
    const rr = Math.hypot(l[1], l[2]), uy = rr > 1e-6 ? l[1] / rr : 1, uz = rr > 1e-6 ? l[2] / rr : 0;
    if (Math.abs(l[0]) > a || rr > b) return [clamp(l[0], -a, a), uy * Math.min(rr, b), uz * Math.min(rr, b)];
    // 内側：端の面か側面のうち近い方へ
    return a - Math.abs(l[0]) < b - rr ? [Math.sign(l[0] || 1) * a, l[1], l[2]] : [l[0], uy * b, uz * b];
  }
  if (pr.box) {
    const cx = clamp(l[0], -a, a), cy = clamp(l[1], -b, b), cz = clamp(l[2], -c, c);
    if (cx !== l[0] || cy !== l[1] || cz !== l[2]) return [cx, cy, cz];
    // 内側：いちばん近い面へ
    const ex = a - Math.abs(l[0]), ey = b - Math.abs(l[1]), ez = c - Math.abs(l[2]);
    if (ex <= ey && ex <= ez) return [Math.sign(l[0] || 1) * a, l[1], l[2]];
    if (ey <= ez) return [l[0], Math.sign(l[1] || 1) * b, l[2]];
    return [l[0], l[1], Math.sign(l[2] || 1) * c];
  }
  const ux = l[0] / a, uy = l[1] / b, uz = l[2] / c;
  const k = 1 / (Math.hypot(ux, uy, uz) || 1);
  return [a * ux * k, b * uy * k, c * uz * k];
}

/** 外から見た、点 (x, y, z) から楕円体の表面までのおおよその距離（箱は正確な距離） */
function surfaceDist(pr: Prop, x: number, y: number, z: number): number {
  if (pr.box) {
    const l = qinv(pr.q, x - pr.p[0], y - pr.p[1], z - pr.p[2]);
    return propSd(pr, l[0], l[1], l[2]);
  }
  const s = surfaceLocal(pr, x, y, z);
  const w = qrot(pr.q, s[0], s[1], s[2]);
  const dx = x - pr.p[0], dy = y - pr.p[1], dz = z - pr.p[2];
  const inside = Math.hypot(dx, dy, dz) < Math.hypot(w[0], w[1], w[2]);
  const d = Math.hypot(dx - w[0], dy - w[1], dz - w[2]);
  return inside ? -d : d;
}

// ---------------- 物（小石・貝殻・重い石） ----------------

/**
 * 挟んでいる物（1 本の鋏）：物・つかみ点（物の座標。滑ると書き換わる）・鋏の構えの前・今のフレームの位置。
 * grip = 握る強さ（0..1。1 = 従来どおり。弱いと摩擦で支えられる力 gripFriction が腕の力より小さくなり、つかみ点が滑る）。
 * qc = 鋏の向き（世界）・rel = 挟んだときの鋏に対する物の向き（1 本で挟んでいる間、強く握るほど鋏と一緒に回る。省略 = 回さない）
 */
export interface HoldReq {
  prop: Prop;
  local: V3;
  a0: V3;
  a1: V3;
  grip?: number;
  armStrength?: number;
  gripCapacity?: number;
  qc?: readonly number[] | null;
  rel?: readonly number[] | null;
}

/** 物の時間を進めた結果（1 本の鋏）：ばねの力（世界、刻みで平均）・伸び・滑った距離（このフレーム） */
export interface HoldRes {
  force: V3;
  stretch: number;
  slide: number;
}

/** 鋏の先（開いた鋏で物を押す。挟んでいる物は押さない） */
export interface ClawTip {
  p: readonly number[];
  r: number;
  skip: Prop | null;
}

/** 1 刻みのばねの要求（刻みの間で補間した構え） */
interface HoldStep {
  a: V3;
  av: V3;
  req: HoldReq;
  out: HoldRes;
}

export interface PropStats {
  steps: number;
  awake: number;
  maxSpeed: number;
  /** 固体の中へ入った（押し戻した後も中に残った）回数・戻した回数 */
  deep: number;
  respawn: number;
}

type BodyContact = { x: number; y: number; z: number; radius: number };

export class PropSystem {
  readonly props: Prop[] = [];
  readonly stats: PropStats = { steps: 0, awake: 0, maxSpeed: 0, deep: 0, respawn: 0 };
  private acc = 0;
  private readonly tmp: V3 = [0, 0, 0];
  private readonly tmp2: V3 = [0, 0, 0];

  /** 箱の物（積み木）：世界の当たり判定（AquariumWorld.dyn）に入れる。いま進めている箱は自分を含めない（exclude） */
  private readonly boxes: Prop[] = [];
  readonly fieldBodies = new Map<string, Prop>();
  private readonly supportLoads = new Map<Prop, { at: V3; force: number }[]>();
  private exclude: Prop | null = null;
  /**
   * カニ自身の当たり判定（体・脚）を進めている間 true（main が立てる）：鋏で挟んでいる箱を数えない。挟んだ板が体の下へ入り、
   * 自分の持つ板の上へ段差のように乗って浮いたまま歩けた（2026-12-02）。物どうし・物と地形の当たりは変えない。
   * 持ち上げられない物（Prop.anchored：岩・流木・柱）は挟んでいても数える
   */
  skipHeld = false;

  /**
   * 挟んでいる鋏で持ち上げられる物か：水中・空中の重さ（重さ × 重力）が、腕の力 × 持ち上げる力の割合 × 挟んでいる鋏の数 以下。
   * 持ち上げられない物は Prop.anchored（カニ自身の当たりに残す）
   */
  // 組み立て中も個々の物を把持・描画・支持面の問い合わせに残す。積分だけ合成剛体で行う。
  readonly assembly = new Map<Prop, Prop>();
  readonly compounds = new Map<Prop, (dt:number) => void>();

  liftable(pr: Prop, strength?: number): boolean {
    pr = this.assembly.get(pr) ?? pr;
    if (pr.fixed) return false;
    const level = this.world.waterLevelAt(...pr.p);
    const g = pr.field ? this.fieldGravity(pr) : lerp(PROP_TUNE.gAir, pr.spec.sinkG * PROP_TUNE.sink, smoothstep(level + pr.rm, level - pr.rm, pr.p[1]));
    const lift = strength === undefined ? propArmForce(pr.mass) * Math.max(1, pr.holders) : propArmForce(pr.mass, strength);
    return pr.mass * g <= lift * CLAW_TUNE.lift;
  }
  /** 箱の全体の外接箱（遠い点は箱を調べない） */
  private readonly bmin: V3 = [0, 0, 0];
  private readonly bmax: V3 = [0, 0, 0];
  private readonly sandPose = new WeakMap<Prop, { p: V3; q: Q4 }>();

  constructor(private readonly world: AquariumWorld, private readonly sandWake?: (min: V3, max: V3, moving?: Prop) => void) {
    world.dyn = this;
  }

  /** 動かない箱を置く（中心 p・半分の大きさ semi・向き yaw）。起きない・挟めない */
  addFixed(id: string, kind: PropKind, p: readonly number[], semi: readonly number[], yaw = 0): Prop {
    const pr = new Prop(id, kind, 1, [p[0], p[1], p[2]], yaw, { semi: [semi[0], semi[1], semi[2]] });
    pr.fixed = true;
    pr.awake = false;
    this.props.push(pr);
    this.boxes.push(pr);
    this.boxBounds();
    this.notifySand(pr);
    return pr;
  }

  /** 地面の上に置く（x, z、探し始める高さ y、向き、大きさ） */
  add(id: string, kind: PropKind, x: number, z: number, yFrom: number, scale = 1, yaw = 0): Prop {
    const spec = PROP_KIND[kind];
    const ground = this.world.contactSurfaceBelow(x, yFrom, z);
    const pr = new Prop(id, kind, scale, [x, ground + spec.semi[1] * scale + 0.01, z], yaw);
    this.props.push(pr);
    if (pr.box) {
      this.boxes.push(pr);
      this.boxBounds();
      this.notifySand(pr);
    }
    return pr;
  }

  addFieldBody(id: string, name: string, center: V3, semi: V3, field: FieldBodyShape, q?: Q4): Prop {
    const pr = new Prop(id, 'stone', 1, center, 0, { semi, mass: field.mass, name, field, q });
    pr.save = true;
    // 元の配置では砂に埋まっている面もある。最初の支持変化までは配置を保つ。
    pr.awake = field.buoyancy - field.absorption * field.wet > 1;
    pr.contact = !pr.awake;
    this.props.push(pr);
    this.boxes.push(pr);
    this.fieldBodies.set(id, pr);
    this.boxBounds();
    this.sandPose.set(pr, { p: [...pr.p], q: [...pr.q] });
    return pr;
  }

  /** 配置直後、砂や別の物体から離れている物は最初の刻みから落ちる。 */
  checkFieldSupports() {
    for (const pr of this.fieldBodies.values()) {
      if (pr.awake) continue;
      this.exclude = pr;
      const samples = pr.samples;
      pr.contact = false;
      for (let k = 0; k < samples.length; k += 3) {
        const [x, y, z] = this.toWorld(pr, [samples[k], samples[k + 1], samples[k + 2]]);
        if (y > pr.p[1]) continue;
        const below = Math.min(this.world.staticContactSolid(x, y - 0.035, z), this.dist(x, y - 0.035, z));
        if (below < 0.018 && Math.min(this.world.staticContactSolid(x, y + 0.025, z), this.dist(x, y + 0.025, z)) > below + 0.012) {
          pr.contact = true;
          break;
        }
      }
      this.exclude = null;
      if (!pr.contact) pr.wake();
    }
  }

  supportLoad(pr: Prop, at: V3, force: number) {
    pr = this.assembly.get(pr) ?? pr;
    if (!pr.field?.hydro || force <= 0) return;
    let loads = this.supportLoads.get(pr);
    if (!loads) this.supportLoads.set(pr, loads = []);
    loads.push({ at, force });
    pr.wake();
  }

  /** 近くの物が実際に接している面に、物の水中・空中の重さを掛ける。 */
  private collectSupportLoads() {
    const at: V3 = [0, 0, 0];
    const surfaces = this.compounds.size ? [...this.fieldBodies.values(),...this.compounds.keys()] : this.fieldBodies.values();
    for (const pr of surfaces) {
      if (!pr.field?.hydro || this.assembly.has(pr)) continue;
      for (const other of this.props) {
        if (other === pr || this.assembly.get(other) === pr || other.fixed || other.held || other.p[1] <= pr.p[1] ||
            Math.hypot(other.p[0] - pr.p[0], other.p[1] - pr.p[1], other.p[2] - pr.p[2]) > pr.rb + other.rb * 1.75 + 0.06) continue;
        const y = this.lowest(other);
        const d = surfaceDist(pr, other.p[0], y + 0.015, other.p[2]);
        if (d < -0.1 || d > 0.05 || surfaceDist(pr, other.p[0], y + 0.055, other.p[2]) <= d + 0.015) continue;
        at.splice(0, 3, other.p[0], y, other.p[2]);
        if (this.world.staticContactSolid(...at) < 0.025) continue;
        const level = this.world.waterLevelAt(...other.p);
        const g = other.field ? this.fieldGravity(other) : lerp(PROP_TUNE.gAir, other.spec.sinkG * PROP_TUNE.sink, smoothstep(level + other.rm, level - other.rm, other.p[1]));
        this.supportLoad(pr, [...at], other.mass * g);
      }
    }
  }

  toLocal(pr: Prop, xyz: readonly number[], out: V3 = [0, 0, 0]): V3 {
    return qinv(pr.q, xyz[0] - pr.p[0], xyz[1] - pr.p[1], xyz[2] - pr.p[2], out);
  }

  fieldDist(x: number, y: number, z: number, material?: FieldBodyPhysics['material'], includeHeld = false, climbing = false): number {
    let d = Infinity;
    for (const pr of this.fieldBodies.values()) {
      if (replaced(pr.id) || (climbing && customClimb(pr.id))) continue;
      if (pr === this.exclude || (!includeHeld && this.skipHeld && pr.held && !pr.anchored) || (material && pr.field!.material !== material)) continue;
      const dx = x - pr.p[0], dy = y - pr.p[1], dz = z - pr.p[2];
      const bound = Math.sqrt(dx*dx + dy*dy + dz*dz) - pr.rb;
      if (bound > 0.5 || (bound > 0 && bound > d)) d = Math.min(d, bound);
      else d = Math.min(d, this.boundedSd(pr, dx, dy, dz, d));
    }
    return d;
  }

  /** 外接箱は既知の距離を縮められない候補の除外だけに使う。 */
  private boundedSd(pr: Prop, dx: number, dy: number, dz: number, best: number): number {
    const l = qinv(pr.q, dx, dy, dz, this.tmpL);
    if (pr.field) {
      const b = Math.max(Math.abs(l[0]) - pr.semi[0], Math.abs(l[1]) - pr.semi[1], Math.abs(l[2]) - pr.semi[2]);
      if (b > 0 && b >= best) return Infinity;
    }
    return propSd(pr, l[0], l[1], l[2]);
  }

  /** その点を支えている可動の面（付着物・乗っているカニで共用）。 */
  fieldAt(p: readonly number[], tolerance: number, hydroTolerance = tolerance): Prop | null {
    let best: Prop | null = null, bd = Math.max(tolerance, hydroTolerance);
    for (const pr of this.fieldBodies.values()) {
      if ((this.skipHeld && pr.held && !pr.anchored) || Math.hypot(p[0] - pr.p[0], p[1] - pr.p[1], p[2] - pr.p[2]) > pr.rb + bd) continue;
      const d = Math.abs(propSd(pr, ...this.toLocal(pr, p, this.tmpL)));
      if (d < Math.min(bd, pr.field?.hydro ? hydroTolerance : tolerance)) { best = pr; bd = d; }
    }
    return best;
  }

  private fieldExtent(pr: Prop, q: Q4): V3 {
    const [a, b, c] = pr.semi;
    const x = qrot(q, a, 0, 0), y = qrot(q, 0, b, 0), z = qrot(q, 0, 0, c);
    return [
      Math.abs(x[0]) + Math.abs(y[0]) + Math.abs(z[0]),
      Math.abs(x[1]) + Math.abs(y[1]) + Math.abs(z[1]),
      Math.abs(x[2]) + Math.abs(y[2]) + Math.abs(z[2]),
    ];
  }

  private wakeBox(min: readonly number[], max: readonly number[], skip?: Prop, margin = 0.15) {
    for (const pr of this.props) {
      if (pr === skip || pr.awake || pr.fixed) continue;
      const [x, y, z] = pr.p, r = pr.rb + margin;
      if (x + r < min[0] || x - r > max[0] || y + r < min[1] || y - r > max[1] || z + r < min[2] || z - r > max[2]) continue;
      if (pr.field && this.fieldExtent(pr, pr.q).some((e, k) => pr.p[k] + e + margin < min[k] || pr.p[k] - e - margin > max[k])) continue;
      pr.wake();
    }
  }

  /** 箱の全体の外接箱を作り直す（動いた後） */
  private boxBounds() {
    this.bmin.fill(Infinity);
    this.bmax.fill(-Infinity);
    for (const b of this.boxes) {
      const r = b.field ? b.rb : Math.hypot(...b.semi);
      for (let i = 0; i < 3; i++) {
        this.bmin[i] = Math.min(this.bmin[i], b.p[i] - r);
        this.bmax[i] = Math.max(this.bmax[i], b.p[i] + r);
      }
    }
  }

  private notifySand(pr: Prop, removed = false) {
    if (!pr.box) return;
    const old = this.sandPose.get(pr), p = pr.p, q = pr.q;
    if (old && !removed && Math.hypot(p[0] - old.p[0], p[1] - old.p[1], p[2] - old.p[2]) + pr.rb * Math.min(
      Math.hypot(q[0] - old.q[0], q[1] - old.q[1], q[2] - old.q[2], q[3] - old.q[3]),
      Math.hypot(q[0] + old.q[0], q[1] + old.q[1], q[2] + old.q[2], q[3] + old.q[3]),
    ) * 2 < 0.02) return;
    // 離れた所へ置き直した場合も、移動の両端の近傍だけを起こす。
    const wake = ([x, y, z]: V3, rotation: Q4, moving?: Prop) => {
      const [a, b, c] = pr.field ? this.fieldExtent(pr, rotation) : [pr.rb, pr.rb, pr.rb];
      const min: V3 = [x - a, y - b, z - c], max: V3 = [x + a, y + b, z + c];
      this.wakeBox(min, max, pr);
      this.sandWake?.(min, max, moving);
    };
    if (old) wake(old.p, old.q);
    if (removed) this.sandPose.delete(pr);
    else {
      wake(p, q, pr.field && old ? pr : undefined);
      this.sandPose.set(pr, { p: [...p], q: [...q] });
    }
  }

  /** 箱（積み木）までの距離（AquariumWorld.contactSolid が使う：カニ・小石・生き物が箱に乗る・ぶつかる）。exclude の箱は除く */
  /**
   * 動かせる箱だけへの距離（石の床は数えない）。ハサミ集中モードでカニが寄る先に積み木があるか。
   * 上面が minTop より低い箱（平たい石・寝た棒：カニは上に乗る・またぐ。体で横から押さない）は数えない
   */
  movableDist(x: number, y: number, z: number, minTop = -Infinity, minMass = 0): number {
    let d = 1e3;
    for (const b of this.boxes) {
      if (b.fixed || b.mass < minMass) continue;
      const [qx, qy, qz, qw] = b.q;
      const ext = Math.abs(2 * (qx * qy + qz * qw)) * b.semi[0] + Math.abs(1 - 2 * (qx * qx + qz * qz)) * b.semi[1] + Math.abs(2 * (qy * qz - qx * qw)) * b.semi[2];
      if (b.p[1] + ext < minTop) continue;
      const dx = x - b.p[0], dy = y - b.p[1], dz = z - b.p[2];
      if (Math.hypot(dx, dy, dz) - b.rb * 1.75 > d) continue;
      const l = qinv(b.q, dx, dy, dz, this.tmpL);
      d = Math.min(d, propSd(b, l[0], l[1], l[2]));
    }
    return d;
  }

  dist(x: number, y: number, z: number, includeHeld = false, limit = 1e3): number {
    const margin = Math.max(0, limit), lo = this.bmin, hi = this.bmax;
    if (x < lo[0] - margin || x > hi[0] + margin || y < lo[1] - margin || y > hi[1] + margin || z < lo[2] - margin || z > hi[2] + margin) return limit;
    let d = limit;
    for (const b of this.boxes) {
      if (replaced(b.id) || b === this.exclude || (!includeHeld && this.skipHeld && b.held && !b.anchored)) continue;
      const dx = x - b.p[0], dy = y - b.p[1], dz = z - b.p[2];
      const reach = (b.field ? b.rb : b.rb * 1.75) + Math.max(0, d);
      if (dx*dx + dy*dy + dz*dz > reach*reach) continue;
      d = Math.min(d, this.boundedSd(b, dx, dy, dz, d));
    }
    return d;
  }

  /** 下向き探索が手前の箱を飛び越えないよう、箱の範囲までの下限を返す。 */
  sandDist(x: number, y: number, z: number): number {
    if (!this.boxes.length) return Infinity;
    const lo = this.bmin, hi = this.bmax;
    const d = Math.max(lo[0] - x, x - hi[0], lo[1] - y, y - hi[1], lo[2] - z, z - hi[2]);
    return d > 0.5 ? d : this.dist(x, y, z, true);
  }

  /** いちばん近い箱と、その外向きの法線（世界）。exclude の箱は除く */
  private nearestBox(x: number, y: number, z: number, n: V3): Prop | null {
    let best: Prop | null = null, bd = Infinity;
    for (const b of this.boxes) {
      if (b === this.exclude || this.assembly.get(b) === this.exclude) continue;
      const d = this.boundedSd(b, x - b.p[0], y - b.p[1], z - b.p[2], bd);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best) {
      const l = qinv(best.q, x - best.p[0], y - best.p[1], z - best.p[2], this.tmpL);
      propNormalLocal(best, l[0], l[1], l[2], this.tmpN);
      qrot(best.q, this.tmpN[0], this.tmpN[1], this.tmpN[2], n);
    }
    return best;
  }

  private readonly tmpL: V3 = [0, 0, 0];
  private readonly tmpN: V3 = [0, 0, 0];

  /** 動かない物 + 箱（skip の箱を除く）までの距離（集中モードの鋏の目標が地形・箱に入らない） */
  solidSkip(x: number, y: number, z: number, skip: Prop | null): number {
    const ex = this.exclude;
    this.exclude = skip && skip.box ? skip : null;
    const fixed = this.world.staticContactSolid(x, y, z);
    const d = this.dist(x, y, z, false, fixed);
    this.exclude = ex;
    return d;
  }

  /** 真下へ探った最初の上面（地形・箱。skip の箱は除く：挟んでいる箱の上へ鋏が上っていかない） */
  /** 地形（と動かない箱：石の床）だけの面の高さ。動かせる箱は数えない（ハサミ集中モードの段を越える判定） */
  terrainBelow(x: number, yFrom: number, z: number): number {
    return this.surfaceBelow(x, yFrom, z, this.boxes.filter((b) => !b.fixed));
  }

  surfaceBelow(x: number, yFrom: number, z: number, skip: readonly (Prop | null)[]): number {
    const sk = skip.filter((p): p is Prop => !!p && p.box);
    const f = (py: number) => {
      let d = this.world.staticContactSolid(x, py, z);
      if (py > this.bmin[1] - 0.5 && py < this.bmax[1] + 0.5) {
        for (const b of this.boxes) {
          if (sk.includes(b)) continue;
          const l = qinv(b.q, x - b.p[0], py - b.p[1], z - b.p[2], this.tmpL);
          d = Math.min(d, propSd(b, l[0], l[1], l[2]));
        }
      }
      return d;
    };
    let py = yFrom;
    for (let i = 0; i < 60; i++) {
      const d = f(py);
      if (d < 0.006) return py;
      py -= Math.max(d * 0.9, 0.01);
      if (py < ROOM.minY) return ROOM.minY;
    }
    return py;
  }

  /** 物のいちばん低い所の高さ（世界） */
  lowest(pr: Prop): number {
    const s = support(pr, 0, -1, 0);
    return pr.p[1] + s[1];
  }

  private readonly shedTargets = new WeakMap<Prop, V3>();

  /** 脱皮完了時のみ。現在の姿勢から近い空間へ殻だけを少しずつ寄せ、重なりが解けたら通常物理へ渡す。 */
  settleShed(pr: Prop, crab: CrabController, dt: number): boolean {
    const clear = (x: number, y: number, z: number) => {
      if (Math.hypot(x-crab.x, y-crab.y-crab.radius, z-crab.z) < crab.radius + pr.rm*0.9) return false;
      if (this.world.contactSolid(x, y, z) < 0) return false;
      for (const dir of PROBE_DIRS) {
        const o = support(pr, ...dir, this.tmp2);
        if (this.world.contactSolid(x+o[0], y+o[1], z+o[2]) < -0.003) return false;
      }
      const n = this.world.contactNormal(x,y,z);
      const o = support(pr, -n[0], -n[1], -n[2], this.tmp2);
      if (this.world.contactSolid(x+o[0], y+o[1], z+o[2]) < -0.003) return false;
      return this.props.every(other => other.box ? surfaceDist(other,x,y,z) >= pr.rm*0.9 :
        Math.hypot(x-other.p[0],y-other.p[1],z-other.p[2]) >= pr.rm+other.rm);
    };
    const [x,y,z] = pr.p;
    if (clear(x,y,z)) {
      this.shedTargets.delete(pr);
      this.props.push(pr);
      pr.wake();
      return true;
    }
    const moveToward = (goal: V3) => {
      const dx = goal[0] - x, dy = goal[1] - y, dz = goal[2] - z;
      const k = Math.min(1, dt * Math.max(0.35, pr.rb * 2) / Math.max(1e-6, Math.hypot(dx, dy, dz)));
      pr.p[0] += dx * k; pr.p[1] += dy * k; pr.p[2] += dz * k;
    };
    const goal = this.shedTargets.get(pr);
    if (goal && clear(...goal)) {
      moveToward(goal);
      return false;
    }
    // 体がまだ近い場合は前方を優先。押し出す相手に力を加えない。
    const yaw = Math.atan2(x-crab.x,z-crab.z);
    for (let ring = 1; ring <= 10; ring++) {
      const r = ring * Math.max(0.04, pr.rm * 0.4);
      for (const elevation of [0, Math.PI/4, Math.PI/2]) {
        for (let i = 0; i < (elevation === Math.PI/2 ? 1 : 8); i++) {
          const az = yaw + i*Math.PI/4, dx = Math.sin(az)*Math.cos(elevation), dz = Math.cos(az)*Math.cos(elevation), dy = Math.sin(elevation);
          const goal: V3 = [x + dx*r, y + dy*r, z + dz*r];
          if (!clear(...goal)) continue;
          this.shedTargets.set(pr, goal);
          moveToward(goal);
          return false;
        }
      }
    }
    return false;
  }

  /** 物を取り除く（食べ終えた） */
  remove(pr: Prop) {
    const k = this.props.indexOf(pr);
    if (k >= 0) this.props.splice(k, 1);
    const kb = this.boxes.indexOf(pr);
    if (kb >= 0) {
      this.notifySand(pr, true);
      this.boxes.splice(kb, 1);
      this.boxBounds();
    }
    this.fieldBodies.delete(pr.id);
    pr.held = false;
    pr.holders = 0;
    pr.awake = false;
  }

  /** 置いた所へ戻す（自動検証・水槽の外へ出てしまったとき） */
  reset(pr: Prop) {
    pr.p.splice(0, 3, ...pr.home);
    pr.q.splice(0, 4, ...pr.homeQ);
    pr.v.fill(0);
    pr.w.fill(0);
    pr.held = false;
    pr.holders = 0;
    pr.lostT = 0;
    pr.wake();
    if (pr.box) {
      this.boxBounds();
      this.notifySand(pr);
    }
  }

  /** 位置と向きを直接置く（保存から戻す・検証エリアを並べ直す）。眠らせずに起こす */
  place(pr: Prop, p: readonly number[], q: readonly number[]) {
    pr.p.splice(0, 3, p[0], p[1], p[2]);
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    pr.q.splice(0, 4, q[0] / l, q[1] / l, q[2] / l, q[3] / l);
    pr.v.fill(0);
    pr.w.fill(0);
    pr.lostT = 0;
    pr.wake();
    if (pr.box) {
      this.boxBounds();
      this.notifySand(pr);
    }
  }

  /**
   * 剛体の物（箱・円柱）を d だけ動かす（物の外から引く：チューブの長さなど。2026-12-05）。maxStep ずつに分け、1 歩ごとに表面の点が
   * 動かない物（地形・ガラス・管・家具）へ入っていれば外へ押し戻す（並進だけ）。ガラス・管の中へ押し込まない。返り値 = 実際に動いた量
   */
  moveSafe(pr: Prop, d: readonly number[]): number {
    const L = Math.hypot(d[0], d[1], d[2]);
    if (L < 1e-6) return 0;
    const n = Math.min(400, Math.ceil(L / PROP_TUNE.maxStep)), p = pr.p, p0 = [p[0], p[1], p[2]];
    const nn: V3 = [0, 0, 0], r: V3 = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      p[0] += d[0] / n; p[1] += d[1] / n; p[2] += d[2] / n;
      if (!pr.box) continue;
      for (let it = 0; it < 4; it++) {
        let deep = 0, nx = 0, ny = 0, nz = 0;
        const SM = pr.samples;
        for (let k = 0; k < SM.length; k += 3) {
          qrot(pr.q, SM[k], SM[k + 1], SM[k + 2], r);
          const dd = this.world.staticContactSolid(p[0] + r[0], p[1] + r[1], p[2] + r[2]);
          if (dd >= SKIN || SKIN - dd <= deep) continue;
          deep = SKIN - dd;
          const e = 0.02, x = p[0] + r[0], y = p[1] + r[1], z = p[2] + r[2], W = this.world;
          nn[0] = W.staticContactSolid(x + e, y, z) - W.staticContactSolid(x - e, y, z);
          nn[1] = W.staticContactSolid(x, y + e, z) - W.staticContactSolid(x, y - e, z);
          nn[2] = W.staticContactSolid(x, y, z + e) - W.staticContactSolid(x, y, z - e);
          const l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
          nx = nn[0] / l; ny = nn[1] / l; nz = nn[2] / l;
        }
        if (deep <= 0) break;
        p[0] += nx * deep; p[1] += ny * deep; p[2] += nz * deep;
      }
    }
    pr.wake();
    if (pr.box) this.boxBounds();
    return Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]);
  }

  /** 近くの物を起こす（カニが触れた・掘った・盛った所） */
  wakeNear(x: number, y: number, z: number, r: number) {
    for (const pr of this.props) if (!pr.awake && Math.hypot(pr.p[0] - x, pr.p[1] - y, pr.p[2] - z) < r + pr.rb) pr.wake();
  }

  /**
   * 時間を進める。holds：挟んでいる物（右・左の鋏。別々の物）と、つかみ点（物の座標）、鋏の構えの位置の前・今のフレームの値（刻みの間は補間）。
   * 返り値：holds と同じ順に、挟んでいる物にばねがかけた力（世界。刻みで平均）と、ばねの伸び（最後の刻み）
   */
  updateMany(
    dt: number,
    crab: { x: number; y: number; z: number; radius: number; speed: number },
    holds: readonly HoldReq[],
    tips: readonly ClawTip[] = [],
    partners: BodyContact[] = [],
    helper?: BodyContact,
  ): HoldRes[] {
    const bodies = [crab, ...partners];
    if (helper) bodies.push(helper);
    if (this.compounds.size) {
      for (const body of this.compounds.keys()) body.holders = 0;
      for (const h of holds) {
        const body = this.assembly.get(h.prop);
        if (body) body.holders++;
      }
      holds = holds.map(h => {
        const body = this.assembly.get(h.prop);
        if (!body) return h;
        h.prop.anchored = !this.liftable(body);
        return {...h, prop:body, local:this.toLocal(body,this.toWorld(h.prop,h.local)), rel:null};
      });
    }
    const out: HoldRes[] = holds.map(() => ({ force: [0, 0, 0] as V3, stretch: 0, slide: 0 }));
    // 同じ物を 2 本の鋏で挟むこともある（両方のハサミで持つ）。その物の刻みの中で両方のばねを掛ける
    const byProp = new Map<Prop, number[]>();
    holds.forEach((h, i) => {
      const a = byProp.get(h.prop);
      if (a) a.push(i);
      else byProp.set(h.prop, [i]);
    });
    const w = this.world;
    // 砂流による移動・除去も含めて、形が変わった範囲だけ起こす。
    const changed = w.dig.takeChanged();
    if (changed) this.wakeBox(changed.min, changed.max, undefined, 0.45);
    for (const crab of bodies) for (const pr of this.props) {
      if (pr.awake || pr.fixed) continue;
      const cy = crab.y + crab.radius;
      const d = Math.hypot(pr.p[0] - crab.x, pr.p[1] - cy, pr.p[2] - crab.z);
      // （箱は面までの距離で：体が押すのは面から 1.2 cm の所から。外接球で測ると、平たい石の横に立っているだけで毎フレーム起きて
      //   重かった（検証エリアの出発点で 2 枚 × 約 1.8 ms））
      if (!pr.field && (pr.box ? d < crab.radius + pr.rb + 0.12 && surfaceDist(pr, crab.x, cy, crab.z) < crab.radius + 0.05 : d < crab.radius + pr.rb + 0.12)) pr.wake();
      // 開いた鋏の先が触れそう
      else for (const t of tips) if (t.skip !== pr && Math.hypot(pr.p[0] - t.p[0], pr.p[1] - t.p[1], pr.p[2] - t.p[2]) < pr.rb + t.r + 0.03 && (!pr.field || surfaceDist(pr, t.p[0], t.p[1], t.p[2]) < t.r)) pr.wake();
    }
    for (const [prop, indices] of byProp) {
      prop.wake();
      // When bodies differ, sum the actual arms, including growth and leverage.
      const strength = partners.length || helper ? indices.reduce((n, i) => n + (holds[i].armStrength ?? 1), 0) : undefined;
      prop.anchored = !this.liftable(prop, strength);
    }
    // 水流（AquaCurrent：エアレーションの上昇流・滝の着水点）：眠っている軽い物は、流れの抵抗が摩擦に勝つ所で起こす（0.5 秒ごと）。
    // 抵抗 = 水の抵抗 × 流れの速さ、摩擦 = 摩擦の係数 × 沈む強さ（重い石・エアストーン自身は起きない＝毎回起きて眠るを繰り返さない）
    this.curWakeT -= dt;
    this.wetT += dt;
    if (this.wetT >= 0.5) {
      for (const pr of this.fieldBodies.values()) {
        if (pr.awake || !pr.field!.absorption) continue;
        const s = this.submerged(pr, w.waterLevelAt(...pr.p));
        pr.field!.wet = lerp(pr.field!.wet, s, 1 - Math.exp(-this.wetT / 75));
        const g = this.fieldGravity(pr, s);
        if (g < -0.12 || (!pr.contact && g > 0.12)) pr.wake();
      }
      this.wetT = 0;
    }
    if (this.curWakeT <= 0 && anyCurrent()) {
      this.curWakeT = 0.5;
      for (const pr of this.props) {
        if (pr.awake || pr.fixed || pr.held || pr.field && !pr.field.hydro) continue;
        const c = currentAt(pr.p[0], pr.p[1], pr.p[2], this.curTmp), S = pr.spec;
        const g = pr.field ? Math.abs(this.fieldGravity(pr)) : S.sinkG * PROP_TUNE.sink;
        if (Math.hypot(c[0], c[1], c[2]) * S.drag * PROP_TUNE.drag > Math.max(0.02, S.mu * PROP_TUNE.mu * g * 0.8)) pr.wake();
      }
    }
    // 動いている箱の上・横の箱も起こす（下の箱を引き抜いたら上の箱が落ちる）
    // （止まりかけている箱は起こさない：眠った箱と起きている箱が互いに起こし合って、いつまでも眠れない）
    for (const a of this.boxes) {
      if (!a.awake || (!a.held && Math.hypot(a.v[0], a.v[1], a.v[2]) < 0.03 && Math.hypot(a.w[0], a.w[1], a.w[2]) < 0.2)) continue;
      for (const b of this.boxes) if (!b.awake && !a.field && !b.field && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < a.rb + b.rb + 0.03) b.wake();
    }
    if (dt <= 0) {
      this.supportLoads.clear();
      return out;
    }
    this.collectSupportLoads();
    this.acc = Math.min(this.acc + dt, 0.05);
    let n = 0;
    const total = Math.max(1, Math.floor(this.acc / SUB));
    const moving = this.compounds.size ? this.props.concat([...this.compounds.keys()]) : this.props;
    while (this.acc >= SUB) {
      this.acc -= SUB;
      n++;
      const f = n / total;
      for (const pr of moving) {
        if (!pr.awake || this.assembly.has(pr) || pr.carrier) continue;
        const his = byProp.get(pr);
        if(pr.field?.peel){
          if(!his){pr.awake=false;continue;}
          pr.field.peel=false;
        }
        const hs: HoldStep[] | null = his
          ? his.map((i) => {
            const h = holds[i];
            return {
              a: [lerp(h.a0[0], h.a1[0], f), lerp(h.a0[1], h.a1[1], f), lerp(h.a0[2], h.a1[2], f)] as V3,
              av: [(h.a1[0] - h.a0[0]) / dt, (h.a1[1] - h.a0[1]) / dt, (h.a1[2] - h.a0[2]) / dt] as V3,
              req: h,
              out: out[i],
            };
          })
          : null;
        if (pr.box) this.stepBox(pr, SUB, hs, bodies, tips);
        else this.stepProp(pr, SUB, hs, bodies, tips);
        this.compounds.get(pr)?.(SUB);
      }
      this.collideProps();
      if (this.boxes.length) this.boxBounds();
      this.stats.steps++;
    }
    if (n > 0) for (const o of out) for (let i = 0; i < 3; i++) o.force[i] /= n;
    if (n > 0) for (const b of this.boxes) if (b.awake) this.notifySand(b);
    this.afterStep(dt);
    this.supportLoads.clear();
    return out;
  }

  /**
   * 時間を進める（挟んでいる物は 1 つ）。hold：挟んでいる物と、つかみ点（物の座標）、鋏の構えの位置の前・今のフレームの値。
   * 返り値：挟んでいる物にばねがかけた力（世界。刻みで平均）と、ばねの伸び（最後の刻み）
   */
  update(
    dt: number,
    crab: { x: number; y: number; z: number; radius: number; speed: number },
    hold: HoldReq | null,
  ): HoldRes {
    const r = this.updateMany(dt, crab, hold ? [hold] : []);
    return r[0] ?? { force: [0, 0, 0], stretch: 0, slide: 0 };
  }

  /**
   * 鋏のばね 1 本（つかみ点にかける力を f に書く）。腕の力（arm：従来の握る力の上限）で頭打ちにし、さらに握る強さで支えられる
   * 摩擦（arm × gripFriction）を越えた分は、つかみ点が鋏の方へ滑る（物の表面に沿って。強く握れば滑らない）。
   * r = つかみ点（中心からの世界の向き）、vp = つかみ点の速さ、mEff = つかみ点で感じる重さ（減衰に使う）
   */
  private spring(pr: Prop, h: HoldStep, r: V3, vp: V3, mEff: number, dt: number, f: V3) {
    const a = h.a, gx = pr.p[0] + r[0], gy = pr.p[1] + r[1], gz = pr.p[2] + r[2];
    const ex = a[0] - gx, ey = a[1] - gy, ez = a[2] - gz;
    // 腕の力：軽い物（小石・貝殻）は小さく持てるので余裕がある（跳んだ瞬間に引っ張られても落とさない）。重い石（0.8 以上）は GRIP_FORCE のまま
    // （成長：握る力・運ぶ力の倍率 GROWTH_MUL.grip）
    const arm = propArmForce(pr.mass, h.req.armStrength);
    clawSpring(ex, ey, ez, h.av[0] - vp[0], h.av[1] - vp[1], h.av[2] - vp[2], mEff, arm, f);
    // 持ち上げる力：上向きの力は腕の力 × lift まで（挟めても持ち上がらない重い物を、腕の力とは別に決める）
    if (f[1] > arm * CLAW_TUNE.lift) f[1] = arm * CLAW_TUNE.lift;
    const fl = Math.hypot(f[0], f[1], f[2]);
    const cap = arm * Math.min(1.6, gripFriction(h.req.grip ?? 1) * CLAW_TUNE.grip * (h.req.gripCapacity ?? 1));
    if (fl > cap && fl > 1e-6) {
      const k = cap / fl;
      f[0] *= k; f[1] *= k; f[2] *= k;
      // 滑る：つかみ点を、構えにいちばん近い表面の点へ寄せる（越えた分が大きいほど速く）
      const L = h.req.local, t = surfaceLocal(pr, a[0], a[1], a[2]);
      const s = Math.min(1, (fl / cap - 1) * 6 * dt + 0.5 * dt);
      const ox = L[0], oy = L[1], oz = L[2];
      L[0] += (t[0] - L[0]) * s;
      L[1] += (t[1] - L[1]) * s;
      L[2] += (t[2] - L[2]) * s;
      // 表面へ戻し、少し内側へ（aimAt と同じ）
      const w = qrot(pr.q, L[0], L[1], L[2]);
      const sl = surfaceLocal(pr, pr.p[0] + w[0], pr.p[1] + w[1], pr.p[2] + w[2]);
      const kk = Math.max(0, 1 - 0.006 / (Math.hypot(sl[0], sl[1], sl[2]) || 1));
      L[0] = sl[0] * kk; L[1] = sl[1] * kk; L[2] = sl[2] * kk;
      h.out.slide += Math.hypot(L[0] - ox, L[1] - oy, L[2] - oz);
    }
    h.out.force[0] += f[0];
    h.out.force[1] += f[1];
    h.out.force[2] += f[2];
    h.out.stretch = Math.hypot(ex, ey, ez);
  }

  /**
   * 1 本で挟んでいる間、鋏と一緒に回す角速度（世界）：挟んだときの向き（rel）を鋏の向き（qc）に保つ。強く握るほど強く、
   * 重い物ほど弱い（握る力で回しきれない）。返り値は混ぜる重み（0 = 回さない：ぶら下がる・引きずる従来の動き）
   */
  private holdSpin(pr: Prop, h: HoldStep, wt: V3): number {
    const qc = h.req.qc, rel = h.req.rel;
    if (!qc || !rel) return 0;
    const g = clamp(h.req.grip ?? 1, 0, 1);
    // （面に触れている間は弱める：置いた物が面に沿って平らに落ち着く）
    const k = smoothstep(0.2, 0.85, g) * clamp(1.45 - pr.mass / 0.55, 0, 1) * (pr.contact ? 0.6 : 1);
    if (k <= 0) return 0;
    const tq = qmul(qc, rel);
    const e = qmul(tq, qconj(pr.q));
    const sg = e[3] < 0 ? -1 : 1;
    // （箱は慣性で回るので強め：片側の面を挟んで持った積み木が、重さで 5° ほどしか傾かない）
    const kr = pr.box ? 30 : 12;
    wt[0] = 2 * sg * e[0] * kr;
    wt[1] = 2 * sg * e[1] * kr;
    wt[2] = 2 * sg * e[2] * kr;
    return k;
  }

  private curWakeT = 0;
  private readonly curTmp: V3 = [0, 0, 0];

  /**
   * 水の抵抗：物の速さを水の速さ（AquaCurrent の局所的な流れ。無ければ 0）へ寄せる。kd = 抵抗で残る割合、s = 水中の割合。
   * 軽く抵抗の大きい物（水草・貝殻）ほど流れに乗り、重い物（石・エアストーン）はほとんど動かない
   */
  private dragToWater(p: V3, v: V3, kd: number, s: number) {
    if (s > 0.02 && anyCurrent()) {
      const c = currentAt(p[0], p[1], p[2], this.curTmp);
      const cx = c[0] * s, cy = c[1] * s, cz = c[2] * s;
      v[0] = cx + (v[0] - cx) * kd; v[1] = cy + (v[1] - cy) * kd; v[2] = cz + (v[2] - cz) * kd;
    } else {
      v[0] *= kd; v[1] *= kd; v[2] *= kd;
    }
  }

  /** 刻みを進めた後：止まった物を眠らせる・水槽の外や固体の中へ迷い込んだ物を置いた所へ戻す */
  private afterStep(dt: number) {
    const w = this.world;
    let awake = 0;
    for (const pr of this.props) {
      if (!pr.awake) continue;
      awake++;
      const sp = Math.hypot(pr.v[0], pr.v[1], pr.v[2]);
      this.stats.maxSpeed = Math.max(this.stats.maxSpeed, sp);
      if (!pr.held && (pr.contact || !!pr.field && Math.abs(this.fieldGravity(pr)) < 0.12) && sp < PROP_TUNE.restSpeed && Math.hypot(pr.w[0], pr.w[1], pr.w[2]) < PROP_TUNE.restSpin) pr.restT += dt;
      else pr.restT = 0;
      if (pr.restT > PROP_TUNE.restT) {
        pr.awake = false;
        pr.v.fill(0);
        pr.w.fill(0);
      }
      // （箱は自分を当たりに含めない：地形・ガラス・ほかの箱の中に入ったか）
      this.exclude = pr;
      const lost = !Number.isFinite(pr.p[0] + pr.p[1] + pr.p[2] + pr.q[0] + pr.q[1] + pr.q[2] + pr.q[3]) || (!pr.field && pr.kind !== 'pellet' && w.regionAt(pr.p[0], pr.p[1], pr.p[2]) !== 'tank') || (!pr.field && w.contactSolid(pr.p[0], pr.p[1], pr.p[2]) < -pr.rm);
      this.exclude = null;
      pr.lostT = lost && !pr.held ? pr.lostT + dt : 0;
      if (pr.lostT > 1.5) {
        this.stats.respawn++;
        this.reset(pr);
      }
    }
    this.stats.awake = awake;
  }

  /** 1 刻み（楕円体の物）。挟んでいれば、ばねの力（物にかけた力）と伸びを hs の out へ足す */
  private stepProp(pr: Prop, dt: number, hs: HoldStep[] | null, bodies: readonly BodyContact[], tips: readonly ClawTip[]) {
    const w = this.world, S = pr.spec;
    const p = pr.p, v = pr.v;
    const anchor = hs !== null && hs.length > 0;
    // 水中かどうか（中心と水面の高さで連続的に）
    const level = w.waterLevelAt(p[0], p[1], p[2]);
    const s = smoothstep(level + pr.rm, level - pr.rm, p[1]);
    const g = lerp(PROP_TUNE.gAir, S.sinkG * PROP_TUNE.sink, s);
    v[1] -= g * dt;
    // 水の抵抗（空気中は弱い）
    const kd = Math.exp(-dt * lerp(0.15, S.drag * PROP_TUNE.drag, s));
    this.dragToWater(p, v, kd, s);
    if (hs && hs.length) {
      // 向きの目標の角速度（ぶら下がる・引きずる + 1 本で強く握っている間は鋏と一緒に回る）
      const wt: V3 = [0, 0, 0];
      let any = false;
      for (const h of hs) {
        const local = h.req.local;
        // つかみ点（世界）とその速さ
        const r = qrot(pr.q, local[0], local[1], local[2], this.tmp);
        const wx = pr.w;
        const vp: V3 = [v[0] + wx[1] * r[2] - wx[2] * r[1], v[1] + wx[2] * r[0] - wx[0] * r[2], v[2] + wx[0] * r[1] - wx[1] * r[0]];
        this.spring(pr, h, r, vp, pr.mass, dt, this.tmp2);
        const fx = this.tmp2[0], fy = this.tmp2[1], fz = this.tmp2[2];
        v[0] += (fx / pr.mass) * dt;
        v[1] += (fy / pr.mass) * dt;
        v[2] += (fz / pr.mass) * dt;
        // 向き：つかみ点（中心から r）が力の向きへ来るよう回す（ぶら下がる・引きずると傾く。両方で持つと 2 点が引く向きへ並ぶ）
        const fn = Math.hypot(fx, fy, fz), rn = Math.hypot(r[0], r[1], r[2]);
        if (fn > 1e-4 && rn > 1e-4) {
          const ux = r[0] / rn, uy = r[1] / rn, uz = r[2] / rn, tx = fx / fn, ty = fy / fn, tz = fz / fn;
          // 床の上を引きずっている間は弱める（重い石が大きく傾いて砂へ食い込まない）
          const kk = 9 * clamp(fn / (pr.mass * Math.max(g, 1)), 0.2, 1.5) * (pr.contact ? 0.35 : 1);
          wt[0] += (uy * tz - uz * ty) * kk;
          wt[1] += (uz * tx - ux * tz) * kk;
          wt[2] += (ux * ty - uy * tx) * kk;
          any = true;
        }
      }
      // 1 本で強く握っている：鋏と一緒に回る（ぶら下がる動きと混ぜる）
      if (hs.length === 1) {
        const ws: V3 = [0, 0, 0];
        const k = this.holdSpin(pr, hs[0], ws);
        if (k > 0) {
          for (let i = 0; i < 3; i++) wt[i] = lerp(wt[i], ws[i], k);
          any = true;
        }
      }
      if (any) {
        const kw = 1 - Math.exp(-dt * 10);
        for (let i = 0; i < 3; i++) pr.w[i] += (wt[i] - pr.w[i]) * kw;
      }
    }
    // 回転の減衰（水中は強く）
    const kw = Math.exp(-dt * lerp(1.0, 3.5, s));
    pr.w[0] *= kw; pr.w[1] *= kw; pr.w[2] *= kw;
    // 位置と向きを進める（速さは 1 刻みで物の大きさを越えない = すり抜けない）
    const sp = Math.hypot(v[0], v[1], v[2]), vmax = (pr.rm * 0.8) / dt;
    if (sp > vmax) {
      const k = vmax / sp;
      v[0] *= k; v[1] *= k; v[2] *= k;
    }
    p[0] += v[0] * dt;
    p[1] += v[1] * dt;
    p[2] += v[2] * dt;
    qintegrate(pr.q, pr.w, dt);
    // カニの体（球）から押し出す
    for (const crab of bodies) {
      const cy = crab.y + crab.radius;
      const dx = p[0] - crab.x, dy = p[1] - cy, dz = p[2] - crab.z, dl = Math.hypot(dx, dy, dz);
      const minD = crab.radius + pr.rm * 0.9;
      if (dl >= minD || dl <= 1e-5 || pr.eating) continue;
      const nx = dx / dl, ny = dy / dl, nz = dz / dl, push = Math.min(minD - dl, PROP_TUNE.maxStep, dt * 1.2);
      p[0] += nx * push; p[1] += ny * push; p[2] += nz * push;
      const vn = v[0] * nx + v[1] * ny + v[2] * nz;
      if (vn < 0) {
        v[0] -= nx * vn; v[1] -= ny * vn; v[2] -= nz * vn;
      }
    }
    // 開いた鋏の先（球）から押し出す（挟んでいる鋏は除く）
    for (const t of tips) {
      if (t.skip === pr || t.skip && this.assembly.get(t.skip) === pr) continue;
      const tx = p[0] - t.p[0], ty = p[1] - t.p[1], tz = p[2] - t.p[2], tl = Math.hypot(tx, ty, tz), md = t.r + pr.rm;
      if (tl >= md || tl < 1e-5) continue;
      const nx = tx / tl, ny = ty / tl, nz = tz / tl, push = Math.min(md - tl, 0.004);
      p[0] += nx * push; p[1] += ny * push; p[2] += nz * push;
      const vn = v[0] * nx + v[1] * ny + v[2] * nz;
      if (vn < 0) {
        v[0] -= nx * vn; v[1] -= ny * vn; v[2] -= nz * vn;
      }
      v[0] += nx * push * 30; v[1] += ny * push * 30; v[2] += nz * push * 30;
    }
    // 地形・ガラスとの当たり：楕円体の支点（面へ向かう向きの最も奥の点）を距離関数で調べて押し戻す
    pr.contact = false;
    for (let it = 0; it < 3; it++) {
      // 面の向きは中心で測る。地面の近くでは、その向き・真下・横 4 方向の支点を調べ、いちばん深い支点の所の面の向きで
      // 支点を取り直して押し戻す（傾いた物・坂・管の脇では、中心の向きの支点がいちばん深い点とは限らない。砂の距離関数は
      // 高さ場からの近似なので、坂の上りの側では横の支点の方が深いことがある）
      let n = w.contactNormal(p[0], p[1], p[2]);
      let o = support(pr, -n[0], -n[1], -n[2], this.tmp2);
      let d = w.contactSolid(p[0] + o[0], p[1] + o[1], p[2] + o[2]);
      if (d < SKIN + pr.rm) {
        for (const dir of PROBE_DIRS) {
          const o2 = support(pr, dir[0], dir[1], dir[2]);
          const d2 = w.contactSolid(p[0] + o2[0], p[1] + o2[1], p[2] + o2[2]);
          if (d2 < d) {
            o = o2;
            d = d2;
          }
        }
        if (d < SKIN) {
          const n2 = w.contactNormal(p[0] + o[0], p[1] + o[1], p[2] + o[2]);
          const o3 = support(pr, -n2[0], -n2[1], -n2[2]);
          const d3 = w.contactSolid(p[0] + o3[0], p[1] + o3[1], p[2] + o3[2]);
          n = n2;
          d = Math.min(d, d3);
        }
      }
      if (d >= SKIN) break;
      const push = SKIN - d;
      p[0] += n[0] * push; p[1] += n[1] * push; p[2] += n[2] * push;
      pr.contact = true;
      pr.cn[0] = n[0]; pr.cn[1] = n[1]; pr.cn[2] = n[2];
      // 面へ向かう速さを消す（速くぶつかったときだけ少しはね返る）。摩擦：消した速さに比例して横滑りを止める（静止摩擦のしきい値）
      const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
      if (vn < 0) {
        const e = -vn > 0.6 ? S.bounce * PROP_TUNE.bounce : 0;
        const tx = v[0] - n[0] * vn, ty = v[1] - n[1] * vn, tz = v[2] - n[2] * vn;
        const tl = Math.hypot(tx, ty, tz);
        // 床では、この刻みで足した重力の速さが vn に入っているので、重さの分の押し付けの摩擦（静止摩擦のしきい値 μg）になる
        const fr = S.mu * PROP_TUNE.mu * -vn;
        const kt = tl > fr ? (tl - fr) / tl : 0;
        v[0] = tx * kt - n[0] * vn * e;
        v[1] = ty * kt - n[1] * vn * e;
        v[2] = tz * kt - n[2] * vn * e;
      }
      // 触れている間は回転を弱める（転がり続けない）
      const kr = Math.exp(-dt * 8);
      pr.w[0] *= kr; pr.w[1] *= kr; pr.w[2] *= kr;
    }
    if (w.contactSolid(p[0], p[1], p[2]) < -pr.rm * 0.5) this.stats.deep++;
    // 床に置かれた（挟んでいない）物は、底（物の下 −y）を面へ向けて落ち着く
    if (pr.contact && !anchor && pr.cn[1] > 0.3) {
      const up = qrot(pr.q, 0, 1, 0, this.tmp);
      const n = pr.cn;
      const k = 6;
      const kw2 = 1 - Math.exp(-dt * 10);
      // 物の上（+y）を面の法線へ寄せる角速度（上 × 法線）。裏返っている（ほぼ逆向き）ときは物の横の軸で起こす
      const wt: V3 = [(up[1] * n[2] - up[2] * n[1]) * k, (up[2] * n[0] - up[0] * n[2]) * k, (up[0] * n[1] - up[1] * n[0]) * k];
      if (up[0] * n[0] + up[1] * n[1] + up[2] * n[2] < -0.2 && Math.hypot(wt[0], wt[1], wt[2]) < 0.5 * k) {
        const ax = qrot(pr.q, 1, 0, 0, this.tmp2);
        wt[0] += ax[0] * k; wt[1] += ax[1] * k; wt[2] += ax[2] * k;
      }
      for (let i = 0; i < 3; i++) pr.w[i] += (wt[i] - pr.w[i]) * kw2;
    }
    // 部屋の外へは出ない（水槽の外へ持ち出せないので念のため）
    p[0] = clamp(p[0], ROOM.minX + pr.rb, ROOM.maxX - pr.rb);
    p[1] = clamp(p[1], ROOM.minY + pr.rb, Math.min(ROOM.ceilY, TANK.topY + 2) - pr.rb);
    p[2] = clamp(p[2], ROOM.minZ + pr.rb, ROOM.maxZ - pr.rb);
  }

  // ---------------- 箱（積み木）：剛体 ----------------

  /**
   * 小刻みごとに接触候補と地形までの距離を記録する。長い箱は両端寄りにも基準点を置く。
   */
  private prepFast(pr: Prop) {
    const F = this.fastS, c = pr.p, w = this.world;
    F.cand.length = 0;
    for (const b of this.boxes) if (b !== pr && this.assembly.get(b) !== pr && Math.hypot(b.p[0] - c[0], b.p[1] - c[1], b.p[2] - c[2]) < b.rb * 1.75 + pr.rb * 1.75 + 0.05) F.cand.push(b);
    const d0 = w.staticContactSolid(c[0], c[1], c[2]);
    F.far = d0 > pr.rb * 1.8 + 0.08;
    F.n = 0;
    if (F.far) return;
    const anchor = (x: number, y: number, z: number, d: number) => {
      const A = F.anc[F.n++];
      A[0] = x; A[1] = y; A[2] = z; A[3] = d;
    };
    anchor(c[0], c[1], c[2], d0);
    const S = pr.semi, ax = S[0] >= S[1] && S[0] >= S[2] ? 0 : S[1] >= S[2] ? 1 : 2;
    if (pr.box && S[ax] > 0.3) {
      const u: V3 = [0, 0, 0];
      u[ax] = S[ax] * 0.7;
      const o = qrot(pr.q, u[0], u[1], u[2]);
      for (const sg of [-1, 1]) {
        const x = c[0] + o[0] * sg, y = c[1] + o[1] * sg, z = c[2] + o[2] * sg;
        anchor(x, y, z, w.staticContactSolid(x, y, z));
      }
    }
  }

  private readonly fastS = { on: false, far: false, cand: [] as Prop[], n: 0, anc: Array.from({ length: 3 }, () => new Float64Array(4)) };

  /** 地形（動かない物）までの距離（箱の小刻みの中では距離の下限で離れた点を飛ばす） */
  private staticAt(x: number, y: number, z: number, need = 0.02): number {
    const F = this.fastS;
    if (F.on) {
      if (F.far) return 1e3;
      // 床の接平面だけを見ると、角で別の壁を見落とす。基準点からの距離を引いた下限を使う。
      for (let i = 0; i < F.n; i++) {
        const A = F.anc[i];
        if (A[3] <= need) continue;
        const lower = A[3] - Math.hypot(x - A[0], y - A[1], z - A[2]);
        if (lower > need) return lower;
      }
    }
    return this.world.staticContactSolid(x, y, z, 'live', undefined, this.bedAllowance);
  }

  /** 箱までの距離（小刻みの中では近くの箱だけ） */
  private boxAt(x: number, y: number, z: number): number {
    const F = this.fastS;
    if (!F.on) return this.dist(x, y, z);
    let d = 1e3;
    for (const b of F.cand) {
      d = Math.min(d, this.boundedSd(b, x - b.p[0], y - b.p[1], z - b.p[2], d));
    }
    return d;
  }

  /**
   * 世界の当たり（箱どうしを含む。exclude = いま進めている箱）と、その外向きの法線（n。only を渡すと、距離が only より
   * 小さいときだけ法線を求める）
   */
  private contact(x: number, y: number, z: number, n: V3 | null, only = Infinity): number {
    const w = this.world;
    const sd = (a: number, b: number, c: number) => w.staticContactSolid(a, b, c, 'live', undefined, this.bedAllowance);
    const db = this.boxAt(x, y, z);
    const ds = this.staticAt(x, y, z, Math.min(db, only === Infinity ? 0.02 : only));
    this.fromBox = false;
    this.fromAbove = false;
    if (!n || Math.min(ds, db) >= only) return Math.min(ds, db);
    if (db < ds) {
      const b = this.nearestBox(x, y, z, n);
      if (!b) n.splice(0, 3, 0, 1, 0);
      this.fromBox = true;
      // 中心が自分より上の箱（上に載る・上から下ろされてくる）には押されない：上の箱が自分で押し戻る
      // （斜めの縁の向きで、下の箱が横へ押し出されないように）
      this.fromAbove = !!b && !!this.exclude && b.p[1] > this.exclude.p[1] + this.exclude.semi[1] * 0.4;
      return db;
    }
    const e = 0.02;
    const gx = sd(x + e, y, z) - sd(x - e, y, z);
    const gy = sd(x, y + e, z) - sd(x, y - e, z);
    const gz = sd(x, y, z + e) - sd(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    n[0] = gx / l; n[1] = gy / l; n[2] = gz / l;
    return ds;
  }

  /**
   * 箱の接触（jac の m 点：点 r・法線 n・押し戻す量 d）を同時に満たす補正を、正則化した最小二乗で解いて掛ける。
   * 行 a = [n, r × n]、A = Σ a aᵀ + ε·diag(1, 1, 1, Iw / m)、b = Σ a d、A x = b（6 × 6。部分ピボットの消去法）
   */
  private solveContacts(pr: Prop, m: number) {
    // 射影ガウス・ザイデル：点ごとの押し戻しの量（乗数 λ）を積み上げ、負（引っ張る）にはしない。何度か繰り返すと、平らな面の着地は
    // 平行移動に、重心が支えの外なら内側の支えの λ が 0 になって回る（倒れる）。押すことしかできない接触の正しい解に近づく
    const P = this.pgs;
    for (let j = 0; j < m; j++) {
      const J = this.jac[j], r = J.r, n = J.n, E = P[j];
      E.c[0] = r[1] * n[2] - r[2] * n[1];
      E.c[1] = r[2] * n[0] - r[0] * n[2];
      E.c[2] = r[0] * n[1] - r[1] * n[0];
      this.invIw(pr, E.c[0], E.c[1], E.c[2], E.ic);
      E.w = 1 / pr.mass + E.c[0] * E.ic[0] + E.c[1] * E.ic[1] + E.c[2] * E.ic[2];
      E.lam = 0;
    }
    const x = this.x6;
    x.fill(0);
    const im = 1 / pr.mass;
    for (let sweep = 0; sweep < 8; sweep++) {
      for (let j = 0; j < m; j++) {
        const J = this.jac[j], n = J.n, E = P[j];
        const got = n[0] * x[0] + n[1] * x[1] + n[2] * x[2] + E.c[0] * x[3] + E.c[1] * x[4] + E.c[2] * x[5];
        const nl = Math.max(0, E.lam + (J.d - got) / E.w);
        const dl = nl - E.lam;
        if (dl === 0) continue;
        E.lam = nl;
        x[0] += n[0] * dl * im; x[1] += n[1] * dl * im; x[2] += n[2] * dl * im;
        x[3] += E.ic[0] * dl; x[4] += E.ic[1] * dl; x[5] += E.ic[2] * dl;
      }
    }
    for (let j = 0; j < m; j++) this.jac[j].d = P[j].lam / pr.mass;
    if (!x.every(Number.isFinite)) return;
    const q = pr.q;
    pr.p[0] += x[0]; pr.p[1] += x[1]; pr.p[2] += x[2];
    const ax = x[3], ay = x[4], az = x[5];
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    q[0] += 0.5 * (ax * qw + ay * qz - az * qy);
    q[1] += 0.5 * (ay * qw + az * qx - ax * qz);
    q[2] += 0.5 * (az * qw + ax * qy - ay * qx);
    q[3] += 0.5 * (-ax * qx - ay * qy - az * qz);
    const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    q[0] /= ql; q[1] /= ql; q[2] /= ql; q[3] /= ql;
  }

  private readonly x6 = new Float64Array(6);
  private readonly pgs = Array.from({ length: 160 }, () => ({ c: [0, 0, 0] as V3, ic: [0, 0, 0] as V3, w: 1, lam: 0 }));

  /** 世界の向きのベクトル u を、箱の逆慣性で掛ける（世界の向きで返す） */
  private invIw(pr: Prop, ux: number, uy: number, uz: number, out: V3): V3 {
    const l = qinv(pr.q, ux, uy, uz, this.tmpL);
    return qrot(pr.q, l[0] * pr.invI[0], l[1] * pr.invI[1], l[2] * pr.invI[2], out);
  }

  /**
   * 位置の補正（点 r（中心からの世界の向き）を向き n へ dl だけ動かす。重さと慣性で中心の移動と回転に分ける：XPBD の剛体）。
   * 返り値は実際に掛けた補正の大きさ（乗数）
   */
  private correct(pr: Prop, r: V3, nx: number, ny: number, nz: number, dl: number): number {
    const cx = r[1] * nz - r[2] * ny, cy = r[2] * nx - r[0] * nz, cz = r[0] * ny - r[1] * nx;
    const ic = this.invIw(pr, cx, cy, cz, this.tmpC);
    const wgen = 1 / pr.mass + cx * ic[0] + cy * ic[1] + cz * ic[2];
    const lam = dl / wgen;
    pr.p[0] += (nx * lam) / pr.mass;
    pr.p[1] += (ny * lam) / pr.mass;
    pr.p[2] += (nz * lam) / pr.mass;
    // 向き：Δq = ½ [I⁻¹ (r × P), 0] q
    const ax = ic[0] * lam, ay = ic[1] * lam, az = ic[2] * lam;
    const q = pr.q;
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    q[0] += 0.5 * (ax * qw + ay * qz - az * qy);
    q[1] += 0.5 * (ay * qw + az * qx - ax * qz);
    q[2] += 0.5 * (az * qw + ax * qy - ay * qx);
    q[3] += 0.5 * (-ax * qx - ay * qy - az * qz);
    const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    q[0] /= ql; q[1] /= ql; q[2] /= ql; q[3] /= ql;
    return lam;
  }

  private readonly tmpC: V3 = [0, 0, 0];
  /** 最後の contact（法線つき）の面が箱だったか・その箱の中心が上か */
  private fromBox = false;
  private fromAbove = false;
  private readonly boxPrevP: V3 = [0, 0, 0];
  private readonly boxPrevQ: Q4 = [0, 0, 0, 1];
  private readonly boxPrevV: V3 = [0, 0, 0];
  /** 1 回の押し戻しで集める接触（ヤコビ法） */
  private readonly jac: { r: V3; n: V3; d: number; k: number }[] = Array.from({ length: 160 }, () => ({ r: [0, 0, 0] as V3, n: [0, 0, 0] as V3, d: 0, k: 0 }));
  private readonly boxPrevW: V3 = [0, 0, 0];
  /** 箱の接触（1 刻みの中）：点（体の座標）・法線・押し戻した量 */
  private readonly cts: { l: V3; n: V3; lam: number }[] = Array.from({ length: 160 }, () => ({ l: [0, 0, 0] as V3, n: [0, 0, 0] as V3, lam: 0 }));

  private bedAllowance = 0;
  private wetT = 0;

  private submerged(pr: Prop, level: number): number {
    if (pr.field?.hydro) return this.hydroMoment(pr, level);
    const [a, b, c] = pr.semi, q = pr.q;
    const ex = qrot(q, a, 0, 0)[1], ey = qrot(q, 0, b, 0)[1], ez = qrot(q, 0, 0, c)[1];
    const depth = Math.max(0.03, Math.hypot(ex, ey, ez) * 0.72);
    return smoothstep(level + depth, level - depth, pr.p[1]);
  }

  private hydroMoment(pr: Prop, level: number, moment?: V3): number {
    const f = pr.field!, samples = f.hydro!, band = f.hydroBand!;
    const r = this.tmp2;
    let s = 0;
    for (let i = 0; i < samples.length; i += 4) {
      qrot(pr.q, samples[i], samples[i + 1], samples[i + 2], r);
      const weight = samples[i + 3] * smoothstep(level + band, level - band, pr.p[1] + r[1]);
      s += weight;
      if (moment) {
        moment[0] -= r[2] * weight;
        moment[2] += r[0] * weight;
      }
    }
    return s;
  }

  private fieldGravity(pr: Prop, submerged = this.submerged(pr, this.world.waterLevelAt(...pr.p))): number {
    const b = pr.field!;
    const ratio = Math.max(0, b.buoyancy - b.absorption * b.wet) * pr.baseMass / pr.mass;
    return PROP_TUNE.gAir * (1 - ratio * submerged * PROP_TUNE.sink);
  }

  /**
   * 1 刻み（箱の物）：2 つの小刻み（1/240 秒）に分け、重力・浮力・水の抵抗・鋏のばね（つかみ点にかかる力 → 中心の加速と回転）・
   * 1 本で強く握っている間は鋏と一緒に回る力のモーメント → 位置と向きを進める → 表面の点が地形・ガラス・ほかの箱に入っていれば
   * 押し戻す（点ごとに重さと慣性で中心の移動と回転に分ける）→ 静止摩擦（接触点が横へずれた分を、押し戻した量 × 摩擦の係数まで
   * 戻す）→ 前の刻みとの差から速さと角速度を決める（位置に基づく剛体：Müller ほか 2020 の XPBD の剛体）。
   * ほかの箱は動かない物として当たる（片側だけ押す）。下の箱を引き抜くと上の箱は支えを失って落ちる・傾く（重心が外れれば倒れる）
   */
  private stepBox(pr: Prop, dt: number, hs: HoldStep[] | null, bodies: readonly BodyContact[], tips: readonly ClawTip[]) {
    const S = pr.spec, p = pr.p, v = pr.v, wv = pr.w, q = pr.q;
    const N = pr.field ? 1 : 2, h = dt / N;
    const r: V3 = [0, 0, 0], f: V3 = [0, 0, 0], n: V3 = [0, 0, 0], tmp: V3 = [0, 0, 0];
    this.exclude = pr;
    let contactAny = false;
    for (let sub = 0; sub < N; sub++) {
      const level = this.world.waterLevelAt(p[0], p[1], p[2]);
      const hydro = pr.field?.hydro;
      f.fill(0);
      const s = hydro ? this.hydroMoment(pr, level, f) : pr.field ? this.submerged(pr, level) : smoothstep(level + pr.rm, level - pr.rm, p[1]);
      if (pr.field) pr.field.wet = lerp(pr.field.wet, s, 1 - Math.exp(-h / 75));
      const g = pr.field ? this.fieldGravity(pr, s) : lerp(PROP_TUNE.gAir, S.sinkG * PROP_TUNE.sink, s);
      v[1] -= g * h;
      if (hydro) {
        const lift = PROP_TUNE.gAir * pr.field!.buoyancy * pr.baseMass * PROP_TUNE.sink;
        let tx = f[0] * lift, tz = f[2] * lift;
        for (const load of this.supportLoads.get(pr) ?? []) {
          v[1] -= load.force * h / pr.mass;
          tx += (load.at[2] - p[2]) * load.force;
          tz -= (load.at[0] - p[0]) * load.force;
        }
        this.invIw(pr, tx, 0, tz, tmp);
        for (let i = 0; i < 3; i++) wv[i] += tmp[i] * h;
      }
      const wetDrag = hydro ? Math.sqrt(s) : s;
      const kd = Math.exp(-h * lerp(0.15, (hydro ? 3.6 : S.drag) * PROP_TUNE.drag, wetDrag));
      this.dragToWater(p, v, kd, wetDrag);
      const kwd = Math.exp(-h * lerp(0.6, hydro ? 8 : 2.4, s));
      wv[0] *= kwd; wv[1] *= kwd; wv[2] *= kwd;
      // 鋏のばね（つかみ点に力 → 中心の加速 + 力のモーメントで回る）
      if (hs) {
        for (const H of hs) {
          qrot(q, H.req.local[0], H.req.local[1], H.req.local[2], r);
          const vp: V3 = [v[0] + wv[1] * r[2] - wv[2] * r[1], v[1] + wv[2] * r[0] - wv[0] * r[2], v[2] + wv[0] * r[1] - wv[1] * r[0]];
          // つかみ点で感じる重さ（回転を含む。減衰をこの重さで決める：棒の端を持っても振動しない）
          const ex = H.a[0] - p[0] - r[0], ey = H.a[1] - p[1] - r[1], ez = H.a[2] - p[2] - r[2];
          const el = Math.hypot(ex, ey, ez) || 1;
          const nx = ex / el, ny = ey / el, nz = ez / el;
          const cx = r[1] * nz - r[2] * ny, cy = r[2] * nx - r[0] * nz, cz = r[0] * ny - r[1] * nx;
          const ic = this.invIw(pr, cx, cy, cz, tmp);
          const mEff = 1 / (1 / pr.mass + cx * ic[0] + cy * ic[1] + cz * ic[2]);
          // （力は 2 つの小刻みで同じ値を 2 回足すので、平均にするため半分ずつ記録する）
          const before = [H.out.force[0], H.out.force[1], H.out.force[2]];
          this.spring(pr, H, r, vp, mEff, h, f);
          for (let i = 0; i < 3; i++) H.out.force[i] = before[i] + f[i] / N;
          v[0] += (f[0] / pr.mass) * h;
          v[1] += (f[1] / pr.mass) * h;
          v[2] += (f[2] / pr.mass) * h;
          const tx = r[1] * f[2] - r[2] * f[1], ty = r[2] * f[0] - r[0] * f[2], tz = r[0] * f[1] - r[1] * f[0];
          const iw = this.invIw(pr, tx, ty, tz, tmp);
          wv[0] += iw[0] * h; wv[1] += iw[1] * h; wv[2] += iw[2] * h;
        }
        // 両方の鋏で持っている：2 本のばねが互いに引き合って震えないよう、回転と、2 本の間を行き来する動きを強く減衰
        if (hs.length >= 2) {
          const kr = Math.exp(-h * 14);
          wv[0] *= kr; wv[1] *= kr; wv[2] *= kr;
          // 2 本の構えの速さの平均へ寄せる（物は 2 本の鋏と一緒に動く）
          const ax = (hs[0].av[0] + hs[1].av[0]) / 2, ay = (hs[0].av[1] + hs[1].av[1]) / 2, az = (hs[0].av[2] + hs[1].av[2]) / 2;
          const kv = 1 - Math.exp(-h * 6);
          v[0] += (ax - v[0]) * kv; v[1] += (ay - v[1]) * kv; v[2] += (az - v[2]) * kv;
        }
        // 1 本で強く握っている：鋏と一緒に回る（向きのばね。握る力で頭打ち）
        if (hs.length === 1) {
          const wt: V3 = [0, 0, 0];
          const k = this.holdSpin(pr, hs[0], wt);
          if (k > 0) {
            const kw = 1 - Math.exp(-h * 40 * k);
            for (let i = 0; i < 3; i++) wv[i] += (wt[i] - wv[i]) * kw;
          }
        }
      }
      // カニの体（球）：横から押されたら動く（軽い物だけ。上に乗っているときは押さない）
      if (pr.mass < 1 && !pr.eating) for (const crab of bodies) {
        const cy = crab.y + crab.radius;
        const l = qinv(q, crab.x - p[0], cy - p[1], crab.z - p[2], this.tmpL);
        const d = propSd(pr, l[0], l[1], l[2]);
        if (d < crab.radius + 0.012) {
          propNormalLocal(pr, l[0], l[1], l[2], tmp);
          qrot(q, tmp[0], tmp[1], tmp[2], n);
          if (Math.abs(n[1]) < 0.7) {
            // 壁を解いた後に位置を飛ばさず、押し出す速度も移動上限・接触解決に通す。
            const speed = Math.min(1.2, (crab.radius + 0.012 - d) / h);
            const push = Math.max(0, speed + v[0] * n[0] + v[2] * n[2]);
            v[0] -= n[0] * push; v[2] -= n[2] * push;
          }
        }
      }
      // 速さの上限（1 刻みで大きさを越えない）
      const sp = Math.hypot(v[0], v[1], v[2]), vmax = (Math.min(...pr.semi) * 1.5) / h;
      if (sp > vmax) {
        const k = vmax / sp;
        v[0] *= k; v[1] *= k; v[2] *= k;
      }
      const wl = Math.hypot(wv[0], wv[1], wv[2]);
      if (wl > 25) for (let i = 0; i < 3; i++) wv[i] *= 25 / wl;
      // 表面の点が 1 小刻みに動く距離（並進 + 回転 × 外接球の半径）を maxStep まで（薄いガラス・管の壁をすり抜けない：2026-12-05）
      {
        const disp = (Math.hypot(v[0], v[1], v[2]) + Math.min(25, wl) * pr.rb) * h;
        if (disp > PROP_TUNE.maxStep) {
          const k = PROP_TUNE.maxStep / disp;
          for (let i = 0; i < 3; i++) {
            v[i] *= k;
            wv[i] *= k;
          }
        }
      }
      this.boxPrevP.splice(0, 3, p[0], p[1], p[2]);
      this.boxPrevQ.splice(0, 4, q[0], q[1], q[2], q[3]);
      this.boxPrevV.splice(0, 3, v[0], v[1], v[2]);
      this.boxPrevW.splice(0, 3, wv[0], wv[1], wv[2]);
      p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
      qintegrate(q, wv, h);
      // 当たり：中心が十分離れていれば調べない
      let nc = 0;
      this.prepFast(pr);
      this.fastS.on = true;
      const far = this.contact(p[0], p[1], p[2], null) > pr.rb + 0.02;
      if (!far) {
        const SM = pr.samples;
        for (let it = 0; it < PROP_TUNE.boxIter; it++) {
          // 押し戻しは同じ姿勢で全部の点の分を求めてから、平均して掛ける（ヤコビ法。1 点ずつ順に直すと、平らな面で着地しただけで
          // 先に直した角の側へ傾いてしまい、積み重ねが崩れた）
          let m = 0;
          // 上を向いている面の点は調べない（触れるのは上に載った箱だけで、それには押されない。挟んで天井へ押し当てるときは調べる）
          const up = qrot(q, 0, 1, 0, tmp), uy = up[1], ux = qrot(q, 1, 0, 0)[1], uz = qrot(q, 0, 0, 1)[1];
          const held = !!hs && hs.length > 0;
          for (let k = 0; k < SM.length; k += 3) {
            if (!held && !pr.field && pr.cyl) {
              // 円柱：点の面の外向き（世界）が上を向いていれば調べない
              const nl = cylNormalLocal(pr.semi, SM[k], SM[k + 1], SM[k + 2], this.tmpN);
              if (ux * nl[0] + uy * nl[1] + uz * nl[2] > 0.75) continue;
            } else if (!held && !pr.field) {
              // 点の面の外向き（体の座標の軸のうち、半分の大きさに一致する成分）
              const fy = Math.abs(Math.abs(SM[k + 1]) - pr.semi[1]) < 1e-6 ? Math.sign(SM[k + 1]) * uy : 0;
              const fx = Math.abs(Math.abs(SM[k]) - pr.semi[0]) < 1e-6 ? Math.sign(SM[k]) * ux : 0;
              const fz = Math.abs(Math.abs(SM[k + 2]) - pr.semi[2]) < 1e-6 ? Math.sign(SM[k + 2]) * uz : 0;
              if (fx > 0.75 || fy > 0.75 || fz > 0.75) continue;
            }
            qrot(q, SM[k], SM[k + 1], SM[k + 2], r);
            if (pr.field) {
              // 埋まっていた深さは、砂面から出た点では失う。元の深さへ押し戻す反力で物を跳ね上げない。
              const ix = k / 3;
              if (pr.field.buried[ix] > 0 && p[1] + r[1] > this.world.groundAt(p[0] + r[0], p[2] + r[2]) + 0.04) pr.field.buried[ix] = 0;
              this.bedAllowance = pr.field.buried[ix] + Math.min(0.045, pr.mass * 0.0015);
            }
            const x = p[0] + r[0], y = p[1] + r[1], z = p[2] + r[2];
            const d = this.contact(x, y, z, n, SKIN);
            const allowance = this.bedAllowance;
            this.bedAllowance = 0;
            if (d >= SKIN) continue;
            // 上に載っている箱には押されない（積み重ねは下から順に支える：上の箱は自分で下の箱の上へ押し戻る。
            // 下の箱まで上の箱から逃げると、床との間で挟まれて弾き出される）
            if (this.fromBox && (n[1] < -0.55 || this.fromAbove) && !(pr.field && (held || !hydro && g < 0))) continue;
            if (m >= this.jac.length) break;
            const J = this.jac[m++];
            J.r[0] = r[0]; J.r[1] = r[1]; J.r[2] = r[2];
            J.n[0] = n[0]; J.n[1] = n[1]; J.n[2] = n[2];
            J.d = SKIN - d;
            // 盛土は一度に剛体の中まで増える。衝突で進んだ分と、めり込みを徐々に解く分だけ戻す。
            // 底床・ガラス・他の剛体との衝突や、掘削で支えが消えた時の落下には適用しない。
            if (pr.field && !this.fromBox && J.d > 0.003 && this.world.dig.fillDist(x, y, z) < 0 &&
                Math.abs(this.world.sandSolid(x, y, z) + allowance - d) < 1e-6) {
              const vn = n[0] * (v[0] + wv[1] * r[2] - wv[2] * r[1]) +
                n[1] * (v[1] + wv[2] * r[0] - wv[0] * r[2]) +
                n[2] * (v[2] + wv[0] * r[1] - wv[1] * r[0]);
              const approach = it === 0 ? Math.max(0, -vn * h) : 0;
              const baseDepth = SKIN - (this.world.sandSolid(x, y, z, 'live', false) + allowance);
              J.d = Math.min(J.d, Math.max(baseDepth, approach + 0.16 * h / PROP_TUNE.boxIter));
            }
            J.k = k;
          }
          // 近くの（動く）箱の表面の点が、この箱に入っていれば、その点でも押し戻す（支えの縁＝下の箱の角・辺を接点にする：
          // 自分の点だけでは、ずらして積んだときに支えの範囲が点の間隔の分だけ狭く見え、重心が支えの内でも倒れた）
          for (const C of this.fastS.cand) {
            if (C.fixed || C.p[1] > p[1] + pr.semi[1] * 0.4) continue;
            const CS = C.samples;
            for (let k = 0; k < CS.length; k += 3) {
              if (m >= this.jac.length) break;
              const s = qrot(C.q, CS[k], CS[k + 1], CS[k + 2], tmp);
              const sx = C.p[0] + s[0], sy = C.p[1] + s[1], sz = C.p[2] + s[2];
              if (Math.hypot(sx - p[0], sy - p[1], sz - p[2]) > pr.rb * 1.75) continue;
              const l = qinv(q, sx - p[0], sy - p[1], sz - p[2], this.tmpL);
              const d = propSd(pr, l[0], l[1], l[2]);
              if (d >= SKIN) continue;
              // 押す向き = この箱の表面の外向きの逆（点を箱の外へ出す向きに、箱を動かす）
              const nl = propNormalLocal(pr, l[0], l[1], l[2], this.tmpN);
              const nw = qrot(q, -nl[0], -nl[1], -nl[2]);
              if (nw[1] < -0.55) continue;
              const J = this.jac[m++];
              J.r[0] = sx - p[0]; J.r[1] = sy - p[1]; J.r[2] = sz - p[2];
              J.n[0] = nw[0]; J.n[1] = nw[1]; J.n[2] = nw[2];
              J.d = SKIN - d;
              J.k = -1;
            }
          }
          if (m === 0) break;
          // 全部の点を同時に直す剛体の補正（中心の移動 Δp と回転 Δθ の 6 つ）を最小二乗で解く：
          // Σ (n·Δp + (r×n)·Δθ − d)² + 正則化（重さ・慣性に比例）を最小にする。平らな面の着地・片側だけ載っている（重心は支えの内）は
          // 平行移動になり、支えの外に重心があるとき（1 点だけで支えている）は回る（倒れる）
          this.solveContacts(pr, m);
          for (let j = 0; j < m; j++) {
            const J = this.jac[j];
            const lam = J.d * pr.mass;
            // 接触の記録（摩擦・速さの段）：最初の回は新しく、2 回目からは同じ点へ足す（ほかの箱の点は記録しない）
            const k = J.k;
            if (k < 0) continue;
            let c = null;
            for (let jj = 0; jj < nc; jj++) {
              const cc = this.cts[jj];
              if (cc.l[0] === SM[k] && cc.l[1] === SM[k + 1] && cc.l[2] === SM[k + 2]) {
                c = cc;
                break;
              }
            }
            if (!c && nc < this.cts.length) {
              c = this.cts[nc++];
              c.l[0] = SM[k]; c.l[1] = SM[k + 1]; c.l[2] = SM[k + 2];
              c.n[0] = J.n[0]; c.n[1] = J.n[1]; c.n[2] = J.n[2];
              c.lam = 0;
            }
            if (c) c.lam += lam;
          }
        }
        // 静止摩擦：接触点が前の刻みから横へずれた分を戻す（押し戻した量 × 摩擦の係数まで。越えたら動摩擦で一部だけ）
        for (let j = 0; j < nc; j++) {
          const c = this.cts[j];
          qrot(q, c.l[0], c.l[1], c.l[2], r);
          const r0 = qrot(this.boxPrevQ, c.l[0], c.l[1], c.l[2], tmp);
          const dx = p[0] + r[0] - this.boxPrevP[0] - r0[0], dy = p[1] + r[1] - this.boxPrevP[1] - r0[1], dz = p[2] + r[2] - this.boxPrevP[2] - r0[2];
          const dn = dx * c.n[0] + dy * c.n[1] + dz * c.n[2];
          const tx = dx - c.n[0] * dn, ty = dy - c.n[1] * dn, tz = dz - c.n[2] * dn;
          const tl = Math.hypot(tx, ty, tz);
          if (tl < 1e-9) continue;
          const lim = S.mu * PROP_TUNE.mu * Math.abs(c.lam) / pr.mass;
          const corr = tl < lim * 1.2 ? tl : tl * Math.min(1, (S.mu * PROP_TUNE.mu * 0.8 * Math.abs(c.lam) / pr.mass) / tl);
          if (corr > 0) this.correct(pr, r, -tx / tl, -ty / tl, -tz / tl, corr);
        }
        if (nc > 0) {
          contactAny = true;
          // 円柱（エアストーン）：転がりの抵抗。砂の上では少し沈み込んで、軸まわりにはひとりでに転がり続けない（押せば転がる）
          if (pr.cyl && !(hs && hs.length)) {
            const a = qrot(q, 1, 0, 0, tmp), wa = wv[0] * a[0] + wv[1] * a[1] + wv[2] * a[2], k = 1 - Math.exp(-h * 7);
            wv[0] -= a[0] * wa * k; wv[1] -= a[1] * wa * k; wv[2] -= a[2] * wa * k;
          }
        }
      }
      this.fastS.on = false;
      // 開いた鋏の先（球）：押す（点で押すので回る）
      for (const t of tips) {
        if (t.skip === pr || t.skip && this.assembly.get(t.skip) === pr) continue;
        const l = qinv(q, t.p[0] - p[0], t.p[1] - p[1], t.p[2] - p[2], this.tmpL);
        const d = propSd(pr, l[0], l[1], l[2]);
        if (d >= t.r) continue;
        propNormalLocal(pr, l[0], l[1], l[2], tmp);
        qrot(q, tmp[0], tmp[1], tmp[2], n);
        const sl = surfaceLocal(pr, t.p[0], t.p[1], t.p[2]);
        qrot(q, sl[0], sl[1], sl[2], r);
        // （1 小刻みに 3 mm まで：鋏の先が深く入っていても弾き飛ばさない。押し続ければ少しずつ動く。重い物ほど動かない）
        this.correct(pr, r, -n[0], -n[1], -n[2], Math.min(t.r - d, 0.003) * Math.min(1, 0.4 / pr.mass));
      }
      // 速さと角速度：前の刻みとの差
      v[0] = (p[0] - this.boxPrevP[0]) / h;
      v[1] = (p[1] - this.boxPrevP[1]) / h;
      v[2] = (p[2] - this.boxPrevP[2]) / h;
      const dq = qmul(q, qconj(this.boxPrevQ));
      const sg = dq[3] < 0 ? -1 : 1;
      wv[0] = (2 * sg * dq[0]) / h;
      wv[1] = (2 * sg * dq[1]) / h;
      wv[2] = (2 * sg * dq[2]) / h;
      // 速さの補正（XPBD の剛体の速さの段）：押し戻しで生まれた離れる向きの速さを消す（めり込みを直しただけで跳ねない）。
      // 速くぶつかったときだけ少しはね返る（はね返りの係数 × 押し戻す前の近づく速さ）
      for (let j = 0; j < nc; j++) {
        const c = this.cts[j];
        qrot(q, c.l[0], c.l[1], c.l[2], r);
        const n0 = c.n[0], n1 = c.n[1], n2 = c.n[2];
        const vn = (v[0] + wv[1] * r[2] - wv[2] * r[1]) * n0 + (v[1] + wv[2] * r[0] - wv[0] * r[2]) * n1 + (v[2] + wv[0] * r[1] - wv[1] * r[0]) * n2;
        const pv = this.boxPrevV, pw = this.boxPrevW;
        const vn0 = (pv[0] + pw[1] * r[2] - pw[2] * r[1]) * n0 + (pv[1] + pw[2] * r[0] - pw[0] * r[2]) * n1 + (pv[2] + pw[0] * r[1] - pw[1] * r[0]) * n2;
        // （押し戻す前から離れていく速さ＝倒れ始めた角が浮く・転がる、は残す。押し戻しで生まれた分だけ消す）
        const want = vn0 < -0.6 ? -S.bounce * PROP_TUNE.bounce * vn0 : Math.max(vn0, 0);
        const dvn = want - vn;
        if (Math.abs(dvn) < 1e-6) continue;
        const cx = r[1] * n2 - r[2] * n1, cy = r[2] * n0 - r[0] * n2, cz = r[0] * n1 - r[1] * n0;
        const ic = this.invIw(pr, cx, cy, cz, tmp);
        const J = dvn / (1 / pr.mass + cx * ic[0] + cy * ic[1] + cz * ic[2]);
        // （離れる速さを消す・近づく速さを止める。どちらも 1 回の接触点ぶんだけ：同じ面の点が多いので重ねすぎない）
        const k = 1 / Math.max(1, nc * 0.5);
        v[0] += (n0 * J * k) / pr.mass; v[1] += (n1 * J * k) / pr.mass; v[2] += (n2 * J * k) / pr.mass;
        wv[0] += ic[0] * J * k; wv[1] += ic[1] * J * k; wv[2] += ic[2] * J * k;
      }
      // 触れている間は小さな速さ・回転を消す（止まった物が震えない）
      if (nc > 0) {
        const kr = Math.exp(-h * 6);
        wv[0] *= kr; wv[1] *= kr; wv[2] *= kr;
      }
    }
    this.exclude = null;
    pr.contact = contactAny;
    if (contactAny) pr.cn.splice(0, 3, 0, 1, 0);
    if (pr.field) {
      p[0] = clamp(p[0], ROOM.minX + 0.02, ROOM.maxX - 0.02);
      p[1] = clamp(p[1], ROOM.minY + 0.02, ROOM.ceilY - 0.02);
      p[2] = clamp(p[2], ROOM.minZ + 0.02, ROOM.maxZ - 0.02);
      return;
    }
    if (this.dist(p[0], p[1], p[2]) < -pr.rm) this.stats.deep++;
    p[0] = clamp(p[0], ROOM.minX + pr.rb, ROOM.maxX - pr.rb);
    p[1] = clamp(p[1], ROOM.minY + pr.rb, Math.min(ROOM.ceilY, TANK.topY + 2) - pr.rb);
    p[2] = clamp(p[2], ROOM.minZ + pr.rb, ROOM.maxZ - pr.rb);
  }

  /** 物どうし（球で近似。重さの比で押し分ける）。箱どうしは世界の当たり（dist）で、箱と楕円体は箱の距離で押し分ける */
  private collideProps() {
    const P = this.props;
    for (let i = 0; i < P.length; i++) {
      for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j];
        if (!a.awake && !b.awake) continue;
        if ((a.box && b.box) || a.fixed || b.fixed) continue;
        if (a.box || b.box) {
          this.collideBoxBall(a.box ? a : b, a.box ? b : a);
          continue;
        }
        const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2];
        const d = Math.hypot(dx, dy, dz), minD = a.rm + b.rm;
        if (d >= minD || d < 1e-6) continue;
        a.wake();
        b.wake();
        const nx = dx / d, ny = dy / d, nz = dz / d, push = minD - d;
        const ka = b.mass / (a.mass + b.mass), kb = 1 - ka;
        a.p[0] -= nx * push * ka; a.p[1] -= ny * push * ka; a.p[2] -= nz * push * ka;
        b.p[0] += nx * push * kb; b.p[1] += ny * push * kb; b.p[2] += nz * push * kb;
        const rv = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny + (b.v[2] - a.v[2]) * nz;
        if (rv < 0) {
          const j2 = -rv * 1.05;
          a.v[0] -= nx * j2 * ka; a.v[1] -= ny * j2 * ka; a.v[2] -= nz * j2 * ka;
          b.v[0] += nx * j2 * kb; b.v[1] += ny * j2 * kb; b.v[2] += nz * j2 * kb;
        }
      }
    }
  }

  /**
   * 箱と楕円体の物（小石・貝殻）：楕円体は世界の当たり（dist）で箱から押し出されるので、ここでは箱の側を重さの比で押し返す
   * （小石を箱へぶつけると箱が少し動く）
   */
  private collideBoxBall(bx: Prop, b: Prop) {
    const l = qinv(bx.q, b.p[0] - bx.p[0], b.p[1] - bx.p[1], b.p[2] - bx.p[2], this.tmpL);
    const d = propSd(bx, l[0], l[1], l[2]);
    if (d >= b.rm * 0.9) return;
    bx.wake();
    b.wake();
    const n = propNormalLocal(bx, l[0], l[1], l[2], this.tmpN);
    const nw = qrot(bx.q, n[0], n[1], n[2]);
    const push = (b.rm * 0.9 - d) * (b.mass / (bx.mass + b.mass));
    const sl = surfaceLocal(bx, b.p[0], b.p[1], b.p[2]);
    const r = qrot(bx.q, sl[0], sl[1], sl[2]);
    this.correct(bx, r, -nw[0], -nw[1], -nw[2], push);
  }

  /** 物の表面の点（物の座標）→ 世界 */
  toWorld(pr: Prop, l: readonly number[], out: V3 = [0, 0, 0]): V3 {
    qrot(pr.q, l[0], l[1], l[2], out);
    out[0] += pr.p[0];
    out[1] += pr.p[1];
    out[2] += pr.p[2];
    return out;
  }

  surfaceLocal(pr: Prop, x: number, y: number, z: number): V3 {
    return surfaceLocal(pr, x, y, z);
  }

  surfaceDist(pr: Prop, x: number, y: number, z: number): number {
    return surfaceDist(pr, x, y, z);
  }
}

// ---------------- 挟む（右の大きな鋏） ----------------

/** 鋏の見た目（CrabRig）から受け取る値 */
export interface ClawView {
  /** 構えた鋏の先（挟む所の目標。体に付いて動く） */
  readonly anchor: readonly number[];
  /** いま描いている鋏の先（挟む所） */
  readonly pinch: readonly number[];
  /** 鋏の付け根（届くかの線の始まり） */
  readonly shoulder: readonly number[];
  /** 鋏を目標へ伸ばしきれなかった距離 */
  readonly reachErr: number;
  /** 鋏（掌）の向き（世界の四元数。挟んだ物を鋏と一緒に回す。省略 = 回さない） */
  readonly handQ?: readonly number[];
}

/** ハサミ集中モード：鋏の口（描いている鋏の先）から挟める距離（物の表面まで） */
export const FOCUS_REACH = 0.07; // （標準値。実際に使うのは CLAW_TUNE.focusReach）
/**
 * 指の開き（rad）：ふだんの最大・物の太さから決める開き（指の間 = 鋏の大きさ × (0.005 + 0.1 sin 開き)）。
 * 太い物（指より大きい石・積み木）は全体を挟まず縁をつまむので、太さは指の長さ（鋏の大きさ × 0.03）で頭打ち
 */
export const OPEN_MAX = 0.62;

/**
 * 鋏で挟める生き物の体の一部（巣穴から出ているスナモグリの触角・鋏の付け根など。AquaTug の BurrowTug）。
 * 物（Prop）と違い、体の動き（穴からの引き出し・抵抗・伸び）は生き物の側が持つ。鋏の側はばね（clawSpring）でつなぐだけ
 */
export interface GrabCreature {
  readonly anchored?: boolean;
  readonly name: string;
  /** 案内を出す所（世界。見えている部分の中ほど・挟んでいる間はつかみ点）と、その大きさ */
  readonly p: readonly number[];
  readonly rb: number;
  /** 握る力の上限（この力を越えて引き続けると滑る） */
  readonly grip: number;
  /** 物より遠くから挟める分（省略 = CREATURE_BONUS：巣穴の触角。水草・エビ・小魚は 0） */
  readonly bonus?: number;
  /**
   * 鋏が届かない量がこれを越えたら滑り始める（省略 = SLIP_REACH × 1.6。水草は大きくしなって鋏から離れて見えにくいので広い）
   */
  readonly slipReach?: number;
  /**
   * 張っている間の、速さの上限の落ち方（省略 = TUG_SLOW。速さの上限 × (1 − slow × 張り²)）。水草は大きく（ふつうに歩いて引くと
   * 握る力の手前で釣り合って止まる：ダッシュで引いたときだけ握る力を越えて滑る）
   */
  readonly slow?: number;
  /** 挟む所の太さ（指の開きを合わせる。省略 = 4 cm） */
  thick?(): number;
  /**
   * 獲物（エビ・小魚・ゴカイ）：挟む候補を選ぶときに優先し（CLAW_TUNE.preyPriority）、少し遠くから挟める（preyReach）
   */
  readonly prey?: boolean;
  /**
   * 生き物は追跡の対象。道具の長押しは手元だけで判定する。
   */
  readonly alive?: boolean;
  /** 押した瞬間だけを受け付ける面（草・寝具など）と、操作点に手を添える物。 */
  readonly manualOnly?: boolean;
  readonly handle?: boolean;
  readonly thinLine?: boolean;
  readonly pair?: GrabCreature;
  /** 柔らかさ（0 = 硬い … 1 = 柔らかい。挟んだ指が食い込む・揺れる。省略 = 0.5） */
  readonly soft?: number;
  /** 接触の音の種類（省略 = 'soft'） */
  readonly touchSound?: ClawTouchSound;
  /** いま挟めるか（穴から見えている・抜けていない） */
  grabbable(): boolean;
  /**
   * 重さ（把持を保つ「つなぎ」で、腕が伸びきった時にカニと分け合う。省略 = 動かない・踏ん張っている：カニの側が引かれる）
   */
  readonly mass?: number;
  /**
   * 見えている部分のうち from にいちばん近い点と、そこから表面までの距離（挟めないときは null）。
   * gap = 鋏の開ききった指の間（世界）。体の部位ごとの太さで挟めるかを決める生き物は、これより太い所を選ばない
   */
  nearest(from: readonly number[], gap?: number): { p: V3; d: number; radius?:number } | null;
  /** 鋏を伸ばす所（世界。挟んでいる間のつかみ点。挟もうとしている間は狙った点） */
  gripPoint(): readonly number[];
  /** 狙う点を決める（鋏を閉じ始めた。at = nearest の点） */
  aim(at: readonly number[]): void;
  onGrab(): void;
  onRelease(kind: 'release' | 'slip' | 'pop'): void;
  /**
   * 挟んでいる間：鋏の構えの前・今のフレームの位置（a0 → a1、刻みの間は補間）で体を進める。
   * 返り値：ばねの力（つかみ点にかけた力。世界、刻みで平均）・頭打ちにする前の力 / 握る力 の最大（over。急に強く引いた）・
   * 生き物が暴れている間の 張力 × 暴れる強さ / 握る力（tugOver。暴れているのに引いている）・ばねの伸び・抜けたか
   */
  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]): HeldStep;
}

/**
 * 挟んでいる生き物の 1 フレームの結果。done = 把持が物理的に続かない（抜けた・千切れて別の物になった・消えた）。
 * slip = done の理由が「握りが弱く体の端から滑り抜けた」。drag = 腕の伸びの上限を越えた分のうち、カニを寄せる量（世界）
 */
export type HeldStep = { force: V3; over: number; tugOver: number; stretch: number; done: boolean; slip?: boolean; drag?: V3 };

/**
 * 鋏の腕力・把持力の倍率：対応する基準鋏（初期のサワガニの同じ側）との指の長さの比の平方根。強い方の鋏が上限 2 倍を越える種は、
 * 両方の鋏を同じ割合で縮めて上限に収める（左右の比を残す。以前は左右を別々に 0.5〜2 倍へ切ったので、大型種では砕く大鋏と
 * 切る小鋏が同じ 2 倍になっていた）。下限 0.5 は鋏ごと。把持力を極端に上げない上限 2 倍はそのまま
 */
export function clawLeverage(shape: CrabShape, side: 'L' | 'R'): number {
  const raw = (s: 'L' | 'R') => Math.sqrt((clawShape(shape, s).gripLever * shape.palm[s]) / (LEGACY_SHAPE.gripLever * LEGACY_SHAPE.palm[s]));
  const strong = Math.max(raw('L'), raw('R'));
  return clamp(raw(side) * Math.min(1, 2 / strong), 0.5, 2);
}

/** 岩・流木（動かない物）として挟める材質と名前 */
const FIXED_NAME: Partial<Record<SurfaceMaterial, string>> = { rock: '岩', wood: '流木' };
/** 動かない物を挟む距離（構えた鋏の先から面まで）・握る力 */
const FIXED_REACH = 0.2;
const FIXED_GRIP = GRIP_FORCE * 1.25;

/**
 * 岩・流木（固定された物）を挟む：物は動かず、つかんだ点と鋏をばねでつなぐので、離れようとするとカニの方が引き戻される
 * （ぶら下がる・踏ん張る）。腕が伸びきったら、つかんだ所を支点に体が動く（GrabSystem.leash。開くまで外れない）。
 * 押した瞬間に何も届かず、岩・流木の面が届くときだけ挟む（閉じたまま歩いて勝手に岩をつかまない）
 */
export class FixedGrip implements GrabCreature {
  name = '岩';
  readonly p: V3 = [0, 0, 0];
  readonly rb = 0.05;
  readonly grip = FIXED_GRIP;
  private held = false;

  constructor(private readonly world: AquariumWorld) {}

  grabbable(): boolean {
    return true;
  }

  nearest(from: readonly number[], _gap?: number, propOnly = false): { p: V3; d: number } | null {
    const w = this.world;
    const [x,y,z] = from;
    // 把持は登攀可否から独立。指先から最も近い固体の投影点が実際の棚・取っ手に載るかを調べる。
    const d = w.contactSolid(x,y,z);
    if (d > FIXED_REACH * HOLD_CTX.reach || d < -0.05) return null;
    const n = w.contactNormal(x,y,z);
    const p: V3 = [x-n[0]*d,y-n[1]*d,z-n[2]*d];
    if (Math.abs(w.contactSolid(...p)) > .035) return null;
    const support = w.stand.props.find(q => q.gripName && q.solid && Math.abs(q.sd(...p)) < .018);
    if (support?.joint?.controlsAt(p) || (propOnly && !support)) return null;
    const name = support?.gripName ?? FIXED_NAME[w.surfaceMaterial(p[0]+n[0]*.02,p[1]+n[1]*.02,p[2]+n[2]*.02)];
    if (!name) return null;
    if (!this.held) this.name = name;
    return { p, d: Math.max(0, d) };
  }

  gripPoint(): readonly number[] {
    return this.p;
  }

  aim(at: readonly number[]) {
    this.p[0] = at[0];
    this.p[1] = at[1];
    this.p[2] = at[2];
  }

  onGrab() {
    this.held = true;
  }

  onRelease() {
    this.held = false;
  }

  stepHeld(dt: number, a0: readonly number[], a1: readonly number[]) {
    // 物は動かない（重さは大きく）：ばねの力がそのままカニへ返る
    const ex = a1[0] - this.p[0], ey = a1[1] - this.p[1], ez = a1[2] - this.p[2];
    const k = dt > 0 ? 1 / dt : 0;
    const out: V3 = [0, 0, 0];
    const raw = clawSpring(ex, ey, ez, (a1[0] - a0[0]) * k, (a1[1] - a0[1]) * k, (a1[2] - a0[2]) * k, 2.0, this.grip, out);
    return { force: out, over: raw / this.grip, tugOver: 0, stretch: Math.hypot(ex, ey, ez), done: false };
  }
}

/** 挟める物か生き物 */
export type Grabbable = Prop | GrabCreature;

/** 届く物・生き物と、構えた鋏の先からの距離・狙う点 */
interface Picked {
  prop: Prop | null;
  creature: GrabCreature | null;
  d: number;
  at: readonly number[];
}

export type GrabState = 'idle' | 'closing' | 'holding' | 'empty';

/** 離した・滑った・抜けた出来事（表示用） */
/** 挟んだ瞬間の接触の音（石：コツッ・水草：クシュッ・生き物：柔らかく湿った音・流木：コトッ） */
export type ClawTouchSound = 'stone' | 'shell' | 'plant' | 'soft' | 'wood' | 'glass';
/**
 * 鋏の出来事。shut = 何も挟まずに閉じきった（空振り：カチッ）
 */
export type GrabEvent = { kind: 'grab' | 'release' | 'slip' | 'miss' | 'heavy' | 'pop' | 'shut'; prop: Grabbable | null };

/** カニへ返す、挟んだ物の手応え（CrabController の CrabInput.tow） */
export interface Tow {
  /** 加速度（世界） */
  ax: number;
  ay: number;
  az: number;
  /** 速さの上限に掛ける割合（重い物ほど小さい） */
  slow: number;
  /**
   * 持ち上げられない物を挟んでいる間の、腕のつなぎ（2026-12-14 第 2 版）：p = つかみ点（世界）、lim = 腕が伸びきった・関節の範囲で
   * 届かなくなった度合い（0..1。物の重さの比を掛けた値）。壁・天井に張り付いている間、体の中心からつかみ点を離す向きの速さを lim の
   * 割合だけ消す（腕が届く範囲までは登れ、伸びきった所で止まる。位置を後から戻す leash だけでは登る速さと引き戻しが行き来して震えた）。
   * 以前（PR #136）は持ち上げられない物を挟んでいると張り付きそのものを始めなかった
   */
  tethers?: { p: V3; lim: number }[];
}

/**
 * 生き物を引っ張るときの反作用を受けるカニの重さ（物より重い = 足を砂に踏ん張っている。小さいと、生き物に穴へ
 * 引きずり込まれる）・速さの上限の落ち方（張力 / 握る力 の 2 乗に掛ける）
 */
const CRAB_MASS_TUG = 1.0;
/** 接地したカニの脚が足場で受けられる横の力（重さ 1 あたり。crabMass は踏ん張り CLAW_TUNE.brace を含む） */
const FOOT_GRIP = 1.6;
const TUG_SLOW = 0.75;
/** 生き物が滑り落ちるまで：握る力を越えて引いている時間の上限（越えた量が大きいほど早く溜まる。緩めると減る） */
export const TUG_SLIP_T = 0.8;

export class GrabSystem {
  state: GrabState = 'idle';
  /** 挟んでいる物・挟もうとしている物（生き物のときは null で creature） */
  target: Prop | null = null;
  /** 挟んでいる・挟もうとしている生き物 */
  creature: GrabCreature | null = null;
  /** 挟める生き物（巣穴のスナモグリ。main が入れる） */
  readonly creatures: GrabCreature[] = [];
  /** つかみ点（物の座標） */
  local: [number, number, number] = [0, 0, 0];
  /** 閉じ具合（0 = 開き、1 = 閉じ）と、構えの重み */
  close = 0;
  private closeT = 0;
  private retryT = 0;
  private slipT = 0;
  private heavyT = 0;
  private prevAnchor: [number, number, number] | null = null;
  private prevCrab: [number, number, number] = [0, 0, 0];
  /** 生き物を挟んでいる間の、ならした鋏の構えの位置（離したら null） */
  private fAnchor: [number, number, number] | null = null;
  /** 挟んでいる物の手応え（次のフレームのカニの入力） */
  tow: Tow | null = null;
  /** 口へ運ぶ獲物が岩に当たっても、腕のばねが体まで引き戻し続けない。 */
  get bodyTow(): Tow | null {
    return this.feeding && this.holdingCreature ? null : this.tow;
  }
  /** ばねの伸び・力（表示・自動検証用） */
  stretch = 0;
  /** 重さの手応え（ばねの力 / 握る力 を約 0.4 秒でならした値。表示用：歩き出し・跳んだ瞬間の引っ張りでは跳ねない） */
  strain = 0;
  /** 生き物を引っ張っている：このフレームの 張力 / 握る力（ならさない）・握る力を越えて引いている量（頭打ち前の力 / 握る力） */
  load = 0;
  over = 0;
  readonly force: [number, number, number] = [0, 0, 0];
  readonly events: GrabEvent[] = [];
  readonly stats = { grabs: 0, releases: 0, slips: 0, misses: 0, touchGrabs: 0, maxStretch: 0, creatureGrabs: 0, creatureSlips: 0, pops: 0, maxOver: 0 };
  /** 押していない・挟める物の候補（案内の表示用） */
  hint: Grabbable | null = null;
  /** hint のつかみ点（案内の輪を出す所） */
  hintAt: V3 | null = null;
  /**
   * 近くにあるが、まだ鋏の届かない物（狙いの補助：挟むを押している間はカニがそちらへ鋏を向け、案内の輪を薄く出す）。
   * 体の中心から ASSIST_R 以内・体の前の半分の側だけ
   */
  near: { target: Grabbable; at: V3; d: number } | null = null;
  /** 腕の向きを動かしている（鋏を構えて見せる。CrabRig へ） */
  aiming = false;
  /** 景色の小石・貝殻（AquaDecor の、まだ動いていない物）：挟む候補に入れる。挟んだ瞬間に promote で物理の物にする */
  ghosts: (x:number,z:number,reach:number) => Iterable<Prop> = () => [];
  promote: (pr: Prop) => void = () => {};
  /** 岩・流木（動かない物）を挟む */
  readonly fixed: FixedGrip;
  /**
   * 挟んだ物を口元へ運んで食べている（AquaEat。main が毎フレーム書く）：鋏が届かない・ばねが伸びた・強く引いたことによる
   * 滑りを止める（口元へ引き寄せている物を、構えを動かしたせいで落とさない）
   */
  feeding = false;
  /**
   * 握る強さ（main が毎フレーム書く。0..1）：ふだんは 1（ボタン）・ゲームパッドのトリガーの押し込み。ハサミ集中モード（focus）では
   * 開閉そのもの（離すと開き、押し込むほど閉じる。物に触れた後は押し込んだ分だけ握る力が増える）
   */
  squeeze = 1;
  /** ハサミ集中モード：狙いの補助を使わず、鋏の口のすぐ前の物だけを挟む。開閉は squeeze に従う（連続） */
  focus = false;
  /** 集中モードの閉じ具合（squeeze を閉じる速さで追った値）と、挟んだ後の握る強さ（0..1。触れた所から押し込んだ分） */
  private sq = 0;
  gripNow = 1;
  /** 挟む物の太さに合わせた指の開き（rad。触れた所）・近づく前の開き・触れる閉じ具合（0..1） */
  width = 0.3;
  preOpen = OPEN_MAX;
  c0 = 0.5;
  /** 挟んだときの、鋏に対する物の向き（鋏と一緒に回す） */
  private rel: Q4 | null = null;
  /** 最後に離した物（すぐ挟み直すときは優先し、少し遠くても届く）と、その残り時間 */
  private lastRel: { target: Grabbable; t: number } | null = null;
  /** 前のフレームの案内の物（狙いを切り替えにくくする：近い物が並んでいても、案内と違う物を挟まない） */
  private hintPrev: Grabbable | null = null;
  /** 離した・滑った位置（挟み直しの検証用） */
  readonly regrab = { releases: 0, quick: 0 };
  /** つかみ点が滑った距離の合計（握る力が足りない） */
  slid = 0;
  /** モードを切り替えた直後：押し直すまで挟んだまま（setCarry） */
  carry = false;
  /** 部位欠損（AquaLimbs）：このハサミが無い。挟めない・挟んでいた物は離す・案内を出さない */
  disabled = false;

  /** 空振り後は操作物の自動把持を手元に絞る */
  private get holdLive(): boolean {
    return CLAW_TUNE.holdLive >= 0.5;
  }

  /** 切り替えで引き継いだ保持をその手の新しい操作へ渡す。短いタップでも有効。 */
  takeControl() {
    this.carry = false;
  }

  keepGrip() {
    this.carry = this.state === 'holding';
  }

  /** 離して 0.5 秒以内の物を、開いた鋏の先で押さない。 */
  get justReleased(): Prop | null {
    const L = this.lastRel;
    return L && L.t > 0.7 && L.target instanceof Prop ? L.target : null;
  }

  /**
   * モードの切り替え（通常 ↔ ハサミ集中）：挟んでいる物は、新しいモードで一度押し直すまで手放さない。開閉の状態も引き継ぐ
   * （閉じている鋏が切り替えた瞬間に開かない）
   */
  setMode(focus: boolean) {
    if (focus === this.focus) return;
    this.keepGrip();
    if (focus) {
      this.sq = this.state === 'holding' ? Math.min(1, this.c0 + 0.45) : 0;
      if (this.state === 'empty' || this.state === 'closing') {
        this.state = 'idle';
        this.target = null;
        this.creature = null;
      }
    } else if (this.state === 'closing') {
      this.state = 'idle';
      this.target = null;
      this.creature = null;
    }
    this.focus = focus;
    this.hint = null;
    this.near = null;
  }

  constructor(private readonly world: AquariumWorld, readonly props: PropSystem) {
    this.fixed = new FixedGrip(world);
  }

  /** 物を挟んだ（挟んでいる鋏の数を数える：両方のハサミで同じ物を持てる） */
  private holdProp(pr: Prop) {
    pr.holders++;
    pr.held = true;
    pr.anchored = !this.props.liftable(pr);
    pr.wake();
  }

  private unholdProp(pr: Prop) {
    pr.holders = Math.max(0, pr.holders - 1);
    pr.held = pr.holders > 0;
    if (!pr.held) pr.anchored = false;
    if (!pr.held) pr.eating = false;
    pr.wake();
  }

  /**
   * 食べ終えた：挟んでいた物・生き物を、出来事（離した音）を出さずに手放して鋏を空にする（物・生き物を世界から消すのは呼んだ側）。
   * 鋏は閉じたまま空（押し続けていても、一度離すまで次の物を挟まない：empty の待ち）
   */
  consume() {
    if (this.state === 'holding' && this.target) {
      this.unholdProp(this.target);
      this.target.eating = false;
    } else if (this.state === 'holding' && this.creature) this.creature.onRelease('release');
    this.state = 'empty';
    this.retryT = 0.8;
    this.target = null;
    this.creature = null;
    this.tow = null;
    this.slipT = 0;
    this.load = this.over = 0;
    this.fAnchor = null;
    this.feeding = false;
  }

  /** 挟んでいる・閉じている（構え・案内の判定用） */
  get busy(): boolean {
    return this.state !== 'idle';
  }

  get holding(): Prop | null {
    return this.state === 'holding' ? this.target : null;
  }

  /** 挟んでいる生き物 */
  get holdingCreature(): GrabCreature | null {
    return this.state === 'holding' ? this.creature : null;
  }

  /** 挟んでいる物か生き物（表示用） */
  get held(): Grabbable | null {
    return this.holding ?? this.holdingCreature;
  }

  /** 滑りそうな度合い（0..1。生き物を握る力より強く引いている時間 / TUG_SLIP_T） */
  get warn(): number {
    if (this.holdingCreature) return clamp(this.slipT / TUG_SLIP_T, 0, 1);
    // 物：滑り落ちるまでの時間の割合と、つかみ点が滑っている速さ（2.5 cm / 秒で最大）
    return this.holding ? clamp(Math.max(this.slipT / CLAW_TUNE.slipT, this.slideV / 0.025), 0, 1) : 0;
  }

  /** つかみ点が滑っている速さ（m / 秒。ならした値） */
  slideV = 0;

  /** 挟んでいる物の柔らかさ（0 = 硬い … 1）。指の食い込み・揺れ（CrabRig）と接触の音 */
  get softness(): number {
    const pr = this.holding;
    if (pr) return pr.food ? 0.55 : 0;
    const cr = this.holdingCreature;
    return cr ? (cr === this.fixed ? 0 : cr.soft ?? 0.5) : 0;
  }

  /** 挟んだ物の接触の音の種類 */
  touchSound(): ClawTouchSound {
    const pr = this.target;
    if (pr?.field?.material === 'foam') return 'soft';
    if (pr) return pr.food ? 'plant' : pr.kind === 'shell' || pr.kind === 'snailShell' || pr.kind === 'molt' || pr.kind === 'limb' || pr.kind === 'corpse' ? 'shell' : 'stone';
    const cr = this.creature;
    if (cr === this.fixed) return this.fixed.name === 'ろ過マット' ? 'soft' : this.fixed.name === '岩' ? 'stone' : 'wood';
    return cr?.touchSound ?? 'soft';
  }

  /**
   * 鋏の構え（CrabRig.grip へ渡す）。target = 鋏を伸ばす所（世界）。width = 物に触れる指の開き、pre = 近づく間の開き、
   * analog = 開閉が握る強さに従う（集中モード）、grip = 握る強さ
   */
  rigGrip(): { on: boolean; close: number; hold: boolean; target: [number, number, number] | null; shake: number; width: number; pre: number; analog: boolean; grip: number; c0: number; soft: number; hang: boolean } {
    const busy = this.state === 'closing' || this.state === 'holding';
    let t: [number, number, number] | null = null;
    if (busy && this.target) t = this.props.toWorld(this.target, this.local);
    else if (busy && this.creature) {
      const g = this.creature.gripPoint();
      t = [g[0], g[1], g[2]];
    }
    return {
      // （集中モードでは開いていても鋏の先をいつも目標へ：操作した所に鋏がある）
      on: this.state !== 'idle' || this.aiming || this.focus, close: this.close, hold: this.state === 'holding', target: t, shake: this.warn,
      width: this.width, pre: this.preOpen, analog: this.focus, grip: this.state === 'holding' ? this.gripNow : 0, c0: this.c0, soft: this.softness,
      hang: this.state === 'holding' && this.hangNow,
    };
  }

  /** 挟む物・生き物の太さから、指の開き（触れる所・近づく間）と触れる閉じ具合を決める（k = 鋏の大きさ） */
  private fitWidth(pr: Prop | null, cr: GrabCreature | null) {
    const t = pr ? 2 * Math.min(...pr.semi) : cr?.thick ? cr.thick() : 0.04;
    this.width = Math.asin(clamp((Math.min(t, 0.30 * this.gripLever) - this.gripContact) / this.gripLever, 0.05, 0.95));
    this.preOpen = this.maxOpening < OPEN_MAX ? this.maxOpening : Math.max(OPEN_MAX, this.width + 0.12);
    // 集中モードで指が物に触れる押し込み（0.3〜0.7）：細い物ほど深く押し込んでから触れる。そこから先が握る強さ
    this.c0 = clamp(0.3 + 0.4 * (1 - this.width / this.maxOpening), 0.3, 0.7);
  }

  /**
   * 物 pr をすぐ挟んだ状態にする（第 5 段階：引き抜いた・ちぎった水草を、そのまま挟んでいる物にする）。at = つかみ点（世界）
   */
  forceHold(pr: Prop, at: readonly number[]) {
    if (this.state !== 'idle') this.release();
    if (!this.props.props.includes(pr)) this.props.props.push(pr);
    this.state = 'holding';
    this.target = pr;
    this.creature = null;
    this.close = 1;
    this.local = this.props.surfaceLocal(pr, at[0], at[1], at[2]);
    this.holdProp(pr);
    this.fitWidth(pr, null);
    this.rel = null;
    this.qGrab = [pr.q[0], pr.q[1], pr.q[2], pr.q[3]];
    this.twistAtGrab = this.twist;
    if (this.focus) this.sq = Math.max(this.sq, this.c0 + 0.1);
    this.slipT = this.heavyT = 0;
    this.events.push({ kind: 'grab', prop: pr });
  }

  /** 分離した面を挟み続ける。閉じ具合と操作中の入力を引き継ぐ。 */
  transferHold(from: Prop, to: Prop | null, at: V3) {
    if (this.holding !== from) return;
    if (!to) {
      this.release('pop');
      return;
    }
    this.unholdProp(from);
    this.target = to;
    this.local = this.props.surfaceLocal(to, ...at);
    this.holdProp(to);
    this.qGrab = [...to.q];
    this.twistAtGrab = this.twist;
    this.slipT = this.heavyT = 0;
  }

  /** すぐ離す（瞬間移動・管に入った等）。kind = 離した理由（生き物が抜けたときは 'pop'） */
  release(kind: 'release' | 'slip' | 'pop' = 'release') {
    this.carry = false;
    const was = this.state === 'holding' ? (this.target ?? this.creature) : null;
    if (was && kind !== 'pop') {
      this.lastRel = { target: was, t: 1.2 };
      this.regrab.releases++;
    }
    this.rel = null;
    if (this.state === 'holding' && this.target) {
      this.unholdProp(this.target);
      this.events.push({ kind: kind === 'pop' ? 'release' : kind, prop: this.target });
      if (kind === 'slip') this.stats.slips++;
      else this.stats.releases++;
    } else if (this.state === 'holding' && this.creature) {
      this.creature.onRelease(kind);
      this.events.push({ kind, prop: this.creature });
      if (kind === 'slip') {
        this.stats.slips++;
        this.stats.creatureSlips++;
      } else if (kind === 'pop') this.stats.pops++;
      else this.stats.releases++;
    }
    this.state = 'idle';
    this.target = null;
    this.creature = null;
    this.tow = null;
    this.slipT = 0;
    this.load = this.over = 0;
    this.fAnchor = null;
    this.feeding = false;
  }

  /**
   * 構えた鋏の先から届く物（物の表面までの距離が reach 以内。ガラス・岩越しには挟めない）。近い物が並んでいるときは、
   * 距離に、鋏の向き（付け根 → 構え）から外れた量・前のフレームの案内の物（切り替えにくくする）・すぐ挟み直す物（離して 1.2 秒）・
   * 狙いの補助で腕を向けていた物を足し引きした点数でいちばん良い物を選ぶ（案内の輪と挟む物が食い違わない・横の物を誤ってつかまない）
   */
  private pick(claw: ClawView, from: readonly number[], reach: number, touch = false, live = false): Picked | null {
    let best: Picked | null = null;
    let bestS = Infinity;
    const sh = claw.shoulder, mouth = claw.pinch, T = CLAW_TUNE;
    const fx0 = from[0] - sh[0], fy0 = from[1] - sh[1], fz0 = from[2] - sh[2], fl0 = Math.hypot(fx0, fy0, fz0) || 1;
    // 鋏の向きの線（水平）：付け根 → 構えた鋏の先（集中モードは鋏の口）
    const hl = Math.hypot(fx0, fz0), hx = hl > 1e-4 ? fx0 / hl : 0, hz = hl > 1e-4 ? fz0 / hl : 0;
    const quick = this.lastRel && this.lastRel.t > 0 ? this.lastRel.target : null;
    const nearT = this.near?.target ?? null;
    /** 鋏の狙い：横のずれ（m）と、直接狙っている・開口部にある度合い（0..1）。dm = 鋏の口から表面まで */
    const aimOf = (at: readonly number[], dm: number): { side: number; direct: number } => {
      const rx = at[0] - sh[0], rz = at[2] - sh[2];
      const along = rx * hx + rz * hz;
      // （付け根より後ろの物は、付け根からの距離をずれとする）
      const side = hl <= 1e-4 ? 0 : along > 0 ? Math.abs(rx * hz - rz * hx) : Math.hypot(rx, rz);
      const aimed = T.aimWidth > 0 && along > 0 ? clamp(1 - side / T.aimWidth, 0, 1) : 0;
      const inMouth = T.mouthR > 0 ? clamp(1 - dm / T.mouthR, 0, 1) : 0;
      return { side, direct: Math.max(aimed, inMouth) };
    };
    const score = (d: number, at: readonly number[], t: Grabbable, dm: number): number => {
      const ax = at[0] - sh[0], ay = at[1] - sh[1], az = at[2] - sh[2], al = Math.hypot(ax, ay, az) || 1;
      const cos = (ax * fx0 + ay * fy0 + az * fz0) / (al * fl0);
      const A = aimOf(at, dm);
      // 手元にあるか、鋏の向きと高さの両方が合う物だけ。遠くの道具へ自動で振り向かない。
      if (live && !(t as GrabCreature).alive) {
        const line = (t as GrabCreature).thinLine;
        const near = (line ? .09 : .065) * this.reachK;
        if (dm > near && (this.focus || A.direct < .3 || d > .15 * this.reachK)) return Infinity;
      }
      let s = d + (this.focus ? 0 : 0.05 * (1 - cos)) + T.aimSide * A.side;
      if (T.mouthR > 0) s -= T.mouthBonus * clamp(1 - dm / T.mouthR, 0, 1);
      // 獲物（エビ・小魚・ゴカイ）を優先し、小石は選びにくく（周りの小石に狙いが吸われない）。直接狙った・開口部にある小石は減点しない
      if ((t as GrabCreature).prey) s -= T.preyPriority;
      else if (t instanceof Prop && isGravel(t)) {
        // 閉じたまま歩いて届いた小石：狙っていなければ挟まない（周りの小石に吸い付かない）
        if (touch && A.direct < T.touchPebbleAim) return Infinity;
        s += T.pebblePenalty * (1 - A.direct);
      }
      if (t === this.hintPrev) s -= 0.025;
      if (t === quick) s -= 0.04;
      if (t === nearT) s -= 0.02;
      return s;
    };
    const test = (pr: Prop) => {
      // 同じ個体のもう一方が閉じる途中なら待つ。別個体とはそれぞれ届いた点で同時に閉じられる。
      const o = this.other;
      if (pr.fixed || (live && (isGravel(pr) || pr.kind === 'weed'))) return;
      if (o && o.state === 'closing' && o.target === pr) return;
      const rq = reach + (pr === quick ? 0.04 : 0);
      // 遠い物は楕円体の距離を測らない（景色の小石は数百個ある）
      if (Math.hypot(pr.p[0] - from[0], pr.p[1] - from[1], pr.p[2] - from[2]) > rq + pr.rb) return;
      const d = this.props.surfaceDist(pr, from[0], from[1], from[2]);
      if (d > rq) return;
      // 付け根からつかみ点までの間に固体（ガラス・岩・砂）が無い
      const l = this.props.surfaceLocal(pr, from[0], from[1], from[2]);
      if (this.occupied(pr, l)) return;
      const gp = this.props.toWorld(pr, l);
      // 両方で持つとき：もう 1 本のつかみ点のすぐそばは挟まない（鋏どうしが重ならない）
      if (o && o.target === pr && o.state === 'holding') {
        const og = this.props.toWorld(pr, o.local);
        if (Math.hypot(og[0] - gp[0], og[1] - gp[1], og[2] - gp[2]) < 0.06) return;
      }
      const dm = from === mouth ? d : this.props.surfaceDist(pr, mouth[0], mouth[1], mouth[2]);
      const s = score(d, gp, pr, dm);
      if (s >= bestS) return;
      if (this.reachable(claw, gp, (x, y, z) => this.props.surfaceDist(pr, x, y, z) > 0.02)) {
        best = { prop: pr, creature: null, d, at: gp };
        bestS = s;
      }
    };
    if (this.requestedProp) test(this.requestedProp);
    else for (const pr of this.props.props) test(pr);
    for (const pr of this.ghosts(from[0],from[2],reach+.04)) test(pr);
    // 巣穴の生き物：見えている部分（挟める所の球）。初心者でも狙えるよう、物より少し遠くから挟める（CREATURE_BONUS）。
    // 比べるときは足した分を引く（同じ距離なら物より生き物を選ぶ）。集中モードは足さない（鋏の口の前の物だけ）
    for (const cr of this.creatures) {
      // もう 1 本の鋏が挟んでいる生き物は挟まない（ゴカイの 2 か所目は、ゴカイの側が別の窓口 grip2 を出す）
      if (!cr.grabbable() || this.reserved(cr) || (live && cr.manualOnly)) continue;
      // 構えた鋏の先にいちばん近い点。腕の付け根から届かなければ、付け根にいちばん近い点も試す（腕を伸ばして挟む）
      for (const o of this.focus ? [from] : [from, claw.shoulder]) {
        const n = cr.nearest(o, this.clawGap);
        if (!n) continue;
        const d0 = o === from ? n.d : (cr.nearest(from, this.clawGap)?.d ?? n.d);
        // （獲物：エビ・小魚・ゴカイは少し遠くから。集中モードは半分）
        const bonus = (this.focus ? (cr.thinLine ? .025 : 0) : (cr.bonus ?? CLAW_TUNE.creatureBonus) + (cr === quick ? 0.04 : 0)) + (cr.prey ? CLAW_TUNE.preyReach * (this.focus ? 0.5 : 1) : 0);
        const d = d0 - bonus;
        if (d0 > reach + bonus) continue;
        const dm = o === mouth ? n.d : (cr.nearest(mouth, this.clawGap)?.d ?? Infinity);
        const s = score(d, n.p, cr, dm);
        if (s >= bestS) continue;
        // 獲物（エビ・小魚・ゴカイ）：届くかは体の中心ではなく、鋏の側の表面（中心から鋏へ 体の半径分）で調べる（表面には届くのに
        // 中心が腕の長さの外で挟めなかった。2026-11-29）
        let at: V3 = n.p;
        if (cr.prey || cr.thinLine) {
          const ex = o[0] - n.p[0], ey = o[1] - n.p[1], ez = o[2] - n.p[2], el = Math.hypot(ex, ey, ez);
          const rr = Math.max(0, Math.min(cr.thinLine ? n.radius ?? cr.rb : .06, el - n.d));
          if (el > 1e-4) at = [n.p[0] + (ex / el) * rr, n.p[1] + (ey / el) * rr, n.p[2] + (ez / el) * rr];
        }
        if (this.reachable(claw, at, (x, y, z) => (cr.nearest([x, y, z], this.clawGap)?.d ?? 1) > 0.03, CREATURE_ARM_EXTRA)) {
          best = { prop: null, creature: cr, d, at: n.p };
          bestS = s;
          break;
        }
      }
    }
    return best;
  }

  /**
   * 狙いの補助：体の中心から ASSIST_R 以内で、体の前の半分の側にある、いちばん近い挟める物（届く物は除く。hint が出す）
   */
  private findNear(crab: CrabController, live = false): { target: Grabbable; at: V3; d: number } | null {
    const cx = crab.x, cy = crab.y + crab.radius, cz = crab.z;
    const fx = Math.sin(crab.heading), fz = Math.cos(crab.heading);
    let best: { target: Grabbable; at: V3; d: number } | null = null;
    const prev = this.near?.target ?? null;
    // 吸着の強さ 0：腕・体を物へ向けない
    if (CLAW_TUNE.snap <= 0) return null;
    const consider = (target: Grabbable, at: readonly number[]) => {
      const dx = at[0] - cx, dy = at[1] - cy, dz = at[2] - cz;
      const d0 = Math.hypot(dx, dy, dz);
      // 前のフレームに腕を向けていた物は切り替えにくく（近い物が並んでいても腕が行ったり来たりしない）。
      // 小石は後回し（pebbleNear。小石だけなら小石へ向く）
      const d = d0 - (target === prev ? 0.08 : 0) + (target instanceof Prop && isGravel(target) ? CLAW_TUNE.pebbleNear : 0);
      if (d0 > CLAW_TUNE.assistR || Math.abs(dy) > 0.45 || (best && d >= best.d)) return;
      // 体の前の側（横・後ろの物へ急に向き直らない）
      const hl = Math.hypot(dx, dz);
      if (hl > 0.05 && (dx * fx + dz * fz) / hl < -0.2) return;
      best = { target, at: [at[0], at[1], at[2]], d };
    };
    const scan = (pr: Prop) => {
      if ((pr.held && (!this.partners.length || this.occupied(pr))) || pr.fixed || Math.hypot(pr.p[0] - cx, pr.p[2] - cz) > CLAW_TUNE.assistR + pr.rb) return;
      consider(pr, pr.p);
    };
    if (!live) {
      if (this.requestedProp) scan(this.requestedProp);
      else for (const pr of this.props.props) scan(pr);
      for (const pr of this.ghosts(cx,cz,CLAW_TUNE.assistR)) scan(pr);
    }
    for (const cr of this.creatures) {
      if (!cr.grabbable() || this.partners.some(hand => hand.creature === cr) || (live && !cr.alive)) continue;
      const n = cr.nearest([cx, cy, cz], this.clawGap);
      if (n) consider(cr, n.p);
    }
    return best;
  }

  /** 腕を伸ばして届く（付け根から ARM_REACH 以内）・付け根からつかみ点までの間に固体が無い（away = その点が挟む物から離れている） */
  private reachable(claw: ClawView, gp: readonly number[], away: (x: number, y: number, z: number) => boolean, extra = 0): boolean {
    // （集中モード：鋏の口の前の物を挟むので、腕を伸ばしきるところ（+2 cm）まで）
    if (Math.hypot(gp[0] - claw.shoulder[0], gp[1] - claw.shoulder[1], gp[2] - claw.shoulder[2]) > this.armReach + extra + (this.focus ? 0.02 : 0)) return false;
    for (let i = 1; i <= 4; i++) {
      const f = i / 5;
      const x = lerp(claw.shoulder[0], gp[0], f), y = lerp(claw.shoulder[1], gp[1], f), z = lerp(claw.shoulder[2], gp[2], f);
      if (this.world.contactSolid(x, y, z) < 0.005 && away(x, y, z)) return false;
    }
    return true;
  }

  /** つかみ点を決める（鋏の先に近い表面の点を、少し内側へ） */
  private aimAt(pr: Prop, from: readonly number[]) {
    const l = this.props.surfaceLocal(pr, from[0], from[1], from[2]);
    const k = Math.max(0, 1 - 0.006 / (Math.hypot(l[0], l[1], l[2]) || 1));
    this.local = [l[0] * k, l[1] * k, l[2] * k];
  }

  /**
   * 挟もうとする物・生き物を決めて、鋏を閉じ始める。景色の物（ghost）なら、ここで物理の物にする。
   * fresh（押した瞬間）で何も届かなければ、岩・流木の面が届くか調べる（閉じたまま歩いている間は岩をつかまない）
   */
  private beginClose(c: Picked | null, anchor: readonly number[], claw: ClawView, fresh: boolean) {
    if (!c && fresh && !this.requestedProp) {
      // 構えた鋏の先にいちばん近い面の点。腕が届かなければ、付け根にいちばん近い面の点（腕を伸ばしてつかむ）
      // 壁に沿った構えでは、肩の真下は近すぎて腕を畳めない。実際の鋏先も試す。
      for (const o of [anchor, claw.pinch, claw.shoulder]) {
        const n = this.fixed.nearest(o, undefined, o === claw.pinch);
        if (n && this.reachable(claw, n.p, (x, y, z) => this.world.climbSolid(x, y, z) > 0.03, CREATURE_ARM_EXTRA)) {
          c = { prop: null, creature: this.fixed, d: n.d, at: n.p };
          break;
        }
      }
    }
    this.state = 'closing';
    this.closeT = 0;
    this.target = c?.prop ?? null;
    this.creature = c?.creature ?? null;
    if (c?.prop && c.prop.decor >= 0 && !this.props.props.includes(c.prop)) this.promote(c.prop);
    if (c?.prop) this.aimAt(c.prop, anchor);
    if (c?.creature) c.creature.aim(c.at);
    this.fitWidth(this.target, this.creature);
  }

  /** 挟んだ（closing → holding）：物なら挟んでいる鋏の数を数え、鋏に対する向きを覚える */
  private onHold(pr: Prop | null, cr: GrabCreature | null, claw: ClawView) {
    this.state = 'holding';
    this.slipT = this.heavyT = 0;
    this.stats.grabs++;
    if (this.lastRel && this.lastRel.t > 0 && this.lastRel.target === (pr ?? cr)) this.regrab.quick++;
    this.lastRel = null;
    if (pr) {
      this.holdProp(pr);
      this.rel = claw.handQ ? qmul(qconj(claw.handQ), pr.q) : null;
      this.qGrab = [pr.q[0], pr.q[1], pr.q[2], pr.q[3]];
      this.twistAtGrab = this.twist;
    } else if (cr) {
      cr.onGrab();
      this.stats.creatureGrabs++;
    }
    this.events.push({ kind: 'grab', prop: pr ?? cr });
  }

  /**
   * 1 フレーム。held = 挟むボタンを押している。crab = いまのカニ、claw = 鋏の見た目（CrabRig。このフレームの姿勢）。
   * 物の時間もここで進める（挟んでいなくても）
   */
  update(dt: number, held: boolean, crab: CrabController, claw: ClawView) {
    const req = this.pre(dt, held, crab, claw);
    const r = this.props.update(dt, crab, req);
    this.post(dt, crab, claw, r);
  }

  /** このフレームの鋏の構え（pre で決め、post で使う）と、挟めない状態か */
  private anchorNow: [number, number, number] = [0, 0, 0];
  private blockedNow = false;
  /** 腕の届く長さ（付け根から。左の小さな鋏は短い） */
  armReach = ARM_REACH;
  private maxOpening = OPEN_MAX;
  private leverage = 1;
  private gripLever = LEGACY_SHAPE.gripLever * LEGACY_SHAPE.palm.R;
  private gripContact = LEGACY_SHAPE.gripContact * LEGACY_SHAPE.palm.R;
  /** 開ききった指の間（世界。挟める部位の太さの上限：生き物の体の部位ごとの太さと比べる） */
  get clawGap(): number {
    return this.gripContact + this.gripLever * Math.sin(this.maxOpening);
  }

  private side: 'L' | 'R' = 'R';
  private armStrength = 1;
  private gripCapacity = 1;
  /** 挟む物を探す距離の体格の倍率（reachScale） */
  private reachK = 1;
  private clawSpeed = 1;

  setClawShape(shape: CrabShape, side: 'L' | 'R') {
    this.side = side;
    const length = clawReach(shape, side);
    const legacyLength = clawReach(LEGACY_SHAPE, 'R');
    const claw = clawShape(shape, side);
    const lever = claw.gripLever * shape.palm[side], contact = claw.gripContact * shape.palm[side];
    // 実測した肩→手首→指先の長さを持つリグには、クラシックの補正率を掛けない。
    // Use the same opening limit as the visible claw. Leverage is a
    // bounded gameplay ratio relative to the corresponding reference claw.
    this.maxOpening = shape.travel ? Math.min(OPEN_MAX,shape.maxOpen![side]) : OPEN_MAX;
    this.leverage = shape.travel ? clawLeverage(shape, side) : 1;
    this.armReach = shape.articulate ? length : ARM_REACH * length / legacyLength;
    this.prevAnchor = this.fAnchor = null;
    if (this.gripLever === lever && this.gripContact === contact) return;
    this.gripLever = lever;
    this.gripContact = contact;
    if (this.state === 'holding' || this.state === 'closing') this.fitWidth(this.target, this.creature);
  }
  /** もう 1 本の鋏（左右で同じ物・生き物を挟まない） */
  other: GrabSystem | null = null;
  /** Another body can reach a different point on the same object. Keep its two hands
   * separate from "other" (the other claw on this body). */
  partners: readonly GrabSystem[] = [];
  /** 手伝いの鋏は頼まれた物だけを狙う。別の小石などに持ち替えない。 */
  requestedProp?: Prop;

  private occupied(pr: Prop, point?: V3) {
    if (!pr.held) return false;
    let known = this.other?.holding === pr ? 1 : 0;
    for (const hand of this.partners) {
      if (hand.holding !== pr) continue;
      if (point && Math.hypot(point[0]-hand.local[0], point[1]-hand.local[1], point[2]-hand.local[2]) < .06) return true;
      known++;
    }
    return !known || known !== pr.holders;
  }

  private reserved(cr: GrabCreature) {
    return this.other?.creature === cr || this.partners.some(hand => hand.creature === cr);
  }

  /**
   * 1 フレームの前半：押している・離した・閉じ具合の状態を進め、挟んでいる物のばねの要求を返す（物の時間は進めない。
   * 2 本の鋏で 1 回だけ PropSystem.updateMany を呼ぶため）
   */
  pre(dt: number, held: boolean, crab: CrabController, claw: ClawView): HoldReq | null {
    const growth = crab.bodyGrowth ?? GROWTH_MUL;
    this.armStrength = growth[this.side === 'L' ? 'armL' : 'armR'] * this.leverage;
    this.gripCapacity = growth[this.side === 'L' ? 'gripL' : 'gripR'] * this.leverage;
    this.clawSpeed = growth[this.side === 'L' ? 'clawSpeedL' : 'clawSpeedR'];
    const anchor: V3 = [...claw.anchor] as V3;
    if (this.feeding && this.holdingCreature) this.clearFeedingAnchor(crab, anchor);
    this.anchorNow = anchor;
    this.reachK = HOLD_CTX.reach = reachScale(crab.radius);
    // 瞬間移動した（スタート地点へ戻る・自動検証の移動）：離す
    const jump = Math.hypot(crab.x - this.prevCrab[0], crab.y - this.prevCrab[1], crab.z - this.prevCrab[2]);
    this.prevCrab = [crab.x, crab.y, crab.z];
    const teleported = jump > 1.2;
    // （2026-12-03：水槽の外（台の中・部屋・濾過槽）でも挟める：電源タップのスイッチ・エサの袋・こぼれた餌。管の中だけは挟まない）
    const blocked = this.disabled || crab.state === 'ride' || crab.region === 'drain' || crab.region === 'return';
    this.blockedNow = blocked;
    if (teleported) this.prevAnchor = null;
    if (this.lastRel && (this.lastRel.t -= dt) <= 0) this.lastRel = null;
    // 挟んでいた物が世界から消えた（もう 1 本の鋏で食べ終えた等）：音を出さずに空にする
    if (this.state !== 'idle' && this.target && !this.props.props.includes(this.target) && this.target.decor < 0) {
      this.target = null;
      this.state = 'idle';
      this.tow = null;
      this.rel = null;
    }
    if (this.focus) return this.preFocus(dt, blocked || teleported, claw, anchor);
    this.gripNow = clamp(this.squeeze, 0, 1);
    // モードを切り替えた直後：押し直すまで挟んだまま（ボタンを一度押して離すと離す）
    if (this.carry) {
      if (held || this.state !== 'holding') this.carry = false;
      else {
        held = true;
        this.gripNow = Math.max(this.gripNow, 0.7);
      }
    }
    this.sq = this.close;
    // 空のハサミを作業に使う間も、閉じる入力とロックを保持する。
    if (held && !blocked && !teleported && !this.held && crab.state === 'dig') {
      this.state = 'empty';
      this.target = this.creature = null;
      this.close = 1;
      return null;
    }
    if (!held || blocked || teleported) {
      if (this.state !== 'idle') this.release();
    } else if (this.state === 'idle') {
      // 押した：届く物を探して、鋏を伸ばしながら閉じる
      this.beginClose(this.pick(claw, anchor, CLAW_TUNE.grabReach * this.reachK), anchor, claw, true);
    } else if (this.state === 'empty' && (this.retryT -= dt) <= 0) {
      // 空のまま閉じている：押したまま歩いて物が届く所へ来たら、鋏を開き直して挟む（押し直さなくてよい）。
      // 挟みそこねた直後（retryT）は待つ（届かない物へ鋏を開閉し続けない）
      const c = this.pick(claw, anchor, CLAW_TUNE.grabReach * this.reachK, true, this.holdLive);
      if (c) {
        this.beginClose(c, anchor, claw, false);
        this.stats.touchGrabs++;
      }
    }
    if (this.state === 'closing') {
      this.closeT += dt;
      const CT = CLAW_TUNE.closeT / this.clawSpeed;
      this.close = clamp(this.closeT / CT, 0, 1);
      if (this.closeT >= CT) {
        const pr = this.target, cr = this.creature;
        const gp = pr ? this.props.toWorld(pr, this.local) : cr && cr.grabbable() ? cr.gripPoint() : null;
        // 鋏の先が届いた（伸ばした鋏の先がつかみ点の近く）。同じ物・生き物をもう 1 本の鋏が先に挟んでいたら、挟めない
        // （閉じる時間を短くしても、鋏の先が物へ届くまでは reachWait 秒まで待つ：伸ばしている途中で空振りにしない）
        const taken = this.taken(pr, cr);
        const near = gp ? Math.hypot(claw.pinch[0] - gp[0], claw.pinch[1] - gp[1], claw.pinch[2] - gp[2]) : Infinity;
        if (gp && !taken && near < this.touchRange(cr, .08)) {
          this.onHold(pr, cr, claw);
        } else if (gp && !taken && this.closeT < CT + CLAW_TUNE.reachWait) {
          // まだ届いていない：触れる所（物の太さ）の手前で待つ
        } else {
          this.state = 'empty';
          this.retryT = pr || cr ? 0.6 : 0;
          this.target = null;
          this.creature = null;
          this.stats.misses++;
          this.events.push({ kind: 'miss', prop: null });
        }
      }
    } else if (this.state === 'empty') {
      // 空のまま閉じきった瞬間：カチッ（空振り）
      const was = this.close;
      this.close = Math.min(1, this.close + dt * this.clawSpeed / CLAW_TUNE.closeT);
      if (was < 0.97 && this.close >= 0.97) this.events.push({ kind: 'shut', prop: null });
    } else if (this.state === 'idle') this.close = Math.max(0, this.close - dt * this.clawSpeed / CLAW_TUNE.openT);

    return this.holdReq(anchor, claw);
  }

  /** 体から口元の構えまでをたどり、岩側へ向いたときも鋏のばねを固体の手前で止める。 */
  private clearFeedingAnchor(crab: CrabController, anchor: V3) {
    const x = crab.x, y = crab.y + crab.radius, z = crab.z;
    const dx = anchor[0] - x, dy = anchor[1] - y, dz = anchor[2] - z;
    const length = Math.hypot(dx, dy, dz);
    const clearance = Math.min(0.025, crab.radius * 0.12);
    if (length <= clearance) return;
    let t = 0;
    for (let i = 0; i < 40 && t < 1; i++) {
      const d = this.world.contactSolid(x + dx * t, y + dy * t, z + dz * t) - clearance;
      if (d <= 0.002) break;
      t += (0.8 * d) / length;
    }
    if (t < 1) {
      anchor[0] = x + dx * t;
      anchor[1] = y + dy * t;
      anchor[2] = z + dz * t;
    }
  }

  /** 柔軟物は中心線に力を加えるが、鋏は円筒の表面に届けばよい。 */
  private touchRange(cr: GrabCreature | null, range: number) {
    return cr?.thinLine ? Math.max(range*this.reachK, cr.rb + .025*this.reachK) : range*this.reachK;
  }

  /** もう一方が先に挟んだ生き物と、両手で同じ所を挟む競合を除く。 */
  private taken(pr: Prop | null, cr: GrabCreature | null): boolean {
    if (pr) return this.occupied(pr, this.local);
    if (!cr || cr === this.fixed) return false;
    if (this.partners.some(hand => hand.holdingCreature === cr)) return true;
    const other = this.other?.holdingCreature;
    if (other && cr.pair === other) {
      const a = cr.gripPoint(), b = other.gripPoint();
      return Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) < .06 * this.reachK;
    }
    return other === cr;
  }

  /** 物の時間を進める要求（挟んでいれば、ばねでつなぐ。握る強さ・鋏の向き・挟んだときの向き） */
  private holdReq(anchor: V3, claw: ClawView): HoldReq | null {
    const pr = this.holding;
    const a0 = this.prevAnchor ?? anchor;
    if (!pr) return null;
    // 集中モード：挟んだ物は挟んだときの世界の向きのまま（積む・並べるときに傾かない）。手首のひねり（twist）で縦の軸まわりに回す
    if (this.focus && this.qGrab) {
      const t = (this.twist - this.twistAtGrab) * 0.5;
      return { prop: pr, local: this.local, a0, a1: anchor, grip: this.gripNow, armStrength: this.armStrength, gripCapacity: this.gripCapacity, qc: [0, Math.sin(t), 0, Math.cos(t)], rel: this.qGrab };
    }
    return { prop: pr, local: this.local, a0, a1: anchor, grip: this.gripNow, armStrength: this.armStrength, gripCapacity: this.gripCapacity, qc: claw.handQ ?? null, rel: this.rel };
  }

  /** 手首のひねり（集中モード。AquaClawFocus が書く。rad）と、挟んだときの値・物の世界の向き */
  twist = 0;
  private twistAtGrab = 0;
  private qGrab: Q4 | null = null;

  /**
   * ハサミ集中モードの 1 フレームの前半：開閉は握る強さ（squeeze）に従う（閉じる速さの上限 CLOSE_T で追う。ボタンでも同じ動き）。
   * 開いていく途中で鋏の口のすぐ前（FOCUS_REACH）に物があれば、その物へ向けて閉じる。指が物に触れる閉じ具合（物の太さから c0）まで
   * 押し込んだら挟む。そこから押し込んだ分が握る強さ（gripNow）。触れる所より開いたら離す（物を貫いて閉じない）
   */
  private preFocus(dt: number, blocked: boolean, claw: ClawView, anchor: V3): HoldReq | null {
    let raw = blocked ? 0 : clamp(this.squeeze, 0, 1);
    // モードを切り替えた直後：押し直すまで挟んだまま（切り替えた瞬間の「押していない」で落とさない）
    if (this.carry) {
      if (this.state !== 'holding' || raw > this.c0 + 0.1) this.carry = false;
      else raw = Math.max(raw, Math.min(1, this.c0 + 0.45));
    }
    // （開くのは閉じるより少し速く：通常のモードの開く時間の 2/3）
    const sq0 = this.sq;
    this.sq += clamp(raw - this.sq, -dt * this.clawSpeed / (CLAW_TUNE.openT * 0.67), dt * this.clawSpeed / CLAW_TUNE.closeT);
    // 何も挟まずに閉じきった：カチッ（空振り）
    if (this.state === 'idle' && sq0 < 0.97 && this.sq >= 0.97) this.events.push({ kind: 'shut', prop: null });
    const s = this.sq;
    if (blocked && this.state !== 'idle') this.release();
    if (this.state === 'empty') this.state = 'idle';
    if (this.state === 'idle') {
      this.close = s;
      this.gripNow = 0;
      if (!blocked && raw > .06 && s > .06 && this.retryT <= 0) {
        // 低い FPS でも閉じ始めを飛び越さない。空振り後に届いたら一度開き直す。
        const retry = sq0 >= .3 && s >= sq0 && s >= raw;
        const c = this.pick(claw, claw.pinch, CLAW_TUNE.focusReach, retry, retry && this.holdLive);
        if (c) {
          this.fitWidth(c.prop, c.creature);
          if ((retry && raw >= this.c0) || (!retry && sq0 < this.c0 + .03)) {
            if (retry) {
              this.sq = this.close = Math.max(.08, this.c0 - .2);
              this.stats.touchGrabs++;
            }
            this.beginClose(c, claw.pinch, claw, false);
          }
        } else if (!retry && s > 0.3) {
          // 何も無い所で閉じた：岩・流木の面がすぐ前にあればつかむ
          const n = this.fixed.nearest(claw.pinch);
          if (n && n.d < CLAW_TUNE.focusReach * 0.7 && s < 0.5) this.beginClose({ prop: null, creature: this.fixed, d: n.d, at: n.p }, claw.pinch, claw, false);
        }
      }
      this.retryT = Math.max(0, this.retryT - dt);
    } else if (this.state === 'closing') {
      this.close = s;
      const pr = this.target, cr = this.creature;
      if (raw <= .04 || s < 0.04) {
        this.state = 'idle';
        this.target = null;
        this.creature = null;
      } else if (s >= this.c0) {
        const gp = pr ? this.props.toWorld(pr, this.local) : cr && cr.grabbable() ? cr.gripPoint() : null;
        this.closeT += dt;
        if (gp && !this.taken(pr, cr) && Math.hypot(claw.pinch[0] - gp[0], claw.pinch[1] - gp[1], claw.pinch[2] - gp[2]) < this.touchRange(cr, .06)) this.onHold(pr, cr, claw);
        else if (!gp || this.taken(pr, cr) || this.closeT >= CLAW_TUNE.reachWait) {
          this.state = 'idle';
          this.retryT = 0.25;
          this.target = null;
          this.creature = null;
          this.stats.misses++;
          this.events.push({ kind: 'miss', prop: null });
        }
      }
    }
    if (this.state === 'holding') {
      // 触れた所から押し込んだ分が握る強さ。触れる所より開いたら離す
      this.close = this.c0;
      this.gripNow = clamp((s - this.c0) / Math.max(0.08, 1 - this.c0), 0, 1);
      if (s < this.c0 - 0.05) this.release();
    }
    return this.holdReq(anchor, claw);
  }

  /** 1 フレームの後半：物の時間を進めた結果（r = この鋏の挟んでいる物のばね）から、手応え・滑り・生き物・案内を決める */
  post(dt: number, crab: CrabController, claw: ClawView, r: { force: V3; stretch: number; slide?: number }) {
    const anchor = this.anchorNow, blocked = this.blockedNow;
    const pr = this.holding, cr = this.holdingCreature;
    const a0 = this.prevAnchor ?? anchor;
    this.prevAnchor = anchor;
    if (pr) {
      this.stretch = r.stretch;
      // 握る力が足りずにつかみ点が滑った距離（物の座標。検証・表示用の合計）
      this.slid += r.slide ?? 0;
      this.force.splice(0, 3, ...r.force);
      this.stats.maxStretch = Math.max(this.stats.maxStretch, r.stretch);
      // 反作用：物が引く力をカニへ（接地中のカニを持ち上げはしない：縦は CrabController が空中・水中だけ使う）
      const F = r.force;
      const fl = Math.hypot(F[0], F[1], F[2]);
      // 重さ：握る力に対して物がどれだけ重いか（引きずっている・持ち上げている）
      const strain = clamp(fl / propArmForce((this.props.assembly.get(pr) ?? pr).mass, this.armStrength), 0, 1);
      this.strain += (strain - this.strain) * (1 - Math.exp(-dt / 0.4));
      // （第 5 段階：重さによる歩きの遅れを弱めた。以前は 1 − 0.45 × strain²）
      const mass = CRAB_MASS * (crab.radius / LEGACY_SHAPE.radius) ** 3 * (crab.bodyGrowth?.bulk ?? 1);
      this.tow = { ax: -F[0] / mass, ay: -F[1] / mass, az: -F[2] / mass, slow: 1 - 0.28 * strain * strain };
      // 把持を保つ（2026-12-14）：伸びすぎ・鋏が届かない状態は、離さずに警告（鋏の震え・きしみ）だけにする。
      // 届かない分は leash（腕が伸びきった所のつなぎ）でカニの体が引かれる。以前はこの状態が slipT 秒続くと滑り落ちた
      const over = !this.feeding && (r.stretch > CLAW_TUNE.slipStretch || claw.reachErr > SLIP_REACH);
      this.slipT = over ? Math.min(CLAW_TUNE.slipT, this.slipT + dt) : Math.max(0, this.slipT - dt * 2);
      // 滑っている速さ（つかみ点が物の表面を滑った量 / 秒。ならす）：鋏の震え・きしみの音（演出と物理を一致させる）
      const sv = dt > 0 ? (r.slide ?? 0) / dt : 0;
      this.slideV += (sv - this.slideV) * (1 - Math.exp(-dt * 12));
      this.strainNow = strain;
      // 重くて動かない（ほとんど動かないのに強く引いている）：一度だけ知らせる
      const ps = Math.hypot(pr.v[0], pr.v[1], pr.v[2]);
      this.heavyT = strain > 0.97 && ps < 0.15 ? this.heavyT + dt : 0;
      if (this.heavyT > 0.6) {
        this.heavyT = -1e9;
        this.events.push({ kind: 'heavy', prop: pr });
      }
    } else if (cr && dt > 0) {
      // 巣穴の生き物：体（引き出し・抵抗・伸び）は生き物の側で進め、ばねの力と反作用は物と同じ。
      // 鋏の構えは少しならして渡す（踏ん張りの見た目の小刻みな揺れ（CrabRig の tugShake）が、ばねの減衰を通って
      // 張力を毎フレーム揺らさない。描く鋏は IK でいつもつかみ点を挟む）
      const fa = this.fAnchor ?? [...a0] as [number, number, number];
      const fa0: [number, number, number] = [fa[0], fa[1], fa[2]];
      const kf = 1 - Math.exp(-dt * 30);
      for (let i = 0; i < 3; i++) fa[i] += (anchor[i] - fa[i]) * kf;
      this.fAnchor = fa;
      // 鋏の側の値（腕の力・体の上で滑らない摩擦・引かれる時のカニの重さ・指の開き）を生き物へ
      const sqz = this.focus ? this.gripNow : clamp(this.squeeze, 0, 1);
      HOLD_CTX.reach = this.reachK;
      HOLD_CTX.arm = GRIP_FORCE * CLAW_TUNE.arm * this.armStrength;
      HOLD_CTX.friction = GRIP_FORCE * CLAW_TUNE.grip * CLAW_TUNE.pinch * this.gripCapacity * 1.6 * gripFriction(sqz);
      HOLD_CTX.crabMass = this.crabMass(crab);
      HOLD_CTX.gap = this.clawGap;
      const t = cr.stepHeld(dt, fa0, fa);
      this.stretch = t.stretch;
      this.force.splice(0, 3, ...t.force);
      this.stats.maxStretch = Math.max(this.stats.maxStretch, t.stretch);
      const F = t.force;
      const fl = Math.hypot(F[0], F[1], F[2]);
      // 握る強さ：弱く握るほど、同じ引きでも握る力を越えやすい（滑りやすい）。強く握る（1）と従来どおり
      const gm = (this.gripNow >= 0.999 ? 1 : Math.min(1, gripFriction(this.gripNow))) * this.gripCapacity;
      t.over /= gm;
      t.tugOver /= gm;
      const strain = clamp(fl / (cr.grip * gm), 0, 1);
      this.load = strain;
      this.over = Math.max(t.over, t.tugOver);
      this.stats.maxOver = Math.max(this.stats.maxOver, this.over);
      this.strain += (strain - this.strain) * (1 - Math.exp(-dt / 0.25));
      // 反作用：生き物が引く力でカニが穴の方へ引き戻され、強く張っているほど下がる速さが落ちる。
      // 接地中は脚の踏ん張り（重さ × 踏ん張り × FOOT_GRIP）までを足場が受け、越えた分だけカニが引きずられる（2026-12-14：
      // 把持を離さなくなったので、小さな魚が泳ぎ続けて重いカニを引き回さないように。大きな魚・暴れる生き物は越えて引きずる）
      const cm = CRAB_MASS_TUG * (crab.bodyGrowth?.bulk ?? 1);
      const fh = Math.hypot(F[0], F[2]), foot = crab.grounded ? FOOT_GRIP * this.crabMass(crab) : 0;
      const fk = fh > foot ? (fh - foot) / fh : 0;
      this.tow = { ax: -F[0] * fk / cm, ay: crab.grounded ? 0 : -F[1] / cm, az: -F[2] * fk / cm, slow: 1 - (cr.slow ?? TUG_SLOW) * strain * strain };
      if (t.done) this.release(t.slip ? 'slip' : 'pop');
      else {
        // 把持を保つ（2026-12-14）：握る力を越えて引いている・暴れている・鋏が届かない状態は、離さずに警告（鋏の震え）だけにする。
        // 以前はこれが TUG_SLIP_T 秒続くと滑って外れた。力の差は、生き物の側の伸びの上限（holdLimit）と leash でカニが引かれる
        const reachOver = claw.reachErr > (cr.slipReach ?? SLIP_REACH * 1.6);
        const rJerk = t.over > 1 ? Math.min(1.2, 0.3 + (t.over - 1) * 1.5) : 0;
        const rTug = t.tugOver > 1 ? Math.min(2, 0.5 + (t.tugOver - 1) * 3.5) : 0;
        const rate = this.feeding ? 0 : Math.max(rJerk, rTug, reachOver ? 1.5 : 0);
        if (rate > 0) this.slipT = Math.min(TUG_SLIP_T, this.slipT + dt * rate);
        else this.slipT = Math.max(0, this.slipT - dt * 1.5);
        if (t.drag) this.moveCrab(crab, t.drag[0], t.drag[1], t.drag[2]);
      }
    } else if (!cr) {
      this.tow = null;
      this.stretch = 0;
      this.strain = 0;
      this.load = this.over = 0;
      this.force.fill(0);
    }
    this.leash(crab, claw);
    // 案内：押していない・閉じたまま空のとき、届く物（つかみ点に輪を出す）。届かないが近い物（狙いの補助）。
    // 集中モードは鋏の口のすぐ前の物（いま閉じると挟む物）だけ
    const free = (this.state === 'idle' || this.state === 'empty') && !blocked;
    const live = this.holdLive && (this.focus ? this.sq >= .3 && this.sq >= this.squeeze : this.state === 'empty');
    const h = free ? (this.focus ? this.pick(claw, claw.pinch, CLAW_TUNE.focusReach, live, live) : this.pick(claw, anchor, CLAW_TUNE.grabReach * this.reachK, false, live)) : null;
    this.hint = h ? h.prop ?? h.creature : null;
    this.hintAt = h ? [h.at[0], h.at[1], h.at[2]] : null;
    this.near = free && !h && !this.focus ? this.findNear(crab, live) : null;
    this.hintPrev = this.hint ?? (this.state === 'closing' || this.state === 'holding' ? this.target ?? this.creature : null);
  }

  /** このフレームの 物を引く力 / 腕の力（ならさない。leash の重さの比に使う） */
  private strainNow = 0;
  /** leash で体を寄せた量（このフレーム。検証・表示用）と合計 */
  readonly leashStats = { last: 0, total: 0, frames: 0 };

  /** 引かれる時のカニの重さ（体の大きさ・成長の体格。接地している間は踏ん張る = CLAW_TUNE.brace 倍） */
  private crabMass(crab: CrabController): number {
    const m = CRAB_MASS_TUG * (crab.radius / LEGACY_SHAPE.radius) ** 3 * (crab.bodyGrowth?.bulk ?? 1);
    return m * (crab.grounded ? CLAW_TUNE.brace : 1);
  }

  /**
   * カニの体を (dx, dy, dz) だけ寄せる（把持を保つつなぎ）。地面にいる間は横だけ（持ち上げはしない）、壁に張り付いている間は面に沿う分だけ
   * （2026-12-14 実機レビュー：以前は壁の上では寄せず、持ち上がらない石を挟んだまま登ると、石を下に残して体だけ登り、鋏と石が離れて見えた）。
   * 寄せた先に体が入らなければ半分・やめる（地形にめり込ませない）。寄せる向きと逆へ動く速さを消す（行ったり来たりの震えを防ぐ）
   */
  private moveCrab(crab: CrabController, dx: number, dy: number, dz: number) {
    if (crab.state === 'ride') return;
    if (crab.climbing) {
      const n = crab.climbN, dn = dx * n[0] + dy * n[1] + dz * n[2];
      dx -= n[0] * dn; dy -= n[1] * dn; dz -= n[2] * dn;
    } else if (crab.grounded) dy = 0;
    let l = Math.hypot(dx, dy, dz);
    if (l < 1e-5) return;
    // 1 フレームに寄せる量の上限（大きく離れていても瞬間移動しない）
    const cap = 0.06;
    if (l > cap) { dx *= cap / l; dy *= cap / l; dz *= cap / l; l = cap; }
    const r = crab.radius;
    for (const k of [1, 0.5, 0.25]) {
      const x = crab.x + dx * k, y = crab.y + dy * k, z = crab.z + dz * k;
      if (this.world.contactSolid(x, y + r, z) < r * 0.82) continue;
      crab.x = x; crab.y = y; crab.z = z;
      const ux = dx / l, uy = dy / l, uz = dz / l;
      const away = crab.vx * ux + crab.vy * uy + crab.vz * uz;
      if (away < 0) {
        crab.vx -= ux * away;
        if (!crab.grounded) crab.vy -= uy * away;
        crab.vz -= uz * away;
      }
      this.leashStats.last = l * k;
      this.leashStats.total += l * k;
      this.leashStats.frames++;
      return;
    }
  }

  /**
   * 腕のつなぎ（把持を保つ）：つかみ点が腕の付け根から腕の長さ + 余裕より遠くなったら、越えた分を重さの比でカニの体へ返す。
   * 固定物（岩・流木・棚）・踏ん張っている生き物は全部カニが寄る（支点にして体が動く）。物は、腕が力を出しきっている（動かない）ほど
   * カニが寄り、軽く付いてくる物はほとんど寄らない（物はばねで付いてくる）
   */
  private leash(crab: CrabController, claw: ClawView) {
    this.leashStats.last = 0;
    this.hangNow = false;
    if (this.state !== 'holding' || this.feeding || this.blockedNow) return;
    const g = this.gripAt();
    if (!g) return;
    const pr = this.holding, cr = this.holdingCreature;
    const sh = claw.shoulder;
    let ex = g[0] - sh[0], ey = g[1] - sh[1], ez = g[2] - sh[2], d = Math.hypot(ex, ey, ez);
    const lim = this.armReach + CLAW_TUNE.reachSlack + (this.focus ? 0.02 : 0);
    let over = d - lim;
    // 持ち上げられない物：伸びきり（腕の長さ・関節の範囲の届かない残り）の度合いを、登る速さの制限として渡す（Tow.tethers）。
    // 壁・天井で把持点から離れる向きへ進むのは物を持ち上げることなので、持ち上がらない物では伸びきった所でその向きを止めきる
    // （重さの割合で緩めると、鋏が届かないまま登り続けて鋏と物が離れて見え、leash の引き戻しで体が揺れた）
    // 持ち上がる物でも、腕が力を出しきっている（strain → 1：やっと持ち上がる重さ）間は同じ（propWeight と同じ度合い）。登り始めに体が
    // 起きて構えが上へ離れても物が付いて来られず、鋏が畳みきれずに物から離れた（K7）
    const hard = pr?.anchored || cr?.anchored ? 1 : pr ? smoothstep(0.55, 1, this.strainNow) : 0;
    const tether = hard > 0 && this.tow ? hard * Math.max(smoothstep(-0.03, 0, over), smoothstep(-0.01, 0.01, claw.reachErr - REACH_TOL)) : 0;
    if (tether > 0 && this.tow) this.tow.tethers = [{ p: [g[0], g[1], g[2]], lim: tether }];
    if (over <= 0) {
      // 腕の長さの内でも、関節の範囲・体の向きで鋏が届かない（壁を登る体の後ろ下に残した石・体の真横の物）：描いた鋏の先から
      // つかみ点までの残り（IK の解の残り reachErr）を同じ重さの比で寄せる（物 = 重いほどカニが寄る・獲物 = 軽いので体の側はほとんど
      // 動かない）。水草・巣穴の触角（重さを持たない生き物）は自分のしなり・抜ける処理で受けるので寄せない
      if (!pr && cr?.mass === undefined) return;
      const pc = claw.pinch, rx = g[0] - pc[0], ry = g[1] - pc[1], rz = g[2] - pc[2], rl = Math.hypot(rx, ry, rz);
      const gap = Math.min(claw.reachErr, rl) - REACH_TOL;
      if (gap <= 0 || rl < 1e-5) return;
      ex = rx; ey = ry; ez = rz; d = rl;
      over = gap * REACH_PULL;
    }
    let w = 1;
    if (pr) w = this.propWeight(pr, crab);
    else if (cr && cr.mass !== undefined) w = cr.mass / (cr.mass + this.crabMass(crab));
    this.moveCrab(crab, (ex / d) * over * w, (ey / d) * over * w, (ez / d) * over * w);
    // ぶら下がっている：足が着かず、つかんだ所がカニの体を上へ支えている（体の傾きは CrabRig が支点の下へ振る）
    this.hangNow = !crab.grounded && !crab.climbing && ey > 0 && w > 0.5;
  }

  /** 物の重さの比（0..1。1 = 動かない物：カニの側が全部動く）。腕が力を出しきっている（strain → 1）ほど動かない物として重くみる */
  private propWeight(pr: Prop, crab: CrabController): number {
    pr = this.props.assembly.get(pr) ?? pr;
    if (pr.fixed) return 1;
    const stuck = smoothstep(0.55, 1, this.strainNow);
    const m = pr.mass / Math.max(0.04, 1 - stuck);
    return m / (m + this.crabMass(crab));
  }

  /** このフレーム、つかんだ所にぶら下がっている（leash が体を上へ支えた。CrabRig の体の傾き） */
  private hangNow = false;

  /** いま挟んでいる・挟もうとしている所（世界。案内の印を出す所） */
  gripAt(): V3 | null {
    if (this.state !== 'closing' && this.state !== 'holding') return null;
    if (this.target) return this.props.toWorld(this.target, this.local);
    if (this.creature) {
      const g = this.creature.gripPoint();
      return [g[0], g[1], g[2]];
    }
    return null;
  }

  drainEvents(): GrabEvent[] {
    return this.events.splice(0, this.events.length);
  }
}
