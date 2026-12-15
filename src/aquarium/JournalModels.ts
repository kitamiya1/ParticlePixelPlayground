import { Group } from 'three';
import type { Page } from './JournalPages';
import { StudyView } from './StudyView';
import { SCAN_PROPS } from './StudyScanProps';
import { NATURE_PHYSICS } from './StudyNature';
import type { AquariumWorld } from './AquariumWorld';
import type { SawaganiSkins } from './AquaSawagani';
import { loadKitFishKit } from './KitFish';
import { model } from './crabLab/Studio';
import { loadSpecimen, type Specimen } from './crabLab/Specimen';
import { specimenShape } from './crabLab/SpecimenRig';
import { Travel,travelProfiles } from './crabLab/SpeciesMotion';

async function swimming(id:string){
  const f=await loadKitFishKit(id,import.meta.env.BASE_URL+'creature-kit/fish/');
  const a=f.kit.createFish(id,f.lengthCm),pivot=new Group();
  a.setDetail('high');
  a.drive={speed:a.length,turnRate:0};
  a.object.scale.multiplyScalar(1/a.length);
  pivot.add(a.object);
  return {pivot,step(dt:number,t:number){
    a.drive!.speed=(1.1+.65*Math.sin(t*1.6))*a.length;
    a.drive!.turnRate=.45*Math.sin(t*1.4);
    a.update(dt);
  },dispose:()=>a.dispose()};
}

async function walking(id:string,world:AquariumWorld,skins:SawaganiSkins){
  const pivot=new Group(),motion={phase:0,control:0,amount:0};
  let m:ReturnType<typeof model>,dispose:()=>void=()=>{};
  const species=id as Specimen|'sawagani';
  if(species==='sawagani'){
    await skins.load();
    const skin=skins.real;
    if(!skin)throw Error('サワガニの標本を読めません');
    const tri=skin.mesh(false),shape=skin.shape(1,{});
    m=model({tri,shape,uv:tri.skin!.uv},skin.texture,undefined,-shape.bodyHeight,world);
  }else{
    const data=await loadSpecimen(species,true);
    const shape=specimenShape(species,data.chains,{},motion,true);
    m=model({...data,shape},data.texture,undefined,-shape.bodyHeight,world);
    dispose=()=>data.texture.dispose();
  }
  const travel=new Travel(travelProfiles[species]);
  m.pivot.scale.setScalar(.24/m.shape.radius);
  pivot.add(m.pivot);
  return {pivot,step(dt:number,t:number){
    travel.update(dt,'walk',t);
    motion.phase=t*5;
    m.step(dt,t,true,.23,.22,false,false,false,undefined,travel);
    m.mesh.rotation.y=travel.yaw;
  },dispose(){m.dispose();dispose();}};
}

// 同時に表示する標本は一つ。遅れて届いた別ページの模型は破棄する。
export class JournalModels {
  readonly canvas=document.createElement('canvas');
  private view?:StudyView;
  private ticket=0;
  private frame=0;
  private last=0;
  private drag?:{x:number;y:number};
  paused=false;
  constructor(private world:AquariumWorld,private skins:SawaganiSkins){
    const c=this.canvas;
    c.setAttribute('aria-label','立体標本　ドラッグで回転');
    c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);this.drag={x:e.clientX,y:e.clientY};};
    c.onpointermove=e=>{
      if(!this.drag||!c.hasPointerCapture(e.pointerId))return;
      this.turn((e.clientX-this.drag.x)*.014,(e.clientY-this.drag.y)*.014);
      this.drag={x:e.clientX,y:e.clientY};
    };
    c.onlostpointercapture=()=>this.drag=undefined;
    c.onwheel=e=>{e.preventDefault();this.zoom(Math.sign(-e.deltaY)*.15);};
  }
  turn(x:number,y:number){
    const v=this.view;if(!v)return;
    v.yaw+=x;
    v.pitch=Math.min(1.55,Math.max(-1.55,v.pitch+y));
    if(this.paused)v.draw(0);
  }
  zoom(amount:number){
    const v=this.view;if(!v)return;
    v.zoom=Math.max(.5,Math.min(3,v.zoom+amount));v.draw(0);
  }
  private draw=(now:number)=>{
    if(!this.view||!this.canvas.isConnected)return;
    const dt=(now-this.last)*.001;
    if(dt>=.033){
      this.view.draw(this.paused?0:Math.min(dt,.08));
      this.last=now;
    }
    this.frame=requestAnimationFrame(this.draw);
  };
  clear(){
    this.ticket++;cancelAnimationFrame(this.frame);
    this.view?.display();
    this.canvas.remove();
    this.drag=undefined;
  }
  dispose(){this.clear();this.view?.dispose();this.view=undefined;}
  async show(p:Page,host:HTMLElement){
    this.clear();
    const ticket=this.ticket;
    this.paused=false;
    host.textContent='標本を開いています…';
    try{
      const v=this.view??=new StudyView(this.canvas);
      v.walking=true;v.pitch=p.fish ? .14 : .48;v.yaw=p.fish ? 1.38 : -.43;v.zoom=1;
      if(p.crab||p.fish){
        const exhibit=p.crab?await walking(p.crab,this.world,this.skins):await swimming(p.fish);
        if(ticket!==this.ticket)return exhibit.dispose();
        v.display(exhibit);
      }else if(p.model){
        // 実物の走査から作った置き物（StudyScanProps・StudyNature）は形の表を別のチャンクで読む。
        // その物を今のフィールドに置いていない時は起動時に読まれていないので、ここで待つ（待たないと外接の楕円体になる）
        const id=p.key.replace(/^field:prop:trial-/,'');
        if(id!==p.key&&(id in SCAN_PROPS||id in NATURE_PHYSICS)){
          await (await import('./ScanMesh')).loadNatureScans();
          if(ticket!==this.ticket)return;
        }
        v.load([p.model],false);
      }
      host.replaceChildren(this.canvas);
      v.draw(.016);
      this.last=performance.now();
      this.frame=requestAnimationFrame(this.draw);
    }catch{
      if(this.ticket===ticket)host.textContent='標本を読み込めませんでした。';
    }
  }
}
