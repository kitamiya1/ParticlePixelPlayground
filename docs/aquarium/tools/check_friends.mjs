// Run with Playwright on NODE_PATH. A fresh context for each case, never the user's profile.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({server:{host:'127.0.0.1',port:5337,strictPort:false,hmr:false}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({channel:process.env.FRIEND_BROWSER||'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  const base=server.resolvedUrls.local[0]+'aquarium.html?';
  const cases={rod:'friends=rod',sand:'friends=sand',pedal:'trial=workshop&start=pedal&friends=pedal',lift:'trial=machines&start=lift&friends=lift',save:'field=standard',host:'coop=host'};
  for (const name of process.argv.length>2?process.argv.slice(2):Object.keys(cases)) {
    const mobile=name==='sand';
    const page=await browser.newPage(mobile?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{viewport:{width:980,height:640}});
    const errors=[];
    try {
    page.on('pageerror',e=>{errors.push(e.message);console.error(String(e.stack).slice(0,450));});
    await page.goto(base+cases[name]);
    const ready=()=>page.waitForFunction(()=>window.__aqua,null,{timeout:120000});
    await ready();
    const capture=async()=>{
      if (!process.env.FRIEND_SHOTS) return;
      const run='../回_'+new Date(Date.now()+9*3600000).toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','_');
      await mkdir(run);
      await page.screenshot({path:run+'/'+name+'.png'});
      console.log(run);
    };
    const action=async text=>{
      const b=page.getByRole('button',{name:text,exact:true}).first();
      await (mobile?b.tap({timeout:5000}):b.click({timeout:5000}));
    };
    const step=async count=>page.evaluate(k=>{
      const a=window.__aqua;
      a.freeze=false;
      try { a.step(k,1/60,false); } finally { a.freeze=true; }
    },count);
    const state=()=>page.evaluate(()=>{
      const a=window.__aqua,n=a.lineage.mate,r=a.blocks.find(b=>b.kind==='rod');
      const body=c=>[c.x,c.y,c.z,c.heading].map(v=>+v.toFixed(2));
      const joint=[...a.equip.joints.values()].find(j=>j.kind==='pedalBin');
      return {player:body(a.crab),mate:body(n.ctrl),order:n.order,mode:n.mode,region:n.ctrl.region,rescues:n.rescues,
        sand:n.ctrl.sandHeld,strokes:n.ctrl.digStrokes,held:a.grab.holding?.kind,holders:r?.holders,rod:r?.p,
        pedal:joint&&[joint.value,joint.press.center],switch:a.machines?.snapshot().controls,toast:document.querySelector('#aqua-toast')?.textContent,
        friends:a.save.gather().lineage.friends,buttons:[...document.querySelectorAll('#friend-panel button')].map(b=>b.innerText).join(',')};
    });
    if (name==='host') {
      // Host-only ICE, separate profiles, no external signalling or invite recipient.
      await page.locator('#invite input').uncheck();
      await page.locator('#issue').click();
      await page.locator('#exchange').waitFor();
      const invite=await page.locator('#exchange textarea').first().inputValue();
      const guest=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
      guest.on('pageerror',e=>errors.push(e.message));
      await guest.goto(invite);
      await guest.waitForFunction(link=>document.querySelector('#offer textarea')?.value===link,invite);
      await guest.locator('select').selectOption('adult');
      await guest.locator('#answer').tap();
      await guest.locator('#answer-box').waitFor();
      await page.locator('#exchange textarea').last().fill(await guest.locator('#answer-box textarea').inputValue());
      await page.locator('#accept').click();
      await page.waitForFunction(()=>window.__aqua.room.member?.crab.grounded);
      await guest.waitForFunction(()=>document.querySelector('video')?.videoWidth>0);
      await page.evaluate(()=>{
        const a=window.__aqua, n=a.lineage.mate, r=a.blocks.find(b=>b.kind==='rod');
        n.direct('stay');
        n.ctrl.teleport(r.p[0]-.28,r.p[2]-.37,r.p[1]+.04);
        n.ctrl.heading=0;
        a.freeze=true;
      });
      await step(35);
      await page.keyboard.press('2');
      await page.keyboard.down('e');
      await step(25);
      await page.keyboard.press('2');
      await step(60);
      const joined=await page.evaluate(()=>{
        const a=window.__aqua;
        return [a.grab.partners.length,a.room.member.hands[0].partners.length,a.grab.holding?.holders];
      });
      console.log('host + guest + friend',joined);
      assert.deepEqual(joined,[3,3,2]);
      await page.keyboard.press('2');
      await step(3);
      assert.deepEqual(await page.evaluate(()=>{
        const a=window.__aqua;
        return [a.grab.partners.length,a.room.member.hands[0].partners.length,a.grab.holding?.holders];
      }),[2,2,1]);
      await page.keyboard.up('e');
      await guest.close();
      assert.deepEqual(errors,[]);
      continue;
    }
    await page.evaluate(()=>{window.__aqua.freeze=true});
    await step(60);
    console.log(name);
    if(name!=='save') {
      assert.equal(await page.evaluate(()=>window.__aqua.save.saver.suspended),true);
      await capture();
      await action('鋏であいさつ');
      await step(14);
      assert.equal((await state()).friends[0].waves,1);
      if(name==='rod') {
        await page.keyboard.down('e');
        await step(34);
        await page.keyboard.press('2');
        await step(75);
        const before=await state();
        assert.equal(before.holders,2,JSON.stringify(before));
        await page.keyboard.down('s');
        await step(36);
        await page.keyboard.up('s');
        const carried=await state();
        assert.equal(carried.holders,2);
        const move=Math.hypot(...carried.rod.map((v,i)=>v-before.rod[i]));
        console.log('共同運搬',move.toFixed(2));
        assert(move>.08);
        await page.keyboard.press('2');
        await step(4);
        const stopped=await state();
        assert(stopped.held==='rod' && stopped.holders===1,'仲間の解除で操作中の鋏を離さない');
        await page.keyboard.press('2');
        await step(66);
        assert.equal((await state()).holders,2,'もう一度挟む');
        await page.keyboard.press('1');
        await action('押さえて');
        await page.keyboard.up('e');
        await step(24);
        assert.equal((await state()).holders,1);
        await page.keyboard.press('1');
        await action('離して');
        await step(8);
        assert.equal((await state()).holders,0);
        assert.equal(await page.evaluate(()=>window.__aqua.grab.partners.length),0);
      } else {
        await action('仲間');
        if(name==='sand')await action('ひとかき掘る');
        if(name==='pedal')await action('踏み板へ');
        if(name==='lift')await action('スイッチ · 巻く');
        await step(name==='pedal'?300:170);
        const done=await state();
        if (name==='sand') {
          assert(done.sand>0 && done.strokes===1,JSON.stringify(done));
          await action('仲間');
          await action('一度盛る');
          await step(100);
          const placed=await state();
          console.log('ひとかき・盛土',done.sand,placed.sand,placed.strokes);
          assert(placed.sand<done.sand && placed.strokes===2,JSON.stringify(placed));
          await action('仲間');
          await action('自由に');
          await step(100);
          assert.equal((await state()).strokes,2);
          await page.setViewportSize({width:390,height:844});
          await action('仲間');
          await action('ついてきて');
          await step(10);
          assert.equal((await state()).order,'follow');
        }
        if(name==='pedal'){
          assert(done.pedal[0]>.8,JSON.stringify(done));
          await action('仲間');
          await action('おいで');
          await step(205);
          const back=await state();
          console.log('踏み板',done.pedal[0],back.pedal[0]);
          assert(back.pedal[0]<.2,JSON.stringify(back));
        }
        if(name==='lift'){
          assert.equal(done.switch[0][1],1);
          for(const label of ['下ろす','停止']) {
            await action('仲間');
            await action('スイッチ · '+label);
            await step(40);
          }
          assert.equal((await state()).switch[0]?.[1]??0,0);
        }
      }
    } else {
      const validation=await page.evaluate(async()=>{
        const a=window.__aqua;
        const {validateSave}=await import('/src/aquarium/AquaSave.ts');
        const d=a.save.gather();
        delete d.lineage.friends;
        const legacy=validateSave(d,a.save.ctx);
        d.lineage.friends=[null,{id:'missing'},{id:'mate',waves:Infinity,together:-4},{id:'mate',waves:10}];
        const clean=validateSave(d,a.save.ctx);
        const n=a.lineage.mate;
        a.crab.teleport(n.x-.82,n.z,n.y+.12);
        return [legacy.ok,clean.ok && clean.data.lineage.friends];
      });
      assert(validation[0] && validation[1].length===1 && validation[1][0].waves===0,JSON.stringify(validation));
      await step(15);
      await action('仲間');
      await action('鋏であいさつ');
      await page.keyboard.press('2');
      await step(12);
      assert.equal((await state()).order,'follow');
      await page.keyboard.press('2');
      assert.equal((await state()).order,'stay');
      await action('仲間');
      await action('見張り');
      await step(110);
      const before=await state();
      assert.equal(before.strokes,0);
      assert(await page.evaluate(()=>window.__aqua.save.saver.flush()));
      await page.reload();
      await ready();
      const after=await state();
      assert.equal(after.friends[0].waves,1);
      assert.equal(after.order,'free');
      console.log('旧形式・不正値・再開',after.order);
      const child=await page.evaluate(()=>{
        const a=window.__aqua;
        a.freeze=true;
        const r=a.lineage.addTest(a.crab.x+.8,a.crab.y+.08,a.crab.z,{sandBridge:true},0);
        r.body.limbs.lost=['clawL','clawR'];
        a.lineage.spawn(r);
        return r.id;
      });
      await step(10);
      await action('仲間');
      await page.locator('#friend-panel select').selectOption(child);
      await action('鋏であいさつ');
      await action('仲間');
      assert.equal(await page.locator('#friend-panel').getByText('ひとかき掘る').count(),0);
      await action('見張り');
      assert(!(await state()).friends.some(f=>f.id===child),'テスト個体は保存しない');
      const ability=await page.evaluate(id=>{
        const a=window.__aqua,n=a.lineage.npcs.get(id);
        n.direct('free');
        return [n.ctrl.abilities.sandBridge,n.ctrl.digLeft,n.ctrl.digRight];
      },child);
      await step(20);
      assert.deepEqual(ability,[true,false,false]);
      assert.equal(await page.locator('.friends.working').count(),0,'既存の個体記録から解除できる');
    }
    assert.deepEqual(errors,[]);
    } catch(error) {
      console.error(name,String(error).slice(0,750));
      process.exitCode=1;
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await server.close();
}
