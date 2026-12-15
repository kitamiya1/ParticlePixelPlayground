// Node 24 + Playwright。新規ブラウザコンテキスト内だけで保存と競合を検査する。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const { chromium }=createRequire(import.meta.url)('playwright');
const server=await createServer({cacheDir:process.env.ARCHIVE_TEST_DIR && process.env.ARCHIVE_TEST_DIR+'/cache',
  server:{host:'127.0.0.1',port:5293,hmr:false}});
await server.listen();
let browser;
try {
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1040,height:660}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-500))});
  const base=server.resolvedUrls.local[0];
  await page.goto(base+'pc-tank.html?nosave');
  console.log(await page.evaluate(async()=> (await import('/docs/aquarium/tools/pc_tank_test.js')).testPc()));
  await page.waitForSelector('.archive-frame',{state:'detached'});
  const hand=await page.evaluate(async()=>{
    const {FIELD,boxCenter}=await import('/src/aquarium/AquaField.ts');
    const {buildFieldProps}=await import('/src/aquarium/AquaFieldProps.ts');
    const {createPc,pcKey}=await import('/src/aquarium/PcWorld.ts');
    const {registerHousehold}=await import('/src/aquarium/HouseholdTrial.ts');
    const {AquaComputer,handheldSensors}=await import('/src/aquarium/AquaComputer.ts');
    const id='prop:trial-handheld';
    FIELD.layout.clones.push({src:id,id:id+'~1',t:[6,3,5],r:[0,40,0]});
    registerHousehold();
    const items=buildFieldProps().filter(q=>q.fid===id+'~1');
    if(!items.length)return '未登録';
    const handheld=handheldSensors(items,{fieldBodies:new Map()});
    const p=boxCenter(items[0].box);
    const c=new AquaComputer({shapes:[]},()=>{},false,()=>true,{handheld,ready:()=>true});
    const care=createPc('care',Date.now());
    care.coins=83;
    care.found[2]=3;
    care.harmony=true;
    localStorage.setItem(pcKey('care'),JSON.stringify(care));
    c.press([{p,r:.08,skip:{}}]);
    if(c.open)return '把持中に起動';
    c.press([{p,r:.08,skip:null}]);
    return c.open;
  });
  assert.equal(hand,true);
  const pool=page.frameLocator('.aqua-computer iframe');
  await pool.locator('#notice').filter({hasText:'時刻魚'}).waitFor();
  assert.match(await pool.locator('#coins').innerText(),/83/);
  await pool.locator('#mode').selectOption('creative');
  await pool.locator('#exit').click();
  await page.waitForSelector('.aqua-computer',{state:'detached'});
  assert.deepEqual(await page.evaluate(async()=>{
    const {photoFrames,pcKey}=await import('/src/aquarium/PcWorld.ts');
    return [photoFrames(localStorage.getItem(pcKey('care'))),JSON.parse(localStorage.getItem(pcKey('creative'))).mode];
  }),[2,'creative']);
  console.log('携帯機の複製・旧飼育データ・時刻魚・制作・写真枠 OK');
  await page.goto(base+'aquarium.html');
  const ready=f=>f.waitForFunction(()=>!!window.__aqua,null,{timeout:120000});
  await ready(page);
  const enter=async()=>{
    const home=await page.evaluate(async()=>{
      const a=window.__aqua,{mapPoint}=await import('/src/aquarium/AquaField.ts');
      const pc=a.world.stand.apartment.shapes.find(s=>s.id==='home:computer');
      const {min,max}=pc.pieces.find(p=>p.detail).box;
      a.computer.press([]);
      a.computer.press([{p:mapPoint(pc.matrix,(min[0]+max[0])/2,max[1],(min[2]+max[2])/2),r:.008,skip:null}]);
      return [a.lineage.activeId,a.lineage.active.name,a.captureBody().limbs.lost];
    });
    const frame=await page.locator('.archive-frame iframe').elementHandle();
    const f=await frame.contentFrame();
    await ready(f);
    assert.deepEqual(await f.evaluate(()=>[__aqua.lineage.activeId,__aqua.lineage.active.name,__aqua.captureBody().limbs.lost]),home);
    return f;
  };
  const leave=async()=>{
    await page.locator('.archive-frame button').click();
    await page.waitForSelector('.archive-frame',{state:'detached'});
  };
  await page.evaluate(()=>{__aqua.lineage.active.name='潮見';__aqua.limbs.lose('L2','debug')});
  let f=await enter();
  const step=n=>f.evaluate(n=>__aqua.step(n,1/60,false),n);
  const key=async(code,n)=>{
    await page.keyboard.down(code);
    await step(n);
    await page.keyboard.up(code);
  };
  const at=async(x,y,z)=>f.evaluate(([x,y,z])=>{
    const a=__aqua;
    a.crab.teleport(x,z,y+.02);
    a.crab.heading=Math.PI;
    a.camera.frameSubject(a.crab,4.3,.34);
    a.step(28,1/60,false);
  },[x,y,z]);
  const progress=()=>f.evaluate(()=>__aqua.archive.journal.state);
  await f.getByRole('button',{name:'海図'}).click();
  assert.ok(await f.locator('.archive-guide canvas').isVisible());
  await f.getByRole('button',{name:'海図'}).click();
  await key('w',104);
  await key('b',26);
  assert.equal((await progress()).awake,1);
  await key('Space',75);
  assert.ok(await f.evaluate(()=>__aqua.crab.y>6));
  await at(-12.5,3.25,-2.9);
  await key('f',36);
  assert.ok((await progress()).unearthed);
  await at(-12.5,3.25,-5);
  await key('b',27);
  assert.equal((await progress()).awake,3);
  assert.ok(await f.evaluate(()=>__aqua.crab.abilities.sandBridge));
  await key('n',16);
  assert.ok(await f.evaluate(()=>Math.abs(__aqua.crab.x)<1));
  // 部品を運ぶ過程だけ模擬。実際の接合候補を適用して浮上と保存を確認。
  assert.ok(await f.evaluate(()=>{
    const a=__aqua,m=a.machines,magnet=a.props.fieldBodies.get('prop:kit-magnet');
    const actor={id:'local',at:[...magnet.p],radius:.3,hands:[magnet,null]};
    const pick=m.choices(actor).find(o=>o.command.target==='prop:kit-deck'&&o.label.includes('天板'));
    if(!pick||!m.apply(actor,pick.command))return false;
    a.step(240,1/60,false);
    return m.group(magnet).body.p[1]>3.8;
  }));
  await at(16,9.3,-5.3);
  await key('b',27);
  assert.equal((await progress()).melody,0);
  for(const point of [[16,9.3,-8.7],[20,9.3,-6],[16,9.3,-5.3],[18,9.3,-7],[0,11.4,-9.5]]){
    await at(...point);
    await key('b',27);
  }
  assert.equal((await progress()).awake,15);
  const before=await page.evaluate(()=>[__aqua.crab.x,__aqua.crab.z,__aqua.world.dig.count]);
  assert.ok(await page.evaluate(()=>__aqua.save.gather().progress.flags.tidalArchive));
  await leave();
  const after=await page.evaluate(()=>[__aqua.crab.x,__aqua.crab.z,__aqua.world.dig.count]);
  assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1])<.1&&before[2]===after[2]);
  console.log('入場・個体・移動・飛行・掘削・転送・磁気浮上・全4地点・帰還 OK');
  f=await enter();
  assert.equal((await progress()).awake,15);
  assert.ok(await f.evaluate(()=>__aqua.world.dig.count>0&&__aqua.machines.links.size===1));
  await page.setViewportSize({width:844,height:390});
  await f.getByRole('button',{name:'海図'}).click();
  const keyName=await page.evaluate(()=>{
    const key=Object.keys(localStorage).find(k=>k.startsWith('ppp.tidal-archive.'));
    localStorage.setItem(key,'future');
    return key;
  });
  await leave();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),keyName),'future');
  await page.setViewportSize({width:390,height:844});
  f=await enter();
  assert.match(await f.evaluate(()=>__aqua.archive.journal.note),/保護中/);
  await leave();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),keyName),'future');
  assert.deepEqual(errors,[]);
  console.log('再入場・地形と工作の復元・競合保護 OK');
} finally {
  await browser?.close();
  await server.close();
}
