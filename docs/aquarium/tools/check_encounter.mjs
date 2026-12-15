// Playwright は既存の NODE_PATH を利用。実際の保存先や既存のプロファイルには接続しない。
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server=await createServer({server:{host:'127.0.0.1',port:5383,strictPort:false,hmr:false},
  ...(process.env.ENCOUNTER_CACHE ? {cacheDir:process.env.ENCOUNTER_CACHE} : {})});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:process.env.ENCOUNTER_BROWSER || 'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1030,height:690}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const step=n=>page.evaluate(n=>{
    const a=window.__aqua;
    a.freeze=false;
    try { a.step(n,1/60,false); } finally { a.freeze=true; }
  },n);
  const state=()=>page.evaluate(()=>{
    const a=window.__aqua,f=a.enemy.cf;
    return {present:f.present,phase:f.state,pins:f.claws.map(k=>k.hold),blocked:f.blocked.size,
      held:f.holding, lost:a.limbs.lost, focus:a.focus.on, pellets:a.equip.pellets.length,
      hands:[a.grabL.state,a.grab.state],writes:a.save.store.stats.writes};
  });
  const run=async name=>{
    await page.goto(server.resolvedUrls.local[0]+'aquarium.html?encounter');
    await page.waitForFunction(()=>window.__aqua,null,{timeout:120000});
    await page.evaluate(()=>{window.__aqua.freeze=true});
    if (name==='rescue') await page.locator('#encounter [name=help]').selectOption('rescue');
    if (name==='shrimp') await page.locator('#encounter [name=opponent]').selectOption('shrimp');
    await page.locator('#encounter button').first().click();
    await step(3);
    assert.equal((await state()).present,name!=='shrimp');
    if (name==='shrimp') {
      const dart=await page.evaluate(()=>{
        const a=window.__aqua,s=a.life.shrimp.at(-1);
        a.life.snapNearShrimp([s.x-.16,s.y+.07,s.z]);
        a.life.update(1/60,{x:s.x-5,y:s.y,z:s.z});
        return s.debug && s.vx>0 && s.state==='dart';
      });
      assert.ok(dart);
    } else if (name==='bait') {
      await page.locator('#encounter summary').click();
      await page.locator('#encounter button').last().click();
      await step(25);
      assert.equal((await state()).phase,'bait');
      await step(175);
      const result=await state();
      assert.equal(result.phase,'eat',JSON.stringify(result));
      assert.equal(result.pellets,0);
      for (const on of [true,false]) {
        await page.keyboard.press('Tab');
        await step(6);
        assert.equal((await state()).focus,on);
      }
    } else {
      for (let i=0;i<33 && (await state()).phase!=='windup';i++) await step(10);
      assert.equal((await state()).phase,'windup');
      if (name==='guard') {
        await page.keyboard.down('q');
        await page.keyboard.down('e');
        await step(63);
        const result=await state();
        assert.equal(result.blocked,2,JSON.stringify(result));
        assert.ok(!result.held);
        await page.keyboard.up('q');
        await page.keyboard.up('e');
        await step(10);
        assert.deepEqual((await state()).hands,['idle','idle']);
      } else if (name==='dodge') {
        await page.keyboard.down('a');
        await step(70);
        await page.keyboard.up('a');
        assert.ok(!(await state()).held);
      } else if (name==='rescue') {
        await step(64);
        assert.ok((await state()).held);
        await step(43);
        assert.ok(await page.evaluate(()=>window.__aqua.enemy.cf.claws.some(k=>k.counter>0)));
        await step(120);
        const result=await state();
        assert.ok(!result.held,JSON.stringify(result));
        assert.deepEqual(result.lost,[]);
      } else throw Error(name);
    }
    assert.ok(await page.evaluate(()=>window.__aqua.save.store.kind==='memory' && window.__aqua.save.saver.suspended));
    assert.equal((await state()).writes,0);
    assert.deepEqual(errors,[]);
    console.log(name,'OK');
  };
  for (const name of process.argv.length>2?process.argv.slice(2):['guard','rescue','bait','dodge','shrimp']) await run(name);
} finally {
  await browser?.close();
  await server.close();
}
