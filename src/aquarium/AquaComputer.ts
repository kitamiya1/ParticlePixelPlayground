import type { ApartmentField } from './ApartmentField';
import { mapPoint, type V3 } from './AquaField';

import type { PropSystem } from './AquaGrab';
import type { FieldPropInst } from './AquaFieldProps';
import type { PortalFrame, Visitor } from './ArchiveJournal';

type Tip={p:readonly number[];r:number;skip:unknown};
// 既存のモニター組のキーボード上面。編集後の回転、複製、倍率をそのまま使う。
export function keyboardSensors(field: ApartmentField) {
  return field.shapes.filter(s=>s.id==='home:computer').flatMap(s=>{
    const keyboard=s.pieces.find(p=>p.detail);
    if(!keyboard)return [];
    const {min,max}=keyboard.box;
    const origin=mapPoint(s.matrix,min[0],max[1],min[2]);
    const axis=(end:V3)=>{
      const v=end.map((n,i)=>n-origin[i]),length=Math.hypot(...v);
      return (p:readonly number[],r:number)=>{
        const t=((p[0]-origin[0])*v[0]+(p[2]-origin[2])*v[2])/length;
        return t>=-r && t<=length+r;
      };
    };
    const width=axis(mapPoint(s.matrix,max[0],max[1],min[2]));
    const depth=axis(mapPoint(s.matrix,min[0],max[1],max[2]));
    return [({p,r,skip}:Tip)=>!skip && Math.abs(p[1]-origin[1])<=r+.016 && width(p,r) && depth(p,r)];
  });
}

export function handheldSensors(items:readonly FieldPropInst[],props:PropSystem){
  return items.filter(o=>/^prop:trial-(handheld|pocketGame)(~|$)/.test(o.fid)).map(o=>{
    const body=props.fieldBodies.get(o.fid);
    return ({p,r,skip}:Tip)=>!skip && (body ? props.surfaceDist(body,p[0],p[1],p[2])
      : o.sd(p[0],p[1],p[2]))<=r+.016;
  });
}
interface Host {
  handheld:ReturnType<typeof handheldSensors>;
  visit:()=>Visitor;
  ready:()=>boolean;
  entered:(handheld:boolean,gate?:number)=>void;
  reward:()=>void;
  notice:(message:string)=>void;
}
export class AquaComputer {
  private memory:string|null=null;
  private readonly sensors: ReturnType<typeof keyboardSensors>;
  private touching=false;
  private panel?:HTMLDialogElement;
  get open(){return !!this.panel?.open;}

  constructor(field:ApartmentField,private readonly release:()=>void,private readonly noSave:boolean,
    private readonly clockfish:()=>boolean=()=>false,private readonly host?:Host) {
    this.sensors=keyboardSensors(field);
  }

  press(tips:readonly Tip[]) {
    const handheld=tips.some(tip=>this.host?.handheld.some(sensor=>sensor(tip)));
    const hit=handheld||tips.some(tip=>this.sensors.some(sensor=>sensor(tip)));
    const wake=hit&&!this.touching;
    this.touching=hit;
    if(!wake || this.open || this.panel || (this.host&&!this.host.ready()))return;
    this.release();
    const panel=this.panel=document.createElement('dialog');
    panel.className='aqua-computer';
    panel.setAttribute('aria-label',handheld?'携帯ゲーム機':'潮汐書庫');
    const screen:PortalFrame=document.createElement('iframe');
    screen.title=handheld?'机の中の海':'潮汐書庫';
    if(!handheld){
      panel.classList.add('archive-frame');
      if(this.host){
        const visitor=structuredClone(this.host.visit());
        const key='ppp.tidal-archive.v1.'+visitor.created;
        const persistent=!this.noSave && !visitor.record.test;
        let previous=this.memory;
        if(persistent)try{previous=localStorage.getItem(key)}catch{previous='unavailable'}
        screen.archivePort={visitor,persistent,previous,arrived:gate=>{
          if(panel.open&&this.panel===panel)this.host?.entered(false,gate);
        },commit:(raw,complete)=>{
          if(persistent){
            if(localStorage.getItem(key)!==previous)return false;
            localStorage.setItem(key,raw);
            previous=raw;
            if(complete)this.host!.reward();
          } else this.memory=raw;
          return true;
        }};
      }
    }
    screen.src=handheld?'./pc-tank.html'+(this.noSave?'?nosave':''):'./aquarium.html?archive&nosave';
    const close=document.createElement('button');
    close.textContent=handheld?'水槽探検に戻る':'住戸に戻る';
    close.onclick=()=>{
      if(screen.archivePort?.leave?.()!==false)panel.close();
    };
    panel.oncancel=e=>{e.preventDefault();close.click()};
    const receive=(e:MessageEvent)=>{
      if(!handheld || e.origin!==location.origin || e.source!==screen.contentWindow)return;
      if(e.data==='ppp-pc-exit')panel.close();
      if(e.data==='ppp-pc-ready')this.host?.entered(true);
      if(e.data==='ppp-pc-ready' && this.clockfish())screen.contentWindow?.postMessage('ppp-pc-clockfish',location.origin);
    };
    window.addEventListener('message',receive);
    panel.addEventListener('close',()=>{
      window.removeEventListener('message',receive);
      if(screen.archivePort?.warning)this.host?.notice('潮汐書庫　'+screen.archivePort.warning);
      if(screen.archivePort)screen.archivePort.leave=undefined;
      panel.remove();
      this.panel=undefined;
      this.release();
    },{once:true});
    panel.addEventListener('keydown',e=>e.stopPropagation());
    panel.append(screen,close);
    document.body.append(panel);
    panel.showModal();
    screen.focus();
  }
}
