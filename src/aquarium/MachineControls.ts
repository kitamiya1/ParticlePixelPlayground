import { benchMode } from './MachineBench';
import { kind } from './MachineParts';
import type { MachineSystem, Operator, Choice } from './MachineSystem';
import type { V3 } from './AquaGrab';
import './machines.css';

export class MachineControls {
  private panel=document.createElement('div');
  private dot=document.createElement('i');
  private text=document.createElement('span');
  private use=document.createElement('button');
  private next=document.createElement('button');
  private selected?:Choice;
  private cyclic=false;
  private choices:Choice[]=[];
  private message='';
  private until=0;
  private dirty=true;
  private last='';
  private trial:boolean;
  constructor(private system:MachineSystem,trial:boolean,private actor:()=>Operator,private enabled:()=>boolean,
      private feedback:(p:V3,joined:boolean)=>void){
    this.trial=trial;
    this.panel.className='machine-controls';
    this.dot.className='machine-dot';
    this.panel.hidden=this.dot.hidden=true;
    for(const b of [this.next,this.use]){
      b.type='button';
      b.onpointerdown=e=>e.stopPropagation();
      b.onclick=e=>{e.stopPropagation();this.act(b===this.next)};
    }
    this.panel.append(this.text,this.use,this.next);
    document.body.append(this.panel,this.dot);
    if(trial){
      const menu=document.createElement('details');
      menu.ontoggle=()=>{this.panel.style.visibility=menu.open?'hidden':''};
      menu.className='workshop-menu';
      menu.innerHTML='<summary>工作机　場所を選ぶ</summary><p>部品を挟んで近づけ、輪の位置で固定。挟み直すと外せます。集中で両手を別々に動かせます。</p>';
      for(const [key,title] of [['car','模型車に電池を付ける'],['ride','車に乗って試運転'],['loose','ばらの部品で自由工作'],['lift','滑車で荷台を運ぶ'],['raft','水槽でいかだに乗る']]){
        const link=document.createElement('a');
        link.href='?trial=machines&start='+key+(new URLSearchParams(location.search).get('coop')==='host'?'&coop=host':'');
        link.textContent=title;
        if(benchMode===key)link.setAttribute('aria-current','page');
        menu.append(link);
      }
      const note=document.createElement('small');
      note.textContent='選ぶと初期状態に戻ります。通常のセーブには影響しません。';
      menu.append(note);
      document.body.append(menu);
    }
  }
  act(next=false){
    if(!this.enabled()||!this.selected||this.panel.hidden)return false;
    if(next){
      if(this.choices.length<2)return false;
      this.selected=this.choices[(this.choices.indexOf(this.selected)+1)%this.choices.length];
      this.cyclic=true;
    }else{
      const {command,at,label}=this.selected;
      const ok=this.system.apply(this.actor(),command);
      if(ok)this.feedback(at,command.action==='join');
      this.message=ok?(command.action==='join'?'固定した。鋏を開いて置く':label):'位置を変えるか、次の候補へ';
      this.until=performance.now()+1350;
      this.selected=undefined;this.cyclic=false;
    }
    this.dirty=true;
    return true;
  }
  draw(project:(p:V3)=>{x:number;y:number}|null,pad:boolean,touch:boolean){
    if(!this.enabled()){
      this.panel.hidden=this.dot.hidden=true;
      this.selected=undefined;
      return;
    }
    const actor=this.actor(), now=performance.now();
    const key=actor.hands.map(p=>p?.id).join('/')+':'+this.system.revision;
    if(this.dirty||key!==this.last||now>=this.refresh){
      this.refresh=now+100;
      if(key!==this.last)this.cyclic=false;
      this.last=key;this.dirty=false;
      this.choices=this.system.choices(actor);
      const prev=this.selected?.command;
      this.selected=(this.cyclic&&prev?this.choices.find(({command:c})=>c.item===prev.item&&c.target===prev.target&&c.slot===prev.slot&&c.action===prev.action):null)??this.choices[0];
      const pick=this.selected;
      const hand=actor.hands.find(p=>p&&this.system.items.includes(p));
      const part=this.system.items.find(p=>p.id===pick?.command.item);
      const g=part&&this.system.group(part);
      const power=g&&this.system.power(g);
      const prefix=pad?'Y　':touch?'':'U　', next=pad?'R3':touch?'次へ':'O 次へ';
      this.use.hidden=this.next.hidden=!pick;
      this.next.hidden=this.choices.length<2;
      this.next.textContent=next;
      if(pick)this.use.textContent=prefix+pick.label;
      let hint='';
      if(this.trial){
        const grip=pad?'RT':touch?'右の鋏':'E';
        hint=benchMode==='raft'?'中空フロートの上を歩いてみよう':benchMode==='lift'?'「巻く」で荷台を上げる':benchMode==='loose'?
          grip+' で部品を挟んで、取り付け先へ':grip+' で手前の電池を挟む';
      }
      if(hand)hint=hand.name.split('（')[0]+(pick?'':'を持って相手に近づく');
      else if(power){
        hint=power.missing?power.missing+'が必要':(power.direction===0?'停止中':power.direction>0?'正転中':'逆転中')+'　'+g!.parts.length+'点';
        if(g!.wheels.length && !power.missing)hint=power.direction?'左右で操舵':'前進を長押しで登る';
      }else if(this.trial&&benchMode==='car'&&this.system.items.some(p=>kind(p.id)==='cell'&&this.system.links.has(p)))hint='車体に登ってスイッチを操作';
      this.text.textContent=now<this.until?this.message:hint;
      this.panel.hidden=!pick&&!this.text.textContent;
    }
    const point=this.selected&&project(this.selected.at);
    this.dot.hidden=!point;
    if(point)this.dot.style.transform='translate('+point.x+'px,'+point.y+'px)';
  }
  private refresh=0;
}
