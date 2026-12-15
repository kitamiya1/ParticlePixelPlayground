// NODE_PATH の Playwright と既存ブラウザを使用。devclean begin run の出力先を引数に指定する。
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)('playwright');
assert(process.argv[2],'検証用の出力先を指定してください');
const dir=resolve(process.argv[2]);
process.env.TEMP=process.env.TMP=process.env.TMPDIR=dir;
const server=await createServer({cacheDir:dir+'/cache',server:{host:'127.0.0.1',port:5758,strictPort:false,hmr:false,watch:null}});
let browser;
try{
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  const page=await browser.newPage({viewport:{width:412,height:840},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(90000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,450));});
  const wait=f=>page.waitForFunction(f,null,{timeout:120000});
  const shot=s=>page.screenshot({path:dir+'/'+s+'.png'});
  const btn=s=>page.locator('.landscape-editor [data-do="'+s+'"]').tap();
  const tap=(x,y)=>page.touchscreen.tap(x,y);
  const drag=async (x,y,u,v)=>{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(u,v,{steps:6});await page.mouse.up();
  };
  await page.goto(url+'aquarium.html?landscape=1',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__fieldEd?.landscape&&window.__aqua);
  await page.waitForTimeout(750);
  const capacity=await page.evaluate(async()=>{
    const {Landscape}=await import('/src/aquarium/Landscape.ts');
    const {LandscapeBrush,BrushSettings}=await import('/src/aquarium/LandscapeBrush.ts');
    const w=__aqua.world.previewBed(new Landscape()),s=new BrushSettings();
    const brush=new LandscapeBrush(w,structuredClone(__fieldEd.draft),s,()=>1);
    s.radius=6;s.density=1;s.mix=['0','1','2','3'];s.scale=.2;
    for(let i=0;i<14;i++)brush.grow([-16+i%5*8,1.25,-8+Math.floor(i/5)*8],true);
    const data=w.landscape.encode();
    let rejects=false;
    try{Landscape.read('[1,[],[[1,2,3]],[]]');}catch{rejects=true;}
    return [Landscape.read(data).details.length,data.length,rejects];
  });
  console.log('大量配置・保存文字数・不正値拒否',capacity);
  assert(capacity[0]===1600&&capacity[1]<75000&&capacity[2]);
  await drag(88,316,294,294);
  const count=()=>page.evaluate(()=>__fieldEd.landscape.brush.bed.cells.size);
  assert(await count()>0);
  await btn('undo');assert.equal(await count(),0);await btn('redo');
  const before=await count();
  const touch=await page.context().newCDPSession(page);
  const finger=(type,...xs)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:490,id}))});
  await finger('touchStart',120);await finger('touchMove',210);await finger('touchStart',210,275);await finger('touchEnd');
  assert.equal(await count(),before);
  await btn('tab:底質');await drag(116,350,244,445);
  await btn('tab:自然物');await tap(183,301);
  await btn('mix:2');await tap(149,365);
  await btn('tab:景観');await tap(157,307);
  await btn('tool:paste');await tap(305,470);
  await btn('tab:造成');await btn('tool:tunnel');await drag(94,478,252,505);
  await btn('tab:自然物');await btn('tool:single');await btn('kind:ludwigia');await tap(300,234);
  await btn('tab:確認');await btn('tool:start');await tap(222,404);
  const draft=await page.evaluate(()=>{
    const e=__fieldEd,b=e.landscape.brush.bed;
    return [b.cells.size,b.cuts.length,b.details.length,e.draft.clones.length,JSON.stringify(e.draft).length,!!e.start.pos];
  });
  console.log('制作',draft);
  assert(draft.every(Boolean));
  await btn('view');await page.waitForTimeout(500);await shot('made');
  await Promise.all([page.waitForEvent('domcontentloaded'),btn('play')]);
  await wait(()=>window.__aqua&&__aqua.kitPlantView.stats.plants>0);
  await page.waitForTimeout(1700);
  const restored=await page.evaluate(()=>{
    const {world:w,kitPlantView,crab:c,decor}=__aqua;
    return [w.landscape.cells.size,w.dig.count,decor.stats.total,kitPlantView.stats.plants,w.dig.exportPrims().length,c.sandHeld];
  });
  console.log('試遊',restored);
  assert.deepEqual(restored,[...draft.slice(0,4),0,0]);
  await shot('walk');
  await page.keyboard.down('w');
  const moved=await page.evaluate(()=>{
    const a=__aqua,c=a.crab,x=c.x,z=c.z;
    a.step(35,1/60,false);
    return Math.hypot(x-c.x,z-c.z);
  });
  await page.keyboard.up('w');
  const result=await page.evaluate(()=>{
    const a=__aqua,c=a.crab,w=a.world;
    const step=n=>a.step(n,1/60,false);
    const pl=a.kitPlantView.placed.find(p=>p.def.id==='ludwigia');
    const [x,y,z]=pl.root;
    c.teleport(x+.30,z+.10,y+.03);c.heading=-Math.PI/2;
    a.camera.placeBehind(c);step(30);a.hold=true;step(30);
    const held=a.grab.held?.name;
    a.hold=false;step(20);
    c.teleport(2,1,w.groundAt(2,1)+.02);c.heading=0;
    step(20);a.dig=true;a.digAim={x:0,y:-.55};step(100);a.dig=false;a.digAim=null;step(15);
    const g=a.plantGrabR,v=a.kitPlantView;
    const p=[x,y+.08*pl.height,z],cand=g.nearest(p);
    if(!cand||g.candIndex!==pl.pid)throw Error('移植する株が見つかりません');
    {
      g.aim(cand.p);g.onGrab();p[0]+=1;
      for(let j=0;j<20;j++)g.stepHeld(.016,p,p);
      const result=g.twist();if(result!=='uproot')throw Error('根株の引き抜き '+result);
      for(let k=0;k<50;k++)if(g.stepHeld(.016,p,p).done){
        g.onRelease('pop');g.flush();v.update();break;
      }
      const prop=a.grab.held;
      if(!prop||!v.carried.has(prop))throw Error('根株が鋏にありません');
      // 中空の流木・隣株を避け、握った位置と根元の差を補って平地に置く。
      const {offset}=v.carried.get(prop);
      prop.p.splice(0,3,2-offset.x,w.groundAt(2,-6)+.02-offset.y,-6-offset.z);
      a.grab.release();v.update();
      if(!v.stats.replanted)throw Error('移植失敗 '+JSON.stringify([prop.p,prop.q,offset,w.surfaceMaterial(2,w.groundAt(2,-6),-6)]));
    }
    const prop=a.decor.item(0).prop;
    const nearby=[...a.decor.ghosts(prop.p[0],prop.p[2],.4)].includes(prop);
    return {held,dug:w.dig.exportPrims().length,sand:c.sandHeld,nearby,replanted:v.stats.replanted};
  });
  console.log('移動・把持・掘削',moved,result);
  assert(moved>.05&&result.dug>0&&result.held&&result.nearby&&result.replanted);
  await page.locator('.ls-return').tap();await wait(()=>__fieldEd.landscape);
  await btn('close');await page.locator('[data-a=landscape]').first().tap();
  assert.equal(await count(),draft[0]);
  // 別タブの空の制作場で、0.2 格子一つの間に高さ 2 の段差を作る。
  await page.close();
  const hill=await browser.newPage({viewport:{width:412,height:840},hasTouch:true,isMobile:true});
  hill.on('pageerror',e=>errors.push(e.message));
  await hill.goto(url+'aquarium.html?landscape=1',{waitUntil:'domcontentloaded'});
  const ready=()=>hill.waitForFunction(()=>window.__fieldEd&&window.__aqua,null,{timeout:120000});
  await ready();
  const action=key=>hill.locator('.landscape-editor [data-do="'+key+'"]').tap();
  await action('more');
  for(const opt of ['hardness','amount'])await hill.locator('[data-opt='+opt+']').press('End');
  await action('more');
  for(let i=0;i<2;i++)await hill.touchscreen.tap(206,420);
  await action('tab:確認');await action('tool:start');await hill.touchscreen.tap(206,529);
  await Promise.all([hill.waitForEvent('domcontentloaded'),action('play')]);
  await ready();
  await hill.evaluate(()=>{const a=__aqua;a.moveYaw=0;a.crab.heading=Math.PI;a.camera.placeBehind(a.crab);});
  await hill.keyboard.down('w');
  const climb=await hill.evaluate(()=>{
    const a=__aqua,c=a.crab;
    const start=c.y,top=a.world.groundAt(0,0);
    let high=c.y;
    for(let i=0;i<10;i++){
      a.step(50,1/60,false);
      high=Math.max(high,c.y);
      if(high>top-.05&&c.climbStats.exits)break;
    }
    return {start,top,high,grabs:c.climbStats.grabs,exits:c.climbStats.exits};
  });
  await hill.keyboard.up('w');
  console.log('段差の登攀',climb);
  assert(climb.grabs&&climb.exits&&climb.top>climb.start+1.5&&climb.high>=climb.top-.05);
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close();}
