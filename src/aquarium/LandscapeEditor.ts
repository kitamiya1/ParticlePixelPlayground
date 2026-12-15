import * as THREE from 'three';
import type { FieldCtx } from './AquaFieldEditor';
import type { FieldLayout,V3 } from './AquaField';
import { Landscape, bedEntry, storeBed, SOILS, type Sculpt } from './Landscape';
import { BrushSettings, LandscapeBrush, mixes, palette, TOOLS, type Tool } from './LandscapeBrush';
import { LandscapePreview } from './LandscapePreview';
import type { TankInstance } from './AquaTankSpace';
import './landscape.css';

interface Host {
  draft():FieldLayout;
  commit(l:FieldLayout):void;
  undo():void;redo():void;
  close():void;
  play():void;
  start(p:V3):void;
  camera(p:V3,dist:number,top:boolean,yaw:number):void;
}
const groups:Record<string,Tool[]>={
  造成:['raise','lower','level','smooth','slope','tunnel','reset'],
  自然物:['grow','single','erase','replace'],
  底質:['paint'],
  景観:['copy','paste'],
  確認:['inspect','start'],
};
const tap=['copy','paste','single','start'];
const shapes=['raise','lower','level','smooth','paint','reset'];
const gap=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const lerp3=(a:V3,b:V3,t:number):V3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const button=(id:string,label:string,on=false)=>'<button type="button" data-do="'+id+'" aria-pressed="'+on+'">'+label+'</button>';

export class LandscapeEditor {
  private el=document.createElement('div');
  private category='造成';
  private more=false;
  private room=false;
  private tank?:TankInstance;
  private preview!:LandscapePreview;
  private brush!:LandscapeBrush;
  private stroke?:{first:V3;last:V3;points:V3[]};
  private previous:Tool='raise';
  private s=new BrushSettings();
  private draft!:FieldLayout;
  private raw?:unknown;
  private top=true;

  constructor(private ctx:FieldCtx,private host:Host){
    document.body.classList.add('landscaping');
    this.el.className='landscape-editor';
    document.body.append(this.el);
    this.el.addEventListener('click',e=>{
      const a=(e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
      if(a)this.command(a);
    });
    this.el.addEventListener('input',e=>{
      const t=e.target as HTMLInputElement,k=t.dataset.opt;
      if(!k)return;
      if(k==='where'){this.switchTo(t.value);return;}
      Object.assign(this.s,{[k]:t.type==='checkbox'?t.checked:+t.value});
      if(t.type==='range')t.parentElement!.querySelector('output')!.value=t.value;
    });
    for(const key of ['pointerdown','touchstart','wheel','keydown','keyup'])this.el.addEventListener(key,e=>e.stopPropagation());
    this.switchTo('home');
  }
  get painting(){return this.s.tool!=='look';}
  private switchTo(id:string){
    this.cancel();
    this.room=id==='room';
    this.tank=this.ctx.world.tanks?.instances.get(id);
    if(this.room){
      this.category='自然物';this.s.tool='grow';this.s.mix=mixes[2].slice(1);
      this.s.attach=false;
    }
    this.reset();
    this.focus(true);
    this.render();
  }
  private focus(top:boolean){
    this.top=top;
    const w=this.brush.w;
    const p:V3=this.room?[0,this.ctx.world.contactSurfaceBelow(0,-1,20),20]:[0,w.groundAt(0,0),0];
    this.host.camera(this.brush.global(p),this.room?22:Math.min(29,(w.bounds.maxZ-w.bounds.minZ)*1.14),top,this.tank?.placement.yaw??0);
  }
  private reset(){
    this.preview?.dispose();
    this.stroke=undefined;
    this.draft=structuredClone(this.host.draft());
    const base=this.tank?.world??this.ctx.world;
    this.raw=bedEntry(this.draft,base.bedId)?.a?.landscape;
    const w=base.previewBed(Landscape.read(this.raw));
    this.preview=new LandscapePreview(this.ctx.view,w,this.tank,this.room);
    this.brush=new LandscapeBrush(w,this.draft,this.s,(x,y,z)=>this.preview.sample(x,y,z),this.tank,this.room);
    this.visibility();
  }
  visibility(){
    const v=this.ctx.view,f=v.fieldMeshes;
    v.landscapeFill=!!this.tank||this.room;
    f.terrain.visible=!!this.tank||this.room;
    f.pebbles.visible=false;
    v.digFx.showDugMesh(f.terrain.visible);
    v.tanks?.hideDraftTank(this.tank?.placement.id);
    f.led.visible=false;
    f.room.visible=f.stand.visible=f.outer.visible=f.frame.visible=this.room;
    if(!this.room){
      v.alphaScene.visible=v.fxScene.visible=false;
    }
  }
  sync(){
    if(this.host.draft()!==this.draft){
      this.reset();
    }else{
      // 筆を離すたびに全格子を作り直さない。履歴と次の操作のデータは共有しない。
      const w=this.brush.w;
      this.draft=structuredClone(this.host.draft());
      this.raw=bedEntry(this.draft,w.bedId)?.a?.landscape;
      this.brush=new LandscapeBrush(w,this.draft,this.s,(x,y,z)=>this.preview.sample(x,y,z),this.tank,this.room);
      this.visibility();
    }
    this.status();
  }
  dispose(){
    this.preview.dispose();
    this.ctx.view.landscapeFill=false;
    this.ctx.view.digFx.showDugMesh(true);
    this.ctx.view.tanks?.hideDraftTank();
    this.el.remove();
    document.body.classList.remove('landscaping');
  }
  private point(ray:THREE.Ray):V3|null{
    const b=this.brush,w=b.w,t=w.bounds;
    const o=b.local(ray.origin.toArray()),dir=this.tank?this.tank.toLocalVector(...ray.direction.toArray()):ray.direction.toArray();
    if(dir[1]>=-.001)return null;
    let u=Math.max(0,(t.topY-o[1])/dir[1]);
    if(this.room)u=0;
    for(let i=0;i<420;i++){
      const x=o[0]+dir[0]*u,y=o[1]+dir[1]*u,z=o[2]+dir[2]*u;
      if(!this.room&&y<t.floorY-.1)return null;
      const h=w.groundAt(x,z);
      const d=this.room?w.contactSolid(x,y,z):this.s.attach&&this.category!=='造成'?Math.min(y-h,w.hardSolid(x,y,z)):y-h;
      if(d<.015)return b.inside(x,z)?[x,this.room||d<y-h?y:h,z]:null;
      u+=Math.max(.015,Math.min(this.room?1.25:.32,d*.7));
    }
    return null;
  }
  begin(ray:THREE.Ray){
    const p=this.point(ray);
    if(!p){this.status('水槽内の底床、または選んだ室内の面に触れてください');return;}
    this.brush.note='';
    this.stroke={first:p,last:p,points:[p]};
    this.preview.cursor(p,this.s.tool==='tunnel'?this.s.bore:this.s.radius,this.s.square);
  }
  move(ray:THREE.Ray){
    const p=this.point(ray),line=this.stroke,s=this.s;
    if(!p||!line||tap.includes(s.tool))return;
    if(line.points.length>500)return;
    const step=s.tool==='tunnel'?s.bore*.82:Math.max(.12,s.radius*.42);
    const d=gap(line.last,p);
    if(d<step)return;
    const n=Math.min(80,Math.floor(d/step));
    const a=line.last;
    for(let i=1;i<=n;i++){
      const q=lerp3(a,p,i*step/d);
      if(shapes.includes(s.tool)){
        this.brush.sculpt(s.tool as Sculpt,line.last,line.first);
        this.preview.update(line.last[0],line.last[2],s.radius+.5);
      }
      line.last=q;line.points.push(q);
    }
    if(s.tool==='inspect')this.brush.check(p,this.ctx.crabRadius().now);
    this.preview.cursor(p,s.tool==='tunnel'?s.bore:s.radius,s.square);
    this.status();
  }
  cancel(){
    if(!this.stroke)return;
    this.reset();this.status();
  }
  end(){
    const line=this.stroke;
    if(!line)return;
    this.stroke=undefined;
    const {points,first,last}=line,s=this.s,b=this.brush,tool=s.tool;
    try{
      if(tool==='inspect'||tool==='start'){
        const {ok,p}=b.check(last,this.ctx.crabRadius().now);
        this.preview.cursor(last,this.ctx.crabRadius().now,false,ok);
        if(tool==='start'&&ok){
          p[1]+=.3;
          this.host.start(p);b.note='ここから試し歩きできます';
        }
        return this.status();
      }
      if(tool==='copy'){b.copy(first);return this.status();}
      if(tool==='paste')b.paste(first);
      if(shapes.includes(tool))b.sculpt(tool as Sculpt,last,first);
      if(tool==='slope')for(const p of points)b.sculpt(tool,p,first,last);
      if(tool==='tunnel')points.forEach((p,i)=>b.tunnel(points[i-1]??p,p,first[1]));
      if(tool==='reset')b.bed.cuts=b.bed.cuts.filter(c=>!points.some(p=>gap(p,[c[0],c[1],c[2]])<s.radius+c[6]));
      if(tool==='erase'||tool==='replace')for(const p of points)b.erase(p);
      if(tool==='grow'||tool==='replace'||tool==='single')points.forEach((p,i)=>b.grow(p,i===0));
      const rebuild=['paste','reset','tunnel'].includes(tool);
      if(shapes.includes(tool)||tool==='slope'||rebuild)b.settle(points);
      const encoded=b.bed.encode();
      if(encoded!==this.raw&&(this.raw||b.bed.cells.size||b.bed.details.length||b.bed.cuts.length))
        storeBed(this.draft,b.w.bedId,encoded);
      const note=b.note;
      if(JSON.stringify(this.host.draft())!==JSON.stringify(this.draft)){
        if(!rebuild){
          if(tool==='slope')for(const p of points)this.preview.update(p[0],p[2],s.radius+.5);
          if(shapes.includes(tool))this.preview.update(last[0],last[2],s.radius+.5);
          if(b.w.dig.count&&(shapes.includes(tool)||tool==='slope'))this.preview.finish();
          else this.preview.drawDetails();
        }
        this.host.commit(rebuild?structuredClone(this.draft):this.draft);
        this.preview.cursor(last,s.tool==='tunnel'?s.bore:s.radius,s.square);
      }else if(rebuild)this.reset();
      this.status(note);
    }catch(err){
      this.reset();this.status('操作を取り消しました。保存容量・範囲を確認してください');
      console.warn('景観編集',err);
    }
  }
  private status(message=''){
    const t=this.el.querySelector('.ls-status');
    if(t)t.textContent=message||this.brush.status();
  }
  private command(a:string){
    const [cmd,v]=a.split(':'),s=this.s;
    this.cancel();
    switch(cmd){
      case 'close':return this.host.close();
      case 'undo':return this.host.undo();
      case 'redo':return this.host.redo();
      case 'play':return this.host.play();
      case 'view':this.focus(!this.top);break;
      case 'look':if(s.tool==='look')s.tool=this.previous;else{this.previous=s.tool;s.tool='look';}break;
      case 'more':this.more=!this.more;break;
      case 'tab':this.category=v;s.tool=groups[v][0];this.more=false;if(v==='底質'&&!s.material)s.material=1;break;
      case 'tool':s.tool=v as Tool;break;
      case 'soil':s.material=+v;break;
      case 'mix':s.mix=mixes[+v].slice(1);s.attach=+v===1;break;
      case 'kind':
        if(s.tool==='single')s.mix=[v];
        else if(!s.mix.includes(v))s.mix.push(v);
        else if(new Set(s.mix).size>1)s.mix=s.mix.filter(k=>k!==v);
        break;
    }
    if(s.tool==='single')s.mix=s.mix.slice(0,1);
    this.render();
  }
  private render(){
    const s=this.s,cat=this.category;
    const range=(k:keyof BrushSettings,label:string,min:number,max:number,step:number)=>
      '<label>'+label+' <input data-opt="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+s[k]+'"><output>'+s[k]+'</output></label>';
    const check=(k:keyof BrushSettings,label:string)=>'<label><input type="checkbox" data-opt="'+k+'" '+(s[k]?'checked':'')+'>'+label+'</label>';
    const bar=(content:string)=>'<div class="ls-row">'+content+'</div>';
    const tabs=Object.keys(groups).filter(k=>!this.room||!['底質','造成'].includes(k)).map(k=>button('tab:'+k,k,k===cat)).join('');
    const soils=SOILS.map((k,i)=>button('soil:'+i,k,s.material===i)).join('');
    const species=palette.filter(([k])=>!this.room||Number.isInteger(+k)).map(([k,v])=>button('kind:'+k,v,s.mix.includes(k))).join('');
    const where='<select aria-label="制作場所" data-opt="where"></select>';
    let middle=bar(groups[cat].map(k=>button('tool:'+k,TOOLS[k],s.tool===k)).join(''));
    if(cat==='底質')middle=bar(soils);
    if(s.tool==='slope')middle+=bar('<small>高さの違う 2 点をなぞると斜面になります</small>');
    if(s.tool==='tunnel')middle+=bar('<small>入口から丘の下へ水平に掘ります。深さは始点から下向き</small>');
    if(cat==='自然物'&&s.tool!=='erase'){
      if(!this.room&&s.tool!=='single')middle+=bar(mixes.map(([name],i)=>button('mix:'+i,name)).join('')+check('attach','岩・木にも'));
      if(s.tool==='single'||this.more||this.room)middle+=bar(species);
    }
    if(cat==='景観')middle+=bar(range('slot','保存枠',1,3,1)+'<small>同じ枠へ保存すると上書き</small>');
    if(cat==='確認')middle+=bar('<small>現在の体格で足場を推定。開始点を選び「歩く」で実地確認</small>');
    if(s.tool==='tunnel')middle+=bar(range('depth','深さ',0,3,.05)+range('bore','半径',.18,.58,.02));
    else if(!['確認'].includes(cat)&&!['single','paste'].includes(s.tool))middle+=bar(range('radius','半径',.25,6,.05)+
      (cat==='造成'?range('amount','強さ',.03,1,.01):cat==='自然物'?range('density','密度',.05,1,.05):''));
    if(this.more){
      middle+=bar(check('square','四角い範囲')+(cat==='造成'||cat==='底質'?range('hardness','輪郭',0,1,.05):''));
      if(cat==='造成')middle+=bar(soils)+(s.tool==='level'?bar(check('lockLevel','高さ固定')+range('level','高さ',.15,this.brush.w.bounds.topY,.05)):'');
      if(cat==='自然物')middle+=bar(range('scale','大きさ',.1,2,.05)+range('angle','向き',-180,180,5))+
        bar(range('variation','ばらつき',0,1,.05)+range('cluster','群生',0,1,.05))+bar(check('assisted','環境に合わせて植える'));
    }
    this.el.innerHTML='<header>'+bar(button('close','戻る')+where+button('undo','戻す')+button('redo','やり直す')+button('play','歩く'))+'</header>'+
      '<section><div class="ls-status" role="status"></div>'+bar(tabs+button('more','詳細',this.more))+
      (this.painting?middle:'<small>ドラッグで回転、二本指で移動・拡大</small>')+'</section>'+
      '<aside>'+button('view',this.top?'斜め':'真上')+button('look',this.painting?'視点':'描く',!this.painting)+'</aside>';
    const sel=this.el.querySelector('select')!;
    sel.add(new Option('主水槽','home'));
    if(!this.ctx.world.stand.lab)sel.add(new Option('室内','room'));
    for(const [id,t] of this.ctx.world.tanks?.instances??[])sel.add(new Option(t.placement.label,id));
    sel.value=this.room?'room':this.tank?.placement.id??'home';
    this.status();
  }
}
