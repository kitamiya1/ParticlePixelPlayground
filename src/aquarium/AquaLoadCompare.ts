// 負荷の比較（開発用設定ボード「テスト」→「負荷の比較」）。
// - 2026-12-05（PR #52）：砂の流れ・砂煙り・エアレーション・滝の侵食を 1 つずつ切って比べる。
// - 2026-12-05（描画の負荷）：描画の機能（後処理の方式・輪郭・減色とディザ・円盤・効果・半透明・水面・光の網・光の筋・水面の揺らぎ・
//   水中の霞・ブルーム）・解像度（ドットの大きさ・画面の解像度の上限・円盤の量）・描画の上限（45 / 30 FPS）も比べる。
//   比べる組は選べる（毎回すべて測らない）。途中で基準（今の設定）を測り直して、時間とともに端末が熱くなって遅くなる分を見分ける。
// 同じ場所・同じ視点・同じ設定で、慣らし（warm 秒）の後に measure 秒ずつ測る。カメラ・カニは動かさない（操作しないで待つ）。
// 測る間は自動の画質を止める（途中で画質が変わらないように）。測り終えたとき・止めたときは設定を元へ戻す。
// 値はその場で書き換えるだけで、開発用設定ボードの保存（調整値・プリセット）や表示の設定は変えない。
// GPU の時間は測れる環境（PC の Chrome など）だけ。測れない環境（iPhone）は理由を出し、フレーム時間の差で比べる
// （フレーム時間 − CPU 時間 を GPU の時間として出すことはしない）。PC の結果だけでスマホの発熱は判断しない。

import { SCALE, SIM } from './AquaScale';
import type { PerfMonitor } from '../dev/PerfMonitor';
import { AIR_STATS, AIR_TUNE } from './AquaAir';
import { FALL_TUNE } from './AquaFall';
import { LOOK } from './AquaLook';
import { SAND_PHYS, SAND_STATS } from './AquaSand';
import { STIR_STATS, STIR_TUNE } from './AquaStir';
import { RUNTIME } from './AquaTune';

export interface LoadCompareDeps {
  perf: PerfMonitor;
  /** 地形の区画の作り直し（AquariumDigFx.stats） */
  dig: () => { batches: number; rebuilds: number; totalMs: number };
  /** 泡の数・砂煙りの粒の数など（表示用） */
  extra?: () => Record<string, number>;
  /** 描画（AquariumRenderer の一部） */
  view: {
    passOff: { surfel: boolean; fx: boolean; alpha: boolean };
    waterMesh: { visible: boolean } | null;
    stats: { surfels: number; passes: number };
    pipeline: { lowW: number; lowH: number };
    renderer: { domElement: HTMLCanvasElement; getPixelRatio(): number };
    /** 大規模化の負荷テスト（部屋の外へ水槽の中身の写しを n 組。0 = 消す） */
    scaleTest?: (n: number) => string;
  };
  /** 直近のフレームの描画呼び出し・三角形（renderer.info） */
  draw: { calls: number; tris: number };
  /** RUNTIME（解像度・描画の上限など）の反映 */
  applyRender: () => void;
  /** 実際に効いている描画の上限（0 = 制限なし） */
  fpsCap: () => number;
  /** 測る間だけ開発用設定ボードを小さくする（ボードの書き直しの負荷を入れない）。false で元へ */
  quiet?: (on: boolean) => void;
}

export type LoadGroup = '基準' | '砂・効果の処理' | '描画' | '規模・詳細度' | '解像度' | '描画の上限';

export interface LoadCase {
  id: string;
  group: LoadGroup;
  label: string;
  /** 初めから選んでおく */
  def: boolean;
  apply: () => void;
  /** 今の設定ですでに同じ（比べる意味が無い）なら理由 */
  same?: () => string | null;
}

/** 比べる組（id は選んだ組の保存にも使う） */
export function loadCases(): LoadCase[] {
  const sim = {
    flow: () => (SAND_PHYS.flow = 0),
    stir: () => (STIR_TUNE.on = 0),
    air: () => {
      AIR_TUNE.bubbleOn = 0;
      AIR_TUNE.current = 0;
    },
    fall: () => (FALL_TUNE.erode = 0),
  };
  const offIf = (on: () => boolean, label: string) => () => (on() ? null : `今の設定で${label}は切`);
  return [
    { id: 'base', group: '基準', label: '今の設定（基準）', def: true, apply: () => {} },
    // ---------------- 砂・効果の処理（CPU） ----------------
    { id: 'flow', group: '砂・効果の処理', label: '砂の流れ 切', def: false, apply: sim.flow, same: offIf(() => SAND_PHYS.flow > 0, '砂の流れ') },
    { id: 'stir', group: '砂・効果の処理', label: '砂煙り・濁り 切', def: false, apply: sim.stir, same: offIf(() => STIR_TUNE.on > 0, '砂煙り') },
    { id: 'air', group: '砂・効果の処理', label: 'エアレーション（泡・水流）切', def: false, apply: sim.air, same: offIf(() => AIR_TUNE.bubbleOn > 0 || AIR_TUNE.current > 0, 'エアレーション') },
    { id: 'fall', group: '砂・効果の処理', label: '滝の侵食 切', def: false, apply: sim.fall, same: offIf(() => FALL_TUNE.erode > 0, '滝の侵食') },
    { id: 'simAll', group: '砂・効果の処理', label: '砂・効果の処理をすべて切', def: true, apply: () => Object.values(sim).forEach((f) => f()) },
    // ---------------- 描画の機能 ----------------
    { id: 'postFull', group: '描画', label: '後処理を画面の解像度で計算（変更前の方式）', def: true, apply: () => (RUNTIME.postLow = false), same: offIf(() => RUNTIME.postLow, '後処理の低解像度') },
    { id: 'outline', group: '描画', label: '輪郭 切', def: false, apply: () => (LOOK.outlineOn = false), same: offIf(() => LOOK.outlineOn, '輪郭') },
    { id: 'quant', group: '描画', label: '減色・ディザ 切', def: true, apply: () => (LOOK.quantOn = LOOK.ditherOn = false), same: offIf(() => LOOK.quantOn || LOOK.ditherOn, '減色・ディザ') },
    { id: 'bloom', group: '描画', label: 'ブルーム（にじみ）切', def: false, apply: () => (LOOK.bloomOn = false), same: offIf(() => LOOK.bloomOn, 'ブルーム') },
    { id: 'surfel', group: '描画', label: '水草・葉の円盤を描かない', def: true, apply: () => (passOff.surfel = true) },
    { id: 'fxPass', group: '描画', label: '効果（泡・砂煙り・漂う粒）を描かない', def: true, apply: () => (passOff.fx = true) },
    { id: 'alphaPass', group: '描画', label: '半透明（水面・ガラス・光の筋・配管の水）を描かない', def: true, apply: () => (passOff.alpha = true) },
    { id: 'waterLegacy', group: '描画', label: '水面・水中を従来方式で描く', def: false, apply: () => (LOOK.waterScreen = false), same: offIf(() => LOOK.waterScreen, '水面の新方式') },
    { id: 'water', group: '描画', label: '水槽の水面を描かない', def: false, apply: () => waterOff() },
    { id: 'fx0', group: '描画', label: '水中の効果「少ない」（光の筋・漂う粒・花粉・光の輪なし）', def: false, apply: () => (RUNTIME.fx = 0), same: offIf(() => RUNTIME.fx > 0, '水中の効果') },
    { id: 'shafts', group: '描画', label: '光の筋 切', def: false, apply: () => (LOOK.shaftsOn = false), same: offIf(() => LOOK.shaftsOn, '光の筋') },
    { id: 'caustic', group: '描画', label: '光の網（コースティクス）切', def: false, apply: () => (LOOK.causticOn = false), same: offIf(() => LOOK.causticOn, '光の網') },
    { id: 'wave', group: '描画', label: '水面の揺らぎ 切', def: false, apply: () => (LOOK.waveOn = false), same: offIf(() => LOOK.waveOn, '水面の揺らぎ') },
    { id: 'haze', group: '描画', label: '水中の霞 切', def: false, apply: () => (LOOK.hazeOn = false), same: offIf(() => LOOK.hazeOn, '水中の霞') },
    // ---------------- 解像度 ----------------
    // 規模に依存しにくい描画・更新（AquaScale。2026-12-05）：変更前の方式と、部分ごとの効き目
    { id: 'scaleOff', group: '規模・詳細度', label: '区画・視野外・詳細度を切（変更前の方式）', def: true, apply: () => (SCALE.on = false), same: offIf(() => SCALE.on, '新しい方式') },
    { id: 'cullOff', group: '規模・詳細度', label: '視野外を描く（視野外の省略だけ切）', def: false, apply: () => (SCALE.cull = false), same: offIf(() => SCALE.on && SCALE.cull, '視野外の省略') },
    { id: 'lodOff', group: '規模・詳細度', label: '遠くも細かく描く（詳細度だけ切）', def: true, apply: () => (SCALE.lod = false), same: offIf(() => SCALE.on && SCALE.lod, '詳細度') },
    { id: 'lodMore', group: '規模・詳細度', label: '遠くをもっと粗く（自動の画質 2 段と同じ強さ）', def: false, apply: () => (RUNTIME.lodBias *= 2.2) },
    { id: 'field8', group: '規模・詳細度', label: '大規模化：見えない所（部屋の外）に水槽の中身を 8 組', def: false, apply: () => scaleTest(8) },
    { id: 'field8old', group: '規模・詳細度', label: '大規模化：8 組・変更前の方式', def: false, apply: () => { scaleTest(8); SCALE.on = false; } },
    { id: 'simOff', group: '規模・詳細度', label: '生き物の更新を間引かない', def: false, apply: () => (SIM.on = false), same: offIf(() => SIM.on && SIM.near > 0, '更新の間引き') },
    { id: 'px+1', group: '解像度', label: 'ドットを 1 px 大きく（内部解像度を下げる）', def: true, apply: () => (RUNTIME.pixelScale = Math.min(6, RUNTIME.pixelScale + 1)), same: offIf(() => RUNTIME.pixelScale < 6, 'ドットは最大') },
    { id: 'px+2', group: '解像度', label: 'ドットを 2 px 大きく', def: false, apply: () => (RUNTIME.pixelScale = Math.min(6, RUNTIME.pixelScale + 2)), same: offIf(() => RUNTIME.pixelScale < 5, 'ドットは最大') },
    { id: 'px-1', group: '解像度', label: 'ドットを 1 px 小さく（内部解像度を上げる。重くなる）', def: false, apply: () => (RUNTIME.pixelScale = Math.max(1, RUNTIME.pixelScale - 1)), same: offIf(() => RUNTIME.pixelScale > 1, 'ドットは最小') },
    { id: 'dpr1', group: '解像度', label: '画面の解像度の上限 1 倍', def: true, apply: () => (RUNTIME.dprCap = 1), same: offIf(() => Math.min(window.devicePixelRatio || 1, RUNTIME.dprCap) > 1, '画面の倍率は 1') },
    { id: 'surfel60', group: '解像度', label: '水草・葉の円盤の量 0.6', def: false, apply: () => (RUNTIME.surfelDensity = Math.min(RUNTIME.surfelDensity, 0.6)), same: offIf(() => RUNTIME.surfelDensity > 0.6, '円盤の量は 0.6 以下') },
    // ---------------- 描画の上限 ----------------
    { id: 'fps60', group: '描画の上限', label: '60 FPS', def: false, apply: () => (RUNTIME.fpsCap = 60) },
    { id: 'fps24', group: '描画の上限', label: '24 FPS', def: false, apply: () => (RUNTIME.fpsCap = 24) },
    { id: 'fps45', group: '描画の上限', label: '45 FPS', def: false, apply: () => (RUNTIME.fpsCap = 45) },
    { id: 'fps30', group: '描画の上限', label: '30 FPS', def: true, apply: () => (RUNTIME.fpsCap = 30) },
  ];
}

// （loadCases の apply が触る描画の切り替え。runLoadCompare が測る間だけ deps から差し込む）
let passOff: LoadCompareDeps['view']['passOff'] = { surfel: false, fx: false, alpha: false };
let waterOff = () => {};
let scaleTest = (_n: number) => {};

/** 測る組の設定 */
export interface LoadOptions {
  ids: string[];
  warm: number;
  measure: number;
  /** この数の組を測るごとに基準を測り直す（0 = 最初だけ）。最後にも測り直す */
  rebase: number;
}

/** 止める（測っている途中の組は捨てて、設定を元へ戻す） */
export const loadStop = { stop: false, running: false };

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 選んだ組の順番（基準の測り直しを挟む） */
export function loadPlan(o: LoadOptions): LoadCase[] {
  const all = loadCases();
  const base = all[0];
  const pick = all.filter((c) => c.id !== 'base' && o.ids.includes(c.id));
  const plan: LoadCase[] = [base];
  pick.forEach((c, i) => {
    plan.push(c);
    if ((o.rebase > 0 && (i + 1) % o.rebase === 0) || i === pick.length - 1) plan.push(base);
  });
  return plan;
}

/** 比べる（onLine で途中経過）。返り値 = 表（タブ区切り。# の行は説明） */
export async function runLoadCompare(d: LoadCompareDeps, o: LoadOptions, onLine?: (s: string) => void): Promise<string> {
  passOff = d.view.passOff;
  scaleTest = (n) => void d.view.scaleTest?.(n);
  const water = d.view.waterMesh;
  waterOff = () => {
    if (water) water.visible = false;
  };
  // 測る前の値（すべての組が触る値）
  const LK = ['outlineOn', 'ditherOn', 'quantOn', 'bloomOn', 'waterScreen', 'shaftsOn', 'causticOn', 'waveOn', 'hazeOn'] as const;
  const RK = ['postLow', 'pixelScale', 'dprCap', 'surfelDensity', 'fx', 'fpsCap', 'autoQuality', 'lodBias'] as const;
  const SK = ['on', 'cull', 'lod'] as const;
  const keepScale = { s: SK.map((k) => SCALE[k]), sim: SIM.on };
  const keep = {
    flow: SAND_PHYS.flow, stir: STIR_TUNE.on, bubble: AIR_TUNE.bubbleOn, cur: AIR_TUNE.current, erode: FALL_TUNE.erode,
    look: LK.map((k) => LOOK[k]), run: RK.map((k) => RUNTIME[k]), pass: { ...passOff }, water: water?.visible ?? true,
  };
  const restore = (forMeasure: boolean) => {
    SAND_PHYS.flow = keep.flow;
    STIR_TUNE.on = keep.stir;
    AIR_TUNE.bubbleOn = keep.bubble;
    AIR_TUNE.current = keep.cur;
    FALL_TUNE.erode = keep.erode;
    LK.forEach((k, i) => (LOOK[k] = keep.look[i]));
    RK.forEach((k, i) => ((RUNTIME as Record<string, unknown>)[k] = keep.run[i]));
    Object.assign(passOff, keep.pass);
    SK.forEach((k, i) => (SCALE[k] = keepScale.s[i]));
    scaleTest(0);
    SIM.on = keepScale.sim;
    if (water) water.visible = keep.water;
    // 測る間は自動の画質を止める（途中で画質が変わらないように）
    if (forMeasure) RUNTIME.autoQuality = false;
  };
  const plan = loadPlan(o);
  const cv = d.view.renderer.domElement;
  const gpuWhy = d.perf.gpuWhy;
  const head = [
    '条件', 'FPS', 'フレーム平均ms', 'フレーム95%ms', 'フレーム最大ms', 'CPU平均ms', 'CPU95%ms', 'GPU平均ms', 'CPU ms/秒', 'GPU ms/秒', '基準比 フレーム', '基準比 GPU/フレーム', '基準比 CPU ms/秒', '基準比 GPU ms/秒',
    '描画回数', '三角形k', '円盤k', 'パス数', '内部解像度', '出力解像度', '倍率', 'FPS上限', '測定秒', 'サンプル数',
    '地形の作り直し/秒', '作り直しms/秒', '砂を調べた/秒', '砂の処理ms/秒', '砂煙りms', 'エアレーションms', '粒・泡',
  ];
  const meta = [
    `# 負荷の比較 ${new Date().toISOString()}  慣らし ${o.warm} 秒・測る ${o.measure} 秒・端末の倍率 ${window.devicePixelRatio}・画面 ${window.innerWidth}×${window.innerHeight}`,
    `# GPU の時間：${gpuWhy ? `測れない（${gpuWhy}）。フレーム時間の差で比べる` : '測れる（EXT_disjoint_timer_query_webgl2）'}`,
    `# ${navigator.userAgent}`,
  ];
  const rows: string[] = [...meta, head.join('\t')];
  for (const l of rows) onLine?.(l);
  type Res = { label: string; frame: number; gpu: number | null; cpuS: number; gpuS: number | null; base: boolean; group: LoadGroup };
  const res: Res[] = [];
  let lastBase: Res | null = null;
  const pct = (v: number | null, b: number | null | undefined) => (v === null || b === null || b === undefined || b <= 0 ? '-' : `${v >= b ? '+' : ''}${(((v - b) / b) * 100).toFixed(0)}%`);
  loadStop.stop = false;
  loadStop.running = true;
  d.quiet?.(true);
  try {
    for (const c of plan) {
      if (loadStop.stop) break;
      restore(true);
      const why = c.same?.() ?? null;
      if (why) {
        const row = `${c.label}\t—（${why}。比べない）`;
        rows.push(row);
        onLine?.(row);
        continue;
      }
      c.apply();
      d.applyRender();
      await wait(o.warm * 1000);
      if (loadStop.stop) break;
      const g0 = d.dig(), s0 = { checks: SAND_STATS.flowChecks, ms: SAND_STATS.flowMs };
      let stirMs = 0, airMs = 0, calls = 0, tris = 0, surf = 0, n = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < o.measure * 1000 && !loadStop.stop) {
        await wait(250);
        stirMs += STIR_STATS.lastMs;
        airMs += AIR_STATS.logicMs + AIR_STATS.viewMs;
        calls += d.draw.calls;
        tris += d.draw.tris;
        surf += d.view.stats.surfels;
        n++;
      }
      if (loadStop.stop) break;
      const sec = (performance.now() - t0) / 1000;
      const s = d.perf.summary(o.measure);
      const g1 = d.dig();
      const ex = d.extra?.() ?? {};
      const N = Math.max(1, n);
      const cpuS = s.cpuAvg * s.fps, gpuS = s.gpuAvg === null ? null : s.gpuAvg * s.fps;
      const isBase = c.id === 'base';
      const B = isBase ? null : lastBase;
      const label = isBase && lastBase ? '今の設定（基準・測り直し）' : c.label;
      const row = [
        label, s.fps.toFixed(1), s.frameAvg.toFixed(2), s.frameP95.toFixed(1), s.frameMax.toFixed(1), s.cpuAvg.toFixed(2), s.cpuP95.toFixed(2), s.gpuAvg === null ? '-' : s.gpuAvg.toFixed(2),
        cpuS.toFixed(0), gpuS === null ? '-' : gpuS.toFixed(0),
        pct(s.frameAvg, B?.frame), pct(s.gpuAvg, B?.gpu), pct(cpuS, B?.cpuS), pct(gpuS, B?.gpuS),
        (calls / N).toFixed(0), (tris / N / 1000).toFixed(0), (surf / N / 1000).toFixed(0), String(d.view.stats.passes),
        `${d.view.pipeline.lowW}×${d.view.pipeline.lowH}`, `${cv.width}×${cv.height}`, `${d.view.renderer.getPixelRatio().toFixed(2)}/${window.devicePixelRatio}`, String(d.fpsCap() || '制限なし'),
        sec.toFixed(1), String(s.samples),
        ((g1.batches - g0.batches) / sec).toFixed(2), ((g1.totalMs - g0.totalMs) / sec).toFixed(2),
        ((SAND_STATS.flowChecks - s0.checks) / sec).toFixed(1), ((SAND_STATS.flowMs - s0.ms) / sec).toFixed(2),
        (stirMs / N).toFixed(3), (airMs / N).toFixed(3),
        Object.entries(ex).map(([k, v]) => `${k} ${v}`).join(' '),
      ].join('\t');
      const r: Res = { label, frame: s.frameAvg, gpu: s.gpuAvg, cpuS, gpuS, base: isBase, group: c.group };
      res.push(r);
      if (isBase) lastBase = r;
      rows.push(row);
      onLine?.(row);
    }
  } finally {
    restore(false);
    d.applyRender();
    d.quiet?.(false);
    loadStop.running = false;
  }
  // まとめ：基準との差が大きい順（GPU が測れれば GPU ms/秒、測れなければフレーム時間）。基準の測り直しの揺れも出す
  const bases = res.filter((r) => r.base);
  const tail: string[] = [];
  if (loadStop.stop) tail.push('# 途中で止めました（設定は元へ戻しました）');
  if (bases.length > 1) {
    const f = bases.map((b) => b.frame);
    tail.push(`# 基準の揺れ：フレーム平均 ${Math.min(...f).toFixed(2)}〜${Math.max(...f).toFixed(2)} ms（測り直しの差より小さい差は誤差の内）`);
  }
  let prev: Res | null = null;
  const diffs: { label: string; d: number }[] = [];
  for (const r of res) {
    if (r.base) prev = r;
    else if (prev) {
      // 描画の機能・解像度：1 フレームの GPU の時間（測れなければフレーム時間）で比べる（FPS の揺れで 1 秒あたりの値は動くので）。
      // 描画の上限：フレーム時間が伸びるのが当たり前なので、1 秒あたりの GPU（測れなければ CPU）の時間で比べる
      const gpuOk = !gpuWhy && r.gpu !== null && prev.gpu !== null && r.gpuS !== null && prev.gpuS !== null;
      const ratio = (x: number, y: number) => (x - y) / Math.max(1e-6, y);
      const v = r.group === '描画の上限' ? (gpuOk ? ratio(r.gpuS!, prev.gpuS!) : ratio(r.cpuS, prev.cpuS)) : gpuOk ? ratio(r.gpu!, prev.gpu!) : ratio(r.frame, prev.frame);
      diffs.push({ label: r.label, d: v });
    }
  }
  if (diffs.length) {
    diffs.sort((a, b) => a.d - b.d);
    tail.push(`# 軽くなった順（基準比。${gpuWhy ? 'フレーム時間・描画の上限は CPU ms/秒' : 'GPU/フレーム・描画の上限は GPU ms/秒'}）：${diffs.map((x) => `${x.label} ${x.d >= 0 ? '+' : ''}${(x.d * 100).toFixed(0)}%`).join(' / ')}`);
  }
  for (const l of tail) {
    rows.push(l);
    onLine?.(l);
  }
  return rows.join('\n');
}
