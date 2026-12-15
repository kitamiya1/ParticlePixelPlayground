import { activePc, advancePc, carePc, createPc, discoverPc, idOfKind, movePc, PC_CRABS, pcKey, readPc, ROOMS,
  type Action, type Kind, type Mode, type VirtualCrab } from './PcWorld';
import { PcTankView } from './PcTankView';
import { studyById } from './StudyCatalog';
import { pixelText, textWidth } from './AquaPixelFont';

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const select=(id:string)=>el<HTMLSelectElement>(id);
const mode=select('mode'),current=select('current'),shell=select('shell'),organ=select('organ'),partner=select('partner');
const gravity=el<HTMLInputElement>('gravity'),rocks=el<HTMLInputElement>('rocks');
const saveNote=el('save'),notice=el('notice');
const noSave=new URLSearchParams(location.search).has('nosave');
const name=(kind:Kind)=>studyById('pc',idOfKind(kind))!.label;
const description=(c:VirtualCrab)=>'No.'+c.id.slice(4)+'　'+name(c.kind)+(c.variant?' ★':'')+(c.growth<1?'（幼体）':'');
const canvas=el<HTMLCanvasElement>('pool');
const lights=el<HTMLCanvasElement>('lights');
const view=new PcTankView(canvas);
const lantern=el<HTMLButtonElement>('lantern');
function showEncounter(){
  lantern.hidden=state.room!==2;
  lantern.disabled=state.mode==='care' && state.found[2]<3;
  lantern.textContent=lantern.disabled?'光を3個集めると環灯の主が現れます':view.lantern.active?'観察に戻る':
    state.harmony?'環灯の主にもう一度会う':'環灯の主に会う';
}
lantern.onclick=()=>{
  view.lantern.restart(!view.lantern.active);
  view.destination=undefined;
  showEncounter();
  notice.textContent=view.lantern.active?'金色の円で光の輪を待とう。3か所の灯をともすと成功。':'光のかけらを探そう。';
};
let state=createPc('care',Date.now());
let stored:string|null=null,locked=false;
function protect(reason:string) {
  locked=true;
  saveNote.className='problem';
  saveNote.textContent=reason+'　元のデータを保護するため、この画面の変更は保存しません。';
}
function persist() {
  if(noSave || locked)return;
  try {
    const key=pcKey(state.mode);
    if(localStorage.getItem(key)!==stored) return protect('別の画面で保存が更新されました。');
    const text=JSON.stringify(state);
    localStorage.setItem(key,text);
    stored=text;
  } catch {protect('端末に保存できませんでした。');}
}
function restore(next:Mode) {
  view.lantern.restart(false);
  locked=false;
  saveNote.className='';
  saveNote.textContent=noSave?'体験版　保存しません':'携帯ゲーム機の自動保存　遊び方ごとに別の記録';
  state=createPc(next,Date.now());
  if(!noSave) {
    try {
      stored=localStorage.getItem(pcKey(next));
      if(stored!==null){
        const loaded=readPc(stored,next);
        if(!loaded)protect('読み込めない記録があります。');
        else {state=loaded;advancePc(state,Date.now());}
      }
    }catch{protect('保存領域を開けませんでした。');}
  }
  view.destination=undefined;
  Object.assign(view.drift,{x:0,z:0,vx:0,vz:0,yaw:0});
  refresh();
}
function describe() {
  const c=activePc(state),tank=state.tanks[state.room];
  const tally=state.found[state.room]+'/12';
  if(lights.getAttribute('aria-label')!==tally){
    lights.setAttribute('aria-label',tally);
    lights.width=textWidth(tally);
    const ctx=lights.getContext('2d')!;
    ctx.fillStyle='#ffdd8c';
    pixelText(tally,0,0,(x,y,w)=>ctx.fillRect(x,y,w,1));
  }
  el('coins').textContent=state.mode==='creative'?'自由制作':state.coins+' 枚';
  el('stock').textContent='水草 '+Math.floor(100*tank.plants)+'%　餌 '+tank.bulbs+' / 8　'+tank.residents.length+' / 9 匹';
  el('traits').textContent=name(c.organ)+'の器官　'+(c.growth>=1?'成体':'成長 '+Math.floor(100*c.growth)+'%'+(c.meal>0?'・食事中':'・餌待ち'))+
    (c.parents.length?'　親 '+c.parents.map(id=>'No.'+id.slice(4)).join(' と '):'');
}
function refresh() {
  showEncounter();
  const c=activePc(state),tank=state.tanks[state.room],free=state.mode==='creative';
  view.sync(state);
  mode.value=state.mode;
  for(const [i,b] of Array.from(el('tabs').children).entries())b.setAttribute('aria-pressed',String(i===state.room));
  current.replaceChildren(...tank.residents.map(r=>new Option(description(r),r.id)));
  current.value=c.id;
  const before=partner.value;
  const mates=tank.residents.filter(r=>r.id!==c.id && r.growth>=1);
  partner.replaceChildren(...mates.map(r=>new Option(description(r),r.id)));
  if(mates.some(m=>m.id===before))partner.value=before;
  if(!mates.length)partner.add(new Option('相手がいません',''));
  el('species').textContent=name(c.kind)+(c.variant?' ★':'');
  el('choice').textContent=free?'甲の形と色':'新しい仲間';
  el('parts').hidden=!free;
  el('sell').hidden=free;
  el('buy').textContent=free?'組み合わせて作る':'迎える　12枚';
  el('lamp').setAttribute('aria-pressed',String(tank.light));
  gravity.value=String(tank.gravity);
  rocks.value=String(tank.rocks);
  describe();
  persist();
}
for(const kind of PC_CRABS){
  shell.add(new Option(name(kind),kind));
  organ.add(new Option(name(kind),kind));
}
organ.value='wing';
for(const [i,label] of ROOMS.entries()) {
  const btn=document.createElement('button');
  btn.textContent=label;
  btn.onclick=()=>{
    if(i===state.room)return;
    if(!movePc(state,i)){notice.textContent='移動先の水槽がいっぱいです。';return;}
    view.destination=undefined;
    view.lantern.restart(false);
    notice.textContent='操作中のカニと一緒に移動しました。';
    refresh();
  };
  el('tabs').append(btn);
}
mode.onchange=()=>{persist();restore(mode.value as Mode);notice.textContent=mode.value==='creative'?'甲と器官を自由に選んでみよう。':'水草を収穫すると子育てに使える餌が手に入ります。';};
current.onchange=()=>{state.selected=current.value;refresh();};
el('lamp').onclick=()=>{const tank=state.tanks[state.room];tank.light=!tank.light;refresh();};
gravity.oninput=()=>{state.tanks[state.room].gravity=Number(gravity.value);};
rocks.oninput=()=>{state.tanks[state.room].rocks=Number(rocks.value);view.sync(state);};
gravity.onchange=rocks.onchange=persist;
for(const action of ['harvest','breed','feed','buy','sell'] as Action[]) el(action).onclick=()=>{
  advancePc(state,Date.now());
  const c=activePc(state);
  if(action==='sell' && c.growth===1 && state.tanks[state.room].residents.length>1 &&
    !confirm(description(c)+' を譲りますか？　譲った個体は戻せません。'))return;
  notice.textContent=carePc(state,action,shell.value as Kind,organ.value as Kind,partner.value);
  refresh();
};
const keys=new Set<string>();
window.onkeydown=e=>{
  if(e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement)return;
  if(e.key.startsWith('Arrow'))e.preventDefault();
  keys.add(e.code);
};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>keys.clear();
canvas.onpointerdown=e=>{canvas.focus({preventScroll:true});view.aim(e.clientX,e.clientY);};
canvas.onpointermove=e=>{if(e.buttons)view.aim(e.clientX,e.clientY);};
el('exit').onclick=()=>{
  persist();
  if(parent!==window)parent.postMessage('ppp-pc-exit',location.origin);
  else location.assign('./atlas.html?id=pc:firefly');
};
window.addEventListener('pagehide',persist);
document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
restore('care');
if(parent!==window){
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.origin!==location.origin||e.data!=='ppp-pc-clockfish')return;
    view.welcomeClockfish();
    notice.textContent='本編で3か所を発見。光の泉に時刻魚がやって来ました。';
  });
  parent.postMessage('ppp-pc-ready',location.origin);
}
el<HTMLButtonElement>('exit').disabled=false;
let last=performance.now(),clock=last,saved=last;
function frame(now:number){
  requestAnimationFrame(frame);
  if(document.hidden || now-last<32)return;
  const dt=Math.min(.075,(now-last)/1000);
  last=now;
  if(now-clock>500) {
    const young=state.tanks[state.room].residents.filter(c=>c.growth<1);
    advancePc(state,Date.now());
    if(young.some(c=>c.growth===1))refresh();else describe();
    clock=now;
    if(now-saved>8000){persist();saved=now;}
  }
  const pad=navigator.getGamepads?.()[0];
  const axis=(i:number)=>Math.abs(pad?.axes[i]??0)>.19?pad!.axes[i]:0;
  const key=(k:string,a:string)=>Number(keys.has(k)||keys.has(a));
  view.draw(state,dt,key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')+axis(0),key('KeyS','ArrowDown')-key('KeyW','ArrowUp')+axis(1));
  if(view.lantern.active){
    if(view.lantern.step(dt,view.drift.x,view.drift.z)){
      if(view.lantern.active)notice.textContent=view.lantern.round+' / 3 の灯がともった！　次の金色の円へ。';
      else{
        state.harmony=true;
        persist();
        notice.textContent=state.mode==='care'&&!noSave&&!locked?'環灯の主と響き合った！　本編の写真枠「環灯」を獲得。':'環灯の主と響き合った！';
        showEncounter();
      }
    }
  } else if(discoverPc(state,view.drift.x,view.drift.z)){
    notice.textContent=state.found[state.room]===12?'この水槽の光がすべて集まりました！':'光を見つけた！'+(state.mode==='care'?'　＋2 枚':'');
    describe();persist();showEncounter();
    if(state.mode==='care'&&!noSave&&!locked&&state.found[state.room]===3)
      notice.textContent='光を3個発見！　本編で写真枠「泡」が使えます。';
  }
}
requestAnimationFrame(frame);
