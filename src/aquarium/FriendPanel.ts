import { SAND } from './AquariumDig';
import type { AquaFriends } from './AquaFriends';
import { closeness } from './Friendship';
import type { NpcCrab } from './AquaLineage';
import './friends.css';

type Project = (x:number,y:number,z:number)=>{x:number;y:number}|null;
function button(text:string, fn:()=>void) {
  const b=document.createElement('button');
  b.type='button';
  b.textContent=text;
  b.onclick=fn;
  return b;
}

export class FriendPanel {
  readonly toggle=button('仲間',()=>this.open(!!this.panel.hidden));
  readonly panel=document.createElement('section');
  private tag=document.createElement('div');
  visitor?: { enabled:()=>boolean; visiting:()=>boolean; toggle:()=>void };
  private selected='mate';
  private key='';
  private markUntil=0;
  private next=0;

  constructor(menu:HTMLElement, private f:AquaFriends, private lab:string, private releaseInput?:()=>void) {
    this.toggle.className='menu-btn friends';
    this.toggle.title='仲間を呼ぶ・手伝いを頼む（1）';
    this.toggle.onpointerdown=e=>e.stopPropagation();
    this.toggle.setAttribute('aria-controls','friend-panel');
    menu.prepend(this.toggle);
    this.panel.id='friend-panel';
    this.panel.hidden=true;
    this.panel.setAttribute('aria-label','仲間との過ごし方');
    this.tag.id='friend-tag';
    this.tag.hidden=true;
    document.body.append(this.panel,this.tag);
    for (const t of ['pointerdown','touchstart','wheel','contextmenu']) this.panel.addEventListener(t,e=>e.stopPropagation());
    document.addEventListener('keydown',e=>{
      if (e.key==='Escape' && this.isOpen && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        e.stopPropagation();
        this.open(false);
      }
    });
  }

  get isOpen() { return !this.panel.hidden; }

  open(show=true) {
    if (show) this.selected=this.f.preferred(this.selected)?.id??this.selected;
    if (show && !this.current()) {
      if (this.f.canSniff) this.f.sniff();
      return;
    }
    if (show && this.panel.hidden) this.releaseInput?.();
    this.panel.hidden=!show;
    this.toggle.setAttribute('aria-expanded',String(show));
    this.key='';
    if (show) this.refresh();
  }

  private current() {
    return this.f.npc(this.selected) ?? this.f.d.lineage.mate ?? this.f.d.lineage.npcs.values().next().value;
  }

  quick() {
    if(this.panel.hidden)this.selected=this.f.preferred(this.selected)?.id??this.selected;
    const n=this.current(), f=this.f;
    if (!n || !f.available) return;
    if (!f.bonds.has(n.id)) f.greet(n);
    else if (f.tasks.has(n.id)) f.order(n,'stay');
    else if (f.cargo) f.ask(n,'carry',f.cargo);
    else f.order(n,n.order==='follow'?'stay':'follow');
    this.markUntil=performance.now()+3500;
  }

  private refresh() {
    const f=this.f,n=this.current();
    if (!n) return this.open(false);
    this.selected=n.id;
    const bond=f.bonds.get(n.id), close=f.inReach(n);
    const grip=f.grip?.n===n ? f.grip : null;
    const t=f.tasks.get(n.id), cargo=f.cargo, power=f.power(n);
    const key=[n.id,this.visitor?.visiting(),this.visitor?.enabled(),...f.roster.map(c=>c.id+f.state(c)),bond && Math.floor(bond.together/60),bond?.waves,bond?.places?.at(-1),f.canSniff,
      bond?.scoops,bond?.carries,bond?.finds,close,f.near(n),f.available,grip?.held,grip?.brace,
      f.canWork(n),cargo?.id,power?.label,power?.command.revision,n.ctrl.sandHeld].join('|');
    if (this.key===key) return;
    this.key=key;
    const scroll=this.panel.scrollTop;
    const head=document.createElement('header');
    const title=document.createElement('strong');
    title.textContent=this.lab?'仲間の試し場 · 保存なし':'水槽の仲間';
    const exit=button('×',()=>this.open(false));
    exit.setAttribute('aria-label','仲間を閉じる');
    head.append(title,exit);
    this.panel.replaceChildren(head);
    const row=()=>{
      const el=document.createElement('div');
      this.panel.append(el);
      return el;
    };
    const note=(s:string)=>{
      const el=document.createElement('p');
      el.textContent=s;
      this.panel.append(el);
    };
    const select=document.createElement('select');
    select.setAttribute('aria-label','呼びかける相手');
    for (const c of f.roster) select.add(new Option(f.name(c)+' · '+(f.sameTank(c)?f.state(c):f.d.world.tanks?.at(c.x,c.y+c.radius,c.z)?.placement.label??'主水槽'),c.id));
    select.value=n.id;
    select.onchange=()=>{ this.selected=select.value; this.refresh(); };
    this.panel.append(select);
    const add=(r:HTMLElement,label:string,run:()=>void,primary=false)=>{
      const b=button(label,()=>{ this.markUntil=performance.now()+4000; run(); this.open(false); });
      if(primary)b.className='choose';
      r.append(b);
    };
    note(f.traits(n).text);
    if (!f.available) note('同じ水槽で、落ち着いたら呼んでね。');
    if (!bond) {
      note(close?'近くで鋏を振ってみよう。気が向いた時だけ、一緒に遊べるよ。':'目印を追って近づこう。となりで鋏を振ると顔なじみに。');
      const r=row();
      if (close && f.available) add(r,'鋏であいさつ',()=>f.greet(n),true);
      else add(r,'居場所を表示',()=>{this.markUntil=performance.now()+15000;},true);
    } else {
      const together=bond.together<60?'ひととき':Math.floor(bond.together/60)+'分';
      note(closeness(bond)+' · 一緒に '+together+' · 運搬 '+bond.carries+'回 · 砂 '+bond.scoops+'回');
      const r=row();
      add(r,'おいで',()=>f.order(n,'gather'));
      add(r,'ついてきて',()=>f.order(n,'follow'),true);
      add(r,t?'やめて待つ':'待って',()=>f.order(n,'stay'));
      const s=row();
      add(s,'自由に',()=>f.order(n,'free'));
      add(s,'家へ',()=>f.order(n,'home'));
      if (!t && close) add(s,'鋏を振る',()=>f.greet(n));
      if (grip) {
        const g=row();
        if (grip.held) add(g,grip.brace?'一緒に運ぶ':'押さえて',()=>{grip.brace=!grip.brace;grip.align();},true);
        add(g,'離して',()=>f.order(n,'stay'));
      } else if (f.available) {
        const a=row();
        add(a,'ここへ',()=>f.ask(n,'place'));
        add(a,'見張り',()=>f.ask(n,'guard'));
        if (f.canWork(n) && f.near(n,5)) add(a,'救助に同行',()=>f.ask(n,'rescue'));
        if(f.near(n)) add(a,'探し物',()=>f.ask(n,'seek'));
        if (!f.near(n)) note('そばに呼ぶと、運搬や探し物を頼めるよ。');
        else if (!f.canWork(n)) note('抱卵中や鋏が使えない時は力仕事はお休み。');
        else {
          const g=row();
          if (cargo && !f.grip) add(g,cargo.name+'を一緒に持つ',()=>f.ask(n,'carry',cargo),true);
          if (f.d.home()) {
            add(g,'ひとかき掘る',()=>f.ask(n,'dig'));
            if(n.ctrl.sandHeld>=SAND.minPlace) add(g,'一度盛る',()=>f.ask(n,'fill'));
            note('手持ち '+(Math.max(0,n.ctrl.sandHeld)/SAND.unit).toFixed(1)+'杯。あなたと同じ向きで、この子の前を一度だけ。');
          }
          if (f.pedal && n.practiceFloor!==undefined) add(g,'踏み板へ',()=>f.ask(n,'pedal'),true);
          if (!cargo && !this.lab.startsWith('pedal')) note('物を挟んでから頼むと一緒に運べるよ。両方にある時は右から。');
        }
        if (power && !t && f.canWork(n)) add(row(),'スイッチ · '+power.label,()=>f.switch(n,power),true);
      }
      if (f.roster.length>1) add(row(),'みんな自由に',()=>f.relax());
      const visits=bond.places?.filter(id=>f.d.tracker.visited.has(id)) ?? [];
      if (visits.length) {
        note('一緒に歩いた場所 · 目印を出す');
        const memories=row();
        for (const id of visits.slice(-3).reverse()) {
          const spot=f.d.tracker.spots.find(s=>s.id===id);
          if (spot) add(memories,spot.name,()=>{ f.trail={point:spot.c,label:spot.name,time:15}; });
        }
      }
    }
    if (this.visitor && this.visitor.enabled()) {
      const v=this.visitor, r=row();
      add(r,v.visiting()?'ザリガニを見送る':'ザリガニを呼ぶ',v.toggle);
      const a=document.createElement('a');
      a.textContent='稽古 · 保存なし';
      a.href='?encounter';
      a.target='_blank';
      a.rel='noopener';
      r.append(a);
      note('呼ぶと負傷・捕食の危険あり。結果は記録され、ザリガニは今回だけ滞在。');
    }
    if (f.canSniff) add(row(),'スナモグリと巣穴探し',()=>f.sniff());
    if (!matchMedia('(pointer:coarse)').matches) note('1  仲間を開く　2  あいさつ・同行・一緒に持つ・待機');
    if (this.lab) {
      note(this.lab==='rod'?'右の鋏で棒を挟み、一緒に持って後ろへ。':'お試しの場所を選ぶと最初から遊べます。');
      const links=row();
      for(const [label,url] of [['棒','friends=rod'],['砂','friends=sand'],['ふた','trial=workshop&start=pedal&friends=pedal'],['巻上機','trial=machines&start=lift&friends=lift']]){
        const a=document.createElement('a'); a.textContent=label; a.href='?'+url; links.append(a);
      }
    }
    this.panel.scrollTop=scroll;
  }

  draw(project:Project, yaw:number) {
    const f=this.f,n=this.current(), now=performance.now();
    const trail=f.trail;
    const hidden=!n && !f.canSniff;
    if (this.toggle.hidden!==hidden) this.toggle.hidden=hidden;
    if ((!n && !trail) || (this.panel.hidden && !trail && !f.tasks.size && now>this.markUntil &&
        (!n || f.bonds.has(n.id) || !f.inReach(n)))) {
      if (!this.panel.hidden) this.open(false);
      if (!this.tag.hidden) this.tag.hidden=true;
      if (this.toggle.classList.contains('working')) this.toggle.classList.remove('working');
      return;
    }
    if(now>=this.next) {
      this.next=now+200;
      if (!this.panel.hidden) this.refresh();
      this.toggle.classList.toggle('working',f.tasks.size>0);
    }
    const task=n && f.tasks.get(n.id),found=task?.found;
    if (!trail && (!n || (this.panel.hidden && !task && now>this.markUntil && (f.bonds.has(n.id) || !f.inReach(n))))) {
      this.tag.hidden=true;
      return;
    }
    const target=trail?.point ?? found?.p;
    const x=target?.[0] ?? n!.x, y=target?.[1] ?? n!.y+n!.radius*2, z=target?.[2] ?? n!.z;
    const q=project(x,y+.17,z),p=f.d.player;
    const off=!q||q.x<45||q.x>innerWidth-45||q.y<35||q.y>innerHeight;
    const angle=Math.atan2(x-p.x,z-p.z)-yaw;
    const arrow='↓↘→↗↑↖←↙'[(Math.round(angle*4/Math.PI)+16)%8];
    const label=(off?arrow+' ':'')+(trail?.label ?? (f.bonds.has(n!.id)?f.state(n!):f.name(n!)+' · あいさつ'));
    if(this.tag.textContent!==label)this.tag.textContent=label;
    this.tag.hidden=false;
    this.tag.style.transform='translate(-50%, -100%) translate('+(off?innerWidth*.5:q.x)+'px,'+(off?innerHeight*.76:q.y)+'px)';
  }
}
