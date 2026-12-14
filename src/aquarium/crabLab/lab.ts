import { studyCrab,morphs } from '../StudyCrabs';
import { CREATURE_SCALE, STUDY_SCALE } from '../AquaCreatureSize';
import { LIMB_IDS,LIMB_LABEL,type LimbId } from '../AquaLimbs';
import { anatomy,type Species } from './Anatomy';
import { Studio,limbs,model } from './Studio';
import { Travel, travelProfiles } from './SpeciesMotion';
import { travelControls } from './TravelControls';
import { realSkin } from './RealSkin';
import { bodyClawShape, crabBodyMesh } from '../CrabBodyGeometry';
import { loadOriginal } from './Original';
import { Texture, LinearFilter } from 'three';
import { Scan,loadMotion,loadScan } from './Scan';
import stream from './sawagani.jpg';
import mud from './fiddler.jpg';

const data={
  sawagani:{name:'サワガニ',latin:'Geothelphusa dehaani',mm:CREATURE_SCALE.sawagani.mm,
    photo:stream,by:'Alpsdake',file:'Geothelphusa_dehaani_(male).jpg',
    scan:'cc0-japanese-freshwater-crab-35559c2236d04c1a80ccbe08cae863c6',
    note:'渓流にすむ雄。丸く盛り上がる暗褐色の甲と短い眼柄、橙色からクリーム色に変わる鋏先を観察できます。'},
  fiddler:{name:'シオマネキ',latin:'Tubuca arcuata',mm:STUDY_SCALE.fiddler.mm,
    photo:mud,by:'林孫鋒',file:'Tubuca_arcuata.jpg',
    scan:'cc0-bowed-fiddler-crab-t-arcuata-290ed6a2d8b74bf491662aad3ecb0465',
    note:'干潟の雄。前が広い台形の甲と長い眼柄が特徴です。写真とは反対の右大鋏を選び、左に小さな採餌用の鋏を付けました。'}
};
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const slider=(id:string)=>el<HTMLInputElement>(id).valueAsNumber/100;
const canvas=document.querySelector('canvas')!, studio=new Studio(canvas);
const ref=el<HTMLImageElement>('ref'),loss=el<HTMLSelectElement>('loss');
const query=new URLSearchParams(location.search);
let id:Species=query.get('species')==='fiddler'?'fiddler':'sawagani';
let current:ReturnType<typeof model>,legacy:ReturnType<typeof model>;
let view=id==='sawagani'?(query.has('skins')?'skins':'original'):'new',mode='normal',action='pause',dirty=true,t=0,poseChanged=true;
const labels:Record<string,string[]>={new:['直接メッシュ'],old:['旧モデル'],both:['直接メッシュ','旧モデル'],
  skins:['クラシック','リアル・赤褐色型'],original:['原本 GLB'],scan:['断面転写'],compare:['直接メッシュ','断面転写'],photo:['実物写真']};
let scan:Awaited<ReturnType<typeof loadScan>>|undefined,atlas:Texture|undefined;
let processed:typeof current|undefined,photo=false,revision=0;
let motion:Awaited<ReturnType<typeof loadMotion>>|undefined;
const match=el<HTMLSelectElement>('match'),frame=el<HTMLInputElement>('frame');
const manualGrip=el<HTMLInputElement>('manual');
const message=el('referenceStatus');
let original:Awaited<ReturnType<typeof loadOriginal>>|undefined;
let skin:Awaited<ReturnType<typeof realSkin>>|undefined, realistic:typeof current|undefined;
let pending:ReturnType<typeof loadOriginal>|undefined;
let play=false,cursor=frame.valueAsNumber;
if(Array.from(match.options).some(o=>o.value===query.get('match')))match.value=query.get('match')!;
const reference=()=>view==='original';
const needsPairModel=()=>view==='skins'||view==='scan'||view==='compare';
function showTime(){
  frame.value=String(Math.min(250,Math.round(cursor)));
  el('time').textContent=frame.value+' / 250';
}
function playback(on:boolean){
  play=on;
  el('play').textContent=on?'一時停止':'再生';
  dirty=true;
}
el('play').onclick=()=>playback(!play);
frame.oninput=()=>{playback(false);cursor=frame.valueAsNumber;showTime();poseChanged=true;};
manualGrip.onchange=()=>{dirty=true;};
for(const key of ['openL','openR'])el(key).oninput=()=>{manualGrip.checked=true;dirty=true;};
match.onchange=()=>{
  updateView('original');
  if(location.protocol!=='file:')history.replaceState(null,'','?species=sawagani&match='+match.value);
};
function referenceInfo(){
  const label=match.value==='solo'?'原本の歩行・関節・鋏を再生できます。':
    match.value==='control'?'同じ原本を同期再生します。操作を有効にすると試作側の指だけが変わります。':
    '原本の動きと25骨の歩行・開閉近似を比較します。姿勢は一致しません。';
  message.textContent=label;
  el('note').textContent='可動版サワガニの原本。内蔵写真と183関節の動きをそのまま表示します。野外写真は別個体です。';
}
async function ensureOriginal(){
  if(original)return;
  message.textContent='原本 GLB を読み込み中…';
  try{
    pending??=loadOriginal();
    original=await pending;
    if(reference()){referenceInfo();counts();dirty=true;}
  }catch(error){
    pending=undefined;
    message.textContent='原本を読み込めません。「原本 GLB」で再試行してください。';
    console.error(error);
  }
}
const baseline=el<HTMLSelectElement>('baseline'),pigment=el<HTMLSelectElement>('pigment');
const classic=studyCrab();
baseline.onchange=pigment.onchange=()=>{rebuildPair();};
const dimensions=()=>({legLength:slider('legs'),clawSizeR:slider('claw'),clawSizeL:view==='skins'?slider('clawL'):1});
function counts(){
  const row=(name:string,m:typeof current)=>`<div><b>${name}</b><span>${m.triangles.toLocaleString('ja-JP')} 三角形 · ${Math.round(m.bytes/1024)} KiB</span></div>`;
  if(reference()){
    const source='<div><b>原本 GLB</b><span>12,774 三角形 · 183 関節</span></div>'+
      '<div>内蔵 JPEG <b>2,048 × 2,048</b></div><div>原本の動き <b>250 コマ · 24 fps</b></div>';
    el('counts').innerHTML=source+(match.value==='control'?'<div>操作試作 <b>原本の形状・材質を共有</b></div>':
      match.value==='old'?row('旧モデル',legacy):match.value==='new'?row('直接',current):'');
    return;
  }
  if(view==='skins'&&processed&&realistic){
    el('counts').innerHTML=row(labels.skins[0],processed)+row('リアル',realistic)+'<div>リアルの内蔵写真<b>2048 × 2048</b></div>';
    return;
  }
  el('counts').innerHTML=row('旧モデル',legacy)+row('直接',current)+(processed?row(photo?'転写 写真':'転写 頂点色',processed):'')
    +'<div>モデル画像（展開時）<b>'+(processed&&photo?'転写のみ 1 MiB':'0 B')+'</b></div>';
}
function rebuildPair(){
  processed?.dispose();
  realistic?.dispose();realistic=undefined;
  const initial=view==='skins'&&baseline.selectedIndex===1;
  const base=view!=='skins'&&scan&&(!photo||atlas)?anatomy(id,dimensions(),new Scan(scan,photo)):undefined;
  const floor=view==='skins'?-.21:undefined;
  processed=base?model(base,atlas,limbs,floor):undefined;
  if(view==='skins'&&skin){
    if(!initial){
      processed=model({tri:crabBodyMesh(classic.tri,1,dimensions()),shape:bodyClawShape(classic.shape,dimensions())},undefined,limbs,floor);
    }
    labels.skins=[baseline.value,'リアル・'+pigment.value];
    el('labels').innerHTML=labels.skins.map(x=>'<span>'+x+'</span>').join('');
    const tri=skin.mesh(!!pigment.selectedIndex);
    if(initial)processed=model({tri,shape:skin.shape(1,{}),uv:tri.skin!.uv},skin.texture,limbs,floor);
    realistic=model({tri,shape:skin.shape(1,dimensions()),uv:tri.skin!.uv},skin.texture,limbs,floor);
  }
  counts();
  dirty=poseChanged=true;
}
async function prepare(){
  const ticket=++revision;
  el('options').hidden=view!=='scan'&&view!=='compare';
  realistic?.dispose();realistic=undefined;
  if(!needsPairModel()||!photo){atlas?.dispose();atlas=undefined;}
  if(!needsPairModel()){
    processed?.dispose();processed=undefined;counts();
    return;
  }
  const status=el('status');
  status.textContent='標本を読み込み中…';
  try{
    if(view!=='skins'){
      const source=scan??await loadScan();
      if(ticket!==revision)return;
      scan=source;
    }
    if(view==='skins'&&!skin){
      const next=await realSkin();
      if(ticket!==revision){next.texture.dispose();return;}
      skin=next;
    }
    if(photo&&scan&&!atlas){
      const img=new Image();
      img.src=scan.url;
      await img.decode();
      if(ticket!==revision)return;
      atlas=new Texture(img);
      atlas.generateMipmaps=false;
      atlas.minFilter=LinearFilter;
      atlas.needsUpdate=true;
    }
    rebuildPair();
    status.textContent=photo?'512 × 512 · 写真の模様を表示':'画像なし · 断面ごとに色を補間';
  }catch(error){
    if(ticket!==revision)return;
    (reference()?message:view==='skins'?el('note'):status).textContent='標本の読み込みに失敗しました。比較対象を選び直してください。';
    console.error(error);
  }
}

function choose(group:string,value:string) {
  for(const b of el(group).querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.value===value));
  dirty=true;
}
function buttons(group:string,selected:string,change:(value:string)=>void){
  choose(group,selected);
  for(const b of el(group).querySelectorAll('button')) b.onclick=()=>{choose(group,b.value);change(b.value);};
}
const travel=new Travel(travelProfiles.sawagani);
const directions=travelControls(travel,()=>{
  if(action!=='run')el('action').querySelector<HTMLButtonElement>('[value="walk"]')!.click();
  dirty=true;
});
el('pairOptions').after(directions.panel);
function updateView(v:string){
  directions.panel.hidden=v!=='skins';
  const entering=v==='original'&&!reference();
  if(entering||(v==='original'&&!original)){
    studio.pitch=.98;studio.yaw=.12;
  }
  view=v;choose('view',v);
  el('sprint').hidden=el('leftSize').hidden=el('pairOptions').hidden=el('displayControls').hidden=v!=='skins';
  if(v!=='skins'&&action==='run')choose('action',action='pause');
  poseChanged=true;
  if(v==='skins'){
    photo=false;choose('finish','color');
    studio.pitch=.54;studio.yaw=.17;
  }
  const pair=v==='skins'||v==='both'||v==='compare'||reference()&&match.value!=='solo';
  el('reference').hidden=!reference();
  el('controls').hidden=reference();
  el('drive').hidden=match.value!=='control';
  el('skins').hidden=el('original').hidden=id!=='sawagani';
  for(const b of el('view').querySelectorAll<HTMLButtonElement>('[value="scan"],[value="compare"]'))b.hidden=id!=='fiddler';
  if(reference()){
    if(entering){
      action='pause';choose('action',action);
      // たとえ以前の試作で欠損や成長を試していても、比較は標準個体で始める。
      loss.value='';limbs.regenerate(0);limbs.events.length=0;
      for(const name of ['legs','claw','clawL'])el<HTMLInputElement>(name).value='100';
      grow();
    }
    labels.original=['原本 GLB'];
    if(pair)labels.original.push(({control:'操作試作',old:'旧モデル',new:'直接メッシュ'} as Record<string,string>)[match.value]);
    referenceInfo();
    void ensureOriginal();
  }else{
    playback(false);
    el('note').textContent=v==='skins'?'「リアル・初期」と並べ、左右の鋏の成長や腕の広がり、威嚇を比べられます。走行は¼速です。':data[id].note;
  }
  canvas.parentElement!.classList.toggle('pair',pair);
  el('labels').innerHTML=labels[v].map(x=>'<span>'+x+'</span>').join('');
  el('guide').textContent=v==='photo'?'写真を表示中':'ドラッグで回転';
  el('metrics').textContent='';
  if(pair&&!reference()) {studio.zoom=1;el<HTMLInputElement>('zoom').value='100';}
  void prepare();
}
function grow(){
  poseChanged=true;
  current?.dispose();
  current=model(anatomy(id,dimensions()));
  if(needsPairModel())rebuildPair();
  else counts();
}
function species(){
  scan=undefined;
  atlas?.dispose();atlas=undefined;
  processed?.dispose();processed=undefined;
  el('clip').hidden=id!=='sawagani'||!motion;
  if(action==='clip'&&id!=='sawagani')choose('action',action='pause');
  legacy?.dispose();
  legacy=model(id==='fiddler'?studyCrab(morphs.fiddler):classic);
  const d=data[id];
  el('taxon').textContent=d.latin;el('width').textContent='雄　甲幅 '+d.mm+' mm';
  el('note').textContent=d.note;
  el<HTMLAnchorElement>('scan').href='https://sketchfab.com/3d-models/'+d.scan;
  const credit=el<HTMLAnchorElement>('credit');
  credit.href='https://commons.wikimedia.org/wiki/File:'+d.file;credit.textContent=d.by;
  ref.alt=d.name+'の野外写真';ref.src=d.photo;
  grow();
}
ref.onload=()=>{studio.setPhoto(ref);dirty=true;};
buttons('species',id,v=>{
  if(v!=='sawagani'){location.search='?species='+v;return;}
  id=v as Species;
  match.value='solo';
  if(location.protocol!=='file:')history.replaceState(null,'','?species='+id);
  species();
  updateView(id==='sawagani'?'original':'new');
});
buttons('finish','color',v=>{
  photo=v==='map';
  processed?.dispose();processed=undefined;
  void prepare();
});
loadMotion().then(fn=>{motion=fn;dirty=poseChanged=true;el('clip').hidden=id!=='sawagani';}).catch(console.error);
buttons('view',view,updateView);
buttons('mode',mode,v=>{mode=v;});
buttons('action',action,v=>{action=v;poseChanged=true;if(v==='clip')t=0;if(view==='photo')updateView('new');});
buttons('angles','reset',v=>{
  studio.yaw=v==='side'?-Math.PI/2:v==='back'?Math.PI:v==='reset'?(reference()?.12:.29):0;
  studio.pitch=v==='top'?Math.PI/2:v==='belly'?-Math.PI/2:v==='reset'?(reference()?.98:.65):0;
  if(v==='reset') {studio.zoom=1;el<HTMLInputElement>('zoom').value='100';}
  if(action==='spin') choose('action',action='pause');
  if(view==='photo')updateView('new');
});
el('expand').onclick=()=>updateView(view==='photo'?'new':'photo');
for(const limb of LIMB_IDS) loss.add(new Option(LIMB_LABEL[limb],limb));
loss.onchange=()=>{
  limbs.regenerate(0);
  if(loss.value) limbs.lose(loss.value as LimbId,'autotomy');
  limbs.events.length=0;
  dirty=poseChanged=true;
};
el('molt').onclick=()=>{loss.value='';limbs.regenerate(0);limbs.events.length=0;dirty=poseChanged=true;};
for(const name of ['legs','claw','clawL']) el(name).oninput=()=>{
  if(view==='old'||view==='photo')updateView('new');
  grow();
};
const ready=el<HTMLInputElement>('ready');
function manual(){
  if(view==='skins')settling=1;
  if(action==='clip')choose('action',action='pause');
  dirty=poseChanged=true;
}
let settling=0;
for(const key of ['display','stance'])el(key).oninput=()=>{
  ready.checked=false;
  if(action==='wave'||action==='clip')choose('action',action='pause');
  settling=1;
  dirty=true;
};
ready.onchange=manual;
for(const name of ['left','right']) el(name).oninput=()=>{ready.checked=true;manual();};
el('zoom').oninput=()=>{studio.zoom=slider('zoom');if(view==='photo')updateView('new');dirty=true;};
let x=0,y=0;
function rotate(dx:number,dy:number){
  studio.yaw+=dx*.011;
  studio.pitch=Math.max(-1.57,Math.min(1.57,studio.pitch+dy*.011));
  choose('angles','');
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);x=e.clientX;y=e.clientY;};
canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId)||view==='photo')return;
  rotate(e.clientX-x,e.clientY-y);x=e.clientX;y=e.clientY;
};
canvas.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();
  rotate(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0);
};
new ResizeObserver(()=>{dirty=true;}).observe(canvas);
species();updateView(view);
if(view==='skins'&&query.get('action')==='walk')el('action').querySelector<HTMLButtonElement>('[value="walk"]')!.click();
let last=0,frames=0,since=0;
function tick(now:number){
  requestAnimationFrame(tick);
  if(!dirty&&!play&&settling<=0&&(action==='pause'||view==='photo'))return;
  const dt=Math.min(.05,(now-last)/1000);
  last=now;
  if(dirty){since=now;frames=0;}
  if(action==='spin')studio.yaw+=dt*.52;
  if(view!=='skins')settling=0;
  else if(poseChanged&&slider('display')>0)settling=1;
  const animate=action==='walk'||action==='run'||action==='wave'||action==='clip'||settling>0;
  settling=Math.max(0,settling-dt);
  if(animate)t+=action==='run'?dt*.25:dt;
  if((view==='skins'&&!realistic)||(reference()&&!original)||(needsPairModel()&&!processed)){
    canvas.style.visibility='hidden';
    dirty=false;
    return;
  }
  canvas.style.visibility='';
  let calls:number;
  if(reference()&&original){
    if(play){cursor=1+(cursor-1+dt*24)%250;showTime();}
    const input=match.value==='control'&&manualGrip.checked;
    original.sample(Math.min(cursor,250),input?[slider('openL'),slider('openR')]:undefined);
    const pair=match.value==='control'?original.control:match.value==='old'?legacy:match.value==='new'?current:undefined;
    if((play||poseChanged)&&pair&&'step' in pair){
      const seconds=(cursor-1)/24;
      const [l,r]=motion?.(seconds)??[1,1];
      pair.step(play?dt:.25,seconds,true,l,r,true,false);
    }
    poseChanged=false;
    calls=studio.draw(pair?[original.source,pair]:[original.source],mode==='pixel',true);
  }else{
    const models=view==='skins'?[processed!,realistic!]:view==='photo'?[]:view==='both'?[current,legacy]:view==='compare'?[current,processed!]:
      [view==='scan'?processed!:view==='old'?legacy:current];
    if(poseChanged||animate){
      const clip=action==='clip'?motion?.(t):undefined;
      const [l,r]=clip??[slider('left'),slider('right')];
      if(view==='skins'&&realistic){
        realistic.rig.stanceOffset=slider('stance');
        realistic.rig.displayTarget=ready.checked||clip||action==='wave'?0:slider('display');
      }
      const active=view==='skins'&&(action==='walk'||action==='run');
      const delta=action==='run'?dt*.25:poseChanged&&!active?.25:dt;
      if(view==='skins'){
        travel.update(delta,action,t);
        directions.update();
      }
      for(const m of models){
        m.step(delta,t,action==='walk',l,r,ready.checked||!!clip,action==='wave',action==='run',undefined,active?travel:undefined);
        m.track(active?travel:undefined);
      }
      if(view==='skins'&&realistic){
        const score=Math.round(100*realistic.rig.display.power);
        el('poseScore').textContent='威嚇の強さ '+score+'%';
      }
      poseChanged=false;
    }
    calls=studio.draw(models,mode==='pixel',view==='skins');
  }
  frames++;
  if(dirty||now-since>750){
    const fps=dirty?'':Math.round(frames*1000/(now-since))+' fps · ';
    el('metrics').textContent=fps+calls+' draw calls';
    frames=0;since=now;
  }
  dirty=false;
}
requestAnimationFrame(tick);
