// 水槽探検の見た目（ピクセル表現・後処理・ライティング・水中表現）の調整（開発用設定ボード）。2026-12-02。
//
// - 既存の描画の値（RenderSettings の輪郭・ディザ・減色・環境光・影・光の段階）は、その入れ物（main の settings）をそのまま登録する。
// - ここの LOOK は「効果ごとの入 / 切」と、これまでコードの中の定数だった値（光の色・向き・水の色・霞・光の筋の強さ…）と、
//   新しい後処理（色調・ブルーム・ビネット）の値を持つ。AquariumRenderer.render が毎フレーム読んでユニフォームへ書く。
// - 色調・ブルーム・ビネットは標準で切。水面は低解像度の深度から描く方式が標準。
// - 色は 0xRRGGBB。標準の色のままなら、元の小数の値をそのまま使う（8 bit に丸めて見た目が変わらないように）。

import type { DevParams, ParamSpec } from '../dev/DevParams';
import { PALETTES } from '../render/palettes';
import type { RenderSettings } from '../settings';
import { LAMP_DIR } from './aquaConst';

type RGB = readonly [number, number, number];
const hex = (c: RGB) => (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255);

/** これまでコードの中にあった色（AquariumRenderer の初期値） */
export const LOOK_ORIG = {
  sun: [0.95, 0.9, 0.78] as RGB,
  sky: [0.72, 0.8, 0.86] as RGB,
  ground: [0.36, 0.33, 0.29] as RGB,
  waterFog: [0.11, 0.34, 0.36] as RGB,
  absorb: [0.68, 0.9, 0.86] as RGB,
  /** 陸地の色味（1 を超える値があるので、色 = これ / landBright で持つ） */
  land: [1.07, 1.02, 0.9] as RGB,
};
const LAND_BRIGHT = 1.07;

/** 重複していた光源と環境光の調整を、保存・プリセット・読み込み時に一つの値へ移す。 */
export function migrateLightingParams(values: Record<string, unknown>) {
  const number = (key: string, fallback: number) => {
    const v = values[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  };
  if ('look.sunPower' in values) {
    values['equip.lightPower'] = number('equip.lightPower',1) * number('look.sunPower',1);
    delete values['look.sunPower'];
  }
  if ('look.sunColor' in values) {
    const color = number('equip.lightColor',0xfff4e2), sun = number('look.sunColor',hex(LOOK_ORIG.sun));
    const channel = (shift: number) => Math.round((color >> shift & 255) * (sun >> shift & 255)/255);
    values['equip.lightColor'] = (channel(16) << 16) | (channel(8) << 8) | channel(0);
    delete values['look.sunColor'];
  }
  if ('look.ambient' in values) {
    values['lighting.ambient'] = number('lighting.ambient',.045) * (number('look.ambient',.72)/.7);
    delete values['look.ambient'];
  }
}

export const LOOK = {
  // ---- ピクセル・後処理（既存：入 / 切だけ。値は settings） ----
  outlineOn: true,
  ditherOn: true,
  quantOn: true,
  // ---- 色調（新規・標準で切） ----
  gradeOn: false,
  bright: 0,
  exposure: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  // ---- ブルーム（新規・標準で切） ----
  bloomOn: false,
  bloom: 0.6,
  bloomThresh: 0.65,
  bloomSpread: 2,
  // ---- ビネット（新規・標準で切） ----
  vignetteOn: false,
  vignette: 0.45,
  vignetteRange: 0.55,
  // ---- ライティング ----
  sunAz: (Math.atan2(LAMP_DIR[0], LAMP_DIR[2]) * 180) / Math.PI,
  sunEl: (Math.asin(LAMP_DIR[1]) * 180) / Math.PI,
  skyColor: hex(LOOK_ORIG.sky),
  groundColor: hex(LOOK_ORIG.ground),
  // ---- 水中 ----
  waterScreen: true,
  reflection: 1,
  refraction: 1.5,
  surfaceOpacity: 0.92,
  waterColor: hex(LOOK_ORIG.waterFog),
  absorbColor: hex(LOOK_ORIG.absorb),
  density: 0.062,
  hazeOn: true,
  haze: 1,
  clarity: 0.08,
  causticOn: true,
  caustic: 0.55,
  atten: 0.05,
  shaftsOn: true,
  shafts: 1,
  waveOn: true,
  wave: 1,
  current: 0.42,
  landOn: true,
  landColor: hex(LOOK_ORIG.land.map((v) => v / LAND_BRIGHT) as unknown as RGB),
  landBright: LAND_BRIGHT,
  dapple: 0.16,
};
export type Look = typeof LOOK;
/** 登録した時の値（標準。色をそのまま使うかの判定） */
export const LOOK_DEF: Look = { ...LOOK };

const out: [number, number, number] = [0, 0, 0];
/** 色の値 → 小数の RGB（標準の色のままなら元の値。mul を掛ける） */
export function lookRGB(v: number, def: number, orig: RGB, mul = 1): [number, number, number] {
  if (v === def) {
    out[0] = orig[0] * mul; out[1] = orig[1] * mul; out[2] = orig[2] * mul;
  } else {
    out[0] = ((v >> 16) & 255) / 255 * mul; out[1] = ((v >> 8) & 255) / 255 * mul; out[2] = (v & 255) / 255 * mul;
  }
  return out;
}

/** 減色で選べるパレット（「なし」「階調」以外） */
const PAL = PALETTES.filter((p) => p.colors.length > 0);

export const LOOK_CATS = { post: '見た目：ピクセル・後処理', light: '照明', water: '見た目：水中' };

export function registerLookTunables(P: DevParams, s: RenderSettings) {
  const { post: PX, light: LT, water: WT } = LOOK_CATS;
  const on = (label: string, cat: string, desc: string): ParamSpec => ({ label, cat, kind: 'bool', desc });

  // ---------------- ピクセル・後処理 ----------------
  P.bind(LOOK, 'look', { outlineOn: on('アウトライン：入 / 切', PX, '奥行きの段差で手前側の画素を暗くする（既存）') });
  P.bind(s, 'look', {
    outline: { label: 'アウトライン：強さ', cat: PX, min: 0, max: 1, step: 0.01 },
    outlineThresh: { label: 'アウトライン：検出の閾値', cat: PX, min: 0.02, max: 3, step: 0.01, unit: 'm', desc: 'この奥行きの差より大きい段差を輪郭にする（小さいほど細かく出る）' },
    outlineDarken: { label: 'アウトライン：暗さ', cat: PX, min: 0, max: 1, step: 0.01, desc: '輪郭の画素に掛ける明るさ（0 = 黒）' },
  });
  P.bind(LOOK, 'look', { ditherOn: on('ディザ：入 / 切', PX, '減色の境目を格子状の点で混ぜる（既存）') });
  P.bind(s, 'look', {
    dither: { label: 'ディザ：強さ', cat: PX, min: 0, max: 1.5, step: 0.01 },
    ditherMatrix: { label: 'ディザ：模様', cat: PX, kind: 'enum', options: [[2, '2×2（粗い）'], [4, '4×4'], [8, '8×8（細かい）']] },
  });
  P.bind(LOOK, 'look', { quantOn: on('減色：入 / 切', PX, '切 = フルカラー（既存の減色を使わない）') });
  P.add('look.palette', {
    label: '減色：方式・カラーパレット', cat: PX, kind: 'enum',
    options: [[0, '階調制限（RGB 各チャンネル）'], ...PAL.map((p, i) => [i + 1, p.label] as const)],
    desc: '階調制限 = 下の「階調数」で RGB を等分。パレット = 一番近い色に置き換える',
  }, () => (s.palette === 'levels' ? 0 : PAL.findIndex((p) => p.id === s.palette) + 1), (v) => {
    s.palette = v < 1 ? 'levels' : PAL[Math.round(v) - 1]?.id ?? s.palette;
  });
  P.bind(s, 'look', { colorLevels: { label: '減色：階調数', cat: PX, kind: 'int', min: 2, max: 16, desc: '方式が「階調制限」のときの RGB 各チャンネルの段数' } });
  P.bind(LOOK, 'look', {
    gradeOn: on('色調：入 / 切', PX, '明るさ・露出・コントラスト・彩度・色温度（新規。標準は切）'),
    bright: { label: '色調：明るさ', cat: PX, min: -0.3, max: 0.3, step: 0.01, desc: '全体に足す明るさ' },
    exposure: { label: '色調：露出', cat: PX, min: -2, max: 2, step: 0.05, unit: 'EV', desc: '+1 で 2 倍の明るさ' },
    contrast: { label: '色調：コントラスト', cat: PX, min: 0.5, max: 1.8, step: 0.01 },
    saturation: { label: '色調：彩度', cat: PX, min: 0, max: 2, step: 0.01 },
    temperature: { label: '色調：色温度', cat: PX, min: -1, max: 1, step: 0.01, desc: '- = 青く冷たい / + = 赤く暖かい' },
    bloomOn: on('ブルーム：入 / 切', PX, '明るい所のまわりに光をにじませる（新規。標準は切。入れると後処理が少し重くなる）'),
    bloom: { label: 'ブルーム：強さ', cat: PX, min: 0, max: 2, step: 0.01 },
    bloomThresh: { label: 'ブルーム：閾値', cat: PX, min: 0, max: 1, step: 0.01, desc: 'これより明るい色だけがにじむ' },
    bloomSpread: { label: 'ブルーム：広がり', cat: PX, min: 0.5, max: 6, step: 0.1, unit: 'ドット' },
    vignetteOn: on('ビネット：入 / 切', PX, '画面の四隅を暗くする（新規。標準は切）'),
    vignette: { label: 'ビネット：強さ', cat: PX, min: 0, max: 1, step: 0.01 },
    vignetteRange: { label: 'ビネット：範囲', cat: PX, min: 0, max: 1, step: 0.01, desc: '大きいほど中心の近くから暗くなる' },
  });

  // ---------------- ライティング ----------------
  P.bind(LOOK, 'look', {
    sunAz: { label: '水槽灯の向き（水平）', cat: LT, group: '水槽灯', min: -180, max: 180, step: 1, unit: '度', desc: '光が来る方位。直射の陰影・光の筋・コースティクスに適用' },
    sunEl: { label: '水槽灯の向き（高さ）', cat: LT, group: '水槽灯', min: 10, max: 90, step: 1, unit: '度', desc: '90°で真上から。器具本体の位置はフィールドで調整' },
    skyColor: { label: '環境光：上向きの面の色', cat: LT, group: '環境光', kind: 'color' },
    groundColor: { label: '環境光：下向きの面の色', cat: LT, group: '環境光', kind: 'color' },
  });
  P.bind(s, 'look', {
    shadowStrength: { label: '影の濃さ', cat: LT, group: '陰影', min: 0, max: 1, step: 0.01, desc: '焼き込んだ影・カニの足元の影の濃さ' },
    lightSteps: { label: '光の階調', cat: LT, group: '陰影', kind: 'int', min: 0, max: 10, desc: '直射光の明るさの段数（0 = 段階にしない・なめらか）' },
  });

  // ---------------- 水中 ----------------
  P.bind(LOOK, 'look', {
    waterScreen: on('水面・水中：新方式', WT, '入 = 低解像度の深度から水域を合成。切 = 従来の水面メッシュと材質ごとの霞'),
    reflection: { label: '水面の反射', cat: WT, min: 0, max: 1.5, step: 0.01, unit: '倍', desc: '新方式の映り込みと照明の反射' },
    refraction: { label: '水面の屈折', cat: WT, min: 0, max: 6, step: 0.1, unit: 'ドット', desc: '新方式で水面越しの像がずれる最大幅' },
    surfaceOpacity: { label: '水面の不透明度', cat: WT, min: 0, max: 1, step: 0.01, desc: '新方式の水面自体の強さ（0 でも水中の霞は残る）' },
    waterColor: { label: '水の色', cat: WT, kind: 'color', desc: '水の中の霞の色（水面の色にも使う）' },
    absorbColor: { label: '水中の色味', cat: WT, kind: 'color', desc: '水を通して残る色。新方式は水中の距離に応じて掛かる' },
    density: { label: '濁り', cat: WT, min: 0, max: 0.4, step: 0.002, unit: '1/m', desc: '水の中を通る長さあたりの霞の濃さ' },
    hazeOn: on('距離による霞：入 / 切', WT, '水の中を遠くまで見るほど水の色に近づく'),
    haze: { label: '距離による霞：強さ', cat: WT, min: 0, max: 1.5, step: 0.01 },
    clarity: { label: '透明度（遠くの見通し）', cat: WT, min: 0, max: 0.8, step: 0.01, desc: 'どれだけ遠くても霞に隠れきらずに残る割合' },
    causticOn: { ...on('コースティクス：入 / 切', LT, '水面の揺らぎが水底に落とす光の網'), group: '水の中の光' },
    caustic: { label: 'コースティクス：強さ', cat: LT, group: '水の中の光', min: 0, max: 2, step: .01 },
    atten: { label: '水による光の減衰', cat: LT, group: '水の中の光', min: 0, max: .4, step: .005, unit: '1/wu', desc: '深い所ほど光が弱まる。新方式では水を通る視線でも減衰する' },
    shaftsOn: { ...on('光の筋：入 / 切', LT, '表示する筋は画質の「水中の効果」に応じて変わる'), group: '水の中の光' },
    shafts: { label: '光の筋：強さ', cat: LT, group: '水の中の光', min: 0, max: 3, step: .01, unit: '倍' },
    waveOn: on('水面の揺らぎ：入 / 切', WT, '切 = 平らな水面（波紋は残る）'),
    wave: { label: '水面の揺らぎ：強さ', cat: WT, min: 0, max: 3, step: 0.01, unit: '倍' },
    current: { label: '水草を揺らす水の流れ', cat: WT, min: 0, max: 1.5, step: 0.01 },
    landOn: on('陸上の色味：入 / 切', WT, '水面より上の陸地の暖かい色味と木漏れ日（水中との色の差）'),
    landColor: { label: '陸上の色味：色', cat: WT, kind: 'color' },
    landBright: { label: '陸上の色味：明るさ', cat: WT, min: 0.5, max: 1.6, step: 0.01, unit: '倍' },
    dapple: { label: '陸上の木漏れ日のまだら', cat: LT, group: '陰影', min: 0, max: .6, step: .01 },
  });

  // ---------------- 組み込みのプリセット ----------------
  const std = (cat: string) => {
    const v: Record<string, number> = {};
    for (const d of P.defs.values()) if (d.cat === cat) v[d.id] = d.def;
    return v;
  };
  for (const cat of [PX, LT, WT]) P.addBuiltin({ name: `look-std-${cat}`, label: 'いまの見た目（標準）', cat, desc: 'この分類の値をすべて標準へ', values: std(cat) });
  P.addBuiltin({ name: 'look-clean', label: 'くっきり（後処理なし）', cat: PX, desc: '輪郭・ディザ・減色を切（フルカラーの素の絵）', values: { 'look.outlineOn': 0, 'look.ditherOn': 0, 'look.quantOn': 0, 'look.gradeOn': 0, 'look.bloomOn': 0, 'look.vignetteOn': 0 } });
  P.addBuiltin({ name: 'look-retro', label: 'レトロ（粗い減色）', cat: PX, desc: '階調制限 4 段・2×2 のディザ・濃い輪郭', values: { 'look.quantOn': 1, 'look.palette': 0, 'look.colorLevels': 4, 'look.ditherOn': 1, 'look.dither': 0.8, 'look.ditherMatrix': 2, 'look.outlineOn': 1, 'look.outlineDarken': 0.3 } });
  P.addBuiltin({ name: 'look-cine', label: '映画風（色調・ブルーム・ビネット）', cat: PX, desc: 'コントラスト少し強く・やや暖かく・明るい所をにじませ・四隅を暗く', values: { 'look.gradeOn': 1, 'look.contrast': 1.12, 'look.saturation': 1.1, 'look.temperature': 0.15, 'look.bloomOn': 1, 'look.bloom': 0.5, 'look.bloomThresh': 0.6, 'look.vignetteOn': 1, 'look.vignette': 0.4 } });
  P.addBuiltin({ name: 'look-evening', label: '夕方の光', cat: LT, desc: '橙の低い光・青い環境光', values: { 'equip.lightColor': 0xffa863, 'equip.lightPower': 0.9, 'look.sunEl': 35, 'look.skyColor': 0x8090b8 } });
  P.addBuiltin({ name: 'look-soft', label: '柔らかい光', cat: LT, desc: '光の階調なし・影を薄く・環境光を強く', values: { 'look.lightSteps': 0, 'look.shadowStrength': 0.45, 'lighting.ambient': 0.24 } });
  P.addBuiltin({ name: 'look-clear', label: '澄んだ水', cat: WT, desc: '濁りを減らし遠くまで見通せる', values: { 'look.density': 0.03, 'look.clarity': 0.25, 'look.caustic': 0.75 } });
  P.addBuiltin({ name: 'look-murky', label: '濁った水', cat: WT, desc: '緑がかった濃い霞・光の網を弱く', values: { 'look.density': 0.16, 'look.waterColor': 0x2a5a3a, 'look.clarity': 0.02, 'look.caustic': 0.25 } });
}
