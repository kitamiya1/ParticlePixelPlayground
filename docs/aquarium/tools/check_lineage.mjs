// NODE_PATH に Playwright。使い捨てのブラウザで保存しない本編と既存の回帰検査を動かす。
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const { chromium }=createRequire(import.meta.url)('playwright');
const server=await createServer({server:{host:'127.0.0.1',port:5391,strictPort:false,hmr:false}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:process.env.LINEAGE_BROWSER||'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  const cases={trial:null,heritage:'testHeritage',genetics:'testCrabGenetics',family:'testFamily',growth:'testCrabGrowth'};
  for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(cases)) {
    const page=await browser.newPage({viewport:{width:980,height:640}});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,450));});
    try {
      await page.goto(server.resolvedUrls.local[0]+'aquarium.html?'+(name==='trial'?'lineagetrial':'dev&nosave'));
      await page.waitForFunction(()=>window.__aqua,null,{timeout:100000});
      if (cases[name]) await page.evaluate(async ([name,fn])=>{
        await (await import('/docs/aquarium/tools/crab_'+name+'_test.js'))[fn]();
      },[name,cases[name]]);
      else {
        const click=async text=>page.getByRole('button',{name:text}).first().click({timeout:10000});
        const advance=async n=>page.evaluate(n=>window.__aqua.step(n,1/60,false),n);
        const stats=()=>page.evaluate(()=>{
          const a=window.__aqua, l=a.lineage;
          return { gen:l.active.gen, eggs:l.eggs.length, count:l.recs.length, molts:l.active.life.molts, name:l.active.name, abilities:a.growth.toSave([]).abilities };
        });
        await advance(40);
        await click('育成体験');
        await click('魚を食べ');
        assert.equal((await stats()).molts,3);
        await click('ミナモ');
        await click('相手を選び直す');
        await click('ミナモ');
        await click('遊泳脚を継がせたい');
        assert.equal((await stats()).eggs,1);
        await advance(200);
        assert.equal((await stats()).count,2);
        await page.locator('.menu-btn.crabs').click({timeout:5000});
        await click('第 2 世代');
        assert.equal((await stats()).gen,2);
        await page.locator('.menu-btn.status').click({timeout:5000});
        await click('名前をつける');
        await page.getByLabel('新しい名前').fill('波の子');
        await click('決定');
        assert.equal((await stats()).name,'波の子');
        await page.locator('.status-tree summary').click();
        assert.match(await page.locator('.status-tree').innerText(),/ミナモ/);
        await page.locator('.status-close').click();
        await click('育成体験');
        await click('魚を食べ');
        assert.ok((await stats()).abilities.swimLegs);
        await click('コハク');
        await click('遊泳脚 ＋ 砂の固化・橋づくり');
        await advance(200);
        await page.locator('.menu-btn.crabs').click({timeout:5000});
        await click('第 3 世代');
        assert.equal((await stats()).gen,3);
        await click('育成体験');
        await click('貝を食べ');
        const combo=(await stats()).abilities;
        assert.ok(combo.swimLegs && combo.sandBridge);
        await page.keyboard.press('Escape');
        await page.locator('.menu-btn.status').click({timeout:5000});
        await page.locator('#aqua-status select').first().selectOption('c1');
        await click('巣ごもりさせる');
        assert.match(await page.locator('.status-identity').innerText(),/巣ごもり中/);
        await page.locator('.status-close').click();
        await page.locator('.menu-btn.crabs').click({timeout:5000});
        await click('第 1 世代');
        assert.equal((await stats()).gen,1);
      }
      assert.deepEqual(errors,[]);
      console.log(name,'OK');
    } catch(e) {
      process.exitCode=1;
      console.error(name,e.message.slice(0,650),await page.evaluate(()=>document.querySelector('#crab-panel.show')?.innerText?.slice(0,170)??document.querySelector('#loading')?.innerText?.slice(0,80)));
    } finally { await page.close(); }
  }
} finally { await browser?.close(); await server.close(); }
