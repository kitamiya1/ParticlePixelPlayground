import { HOME_TANK, HABITAT_LABEL, FISH_KINDS, type Habitat } from './AquaPopulation';
import type { TankSpace, TankInstance } from './AquaTankSpace';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import { animalName, type HabitatFerry, type Passenger } from './HabitatFerry';
import { ENCOUNTERS, markTrail, meet, workLabel, type Encounter } from './AquaHeritage';
import type { AquaFriends } from './AquaFriends';
import type { AquaLife } from './AquaLife';
import type { Lineage } from './AquaLineage';
import type { HabitatCrabs } from './HabitatCrabs';
import type { CrabAbility } from './CrabAbility';
import { actions } from './CrabAbility';
import type { Prop, PropSystem } from './AquaGrab';
import type { V3 } from './AquaField';
import { beds, plants, residents, visitWorld } from './HabitatPlan';
import { KIT_PLANTS, care, kitDef, plantKey } from './KitPlantDefs';
import { age, suits, bedCount, carriedPlants, type Patch, type Garden, type WorldLife } from './HabitatLife';
import './habitat.css';

type Context={
  friends:AquaFriends; life:AquaLife; ferry:HabitatFerry; graze:(gain:number)=>void;
  tanks:TankSpace; world:AquariumWorld; crab:CrabController; lineage:Lineage; models:HabitatCrabs;
  visitors:()=>CrabController[];
  props:PropSystem; items:Prop[]; flags:Record<string,boolean>; water:()=>Habitat;
  observe:(key:string,action:'planted'|'harvest'|'seen'|'tended'|'visited')=>void;
  sow:(patch:Patch,t:Destination)=>void;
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
  const near=(t:Destination,p:Patch)=>{
    if(carriedPlants.has(p))return false;
    const [x,y,z]=local(t,c.x,c.y,c.z);
    if(Math.hypot(x-p.x,z-p.z)>=c.radius+1.85)return false;
    const w=t?.world??d.world;
    return Math.abs(y-(p.y??w.sandSurfaceBelow(p.x,w.bounds.topY,p.z)))<1.85+c.radius;
  };
  let busy=false, nextCheck=0;
  let item:Prop|undefined, companion:string|undefined, passenger:Passenger|undefined;
  function catchable(t:Destination) {
    if(d.blocked() || !(c.digLeft||c.digRight) || (!t && c.region!=='tank'))return [];
    const candidates=d.ferry.nearby(id(t),local(t,c.x,c.y+c.radius,c.z),c.radius+1.05);
    // 遊泳脚を持つ同行者にも、実際に近くの獲物を追い込んでもらえる。
    const n=companion && d.friends.npc(companion);
    if(n && d.friends.bonds.has(n.id) && d.friends.canWork(n) && n.rearSupport>0 && (n.species?.id==='swimmer'||n.ctrl.bodyGrowth.paddle))
      candidates.push(...d.ferry.nearby(id(t),local(t,n.x,n.y+n.radius,n.z),n.radius+1.6));
    return candidates;
  }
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
  const assigned=(v:Encounter)=>destinations.find(t=>t && ENCOUNTERS[(t.placement.visitor??0)-1]===v);
  const known=(v:Encounter)=>lineage.rec(v.id) || lineage.dead.some(r=>r.id===v.id);
  function welcome(v:Encounter,spot:string,t?:TankInstance) {
    if(known(v) || assigned(v)!==t || lineage.active.test)return;
    if(lineage.recs.length+lineage.eggs.length>=20)return '生存個体と卵が20匹で満員です';
    const at=t?.placement.visitorAt;
    const radius=lineage.guestRadius(v);
    // まず視界の前方、斜面や洞窟では同じ高さの開いた足場を探す。
    let p:V3|undefined;
    if(!t) for(let i=0;i<36;i++) {
      const a=c.heading+i*2.4,r=c.radius+radius+.24+Math.floor(i/12)*.46;
      const x=c.x+r*Math.sin(a),z=c.z+r*Math.cos(a);
      if(!d.world.insideTank(x,z,radius+.12))continue;
      const y=d.world.contactSurfaceBelow(x,c.y+radius+.5,z)+.03;
      if(!Number.isFinite(y) || Math.abs(y-c.y)>1.5 || d.world.contactSolid(x,y+radius,z)<radius*.92)continue;
      if(lineage.blockers().some(b=>Math.hypot(x-b.x,y+radius-b.y,z-b.z)<b.r+radius))continue;
      if(d.visitors().some(b=>Math.hypot(x-b.x,y-b.y,z-b.z)<b.radius+radius))continue;
      p=[x,y,z];break;
    }
    if(t)p=landing(t,radius,at);
    if(!p)return '近くに足場がありません。広い所で「水槽」から呼べます';
    meet(lineage.heritage,lineage.activeId,spot,v);
    lineage.addFounder(...p,c.heading+Math.PI,d.now(),undefined,v);
    d.observe('life:'+v.species,'seen');
    d.dirty();
    return v.name+'が来た。'+v.hint+' 「仲間」であいさつしてみよう';
  }
  function discover(spot:string) {
    const v=ENCOUNTERS.find(e=>e.places.includes(spot));
    if(!v || assigned(v) || known(v))return;
    const message=welcome(v,spot);
    if(message){
      if(!known(v) && meet(lineage.heritage,lineage.activeId,spot,v))d.dirty();
      d.toast(message);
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
      const v=ENCOUNTERS[(t.placement.visitor??0)-1];
      if(v && !manual) {
        const note=welcome(v,'tank:'+id(t),t);
        if(note)d.toast(note);
      }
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
  // 同じ環境を整えた人が任意で同種の成体に出会える。一種一度、孵化の余地を残す。
  function findPeer(t:TankInstance,i:number) {
    const [species,name]=residents[i];
    const key='peer:'+species;
    if(t!==here() || !d.allowed() || flags[key] || lineage.active.species!==species || reason(t,i+1))return;
    if(lineage.recs.length+lineage.eggs.length>=19)return render('次の世代のために空きを残します');
    const m=d.models.make(species);
    const [x,,z]=local(t,c.x,c.y,c.z);
    const p=landing(t,m.shape(m.scale,{}).radius,[x/t.world.bounds.maxX,0,z/t.world.bounds.maxZ]);
    if(!p)return render('もう一匹が暮らせる広さの水槽で探そう');
    lineage.addFounder(...p,c.heading+Math.PI,d.now(),{species,name:name+'の隣人',adult:true});
    flags[key]=true;d.dirty();render('近くで同じ種類の成体と出会いました。仲間からあいさつできます');
  }
  function go(t:Destination) {
    const reason=d.blocked();
    if(reason || !d.allowed()) return render(reason??'今は移動できません');
    const p=landing(t,c.radius);
    if(!p)return render('この体が入る足場がありません。小柄な仲間で試してみよう');
    if(item && (item.held || !d.props.props.includes(item) || Math.hypot(c.x-item.p[0],c.y-item.p[1],c.z-item.p[2])>c.radius+2))
      return render('荷物から離れました。もう一度選んでください');
    const guest=companion ? d.friends.npc(companion) : undefined;
    if(companion && (!guest || tanks.at(guest.x,guest.y+guest.radius,guest.z)!==here()))return render('仲間と合流してから移動しよう');
    const next=guest && landing(t,guest.radius,[-.28,0,.15],p);
    if(guest && (!next || !nearby(guest.ctrl) || guest.assist || guest.assistingRescue))return render('仲間と一緒に移れる足場がありません');
    const cargo=item && landing(t,Math.hypot(...item.semi),[.27,0,.15],p);
    if(item && (!cargo || next && guest && Math.hypot(cargo[0]-next[0],cargo[2]-next[2])<guest.radius+Math.hypot(...item.semi)))
      return render('荷物を置く空間がありません');
    const animal=passenger;
    if(animal) {
      const from=here();
      if(!catchable(from).some(a=>a.animal===animal.animal))return render('生き物が離れました。近くで捕まえ直してください');
      const why=d.ferry.transfer(record.moves??=[],animal,id(from),id(t),local(t,...p));
      if(why)return render(why);
      d.observe(animal.kind==='fish'?'life:medaka':'life:shrimp','tended');
      passenger=undefined;
    }
    dialog.close();
    tanks.finishMeasures();
    c.teleport(p[0],p[2],p[1]);
    if(guest && next) {
      if(d.friends.tasks.get(guest.id)?.role==='garden')d.friends.order(guest,'stay');
      guest.moveHome(...next);
    }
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
    d.toast(label(t)+'　'+waterName(t)+(animal?'　'+animalName(animal)+'を放しました':''));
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
      const nursery=t.life.population.preySlots.shrimp.includes(3);
      if(shrimp.length || nursery)text(panel,'p','エビ '+shrimp.length+'匹　誕生 '+g.born+'　魚の餌に '+g.eaten+(nursery?'　次の孵化 '+pc(g.brood):''));
      if(nursery && shrimp.filter(s=>age(g,s)===1).length<2)text(panel,'p','親エビが2匹そろうと茂った株で子育てできます。別の水槽から連れてこよう。');
      if(p.land && p.snail)text(panel,'p','ミスジマイマイは薄暗い時間によく動く');
      for(const n of p.nests) {
        const [,name,,,,hint]=residents[n.species-1], missing=reason(t,n.species);
        text(panel,'p',flags[mark(t,n.index)]?name+'　'+hint:missing?name+'の出会い条件　'+missing:'気配がする…');
      }
      if(!p.nests.length && !p.land && !flags[mark(t,0)]) {
        residents.forEach(([,name],i)=>{ if(!reason(t,i+1))button(panel,name+'を迎える',()=>void encounter(t,i+1)); });
      }
    } else text(panel,'p','水槽を行き来し、出会った仲間は「カニ」から交代できます。');
    if(!t && c.region==='tank')for(const m of lineage.heritage.meetings) {
      const v=ENCOUNTERS.find(v=>v.id===m.visitor);
      if(v && !known(v) && !assigned(v))button(panel,v.name+'を呼ぶ',()=>render(welcome(v,m.spot)));
    }
    if(t && lineage.active.species && !flags['peer:'+lineage.active.species]) {
      const i=residents.findIndex(r=>r[0]===lineage.active.species);
      const why=reason(t,i+1);
      if(why)text(panel,'p','同種の隣人を探す条件　'+why);
      else button(panel,residents[i][1]+'の隣人を探す',()=>findPeer(t,i));
    }
    const group=text(panel,'nav','');
    for(const n of d.friends.roster) if(tanks.at(n.x,n.y+n.radius,n.z)===t) {
      const key=n.id,name=d.friends.name(n);
      if(key!=='mate')button(group,name+'に交代',()=>{ dialog.close();d.switchTo(key); });
      if(!d.friends.bonds.has(key) && d.friends.inReach(n))
        button(group,name+'にあいさつ',()=>{d.friends.greet(n);render();});
      if(nearby(n.ctrl) && !n.assist && !n.assistingRescue && n.mode!=='shy')
        button(group,companion===key?'同行をやめる':name+'と行く',()=>{
          companion=companion===key?undefined:key;render();
        },companion===key?'chosen':'');
    }
    if(g.patches.length)for(const n of d.friends.roster) {
      if(!d.friends.bonds.has(n.id) || tanks.at(n.x,n.y+n.radius,n.z)!==t)continue;
      const name=d.friends.name(n);
      if(d.friends.tasks.get(n.id)?.role==='garden') {
        button(group,name+'の世話を終える',()=>{d.friends.order(n,'free');render();});
        continue;
      }
      if(!d.friends.near(n) || !d.friends.canWork(n) || d.friends.tasks.has(n.id))continue;
      const [x,,z]=local(t,n.x,n.y,n.z);
      if(g.patches.some(a=>Math.hypot(a.x-x,a.z-z)<2))
        button(group,name+'に世話を頼む',()=>{
          const ok=d.friends.tendGarden(n,g,x,z);
          render(ok?'近くの株を育て、稚エビを守ります。待機や同行で交代できます':'そばに寄って頼んでください');
        });
    }
    text(panel,'h3','株分けと移植　'+record.bag.length+' / 12');
    // 正式配置には手を加えず、持っていない種類だけ一株から始められる。
    const available=(id:string)=>!record.bag.some(p=>p.kit===id) &&
      !destinations.some(t=>(t?.garden??d.home).patches.some(p=>p.kit===id));
    const starters=KIT_PLANTS.filter(p=>available(p.id));
    if(starters.length){
      const details=text(panel,'details','');
      text(details,'summary','初めての水草を選ぶ');
      const select=document.createElement('select');
      select.setAttribute('aria-label','水草の苗');
      for(const p of starters)select.add(new Option(p.label,p.id));
      details.append(select);
      const guide=text(details,'p','');
      const describe=()=>{
        const def=kitDef(select.value)!;
        guide.textContent='草丈 '+def.cm[1]+' cm。'+care(def)+' 65%育ったら株分けできます。';
      };
      select.onchange=describe;describe();
      button(details,'苗を受け取る',()=>{
        const def=kitDef(select.value);
        if(!def||!d.allowed()||!available(def.id))return render();
        if(record.bag.length>=12)return render('先に苗を植えてください');
        record.bag.push({kind:1,kit:def.id,water:'fresh'});
        d.dirty();render(def.label+'の苗を受け取りました。淡水槽で植えたい場所に立ち、「植える」を選ぼう。');
      });
    }
    const size=(p:Patch)=>Math.min(p.size,p.cut??1);
    const nearbyPlants=g.patches.filter(a=>near(t,a)).sort((a,b)=>size(b)-size(a));
    const shown=new Set<string>();
    for(const plant of nearbyPlants){
      const key=plantKey(plant);
      if(shown.has(key))continue;
      shown.add(key);
      const def=kitDef(plant.kit), label=def?.label??plants[plant.kind];
      const ready=()=>here()===t && g.patches.includes(plant) && near(t,plant) && size(plant)>=.65 && d.allowed() && !d.blocked();
      const b=button(panel,label+'を摘む　'+pc(size(plant)),()=>{
        if(!ready())return render('株のそばで鋏を空け、育つのを待とう');
        if(record.bag.length>=12)return render('先に苗を植えてください');
        if(def&&w!=='fresh')return render('この株の苗は淡水で育てよう');
        d.observe(key,'harvest');
        plant.size=.22;
        record.bag.push({kind:plant.kind,water:w,...(def?{kit:def.id}:{})});
        d.dirty();render();
      });
      b.disabled=size(plant)<.65;
      if(size(plant)>=.65 && (plant.kind===1||plant.kind===3))
        button(panel,(def?label+'の':'')+'若葉を食べる ＋15',()=>{
          if(!ready() || !(c.digLeft||c.digRight))return render('そばで鋏を空けてから食べよう');
          plant.size=.22;d.graze(15);d.dirty();render('若葉を食べた。育ち方は「個体記録」で確認できます');
        });
    }
    if(!nearbyPlants.length)text(panel,'p',g.patches.length?'株のそばで開くと、65%以上育った株を摘めます。':'別の水槽から苗を持ち帰って植えられます。');
    for(const key of new Set(record.bag.map(plantKey))){
      const matches=record.bag.filter(k=>plantKey(k)===key),{kind,kit}=matches[0],def=kitDef(kit);
      button(panel,(def?.label??plants[kind])+'を植える ×'+matches.length,()=>{
        const index=record.bag.findIndex(k=>plantKey(k)===key);
        if(here()!==t || !d.allowed() || index<0)return render();
        if(!suits(kind,w))return render('別の水質や陸地で育つ苗です');
        if(bedCount(g)>=12)return render('この場所には12株まで植えられます');
        const [x,y,z]=local(t,c.x,c.y,c.z), world=t?.world??d.world;
        const floor=def?world.surfaceBelow(x,y+.16,z):world.sandSurfaceBelow(x,world.bounds.topY,z);
        if(def){
          const material=world.surfaceMaterial(x,floor,z);
          if(floor>world.bounds.waterY-.22 || (material!=='sand' && !(def.epiphyte && (material==='rock'||material==='wood'))))
            return render(def.epiphyte?'水中の砂・岩・流木に立ってください':'水中の砂の上に立ってください');
        }
        if(!world.insideTank(x,z,.65)||!c.grounded||Math.abs(y-floor)>.22 ||
          g.patches.some(a=>Math.hypot(x-a.x,z-a.z)<.65))return render('底床の空いた場所に立ってください');
        const [cut]=record.bag.splice(index,1);
        const patch:Patch={...cut,x,z,size:.26,...(def?{y:floor}:{})};
        g.patches.push(patch);
        if(def)d.sow(patch,t);
        markTrail(lineage.heritage,lineage.activeId,t?'tank:'+id(t):'','planted',c,.26);
        d.observe(key,'planted'); d.dirty();render();
      });
    }
    const routes=text(columns,'section','');
    text(routes,'h3','移動先');
    const loose=d.items.find(o=>!o.held && !o.fixed && Math.hypot(c.x-o.p[0],c.y-o.p[1],c.z-o.p[2])<=c.radius+2);
    if(loose) button(routes,item?'荷物を外す':loose.name+'も運ぶ',()=>{item=item?undefined:loose;render();},item?'chosen':'');
    if(!t?.placement.land){
      const animals=catchable(t);
      if(passenger)button(routes,animalName(passenger)+'を逃がす',()=>{passenger=undefined;render();},'chosen');
      else for(const kind of ['shrimp','fish'] as const){
        const a=animals.find(p=>p.kind===kind);
        if(a)button(routes,animalName(a)+'をすくって運ぶ',()=>{passenger=a;render();});
      }
      const hereMoves=record.moves?.filter(m=>m.to===id(t))??[];
      if(hereMoves.length)text(routes,'p','引っ越してきた仲間　'+hereMoves.map(m=>(m.kind==='fish'?'メダカ':'エビ')+'（'+label(tanks.instances.get(m.from))+'から）').join('、'));
    }
    if(!lineage.active.species && !lineage.heritage.meetings.length)text(routes,'p','一族の出会い　主水槽の流木の下や水草の森で、特徴の違うカニを探してみよう。');
    const ancestors=lineage.ancestors(lineage.activeId);
    const traces=lineage.heritage.trails.filter(a=>a.volume>=.015 && ancestors.has(a.by)).reverse();
    const trailTank=(a:typeof traces[number])=>a.spot.startsWith('tank:')?a.spot.slice(5):HOME_TANK;
    const grid=text(routes,'article','');
    for(const dest of destinations) {
      const b=button(grid,label(dest),()=>go(dest),t===dest?'chosen':'');
      b.disabled=t===dest && (!!t || c.region==='tank');
      const legacy=traces.some(a=>trailTank(a)===id(dest) && !a.followed.includes(lineage.activeId));
      text(b,'small',waterName(dest)+(legacy?' ・ 先祖の跡':'')+(b.disabled?' ・ 現在地':dest && !flags['visited:'+id(dest)]?' ・ 未訪問':''));
    }
    text(routes,'p',passenger?'移動先で放します。閉じると元の群れに戻ります。':'空いた鋏でメダカや親エビのそばへ。遊泳脚の仲間と行くとその子の近くでもすくえます。貝殻や積み木も運べます。');
    if(g.patches.length)text(routes,'p','株のそばであいさつした仲間に世話を頼めます。砂仕事が得意な子は株を早く育て、慎重な子は稚エビを長く守ります。');
    const localTrails=traces.filter(a=>trailTank(a)===id(t)).sort((a,b)=>Number(a.followed.includes(lineage.activeId))-Number(b.followed.includes(lineage.activeId)));
    if(localTrails.length) {
      text(routes,'h3','先祖の跡をたどる');
      const marks=text(routes,'nav','');
      for(const a of localTrails.slice(0,4)) {
        const name=(lineage.nameOf(a.by)??'先祖')+'の'+workLabel(a);
        button(marks,name+'　'+Math.round(Math.hypot(a.x-c.x,a.y-c.y,a.z-c.z))+' m',()=>{
          d.friends.trail={point:[a.x,a.y,a.z],label:name,time:30};
          dialog.close();
        });
      }
      text(routes,'p','30秒間、当時の場所を示します。今は形が変わっていることもあります。');
    }
    if(visitWorld)button(routes,'保存してタイトルへ',async()=>{
      if(await d.quit()) location.assign('?title'); else render('保存できません。セーブ画面で確認してください。');
    });
  }
  function open() {
    if(!d.allowed() || dialog.open)return;
    d.release();item=undefined;companion=undefined;passenger=undefined;render();dialog.showModal();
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
  return {update,open,discover,dialog,get paused(){return dialog.open;}, visitWith,
    routes:destinations.map(t=>label(t).slice(0,30)+' ・ '+waterName(t))};
}
