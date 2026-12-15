import type { StatusIndividual } from './AquaCrabStatus';
import type { SaveStore } from './AquaSave';
import { FOOD_KIND, FOOD_KINDS } from './AquaEat';
import type { Spot } from './AquariumSpots';
import { pcKey, photoFrames } from './PcWorld';
import './album.css';

type Shelf=ReturnType<SaveStore['album']>;
type Photo=Parameters<Shelf['add']>[0];

export function isPhoto(value:unknown):value is Photo {
  const p=value as Partial<Photo>|null;
  return !!p && p.image instanceof Blob && p.image.type==='image/jpeg' && p.image.size<=256*1024 &&
    typeof p.at==='number' && Number.isFinite(p.at) &&
    [p.crab,p.name,p.place,p.note].every(s=>typeof s==='string');
}

export function openAlbum(row:StatusIndividual,shelf:Shelf,spots:Spot[],place:string,onPhoto?:()=>void,archive=false, tide=false) {
  let frames=0;
  if(shelf.persistent)try{frames=photoFrames(localStorage.getItem(pcKey('care')));}catch{/* 標準の撮影のみ */}
  const borders=[0,...(frames?[1]:[]),...(frames===2?[2]:[]),...(archive?[3]:[]),...(tide?[4]:[])];
  let border=0;
  const root=document.createElement('dialog');
  root.id='aqua-album';
  root.setAttribute('aria-label','アルバムと発見');
  root.innerHTML=`
    <header><strong></strong><button data-action="close">記録に戻る</button></header>
    <nav><button data-action="compose">写真を撮る</button>
      <button data-action="list">この個体</button><button data-action="all">みんな</button>
      <button data-action="discovery">発見</button></nav>
    <section class="album-sheet"></section>
    <section class="album-camera" hidden>
      <canvas aria-label="撮影範囲"></canvas>
      <div><button data-action="out" aria-label="縮小">−</button>
        <button data-action="fit">全景</button><button data-action="in" aria-label="拡大">＋</button>
        <button data-action="exposure" title="明るさを変える">光 1倍</button>
        <button data-action="border" hidden>枠なし</button>
        <input maxlength="48" placeholder="ひとこと" aria-label="写真のひとこと">
        <button data-action="take">撮影</button></div>
    </section>
    <output aria-live="polite"></output>
    <small></small>`;
  const get=<T extends HTMLElement=HTMLElement>(selector:string)=>root.querySelector<T>(selector)!;
  const button=(name:string)=>get<HTMLButtonElement>('[data-action='+name+']');
  const sheet=get('.album-sheet'),camera=get('.album-camera'),display=get<HTMLCanvasElement>('canvas');
  const ctx=display.getContext('2d')!;
  const note=get<HTMLInputElement>('input');
  const say=(msg:string)=>{get('output').textContent=msg;};
  const active=row.state==='active';
  get('strong').textContent=row.name+' のアルバム';
  button('compose').hidden=!active;
  button('border').hidden=borders.length===1;
  get('small').textContent=shelf.persistent?'この世界に最大'+shelf.limit+'枚。写真はこのブラウザ内に残り、セーブ書き出しには含まれません。':
    'このページを閉じると写真は消えます。';
  const urls:string[]=[];
  let generation=0;
  let busy=false;
  const clear=()=>{
    for(const src of urls)URL.revokeObjectURL(src);
    urls.length=0;
    sheet.replaceChildren();
    say('');
    generation++;
  };
  function render(which:string) {
    clear();
    for(const el of root.querySelectorAll<HTMLButtonElement>('nav button')) el.setAttribute('aria-pressed',String(el.dataset.action===which));
    camera.hidden=which!=='compose';
    sheet.hidden=!camera.hidden;
    sheet.classList.toggle('gallery',which==='list'||which==='all');
  }
  const line=(parent:HTMLElement,tag:string,text:string)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  };

  function discovery(){
    render('discovery');
    const life=row.life.lifetime;
    const visited=spots.filter(s=>life.spots.includes(s.id));
    line(sheet,'h3','訪れた場所　'+visited.length);
    if(!visited.length)line(sheet,'p','この個体の訪問記録はまだありません。');
    for(const s of visited) {
      const info=document.createElement('details');
      line(info,'summary',s.name);
      line(info,'p',s.desc);
      sheet.append(info);
    }
    const tasted=FOOD_KINDS.filter(k=>(life.food[k]?.amount??0)>0);
    line(sheet,'h3','食べたもの　'+tasted.length);
    if(!tasted.length)line(sheet,'p','この個体の食事記録はまだありません。');
    for(const k of tasted){
      const food=life.food[k]!;
      const p=line(sheet,'p',FOOD_KIND[k].name+'　完食 '+food.finished+' 回　');
      if(k==='fish'||k==='shrimp'||k==='snail'||k==='planaria'){
        const link=document.createElement('a');
        link.href='./atlas.html?id=home:'+k;
        link.target='_blank';
        link.rel='noopener';
        link.textContent='標本室で見る';
        p.append(link);
      }
    }
    if(row.life.legacy)line(sheet,'p','この個体は記録が残っている期間だけを表示しています。');
    if(archive)line(sheet,'h3','潮汐書庫の記念品　写真枠「星潮」');
    if(frames){
      line(sheet,'h3','携帯ゲーム機からの記念品');
      line(sheet,'p',frames===2?'写真枠「泡」「環灯」':'写真枠「泡」');
    }
  }

  async function list(all=false,notice=''){
    render(all?'all':'list');
    const epoch=generation;
    say('写真を開いています…');
    try {
      const keys=await shelf.keys();
      const photos=await Promise.all(keys.map(async key=>({key,p:await shelf.read(key)})));
      if(epoch!==generation||!root.open)return;
      const valid=photos.flatMap(({key,p})=>isPhoto(p)?[{key,p}]:[]);
      valid.sort((a,b)=>b.p.at-a.p.at);
      const rows=valid.filter(r=>all||r.p.crab===row.id);
      if(!rows.length)line(sheet,'p',active?'写真はまだありません。「写真を撮る」で今の景色を残せます。':'この個体の写真はまだありません。');
      for(const {key,p} of rows){
        const fig=document.createElement('figure');
        const img=new Image();
        img.alt=p.name+'　'+p.place;
        img.src=URL.createObjectURL(p.image);
        urls.push(img.src);
        fig.append(img);
        const caption=line(fig,'figcaption',p.name+'　'+p.place);
        if(p.note)line(caption,'p',p.note);
        line(caption,'small',new Date(p.at).toLocaleString('ja-JP'));
        const erase=document.createElement('button');
        erase.textContent='この写真を削除';
        erase.onclick=async()=>{
          if(!confirm('選んだ写真をアルバムから削除しますか？'))return;
          try{
            await shelf.remove(key);
            if(epoch===generation)void list(all,'削除しました。');
          }catch{say('削除できませんでした。');}
        };
        caption.append(erase);
        sheet.append(fig);
      }
      say(notice+'　'+keys.length+' / '+shelf.limit+' 枚'+(keys.length>valid.length?'　表示できない写真があります。':''));
    }catch{if(epoch===generation)say('写真を読み込めませんでした。');}
  }
  // WebGL は描画の直後に一度だけ写す。UI は canvas の外にある。
  let source:HTMLCanvasElement|undefined;
  let zoom=1,x=.5,y=.5,exposure=1;
  let pointer:{id:number;x:number;y:number}|undefined;
  function draw(){
    if(!source)return;
    const half=.5/zoom;
    x=Math.max(half,Math.min(1-half,x));
    y=Math.max(half,Math.min(1-half,y));
    ctx.imageSmoothingEnabled=false;
    ctx.filter='brightness('+exposure+')';
    ctx.drawImage(source,(x-half)*source.width,(y-half)*source.height,source.width/zoom,source.height/zoom,0,0,display.width,display.height);
    ctx.filter='none';
    if(border){
      const w=display.width,h=display.height,u=Math.max(1,Math.round(Math.min(w,h)/134));
      ctx.fillStyle=border===4?'#ffac8c':border===3?'#ba9dff':border===1?'#75d8dc':'#ffc974';
      for(const sx of [-1,1])for(const sy of [-1,1]){
        const pixel=(i:number,j:number,dx:number,dy:number)=>ctx.fillRect(sx>0?u*i:w-u*i,sy>0?u*j:h-u*j,u*dx*sx,u*dy*sy);
        pixel(2,2,18,1);pixel(2,2,1,18);
        if(border===4){
          for(let i=0;i<4;i++){
            pixel(6+i*5,6+i%2*2,4,2);pixel(6+i%2*2,6+i*5,2,4);
          }
          pixel(13,13,4,4);pixel(14,11,2,8);pixel(11,14,8,2);
          continue;
        }
        if(border===3){
          for(let i=0;i<9;i++)pixel(7+i,7+Math.abs(4-i),1,9-2*Math.abs(4-i));
          for(const i of [7,13,19,25])pixel(i,i,2,2);
          continue;
        }
        for(const [ox,oy,r] of [[7,7,3],[13,6,2],[6,13,1]]){
          pixel(ox,oy-r,r,1);pixel(ox,oy+1,r,1);
          pixel(ox-1,oy-r+1,1,r);pixel(ox+r,oy-r+1,1,r);
        }
        if(border===2)for(let i=0;i<6;i++)pixel(13+i,17-i,1,1);
      }
    }
  }
  const changeZoom=(factor:number)=>{
    zoom=Math.min(3,Math.max(1,zoom*factor));
    draw();
  };
  function compose(){
    if(!active)return;
    render('compose');
    button('take').disabled=!source;
    if(source)draw();
    say('拡大してドラッグで構図を調整できます。');
  }
  function frame(canvas:HTMLCanvasElement){
    if(!root.open||source||camera.hidden||canvas.width<1||canvas.height<1)return;
    try{
      const shot=document.createElement('canvas');
      const scale=Math.min(1,1536/Math.max(canvas.width,canvas.height));
      shot.width=Math.max(1,Math.round(canvas.width*scale));
      shot.height=Math.max(1,Math.round(canvas.height*scale));
      shot.getContext('2d')!.drawImage(canvas,0,0,shot.width,shot.height);
      const fit=Math.min(1,768/Math.max(shot.width,shot.height));
      display.width=Math.max(1,Math.round(shot.width*fit));
      display.height=Math.max(1,Math.round(shot.height*fit));
      source=shot;
      draw();
      button('take').disabled=false;
    }catch{say('撮影できませんでした。');}
  }
  display.onpointerdown=e=>{
    display.setPointerCapture(e.pointerId);
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  display.onlostpointercapture=()=>{pointer=undefined;};
  display.onpointermove=e=>{
    if(pointer?.id!==e.pointerId)return;
    x-=(e.clientX-pointer.x)/Math.max(1,display.clientWidth)/zoom;
    y-=(e.clientY-pointer.y)/Math.max(1,display.clientHeight)/zoom;
    pointer.x=e.clientX;pointer.y=e.clientY;
    draw();
  };
  display.onwheel=e=>{e.preventDefault();changeZoom(e.deltaY<0?1.2:1/1.2);};
  async function take(){
    if(busy||!source||!active)return;
    busy=true;
    button('take').disabled=true;
    const at=Date.now(),memo=note.value.trim(),epoch=generation;
    try{
      const image=await new Promise<Blob|null>(resolve=>display.toBlob(resolve,'image/jpeg',.84));
      if(!image)throw new Error();
      const added=await shelf.add({crab:row.id,at,name:row.name,place,note:memo,image});
      if(generation!==epoch)return;
      if(!added){say('枚数または写真のサイズが上限です。');return;}
      note.value='';
      onPhoto?.();
      await list(false,'撮影しました。');
    }catch{if(generation===epoch)say('保存できません。空き容量を確認してください。');}
    finally{busy=false;button('take').disabled=false;}
  }
  button('close').onclick=()=>root.close();
  button('list').onclick=()=>void list();
  button('all').onclick=()=>void list(true);
  button('discovery').onclick=discovery;
  button('compose').onclick=compose;
  button('in').onclick=()=>changeZoom(1.3);
  button('exposure').onclick=()=>{
    exposure=exposure===1?1.6:exposure===1.6?2.5:1;
    button('exposure').textContent='光 '+exposure+'倍';
    draw();
  };
  button('out').onclick=()=>changeZoom(1/1.3);
  button('fit').onclick=()=>{zoom=1;x=y=.5;draw();};
  button('border').onclick=()=>{
    border=borders[(borders.indexOf(border)+1)%borders.length];
    button('border').textContent=['枠なし','泡','環灯','星潮','夕凪'][border];
    draw();
  };
  button('take').onclick=()=>void take();
  for(const type of ['keydown','keyup','pointerdown','pointerup','wheel','touchstart'])root.addEventListener(type,e=>e.stopPropagation());
  root.onclose=()=>{clear();source=undefined;root.remove();};
  document.body.append(root);
  root.showModal();
  if(active)compose();else void list();
  return {root,get open(){return root.open;},frame};
}
