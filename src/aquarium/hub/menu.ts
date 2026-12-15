import { hub } from './access';
import { destination, registry, type Entry } from './registry';
import './menu.css';

const groups = [...new Set(registry.map(r=>r.group))];
const all = 'すべて', stars = '★ お気に入り', recent = '最近';
function ids(key:string):string[] {
  try {
    const value:unknown = JSON.parse(localStorage.getItem('aqua.hub.'+key) ?? '[]');
    return Array.isArray(value) ? value.filter(id=>registry.some(r=>r.id===id)) : [];
  } catch { return []; }
}
function save(key:string,list:string[]) {
  try { localStorage.setItem('aqua.hub.'+key,JSON.stringify(list)); } catch { /* 保存できない端末でも起動可能 */ }
}
const normalize = (s:string) => s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
function node<K extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:K,cls='',text='') {
  const el = document.createElement(tag);
  el.className=cls;
  el.textContent=text;
  parent.append(el);
  return el;
}
function button(parent:HTMLElement,label:string,action:()=>void,cls='') {
  const b=node(parent,'button',cls,label);
  b.type='button';
  b.onclick=action;
  return b;
}

// 小さな標本札。ページの画像・3Dモデルは先読みしない。
const motifs:Record<string,string[]> = {
  '制作':['   aaa  ','  aaba  ',' aabb  a','aaaa  aa','  a   aa','  b  aaa','cccccccc'],
  '生き物':[' a    a ','aaa  aaa',' a aa a ',' aaaaaa ','aabaabaa',' aaaaaa ','a a  a a'],
  '標本・比較':['   c    ','  ccc  c',' aaaaac ','abaaaacc',' aaaaac ','  ccc  c','   c    '],
  '工作・生活':['    cc  ','  cccc  ','    cc  ','aaaaaaaa','abbabbba',' aa  aa ',' bb  bb '],
  '戦闘・仲間':[' aa  aa ','aaaaaaaa','aaaaaaaa',' caaaac ','  caac  ','   cc   ','   cc   '],
  'マルチ':['  aaaa  ',' aaaaaa ',' aa  aa ','        ','cc    cc','cccccccc','cc cc cc'],
  '調整・計測':['     aa ','     aa ','  cc aa ','  cc aa ','a cc aa ','a cc aa ','cccccccc'],
  '本編':['   aa   ','  aaaa  ',' aaaaaa ','aaaaaaaa',' cc  cc ',' cc  cc ','cccccccc']
};
function thumb(parent:HTMLElement,group:string) {
  const canvas=node(parent,'canvas');
  canvas.width=8; canvas.height=7;
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  motifs[group]?.forEach((row,y)=>[...row].forEach((c,x)=>{
    if (c===' ') return;
    ctx.fillStyle=c==='a'?'#ff9979':c==='b'?'#12343d':'#93e6ce';
    ctx.fillRect(x,y,1,1);
  }));
}

let selected=all, term='', scroll=0;
const choices=new Map<string,Record<string,string>>();
try {
  for (const [id,values] of JSON.parse(sessionStorage.getItem('aqua.hub.choices') ?? '[]')) {
    if (values && typeof values==='object') choices.set(id,{...values});
  }
} catch { /* 破損時は既定の条件 */ }
export function showHub(disable:()=>void) {
  let favorites=ids('stars');
  const history=ids('recent');
  const root=node(document.body,'dialog');
  root.id='aqua-hub';
  root.setAttribute('aria-label','開発メニュー');
  const head=node(root,'div','hub-head');
  const title=node(head,'div');
  node(title,'small','','カニ日和　/　このタブ');
  node(title,'h2','','開発メニュー');
  button(head,'開発終了',()=>{ disable(); root.close(); },'hub-off').title='このタブの開発ボタンを消す';
  button(head,'閉じる',()=>root.close(),'hub-close').autofocus=true;
  const bar=node(root,'div','hub-search');
  const input=node(bar,'input');
  input.type='search';
  input.placeholder='機能・生き物・URL で検索';
  input.setAttribute('aria-label','入口を検索');
  input.value=term;
  const count=node(bar,'span');
  const nav=node(root,'div','hub-nav');
  const list=node(root,'div','hub-list');
  const message=node(root,'div','hub-message');
  message.setAttribute('role','status');
  let timer=0, leaving=false;
  function tell(text:string) {
    clearTimeout(timer);
    message.textContent=text;
    timer=window.setTimeout(()=>message.textContent='',3800);
  }
  async function share(entry:Entry,url:string,native:boolean) {
    try {
      if (native && navigator.share) await navigator.share({title:entry.name,url});
      else { await navigator.clipboard.writeText(url); tell('直接リンクをコピーしました'); }
    } catch (e) {
      if ((e as Error).name!=='AbortError') prompt('このリンクをコピーしてください',url);
    }
  }
  async function launch(entry:Entry,url:string) {
    if (leaving) return;
    if (['legacy','restore'].includes(entry.id) && !confirm(entry.hint+'。端末の設定を変更しますか？')) return;
    leaving=true;
    try {
      if (!await hub.beforeLeave() || !root.open) return;
      save('recent',[entry.id,...history.filter(id=>id!==entry.id)].slice(0,12));
      try { sessionStorage.setItem('aqua.hub.choices',JSON.stringify([...choices])); } catch { /* 条件のみ次回リセット */ }
      location.assign(url);
    } finally { leaving=false; }
  }
  function card(entry:Entry) {
    const row=node(list,'div','hub-card');
    row.dataset.entry=entry.id;
    const top=node(row,'div','hub-top');
    const values=choices.get(entry.id) ?? {};
    choices.set(entry.id,values);
    const url=()=>destination(entry,values);
    const open=button(top,'',()=>void launch(entry,url()),'hub-go');
    const badge=node(open,'span','hub-thumb');
    thumb(badge,entry.group);
    const text=node(open,'span','hub-text');
    node(text,'strong','',entry.name);
    node(text,'span','hub-hint',entry.hint);
    const fav=button(top,'',()=>{
      favorites=favorites.includes(entry.id)?favorites.filter(id=>id!==entry.id):[entry.id,...favorites];
      save('stars',favorites);
      if (selected===stars) render(); else mark();
    },'hub-star');
    function mark() {
      const on=favorites.includes(entry.id);
      fav.textContent=on?'★':'☆';
      fav.title=entry.name+'をお気に入り'+(on?'から外す':'に追加');
      fav.setAttribute('aria-label',fav.title);
      fav.setAttribute('aria-pressed',String(on));
    }
    mark();
    const actions=node(row,'div','hub-actions');
    node(actions,'span','hub-save',entry.save).dataset.save=entry.save;
    const panel=node(row,'div','hub-panel');
    panel.hidden=true;
    const toggle=button(actions,entry.controls.length?'条件・共有 ⌄':'リンク・共有 ⌄',()=>{
      panel.hidden=!panel.hidden;
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
      if (!panel.hidden) row.scrollIntoView({block:'nearest'});
    });
    toggle.setAttribute('aria-expanded','false');
    const form=node(panel,'div','hub-form');
    const summary=node(actions,'span','hub-summary');
    function setup() {
      form.replaceChildren();
      const labels:string[]=[];
      const active=new Set<string>();
      for (const {key,label,options,when,unless} of entry.controls) {
        if (when && !when[1].includes(values[when[0]])) continue;
        if (unless && values[unless]) continue;
        active.add(key);
        const select=node(node(form,'label','',label),'select');
        select.name=key;
        for (const [value,text] of Object.entries(options)) select.add(new Option(text,value));
        const preferred=values[key] ?? (Object.hasOwn(options,'') && key!=='again' ? '' : select.value);
        if (Object.hasOwn(options,preferred)) select.value=preferred;
        values[key]=select.value;
        labels.push(options[select.value]);
        select.onchange=()=>{
          values[key]=select.value;
          setup();
          form.querySelector<HTMLSelectElement>('select[name="'+key+'"]')?.focus({preventScroll:true});
        };
      }
      for (const k of Object.keys(values)) if (!active.has(k)) delete values[k];
      summary.textContent=labels.slice(0,2).join('・');
      open.title='開く　'+url().split('/').at(-1);
    }
    setup();
    const links=node(panel,'div','hub-links');
    button(links,'コピー',()=>void share(entry,url(),false)).title='条件付きの直接リンクをコピー';
    if (typeof navigator.share==='function') button(links,'共有',()=>void share(entry,url(),true));
    button(links,'開く →',()=>void launch(entry,url()),'hub-launch');
  }
  function render() {
    const query=normalize(term).trim().split(/\s+/);
    const order=selected===stars?favorites:selected===recent?history:null;
    const rows=registry.filter(r=>(selected===all || (order?order.includes(r.id):r.group===selected)) &&
      query.every(q=>normalize([r.group,r.name,r.hint,r.route,r.save,...r.controls.flatMap(c=>[c.label,c.key,...Object.keys(c.options),...Object.values(c.options)])].join(' ')).includes(q)));
    if (order) rows.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
    count.textContent=rows.length+' / '+registry.length+' 件';
    list.replaceChildren();
    for (const r of rows) card(r);
    if (!rows.length) {
      node(list,'p','',term?'一致する入口はありません':selected===stars?'☆ を押すとここに残ります':'開いた入口を新しい順に表示します');
      button(list,'すべて表示',()=>{input.value=term='';pick(all);});
    }
    for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.textContent===selected));
  }
  function pick(key:string) { selected=key; render(); list.scrollTop=0; }
  for (const key of [all,stars,recent,...groups]) button(nav,key,()=>pick(key));
  input.oninput=()=>{term=input.value;pick(term?all:selected);nav.scrollLeft=0;};
  root.onclose=()=>{
    hub.open=false;
    root.remove();
    clearTimeout(timer);
  };
  list.onscroll=()=>scroll=list.scrollTop;
  for (const type of ['pointerdown','touchstart','wheel','click']) root.addEventListener(type,e=>e.stopPropagation());
  render();
  root.showModal();
  list.scrollTop=scroll;
  nav.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
