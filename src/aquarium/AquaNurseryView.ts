import * as THREE from 'three';
import { triGeometry, type AquariumRenderer } from './AquariumRenderer';
import { withCellScale, type TriMesh } from '../render/pixelmesh/MeshBuild';
import type { TankInstance } from './AquaTankSpace';
import { STUDY_SCALE, WORLD_PER_MM, sizeRatio } from './AquaCreatureSize';
import { shrimpVariety } from './StudyLife';
import { planted } from './StudyHabitats';
import { openNursery, advanceNursery, breedBee, environment, tend, CARE, type CareAction, type Conditions, type Bee } from './AquaNursery';
import './nursery.css';

const pct=(f:number)=>Math.round(100*f)+'%';
const plain=(a:Bee)=>'#'+a.id+' '+a.name;
const stockName=(a:Bee)=>plain(a)+(a.isolated?'・隔離':a.age<CARE.adult?'・稚エビ':a.sex==='F'?' ♀':' ♂');

export function mountNursery(t:TankInstance,view:AquariumRenderer,temporary:boolean,release:()=>void) {
  const {scene,solid}=view.equipHost();
  const group=new THREE.Group();
  scene.add(group);
  const {origin,yaw,bounds,habitat,substrate,circulation}=t.placement;
  group.position.set(...origin);
  group.rotation.y=yaw;
  const conditions=():Conditions=>({light:t.lamp.gain>0,fresh:habitat==='fresh',substrate,depth:bounds.waterY-substrate,flow:circulation});
  let storage:Storage|null=null;
  if(!temporary)try{storage=localStorage;}catch{/* このタブ内だけで遊ぶ */}
  const record=openNursery(storage,Date.now()), n=record.n;
  const geometry=new Map<string,THREE.BufferGeometry>();
  const meshes=new Map<number,THREE.Mesh>();
  const unit=sizeRatio(STUDY_SCALE.redBee);
  // 同色の稚エビと同じ生育段階の株は形状を共有。スロットの移植は位置の更新だけ。
  function mesh(id:number,key:string,make:()=>TriMesh) {
    let geo=geometry.get(key);
    if(!geo) {
      geo=triGeometry(withCellScale(1.65,make));
      geometry.set(key,geo);
    }
    let m=meshes.get(id);
    if(!m){
      m=new THREE.Mesh(geo,solid);
      group.add(m);
      meshes.set(id,m);
    }
    m.geometry=geo;
    m.visible=true;
    return m;
  }
  const divider=t.divider??bounds.maxX;
  const width=Math.min(5,divider-.5),depth=Math.min(3,bounds.maxZ-.75);
  const sphere=new THREE.SphereGeometry(1,8,6);
  const shadow=new THREE.MeshBasicMaterial({color:0x182830,transparent:true,opacity:.29,depthWrite:false});
  const shadows=new Map<number,THREE.Mesh>();
  const ground=(x:number,z:number)=>t.world.dig.count?
    t.world.contactSurfaceBelow(x,bounds.topY-.65,z):t.world.groundAt(x,z);
  const shimmer=new THREE.MeshBasicMaterial({color:0xb7f1f4,transparent:true,opacity:.65,depthWrite:false});
  const bubbles=Array.from({length:14},(_,i)=>{
    const m=new THREE.Mesh(sphere,shimmer);
    m.scale.setScalar(.026+i%4*.011);
    group.add(m);
    return m;
  });
  function refreshModels(){
    for(const m of meshes.values())m.visible=false;
    for(const bed of n.beds){
      const stage=Math.max(1,Math.ceil(bed.growth*3));
      const m=mesh(-bed.slot-1,bed.kind+'-'+stage+'-'+bed.hue,()=>planted(bed.kind,stage/3,bed.hue));
      const x=(bed.slot%3-1)*width*.56, z=depth*(bed.slot<3?.61:-.63);
      m.position.set(x,ground(x,z),z);
      m.scale.setScalar(WORLD_PER_MM);
    }
    for(const a of n.stock){
      const white=Math.round(a.white*8), red=Math.round(a.red*5);
      const m=mesh(a.id,'bee-'+white+'-'+red,()=>shrimpVariety(true,.4+white*.16,red/5));
      m.scale.setScalar(unit*(.28+.72*a.age/CARE.adult));
      if(!shadows.has(a.id)){
        const s=new THREE.Mesh(sphere,shadow);
        shadows.set(a.id,s);
        group.add(s);
      }
    }
  }

  const toggle=document.createElement('button');
  toggle.className='care-open';
  toggle.textContent='飼育手帳';
  const panel=document.createElement('dialog');
  panel.id='aqua-care';
  panel.setAttribute('aria-label','エビと水草の飼育手帳');
  panel.innerHTML=`
    <header><strong>飼育手帳</strong><span>淡水の比較槽</span><button data-act="close" aria-label="手帳を閉じる">閉じる</button></header>
    <p class="care-note"></p>
    <nav><button data-tab="water">水槽</button><button data-tab="bee">エビ</button><button data-tab="plant">水草</button></nav>
    <section data-page="water">
      <p id="care-water"></p>
      <div><button data-act="feed">餌をまく</button><button data-act="clean">底を掃除</button></div>
      <div><button data-act="air"></button><button data-act="helper"></button></div>
      <p>自動給餌は、餌が残り少ないときに収穫した水草を1束使います。比較槽の保護個体は捕食されません。</p>
    </section>
    <section data-page="bee">
      <label>観察する個体<select id="care-member"></select></label><p id="care-bee"></p>
      <button data-act="isolate"></button>
      <hr>
      <div><label>母親<select id="care-mother"></select></label><label>父親<select id="care-father"></select></label></div>
      <label>子の系統名<input id="care-name" placeholder="空欄なら母と同じ" maxlength="14"></label>
      <button data-act="breed">ペアを組む</button><p id="care-brood"></p>
    </section>
    <section data-page="plant">
      <label>株を選ぶ<select id="care-bed"></select></label><p id="care-plant"></p>
      <div><button data-act="divide">株分け</button><button data-act="transplant">移植</button><button data-act="harvest">収穫</button></div>
      <p>点灯中に育ちます。75%で株分け、100%で収穫できます。空いた場所へ移植してみましょう。</p>
    </section>
    <output aria-live="polite"></output><small></small>`;
  document.body.append(toggle,panel);
  const get=<T extends HTMLElement=HTMLElement>(q:string)=>panel.querySelector<T>(q)!;
  const member=get<HTMLSelectElement>('#care-member'), mother=get<HTMLSelectElement>('#care-mother'),
    father=get<HTMLSelectElement>('#care-father'), beds=get<HTMLSelectElement>('#care-bed');
  const button=(action:string)=>get<HTMLButtonElement>('[data-act='+action+']');
  const show=(q:string,text:string)=>{const el=get(q);if(el.textContent!==text)el.textContent=text;};
  const notice=(text:string)=>show('output',text);
  function options(input:HTMLSelectElement,list:[number,string][]) {
    const current=input.value;
    if(input.options.length===list.length&&list.every(([id,label],i)=>input.options[i].text===label&&input.options[i].value===String(id)))return;
    input.replaceChildren(...list.map(([id,label])=>new Option(label,String(id))));
    if(list.some(([id])=>String(id)===current))input.value=current;
  }
  function drawBook(){
    const c=conditions(), env=environment(n,c);
    show('.care-note','レッドビー '+n.stock.length+'匹　水草 '+n.beds.length+'株　収穫 '+n.cuttings+'束');
    show('#care-water',env.status+'　'+(c.light?'点灯':'消灯')+'\n酸素 '+pct(env.oxygen)+'　汚れ '+pct(n.waste)+'　餌 '+pct(n.food));
    button('air').textContent=n.bubbles?'気泡を止める':'気泡を出す';
    button('helper').textContent=n.helper?'自動給餌・ろ過を止める':'自動給餌・ろ過を始める';
    options(member,n.stock.map(a=>[a.id,stockName(a)]));
    const selected=n.stock[Number(member.value)-1];
    const parent=(id:number)=>id?plain(n.stock[id-1]):'不明';
    show('#care-bee','白帯 '+pct(selected.white)+'　紅の濃さ '+pct(selected.red)+'　成長 '+pct(selected.age/CARE.adult)+
      '\n母 '+parent(selected.mother)+'　父 '+parent(selected.father));
    button('isolate').textContent=selected.isolated?'みんなの側に戻す':'仕切りの奥へ隔離';
    button('isolate').disabled=n.eggs?.young[0].mother===selected.id;
    for(const [input,sex] of [[mother,'F'],[father,'M']] as const){
      options(input,n.stock.filter(a=>a.sex===sex&&!a.isolated&&a.age>=CARE.adult).map(a=>[a.id,plain(a)]));
    }
    const reason=n.eggs?'母 '+parent(n.eggs.young[0].mother)+' が抱卵中。'+(env.fit?'あと約'+Math.ceil(n.eggs.seconds)+'秒':'環境が整うのを待っています。')
      :n.stock.length>=CARE.shrimp?'この槽は満員です。':!env.fit?'水質を整えましょう。':n.food<.28?'餌が不足しています。'
      :!mother.value||!father.value?'成体のペアが必要です。':'';
    show('#care-brood',reason||'紅白の模様を選んでみましょう。約90秒で稚エビが生まれます。');
    button('breed').disabled=!!reason;
    options(beds,n.beds.map(p=>[p.slot,(p.slot+1)+'　'+(p.kind==='grass'?'ショートヘアーグラス':'ブセファランドラ')]));
    const bed=n.beds.find(p=>p.slot===Number(beds.value))!;
    show('#care-plant','生育 '+pct(bed.growth)+'　'+(bed.hue?'変わり葉':'基本色')+'　'+(bed.kind==='grass'?'走出枝':'根茎'));
    button('divide').disabled=bed.growth<.75||n.beds.length>=CARE.plants;
    button('transplant').disabled=n.beds.length>=CARE.plants;
    button('harvest').disabled=bed.growth<1||n.cuttings>=99;
    show('small',record.status());
  }
  function select(tab:string){
    for(const b of panel.querySelectorAll<HTMLButtonElement>('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
    for(const s of panel.querySelectorAll<HTMLElement>('[data-page]'))s.hidden=s.dataset.page!==tab;
    drawBook();
  }
  function progress() {
    const born=advanceNursery(n,conditions(),Date.now());
    if(born){notice('稚エビが'+born+'匹生まれました。');toggle.textContent='飼育手帳・孵化';}
    return born;
  }
  function commit(){
    record.save();
    refreshModels();
    drawBook();
  }
  select('water');
  progress();
  commit();
  toggle.onclick=()=>{
    release();
    progress();
    drawBook();
    toggle.textContent='飼育手帳';
    panel.showModal();
  };
  panel.onclose=()=>{release();toggle.blur();};
  panel.onkeydown=e=>e.stopPropagation();
  panel.onkeyup=e=>e.stopPropagation();
  panel.onchange=drawBook;
  panel.onclick=e=>{
    if(!(e.target instanceof HTMLButtonElement))return;
    const {tab,act}=e.target.dataset;
    if(tab){select(tab);return;}
    if(act==='close'){panel.close();return;}
    if(!act)return;
    progress();
    let ok=false;
    if(act==='breed'){
      const name=get<HTMLInputElement>('#care-name');
      ok=breedBee(n,conditions(),Number(mother.value),Number(father.value),name.value);
      if(ok)name.value='';
    }else{
      const id=Number((act==='isolate'?member:beds).value);
      const moving=n.beds.find(p=>p.slot===id);
      ok=tend(n,act as CareAction,id);
      if(ok&&moving&&act==='transplant'){drawBook();beds.value=String(moving.slot);}
    }
    const result:Record<string,string>={breed:'抱卵を確認しました。',clean:'底を掃除しました。',feed:'餌をまきました。',
      divide:'新しい株を植えました。',harvest:'水草を1束収穫しました。',transplant:'空いた場所に移植しました。',isolate:'個体を移しました。'};
    notice(ok?result[act]??'設定を変更しました。':'今は実行できません。');
    commit();
  };
  window.addEventListener('pagehide',()=>{progress();record.save();});
  let last=performance.now(),saveAt=last;
  return (seconds:number,editing:boolean)=>{
    const now=performance.now();
    if(now-last>=1000){
      const born=progress();
      last=now;
      if(born||now-saveAt>=15000){record.save();saveAt=now;}
      refreshModels();
      if(panel.open)drawBook();
    }
    toggle.hidden=editing;
    group.visible=!editing;
    if(editing)return;
    for(const [i,m] of bubbles.entries()){
      m.visible=n.bubbles && bounds.waterY>substrate+.12;
      const h=(seconds*(.19+.015*(i%4))+i/14)%1;
      m.position.set(.65*width+.11*Math.cos(i+14*h),substrate+h*(bounds.waterY-substrate),.13*Math.sin(13*h+i));
    }
    for(const a of n.stock){
      const m=meshes.get(a.id);
      if(!m||!m.visible)continue;
      const phase=seconds*(.21+.019*(a.id%5))+a.id*2.4;
      const x=a.isolated?(divider+bounds.maxX)*.5+(bounds.maxX-divider)*.13*Math.cos(phase):
        width*(.27+.19*(a.id%3))*Math.cos(phase)+.34;
      const z=a.isolated?depth*Math.sin(phase):depth*(.21+.08*(a.id%4))*Math.sin(phase)+.36;
      const y=ground(x,z);
      m.position.set(x,y+.04+Math.max(0,Math.sin(phase*2))**4*.22,z);
      m.rotation.y=Math.atan2(-width*Math.sin(phase),depth*Math.cos(phase));
      const s=shadows.get(a.id)!;
      s.position.set(x,y+.009,z);
      s.rotation.y=m.rotation.y;
      s.scale.set(.067*m.scale.x,.006,.18*m.scale.z);
    }
  };
}
