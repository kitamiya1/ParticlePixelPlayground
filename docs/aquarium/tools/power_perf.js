// 画質の段階ごとの性能の比較（Playwright の browser_run_code_unsafe の filename で実行）。2026-11-29。
// スマホ相当（390×844・画素倍率 3・タッチ・CPU 4 倍遅く）と PC（1280×800）で、開発用設定ボードの性能の記録（PerfMonitor.record）を
// 8 秒ずつ取る。GPU の時間は PC の GPU で測った値（EXT_disjoint_timer_query_webgl2。iPhone では取れない）なので、段階どうしの比べに使う。
//   before   = 変更前と同じ描画の設定（画面の解像度は端末いっぱい・描画の上限なし・小石 100%・効果すべて・間引きなし・自動で下げない）
//   high / standard / power = 表示の設定の「画質と電力」の 3 段階（小石は 20%）
// 結果：段階ごとの FPS・フレーム時間・CPU / GPU の時間・描画の回数・三角形の数・画面の解像度。
async (page) => {
  const host = (globalThis.__over ?? {}).host ?? 'http://localhost:5173';
  const sec = (globalThis.__over ?? {}).sec ?? 8;
  const browser = page.context().browser();
  const out = {};
  const devices = [
    ['sp', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }, 4],
    ['pc', { viewport: { width: 1280, height: 800 } }, 1],
  ];
  const before = { 'render.dprCap': 3, 'render.fpsCap': 0, 'scene.pebbleDensity': 1, 'render.surfelDensity': 1, 'render.fx': 2, 'render.particles': 1, 'render.lifeLod': 0, 'render.autoQuality': 0 };
  for (const [dev, opt, rate] of devices) {
    const ctx = await browser.newContext(opt);
    const p = await ctx.newPage();
    await p.goto(`${host}/aquarium.html?nosave&dev&${Date.now()}`, { timeout: 120000 });
    await p.waitForFunction(() => window.__aqua && window.__aqua.bootMs > 0, null, { timeout: 240000 });
    await p.evaluate(() => {
      window.__aqua.help?.close?.();
      window.__aqua.board?.setState('min');
    });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    for (const name of ['before', 'high', 'standard', 'power']) {
      await p.evaluate(({ name, before }) => {
        const a = window.__aqua;
        a.dev.resetAll();
        if (name === 'before') a.dev.setMany(before, 'before');
        else a.uiPrefs.set({ quality: name });
        a.autoQ.level = 0;
        a.applyRender();
      }, { name, before });
      await p.waitForTimeout(2500);
      out[`${dev}-${name}`] = await p.evaluate(async (sec) => {
        const a = window.__aqua;
        const r = await a.perf.record(sec, {});
        const c = a.view.renderer.domElement;
        const s = r.summary;
        return {
          fps: s.fps, frameAvg: s.frameAvg, frameP95: s.frameP95, cpuAvg: s.cpuAvg, gpuAvg: s.gpuAvg,
          calls: a.drawStats.calls, trisK: Math.round(a.drawStats.tris / 1000), canvas: `${c.width}x${c.height}`, low: `${a.view.pipeline.lowW}x${a.view.pipeline.lowH}`,
          pebbles: a.decor.count - a.decor.stats.thinned, autoLevel: a.autoQ.level,
          // 1 秒あたりに描く画面の画素（後処理）・三角形（百万）
          mpixPerSec: +((c.width * c.height * s.fps) / 1e6).toFixed(1), mtrisPerSec: +((a.drawStats.tris * s.fps) / 1e6).toFixed(1),
        };
      }, sec);
    }
    await ctx.close();
  }
  return out;
}
