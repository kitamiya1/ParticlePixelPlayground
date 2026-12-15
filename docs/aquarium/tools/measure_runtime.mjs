// Playwright の新規ページ専用。配信版でも使えるようゲームの公開済みの計測口だけを使う。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export async function measureRuntime(page, url, { pairs = 0, reload = false, seconds = 3 } = {}) {
  if (!reload && pairs) {
    const layout = JSON.parse(readFileSync(new URL('../../../src/aquarium/fieldStandard.json', import.meta.url)));
    for (let i = 0; i < pairs; i++) {
      const x = (i % 16) * 2, z = Math.floor(i / 16) * 2;
      layout.clones.push(
        { src: 'box:basket1', id: 'box:basket1~perf'+i, t: [x+30,0,z+20], s: [.5,.5,.3] },
        { src: 'prop:fieldSample', id: 'prop:fieldSample~perf'+i, t: [x+19,0,z+4], a: {size: [.4,.4,.4]} },
      );
    }
    await page.addInitScript(data => {
      localStorage.setItem('aqua.fieldLayout.v1', JSON.stringify(data));
      sessionStorage.setItem('aqua.fieldTest', '1');
    }, layout);
  }
  // 下書きテストでは ?nosave が配置を無効にする。どちらもメモリ保存を確認する。
  if (reload) await page.reload();
  else await page.goto(url + (pairs ? '?fieldsample=1' : '?nosave'));
  await page.waitForFunction(() => !!window.__aqua, null, {timeout: 120000});
  const boot = await page.evaluate(() => {
    const a = window.__aqua, s = a.world.stand;
    a.help?.close?.();
    return { boot: Math.round(a.bootMs), shaders: Math.round(a.gpu.stats.lastPrepareMs),
      programs: a.view.renderer.info.programs.length, store: a.save.store.kind,
      copies: [...s.opaque,...s.props].filter(p => p.fid?.includes('~perf')).length,
      cap: a.effectiveFpsCap(), bytes: performance.getEntriesByType('resource').reduce((n,r) => n+r.transferSize,0) };
  });
  assert.equal(boot.store, 'memory');
  assert.equal(boot.copies, pairs * 2);
  const frames = await page.evaluate(async seconds => {
    const a = window.__aqua;
    const record = async () => (await a.perf.record(seconds, {})).summary;
    const entry = await record();
    a.goto('spawn');
    a.input.touchMove = { x: 1, y: .2 };
    const walk = await record();
    a.input.touchMove = { x: 0, y: 0 };
    a.goto('room');
    const room = await record();
    return {entry, walk, room, ...a.view.renderer.info.memory, programsAfter: a.view.renderer.info.programs.length};
  }, seconds);
  // 水槽周辺と複製した家具の内外。距離を版間で比較できるよう同じ点列を使う。
  const collision = await page.evaluate(() => {
    const s = window.__aqua.world.stand;
    const sample = () => {
      let hash = 0;
      for (let i=0; i<20000; i++) {
        const x = (i*137 % 977)/977, y = (i*17 % 149)/149, z = (i*139 % 991)/991;
        const d = i%2 ? s.opaqueSolid(29+x*34,-12+y*2,22+z*18,true,1)
          : s.opaqueSolid(-16+x*32,-12+y*18,-10+z*20,true,3);
        hash = Math.imul(hash,31)+Math.round(d*1e8) | 0;
      }
      return hash;
    };
    const hash = sample(), times = [];
    for (let i=0; i<5; i++) {
      const t = performance.now();
      if (sample() !== hash) throw Error('距離が固定点で変化しました');
      times.push(performance.now()-t);
    }
    return { hash, ms: +times.sort((a,b)=>a-b)[2].toFixed(2) };
  });
  return { ...boot, ...frames, ...collision };
}

// 起動済みのローカルサーバーに接続。普段遊んでいるプロファイルは使わない。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const port = Number(process.argv[2] ?? 4173);
  const url = new URL('/aquarium.html', 'http://127.0.0.1:' + port).href;
  const touch = process.argv.includes('--touch');
  const pairs = process.argv.includes('--dense') ? 128 : 0;
  const browser = await chromium.launch({ channel: process.env.PERF_BROWSER || 'msedge',
    args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  try {
    const page = await browser.newPage(touch
      ? { viewport: {width:390, height:844}, deviceScaleFactor:3, isMobile:true, hasTouch:true }
      : { viewport: {width:1280, height:720} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const first = await measureRuntime(page, url, { pairs });
    console.log({touch, pairs, first});
    if (process.argv.includes('--reload')) {
      const again = await measureRuntime(page, url, { pairs, reload:true });
      console.log({again});
      assert.equal(first.hash, again.hash);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
