import { MATERIALS, type Fabric, type FlexBody } from './AquaFlex';
import { fabrics, makeFlex, quantities } from './AquaFlexField';
import type { FlexSystem } from './AquaFlexSystem';
import type { CrabController } from './CrabController';
import type { PlantField } from './AquaPlants';

/** 生成は通常セーブから隔離された明るい検証場だけ。比較中は値を個体別に保つ。 */
export class FlexBoard {
  private seq=0;
  private multiple=false;
  private readonly defaults=new WeakMap<FlexBody,FlexBody['mat']>();
  private selected?:FlexBody;
  private host?:HTMLElement;
  private line?:HTMLElement;
  private notice='';
  constructor(private system:FlexSystem,private crab:CrabController,private plants:PlantField,private visit:()=>void){}
  spawn(kind:Fabric){
    const c=this.crab,sys=this.system;
    if(!sys.world.stand.lab || !fabrics.includes(kind)) return;
    if(this.seq>=32 && [...sys.bodies.keys()].filter(id=>id.startsWith('lab:')).length>=32){
      this.notice='生成物を片付けてから追加してください。'; this.tick(); return;
    }
    if(!this.multiple) {
      if(!this.clean()) return;
    }
    const m=MATERIALS[kind],d=c.radius+(m.form==='line'?.11:.52);
    const x=c.x+Math.sin(c.heading)*d,z=c.z+Math.cos(c.heading)*d;
    let y=sys.world.groundAt(x,z)+(kind==='curtain'?.99:.25);
    for(const other of sys.bodies.values()) if(other.id.startsWith('lab:') &&
      x>other.box.min[0]-1.2 && x<other.box.max[0]+1.2 && z>other.box.min[2]-1.2 && z<other.box.max[2]+1.2)
      y=Math.max(y,other.box.max[1]+(kind==='curtain'?.75:.24));
    const b=makeFlex(kind,'lab:'+ ++this.seq,{t:[x,y,z],r:[0,c.heading*180/Math.PI,0],s:[1,1,1]});
    this.selected=sys.add(b); this.notice='';
    if(this.host) this.mount(this.host);
    return b;
  }
  private clean(){
    this.notice='';
    for(const b of this.system.bodies.values()) if(b.id.startsWith('lab:')){
      if(b.held || b.pins.some(p=>p.body?.held)) this.notice='挟んでいる物は残しました。';
      else this.system.remove(b);
    }
    if(this.host) this.mount(this.host);
    return !this.notice;
  }
  mount(el:HTMLElement){
    this.host=el;
    const sys=this.system,lab=sys.world.stand.lab;
    const items=[...sys.bodies.values()];
    if(!this.selected || !items.includes(this.selected)) this.selected=items[0];
    const b=this.selected;
    el.innerHTML='<p class="db-note">'+(lab?'カニの前に出します。左右の鋏で端や中央を挟み、持ち上げたり引いたりできます。'
      :'ここでの調整は比較用です。保存する値はフィールドの物性で指定します。 <a href="./aquarium.html?trial=lab&dev&flex=tube" target="_blank" rel="noopener">明るい検証場を開く</a>')+'</p>';
    const bar=()=>{
      const row=document.createElement('div'); row.className='db-bar'; el.append(row); return row;
    };
    const button=(row:HTMLElement,text:string,fn:()=>void)=>{
      const btn=document.createElement('button'); btn.textContent=text; btn.onclick=fn; row.append(btn);
    };
    const mode=bar();
    button(mode,sys.enabled?'柔軟物の物理を停止':'柔軟物の物理を再開',()=>{
      this.notice=sys.setEnabled(!sys.enabled)?'':'挟んでいる物を離してから停止してください。';
      this.mount(el);
    });
    if(lab){
      button(mode,this.multiple?'複数追加中 → 単体に戻す':'単体入替中 → 複数追加へ',()=>{
        if(this.multiple && items.some(item=>item!==b && (item.held || item.pins.some(p=>p.body?.held)))) {
          this.notice='ほかの物を離してから単体に戻してください。'; this.tick(); return;
        }
        this.notice='';
        this.multiple=!this.multiple;
        if(!this.multiple) for(const item of items) if(item!==b && item.id.startsWith('lab:')) sys.remove(item);
        this.mount(el);
      });
      for(const [form,name] of [['line','線'],['sheet','面'],['pad','圧縮']] as const){
        const row=bar(); row.textContent=name;
        for(const k of fabrics) if(MATERIALS[k].form===form) button(row,MATERIALS[k].name,()=>this.spawn(k));
      }
      const row=bar();
      button(row,'水草・茎と葉',()=>{
        if(!this.plants.n){ location.href='./aquarium.html?trial=lab&dev&flex=plant'; return; }
        this.visit();
      });
      button(row,'生成物を片付ける',()=>this.clean());
      if(b?.rows===1) button(row,b.pins.length?'小石を外す':'端に小石を結ぶ',()=>{
        this.notice=sys.toggleWeight(b)?'':'物理を再開し、把持やほかの線との接続を解除してください。';
        this.mount(el);
      });
      const controls=bar();
      for(const [k,name] of [['stiffness','水草の硬さ'],['resistance','水の抵抗']] as const){
        const slider=document.createElement('input');
        slider.type='range'; slider.min='.25'; slider.max='2'; slider.step='.05'; slider.value=String(this.plants[k]);
        slider.oninput=()=>{this.plants[k]=Number(slider.value);};
        controls.append(name,slider);
      }
    }
    this.line=document.createElement('p'); this.line.className='db-note'; el.append(this.line); this.tick();
    if(!b) return;
    const row=bar(),select=document.createElement('select');
    for(const item of items) select.add(new Option(item.label+' ・ '+item.id,item.id,false,b===item));
    select.onchange=()=>{ this.selected=sys.bodies.get(select.value); this.mount(el); };
    row.append('比較対象 ',select);
    const defaults=this.defaults.get(b) ?? {...b.mat};
    this.defaults.set(b,defaults);
    for(const [key,label,min,max] of quantities) {
      if(key==='recovery' && b.layers===1) continue;
      if((key==='radiusLimit'||key==='memory') && b.rows!==1) continue;
      const r=bar(),input=document.createElement('input'),out=document.createElement('output');
      input.type='range'; input.min=String(min); input.max=String(max); input.step='.01';
      input.value=String(b.mat[key]); out.value=input.value;
      input.oninput=()=>{ b.mat[key]=Number(input.value); out.value=input.value; b.wake(); };
      r.append(label,input,out);
    }
    button(row,'調整前に戻す',()=>{ Object.assign(b.mat,defaults); b.wake(); this.mount(el); });
  }
  tick(){
    if(!this.line) return;
    const s=this.system.stats,b=this.selected;
    let sleeping=0;
    for(const body of this.system.bodies.values()) if(body.sleeping) sleeping++;
    const count=this.system.bodies.size;
    this.line.textContent=this.notice+(this.system.enabled?' 物理 ON ':' 物理 OFF ')+count+' 個・'+s.nodes+
      ' 節点・活動 '+(this.system.enabled?count-sleeping:0)+' 個・休止 '+sleeping+
      ' 個 ｜ 物理 '+s.physics.toFixed(2)+' ms / 刻み・形状更新 '+s.draw.toFixed(2)+' ms / 描画'+
      (b?' ｜ 固定点の最大荷重 '+b.tension.toFixed(2)+(b.held?'・把持中':''):'');
  }
}
