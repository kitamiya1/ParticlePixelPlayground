// NODE_PATH の Playwright と Edge。引数には検証用のブラウザビルドの出力先を指定。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await preview({build:{outDir:process.argv[2] || 'dist'},preview:{host:'127.0.0.1',port:5914,strictPort:false}});
let browser;
try {
  browser = await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors = [];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>window.copied=url}});
    Object.defineProperty(navigator,'share',{value:async data=>window.shared=data.url});
  });
  const el=s=>p.locator(s);
  const tap=s=>el(s).tap();
  const card=id=>'[data-entry="'+id+'"]';
  const ready=()=>p.waitForFunction(()=>!!window.__aqua,null,{timeout:120000});
  const menu='#aqua-hub[open]', key='#aqua-hub-key';
  const base=server.resolvedUrls.local[0];
  await p.goto(base+'aquarium.html');
  await el('.sea-title[open]').waitFor({timeout:120000});
  assert.equal(await el(key).count(),0);
  const logo=await el('.sea-logo').boundingBox();
  for(let i=0;i<5;i++) await p.touchscreen.tap(logo.x+logo.width/2,logo.y+logo.height/2);
  await el(menu).waitFor();
  const rows=await el('.hub-card').evaluateAll(cards=>cards.map(el=>({
    id:el.dataset.entry,top:el.offsetTop,bottom:el.offsetTop+el.offsetHeight,
    route:el.querySelector('.hub-go').title.split('　')[1],
    save:el.querySelector('.hub-save').textContent
  })));
  assert.ok(rows.length>0);
  for(const key of ['id','route']) {
    const values=rows.map(r=>r[key]);
    assert.deepEqual(values.filter((s,i)=>values.indexOf(s)!==i),[],key+' の重複');
  }
  const pages=new Set(), trials=new Set();
  for(const [i,row] of rows.entries()) {
    assert.ok(!i || rows[i-1].bottom<=row.top,'カードの重なり '+row.id);
    const u=new URL(row.route,base);
    assert.equal(u.origin,new URL(base).origin);
    assert.equal(u.hash,'');
    pages.add(u.pathname);
    const q=u.searchParams;
    if(q.has('trial')) trials.add(q.get('trial'));
    if(q.has('tools') || q.has('nosave')) assert.notEqual(row.save,'通常セーブ');
    if(row.save==='保存なし' && u.pathname.endsWith('aquarium.html'))
      assert.ok(q.has('nosave') || q.has('trial') || q.has('landscape'),row.id);
  }
  for(const path of pages) assert.equal((await p.request.get(new URL(path,base).href)).status(),200,path);
  assert.deepEqual(trials,new Set(['lab','shoal','tide','reef','desk','nursery','household','workshop','machines']));
  console.log('入口',rows.length,'ページ',pages.size,'試験場',trials.size);
  await el(menu+' input').fill('がざみ');
  await tap(card('play')+' .hub-star');
  await tap(card('play')+' .hub-actions button');
  await el(card('play')+' [name=play]').selectOption('swimmer');
  await el(card('play')+' [name=color]').selectOption('blue');
  await el(card('play')+' .hub-links').getByText('コピー').tap();
  await el(card('play')+' .hub-links').getByText('共有').tap();
  const [copied,shared]=await p.evaluate(()=>[window.copied,window.shared]);
  assert.equal(copied,shared);
  assert.equal(new URL(copied).searchParams.get('color'),'blue');
  await el(card('play')+' [name=play]').selectOption('box');
  assert.doesNotMatch(await el(card('play')+' .hub-go').getAttribute('title'),/color=/);
  await el(menu+' input').fill('生き物検証場');
  await tap(card('lab')+' .hub-actions button');
  await el(card('lab')+' [name=species]').selectOption('guppy');
  await el(card('lab')+' [name=play]').selectOption('fiddler');
  await p.setViewportSize({width:844,height:390});
  await tap(card('lab')+' .hub-launch');
  await ready();
  assert.deepEqual(await p.evaluate(()=>[__aqua.save.store.kind,__aqua.getAbility().id,
    __creatureLab.sel?.id, __aqua.dbgTools.spawned.length>0,localStorage.getItem('ppp-dev:on')]),
    ['memory','fiddler','guppy',true,null]);
  await tap(key);
  await el('.hub-nav').getByText('最近').tap();
  assert.equal(await el('.hub-card').first().getAttribute('data-entry'),'lab');
  assert.equal(await el(card('lab')+' [name=play]').inputValue(),'fiddler');
  await el('.hub-nav').getByText('お気に入り').tap();
  assert.equal(await el('.hub-card').first().getAttribute('data-entry'),'play');
  await el('.hub-nav').getByText('すべて').tap();
  await p.setViewportSize({width:390,height:844});
  await tap(card('model')+' .hub-go');
  await p.waitForURL(/model-lab\.html/);
  await el('#subject option').first().waitFor({state:'attached'});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  await tap(key);
  await tap(card('sound')+' .hub-go');
  await p.waitForURL(/sound-lab\.html/);
  await tap(key);
  await tap(card('asset-library')+' .hub-go');
  await p.waitForURL(/asset-library\.html/);
  await el('#search').fill('sawagani-rig.glb');
  assert.equal(await el('#list details').count(),1);
  await tap('#reset');
  assert.ok(await el('#list details').count()>1);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  await tap(key);
  await tap('.hub-off');
  assert.equal(await el(key).count(),0);
  assert.deepEqual(errors,[]);
  console.log('タッチ・検索・条件・共有・一時起動・履歴・終了 OK');
} finally {
  await browser?.close();
  await server.close();
}
