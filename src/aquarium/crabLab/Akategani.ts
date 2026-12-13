import { AnimationMixer, Group, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Studio,displayColor } from './Studio';
import masterUrl from './akategani/master.glb?url';
import liteUrl from './akategani/lite.glb?url';
import m1 from './akategani/M1.webp';
import m2 from './akategani/M2.webp';
import m3 from './akategani/M3.webp';

const variants={
  master:{name:'精細版',url:masterUrl,triangles:128278,size:'2048² 色・法線'},
  lite:{name:'軽量版',url:liteUrl,triangles:27978,size:'1024² 色'},
};
type Variant=keyof typeof variants;
const photos=[
  {angle:'top',name:'M1 背面',url:m1,file:73086},
  {angle:'front',name:'M2 正面',url:m2,file:73084},
  {angle:'belly',name:'M3 腹面',url:m3,file:73085},
];
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=document.querySelector('canvas')!,studio=new Studio(canvas);
const stage=canvas.parentElement!;
const photoChoice=el('photoChoice'),figure=document.querySelector('figure')!;
const phase=el<HTMLInputElement>('phase'),zoom=el<HTMLInputElement>('zoom');
const photo=el<HTMLImageElement>('ref'),paired=el('pairedPhoto');
const status=el('akaStatus');
let tier:Variant='master',compare='solo',pixel=false,playing=false,dirty=true;
let time=0,last=0,selected=photos[0],revision=0;
const length=1.8;
const cache:Partial<Record<Variant,Promise<Player>>>={};
let players:Player[]=[];

type Player=Awaited<ReturnType<typeof load>>;
async function load(id:Variant){
  const {scene,animations}=await new GLTFLoader().loadAsync(variants[id].url);
  const clip=animations[0];
  let triangles=0;
  scene.traverse(obj=>{
    if(!(obj instanceof SkinnedMesh))return;
    if(obj.skeleton.bones.length!==65)throw Error('アカテガニの骨数が異なります');
    triangles+=obj.geometry.index!.count/3;
    displayColor(obj.material);
    obj.frustumCulled=false;
  });
  if(triangles!==variants[id].triangles||clip.tracks.length!==12||Math.abs(clip.duration-length)>.001)
    throw Error('第1版と異なるGLBです');
  const pivot=new Group(),alignment=new Group();
  // GLBはm。甲幅29.927mmを比較室の0.58に統一し、甲の中心で回す。
  alignment.scale.setScalar(.58/.029927);
  alignment.position.y=-.012*alignment.scale.x;
  alignment.add(scene);
  pivot.add(alignment);
  const mixer=new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  return {pivot,mixer};
}

function choose(group:string,value:string){
  for(const b of el(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.value===value));
  dirty=true;
}
function bind(group:string,onClick:(v:string)=>void){
  for(const button of el(group).querySelectorAll('button'))button.onclick=()=>onClick(button.value);
}
function setPhoto(item:typeof selected){
  selected=item;
  choose('photoChoice',item.angle);
  const credit=el<HTMLAnchorElement>('credit');
  credit.href='https://ffish.asia/f/'+item.file;
  credit.textContent='ffish.asia · '+item.name;
  for(const img of [photo,paired.querySelector('img')!]){
    img.src=item.url;
    img.alt='アカテガニの雄 QUYK-09462 '+item.name;
  }
  paired.querySelector('a')!.href=item.url;
  paired.querySelector('span')!.textContent=item.name+'　拡大 ↗';
}
function camera(v:string){
  studio.yaw=v==='side'?-Math.PI/2:v==='right'?Math.PI/2:v==='top'||v==='back'?Math.PI:v==='reset'?-.3:0;
  studio.pitch=v==='top'?Math.PI/2:v==='belly'?-Math.PI/2:v==='reset'?.64:0;
  if(v==='reset')zoom.value='122';
  studio.zoom=zoom.valueAsNumber/100;
  choose('angles',v);
  const p=photos.find(item=>item.angle===v);
  if(p)setPhoto(p);
}

async function display(){
  const ticket=++revision;
  const both=compare==='models',split=compare==='render',withPhoto=compare==='photos';
  const ids:Variant[]=both?['master','lite']:[tier];
  choose('compare',compare);
  choose('view',both?'':tier);
  choose('mode',split?'':pixel?'pixel':'normal');
  stage.classList.toggle('pair',both||split);
  paired.hidden=!withPhoto;
  el('panels').classList.toggle('photos',withPhoto);
  el('expand').hidden=withPhoto;
  // 縦画面でも写真の切り替えを比較枠のすぐ上に置く。
  if(withPhoto)el('panels').before(photoChoice);
  else figure.before(photoChoice);
  const labels=split?['通常 · '+variants[tier].name,'本編ピクセル · '+variants[tier].name]:ids.map(id=>variants[id].name);
  el('labels').innerHTML=labels.map(x=>'<span>'+x+'</span>').join('');
  players=[];
  canvas.style.visibility='hidden';
  status.textContent='模型を読み込み中…';
  el('metrics').textContent='';
  try{
    const ready=await Promise.all(ids.map(id=>cache[id]??=load(id).catch(error=>{
      delete cache[id];throw error;
    })));
    if(ticket!==revision)return;
    players=ready;
    canvas.style.visibility='';
    status.textContent='';
    dirty=true;
  }catch(error){
    if(ticket!==revision)return;
    status.textContent='読み込めません。上の版を選んで再試行してください。';
    console.error(error);
  }
}

document.body.classList.add('akategani');
document.title='アカテガニ 第1版 ｜ カニの形をくらべる';
el('controls').hidden=true;
document.querySelector('footer')!.hidden=true;
el('akaSources').hidden=el('aka').hidden=el('photoChoice').hidden=false;
el('taxon').textContent='Chiromantes haematocheir';
el('width').textContent='雄 · 第1版';
el('note').textContent='写真を選ぶと同じ向きで並びます。関節を再生すると、両鋏・前の歩脚・眼柄が動きます。';
el('view').innerHTML='<button value="master">精細版</button><button value="lite">軽量版</button>';
el('angles').querySelector('button[value=side]')!.textContent='左側';
el('angles').querySelector('button[value=side]')!.insertAdjacentHTML('afterend','<button value="right">右側</button>');
el('counts').innerHTML=Object.values(variants).map(m=>
  `<div><b>${m.name}</b><span>${m.triangles.toLocaleString('ja-JP')} 三角形 · ${m.size}</span></div>`).join('');
const license=document.querySelector('figcaption a:last-child') as HTMLAnchorElement;
license.href='https://creativecommons.org/licenses/by/4.0/';
license.textContent='CC BY 4.0';
choose('species','akategani');
bind('species',v=>{if(v!=='akategani')location.search='?species='+v;});
bind('view',v=>{tier=v as Variant;if(compare==='models')compare='solo';void display();});
bind('mode',v=>{pixel=v==='pixel';if(compare==='render')compare='solo';void display();});
bind('compare',v=>{
  compare=v;
  if(v==='photos')camera(selected.angle);
  void display();
});
bind('angles',camera);
function showPhoto(v:string){
  compare='photos';
  camera(v);
  void display();
  if(photoChoice.getBoundingClientRect().top<0)photoChoice.scrollIntoView({block:'start'});
}
bind('photoChoice',showPhoto);
el('expand').onclick=()=>showPhoto(selected.angle);
el('expand').setAttribute('aria-label','実写と模型を並べる');
zoom.oninput=()=>{studio.zoom=zoom.valueAsNumber/100;dirty=true;};

function playback(value:boolean){
  playing=value;
  el('move').setAttribute('aria-pressed',String(value));
  el('move').textContent=value?'一時停止':'関節を再生';
  last=performance.now();
}
el('move').onclick=()=>playback(!playing);
phase.oninput=()=>{playback(false);time=phase.valueAsNumber/1000;dirty=true;};
function rotate(dx:number,dy:number){
  studio.yaw+=dx*.011;
  studio.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,studio.pitch+dy*.011));
  choose('angles','');
}
let x=0,y=0;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);x=e.clientX;y=e.clientY;};
canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId))return;
  rotate(e.clientX-x,e.clientY-y);
  x=e.clientX;y=e.clientY;
};
canvas.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();
  rotate(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0);
};
new ResizeObserver(()=>{dirty=true;}).observe(canvas);
function draw(now:number){
  requestAnimationFrame(draw);
  if(!players.length||(!dirty&&!playing))return;
  if(playing){
    time=(time+Math.min(.05,Math.max(0,now-last)/1000))%length;
    phase.value=String(Math.round(time*1000));
  }
  last=now;
  el('seconds').textContent=time.toFixed(2)+' 秒';
  for(const p of players)p.mixer.setTime(time);
  const calls=studio.draw(players,pixel,true,compare==='render');
  el('metrics').textContent='65 骨 · '+calls+' draw calls';
  dirty=false;
}
setPhoto(selected);
camera('reset');
void display();
requestAnimationFrame(draw);
