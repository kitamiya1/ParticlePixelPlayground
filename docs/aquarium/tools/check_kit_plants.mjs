// NODE_PATH 上の既存 Playwright。実際の保存先から分離したブラウザで実行。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const { chromium }=createRequire(import.meta.url)('playwright');
const stamp=new Date().toLocaleString('sv-SE').replace(/[-:]/g,'').replace(' ','_');
const dir=resolve('試し','回_'+stamp+'_garden');
mkdirSync(dir,{recursive:true});
process.env.TEMP=process.env.TMP=process.env.TMPDIR=dir;
const server=await createServer({cacheDir:dir+'/cache',server:{host:'127.0.0.1',port:5653,strictPort:false,hmr:false,watch:{ignored:['**/回_*_garden/**']}}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:920,height:540},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500));});
  const url=server.resolvedUrls.local[0];
  const wait=fn=>page.waitForFunction(fn,null,{timeout:120000});
  async function open(q){
    await page.goto(url+'aquarium.html?'+q,{waitUntil:'domcontentloaded'});
    await wait(()=>window.__aqua);
  }
  await open('trial=lab&kitplants=all&dev&nosave');
  await wait(()=>__aqua.kitPlantView.stats.plants===13);
  assert.equal(await page.evaluate(()=>__aqua.kitPlantView.stats.tris),118415);
  await page.locator('[data-cl=again][data-id="guppy"]').first().click();
  await wait(()=>__aqua.view.fishBatches.some(b=>b.species==='guppy'&&b.model&&b.n));
  // 再生成後はボードが閉じる。残りは同じボタンのハンドラを呼ぶ。
  await page.locator('[data-cl=again][data-id="loach"]').first().evaluate(el=>el.click());
  await wait(()=>__aqua.view.bottomKit.has('loach'));
  await page.locator('[data-cl=again][data-id="fish"]').first().evaluate(el=>el.click());
  await wait(()=>__aqua.view.fishBatches.some(b=>b.species==='medaka'&&b.model&&b.n));
  console.log('13株と後発のグッピー・ドジョウ・メダカ OK');

  // 左右の通常入力。移動距離と待ち時間のみ短縮する。
  const holds=await page.evaluate(()=>{
    const a=__aqua,c=a.crab;
    const step=n=>a.step(n,1/60,false);
    return ['R','L'].map((side,index)=>{
      const key=index?'holdL':'hold', hand=index?a.grabL:a.grab;
      const pl=a.kitPlantView.placed.find(p=>p.def.id===(index?'hygro':'ludwigia'));
      const [x,y,z]=pl.root;
      c.teleport(x+.30,z+(index?-.10:.10),y+.03);
      c.heading=-Math.PI/2;
      a.camera.placeBehind(c);step(30);
      a[key]=true;step(30);
      const held=hand.held?.name;
      a[key]=false;step(20);
      return [held,!!hand.held];
    });
  });
  console.log('通常の把持・解放',holds);
  assert.deepEqual(holds,[['ルドウィジア・ルビン',false],['ハイグロフィラ',false]]);
  // 高さの違う二点、同じ株の二度目の切断、根株の再植栽を物理の境界でも確認。
  const result=await page.evaluate(()=>{
    const a=__aqua,f=a.plantField,v=a.kitPlantView,pl=v.placed.find(p=>p.def.id==='rotala'),i=pl.pid;
    function hold(g,frac){
      const p=[pl.root[0],pl.root[1]+frac*pl.height,pl.root[2]];
      const cand=g.nearest(p);
      if(!cand||g.candIndex!==i)throw Error('株を選択できない');
      g.aim(cand.p);g.onGrab();return p;
    }
    function finish(g,p){
      for(let k=0;k<50;k++){
        if(g.stepHeld(.016,p,p).done){g.onRelease('pop');g.flush();v.update();return;}
      }
      throw Error('切り離せない');
    }
    const r=a.plantGrabR,l=a.plantGrabL;
    hold(l,.12);const top=hold(r,.73);
    const cut=r.twist();finish(r,top);
    const both=l.holding&&!!a.grab.held,first=f.cutH[i];
    a.grab.release();l.onRelease('release');
    const mid=hold(l,.33),again=l.twist();finish(l,mid);
    const shorter=f.cutH[i]<first;
    a.grabL.release();
    const low=hold(r,.08);low[0]+=1;
    for(let j=0;j<20;j++)r.stepHeld(.016,low,low);
    const uproot=r.twist();finish(r,low);
    const pr=a.grab.held,carried=pr?.held&&!!f.removed[i];
    pr.p.splice(0,3,-4,a.world.groundAt(-4,2)+.24,2);
    a.grab.release();v.update();
    return [cut,both,again,shorter,uproot,carried,v.stats.replanted,f.removed[i],f.cutH[i]<first,a.weeds.list.some(w=>w.prop===pr)];
  });
  assert.deepEqual(result,['cut',true,'cut',true,'uproot',true,1,0,true,false]);
  console.log('両鋏と切り口・運搬・再植栽 OK');

  await open('habitats');
  const click=name=>page.getByRole('button',{name,exact:true}).first().click({timeout:15000});
  const panel=page.locator('.aquatic-visits[open]');
  async function go(name){
    await click('水槽');
    await panel.locator('article button').filter({hasText:name}).click();
    await wait(()=>!document.querySelector('.aquatic-visits[open]')&&__aqua.crab.grounded);
  }
  await go('水草の浅瀬');
  await click('水槽');
  await panel.locator('summary').click();
  await panel.locator('select[aria-label="水草の苗"]').selectOption('rotala');
  await click('苗を受け取る');
  await click('ロタラを植える ×1');
  await click('閉じる');
  await wait(()=>__aqua.kitPlantView.stats.plants===1);
  const growth=await page.evaluate(async()=>{
    const a=__aqua,t=a.tanks.instances.get('comparison~5'),p=t.garden.patches.find(p=>p.kit==='rotala');
    const {advance}=await import('/src/aquarium/HabitatLife.ts');
    const {FIELD_REG}=await import('/src/aquarium/AquaField.ts');
    const dark=structuredClone(t.garden);
    dark.light=false;advance(dark,100);advance(t.garden,100,t.life);
    return [p.size>dark.patches.find(p=>p.kit==='rotala').size,t.garden.born>0,
      [...FIELD_REG.keys()].filter(s=>s.startsWith('plant:kit-')).length];
  });
  assert.deepEqual(growth,[true,true,13]);
  await click('水槽');
  await panel.locator('button').filter({hasText:'ロタラを摘む'}).click();
  await click('閉じる');
  assert.equal(await page.evaluate(()=>__aqua.save.gather().worldLife.bag[0].kit),'rotala');
  await go('渓流の主水槽');
  await click('水槽');await click('ロタラを植える ×1');await click('閉じる');
  const check=await page.evaluate(async()=>{
    const a=__aqua,d=a.save.gather(),{validateSave,SAVE_VERSION}=await import('/src/aquarium/AquaSave.ts');
    const old=structuredClone(d);
    old.version=18;delete old.worldLife;
    for(const t of Object.values(old.tanks))delete t.garden;
    const ok=validateSave(d,a.save.ctx),v=validateSave(old,a.save.ctx);
    if(!ok.ok)throw Error(ok.error);
    return [ok.data.worldLife.bag.length,ok.data.tanks.home.garden.patches[0]?.kit,v.ok&&v.data.version===SAVE_VERSION,
      ok.data.progress.journal.pages.some(p=>p.key==='kit:rotala'),await a.save.saver.flush()];
  });
  assert.deepEqual(check,[0,'rotala',true,true,true]);
  await page.reload({waitUntil:'domcontentloaded'});
  await wait(()=>window.__aqua?.kitPlantView.stats.plants===2);
  assert.deepEqual(await page.evaluate(()=>[__aqua.save.loaded.status,__aqua.save.gather().tanks.home.garden.patches[0].kit]),['ok','rotala']);
  console.log('登録・成長・稚エビ・株分け・移送・旧版・図鑑・再開 OK');
  await page.goto(url+'atlas.html?id=plant:kit-rotala&pair=plant:kit-anubias',{waitUntil:'domcontentloaded'});
  await wait(()=>document.querySelector('#label')?.textContent==='ロタラ'&&performance.getEntriesByType('resource').filter(e=>e.name.includes('/creature-kit/plants/')).length===2);
  assert.deepEqual(errors,[]);
  console.log('標本室 OK');
}finally{
  await browser?.close();
  await server.close();
}
