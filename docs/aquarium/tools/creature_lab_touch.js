// Playwright browser_run_code_unsafe 用。__over.host で検証用 Vite を指定する。
// 移動は毎回タッチで行い、ゲーム側の値は結果の確認だけに使う。
async (page) => {
  const host = globalThis.__over?.host ?? 'http://127.0.0.1:5173';
  const ctx = await page.context().browser().newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  });
  try {
    const home = await ctx.newPage(), errors = [], seen = [];
    const ready = async p => {
      await p.waitForFunction(() => window.__aqua?.bootMs > 0 || document.body.innerText.includes('初期化に失敗'), null, { timeout: 90000 });
      if (!await p.evaluate(() => !!window.__aqua)) throw Error((await p.locator('body').innerText()).slice(0,150));
    };
    await home.goto(host + '/aquarium.html?nosave&dev');
    await ready(home);
    await home.locator('button[data-t=creatures]').tap();
    const original = () => home.evaluate(() => JSON.stringify([localStorage, window.__aqua.newts.animals.length]));
    const before = await original();
    const opened = ctx.waitForEvent('page');
    await home.locator('[data-cl=go][data-id=newt]').tap();
    const p = await opened;
    p.on('pageerror', e => errors.push(e.message));
    await ready(p);
    if (!await p.evaluate(() => window.__aqua.board.viewState === 'min' && window.__aqua.newts.animals.length > 0))
      throw Error('別タブでの初回生成・移動に失敗');
    await p.locator('#dev-pill').tap();
    const go = async (id, water, land = false) => {
      await p.locator('[data-cl=go][data-id="' + id + '"]').tap({ timeout: 5000 });
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const result = await p.evaluate(({ id, water, land }) => {
        const a = window.__aqua, l = window.__creatureLab, c = a.crab;
        const points = l.c.where(id).map(pos => ({
          screen: a.view.project(...pos), distance: Math.hypot(c.x-pos[0], c.z-pos[2]), y: pos[1],
        }));
        const y = a.world.bounds.waterY;
        const visible = points.some(({ screen: s, distance, y: py }) => s && distance < 3.5 &&
          (py > y) === land && s.x > 0 && s.x < innerWidth && s.y > 0 && s.y < innerHeight);
        const ok = visible && (c.y > y) === land && a.board.viewState === 'min' && a.help.state === 'closed' &&
          a.camera.view === 'tps' && a.save.store.kind === 'memory' && l.c.population.habitat === water;
        if (!ok) return { id, points, crab: [c.x,c.y,c.z], board: a.board.viewState, water: l.c.population.habitat };
      }, {id, water, land});
      if (result) throw Error(JSON.stringify(result));
      seen.push(id);
      await p.locator('#dev-pill').tap();
    };
    const ids = await p.locator('[data-cl=go]').evaluateAll(rows => rows.map(r => r.dataset.id));
    for (const id of ids) await go(id, ['gokai','sunamogri'].includes(id) ? 'brackish' : 'fresh');
    await p.locator('.cl-water').selectOption('marine');
    await go('gokai','marine');
    await go('sunamogri','marine');
    await p.locator('.cl-where').selectOption('land');
    await go('newt','fresh',true);
    await go('frog','fresh',true);
    await p.locator('.cl-where').selectOption('water');
    await go('newt','fresh');
    if (await original() !== before) throw Error('通常タブの個体または端末設定が変化');
    if (errors.length || ids.length < 14) throw Error(JSON.stringify({ errors, ids }));
    return seen;
  } finally {
    await ctx.close();
  }
}
