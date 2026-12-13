import { studyCrab,morphs } from '../StudyCrabs';
import { CREATURE_SCALE, STUDY_SCALE } from '../AquaCreatureSize';
import { LIMB_IDS,LIMB_LABEL,type LimbId } from '../AquaLimbs';
import { anatomy,type Species } from './Anatomy';
import { Studio,limbs,model } from './Studio';
import { Texture, LinearFilter } from 'three';
import { Scan,loadMotion,loadScan } from './Scan';
import stream from './sawagani.jpg';
import mud from './fiddler.jpg';

const data={
  sawagani:{name:'サワガニ',latin:'Geothelphusa dehaani',mm:CREATURE_SCALE.sawagani.mm,
    photo:stream,by:'Alpsdake',file:'Geothelphusa_dehaani_(male).jpg',
    scan:'cc0-japanese-freshwater-crab-aaee9bc9d2d94b06aea231c42d8abd16',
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
let view='new',mode='normal',action='pause',dirty=true,t=0,poseChanged=true;
const labels:Record<string,string[]>={new:['直接メッシュ'],old:['旧モデル'],both:['直接メッシュ','旧モデル'],
  scan:['CC0 加工'],compare:['直接メッシュ','CC0 加工'],photo:['実物写真']};
let scan:Awaited<ReturnType<typeof loadScan>>|undefined,atlas:Texture|undefined;
let processed:typeof current|undefined,photo=false,revision=0;
let motion:Awaited<ReturnType<typeof loadMotion>>|undefined;
const scanning=()=>view==='scan'||view==='compare';
const dimensions=()=>({legLength:slider('legs'),clawSizeR:slider('claw')});
function counts(){
  const row=(name:string,m:typeof current)=>`<div><b>${name}</b><span>${m.triangles.toLocaleString('ja-JP')} 三角形 · ${Math.round(m.bytes/1024)} KiB</span></div>`;
  el('counts').innerHTML=row('旧モデル',legacy)+row('直接',current)+(processed?row(photo?'CC0 写真':'CC0 頂点色',processed):'')
    +'<div>モデル画像（展開時）<b>'+(processed&&photo?'CC0 のみ 1 MiB':'0 B')+'</b></div>';
}
function rebuildScan(){
  processed?.dispose();
  processed=scan&&(!photo||atlas)?model(anatomy(id,dimensions(),new Scan(scan,photo)),atlas):undefined;
  counts();
  dirty=poseChanged=true;
}
async function prepare(){
  const ticket=++revision;
  el('options').hidden=!scanning();
  if(!scanning()||!photo){atlas?.dispose();atlas=undefined;}
  if(!scanning()){
    processed?.dispose();processed=undefined;counts();
    return;
  }
  const status=el('status');
  status.textContent='標本を読み込み中…';
  try{
    const source=scan??await loadScan(id);
    if(ticket!==revision)return;
    scan=source;
    if(photo&&!atlas){
      const img=new Image();
      img.src=source.url;
      await img.decode();
      if(ticket!==revision)return;
      atlas=new Texture(img);
      atlas.generateMipmaps=false;
      atlas.minFilter=LinearFilter;
      atlas.needsUpdate=true;
    }
    rebuildScan();
    status.textContent=photo?'512 × 512 · 写真の模様を表示':'画像なし · 断面ごとに色を補間';
  }catch(error){
    if(ticket!==revision)return;
    status.textContent='CC0 の読み込みに失敗しました。表面を選び直してください。';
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
function updateView(v:string){
  view=v;choose('view',v);
  poseChanged=true;
  const pair=v==='both'||v==='compare';
  canvas.parentElement!.classList.toggle('pair',pair);
  el('labels').innerHTML=labels[v].map(x=>'<span>'+x+'</span>').join('');
  el('guide').textContent=v==='photo'?'写真を表示中':'ドラッグで回転';
  el('metrics').textContent='';
  if(pair) {studio.zoom=1;el<HTMLInputElement>('zoom').value='100';}
  void prepare();
}
function grow(){
  poseChanged=true;
  current?.dispose();
  current=model(anatomy(id,dimensions()));
  if(scanning())rebuildScan();
  else counts();
}
function species(){
  scan=undefined;
  atlas?.dispose();atlas=undefined;
  processed?.dispose();processed=undefined;
  el('clip').hidden=id!=='sawagani'||!motion;
  if(action==='clip'&&id!=='sawagani')choose('action',action='pause');
  legacy?.dispose();
  legacy=model(studyCrab(id==='fiddler'?morphs.fiddler:undefined));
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
  id=v as Species;
  if(location.protocol!=='file:')history.replaceState(null,'','?species='+id);
  species();
  void prepare();
});
buttons('finish','color',v=>{
  photo=v==='map';
  processed?.dispose();processed=undefined;
  void prepare();
});
loadMotion().then(fn=>{motion=fn;el('clip').hidden=id!=='sawagani';}).catch(console.error);
buttons('view',view,updateView);
buttons('mode',mode,v=>{mode=v;});
buttons('action',action,v=>{action=v;poseChanged=true;if(v==='clip')t=0;if(view==='photo')updateView('new');});
buttons('angles','reset',v=>{
  studio.yaw=v==='side'?-Math.PI/2:v==='reset'?.29:0;
  studio.pitch=v==='top'?Math.PI/2:v==='reset'?.65:.02;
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
for(const name of ['legs','claw']) el(name).oninput=()=>{
  if(view==='old'||view==='photo')updateView('new');
  grow();
};
const ready=el<HTMLInputElement>('ready');
function manual(){
  if(action==='clip')choose('action',action='pause');
  dirty=poseChanged=true;
}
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
let last=0,frames=0,since=0;
function tick(now:number){
  requestAnimationFrame(tick);
  if(!dirty&&(action==='pause'||view==='photo'))return;
  const dt=Math.min(.05,(now-last)/1000);
  last=now;
  if(dirty){since=now;frames=0;}
  if(action==='spin')studio.yaw+=dt*.52;
  const animate=action==='walk'||action==='wave'||action==='clip';
  if(animate)t+=dt;
  if(scanning()&&!processed){
    canvas.style.visibility='hidden';
    dirty=false;
    return;
  }
  canvas.style.visibility='';
  const models=view==='photo'?[]:view==='both'?[current,legacy]:view==='compare'?[current,processed!]:
    [view==='scan'?processed!:view==='old'?legacy:current];
  if(poseChanged||animate){
    const clip=action==='clip'?motion?.(t):undefined;
    const [l,r]=clip??[slider('left'),slider('right')];
    for(const m of models) m.step(poseChanged?.25:dt,t,action==='walk',l,r,ready.checked||!!clip,action==='wave');
    poseChanged=false;
  }
  const calls=studio.draw(models,mode==='pixel');
  frames++;
  if(dirty||now-since>750){
    const fps=dirty?'':Math.round(frames*1000/(now-since))+' fps · ';
    el('metrics').textContent=fps+calls+' draw calls';
    frames=0;since=now;
  }
  dirty=false;
}
requestAnimationFrame(tick);
