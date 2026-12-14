import { savePreference } from './AquaPlatform';
import { CRAB_SKINS, isRealSkin, type CrabSkin } from './AquaSawagani';

// 画面の表示の設定（保存データとは別に localStorage `ppp-aquarium:ui` へ覚える）。
// - ボタンの大きさ（btnScale：1 = 以前の大きさ。既定 0.75 = 25% 小さく）と背景の濃さ（btnAlpha：既定 0.25）
// - 案内（guides：既定 false）：挟める物の輪・「挟める」「挟む：巻貝」「重い石」などの文字・引っこ抜きの手応えの輪と言葉・
//   「スポン！」の文字・天井歩きの矢印・操作の知らせ。ふだんは出さず、カニや物の動き・音・物理の反応で伝える。
//   ?diag で開いたときは出す（覚えない）。保存の失敗・競合・拡大などの警告は設定によらず出す
// - カメラの方式（camStyle：第 2 段階）
// 設定の欄は右上の「🔊」（音と設定）の中。

import { WORM_FEEL_LABEL, WORM_FEELS, type WormFeel } from './AquaWorm';
import { FOCUS_SCHEME_LABEL, FOCUS_SCHEMES, type FocusScheme } from './AquaClawFocus';

export const UI_KEY = 'ppp-aquarium:ui';

/** 冒険カメラの方式（第 2 段階）。classic = 従来、tps = 改良型三人称、close = 肩越し・一人称、free = 自由追従 */
export type CamStyle = 'classic' | 'tps' | 'close' | 'free';
export const CAM_STYLE_LABEL: Record<CamStyle, string> = { classic: '従来', tps: '三人称', close: '肩越し', free: '自由追従' };

/** 歩き方（第 4 段階）。cycle = 従来（歩行周期）、ik = 接地 IK（移動は従来）、lead = 接地主導（第 7 段階：脚の接地から崖・段差の降り方を決める） */
// hybrid = ハイブリッド（第 10 段階・既定）：移動と支えは接地主導、足運びは単純な地形で従来（A）・複雑な所で接地（B）
export type GaitStyle = 'cycle' | 'ik' | 'lead' | 'hybrid';
const GAITS: GaitStyle[] = ['hybrid', 'lead', 'ik', 'cycle'];
/** 歩き方の既定を hybrid に変えた版（これより前に覚えた既定の lead は hybrid として読む。従来・接地 IK を選んでいたらそのまま） */
const GAIT_PREF_V = 10;

/** 水草をかき分ける方式（第 3 段階）。dyn = 近くの植物だけばね、gpu = GPU だけ（状態なし） */
export type PlantStyle = 'dyn' | 'gpu';

export interface UiPrefs {
  crabSkin: CrabSkin;
  btnScale: number;
  btnAlpha: number;
  guides: boolean;
  camStyle: CamStyle;
  gait: GaitStyle;
  plants: PlantStyle;
  /** 接地 IK の診断の表示（第 4 段階） */
  footDiag: boolean;
  /** 操作ボタンの名前を印の下に出す（第 6 段階。既定 false：絵だけ。初回は説明を閉じるまで出す） */
  labels: boolean;
  /** ゴカイの引っこ抜きの手応え（柔らかめ・標準・硬め。比べて選ぶ） */
  wormFeel: WormFeel;
  /** ハサミ集中モードの腕の動かし方（比べて選ぶ。AquaClawFocus）・スマホの開閉ボタン（押している間 / たたくたびに切り替え） */
  focusScheme: FocusScheme;
  focusToggle: 'hold' | 'toggle';
  /** 鋏の印（挟める所・挟む所・集中モードの鋏の先と影）。既定 true（小さく薄く） */
  clawMarks: boolean;
  /**
   * 画質と電力（2026-11-29）：power = 省電力（タッチ 24 / PC 30 FPS・画面の解像度 1 倍・効果を減らす）、standard = 標準（タッチ 30 FPS・1.5 倍 / PC 60 FPS・2 倍まで・
   * 重いときは自動で下げる）、high = 高品質（端末の解像度・すべての効果）。ゲームに必要な動き（鋏の開閉・生き物の動き）は変えない
   */
  quality: Quality;
  /** スマホの通常のモードの「挟む」：たたいて切り替え（既定）・押している間 */
  grabMode: 'toggle' | 'hold';
  /** 集中モードの視点：作業を見下ろすカメラ（既定）・一人称（カニの目線） */
  focusCam: 'work' | 'fp';
}

export type Quality = 'power' | 'standard' | 'high';
export const QUALITIES: Quality[] = ['power', 'standard', 'high'];
export const QUALITY_LABEL: Record<Quality, string> = { power: '省電力', standard: '標準', high: '高品質' };

export const UI_DEFAULTS: UiPrefs = { crabSkin: 'legacy', btnScale: 0.75, btnAlpha: 0.25, guides: false, camStyle: 'tps', gait: 'hybrid', plants: 'dyn', footDiag: false, labels: false, wormFeel: 'std', focusScheme: 'surface', focusToggle: 'hold', clawMarks: true, quality: 'standard', grabMode: 'toggle', focusCam: 'work' };
export const BTN_SCALE_RANGE: [number, number] = [0.55, 1.1];
export const BTN_ALPHA_RANGE: [number, number] = [0.08, 0.6];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const CAMS: CamStyle[] = ['classic', 'tps', 'close', 'free'];

export class UiPrefStore {
  prefs: UiPrefs;
  private readonly listeners: ((p: UiPrefs) => void)[] = [];

  /** force：URL などで決めた値（覚えない） */
  constructor(private readonly force: Partial<UiPrefs> = {}, private readonly rememberSkin = true) {
    this.prefs = { ...readPrefs(), ...force };
  }

  onChange(fn: (p: UiPrefs) => void) {
    this.listeners.push(fn);
    fn(this.prefs);
  }

  set(part: Partial<UiPrefs>) {
    const p = { ...this.prefs, ...part };
    p.btnScale = clamp(p.btnScale, ...BTN_SCALE_RANGE);
    p.btnAlpha = clamp(p.btnAlpha, ...BTN_ALPHA_RANGE);
    if (!CAMS.includes(p.camStyle)) p.camStyle = UI_DEFAULTS.camStyle;
    if (!GAITS.includes(p.gait)) p.gait = UI_DEFAULTS.gait;
    if (p.plants !== 'dyn' && p.plants !== 'gpu') p.plants = UI_DEFAULTS.plants;
    if (!WORM_FEELS.includes(p.wormFeel)) p.wormFeel = UI_DEFAULTS.wormFeel;
    if (!FOCUS_SCHEMES.includes(p.focusScheme)) p.focusScheme = UI_DEFAULTS.focusScheme;
    if (p.focusToggle !== 'hold' && p.focusToggle !== 'toggle') p.focusToggle = UI_DEFAULTS.focusToggle;
    if (!isRealSkin(p.crabSkin)) p.crabSkin = 'legacy';
    if (!QUALITIES.includes(p.quality)) p.quality = UI_DEFAULTS.quality;
    if (p.grabMode !== 'hold' && p.grabMode !== 'toggle') p.grabMode = UI_DEFAULTS.grabMode;
    if (p.focusCam !== 'work' && p.focusCam !== 'fp') p.focusCam = UI_DEFAULTS.focusCam;
    this.prefs = p;
    // URL で決めた値は覚えない（覚えている値の方を残す）
    const keep = { ...readPrefs(), ...p };
    for (const k of Object.keys(this.force) as (keyof UiPrefs)[]) if (!(k in part)) (keep as unknown as Record<string, unknown>)[k] = readPrefs()[k];
    if (!this.rememberSkin) keep.crabSkin = readPrefs().crabSkin;
    writePrefs(keep);
    for (const fn of this.listeners) fn(p);
  }
}

function readPrefs(): UiPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(UI_KEY) ?? 'null');
    if (v && typeof v === 'object') {
      return {
        crabSkin: isRealSkin(v.crabSkin) ? v.crabSkin : 'legacy',
        btnScale: typeof v.btnScale === 'number' ? clamp(v.btnScale, ...BTN_SCALE_RANGE) : UI_DEFAULTS.btnScale,
        btnAlpha: typeof v.btnAlpha === 'number' ? clamp(v.btnAlpha, ...BTN_ALPHA_RANGE) : UI_DEFAULTS.btnAlpha,
        guides: typeof v.guides === 'boolean' ? v.guides : UI_DEFAULTS.guides,
        camStyle: CAMS.includes(v.camStyle) ? v.camStyle : UI_DEFAULTS.camStyle,
        gait: GAITS.includes(v.gait) ? (v.gaitV !== GAIT_PREF_V && v.gait === 'lead' ? 'hybrid' : v.gait) : UI_DEFAULTS.gait,
        plants: v.plants === 'dyn' || v.plants === 'gpu' ? v.plants : UI_DEFAULTS.plants,
        footDiag: typeof v.footDiag === 'boolean' ? v.footDiag : UI_DEFAULTS.footDiag,
        labels: typeof v.labels === 'boolean' ? v.labels : UI_DEFAULTS.labels,
        wormFeel: WORM_FEELS.includes(v.wormFeel) ? v.wormFeel : UI_DEFAULTS.wormFeel,
        focusScheme: FOCUS_SCHEMES.includes(v.focusScheme) ? v.focusScheme : UI_DEFAULTS.focusScheme,
        focusToggle: v.focusToggle === 'toggle' ? 'toggle' : 'hold',
        clawMarks: typeof v.clawMarks === 'boolean' ? v.clawMarks : UI_DEFAULTS.clawMarks,
        quality: QUALITIES.includes(v.quality) ? v.quality : UI_DEFAULTS.quality,
        grabMode: v.grabMode === 'hold' ? 'hold' : 'toggle',
        focusCam: v.focusCam === 'fp' ? 'fp' : 'work',
      };
    }
  } catch {
    /* 読めなければ既定 */
  }
  return { ...UI_DEFAULTS };
}

function writePrefs(p: UiPrefs) {
  try {
    savePreference(UI_KEY, JSON.stringify({ ...p, gaitV: GAIT_PREF_V }));
  } catch {
    /* 覚えられない環境では、このページの間だけ */
  }
}

export function mountCrabSkins(row: HTMLElement, store: UiPrefStore) {
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', '操作するサワガニのモデル');
  for (const key of Object.keys(CRAB_SKINS) as CrabSkin[]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.v = key;
    b.textContent = CRAB_SKINS[key];
    b.onclick = () => { store.set({ crabSkin: key }); b.blur(); };
    row.appendChild(b);
    store.onChange(p => {
      const selected = key === p.crabSkin;
      b.classList.toggle('on', selected);
      b.setAttribute('aria-pressed', String(selected));
    });
  }
}

export function mountUiPrefs(panel: HTMLElement, store: UiPrefStore, opts: { skins?: boolean; touch: boolean; cam?: boolean; gait?: boolean; plants?: boolean; worm?: boolean; onHudEdit?: () => void }) {
  const sec = document.createElement('div');
  sec.className = 'ui-prefs';
  sec.innerHTML = `${opts.touch ? `
    <div class="sec">操作ボタン</div>
    <label class="row">大きさ <input type="range" min="${BTN_SCALE_RANGE[0] * 100}" max="${BTN_SCALE_RANGE[1] * 100}" step="5" data-k="scale"><span data-k="sv"></span></label>
    <label class="row">濃さ <input type="range" min="${BTN_ALPHA_RANGE[0] * 100}" max="${BTN_ALPHA_RANGE[1] * 100}" step="2" data-k="alpha"><span data-k="av"></span></label>
    <label class="row"><input type="checkbox" data-k="labels"> ボタンの名前を表示（ジャンプ・ダッシュ・掘る・挟む・視点）</label>` : ''}${opts.cam ? `
    <div class="sec">冒険カメラの方式（視点の一覧・カメラのボタンでも選べる）</div>
    <div class="row seg" data-k="cam">${CAMS.map((c) => `<button type="button" data-v="${c}">${CAM_STYLE_LABEL[c]}</button>`).join('')}</div>` : ''}${opts.gait ? `
    <div class="sec">歩き方</div>
    <div class="row seg" data-k="gait"><button type="button" data-v="hybrid">ハイブリッド</button><button type="button" data-v="lead">接地主導</button><button type="button" data-v="cycle">従来</button></div>
    <label class="row"><input type="checkbox" data-k="footdiag"> 接地の診断を表示（足先・次の足場・届く範囲・支え）</label>` : ''}${opts.plants ? `
    <div class="sec">水草のかき分け</div>
    <div class="row seg" data-k="plants"><button type="button" data-v="dyn">しなる（近くだけ計算）</button><button type="button" data-v="gpu">GPU だけ</button></div>` : ''}${opts.worm ? `
    <div class="sec">ゴカイの引っこ抜きの手応え</div>
    <div class="row seg" data-k="worm">${WORM_FEELS.map((f) => `<button type="button" data-v="${f}">${WORM_FEEL_LABEL[f]}</button>`).join('')}</div>` : ''}
    <div class="sec">ハサミ集中モードの腕の動かし方（比べて選ぶ）</div>
    <div class="row seg" data-k="fscheme">${FOCUS_SCHEMES.map((f) => `<button type="button" data-v="${f}">${FOCUS_SCHEME_LABEL[f]}</button>`).join('')}</div>${opts.touch ? `
    <div class="row seg" data-k="ftoggle"><button type="button" data-v="hold">開閉：押している間</button><button type="button" data-v="toggle">開閉：たたいて切り替え</button></div>` : ''}
    <div class="row seg" data-k="fcam"><button type="button" data-v="work">集中の視点：見下ろす</button><button type="button" data-v="fp">集中の視点：一人称</button></div>${opts.touch ? `
    <div class="row seg" data-k="gmode"><button type="button" data-v="toggle">通常の「挟む」：たたいて切り替え</button><button type="button" data-v="hold">押している間</button></div>
    <div class="row"><button type="button" data-k="hudedit">操作ボタンの配置を編集（通常・集中）</button></div>` : ''}
    <div class="sec">画質と電力（スマホが熱いときは省電力）</div>
    <div class="row seg" data-k="quality">${QUALITIES.map((q) => `<button type="button" data-v="${q}">${QUALITY_LABEL[q]}</button>`).join('')}</div>
    <div class="sec">表示</div>
    <label class="row"><input type="checkbox" data-k="marks"> 鋏の印（挟める所・挟む所・集中モードの鋏の先と影）</label>
    <label class="row"><input type="checkbox" data-k="guides"> 案内を出す（挟める物の輪・物の名前・引っ張りの手応え・操作の知らせ）</label>
    <div class="row"><button type="button" data-k="reset">表示の設定を元に戻す</button></div>`;
  panel.appendChild(sec);
  const q = <T extends HTMLElement>(k: string) => sec.querySelector<T>(`[data-k="${k}"]`);
  if (opts.skins) {
    sec.insertAdjacentHTML('afterbegin', `
      <div class="sec">操作するサワガニ</div>
      <div class="row seg" data-k="crabSkin"></div>
      <div class="skin-hint" data-k="threat">威嚇は${opts.touch ? '左右の鋏を同時に上へスワイプして保持' : 'Y を長押し'}。集中時は両腕を外へ上げて鋏を開きます。</div>`);
    mountCrabSkins(q('crabSkin')!, store);
    store.onChange(p => { q('threat')!.hidden = p.crabSkin === 'legacy'; });
  }
  const scale = q<HTMLInputElement>('scale'), alpha = q<HTMLInputElement>('alpha'), guides = q<HTMLInputElement>('guides')!;
  scale?.addEventListener('input', () => store.set({ btnScale: Number(scale.value) / 100 }));
  alpha?.addEventListener('input', () => store.set({ btnAlpha: Number(alpha.value) / 100 }));
  guides.addEventListener('change', () => store.set({ guides: guides.checked }));
  const lb = q<HTMLInputElement>('labels');
  lb?.addEventListener('change', () => store.set({ labels: lb.checked }));
  const fd = q<HTMLInputElement>('footdiag');
  fd?.addEventListener('change', () => store.set({ footDiag: fd.checked }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="cam"] button')) b.addEventListener('click', () => store.set({ camStyle: b.dataset.v as CamStyle }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="gait"] button')) b.addEventListener('click', () => store.set({ gait: b.dataset.v as GaitStyle }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="plants"] button')) b.addEventListener('click', () => store.set({ plants: b.dataset.v as PlantStyle }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="worm"] button')) b.addEventListener('click', () => store.set({ wormFeel: b.dataset.v as WormFeel }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="fscheme"] button')) b.addEventListener('click', () => store.set({ focusScheme: b.dataset.v as FocusScheme }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="ftoggle"] button')) b.addEventListener('click', () => store.set({ focusToggle: b.dataset.v as 'hold' | 'toggle' }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="fcam"] button')) b.addEventListener('click', () => store.set({ focusCam: b.dataset.v as 'work' | 'fp' }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="gmode"] button')) b.addEventListener('click', () => store.set({ grabMode: b.dataset.v as 'hold' | 'toggle' }));
  for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="quality"] button')) b.addEventListener('click', () => store.set({ quality: b.dataset.v as Quality }));
  q('hudedit')?.addEventListener('click', () => opts.onHudEdit?.());
  const mk = q<HTMLInputElement>('marks')!;
  mk.addEventListener('change', () => store.set({ clawMarks: mk.checked }));
  q('reset')!.addEventListener('click', () => store.set({ btnScale: UI_DEFAULTS.btnScale, btnAlpha: UI_DEFAULTS.btnAlpha, guides: UI_DEFAULTS.guides, labels: UI_DEFAULTS.labels }));
  store.onChange((p) => {
    if (scale) scale.value = String(Math.round(p.btnScale * 100));
    if (alpha) alpha.value = String(Math.round(p.btnAlpha * 100));
    const sv = q('sv'), av = q('av');
    if (sv) sv.textContent = `${Math.round(p.btnScale * 100)}%`;
    if (av) av.textContent = `${Math.round(p.btnAlpha * 100)}%`;
    guides.checked = p.guides;
    if (fd) fd.checked = p.footDiag;
    if (lb) lb.checked = p.labels;
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="cam"] button')) b.classList.toggle('on', b.dataset.v === p.camStyle);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="gait"] button')) b.classList.toggle('on', b.dataset.v === p.gait);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="plants"] button')) b.classList.toggle('on', b.dataset.v === p.plants);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="worm"] button')) b.classList.toggle('on', b.dataset.v === p.wormFeel);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="fscheme"] button')) b.classList.toggle('on', b.dataset.v === p.focusScheme);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="ftoggle"] button')) b.classList.toggle('on', b.dataset.v === p.focusToggle);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="fcam"] button')) b.classList.toggle('on', b.dataset.v === p.focusCam);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="gmode"] button')) b.classList.toggle('on', b.dataset.v === p.grabMode);
    for (const b of sec.querySelectorAll<HTMLButtonElement>('[data-k="quality"] button')) b.classList.toggle('on', b.dataset.v === p.quality);
    mk.checked = p.clawMarks;
  });
}
