// Vite の atlas.html?set=materials で実行。選択、描画条件を変更する。結果は保存しない。
// 8 回描画ごとに 1 画素読み戻して同期。初回描画を除いた 5 組の中央値。MAE は全画面の RGB 平均絶対差。
import {catalog} from '/src/aquarium/StudyCatalog.ts';
import {fabricLimit} from '/src/aquarium/StudyFabric.ts';
import {samples} from '/src/aquarium/StudyMaterials.ts';

export async function testMaterials(ids=samples){
  const el=id=>document.getElementById(id), change=(id,value)=>{
   const elem=el(id);
   if(typeof value==='boolean')elem.checked=value;else elem.value=value;
   elem.dispatchEvent(new Event('change'));
  }, wait=ms=>new Promise(res=>setTimeout(res,ms));
  const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2'),data=new Uint8Array(4);
  if(!el('materials')||el('materials').hidden||el('spin').getAttribute('aria-pressed')==='true')
    throw Error('家具の品質比較を開き、自動回転を止めてください');
  change('studio',false);
  change('sideLight',false);
  change('grip',false);
  const results=[];
  for(const id of ids){
   change('model',id);
   for(let i=0;i<160&&!el('info').textContent.includes('取得');i++)await wait(40);
   if(!el('info').textContent.includes('取得'))throw Error('load '+id);
   const row=catalog.find(r=>r.id===id);
   const times=[];
   for(let n=0;n<7;n++){
     const t=performance.now();
     row.build();
     times.push(performance.now()-t);
   }
   const result={id,glb:el('info').textContent.split('\n')[3],buildMs:+times.sort((a,b)=>a-b)[3].toFixed(2)};
   for(const px of [false,true]){
    change('pixel',px);
    let orig;
    for(const mode of ['original','current','port']){
      change('viewMode',mode);
      const render=()=>el('sideLight').dispatchEvent(new Event('change'));
      const sync=()=>gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
      render();sync();
      const ticks=[];
      for(let i=0;i<5;i++){
        const start=performance.now();
        for(let j=0;j<8;j++)render();
        sync();
        ticks.push((performance.now()-start)/8);
      }
      const key=(px?'pixel_':'normal_')+mode;
      result[key+'Ms']=+ticks.sort((a,b)=>a-b)[2].toFixed(3);
      const p=new Uint8Array(canvas.width*canvas.height*4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,p);
      if(mode==='original')orig=p;
      else {
        let delta=0;
        for(let j=0;j<p.length;j++)delta+=Math.abs(p[j]-orig[j]);
        result[key+'MAE']=+(delta/(canvas.width*canvas.height*3)).toFixed(4);
        // 布類は形状も変更。原本との差がなくなったときは変形処理の脱落を検出する。
        if(mode==='port'&&fabricLimit(id)&&!px&&delta===0)throw Error(id+' 布の変位なし');
        if(mode==='port'&&!fabricLimit(id)&&result[key+'MAE']>.1)throw Error(id+' 原本との差を確認 '+key);
        if(mode==='current'&&delta===0)throw Error(id+' 頂点色の対照がありません');
      }
    }
   }
   results.push(result);
  }
  if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL エラー');
  change('viewMode','all');
  return results;
}
