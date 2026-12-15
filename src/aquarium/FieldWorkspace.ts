import { boxCenter, FIELD_KEY, MEDIA_LAB, STUDIO_START, draftChangedElsewhere, type V3, type FieldLayout } from './AquaField';
import { fieldSearch, type FieldEditor, type FObj } from './AquaFieldEditor';
import { bindGestures } from './FieldGestures';
import { thumbnails } from './FieldThumbnails';
import { JUV_TUNE, GROWTH_TUNE } from './AquaGrowth';
import './field-workspace.css';

type Tools=ReturnType<FieldEditor['studio']>;
type Mode='移動'|'高さ'|'回転'|'拡縮';
type Snap='接地'|'自由'|'格子'|'面に置く';
type Panel='追加'|'一覧'|'視点'|'調整'|'候補'|'検査'|'保存'|'削除'|'拡張'|'';
export type Extension={
  panel?:string;
  source?:string;
  label:string;
  open(container:HTMLElement, api:{
    draft():Readonly<FieldLayout>;
    change:Tools['change'];
    onSurface(fn:(p:V3)=>void):void;
    refresh():void;
    selected():FObj|undefined;
    target():V3;
    done(id?:string):void;
  }):void|(()=>void);
};
const extensions:Extension[]=[];
export function registerStudioTool(tool:Extension){extensions.push(tool);}
const storageKey=FIELD_KEY+'.studio';
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
const fmt=(v:number)=>Number(v.toFixed(3));
const escape=(s:string)=>s.replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]!));
const button=(key:string,name=key,on=false,disabled=false)=>
  `<button data-do="${escape(key)}" class="${on?'active':''}" ${disabled?'disabled':''}>${escape(name)}</button>`;
const presets=['自由','真上','正面','背面','左側','右側','カニ目線','水槽','選択へ','中心を指定'];
const modes:Mode[]=['移動','高さ','回転','拡縮'];
const snaps:Snap[]=['接地','自由','格子','面に置く'];
const layers={room:'建物',stand:'家具',frame:'水槽枠',water:'水・ガラス',plants:'植物',terrain:'地面',rocks:'岩',woods:'流木',outer:'外側'};
const offset=(p:V3,n:V3,d:number)=>p.map((v,i)=>v+n[i]*d) as V3;

export function mountStudio(editor:FieldEditor,playing:boolean){
  document.title=playing?'試遊 ｜ 水槽探検':'フィールド制作 ｜ 水槽探検';
  if(playing){
    const back=document.createElement('button');
    back.id='studio-back';back.textContent='↩ 編集に戻る';
    back.onclick=()=>location.replace('?studio=1'+(MEDIA_LAB?'&mediaLab=1':''));
    document.body.append(back);
    return;
  }
  const api=editor.studio(), {cam,ctx,state}=api, thumbs=thumbnails(api);
  const addable=(o:FObj)=>o.e.ops.dup&&!o.id.includes('~')&&!extensions.some(t=>t.source===o.id);
  document.body.classList.add('studio-edit');
  const root=document.createElement('div');
  root.id='studio';
  root.innerHTML=`<div class="surface"></div><div class="reticle"></div>
    <header><button data-do="保存" class="brand">制作・保存<small></small></button>
    <button data-do="undo" aria-label="元に戻す">↶</button><button data-do="redo" aria-label="やり直す">↷</button>
    <button class="play" data-do="試遊">▶ 試遊</button></header>
    <div class="notice" role="status"></div>
    <div class="tools"><div class="selection"></div><div class="pad"></div></div>
    <nav></nav><section hidden></section>`;
  document.body.append(root);
  if(MEDIA_LAB)root.querySelector('.brand')!.firstChild!.textContent='素材試験・保存';
  const get=(q:string)=>root.querySelector<HTMLElement>(q)!;
  const historyKey=storageKey+'.history';
  function checkpoint(){
    try{
      const data=JSON.stringify(api.checkpoint());
      if(data.length<1200000)sessionStorage.setItem(historyKey,data);
      else sessionStorage.removeItem(historyKey);
    }catch{ /* 端末の下書きを優先。容量不足の時はこのページ内だけで Undo */ }
  }
  const panel=get('section'), pad=get('.pad'), surface=get('.surface'), notice=get('.notice');
  let mode:Mode='移動',snap:Snap='接地',tab:Panel='',multi=false,compact=false;
  let recent:string[]=[],stars:string[]=[],query='',filter='',candidates:FObj[]=[];
  let tool='',toastTimer=0,probe:V3|null=null,report='',storageOk=true;
  let precision=.01;
  let customTap:((p:V3)=>void)|undefined,dispose:(()=>void)|void;
  const chosen=()=>api.selected()[0];
  const center=(o:FObj)=>boxCenter(api.box(o));
  const active=()=>api.selected();
  const idList=(items:unknown):string[]=>Array.isArray(items)?items.filter(i=>typeof i==='string'):[];
  const grouped=(id:string)=>state.groups.find(g=>g.includes(id));
  function message(text:string,delay=3000){
    clearTimeout(toastTimer);
    notice.textContent=text;notice.hidden=false;
    if(delay) toastTimer=window.setTimeout(()=>notice.hidden=true,delay);
  }
  function persist(){
    try{
      localStorage.setItem(storageKey,JSON.stringify({ids:state.ids,groups:state.groups,stars,recent,mode,snap,
        target:cam.target.toArray(),dist:cam.dist,yaw:cam.yaw,pitch:cam.pitch,ortho:cam.ortho,cut:cam.cut,layers:api.categories}));
      storageOk=true;
    }catch{storageOk=false;}
    get('.brand small').textContent=!state.saved?'下書き未保存':storageOk?'自動保存':'視点未保存';
    if(!state.saved||!storageOk) message('下書きの競合または容量不足です。制作・保存から別名で保存してください。',0);
  }
  function restore(){
    view('水槽');
    try{
      const record=sessionStorage.getItem(historyKey);
      if(record)api.resume(record);
    }catch{ /* 別の版の履歴は使用しない */ }
    try{
      const v=JSON.parse(localStorage.getItem(storageKey)??'null');
      if(!v) return;
      stars=idList(v.stars);recent=idList(v.recent);
      if(Array.isArray(v.groups)) state.groups=v.groups.map(idList).map((g:string[])=>g.filter(id=>api.find(id))).filter((g:string[])=>g.length>1);
      if(modes.includes(v.mode)) mode=v.mode;
      if(snaps.includes(v.snap)) snap=v.snap;
      if(Array.isArray(v.target)&&v.target.length===3&&[...v.target,v.dist,v.yaw,v.pitch,v.cut].every(Number.isFinite)){
        cam.target.fromArray(v.target);cam.dist=v.dist;cam.yaw=v.yaw;cam.pitch=v.pitch;cam.cut=v.cut;cam.ortho=!!v.ortho;
      }
      for(const key of Object.keys(layers)) api.categories[key]=v.layers?.[key]!==false;
      api.layers();api.select(idList(v.ids));return true;
    }catch{ return false; }
  }
  function allowed(m:Mode){
    const list=active(),o=list[0];
    if(!o) return false;
    if(m==='回転'||m==='拡縮') return list.length===1&&(m==='回転'?o.rot:o.scale).some(Boolean);
    return list.every(q=>q.e.adapter==='pipe'||(m==='高さ'?q.move[1]:q.move[0]||q.move[2]));
  }
  function render(){
    const list=active(),o=list[0],n=list.length,h=api.history();
    if(!allowed(mode)) mode=modes.find(allowed)??'移動';
    root.classList.toggle('quiet',compact);
    root.classList.toggle('open',!!tab);
    root.classList.toggle('pointing',!!tool);
    root.classList.toggle('has-target',!!o);
    get('[data-do="undo"]').toggleAttribute('disabled',!h.undo);
    get('[data-do="redo"]').toggleAttribute('disabled',!h.redo);
    get('nav').innerHTML=tool?button('取消','キャンセル'):compact?button('全景','編集に戻る'):button('追加','＋ 追加',tab==='追加')+button('一覧','一覧',tab==='一覧')+
      button('地形','地形')+button('複数','複数',multi)+button('視点','視点',tab==='視点')+button('検査','検査',tab==='検査')+button('全景');
    const selection=get('.selection');
    selection.innerHTML=o?`<div class="row">${button('注目',n>1?n+' 個を選択':o.label)}
      ${button('調整',n>1?'まとめる':'詳細')}${button('複製','複製',false,!list.every(q=>q.e.ops.dup))}${button('解除','×')}</div>
      <div class="row">${modes.map(m=>button(m,m,m===mode,!allowed(m))).join('')}${button('吸着',snap,snap!=='自由')}</div>`:'';
    pad.hidden=!o||!allowed(mode);
    pad.textContent=mode==='移動'?'✥ なぞって移動':mode==='高さ'?'↕ 高さ':'↔ '+mode;
    persist();
  }
  function select(ids:string[]){
    api.select(ids);mode='移動';report='';probe=null;api.measure([]);
  }
  function choose(o:FObj,add=false){
    const ids=grouped(o.id)??[o.id];
    if(!multi&&!add) select(ids);
    else if(state.ids.includes(o.id)) select(state.ids.filter(id=>!ids.includes(id)));
    else select([...state.ids,...ids]);
  }
  function focus(o:FObj){
    api.focus(o);
    cam.dist=clamp(cam.dist/Math.min(1,innerWidth/innerHeight),1,220);
    cam.cut=cam.dist*.65;
  }
  function view(key:string){
    if(key!=='中心を指定')cam.cut=0;
    if(key==='選択へ'&&chosen()) focus(chosen());
    else if(key==='水槽'){
      cam.target.set(0,4,0);cam.dist=innerWidth<innerHeight?32:25;cam.pitch=.93;cam.yaw=.32;cam.ortho=false;
      cam.cut=cam.dist*.75;
    }else if(key==='中心を指定'){
      tool='中心';message('作業の中心にしたい面をタップ',0);
    }else if(key==='カニ目線'){
      const [x,y,z]=ctx.crabPos(), eye=y+1.45*ctx.crabRadius().now;
      cam.pitch=.06;cam.ortho=false;cam.dist=2;
      cam.target.set(x-Math.sin(cam.yaw)*2*Math.cos(cam.pitch),eye-2*Math.sin(cam.pitch),z-Math.cos(cam.yaw)*2*Math.cos(cam.pitch));
    }else{
      const v=(['free','top','front','back','left','right'] as const)[presets.indexOf(key)];
      if(v){api.view(v);cam.ortho=v!=='free';cam.cut=cam.dist*.72;}
    }
  }
  function catalog(){
    const add=tab==='追加';
    const list=api.list().filter(o=>add ? addable(o) : api.visible(o));
    const cats=[...new Set(list.map(o=>o.cat))];
    return `<div class="search"><input type="search" placeholder="名前・種類で検索" aria-label="検索" value="${escape(query)}">
      <select aria-label="分類">${['すべて',...cats].map(c=>`<option ${c===filter?'selected':''}>${escape(c)}</option>`).join('')}</select></div>
      <div class="row">${['すべて','★ お気に入り','最近'].map(c=>button('絞る'+c,c,(filter||'すべて')===c)).join('')}</div><div class="results"></div>`;
  }
  function results(){
    const add=tab==='追加',matches=fieldSearch(query);
    const order=filter==='最近'?recent:filter.startsWith('★')?stars:null;
    const list=api.list().filter(o=>(add?addable(o):api.visible(o))&&
      (order?order.includes(o.id):!filter||filter==='すべて'||o.cat===filter)&&
      matches(o));
    if(order) list.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
    const out=get('.results');
    out.classList.toggle('tiles',add);
    out.innerHTML=list.map(o=>`<article><button data-do="物${escape(o.id)}" class="${state.ids.includes(o.id)?'active':''}">
      ${add?`<canvas width="144" height="104" data-thumb="${escape(o.id)}"></canvas>`:''}
      ${escape(o.label)}<small>${escape(o.cat)} ${o.id.includes('~')?'#'+o.id.split('~')[1]:''}</small></button>
      <button data-do="星${escape(o.id)}" aria-label="お気に入り" aria-pressed="${stars.includes(o.id)}">${stars.includes(o.id)?'★':'☆'}</button></article>`).join('')||'<p>該当する物がありません</p>';
    thumbs(out);
  }
  function details(){
    const list=active(),o=list[0];
    if(!o)return '';
    const x=api.xf(o),b=api.box(o),group=grouped(o.id);
    const numeric=(['t','r','s'] as const).map(f=>{
      const mask=f==='t'?o.move:f==='r'?o.rot:o.scale;
      return mask.some(Boolean)?`<label>${{t:'移動量',r:'回転 °',s:'倍率'}[f]}<div class="row">${x[f].map((v,i)=>
        `<span>${'XYZ'[i]}</span><input type="number" step="${f==='r'?1:.01}" data-a="n:${f}:${i}" value="${fmt(v)}" ${!mask[i]||f==='s'&&i===2&&o.e.ops.uniformXZ?'disabled':''}>`).join('')}</div></label>`:'';
    }).join('');
    const axis=['X','Y','Z'].map((name,i)=>button('微調整-'+i,'−'+name,false,!list.every(q=>q.move[i]))+button('微調整+'+i,'+'+name,false,!list.every(q=>q.move[i]))).join('');
    return `<div class="row">${button('グループ化','グループ化',false,list.length<2)}${button('分ける','解除',false,!group)}${button('削除','削除',false,!list.every(q=>q.e.ops.del))}</div>
      <div class="row">${button('刻み','刻み '+precision)}${button('床へ','下の面に接地',false,list.length!==1||!o.move[1]||o.e.adapter!=='static')}</div>
      <div class="row">${axis}</div>
      ${list.length>1?list.map(q=>button('単体'+q.id,q.label)).join(''):
      `<p>${escape(o.label)} ・ 幅 × 高さ × 奥行<br>${b.max.map((v,i)=>fmt(v-b.min[i])).join(' × ')}</p>
      ${o.e.adapter==='pipe'?'配管全体をパッドで移動できます。':numeric}
      <p>${escape(o.e.note??'')}</p>${api.attrs(o)}`}`;
  }
  function show(next:Panel=''){
    if(tab==='検査'&&next!=='検査')api.measure([]);
    dispose?.(); dispose=customTap=undefined;
    tab=next;panel.hidden=!tab;
    render();
    thumbs(panel);
    if(!tab){panel.replaceChildren();return;}
    const cuts=cam.cut>.05?cam.cut/cam.dist:0;
    let body='';
    switch(tab){
      case '追加':case '一覧':body=catalog();break;
      case '候補':body=candidates.map(o=>button('物'+o.id,o.label+' ・ '+o.cat+' '+(o.id.split('~')[1]??''))).join('')||'この位置に候補はありません';break;
      case '調整':body=details();break;
      case '削除':body=button('削除実行',active().length+' 個を削除する')+button('閉じる','キャンセル');break;
      case '視点':body=`<div class="wrap">${presets.map(k=>button('見る'+k,k,false,k==='選択へ'&&!chosen())).join('')}</div>
        <label>手前を切る ・ 奥行き ${fmt(cuts*100)}%<input id="cut" type="range" value="${cuts}" min="0" max="1.6" step=".005"></label>
        <div class="row">${button('投影',cam.ortho?'正投影':'透視')}${button('格子表示','格子',api.gridOn())}${button('復元','すべて表示')}</div>
        <p>表示する層</p><div class="wrap">${Object.entries(layers).map(([k,v])=>button('層'+k,v,api.categories[k]!==false)).join('')}</div>`;break;
      case '検査':body=button('判定','当たり判定',api.collision())+button('計測','通り道を調べる')+
        '<p>選択枠は黄、衝突面は赤、登攀・天井の指定範囲は緑。詳細で範囲を変更できます。</p><p>床の始点と終点をタップして直線上の空きを調べます。段差や脚の動きは試遊で確認してください。</p><p>'+escape(report)+'</p>';break;
      case '保存':body=`<p>下書きはこのブラウザに自動保存します。試遊の進行は保存しません。</p>
        ${button('制作',MEDIA_LAB?'試験用の保存・履歴':'名前を付けて保存・履歴・共有・正式公開',true)}${button('出力','下書き JSON を書き出す')}${button('中断','中断してタイトルへ')}
        <p>タップで選択、長押しで周囲の候補。空いた場所をなぞって視点を回し、2本指で平行移動・ズーム。選択した物かパッドをなぞって調整します。</p>
        <p>PC は右ドラッグで回転、中ドラッグで平行移動。Shift で複数選択、F で注目、矢印で微調整、Ctrl / ⌘ ＋ Z・D で戻す・複製。</p>`;break;
      case '拡張':break;
    }
    panel.innerHTML=`<div class="heading"><strong>${tab==='追加'?'配置カタログ':tab==='一覧'?'配置済み':tab}</strong>${button('閉じる','×')}</div>
      <div class="content">${tab==='追加'||tab==='調整'?extensions.map((t,i)=>button('拡張'+i,t.label,true)).join(''):''}${body}</div>`;
    if(tab==='追加'||tab==='一覧') results();
  }
  const unit=()=>cam.dist*.94/Math.max(1,innerHeight);
  function remember(id:string){
    recent=[id,...recent.filter(s=>s!==id)].slice(0,48);
  }
  function dropOffset(){
    const b=api.box(chosen()),[x,,z]=boxCenter(b),y=b.min[1];
    const dx=(b.max[0]-x)*.72,dz=(b.max[2]-z)*.72;
    return api.withoutSelection(()=>{
      let top=-Infinity;
      for(const [a,c] of [[0,0],[dx,dz],[-dx,dz],[dx,-dz],[-dx,-dz]]){
        const from=y+clamp((b.max[1]-y)*.5,.18,2);
        const h=editor.editWorld.contactSurfaceBelow(x+a,from,z+c);
        if(h<from-.001) top=Math.max(top,h);
      }
      return top-y;
    });
  }
  function ground(move:ReturnType<Tools['begin']>['move'],delta:V3,limit=Infinity){
    const o=chosen();
    if(!o||active().length!==1||!o.move[1]||o.e.adapter!=='static'||o.e.kind==='terrain')return;
    const dy=dropOffset();
    if(Number.isFinite(dy)&&Math.abs(dy)<=limit) move([delta[0],delta[1]+dy,delta[2]]);
  }
  function attach(x:number,y:number){
    const o=chosen(),b=api.box(o);
    const hit=api.withoutSelection(()=>{
      const p=api.point(x,y);
      return p?{p,n:editor.editWorld.contactNormal(...p)}:null;
    });
    if(!hit) return message('面が見つかりません。断面か視点を変えてください');
    const {p,n}=hit;
    // 外接箱の支持点まで面法線に沿って戻す。斜面では軸ごとの半径を射影する。
    const radius=n.reduce((sum,v,i)=>sum+Math.abs(v)*(b.max[i]-b.min[i])/2,0);
    const c=center(o),target=offset(p,n,radius);
    const op=api.begin();
    op.move(target.map((v,i)=>v-c[i]) as V3);op.end();
    snap='自由';message('面に配置しました');render();
  }
  function inspect(p:V3){
    const n=editor.editWorld.contactNormal(...p),a=offset(p,n,.012);
    const climb=editor.editWorld.footClimbAllowed(...p,editor.editWorld.surfaceMaterial(...p));
    const label=climb?'登攀可':editor.editWorld.ceilingAllowed(...p)?'天井歩行可':'登攀対象外';
    if(!probe){probe=a;api.measure([a]);message(label+' ・ 終点をタップ',0);return;}
    api.measure([probe,a]);
    const start=probe,delta=a.map((v,i)=>v-start[i]) as V3;
    const r=ctx.crabRadius(),len=Math.hypot(...delta);
    const sizes=[r.base*JUV_TUNE.size0,r.now,r.base*(1+GROWTH_TUNE.sizeStep)**5];
    const steps=clamp(Math.ceil(len/(Math.min(...sizes)*.4)),1,240);
    report='終点は'+label+'。距離 '+fmt(len)+' ／ '+sizes.map((radius,i)=>{
      for(let j=0;j<=steps;j++){
        const [x,y,z]=offset(start,delta,j/steps);
        if(editor.editWorld.contactSolid(x,y+radius,z,radius)<radius-.01) return ['幼体','現在','脱皮5回'][i]+' ×';
      }
      return ['幼体','現在','脱皮5回'][i]+' ○';
    }).join(' ／ ')+'（球で近似）';
    tool='';probe=null;notice.hidden=true;show('検査');
  }
  function play(p:V3){
    const r=ctx.crabRadius().now;
    if(editor.editWorld.contactSolid(p[0],p[1]+r,p[2],r)<r*.9) return message('体が入りません。空いた床をタップしてください',0);
    startPlay([p[0],p[1]+.02,p[2]]);
  }
  editor.studioLandscape={
    play:p=>{editor.closeLandscape();startPlay(p);},
    close:()=>{select([]);show();},
  };
  function startPlay(pos?:V3){
    if(!pos&&MEDIA_LAB)pos=[-26,-11.97,2.4];
    persist();
    if(!state.saved||!storageOk) return;
    try{
      if(draftChangedElsewhere())return message('別タブで下書きが変わりました。制作・保存から今の案を残してください。',0);
    }catch{return message('端末の下書きを確認できません');}
    try{sessionStorage.setItem(STUDIO_START,JSON.stringify({pos}));}
    catch{return message('試遊地点を記録できません');}
    location.replace('?studio=play'+(MEDIA_LAB?'&mediaLab=1':''));
  }
  function tap(x:number,y:number,more:boolean,add:boolean){
    if(compact)return;
    if(customTap){const p=api.point(x,y);if(p)customTap(p);return;}
    if(tab){show();return;}
    if(tool){
      const p=api.point(x,y);
      if(!p)return message('地面や家具の面をタップしてください',0);
      if(tool==='中心'){cam.target.set(...p);tool='';notice.hidden=true;render();return;}
      return tool==='試遊'?play(p):inspect(p);
    }
    if(snap==='面に置く'&&chosen()&&!more) return attach(x,y);
    const hits=api.pick(x,y,more);
    if(more){
      const near=api.list().filter(o=>{
        if(!api.visible(o)||hits.includes(o))return false;
        const p=api.project(center(o));
        return Math.abs(p.z)<=1&&Math.hypot((p.x+1)*innerWidth/2-x,(1-p.y)*innerHeight/2-y)<29;
      });
      candidates=[...hits,...near];show('候補');return;
    }
    if(hits[0])choose(hits[0],add);
    else if(!multi&&!add)select([]);
    render();
  }
  const gestures=bindGestures(surface,pad,{
    tap,
    camera(dx,dy,zoom){
      api.pan(dx,dy);
      const old=cam.dist;
      cam.dist=clamp(old*zoom,.32,320);
      if(cam.cut>.05)cam.cut*=cam.dist/old;
    },
    start(x,y,fromPad,button){
      const o=chosen(),v=cam.yaw, pitch=cam.pitch;
      const move=!button&&!compact&&!tab&&!tool&&o&&allowed(mode)&&(fromPad||state.ids.includes(api.pick(x,y)[0]?.id));
      if(!move){
        let a=0,b=0;
        return {drag(dx,dy){
          if(button===1){api.pan(dx-a,dy-b);a=dx;b=dy;}
          else{cam.yaw=v-dx*.007;cam.pitch=clamp(pitch+dy*.007,-1.569,1.569);}
        },end(){}};
      }
      const op=api.begin(),k=unit(),c=Math.cos(v),s=Math.sin(v);
      const round=(v:number,step:number)=>snap==='格子'?Math.round(v/step)*step:v;
      let delta:V3=[0,0,0];
      return {drag(dx,dy){
        const angle=mode==='回転'?round(dx*.6,15):0;
        const size=mode==='拡縮'?Math.max(.05,round(Math.exp(clamp(dx*.008,-3,3)),.1)):1;
        if(mode==='移動'){
          const d=dy/Math.max(.42,Math.abs(Math.sin(pitch)))*(pitch<0?-1:1);
          delta=[round((c*dx+s*d)*k,.1),0,round((-s*dx+c*d)*k,.1)];
        }else if(mode==='高さ') delta=[0,round(-dy*k,.1),0];
        op.move(delta,angle,size);
        message(mode==='回転'?fmt(angle)+'°':mode==='拡縮'?'× '+fmt(size):delta.map(fmt).join('  /  '),0);
      },end(cancel){
        if(!cancel&&mode==='移動'&&snap==='接地')ground(op.move,delta,Math.max(1,cam.dist*.16));
        op.end(cancel);notice.hidden=true;render();
      }};
    },
    idle:persist,
  });
  function command(key:string){
    if(gestures.busy())return;
    notice.hidden=true;
    if(tool){tool='';probe=null;api.measure([]);if(key==='取消'||key==='試遊'){show();return;}}
    if(key.startsWith('微調整')){
      const op=api.begin(),d:V3=[0,0,0];
      d[Number(key.slice(-1))]=key.includes('+')?precision:-precision;
      op.move(d);op.end();show('調整');return;
    }
    if(key.startsWith('絞る')){filter=key.slice(2);show(tab);return;}
    if(key.startsWith('星')){
      const id=key.slice(1);
      stars=stars.includes(id)?stars.filter(s=>s!==id):[id,...stars];results();persist();return;
    }
    if(key.startsWith('物')){
      const o=api.find(key.slice(1));
      if(!o)return;
      remember(o.id);
      if(tab==='追加'){
        if(!o.e.ops.dup)return;
        const target=cam.target.toArray() as V3;
        api.create(o,target,snap==='接地'?dropOffset:undefined);mode='移動';
        if(!chosen())return message('この物を配置できません');
        message('追加しました。パッドをなぞって移動');
      }else{
        choose(o);
        if(tab==='一覧'&&!multi)focus(o);
      }
    }else if(key.startsWith('単体')) select([key.slice(2)]);
    else if(key.startsWith('見る'))view(key.slice(2));
    else if(key.startsWith('層')){
      const id=key.slice(1);api.categories[id]=api.categories[id]===false;api.layers();show('視点');return;
    }else if(key.startsWith('拡張')){
      show('拡張');
      const ext=extensions[Number(key.slice(2))];
      get('.heading strong').textContent=ext.label;
      dispose=ext.open(get('.content'),{draft:api.layout,change:api.change,onSurface:fn=>customTap=fn,refresh:render,
        target:()=>cam.target.toArray() as V3,selected:chosen,done:id=>{
          if(id){select([id]);if(chosen())focus(chosen());}
          show();message('詳細で寸法・物性を調整できます');
        }});
      return;
    }else if(modes.includes(key as Mode)){
      mode=key as Mode;
    }else if(['追加','一覧','調整','視点','検査','保存','削除'].includes(key)){
      filter=query='';show(tab===key?'':key as Panel);return;
    }else switch(key){
      case '地形':select([]);show();editor.openLandscape();return;
      case '刻み':precision=precision===.01?.1:precision===.1?1:precision===1?.001:.01;show('調整');return;
      case '床へ':{
        const op=api.begin();ground(op.move,[0,0,0]);op.end();break;
      }
      case 'undo':case 'redo':
        api[key]();api.select(state.ids);report='';break;
      case '注目':if(chosen())focus(chosen());break;
      case '解除':select([]);multi=false;if(snap==='面に置く')snap='自由';break;
      case '複数':multi=!multi;break;
      case '複製':if(active().length&&active().every(o=>o.e.ops.dup)) api.duplicate();break;
      case '全景':compact=!compact;break;
      case 'グループ化':case '分ける':
        api.change(()=>{
          state.groups=state.groups.map(g=>g.filter(id=>!state.ids.includes(id))).filter(g=>g.length>1);
          if(key==='グループ化')state.groups.push([...state.ids]);
        });
        multi=false;message(key==='グループ化'?'次からまとめて選択します':'グループを解除しました');break;
      case '削除実行':if(active().every(o=>o.e.ops.del)){api.remove();select([]);}break;
      case '吸着':
        snap=snaps[(snaps.indexOf(snap)+1)%snaps.length];
        message({'自由':'高さを保って自由移動','格子':'移動 0.1 ・ 回転 15° ・ 倍率 0.1','接地':'離したときに近くの床・家具へ接地','面に置く':'壁や岩など置きたい面をタップ'}[snap]);break;
      case '投影':cam.ortho=!cam.ortho;cam.cut=cam.ortho?.05:0;break;
      case '格子表示':api.grid();break;
      case '復元':cam.cut=cam.ortho?.05:0;for(const k in layers)api.categories[k]=true;api.layers();break;
      case '判定':api.toggleCollision();show('検査');return;
      case '計測':case '試遊':
        if(key==='試遊'&&MEDIA_LAB){startPlay();return;}
        tool=key;probe=null;
        message(key==='試遊'?'試遊を始める足場をタップ':'通り道の始点をタップ',0);break;
      case '出力':void ctx.saveFile(JSON.stringify(api.layout(),null,2),'aqua-field.json');break;
      case '制作':
        show();
        editor.openStudio(()=>command('試遊'),()=>{
          state.saved=true;state.groups=[];select([]);render();message('下書きに復元しました');
        });
        return;
      case '中断':persist();if(state.saved&&storageOk)location.assign('?title');return;
    }
    show();
  }
  // パッド操作直後には互換 click が省かれる端末がある。固定ボタンは指を離した時点で一度だけ発火。
  // スクロールする一覧内はブラウザのタップ判定に任せる。
  let pressed:HTMLElement|null=null;
  root.addEventListener('touchstart',e=>{
    pressed=e.touches.length===1?(e.target as HTMLElement).closest('header button,nav button,.selection button'):null;
  },{passive:true});
  root.addEventListener('touchend',e=>{
    const b=pressed;pressed=null;
    if(!b||!e.cancelable)return;
    e.preventDefault();
    const p=e.changedTouches[0];
    if(b.contains(document.elementFromPoint(p.clientX,p.clientY)))b.click();
  },{passive:false});
  root.onclick=e=>{
    const t=(e.target as HTMLElement).closest('button');
    if(!t)return;
    if(t.dataset.do)command(t.dataset.do);
    else if(t.dataset.a){api.action(e);show(tab);}
  };
  panel.oninput=e=>{
    const t=e.target as HTMLInputElement;
    if(t.type==='search'&&(tab==='追加'||tab==='一覧')){query=t.value;results();}
    if(t.id==='cut'){
      cam.cut=Number(t.value)*cam.dist||(cam.ortho?.05:0);
      t.parentElement!.firstChild!.textContent='手前を切る ・ 奥行き '+fmt(Number(t.value)*100)+'%';
    }
  };
  panel.onchange=e=>{
    const t=e.target as HTMLInputElement;
    if(t.matches('.search select')){filter=t.value;show(tab);}
    else if(t.dataset.a){
      api.input(e);render();
      if(t.type!=='number'&&t.type!=='text'){
        const scroll=get('.content').scrollTop;show(tab);get('.content').scrollTop=scroll;
      }
    }else persist();
  };
  window.addEventListener('keydown',e=>{
    if(document.body.classList.contains('landscaping')||document.querySelector('dialog.field-studio[open]'))return;
    e.stopImmediatePropagation();
    if(e.isComposing||(e.target as HTMLElement).matches('input,select,textarea'))return;
    const ctrl=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
    if(k==='escape'){
      if(gestures.busy())gestures.cancel();
      else command(tool?'取消':tab?'閉じる':compact?'全景':'解除');
      return;
    }
    if(gestures.busy())return;
    const keys:Record<string,string>=ctrl?{z:e.shiftKey?'redo':'undo',y:'redo',d:'複製'}:
      {f:'注目',g:'格子表示',w:'移動',e:'回転',r:'拡縮',h:'高さ',delete:'削除'};
    if(keys[k]){e.preventDefault();if(k!=='delete'||chosen())command(keys[k]);}
    else if(!ctrl&&k.startsWith('arrow')&&chosen()){
      e.preventDefault();
      const op=api.begin(),d=e.shiftKey?.1:.01,forward=k==='arrowup'?-d:k==='arrowdown'?d:0;
      op.move([k==='arrowleft'?-d:k==='arrowright'?d:0,mode==='高さ'?-forward:0,mode==='高さ'?0:forward]);
      op.end();render();
    }
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});
  window.addEventListener('pagehide',()=>{gestures.cancel();checkpoint();});
  if(!restore()){
    if(MEDIA_LAB){
      select(['prop:trial-tv~1']);cam.target.set(-26,-9,0);cam.dist=23;cam.pitch=.41;cam.yaw=0;cam.cut=13;
      message('テレビを選択中 ・ 詳細から素材を貼れます',7500);
    }else message('タップで選択 ・ 長押しで候補 ・ 2本指で移動とズーム',6200);
  }
  render();
  const initialPanel=new URLSearchParams(location.search).get('panel');
  if(initialPanel==='terrain')command('地形');
  if(initialPanel==='save')command('制作');
  if(initialPanel)extensions.forEach((ext,i)=>{if(ext.panel===initialPanel)command('拡張'+i);});
}
