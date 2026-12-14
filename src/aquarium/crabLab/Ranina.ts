import { BufferGeometry, Float32BufferAttribute, Group, LinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace, Texture } from 'three';
import { Studio, displayColor } from './Studio';
import { STUDY_SCALE } from '../AquaCreatureSize';

// Compare both scans before cutting any plates. Preserve the open gaps in
// the underside, rather than connecting them to invented joints.
async function load(sex:'male'|'female'){
  const image=new Image();
  image.src=new URL(`./ranina/${sex}.webp`,import.meta.url).href;
  const [data]=await Promise.all([fetch(new URL(`./ranina/${sex}.bin`,import.meta.url)).then(r=>{
    if(!r.ok)throw Error(String(r.status));
    return r.arrayBuffer();
  }),image.decode()]);
  const [nv,nt]=new Uint32Array(data,0,2);
  if(data.byteLength!==8+9*nv+6*nt||nt>32768)throw Error('Invalid Ranina scan');
  const p=new Int16Array(data,8,nv*3),tri=new Uint16Array(data,8+nv*6,nt*3);
  const n=new Int8Array(data,8+(nv+nt)*6);
  const pos=new Float32Array(nt*9),norm=new Float32Array(nt*9),uv=new Float32Array(nt*6);
  const scale=STUDY_SCALE.ranina.model/(sex==='male'?20700:21400);
  for(let i=0;i<tri.length;i++){
    const f=Math.floor(i/3),k=i%3,v=tri[i];
    for(let a=0;a<3;a++){
      pos[3*i+a]=p[3*v+a]*scale;
      norm[3*i+a]=n[3*v+a]/127;
    }
    const x=k===1?12.5:1.5,y=k===2?12.5:1.5;
    uv[2*i]=(((f>>1)%128)*16+(f&1?16-x:x))/2048;
    uv[2*i+1]=((f>>8)*16+(f&1?16-y:y))/2048;
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new Float32BufferAttribute(norm,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  const map=new Texture(image);
  map.flipY=false;map.colorSpace=SRGBColorSpace;map.minFilter=LinearFilter;map.generateMipmaps=false;map.needsUpdate=true;
  const material=new MeshStandardMaterial({map,roughness:1,metalness:.6});
  displayColor(material);
  const pivot=new Group();
  pivot.add(new Mesh(geo,material));
  return {pivot,label:sex==='male'?'雄':'雌',nt};
}

const el=(key:string)=>document.getElementById(key)!;
const canvas=document.querySelector('canvas')!,studio=new Studio(canvas);
document.body.classList.add('specimen');
document.title='アサヒガニ ｜ カニの形をくらべる';
el('controls').hidden=true;
document.querySelector('figure')!.hidden=true;
el('taxon').textContent='Ranina ranina';
el('width').textContent='比較甲幅 '+STUDY_SCALE.ranina.mm+' mm';
el('note').textContent='静止標本 · 可動化は保留。縦長の甲、鋏の鋸歯、平たい歩脚の先を見比べられます。腹側の欠けや脚の重なりは原本由来です。';
el('view').innerHTML='<button value="male">雄</button><button value="female">雌</button><button value="pair">雌雄を比較</button>';
document.querySelector('footer')!.innerHTML='<p>ffish.asia / floraZia.com · アサヒガニ <a href="https://sketchfab.com/3d-models/f52203070eb64785b0b4696e40871cf1">雄</a> ・ <a href="https://sketchfab.com/3d-models/dfc2d31732174dbc82a84d3237783590">雌</a> · Objaverse 取得版 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。標本以外を除外し、減面・再投影・縮尺調整。</p>';
const zoom=el('zoom') as HTMLInputElement;
let samples:Awaited<ReturnType<typeof load>>[]=[],view='pair',pixel=false;
function draw(){
  if(!samples.length)return;
  const show=view==='pair'?samples:[samples[view==='male'?0:1]];
  studio.zoom=zoom.valueAsNumber*.0135;
  el('metrics').textContent=studio.draw(show,pixel,true)+' draw calls';
}
function bind(key:string,initial:string,change:(v:string)=>void){
  const buttons=el(key).querySelectorAll('button');
  for(const button of buttons){
    button.setAttribute('aria-pressed',String(button.value===initial));
    button.onclick=()=>{
      for(const b of buttons)b.setAttribute('aria-pressed',String(button===b));
      change(button.value);draw();
    };
  }
}
function select(v:string){
  view=v;
  canvas.parentElement!.classList.toggle('pair',view==='pair');
  el('labels').innerHTML=(v==='pair'?['雄','雌']:[v==='male'?'雄':'雌']).map(s=>'<span>アサヒガニ '+s+'</span>').join('');
}
bind('species','ranina',v=>{if(v!=='ranina')location.search='?species='+v;});
bind('view',view,select);
bind('mode','normal',v=>pixel=v==='pixel');
bind('angles','reset',v=>{
  studio.pitch=v==='top'?Math.PI/2:v==='belly'?-Math.PI/2:v==='reset'?.65:0;
  studio.yaw=v==='side'?-Math.PI/2:v==='back'?Math.PI:v==='reset'?.29:0;
  if(v==='reset')zoom.value='100';
});
let x=0,y=0;
function rotate(dx:number,dy:number){
  studio.yaw+=dx*.011;studio.pitch=Math.max(-1.571,Math.min(1.571,studio.pitch+dy*.011));
  for(const b of el('angles').querySelectorAll('button'))b.setAttribute('aria-pressed','false');
  draw();
}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);x=e.clientX;y=e.clientY;};
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){rotate(e.clientX-x,e.clientY-y);x=e.clientX;y=e.clientY;}};
canvas.onkeydown=e=>{
  if(e.key.startsWith('Arrow')){e.preventDefault();rotate(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0,e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0);}
};
zoom.oninput=draw;
new ResizeObserver(draw).observe(canvas);
select(view);
el('counts').textContent='標本を読み込み中…';
Promise.all([load('male'),load('female')]).then(models=>{
  samples=models;
  el('counts').innerHTML=samples.map(m=>'<div>'+m.label+'<b>'+m.nt.toLocaleString('ja-JP')+' 三角形</b></div>').join('');
  draw();
}).catch(error=>{el('counts').textContent='標本を読み込めません。';console.error(error);});
