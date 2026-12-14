// 性能の計測（開発用設定ボードの「性能」「記録」）。ゲームに依存しない。
// - frame(フレームの間隔, CPU の処理時間) を毎フレーム受け取り、直近の FPS・フレーム時間（平均・95%・最大）・CPU の時間を出す。
// - GPU の処理時間は、WebGL2 の EXT_disjoint_timer_query_webgl2 がある環境だけ測る（iPhone の Safari・WebView には無い）。
//   無い環境では null（推測した値は出さない）。端末の温度・GPU の使用率はブラウザから取れないので扱わない。
// - record(秒)：一定時間の記録（毎フレームの値と 1 秒ごとのまとめ）を JSON にする（スマホの実機で設定ごとに比べる）。

export interface FrameExtra {
  calls?: number;
  tris?: number;
  points?: number;
  [k: string]: number | undefined;
}

export interface PerfSummary {
  fps: number;
  frameAvg: number;
  frameP95: number;
  frameP99: number;
  over25: number;
  over40: number;
  frameMax: number;
  cpuAvg: number;
  cpuP95: number;
  /** GPU の時間（ms。測れない環境は null） */
  gpuAvg: number | null;
  gpuSupported: boolean;
  samples: number;
}

export interface PerfRecord {
  format: 'ppp-perf-record';
  version: 1;
  startedAt: string;
  seconds: number;
  meta: Record<string, unknown>;
  summary: PerfSummary;
  perSecond: { t: number; fps: number; frameAvg: number; frameMax: number; cpuAvg: number; gpuAvg: number | null; calls: number; tris: number }[];
  frames: { t: number; dt: number; cpu: number; gpu: number | null }[];
}

const RING = 720;

export class PerfMonitor {
  private readonly dt = new Float32Array(RING);
  private readonly cpu = new Float32Array(RING);
  private readonly gpu = new Float32Array(RING).fill(-1);
  private readonly tAt = new Float64Array(RING);
  private n = 0;
  private head = 0;
  readonly gpuTimer: GpuTimer | null;
  /** GPU の時間を測れない理由（測れるなら ''）。表示用 */
  readonly gpuWhy: string;
  last: FrameExtra = {};
  private rec: { t0: number; until: number; seconds: number; meta: Record<string, unknown>; frames: PerfRecord['frames']; sec: { t: number; dt: number[]; cpu: number[]; gpu: number[]; calls: number; tris: number }[]; done: (r: PerfRecord) => void } | null = null;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext | null) {
    this.gpuTimer = gl ? GpuTimer.create(gl) : null;
    this.gpuWhy = this.gpuTimer ? '' : gpuTimerWhy(gl);
  }

  get recording(): { elapsed: number; seconds: number } | null {
    return this.rec ? { elapsed: (performance.now() - this.rec.t0) / 1000, seconds: this.rec.seconds } : null;
  }

  /** 1 フレーム分（dtMs = 前のフレームからの間隔、cpuMs = このフレームの処理の時間） */
  frame(dtMs: number, cpuMs: number, extra: FrameExtra = {}) {
    const g = this.gpuTimer?.poll() ?? null;
    const i = this.head;
    this.dt[i] = dtMs;
    this.cpu[i] = cpuMs;
    this.tAt[i] = performance.now();
    // GPU の結果は数フレーム遅れて届く：届いた分を最新のフレームの値として入れる
    this.gpu[i] = g ?? -1;
    this.head = (i + 1) % RING;
    this.n = Math.min(RING, this.n + 1);
    this.last = extra;
    const R = this.rec;
    if (R) {
      const t = (performance.now() - R.t0) / 1000;
      R.frames.push({ t: +t.toFixed(4), dt: +dtMs.toFixed(2), cpu: +cpuMs.toFixed(2), gpu: g === null ? null : +g.toFixed(2) });
      const s = Math.floor(t);
      let b = R.sec[R.sec.length - 1];
      if (!b || b.t !== s) R.sec.push((b = { t: s, dt: [], cpu: [], gpu: [], calls: 0, tris: 0 }));
      b.dt.push(dtMs);
      b.cpu.push(cpuMs);
      if (g !== null) b.gpu.push(g);
      b.calls = Math.max(b.calls, extra.calls ?? 0);
      b.tris = Math.max(b.tris, extra.tris ?? 0);
      if (performance.now() >= R.until) this.finish();
    }
  }

  /** 自動画質は毎フレーム平均だけを使う。記録用の配列の生成・95%点のソートを省く。 */
  frameAverage(sec: number, minSamples: number) {
    const since = performance.now() - sec * 1000;
    let total = 0, k = 0;
    for (; k < this.n; k++) {
      const i = (this.head - 1 - k + RING) % RING;
      if (this.tAt[i] < since) break;
      total += this.dt[i];
    }
    return k >= minSamples ? total / k : null;
  }

  /** 直近 sec 秒のまとめ */
  summary(sec = 2): PerfSummary {
    const now = performance.now();
    const dts: number[] = [], cpus: number[] = [], gpus: number[] = [];
    for (let k = 0; k < this.n; k++) {
      const i = (this.head - 1 - k + RING) % RING;
      if (now - this.tAt[i] > sec * 1000) break;
      dts.push(this.dt[i]);
      cpus.push(this.cpu[i]);
      if (this.gpu[i] >= 0) gpus.push(this.gpu[i]);
    }
    return summarize(dts, cpus, gpus, this.gpuTimer !== null);
  }

  /** 一定時間の記録を始める（終わったら resolve）。meta = 設定・端末の情報 */
  record(seconds: number, meta: Record<string, unknown>): Promise<PerfRecord> {
    if (this.rec) this.finish();
    return new Promise((resolve) => {
      const t0 = performance.now();
      this.rec = { t0, until: t0 + seconds * 1000, seconds, meta, frames: [], sec: [], done: resolve };
    });
  }

  cancel() {
    if (this.rec) this.finish();
  }

  private finish() {
    const R = this.rec!;
    this.rec = null;
    const all = R.frames;
    const out: PerfRecord = {
      format: 'ppp-perf-record',
      version: 1,
      startedAt: new Date(Date.now() - (performance.now() - R.t0)).toISOString(),
      seconds: +((performance.now() - R.t0) / 1000).toFixed(2),
      meta: R.meta,
      summary: summarize(all.map((f) => f.dt), all.map((f) => f.cpu), all.flatMap((f) => (f.gpu === null ? [] : [f.gpu])), this.gpuTimer !== null),
      perSecond: R.sec.map((b) => {
        const s = summarize(b.dt, b.cpu, b.gpu, this.gpuTimer !== null);
        return { t: b.t, fps: s.fps, frameAvg: s.frameAvg, frameMax: s.frameMax, cpuAvg: s.cpuAvg, gpuAvg: s.gpuAvg, calls: b.calls, tris: b.tris };
      }),
      frames: all,
    };
    R.done(out);
  }
}

/**
 * GPU の時間を測れない理由。iPhone・iPad の Safari と WebView（WKWebView。アプリ版も同じ）は、WebGL の時間計測の拡張
 * （EXT_disjoint_timer_query_webgl2）を提供していない（細かい時間の計測を悪用されないよう WebKit が出していない）。
 * そのため GPU の時間は「-」になる。代わりの値（フレーム時間 − CPU 時間など）は GPU の時間ではないので出さない
 */
export function gpuTimerWhy(gl: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  if (!gl) return 'WebGL の描画がまだ無い';
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return 'WebGL2 でない（時間計測の拡張は WebGL2 だけ）';
  const exts = gl.getSupportedExtensions() ?? [];
  if (!exts.includes('EXT_disjoint_timer_query_webgl2')) {
    const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
    return `このブラウザに時間計測の拡張（EXT_disjoint_timer_query_webgl2）が無い${webkit ? '（Safari・iOS の WebView は提供していない）' : ''}`;
  }
  return '拡張はあるが使えない';
}

function summarize(dts: number[], cpus: number[], gpus: number[], gpuSupported: boolean): PerfSummary {
  const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const sorted = [...dts].sort((x,y) => x-y);
  const percentile = (a: number[], p: number) => a[Math.floor(a.length*p)] ?? 0;
  const fa = avg(dts);
  const r = (v: number) => +v.toFixed(2);
  return {
    fps: fa > 0 ? r(1000 / fa) : 0,
    frameAvg: r(fa),
    frameP95: r(percentile(sorted,.95)),
    frameP99: r(percentile(sorted,.99)),
    over25: dts.filter(t=>t>25).length,
    over40: dts.filter(t=>t>40).length,
    frameMax: r(dts.length ? Math.max(...dts) : 0),
    cpuAvg: r(avg(cpus)),
    cpuP95: r(percentile([...cpus].sort((x,y)=>x-y),.95)),
    gpuAvg: gpus.length ? r(avg(gpus)) : null,
    gpuSupported,
    samples: dts.length,
  };
}

/**
 * GPU の処理時間（WebGL2 + EXT_disjoint_timer_query_webgl2）。begin / end で 1 フレームの描画命令を囲む。結果は数フレーム後に poll で読む。
 * 拡張が無い・結果が乱れた（disjoint）ときは値を出さない
 */
export class GpuTimer {
  private readonly pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  enabled = false;

  private constructor(private readonly gl: WebGL2RenderingContext, private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }) {}

  static create(gl: WebGLRenderingContext | WebGL2RenderingContext): GpuTimer | null {
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return null;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    return ext ? new GpuTimer(gl, ext) : null;
  }

  begin() {
    if (!this.enabled || this.active || this.pending.length > 4) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** 届いた結果（ms）。無ければ null */
  poll(): number | null {
    const gl = this.gl;
    let out: number | null = null;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
      gl.deleteQuery(q);
      this.pending.shift();
      if (!disjoint) out = ns / 1e6;
    }
    return out;
  }
}
