import './FieldStudio.css';
import { MEDIA_LAB } from './AquaField';
import {hash,references,check} from '../media/format';
import {download,bytesLabel} from '../media/library';
import {library} from './media/catalog';
import { draftChangedElsewhere, draftOrigin, FIELD_STANDARD, FIELD_STUDIO, historyWarning, parseLayout, type FieldLayout } from './AquaField';
import { archive, canonical, differences, versions, type Revision } from './FieldHistory';
import * as remote from './FieldRemote';
import { readLandscape } from './LandscapeData';

const ticketKey = 'aqua.fieldStudio.request';
const tokenPage = 'https://github.com/settings/personal-access-tokens/new?expires_in=30&name=CrabField';
let drafts = '', publisher = '';
const date = (t:number|string) => new Date(t).toLocaleString('ja-JP');
const errorText = (e:unknown) => e instanceof Error ? e.message : '通信・保存状態を確認してください';

export function openStudio(current:()=>FieldLayout,restore:(data:string,base:string)=>void,play:()=>void,landscape:()=>void) {
  if (!FIELD_STUDIO || document.querySelector('.field-studio')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'field-studio';
  dialog.setAttribute('aria-label','フィールド制作');
  const header = document.createElement('header'), content = document.createElement('section'), status = document.createElement('footer');
  status.setAttribute('role','status');
  dialog.append(header,content,status);
  document.body.append(dialog);
  let name = '', timer = 0, page = 0;
  const snapshot = () => JSON.stringify(current());
  const message = (s:string) => { status.textContent=s; };
  function node<K extends keyof HTMLElementTagNameMap>(tag:K,text='',parent:HTMLElement=content) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function action(label:string,fn:()=>unknown,primary=false,parent:HTMLElement=content) {
    const button = node('button',label,parent);
    if (primary) button.className='primary';
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try { await fn(); }
      catch (e) { message(errorText(e)); }
      finally { button.disabled=false; }
    };
    return button;
  }
  function link(label:string,url:string) {
    const a = node('a',label);
    a.href=url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    return a;
  }
  function screen(title:string,hint='') {
    ++page;
    clearTimeout(timer);
    header.replaceChildren();
    if (title!=='フィールド制作') action('戻る',home,false,header);
    node('h2',title,header);
    action('閉じる',()=>dialog.close(),false,header);
    content.replaceChildren();
    dialog.scrollTop=0;
    message(hint);
    return page;
  }
  function details(label:string) {
    const el = node('details');
    node('summary',label,el);
    return el;
  }
  function unchanged(data:string) {
    if (draftChangedElsewhere() || snapshot()!==data) throw Error('別タブまたは編集中の変更があります。別名で保存し、開き直してください。');
  }
  async function load(data:string,base:string,label:string) {
    const before = snapshot();
    parseLayout(data);
    if (!confirm(label+' を下書きに戻しますか？ 現在の下書きは履歴に残ります。')) return;
    await archive('復元前',before,draftOrigin());
    unchanged(before);
    restore(data,base);
    dialog.close();
  }
  function restoreBundle(file:Blob,shared=false):Promise<Revision>{
    return library.restore(file,raw=>{
      const item=raw as Revision;
      check(typeof item?.name==='string'&&typeof item.data==='string'&&typeof item.base==='string','制作ファイルを選んでください');
      return references(parseLayout(item.data));
    },shared);
  }
  function proposalName() {
    const text = name.trim();
    if (!text) throw Error('案の名前を入力してください');
    return text;
  }
  async function localHistory() {
    const id = screen('制作履歴','この端末 · 自動保存は最新24件');
    const entries = await versions();
    if (id!==page) return;
    if (!entries.length) node('p','まだ履歴はありません。編集すると自動保存されます。');
    for (const item of entries) {
      const row = node('article');
      node('b',item.name,row);
      node('small',date(item.time),row);
      action('復元',()=>load(item.data,item.base,item.name),false,row);
      action('複製',async()=>{
        const next = prompt('複製する案の名前',item.name+' のコピー')?.trim();
        if (next) { await archive(next.slice(0,60),item.data,item.base); await localHistory(); }
      },false,row);
    }
  }
  async function history(cloud:boolean,n=1) {
    const id = screen(cloud?'共有した案':'正式配置の履歴','取得中…');
    const entries = await remote.listHistory(cloud ? drafts : '',n);
    if (id!==page) return;
    message('復元先は下書きです。正式配置は変わりません。');
    for (const entry of entries) {
      const title = entry.commit.message.split('\n')[0];
      if (cloud && !title.startsWith('フィールド案 ')) continue;
      const row = node('article');
      node('b',title,row);
      node('small',date(entry.commit.author.date)+' · '+entry.sha.slice(0,7),row);
      action('下書きに復元',async()=>{
        if (cloud) {
          const version = await remote.cloudVersion(entry.sha,drafts);
          const item=version instanceof Blob?await restoreBundle(version,true):version;
          if (id===page) await load(item.data,item.base,item.name);
        } else {
          const data = await remote.standard(entry.sha);
          if (id===page) await load(data,canonical(FIELD_STANDARD),title);
        }
      },false,row);
    }
    if (n>1) action('新しい履歴',()=>history(cloud,n-1));
    if (entries.length===15) action('以前の履歴',()=>history(cloud,n+1));
  }
  function connect(cloud:boolean) {
    const id = screen(cloud?'共有の接続':'公開の接続','認証情報はこのページのメモリのみ。再読み込みで解除されます。');
    node('p',cloud?'非公開の CrabFieldDrafts だけを指定し、Contents の Read and write を選びます。':
      'ParticlePixelPlayground だけを指定し、Issues の Read and write を選びます。公開依頼を直接作成できます。');
    node('p','Only select repositories で1つだけ選択してください。ほかの権限は付けません。').className='warning';
    link('GitHub で発行 ↗',tokenPage+(cloud?'Drafts&contents=write':'Publish&issues=write'));
    const input = node('input');
    input.type='password'; input.autocomplete='off'; input.placeholder='Fine-grained token';
    input.setAttribute('aria-label',input.placeholder);
    action('本人確認して接続',async()=>{
      const token = input.value.trim();
      input.value='';
      if (cloud) await remote.verifyVault(token);
      else await remote.authenticate(token);
      if (id!==page) return;
      if (cloud) drafts=token; else publisher=token;
      home();
    },true);
  }
  async function share() {
    const item = await archive(proposalName(),snapshot(),draftOrigin());
    message('端末に保存済み · 非公開で共有中…');
    const ids=[...references(parseLayout(item.data)).keys()].filter(id=>!library.published[id]);
    if(ids.length&&!confirm('個人用素材 '+ids.length+' 点の軽量版・名前・分類・利用条件を非公開の共有先へ保存しますか？'))return;
    const file=ids.length?await library.bundle(ids,item):undefined;
    await remote.upload(item,drafts,file);
    for(const id of ids)await library.edit(id,{shared:true});
    message('共有しました · 別の端末で「共有した案」を開けます');
  }
  function access() {
    screen('接続と初期設定','ファイルでの受け渡しには設定不要です');
    node('h3','端末間の共有');
    node('p','非公開の CrabFieldDrafts に接続すると、別端末で「共有した案」から復元できます。');
    action(drafts?'共有を解除':'共有に接続',()=>{ if (drafts) { drafts=''; home(); } else connect(true); });
    node('h3','正式公開');
    node('p','通常は「正式公開」の後、本人の GitHub で確認番号を照合して Create を押します。直接公開に接続した場合は、この画面の確認で送信します。');
    link('接続・復旧の手順 ↗',remote.github+'/blob/main/docs/aquarium/field-editor/studio.md');
    action(publisher?'直接公開を解除':'直接公開に接続',()=>{ if (publisher) { publisher=''; home(); } else connect(false); });
  }
  function track(ticket:remote.Ticket,manual?:{title:string;body:string},zip?:Blob) {
    const id = screen('公開状況','受付を確認中…');
    node('small',date(ticket.time)+' · 確認番号 '+ticket.id);
    if (manual) {
      if(zip){
        node('p','① 公開用 ZIP をファイルに保存　② GitHub の本文末尾で改行を入れ、クリップからその ZIP だけを添付　③ 確認番号を照合して Create。添付時点で公開されます。').className='warning';
        action('公開用 ZIP を保存（'+bytesLabel(zip.size)+'）',()=>download(zip,'media-'+ticket.id+'.zip'),true);
      }
      node('p','GitHub で本人としてログインし、確認番号が同じことを確認して「Create」を押してください。作成後にここへ戻ります。');
      const url = remote.github+'/issues/new?title='+encodeURIComponent(manual.title)+'&body='+encodeURIComponent(manual.body);
      if (url.length<7000) link('GitHub で確定する ↗',url);
      else {
        node('p','大きな配置です。依頼文をコピーして GitHub の本文に貼り付けてください。');
        action('依頼文をコピー',async()=>{await navigator.clipboard.writeText(manual.body); message('コピーしました');});
        link('GitHub を開く ↗',remote.github+'/issues/new?title='+encodeURIComponent(manual.title));
      }
    }
    const state = node('p');
    let remaining = 18;
    const check = async()=>{
      clearTimeout(timer);
      const result = await remote.progress(ticket);
      if (id!==page) return;
      state.textContent=result.message;
      message(result.done?'確認終了':'下書きは端末に残っています');
      if (result.url && !content.querySelector('.run')) link('検査・配信の詳細 ↗',result.url).className='run';
      if (!result.done && --remaining>0) timer=window.setTimeout(()=>check().catch(e=>message(errorText(e))),15000);
    };
    action('状況を更新',check);
    link('正式版を確認 ↗',remote.site+'aquarium.html?field=standard&nosave&check='+Date.now());
    link('公開履歴 ↗',remote.github+'/actions/workflows/pages.yml');
    if (!manual) node('small','未受付・失敗時は下書きから再確認してください。main 反映後の配信失敗は GitHub の公開履歴から再実行できます。');
    void check().catch(e=>message(errorText(e)));
  }
  async function review() {
    const data = snapshot();
    const id = screen('公開前の確認','最新の正式配置を確認中…');
    const head = await remote.mainHead();
    const raw = await remote.standard(head);
    const before = canonical(parseLayout(raw));
    if (id!==page) return;
    if (before!==canonical(FIELD_STANDARD)) throw Error('正式配置が更新されました。下書きを保存し、Pages の反映後に開き直してください。');
    unchanged(data);
    const changes = differences(before,data);
    node('small','main '+head.slice(0,8)+' · 正式配置 → 現在の下書き');
    if (!changes.length) return message('同じ配置です。公開する変更はありません。');
    const stale = before!==draftOrigin();
    if (stale) node('p','作業開始後に正式配置が変わったか、旧下書きです。最新の変更が消えないか確認してください。').className='warning';
    const ids=references(parseLayout(data));
    const added=[...ids.keys()].filter(k=>!library.published[k]);
    let zip:Blob|undefined;
    if(ids.size){
      node('h3','公開対象の素材　'+ids.size+' 点');
      for(const [key,count] of ids){
        const item=library.published[key]??await library.card(key);
        if(page!==id)return;
        if(!item)throw Error('欠損素材 '+key.slice(0,8)+' を復元してください');
        const name='name' in item?item.name:'公開済み';
        node('p',name+'　'+key.slice(0,8)+' ・ '+item.type+' ・ '+bytesLabel(item.bytes)+' ・ '+count+'面\n'+(item.terms||'利用条件が未入力です'));
      }
      if(added.length){
        node('p','新規分は本人の GitHub で ZIP 添付が必要です。添付すると検査前から誰でも取得できます。原本・ファイル名・分類は入りません。映像・音声・作者表示を含め公開と再配布の許可を確認してください。削除後も公開履歴に残ります。').className='warning';
        zip=await library.bundle(added);
        if(page!==id)return;
        node('b','新しく公開する軽量版　'+added.length+' 点 ・ '+bytesLabel(zip.size));
      }
    }
    node('h3',changes.length+' 項目の差分');
    for (const change of changes) {
      const kind = !change.before?'追加':!change.after?'解除':'変更';
      const row = details(kind+' · '+change.key);
      const terrain = (s?:string)=>s && JSON.parse(s)?.a?.landscape;
      const oldBed=terrain(change.before), newBed=terrain(change.after);
      let target=row;
      if (oldBed!==newBed) {
        const a=readLandscape(oldBed), b=readLandscape(newBed);
        const keys = new Set([...a.cells.keys(),...b.cells.keys()]);
        const count = [...keys].filter(k=>a.cells.get(k)!==b.cells.get(k)).length;
        row.open=true;
        node('p','高さ・底質の変更 '+count+' マス ／ 穴の区間 '+a.cuts.length+' → '+b.cuts.length+
          ' ／ 小石・落ち葉など '+a.details.length+' → '+b.details.length,row);
        target=node('details','',row);
        node('summary','配置データの詳細',target);
      }
      node('code','前　'+(change.before??'指定なし')+'\n後　'+(change.after??'指定なし'),target);
    }
    node('p','開始地点・水槽の削除・既存の生き物と物の重なりを試遊で確認してください。配置とメモは公開 Issue と正式ファイルに残ります。個人用の保存配置は変わりません。');
    message('下書きを試遊してから確定してください');
    action('試遊する',()=>{ dialog.close(); play(); });
    action('正式公開',async()=>{
      remote.production();
      unchanged(data);
      const receipt = await fetch(remote.site+'field-release.json',{cache:'no-store'});
      if (!receipt.ok || !(await receipt.json()).enabled) return message('本人による初期設定が必要です。「接続と初期設定」をご覧ください。');
      if (head!==await remote.mainHead()) throw Error('main が変わりました。差分を確認し直してください');
      if (page!==id) return;
      unchanged(data);
      if (stale && !confirm('この下書きの基準が最新と異なります。最新の配置との差分をすべて確認しましたか？')) return;
      if (!confirm((zip?'新規素材の公開・再配布権限と内容をすべて確認しました。添付は公開されます。\n':'')+'全員の正式配置を置き換えます。公開依頼を作成しますか？')) return;
      const ticket = {head,data,id:crypto.randomUUID().replaceAll('-','').slice(0,16),time:Date.now(),media:zip?await hash(zip):undefined};
      const body = await remote.packet(ticket);
      await archive('公開依頼 '+ticket.id,data,draftOrigin());
      unchanged(data);
      if (page!==id) return;
      localStorage.setItem(ticketKey,JSON.stringify(ticket));
      if (publisher&&!zip) {
        message('本人確認・公開依頼中…');
        try { await remote.submit(ticket,publisher); }
        catch(e) {
          if (page===id) {
            track(ticket);
            node('p','送信を確認できません。重複を避けるため状況を確認し、未受付なら再試行してください。'+errorText(e)).className='warning';
          }
          return;
        }
        if (page===id) track(ticket);
      } else track(ticket,body,zip);
    },true);
  }
  function home() {
    screen('フィールド制作','下書きはこの端末に自動保存 · 公開は別操作です');
    if (historyWarning) node('p',historyWarning).className='warning';
    if (draftChangedElsewhere()) node('p','別タブで変更されています。今の案を別名で保存して開き直してください。').className='warning';
    const input = node('input');
    input.placeholder='案の名前'; input.maxLength=60; input.value=name;
    input.setAttribute('aria-label',input.placeholder);
    input.oninput=()=>{ name=input.value; };
    action('名前を付けて保存',async()=>{
      const item = await archive(proposalName(),snapshot(),draftOrigin());
      message('「'+item.name+'」を保存しました。履歴から復元できます。');
    },true);
    action('履歴・複製',localHistory);
    action('地形・自然を編集',()=>{dialog.close();landscape();});
    action('試遊する',()=>{dialog.close();play();});
    if(MEDIA_LAB){node('p','素材の試し場は本制作と別の保存先です。共有・正式公開は本制作で行ってください。');return;}
    node('h3','ほかの端末で続ける');
    if (drafts) { action('共有して保存',share); action('共有した案',()=>history(true)); }
    action('接続と初期設定',access);
    action('ファイルに保存',async()=>{
      const item = {name:name.trim()||'下書き',data:snapshot(),base:draftOrigin()};
      const ids=references(parseLayout(item.data));
      const file=ids.size?await library.bundle(ids.keys(),item):new Blob([JSON.stringify(item)],{type:'application/octet-stream'});
      download(file,item.name+'.aqua');
    });
    action('ファイルから復元',()=>{
      const pick = document.createElement('input');
      pick.type='file';
      pick.onchange=async()=>{
        try {
          const file = pick.files?.[0];
          if (!file || file.size>64000000) throw Error('ファイルが未選択か容量が大きすぎます');
          const json=file.size<=4000000&&(await file.slice(0,20).text()).trimStart().startsWith('{"');
          const item = json?JSON.parse(await file.text()) as Revision:await restoreBundle(file);
          if (typeof item.data!=='string' || typeof item.base!=='string') throw Error('制作ファイルを選んでください');
          await load(item.data,item.base,item.name);
        } catch(e) { message(errorText(e)); }
      };
      pick.click();
    });
    node('small','iCloud Drive などに .aqua を保存し、別端末で復元できます。使用中の未公開素材の軽量版・名前・分類・条件を含みます。原本は別に保管してください。');
    node('h3','正式フィールド');
    action('変更を確認して公開',review,true);
    action('正式配置の履歴',()=>history(false));
    const last = localStorage.getItem(ticketKey);
    if (last) action('前回の公開状況',()=>track(JSON.parse(last)));
  }
  dialog.onclose=()=>{ ++page; clearTimeout(timer); dialog.remove(); };
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.showModal();
  try { home(); } catch(e) { message(errorText(e)); }
}
