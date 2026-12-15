import { chart,keepsakes } from './JournalKeepsakes';
import { BRAND } from './AquaFront';
import { seals, ink, framePrize, type Seal } from './AquaJournal';
import { ideas,pagesOf,type Book,type Page } from './JournalPages';
import { JournalModels } from './JournalModels';
import type { SawaganiSkins } from './AquaSawagani';
import type { SaveStore } from './AquaSave';
import { isPhoto } from './AquaAlbum';
import './journal.css';

type Context=Book & {
  onBack?:()=>void;
  skins:SawaganiSkins; profile:(id:string)=>void; shelf:ReturnType<SaveStore['album']>;
};
const tabs=['生き物','草木','道具と物','訪れた所','実績','寄り道','思い出'];
const icons=['魚','葉','貝','旅','印','波'];
const when=(s:number)=>s<0?'以前の記録':Math.floor(s/3600)+'時間 '+Math.floor(s/60)%60+'分ごろ';
function el<T extends keyof HTMLElementTagNameMap>(host:HTMLElement,tag:T,content='',cls=''){
  const node=document.createElement(tag);
  if(content)node.textContent=content;
  if(cls)node.className=cls;
  host.append(node);return node;
}
function button(host:HTMLElement,title:string,fn:()=>void,cls=''){
  const b=el(host,'button',title,cls);
  b.type='button';b.onclick=fn;return b;
}
export function openJournal(b:Context){
  const j=b.journal,book=j.data,pages=pagesOf(b),walks=ideas(b,pages);
  const viewer=new JournalModels(b.world,b.skins),urls:string[]=[];
  const root=document.createElement('dialog');
  root.className='tide';root.setAttribute('aria-label','水辺の図鑑');
  document.body.append(root);
  const head=el(root,'header');
  el(head,'span').innerHTML=BRAND.mark;
  el(head,'h2','水辺の図鑑');
  const ribbon=el(head,'small','');
  if(!j.writable)el(head,'small','閲覧のみ');
  const close=button(head,'閉じる',()=>root.close());
  const bar=el(root,'nav');
  const main=el(root,'div','','tide-body'),list=el(main,'aside'),detail=el(main,'article');
  const foot=el(root,'footer');
  const favorite=pages.find(p=>p.key===book.favorite);
  let tab=favorite?tabs.indexOf(favorite.group):0,index=0,choice=0,epoch=0,album=false;
  const shelf=b.shelf;
  const author=(id:string)=>b.lineage.nameOf(id)??'以前の個体';
  function reset(){
    epoch++;viewer.clear();album=false;
    for(const url of urls)URL.revokeObjectURL(url);
    urls.length=0;
    detail.replaceChildren();detail.scrollTop=0;
  }
  function profile(id:string){
    button(detail,author(id)+' の個体記録　›',()=>{root.close('profile');b.profile(id);},'tide-link');
  }
  function stamp(host:HTMLElement,id:Seal){
    el(host,'span',seals[id][2],'tide-stamp');
  }
  function updateRibbon(){
    ribbon.textContent=book.ribbon?'✧ '+seals[book.ribbon as Seal][0]:'';
  }
  function picture(host:HTMLElement,p:Parameters<typeof shelf.add>[0]){
    const img=el(host,'img');
    img.alt=p.name+'　'+p.place;
    img.src=URL.createObjectURL(p.image);
    urls.push(img.src);
    el(host,'small',p.note||img.alt);
  }
  async function albumList(p:Page){
    reset();album=true;
    const version=epoch;
    button(detail,'‹ '+p.label+' に戻る',()=>entry(p));
    el(detail,'h3','このページに飾る写真');
    if(p.leaf.photo)button(detail,'写真を外す',()=>{j.edit(()=>delete p.leaf.photo);entry(p);});
    try{
      const keys=await shelf.keys();
      const photos=await Promise.all(keys.map(async key=>({key,img:await shelf.read(key)})));
      if(version!==epoch)return;
      const grid=el(detail,'div','','tide-gallery');
      for(const {key,img} of photos.reverse())if(isPhoto(img)){
        const tile=button(grid,'',()=>{
          j.edit(()=>p.leaf.photo=key);
          j.award('PORTRAIT');entry(p);
        });
        picture(tile,img);
      }
      if(!grid.childElementCount)el(detail,'p','「個体記録」のアルバムで撮ると、ここで選べます。');
    }catch{if(version===epoch)el(detail,'p','写真を開けませんでした。');}
  }
  function entry(p:Page){
    reset();
    const {leaf,marks}=p,version=epoch;
    const rail=el(detail,'div','','tide-rail');
    el(rail,'small',p.tag);
    if(j.writable&&leaf.at>=0){
      const saved=book.favorite===p.key;
      button(rail,saved?'★ しおりを外す':'☆ しおりを挟む',()=>{
        j.edit(x=>{x.favorite=saved?undefined:p.key;});render(p.key);
      });
    }
    el(detail,'h3',p.label);
    if(p.model||p.crab||p.fish){
      void viewer.show(p,el(detail,'div','','tide-model'));
      const controls=el(detail,'div','','tide-tools');
      const pause=button(controls,'一時停止',()=>{viewer.paused=!viewer.paused;pause.textContent=viewer.paused?'動かす':'一時停止';});
      button(controls,'↶',()=>viewer.turn(-.42,0)).ariaLabel='左へ回す';
      button(controls,'↷',()=>viewer.turn(.42,0)).ariaLabel='右へ回す';
      button(controls,'−',()=>viewer.zoom(-.2)).ariaLabel='縮小';
      button(controls,'＋',()=>viewer.zoom(.2)).ariaLabel='拡大';
    }else if(p.key.startsWith('spot:')||p.key==='tank:home'){
      chart(detail,b,p,pages,next=>render(next.key));
    }else if(!leaf.photo){
      const art=el(detail,'div','','tide-scene');
      el(art,'span',p.tag==='仮想世界'?'✧':icons[tab]);
    }
    if(p.measure)el(detail,'small',p.measure);
    if(p.real)el(detail,'p',p.real);
    if(p.play){
      const known=marks.size>1||!marks.has('seen')||p.group==='訪れた所';
      el(detail,'p',known?p.play:'足を止めて、画面の真ん中で少し眺めてみよう。','tide-note');
    }
    if(marks.has('young')||marks.has('tended')||marks.has('born')){
      const line=marks.has('young')?'小さなエビが茂みに隠れられると、魚の目を逃れやすい。':
        p.crab&&marks.has('born')?'生まれた子の特徴は、個体記録の家系図からたどれる。':
        p.key.startsWith('tank:')?'光や水の流れが変わると、草の育ち方も変わる。':'明かりを変えて、泳ぐ場所を見比べてみよう。';
      el(detail,'p',line,'tide-ink');
    }
    const photos=el(detail,'div','','tide-photo');
    if(leaf.photo)void shelf.read(leaf.photo).then(img=>{
      if(epoch!==version)return;
      if(isPhoto(img))picture(photos,img);
      else el(photos,'small','この端末に写真がありません。');
    }).catch(()=>{if(epoch===version)el(photos,'small','写真を開けませんでした。');});
    if(j.writable&&leaf.at>=0)button(detail,leaf.photo?'写真を選び直す':'＋ アルバムから飾る',()=>void albumList(p),'tide-link');
    el(detail,'h4',[leaf.place,when(leaf.at)].filter(Boolean).join('　·　'));
    for(const n of leaf.notes){
      el(detail,'p',n.marks.map(k=>ink[k]).join(' ・ '),'tide-ink');
      profile(n.by);
    }
  }
  function memory(i:number){
    reset();
    const album=keepsakes(b,pages)[i],version=epoch;
    el(detail,'small','思い出の一組');
    el(detail,'h3',album.title);
    el(detail,'p',album.caption,'tide-note');
    const grid=el(detail,'div','','tide-gallery');
    for(const p of album.leaves){
      const tile=button(grid,'',()=>{tab=tabs.indexOf(p.group);render(p.key);},'tide-card');
      const image=el(tile,'div');
      el(image,'span',p.tag);
      el(tile,'b',p.label);
      if(p.leaf.photo)void shelf.read(p.leaf.photo).then(img=>{
        if(epoch!==version||!isPhoto(img))return;
        image.replaceChildren();picture(image,img);
      }).catch(()=>{ /* 端末に写真がない場合もページは開ける */ });
    }
  }
  const awards=()=>[...book.stamps].reverse();
  function achievement(i:number){
    reset();
    const s=awards()[i],id=s.id as Seal,[title,desc,,hidden]=seals[id];
    el(detail,'small',hidden?'ひみつの実績':'暮らしの実績');
    const medallion=el(detail,'div','','tide-scene');
    stamp(medallion,id);
    el(detail,'h3',title);
    el(detail,'p',desc);
    el(detail,'p',[s.place,when(s.at)].join('　·　'),'tide-note');
    if(j.writable)button(detail,book.ribbon===id?'飾りを外す':'表紙に飾る',()=>{
      j.edit(x=>x.ribbon=x.ribbon===id?undefined:id);updateRibbon();achievement(i);
    });
    profile(s.by);
    if(framePrize(book))el(detail,'p','アルバムで写真枠「夕凪」を使えます。','tide-ink');
  }
  function suggestion(){
    reset();
    const hint=walks[choice];
    el(detail,'small','気が向いたら');
    if(!book.quiet){
      el(detail,'h3',hint.title);
      el(detail,'p',hint.line,'tide-note');
      if(hint.key){
        const target=pages.find(p=>p.key===hint.key)!;
        button(detail,target.label+' を見る',()=>{tab=tabs.indexOf(target.group);render(target.key);});
      }
      button(detail,'別の寄り道　↝',()=>{choice=(choice+1)%walks.length;suggestion();});
    }else el(detail,'p','今日は、好きなところへ。');
    if(j.writable)button(detail,book.quiet?'寄り道をまた見る':'提案を休む',()=>{
      j.edit(x=>x.quiet=!x.quiet);suggestion();
    },'tide-link');
  }
  function section(){return pages.filter(p=>p.group===tabs[tab]).sort((a,c)=>Number(c.key===book.favorite)-Number(a.key===book.favorite));}
  const buttons=tabs.map((name,i)=>button(bar,name,()=>{tab=i;render();}));
  function select(i:number,focus=true){
    const rows=[...list.querySelectorAll('button')];
    if(!rows.length)return;
    index=(i+rows.length)%rows.length;
    rows.forEach((btn,k)=>btn.setAttribute('aria-pressed',String(index===k)));
    if(focus)rows[index].focus({preventScroll:true});
    rows[index].scrollIntoView({block:'nearest',inline:'nearest'});
    if(tab===4)achievement(index);else if(tab===6)memory(index);else entry(section()[index]);
  }
  function render(key?:string){
    reset();list.replaceChildren();index=0;
    buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(tab===i)));
    buttons[tab].scrollIntoView({inline:'nearest',block:'nearest'});
    const group=section();
    if(tab===5){
      list.hidden=false;
      el(list,'h4','旅の記録');
      for(const [name,total] of [['出会った生き物',pages.filter(p=>p.group===tabs[0]).length],['訪れた所',pages.filter(p=>p.group===tabs[3]).length],['実績',book.stamps.length]]){
        const row=el(list,'p',String(name));el(row,'b',String(total));
      }
      suggestion();return;
    }
    if(tab===6){
      keepsakes(b,pages).forEach((a,i)=>button(list,a.title,()=>select(i)));
    }else if(tab===4){
      awards().forEach((s,i)=>{
        const row=button(list,'',()=>select(i));
        stamp(row,s.id as Seal);el(row,'span',seals[s.id as Seal][0]);
      });
    }else group.forEach((p,i)=>{
      const row=button(list,'',()=>select(i));
      el(row,'small',p.key===book.favorite?'★':p.tag);
      el(row,'span',p.label);
      if(p.key===key)index=i;
    });
    list.hidden=!list.childElementCount;
    if(list.hidden){
      const blank=el(detail,'div','','tide-blank');
      el(blank,'span').innerHTML=BRAND.mark;
      el(blank,'h3',tab===4?'最初のしるし':'まだ白いページ');
      el(blank,'p',!j.writable?'通常の水槽で暮らした記録がここに残ります。':[
        '水辺の小さな動きを探してみよう。','葉のそばまで歩いてみよう。','鋏には何が収まりそう？','次はどんな水辺に出会うだろう。','生き物のそばで、少し足を止めてみよう。','','写真を一枚飾ると、ここに自分だけの小箱ができます。'
      ][tab]);
    }else select(index,false);
  }
  function changeTab(n:number){
    tab=(tab+n+tabs.length)%tabs.length;render();buttons[tab].focus();
  }
  function back(){if(album)select(index);else root.close();}
  root.oncancel=e=>{e.preventDefault();back();};
  root.onkeydown=e=>{
    e.stopPropagation();
    if(e.code==='Digit0'&&!e.repeat){e.preventDefault();root.close();}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();changeTab(e.key==='ArrowLeft'?-1:1);}
    if((e.key==='ArrowUp'||e.key==='ArrowDown')&&!album&&tab!==5&&!list.hidden){
      e.preventDefault();select(index+(e.key==='ArrowUp'?-1:1));
    }
  };
  for(const type of ['keyup','pointerdown','pointerup','wheel','touchstart'])root.addEventListener(type,e=>e.stopPropagation());
  root.onclose=()=>{reset();viewer.dispose();root.remove();if(!root.returnValue)b.onBack?.();};
  let old:boolean[]|undefined;
  function pad(dt:number,padIndex:number){
    const pads=navigator.getGamepads?.()??[],p=pads[padIndex]??[...pads].find(a=>a?.connected);
    if(!p){old=undefined;return;}
    if(!foot.textContent)foot.textContent='LB RB 見出し　十字 選択　A 決定　B 戻る　右 回転　左 スクロール';
    const held=p.buttons.map(b=>b.pressed),prev=old;
    old=held;if(!prev)return;
    const edge=(i:number)=>held[i]&&!prev[i];
    if(edge(1)){back();return;}
    if(edge(4)||edge(5)){changeTab(edge(4)?-1:1);return;}
    if(edge(0)&&document.activeElement instanceof HTMLButtonElement&&root.contains(document.activeElement))document.activeElement.click();
    if(edge(12)||edge(13)||edge(14)||edge(15)){
      const inList=list.contains(document.activeElement);
      if(!album&&tab!==5&&!list.hidden&&(edge(14)||(inList||bar.contains(document.activeElement))&&!edge(15))){
        select(index+(inList&&!edge(14)?edge(12)?-1:1:0));
      }else{
        const opts=[...detail.querySelectorAll('button'),close];
        const i=opts.findIndex(x=>x===document.activeElement);
        opts[(i<0?0:i+(edge(12)||edge(14)?-1:1)+opts.length)%opts.length].focus();
      }
    }
    const axis=(i:number)=>Math.abs(p.axes[i]??0)>.2?p.axes[i]:0;
    detail.scrollTop+=axis(1)*dt*420;
    if(axis(2)||axis(3))viewer.turn(axis(2)*dt*3,axis(3)*dt*3);
    if(held[6]||held[7])viewer.zoom((held[7]?1:-1)*dt);
  }
  choice=Math.floor(b.lineage.active.life.lifetime.seconds/90)%walks.length;
  root.showModal();updateRibbon();render(favorite?.key);buttons[tab].focus();
  return {get open(){return root.open;},pad};
}
