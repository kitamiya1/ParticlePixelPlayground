import { kitSource } from './StudyKits';
import { modernIds } from './StudyHousehold';
import { catalog, placeableStudies, type Study } from './StudyCatalog';
import { samples } from './StudyMaterials';
import { StudyView, type MaterialReview } from './StudyView';

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const model=el<HTMLSelectElement>('model'), other=el<HTMLSelectElement>('other');
const same=el<HTMLInputElement>('same'), coarse=el<HTMLInputElement>('coarse');
const canvas=document.querySelector('canvas')!;
const intro = new URLSearchParams(location.search);
const initial=catalog.find(r=>r.id===intro.get('id'))??catalog.find(r=>r.id==='home:fiddler')!;
const tabOf=(row:Study)=>row.world==='pc'?'PC内':row.group;
const groups=Array.from(new Set(catalog.map(tabOf)));
const rowFor=(id:string)=>catalog.find(row=>row.id===id);
const maintenance=['openShelfFine','cupboardFine','cupboardTrayFine','openShelf','cupboard','cupboardTray','mainMat','rinseMat','shrimpTubes','serviceTank','siphon','drawers','serviceBox','landingNet','spareRing','food','bucket',
  'canister','filter','bioRings','hose','net','rack','fishRack','dining','diningChair','wardrobe']
  .map(id=>rowFor('home:'+id)!);
const materialTab='家具の品質比較';
const collection='水換えと家具';
const addition='住戸の追加素材';
const additions=catalog.filter(r=>r.world==='home' && (modernIds.has(r.id.slice(5)) ||
  ['tv','tvStand','mug','plates','grass','rhizome','alga','leaf','mangrove','fern'].includes(r.id.slice(5))));
const rowsOf=(group:string)=>group===materialTab?samples.map(id=>rowFor(id)!):group===addition?additions:group===collection?maintenance:catalog.filter(r=>tabOf(r)===group);
const tabs=el('tabs');
const toggle=(id:string,on:boolean)=>el(id).setAttribute('aria-pressed',String(on));
const error=el('error');
function problem(e:unknown) {
  error.hidden=false;
  error.textContent='表示できませんでした。WebGL 2 の設定を確認してください。';
  console.error(e);
}

function start() {
  const view=new StudyView(canvas);
  const slider=el<HTMLInputElement>('open'), grip=el<HTMLInputElement>('grip');
  if(intro.has('open'))slider.value=intro.get('open')!;
  grip.checked=intro.get('grip')==='1';
  function pose(url?:URL) {
    const parts=[rowFor(model.value)?.joint,other.disabled?undefined:rowFor(other.value)?.joint].filter(j=>!!j);
    el('joint').hidden=!parts.length;
    view.opening=slider.valueAsNumber/100;
    view.showGrip=grip.checked;
    el('stroke').textContent=parts.map(j=>j.label+' '+Math.round(Math.abs(j.amount)*view.opening)
      +(j.axis==='slide'||j.axis==='lift'?' mm':'°')).join(' ／ ');
    view.draw(0);
    if(!url)return;
    if(parts.length)url.searchParams.set('open',slider.value);else url.searchParams.delete('open');
    if(parts.length && grip.checked)url.searchParams.set('grip','1');else url.searchParams.delete('grip');
    history.replaceState(null,'',url);
  }
  slider.oninput=()=>pose();
  slider.onchange=grip.onchange=()=>pose(new URL(location.href));
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  toggle('pause',paused);
  const pixel=el<HTMLInputElement>('pixel');
  view.pixel=pixel.checked=intro.has('pixel')?intro.get('pixel')!=='0':intro.get('set')!=='materials';
  pixel.onchange=()=>{
    view.pixel=pixel.checked;
    const url=new URL(location.href);
    url.searchParams.set('pixel',view.pixel?'1':'0');
    history.replaceState(null,'',url);
    view.draw(0);
  };
  const mode=el<HTMLSelectElement>('viewMode'),surface=el<HTMLSelectElement>('surface');
  const studio=el<HTMLInputElement>('studio'), side=el<HTMLInputElement>('sideLight');
  let review:MaterialReview|undefined, status='',lastId='';
  function captions(){
    if(!review)return;
    const names:Record<string,string>={original:'原本 GLB',current:'現行・頂点色',port:status,auto:status};
    if(status.startsWith('GLB'))names.original=status;
    if(studio.checked)names.current='現行・旧陰影';
    if(mode.value==='auto'&&status==='遠景・現行'&&studio.checked)names.auto='遠景・旧陰影';
    const keys=mode.value==='all'?['original','current','port']:[mode.value];
    document.querySelector('.captions')!.replaceChildren(...keys.map(k=>{
      const span=document.createElement('span');
      span.textContent=names[k];
      if(k==='port'||k==='auto')span.className='candidate';
      return span;
    }));
  }
  function settings(){
    return {mode:mode.value,surface:surface.value,studio:studio.checked,side:side.checked};
  }
  mode.onchange=surface.onchange=studio.onchange=side.onchange=()=>{
    if(!review)return;
    if(mode.value!==review.mode)view.zoom=1;
    Object.assign(review,settings());
    captions();
    view.draw(0);
  };
  const versions=el<HTMLInputElement>('compareVersions');
  versions.checked=intro.get('versions')==='1';
  versions.onchange=()=>load();
  function load() {
    const row=rowFor(model.value)!;
    const active=tabs.querySelector('[aria-pressed=true]')?.textContent;
    const testing=active===materialTab;
    const pair=testing?undefined:rowFor(other.value);
    el('materials').hidden=!testing;
    el('pairs').hidden=testing;
    el('grid').hidden=testing;
    if(!testing && lastId){view.zoom=1;view.yaw=-.47;view.pitch=.38;}
    if(testing && !lastId){
      mode.value='all';
      studio.checked=side.checked=false;
    }
    if(testing && lastId!==row.id){
      surface.value='full';
      surface.querySelector<HTMLOptionElement>('[value=normal]')!.disabled=['home:floorFan','home:keyboard'].includes(row.id);
      view.yaw=row.id==='home:acRemote'?Math.PI-.32:-.47;
      view.pitch=row.id==='home:acRemote'?1.06:row.id==='home:keyboard' ? .93:.45;
      view.zoom=1;
    }
    lastId=testing?row.id:'';
    status='GLB 読込中…';
    review=testing?{...settings(),status:text=>{status=text;captions();},
      stats:text=>el('info').textContent=text+'\n形状と画像の概算。画像は原本と移植で共有。\nFree Game 3D Assets ／ CC0'}:undefined;
    const base=row.id.replace(/Fine$/,'');
    const kit=kitSource(row.id);
    const legacy=['home:cupboard','home:cupboardTray','home:openShelf'].includes(base);
    const supported=legacy||!!kit;
    el('versions').hidden=!supported;
    el('versionLabel').textContent=legacy||kit?.previous?'既存・原本・改善案を比較':'原本・配置版を比較';
    const compare=!testing && supported && versions.checked;
    other.disabled=compare||testing;
    const rows=compare ? legacy ? [rowFor(base)!,rowFor(base)!,rowFor(base+'Fine')!] :
      kit?.previous ? [rowFor(kit.previous)!,row,row] : [row,row] : pair?[row,pair]:[row];
    const sourceIndex=compare?rows.length-2:-1;
    const source=document.createElement('span');
    const tris=view.load(rows,!testing&&coarse.checked,compare?status=>source.textContent=status:undefined,review);
    const i=catalog.indexOf(row);
    el('number').textContent='No. '+String(i+1).padStart(3,'0')+' / '+catalog.length;
    el('realm').textContent=(row.world==='pc'?'PC内・仮想':'本編')+'　'+(row.original?'既存':'試作');
    el('label').textContent=row.label;
    const registered=row.world==='home' && placeableStudies.has(row.id.slice(5));
    const quality=legacy && (compare||row.id.endsWith('Fine'))?'暫定OK':additions.includes(row)?'品質評価待ち':'';
    if(registered)el('realm').textContent=[row.group,'配置可',quality].filter(Boolean).join(' ・ ');
    el('feature').textContent=testing?({
      'home:lowTable':'天板の木目と脚の縁を見比べます。',
      'home:floorFan':'ガードの隙間と羽根の陰影を確認。原本に法線マップはありません。',
      'home:foldedFuton':'折り目の陰影と布の表面を見比べます。',
      'home:acRemote':'液晶とボタンの境目を確認します。原本の液晶も無表示です。',
      'home:keyboard':'キーの隙間と表面を見比べます。原本に法線マップはありません。',
    }[row.id]+' 単体表示でさらに拡大できます。'):compare?rows.at(-1)!.feature+' 原本は配布時の姿。':row.feature;
    const swim=el<HTMLAnchorElement>('swim');
    swim.hidden=true;
    swim.removeAttribute('href');
    if(row.world==='home' && row.school && row.habitat?.[0]) {
      swim.hidden=false;
      swim.href='./aquarium.html?'+new URLSearchParams({trial:'shoal',water:row.habitat[0],fish:row.id});
      swim.textContent='比較水槽で泳ぎを見る（保存なし）';
    }
    if(registered || maintenance.includes(row)) {
      swim.hidden=false;
      swim.href='./aquarium.html?trial=household&editor='+encodeURIComponent(registered?'prop:trial-'+row.id.slice(5):row.id==='home:serviceTank'?'tank:comparison':row.id);
      swim.textContent='エディターで配置を試す（保存なし）';
    }
    el('size').textContent=row.measure+' '+row.mm+' mm';
    if(!testing)el('info').textContent=rows.map((r,j)=>(j===sourceIndex?'取得版 GLB':r.id)+'　'+tris[j].toLocaleString()+' 面\n'+
      (r.feature.includes('Free Game 3D Assets')?'Free Game 3D Assets ／ CC0':r.original?'既存モデルを再利用':r.morph?'共通骨格・固有の物理と行動は未接続':'形状試作・通常配置なし')).join('\n');
    el<HTMLButtonElement>('move').disabled=!rows.some(r=>r.group==='カニ');
    if(compare)same.checked=true;
    same.disabled=compare || !pair;
    view.same=compare || !!pair && same.checked;
    document.querySelector('.captions')!.replaceChildren(...(compare||pair?rows:[]).map((r,j)=>{
      if(j===sourceIndex)return source;
      const span=document.createElement('span');
      span.textContent=compare?(j===0?(legacy?'既存 #125':'既存'):(legacy||kit?.previous?'改善案':'配置版')):r.label+' '+r.mm+' mm';return span;
    }));
    const url=new URL(location.href);
    if(testing){captions();url.searchParams.set('set','materials');url.searchParams.set('pixel',view.pixel?'1':'0');}
    else if(active===addition)url.searchParams.set('set','modern');
    else if(active===collection)url.searchParams.set('set','household');
    else url.searchParams.delete('set');
    if(compare)url.searchParams.set('versions','1');else url.searchParams.delete('versions');
    url.searchParams.set('id',row.id);
    if(pair) url.searchParams.set('pair',pair.id);else url.searchParams.delete('pair');
    if(view.same) url.searchParams.set('scale','1');else url.searchParams.delete('scale');
    pose(url);
  }
  function show(group:string,id?:string) {
    for(const b of tabs.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.textContent===group));
    const rows=rowsOf(group);
    model.replaceChildren();
    if(group===addition) {
      for(const cat of new Set(rows.map(r=>r.group))) {
        const opt=document.createElement('optgroup');
        opt.label=cat;
        for(const r of rows)if(r.group===cat)opt.append(new Option(r.label,r.id));
        model.append(opt);
      }
    } else model.append(...rows.map(r=>new Option(r.label,r.id)));
    model.value=id??rows[0].id;
    load();
  }
  for(const group of [materialTab,addition,collection,...groups]) {
    const button=document.createElement('button');
    button.textContent=group;button.onclick=()=>show(group);
    tabs.append(button);
  }
  other.add(new Option('一つだけ表示',''));
  for(const group of groups) {
    const list=document.createElement('optgroup');list.label=group;
    for(const row of catalog.filter(r=>tabOf(r)===group)) list.append(new Option(row.label,row.id));
    other.append(list);
  }
  other.value=rowFor(intro.get('pair')??'')?.id??'';
  same.checked=intro.get('scale')==='1';
  if(intro.get('set')==='materials')show(materialTab,samples.includes(initial.id)?initial.id:undefined);
  else if(intro.get('set')==='modern')show(addition,additions.includes(initial)?initial.id:'home:robotVacuum');
  else if(intro.get('set')==='household')show(collection,maintenance.includes(initial)?initial.id:undefined);
  else show(tabOf(initial),initial.id);
  tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  model.onchange=other.onchange=same.onchange=coarse.onchange=load;
  function change(step:number) {
    model.selectedIndex=(model.selectedIndex+step+model.length)%model.length;
    load();
  }
  el('prev').onclick=()=>change(-1);
  el('next').onclick=()=>change(1);
  el('spin').onclick=()=>{toggle('spin',view.spin=!view.spin);if(view.spin)toggle('pause',paused=false);};
  el('move').onclick=()=>{toggle('move',view.walking=!view.walking);if(view.walking)toggle('pause',paused=false);};
  el('pause').onclick=()=>toggle('pause',paused=!paused);
  function rotate(x:number,y:number) {
    view.yaw+=x;view.pitch=Math.min(1.57,Math.max(-1.57,view.pitch+y));view.draw(0);
  }
  function zoom(k:number) {
    // 三列のときは隣の標本と重ねない。単体で細部を拡大できる。
    const max=review?.mode==='all' ? 1.18 : 3.6;
    view.zoom=Math.max(review?.mode==='auto' ? .12:.42,Math.min(max,view.zoom*k));
    view.draw(0);
  }
  el('minus').onclick=()=>zoom(.8);
  el('plus').onclick=()=>zoom(1.25);
  el('reset').onclick=()=>{view.yaw=0;view.pitch=.12;view.zoom=1;toggle('spin',view.spin=false);view.draw(0);};
  canvas.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0 ? .9 : 1.11);};
  let px=0,py=0;
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);px=e.clientX;py=e.clientY;};
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    rotate((e.clientX-px)*.012,(e.clientY-py)*.012);px=e.clientX;py=e.clientY;
  };
  window.onkeydown=e=>{
    if(e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey)return;
    if(e.key==='[' || e.key===']') change(e.key==='['?-1:1);
    else if(e.key.startsWith('Arrow')){
      e.preventDefault();rotate(e.key==='ArrowLeft'?-.17:e.key==='ArrowRight' ? .17 : 0,e.key==='ArrowUp'?-.13:e.key==='ArrowDown' ? .13 : 0);
    }
  };
  new ResizeObserver(()=>view.draw(0)).observe(canvas);
  let before=0,previous=0;
  function frame(now:number) {
    requestAnimationFrame(frame);
    if(now-before<32 || document.hidden)return;
    const dt=Math.min(.075,(now-before)/1000);before=now;
    const pad=navigator.getGamepads?.()[0];
    if(pad) {
      const dx=pad.axes[0],dy=pad.axes[1];
      if(Math.hypot(dx,dy)>.24)rotate(dx*dt*2,dy*dt*2);
      const d=pad.buttons[4]?.pressed?-1:pad.buttons[5]?.pressed?1:0;
      if(d && previous!==d) change(d);
      previous=d;
    }
    if(!paused && (view.spin||[model.value,other.value].some(id=>{const r=rowFor(id);return r?.motion||r?.group==='カニ';}))) view.draw(dt);
  }
  requestAnimationFrame(frame);
}
try {start();} catch(e){problem(e);}
