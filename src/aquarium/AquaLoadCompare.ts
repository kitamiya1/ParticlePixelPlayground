// 負荷の比較（2026-12-05。開発用設定ボード「テスト」→「負荷の比較」）：砂の流れ・砂煙り・エアレーション・滝の侵食を 1 つずつ切り、
// 同じ場所・同じ視点・同じ設定で、慣らし（warm 秒）の後に measure 秒ずつ測る。カメラ・カニは動かさない（操作しないで待つ）。
// 平均だけでなく、フレームの 95 % 値・最大、地形の作り直しの回数・時間、砂の調べた数、粒の数を並べる。測り終えたら設定を元へ戻す。
// PC の結果だけでスマホの発熱は判断しない（実機の比較は同じ手順をスマホで行う）。

import type { PerfMonitor } from '../dev/PerfMonitor';
import { AIR_STATS, AIR_TUNE } from './AquaAir';
import { FALL_TUNE } from './AquaFall';
import { SAND_PHYS, SAND_STATS } from './AquaSand';
import { STIR_STATS, STIR_TUNE } from './AquaStir';

export interface LoadCompareDeps {
  perf: PerfMonitor;
  /** 地形の区画の作り直し（AquariumDigFx.stats） */
  dig: () => { batches: number; rebuilds: number; totalMs: number };
  /** 泡の数・砂煙りの粒の数など（表示用） */
  extra?: () => Record<string, number>;
}

interface Case {
  label: string;
  apply: () => void;
}

/** 比べる組（切る物を 1 つずつ。最後は全部） */
function cases(): Case[] {
  const off = {
    flow: () => (SAND_PHYS.flow = 0),
    stir: () => (STIR_TUNE.on = 0),
    air: () => {
      AIR_TUNE.bubbleOn = 0;
      AIR_TUNE.current = 0;
    },
    fall: () => (FALL_TUNE.erode = 0),
  };
  return [
    { label: 'すべて入（今の設定）', apply: () => {} },
    { label: '砂の流れ 切', apply: off.flow },
    { label: '砂煙り・濁り 切', apply: off.stir },
    { label: 'エアレーション（泡・水流）切', apply: off.air },
    { label: '滝の侵食 切', apply: off.fall },
    { label: 'すべて切', apply: () => Object.values(off).forEach((f) => f()) },
  ];
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 比べる（onLine で途中経過）。返り値 = 表（タブ区切り） */
export async function runLoadCompare(d: LoadCompareDeps, warm = 3, measure = 5, onLine?: (s: string) => void): Promise<string> {
  const keep = { flow: SAND_PHYS.flow, stir: STIR_TUNE.on, bubble: AIR_TUNE.bubbleOn, cur: AIR_TUNE.current, erode: FALL_TUNE.erode };
  const restore = () => {
    SAND_PHYS.flow = keep.flow;
    STIR_TUNE.on = keep.stir;
    AIR_TUNE.bubbleOn = keep.bubble;
    AIR_TUNE.current = keep.cur;
    FALL_TUNE.erode = keep.erode;
  };
  const head = ['条件', 'FPS', 'フレーム平均ms', 'フレーム95%ms', 'フレーム最大ms', 'CPU平均ms', 'CPU95%ms', 'GPU平均ms', '地形の作り直し/秒', '作り直しms/秒', '砂を調べた/秒', '砂の処理ms/秒', '砂煙りms', 'エアレーションms', '粒・泡'];
  const rows: string[] = [head.join('\t')];
  onLine?.(rows[0]);
  try {
    for (const c of cases()) {
      restore();
      c.apply();
      await wait(warm * 1000);
      const g0 = d.dig(), s0 = { checks: SAND_STATS.flowChecks, ms: SAND_STATS.flowMs };
      let stirMs = 0, airMs = 0, n = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < measure * 1000) {
        await wait(250);
        stirMs += STIR_STATS.lastMs;
        airMs += AIR_STATS.logicMs + AIR_STATS.viewMs;
        n++;
      }
      const sec = (performance.now() - t0) / 1000;
      const s = d.perf.summary(measure);
      const g1 = d.dig();
      const ex = d.extra?.() ?? {};
      const row = [
        c.label, s.fps.toFixed(1), s.frameAvg.toFixed(2), s.frameP95.toFixed(1), s.frameMax.toFixed(1), s.cpuAvg.toFixed(2), s.cpuP95.toFixed(2), s.gpuAvg === null ? '-' : s.gpuAvg.toFixed(2),
        ((g1.batches - g0.batches) / sec).toFixed(2), ((g1.totalMs - g0.totalMs) / sec).toFixed(2),
        ((SAND_STATS.flowChecks - s0.checks) / sec).toFixed(1), ((SAND_STATS.flowMs - s0.ms) / sec).toFixed(2),
        (stirMs / Math.max(1, n)).toFixed(3), (airMs / Math.max(1, n)).toFixed(3),
        Object.entries(ex).map(([k, v]) => `${k} ${v}`).join(' '),
      ].join('\t');
      rows.push(row);
      onLine?.(row);
    }
  } finally {
    restore();
  }
  return rows.join('\n');
}
