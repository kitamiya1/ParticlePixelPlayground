// 開発用設定ボード・ハサミの見た目・一人称・HUD の配置の編集の撮影（Playwright の browser_run_code_unsafe の filename で実行）。2026-11-29。
// 画像は globalThis.__over?.dir（既定 docs/aquarium/dev-board）へ。既にある画像は上書きしない（out_guard.js）。
//   claw-legacy-open / claw-open / claw-shut / claw-hold … 集中モードで鋏の形（変更前の開き 0.62 rad と、いまの 0.95 rad・閉じきり・積み木を挟んで太さで止まる）
//   fp-hold                                             … 一人称（カニの目線）で積み木を挟んでいる
//   sp-board-tune / sp-board-perf / sp-board-rec          … スマホ縦：ボードの調整・性能・記録
//   sp-hud-edit / sp-focus-fp                            … スマホ縦：集中モードの配置の編集・一人称の集中モード
//   spl-focus                                            … スマホ横：集中モード（たたいて切り替え・挟んでいる印）
async (page) => {
  const O = Object.assign({ host: 'http://localhost:5173', dir: 'D:/AI-Projects/ParticlePixelPlayground/docs/aquarium/dev-board' }, globalThis.__over ?? {});
  const shotPath = (0, eval)(await (await fetch(`${O.host}/docs/aquarium/tools/out_guard.js`)).text())(O);
  const browser = page.context().browser();
  const out = {};
  const open = async (p) => {
    await p.goto(`${O.host}/aquarium.html?nosave&dev&${Date.now()}`, { timeout: 120000 });
    await p.waitForFunction(() => window.__aqua && window.__aqua.bootMs > 0, null, { timeout: 240000 });
    await p.evaluate(async (h) => {
      for (const f of ['focus_helpers.js']) await fetch(`${h}/docs/aquarium/tools/${f}?${Date.now()}`).then((r) => r.text()).then(eval);
      window.__aqua.help?.close?.();
      document.getElementById('help')?.classList.remove('show');
    }, O.host);
  };
  const shot = async (p, name) => p.screenshot({ path: await shotPath(`${O.dir}/${name}.jpg`), type: 'jpeg', quality: 88 });
  const live = async (p, ms) => {
    await p.evaluate(() => (window.__aqua.freeze = false));
    await p.waitForTimeout(ms);
  };
  // ---------------- PC：鋏の形 ----------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    await open(p);
    await p.evaluate(() => window.__aqua.board?.setState('min'));
    const setup = (legacy) => p.evaluate((legacy) => {
      const a = window.__aqua, X = window.__focus;
      a.dev.applyBuiltin(legacy ? 'legacy' : 'snappy');
      X.setup();
      // （鋏の形が大きく見える一人称で撮る）
      a.uiPrefs.set({ focusCam: 'fp' });
      X.lift('R', 0.04, 30);
      X.lift('L', 0.04, 30);
      X.run(40);
    }, legacy);
    await setup(true);
    await live(p, 600);
    await shot(p, 'claw-legacy-open');
    await setup(false);
    await live(p, 600);
    await shot(p, 'claw-open');
    await p.evaluate(() => {
      const X = window.__focus;
      X.ctl('R', { close: 1 });
      X.ctl('L', { close: 1 });
      X.run(20);
    });
    await live(p, 400);
    await shot(p, 'claw-shut');
    out.hold = await p.evaluate(() => {
      const a = window.__aqua, X = window.__focus;
      X.release();
      X.setup();
      const B = X.blocks('block')[0];
      a.uiPrefs.set({ focusCam: 'work' });
      const g = X.grab('R', B, { squeeze: 1 });
      X.lift('R', 0.05, 30);
      a.uiPrefs.set({ focusCam: 'fp' });
      X.run(30);
      return g.ok;
    });
    await live(p, 1200);
    await shot(p, 'fp-hold');
    // 作業を見下ろすカメラ（いままでの集中モードの視点）
    await p.evaluate(() => {
      const a = window.__aqua;
      a.uiPrefs.set({ focusCam: 'work' });
      a.camera.adventure.zoom = 1.3;
      a.camera.adventure.pitch = 0.8;
    });
    await live(p, 1200);
    await shot(p, 'claw-hold');
    out.fp = await p.evaluate(() => ({ fpW: window.__aqua.camera.fpW, near: window.__aqua.view.near, hide: window.__aqua.view.hideBody }));
    await p.evaluate(() => window.__aqua.uiPrefs.set({ focusCam: 'work' }));
    await ctx.close();
  }
  // ---------------- スマホ縦：ボード・配置の編集・一人称 ----------------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await open(p);
    await p.evaluate(() => window.__aqua.board?.setState('open'));
    await live(p, 800);
    await shot(p, 'sp-board-tune');
    await p.click('#dev-board .db-tabs button[data-t="perf"]');
    await live(p, 1200);
    await shot(p, 'sp-board-perf');
    await p.click('#dev-board .db-tabs button[data-t="rec"]');
    await p.click('#dev-board [data-a="rec"]');
    await live(p, 2500);
    await shot(p, 'sp-board-rec');
    await p.click('#dev-board .db-min');
    // 集中モード・一人称
    await p.evaluate(() => {
      const a = window.__aqua, X = window.__focus;
      X.setup();
      a.uiPrefs.set({ focusCam: 'fp', focusToggle: 'toggle' });
      X.release();
    });
    await live(p, 1500);
    await shot(p, 'sp-focus-fp');
    await p.evaluate(() => window.__aqua.uiPrefs.set({ focusCam: 'work' }));
    // 配置の編集（集中モードの右のスティックを上へずらす）
    await p.evaluate(() => window.__aqua.hudLayout.edit('focus'));
    await p.waitForTimeout(300);
    const box = await p.$('#hud-edit .he-box[data-id="stickR"]');
    const bb = await box.boundingBox();
    await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.evaluate(() => window.__aqua.hudLayout.setTweak('focus', 'stickR', { dy: -60, dx: -10, s: 1.15 }));
    await p.waitForTimeout(200);
    await p.evaluate(() => window.__aqua.hudLayout.edit('focus'));
    await p.waitForTimeout(300);
    await shot(p, 'sp-hud-edit');
    out.layout = await p.evaluate(() => window.__aqua.hudLayout.snapshot().port.focus);
    await p.evaluate(() => window.__aqua.hudLayout.stop());
    await ctx.close();
  }
  // ---------------- スマホ横：集中モード（挟んでいる印） ----------------
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await open(p);
    await p.evaluate(() => window.__aqua.board?.setState('min'));
    out.land = await p.evaluate(() => {
      const a = window.__aqua, X = window.__focus;
      X.setup();
      const B = X.blocks('block')[0];
      const g = X.grab('R', B, { squeeze: 1 });
      X.lift('R', 0.05, 30);
      return g.ok;
    });
    await live(p, 800);
    await shot(p, 'spl-focus');
    await ctx.close();
  }
  return out;
}
