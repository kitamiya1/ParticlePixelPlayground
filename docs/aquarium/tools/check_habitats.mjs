// NODE_PATH 上の既存 Playwright とローカルの Vite を使う。毎回、空のブラウザで開始。
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await createServer({server:{host:'127.0.0.1',port:5490,strictPort:false,hmr:false}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:890,height:520},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>{console.error(e.stack.slice(0,540)); errors.push(e.message);});
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,350));});
  const url=server.resolvedUrls.local[0]+'aquarium.html';
  const ready=()=>page.waitForFunction(()=>window.__aqua,null,{timeout:120000});
  const click=name=>page.getByRole('button',{name,exact:true}).first().click({timeout:16000});
  const open=()=>click('水槽');
  const go=async name=>{
    await open();
    await page.locator('.aquatic-visits article button').filter({hasText:name}).click({timeout:15000});
    const note=await page.locator('.aquatic-visits[open] aside').allTextContents();
    assert.equal(note.length,0,note.join());
    await page.waitForFunction(name=>{
      const a=window.__aqua,c=a.crab;
      return (a.tanks.at(c.x,c.y+c.radius,c.z)?.placement.label??'渓流の主水槽')===name;
    },name,{timeout:8000});
  };
  const shot=async name=>{
    if(process.env.HABITAT_SHOTS)await page.screenshot({path:process.env.HABITAT_SHOTS+'/'+name+'.png'});
  };
  if(process.argv.includes('garden')){
    await page.goto(url+'?title');
    await page.waitForSelector('.sea-title[open]',{timeout:120000});
    await click('水槽めぐり');
    await click('水槽めぐりで暮らす');
    await ready();
    await go('水草の浅瀬');
    await page.waitForFunction(()=>window.__aqua.crab.grounded);
    await open();
    await shot('plants');
    await click('貝殻も運ぶ');
    await page.locator('.aquatic-visits article button').filter({hasText:'渓流の主水槽'}).click();
    await page.waitForFunction(()=>window.__aqua.save.gather().tanks.home.props.some(o=>o.id==='shore-comparison~5'),null,{timeout:8000});
    await go('水草の浅瀬');
    const data=await page.evaluate(async()=>{
      const a=window.__aqua, t=a.tanks.instances.get('comparison~5'),g=t.garden;
      const {advance}=await import('/src/aquarium/HabitatLife.ts');
      advance(g,80,t.life);
      const patch=g.patches[0];
      const [x,y,z]=t.toWorld(patch.x,t.placement.substrate+.01,patch.z);
      a.crab.teleport(x,z,y);
      return [g.born,patch.size];
    });
    assert.equal(data[0],1);
    assert(data[1]>.85);
    await open();
    await page.locator('.aquatic-visits button').filter({hasText:'水草を摘む'}).click();
    await click('閉じる');
    await go('渓流の主水槽');
    await page.waitForFunction(()=>window.__aqua.crab.grounded);
    await open();
    await click('水草を植える ×1');
    await click('閉じる');
    const checks=await page.evaluate(async()=>{
      const a=window.__aqua, d=a.save.gather();
      const {validateSave}=await import('/src/aquarium/AquaSave.ts');
      const old=structuredClone(d);
      old.version=18;delete old.worldLife;
      for(const t of Object.values(old.tanks))delete t.garden;
      const check=validateSave(old,a.save.ctx);
      return [d.tanks.home.garden.patches.length,d.worldLife.bag.length,check.ok&&check.data.version,await a.save.saver.flush()];
    });
    console.log('収穫、移植、旧版、保存',checks);
    assert.deepEqual(checks,[1,0,19,true]);
    await go('河口の干潟');
    await page.waitForFunction(()=>window.__aqua.lineage.recs.length===3);
    await open(); await click('シオマネキに交代');
    await page.waitForFunction(()=>window.__aqua.getAbility().id==='fiddler');
    await click('招き');
    await page.waitForTimeout(1100);
    await shot('crab');
    await page.goto(url+'?field=standard');
    await ready();
    assert.deepEqual(await page.evaluate(()=>[window.__aqua.tanks.instances.size,window.__aqua.save.loaded.status]),[1,'empty']);
    assert.deepEqual(errors,[]);
    console.log('配置・保存の分離 OK');
  } else {
  await page.goto(url+'?habitats');
  await ready();
  console.log('ready',await page.evaluate(()=>[window.__aqua.tanks.instances.size,window.__aqua.save.store.kind]));
  const rows=[['河口の干潟',['fiddler','soldier']],['内湾の砂地',['swimmer','box']],['潮だまり',['sponge','mosaic','shore']],['冷水の海',['giant']]];
  for(const [name,ids] of rows){
    console.log('移動',name);
    await go(name);
    await page.waitForFunction(ids=>ids.every(id=>window.__aqua.lineage.recs.some(r=>r.species===id)),ids,{timeout:18000});
    for(const id of ids) {
      const name=await page.evaluate(id=>window.__aqua.lineage.recs.find(r=>r.species===id).name,id);
      await page.waitForFunction(()=>{const c=window.__aqua.crab;return c.grounded||c.submerged>.5;},null,{timeout:12000});
      await open();
      await click(name+'に交代');
      await page.waitForFunction(id=>window.__aqua.getAbility().id===id,id,{timeout:8000});
      await page.keyboard.press('z');
      if(id==='fiddler') {
        await page.waitForTimeout(850);
        await shot('shore');
      }
      const stats=await page.evaluate(()=>{
        const a=window.__aqua,c=a.crab;
        return [a.getAbility().id,a.tanks.at(c.x,c.y+c.radius,c.z)?.placement.id,a.limbs.supportRows,a.rig.bones.length,c.radius];
      });
      console.log(...stats);
      assert(stats[1] && stats[3]>=66 && stats[4]>0);
    }
  }
  await go('木陰の陸地');
  await go('水草の浅瀬');
  await open();
  await click('＋1℃');
  await click('灯りを消す');
  await click('閉じる');
  const token=await page.evaluate(async()=>{
    const a=window.__aqua, {validateSave}=await import('/src/aquarium/AquaSave.ts');
    const d=a.save.gather(),ok=validateSave(d,a.save.ctx);
    if(!ok.ok)throw Error(ok.error);
    if(!await a.save.saver.flush())throw Error('flush');
    return d.lineage.heritage.world;
  });
  console.log('saved');
  await page.reload();
  await ready();
  const loaded=await page.evaluate(()=>{
    const a=window.__aqua, g=a.save.gather(),c=a.crab;
    return [a.save.loaded.status,g.lineage.heritage.world,g.lineage.crabs.length,a.getAbility().id,a.tanks.at(c.x,c.y+c.radius,c.z)?.garden.temperature,a.save.restore.playerFallback];
  });
  console.log('restored',loaded);
  assert.deepEqual(loaded,['ok',token,9,'giant',23,false]);
  await go('渓流の主水槽');
  await page.waitForFunction(()=>window.__aqua.crab.grounded || window.__aqua.crab.submerged>.5);
  // 交代で残した個体は最初に会った干潟で暮らしている。
  await go('河口の干潟');
  await page.waitForFunction(()=>window.__aqua.crab.grounded || window.__aqua.crab.submerged>.5);
  await open(); await click('はじまりのカニに交代');
  await page.waitForFunction(()=>window.__aqua.getAbility().id==='sawagani',null,{timeout:6000});
  await page.waitForFunction(()=>window.__aqua.crab.grounded || window.__aqua.crab.submerged>.5);
  await page.evaluate(()=>{
    const a=window.__aqua,n=a.lineage.npcs.get(a.lineage.recs.find(r=>r.species==='giant').id);
    // 同行を頼める距離に寄せる。移動と同行の確定は画面から行う。
    a.crab.teleport(n.x,n.z+(n.z>n.home[1]?-1:1)*(n.radius+.65),n.y+.02);
  });
  await open();
  await click('タスマニアキングクラブと行く');
  await page.locator('.aquatic-visits article button').filter({hasText:'冷水の海'}).click();
  const group=await page.evaluate(()=>{
    const a=window.__aqua,n=a.lineage.npcs.get(a.lineage.recs.find(r=>r.species==='giant').id);
    return [a.tanks.at(n.x,n.y+n.radius,n.z)?.placement.label,n.order,a.lineage.recs.length];
  });
  assert.deepEqual(group,['冷水の海','follow',9]);
  console.log('仲間と移動 OK');
  assert.deepEqual(errors,[]);
  }
} catch(e) {
  const page=browser?.contexts()[0]?.pages()[0];
  if(page)console.log(await page.evaluate(()=>{
    const a=window.__aqua,c=a?.crab;
    return [document.querySelector('#aqua-toast')?.textContent,document.querySelector('dialog[open]')?.textContent.slice(0,150),
      a?.lineage.recs.map(r=>r.name),c&&[c.x,c.y,c.z,c.region,c.grounded,c.submerged],a?.getAbility().id,a?.save.restore.status];
  }));
  throw e;
} finally {
  await browser?.close();
  await server.close();
}
