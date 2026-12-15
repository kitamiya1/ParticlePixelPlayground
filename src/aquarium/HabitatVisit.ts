import { HOME_TANK, HABITAT_LABEL, FISH_KINDS, type Habitat } from './AquaPopulation';
import type { TankSpace, TankInstance } from './AquaTankSpace';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import type { Lineage } from './AquaLineage';
import type { HabitatCrabs } from './HabitatCrabs';
import type { CrabAbility } from './CrabAbility';
import { actions } from './CrabAbility';
import type { Prop, PropSystem } from './AquaGrab';
import type { V3 } from './AquaField';
import { beds, plants, residents, visitWorld } from './HabitatPlan';
import { age, suits, type Garden, type WorldLife } from './HabitatLife';
import './habitat.css';

type Context={
  tanks:TankSpace; world:AquariumWorld; crab:CrabController; lineage:Lineage; models:HabitatCrabs;
  visitors:()=>CrabController[];
  props:PropSystem; items:Prop[]; flags:Record<string,boolean>; water:()=>Habitat;
  observe:(key:string,action:'planted'|'harvest'|'seen'|'tended'|'visited')=>void;
  home:Garden; record:WorldLife; now:()=>number; toast:(text:string)=>void; dirty:()=>void;
  blocked:()=>string|null; allowed:()=>boolean; arrive:()=>void; release:()=>void;
  ability:()=>CrabAbility; switchTo:(id:string)=>boolean; quit:()=>Promise<boolean>;
};
type Destination=TankInstance|undefined;
const id=(t:Destination)=>t?.placement.id??HOME_TANK;
const label=(t:Destination)=>t?.placement.label??'渓流の主水槽';
const pc=(n:number)=>Math.round(n*100)+'%';
const local=(t:Destination,x:number,y:number,z:number):V3=>t?t.toLocal(x,y,z):[x,y,z];
const place=(t:Destination,x:number,y:number,z:number):V3=>t?t.toWorld(x,y,z):[x,y,z];

export function mountVisits(menu:HTMLElement,d:Context) {
  const {crab:c,tanks,lineage,flags,record}=d;
  const here=()=>tanks.at(c.x,c.y+c.radius,c.z);
  const water=(t:Destination)=>t?.placement.land?'land':t?.placement.habitat??d.water();
  const waterName=(t:Destination)=>t?.placement.land?'陸上':HABITAT_LABEL[t?.placement.habitat??d.water()];
  const destinations=[undefined,...tanks.instances.values()];
  const dialog=document.createElement('dialog');
  dialog.className='aquatic-visits';
  dialog.setAttribute('aria-label','水槽めぐり');
  document.body.append(dialog);
  const button=(parent:HTMLElement,text:string,fn:()=>void,style='')=>{
    const b=document.createElement('button');
    b.type='button'; b.textContent=text; b.className=style;
    b.onpointerdown=e=>e.stopPropagation();
    b.onclick=fn; parent.append(b); return b;
  };
  const launcher=button(menu,'水槽',open,'menu-btn');
  launcher.title='水槽めぐり';
  const special=button(menu,'',()=>d.ability().toggle(),'menu-btn');
  const bury=button(menu,'潜砂',()=>d.ability().sand(),'menu-btn');
  special.classList.add('habitat-skill'); bury.classList.add('habitat-skill');
  const text=(parent:HTMLElement,tag:string,message:string)=>{
    const el=document.createElement(tag); el.textContent=message; parent.append(el); return el;
  };
  const near=(t:Destination,p:{x:number;z:number})=>{
    const [x,,z]=local(t,c.x,c.y,c.z);
    return Math.hypot(x-p.x,z-p.z)<c.radius+1.85;
  };
  let busy=false, nextCheck=0;
  let item:Prop|undefined, companion:string|undefined;
  const nearby=(n:CrabController)=>Math.hypot(n.x-c.x,n.y-c.y,n.z-c.z)<c.radius+n.radius+2;
  // 底床の高さをローカルで調べたあと、住戸側の設備・既存個体との距離も確認。
  function landing(t:Destination,r:number,at?:V3,keep?:V3):V3|undefined {
    const w=t?.world??d.world, b=w.bounds;
    const cx=at ? at[0]*b.maxX : t ? 0 : w.spawn.x;
    const cz=at ? at[2]*b.maxZ : t ? 0 : w.spawn.z;
    for(let i=0;i<80;i++) {
      const dist=i===0?0:Math.sqrt(i)*Math.max(.45,r*.68);
      const x=cx+dist*Math.cos(i*2.4),z=cz+dist*Math.sin(i*2.4);
      if(!w.insideTank(x,z,r*1.3+.12))continue;
      const y=w.sandSurfaceBelow(x,b.topY-.1,z)+.035+Math.max(0,at?.[1]??0);
      if(y+2*r>=b.topY || y<=b.floorY) continue;
      const p=place(t,x,y,z);
      if(t && tanks.at(p[0],p[1]+r,p[2])!==t)continue;
      if(d.world.contactSolid(p[0],p[1]+r,p[2])<r*.93)continue;
      if(keep && Math.hypot(p[0]-keep[0],p[2]-keep[2])<r+c.radius+.22)continue;
      if(Math.hypot(p[0]-c.x,p[2]-c.z)<r+c.radius+.18) continue;
      if(d.visitors().some(n=>Math.hypot(p[0]-n.x,p[1]+r-n.y-n.radius,p[2]-n.z)<n.radius+r+.15))continue;
      if(lineage.blockers().some(n=>Math.hypot(p[0]-n.x,p[2]-n.z)<n.r+r+.22))continue;
      return p;
    }
  }
  function reason(t:TankInstance,i:number) {
    const [, , waters,min,max]=residents[i-1],p=t.placement;
    if(p.land || !waters.includes(p.habitat))return '水質';
    if(t.garden.temperature<min || t.garden.temperature>max)return min+'〜'+max+'℃';
    if([1,2,5].includes(i) && p.bed>1)return '砂・泥砂';
    const depth=p.bounds.waterY-p.substrate;
    if(i<=2 ? depth>1.5 : depth<(i===3?.2:i===8?4:1.5))return i<=2?'干潟の浅瀬':'水深';
    return '';
  }
  const mark=(t:TankInstance,n:number)=>'nest:'+id(t)+':'+n;
  async function encounter(t:TankInstance,manual?:number) {
    if(busy || !d.allowed())return;
    busy=true;
    try {
      const nests=manual?[{species:manual,index:0,at:[.4,0,0] as V3}]:t.placement.nests;
      const names:string[]=[];
      for (const n of nests) {
        const key=mark(t,n.index);
        if(flags[key] || reason(t,n.species))continue;
        const [species,name]=residents[n.species-1];
        await d.models.load(species);
        if(here()!==t || flags[key] || !d.allowed() || reason(t,n.species))continue;
        if(lineage.recs.length+lineage.eggs.length>=20){ d.toast('カニの一覧がいっぱいです'); break; }
        const m=d.models.make(species), r=m.shape(m.scale,{}).radius;
        const p=landing(t,r,n.at);
        if(!p) { d.toast(name+'が入る空間がありません'); continue; }
        lineage.addFounder(...p,t.placement.yaw,d.now(),{species,name});
        d.observe('life:'+species,'seen');
        flags[key]=true;
        names.push(name);
        d.dirty();
      }
      if(names.length)d.toast(names.join('・')+'と出会った。「カニ」で交代できます');
    } catch(e) {
      console.error(e);
      d.toast('カニを読み込めません。もう一度訪ねてください');
    } finally {
      busy=false;
      if(dialog.open && manual)render();
    }
  }
  function go(t:Destination) {
    const reason=d.blocked();
    if(reason || !d.allowed()) return render(reason??'今は移動できません');
    const p=landing(t,c.radius);
    if(!p)return render('この体が入る足場がありません。小柄な仲間で試してみよう');
    if(item && (item.held || !d.props.props.includes(item) || Math.hypot(c.x-item.p[0],c.y-item.p[1],c.z-item.p[2])>c.radius+2))
      return render('荷物から離れました。もう一度選んでください');
    const guest=companion ? lineage.npcs.get(companion) : undefined;
    const next=guest && landing(t,guest.radius,[-.28,0,.15],p);
    if(guest && (!next || !nearby(guest.ctrl) || guest.assist || guest.assistingRescue))return render('仲間と一緒に移れる足場がありません');
    const cargo=item && landing(t,Math.hypot(...item.semi),[.27,0,.15],p);
    if(item && (!cargo || next && guest && Math.hypot(cargo[0]-next[0],cargo[2]-next[2])<guest.radius+Math.hypot(...item.semi)))
      return render('荷物を置く空間がありません');
    dialog.close();
    tanks.finishMeasures();
    c.teleport(p[0],p[2],p[1]);
    if(guest && next) guest.moveHome(...next);
    companion=undefined;
    if(item && cargo) {
      cargo[1]+=Math.hypot(...item.semi);
      d.props.place(item,cargo,item.q);
    }
    item=undefined;
    d.arrive();
    d.observe('tank:'+id(t),'visited');
    flags['visited:'+id(t)]=true;
    d.dirty();
    d.toast(label(t)+'　'+waterName(t));
    previous=undefined;
    if(t && !busy) {previous=t;void encounter(t);}
  }
  function render(message='') {
    const t=here(), g=t?.garden??d.home, w=water(t), p=t?.placement;
    dialog.replaceChildren();
    const head=text(dialog,'header','水槽めぐり');
    button(head,'閉じる',()=>dialog.close());
    if(message)text(dialog,'aside',message);
    const columns=text(dialog,'div','');
    const panel=text(columns,'section','');
    text(panel,'h2',label(t));
    if(t && p){
      text(panel,'p',[waterName(t),g.temperature+'℃',beds[p.bed],...(p.land?[]:['流速 '+g.flow.toFixed(2)])].join('　'));
      const line=text(panel,'nav','');
      const adjust=(fn:()=>void)=>{fn();t.adjust();
        d.observe('tank:'+id(t),'tended');
        for(const kind of new Set(t.life.fish.filter(f=>!f.debug&&!f.eat&&t.life.fishActive(f)).map(f=>t.life.fishKind(f))))
          d.observe('life:'+kind,'tended');
        if(t.life.shrimpOn&&t.life.shrimp.some(s=>!s.eat&&!s.debug&&age(g,s)>0))d.observe('life:shrimp','tended');
        d.dirty();render();previous=undefined;};
      button(line,g.light?'灯りを消す':'灯りをつける',()=>adjust(()=>g.light=!g.light));
      for(const diff of [-1,1])button(line,diff>0?'＋1℃':'−1℃',()=>adjust(()=>g.temperature=Math.max(6,Math.min(32,g.temperature+diff))));
      if(t.world.currents.sources.has('circulation'))button(line,'流れを変える',()=>adjust(()=>g.flow=[.15,.6,1.2,0].find(v=>v>g.flow)??0));
      const fish=t.life.fish.filter(f=>t.life.fishActive(f)&&!f.eat);
      const shrimp=t.life.shrimp.filter(s=>!s.eat&&age(g,s)>0);
      if(fish.length) text(panel,'p',FISH_KINDS[t.life.fishKind(fish[0])].name+'　'+fish.length+'匹');
      if(shrimp.length)text(panel,'p','エビ '+shrimp.length+'匹　誕生 '+g.born+'　魚の餌に '+g.eaten+(t.life.shrimp.length>3?'　次の孵化 '+pc(g.brood):''));
      if(p.land && p.snail)text(panel,'p','ミスジマイマイは薄暗い時間によく動く');
      for(const n of p.nests) {
        const [,name,,,,hint]=residents[n.species-1], missing=reason(t,n.species);
        text(panel,'p',flags[mark(t,n.index)]?name+'　'+hint:missing?name+'の出会い条件　'+missing:'気配がする…');
      }
      if(!p.nests.length && !p.land && !flags[mark(t,0)]) {
        residents.forEach(([,name],i)=>{ if(!reason(t,i+1))button(panel,name+'を迎える',()=>void encounter(t,i+1)); });
      }
    } else text(panel,'p','水槽を行き来し、出会った仲間は「カニ」から交代できます。');
    const group=text(panel,'nav','');
    for(const [key,n] of lineage.npcs) if(tanks.at(n.x,n.y+n.radius,n.z)===t) {
      const r=lineage.rec(key)!;
      button(group,r.name+'に交代',()=>{ dialog.close();d.switchTo(key); });
      if(nearby(n.ctrl) && !n.assist && !n.assistingRescue && n.mode!=='shy')
        button(group,companion===key?'同行をやめる':r.name+'と行く',()=>{
          companion=companion===key?undefined:key;render();
        },companion===key?'chosen':'');
    }
    text(panel,'h3','株分けと移植　'+record.bag.length+' / 12');
    const nearest=g.patches.filter(a=>near(t,a)).sort((a,b)=>b.size-a.size)[0];
    if(nearest){
      const b=button(panel,plants[nearest.kind]+'を摘む　'+pc(nearest.size),()=>{
        if(record.bag.length>=12)return render('先に苗を植えてください');
        d.observe('crop:'+nearest.kind,'harvest'); nearest.size=.22; record.bag.push({kind:nearest.kind,water:w}); d.dirty();render();
      });
      b.disabled=nearest.size<.65;
    } else text(panel,'p',g.patches.length?'株のそばで開くと、65%以上育った株を摘めます。':'別の水槽から苗を持ち帰って植えられます。');
    for(const kind of new Set(record.bag.map(k=>k.kind))) {
      button(panel,plants[kind]+'を植える ×'+record.bag.filter(k=>k.kind===kind).length,()=>{
        if(!suits(kind,w))return render('別の水質や陸地で育つ苗です');
        if(g.patches.length>=12)return render('この場所には12株まで植えられます');
        const [x,y,z]=local(t,c.x,c.y,c.z), world=t?.world??d.world;
        if(!world.insideTank(x,z,.65) || !c.grounded || Math.abs(y-world.sandSurfaceBelow(x,world.bounds.topY,z))>.22 ||
          g.patches.some(a=>Math.hypot(x-a.x,z-a.z)<.65))return render('底床の空いた場所に立ってください');
        const [cut]=record.bag.splice(record.bag.findIndex(k=>k.kind===kind),1);
        g.patches.push({...cut,x,z,size:.26}); d.observe('crop:'+cut.kind,'planted'); d.dirty();render();
      });
    }
    const routes=text(columns,'section','');
    text(routes,'h3','移動先');
    const loose=d.items.find(o=>!o.held && !o.fixed && Math.hypot(c.x-o.p[0],c.y-o.p[1],c.z-o.p[2])<=c.radius+2);
    if(loose) button(routes,item?'荷物を外す':loose.name+'も運ぶ',()=>{item=item?undefined:loose;render();},item?'chosen':'');
    const grid=text(routes,'article','');
    for(const dest of destinations) {
      const b=button(grid,label(dest),()=>go(dest),t===dest?'chosen':'');
      b.disabled=t===dest && (!!t || c.region==='tank');
      text(b,'small',waterName(dest)+(b.disabled?' ・ 現在地':dest && !flags['visited:'+id(dest)]?' ・ 未訪問':''));
    }
    text(routes,'p','空いた鋏で移動。貝殻や積み木は近くで選ぶと一緒に運べます。');
    if(visitWorld)button(routes,'保存してタイトルへ',async()=>{
      if(await d.quit()) location.assign('?title'); else render('保存できません。セーブ画面で確認してください。');
    });
  }
  function open() {
    if(!d.allowed() || dialog.open)return;
    d.release();item=undefined;companion=undefined;render();dialog.showModal();
  }
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('pointerdown',e=>e.stopPropagation());
  let previous:Destination;
  function update(dt:number) {
    const a=d.ability();
    special.hidden=a.id==='sawagani';
    bury.hidden=!a.canBury;
    if(special.textContent!==actions[a.id])special.textContent=actions[a.id];
    special.classList.toggle('on',a.active); bury.classList.toggle('on',a.bury);
    if(special.title!==a.note) special.title=bury.title=a.note;
    if((nextCheck-=dt)>0 || !d.allowed())return;
    nextCheck=.4;
    const t=here();
    if(!busy && t!==previous) {
      previous=t;
      if(t) {
        flags['visited:'+id(t)]=true;
        void encounter(t);
      }
    }
  }
  special.hidden=bury.hidden=true;
  function visitWith(guest:CrabController,index:number,edit:boolean) {
    if (index<0) {
      const tank=tanks.at(guest.x,guest.y+guest.radius,guest.z);
      if (!edit || !tank) return '共同作業の許可を受けて、別の水槽の中で使えます';
      const g=tank.garden;
      if (index===-1) g.light=!g.light;
      else if (index===-2 || index===-3) g.temperature=Math.max(6,Math.min(32,g.temperature+(index===-2?1:-1)));
      else return '';
      tank.adjust();
      d.dirty();
      return label(tank)+'　'+g.temperature+'℃ ・ 灯り '+(g.light?'ON':'OFF');
    }
    if (index>=destinations.length) return '';
    const t=destinations[index], p=landing(t,guest.radius);
    if (!p) return 'この体が入る足場がありません';
    tanks.finishMeasures();
    guest.teleport(p[0],p[2],p[1]);
    guest.region=d.world.regionAt(guest.x,guest.y+guest.radius,guest.z);
    return label(t)+'　'+waterName(t);
  }
  return {update,open,get paused(){return dialog.open;}, visitWith,
    routes:destinations.map(t=>label(t).slice(0,30)+' ・ '+waterName(t))};
}
