import { Plane, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { STUDY_SCALE } from '../AquaCreatureSize';
import { LIMB_IDS, LIMB_LABEL, type LimbId } from '../AquaLimbs';
import { Studio, limbs, model } from './Studio';
import { loadSpecimen, specimens, slot, type Specimen } from './Specimen';
import { mittenFur, type Coat } from './MittenFur';
import { ventral, previousS3, type Appearance } from './Ventral';
import { specimenShape, redhandThreat } from './SpecimenRig';
import { tubucaWave, type Wave } from './TubucaWave';
import { realSkin } from './RealSkin';
import { Travel, travelProfiles, swimActions } from './SpeciesMotion';
import { travelControls } from './TravelControls';
import { swimPose } from './Swimmer';
import { sandBath } from './SandBath';

const id=new URLSearchParams(location.search).get('species') as Specimen;
const query=new URLSearchParams(location.search);
const reconstruction=id==='rock'||id==='mosaic'||id==='giant';
const firstVersion=!reconstruction&&id!=='redhand'&&id!=='soldier';
const revised=id==='soldier'||reconstruction||id==='redhand'||(firstVersion&&!query.has('v1'));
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
  soldier:'実機暫定OK · 腹面と前方のメッシュに課題',
  fiddler:'リアル · 実機承認済み', swimmer:'造形承認済み · 全身遊泳と青色は暫定OK · 青みはやや強め',
  mitten:'シェル採用 · 腹面と抱卵は不合格', redhand:'腹面と抱卵は不合格',
  box:'修正後の歩行は実機OK · 造形全体と防御は未承認', sponge:'造形承認済み · 前後歩行と背負い脚は暫定OK', shore:'リアル · 実機承認済み',
  rock:'不合格 · 再制作保留', mosaic:'クラシック · 承認済み', giant:'クラシック · 実機評価待ち',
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
if(revised&&['fiddler','swimmer','sponge','shore','box','soldier','mosaic','giant'].includes(id)){
  el('view').insertAdjacentHTML('beforeend',`<a id="tryPlayer" href="./aquarium.html?trial=lab&nosave&play=${id}">水槽で操作する（保存なし）</a>`);
}
if(revised&&id==='sponge')el('view').insertAdjacentHTML('beforeend','<button value="gaits">旧歩行と比較</button>');
const blue=revised&&id==='swimmer'?{value:query.get('color')==='blue'}:undefined;
if(blue){
  el('view').insertAdjacentHTML('afterend',
    '<nav id="color" aria-label="ガザミの体色"><button value="original">原本色</button><button value="blue">鮮やかな青</button></nav>');
  const link=el<HTMLAnchorElement>('tryPlayer'),original=link.href;
  if(blue.value)link.href=original+'&color=blue';
  bind('color',blue.value?'blue':'original',v=>{
    blue.value=v==='blue';
    link.href=original+(blue.value?'&color=blue':'');
    const url=new URL(location.href);
    if(blue.value)url.searchParams.set('color','blue');
    else url.searchParams.delete('color');
    history.replaceState(null,'',url);
    dirty=true;
  });
}
if(id==='soldier')el('action').insertAdjacentHTML('beforeend',
  '<button value="bury">回転して潜砂</button><button value="group">群れで前進</button>');
if(revised&&id==='swimmer'){
  el('action').querySelector('[value="special"]')!.textContent='遊泳の実演';
  el('action').insertAdjacentHTML('beforeend',
    '<button value="hover">静止遊泳</button><button value="slow">低速遊泳</button><button value="fast">高速遊泳</button>'+
    '<button value="reverse">左右に反転</button><button value="land">着底して歩く</button><button value="bury">潜砂</button><button value="paddles">旧・遊泳脚のみ</button>');
}
el('leftSize').hidden=el('displayControls').hidden=false;
el('leftSize').parentElement!.querySelector('h2')!.textContent='成長';
el('controls').querySelector('#displayControls h2')!.textContent='構え';
document.querySelector('footer')!.innerHTML=`<p>比較専用。実寸の差を除き、甲幅・照明・床面をそろえています。左右はカニから見た向きです。${revised?'標本の姿勢は修復後の骨格の初期姿勢です。':'標本の姿勢は軽量化後の静止形状です。'}</p>
  ${id==='giant'?'<p>実物資料からの独自造形・着色。利用許諾済みの同種3D素材は未確認。<a href="https://shapingtasmania.tmag.tas.gov.au/M/object.aspx?id=52">タスマニア博物館・美術館</a>と<a href="https://museumsvictoria.com.au/discover/websites/caughtandcoloured/the-collection-by-fauna/crustaceans/tasmanian-giant-crab-em-pseudocarcinus-gigas-em">ビクトリア博物館</a>の資料を形態・色の照合に使用。写真は転載していません。</p>':
  reconstruction?'<p>実物資料からの独自造形・着色。<a href="https://www.chiba-muse.or.jp/'+(id==='rock'?'umihaku/shizen/iso/kokakurui/iwagani':'UMIHAKU/shizen/iso/kokakurui/subesubemanju')+'.htm">千葉県立中央博物館 分館 海の博物館</a>の写真を形態照合に使用。</p>':`<p>原標本　ffish.asia / floraZia.com · <a href="https://sketchfab.com/3d-models/${source}">${latin}</a> ·
  Objaverse 配布版 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。面数削減、写真の再投影、関節分離・補完、姿勢変更を行いました。${id==='swimmer'&&revised?'青色版は比較用に色調も変更しました。':''}</p>`}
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
const fit={soldier:1.06,shore:1.58,mitten:1.18,rock:1.44,mosaic:1.62,redhand:1.30,fiddler:1.03,swimmer:1.86,box:1.83,sponge:1.48,giant:1.22}[id];
const dims=()=>({legLength:value('legs'),clawSizeL:value('clawL'),clawSizeR:value('claw')});
type Model=ReturnType<typeof model>;
let sample:Awaited<ReturnType<typeof loadSpecimen>>, current:Model;
let reference:Awaited<ReturnType<typeof realSkin>>|undefined,baseline:Model|undefined;
let action='pause',view='solo',pixel=false,dirty=true,settle=0,time=0;
const tools=el('pairOptions');
tools.hidden=false;
tools.innerHTML='<button id="freeze" aria-pressed="false">一時停止</button><button id="advance">1コマ進める</button><output id="elapsed"></output>';
let frozen=false,advance=false;
const group:Model[]=[];
function clearGroup(){
  for(const other of group)other.dispose();
  group.length=0;
}
function march(dt:number){
  // Two companions use their own gait state and a shared scan and speed.
  if(!group.length){
    for(const side of [-1,1]){
      const shape=specimenShape('soldier',sample.chains,dims(),{phase:0,amount:0,control:0},true);
      const other=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight);
      other.pivot.position.set(1.58*side,0,side<0?-.73:-1.03);
      current.pivot.add(other.pivot);
      group.push(other);
    }
  }
  group.forEach((m,i)=>m.step(dt,time+.19+i*.35,true,.13,.13,false,false,false,undefined,travel));
}
// The bed is a thin patch. Keep the buried portion hidden even at
// grazing angles. Transform its plane after Studio positions each model.
const surface=new Plane(),clip=[surface];
let sand:ReturnType<typeof sandBath>|undefined;
const travel=new Travel(travelProfiles[id]);
const previousWalk=new Travel(travelProfiles.sponge);
const directions=travelControls(travel,()=>{
  if(action==='reverse'||action==='hover'||action==='special'&&id==='swimmer'){
    el('action').querySelector<HTMLButtonElement>('[value="fast"]')!.click();
  }else if(!['walk','run','slow','fast'].includes(action)){
    el('action').querySelector<HTMLButtonElement>('[value="walk"]')!.click();
  }
  change();
});
if(revised)tools.after(directions.panel);
function waterAction(){
  if(id!=='swimmer'||!revised)return action;
  if(action!=='special')return action;
  const t=time%12;
  return t<2?'hover':t<4?'slow':t<6?'fast':t<9?'reverse':t<10?'slow':'land';
}
let focus='all';
let ventralView='scan',legacy:Awaited<ReturnType<typeof previousS3>>|undefined;
let appearance:Appearance={sex:'F'},coat:Coat='shell',young=false;
let abdomen:ReturnType<typeof ventral>,fur:ReturnType<typeof mittenFur>;
const flow={vx:.29,vy:.07,vz:.12};
if(revised&&(id==='mitten'||id==='redhand')){
  const panel=document.createElement('section');
  panel.className='tools';panel.id='appearance';
  panel.innerHTML='<nav id="sex" aria-label="標本と不合格版の比較"><button value="scan">標本の腹面</button><button value="male">旧・雄</button><button value="female">旧・非抱卵雌</button><button value="brood">旧・抱卵雌</button></nav>'+
    '<small>標本の抱卵状態は未判定です。旧3案は不合格で、再制作は資料待ちです。</small>'+
    (id==='mitten'?'<nav id="coat" aria-label="鋏の毛"><button value="scan">既存版</button><button value="cards">毛束</button><button value="shell">シェル</button></nav>'+
    '<label>毛の発達<select id="age"><option>成体</option><option>若齢</option></select></label>'+
    '<label>水流<select id="current"><option>右へ</option><option>左へ</option><option>なし</option></select></label>':'');
  tools.before(panel);
  bind('sex',ventralView,v=>{
    ventralView=v;
    appearance={sex:v==='male'?'M':'F',egg:v==='brood'?{carrier:id}:undefined};
    if(view==='pair')el('view').querySelector<HTMLButtonElement>('[value="solo"]')!.click();
    if(focus!=='body'){
      choose('detail',focus='body');
      input('zoom').value='100';
      el('angles').querySelector<HTMLButtonElement>('[value="belly"]')!.click();
    }
    choose('action',action='pause');time=0;motion.amount=0;
    rebuild();
  });
  if(id==='mitten'){
    bind('coat',coat,v=>{coat=v as Coat;updateCoat();});
    const age=el<HTMLSelectElement>('age'),water=el<HTMLSelectElement>('current');
    age.onchange=()=>{young=age.selectedIndex===1;updateCoat();};
    water.onchange=()=>{
      const k=[1,-1,0][water.selectedIndex];
      flow.vx=.29*k;flow.vy=.07*k;flow.vz=.12*k;change();
    };
  }
}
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
  nav.insertAdjacentHTML('beforeend','<button value="body">胴体のみ</button>');
  for(let i=0;i<8;i++){
    const leg=id==='sponge'&&i%4>=2?'背負い脚'+(i%4-1):id==='swimmer'&&i%4===3?'遊泳脚':'歩脚'+(1+i%4);
    nav.insertAdjacentHTML('beforeend','<button value="'+i+'">'+(i<4?'右':'左')+leg+'</button>');
  }
  stage.parentElement!.after(nav);
  if(id==='swimmer'||id==='sponge'||id==='soldier'){
    const actions=el('action').parentElement!;
    actions.className='locomotion';
    nav.before(actions);
  }
  bind('detail',focus,v=>{focus=v;input('zoom').value='100';dirty=true;});
}
// 改訂版の三角形は部位順。共通マスクと独立の可動骨を区別する。
const ranges=new Map<number,{start:number,count:number}>();
const centre=new Vector3(),tipPoint=new Vector3();
function selectedPart(){
  if(view==='pair'||view==='gaits'||focus==='all'||focus==='hips')return -1;
  return focus==='right'?8:focus==='left'?9:focus==='body'?10:Number(focus);
}
function frameSpecimen(){
  if(!revised)return;
  const raw=view==='raw', mesh=current.mesh;
  const index=selectedPart();
  const range=ranges.get(index);
  abdomen?.frame(index===-1||index===10);
  const skip=index===-1||index===10?abdomen?.removed??0:0;
  mesh.geometry.setDrawRange((range?.start??0)+skip,(range?.count??Infinity)-skip);
  for(let i=0;i<2;i++)markers[i].visible=action==='hold'&&!raw&&(index<0||i+8===index)&&limbs.has(i?'clawL':'clawR');
  mesh.position.set(0,raw?0:id==='rock'?-.177:id==='redhand'?-.21:-current.shape.bodyHeight,raw?-.04:id==='fiddler'?-.24:-.06);
  if(view==='pair'||view==='gaits'||focus==='all'){
    if(travel.airborne&&!raw){mesh.position.y-=.08*travel.depth;studio.zoom*=1-.09*travel.depth;}
    if(!raw&&(action==='bury'||id==='soldier'&&action==='special'))studio.zoom*=.72;
    if(!raw&&id==='redhand'&&action==='special'&&!baseline)mesh.position.y-=.10;
    if(!raw&&id==='fiddler')studio.zoom*=baseline?1-.18*Math.abs(Math.sin(studio.pitch)):1.28-.37*Math.abs(Math.sin(studio.pitch));
    if(!raw&&id==='fiddler'&&action==='special'&&!baseline){
      studio.zoom*=.84;
      mesh.position.y-=.24;
    }
    return;
  }
  if(focus==='hips'||focus==='body'){
    centre.set(0,0,0).applyMatrix4(current.pose[25]);
    studio.zoom=(focus==='body'?2.92:2.32)*value("zoom");
  }else if(index>=0&&index<8){
    const chain=sample.chains[index];
    centre.copy(chain[0]).applyMatrix4(current.pose[slot(index)]);
    tipPoint.copy(chain[4]).applyMatrix4(current.pose[slot(index)+3]);
    centre.lerp(tipPoint,.5);
    const reach=chain.slice(1).reduce((sum,p,j)=>sum+p.distanceTo(chain[j]),0);
    studio.zoom=value('zoom')*Math.min(8,1.55/reach);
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
function updateCoat(){
  if(!current)return;
  fur?.dispose();
  fur=mittenFur(current,sample,coat,appearance.sex==='M',young);
  dirty=true;
}
function rebuild(){
  if(!sample)return;
  freeze(false);
  fur?.dispose();abdomen?.dispose();
  fur=undefined;abdomen=undefined;
  clearGroup();
  current?.dispose();baseline?.dispose();baseline=undefined;
  const shape=specimenShape(id,sample.chains,dims(),motion,revised);
  current=model({...sample,shape,blue},sample.texture,limbs,-shape.bodyHeight);
  if(id==='soldier'){
    const {mesh}=current;
    mesh.onBeforeRender=()=>{
      surface.setComponents(0,1,0,.006).applyMatrix4(mesh.matrixWorld);
    };
  }
  if(view!=='raw'&&revised&&(id==='mitten'||id==='redhand')){
    if(ventralView!=='scan')abdomen=ventral(current,id==='mitten',appearance,sample.texture,legacy);
    if(id==='mitten')updateCoat();
  }
  if(view==='gaits'){
    const old=specimenShape(id,sample.chains,dims(),{...motion,amount:0,previousGait:true},true);
    baseline=model({...sample,shape:old},sample.texture,limbs,-old.bodyHeight);
  }
  if(view==='pair'&&reference){
    const tri=reference.mesh(false);
    baseline=model({tri,pace:sample.pace,shape:reference.shape(1,dims()),uv:tri.skin!.uv},reference.texture,limbs,-.245);
  }
  if(el('appearance'))el('width').textContent=(view==='raw'||ventralView==='scan'?sex+'・標本':appearance.sex==='M'?'旧・雄（推定）':appearance.egg?'旧・抱卵雌':'旧・非抱卵雌')+'　甲幅 '+STUDY_SCALE[id].mm+' mm';
  const triangles=current.triangles+((abdomen?.added??0)-(abdomen?.removed??0))/3;
  status.innerHTML=`<div>${view==='raw'?'標本の姿勢':'可動標本'}<b>${(view==='raw'?sample.sourceFaces:triangles).toLocaleString('ja-JP')} 三角形</b></div>
    <div>写真<b>2,048 × 2,048</b></div><div>標本バッファ<b>${Math.round(current.bytes/1024)} KiB</b></div>
    <p>${view==='raw'?'静止形状を回転して、甲と付け根を確認できます。':view==='pair'&&!reference?'サワガニを読み込み中…':'「小球をつかむ」で左右の指先の接触を確認できます。'}</p>`;
  current.mesh.position.y=view==='raw'?0:-shape.bodyHeight;
  if(view==='raw')current.mesh.geometry.setDrawRange(0,sample.sourceFaces*3);
  for(const [i,m] of [current,baseline].entries())if(m)for(const ball of markers.slice(i*2,i*2+2)){ball.visible=false;m.mesh.add(ball);}
  dirty=true;settle=.55;
}
let pending:ReturnType<typeof realSkin>|undefined;
bind('view',view,async v=>{
  view=v;
  if(revised)el('detail').hidden=v==='pair'||v==='gaits';
  directions.panel.hidden=v==='raw';
  if(el('action').parentElement!.classList.contains('locomotion'))el('action').parentElement!.hidden=v==='raw';
  if(el('appearance'))el('appearance').hidden=v==='raw';
  stage.classList.toggle('pair',v==='pair'||v==='gaits');
  tools.hidden=el('controls').hidden=v==='raw';
  el('labels').innerHTML=v==='gaits'?'<span>従来 · 横歩き</span><span>改訂 · 種別移動</span>':(v==='pair'?'<span>リアルサワガニ</span>':'')+'<span>'+name+(v==='raw'?' · 標本の姿勢':'')+'</span>';
  rebuild();
  if(v==='gaits')el('action').querySelector<HTMLButtonElement>('[value="walk"]')!.click();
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
  if(v==='land')travel.startLanding();
  clearGroup();
  if(v==='group'){
    travel.yaw=0;
    choose('detail',focus='all');
    travel.direction='forward';
  }
  if(v==='bury'||id==='soldier'&&v==='special')travel.yaw=0;
  const auto=v==='reverse'||v==='special'&&id==='swimmer';
  for(const b of directions.panel.querySelectorAll('button'))b.setAttribute('aria-pressed',String(!auto&&b.value===travel.direction));
  action=v;time=0;
  if(v==='special'||v==='hold'||v==='bury'||v==='paddles'||swimActions.includes(v)){
    input('ready').checked=false;input('display').value='0';
  }
  change();
});
function compareAngle(v:string){
  if(!el('appearance'))return;
  if(['front','side','belly','top'].includes(v)){
    el('stages')?.querySelector<HTMLButtonElement>('[value="'+(v==='top'?'back':v)+'"]')?.click();
  }
  if(id!=='redhand')return;
  const photo=v==='belly'?['M3','73085','腹面']:v==='front'?['M2','73084','正面']:v==='top'?['M1','73086','背面']:null;
  const figure=document.querySelector('figure')!;
  figure.hidden=!photo;
  if(!photo)return;
  const img=el<HTMLImageElement>('ref'),credit=el<HTMLAnchorElement>('credit');
  img.src=new URL(`./akategani/${photo[0]}.webp`,import.meta.url).href;
  img.alt='アカテガニ雄 QUYK-09462 の'+photo[2];
  credit.textContent='ffish.asia · 雄 '+photo[0]+'（別個体）';
  credit.href='https://ffish.asia/f/'+photo[1];
  const license=figure.querySelector<HTMLAnchorElement>('figcaption a:last-child')!;
  license.textContent='CC BY 4.0';
  license.href='https://creativecommons.org/licenses/by/4.0/';
  el('expand').onclick=()=>window.open(img.src,'_blank','noopener');
}
bind('angles','reset',v=>{
  studio.pitch=v==='top'?Math.PI/2:v==='belly'?-Math.PI/2:v==='reset'?.64:0;
  studio.yaw=v==='side'?-Math.PI/2:v==='back'?Math.PI:v==='reset'?.24:0;
  travel.yaw=0;
  if(v==='reset'){input('zoom').value='100';if(revised)choose('detail',focus='all');}
  compareAngle(v);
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
  choose('angles','');compareAngle('');dirty=true;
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
  const special=action==='special'&&m===current&&!(revised&&id==='swimmer');
  const old=m===baseline&&view==='gaits';
  const moving=!travel.airborne&&(action==='walk'||action==='group'||waterAction()==='land');
  const inputMotion=revised&&!old?travel:undefined;
  const hold=action==='hold', ready=input('ready').checked;
  const wave=special&&id==='fiddler'&&!revised;
  const signal=special&&id==='fiddler'&&revised&&limbs.has('clawR');
  const display=special&&id==='redhand';
  const open=special&&id==='mitten';
  const a=(1+Math.sin(time*4))*.5;
  const rig=m.rig;
  if(id==='rock'&&m===current)m.shape.bodyHeight=.177-(special ? .039*motion.amount : 0);
  rig.stanceOffset=value('stance');
  rig.displayTarget=signal ? .67*motion.wave!.body : display ? 1.12*motion.amount :
    ready||hold||special ? 0 : value('display');
  if(special&&id==='mosaic')rig.stanceOffset-=.34*motion.amount;
  const feed=special&&id==='soldier';
  const scoop=(shift:number)=>.08+.38*Math.max(0,Math.cos(time*5.4+shift+.7));
  m.step(dt,time,moving,feed?scoop(0):wave||open?a:value('left'),feed?scoop(Math.PI):open?1-a:value('right'),ready||hold||open||feed,wave,action==='run',r=>{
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
  },inputMotion);
  if(m===current){
    if(travel.airborne)swimPose(m.pose,sample.chains,travel);
    else if(action==='bury'||feed){
      sand??=sandBath();
      sand.frame(m,sample.chains,time,id==='soldier',feed);
    }
  }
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
  if(!dirty&&(frozen||view==='raw'||(!fur&&action==='pause'&&settle<=0)))return;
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
    if(action==='special'&&id==='redhand')motion.amount=redhandThreat(time);
    if(motion.wave)motion.amount=motion.wave.body;
    if(action==='special'&&id==='mosaic')motion.amount=Math.min(1,1.45*(1-Math.cos(time*1.4)));
    if(action==='special'&&id==='giant')motion.amount=Math.min(1,1.6*(1-Math.cos(time*.6)));
    if(action==='spin')studio.yaw+=dt*.5;
    if(revised){
      const mode=action==='group'?'walk':waterAction();
      travel.update(dt,mode,action==='special'&&id==='swimmer'?time%12-10:time);
      directions.update();
      if(id==='swimmer')motion.amount=action==='paddles'?1:0;
    }
    if(baseline)step(baseline,dt);
    if(id==='soldier')motion.amount=action==='special'?1:0;
    step(current,dt);
    if(action==='group')march(dt);
    el('poseScore').textContent=motion.wave?(motion.wave.arm+motion.wave.body<.01?'招きの間休み':'招き · 両鋏を掲げる'):'威嚇の強さ '+Math.round(100*current.rig.display.power)+'%';
  }
  studio.zoom=value('zoom')*(baseline?Math.min(fit,1.04):view==='raw'?Math.min(fit,1.12):fit);
  frameSpecimen();
  const selected=selectedPart();
  const marching=action==='group'&&focus==='all'&&view!=='raw';
  for(const m of group)m.pivot.visible=marching;
  if(marching)studio.zoom*=.36;
  if(sand)sand.bed.visible=(action==='bury'||id==='soldier'&&action==='special')&&!travel.airborne&&view!=='raw'&&selected<0&&(id!=='soldier'||focus!=='hips'||view==='pair');
  if(id==='soldier')current.mesh.material.clippingPlanes=sand?.bed.visible?clip:null;
  const moving=revised&&view!=='raw'&&selected<0&&(travel.speed>.001||travel.airborne||Math.abs(travel.omega)>.001);
  current.track(moving?travel:undefined);
  if(!moving&&view!=='raw'&&selected<0)current.mesh.rotation.y=travel.yaw;
  if(baseline&&view==='pair')baseline.track(moving&&!travel.airborne?travel:undefined);
  if(baseline&&view==='gaits'){
    previousWalk.x=time*(action==='run'?4:.72);
    baseline.track(action==='walk'||action==='run'?previousWalk:undefined);
  }
  const hair=fur?.frame(time,selected,Math.min(canvas.clientWidth,canvas.clientHeight)*studio.zoom*(baseline ? .22 : .44),flow);
  const calls=studio.draw(baseline?[baseline,current]:[current],pixel,true);
  el('metrics').textContent=calls+' draw calls'+(hair&&fur?' · 毛 '+fur.triangles.toLocaleString()+' 面 · '+Math.round(fur.bytes/1024)+' KiB':'');
  dirty=false;
}
el('labels').innerHTML='<span>'+name+'</span>';
status.textContent='標本を読み込み中…';
Promise.all([loadSpecimen(id,revised),id==='redhand'?previousS3():undefined]).then(([data,old])=>{
  if(old&&old.bytes!==data.bufferBytes)throw Error('S3 rig changed. Rebuild ventral patch.');
  legacy=old;
  sample=data;
  if(revised){
    const joints=sample.tri.skin!.joints;
    for(let i=0;i<=10;i++){
      const first=i===10?25:slot(i),last=i===10?26:slot(i+1);
      const start=joints.findIndex((bone,k)=>k%4===0&&bone===first)/4;
      const end=joints.findIndex((bone,k)=>k>start*4&&k%4===0&&(bone<first||bone>=last))/4;
      if(start<0)throw Error('Missing rigid group '+i);
      ranges.set(i,{start,count:(end<0?sample.tri.vertexCount:end)-start});
    }
  }
  rebuild();
  if(id==='sponge'&&revised&&query.has('gaits'))el('view').querySelector<HTMLButtonElement>('[value="gaits"]')!.click();
  const belly=query.get('belly');
  if(belly&&['old','scan','male','female','brood'].includes(belly)&&el('appearance')){
    // 以前の腹面と旧抱卵案は同一。旧リンクも比較資料へ案内する。
    el('sex').querySelector<HTMLButtonElement>('[value="'+(belly==='old'?'brood':belly)+'"]')!.click();
    const angle=query.get('angle');
    if(angle==='front'||angle==='side')el('angles').querySelector<HTMLButtonElement>('[value="'+angle+'"]')!.click();
  }else if(query.has('action')&&query.get('action')!=='special'){
    const button=Array.from(el('action').querySelectorAll('button')).find(b=>b.value===query.get('action'));
    button?.click();
  }else if(query.get('action')==='special'){
    el('angles').querySelector<HTMLButtonElement>('[value="front"]')!.click();
    el('action').querySelector<HTMLButtonElement>('[value="special"]')!.click();
  }
  const camera=query.get('camera');
  if(camera&&['top','side','front','belly','back'].includes(camera))
    el('angles').querySelector<HTMLButtonElement>('[value="'+camera+'"]')!.click();
  requestAnimationFrame(tick);
  if(revised) void import('./TubucaStages').then(({showStages})=>{
    showStages(sample.chains,id,name);
    const angle=el('angles').querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.value;
    if(angle)compareAngle(angle);
  });
}).catch(error=>{
  status.textContent='標本を読み込めません。ページを再読み込みしてください。';
  console.error(error);
});
