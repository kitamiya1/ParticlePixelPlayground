// NODE_PATH の Playwright と Edge。生成した試験データだけを使い、外部へは送信しない。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {preview} from 'vite';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const [out,run,mode='lab']=process.argv.slice(2);
assert.ok(run);
const published=mode==='published';
const server=published?null:await preview({build:{outDir:out},preview:{host:'127.0.0.1',port:5932,strictPort:false}});
const base=server?.resolvedUrls.local[0]??'https://kitamiya1.github.io/ParticlePixelPlayground/';
let browser;
try{
  browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
  const errors=[];
  const mobile={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const open=async(mobileView,url)=>{
    const p=await browser.newPage(mobileView?mobile:{viewport:{width:1280,height:800}});
    p.on('framenavigated',frame=>{if(frame===p.mainFrame())console.log('navigation',new URL(frame.url()).search);});
    p.setDefaultTimeout(25000);
    p.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.message.slice(0,200));});
    p.on('console',m=>{if(m.type()==='error')console.log('browser',m.text().slice(0,140));});
    p.on('dialog',d=>d.accept());
    await p.goto(base+'aquarium.html?'+url,{waitUntil:'domcontentloaded',timeout:90000});
    await p.locator('#studio').waitFor({timeout:150000});
    return p;
  };
  const lab=mode!=='transfer';
  const p=await open(true,lab?'studio=1&mediaLab=1':'studio=1&panel=media');
  const tap=(text,page=p)=>page.getByRole('button',{name:text,exact:typeof text==='string'}).first().tap();
  const shot=async name=>p.screenshot({path:join(run,name+'.png'),timeout:30000});
  const upload=async file=>{
    const choose=p.waitForEvent('filechooser');
    await tap('ファイル・GLB');
    await (await choose).setFiles(file);
    const status=p.locator('.media-library [role=status]');
    await status.filter({hasText:/点を確認/}).waitFor({timeout:50000}).catch(async e=>{console.log(await p.locator('.media-library').innerText());throw e;});
  };
  if(lab){
    await tap('詳細');await tap('素材ライブラリ');
    assert.match(await p.locator('.media-target').innerText(),/テレビ/);
  }
  console.log('studio opened',mode);
  const png=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=240;c.height=140;
    const g=c.getContext('2d');g.fillStyle='#0b7987';g.fillRect(0,0,240,140);
    g.fillStyle='#f8ad43';g.beginPath();g.arc(120,70,44,0,Math.PI*2);g.fill();
    return c.toDataURL().split(',')[1];
  });
  const sample={name:'海.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
  await upload([sample,sample]);
  assert.equal(await p.locator('.media-grid button').count(),1);
  await shot('library');
  await tap(/海.png/);
  await tap('ドット');
  await p.getByText('分類・利用条件・原本').click();
  await p.getByPlaceholder('公開利用条件・作者表示').fill('試験用・無断公開不可');
  if(lab){
    await tap(/に貼る/);await p.waitForTimeout(700);await shot('applied');
    await tap('詳細');await tap('素材ライブラリ');
    assert.match(await p.locator('.media-target').innerText(),/海.png/);
    await p.locator('[data-do=閉じる]').tap();
    await p.locator('[data-do=undo]').tap();
    await p.locator('[data-do=redo]').tap();
    await tap('詳細');await tap('素材ライブラリ');
    assert.match(await p.locator('.media-target').innerText(),/海.png/);
    if(!published){
      const movie=await p.evaluate(async()=>{
        const c=document.createElement('canvas');c.width=160;c.height=90;
        const ctx=c.getContext('2d'),r=new MediaRecorder(c.captureStream(10),{mimeType:'video/webm'});
        const bytes=new Promise(resolve=>r.ondataavailable=async e=>resolve([...new Uint8Array(await e.data.arrayBuffer())]));
        r.start();
        for(let j=0;j<14;j++){ctx.fillStyle='rgb('+j*17+',80,180)';ctx.fillRect(0,0,160,90);await new Promise(r=>setTimeout(r,100));}
        r.stop();return bytes;
      });
      await upload({name:'clip.webm',mimeType:'video/webm',buffer:Buffer.from(movie)});
      await tap(/clip.webm/);await tap('再生');await tap('頭出し');await tap('停止');await tap(/入力に追加/);
      await tap('＋ 追加');await tap('素材ライブラリ');
      await p.locator('.media-grid button').filter({hasText:'海.png'}).tap();
      await p.locator('select[aria-label="新しく置く形"]').selectOption({index:4});
      await tap('テレビの前に新しく置く');
      await tap('＋ 追加');await tap('素材ライブラリ');
      await upload({name:'sample.glb',mimeType:'model/gltf-binary',buffer:model()});
      await tap(/sample.glb/);await tap('テレビの前に新しく置く');
      await p.waitForTimeout(800);await shot('model');
      await tap('詳細');await tap('素材ライブラリ');
      assert.match(await p.locator('.media-target').innerText(),/sample.glb/);
      await p.locator('[data-do=閉じる]').tap();
      await p.reload({waitUntil:'domcontentloaded'});
      await p.locator('#studio').waitFor({timeout:150000});
      await tap(/素材試験・保存/);await tap('試験用の保存・履歴');
      assert.equal(await p.getByText('変更を確認して公開').count(),0);
      await tap('試遊する');
      await p.waitForURL(/studio=play/);
      await p.locator('#studio-back').waitFor({timeout:150000});
      await p.waitForFunction(()=>!!window.__aqua);
      const physics=await p.evaluate(()=>{
        const {props,equip,crab,flex,world}=__aqua;
        const model=props.fieldBodies.get('prop:media~1');
        const book=equip.joints.get('prop:trial-book~1');
        return {arms:book?.hands.length,solid:!!model?.field?.samples.length,mass:model?.mass,
          paper:!!flex.sheetSurface('flex:paper~1')?.attributes.uv,
          tapered:model.field.sd(.3,.45,.3)>0&&model.field.sd(0,0,0)<=0,
          clearance:world.staticContactSolid(crab.x,crab.y+crab.radius,crab.z),
          center:model?.p,player:[crab.x,crab.y,crab.z]};
      });
      console.log('physical placement',physics);
      assert.ok(physics.solid&&physics.arms>0&&physics.mass>0&&physics.tapered&&physics.paper&&physics.clearance>.05);
      await p.waitForTimeout(1500);
      await shot('play');
      await tap('↩ 編集に戻る');
      await p.locator('#studio').waitFor({timeout:150000});
      assert.match(p.url(),/mediaLab/);
    }
    assert.equal(await p.evaluate(()=>localStorage.getItem('aqua.fieldLayout.v1')),null);
  }else{
    await p.locator('select[aria-label="新しく置く形"]').selectOption({index:1});
    await tap('視点の中心に新しく置く');await tap(/制作・保存/);await tap('名前を付けて保存・履歴・共有・正式公開');
    const pending=p.waitForEvent('download');
    await tap('ファイルに保存');
    const download=await pending;
    const bundle=await readFile(await download.path());
    await p.close();
    const pc=await open(false,'studio=1&panel=save');
    const choose=pc.waitForEvent('filechooser');
    await pc.getByText('ファイルから復元').click();
    await (await choose).setFiles({name:'draft.aqua',mimeType:'application/octet-stream',buffer:bundle});
    await pc.locator('.field-studio').waitFor({state:'hidden'});
    await pc.locator('[data-do=追加]').click();await pc.getByText('素材ライブラリ').click();
    await pc.locator('.media-grid button').waitFor();
    assert.match(await pc.locator('.media-grid').innerText(),/1 面/);
    console.log('restored bytes',bundle.length);
  }
  assert.deepEqual(errors,[]);
  console.log(mode,'OK');
}finally{await browser?.close();await server?.close();}
function model(){
  const pos=[0,0,0, .03,0,0, .015,.04,.015, 0,0,.03];
  const data=new Float32Array([...[0,2,1,1,2,3,3,2,0,0,1,3].flatMap(i=>pos.slice(i*3,i*3+3)),0,1,0,0,0,0,.01,0]);
  const header={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    buffers:[{byteLength:data.byteLength}],bufferViews:[{buffer:0,byteLength:144},{buffer:0,byteOffset:144,byteLength:8},{buffer:0,byteOffset:152,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:12,type:'VEC3',min:[0,0,0],max:[.03,.04,.03]},
      {bufferView:1,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:2,componentType:5126,count:2,type:'VEC3'}],
    animations:[{channels:[{sampler:0,target:{node:0,path:'translation'}}],samplers:[{input:1,output:2}]}]};
  const s=JSON.stringify(header),json=Buffer.from(s.padEnd(Math.ceil(s.length/4)*4));
  const ints=(...n)=>Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([ints(0x46546c67,2,28+json.length+data.byteLength,json.length,0x4e4f534a),json,ints(data.byteLength,0x004e4942),Buffer.from(data.buffer)]);
}
