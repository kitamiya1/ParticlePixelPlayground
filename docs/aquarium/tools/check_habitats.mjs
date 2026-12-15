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
  if(process.argv.includes('journey')){
    const route=name=>page.locator('.aquatic-visits article button').filter({hasText:name}).click({timeout:12000});
    const panel=page.locator('.aquatic-visits[open]');
    const counts=()=>page.evaluate(()=>{
      const a=window.__aqua,l=a.tanks.instances.get('comparison~5').life;
      return [a.life.shrimp.length,l.shrimp.length,a.life.fish.length,l.fish.length,a.save.gather().worldLife.moves?.length??0];
    });
    await page.goto(url+'?habitats');
    await ready();
    await go('水草の浅瀬');
    const start=await counts();
    // 移動距離だけ短縮。個体を選ぶ、取り消す、行き先を決めるのは画面操作。
    const approach=kind=>page.evaluate(kind=>{
      const a=window.__aqua,c=a.crab,t=a.tanks.instances.get('comparison~5');
      const s=t.life[kind][0], [x,y,z]=t.toWorld(s.x,s.y,s.z);
      c.teleport(x+.23,z,y);
      a.visits.open();
    },kind);
    await approach('shrimp');
    await click('親エビをすくって運ぶ');
    await route('内湾の砂地');
    assert.match(await panel.innerText(),/淡水か汽水/);
    assert.deepEqual(await counts(),start);
    await click('親エビを逃がす');
    await click('親エビをすくって運ぶ');
    await route('渓流の主水槽');
    assert.equal(await panel.count(),0);
    await go('水草の浅瀬');
    await approach('fish');
    await click('メダカをすくって運ぶ');
    await route('渓流の主水槽');
    const moved=[start[0]+1,start[1]-1,start[2]+1,start[3]-1,2];
    assert.deepEqual(await counts(),moved);
    assert(await page.evaluate(()=>window.__aqua.save.saver.flush()));
    await page.reload();
    await ready();
    assert.deepEqual(await counts(),moved);
    await page.evaluate(()=>{
      const a=window.__aqua,s=a.life.shrimp.find(s=>s.slot>=100);
      a.crab.teleport(s.x+.22,s.z,s.y);a.visits.open();
    });
    await click('親エビをすくって運ぶ');await route('水草の浅瀬');
    assert.deepEqual(await counts(),[start[0],start[1],start[2]+1,start[3]-1,1]);
    await go('渓流の主水槽');
    console.log('群れの移送・取り消し・水質・保存再開・里帰り OK');
    await page.evaluate(()=>{
      const a=window.__aqua,[x,y,z]=a.spots.find(s=>s.id==='forest').c;
      a.crab.teleport(x,z,y);
    });
    // 通常セーブでは debug.step が生活記録を止めるので、自然な時間で地点判定を待つ。
    await page.waitForFunction(()=>window.__aqua.lineage.npcs.has('w4'),null,{timeout:20000});
    await page.evaluate(()=>{
      const a=window.__aqua,n=a.lineage.npcs.get('w4');
      a.crab.teleport(n.x+n.radius+a.crab.radius+.12,n.z,n.y);
      a.visits.open();
    });
    await click('ミナモにあいさつ');
    await click('ミナモと行く');
    await route('水草の浅瀬');
    await page.evaluate(()=>{
      const a=window.__aqua,t=a.tanks.instances.get('comparison~5'),p=t.garden.patches[0];
      const [x,y,z]=t.toWorld(p.x,t.placement.substrate+.02,p.z);
      a.lineage.npcs.get('w4').moveHome(x,y,z);
      a.crab.teleport(x+.7,z,y);a.visits.open();
    });
    await click('ミナモに世話を頼む');
    assert.match(await panel.innerText(),/稚エビを守ります/);
    await click('ミナモの世話を終える');
    await click('若葉を食べる ＋15');
    assert.equal(await page.evaluate(()=>window.__aqua.eat.nutrition.total),15);
    await click('閉じる');
    assert(await page.evaluate(()=>window.__aqua.save.saver.flush()));
    await page.reload();await ready();
    assert.deepEqual(await page.evaluate(()=>{
      const a=window.__aqua,n=a.lineage.npcs.get('w4'),s=a.save.gather();
      return [a.tanks.at(n.x,n.y+n.radius,n.z)?.placement.id,s.lineage.friends.some(b=>b.id==='w4'),s.player.nutrition.total];
    }),['comparison~5',true,15]);
    assert(await page.evaluate(async()=>{
      const {candidates}=await import('/src/aquarium/coop/Visit.ts');
      const a=window.__aqua,d=a.save.loaded.data;
      return candidates(d,'habitats').some(r=>r.crab.individual==='w4' && r.crab.abilities.swimLegs);
    }));
    console.log('実個体との出会い・同行・世話・食事・再開・訪問候補 OK');
    await page.goto(url+'?habitats&nosave');await ready();
    await go('河口の干潟');
    await page.waitForFunction(()=>window.__aqua.lineage.recs.some(r=>r.species==='fiddler'));
    await open();await click('シオマネキに交代');
    await open();await click('シオマネキの隣人を探す');
    assert.match(await panel.innerText(),/同じ種類の成体/);
    await click('閉じる');
    await page.evaluate(()=>{
      const a=window.__aqua,n=a.lineage.npcs.get(a.lineage.recs.find(r=>r.name.endsWith('の隣人')).id);
      a.crab.teleport(n.x+n.radius+a.crab.radius+.12,n.z,n.y);n.direct('stay');
    });
    await click('育成体験・保存なし');
    await page.getByRole('button',{name:/魚を食べ/}).first().click({timeout:12000});
    await page.getByRole('button',{name:/おまかせ（選ばない）/}).first().click({timeout:12000});
    const child=await page.evaluate(()=>{
      const a=window.__aqua;a.step(210,1/60,false);
      const r=a.lineage.recs.find(r=>r.gen===2),n=a.lineage.npcs.get(r?.id);
      return [r?.species,r?.genes.parents.length,n&&a.tanks.at(n.x,n.y+n.radius,n.z)?.placement.id];
    });
    assert.deepEqual(child,['fiddler',2,'comparison']);
    await page.locator('.menu-btn.crabs').click();
    await page.getByRole('button',{name:/第 2 世代/}).first().click({timeout:12000});
    assert.equal(await page.evaluate(()=>window.__aqua.getAbility().id),'fiddler');
    assert.deepEqual(errors,[]);
    console.log('同種の隣人・産卵・別槽での孵化・固有能力の継承 OK');
  } else if(process.argv.includes('garden')){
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
      // 親を移しても、後ろに並ぶ稚エビの番号は変わらない。
      const adults=t.life.shrimp.splice(0,2);
      advance(g,80,t.life);
      if(g.born)throw Error('親一匹で孵化');
      t.life.shrimp.push(...adults);
      advance(g,80,t.life);
      if(!g.young[0] || !t.life.shrimpAge(t.life.shrimp.find(s=>s.slot===3)))throw Error('移送後の育成枠');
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
      const {validateSave,SAVE_VERSION}=await import('/src/aquarium/AquaSave.ts');
      const old=structuredClone(d);
      old.version=18;delete old.worldLife;
      for(const t of Object.values(old.tanks))delete t.garden;
      const check=validateSave(old,a.save.ctx);
      return [d.tanks.home.garden.patches.length,d.worldLife.bag.length,check.ok&&check.data.version===SAVE_VERSION,await a.save.saver.flush()];
    });
    console.log('収穫、移植、旧版、保存',checks);
    assert.deepEqual(checks,[1,0,true,true]);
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
