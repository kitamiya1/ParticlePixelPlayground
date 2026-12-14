import * as THREE from 'three';
import { COMPARE, methodName } from './AquaRenderCompare';
import { STIR_TUNE, type StirEvent } from './AquaStir';
import { SILT_METHODS } from './AquaSiltCompare';
import { RUNTIME } from './AquaTune';
import type { AquariumRenderer } from './AquariumRenderer';
import type { DevParams } from '../dev/DevParams';
import type { PerfMonitor, PerfRecord } from '../dev/PerfMonitor';
import { saveTextFile } from './AquaPlatform';

export class AquaCompareBoard {
  private root: HTMLElement | null = null;
  private status = '';
  private event: StirEvent | null = null;
  private cancelled = false;
  running = false;
  results: PerfRecord[] = [];
  private readonly badge = document.createElement('div');

  constructor(private view: AquariumRenderer, private P: DevParams, private perf: PerfMonitor,
    private source: () => StirEvent, private freeze: { get(): boolean; set(v: boolean): void }, private applyRender: () => void) {
    this.badge.id = 'aqua-compare-label';
    this.badge.setAttribute('aria-live', 'off');
    document.body.appendChild(this.badge);
  }

  mount(el: HTMLElement) {
    this.root = el;
    el.innerHTML = `<p>地形の描画比較。生き物・水草の変形・部屋の外殻・透明物は共通。Eは水草を三角形の面、Fは円盤で描画します。</p>
      <div class="ac-controls"></div>
      <p class="db-meta">左右は同じ全画面視野を中央で分割。性能欄のFPS・CPU・GPUは左右の合計です。方式単独の差は下の静止計測で比べます。</p>
      <div class="db-bar"><button data-ac="source">再現位置を現在地に</button><button data-ac="replay">同じ攪拌を再生</button><button data-ac="stop">再生終了</button></div>
      <p class="db-meta">再生：固定seed 73・強さ1・半径0.5m・0.25秒間隔×8回。地形は変更しません。粒径・密度・拡散・寿命は「調整 → 砂煙り・濁り」。保存・復元は既存のプリセット／入出力を使えます。</p>
      <div class="db-bar"><button data-ac="measure">静止条件で左右を各5秒計測</button><button data-ac="cancel">計測中止</button><button data-ac="export">結果JSON</button></div>
      <p class="ac-status" role="status"></p><pre class="ac-metrics"></pre>
      <p class="db-meta">A〜D：同じ地形の表面サンプル（区画上限は調整可）。Bは実Spark・深度書込あり。透明な重なり／近距離の穴／地形の透かしに制限。局所フォグは楕円体の光路長近似で、内部の遮蔽物との交差は硬めです。標準方式は未変更。</p>`;
    const controls = el.querySelector<HTMLElement>('.ac-controls')!;
    for (const [id, label, values] of [
      ['compare.method','単独・左の地形',Array.from({length:6},(_,i)=>methodName(i))],
      ['stir.method','単独・左の砂煙り',SILT_METHODS],
      ['compare.split','表示',['単独','左右比較']],
      ['compare.right','右の地形',Array.from({length:6},(_,i)=>methodName(i))],
      ['compare.siltRight','右の砂煙り',SILT_METHODS],
    ] as const) {
      const row = document.createElement('label'); row.textContent = label;
      const select = document.createElement('select'); select.dataset.param = id;
      values.forEach((name,i) => select.add(new Option(name,String(i))));
      select.addEventListener('change', () => this.P.set(id,Number(select.value)));
      row.appendChild(select); controls.appendChild(row);
    }
    el.querySelector('[data-ac=source]')!.addEventListener('click',()=> { this.event = this.source(); this.replay(); });
    el.querySelector('[data-ac=replay]')!.addEventListener('click',()=>this.replay());
    el.querySelector('[data-ac=stop]')!.addEventListener('click',()=>this.view.siltFx.stopReplay());
    el.querySelector('[data-ac=measure]')!.addEventListener('click',()=>void this.measure());
    el.querySelector('[data-ac=cancel]')!.addEventListener('click',()=> { this.cancelled = true; if (this.running) this.perf.cancel(); });
    el.querySelector('[data-ac=export]')!.addEventListener('click',()=> {
      if (this.results.length) void saveTextFile(JSON.stringify({ format:'aqua-render-comparison',version:1,results:this.results },null,2),'aquarium-comparison.json');
    });
    this.tick();
  }

  replay() {
    this.event ??= this.source();
    this.view.siltFx.replay(this.event);
    this.status = `同じ攪拌を再生（${this.event.x.toFixed(2)}, ${this.event.y.toFixed(2)}, ${this.event.z.toFixed(2)}）`;
    this.tick();
  }

  updateBadge() {
    if (this.badge.hidden === !!COMPARE.split) this.badge.hidden = !COMPARE.split;
    if (!COMPARE.split) return;
    const label = `左 ${methodName(COMPARE.method)} / ${SILT_METHODS[STIR_TUNE.method]}　│　右 ${methodName(COMPARE.right)} / ${SILT_METHODS[COMPARE.siltRight]}`;
    if (this.badge.textContent !== label) this.badge.textContent = label;
  }

  tick() {
    const stats = this.view.compareStats;
    if (!this.root?.getClientRects().length) return;
    const values: Record<string,number> = { 'compare.method':COMPARE.method,'compare.split':COMPARE.split,'compare.right':COMPARE.right,'compare.siltRight':COMPARE.siltRight,'stir.method':STIR_TUNE.method };
    for (const select of this.root.querySelectorAll<HTMLSelectElement>('select')) { select.value = String(values[select.dataset.param!]); select.disabled = this.running; }
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('button')) b.disabled = b.dataset.ac === 'cancel' ? !this.running : this.running || b.dataset.ac === 'export' && !this.results.length;
    this.root.querySelector('.ac-status')!.textContent = this.status || (this.view.comparison.stats.error ? `方式Bを準備できません：${this.view.comparison.stats.error}` : '標準 F＋柔らかい半透明。候補を選んで比較してください。');
    this.root.querySelector('.ac-metrics')!.textContent = stats.map((s,i)=>`${i ? '右' : COMPARE.split ? '左' : '単独'} ${methodName(s.method)} / ${SILT_METHODS[s.silt]}\nCPU描画 ${s.cpu.toFixed(2)}ms・${s.calls} draw\n${s.tris.toLocaleString()} tris・${s.points} points\n地形 ${s.converted}区画 / ${s.samples.toLocaleString()} samples${s.ready ? '' : '（準備中・共通描画を表示）'}`).join('\n\n') +
      (this.results.length ? '\n\n静止計測（準備時間を除外）\n' + this.results.map(r=>`${r.meta.label}: ${r.summary.fps.toFixed(1)} FPS\nCPU ${r.summary.cpuAvg.toFixed(2)}ms / GPU ${r.summary.gpuAvg === null ? '計測非対応' : r.summary.gpuAvg.toFixed(2) + 'ms'}`).join('\n') : '');
  }

  async measure() {
    if (this.running || this.perf.recording) return;
    this.running = true; this.cancelled = false; this.results = [];
    const keep = { compare:{...COMPARE}, silt:STIR_TUNE.method, auto:RUNTIME.autoQuality, frozen:this.freeze.get(), pose:this.view.debugPose };
    const methods = [[COMPARE.method,STIR_TUNE.method],[COMPARE.right,COMPARE.siltRight]];
    const pose = this.view.camera, target = new THREE.Vector3();
    pose.getWorldDirection(target).add(pose.position);
    this.event ??= this.source();
    try {
      this.freeze.set(true); RUNTIME.autoQuality = false; this.applyRender();
      this.view.debugPose = { pos:pose.position.toArray(), target:target.toArray() };
      COMPARE.split = 0;
      const wait = async (ms:number) => { const end=performance.now()+ms; while (performance.now()<end && !this.cancelled) await new Promise(requestAnimationFrame); };
      for (const [method,silt] of methods) {
        if (this.cancelled) break;
        COMPARE.method=method; STIR_TUNE.method=silt;
        this.status=`準備：${methodName(method)} / ${SILT_METHODS[silt]}（ゲームを一時停止）`; this.tick();
        this.view.siltFx.replay(this.event);
        this.view.siltFx.update(0.8,pose.position.toArray(),null);
        await wait(1500);
        const deadline=performance.now()+15000;
        while (!this.cancelled && (!this.view.comparison.stats.ready || this.view.comparison.busy) && performance.now()<deadline) await wait(100);
        if (!this.view.comparison.stats.ready || this.view.comparison.busy || this.view.comparison.stats.error) throw new Error('方式の準備が完了しませんでした');
        if (this.cancelled) break;
        this.status=`計測：${methodName(method)} / ${SILT_METHODS[silt]}（5秒）`; this.tick();
        const record=await this.perf.record(5,{ label:`${methodName(method)} / ${SILT_METHODS[silt]}`, scope:'静止地形・共通アニメ層、砂煙り age=0.8秒', method,silt,seed:73,event:this.event,
          settings:this.P.exportJson(), compare:{...COMPARE}, stir:{...STIR_TUNE}, resolution:[this.view.pipeline.lowW,this.view.pipeline.lowH], camera:this.view.debugPose, userAgent:navigator.userAgent, gpuWhy:this.perf.gpuWhy, draw:{...this.view.compareStats[0]} });
        if (!this.cancelled) this.results.push(record);
      }
      this.status=this.cancelled ? '計測を中止し、設定と進行を復元しました' : '同一の静止条件で計測完了。設定と進行を復元しました';
    } catch(e) { this.status=`計測停止：${String(e)}`; }
    finally {
      Object.assign(COMPARE,keep.compare); STIR_TUNE.method=keep.silt;
      RUNTIME.autoQuality=keep.auto; this.freeze.set(keep.frozen); this.view.debugPose=keep.pose;
      this.view.siltFx.stopReplay(); this.applyRender(); this.running=false; this.tick();
    }
  }
}
