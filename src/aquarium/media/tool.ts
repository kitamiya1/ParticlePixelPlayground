import type {Extension} from '../FieldWorkspace';
import {ownEdit,MEDIA_LAB} from '../AquaField';
import {WORLD_PER_MM} from '../AquaCreatureSize';
import {library} from './catalog';
import {mediaProp,physical} from './props';
import {check,layer,readLayer,references,surfaces,types,type Layer} from '../../media/format';
import {bytesLabel,download,type Card} from '../../media/library';
import {convert,preview,release,video} from '../../media/convert';
import {paint,surfaceCanvas} from '../../media/paint';
import './tool.css';

const faces=['正面 +Z','背面 −Z','上面 +Y','底面 −Y','左面 −X','右面 +X'];
const styles=['ポスター・透過パネル','写真立て・額縁','剥がせる紙・シール','アクリルスタンド','曲がる紙・手紙'];
const kind=(row:Card)=>row.type===types[4]?'立体':row.type.startsWith('video/')?'動画':'画像';
export const mediaTool:Extension={
  panel:'media',source:mediaProp,label:'素材ライブラリ',
  open(parent,api){
    const controller=new AbortController(),clean:(()=>void)[]=[];
    let page=0,rows:Card[]=[],query='',filter='',face=0;
    const target=api.selected(),host=target?.id,standalone=host?.startsWith(mediaProp+'~');
    const refs=references(api.draft());
    const sheet=host&&/^flex:(paper|cloth|film|towel|curtain|pouch)~/.test(host);
    const current=()=>host?ownEdit(host,api.draft())?.a:undefined;
    if(host){
      const used=surfaces(api.draft()).find(item=>item.id===host);
      face=used?.face??(sheet&&current()?.shape!==2||/^prop:trial-(book|notebook|smartphone)/.test(host)?2:0);
    }
    const mounted=()=>{const raw=current()?.['picture'+face];return raw?readLayer(raw):undefined;};
    const clear=()=>{page++;for(const f of clean.splice(0))f();parent.replaceChildren();parent.scrollTop=0;};
    parent.classList.add('media-library');
    function node<K extends keyof HTMLElementTagNameMap>(tag:K,text='',into:HTMLElement=parent){
      const el=document.createElement(tag);el.textContent=text;into.append(el);return el;
    }
    const status=document.createElement('p');status.role='status';
    function message(s:string){status.textContent=s;parent.prepend(status);parent.scrollTop=0;}
    const error=(e:unknown)=>message(e instanceof Error?e.message:'素材を処理できません');
    function action(name:string,fn:()=>unknown,into:HTMLElement=parent,active=false){
      const b=node('button',name,into);
      b.classList.toggle('active',active);
      b.onclick=async()=>{
        b.disabled=true;
        try{await fn();}catch(e){error(e);}finally{b.disabled=false;}
      };
      return b;
    }
    function options(names:string[],selected:number,title:string,fn:(v:number)=>void,into:HTMLElement=parent){
      const el=node('select','',into);el.setAttribute('aria-label',title);
      for(const name of names)node('option',name,el);
      el.selectedIndex=selected;el.onchange=()=>fn(el.selectedIndex);
      return el;
    }
    function input(title:string,value:string,max:number,into:HTMLElement){
      const field=node('input','',into);field.type='text';field.placeholder=title;
      field.value=value;field.setAttribute('aria-label',title);field.maxLength=max;return field;
    }
    function scope(row:Card){return library.published[row.id]?'正式公開':row.shared?'非公開共有':'個人用';}
    const nameOf=(id:string)=>rows.find(r=>r.id===id)?.name??'欠損 '+id.slice(0,8);
    async function home(){
      clear();const here=page;
      message('端末の素材を確認中…');
      rows=await library.list();if(page!==here)return;
      status.remove();
      const pick=node('input');pick.type='file';pick.multiple=true;pick.hidden=true;
      pick.onchange=async()=>{
        const files=[...pick.files??[]];pick.value='';
        let count=0;
        try{
          for(const file of files){
            message('取り込み中 '+(count+1)+' / '+files.length);
            await library.import(file,f=>convert(f,message,controller.signal));
            count++;if(here!==page)return;
          }
          await home();message(count+' 点を確認しました。同じ原本は再利用します');
        }catch(e){if(here===page){await home();error(e);}}
      };
      const bar=node('div');bar.className='row';
      action('写真・動画',()=>{pick.accept='image/*,video/*';pick.click();},bar,true);
      action('ファイル・GLB',()=>{pick.removeAttribute('accept');pick.click();},bar,true);
      node('small','新規は個人用 ・ 原本64 MB / GLB 24 MB / 動画60秒まで');
      if(host){
        const hint=node('div');hint.className='media-target';
        node('b',target!.label,hint);
        if(sheet)node('small','紙・布の全面に貼り、試遊中は折り目に追従します',hint);
        else if(!standalone)options(faces,face,'貼る面',i=>{face=i;void home().catch(error);},hint);
        const old=mounted();
        if(old){
          const row=rows.find(r=>r.id===old.ids[0]);
          if(row)action('調整　'+row.name,()=>detail(row),hint);
          action('取り外す',()=>{
            if(!confirm(standalone?'この配置を削除しますか？':'この面の素材を外しますか？'))return;
            api.change(l=>{
              if(standalone)l.clones=l.clones.filter(c=>c.id!==host);
              else delete ownEdit(host,l)!.a!['picture'+face];
            });
            api.done();
          },hint);
        }
      }
      for(const id of refs.keys())if(!rows.some(r=>r.id===id))node('p',nameOf(id)+' ・ 元の端末で素材付き保存をして復元してください');
      const search=node('div');search.className='row';
      const q=input('名前・分類・ID',query,100,search);q.type='search';
      const choices=['すべて','画像','動画','立体','個人用','非公開共有','正式公開','使用中'];
      options(choices,Math.max(0,choices.indexOf(filter)),'素材の種類',i=>{filter=choices[i];draw();},search);
      const grid=node('div');grid.className='media-grid';
      let urls:string[]=[];
      const revoke=()=>{urls.forEach(url=>URL.revokeObjectURL(url));urls=[];};
      clean.push(revoke);
      function draw(){
        revoke();grid.replaceChildren();
        for(const row of rows){
          const n=refs.get(row.id)??0;
          if(filter&&filter!=='すべて'&&filter!==scope(row)&&filter!==kind(row)&&!(filter==='使用中'&&n))continue;
          if(![row.name,row.id,row.category].join(' ').toLowerCase().includes(query.toLowerCase()))continue;
          const card=action('',()=>detail(row),grid);
          const img=node('img','',card);img.alt=kind(row);img.loading='lazy';
          const set=(file:Blob)=>{if(card.isConnected){img.src=URL.createObjectURL(file);urls.push(img.src);}};
          if(row.thumb)set(row.thumb);
          else{
            const observer=new IntersectionObserver(entries=>{
              if(!entries.some(e=>e.isIntersecting))return;
              observer.disconnect();
              void library.game(row.id).then(b=>preview(b,160)).then(c=>c.toBlob(b=>{if(b)set(b);})).catch(()=>img.alt='欠損');
            });
            observer.observe(card);clean.push(()=>observer.disconnect());
          }
          node('b',row.name,card);node('small',scope(row)+' ・ '+kind(row),card);
          node('small',bytesLabel(row.bytes)+' ／ '+n+' 面',card);
        }
        if(!grid.childElementCount)node('p',rows.length?'一致する素材がありません':'写真・動画かファイルを選んで取り込みます。家具に貼るときは先にフィールドでその物を選びます。',grid);
      }
      q.oninput=()=>{query=q.value;draw();};draw();
      const a=node('a','制作資産の公開一覧 ↗');a.href='./asset-library.html';a.target='_blank';a.rel='noopener';
    }
    async function detail(row:Card){
      clear();const here=page;
      const model=kind(row)==='立体',movie=kind(row)==='動画',old=mounted();
      const s=old?structuredClone(old):layer(row.id);
      const title=node('div');title.className='row';
      action('‹ 一覧',home,title);node('b',row.name,title);
      node('small',scope(row)+' ・ '+(row.originalBytes?'原本 '+bytesLabel(row.originalBytes)+' → ':'')+'ゲーム用 '+bytesLabel(row.bytes));
      const blob=await library.game(row.id);
      if(here!==page)return;
      const pic=await preview(blob,480);
      if(here!==page)return;
      const compare=node('div');compare.className='media-compare';
      const previews=[false,true].map(dots=>{
        const b=action('',()=>{s.dots=dots;update();},compare);
        const c=surfaceCanvas(pic.width/pic.height,dots,384);b.append(c);node('span',dots?'ドット':'原画調',b);
        return {b,c,dots};
      });
      function update(){
        for(const {b,c,dots} of previews){
          b.classList.toggle('active',dots===s.dots);
          paint(c,pic,{...s,dots});c.style.opacity=String(s.opacity);c.style.filter='brightness('+s.light+')';
        }
      }
      update();
      const metadata=node('details');node('summary','分類・利用条件・原本',metadata);
      const name=input('素材名',row.name,100,metadata),cat=input('分類',row.category,48,metadata);
      const terms=input('公開利用条件・作者表示',library.published[row.id]?.terms??row.terms,180,metadata);
      terms.disabled=!!library.published[row.id];
      const save=async()=>{
        if(library.published[row.id]&&!row.source)return;
        await library.edit(row.id,{name:name.value.trim()||row.name,category:cat.value.trim(),terms:terms.value.trim()});
      };
      if(!library.published[row.id]||row.source)action('情報を保存',async()=>{await save();await home();},metadata);
      if(row.source)action('原本を保存',async()=>{
        const file=await library.original(row.source!);check(file);download(file,file.name);
      },metadata);
      if(movie){
        const url=URL.createObjectURL(blob),v=video(url);
        v.controls=true;v.loop=s.loop;parent.append(v);
        clean.push(()=>{release(v);URL.revokeObjectURL(url);});
        const bar=node('div');bar.className='row';
        action('再生',()=>v.play(),bar);action('停止',()=>{v.pause();v.currentTime=0;},bar);action('頭出し',()=>v.currentTime=0,bar);
      }
      const style=options(model?['立体']:styles,0,'新しく置く形',()=>{});
      const place=async(mode:'new'|'mount'|'add'|'update')=>{
        const next=structuredClone(s);
        const fresh=mode==='new';
        if(fresh)next.ids=[row.id];
        else if(mode==='mount')next.ids=[row.id,...next.ids.slice(1).filter(k=>k!==row.id)];
        else if(mode==='add')next.ids=[...new Set([...next.ids,row.id])];
        check(next.ids.length<=8,'入力は8件までです');
        check(!fresh&&old||surfaces(api.draft()).length<64,'素材は64面までです');
        const paper=fresh&&!model&&style.selectedIndex===4;
        const key='picture'+(fresh?paper?2:0:face);
        const encoded=JSON.stringify(next);readLayer(encoded);
        await save();
        if(here!==page)return;
        let id=host;
        api.change(l=>{
          if(fresh){
            const src=paper?'flex:paper':mediaProp;
            let n=1;while(l.clones.some(c=>c.id===src+'~'+n))n++;
            id=src+'~'+n;
            const a=physical(row,model?4:paper?2:style.selectedIndex);
            const t=api.target();
            if(MEDIA_LAB){
              const count=l.clones.filter(c=>c.src===src).length;
              if(paper)t.splice(0,3,-25,-11.90,-.7);
              else t.splice(0,3,-26+count%3*1.2,-11.97+a.dimensions[1]*WORLD_PER_MM/2,1+Math.floor(count/3)*1.5);
            }
            const attrs=paper?{length:Math.max(.25,a.dimensions[0]*WORLD_PER_MM),width:Math.max(.2,a.dimensions[1]*WORLD_PER_MM)}:a;
            l.clones.push({id,src,t,a:{...attrs,[key]:encoded}});
          }else if(host){
            const edit=ownEdit(host,l)??(l.objects[host]={});
            const attrs=edit.a??={};
            attrs[key]=encoded;
            if(model)attrs.profile=row.profile??'';
          }
        });
        api.done(id);
      };
      action(MEDIA_LAB?'テレビの前に新しく置く':'視点の中心に新しく置く',()=>place('new'),parent,!host);
      if(host&&(!model||standalone)&&(!standalone||model===(current()?.style===4))){
        const same=old?.ids[0]===row.id;
        const label=target!.label+' ・ '+(standalone?'配置中':faces[face]);
        action(label+(same?' を調整して反映':old?' を差し替える':' に貼る'),()=>place(same?'update':'mount'),parent,true);
        if(!model&&old&&!old.ids.includes(row.id))action('入力に追加（リモコンで切替）',()=>place('add'));
        if(old&&s.ids.length>1){
          const list=node('div');
          const refresh=()=>{
            list.replaceChildren();
            s.ids.forEach((id,i)=>{
              const bar=node('div','',list);bar.className='row';node('small',(i+1)+'　'+nameOf(id),bar);
              if(i>0)action('外す',()=>{s.ids.splice(i,1);refresh();},bar);
            });
          };refresh();
        }
      }
      function range(k:keyof Layer,label:string,lo:number,hi:number,step=.01){
        const line=node('label');node('span',label,line);
        const f=node('input','',line);f.type='range';f.min=String(lo);f.max=String(hi);f.step=String(step);f.value=String(s[k]);
        const val=node('output',f.value,line);
        f.oninput=()=>{Object.assign(s,{[k]:Number(f.value)});val.textContent=f.value;update();};
      }
      function toggle(k:keyof Layer,label:string){
        const line=node('label');node('span',label,line);
        const f=node('input','',line);f.type='checkbox';f.checked=!!s[k];
        f.onchange=()=>Object.assign(s,{[k]:f.checked});
      }
      if(!model){
        node('h4','切り抜きと貼る位置');
        options(['比率を保つ','面を埋める','面に伸ばす'],s.fit,'比率',v=>{s.fit=v;update();});
        range('zoom','拡大',.2,5);range('angle','回転 °',-180,180,1);
        range('x','画像 横',-1,1);range('y','画像 縦',-1,1);
        if(!sheet){
          range('width','貼る幅',.02,2);range('height','貼る高さ',.02,2);
          range('u','面の横位置',-1,1);range('v','面の縦位置',-1,1);range('depth','奥行 mm',-300,300,1);
        }
      }
      range('opacity','透明度（1で不透明）',0,1);range('light','明るさ',0,2);
      node('h4','試遊時の動作');
      if(movie||model){toggle('play','自動再生');toggle('loop','ループ');}
      if(movie){toggle('mute','消音');range('volume','音量',0,1);}
      if(!model){
        toggle('on','電源オン');
        options(['独立電源','水槽灯のプラグと連動','ポンプと連動','エアポンプと連動'],s.power,'電源',i=>s.power=i);
        node('small','テレビ正面の下を鋏で押します。左から白は頭出し、青は再生・停止、緑は入力、橙は電源です。リモコンでも入力が変わります。音を出すには試遊中に画面に触れてください。');
      }
      action('上の配置ボタンへ',()=>parent.scrollTop=0);
    }
    void home().catch(error);
    return ()=>{controller.abort();clear();};
  },
};
