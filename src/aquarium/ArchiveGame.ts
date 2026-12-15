import type { V3 } from './AquaField';
import type { MachineSystem } from './MachineSystem';
import { PROP_TUNE } from './AquaGrab';
import type { AquariumRenderer } from './AquariumRenderer';
import type { CrabController } from './CrabController';
import type { AquaCamera } from './AquaCamera';
import type { ArchiveJournal } from './ArchiveJournal';
import type { SaveData } from './AquaSave';
import { CRAB_TUNE } from './CrabController';
import { chimes, collect, distance, gates, inkCount, inks, names, pulse, seal } from './ArchiveMap';
import { ArchiveView } from './ArchiveView';
import './archive.css';

export class ArchiveGame {
  private view:ArchiveView;
  private root=document.createElement('section');
  private title=document.createElement('strong');
  private hint=document.createElement('span');
  private chart=document.createElement('canvas');
  private legend=document.createElement('div');
  private chartTime=0;
  private note=document.createElement('small');
  private warpButton=document.createElement('button');
  private message='';
  private remaining=0;
  private countdown=4;
  private carves=0;
  private tide=0;
  private last=0;
  private cooldown=0;
  constructor(readonly journal:ArchiveJournal,view:AquariumRenderer,private crab:CrabController,
    private camera:AquaCamera,private gather:()=>SaveData,private occupied:()=>boolean,
    private hand:()=>readonly number[]|null,private cue:()=>void){
    this.view=new ArchiveView(view);
    // 本編とは別の実行環境。下降は本編の衝突解決・接地処理に任せる。
    CRAB_TUNE.gAir=8;
    this.root.className='archive-guide';
    const beam=document.createElement('button');
    beam.textContent='光を送る B';
    beam.onclick=this.beam;
    this.warpButton.onclick=this.warp;
    const map=document.createElement('button');
    map.textContent='海図';
    map.onclick=()=>{this.legend.hidden=!this.legend.hidden;this.chartTime=0};
    this.chart.width=300;
    this.chart.height=166;
    this.chart.setAttribute('aria-label','金の点は光墨、輪は目的地、白い矢印は今の視点');
    this.legend.hidden=true;
    this.legend.append(this.chart,'金の点は光墨。港の輪を起動するとジャンプ長押しで飛行。砂庭の記憶を戻すと、盛った砂で空中に橋を伸ばせます。');
    this.root.append(this.title,this.note,this.hint,beam,this.warpButton,map,this.legend);
    this.root.onpointerdown=e=>e.stopPropagation();
    document.body.append(this.root);
    if(journal.port){
      journal.port.arrived?.();
      journal.port.leave=()=>{
        if(this.occupied()){
          this.tell('持ち物を置いてから住戸へ戻ろう');
          window.focus();
          return false;
        }
        this.save();
        return true;
      };
      window.addEventListener('pagehide',()=>this.save());
      document.addEventListener('visibilitychange',()=>{if(document.hidden)this.save()});
    }
  }
  private pos():V3{return [this.crab.x,this.crab.y,this.crab.z]}
  private tell(text:string){
    this.message=text;
    this.remaining=2.6;
    this.hint.textContent=text;
  }
  private save(){
    this.journal.save(this.gather);
    this.countdown=5;
  }
  // 書庫の磁石をシャーシにつなぐと潮に沿って浮沈。重量、把持、衝突は共通の剛体で解決する。
  floatDeck(dt:number,machines:MachineSystem){
    if(dt<=0)return;
    this.tide+=dt;
    for(const {parts,body} of machines.groups.values()){
      if(body.held || !parts.some(p=>p.id==='prop:kit-magnet') || !parts.some(p=>p.id==='prop:kit-deck'))continue;
      const level=4.9-1.55*Math.cos(this.tide*.9);
      const force=PROP_TUNE.gAir*body.baseMass + (level-body.p[1])*4-body.v[1]*2;
      body.wake();
      body.v[1]+=dt*Math.max(0,Math.min(force,12))/body.mass;
    }
  }
  lift(dt:number,on:boolean){
    const c=this.crab;
    if(!on||!(this.journal.state.awake&1)||c.climbing||c.submerged>.5||c.grounded)return;
    const cap=Math.min(5,(15-c.y)*3);
    c.vy=Math.min(cap,c.vy+dt*25);
  }
  beam=()=>{
    if(this.cooldown>0)return;
    const origin=this.hand();
    if(!origin)return this.tell('光を送るには、空いたハサミが必要です');
    const previous=this.journal.state.awake;
    const {at,text}=pulse(this.journal.state,this.pos());
    const change=this.journal.state.awake&~previous;
    if(change)this.journal.port?.arrived?.(Math.floor(Math.log2(change)));
    this.view.beam(origin,at);
    this.tell(text);
    this.cooldown=.38;
    this.cue();
    this.save();
  };
  private next(){
    for(let i=1;i<=4;i++){
      const n=(i+this.last)%4;
      if((this.journal.state.awake&(1<<n))&&distance(this.pos(),gates[n])>2.5)return n;
    }
    return -1;
  }
  warp=()=>{
    if(this.occupied())return this.tell('持ち物を置いてから転送しよう');
    const i=this.next();
    if(i<0)return this.tell('離れた場所にある起動済みの輪へ転送できます');
    const [x,y,z]=gates[i];
    this.crab.teleport(x,z,y+.42);
    this.last=i;
    this.camera.frameSubject(this.crab,4.3,.34);
    this.tell(names[i]+'に到着');
    this.cue();
  };
  private drawChart(p:V3){
    const ctx=this.chart.getContext('2d');
    if(!ctx)return;
    const s=this.journal.state;
    ctx.fillStyle='#0c1733';
    ctx.fillRect(0,0,300,166);
    const x=(q:V3)=>150+q[0]*5.6,z=(q:V3)=>80+q[2]*5.2;
    ctx.fillStyle='#293d61';
    for(let u=-20;u<=20;u+=2)for(let v=-12;v<=12;v+=2)ctx.fillRect(x([u,0,v]),z([u,0,v]),1,1);
    ctx.font='11px sans-serif';
    ctx.textAlign='center';
    gates.forEach((q,i)=>{
      ctx.fillStyle=ctx.strokeStyle=['#6bffe3','#ffbc8b','#d8afff','#fff1c9'][i];
      ctx.beginPath();
      ctx.arc(x(q),z(q),6,0,Math.PI*2);
      if(s.awake&(1<<i))ctx.fill();
      else ctx.stroke();
      ctx.fillText(names[i],x(q),z(q)+(i===3?-10:21));
    });
    ctx.fillStyle='#ffd17b';
    inks.forEach((q,i)=>{if(!(s.ink&(1<<i)))ctx.fillRect(x(q)-2,z(q)-2,4,4)});
    ctx.save();
    ctx.translate(x(p),z(p));
    ctx.rotate(-this.camera.yaw);
    ctx.beginPath();
    ctx.moveTo(0,-9);ctx.lineTo(-6,6);ctx.lineTo(0,3);ctx.lineTo(6,6);ctx.closePath();
    ctx.strokeStyle='#071426';ctx.stroke();
    ctx.fillStyle='white';ctx.fill();
    ctx.restore();
  }
  private guide(p:V3){
    const s=this.journal.state;
    const aim=(q:V3,label:string)=>{
      const dx=q[0]-p[0],dz=q[2]-p[2];
      const a=Math.atan2(-dx,-dz)-this.camera.yaw;
      const arrow='↑↖←↙↓↘→↗'[(Math.round(a*4/Math.PI)%8+8)%8];
      return arrow+' '+label+(q[1]-p[1]>1.3?'　ジャンプ長押しで上昇':'');
    };
    if(!(s.awake&1)){
      if(inkCount(s)<2)return aim(inks.find((_,i)=>!(s.ink&(1<<i)))!,'金色の光墨をあと '+(2-inkCount(s))+' 粒拾う');
      return aim(gates[0],'水色の輪に近づいて光を送る');
    }
    if(s.awake===15){
      const left=inks.filter((_,i)=>!(s.ink&(1<<i))).sort((a,b)=>distance(a,p)-distance(b,p));
      return left.length?aim(left[0],'残りの光墨で時刻魚を育てる'):'全ての光墨を復元。環の主と空を泳ごう';
    }
    if(distance(p,[4,3.25,7])<3)return '磁石を挟み、板に U で固定すると浮上。O で位置選択';
    if(!(s.awake&4) && (p[0]>6||s.awake&2)){
      if(s.melody<3)return aim(chimes[s.melody],'月の書架　結晶が '+(s.melody+1)+' 個の灯に光を送る');
      return aim(gates[2],'紫の輪に光を送る');
    }
    if(!(s.awake&2)){
      if(!s.unearthed)return aim(seal,'琥珀の砂庭　金の渦で掘る F');
      return aim(gates[1],'橙の輪に光を送る');
    }
    return aim(gates[3],'空の天球儀に光を送る');
  }
  step(dt:number,carves:number){
    if(dt<=0)return;
    this.cooldown-=dt;
    this.remaining-=dt;
    const p=this.pos(),s=this.journal.state;
    if(collect(s,p)){
      this.cue();
      this.countdown=.5;
    }
    if(!s.unearthed && carves>this.carves && distance(p,seal)<1.86){
      s.unearthed=true;
      this.tell('埋もれた記憶を発見。橙の輪に光を送ろう');
      this.cue();
      this.countdown=.5;
    }
    this.carves=carves;
    if((s.awake&2)&&!this.crab.abilities.sandBridge){
      this.crab.abilities={...this.crab.abilities,sandBridge:true};
    }
    if(!this.legend.hidden && (this.chartTime-=dt)<=0){
      this.drawChart(p);
      this.chartTime=.1;
    }
    this.view.step(dt,s,p);
    if((this.countdown-=dt)<=0)this.save();
    const next=this.next();
    const put=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text};
    put(this.title,'潮汐書庫　'+gates.filter((_,i)=>s.awake&(1<<i)).length+' / 4　光墨 '+inkCount(s)+' / '+inks.length);
    put(this.note,this.journal.note);
    put(this.hint,this.remaining>0?this.message:this.guide(p));
    this.warpButton.hidden=next<0;
    if(next>=0)put(this.warpButton,'転送・'+names[next]+' N');
  }
}
