// 2026-11-29 の操作の検証（Playwright の browser_run_code_unsafe の filename で実行。CDP の本物のタッチ）。スマホ縦 390×844。
// 1. 集中モード・押している間（4 本指）：左右のスティック + 左右の閉じるボタンを同時に → 4 つとも効く・押した瞬間の反応（press）・離すと全部 0
// 2. 集中モード・たたいて切り替え（2 本指）：右のスティックを素早くたたく → 右を閉じる・もう一度で開く。スティックを動かして離すのは開閉しない
// 3. 挟んでいる印：積み木を右で挟む → 右の閉じるボタンとスティックの輪に held
// 4. 通常のモードの「挟む」：押している間の方式 → 押すと閉じ・離すと開く／たたいて切り替え → 離しても閉じたまま
// 5. 配置の編集：右のスティックの枠を指で 60 px 上へ → 位置が動いて覚える・画面の外へ動かすと押し戻す・JSON の書き出し → 初期へ → 読み込みで戻る
// 6. 開発用設定ボード：数の直接入力（使えない値は入れない・範囲の外は端へ）・A / B の切り替え・取り消し・JSON の書き出しと読み込み・不具合報告のデータ
async (page) => {
  const host = (globalThis.__over ?? {}).host ?? 'http://localhost:5173';
  const out = [];
  const ok = (label, cond, extra) => out.push(`${cond ? 'OK ' : 'NG '} ${label}${extra !== undefined ? ' | ' + JSON.stringify(extra) : ''}`);
  const ctx = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(`${host}/aquarium.html?nosave&dev&${Date.now()}`);
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ppp-dev:') && k !== 'ppp-dev:on' || k === 'ppp-aquarium:ui' || k === 'ppp-aquarium:hud-layout') localStorage.removeItem(k); });
  await p.goto(`${host}/aquarium.html?nosave&dev&${Date.now()}`);
  await p.waitForFunction(() => window.__aqua && window.__aqua.bootMs > 0, null, { timeout: 240000 });
  await p.evaluate(async (h) => {
    await fetch(`${h}/docs/aquarium/tools/focus_helpers.js?${Date.now()}`).then((r) => r.text()).then(eval);
    window.__aqua.help?.close?.();
    window.__aqua.board?.setState('min');
  }, host);
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q) => ({ x: q[0], y: q[1], id: q[2], radiusX: 4, radiusY: 4, force: 1 })) });
  const center = (sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const run = (n) => p.evaluate((n) => { const a = window.__aqua; a.freeze = false; a.step(n); a.freeze = true; }, n);

  // ---------- 1. 押している間（4 本指） ----------
  await p.evaluate(() => { const a = window.__aqua; a.freeze = true; window.__focus.setup(); a.uiPrefs.set({ focusToggle: 'hold' }); window.__focus.release(); });
  const sL = await center('#focus-touch .fstick.L'), sR = await center('#focus-touch .fstick.R');
  const cL = await center('#focus-touch .fclose.L'), cR = await center('#focus-touch .fclose.R');
  await touch('touchStart', [[sL[0], sL[1], 1]]);
  await touch('touchMove', [[sL[0] - 30, sL[1] - 30, 1]]);
  await touch('touchStart', [[sL[0] - 30, sL[1] - 30, 1], [sR[0], sR[1], 2]]);
  await touch('touchMove', [[sL[0] - 30, sL[1] - 30, 1], [sR[0] + 30, sR[1] - 30, 2]]);
  await touch('touchStart', [[sL[0] - 30, sL[1] - 30, 1], [sR[0] + 30, sR[1] - 30, 2], [cL[0], cL[1], 3]]);
  const pressL = await p.evaluate(() => document.querySelector('#focus-touch .fclose.L').classList.contains('press'));
  await touch('touchStart', [[sL[0] - 30, sL[1] - 30, 1], [sR[0] + 30, sR[1] - 30, 2], [cL[0], cL[1], 3], [cR[0], cR[1], 4]]);
  const four = await p.evaluate(() => { const T = window.__aqua.focusTouch; return { L: { ...T.stick.L }, R: { ...T.stick.R }, close: { ...T.close }, fingers: T.fingers }; });
  ok('1. 4 本指：左右のスティック・左右の閉じるが同時に効く・押した瞬間の反応', four.L.x < -0.3 && four.R.x > 0.3 && four.close.L === 1 && four.close.R === 1 && pressL, four);
  await touch('touchEnd', []);
  await p.waitForTimeout(100);
  const after = await p.evaluate(() => { const T = window.__aqua.focusTouch; return { L: { ...T.stick.L }, R: { ...T.stick.R }, close: { ...T.close } }; });
  ok('1. 指を離すと全部 0', !after.L.x && !after.R.x && !after.close.L && !after.close.R, after);

  // ---------- 2. たたいて切り替え（2 本指） ----------
  await p.evaluate(() => window.__aqua.uiPrefs.set({ focusToggle: 'toggle' }));
  const taps0 = await p.evaluate(() => window.__aqua.focusTouch.stickTaps);
  await touch('touchStart', [[sR[0], sR[1], 5]]);
  await p.waitForTimeout(60);
  await touch('touchEnd', []);
  await p.waitForTimeout(50);
  const t1 = await p.evaluate(() => ({ close: window.__aqua.focusTouch.close.R, taps: window.__aqua.focusTouch.stickTaps }));
  await run(20);
  // （閉じきった、または近くの積み木を挟んだ）
  const shutR = await p.evaluate(() => (window.__aqua.grab.state === 'holding' ? 1 : window.__aqua.grab.close));
  await touch('touchStart', [[sR[0], sR[1], 6]]);
  await p.waitForTimeout(60);
  await touch('touchEnd', []);
  await p.waitForTimeout(50);
  const t2 = await p.evaluate(() => window.__aqua.focusTouch.close.R);
  // 動かして離す：開閉しない
  await touch('touchStart', [[sR[0], sR[1], 7]]);
  for (let k = 1; k <= 4; k++) await touch('touchMove', [[sR[0] + k * 10, sR[1], 7]]);
  await touch('touchEnd', []);
  await p.waitForTimeout(50);
  const t3 = await p.evaluate(() => ({ close: window.__aqua.focusTouch.close.R, taps: window.__aqua.focusTouch.stickTaps }));
  ok('2. 右のスティックを素早くたたく → 右を閉じる（鋏が閉じる・近くの物なら挟む）・もう一度で開く・動かして離すのは開閉しない', t1.close === 1 && t1.taps === taps0 + 1 && shutR > 0.9 && t2 === 0 && t3.close === 0 && t3.taps === taps0 + 2, { t1, shutR, t2, t3 });

  // ---------- 3. 挟んでいる印 ----------
  const held = await p.evaluate(() => {
    const a = window.__aqua, X = window.__focus;
    const B = X.blocks('block')[0];
    const g = X.grab('R', B, { squeeze: 1 });
    a.freeze = false;
    a.step(2);
    a.freeze = true;
    return { ok: g.ok, btn: document.querySelector('#focus-touch .fclose.R').classList.contains('held'), ring: document.querySelector('#focus-touch .fstick.R').classList.contains('held'), left: document.querySelector('#focus-touch .fclose.L').classList.contains('held') };
  });
  ok('3. 挟んでいる間：右の閉じるボタン・スティックの輪に印（左には無い）', held.ok && held.btn && held.ring && !held.left, held);
  await p.evaluate(() => { window.__focus.squeeze('R', 0, 20); window.__focus.release(); window.__aqua.setFocus(false); });

  // ---------- 4. 通常のモードの「挟む」 ----------
  await p.evaluate(() => { const a = window.__aqua; a.uiPrefs.set({ grabMode: 'hold' }); a.goto('spawn'); });
  const gb = await center('#touch-ui .grab:not(.grabL)');
  await touch('touchStart', [[gb[0], gb[1], 8]]);
  const h1 = await p.evaluate(() => window.__aqua.input.touchGrabLatch);
  await touch('touchEnd', []);
  await p.waitForTimeout(50);
  const h2 = await p.evaluate(() => window.__aqua.input.touchGrabLatch);
  await p.evaluate(() => window.__aqua.uiPrefs.set({ grabMode: 'toggle' }));
  await touch('touchStart', [[gb[0], gb[1], 9]]);
  await touch('touchEnd', []);
  await p.waitForTimeout(50);
  const h3 = await p.evaluate(() => window.__aqua.input.touchGrabLatch);
  await touch('touchStart', [[gb[0], gb[1], 10]]);
  await touch('touchEnd', []);
  const h4 = await p.evaluate(() => window.__aqua.input.touchGrabLatch);
  ok('4. 通常の「挟む」：押している間 = 押すと閉じ・離すと開く／たたいて切り替え = 離しても閉じたまま・もう一度で開く', h1 && !h2 && h3 && !h4, { h1, h2, h3, h4 });

  // ---------- 5. 配置の編集 ----------
  await p.evaluate(() => { window.__aqua.setFocus(true); window.__aqua.hudLayout.edit('focus'); });
  await p.waitForTimeout(300);
  const before = await p.evaluate(() => { const r = document.querySelector('#focus-touch .fstick.R').getBoundingClientRect(); return [r.left, r.top]; });
  const bx = await center('#hud-edit .he-box[data-id="stickR"]');
  await touch('touchStart', [[bx[0], bx[1], 11]]);
  for (let k = 1; k <= 6; k++) await touch('touchMove', [[bx[0], bx[1] - k * 10, 11]]);
  await touch('touchEnd', []);
  await p.waitForTimeout(200);
  const moved = await p.evaluate(() => { const r = document.querySelector('#focus-touch .fstick.R').getBoundingClientRect(); return { pos: [r.left, r.top], t: window.__aqua.hudLayout.snapshot().port.focus.stickR }; });
  ok('5. 右のスティックの枠を 60 px 上へ：動いて覚える', Math.abs(moved.pos[1] - (before[1] - 60)) < 3 && Math.abs(moved.t.dy + 60) < 3, { before, moved });
  // 画面の外へ：押し戻す
  await p.evaluate(() => window.__aqua.hudLayout.setTweak('focus', 'stickR', { dx: 400, dy: 0 }));
  const inside = await p.evaluate(() => { const r = document.querySelector('#focus-touch .fstick.R').getBoundingClientRect(); return { right: r.right, w: innerWidth }; });
  ok('5. 画面の外へ動かすと押し戻す', inside.right <= inside.w + 0.5, inside);
  const json = await p.evaluate(() => window.__aqua.hudLayout.exportJson());
  await p.click('#hud-edit [data-a="reset"]');
  const reset = await p.evaluate(() => window.__aqua.hudLayout.snapshot().port.focus);
  await p.evaluate((j) => window.__aqua.hudLayout.importJson(j), json);
  const back = await p.evaluate(() => window.__aqua.hudLayout.snapshot().port.focus.stickR);
  ok('5. JSON の書き出し → 初期へ → 読み込みで戻る', Object.keys(reset).length === 0 && !!back && Math.abs(back.dx - JSON.parse(json).layout.port.focus.stickR.dx) < 0.5, { reset, back });
  let bad = null;
  try { await p.evaluate(() => window.__aqua.hudLayout.importJson('{"x":1}')); } catch (e) { bad = String(e).slice(0, 80); }
  ok('5. 違う JSON は読み込まない', !!bad, bad);
  // 編集中はゲームに指が届かない
  const v0 = await p.evaluate(() => window.__aqua.camera.adventure.yaw);
  await touch('touchStart', [[200, 300, 12]]);
  for (let k = 1; k <= 4; k++) await touch('touchMove', [[200 + k * 25, 300, 12]]);
  await touch('touchEnd', []);
  await run(2);
  const v1 = await p.evaluate(() => window.__aqua.camera.adventure.yaw);
  ok('5. 編集中の画面のドラッグは視点を回さない', Math.abs(v1 - v0) < 1e-4, { v0, v1 });
  await p.evaluate(() => { window.__aqua.hudLayout.stop(); window.__aqua.setFocus(false); });

  // ---------- 6. 開発用設定ボード ----------
  const bd = await p.evaluate(() => {
    const a = window.__aqua, P = a.dev, r = {};
    a.board.setState('open');
    const d0 = P.get('crab.walk');
    r.badText = P.set('crab.walk', 'abc');
    r.inf = P.set('crab.walk', Infinity);
    r.over = P.set('crab.walk', 99);
    r.afterOver = P.get('crab.walk');
    r.undo = (P.undo(), P.get('crab.walk'));
    // A / B
    P.set('focus.speed', 0.4);
    P.storeAB('A');
    P.switchAB();
    P.set('focus.speed', 0.9);
    r.B = P.get('focus.speed');
    P.switchAB();
    r.A = P.get('focus.speed');
    P.switchAB();
    r.B2 = P.get('focus.speed');
    r.diff = P.diffAB().length;
    // JSON
    const j = JSON.stringify(P.exportJson());
    P.resetAll();
    r.reset = P.get('focus.speed');
    r.imp = P.importJson(j);
    r.afterImp = P.get('focus.speed');
    try { P.importJson('{"format":"ppp-dev-params","version":9,"values":{}}'); r.badVer = false; } catch { r.badVer = true; }
    r.skip = P.importJson('{"nope.x":1,"crab.walk":"zz"}', false).skipped;
    r.report = Object.keys(a.board.bugReport());
    r.d0 = d0;
    P.resetAll();
    return r;
  });
  ok('6. 使えない値は入れない・範囲の外は端へ・取り消し', bd.badText === null && bd.inf === null && bd.over === 4.5 && bd.afterOver === 4.5 && bd.undo === bd.d0, bd);
  ok('6. A / B の切り替え（それぞれの組を覚える）', bd.B === 0.9 && bd.A === 0.4 && bd.B2 === 0.9 && bd.diff >= 1, { A: bd.A, B: bd.B, B2: bd.B2, diff: bd.diff });
  ok('6. JSON の書き出し → 標準へ → 読み込みで戻る・違う版は読まない・知らない名前は飛ばす', bd.afterImp === 0.9 && bd.reset !== 0.9 && bd.badVer && bd.skip.length === 2, { reset: bd.reset, afterImp: bd.afterImp, skip: bd.skip });
  ok('6. 不具合報告のデータ', ['params', 'perf', 'meta', 'state', 'errors'].every((k) => bd.report.includes(k)), bd.report);
  out.push(`errors ${JSON.stringify(errors)}`);
  await ctx.close();
  return out.join('\n');
}
