import type { ApartmentField } from './ApartmentField';
import { mapPoint, type V3 } from './AquaField';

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

export class AquaComputer {
  private readonly sensors: ReturnType<typeof keyboardSensors>;
  private touching=false;
  private panel?:HTMLDialogElement;
  get open(){return !!this.panel?.open;}

  constructor(field:ApartmentField,private readonly release:()=>void,private readonly noSave:boolean,
    private readonly clockfish:()=>boolean=()=>false) {
    this.sensors=keyboardSensors(field);
  }

  press(tips:readonly Tip[]) {
    const hit=tips.some(tip=>this.sensors.some(sensor=>sensor(tip)));
    const wake=hit&&!this.touching;
    this.touching=hit;
    if(!wake || this.open || this.panel)return;
    this.release();
    const panel=this.panel=document.createElement('dialog');
    panel.className='aqua-computer';
    panel.setAttribute('aria-label','寝室のパソコン');
    const screen=document.createElement('iframe');
    screen.title='机の中の海';
    screen.src='./pc-tank.html'+(this.noSave?'?nosave':'');
    const close=document.createElement('button');
    close.textContent='水槽探検に戻る';
    close.onclick=()=>panel.close();
    const receive=(e:MessageEvent)=>{
      if(e.origin!==location.origin || e.source!==screen.contentWindow)return;
      if(e.data==='ppp-pc-exit')panel.close();
      if(e.data==='ppp-pc-ready' && this.clockfish())screen.contentWindow?.postMessage('ppp-pc-clockfish',location.origin);
    };
    window.addEventListener('message',receive);
    panel.addEventListener('close',()=>{
      window.removeEventListener('message',receive);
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
