// 水槽ゲームの 3 種類のカメラ（冒険・ガラス越し・箱庭。状態だけ。Three.js のカメラへの反映は AquariumRenderer が行う）。
// 角度の決め方・ドラッグ量の係数は既存の CameraRig と同じ（yaw / pitch / direction()）。
// - 冒険カメラ：カニの斜め後方から追従する三人称。水面は描画側で視線ごとに合成し、カメラはそのまま通過する。
//   視点の向き（yaw / pitch）はプレイヤーが決めたものをカメラが勝手に変えない（横へ回り込む・
//   持ち上げる・トンネルで水平に戻す、はしない）。障害物の避け方（orbitPose）：
//   1. 床（上向きの面：砂・岩の上面・部屋の床）は、カメラを床の上に留めたまま、それ以上下へ回した分を「見上げる」角度に
//      変える（床から水槽を見上げる・水中から水面を見上げる）。見上げるほど画角を少し広げる。
//      天井（下向きの面：トンネル・洞窟の天井）も同じ考え方で、天井の下に留めたまま、それ以上上へ回した分を「見下ろす」角度に
//      変える（操作が止まったように感じない）。
//   2. 薄い物（流木の殻・枝・岩の縁・台の板・家具。厚さ THIN 以下で、その先にカメラを置ける）は距離を縮めずに越え、
//      カメラとカニの間に入った部分だけを描画でディザ状に抜く（cut。AquariumRenderer の OCCLUDER_CUT）。
//      砂（掘ったトンネルの壁・地面）と厚い岩は越えない（抜くと中身の無い断面＝裏側が見えるので）：そこで止まる距離へ
//      なめらかに寄る（寄るのは少し速く、離れるのはゆっくり。回している先の縁は少し先読みする）。
//      寄らされて近いときは画角を少し広げ、狭い所でもカニのまわりと進む先が見えるようにする。
//   3. 透明な板（ガラス・アクリル）はカメラの移動を止めない（板の中にだけは留まらない）。
//   4. 最後に、カメラの位置が固体の中なら注視点の側へ戻す（めり込み防止の安全網。2 で越えた薄い物の中を通る間は除く）。
//   ズームの上限は区画ごと（部屋は水槽全体が入るよう遠くまで引ける）。
//   どこかの値が数でなくなったら（NaN・無限大）、カニの後ろの既定の視点へ戻す（異常な状態から必ず復帰する）。
// - 箱庭カメラ：水槽の外から全体を見回す。回転・ズームのみ（カニの位置は画面上の印で示す）。
// - ガラス越し（observe）：アリの巣の観察ケースのように、水槽の外からガラスを通してカニを追う（observePose）。
//   カメラは常にガラスの外（外面から zoom）で、ガラス際まで掘った穴の中・地下のトンネルを外から見る。
//   砂に隠れているときはカニの位置に印（crabHidden）。カニが水槽の外へ出たら、戻るまで冒険カメラと同じ。
// - 壁登り中は注視点を面の外向きへ離す（CLIMB_LIFT）。
// - 越えて描画で抜いていた物（倒木など）を越えられなくなったとき、その物の向こう・中にいるカメラは 1 フレームで手前へ
//   飛ばさず、抜いて描いたまま TRAVERSE_SPEED で手前へ抜ける（traverse）。床・天井で変えた仰角は、床・天井が無くなったら
//   いまの仰角までゆっくり戻す（見る向きを急に変えない）。
// 切り替えは 冒険 → ガラス越し → 箱庭 → 冒険（toggle）。
// 切り替えてもカニの位置・向きは変えない（カメラの状態は別々に持つ）。
// - 水槽の外：カニのいる区画（CrabController.region）ごとに範囲と遮蔽を変える。
//   排水管の中は真上から覗き込み（管の内側に留める）、給水管の中は流れの上流から追う。濾過槽・水槽台・部屋は
//   不透明な物だけで遮蔽を判定し、透明な壁（ガラス・アクリル・管）はカニがその内側にいないときだけ遮る。
//   区画が変わった直後はカメラの位置をなめらかにつなぐ。箱庭カメラは水槽・排水管・真下の濾過槽が一度に入る構図。
// - 見晴らし：見晴らしの良い場所（setVista）でカニが立ち止まり、しばらく視点を触らないでいると、
//   冒険カメラがその場所の眺めの向きへゆっくり回り込む（ドラッグ・ホイールですぐ手放す）。
// - 地下（掘ったトンネルの中）：三人称の腕は砂の壁で縮み、カニが画面を塞いで向きが分からなくなる。そこで、
//   カニの体の中心が掘った空洞の中にあり、元の地表より下で、頭の上に砂の天井があるほど（tunnel 0..1。なめらかに変える）、
//   頭の上からの近い視点（tunnelCam = 'near'：一人称に近い構図）へ寄せる。
//   - 視点の向き（yaw / pitch）は三人称と同じ値をそのまま使う（三人称で「カニを見る向き」＝近い視点で「前を見る向き」）。
//     移動の基準（camera.yaw）も変わらないので、出入りで移動の向き・掘る向きが変わらない。
//   - 三人称の姿勢と近い視点の姿勢を、毎フレームそれぞれ求めて tunnel で混ぜる（位置・見る向き・画角）。
//     どちらも壁から離した位置なので、混ぜた位置が砂の中に入ったときだけ近い視点の位置を使う。
//   - カメラがカニに近いほど、カニの体・脚をディザで透かす（crabFade。鋏は半分だけ。視界を塞がない）。
//   - 掘った穴のそば（digNear）だけ：カニの進む先（LEAD 秒後）でも床・天井・腕の長さ・地下の度合いを先読みし、
//     遮蔽で寄る速さに上限（CLOSE_SPEED）を設け、最後にカメラの位置の動きを「カニの動き + SMOOTH まで」に抑える
//     （地上 ↔ トンネルの出入りで 1 フレームに大きく飛ばない。見る向き・プレイヤーの yaw / pitch は変えない。
//     固体に入るときだけ最小限に詰める。視点の操作中は抑えない）。それ以外の場所の振る舞いは変えない。
//   比べた方式（tunnelCam）：'orbit' = 従来の三人称のまま、'shoulder' = 腕を 1.1 に縮めた肩越し、'near' = 頭の上の近い視点。
//   既定は 'near'（docs/aquarium/free-dig-tunnel-cam/report.md の比較）。

import { clamp, lerp, smoothstep } from '../core/math';
import type { Input as GameInput } from '../game/Input';
type Input = Pick<GameInput, 'dragDX' | 'dragDY' | 'wheel'>;
import { TANK, type AquariumWorld } from './AquariumWorld';
import { DECK, ROOM, type Region } from './AquariumStand';

/** 区画ごとの冒険カメラのズームの上限（部屋は水槽台と水槽の全体が入るまで引ける） */
const ZOOM_MAX: Record<Region, number> = { tank: 10, drain: 10, return: 10, sump: 10, stand: 9, room: 26 };
/** カメラの球の半径（遮蔽・床の判定）と、めり込みの安全網の半径 */
const CAM_R = 0.22;
const CAM_HARD = 0.1;
/** 見上げる角度の上限（真上ちょうどは向きが決まらないので少し手前まで） */
const LOOK_UP_MAX = 1.38;
/** 越えて描画で抜いてよい物の厚さ（カメラの向きに沿った長さ。カメラの球の半径の分 2 × CAM_R を含む）と、抜く範囲の半径（カニの位置での） */
const THIN = 1.5;
const CUT_RADIUS = 0.8;
/** 見下ろす角度の上限（天井で止まったとき） */
const LOOK_DOWN_MAX = 1.2;
/** 透明な板からカメラを離しておく距離 */
const PANEL_GAP = 0.18;
/**
 * 地下の近い視点：頭の上の高さ（体の中心から。天井が低ければ下げる）・見る向きの水平な後ろへ引く最大の距離・壁から離す距離・画角。
 * 肩越し：腕の長さ（注視点はカニ）
 */
const NEAR = { lift: 0.44, back: 0.9, gap: 0.12, fov: 68, maxPitch: 1.1 };
const SHOULDER = { back: 1.1, fov: 64 };
/**
 * 先読みの時間（秒）：カニの進む先（いまの速度でこの時間後）の注視点でも、床・天井・腕の長さ・地下の度合いを調べ、
 * 厳しい方を使う。地表から斜め下の坂を下ってトンネルへ入ると、坂の床・溝の縁・入口の上の砂で腕が 0.3 秒ほどの間に
 * 3 → 0.7 に縮み、カメラが 1 フレームに 0.4 近く飛んでいた。先に動き始めて、同じ動きを長い時間に分ける
 */
const LEAD = 0.35;
/** 遮蔽で寄るときの速さの上限（1 秒あたり。カメラの位置がまだ固体から離れている間） */
const CLOSE_SPEED = 3.5;
/**
 * 掘った穴のそば（digNear）での、カメラの位置の動きの上限（カニの動きを除いた分。1 秒あたり）。
 * カニが見えている間は SMOOTH.see、砂に隠れている間は SMOOTH.hidden（早く追いつく）。視点を操作している間は制限しない
 */
const SMOOTH = { see: 4.5, hidden: 9 };
/** 壁登り中に注視点を面の外向きへ離す距離・天井（真逆さ）で足す距離（空いている所まで） */
const CLIMB_LIFT = 0.3;
const CEIL_LIFT = 0.55;
/** 越えて抜いていた物を越えられなくなったとき、その物の向こうのカメラが手前へ抜ける速さ（1 秒あたり） */
const TRAVERSE_SPEED = 8;

export type TunnelCam = 'orbit' | 'shoulder' | 'near';
/**
 * 冒険カメラの方式（第 2 段階。AquaUiPrefs の camStyle）：
 * - classic：従来（このファイルの先頭の説明のまま）
 * - tps：改良型三人称。腕の最短（MIN_ARM）を設け、障害物で腕が縮むときは、まず見る角度を少し上げて（raise）空いている所を探し、
 *   それでも無ければ MIN_ARM で止めて、カメラとカニの間の物（砂も）を描画で抜く（cut.sand。地形の中から見た裏面は断面の色）。
 *   カメラの位置の動きの上限（smoothPose）を掘った穴のそば以外でも使う（急に飛ばない）
 * - close：肩越し・一人称（いつでも切り替えられる。blendTunnel の 'close'。頭の後ろの低い所から前を少し見下ろす：ハサミと
 *   挟んでいる物が視界の下に入る）。天井・壁では体の上（面の外向き）に置き、カメラは傾けない。戻すとなめらかに三人称へ
 * - free：家具・岩などを通過し、間の物を切り抜く。床・底床で止まる分は見上げに回す。
 */
export type CamStyle = 'classic' | 'tps' | 'close' | 'free';
/** 改良型三人称の腕の最短（カニの体の中心から）と、空きを探すときに見る角度を上げる最大 */
const MIN_ARM = 1.15;
const RAISE_MAX = 0.84;
/** 肩越し・一人称：頭の上の高さ・後ろへ引く最大・見下ろす角度・画角 */
const CLOSE = { lift: 0.3, back: 0.2, down: 0.42, fov: 78 };
/**
 * ハサミ集中モードの一人称（カニの目線：2026-11-29。開発用設定ボードで変える）：fov = 縦の画角（度）・eyeUp / eyeFwd = 目の位置（体の座標。
 * 体の中心から上・前へ m）・down = 前を見下ろす角（rad）・look = 見る先を作業している所（両方の鋏の間）へ寄せる割合・follow = 体に付いていく速さ（1 / 秒）・
 * near = 近い切り取り面（m。鋏が目の前に来ても消えない）
 */
/** 冒険のカメラの調整値（開発用設定ボード）：follow = 注視点がカニを追う速さ（1 / 秒）・fov = ふだんの縦の画角（度） */
export const CAM_TUNE = { follow: 8, fov: 55 };
/**
 * 視点の操作（開発用設定ボード「視点」）：一人称で見回せる範囲（左右 fpYaw・上 fpUp・下 fpDown、rad）・
 * 自動追従（冒険カメラが進む向きの後ろへ回り込む速さ 1 / 秒。0 = しない）・触ってから追従を始めるまで（秒）・一人称の見回しを戻す速さ
 * （fpYaw が 3.1 以上 = 左右は一周できる（範囲なし）。変更前 fpYaw 2.4・fpUp 1.9）
 */
export const LOOK_TUNE = { fpYaw: 3.15, fpUp: 2.25, fpDown: 0.85, autoFollow: 0, autoDelay: 1.5, fpReturn: 0 };
export const FP_TUNE = { fov: 74, eyeUp: 0.2, eyeFwd: 0.02, down: 0.7, look: 0.3, follow: 20, near: 0.012 };
import type { VistaView } from './AquariumSpots';
import type { CrabController } from './CrabController';

export type CameraMode = 'adventure' | 'observe' | 'diorama';
/** 視点（第 6 段階）：冒険カメラの方式 + ガラス越し・箱庭 */
export type CamView = CamStyle | 'observe' | 'diorama';
export const CAMERA_MODE_LABEL: Record<CameraMode, string> = { adventure: '冒険カメラ', observe: 'ガラス越し', diorama: '箱庭カメラ' };
/** ガラス越しのカメラ：ガラスの外面からカメラまでの最小の距離と、カメラの高さの下限（底板・台の天板より上） */
const OBSERVE_GAP = 0.35;
/** 箱庭：水槽のある部屋の壁・床・天井の手前で止める余白（wu）と、触らずに眺めている時のゆっくりした回り込み。
 *  delay 秒だけ視点もカニも動かさないと、speed rad/s まで ease 秒かけて回り始める。視点・カニを動かすとすぐ止まる */
export const DIORAMA_TUNE = { wall: 2.5, delay: 20, speed: 0.045, ease: 4 };

const OBSERVE_MIN_Y = DECK.top + 0.2;

export interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

interface Orbit {
  yaw: number;
  pitch: number;
  /** 注視点からの距離 */
  zoom: number;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly minPitch: number;
  readonly maxPitch: number;
}

type V3 = [number, number, number];

function direction(o: { yaw: number; pitch: number }): V3 {
  const cp = Math.cos(o.pitch);
  return [cp * Math.sin(o.yaw), Math.sin(o.pitch), cp * Math.cos(o.yaw)];
}

function unit(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, -1];
}

/** 位置 p から aim を見る向きを、上へ a ラジアン起こした注視点（真上の少し手前で止める） */
function tiltUp(p: V3, aim: V3, a: number): V3 {
  const fx = aim[0] - p[0], fy = aim[1] - p[1], fz = aim[2] - p[2];
  const h = Math.hypot(fx, fz);
  if (h < 1e-3) return aim;
  const L = Math.max(4, Math.hypot(h, fy));
  const el = Math.min(Math.atan2(fy, h) + a, LOOK_UP_MAX);
  const ce = Math.cos(el) * L;
  return [p[0] + (fx / h) * ce, p[1] + Math.sin(el) * L, p[2] + (fz / h) * ce];
}

export class AquaCamera {
  mode: CameraMode = 'adventure';
  // minPitch が深いのは、床で止まったカメラから見上げられるようにするため（床より下へ回した分は見上げる角度になる）
  readonly adventure: Orbit = { yaw: 0, pitch: 0.3, zoom: 3.2, minZoom: 1.4, maxZoom: ZOOM_MAX.room, minPitch: -1.25, maxPitch: 1.35 };
  readonly diorama: Orbit = { yaw: 0.42, pitch: 0.3, zoom: 68, minZoom: 22, maxZoom: 115, minPitch: -0.12, maxPitch: 1.45 };
  /** ガラス越し：yaw / pitch はカニからカメラへの向き、zoom はガラスの外面からカメラまでの距離 */
  readonly observe: Orbit = { yaw: 0, pitch: 0.08, zoom: 2.6, minZoom: OBSERVE_GAP, maxZoom: 14, minPitch: -0.45, maxPitch: 0.7 };
  /** ガラス越しで、カメラからカニの体の中心までの間に砂・岩などがあってカニが隠れているか（描画側が印を出す） */
  crabHidden = false;
  /** 追従する注視点（平滑化） */
  readonly target = { x: 0, y: 0, z: 0 };
  /** 遮蔽を避けたあとの実際の距離 */
  private dist = 3.6;
  /** 直前の姿勢（描画側が読む） */
  readonly pose: CameraPose = { pos: [0, 10, 40], target: [0, 5, 0], fov: 50 };
  creativePose: CameraPose | null = null;
  /** 遮蔽で寄っているか（表示用） */
  occluded = false;
  autoRotate = false;
  /** 箱庭：部屋の中に収まる実際の距離（平滑化）と、触らずに眺めている時の回り込みの強さ（0..1） */
  dioramaDist = 0;
  idleOrbit = 0;
  /** いまいる見晴らしの良い場所の眺め（無ければ null） */
  private vista: VistaView | null = null;
  /** カニが止まっている時間・視点を最後に触ってからの時間 */
  private stillT = 0;
  private userT = 10;
  /** 見晴らしの眺めへ回り込んでいる最中か（表示用） */
  viewing = false;
  /** カメラが追っている区画 */
  region: Region = 'tank';
  /** 区画が変わってからの、位置をつなぐ残り時間 */
  private blendT = 0;
  /** 見晴らしで注視点を眺めの先（aim）へ寄せる割合 */
  private aimW = 0;
  /** 床に止められたカメラの仰角の下限・天井に止められた上限（平滑化。±2 = 制限なし） */
  private floorPitch = -2;
  private ceilPitch = 2;
  /** 見上げている量（床で止まった分）・見下ろしている量（天井で止まった分）。表示・検証用 */
  lookUp = 0;
  lookDown = 0;
  /** トンネルの中にいる度合い（0..1。平滑化。地下の近い視点へ寄せる割合） */
  tunnel = 0;
  /** 地下の視点の方式（比較用に切り替えられる） */
  tunnelCam: TunnelCam = 'near';
  /** カニを透かす量（0..1。カメラがカニに近いほど大きい。描画側が読む） */
  crabFade = 0;
  /** 地下の近い視点の、頭の上から後ろへ引いた距離（肩越しは腕の長さ。平滑化） */
  private nearDist = 0;
  /** 混ぜた位置が砂の中で、近い視点の位置を使った回数（検証用） */
  blendFallback = 0;
  /** 寄らされて近いときに広げる画角（度。平滑化） */
  private closeFov = 0;
  /**
   * 描画で抜く範囲（薄い物を越えたとき）：to = カニの体の中心、near / far = カメラからの距離の範囲、
   * radius = カニの位置での半径（カメラに近いほど細い円すい）、on = 強さ 0..1（平滑化）
   */
  readonly cut = { to: [0, 0, 0] as V3, near: 0, far: 0, radius: CUT_RADIUS, on: 0, sand: 0 };
  /** 冒険カメラの方式（第 2 段階）。close = 肩越し・一人称を重ねるか（style は三人称の方式） */
  style: Exclude<CamStyle, 'close'> = 'tps';
  close = false;
  /** 肩越し・一人称へ寄せている割合（0..1。平滑化）・改良型三人称で見る角度を上げている量（平滑化）・腕の最短で止めて抜いているか */
  closeW = 0;
  raise = 0;
  cutThrough = false;
  private cutWas = false;
  /** 肩越し・一人称の「体の上」の向き（平滑化。壁・天井へ移るときに視点が急に回らない） */
  private closeUp: V3 = [0, 1, 0];
  /** 異常な値から戻した回数（検証用） */
  recovered = 0;
  /** 掘った穴のそばにいるか（先読み・動きの上限を使う。update が決める） */
  private digNear = false;
  /** カニの体の中心の先読みの位置（掘った穴のそばだけ。それ以外は null） */
  private lead: V3 | null = null;
  /** 動きの上限：直前のカメラの位置・カニの位置（null = つながない）と、上限で詰められずに固体の手前まで寄せた回数（検証用） */
  private smoothPrev: { pos: V3; crab: V3 } | null = null;
  smoothSnaps = 0;
  /**
   * 越えて抜いていた物（直前のフレームの腕の passed）と、それを越えられなくなったときにカメラが手前へ抜けている途中の区間
   * （注視点からの距離。null = 抜けていない）。抜けた回数（検証用）
   */
  private prevPassed: [number, number][] = [];
  private traverse: [number, number] | null = null;
  traverses = 0;
  /** 壁登り中の度合い（0..1。平滑化。注視点を面から離す） */
  private climbW = 0;
  /** 天井・張り出しに張り付いている度合い（0..1。平滑化。注視点をさらに面から離し、見る先をカニへ寄せる） */
  ceilW = 0;

  /** 軽い反動（引っこ抜いた瞬間・生き物が引き戻したとき）：見る先のずれ（世界）とその速さ。ばねで戻る */
  private readonly kickP: V3 = [0, 0, 0];
  private readonly kickV: V3 = [0, 0, 0];
  /** 引っこ抜きで見せたい所（挟んでいる触角。main が書く。null = ふだん）と、その寄せ具合（平滑化） */
  focus: V3 | null = null;
  /** 引っこ抜きの間に見下ろす角を足す量（ゴカイは細長い体が鋏から穴へ視線に沿って伸び、後ろからでは縮んで見えるので大きく） */
  focusPitch = 0.22;
  private focusW = 0;
  /**
   * ハサミ集中モード：作業している所（両方の鋏の間。AquaClawFocus が書く。null = ふだん）。注視点をカニからそこへ寄せる
   * （寄せ具合は平滑化。戻すときも最後の位置からなめらかに）
   */
  work: V3 | null = null;
  /**
   * ハサミ集中モード：カメラの水平の向きをカニの正面へ合わせる（冒険カメラの yaw。null = ふだん）。画面の左右のドラッグはカメラを回さず、
   * main がカニの向きを変える（カメラは向きに付いてくる）。一人称でも左右の見回しは使わない（上下は自由）
   */
  yawLock: number | null = null;
  /**
   * 一人称（集中モードのカメラの選択）：fp = 使う・fpW = 寄せ具合。fpSource = 目の位置と体の前・上（世界。main が CrabRig から渡す）。
   * 画面のドラッグは見る向きを少しずらす（fpLook。離しても戻さない・集中モードを出ると 0）
   */
  fp = false;
  fpW = 0;
  fpSource: (() => { eye: V3; fwd: V3; up: V3 }) | null = null;
  private fpYaw = 0;
  private readonly fpPos: V3 = [0, 0, 0];
  private readonly fpDir: V3 = [0, 0, 1];
  private fpInit = false;
  readonly fpLook = { yaw: 0, pitch: 0 };
  private workW = 0;
  private readonly workLast: V3 = [0, 0, 0];

  constructor(private readonly world: AquariumWorld) {}

  /** 見る先を (x, y, z) の速さで少し揺らす（冒険カメラだけ。位置は動かさないので壁・砂へは入らない） */
  kick(x: number, y: number, z: number) {
    this.kickV[0] += x;
    this.kickV[1] += y;
    this.kickV[2] += z;
  }

  /** カニの背中側（体の後ろ）から見る向きにする */
  placeBehind(c: CrabController) {
    // 初期化・ワープ直後は遠い旧視点から区画間の補間を始めない。
    this.region = c.region;
    this.smoothPrev = null;
    this.blendT = 0;
    this.freeFloor = -2;
    this.adventure.yaw = c.heading + Math.PI + 0.45;
    this.target.x = c.x;
    this.target.y = c.y + 0.3;
    this.target.z = c.z;
  }

  /** 検証場の移動直後に、前の障害物・肩越し視点からの補間を持ち越さない。 */
  frameSubject(c: CrabController, zoom: number, pitch: number) {
    this.placeBehind(c);
    this.adventure.yaw = c.heading + Math.PI;
    this.adventure.pitch = pitch;
    this.adventure.zoom = this.dist = zoom;
    this.closeW = this.fpW = this.aimW = 0;
    this.floorPitch = -2;
    this.ceilPitch = 2;
    this.prevPassed = [];
    this.traverse = null;
  }

  /** 方式を変える（close は三人称の方式を変えずに重ねる。自由追従から close へは三人称へ戻してから重ねる） */
  setStyle(s: CamStyle) {
    if (s === 'close') {
      this.close = true;
      if (this.style === 'free') this.style = 'tps';
    } else {
      this.style = s;
      this.close = false;
    }
  }

  setVista(v: VistaView | null) {
    if (v !== this.vista) this.viewing = false;
    this.vista = v;
  }

  /**
   * いまの視点（第 6 段階：冒険カメラの方式とカメラの種類を 1 列の「視点」にまとめた名前。AquaCamPicker の VIEW_LABEL）。
   * 冒険カメラなら方式（三人称 tps・肩越し close・自由追従 free・従来 classic）、それ以外はガラス越し observe・箱庭 diorama
   */
  get view(): CamView {
    if (this.mode !== 'adventure') return this.mode;
    return this.close ? 'close' : this.style;
  }

  /**
   * 視点を選ぶ。冒険カメラの方式は setStyle と同じ（肩越しは三人称の方式に重ねる）。ガラス越し・箱庭から冒険カメラへ戻るときは
   * カニの背中側から見る。ガラス越しへ入るときは、カニにいちばん近いガラスの正面から見る
   */
  setView(v: CamView, c: CrabController) {
    if (v === 'observe' || v === 'diorama') {
      if (this.mode === v) return;
      this.mode = v;
      if (v === 'observe') this.faceNearestGlass(c);
      return;
    }
    const back = this.mode !== 'adventure';
    this.mode = 'adventure';
    // 肩越し → 三人称へ戻すときは、肩越しを重ねる前の方式（自由追従なら三人称）
    this.setStyle(v);
    if (back) this.placeBehind(c);
  }

  /** 冒険 → ガラス越し → 箱庭 → 冒険。ガラス越しへ入るときは、カニにいちばん近いガラスの正面から見る */
  toggle(c?: CrabController): CameraMode {
    this.mode = this.mode === 'adventure' ? 'observe' : this.mode === 'observe' ? 'diorama' : 'adventure';
    if (this.mode === 'observe' && c) this.faceNearestGlass(c);
    return this.mode;
  }

  /** ガラス越し：カニにいちばん近いガラスの外向き（水平）から見る向きにする */
  faceNearestGlass(c: CrabController) {
    const d = [c.x - TANK.minX, TANK.maxX - c.x, c.z - TANK.minZ, TANK.maxZ - c.z];
    const k = d.indexOf(Math.min(...d));
    const out: [number, number] = k === 0 ? [-1, 0] : k === 1 ? [1, 0] : k === 2 ? [0, -1] : [0, 1];
    this.observe.yaw = Math.atan2(out[0], out[1]);
    this.observe.pitch = 0.08;
    this.target.x = c.x;
    this.target.y = c.y + 0.3;
    this.target.z = c.z;
  }

  /**
   * ガラス越しのカメラ（アリの巣の観察ケースのように、水槽の外からガラスを通して地下のトンネルとカニを見る）：
   * 注視点（カニ）から見る向き（yaw / pitch）へ進み、水槽のガラスの外面を越えた所から zoom だけ離れた所に置く
   * （向きを回すと、そちらのガラスの外へ回り込む）。カメラは常に水槽の外なので、砂・ガラスにめり込まない。
   * 高さは底板より上・部屋の中に留める。カニとの間に砂などがあれば crabHidden（画面に印）
   */
  private observePose(o: Orbit, c: CrabController) {
    const T: V3 = [this.target.x, this.target.y, this.target.z];
    const d = direction(o);
    // 注視点からガラスの内面までの距離（向きの先で最初に出る面）
    let t = Infinity;
    if (d[0] > 1e-4) t = Math.min(t, (TANK.maxX - T[0]) / d[0]);
    if (d[0] < -1e-4) t = Math.min(t, (TANK.minX - T[0]) / d[0]);
    if (d[2] > 1e-4) t = Math.min(t, (TANK.maxZ - T[2]) / d[2]);
    if (d[2] < -1e-4) t = Math.min(t, (TANK.minZ - T[2]) / d[2]);
    if (d[1] > 1e-4) t = Math.min(t, (TANK.topY - T[1]) / d[1]);
    if (!Number.isFinite(t)) t = 0;
    const h = Math.hypot(d[0], d[2]) || 1;
    // ガラスの厚みと間隔は水平に測る（斜めに見ても外面から OBSERVE_GAP 以上離れる）
    const s = Math.max(0, t) + (TANK.glass + Math.max(OBSERVE_GAP, o.zoom)) / h;
    let px = T[0] + d[0] * s, py = T[1] + d[1] * s, pz = T[2] + d[2] * s;
    py = clamp(py, OBSERVE_MIN_Y, TANK.topY + 6);
    px = clamp(px, ROOM.minX + 0.5, ROOM.maxX - 0.5);
    pz = clamp(pz, ROOM.minZ + 0.5, ROOM.maxZ - 0.5);
    this.pose.pos = [px, py, pz];
    this.pose.target = T;
    this.pose.fov = 50;
    this.occluded = false;
    this.lookUp = this.lookDown = 0;
    this.cut.on = 0;
    this.tunnel = 0;
    this.crabFade = 0;
    this.smoothPrev = null;
    // カニとの間に固体（砂の断面・岩）があるか：水槽の中だけを調べる（ガラスは透明）
    const w = this.world, q: V3 = [c.x, c.y + c.radius, c.z];
    const L = Math.hypot(q[0] - px, q[1] - py, q[2] - pz);
    let hidden = false;
    for (let k = 1; k < 40 && !hidden; k++) {
      const f = k / 40, x = px + (q[0] - px) * f, y = py + (q[1] - py) * f, z = pz + (q[2] - pz) * f;
      if (L * (1 - f) < c.radius + 0.05) break;
      if (w.insideTank(x, z) && w.solid(x, y, z) < -0.02) hidden = true;
    }
    this.crabHidden = hidden;
  }

  // 操作した点と動く部分が離れている時だけ、一呼吸ぶん全体を映す。
  // 通常の壁判定を通し、視点入力・集中・その場を離れる操作を優先する。
  private reaction = {t:0,w:0,height:0,x:0,z:0};
  reveal(at:V3, moving:V3, c:CrabController){
    const height=moving[1]-at[1];
    if(height<2 || this.mode!=='adventure'||this.style!=='tps'||this.close||this.work||
      Math.hypot(at[0]-c.x,at[2]-c.z)>2 || Math.abs(at[1]-c.y)>1)return;
    Object.assign(this.reaction,{t:2.55,height,x:c.x,z:c.z});
  }

  /** 箱庭の注視点から向き d へ、水槽のある部屋を出る手前までの距離（最大 want）。部屋の外に置かれた水槽・住戸の無い試し場はそのまま */
  private dioramaReach(t: V3, d: readonly number[], want: number): number {
    const home = this.world.stand.apartment, room = home.roomAt(t[0], t[1], t[2]);
    if (!room) return want;
    const step = 0.5;
    for (let s = step; s <= want + DIORAMA_TUNE.wall; s += step) {
      if (home.roomAt(t[0] + d[0] * s, t[1] + d[1] * s, t[2] + d[2] * s) !== room)
        return clamp(s - step - DIORAMA_TUNE.wall, Math.min(6, want), want);
    }
    return want;
  }

  update(dt: number, input: Input, c: CrabController) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this.sanitize(c);
    // ガラス越しは水槽の中のカニだけ（水槽の外へ出たら、戻るまで冒険カメラと同じ動き）
    const observing = this.mode === 'observe' && c.region === 'tank';
    const o = this.mode === 'diorama' ? this.diorama : observing ? this.observe : this.adventure;
    // 既存の CameraRig と同じ係数（ドラッグ 1px あたりの回転量、ホイール 1 段で 1.12 倍）
    o.yaw -= input.dragDX * 0.006;
    o.pitch = clamp(o.pitch + input.dragDY * 0.004, o.minPitch, o.maxPitch);
    const zMax = o === this.adventure ? ZOOM_MAX[c.region] : o.maxZoom;
    // 箱庭で壁に当たって寄っている間に引いた分は効かないので、寄せた距離から拡大・縮小を始める
    if (input.wheel !== 0 && o === this.diorama && this.dioramaDist > 0) o.zoom = Math.min(o.zoom, this.dioramaDist);
    if (input.wheel !== 0) o.zoom = clamp(o.zoom * Math.pow(1.12, input.wheel), o.minZoom, zMax);
    if (this.autoRotate && this.mode === 'diorama') o.yaw += dt * 0.12;
    const touched = input.dragDX !== 0 || input.dragDY !== 0 || input.wheel !== 0;
    this.userT = touched ? 0 : this.userT + dt;
    const reaction=this.reaction;
    if(!reaction.w && !reaction.t)reaction.height=0;
    if(reaction.t>0 && (touched || this.close || this.work || this.mode!=='adventure' ||
        Math.hypot(c.x-reaction.x,c.z-reaction.z)>1.2))reaction.t=0;
    reaction.t=Math.max(0,reaction.t-dt);
    reaction.w=clamp(reaction.w+dt*(reaction.t>0?1.5:-1.65),0,1);
    this.stillT = c.state === 'idle' && c.grounded ? this.stillT + dt : 0;
    // 見晴らし：止まって 1.2 秒・視点を触らず 1.5 秒で、眺めの向きへ回り込む
    const v = this.vista;
    this.viewing = this.mode === 'adventure' && v !== null && this.stillT > 1.2 && this.userT > 1.5;
    if (this.viewing && v) {
      const k = 1 - Math.exp(-dt * 0.9);
      const dy = Math.atan2(Math.sin(v.yaw - o.yaw), Math.cos(v.yaw - o.yaw));
      o.yaw += dy * k;
      o.pitch += (clamp(v.pitch, o.minPitch, o.maxPitch) - o.pitch) * k;
      o.zoom += (clamp(v.zoom, o.minZoom, o.maxZoom) - o.zoom) * k;
    }

    // 自動追従：視点を触らずに少し経ったら、進む向きの後ろへゆっくり回り込む（LOOK_TUNE.autoFollow = 0 でしない）
    const LT = LOOK_TUNE;
    if (LT.autoFollow > 0 && this.mode === 'adventure' && !this.viewing && this.userT > LT.autoDelay && Math.hypot(c.vx, c.vz) > 0.3) {
      const want = Math.atan2(-c.vx, -c.vz), k = 1 - Math.exp(-dt * LT.autoFollow);
      o.yaw += Math.atan2(Math.sin(want - o.yaw), Math.cos(want - o.yaw)) * k;
    }
    // ハサミ集中モード：水平の向きはカニの正面（ドラッグ・自動の回り込みより後で上書き。入った直後・回る間はなめらかに寄せる）
    if (this.yawLock !== null && o === this.adventure) {
      o.yaw += Math.atan2(Math.sin(this.yawLock - o.yaw), Math.cos(this.yawLock - o.yaw)) * (1 - Math.exp(-dt * 14));
    }
    this.aimW += ((this.viewing && v?.aim ? 0.62 : 0) - this.aimW) * (1 - Math.exp(-dt * 1.2));

    // 注視点はカニを追う（箱庭カメラ中も追っておき、戻したときに飛ばないようにする）。管の中は速く流れるので強めに追う
    const fast = c.region === 'drain' || c.region === 'return';
    const kf = 1 - Math.exp(-dt * (fast ? 20 : CAM_TUNE.follow));
    // 壁登り：注視点を面から離す（体の中心から面の外向きへ CLIMB_LIFT。腕が面のすぐそばから始まって壁へ食い込み、
    // カメラがカニに寄りすぎて壁しか見えなくなるのを防ぐ）。張り付く・離れるときはなめらかに
    this.climbW += ((c.climbing ? 1 : 0) - this.climbW) * (1 - Math.exp(-dt * 5));
    const n = c.climbN;
    // 天井・張り出し（法線が下向き）：注視点（腕の付け根）を面からさらに CEIL_LIFT 離す（空いている所まで）。カメラはカニの下・
    // 横から見上げる位置になり、見る先はカニへ寄せる（下の aim）。カメラは傾けない（画面の上下は反転しない）
    this.ceilW += ((c.climbing ? smoothstep(0.1, -0.7, n[1]) : 0) - this.ceilW) * (1 - Math.exp(-dt * 4));
    let lift = CLIMB_LIFT * this.climbW;
    if (this.ceilW > 1e-3) lift = this.freeAlong(c, n, lift + CEIL_LIFT * this.ceilW, lift);
    // 引っこ抜き：注視点をカニと巣穴の間へ寄せて少し上げる（後ろから見てもカニの体の向こうの生き物が見える）
    this.focusW += ((this.focus ? 1 : 0) - this.focusW) * (1 - Math.exp(-dt * 3));
    const F = this.focus, fw = F ? this.focusW : 0;
    let fx = F ? (F[0] - c.x) * 0.55 * fw : 0, fz = F ? (F[2] - c.z) * 0.55 * fw : 0, fy = 0.22 * fw;
    // ハサミ集中モード：作業している所へ注視点を寄せる（高さも作業の高さへ）
    this.workW += ((this.work ? 1 : 0) - this.workW) * (1 - Math.exp(-dt * 3));
    if (this.work) this.workLast.splice(0, 3, this.work[0], this.work[1], this.work[2]);
    if (this.workW > 1e-3) {
      const ww = this.workW * 0.85, Wk = this.workLast;
      fx = lerp(fx, Wk[0] - c.x, ww);
      fz = lerp(fz, Wk[2] - c.z, ww);
      fy = lerp(fy, Wk[1] - (c.y + 0.3), ww);
    }
    fy+=reaction.height*1.47*smoothstep(0,1,reaction.w);
    this.target.x += (c.x + n[0] * lift + fx - this.target.x) * kf;
    this.target.y += (c.y + 0.3 + n[1] * lift + fy - this.target.y) * kf;
    this.target.z += (c.z + n[2] * lift + fz - this.target.z) * kf;
    // 掘ったトンネルの中にいる度合い：体の中心が空洞の中で元の地表より下（深さ 0.05〜0.4 で 0→1）× 頭の上の砂の天井
    // （上が開いた溝・地表へ抜けた出口では 0）。入るときは少し速く、出るときはゆっくり変える（境目で急に変わらない）
    const cy = c.y + c.radius;
    // 掘った穴のそば：体の中心が空洞の近く（先読みの位置を含む）。それ以外の場所のカメラの振る舞いは変えない
    // （先読みもここだけで使う。1 フレームに 1 回求めて使い回す）
    const dg = this.world.dig;
    const Ld = c.region === 'tank' && dg.count > 0 ? this.leadPoint(c) : null;
    this.digNear = c.region === 'tank' && dg.count > 0 && (dg.carve(c.x, cy, c.z) < 0.8 || (Ld !== null && dg.carve(Ld[0], Ld[1], Ld[2]) < 0.8));
    this.lead = this.digNear ? Ld : null;
    const want = this.tunnelWant(c, cy);
    this.tunnel += (want - this.tunnel) * (1 - Math.exp(-dt * (want > this.tunnel ? 3 : 2)));
    if (c.region !== this.region) {
      this.region = c.region;
      this.blendT = 0.8;
      // 部屋で遠くまで引いたまま狭い区画へ入ったら、その区画の上限まで戻す
      this.adventure.zoom = Math.min(this.adventure.zoom, ZOOM_MAX[c.region]);
    }

    if (this.mode === 'diorama') {
      // 触らずに眺めている：カニも視点も止まって delay 秒たったら、ゆっくり回り込む
      const idle = !touched && this.userT > DIORAMA_TUNE.delay && this.stillT > DIORAMA_TUNE.delay;
      this.idleOrbit = idle ? Math.min(1, this.idleOrbit + dt / DIORAMA_TUNE.ease) : 0;
      o.yaw += dt * DIORAMA_TUNE.speed * this.idleOrbit * this.idleOrbit;
      const d = direction(o);
      // 水槽（y 0〜13）と、その真下の水槽台・濾過槽（y −12〜−1）が一度に入る高さを見る
      const t: [number, number, number] = [0, -0.5, 1.0];
      // 住戸の中の水槽：部屋の壁・床・天井の外へ出ると壁の裏から何も見えないので、部屋の中に収める。
      // 狭まる時はすぐ寄り、広がる時はなめらかに戻す（回しても角で跳ねない）
      const reach = this.dioramaReach(t, d, o.zoom);
      const k = 1 - Math.exp(-dt * (reach < this.dioramaDist ? 14 : 3));
      this.dioramaDist = this.dioramaDist > 0 && dt > 0 ? this.dioramaDist + (reach - this.dioramaDist) * k : reach;
      this.dioramaDist = Math.min(this.dioramaDist, reach + 0.5);
      const dist = this.dioramaDist;
      this.pose.target = t;
      this.pose.pos = [t[0] + d[0] * dist, t[1] + d[1] * dist, t[2] + d[2] * dist];
      this.pose.fov = 40;
      this.occluded = false;
      this.blendT = 0;
      this.prevPassed = [];
      this.traverse = null;
      this.clearTerrain(c);
      return;
    }
    this.crabHidden = false;
    if (observing) {
      this.prevPassed = [];
      this.traverse = null;
      this.observePose(o, c);
      this.blendT = 0;
      this.sanitize(c);
      this.clearTerrain(c);
      return;
    }

    const prev = this.pose.pos;
    let next: [number, number, number];
    let aim: [number, number, number] = [this.target.x, this.target.y, this.target.z];
    if (c.region === 'drain') {
      next = this.drainPose(o, c);
      aim = [c.x, c.y + c.radius, c.z];
    } else if (c.region === 'return') {
      next = this.returnPose(o, c);
      aim = [c.x, c.y + c.radius, c.z];
    } else next = this.orbitPose(o, c, dt);
    // 天井に張り付いている：見る先を注視点（面から離した所）からカニの体へ寄せる（カニが画面の上の端へ逃げない）
    if (this.ceilW > 0.01) {
      const k = 0.75 * this.ceilW, cyc = c.y + c.radius;
      aim = [aim[0] + (c.x - aim[0]) * k, aim[1] + (cyc - aim[1]) * k, aim[2] + (c.z - aim[2]) * k];
    }
    if (c.region === 'drain' || c.region === 'return') {
      this.lookUp = this.lookDown = 0;
      this.cut.on = 0;
      this.prevPassed = [];
      this.traverse = null;
    }
    // 区画が変わった直後は、前の位置からなめらかにつなぐ
    // （つないだ途中の位置が壁・床の中になるとき＝瞬間移動などで遠くから来たときは、つながずに切り替える）
    if (this.blendT > 0) {
      this.blendT -= dt;
      const k = 1 - Math.exp(-dt * 7);
      const b: V3 = [prev[0] + (next[0] - prev[0]) * k, prev[1] + (next[1] - prev[1]) * k, prev[2] + (next[2] - prev[2]) * k];
      if (this.world.cameraSolid(b[0], b[1], b[2], this.region) >= CAM_HARD * 0.8) next = b;
      else this.blendT = 0;
    }
    this.pose.pos = next;
    // 床で止まったカメラは、それ以上下へ回した分だけ見上げる（0.85 倍にして画角の広がりと合わせ、
    // 見上げ始めはカニが画面の下に残る。さらに回すと真上近くまで見上げられ、カニは画面の外へ出る）
    if (this.lookUp > 1e-3) aim = tiltUp(next, aim, this.lookUp * 0.85);
    // 見晴らしで眺めの先が決まっている場所（部屋から水槽を見上げる等）は、注視点をそちらへ寄せる
    if (this.aimW > 0.01 && v?.aim) aim = [aim[0] + (v.aim[0] - aim[0]) * this.aimW, aim[1] + (v.aim[1] - aim[1]) * this.aimW, aim[2] + (v.aim[2] - aim[2]) * this.aimW];
    // 軽い反動：見る先のずれをばね（減衰あり）で戻す
    const kp = this.kickP, kv = this.kickV;
    for (let i = 0; i < 3; i++) {
      kv[i] += (-90 * kp[i] - 11 * kv[i]) * dt;
      kp[i] = clamp(kp[i] + kv[i] * dt, -0.25, 0.25);
    }
    aim = [aim[0] + kp[0], aim[1] + kp[1], aim[2] + kp[2]];
    this.pose.target = aim;
    // 天井で止まったカメラは、それ以上上へ回した分だけ見下ろす
    if (this.lookDown > 1e-3) aim = tiltUp(next, aim, -this.lookDown * 0.85);
    // 見上げるほど画角を広げる（足もとのカニと上の景色が一緒に入る）。寄らされて近いときも少し広げる
    const fov = CAM_TUNE.fov + 20 * smoothstep(0.05, 0.9, this.lookUp) + this.closeFov;
    this.pose.fov = fov + (v?.fov ? (v.fov - fov) * Math.min(1, this.aimW / 0.62) : 0);
    // 地下：三人称の姿勢を近い視点（または肩越し）へ寄せる
    // （天井に張り付いている間は弱める：近い視点は「頭の上」＝天井の側に寄り、逆さのカニが画面の上の端へ逃げる。
    // 代わりに面から離した注視点の三人称で、下から見上げる）
    const e = this.tunnelCam === 'orbit' || this.region !== 'tank' || this.style === 'free' ? 0 : smoothstep(0, 1, this.tunnel) * (1 - 0.85 * this.ceilW);
    // 肩越し・一人称（close）：入れる・戻すをなめらかに（管の中では使わない）
    const closeWant = this.close && c.region !== 'drain' && c.region !== 'return' ? 1 : 0;
    this.closeW += (closeWant - this.closeW) * (1 - Math.exp(-dt * 4));
    if (closeWant === 0 && this.closeW < 1e-3) this.closeW = 0;
    if (this.closeW > 1e-3 && this.closeW >= e) this.blendTunnel(o, c, smoothstep(0, 1, Math.min(1, this.closeW * 1.02)), dt, 'close');
    else if (e > 1e-3) this.blendTunnel(o, c, e, dt);
    else this.nearDist = 0;
    this.smoothPose(c, dt, touched);
    // カメラがカニに近いほど、カニを透かす（体の中心から 1.0 で 0、0.35 で最大）
    const P = this.pose.pos;
    this.crabFade = 0.75 * smoothstep(1.0, 0.35, Math.hypot(P[0] - c.x, P[1] - cy, P[2] - c.z));
    // 一人称（集中モード）：目の位置へ寄せる（管の中では使わない）
    const fpWant = this.fp && this.fpSource && c.region !== 'drain' && c.region !== 'return' ? 1 : 0;
    this.fpW += (fpWant - this.fpW) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.fpW - fpWant) < 1e-3) this.fpW = fpWant;
    if (this.fpW > 1e-3) this.blendFp(c, dt, input);
    else {
      this.fpInit = false;
      this.fpLook.yaw = this.fpLook.pitch = 0;
    }
    this.sanitize(c);
    this.clearTerrain(c);
    if (this.smoothPrev) this.smoothPrev.pos = [...this.pose.pos];
  }

  /**
   * カニの体の中心から面の外向き n へ、カメラの球が入る空き（cameraSolid ≥ CAM_R）が続く所まで（最大 want、最小 min）。
   * 天井に張り付いたときの注視点を、狭いトンネルの床・反対側の壁に埋めない
   */
  private freeAlong(c: CrabController, n: readonly number[], want: number, min: number): number {
    const w = this.world, cy = c.y + c.radius;
    let t = min;
    for (let s = min + 0.05; s <= want + 1e-6; s += 0.05) {
      if (w.cameraSolid(c.x + n[0] * s, cy + n[1] * s, c.z + n[2] * s, c.region) < CAM_R) break;
      t = s;
    }
    return t;
  }

  /** 掘ったトンネルの中にいる度合いの目標（0..1）：空洞の中で元の地表より下にいる深さ × 頭の上の砂の天井 */
  private tunnelWant(c: CrabController, cy: number): number {
    if (c.region !== 'tank') return 0;
    // いまの位置と、進む先（先読み）の位置の大きい方（入口へ近づく間に近い視点へ寄せ始める）
    const L = this.lead;
    return Math.max(this.tunnelWantAt(c.x, cy, c.z), L ? this.tunnelWantAt(L[0], L[1], L[2]) : 0);
  }

  private tunnelWantAt(x: number, y: number, z: number): number {
    const w = this.world;
    if (!w.insideTank(x, z)) return 0;
    const depth = w.dig.tunnelDepth(x, y, z, w.groundAt(x, z));
    if (depth <= 0) return 0;
    let roof = 0;
    for (const h of [0.6, 0.9, 1.25]) if (w.sandSolid(x, y + h, z) < 0) roof++;
    return smoothstep(0.05, 0.4, depth) * Math.min(1, roof / 2);
  }

  /**
   * カニの体の中心の LEAD 秒後の位置（先読み）。ゆっくりのとき・水槽の外は null。進む先の途中が固体なら、その手前まで
   * （壁へ向かって押しているときに、壁の中から腕を調べてカメラが寄らないように）
   */
  private leadPoint(c: CrabController): V3 | null {
    if (c.region !== 'tank') return null;
    const vx = c.vx, vy = c.vy, vz = c.vz;
    if (Math.hypot(vx, vz) < 0.3) return null;
    const w = this.world, cy = c.y + c.radius;
    let k = 0;
    for (const f of [0.25, 0.5, 0.75, 1]) {
      if (w.contactSolid(c.x + vx * LEAD * f, cy + vy * LEAD * f, c.z + vz * LEAD * f) < c.radius * 0.5) break;
      k = f;
    }
    if (k === 0) return null;
    const x = c.x + vx * LEAD * k, z = c.z + vz * LEAD * k;
    let y = cy + vy * LEAD * k;
    // 歩いているとき（接地）は、進む先の床の高さに合わせる（坂を下ってトンネルへ入る・登って出るのを先に見る。
    // 接地中は縦の速さが 0 なので、速度だけでは下りを先読みできない）
    if (c.grounded) {
      // （探り始めが天井の砂の中なら、体の中心の高さから探る）
      const floor = w.contactSurfaceBelow(x, w.contactSolid(x, cy + 0.4, z) > 0.05 ? cy + 0.4 : cy, z) + c.radius;
      if (Number.isFinite(floor) && floor > cy - 1.2) y = floor;
    }
    return [x, y, z];
  }

  /**
   * 地下の視点へ寄せる（e = 寄せる割合 0..1）。近い視点：頭の上（天井が低ければ下げる）を中心に、視点の向きの後ろへ
   * 見る向きの水平な後ろへ NEAR.back（壁の手前まで）引き、前（三人称でカニを見ていた向き）を見る。肩越し：三人称の注視点から腕 1.1 で、カニを見る
   */
  private blendTunnel(o: Orbit, c: CrabController, e: number, dt: number, kind: TunnelCam | 'close' = this.tunnelCam) {
    const w = this.world, region = this.region, P = this.pose;
    const cx = c.x, cy = c.y + c.radius, cz = c.z;
    if (kind === 'close') return this.blendClose(o, c, e, dt);
    const shoulder = kind === 'shoulder';
    let pivot: V3;
    if (shoulder) pivot = [this.target.x, this.target.y, this.target.z];
    else {
      let h = NEAR.lift;
      while (h > 0.02 && w.cameraSolid(cx, cy + h, cz, region) < NEAR.gap) h -= 0.03;
      pivot = [cx, cy + Math.max(0, h), cz];
    }
    const d = direction({ yaw: o.yaw, pitch: clamp(o.pitch, -NEAR.maxPitch, NEAR.maxPitch) });
    // 近い視点は、頭の上（天井の近く）から見る向きの水平な後ろへ、トンネルが許すだけ（最大 NEAR.back）引く：
    // トンネルに沿って見ていれば、低い後ろからカニを小さく画面の下に入れて先を見通す。壁・天井を向いていて引けなければ、
    // 頭の上からの一人称に近い構図になる（カニは視界の下の外）。肩越しは腕の向きへ引く。
    // どちらも壁・天井の手前まで。近づくときはすぐ、離れるときはゆっくり（壁の凹凸で前後に揺れない）
    const hl = Math.hypot(d[0], d[2]) || 1;
    const m: V3 = shoulder ? d : [d[0] / hl, 0, d[2] / hl];
    const reach = shoulder ? Math.min(SHOULDER.back, o.zoom) : NEAR.back;
    let s = 0;
    while (s < reach) {
      const t = Math.min(reach, s + 0.04);
      if (w.cameraSolid(pivot[0] + m[0] * t, pivot[1] + m[1] * t, pivot[2] + m[2] * t, region) < NEAR.gap) break;
      s = t;
    }
    this.nearDist += (s - this.nearDist) * (1 - Math.exp(-dt * (s < this.nearDist ? 14 : 3)));
    this.nearDist = Math.min(this.nearDist, s);
    const pn: V3 = [pivot[0] + m[0] * this.nearDist, pivot[1] + m[1] * this.nearDist, pivot[2] + m[2] * this.nearDist];
    // 見る向き：近い視点は前、肩越しはカニ
    const fN = shoulder ? unit([this.target.x - pn[0], this.target.y - pn[1], this.target.z - pn[2]]) : [-d[0], -d[1], -d[2]];
    const pO = P.pos, tO = P.target;
    const fO = unit([tO[0] - pO[0], tO[1] - pO[1], tO[2] - pO[2]]);
    const mix = (k: number): V3 => [pO[0] + (pn[0] - pO[0]) * k, pO[1] + (pn[1] - pO[1]) * k, pO[2] + (pn[2] - pO[2]) * k];
    let pos = mix(e);
    // 混ぜた位置が砂の中なら（曲がったトンネルで三人称の位置と近い視点の間に壁がある）、近い視点の側へ少しずつ寄せる。
    // 三人称の位置そのものが壁に近いときは、それより近くなければよい（e が小さいときに近い視点へ飛ばない）
    const need = Math.min(CAM_HARD * 0.5, w.cameraSolid(pO[0], pO[1], pO[2], region) - 0.01);
    for (let k = e; k < 1 && w.cameraSolid(pos[0], pos[1], pos[2], region) < need; ) {
      k = Math.min(1, k + 0.1);
      pos = mix(k);
      this.blendFallback++;
    }
    const f = unit([fO[0] + (fN[0] - fO[0]) * e, fO[1] + (fN[1] - fO[1]) * e, fO[2] + (fN[2] - fO[2]) * e]);
    P.pos = pos;
    P.target = [pos[0] + f[0] * 3, pos[1] + f[1] * 3, pos[2] + f[2] * 3];
    P.fov += ((shoulder ? SHOULDER.fov : NEAR.fov) - P.fov) * e;
    // 越えた薄い物を抜く処理は、地下では使わない（カメラとカニの間に物が無い）
    this.cut.on = Math.min(this.cut.on, 1 - e);
  }

  /**
   * 肩越し・一人称（close）：体の上（ふだんは真上、壁・天井では面の外向き。空きが無ければ下げる）から、見る向きの水平な後ろへ
   * CLOSE.back まで引き（壁の手前まで）、前を CLOSE.down だけ見下ろす（ハサミと挟んでいる物が視界の下に入る）。
   * 見る向きはプレイヤーの yaw / pitch（三人称と同じ値）なので、カニの姿勢でカメラは回らない（傾けない）。e で三人称から混ぜる
   */
  private blendClose(o: Orbit, c: CrabController, e: number, dt: number) {
    const w = this.world, region = this.region, P = this.pose;
    const cx = c.x, cy = c.y + c.radius, cz = c.z;
    const upW: readonly number[] = c.climbing ? c.climbN : [0, 1, 0];
    const ku = 1 - Math.exp(-dt * 5);
    this.closeUp = unit([this.closeUp[0] + (upW[0] - this.closeUp[0]) * ku, this.closeUp[1] + (upW[1] - this.closeUp[1]) * ku, this.closeUp[2] + (upW[2] - this.closeUp[2]) * ku]);
    const up = this.closeUp;
    let h = CLOSE.lift;
    while (h > 0.02 && w.cameraSolid(cx + up[0] * h, cy + up[1] * h, cz + up[2] * h, region) < NEAR.gap) h -= 0.03;
    h = Math.max(0, h);
    const pivot: V3 = [cx + up[0] * h, cy + up[1] * h, cz + up[2] * h];
    const d = direction({ yaw: o.yaw, pitch: clamp(o.pitch, -NEAR.maxPitch, NEAR.maxPitch) });
    const hl = Math.hypot(d[0], d[2]) || 1;
    const m: V3 = [d[0] / hl, 0, d[2] / hl];
    let s = 0;
    while (s < CLOSE.back) {
      const t = Math.min(CLOSE.back, s + 0.04);
      if (w.cameraSolid(pivot[0] + m[0] * t, pivot[1] + m[1] * t, pivot[2] + m[2] * t, region) < NEAR.gap) break;
      s = t;
    }
    this.nearDist += (s - this.nearDist) * (1 - Math.exp(-dt * (s < this.nearDist ? 14 : 3)));
    this.nearDist = Math.min(this.nearDist, s);
    const pn: V3 = [pivot[0] + m[0] * this.nearDist, pivot[1] + m[1] * this.nearDist, pivot[2] + m[2] * this.nearDist];
    // 前（三人称でカニを見ていた向き）を少し見下ろす
    const pitchF = clamp(-o.pitch - CLOSE.down, -1.3, 1.1);
    const fN = direction({ yaw: o.yaw + Math.PI, pitch: pitchF });
    const pO = P.pos, tO = P.target;
    const fO = unit([tO[0] - pO[0], tO[1] - pO[1], tO[2] - pO[2]]);
    const mix = (k: number): V3 => [pO[0] + (pn[0] - pO[0]) * k, pO[1] + (pn[1] - pO[1]) * k, pO[2] + (pn[2] - pO[2]) * k];
    let pos = mix(e);
    const need = Math.min(CAM_HARD * 0.5, w.cameraSolid(pO[0], pO[1], pO[2], region) - 0.01);
    for (let k = e; k < 1 && w.cameraSolid(pos[0], pos[1], pos[2], region) < need; ) {
      k = Math.min(1, k + 0.1);
      pos = mix(k);
      this.blendFallback++;
    }
    const f = unit([fO[0] + (fN[0] - fO[0]) * e, fO[1] + (fN[1] - fO[1]) * e, fO[2] + (fN[2] - fO[2]) * e]);
    P.pos = pos;
    P.target = [pos[0] + f[0] * 3, pos[1] + f[1] * 3, pos[2] + f[2] * 3];
    P.fov += (CLOSE.fov - P.fov) * e;
    this.cut.on = Math.min(this.cut.on, 1 - e);
  }

  /**
   * 掘った穴のそばでの、カメラの位置の動きの上限。求めた位置（pose.pos）へ、直前の位置 + カニの動きから、
   * 1 秒あたり SMOOTH まで近づける（地上 ↔ トンネルの出入りで、床・天井・腕の長さ・近い視点への寄せ方が一度に変わって
   * 1 フレームで飛ばないように）。見る向きは変えない（注視点も同じだけ動かす）。
   * 制限した位置が固体に近ければ、求めた位置との間で固体から離れる最初の所まで進める（地形の中・裏側を見せない）。
   * 視点を操作している間・瞬間移動・区画が変わったとき・穴のそばを離れたときはつながない
   */
  private smoothPose(c: CrabController, dt: number, touched: boolean) {
    const P = this.pose, w = this.world;
    const crab: V3 = [c.x, c.y + c.radius, c.z];
    const prev = this.smoothPrev;
    // （改良型三人称は掘った穴のそば以外でも使う。自由追従は固体を避けないので使わない）
    const ok = (this.digNear || this.style === 'tps') && this.style !== 'free' && !touched && prev !== null && dt > 0 && this.blendT <= 0 &&
      Math.hypot(crab[0] - prev.crab[0], crab[1] - prev.crab[1], crab[2] - prev.crab[2]) < 0.5;
    if (ok) {
      const base: V3 = [prev.pos[0] + crab[0] - prev.crab[0], prev.pos[1] + crab[1] - prev.crab[1], prev.pos[2] + crab[2] - prev.crab[2]];
      const want = P.pos;
      const dx = want[0] - base[0], dy = want[1] - base[1], dz = want[2] - base[2];
      const len = Math.hypot(dx, dy, dz);
      // 全景へ引くときも戻すときも、演出の移動距離に合わせる。通常の上限ではふたが映る前に復帰する。
      const rate=this.reaction.height*3.7;
      const vmax = Math.max(this.sees(base, crab) ? SMOOTH.see : SMOOTH.hidden,rate) * dt;
      if (len > vmax) {
        let k = vmax / len;
        let q: V3 = [base[0] + dx * k, base[1] + dy * k, base[2] + dz * k];
        // （腕の最短で抜いている間は固体の中でもよい：抜いて描くので）
        if (!this.cutThrough && w.cameraSolid(q[0], q[1], q[2], this.region) < CAM_HARD) {
          // 固体に近い：まず面の外向きへ最小限だけ押し出す（急な坂を登り始めたときなど、天井・壁が少し近づいただけで
          // 求めた位置の側へ大きく進めると 1 フレームに 0.5 近く飛んでいた）
          for (let i = 0; i < 4; i++) {
            const d = w.cameraSolid(q[0], q[1], q[2], this.region);
            if (d >= CAM_HARD) break;
            const n = w.cameraNormal(q[0], q[1], q[2], this.region);
            q = [q[0] + n[0] * (CAM_HARD + 0.01 - d), q[1] + n[1] * (CAM_HARD + 0.01 - d), q[2] + n[2] * (CAM_HARD + 0.01 - d)];
          }
          // それでも中なら、求めた位置の側へ、固体から離れる最初の所まで
          if (w.cameraSolid(q[0], q[1], q[2], this.region) < CAM_HARD * 0.8) q = [base[0] + dx * k, base[1] + dy * k, base[2] + dz * k];
          while (k < 1 && w.cameraSolid(q[0], q[1], q[2], this.region) < CAM_HARD * 0.8) {
            k = Math.min(1, k + 0.08);
            q = [base[0] + dx * k, base[1] + dy * k, base[2] + dz * k];
          }
          this.smoothSnaps++;
        }
        const ox = q[0] - want[0], oy = q[1] - want[1], oz = q[2] - want[2];
        // 登攀で台の張り出しを横切ると、押し戻された補間位置が板の下に取り残される。
        // 胴体が見えず、補間前の腕なら見えるときは、遮蔽を解いた位置と注視点を優先する。
        const blocked = this.style === 'tps' && !this.cutThrough && this.climbW > .05 &&
          Math.hypot(ox, oy, oz) > c.radius && !this.sees(q, crab) && this.sees(want, crab);
        if (!blocked) {
          P.pos = q;
          P.target = [P.target[0] + ox, P.target[1] + oy, P.target[2] + oz];
        }
      }
    }
    this.smoothPrev = { pos: [...P.pos], crab };
  }

  /** カメラの位置 p からカニの体の中心が見えるか（間に砂・固体が無い） */
  private sees(p: V3, crab: V3): boolean {
    const w = this.world;
    for (let i = 1; i < 6; i++) {
      const f = i / 6;
      if (w.cameraSolid(p[0] + (crab[0] - p[0]) * f, p[1] + (crab[1] - p[1]) * f, p[2] + (crab[2] - p[2]) * f, this.region) < 0.02) return false;
    }
    return true;
  }

  /** 状態のどこかが数でなくなったら（NaN・無限大）、カニの後ろの既定の視点へ戻す */
  private sanitize(c: CrabController) {
    const o = this.adventure, d = this.diorama, t = this.target, P = this.pose;
    const ok = [o.yaw, o.pitch, o.zoom, d.yaw, d.pitch, d.zoom, t.x, t.y, t.z, this.dist, this.floorPitch, this.ceilPitch, this.tunnel, this.nearDist, ...P.pos, ...P.target, P.fov].every(Number.isFinite);
    if (ok) return;
    this.recovered++;
    if (!Number.isFinite(d.yaw)) d.yaw = 0.42;
    if (!Number.isFinite(d.pitch)) d.pitch = 0.3;
    if (!Number.isFinite(d.zoom)) d.zoom = 68;
    o.pitch = 0.3;
    o.zoom = 3.2;
    this.dist = 3.2;
    this.floorPitch = -2;
    this.ceilPitch = 2;
    this.lookUp = this.lookDown = this.closeFov = this.aimW = 0;
    this.tunnel = this.crabFade = 0;
    this.nearDist = 0;
    this.cut.on = 0;
    this.smoothPrev = null;
    this.prevPassed = [];
    this.traverse = null;
    this.placeBehind(c);
    const dir = direction(o);
    P.pos = [t.x + dir[0] * 3.2, t.y + dir[1] * 3.2, t.z + dir[2] * 3.2];
    P.target = [t.x, t.y, t.z];
    P.fov = 55;
  }

  /** 排水管の中：真上（管の内側）から覗き込む。管の口より上へは出すぎない */
  private drainPose(o: Orbit, c: CrabController): [number, number, number] {
    const S = this.world.stand;
    const [ax, az] = S.drainAxis;
    const D = clamp(o.zoom * 0.75, 1.4, 3.2);
    const r0 = Math.min(0.3, S.drain.inner - 0.3);
    this.occluded = false;
    this.dist = D;
    this.closeFov = 0;
    return [ax + Math.sin(o.yaw) * r0, Math.min(c.y + c.radius + D, S.drainRim + 1.6), az + Math.cos(o.yaw) * r0];
  }

  /** 給水管の中：流れの上流（管の中心線の少し後ろ）から追う */
  private returnPose(o: Orbit, c: CrabController): [number, number, number] {
    const P = this.world.stand.ret;
    const h = P.closest(c.x, c.y + c.radius, c.z);
    const D = clamp(o.zoom * 0.6, 1.2, 2.4);
    const sc = h.s - D;
    let p: [number, number, number];
    if (sc >= 0) p = P.pointAt(sc, [0, 0, 0]);
    else {
      const p0 = P.pts[0], u0 = P.tangentAt(0);
      p = [p0[0] + u0[0] * sc, p0[1] + u0[1] * sc + 0.3, p0[2] + u0[2] * sc];
    }
    // 真下・真上を向いたときにも向きが決まるよう、中心線から少しずらす
    const u = P.tangentAt(Math.max(0, sc));
    if (Math.abs(u[1]) > 0.8) p[0] += 0.12;
    else p[1] += 0.12;
    this.occluded = false;
    this.dist = D;
    return p;
  }

  /**
   * 水槽・濾過槽・水槽台・部屋の冒険カメラ。ファイル先頭の 1〜4 の順に障害物を避ける。
   * 視点の向き（yaw）はプレイヤーの操作のまま変えない（避けるのは距離・見上げる / 見下ろす角度・描画で抜く範囲で行う）
   */
  private orbitPose(o: Orbit, c: CrabController, dt: number): V3 {
    const w = this.world;
    const region = this.region;
    const T: V3 = [this.target.x, this.target.y, this.target.z];
    const overview=smoothstep(0,1,this.reaction.w);
    const Z = Math.min(lerp(o.zoom,Math.max(o.zoom,this.reaction.height*2.72),overview), ZOOM_MAX[region]);
    const yaw = o.yaw;
    // 引っこ抜き：少し上から見下ろす（カニの体の向こうの穴と生き物が見える。床・天井の調べはこの仰角で行う）
    const op = Math.min(o.maxPitch, lerp(o.pitch,1.21,overview) + this.focusPitch * this.focusW);
    if (this.style === 'free') return this.freePose(c, dt, T, Z, yaw, op);
    this.cutThrough = false;

    // 1. 床：いまの仰角で最初に当たるのが床なら、床に当たらない最小の仰角を探す（その分は見上げる）。
    //    天井：最初に当たるのが越えられない天井で、そこで大きく縮むなら、当たらない最大の仰角を探す（その分は見下ろす）
    const first = this.firstContact(T, yaw, op, Z);
    let fp = first === 'floor' ? this.searchPitch(T, yaw, op, Z, o.maxPitch, 'floor') : -2;
    let cp = first === 'ceil' ? this.searchPitch(T, yaw, op, Z, Math.max(o.minPitch, op - LOOK_DOWN_MAX), 'ceil') : 2;
    // 先読み：進む先の注視点でも調べて、厳しい方（床は高い方・天井は低い方）を使う
    const L = this.lead;
    const T2: V3 | null = L ? [L[0], L[1] + (this.target.y - (c.y + c.radius)), L[2]] : null;
    if (T2) {
      const f2 = this.firstContact(T2, yaw, op, Z);
      if (f2 === 'floor') fp = Math.max(fp, this.searchPitch(T2, yaw, op, Z, o.maxPitch, 'floor'));
      else if (f2 === 'ceil') cp = Math.min(cp, this.searchPitch(T2, yaw, op, Z, Math.max(o.minPitch, op - LOOK_DOWN_MAX), 'ceil'));
    }
    // 床・天井が近づくときは速く、離れるときはゆっくり追う（砂の起伏で上下に揺れない）。追いつくまでの間のめり込みは 4 が押し出す。
    // 床・天井が無くなったとき（fp = −2・cp = 2 の番兵）は、番兵ではなくいまの仰角までゆっくり戻し、戻りきったら番兵にする
    // （番兵へ向けて戻すと、離れ始めの 1 フレームに 0.16 rad も仰角が変わり、倒木を越えて降りるときにカメラが大きく振れた）
    const fpT = Math.max(fp, Math.min(op, this.floorPitch)), cpT = Math.min(cp, Math.max(op, this.ceilPitch));
    this.floorPitch += (fpT - this.floorPitch) * (1 - Math.exp(-dt * (fpT > this.floorPitch ? 14 : 4)));
    this.ceilPitch += (cpT - this.ceilPitch) * (1 - Math.exp(-dt * (cpT < this.ceilPitch ? 14 : 4)));
    if (fp < op && this.floorPitch < op + 2e-3) this.floorPitch = fp;
    if (cp > op && this.ceilPitch > op - 2e-3) this.ceilPitch = cp;
    let pitch = clamp(op, this.floorPitch, Math.max(this.floorPitch, this.ceilPitch));
    this.lookUp = Math.max(0, pitch - op);
    this.lookDown = Math.max(0, op - pitch);

    // 改良型三人称：腕が MIN_ARM より縮むなら、見る角度を少しずつ上げて（最大 RAISE_MAX）腕が伸びる角度を探す。
    // 上げる量は平滑化して（上げるのは少し速く、戻すのはゆっくり）、プレイヤーの pitch は変えない（障害物が無くなれば戻る）
    const tps = this.style === 'tps' && this.tunnel < 0.3 && Z > MIN_ARM + 0.1;
    if (tps) {
      let want = 0;
      if (this.castArm(T, yaw, pitch, Z).free < MIN_ARM) {
        want = RAISE_MAX;
        for (let r = 0.12; r <= RAISE_MAX + 1e-6; r += 0.12) {
          if (pitch + r > o.maxPitch) break;
          if (this.castArm(T, yaw, pitch + r, Z).free >= MIN_ARM + 0.15) {
            want = r;
            break;
          }
        }
      }
      this.raise += (want - this.raise) * (1 - Math.exp(-dt * (want > this.raise ? 5 : 1.5)));
      pitch = Math.min(o.maxPitch, pitch + this.raise);
    } else {
      // トンネルへ入った・方式を変えたとき：上げていた分はゆっくり戻す（1 フレームで仰角を変えない）
      this.raise += (0 - this.raise) * (1 - Math.exp(-dt * 3));
      if (this.raise < 1e-3) this.raise = 0;
      pitch = Math.min(o.maxPitch, pitch + this.raise);
    }

    // 2. 腕（注視点 → カメラ）に沿って球を進める。薄い物は越えて、描画で抜く範囲を覚える
    const [dx, dy, dz] = direction({ yaw, pitch });
    const arm = this.castArm(T, yaw, pitch, Z);
    // 回している先の縁は手前から寄り始める（縁を横切った瞬間に飛び込まない）。左右を少し（カメラの位置で約 0.8 の幅）先読み
    const ahead = Math.min(0.25, 0.8 / Z);
    let hit = Math.min(arm.free, this.castArm(T, yaw + ahead, pitch, Z).free, this.castArm(T, yaw - ahead, pitch, Z).free);
    // 先読み：進む先の注視点からの腕も縮むなら、先に寄り始める
    if (T2) hit = Math.min(hit, this.castArm(T2, yaw, pitch, Z).free);
    this.occluded = hit < Z - 0.05;
    // 改良型三人称：角度を上げても腕が MIN_ARM に届かない（狭い所・厚い砂や岩に囲まれた）なら、MIN_ARM で止め、
    // カメラとカニの間の物を砂も含めて描画で抜く（カニが画面を覆わない。地形の中から見た裏面は断面の色）
    // 抜くのをやめるのは、カメラがふつうに置ける距離までなめらかに戻ってから（やめた瞬間に安全網で手前へ飛ばない）
    const wasCut = this.cutWas;
    if (tps && (hit < MIN_ARM || (wasCut && hit < this.dist - 0.06))) {
      hit = Math.max(hit, MIN_ARM);
      this.cutThrough = true;
    }
    this.cutWas = this.cutThrough;
    // 寄るときは少し速く、離れるときはゆっくり（ちらつき防止）。めり込みは 4 の安全網が防ぐので、寄るのも一瞬ではなくてよい。
    // 寄るのは、いまの距離のカメラの位置がまだ固体から離れている間は CLOSE_SPEED（1 秒あたり）まで
    // （大きく縮むときに 1 フレームで飛ばない。先読みで早めに寄り始めるので、間に合う）。固体に近ければ従来どおり速く寄る
    const closing = hit < this.dist;
    let nd = this.dist + (hit - this.dist) * (1 - Math.exp(-dt * (closing ? 9 : 2.5)));
    if (closing && this.digNear && this.dist - nd > CLOSE_SPEED * dt) {
      const q = direction({ yaw, pitch });
      const safe = w.cameraSolid(T[0] + q[0] * this.dist, T[1] + q[1] * this.dist, T[2] + q[2] * this.dist, region) > CAM_R;
      if (safe) nd = this.dist - CLOSE_SPEED * dt;
    }
    // 越えて抜いていた物を越えられなくなったとき（カニが動いて腕に沿った厚さが THIN を超えた・腕の向きが変わった）、カメラが
    // まだその物の向こうにいれば、4 の安全網で 1 フレームに手前へ飛ばさず、その物を抜いて描いたまま TRAVERSE_SPEED で
    // 手前へ抜ける（中空の倒木を越えて降りると、倒木の向こうのカメラが 1 フレームに 0.88 寄っていた）。見る向きは変えない
    if (!this.traverse && hit < this.dist) {
      // カメラがその物の手前の面より向こう（物の中・向こう側）にいる
      const was = this.prevPassed.find(([a0, a1]) => this.dist > a0 - 0.1 && hit < a1 && !arm.passed.some(([b0]) => Math.abs(b0 - a0) < 0.3));
      if (was) {
        this.traverse = [Math.min(was[0], hit), Math.max(was[1], this.dist)];
        this.traverses++;
      }
    }
    if (this.traverse) {
      const tr = this.traverse;
      if (!closing || this.dist < tr[0] - 0.1 || arm.passed.length > 0) this.traverse = null;
      else nd = Math.max(nd, this.dist - TRAVERSE_SPEED * dt);
    }
    this.prevPassed = arm.passed;
    this.dist = nd;
    // 越えた薄い物の中をカメラが通る間は、4 の安全網で手前へ戻さない（戻すと遠ざかる向きに越えられなくなる）。
    // その物はカメラとカニの間で抜いて描くので、中を通っても視界は遮られない（面はカメラと反対を向いていて描かれない）
    const inPassed = this.cutThrough || this.traverse !== null || arm.passed.some(([a0, a1]) => this.dist > a0 - 0.1 && this.dist < a1 + 0.05);
    // 寄らされて近いほど画角を広げる（最大 +16°）
    const near = this.dist < Z - 0.05 ? 1 - smoothstep(0.7, Math.max(1.2, Math.min(Z, 3)), this.dist) : 0;
    this.closeFov += (16 * near - this.closeFov) * (1 - Math.exp(-dt * 4));

    // 3. 透明な板（ガラス・アクリル）は通り抜けてよいが、板の中には留まらない（板の近い面の外へ押し出す。
    //    押し出した先がガラス際の砂にかかったら、4 が床の上へ持ち上げる）
    let s = this.dist;
    let px = T[0] + dx * s, py = T[1] + dy * s, pz = T[2] + dz * s;
    const pd = w.panelSolid(px, py, pz, region);
    if (pd < PANEL_GAP) {
      const n = w.panelNormal(px, py, pz, region);
      px += n[0] * (PANEL_GAP - pd);
      py += n[1] * (PANEL_GAP - pd);
      pz += n[2] * (PANEL_GAP - pd);
    }
    // 区画の範囲（部屋の壁の内側。濾過槽を追うときは水槽台の中の高さ。水槽を追うときは水槽の縁より少し上まで）
    px = clamp(px, ROOM.minX + 0.5, ROOM.maxX - 0.5);
    pz = clamp(pz, ROOM.minZ + 0.5, ROOM.maxZ - 0.5);
    py = clamp(py, ROOM.minY + CAM_HARD, region === 'sump' ? DECK.y0 - 0.3 : region === 'tank' ? TANK.topY + 4 : ROOM.ceilY - 1);

    // 4. めり込みの安全網：床（上向きの面）なら上へ押し出す。壁なら注視点の側へ戻し、それでも中なら外へ押し出す
    for (let i = 0; i < 4 && !inPassed; i++) {
      const d = w.cameraSolid(px, py, pz, region);
      if (d >= CAM_HARD || !this.isFloor(px, py, pz, d)) break;
      // 斜面では押し上げた分より距離の増え方が小さいので、少し多めに持ち上げる
      py += (CAM_HARD + 0.03 - d) / 0.75;
    }
    if (!inPassed && w.cameraSolid(px, py, pz, region) < CAM_HARD * 0.8) {
      while (s > 0.45) {
        s -= 0.06;
        if (w.cameraSolid(T[0] + dx * s, T[1] + dy * s, T[2] + dz * s, region) >= CAM_HARD) break;
      }
      this.dist = Math.min(this.dist, s);
      px = T[0] + dx * s;
      py = T[1] + dy * s;
      pz = T[2] + dz * s;
      for (let i = 0; i < 4; i++) {
        const d = w.cameraSolid(px, py, pz, region);
        if (d >= CAM_HARD) break;
        const n = w.cameraNormal(px, py, pz, region);
        px += n[0] * (CAM_HARD - d);
        py += n[1] * (CAM_HARD - d);
        pz += n[2] * (CAM_HARD - d);
      }
    }

    // 描画で抜く範囲：カメラから見た、越えた薄い物の区間（前後に少し余白）。カニの手前 0.5 より先は抜かない
    const D = Math.hypot(px - T[0], py - T[1], pz - T[2]);
    const cut = this.cut;
    // 手前へ抜けている途中（traverse）は、抜けている物の区間を抜く
    const cf = this.traverse ? this.traverse[0] : arm.cutFrom, ctt = this.traverse ? this.traverse[1] : arm.cutTo;
    const want = this.cutThrough || (cf >= 0 && cf < D - 0.2) ? 1 : 0;
    if (this.cutThrough) {
      // 腕の最短で止めて抜く：カメラのすぐ前からカニの手前まで全部
      cut.near = 0.02;
      cut.far = Math.max(0.05, D - 0.45);
    } else if (want) {
      cut.near = Math.max(0, D - ctt - 0.3);
      cut.far = Math.max(cut.near, D - Math.max(cf - 0.3, 0.5));
    }
    cut.on += (want - cut.on) * (1 - Math.exp(-dt * (want ? 14 : 5)));
    cut.sand += ((this.cutThrough ? 1 : 0) - cut.sand) * (1 - Math.exp(-dt * (this.cutThrough ? 14 : 5)));
    cut.radius = CUT_RADIUS;
    cut.to = [c.x, c.y + c.radius, c.z];
    return [px, py, pz];
  }

  private freeFloor = -2;
  private terrainGap(c:CrabController, p:V3) {
    const w = this.world;
    let d = w.cameraTerrain(...p);
    // 同じ槽の底を一フレームで突き抜けた場合も、下の部屋へ飛ばさない。
    if (c.region === 'tank' && w.insideTank(p[0],p[2]) && w.insideTank(c.x,c.z))
      d = Math.min(d,p[1]-w.bounds.floorY);
    const tank = w.tanks?.at(c.x,c.y+c.radius,c.z);
    if (tank) {
      const [x,y,z] = tank.toLocal(...p);
      if (tank.world.insideTank(x,z)) d = Math.min(d,y);
    }
    return d;
  }

  private margin(c:CrabController) { return Math.max(.035,c.radius*.36); }

  /** 肩越し・一人称・区画間の補間の後にも確認。穴では天井を越さず、体側の空間へ戻す。 */
  private clearTerrain(c:CrabController) {
    const pos = this.pose.pos, margin = this.margin(c);
    if (this.terrainGap(c,pos) >= margin) return;
    const centre: V3 = [c.x,c.y+c.radius,c.z];
    let safe = centre, blocked = pos;
    // 短い補正から探し、凸でない掘削面でも検査済みの点だけを採用する。
    for (let i=1;i<=24;i++) {
      const p = pos.map((v,k) => lerp(v,centre[k],i/24)) as V3;
      if (this.terrainGap(c,p) >= margin) { safe = p; break; }
      blocked = p;
    }
    if (this.terrainGap(c,safe) < margin) {
      // 沈み込み・極小個体で体中心にも余白がない場合。
      safe = [...centre];
      for (let i=0;i<64;i++) {
        const gap = this.terrainGap(c,safe);
        if (gap>=margin) break;
        safe[1] += Math.max(.02,margin-gap);
      }
      blocked = pos;
    }
    for (let i=0;i<9;i++) {
      const p = safe.map((v,k) => (v+blocked[k])*.5) as V3;
      if (this.terrainGap(c,p) >= margin) safe = p;
      else blocked = p;
    }
    this.pose.pos = safe;
  }

  private freePose(c: CrabController, dt: number, T: V3, Z: number, yaw: number, pitch: number): V3 {
    const w = this.world;
    this.floorPitch = -2;
    this.ceilPitch = 2;
    this.lookUp = this.lookDown = 0;
    this.raise = 0;
    this.cutThrough = this.cutWas = false;
    this.traverse = null;
    this.prevPassed = [];
    this.occluded = false;
    this.closeFov += (0 - this.closeFov) * (1 - Math.exp(-dt * 4));
    this.dist += (Z - this.dist) * (1 - Math.exp(-dt * 6));
    // 家具は切り抜いたまま。床で止まった後の入力は見上げに回し、腕の長さを保つ。
    const gap = (a:number) => {
      const d = direction({yaw,pitch:a});
      return this.terrainGap(c,[T[0]+d[0]*this.dist,T[1]+d[1]*this.dist,T[2]+d[2]*this.dist]);
    };
    let angle = pitch;
    const margin = this.margin(c)+.012;
    if (gap(pitch)<margin) {
      let lo = pitch;
      for (let hi=pitch+.08;hi<1.56;hi+=.08) {
        if (gap(hi)<margin) { lo=hi; continue; }
        for (let i=0;i<9;i++) {
          const mid=(lo+hi)*.5;
          if (gap(mid)<margin) lo=mid;
          else hi=mid;
        }
        angle=hi;
        break;
      }
    }
    // 障害が低くなった時だけゆっくり戻す。通常の回転入力は遅らせない。
    this.freeFloor = Math.max(angle, this.freeFloor+(angle-this.freeFloor)*(1-Math.exp(-dt*12)));
    if (this.freeFloor>angle && gap(this.freeFloor)>=margin) angle=this.freeFloor;
    this.lookUp = angle-pitch;
    if (this.lookUp < .0001) this.freeFloor = -2;
    const d = direction({ yaw, pitch:angle });
    let px = T[0] + d[0] * this.dist, py = T[1] + d[1] * this.dist, pz = T[2] + d[2] * this.dist;
    px = clamp(px, ROOM.minX + 0.5, ROOM.maxX - 0.5);
    pz = clamp(pz, ROOM.minZ + 0.5, ROOM.maxZ - 0.5);
    py = clamp(py, ROOM.floorY - 6, ROOM.ceilY - 0.5);
    const crab: V3 = [c.x, c.y + c.radius, c.z];
    const D = Math.hypot(px - crab[0], py - crab[1], pz - crab[2]);
    const cut = this.cut;
    cut.to = crab;
    cut.near = 0.02;
    cut.far = Math.max(0.05, D - 0.4);
    cut.radius = 0.62;
    // 抜くのは、間に固体がある・カメラが固体の中にあるとき（何も無ければ水草だけを抜くことになるので弱める）
    const blocked = !this.sees([px, py, pz], crab) || w.cameraSolid(px, py, pz, this.region) < CAM_HARD;
    const want = blocked ? 1 : 0.6;
    cut.on += (want - cut.on) * (1 - Math.exp(-dt * 10));
    cut.sand += ((blocked ? 1 : 0) - cut.sand) * (1 - Math.exp(-dt * 10));
    return [px, py, pz];
  }

  /**
   * 点の近くの面が床（上向き。法線の y が 0.55 より大きい）か。距離 d の点から少し上で距離がどれだけ増えるかで見る
   * （平面なら増え方 = 高さ × 法線の y。勾配を 6 回評価するより安い）
   */
  private isFloor(x: number, y: number, z: number, d: number): boolean {
    return this.world.cameraSolid(x, y + 0.15, z, this.region) - d > 0.15 * 0.55;
  }

  /** 点の近くの面が天井（下向き。法線の y が −0.55 より小さい）か */
  private isCeil(x: number, y: number, z: number, d: number): boolean {
    return this.world.cameraSolid(x, y - 0.15, z, this.region) - d > 0.15 * 0.55;
  }

  /**
   * 当たった物が砂（底床・掘った穴の壁）か：距離 v の点で、いちばん近い物が砂なら砂。砂は越えない
   * （描画で抜くと、中身の無い断面が見えるので）。砂の上に載った流木・岩は、近くに砂があっても越えてよい
   */
  private isSand(x: number, y: number, z: number, v: number): boolean {
    return this.region === 'tank' && this.world.insideTank(x, z) && this.world.sandSolid(x, y, z) < v + 0.03;
  }

  /** 薄い物か：腕の上の距離 s から先へ、THIN 以内に再びカメラを置ける所へ抜けるか。抜けた距離を返す（抜けなければ −1） */
  private thinExit(T: V3, d: V3, s: number, Z: number): number {
    const w = this.world, region = this.region;
    for (let e = s + 0.06; e <= s + THIN && e <= Z; e += 0.06) {
      if (w.cameraSolid(T[0] + d[0] * e, T[1] + d[1] * e, T[2] + d[2] * e, region) >= CAM_R) return e;
    }
    return -1;
  }

  /** 注視点から (yaw, pitch) の向きへ距離 Z まで球を進めて、最初に当たる面の種類（薄い物は越える） */
  private firstContact(T: V3, yaw: number, pitch: number, Z: number): 'none' | 'floor' | 'ceil' | 'wall' {
    const w = this.world, region = this.region;
    const d = direction({ yaw, pitch });
    let s = 0.3;
    for (let i = 0; i < 48; i++) {
      const t = Math.min(s, Z);
      const qx = T[0] + d[0] * t, qy = T[1] + d[1] * t, qz = T[2] + d[2] * t;
      const v = w.cameraSolid(qx, qy, qz, region);
      if (v < CAM_R) {
        if (this.isFloor(qx, qy, qz, v)) return 'floor';
        if (!this.isSand(qx, qy, qz, v)) {
          const e = this.thinExit(T, d, t, Z);
          if (e > 0) {
            s = e;
            continue;
          }
        }
        // 天井で大きく縮む（腕の 3/4 より手前で当たる）ときだけ見下ろしに変える。先のほうの天井は 2 の距離で寄る
        if (this.isCeil(qx, qy, qz, v)) return t < Z * 0.75 ? 'ceil' : 'wall';
        return 'wall';
      }
      if (s >= Z) return 'none';
      s += Math.max(0.05, v - CAM_R * 0.5);
    }
    return 'none';
  }

  /** 床（kind = floor：上へ）・天井（ceil：下へ）に当たらない仰角を、op から limit の向きへ探す（粗く進めてから二分探索） */
  private searchPitch(T: V3, yaw: number, op: number, Z: number, limit: number, kind: 'floor' | 'ceil'): number {
    const sgn = kind === 'floor' ? 1 : -1;
    let lo = op, hi = op;
    let found = false;
    for (const step of [0.12, 0.3, 0.6, 1.0, 1.6]) {
      hi = sgn > 0 ? Math.min(op + step, limit) : Math.max(op - step, limit);
      if (this.firstContact(T, yaw, hi, Z) !== kind) {
        found = true;
        break;
      }
      lo = hi;
    }
    if (!found) return hi;
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) / 2;
      if (this.firstContact(T, yaw, mid, Z) === kind) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  /**
   * 注視点から (yaw, pitch) の向きへ、カメラを置ける距離（free）。腕の先のほうの床は 1 の仰角で扱うので素通りし、
   * 薄い物（砂以外で、THIN 以内に抜けられる物）は越える（cutFrom..cutTo = 越えた区間の全体、passed = 越えた物ごとの区間。
   * どちらも注視点からの距離）。
   * 砂・厚い物・腕の途中の床で止まる
   */
  private castArm(T: V3, yaw: number, pitch: number, Z: number): { free: number; cutFrom: number; cutTo: number; passed: [number, number][] } {
    const w = this.world, region = this.region;
    const d = direction({ yaw, pitch });
    let s = 0.3, cutFrom = -1, cutTo = -1;
    const passed: [number, number][] = [];
    for (let i = 0; i < 64 && s < Z; i++) {
      const qx = T[0] + d[0] * s, qy = T[1] + d[1] * s, qz = T[2] + d[2] * s;
      const v = w.cameraSolid(qx, qy, qz, region);
      if (v < CAM_R) {
        if (s > Z - 0.7 && this.isFloor(qx, qy, qz, v)) {
          s += 0.15;
          continue;
        }
        if (!this.isSand(qx, qy, qz, v)) {
          const e = this.thinExit(T, d, s, Z);
          if (e > 0) {
            if (cutFrom < 0) cutFrom = s;
            cutTo = e;
            passed.push([s, e]);
            s = e;
            continue;
          }
        }
        return { free: Math.max(0.6, s - 0.08), cutFrom, cutTo, passed };
      }
      s += Math.max(0.05, v - CAM_R * 0.5);
    }
    return { free: Z, cutFrom, cutTo, passed };
  }

  /**
   * 一人称の姿勢：目（体の前上）から、体の前を少し見下ろす向きと作業している所（両方の鋏の間）の間を見る。目が地形・ガラスの中に
   * 入りそうなら体の中心の側へ戻す（めり込まない）。体の移動・向きの変化には follow の速さで付いていく
   */
  private blendFp(c: CrabController, dt: number, input: Input) {
    const S = this.fpSource!();
    const T = FP_TUNE, w = this.world, region = this.region;
    const center: V3 = [c.x, c.y + c.radius, c.z];
    let eye: V3 = [S.eye[0], S.eye[1], S.eye[2]];
    for (let k = 0; k < 6 && w.cameraSolid(eye[0], eye[1], eye[2], region) < 0.02; k++) eye = [eye[0] + (center[0] - eye[0]) * 0.35, eye[1] + (center[1] - eye[1]) * 0.35, eye[2] + (center[2] - eye[2]) * 0.35];
    // 画面のドラッグ：見る向きを少しずらす
    // （見回せる範囲は LOOK_TUNE：上方・足元まで。触らずに少し経ったら fpReturn の速さで正面へ戻す）
    const LT = LOOK_TUNE;
    if (this.fpW > 0.5) {
      // （集中モードで向きを合わせている間：左右はカニの向きが変わる（main）ので、見回しの左右は 0 へ戻す）
      const ny = this.yawLock !== null ? this.fpLook.yaw * Math.exp(-dt * 8) : this.fpLook.yaw - input.dragDX * 0.004;
      // （左右の範囲が 3.1 以上なら一周できる：-π..π へ回し込む）
      this.fpLook.yaw = LT.fpYaw >= 3.1 ? Math.atan2(Math.sin(ny), Math.cos(ny)) : clamp(ny, -LT.fpYaw, LT.fpYaw);
      // （真上・真下の少し手前まで：見る向きが裏返らない）
      this.fpLook.pitch = clamp(this.fpLook.pitch + input.dragDY * 0.003, Math.max(-LT.fpUp, -FP_TUNE.down - 1.5), Math.min(LT.fpDown, 1.5 - FP_TUNE.down));
      if (LT.fpReturn > 0 && this.userT > LT.autoDelay) {
        const r = Math.exp(-dt * LT.fpReturn);
        this.fpLook.yaw *= r;
        this.fpLook.pitch *= r;
      }
    }
    // 体の前を down だけ見下ろした向き（体の上 up と前 fwd の面の中で）→ ずらし → 作業している所へ寄せる
    const f = S.fwd, up = S.up;
    const dn = T.down + this.fpLook.pitch, cd = Math.cos(dn), sd = Math.sin(dn);
    let dir: V3 = unit([f[0] * cd - up[0] * sd, f[1] * cd - up[1] * sd, f[2] * cd - up[2] * sd]);
    if (this.fpLook.yaw !== 0) {
      // 体の上の軸まわりに回す
      const a = this.fpLook.yaw, ca = Math.cos(a), sa = Math.sin(a);
      const k = up, d = dir, kd = k[0] * d[0] + k[1] * d[1] + k[2] * d[2];
      const cx = k[1] * d[2] - k[2] * d[1], cy = k[2] * d[0] - k[0] * d[2], cz = k[0] * d[1] - k[1] * d[0];
      dir = unit([d[0] * ca + cx * sa + k[0] * kd * (1 - ca), d[1] * ca + cy * sa + k[1] * kd * (1 - ca), d[2] * ca + cz * sa + k[2] * kd * (1 - ca)]);
    }
    const W = this.work;
    // （見回している間は作業している所へ寄せない：大きく見回すほど弱める）
    const look = T.look * clamp(1 - Math.max(Math.abs(this.fpLook.yaw), Math.abs(this.fpLook.pitch)) / 0.6, 0, 1);
    if (W && look > 0) {
      const wd = unit([W[0] - eye[0], W[1] - eye[1], W[2] - eye[2]]);
      // （作業している所が目のすぐ下・後ろ寄りでも、前を見る向きを残す）
      if (wd[0] * f[0] + wd[1] * f[1] + wd[2] * f[2] > -0.2) dir = unit([dir[0] + (wd[0] - dir[0]) * look, dir[1] + (wd[1] - dir[1]) * look, dir[2] + (wd[2] - dir[2]) * look]);
    }
    const kf = this.fpInit ? 1 - Math.exp(-dt * T.follow) : 1;
    this.fpInit = true;
    for (let i = 0; i < 3; i++) {
      this.fpPos[i] += (eye[i] - this.fpPos[i]) * kf;
      this.fpDir[i] += (dir[i] - this.fpDir[i]) * kf;
    }
    const d = unit([this.fpDir[0], this.fpDir[1], this.fpDir[2]]);
    const e = smoothstep(0, 1, this.fpW), P = this.pose;
    const tg: V3 = [this.fpPos[0] + d[0] * 2, this.fpPos[1] + d[1] * 2, this.fpPos[2] + d[2] * 2];
    P.pos = [P.pos[0] + (this.fpPos[0] - P.pos[0]) * e, P.pos[1] + (this.fpPos[1] - P.pos[1]) * e, P.pos[2] + (this.fpPos[2] - P.pos[2]) * e];
    P.target = [P.target[0] + (tg[0] - P.target[0]) * e, P.target[1] + (tg[1] - P.target[1]) * e, P.target[2] + (tg[2] - P.target[2]) * e];
    P.fov += (T.fov - P.fov) * e;
    this.crabFade *= 1 - e;
    this.cut.on *= 1 - e;
    // 移動の基準（スティックの前 = 画面の奥）：見ている向きの水平成分
    const hl = Math.hypot(d[0], d[2]);
    if (hl > 0.05) this.fpYaw = Math.atan2(-d[0], -d[2]);
  }

  /** カメラ基準の移動に使う向き（どちらのカメラでも、いま見ている向き） */
  get yaw(): number {
    if (this.mode === 'adventure' && this.fpW > 0.5) return this.fpYaw;
    if (this.mode === 'adventure') return this.adventure.yaw;
    // ガラス越し：カメラが水槽の外にいる間は、その向きが移動の基準（スティックの上 = 画面の奥 = ガラスから離れる向き）
    if (this.mode === 'observe') return this.region === 'tank' ? this.observe.yaw : this.adventure.yaw;
    return this.diorama.yaw;
  }
}
