import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({cacheDir:process.env.VISIT_CACHE,server:{host:'127.0.0.1',port:5224,hmr:false}});
await server.listen();
let browser;
try {
  const base = server.resolvedUrls.local[0]+'aquarium.html';
  browser = await chromium.launch({channel:process.env.COOP_BROWSER || 'msedge',headless:true,
    args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const host = await browser.newPage({viewport:{width:1100,height:700}});
  const guest = await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const errors = [];
  for (const page of [host,guest]) page.on('pageerror',e=>{ errors.push(e.message); console.error(e.message); });
  const ready = p=>p.waitForFunction(()=>window.__aqua?.room,null,{timeout:90000});
  const click = name=>host.getByRole('button',{name,exact:true}).click({timeout:90000});
  await Promise.all([host.goto(base),guest.goto(base+'?visit-test')]);
  await click('はじめから');
  await host.locator('.sea-world').nth(1).click();
  await click('自由に始める');
  await Promise.all([ready(host),ready(guest)]);
  const home = await guest.evaluate(async()=>{
    const a = window.__aqua;
    a.lineage.active.name = 'こはく';
    a.eat.nutrition.add('algae',7);
    if (!await a.save.saver.flush()) throw Error('save');
    const { reserve } = await import('/src/aquarium/coop/Visit.ts');
    const h = a.lineage.heritage;
    const busy = await reserve(h.world,false).then(release=>{release();return false;},()=>true);
    return {...h,busy,id:a.lineage.active.id};
  });
  assert(home.busy);
  console.log('自宅の同時持ち出しを拒否');
  const invite = async()=>{
    await host.locator('.menu-btn.coop').click();
    await host.locator('#invite input').uncheck();
    await host.locator('#issue').click();
    await host.locator('#exchange').waitFor();
    const url = await host.locator('#exchange textarea').first().inputValue();
    await guest.goto(url);
    await guest.locator('#load-crabs').tap();
    await guest.waitForFunction(()=>document.querySelector('#offer select')?.value==='own-0',null,{timeout:10000});
    assert((await guest.locator('#offer option:checked').textContent()).includes('こはく'));
    await guest.locator('#answer').tap();
    await guest.locator('#answer-box').waitFor();
    const reply = await guest.locator('#answer-box textarea').inputValue();
    assert(!await guest.evaluate(async code=>JSON.stringify(await (await import('/src/aquarium/coop/Link.ts')).unpack(code,'answer')).includes('こはく'),reply));
    await host.locator('#exchange textarea').last().fill(reply);
    await host.locator('#accept').click();
    await host.waitForFunction(()=>!!window.__aqua.room.member);
    await guest.waitForFunction(()=>document.querySelector('video').videoWidth>0);
    assert.deepEqual(await host.evaluate(()=>{
      const p = window.__aqua.room.member;
      return [p.visitor.name,p.visitor.individual,p.visitor.owner,p.editable,p.eat.nutrition.total];
    }),['こはく',home.id,home.owner,false,7]);
  };
  try {
    await guest.evaluate(()=>{
      localStorage.setItem('ppp-aquarium:player-controls',JSON.stringify({map:{KeyQ:'KeyE',KeyE:'KeyQ'}}));
    });
    await invite();
    await guest.keyboard.down('q');
    await host.waitForFunction(()=>window.__aqua.room.controls(window.__aqua.room.member).right);
    assert.equal(await host.evaluate(()=>window.__aqua.room.member.hands[0].held!=null),false);
    await host.locator('.menu-btn.coop').click();
    await host.locator('#participants .visitor').getByRole('button',{name:'見学中'}).click();
    await host.locator('.crab-room header button').click();
    await host.waitForFunction(()=>window.__aqua.room.member.hands[0].close>.3);
    await guest.keyboard.up('q');
    await guest.bringToFront();
    await guest.evaluate(()=>{
      const buttons=Array.from({length:17},()=>({pressed:false,value:0}));
      window.button=(id,on)=>buttons[id]={pressed:on,value:+on};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[{index:0,connected:true,buttons,axes:[0,0,0,0]}]});
    });
    const pad=async(id,on)=>{
      await guest.evaluate(([i,b])=>window.button(i,b),[id,on]);
      await guest.waitForTimeout(140);
    };
    await pad(0,false);
    await pad(7,true);
    await host.waitForFunction(()=>window.__aqua.room.controls(window.__aqua.room.member).right);
    await pad(7,false);
    await pad(9,true);await pad(9,false);
    await guest.locator('#guide[open]').waitFor();
    await pad(1,true);await pad(1,false);
    await guest.locator('#guide[open]').waitFor({state:'hidden'});
    assert.equal(await guest.locator('#focus').getAttribute('aria-pressed'),'false');
    console.log('参加側のキー交換・パッドの鋏・メニュー復帰 OK');
    await host.locator('.sea-pause').click();
    const elapsed = await host.evaluate(()=>window.__aqua.room.member.earned.seconds);
    await host.waitForFunction(t=>window.__aqua.room.member.earned.seconds>t+.1,elapsed);
    await click('水辺の図鑑');
    await host.locator('.tide[open]').waitFor();
    const reading = await host.evaluate(()=>window.__aqua.room.member.earned.seconds);
    await host.waitForFunction(t=>window.__aqua.room.member.earned.seconds>t+.1,reading);
    assert(await host.evaluate(()=>{
      const a=window.__aqua, book=a.save.gather().progress.journal;
      return book.pages.length>0 && book.pages.every(p=>p.notes.every(n=>n.by===a.lineage.activeId));
    }));
    await host.locator('.tide[open] header button').click();
    await host.locator('#aqua-status .status-close').click();
    console.log('図鑑中も訪問者の時間が進み、世界と個体の記録を分離');
    await guest.keyboard.down('w');
    await host.waitForFunction(()=>window.__aqua.room.member.crab.speed>.05);
    await guest.keyboard.up('w');
    const hostId = await host.evaluate(async()=>{
      const a = window.__aqua, p = a.room.member;
      p.eat.nutrition.add('fish',5);
      if (!await a.save.saver.flush()) throw Error('host save');
      const d = a.save.gather();
      return [d.lineage.heritage.world,d.player.residents.length,d.lineage.crabs.length];
    });
    assert.notEqual(hostId[0],home.world);
    assert.deepEqual(hostId.slice(1),[0,1]);
    await guest.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('crab-return:') && JSON.parse(localStorage[k]).earned.food.includes(5)));
    console.log('通常水槽2で途中招待・権限切替・個体分離・経験の控え OK');
    await guest.locator('#exit').tap();
    await guest.locator('#offer').waitFor();
    await host.waitForFunction(()=>!window.__aqua.room.member);
    assert.deepEqual(await host.evaluate(async()=>{
      const a = window.__aqua;
      await a.save.saver.flush();
      const d=a.save.gather();
      return [d.worldLife.visitors[0].owner,d.lineage.heritage.world,d.lineage.crabs.length];
    }),[home.owner,hostId[0],1]);
    await invite();
    await guest.waitForFunction(()=>document.querySelector('video').currentTime>.2);
    await guest.goto(base+'?visit-test');
    await ready(guest);
    const state = ()=>guest.evaluate(()=>{
      const a=window.__aqua;
      return [a.lineage.heritage.world,a.lineage.active.id,a.eat.nutrition.total,a.lineage.active.life.lifetime.food.fish?.nutrition];
    });
    assert.deepEqual(await state(),[home.world,home.id,12,5]);
    await guest.reload();
    await ready(guest);
    assert.deepEqual(await state(),[home.world,home.id,12,5]);
    const generation = await guest.evaluate(async()=>{
      const { candidates, Trip, progress, comeHome } = await import('/src/aquarium/coop/Visit.ts');
      const a = window.__aqua, d = structuredClone(a.save.loaded.data);
      const t = candidates(d,1)[0], trip = new Trip(t,()=>{});
      const k = 'crab-return:1:'+t.crab.world;
      const p = progress();
      p.seconds=1;
      p.food[0]=8;
      trip.checkpoint(p);
      trip.checkpoint(p);
      trip.checkpoint({...p,seconds:1e9});
      const earned = JSON.parse(localStorage.getItem(k)).earned;
      d.saveId='different-generation';
      let saves=0;
      await comeHome({save(){saves++;}},d);
      localStorage.removeItem(k);
      return [earned.food[0],earned.seconds,saves,d.player.nutrition.total];
    });
    assert.deepEqual(generation,[8,1,0,12]);
    console.log('古い世代への反映・異常な経験・再送を拒否');
    await host.goto(base+'?habitats');
    await ready(host);
    await host.locator('.menu-btn.coop').click();
    await host.locator('#invite input').uncheck();
    await host.locator('#issue').click();
    await host.locator('#exchange').waitFor();
    await guest.goto(await host.locator('#exchange textarea').first().inputValue());
    await guest.locator('select').selectOption('young');
    await guest.locator('#answer').tap();
    await guest.locator('#answer-box').waitFor();
    await host.locator('#exchange textarea').last().fill(await guest.locator('#answer-box textarea').inputValue());
    await host.locator('#allow-work').check();
    await host.locator('#accept').click();
    await guest.locator('#help').tap();
    await guest.locator('#destinations button').nth(1).tap();
    const destination=()=> {
      const a=window.__aqua, c=a.room.member.crab;
      return a.tanks.at(c.x,c.y+c.radius,c.z)?.garden.temperature;
    };
    await host.waitForFunction(destination);
    const old = await host.evaluate(destination);
    await guest.waitForTimeout(800);
    await guest.locator('#help').tap();
    await guest.getByRole('button',{name:'＋1℃'}).tap();
    await host.waitForFunction(t=>{
      const a=window.__aqua, c=a.room.member.crab, h=a.crab;
      return a.tanks.at(c.x,c.y+c.radius,c.z)?.garden.temperature===t+1 && !a.tanks.at(h.x,h.y+h.radius,h.z);
    },old);
    console.log('別の水槽へ単独で移動・温度の調節 OK');
    assert.deepEqual(errors,[]);
    console.log('退出・再参加・ページ離脱・帰還と再読込で二重加算なし OK');
  } catch(e) {
    console.error(await host.locator('.crab-room [role=status]').textContent().catch(()=>''),await guest.locator('[role=status]').first().textContent({timeout:1000}).catch(()=>''));
    throw e;
  }
} finally { await browser?.close(); await server.close(); }
