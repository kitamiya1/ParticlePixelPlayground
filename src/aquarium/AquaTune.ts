// 水槽探検の調整項目の登録（開発用設定ボード：src/dev/DevParams.ts）。2026-11-29。
//
// 各機能は自分の「調整用の入れ物」（CRAB_TUNE・CLAW_TUNE・RIG_TUNE・FOCUS_TUNE…）に標準値を持ち、毎フレームそこから読む。
// ここでは入れ物を分類・名前・単位・範囲・説明つきでボードへ登録し、比較用の組み込みのプリセット（変更前・キビキビ・高速…）と
// 画質の段階（省電力・標準・高品質）の標準値を決める。
//
// 新しい機能・生き物を足すとき：その機能のモジュールに `export const XXX_TUNE = { ... }` を置いて毎フレーム読み、
// register() の中で `P.bind(XXX_TUNE, 'xxx', { 名前: { label, cat, min, max, unit, desc } })` を 1 行ずつ足す（範囲は物理が壊れない所まで）。

import { isTouchDevice } from '../ui/TouchControls';
import { SCALE } from './AquaScale';
import type { DevParams, ParamSpec } from '../dev/DevParams';
import { TOUCH_TUNE } from '../ui/TouchControls';
import { CAM_TUNE, FP_TUNE, type AquaCamera } from './AquaCamera';
import { DISPLAY_TUNE } from './AquaThreat';
import { FOCUS_TUNE, FTOUCH_TUNE } from './AquaClawFocus';
import { CLAW_TUNE, PROP_TUNE } from './AquaGrab';
import { BUDDY_TUNE } from './AquaBuddy';
import { LIFE_TUNE } from './AquaLife';
import { LOACH_AIR } from './AquaBottomFish';
import { SWIM_STYLE } from './AquaSwim';
import { PREY_TUNE } from './AquaCatch';
import { REDBEE_TUNE } from './AquaRedBee';
import { WORM_TUNE } from './AquaWorm';
import { DIG, FILL } from './AquariumDig';
import { SAND_PHYS } from './AquaSand';
import { FOAM_TUNE } from './AquaFoam';
import { STIR_TUNE } from './AquaStir';
import { CLING_TUNE, CRAB_TUNE, GAIT_TUNE, SLOW_TUNE, STEP_TUNE } from './CrabController';
import { GROWTH_TUNE } from './AquaGrowth';
import { MOLT_DEVELOPMENT, FOOD_MATERIALS } from './AquaMoltDevelopment';
import { FOOD_KIND, FOOD_KINDS } from './AquaEat';
import { FALL_TUNE } from './AquaFall';
import { EQUIP_TUNE } from './AquaEquip';
import { LIGHT_TUNE } from './AquaLighting';
import { AIR_TUNE } from './AquaAir';
import { CLAW_AUDIO, MUSIC_AUDIO, STEP_AUDIO } from './audio/size';
import { GAIT as FEET_GAIT } from './CrabFeet';
import { ARM_TUNE, CYCLE_FIT, LEG_OFFSET, LEG_TUNE, RIG_TUNE } from './CrabRig';
import type { SawaganiSettings } from './SawaganiModel';
import type { Quality } from './AquaUiPrefs';

export const CRAB_MODEL_CATEGORIES = { select: 'カニのモデル', legacy: '従来モデルの形', sawagani: 'サワガニの形' };

export function registerCrabModelTunables(P: DevParams, model: { kind: number; legacyScale: number }, sawagani: SawaganiSettings, apply: () => void) {
  const { select, legacy, sawagani: cat } = CRAB_MODEL_CATEGORIES;
  P.bind(model, 'crabModel', {
    kind: { cat: select, label: 'モデル', kind: 'enum', options: [[0, 'プレイ設定に従う'], [1, 'ローポリ サワガニ（不採用・比較用）']], apply, desc: '音と設定のモデル選択と、開発用のローポリを比較する' },
    legacyScale: { cat: legacy, label: '全体の大きさ', min: 0.8, max: 1.25, step: 0.01, unit: '倍', apply },
  });

  const dim = (label: string, min: number, max: number) => ({ label, min, max, step: 0.001, unit: 'm' });
  const deg = (label: string, min: number, max: number) => ({ label, min, max, step: 1, unit: '°' });
  const color = (label: string) => ({ label, kind: 'color' as const, min: 0, max: 0xffffff });
  const group = <K extends keyof SawaganiSettings>(part: K, name: string, specs: Record<keyof SawaganiSettings[K], Omit<ParamSpec, 'cat'>>) => {
    for (const [key, spec] of Object.entries(specs) as [keyof SawaganiSettings[K], Omit<ParamSpec, 'cat'>][]) {
      const values = sawagani[part] as Record<keyof SawaganiSettings[K], number>;
      P.add(`sawagani.${part}.${String(key)}`, { ...spec, cat, group: name, apply }, () => values[key], (v) => { values[key] = v; });
    }
  };
  const sides = { label: '断面の分割数', kind: 'int' as const, min: 4, max: 10 };
  const bodySides = { label: '断面の角数', options: [[6, '6'], [8, '8'], [10, '10'], [12, '12']] as const, kind: 'enum' as const };
  const base = color('色');
  group('shell', '甲羅', {
    width: dim('幅', 0.47, 0.66), depth: dim('前後の長さ', 0.38, 0.53), height: dim('厚さ', 0.085, 0.17),
    angle: deg('縁の傾き', 5, 30), sides: bodySides, color: base, rim: color('縁の色'),
  });
  group('belly', '腹部', {
    width: dim('幅', 0.34, 0.51), depth: dim('前後の長さ', 0.28, 0.45), height: dim('厚さ', 0.075, 0.145),
    angle: deg('下端の傾き', 4, 29), sides: bodySides, color: base,
  });
  group('mouth', '口器', {
    width: dim('片側の幅', 0.042, 0.09), height: dim('高さ', 0.048, 0.109), thickness: dim('厚さ', 0.018, 0.043),
    angle: deg('開き角の初期値', 0, 25), sides, color: base,
  });
  group('stalk', '眼柄', {
    spread: { label: '左右の間隔（甲羅幅に対する比）', min: 0.5, max: 0.78, step: 0.01 },
    length: dim('長さ', 0.054, 0.125), thickness: dim('太さ', 0.026, 0.055),
    angle: deg('前への傾き', 14, 46), sides, color: base,
  });
  group('eye', '眼球', {
    width: dim('幅', 0.048, 0.105), height: dim('高さ', 0.047, 0.097), depth: dim('奥行き', 0.050, 0.100),
    angle: deg('上への傾き', -15, 30), sides, color: base,
  });
  group('arm', '腕', {
    length: dim('長さ', 0.11, 0.19), width: dim('幅', 0.060, 0.126), thickness: dim('厚さ', 0.05, 0.11),
    angle: deg('外への開き角', -5, 19), sides, color: base,
  });
  group('claw', 'ハサミ', {
    length: dim('掌の長さ', 0.12, 0.195), width: dim('掌の幅', 0.081, 0.149), thickness: dim('掌の厚さ', 0.085, 0.16),
    blade: dim('刃の長さ', 0.075, 0.144), angle: deg('内への折り角', -12, 18), sides, color: base, tip: color('刃の色'),
  });
  group('legs', '歩脚', {
    upper: dim('上の節の長さ', 0.165, 0.27), lower: dim('下の節の長さ', 0.112, 0.18), tip: dim('脚先の長さ', 0.075, 0.13),
    width: dim('脚の幅', 0.049, 0.103), thickness: dim('脚の厚さ', 0.048, 0.098),
    angle: deg('脚先の曲げ角', 20, 53), spread: { label: '前後の開き', min: 0.77, max: 1.23, step: 0.01, unit: '倍' }, sides, color: base,
  });
}

/**
 * 描画・電力・景色の実行時の値（main が毎フレーム読む。画質の段階で標準値が変わる）
 * - fpsCap：描画の上限（0 = 制限なし、60、45、30、24）。物理・操作は 1/60 秒の固定の刻みで進めるので、上限を変えても速さ・結果は変わらない
 *   制限なしでは物理の刻みの間も画面の更新に合わせて位置を補間する。
 * - postLow：輪郭・ディザ・減色を低解像度の画素ごとに 1 回だけ計算する（切 = 変更前の画面の画素ごと。比較用。絵は同じ）
 * - dprCap：画面へ出す解像度の上限（端末の画素倍率の頭打ち）・pixelScale：ドットの大きさ（画面の px）
 * - surfelDensity：水草・葉の円盤の量（0.3〜1。少ないほど 1 枚を大きく）・fx：水中の効果（0〜2）・particles：泡の量
 * - lifeLod：遠くの生き物の更新を間引く距離（m。0 = 間引かない。AquaScale.SIM の近く。遠くはその 2 倍）・autoQuality：重いときに自動で画質を下げる
 * - autoMax・autoTarget：自動の画質の下限（段の数）と目標の FPS・lodBias：遠くを粗く描く許容の倍率（AquaScale）
 * - pebbleDensity：景色の小石の量（1 = 変更前の約 520 個）
 * - perfHud：画面の左下に FPS・フレーム時間を小さく出す
 */
export const RUNTIME = {
  fpsCap: 60,
  dprCap: 2,
  pixelScale: 3,
  surfelDensity: 1,
  fx: 2,
  particles: 1,
  lifeLod: 0,
  autoQuality: true,
  /** 自動の画質で下げてよい段の数（0〜6。使う人が決める下限）・目標の FPS（0 = 描画の上限） */
  autoMax: 6,
  autoTarget: 0,
  /** 遠くを粗く描く許容の倍率（AquaScale.SCALE.bias の基準。自動の画質がさらに掛ける） */
  lodBias: 1,
  pebbleDensity: 0.2,
  perfHud: false,
  postLow: true,
};

/** 画質の段階ごとの標準値（DevParams.rebase。開発用設定ボードで個別に変えた値はそのまま） */
// タッチ端末では物理の刻みと内部ドット数を維持し、画面へ転送する量と描画頻度を抑える。
const mobile = typeof window !== 'undefined' && isTouchDevice();
export const QUALITY_PROFILE: Record<Quality, Record<string, number>> = {
  power: { 'render.fpsCap': mobile ? 24 : 30, 'render.dprCap': 1, 'render.surfelDensity': 0.6, 'render.fx': 0, 'render.particles': 0.4, 'render.lifeLod': 6, 'render.autoQuality': 1, 'render.lodBias': 1.4 },
  standard: { 'render.fpsCap': mobile ? 30 : 0, 'render.dprCap': mobile ? 1.5 : 2, 'render.surfelDensity': 1, 'render.fx': 2, 'render.particles': 1, 'render.lifeLod': mobile ? 6 : 9, 'render.autoQuality': 1, 'render.lodBias': mobile ? 1.2 : 1 },
  high: { 'render.fpsCap': 0, 'render.dprCap': 3, 'render.surfelDensity': 1, 'render.fx': 2, 'render.particles': 1, 'render.lifeLod': 0, 'render.autoQuality': 0, 'render.lodBias': 1 },
};

export interface TuneHooks {
  camera: AquaCamera;
  /** 値が変わったときの反映（画面の大きさ・小石の量・ドットの大きさ） */
  onRender: () => void;
  onPebbles: (d: number) => void;
  /** 表示の設定（鋏の印・接地の診断・案内）の読み書き */
  pref: (k: 'clawMarks' | 'footDiag' | 'guides', v?: boolean) => boolean;
  /** 物の重さの倍率を今ある物へ掛け直す・ゴカイの値を作り直す */
  onMass: () => void;
  onWorm: () => void;
}

export function registerAquaTunables(P: DevParams, h: TuneHooks) {
  const sound = '音響・鋏';
  P.bind(CLAW_AUDIO, 'clawAudio', {
    pitch: { label: '基準音程', cat: sound, min: .85, max: 1.22, step: .01, unit: '倍' },
    size: { label: '体格・左右の鋏の補正', cat: sound, min: 0, max: 1.5, step: .05 },
    spread: { label: '再生ごとの音程の揺れ', cat: sound, min: 0, max: .08, step: .002 },
    level: { label: '鋏の音量', cat: sound, min: 0, max: 1.5, step: .05, unit: '倍' },
  });
  const steps = '音響・足音とBGM';
  P.bind(STEP_AUDIO, 'stepAudio', {
    level: { label: '足音の音量', cat: steps, min: 0, max: 1.5, step: .05, unit: '倍' },
    spread: { label: '足音の音程の揺れ（±）', cat: steps, min: 0, max: .1, step: .01, unit: '倍' },
    frequency: { label: '足音の頻度', cat: steps, min: .5, max: 1.6, step: .05, unit: '倍' },
  });
  P.bind(MUSIC_AUDIO, 'musicAudio', {
    air: { label: '陸上のBGM音量（水中比）', cat: steps, min: 0, max: 1, step: .05, unit: '倍' },
  });
  const light = '照明';
  P.bind(EQUIP_TUNE, 'equip', {
    lightPower: { label: '水槽灯の強さ', cat: light, group: '器具の既定値', min: 0, max: 5, step: .01 },
    lightColor: { label: '水槽灯の色', cat: light, group: '器具の既定値', kind: 'color', min: 0, max: 0xffffff },
    lightRange: { label: '水槽灯の照射範囲', cat: light, group: '器具の既定値', min: 10, max: 52, step: .5, unit: 'wu', desc: '拡散板から光が届く最大距離。直射・光の筋・反射に適用' },
    lampFade: { label: '水槽灯の点灯・消灯にかかる時間', cat: light, group: '全器具共通', min: .02, max: 2, step: .01, unit: '秒' },
  });
  P.bind(LIGHT_TUNE, 'lighting', {
    ambient: { label: '環境光の強さ', cat: light, group: '環境光', min: 0, max: Math.max(.4,LIGHT_TUNE.ambient), step: .005 },
    ambientColor: { label: '環境光の色', cat: light, group: '環境光', kind: 'color' },
    ambientRange: { label: '環境光が届く距離', cat: light, group: '環境光', min: .5, max: 10, step: .1, unit: 'm', desc: '住戸の中央から周辺に向けて弱まる。最大は全域。' },
    tankAngle: { label: '照射角度', cat: light, group: '器具の既定値', min: 20, max: 170, step: 1, unit: '度', desc: '直射光の全角。外縁に向かってなめらかに弱まる' },
    tankDecay: { label: '距離減衰', cat: light, group: '器具の既定値', min: .5, max: 4, step: .1, desc: '大きくすると発光面から離れるほど早く暗くなる' },
    tankDiffuse: { label: '水槽灯の拡散光', cat: light, group: '全器具共通', min: 0, max: 1.5, step: .01, desc: '発光面から直射の外側にも広がる弱い光' },
    tankBounce: { label: '水槽灯の間接光', cat: light, group: '全器具共通', min: 0, max: 2, step: .01, desc: '水面・底床・ガラス面から反射する光' },
    roomPower: { label: '室内灯の明るさ', cat: light, group: '室内灯', min: 0, max: 2, step: .02 },
    roomColor: { label: '室内灯の色', cat: light, group: '室内灯', kind: 'color', min: 0, max: 0xffffff },
    roomRange: { label: '室内灯の照射範囲', cat: light, group: '室内灯', min: 2, max: 6, step: .1, unit: 'm' },
    windowPower: { label: '窓明かりの明るさ', cat: light, group: '窓', min: 0, max: .7, step: .02 },
    windowColor: { label: '窓明かりの色', cat: light, group: '窓', kind: 'color', min: 0, max: 0xffffff },
    windowRange: { label: '窓明かりが届く範囲', cat: light, group: '窓', min: 1, max: 4, step: .1, unit: 'm' },
    nightRoom: { label: '夜の部屋の暗さ', cat: light, group: '夜', min: 0, max: .9, step: .01, desc: '家の時計の夜に、カニから離れた部屋の明るさ補正を弱める割合。0 で昼と同じ' },
    nightNear: { label: '夜も見やすく保つ範囲', cat: light, group: '夜', min: .5, max: 4, step: .1, unit: 'm', desc: 'カニの周りのこの半径の半分までは昼と同じ明るさ補正。外へなめらかに弱める' },
    response: { label: '生き物の明暗反応の強さ', cat: light, group: '生き物', min: 0, max: 1, step: .05 },
    threshold: { label: '明るさの基準', cat: light, group: '生き物', min: .05, max: .85, step: .01, desc: '水槽照明・窓・物陰を反映した個体位置の照度で判断' },
    showSources: { label: '光源と照射範囲を表示', cat: light, group: '可視化', desc: '発光位置・向き・距離減衰の外周を表示。灰色は消灯中' },
  });
  // ---------------- カニの移動 ----------------
  const MV = 'カニの移動';
  P.bind(CRAB_TUNE, 'crab', {
    walk: { label: '歩く速さ', cat: MV, min: 0.8, max: 4.5, unit: 'm/秒', desc: 'スティックを倒しきったときの地上の速さ' },
    run: { label: '走る速さ', cat: MV, min: 1.5, max: 7, unit: 'm/秒' },
    burst: { label: '走行2回の加速倍率', cat: MV, min: 1, max: 2, step: .05, unit: '倍' },
    accel: { label: '加速', cat: MV, min: 3, max: 40, unit: '1/秒', desc: '目標の速さへ寄る速さ（大きいほどすぐ速くなる）' },
    stop: { label: '減速（地面の摩擦）', cat: MV, min: 3, max: 40, unit: '1/秒', desc: '入力を離したときに止まる速さ' },
    turn: { label: '向きを変える速さ', cat: MV, min: 2, max: 20, unit: '1/秒', desc: '横歩きで体の向きを移動の向きへ合わせる速さ' },
    climb: { label: '壁登りの速さ', cat: MV, min: 0.3, max: 1.2, desc: '壁・天井を歩く速さ（歩く・走る速さに対する割合）。坂道は地上と同じ速さ' },
  });
  P.bind(CLING_TUNE, 'cling', {
    on: { label: '登攀角度制限', cat: MV },
    angle: { label: '最大登攀角度', cat: MV, min: 90, max: 180, step: 1, unit: '°' },
    duration: { label: 'しがみつける時間', cat: MV, min: 0.1, max: 10, unit: '秒' },
    speed: { label: 'しがみつき中の移動速度倍率', cat: MV, min: 0.1, max: 1 },
    recovery: { label: '安全な面での回復速度', cat: MV, min: 0.05, max: 2, unit: '秒/秒' },
    legs: { label: '限界が近いときの脚の滑り幅', cat: MV, min: 0, max: 2 },
    claws: { label: '空いたハサミで足場を探す強さ', cat: MV, min: 0, max: 2 },
  });
  P.bind(SLOW_TUNE, 'slow', {
    on: { label: '低速の歩き方（前歩き・後退・位置合わせ）', cat: MV, desc: '切 = 従来の横歩きだけ' },
    enter: { label: '低速：入る倒し量', cat: MV, min: 0.1, max: 0.9, desc: 'スティックの倒し量（0..1）がこれより小さいと低速の歩き方' },
    exit: { label: '低速：出る倒し量', cat: MV, min: 0.1, max: 1, desc: '入る倒し量より大きくする（境目で行き来しない）' },
    speed: { label: '低速：速さ', cat: MV, min: 0.1, max: 1, desc: '歩く速さに対する割合（入る倒し量のとき）' },
    front: { label: '低速：前歩きの範囲', cat: MV, min: 0, max: 1.5, unit: 'rad', desc: '体の前 ± この角度へ進むと、向きを進む向きへ合わせて前歩き' },
    back: { label: '低速：後退の範囲', cat: MV, min: 0, max: 1.5, unit: 'rad', desc: '体の後ろ ± この角度へ進むと、向きを保ったまま後退。間は向きを変えずに横へ位置合わせ' },
    turn: { label: '低速：旋回の感度', cat: MV, min: 0.5, max: 15, unit: '1/秒', desc: '前歩きで向きを合わせる速さ' },
    turnMax: { label: '低速：旋回の速さの上限', cat: MV, min: 0.3, max: 8, unit: 'rad/秒', desc: '切り替えた瞬間の急旋回・鋏の狙いのずれを抑える' },
    blend: { label: '低速：横歩きへ戻るときのならし', cat: MV, min: 0, max: 2, unit: '秒', desc: '低速を出てからこの間は、横歩きの旋回にも上限を掛ける' },
  });
  P.bind(STEP_TUNE, 'stepup', {
    on: { label: '小さな段・積み木を乗り越える', cat: MV, desc: '歩いて当たった低い物の上へ持ち上げて乗る（切 = 従来の押し戻しだけ）' },
    height: { label: '乗り越える段の高さ', cat: MV, min: 0.1, max: 1, unit: '× 体の半径', desc: '足元から上面までの高さの上限 = この値 × 体の半径（標準のモデルは半径 0.24 m。0.75 で約 0.18 m）。m ではない' },
    ahead: { label: '段の上面を見る距離', cat: MV, min: 0.01, max: 0.15, step: 0.005, unit: 'm', desc: '当たった所からこれだけ先も低くて平らなら段（違えば坂・壁）' },
    flat: { label: '段の上面の平らさ', cat: MV, min: 0.002, max: 0.08, step: 0.002, unit: 'm', desc: '当たった所と先の上面の高さの差の上限' },
    noBounce: { label: '段・積み木の角で跳ねない', cat: MV, desc: '歩いていて角に当たった押し戻しで上向きの速さを持たない' },
  });
  // ---------------- 初期能力・成長・脱皮（AquaGrowth。2026-12-02） ----------------
  // （地上ジャンプ・砂の固化の能力の入 / 切、脱皮・ソフトシェルのテスト、身体の段階は「成長」の欄）
  const AB = '初期能力', GW = '成長・脱皮';
  const lifeGrowth = '生活履歴による成長';
  P.bind(MOLT_DEVELOPMENT, 'moltDevelopment', {
    sizeRate: { label: '全身の成長係数', cat: lifeGrowth, min: 0, max: 0.03, step: 0.001 },
    developmentRate: { label: '部位・能力の発達係数', cat: lifeGrowth, min: 0, max: 0.1, step: 0.001 },
    adultLimit: { label: '成体の体格上限', cat: lifeGrowth, min: 1, max: 2.5, step: 0.01 },
    compactLimit: { label: '狭所生活での体格上限', cat: lifeGrowth, min: 1, max: 1.5, step: 0.01 },
    compactWork: { label: '狭所生活の基準時間', cat: lifeGrowth, min: 1, max: 120 },
    traitLimit: { label: '部位・能力の伸びしろ', cat: lifeGrowth, min: 0, max: 1.5, step: 0.01 },
    additionalNutrition: { label: '追加の脱皮に必要な栄養', cat: lifeGrowth, min: 1, max: 160 },
    activityForBurst: { label: '大きな発達に必要な活動量', cat: lifeGrowth, min: 0.1, max: 1, step: 0.01 },
    burst: { label: '大きな発達の上限倍率', cat: lifeGrowth, min: 1, max: 1.5, step: 0.01 },
    dietPenalty: { label: '偏食による効率低下の上限', cat: lifeGrowth, min: 0, max: 0.5, step: 0.01 },
    dietLength: { label: '偏食の基準となる連続摂取量', cat: lifeGrowth, min: 1, max: 160 },
    effect: { label: '食材の固有効果', cat: lifeGrowth, min: 0, max: 1, step: 0.01 },
    waterMinerals: { label: '水から得られる殻の材料', cat: lifeGrowth, min: 0, max: 0.02, step: 0.001 },
  });
  const materialNames = ['筋の材料', 'エネルギー', '殻の材料', '順応の補助'];
  for (const kind of FOOD_KINDS) {
    const profile = FOOD_MATERIALS[kind];
    materialNames.forEach((label, i) => P.add(`foodMaterials.${kind}.${i}`, {
      label, cat: '食材の栄養特性', group: FOOD_KIND[kind].name, min: 0, max: 1, step: 0.01,
      desc: '4項目の重みを合計1に換算します。',
    }, () => profile[i], n => { profile[i] = n; }));
  }
  P.bind(GROWTH_TUNE, 'growth', {
    landJumpBase: { label: '基本の地上ジャンプ', cat: AB, min: 1, max: 4, unit: 'm/秒' },
    landJumpBoost: { label: '地上ジャンプ能力の追加初速', cat: AB, min: 0, max: 7, unit: 'm/秒' },
    waterJump: { label: '水中ジャンプの強さ', cat: AB, min: 0.3, max: 1.2, desc: '従来（1）に対する割合。跳ぶ高さ・届く距離が短くなる' },
    swimTime: { label: '泳げる時間', cat: AB, min: 0.5, max: 4, unit: '秒', desc: '長押しで泳ぎ続けられる時間。接地・張り付き・水中での落下中に回復し、使い切ると満タンで再開' },
    swimSpeed: { label: '泳ぐ速さ', cat: AB, min: 0.4, max: 1.3, desc: '従来に対する割合' },
    sandCap0: { label: '砂の所持上限（初期）', cat: AB, min: 0.5, max: 10, step: 0.1, desc: '体積（1 杯 = 0.05。2.5 で 50 杯）。上限に届くと掘れない' },
    sandRate: { label: '砂の所持上限の成長倍率', cat: GW, group: '成長倍率（脱皮 1 回あたり）', min: 1, max: 2.5, step: 0.01, unit: '倍' },
    sizeStep: { label: '体の大きさの増加率', cat: GW, min: 0, max: 0.4, step: 0.01, desc: '旧セーブと段階テストに使う倍率。生活履歴から計算する成長は「生活履歴による成長」で調整' },
    speedRate: { label: '移動の速さの成長倍率', cat: GW, group: '成長倍率（脱皮 1 回あたり）', min: 0.9, max: 1.3, step: 0.01, unit: '倍' },
    gripRate: { label: '握る力・運ぶ力の成長倍率', cat: GW, group: '成長倍率（脱皮 1 回あたり）', min: 1, max: 1.6, step: 0.01, unit: '倍' },
    digRate: { label: '掘る・盛る届く距離の成長倍率', cat: GW, group: '成長倍率（脱皮 1 回あたり）', min: 1, max: 1.4, step: 0.01, unit: '倍' },
    stepRate: { label: '段を越える高さの成長倍率（体の大きさの分に追加）', cat: GW, group: '成長倍率（脱皮 1 回あたり）', min: 0.8, max: 1.4, step: 0.01, unit: '倍', desc: '段を越える高さは体の半径に比例して大きくなる。これはその上に掛ける追加分' },
    moltTime: { label: '脱皮の時間', cat: GW, min: 1.5, max: 12, unit: '秒' },
    softTime: { label: 'ソフトシェルの硬化時間', cat: GW, min: 10, max: 900, step: 5, unit: '秒', desc: '濾過槽の中・管の中では止まる' },
    squeeze: { label: 'ソフトシェルの柔らかさ', cat: GW, min: 0, max: 0.4, step: 0.01, desc: '狭い所で体を縮められる割合（壁・天井への押し戻しの半径に掛ける。床へは縮めない）' },
    softColor: { label: 'ソフトシェルの色', cat: GW, kind: 'color', min: 0, max: 0xffffff },
    softTint: { label: 'ソフトシェルの色の強さ', cat: GW, min: 0, max: 1 },
    shedMax: { label: '残す抜け殻の数', cat: GW, kind: 'int', min: 1, max: 8 },
    shedColor: { label: '抜け殻の色', cat: GW, group: '抜け殻・脱皮の動き', kind: 'color', min: 0, max: 0xffffff },
    shedStyle: { label: '抜け殻の材質', cat: GW, group: '抜け殻・脱皮の動き', kind: 'enum', options: [[1, '薄い外骨格'], [0, '従来のディザ'], [2, '薄色・不透明']], desc: '残っている殻にもすぐ反映。殻の形や把持は共通' },
    shedTint: { label: '抜け殻の色の強さ', cat: GW, group: '抜け殻・脱皮の動き', min: 0, max: 1, desc: '古い殻の色をどれだけ残すか（0 = 脱皮前の色のまま）' },
    moltOpen: { label: '甲羅の開き方', cat: GW, group: '抜け殻・脱皮の動き', min: 0, max: 1.2, step: 0.01, unit: 'rad', desc: '甲羅の後ろが前を軸に持ち上がる角度（抜け殻にも残る）' },
    moltPull: { label: '体・脚を抜く速さ', cat: GW, group: '抜け殻・脱皮の動き', min: 0.4, max: 2.5, step: 0.05, unit: '倍', desc: '古い殻から後ろへ抜け出す速さ（体の長さの分を、脱皮の時間の半分で抜ける = 1）' },
  });
  // ---------------- 滝・水流（AquaFall。2026-12-03） ----------------
  const FW = '滝・水流';
  P.bind(FALL_TUNE, 'fall', {
    flow: { label: '水量', cat: FW, min: 0, max: 2, desc: '帯の濃さ・しぶき・泡・侵食の速さに掛ける（0 で止まる）' },
    width: { label: '滝の幅', cat: FW, min: 0.5, max: 3, unit: '倍' },
    speed: { label: '流れる速さ', cat: FW, min: 0.3, max: 3, unit: '倍' },
    foam: { label: '白く泡立つ量', cat: FW, min: 0, max: 2 },
    spray: { label: '着水点の水しぶき', cat: FW, min: 0, max: 3 },
    bubbles: { label: '巻き込んだ泡', cat: FW, min: 0, max: 3 },
    ripple: { label: '波紋・水面の乱れ', cat: FW, min: 0, max: 2 },
    erode: { label: '砂の侵食', cat: FW, group: '着水点の砂', kind: 'enum', options: [[1, 'する'], [0, 'しない']] },
    erodeR: { label: '1 回に削る半径', cat: FW, group: '着水点の砂', min: 0.15, max: 0.55, step: 0.01, unit: 'm' },
    erodeDepth: { label: '削れる深さ（元の底床から）', cat: FW, group: '着水点の砂', min: 0, max: 1.5, step: 0.05, unit: 'm' },
    erodeEvery: { label: '侵食の間隔', cat: FW, group: '着水点の砂', min: 0.5, max: 20, step: 0.5, unit: '秒', desc: '水量が多いほど早い。削った量だけ下流の周りへ砂を置く（砂は消えない）' },
    pushOut: { label: '押しのける距離', cat: FW, group: '着水点の砂', min: 1.2, max: 4, step: 0.1, unit: '倍', desc: '削る半径に対する倍率' },
  });
  // ---------------- 設備・エサの袋（AquaEquip。2026-12-03） ----------------
  const EQ = '設備・エサの袋';
  P.bind(EQUIP_TUNE, 'equip', {
    swAngle: { label: 'スイッチの板の傾き', cat: EQ, group: 'スイッチ', min: 0.12, max: 0.5, step: 0.01, unit: 'rad' },
    swResist: { label: 'スイッチの固さ（倒すのに要るトルク）', cat: EQ, group: 'スイッチ', min: 0.3, max: 8, step: 0.1, desc: '大きいほど強く押す・引く必要がある' },
    swSnap: { label: '板の動く速さ', cat: EQ, group: 'スイッチ', min: 4, max: 40, step: 1 },
    pumpRamp: { label: 'ポンプの流れが変わりきるまで', cat: EQ, group: 'ポンプ', min: 0.2, max: 8, step: 0.1, unit: '秒' },
    crawl: { label: '止まった管の中を進む速さ', cat: EQ, group: 'ポンプ', min: 0.1, max: 1, step: 0.01, desc: '流れの速さに対する割合（閉じ込められない）' },
    bagMass: { label: '袋の重さ', cat: EQ, group: 'エサの袋', min: 0.05, max: 1, step: 0.01, unit: 'kg' },
    bagG: { label: '袋に掛かる重力', cat: EQ, group: 'エサの袋', min: 4, max: 60, step: 1 },
    bagFric: { label: '袋と床の摩擦', cat: EQ, group: 'エサの袋', min: 0, max: 1.5, step: 0.01 },
    bagTear: { label: '封が破れる張力', cat: EQ, group: 'エサの袋', min: 0.5, max: 20, step: 0.1, desc: '鋏の力の上限は 8 × 成長の握る力 × 腕の力' },
    bagTearT: { label: '破れるまで張り続ける時間', cat: EQ, group: 'エサの袋', min: 0, max: 2, step: 0.05, unit: '秒' },
    bagX: { label: '袋を置く所（x）', cat: EQ, group: 'エサの袋', min: -17, max: 17, step: 0.1, unit: 'm', desc: '「袋を戻す」で使う' },
    bagZ: { label: '袋を置く所（z）', cat: EQ, group: 'エサの袋', min: -9, max: 9, step: 0.1, unit: 'm' },
    pellets: { label: '袋の中の粒の数', cat: EQ, group: '粒の餌', kind: 'int', min: 0, max: 200, step: 1, desc: '「袋を戻す」で入れ直す' },
    pelletSize: { label: '粒の大きさ', cat: EQ, group: '粒の餌', min: 0.4, max: 2, step: 0.05, unit: '倍' },
    pelletNutri: { label: '粒 1 個の栄養', cat: EQ, group: '粒の餌', min: 0, max: 20, step: 0.5 },
    pelletMax: { label: '床に出ている粒の上限', cat: EQ, group: '粒の餌', kind: 'int', min: 4, max: 32, step: 1, desc: 'スマホの負荷のため（描画の予備は 32 個）' },
    spill: { label: 'こぼれる速さ', cat: EQ, group: '粒の餌', min: 0, max: 4, step: 0.05, unit: '倍' },
    burst: { label: '破れた瞬間にこぼれる数', cat: EQ, group: '粒の餌', kind: 'int', min: 0, max: 20, step: 1 },
  });
  // ---------------- エアレーション（AquaAir・AquaAirView。2026-12-04） ----------------
  // 設備・物理（水流・エアストーン）と、描画・負荷（泡・水面）は別のグループ。描画の値を下げても水流・物理は変わらない
  const AR = 'エアレーション';
  P.bind(AIR_TUNE, 'air', {
    flowMin: { label: '最小の風量（ダイヤル 0）', cat: AR, group: '設備・物理', min: 0.1, max: 2, step: 0.05, unit: 'L/分', desc: '電源の切（0）とは別。製品の資料に最小の値が無いので仮の値' },
    flowMax: { label: '最大の風量（ダイヤル 1）', cat: AR, group: '設備・物理', min: 0.5, max: 5, step: 0.1, unit: 'L/分', desc: '水心 SSPP-3S の最大吐出量 2.5 L/分（水深 25 cm で 1.5 L/分）' },
    depthLoss: { label: '水深による風量の減り', cat: AR, group: '設備・物理', min: 0, max: 3, step: 0.05, unit: '/m', desc: '風量 × (1 − 減り × 水深)。25 cm で 2.5 → 1.5 L/分 = 1.6' },
    dialResist: { label: 'ダイヤルの固さ（回すのに要るトルク）', cat: AR, group: '設備・物理', min: 0, max: 3, step: 0.02 },
    dialSpeed: { label: 'ダイヤルの回る速さ', cat: AR, group: '設備・物理', min: 0.2, max: 12, step: 0.1 },
    current: { label: '上昇流・水面の流れの強さ', cat: AR, group: '設備・物理', min: 0, max: 3, step: 0.05, unit: '倍', desc: 'カニ・小魚・エビ・軽い物・砂煙りが読む共通の水流（AquaCurrent）' },
    currentR: { label: '水流の届く範囲', cat: AR, group: '設備・物理', min: 0.3, max: 3, step: 0.05, unit: '倍' },
    stir: { label: '底を洗う強さ（砂煙り）', cat: AR, group: '設備・物理', min: 0, max: 3, step: 0.05, unit: '倍', desc: '強い風量のときだけ底砂を少し巻き上げる（AquaStir・AquaSiltFx）' },
    fade: { label: '電源を切った後に水流が弱まる時間', cat: AR, group: '設備・物理', min: 0.1, max: 8, step: 0.1, unit: '秒' },
    stoneMass: { label: 'エアストーンの重さ', cat: AR, group: '設備・物理', min: 0.2, max: 4, step: 0.05, desc: 'カニ = 1' },
    stoneSink: { label: 'エアストーンの沈む強さ', cat: AR, group: '設備・物理', min: 0.5, max: 12, step: 0.1, desc: '浮力を引いた重さ。小さいほど水の中で軽い（泡で浮かないよう 2 以上を勧める）' },
    tubeLen: { label: 'チューブの長さ（最後の吸盤から）', cat: AR, group: '設備・物理', min: 1, max: 10, step: 0.1, unit: 'm', desc: 'エアストーンはこの長さより遠くへは動かせない' },
    hum: { label: '作動音の大きさ', cat: AR, group: '設備・物理', min: 0, max: 1, step: 0.05 },
    bubbleOn: { label: '泡を描く', cat: AR, group: '描画・負荷', kind: 'enum', options: [[1, '描く'], [0, '描かない']], desc: '見た目だけ（水流・物理は変わらない）' },
    bubbleRate: { label: '泡の数', cat: AR, group: '描画・負荷', min: 0, max: 3, step: 0.05, unit: '倍' },
    bubbleMax: { label: '同時に出ている泡の上限', cat: AR, group: '描画・負荷', kind: 'int', min: 0, max: 400, step: 10, desc: '置き場は 400 個で固定（増え続けない）' },
    bubbleSize: { label: '泡の大きさ', cat: AR, group: '描画・負荷', min: 0.3, max: 3, step: 0.05, unit: '倍' },
    bubbleRise: { label: '泡の上る速さ', cat: AR, group: '描画・負荷', min: 0.3, max: 3, step: 0.05, unit: '倍' },
    bubbleWobble: { label: '泡の揺れ', cat: AR, group: '描画・負荷', min: 0, max: 3, step: 0.05, unit: '倍' },
    bubbleAlpha: { label: '泡の濃さ', cat: AR, group: '描画・負荷', min: 0, max: 1, step: 0.05, desc: '描く泡の割合（不透明の点を間引く：半透明の重ね描きをしない）' },
    ripple: { label: '水面の泡立ち・波紋', cat: AR, group: '描画・負荷', min: 0, max: 3, step: 0.05, unit: '倍' },
    quality: { label: '泡の品質', cat: AR, group: '描画・負荷', min: 0.1, max: 1, step: 0.05, desc: '泡の数と上限に掛ける。遠い・画面外は自動で減らす' },
  });
  // ---------------- カニの脚・歩行 ----------------
  // （接地 IK の可視化・接地診断は「表示」の欄の「接地の診断」。足運びの切り替えは表示の設定の「歩き方」）
  const LG = 'カニの脚・歩行';
  P.bind(GAIT_TUNE, 'gait', {
    strideWalk: { label: '従来の足運び：歩幅（歩き）', cat: LG, min: 0.03, max: 0.14, step: 0.005, unit: 'm', desc: '足先の片側への振れ。歩行の周期もこれに合わせる（足が地面で滑らない）' },
    strideRun: { label: '従来の足運び：歩幅（走り）', cat: LG, min: 0.04, max: 0.16, step: 0.005, unit: 'm' },
    liftWalk: { label: '従来の足運び：足の持ち上げ（歩き）', cat: LG, min: 0.01, max: 0.1, step: 0.005, unit: 'm' },
    liftRun: { label: '従来の足運び：足の持ち上げ（走り）', cat: LG, min: 0.01, max: 0.12, step: 0.005, unit: 'm' },
    fwdScale: { label: '前後歩きの歩幅', cat: LG, min: 0.3, max: 1, desc: '前・後ろへ歩くときの振れ（横歩きに対する割合。前後の脚が交差しない）' },
    blendLo: { label: '歩幅を走りへ変え始める速さ', cat: LG, min: 1, max: 4, unit: 'm/秒' },
    blendHi: { label: '歩幅を走りへ変え終える速さ', cat: LG, min: 1.5, max: 6, unit: 'm/秒' },
    runHys: { label: '歩き ↔ 走りの切り替えのすき間', cat: LG, min: 0, max: 0.4, desc: '境目の速さに対する割合（壁沿いを斜めに走ったときに状態が行き来しない）' },
  });
  P.bind(CYCLE_FIT, 'cycleFit', {
    on: { label: '従来の足運び：地形へ合わせる', cat: LG, group: '従来の足運びの地形への追従', desc: '脚ごとに足先の下の地形を測って高さを合わせる（切 = 足先を体の面に置くだけの以前の動き）。移動・操作は変えない' },
    up: { label: '足先を上げる上限', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 0.2, step: 0.005, unit: 'm', desc: '体の面より高い足場へ足先を上げる上限（体の大きさに比例）' },
    down: { label: '足先を下げる上限', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 0.3, step: 0.005, unit: 'm', desc: '体の面より低い足場へ足先を伸ばす上限（届かない所へは伸ばさない）' },
    inMin: { label: '足場を探して体へ寄せる最小', cat: LG, group: '従来の足運びの地形への追従', min: 0.2, max: 1, desc: '休みの位置に足場が無いとき、足先を付け根の方へ寄せて探す（付け根から休みの位置までに対する割合。1 = 寄せない）' },
    droop: { label: '足場の無い脚を垂らす量', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 0.12, step: 0.005, unit: 'm', desc: '細い岩・崖の縁で足場が無い脚は持ち上げず、宙で少し垂らす' },
    body: { label: '胴体を足先の面へ寄せる割合', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 1, desc: '胴体の高さ・傾き（0 = 地面の向きだけの以前の姿勢）' },
    tiltMax: { label: '胴体の傾きの補正の上限', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 30, step: 1, unit: '度' },
    lower: { label: '胴体を下げる上限', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 0.1, step: 0.005, unit: 'm', desc: '細い足場で体が浮いて見えないよう、足先が低い分だけ下げる' },
    raise: { label: '胴体を上げる上限', cat: LG, group: '従来の足運びの地形への追従', min: 0, max: 0.1, step: 0.005, unit: 'm' },
  });
  P.bind(FEET_GAIT, 'feet', {
    strideMin: { label: '接地の足運び：歩幅（最小）', cat: LG, min: 0.06, max: 0.3, step: 0.005, unit: 'm', desc: '1 回の接地の間に胴体が進む距離（周期の半分）。足先が体から離れる量もこれで決まる' },
    strideK: { label: '接地の足運び：歩幅の速さへの比例', cat: LG, min: 0, max: 0.08, step: 0.002, unit: 'm/(m/秒)' },
    strideMax: { label: '接地の足運び：歩幅（最大）', cat: LG, min: 0.1, max: 0.4, step: 0.005, unit: 'm' },
    swingMin: { label: '接地の足運び：踏み替えの最短時間', cat: LG, min: 0.04, max: 0.2, step: 0.005, unit: '秒' },
    swingMax: { label: '接地の足運び：踏み替えの最長時間', cat: LG, min: 0.08, max: 0.4, step: 0.005, unit: '秒' },
    swingFrac: { label: '接地の足運び：踏み替えの割合', cat: LG, min: 0.4, max: 1, desc: '踏み替えの時間の、半周期に対する割合（小さいほど接地している時間が長い）' },
    lift: { label: '接地の足運び：足の持ち上げ', cat: LG, min: 0.01, max: 0.08, step: 0.002, unit: 'm' },
    liftRun: { label: '接地の足運び：速さで足す持ち上げ', cat: LG, min: 0, max: 0.02, step: 0.001, unit: 'm/(m/秒)' },
    liftMax: { label: '接地の足運び：持ち上げの上限', cat: LG, min: 0.02, max: 0.1, step: 0.002, unit: 'm' },
  });
  P.bind(LEG_TUNE, 'leg', {
    yawRange: { label: '関節：付け根の前後の振り', cat: LG, min: 0.1, max: 1.2, unit: 'rad', desc: '休みの向き ± この角度（となりの脚と交差・反転しない）' },
    hipMin: { label: '関節：長節の下げの限界', cat: LG, min: -1.2, max: 0.2, unit: 'rad' },
    hipMax: { label: '関節：長節の上げの限界', cat: LG, min: 0.3, max: 1.5, unit: 'rad', desc: '膝を上げすぎない（大きいとクモのように見える）' },
    kneeMin: { label: '関節：膝の曲がりの最小', cat: LG, min: 0, max: 1, unit: 'rad', desc: '伸ばしきらない（0 = まっすぐまで伸ばせる）' },
    kneeMax: { label: '関節：膝の曲がりの最大', cat: LG, min: 1.2, max: 2.9, unit: 'rad', desc: 'たたみすぎない（足先を体へ寄せすぎない）' },
    outMin: { label: '足先を体から離す最小', cat: LG, min: 0, max: 0.6, desc: '付け根から外への距離の下限（脚の届く長さに対する割合。体の下へ入れない）' },
  });
  const legName = ['前脚（第 1）', '第 2 脚', '第 3 脚', '後脚（第 4）'];
  P.bind(LEG_OFFSET, 'legOff', Object.fromEntries(legName.flatMap((n, i) => [
    [`out${i}`, { label: `${n}の目標：外へ`, cat: LG, group: '脚ごとの IK 目標', min: -0.1, max: 0.1, step: 0.002, unit: 'm', desc: '休みの位置（従来の足運び）と理想の位置（接地の足運び）を外へずらす（左右対称）' }],
    [`fwd${i}`, { label: `${n}の目標：前へ`, cat: LG, group: '脚ごとの IK 目標', min: -0.1, max: 0.1, step: 0.002, unit: 'm' }],
  ])) as { [K in keyof typeof LEG_OFFSET]?: ParamSpec });
  P.bind(ARM_TUNE, 'arm', {
    yawMin: { label: '腕：付け根の内への限界', cat: LG, group: '腕の可動範囲', min: -1.5, max: 0, unit: 'rad' },
    yawMax: { label: '腕：付け根の外への限界', cat: LG, group: '腕の可動範囲', min: 0.3, max: 1.8, unit: 'rad' },
    pitchMin: { label: '腕：上げの限界', cat: LG, group: '腕の可動範囲', min: -2, max: 0, unit: 'rad' },
    pitchMax: { label: '腕：下げの限界', cat: LG, group: '腕の可動範囲', min: 0.3, max: 2, unit: 'rad' },
    foldMin: { label: '腕：掌の折りの最小', cat: LG, group: '腕の可動範囲', min: 0, max: 1, unit: 'rad', desc: '掌を腕とまっすぐに近くまで開く限界' },
    foldMax: { label: '腕：掌の折りの最大', cat: LG, group: '腕の可動範囲', min: 1, max: 2.6, unit: 'rad', desc: '掌を内へ折りたたむ限界（大きいと腕に食い込む）' },
  });
  // ---------------- ハサミの反応 ----------------
  const CR = 'ハサミの反応';
  P.bind(CLAW_TUNE, 'claw', {
    closeT: { label: '閉じる時間', cat: CR, min: 0.03, max: 0.3, unit: '秒', desc: '押してから閉じきるまで（通常のモードはこの間に鋏を物へ伸ばす）' },
    openT: { label: '開く時間', cat: CR, min: 0.03, max: 0.3, unit: '秒', desc: '離してから開ききるまで（集中モードはこの 2/3）' },
    reachWait: { label: '届くまで待つ時間', cat: CR, min: 0, max: 0.4, unit: '秒', desc: '閉じきった後、鋏の先が物へ届くまで空振りにせず待つ' },
  });
  P.bind(RIG_TUNE, 'rig', {
    liftHeight: { label: '持ち上げる高さ（標準体格）', cat: CR, min: 0.02, max: 0.35, unit: 'm' },
    liftSpeed: { label: '持ち上げ速度', cat: CR, min: 0.05, max: 1, unit: 'm/秒' },
    lowerSpeed: { label: '運搬姿勢へ戻る速度', cat: CR, min: 0.05, max: 1, unit: 'm/秒' },
    ikSpeed: { label: '鋏の先の速さの上限（IK の追従）', cat: CR, min: 0.8, max: 8, unit: 'm/秒', desc: '腕が目標へ追いつく速さの上限（瞬間移動しない）' },
    aimSmooth: { label: '腕の向きの追従', cat: CR, min: 4, max: 60, unit: '1/秒', desc: '通常のモードでマウス・右スティックの向きを追う速さ' },
    openMax: { label: '開ききった指の角度', cat: CR, min: 0.4, max: 1.2, unit: 'rad', desc: '遠くからでも開いているのが形で分かる大きさ' },
  });
  P.bind(DISPLAY_TUNE, 'displayThreat', {
    range: { label: '威嚇が届く距離（基準個体）', cat: CR, min: 1, max: 4, step: .05, unit: 'm' },
    fish: { label: '威嚇への反応：小魚', cat: CR, min: 0, max: 2, step: .05, unit: '倍' },
    shrimp: { label: '威嚇への反応：エビ', cat: CR, min: 0, max: 2, step: .05, unit: '倍' },
    crayfish: { label: '威嚇への反応：ザリガニ', cat: CR, min: 0, max: 2, step: .05, unit: '倍' },
  });
  P.bind(FOCUS_TUNE, 'focus', {
    displayLift: { label: '集中：リアルの空いた鋏の高さ上限', cat: CR, min: .6, max: 1.3, step: .01, unit: '倍', desc: '面に沿う操作で、同側の腕の到達長に掛ける倍率' },
    speed: { label: '集中：腕の速さ', cat: CR, min: 0.1, max: 1.5, unit: 'm/秒', desc: 'スティックを倒しきったときの鋏の速さ' },
    accel: { label: '集中：腕の加速', cat: CR, min: 3, max: 60, unit: '1/秒', desc: '60 = すぐ（加速しない）' },
    decel: { label: '集中：腕の減速', cat: CR, min: 3, max: 60, unit: '1/秒', desc: '離したとき・向きを変えたときに止まる速さ（60 以上 = すぐ止まる。以前の標準値 70 と同じ挙動）' },
    curve: { label: '集中：倒し量の曲線', cat: CR, min: 1, max: 3, desc: '1 = 比例。大きいほど小さく倒したときにゆっくり（細かい作業向き）' },
    mouseK: { label: '集中：マウスの感度', cat: CR, min: 0.0003, max: 0.004, step: 0.0001, unit: 'm/px' },
    rollSpeed: { label: '集中：手首のひねりの速さ', cat: CR, min: 0.5, max: 6, unit: 'rad/秒' },
    liftK: { label: '集中：高さの速さ', cat: CR, min: 0.2, max: 2, desc: '腕の速さに対する割合' },
    holdK: { label: '集中：挟んでいる間の腕の速さ', cat: CR, min: 0.3, max: 1, desc: '腕の速さに対する割合（持った物を振り回して暴れさせない）' },
    holdAccel: { label: '集中：挟んでいる間の加速の上限', cat: CR, min: 3, max: 60, unit: '1/秒', desc: '60 = 上限なし' },
  });
  // ---------------- スティック ----------------
  const ST = 'スティック';
  P.bind(TOUCH_TUNE, 'touch', { dead: { label: '移動のスティックの中央の効かない範囲', cat: ST, min: 0, max: 0.4, desc: '半径に対する割合' } });
  P.bind(FTOUCH_TUNE, 'ftouch', {
    dead: { label: '集中：スティックの中央の効かない範囲', cat: ST, min: 0, max: 0.4, desc: '半径に対する割合' },
    radius: { label: '集中：倒しきる半径（感度）', cat: ST, min: 0.18, max: 0.5, desc: 'スティックの幅に対する割合。小さいほど少しの指の動きで倒しきる' },
    tapMs: { label: '集中：スティックをたたく時間', cat: ST, kind: 'int', min: 80, max: 400, unit: 'ms', desc: 'これより短く押して離す = たたく（挟む）。これより長い・動かす = ドラッグ（鋏を動かす）' },
    tapPx: { label: '集中：ドラッグとみなす距離', cat: ST, min: 4, max: 30, unit: 'px', desc: 'これより動かすとドラッグ（たたいている間は鋏を動かさない）' },
  });
  // ---------------- つかむ力 ----------------
  const GR = 'つかむ力';
  P.bind(CLAW_TUNE, 'claw', {
    grip: { label: '把持力（摩擦）', cat: GR, min: 0.3, max: 1.5, desc: '挟んだ所が物の表面・生き物の体の上を滑らない摩擦の倍率（小さいほど挟んだ所がずれる。離しはしない）' },
    pinch: { label: '挟む力', cat: GR, min: 0.2, max: 3, desc: '指で締める力の倍率。生き物の体の上で滑らない摩擦に掛かる（弱いと尾びれの先・吻端から抜けることがある）' },
    arm: { label: '腕の力', cat: GR, min: 0.4, max: 2, desc: 'ばねの力の上限の倍率（物を引く・引きずる・生き物を引き寄せる力）' },
    lift: { label: '持ち上げる力', cat: GR, min: 0.1, max: 1.5, desc: '腕の力に対する上向きの力の上限の割合（小さいほど、挟めても持ち上がらない物が増える）' },
    brace: { label: '踏ん張り（引かれにくさ）', cat: GR, min: 0.5, max: 8, unit: '倍', desc: '接地中のカニの重さの倍率。大きな生き物・重い物と腕の伸びの上限で引き合うとき、小さいほどカニが引きずられる' },
    reachSlack: { label: '腕が伸びきってからの余裕', cat: GR, min: 0, max: 0.1, step: 0.005, unit: 'm', desc: 'つかんだ所が腕の長さ＋これより遠くなると、つかんだ所を支点にカニの体が引かれる（固定物・重い物・大きな生き物）' },
    holdMax: { label: '生き物を挟んだ鋏の伸びの上限', cat: GR, min: 0.02, max: 0.2, step: 0.005, unit: 'm', desc: '暴れる生き物がこれより離れようとしたら、重さの比で生き物とカニを寄せる（抜けない）' },
    tear: { label: '対象の耐久力（千切れにくさ）', cat: GR, min: 0.3, max: 3, unit: '倍', desc: '袋の封・両方の鋏で水草を引き裂く力の倍率。千切れた部分は挟んだまま' },
    slipT: { label: '滑りの警告が強まるまでの時間', cat: GR, min: 0.05, max: 1.5, unit: '秒', desc: '伸びすぎ・届かない状態の鋏の震え・きしみの音（2026-12-14 から離しはしない）' },
    slipStretch: { label: '滑りの警告が出る伸び', cat: GR, min: 0.08, max: 0.6, unit: 'm' },
  });
  // 獲物の抵抗（暴れる・泳いで逃げる力と体力）。抵抗が強くても鋏は離さず、カニが引きずられる・獲物が弱るまで口へ運べない
  const PR = { cat: GR, group: '獲物の抵抗' };
  P.bind(PREY_TUNE, 'prey', {
    resist: { label: '獲物の抵抗（暴れる力）', ...PR, min: 0, max: 3, unit: '倍', desc: '挟まれた小魚・エビが暴れる力と、尾を挟まれた魚が泳いで逃げる力の倍率' },
    tire: { label: '暴れて弱る速さ', ...PR, min: 0, max: 0.4, step: 0.005, unit: '/秒' },
    recover: { label: '放した後に体力が戻る速さ', ...PR, min: 0, max: 0.2, step: 0.005, unit: '/秒' },
    weak: { label: '口へ運べる弱り方', ...PR, min: 0, max: 1, step: 0.01, desc: '重い獲物は体力がこれ未満になるまで口元へ運べない（1 = いつでも運べる）' },
    bring: { label: '弱らせずに運べる重さ', ...PR, min: 0, max: 3, step: 0.05, unit: 'カニの重さの倍' },
    squash: { label: '魚の体への指の食い込み', ...PR, min: 1, max: 3, step: 0.05, unit: '倍', desc: '挟める太さ = 開ききった指の間 × これ（大きな魚は尾びれ・尾柄など細い所だけ挟める）' },
  });
  P.bind(RIG_TUNE, 'rig', { softSink: { label: '柔らかい物への指の食い込み', cat: GR, min: 0, max: 0.6, desc: '触れた開きに対する割合（ゴカイ・エビ・水草）' } });
  // ---------------- 集中モードの体 ----------------
  const FB = '集中モードの体';
  P.bind(FOCUS_TUNE, 'focus', {
    follow: { label: '体が寄る速さ', cat: FB, min: 0, max: 0.6, desc: '歩く速さに対する割合（腕を伸ばしきって押し続けたとき）' },
    followStart: { label: '寄り始める押し込み', cat: FB, min: 0.1, max: 0.95, desc: '腕の可動範囲の端で止められた割合' },
    followDelay: { label: '寄り始めるまでの時間', cat: FB, min: 0, max: 0.6, unit: '秒', desc: '細かい作業で体が動きすぎないように' },
    followSmooth: { label: '寄る速さのならし', cat: FB, min: 1, max: 20, unit: '1/秒' },
    stepTop: { label: '乗り越える積み木の高さ', cat: FB, min: 0, max: 0.2, step: 0.005, unit: 'm', desc: '上面が足元からこれより低い積み木は、寄るのを止めずに乗り越える（変更前 0.06）' },
    pushMass: { label: '体で押して進む積み木の重さ', cat: FB, min: 0, max: 1, desc: 'これより軽い積み木は止まらずに体で押す（0 = 押さない。体の押し出しは 1 未満の物だけ）' },
    blockHold: { label: '塞がったときの止まる時間', cat: FB, min: 0, max: 1.5, unit: '秒', desc: '積み木で塞がった後、この間は寄らない（境目で寄る・止まるを繰り返して震えない）' },
    terrainProbe: { label: '寄る先の地形を先に調べる（変更前）', cat: FB, desc: '入 = 変更前の方式（坂・段差の前で止まる原因）。切 = 通常のモードと同じ接地・段差・壁登りに任せる' },
    turnGain: { label: '旋回の感度', cat: FB, min: 0, max: 5, desc: '左右の腕のねじり（右を手前・左を奥 = 時計回り）に対する回る速さ' },
    turnMax: { label: '旋回の速さの上限', cat: FB, min: 0.2, max: 4, unit: 'rad/秒' },
    turnStart: { label: '旋回を始める強さ', cat: FB, min: 0, max: 1 },
    turnSingle: { label: '片方の腕だけの旋回', cat: FB, min: 0, max: 1, desc: '片方だけ押しているときの割合' },
    turnSmooth: { label: '旋回のならし', cat: FB, min: 1, max: 30, unit: '1/秒' },
    camLock: { label: 'カメラをカニの正面に合わせる', cat: FB, desc: '左右のドラッグ = カニが向きを変え、カメラが付いてくる（上下は自由）。切 = 従来の自由なカメラ' },
    camTurnMax: { label: 'カメラで向きを変える速さの上限', cat: FB, min: 0.5, max: 10, unit: 'rad/秒' },
    camTurnHold: { label: '挟んでいる間の向きを変える速さ', cat: FB, min: 0.1, max: 1, desc: '上限に対する割合（持った物を振り回さない）' },
  });
  // ---------------- 捕まえる ----------------
  const CA = '捕まえる';
  P.bind(CLAW_TUNE, 'claw', {
    grabReach: { label: '挟める距離（通常）', cat: CA, min: 0.1, max: 0.4, unit: 'm', desc: '構えた鋏の先から物の表面まで（腕の届く長さは越えない）' },
    focusReach: { label: '挟める距離（集中）', cat: CA, min: 0.03, max: 0.14, unit: 'm', desc: '鋏の口から' },
    creatureBonus: { label: '巣穴の触角の距離の上乗せ', cat: CA, min: 0, max: 0.15, unit: 'm' },
    preyReach: { label: '獲物の距離の上乗せ', cat: CA, min: 0, max: 0.12, unit: 'm', desc: 'エビ・小魚・ゴカイを少し遠くから（集中モードは半分）' },
    preyPriority: { label: '獲物の優先', cat: CA, min: 0, max: 0.12, unit: 'm', desc: '選ぶ点数から引く分（近い物ほど点数が小さい）' },
    pebblePenalty: { label: '小石の優先度を下げる', cat: CA, min: 0, max: 0.2, unit: 'm', desc: '小石・石（大きな石は除く）の点数に足す分。鋏の先で直接狙った・開口部にある小石ほど減る（明確に狙えば挟める）' },
    aimSide: { label: '方向の優先度', cat: CA, min: 0, max: 3, desc: '鋏の向きの線（付け根 → 鋏の先、水平）から横へ外れた距離 1 m あたりに足す点数。大きいほど向けた先の物を選ぶ' },
    aimWidth: { label: '直接狙っている幅', cat: CA, min: 0, max: 0.12, unit: 'm', desc: '向きの線からのずれがこれ以内なら狙っているとみなす（小石の減点が消える）' },
    mouthR: { label: '開口部の範囲', cat: CA, min: 0, max: 0.12, unit: 'm', desc: 'いまの鋏の先（指の間）からこの距離以内の物を開口部にあるとみなす' },
    mouthBonus: { label: '開口部の優先', cat: CA, min: 0, max: 0.15, unit: 'm', desc: '開口部にある物の点数から引く分' },
    holdLive: { label: '長押しの誤把持を防ぐ', cat: CA, min: 0, max: 1, step: 1, desc: '1 = 生き物を追い、手元の道具も挟む。小石と水草は押し直す。0 = 従来' },
    touchPebbleAim: { label: '閉じたまま寄った時の小石の狙い', cat: CA, min: 0, max: 1, desc: '（長押しの誤把持を防ぐ = 0 の時）閉じたまま歩いて届いた小石は、狙いの度合いがこれ以上の時だけ挟む（0 = どの小石も・1 = 開口部・線上の小石だけ）' },
    assistR: { label: '狙いの補助の範囲', cat: CA, min: 0.3, max: 1.5, unit: 'm', desc: '閉じたまま近くの物へ腕を向ける' },
    pebbleNear: { label: '狙いの補助で小石を後回し', cat: CA, min: 0, max: 0.4, unit: 'm', desc: '補助で腕を向ける物を選ぶとき、小石の距離に足す分（小石しか無ければ小石へ向く）' },
    snap: { label: '吸着の強さ', cat: CA, min: 0, max: 1.5, desc: '狙いの補助で腕・体を近くの物へ向ける強さ（1 = 従来・0 = 向けない）' },
  });
  // ---------------- 穴掘り・盛り土 ----------------
  const DG = '穴掘り・盛り土';
  P.bind(CRAB_TUNE, 'crab', { digInterval: { label: 'かき出しの間（掘る速さ）', cat: DG, min: 0.07, max: 0.5, unit: '秒' } });
  P.bind(DIG, 'dig', {
    rMin: { label: '掘る：最初の半径', cat: DG, min: 0.15, max: 0.45, unit: 'm' },
    grow: { label: '掘る：1 回ごとの広がり', cat: DG, min: 0.02, max: 0.15, unit: 'm' },
    reach: { label: '掘れる距離', cat: DG, min: 0.6, max: 1.6, unit: 'm' },
  });
  P.bind(FILL, 'fill', {
    rMin: { label: '盛る：最初の半径', cat: DG, min: 0.12, max: 0.4, unit: 'm' },
    rMax: { label: '盛る：最大の半径', cat: DG, min: 0.3, max: 0.58, unit: 'm', desc: '保存の検証の上限（0.58）まで' },
    grow: { label: '盛る：1 回ごとの広がり', cat: DG, min: 0.02, max: 0.15, unit: 'm' },
    reach: { label: '盛れる距離', cat: DG, min: 0.8, max: 2.2, unit: 'm' },
  });
  // 砂：これから掘る・盛るときだけに効く値（今ある穴・砂山の形は変えない。形を決める値（床の深さ・なじませ）は保存した地形と食い違うので出さない）
  P.bind(DIG, 'dig', { tunnelDepth: { label: '掘る：斜め下へ掘る深さの目標', cat: DG, min: 0.4, max: 2, unit: 'm', desc: '地表から足元までこれより深くなったら水平に掘る' } });
  P.bind(FILL, 'fill', {
    sink: { label: '盛る：砂山の埋まり具合', cat: DG, min: 0.2, max: 0.8, desc: '置いた面から 半径 × この値 だけ内側に中心（大きいほど低くなだらか）' },
    rStack: { label: '盛る：上へ積むときの半径', cat: DG, min: 0.2, max: 0.5, unit: 'm' },
    clearance: { label: '盛る：体から空ける距離', cat: DG, min: 0.05, max: 0.4, unit: 'm', desc: '小さいと砂山に囲まれて動けなくなることがある' },
  });
  // 通常の砂の物理（AquaSand。固めた砂（砂の固化の能力）には効かない）。これから盛る・掘るときだけに効く（今ある砂山はそのまま）
  P.bind(SAND_PHYS, 'sand', {
    repose: { label: '通常の砂：安息角（止まる傾き）', cat: DG, group: '通常の砂の物理', min: 15, max: 60, step: 1, unit: '°', desc: 'これより急な面では砂が止まらずに下へ転がる。大きいほど急な砂山・高く積める' },
    step: { label: '通常の砂：転がる 1 歩', cat: DG, group: '通常の砂の物理', min: 0.08, max: 0.4, step: 0.01, unit: 'm', desc: '斜面を下る細かさ（小さいほど細かく止まる所を探す・重い）' },
    maxSteps: { label: '通常の砂：転がる歩数の上限', cat: DG, group: '通常の砂の物理', kind: 'int', min: 2, max: 40, unit: '歩', desc: '転がる距離の上限 = 1 歩 × 歩数。斜面の途中で止まるときは増やす' },
    scale2: { label: '通常の砂：塔を見分ける距離', cat: DG, group: '通常の砂の物理', min: 0.4, max: 1.4, step: 0.05, unit: 'm', desc: 'この距離の先で面が安息角より急に下がっていれば、上へ積まずに転がす（大きいほど塔・壁ができにくい）' },
    collapse: { label: '通常の砂：支えを失うと落ちる', cat: DG, group: '通常の砂の物理', kind: 'enum', options: [[1, 'する'], [0, 'しない']], desc: '掘って下の砂・物が無くなった砂山を、落ちる先へ移す（掘った量と一緒に測る：砂は増えない・消えない）' },
    collapseMax: { label: '通常の砂：崩落の速さ（1 回に動かす砂山の数）', cat: DG, group: '通常の砂の物理', kind: 'int', min: 1, max: 40, unit: '個', desc: '流れる処理 1 回（1 歩の間）に落ちる・流れる砂山の数の上限。多いほど一気に崩れる（重い）' },
    flow: { label: '通常の砂：時間をかけて落ちる・流れる', cat: DG, group: '通常の砂の物理', kind: 'enum', options: [[1, 'する'], [0, 'しない（PR #48：一度に止まる所へ）']] },
    gWater: { label: '通常の砂：水中の落ちる加速度', cat: DG, group: '通常の砂の物理', min: 0.5, max: 10, step: 0.1, unit: 'm/秒²' },
    gAir: { label: '通常の砂：空気中の重力', cat: DG, group: '通常の砂の物理', min: 4, max: 20, step: 0.2, unit: 'm/秒²' },
    dragW: { label: '通常の砂：水の抵抗', cat: DG, group: '通常の砂の物理', min: 0.3, max: 6, step: 0.1, unit: '1/秒', desc: '水中で落ちる速さの上限 = 加速度 ÷ 抵抗' },
    slide: { label: '通常の砂：斜面を流れる速さ', cat: DG, group: '通常の砂の物理', min: 0.3, max: 5, step: 0.1, unit: 'm/秒', desc: '1 歩ごとの間 = 1 歩 ÷ 速さ（測る処理が終わるまで次は待つ）' },
    chain: { label: '通常の砂：崩落の連鎖の範囲', cat: DG, group: '通常の砂の物理', min: 0, max: 1, step: 0.05, unit: 'm', desc: '動いた砂山の元の所からこの距離までの砂山も調べ直す' },
    baseCrumble: { label: '底砂の崩れやすさ', cat: DG, group: '通常の砂の物理', min: 0, max: 1, step: 0.05, desc: '0 = 元の底床は崩れない・1 = 通常の砂と同じ安息角。上が開いた穴の縁だけ（トンネル・巣穴の天井は崩さない）' },
    current: { label: '通常の砂：水流に対する動きやすさ', cat: DG, group: '通常の砂の物理', min: 0, max: 3, step: 0.1, unit: '倍', desc: '水流の速さに掛ける。0.35 m/秒を越えた分で砂山が流れる向きへ運ばれる' },
    flowMs: { label: '通常の砂：1 回の流れる処理の時間の上限', cat: DG, group: '通常の砂の物理', min: 0.5, max: 8, step: 0.5, unit: 'ms', desc: '超えた分は次の回へ（スマホの負荷調整。小さいほど崩れるのがゆっくり）' },
    dropMin: { label: '通常の砂：粒になって落ちる高さ', cat: DG, group: '通常の砂の物理', min: 0.1, max: 1.5, step: 0.02, unit: 'm', desc: '照準の真下の面までこれより遠いと、放した砂は粒になって落ちてから積もる' },
  });
  // ---------------- 砂煙り・濁り（AquaStir / AquaSiltFx。2026-12-04） ----------------
  const SL = '砂煙り・濁り';
  P.bind(STIR_TUNE, 'stir', {
    method: { label: '表現方式（単独・左）', cat: SL, kind: 'enum', options: [[0, 'ディザ（旧既定）'], [1, '柔らかい半透明（既定）'], [2, '微細な砂粒'], [3, '床沿いの砂煙り'], [4, '局所ボリューム'], [5, '複合']] },
    opacity: { label: '透明度の倍率', cat: SL, min: 0, max: 2, step: 0.05 },
    cloudSize: { label: '煙の大きさ', cat: SL, min: 0.3, max: 3, step: 0.05, unit: '倍' },
    on: { label: '砂煙り・濁り', cat: SL, kind: 'enum', options: [[1, '出す'], [0, '出さない']] },
    amount: { label: '発生量', cat: SL, min: 0, max: 3, step: 0.05, unit: '倍' },
    threshold: { label: '発生する強さのしきい値', cat: SL, min: 0, max: 0.8, step: 0.01, desc: 'これより弱い攪拌（軽い接触）は出さない' },
    grainSize: { label: '砂粒の大きさ', cat: SL, min: 0.3, max: 3, step: 0.05, unit: '倍' },
    speed: { label: '粒の初速', cat: SL, min: 0.2, max: 3, step: 0.05, unit: '倍' },
    settle: { label: '沈降の速さ', cat: SL, min: 0.1, max: 3, step: 0.05, unit: '倍' },
    spread: { label: '濁りの拡散の速さ', cat: SL, min: 0, max: 3, step: 0.05, unit: '倍' },
    density: { label: '濁りの濃さ', cat: SL, min: 0, max: 1, step: 0.01 },
    life: { label: '消えるまでの時間', cat: SL, min: 0.2, max: 4, step: 0.05, unit: '倍' },
    tint: { label: '濁りの色（底の色 → 水の色）', cat: SL, min: 0, max: 1, step: 0.05, desc: '底質の色（砂・土・泥）を水の色へ寄せる割合' },
    follow: { label: '水流への追従', cat: SL, min: 0, max: 1.5, step: 0.05 },
    maxGrains: { label: '砂粒の最大数', cat: SL, kind: 'int', min: 16, max: 900, unit: '個' },
    maxClouds: { label: '濁りの最大数', cat: SL, kind: 'int', min: 8, max: 260, unit: '個' },
    quality: { label: '品質（量の割合）', cat: SL, min: 0.2, max: 1, step: 0.05, desc: '小さいほど軽い（スマホ向け）' },
    farDist: { label: '量を減らす距離', cat: SL, min: 3, max: 30, step: 0.5, unit: 'm', desc: 'カメラからこれより遠い所は量を減らし、2 倍より遠い所は出さない' },
  });
  P.bind(CRAB_TUNE, 'crab', {
    gAir: { label: 'カニ：空気中の重力', cat: '物の物理', min: 8, max: 40, unit: 'm/秒²', desc: 'ジャンプ・落ちるときの加速度' },
    gWater: { label: 'カニ：水中の沈む強さ', cat: '物の物理', min: 1, max: 12, unit: 'm/秒²', desc: '小さいほど水中でふわっと浮く（浮力が大きい）' },
  });
  // ---------------- 物の物理 ----------------
  const PH = '物の物理';
  P.bind(PROP_TUNE, 'phys', {
    gAir: { label: '物：空気中の重力', cat: PH, min: 8, max: 40, unit: 'm/秒²' },
    sink: { label: '物：水中で沈む強さ（浮力の逆）', cat: PH, min: 0.2, max: 2.5, unit: '倍', desc: '種類ごとの値に掛ける。小さいほど浮力が大きく、ゆっくり沈む' },
    drag: { label: '物：水の抵抗', cat: PH, min: 0.2, max: 3, unit: '倍' },
    mu: { label: '物：摩擦', cat: PH, min: 0.1, max: 2, unit: '倍', desc: '小さいほど滑る（積み木が崩れやすい）' },
    bounce: { label: '物：反発', cat: PH, min: 0, max: 5, unit: '倍', desc: '速くぶつかったときのはね返り（種類ごとの値は 0〜0.15）' },
    mass: { label: '物：重さ', cat: PH, min: 0.3, max: 3, unit: '倍', desc: '今ある物にも掛け直す。重いほど持ち上げにくく、押しにくい', apply: h.onMass },
    restSpeed: { label: '静止：止まったとみなす速さ', cat: PH, min: 0.005, max: 0.15, step: 0.005, unit: 'm/秒', desc: '小さいほど眠りにくい（揺れが残る）' },
    restSpin: { label: '静止：止まったとみなす回る速さ', cat: PH, min: 0.02, max: 0.6, unit: 'rad/秒' },
    restT: { label: '静止：眠るまでの時間', cat: PH, min: 0.1, max: 2, unit: '秒' },
    boxIter: { label: '積み上げ：押し戻しの回数', cat: PH, kind: 'int', min: 1, max: 6, unit: '回', desc: '箱（積み木）の当たりを解く回数。多いほど積み重ねが安定するが重い' },
  });
  P.bind(FOAM_TUNE, 'foam', {
    density: { label: '密度', cat: PH, group: '発泡スチロール', min: 0.1, max: 3, step: 0.02, unit: '質量/m³' },
    displacement: { label: '浮力（排水量あたり）', cat: PH, group: '発泡スチロール', min: 0.25, max: 5, step: 0.05, unit: '質量/m³' },
    strength: { label: '破断強度', cat: PH, group: '発泡スチロール', min: 1, max: 14, step: 0.2, unit: '力' },
    minSize: { label: '剛体として残る最小寸法', cat: PH, group: '発泡スチロール', min: 0.12, max: 0.75, step: 0.01, unit: 'm', desc: 'この寸法の立方体より体積が小さい破片は粒になる' },
    maxPieces: { label: '破片数の上限（板ごと）', cat: PH, group: '発泡スチロール', min: 2, max: 12, kind: 'int', unit: '個' },
  });
  // ---------------- 生き物の挙動 ----------------
  const LF = '生き物の挙動';
  P.bind(LIFE_TUNE, 'life', {
    fishSpeed: { label: '小魚：泳ぐ速さ（群れ）', cat: LF, min: 0.2, max: 3, unit: '倍' },
    fleeFish: { label: '小魚：逃げ始める距離', cat: LF, min: 0.3, max: 4, unit: 'm' },
    sneakFish: { label: '小魚：忍び寄られたときの距離', cat: LF, min: 0.2, max: 3, unit: 'm' },
    noticeFish: { label: '小魚：気づくまでの間', cat: LF, min: 0, max: 2, unit: '秒' },
    fishFear: { label: '小魚：逃げる強さ', cat: LF, min: 1, max: 30, desc: '跳び出した後の退避速度の係数' },
    shrimpWalk: { label: 'エビ：歩く速さ', cat: LF, min: 0.05, max: 1.2, unit: 'm/秒' },
    shrimpDart: { label: 'エビ：逃げる速さ', cat: LF, min: 0.5, max: 8, unit: 'm/秒' },
    fleeShrimp: { label: 'エビ：逃げ始める距離', cat: LF, min: 0.2, max: 3, unit: 'm' },
    sneakShrimp: { label: 'エビ：忍び寄られたときの距離', cat: LF, min: 0.1, max: 2, unit: 'm' },
    noticeShrimp: { label: 'エビ：気づくまでの間', cat: LF, min: 0, max: 2, unit: '秒' },
    shrimpRest: { label: 'エビ：休む時間（行動頻度）', cat: LF, min: 0.1, max: 4, unit: '倍', desc: '小さいほど頻繁に歩き出す' },
    sneakSpeed: { label: '忍び寄りとみなすカニの速さ', cat: LF, min: 0, max: 2, unit: 'm/秒', desc: 'これより遅く近づくと、逃げ始める距離が短くなる' },
  });
  // レッドビー（主水槽のエビ。2026-12-13 正式採用）：遊泳・逃避・水流への反応は実機で未評価のため、ここで調整する
  const RB = { cat: LF, group: 'レッドビー' };
  P.bind(REDBEE_TUNE, 'redbee', {
    walkMin: { label: 'レッドビー：歩く速さ（遅い個体）', ...RB, min: 0.1, max: 2, step: 0.05, unit: '体長/秒', desc: '個体ごとの歩く速さの下限（個体の歩調で下限〜上限の間）' },
    walkMax: { label: 'レッドビー：歩く速さ（速い個体）', ...RB, min: 0.2, max: 3, step: 0.05, unit: '体長/秒' },
    swim: { label: 'レッドビー：泳ぐ速さ', ...RB, min: 0.5, max: 6, step: 0.1, unit: '体長/秒', desc: '腹肢でこいで進む速さ（未評価）' },
    swimLift: { label: 'レッドビー：泳ぐ高さ', ...RB, min: 0, max: 3, step: 0.05, unit: '体長', desc: '底から浮く高さ（未評価）' },
    flip: { label: 'レッドビー：尾を打つ初速', ...RB, min: 2, max: 30, step: 0.5, unit: '体長/秒', desc: '逃避の一打ちの速さ（未評価）' },
    flipDecay: { label: 'レッドビー：逃避の減速', ...RB, min: 1, max: 20, step: 0.5, unit: '/秒', desc: '大きいほど跳ぶ距離が短い（未評価）' },
    flipGap: { label: 'レッドビー：次の一打ちまで', ...RB, min: 0.05, max: 1.5, step: 0.05, unit: '秒' },
    flowFeel: { label: 'レッドビー：流れを感じ始める速さ', ...RB, min: 0, max: 2, step: 0.05, unit: '体長/秒', desc: 'これより速い流れで上流を向く（未評価）' },
    flowGrip: { label: 'レッドビー：踏ん張りきる速さ', ...RB, min: 0.2, max: 6, step: 0.1, unit: '体長/秒', desc: 'ここで伏せて流されにくさが最大になる（未評価）' },
    flowLose: { label: 'レッドビー：踏ん張っても流される速さ', ...RB, min: 0.5, max: 12, step: 0.1, unit: '体長/秒', desc: 'これを超えると流され方が増える（未評価）' },
    smell: { label: 'レッドビー：匂いが届く距離', ...RB, min: 0, max: 20, step: 0.5, unit: '体長' },
    space: { label: 'レッドビー：仲間と保つ間', ...RB, min: 0.3, max: 2, step: 0.05, unit: '体長' },
  });
  // ドジョウの腸呼吸・タカハヤの採餌（2026-12-14）
  P.bind(LOACH_AIR, 'loachAir', {
    airTime: { label: 'ドジョウ：空気を吸いに上がる間隔', cat: LF, min: 5, max: 600, step: 5, unit: '秒', desc: '個体ごとに 0.6〜1.4 倍に揺らぐ' },
    lowAir: { label: 'ドジョウ：エアレーション停止中の間隔', cat: LF, min: 0.1, max: 1, step: 0.05, unit: '倍', desc: '酸素の少ない水では頻繁に上がる' },
    gulp: { label: 'ドジョウ：水面にいる時間', cat: LF, min: 0.1, max: 2, step: 0.05, unit: '秒' },
    rise: { label: 'ドジョウ：浮上・潜る速さ', cat: LF, min: 0.2, max: 3, step: 0.05, unit: 'm/秒' },
  });
  P.bind(SWIM_STYLE.takahaya, 'takahayaFood', {
    hunts: { label: 'タカハヤ：餌に気づく距離', cat: LF, min: 0, max: 20, step: 0.5, unit: '体長', desc: '沈んだ餌粒・カゲロウの幼虫・プラナリアを探して食べる（0 = つつく動きだけ）' },
    gape: { label: 'タカハヤ：口に入る獲物の大きさ', cat: LF, min: 0.02, max: 0.3, step: 0.01, unit: '体長', desc: '獲物の半径の上限（全長に対する割合）' },
  });
  P.bind(BUDDY_TUNE, 'buddy', {
    peekR: { label: 'スナモグリ：顔を出す距離', cat: LF, min: 1, max: 10, unit: 'm' },
    actR: { label: 'スナモグリ：案内を出す距離', cat: LF, min: 0.5, max: 3, unit: 'm' },
    walk: { label: 'スナモグリ：歩く速さ', cat: LF, min: 0.1, max: 2, unit: 'm/秒' },
  });
  // ---------------- 柔らかい生き物（ゴカイ） ----------------
  const SF = '柔らかい生き物';
  const wa = { apply: h.onWorm };
  P.bind(WORM_TUNE, 'worm', {
    stretch: { label: '伸びやすさ', cat: SF, min: 0.3, max: 3, unit: '倍', desc: '節のばねのやわらかさ（手応えの設定の値に掛ける）', ...wa },
    maxStrain: { label: '伸びの上限', cat: SF, min: 0.3, max: 2, unit: '倍', desc: '自然な長さを超えて伸びる分の倍率', ...wa },
    minStrain: { label: '縮みの限度', cat: SF, min: 0.3, max: 1.5, unit: '倍', desc: '自然な長さより縮む分の倍率', ...wa },
    bend: { label: '曲がりにくさ', cat: SF, min: 0, max: 5, unit: '倍', ...wa },
    bendMin: { label: '曲がりの限界', cat: SF, min: 0.5, max: 1.8, unit: '倍', desc: '小さいほど深く折れ曲がる', ...wa },
    hold: { label: '引き抜きの抵抗（踏ん張り）', cat: SF, min: 0.3, max: 3, unit: '倍', ...wa },
    rimMu: { label: '穴の縁の摩擦', cat: SF, min: 0, max: 3, unit: '倍', ...wa },
    grip: { label: '挟まれたときの滑りにくさ', cat: SF, min: 0.3, max: 2, unit: '倍', ...wa },
    crawl: { label: '這う速さ', cat: SF, min: 0.2, max: 4, unit: '倍', ...wa },
    alertR: { label: '警戒する距離', cat: SF, min: 0.3, max: 4, unit: 'm', desc: 'これより近くをカニが速く動くと引っ込む' },
    fast: { label: '警戒するカニの速さ', cat: SF, min: 0.1, max: 3, unit: 'm/秒' },
    touchR: { label: '必ず引っ込む距離', cat: SF, min: 0.05, max: 1, unit: 'm' },
  });
  // ---------------- カメラ ----------------
  const CM = 'カメラ';
  const A = h.camera.adventure;
  P.add('cam.zoom', { label: '距離', cat: CM, min: 0.8, max: 12, unit: '倍', desc: 'いまの冒険のカメラの距離（ホイール・2 本指でも変わる）' }, () => A.zoom, (v) => (A.zoom = v));
  P.add('cam.pitch', { label: '角度（見下ろし）', cat: CM, min: -0.4, max: 1.4, unit: 'rad', desc: 'いまの冒険のカメラの仰角' }, () => A.pitch, (v) => (A.pitch = v));
  P.bind(CAM_TUNE, 'cam', {
    follow: { label: '追従の速さ', cat: CM, min: 2, max: 30, unit: '1/秒' },
    fov: { label: '視野角', cat: CM, min: 35, max: 85, unit: '度' },
  });
  P.bind(FOCUS_TUNE, 'focus', {
    camZoom: { label: '集中：寄せる距離', cat: CM, min: 0.8, max: 5, unit: '倍' },
    camPitch: { label: '集中：寄せる仰角', cat: CM, min: 0.2, max: 1.4, unit: 'rad' },
  });
  P.bind(FP_TUNE, 'fp', {
    fov: { label: '一人称：視野角', cat: CM, min: 45, max: 100, unit: '度' },
    eyeUp: { label: '一人称：目の高さ', cat: CM, min: 0, max: 0.3, unit: 'm', desc: '体の中心から上' },
    eyeFwd: { label: '一人称：目の前後', cat: CM, min: -0.1, max: 0.35, unit: 'm', desc: '体の中心から前' },
    down: { label: '一人称：見下ろす角', cat: CM, min: 0, max: 1.2, unit: 'rad' },
    look: { label: '一人称：作業の所へ向ける', cat: CM, min: 0, max: 1, desc: '両方の鋏の間へ視線を寄せる割合' },
    follow: { label: '一人称：体への追従', cat: CM, min: 3, max: 60, unit: '1/秒' },
    near: { label: '一人称：近い切り取り面', cat: CM, min: 0.004, max: 0.05, step: 0.001, unit: 'm', desc: '小さいほど目の前の鋏が消えない' },
  });
  // ---------------- 描画と電力 ----------------
  const RD = '描画と電力';
  P.bind(RUNTIME, 'render', {
    fpsCap: { label: '描画の上限', cat: RD, kind: 'enum', options: [[0, '画面に同期'], [60, '60 FPS'], [45, '45 FPS'], [30, '30 FPS'], [24, '24 FPS']], desc: '物理・操作は 1/60 秒の固定刻み。画面の更新頻度を割り切れない上限では描画間隔が不均一になります。', apply: h.onRender },
    dprCap: { label: '画面の解像度の上限', cat: RD, min: 0.5, max: 3, step: 0.25, unit: '倍', desc: '端末の画素倍率の頭打ち（ドットの大きさは変わらない。後処理の重さが減る）', apply: h.onRender },
    pixelScale: { label: 'ドットの大きさ', cat: RD, kind: 'int', min: 1, max: 6, unit: 'px', desc: '大きいほど描く画素が減る（見た目が粗くなる）', apply: h.onRender },
    surfelDensity: { label: '水草・葉の円盤の量', cat: RD, min: 0.3, max: 1, desc: '少ないほど 1 枚を大きく描く（GPU の負荷が減る）', apply: h.onRender },
    fx: { label: '水中の効果', cat: RD, kind: 'enum', options: [[0, '少ない'], [1, '標準'], [2, 'すべて']], desc: '少ない = 光の筋・漂う粒・花粉・光の輪なし／標準 = 光の筋なし', apply: h.onRender },
    particles: { label: '泡の量', cat: RD, min: 0.2, max: 1, apply: h.onRender },
    lifeLod: { label: '遠くの生き物の更新を間引く距離', cat: RD, min: 0, max: 20, unit: 'm', desc: '操作しているカニからこれより遠い小魚・小エビ・水生昆虫の幼虫は 2 フレームおき、2 倍より遠いと 4 フレームおきに、溜めた時間でまとめて進める（ゲームの時間は止めない。0 = 間引かない）' },
    postLow: { label: '後処理を低解像度で計算', cat: RD, desc: '輪郭・ディザ・減色をドット 1 つにつき 1 回だけ計算する（切 = 変更前：画面の画素ごとに計算。絵は同じで GPU の負荷だけが違う。比較用）', apply: h.onRender },
    autoQuality: { label: '重いときに自動で下げる', cat: RD, desc: 'フレーム時間が長い状態が 3 秒続くと、遠くの詳細度 → 円盤の量 → 水中の効果 → 解像度 1.5 倍 → 1 倍 → 30 FPS の順に 1 段ずつ下げ、軽い状態が続くと戻す。切 = 手動の設定に戻す（いま下げている項目は「性能」の「自動の画質」）' },
    autoMax: { label: '自動で下げてよい段', cat: RD, kind: 'int', min: 0, max: 6, desc: '自動の画質が下げる段の上限（1 = 遠くの詳細度だけ・2 = 円盤まで・3 = 水中の効果まで・4・5 = 解像度・6 = 30 FPS まで）', apply: h.onRender },
    autoTarget: { label: '自動の画質の目標', cat: RD, kind: 'enum', options: [[0, '描画の上限'], [60, '60 FPS'], [45, '45 FPS'], [30, '30 FPS'], [24, '24 FPS']], desc: 'これより遅い状態が続いたら下げる' },
    lodBias: { label: '遠くを粗く描く強さ', cat: RD, min: 0.5, max: 3, step: 0.1, desc: '大きいほど近くから粗い形・少ない円盤に切り替える（1 = 見た目がほぼ変わらない値。省電力 1.4）', apply: h.onRender },
  });
  // ---------------- 規模に依存しにくい描画（AquaScale。2026-12-05） ----------------
  P.bind(SCALE, 'scale', {
    on: { label: '区画・視野外・詳細度（新しい方式）', cat: RD, desc: '切 = 変更前の方式（1 枚のメッシュ・生き物はすべて描く。比較用）' },
    cull: { label: '視野外を描かない', cat: RD },
    lod: { label: '遠くを粗く描く', cat: RD },
    meshPx: { label: '粗い形にする三角形の大きさ（岩・流木）', cat: RD, min: 1, max: 8, step: 0.1, unit: 'ドット' },
    bodyPx: { label: '粗い形にする三角形の大きさ（生き物・物）', cat: RD, min: 0.5, max: 6, step: 0.1, unit: 'ドット' },
    surfelPx: { label: '円盤を間引く大きさ', cat: RD, min: 0.3, max: 3, step: 0.1, unit: 'ドット', desc: '水草・葉の円盤が画面でこれより小さい区画は、間引いて 1 枚を大きく描く' },
  });
  // ---------------- 景色 ----------------
  P.add('scene.pebbleDensity', { label: '景色の小石の量', cat: '景色', min: 0, max: 1, step: 0.05, desc: '1 = 変更前（約 520 個）。積み木・検証エリアの物・名前の付いた挟める物・挟んで動かした小石は変わらない' }, () => RUNTIME.pebbleDensity, (v) => {
    RUNTIME.pebbleDensity = v;
    h.onPebbles(v);
  });
  // ---------------- デバッグ ----------------
  const DB = 'デバッグ表示';
  P.bind(RUNTIME, 'render', { perfHud: { label: '画面に性能を出す', cat: DB, desc: '左下に FPS・フレーム時間・CPU の時間' } });
  for (const [k, label, desc] of [['clawMarks', '鋏の印', '挟める所・挟む所・集中モードの鋏の先と影（表示の設定と同じ）'], ['footDiag', '接地の診断', '足先・次の足場・届く範囲・支え'], ['guides', '案内', '挟める物の輪・物の名前・操作の知らせ']] as const) {
    P.add(`debug.${k}`, { label, cat: DB, kind: 'bool', desc }, () => (h.pref(k) ? 1 : 0), (v) => h.pref(k, v >= 0.5));
  }

  // ---------------- 組み込みのプリセット（比べる） ----------------
  const legacy: Record<string, number> = {
    'claw.closeT': 0.13, 'claw.openT': 0.13, 'claw.reachWait': 0, 'rig.ikSpeed': 2.4, 'rig.aimSmooth': 12, 'rig.openMax': 0.62, 'rig.softSink': 0,
    'focus.speed': 0.34, 'focus.accel': 60, 'focus.decel': 60, 'focus.holdK': 1, 'focus.holdAccel': 60, 'focus.curve': 1, 'focus.mouseK': 0.0011, 'focus.follow': 0.16, 'focus.followDelay': 0, 'focus.terrainProbe': 1, 'focus.turnGain': 0,
    'claw.preyReach': 0, 'claw.preyPriority': 0, 'claw.pebblePenalty': 0, 'ftouch.radius': 0.36, 'ftouch.dead': 0.1,
  };
  // 「キビキビ（標準）」= 変更前のプリセットが変える値をすべて標準へ戻す組（どちらからでも行き来して比べられる）
  const snappy: Record<string, number> = {};
  for (const id of Object.keys(legacy)) snappy[id] = P.defs.get(id)?.def ?? P.get(id);
  P.addBuiltin({
    name: 'legacy', label: '変更前（比較用）', cat: CR, desc: 'PR #25 の値：閉じる 0.13 秒・腕 0.34 m/秒・加速なし・IK 2.4 m/秒・開き 0.62 rad・寄る先の地形を先に調べる・旋回なし',
    values: legacy,
  });
  P.addBuiltin({
    name: 'snappy', label: 'キビキビ（標準）', cat: CR, desc: 'いまの標準：閉じる 0.08 秒・腕 0.6 m/秒・すぐ止まる・IK 3.4 m/秒',
    values: snappy,
  });
  P.addBuiltin({
    name: 'fast', label: '高速', cat: CR, desc: '閉じる 0.05 秒・腕 0.9 m/秒・IK 5 m/秒（大きく素早く動かす）',
    values: { 'claw.closeT': 0.05, 'claw.openT': 0.045, 'claw.reachWait': 0.2, 'rig.ikSpeed': 5, 'rig.aimSmooth': 32, 'focus.speed': 0.9, 'focus.accel': 60, 'focus.decel': 60, 'focus.curve': 1.6, 'focus.mouseK': 0.0017 },
  });
  P.addBuiltin({
    name: 'precise', label: '精密', cat: CR, desc: '腕 0.42 m/秒・倒し量の曲線 1.9（小さく倒すとゆっくり）・閉じる 0.08 秒',
    values: { 'claw.closeT': 0.08, 'claw.openT': 0.07, 'rig.ikSpeed': 3.4, 'focus.speed': 0.42, 'focus.accel': 30, 'focus.decel': 60, 'focus.curve': 1.9 },
  });
  // 挟む候補の選び方：変更前（距離と小さな向きの差だけ・小石の減点は一律）↔ いまの標準（向き・開口部・小石の後回し）
  const pickOld: Record<string, number> = { 'claw.pebblePenalty': 0.04, 'claw.aimSide': 0, 'claw.aimWidth': 0, 'claw.mouthR': 0, 'claw.mouthBonus': 0, 'claw.touchPebbleAim': 0, 'claw.pebbleNear': 0, 'claw.snap': 1, 'claw.holdLive': 0 };
  const pickStd: Record<string, number> = {};
  for (const id of Object.keys(pickOld)) pickStd[id] = P.defs.get(id)?.def ?? P.get(id);
  P.addBuiltin({ name: 'pick-old', label: '挟む候補：変更前（比較用）', cat: CA, desc: '距離で選ぶ・景色の小石に一律 4 cm 足す・閉じたまま寄るとどの物・小石も挟む', values: pickOld });
  P.addBuiltin({ name: 'pick-std', label: '挟む候補：標準', cat: CA, desc: '鋏の向き・開口部を優先し、狙っていない小石は後回し。長押しで生き物と手元の道具を挟む', values: pickStd });
  for (const [n, v] of [['100', 1], ['50', 0.5], ['20', 0.2], ['10', 0.1]] as const) {
    P.addBuiltin({ name: `pebbles${n}`, label: `小石 ${n}%`, cat: '景色', desc: `景色の小石を ${n}%（100% = 変更前）`, values: { 'scene.pebbleDensity': v } });
  }
  // エアレーションの泡の描画（水流・物理は変えない）
  P.addBuiltin({ name: 'air-light', label: '泡：軽い（スマホ向け）', cat: 'エアレーション', desc: '泡の上限 80・品質 0.5・水面の泡立ち 0.6（水流・物理は同じ）', values: { 'air.bubbleMax': 80, 'air.quality': 0.5, 'air.ripple': 0.6 } });
  P.addBuiltin({ name: 'air-std', label: '泡：標準', cat: 'エアレーション', desc: '泡の上限 240・品質 1・水面の泡立ち 1', values: { 'air.bubbleMax': 240, 'air.quality': 1, 'air.ripple': 1, 'air.bubbleOn': 1 } });
  for (const q of ['power', 'standard', 'high'] as const) {
    P.addBuiltin({ name: `quality-${q}`, label: { power: '省電力', standard: '標準', high: '高品質' }[q], cat: RD, desc: '画質の段階の値（表示の設定の「画質と電力」と同じ組）', values: QUALITY_PROFILE[q] });
  }
}
