import { Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { STUDY_SCALE } from '../AquaCreatureSize';
import { LIMB_IDS, LIMB_LABEL, type LimbId } from '../AquaLimbs';
import { Studio, limbs, model } from './Studio';
import { loadSpecimen, specimens, slot, type Specimen } from './Specimen';
import { specimenShape } from './SpecimenRig';
import { tubucaWave, type Wave } from './TubucaWave';
import { realSkin } from './RealSkin';

const id=new URLSearchParams(location.search).get('species') as Specimen;
const query=new URLSearchParams(location.search);
const reconstruction=id==='rock'||id==='mosaic';
const firstVersion=!reconstruction&&id!=='redhand';
const revised=reconstruction||id==='redhand'||(firstVersion&&!query.has('v1'));
const [name,latin,sex,source,actionName,note]=specimens[id];
const el=<T extends HTMLElement=HTMLElement>(key:string)=>document.getElementById(key) as T;
const input=(key:string)=>el<HTMLInputElement>(key);
const value=(key:string)=>input(key).valueAsNumber/100;
const canvas=document.querySelector('canvas')!,studio=new Studio(canvas);
const stage=canvas.parentElement!;
const loss=el<HTMLSelectElement>('loss');
document.body.classList.add('specimen');
document.title=name+' ｜ カニの形をくらべる';
el('taxon').textContent=latin;
el('width').textContent=sex+'　甲幅 '+STUDY_SCALE[id].mm+' mm';
const review={
  fiddler:'リアル · 部分修正を再確認', swimmer:'リアル · 左鋏を再確認',
  mitten:'リアル · 造形と動作はほぼ承認', redhand:'リアル · 鋏脚を再分離',
  box:'リアル · 防御姿勢の試作（指の分離は保留）', sponge:'リアル · 背負い脚の試作', shore:'リアル · 8脚を再分離',
  rock:'不合格 · 再制作保留', mosaic:'クラシック · 承認済み',
};
el('note').textContent=(revised?review[id]:'不合格 · 旧版')+'　'+
  (!revised&&id==='shore'?'左第2歩脚が欠けたと判断して補完したため、脚が重複しています。':id==='fiddler'&&revised?'歩脚で伸び上がり、大小の鋏を一緒に掲げます。拍ごとに強さと間が変わります。':note);
document.querySelector('figure')!.hidden=true;
el('view').innerHTML='<button value="solo">可動標本</button><button value="pair">サワガニと比較</button><button value="raw">標本の姿勢</button>'+
  (revised?'<a href="#stages">制作工程を比較 ↓</a>':'')+
  (firstVersion?`<a href="?species=${id}&${revised?'v1':'rig'}">${revised?'改訂前へ':'改訂版へ'}</a>`:'')+
  (id==='fiddler'&&!revised?'<a href="?species=fiddler&legacy">旧試作へ</a>':'');
el('action').innerHTML='<button value="pause">静止</button><button value="walk">歩行</button><button value="run">走行（¼速）</button>'+
  '<button value="special">'+(id==='fiddler'&&revised?'招き':actionName)+'</button><button value="hold">小球をつかむ</button><button value="spin">回転</button>';
el('leftSize').hidden=el('displayControls').hidden=false;
el('leftSize').parentElement!.querySelector('h2')!.textContent='成長';
el('controls').querySelector('#displayControls h2')!.textContent='構え';
document.querySelector('footer')!.innerHTML=`<p>比較専用。実寸の差を除き、甲幅・照明・床面をそろえています。左右はカニから見た向きです。${revised?'標本の姿勢は修復後の骨格の初期姿勢です。':'標本の姿勢は軽量化後の静止形状です。'}</p>
  ${reconstruction?'<p>実物資料からの独自造形・着色。<a href="https://www.chiba-muse.or.jp/'+(id==='rock'?'umihaku/shizen/iso/kokakurui/iwagani':'UMIHAKU/shizen/iso/kokakurui/subesubemanju')+'.htm">千葉県立中央博物館 分館 海の博物館</a>の写真を形態照合に使用。</p>':`<p>原標本　ffish.asia / floraZia.com · <a href="https://sketchfab.com/3d-models/${source}">${latin}</a> ·
  Objaverse 配布版 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。面数削減、写真の再投影、関節分離・補完、姿勢変更を行いました。</p>`}
  <p>比較基準　ffish.asia / floraZia.com の<a href="https://sketchfab.com/3d-models/35559c2236d04c1a80ccbe08cae863c6">サワガニ</a>（CC0）
  <a href="https://github.com/kitamiya1/ParticlePixelPlayground/blob/main/docs/aquarium/crab-lab.md">制作記録 ↗</a></p>`;
function choose(group:string,v:string){
  for(const b of el(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.value===v));
}
function bind(group:string,initial:string,fn:(v:string)=>void){
  choose(group,initial);
  for(const b of el(group).querySelectorAll('button'))b.onclick=()=>{choose(group,b.value);fn(b.value);};
}
bind('species',id,v=>{if(v!==id)location.search='?species='+v;});
const motion={phase:0,amount:0,control:0,wave:undefined as Wave|undefined};
const fit={shore:1.58,mitten:1.18,rock:1.44,mosaic:1.62,redhand:1.30,fiddler:1.03,swimmer:1.86,box:1.83,sponge:1.48}[id];
const dims=()=>({legLength:value('legs'),clawSizeL:value('clawL'),clawSizeR:value('claw')});
type Model=ReturnType<typeof model>;
let sample:Awaited<ReturnType<typeof loadSpecimen>>, current:Model;
let reference:Awaited<ReturnType<typeof realSkin>>|undefined,baseline:Model|undefined;
let action='pause',view='solo',pixel=false,dirty=true,settle=0,time=0;
const tools=el('pairOptions');
tools.hidden=false;
tools.innerHTML='<button id="freeze" aria-pressed="false">一時停止</button><button id="advance">1コマ進める</button><output id="elapsed"></output>';
let frozen=false,advance=false;
let focus='all';
if(revised){
  const nav=document.createElement('nav');
  nav.id='detail';
  nav.setAttribute('aria-label','拡大する部位');
  nav.innerHTML='<button value="all">全体</button><button value="hips">歩脚の付け根</button>'+
    '<button value="right">大鋏のみ</button><button value="left">小鋏のみ</button>';
  if(id!=='fiddler'){
    nav.querySelector('[value="right"]')!.textContent='右鋏のみ';
    nav.querySelector('[value="left"]')!.textContent='左鋏のみ';
  }
  stage.parentElement!.after(nav);
  bind('detail',focus,v=>{focus=v;input('zoom').value='100';dirty=true;});
}
// 部位別に索引が連続する改訂版だけ、観察中の鋏脚の範囲を切り出す。
const arms:{start:number,count:number}[]=[];
const centre=new Vector3(),tipPoint=new Vector3();
function frameSpecimen(){
  if(!revised)return;
  const raw=view==='raw', mesh=current.mesh;
  const index=view==='pair'?-1:focus==='right'?0:focus==='left'?1:-1;
  const range=arms[index];
  mesh.geometry.setDrawRange(range?.start??0,range?.count??Infinity);
  for(let i=0;i<2;i++)markers[i].visible=action==='hold'&&!raw&&(index<0||i===index)&&limbs.has(i?'clawL':'clawR');
  mesh.position.set(0,raw?0:id==='rock'?-.177:-current.shape.bodyHeight,raw?-.04:id==='fiddler'?-.24:-.06);
  if(view==='pair'||focus==='all'){
    if(!raw&&id==='fiddler')studio.zoom*=baseline?1-.18*Math.abs(Math.sin(studio.pitch)):1.28-.37*Math.abs(Math.sin(studio.pitch));
    if(!raw&&id==='fiddler'&&action==='special'&&!baseline){
      studio.zoom*=.84;
      mesh.position.y-=.24;
    }
    return;
  }
  if(focus==='hips'){
    centre.set(0,0,0).applyMatrix4(current.pose[25]);
    studio.zoom=2.32*value("zoom");
  }else{
    const i=focus==='right'?8:9, chain=sample.chains[i];
    const hand=current.pose[slot(i)+2];
    centre.copy(chain[2]).applyMatrix4(hand);
    tipPoint.copy(chain[4]).applyMatrix4(hand);
    centre.lerp(tipPoint,.5);
    tipPoint.copy(chain[6]).applyMatrix4(current.pose[slot(i)+3]);
    centre.lerp(tipPoint,.14);
    studio.zoom=value("zoom")*(id==='fiddler'?(i===8?1.52:5.6):id==='swimmer'?3.2:3.05);
  }
  mesh.position.copy(centre).negate();
}
function freeze(on:boolean){
  frozen=on;
  el('freeze').setAttribute('aria-pressed',String(on));
  el('freeze').textContent=on?'再開':'一時停止';
  dirty=true;
}
el('freeze').onclick=()=>freeze(!frozen);
el('advance').onclick=()=>{freeze(true);advance=true;};
const ballGeometry=new SphereGeometry(1,16,12),ballMaterial=new MeshStandardMaterial({color:0xffad39});
const markers=[0,1,2,3].map(()=>new Mesh(ballGeometry,ballMaterial));
const status=el('counts');
function rebuild(){
  if(!sample)return;
  freeze(false);
  current?.dispose();baseline?.dispose();baseline=undefined;
  const shape=specimenShape(id,sample.chains,dims(),motion,revised);
  current=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight);
  if(view==='pair'&&reference){
    const tri=reference.mesh(false);
    baseline=model({tri,shape:reference.shape(1,dims()),uv:tri.skin!.uv},reference.texture,limbs,-.245);
  }
  status.innerHTML=`<div>${view==='raw'?'標本の姿勢':'可動標本'}<b>${(view==='raw'?sample.sourceFaces:current.triangles).toLocaleString('ja-JP')} 三角形</b></div>
    <div>写真<b>2,048 × 2,048</b></div><div>描画用バッファ<b>${Math.round(current.bytes/1024)} KiB</b></div>
    <p>${view==='raw'?'静止形状を回転して、甲と付け根を確認できます。':view==='pair'&&!reference?'サワガニを読み込み中…':'「小球をつかむ」で左右の指先の接触を確認できます。'}</p>`;
  current.mesh.position.y=view==='raw'?0:-shape.bodyHeight;
  if(view==='raw')current.mesh.geometry.setDrawRange(0,sample.sourceFaces*3);
  for(const [i,m] of [current,baseline].entries())if(m)for(const ball of markers.slice(i*2,i*2+2)){ball.visible=false;m.mesh.add(ball);}
  dirty=true;settle=.55;
}
let pending:ReturnType<typeof realSkin>|undefined;
bind('view',view,async v=>{
  view=v;
  if(revised)el('detail').hidden=v==='pair';
  stage.classList.toggle('pair',v==='pair');
  tools.hidden=el('controls').hidden=v==='raw';
  el('labels').innerHTML=(v==='pair'?'<span>リアルサワガニ</span>':'')+'<span>'+name+(v==='raw'?' · 標本の姿勢':'')+'</span>';
  rebuild();
  if(v==='pair'&&!reference){
    try{
      pending??=realSkin();
      reference=await pending;
      if(view==='pair')rebuild();
    }catch{
      pending=undefined;
      if(view==='pair')status.textContent='サワガニの読込に失敗しました。もう一度比較を選んでください。';
    }
  }
});
function change(){freeze(false);settle=.8;}
bind('mode','normal',v=>{pixel=v==='pixel';dirty=true;});
bind('action',action,v=>{
  action=v;time=0;
  if(v==='special'||v==='hold'){input('ready').checked=false;input('display').value='0';}
  change();
});
bind('angles','reset',v=>{
  studio.pitch=v==='top'?Math.PI/2:v==='belly'?-Math.PI/2:v==='reset'?.64:0;
  studio.yaw=v==='side'?-Math.PI/2:v==='back'?Math.PI:v==='reset'?.24:0;
  if(v==='reset'){input('zoom').value='100';if(revised)choose('detail',focus='all');}
  if(action==='spin')choose('action',action='pause');
  dirty=true;
});
for(const key of ['legs','claw','clawL'])input(key).oninput=rebuild;
for(const key of ['ready','left','right','stance','display'])input(key).oninput=()=>{
  if(key!=='ready')input('ready').checked=key==='left'||key==='right';
  if(action==='special'||action==='hold')choose('action',action='pause');
  change();
};
input('zoom').oninput=()=>{dirty=true;};
for(const key of LIMB_IDS)loss.add(new Option(LIMB_LABEL[key],key));
function restore(){limbs.regenerate(0);limbs.events.length=0;change();}
loss.onchange=()=>{
  restore();
  if(loss.value)limbs.lose(loss.value as LimbId,'autotomy');
  limbs.events.length=0;
};
el('molt').onclick=()=>{loss.value='';restore();};
let x=0,y=0;
function rotate(dx:number,dy:number){
  studio.yaw+=dx*.011;studio.pitch=Math.max(-1.57,Math.min(1.57,studio.pitch+dy*.011));
  choose('angles','');dirty=true;
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);x=e.clientX;y=e.clientY;};
canvas.onpointermove=e=>{
  if(canvas.hasPointerCapture(e.pointerId)){rotate(e.clientX-x,e.clientY-y);x=e.clientX;y=e.clientY;}
};
canvas.onkeydown=e=>{
  if(e.key.startsWith('Arrow')){
    e.preventDefault();rotate(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0);
  }
};
new ResizeObserver(()=>{dirty=true;}).observe(canvas);

function step(m:Model,dt:number){
  const special=action==='special'&&m===current;
  const hold=action==='hold', ready=input('ready').checked;
  const wave=special&&id==='fiddler'&&!revised;
  const signal=special&&id==='fiddler'&&revised&&limbs.has('clawR');
  const display=special&&id==='redhand';
  const open=special&&id==='mitten';
  const a=(1+Math.sin(time*4))*.5;
  const rig=m.rig;
  if(id==='rock'&&m===current)m.shape.bodyHeight=.177-(special ? .039*motion.amount : 0);
  rig.stanceOffset=value('stance');
  rig.displayTarget=signal ? .67*motion.wave!.body : display ? .65*motion.amount :
    ready||hold||special ? 0 : value('display');
  if(special&&id==='mosaic')rig.stanceOffset-=.34*motion.amount;
  m.step(dt,time,action==='walk',wave||open?a:value('left'),open?1-a:value('right'),ready||hold||open,wave,action==='run',r=>{
    r.armAimL!.y=wave?-.9*a:open?.46*a:0;
    if(open)r.armAim.y=.46*(1-a);
    if(wave)r.gripL.on=limbs.has('clawL');
    for(const [g,side] of [[r.grip,'R'],[r.gripL,'L']] as const){
      g.hold=hold&&g.on;
      const claw=m.shape.claws![side];
      const width=Math.min(.042,.30*claw.gripLever);
      g.width=Math.asin(Math.max(.05,(width-claw.gripContact)/claw.gripLever));
      g.grip=0;
      if(g.hold)g.close=1;
    }
  });
  for(const [k,side] of (['R','L'] as const).entries()){
    const ball=markers[(m===current?0:2)+k];
    ball.visible=hold&&limbs.has(side==='R'?'clawR':'clawL')&&view!=='raw';
    if(!ball.visible)continue;
    const hand=side==='R'?5:2, spec=m.shape.claws![side];
    const fixed=new Vector3(0,0,spec.pinchZ);
    const hinge=new Vector3(...spec.fingerHinge);
    const tip=fixed.clone().sub(hinge).applyMatrix4(m.pose[hand+1]);
    fixed.applyMatrix4(m.pose[hand]);
    ball.scale.setScalar(fixed.distanceTo(tip)/2);
    ball.position.lerpVectors(fixed,tip,.5);
  }
}
let last=0;
function tick(now:number){
  requestAnimationFrame(tick);
  const dt=advance?1/60:Math.min(.05,(now-last)/1000)*(action==='run'?.25:1);
  last=now;
  if(!dirty&&(frozen||view==='raw'||(action==='pause'&&settle<=0)))return;
  if(view!=='raw'&&(!frozen||advance)){
    advance=false;
    settle-=dt;
    time+=dt;
    el('elapsed').textContent=time.toFixed(2)+' 秒';
    motion.phase=time;
    motion.wave=action==='special'&&revised&&id==='fiddler'&&limbs.has('clawR')?tubucaWave(time):undefined;
    const manual=action==='hold'||input('ready').checked||value('display')>0||value('stance')!==0;
    motion.control+=((manual?1:0)-motion.control)*(1-Math.exp(-dt*16));
    motion.amount=action==='special'?(id==='swimmer'?1:.5-.5*Math.cos(time*2.8)):0;
    if(motion.wave)motion.amount=motion.wave.body;
    if(action==='special'&&id==='mosaic')motion.amount=Math.min(1,1.45*(1-Math.cos(time*1.4)));
    if(action==='spin')studio.yaw+=dt*.5;
    if(baseline)step(baseline,dt);
    step(current,dt);
    el('poseScore').textContent=motion.wave?(motion.wave.arm+motion.wave.body<.01?'招きの間休み':'招き · 両鋏を掲げる'):'威嚇の強さ '+Math.round(100*current.rig.display.power)+'%';
  }
  studio.zoom=value('zoom')*(baseline?Math.min(fit,1.04):view==='raw'?Math.min(fit,1.12):fit);
  frameSpecimen();
  const calls=studio.draw(baseline?[baseline,current]:[current],pixel,true);
  el('metrics').textContent=calls+' draw calls';
  dirty=false;
}
el('labels').innerHTML='<span>'+name+'</span>';
status.textContent='標本を読み込み中…';
loadSpecimen(id,revised).then(data=>{
  sample=data;
  if(revised){
    const joints=sample.tri.skin!.joints;
    for(const i of [8,9]){
      const start=joints.findIndex((bone,k)=>k%4===0&&bone===slot(i))/4;
      const end=joints.findIndex((bone,k)=>k>start*4&&k%4===0&&(bone<slot(i)||bone>=slot(i+1)))/4;
      arms.push({start,count:(end<0?sample.tri.vertexCount:end)-start});
    }
  }
  rebuild();
  if(query.get('action')==='special'){
    el('angles').querySelector<HTMLButtonElement>('[value="front"]')!.click();
    el('action').querySelector<HTMLButtonElement>('[value="special"]')!.click();
  }
  requestAnimationFrame(tick);
  if(revised) void import('./TubucaStages').then(({showStages})=>showStages(sample.chains,id,name));
}).catch(error=>{
  status.textContent='標本を読み込めません。ページを再読み込みしてください。';
  console.error(error);
});
