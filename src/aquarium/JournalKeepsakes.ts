import type { Book, Page } from './JournalPages';

// 集まった手掛かりの組み合わせから、後で見返せる小さな組写真を作る。
// 不足分や未発見の題名は出さない。写真はアルバムの参照だけを使う。
export function keepsakes(b:Book,pages:Page[]){
  const albums:{title:string;caption:string;leaves:Page[]}[]=[];
  const add=(title:string,caption:string,...picks:(Page|undefined)[])=>{
    if(picks.some(x=>!x)||!picks.length)return;
    albums.push({title,caption,leaves:[...new Set(picks as Page[])]});
  };
  add('水底の小箱','水の中から拾い集めた形。',...pages.filter(p=>p.leaf.photo));
  const first=(...keys:string[])=>pages.find(p=>keys.includes(p.key));
  const held=pages.filter(p=>p.marks.has('held')&&p.group==='道具と物');
  const watched=pages.filter(p=>p.marks.has('watched')&&p.group==='生き物');
  const families=new Map([...b.lineage.recs,...b.lineage.dead].map(r=>[r.id,r.life.parentIds]));
  const parent=pages.filter(p=>p.leaf.notes.some(n=>{
    const ids=families.get(n.by);
    return ids?.some(id=>p.leaf.notes.some(x=>x.by===id));
  }));
  add('二代のまなざし','親も子も、ここで足を止めた。',...parent.filter(p=>p.group==='訪れた所'));
  add('静かな隣人','立ち止まって初めて見えた、小さなしぐさ。',watched[0],watched[1],...watched.slice(2));
  add('葉の陰の食堂','小さな命が集まる、水草の足もと。',first('life:shrimp'),pages.find(p=>p.group==='草木'),pages.find(p=>p.tag==='魚'));
  add('鋏の宝箱','ひとつひとつ、重さの違う手ざわり。',held[0],held[1],held[2],...held.slice(3));
  add('滝の両側','下から聞いた音を、上からもう一度。',first('spot:fall'),first('spot:overlook'));
  add('机から遠くへ','床から机へ、机から海へ。',pages.find(p=>p.key.startsWith('room:')),first('world:pocket','world:archive'));
  for(const p of pages.filter(p=>p.key.startsWith('tank:')&&p.marks.has('born'))){
    add(p.label+'の春','茂みのそばに新しい命。',p,first('life:shrimp'));
  }
  return albums;
}

// 訪れた場所だけを、実際の探索判定の中心から水槽の上面に投影する。
export function chart(host:HTMLElement,b:Book,current:Page,pages:Page[],go:(p:Page)=>void){
  const wrap=document.createElement('div');
  wrap.className='tide-chart';host.append(wrap);
  const {minX,maxX,minZ,maxZ}=b.world.bounds;
  for(const spot of b.spots){
    const p=pages.find(p=>p.key==='spot:'+spot.id);
    if(!p)continue;
    const dot=document.createElement('button');
    dot.title=dot.ariaLabel=p.label;
    dot.className=spot.kind==='hidden'?'pearl':'';
    dot.style.left=(6+88*(spot.c[0]-minX)/(maxX-minX))+'%';
    dot.style.top=(10+80*(spot.c[2]-minZ)/(maxZ-minZ))+'%';
    dot.setAttribute('aria-current',String(current===p));
    dot.onclick=()=>go(p);
    wrap.append(dot);
  }
}
