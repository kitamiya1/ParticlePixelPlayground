import type { HermitLife } from './AquaHermit';
import type { TenagaLife } from './AquaTenaga';
import { Vector3, type Camera } from 'three';
import { FIELD_REG, effXf, hiddenField, editOf, pivotOf, xfBox, xfMatrix, type BoxLike, type V3 } from './AquaField';
import type { FieldJournal, Mark } from './AquaJournal';
import type { AquaLife } from './AquaLife';
import type { TankInstance, TankSpace } from './AquaTankSpace';
import { plantKey } from './KitPlantDefs';
import { carriedPlants, type Garden } from './HabitatLife';
import type { CrabController } from './CrabController';
import type { AquariumWorld } from './AquariumWorld';
import type { BottomFishLife } from './AquaBottomFish';
import type { FreshLife } from './AquaFresh';
import type { FrogLife } from './AquaFrog';
import type { NewtLife } from './AquaNewt';
import type { PlantField } from './AquaPlants';
import type { Lineage } from './AquaLineage';
import type { Prop, PropSystem } from './AquaGrab';
import type { DiscoveryTracker } from './AquariumSpots';
import type { WormSystem } from './AquaWorm';

type Walk={
  camera:Camera; crab:CrabController; world:AquariumWorld; tanks:TankSpace; life:AquaLife;
  bottomLife:BottomFishLife; fresh:FreshLife; frogs:FrogLife; newts:NewtLife; tenagas:TenagaLife; hermits:HermitLife; worms:WormSystem;
  plantField:PlantField; lineage:Lineage; props:PropSystem; tracker:DiscoveryTracker; homeGarden:Garden;
  foe:{present:boolean;x:number;y:number;z:number};
};
type Point={x:number;y:number;z:number};
export function propKey(p:Prop){
  const id=p.id.split('~')[0];
  if(p.field)return 'field:'+id;
  if(p.kind==='weed')return 'crop:1';
  return 'item:'+p.kind;
}

// 家具などは共通登録の実配置から一度だけ近傍索引を作る。原型や非表示品を数えない。
function surroundings(props:PropSystem){
  const cells=new Map<string,{key:string;box:BoxLike}[]>();
  for(const e of FIELD_REG.values()){
    if(e.catalogOnly||hiddenField(e.id)||editOf(e.id)?.deleted||props.fieldBodies.has(e.id))continue;
    if(!/^(home:|prop:)/.test(e.id)&&!['rock','wood'].includes(e.kind))continue;
    if(e.id.startsWith('home:')&&/wall|ceiling|floor|trim|baseboard/i.test(e.id))continue;
    const box=e.liveBox?.()??xfBox(e.box,xfMatrix(effXf(e.id),pivotOf(e)));
    const key=['rock','wood'].includes(e.kind)?'item:'+e.kind:'field:'+e.id.split('~')[0];
    const {min,max}=box;
    if(max[0]-min[0]>100||max[2]-min[2]>100)continue;
    for(let i=Math.floor((min[0]-3)/8);i<=Math.floor((max[0]+3)/8);i++)
      for(let k=Math.floor((min[2]-3)/8);k<=Math.floor((max[2]+3)/8);k++){
        const cell=i+','+k;
        if(!cells.has(cell))cells.set(cell,[]);
        cells.get(cell)!.push({key,box});
      }
  }
  return cells;
}

export function journalWalk(j:FieldJournal,d:Walk){
  const {crab:c,world,tanks,tracker,lineage,plantField,props}=d;
  const bins=surroundings(props),v=new Vector3();
  let last='',timer=0,watch=new Map<string,number>();
  // 画角の中心に残った種類だけを観察。群れの数で時間を加算しない。
  const here=new Map<string,number>();
  const births=new Map([...tanks.instances.values()].map(t=>[t,t.garden.born]));
  const near=(key:string,x:number,y:number,z:number,action?:Mark)=>{
    if(Math.abs(x-c.x)>4||Math.abs(z-c.z)>4||Math.hypot(x-c.x,y-c.y-c.radius,z-c.z)>4)return;
    v.set(x,y,z).project(d.camera);
    if(Math.abs(v.x)>1||Math.abs(v.y)>1||Math.abs(v.z)>1)return;
    // 岩や底床の向こう、隣の部屋のものを発見しない。
    const dx=x-c.x,dy=y-c.y-c.radius,dz=z-c.z;
    for(const t of [.25,.5,.75]){
      if(world.contactSolid(c.x+dx*t,c.y+c.radius+dy*t,c.z+dz*t)<-.025)return;
    }
    j.note(key,'seen');
    if(action)j.note(key,action);
    if(Math.abs(v.x)<.63&&Math.abs(v.y)<.72&&c.speed<.4){
      const time=(watch.get(key)??0)+.4;
      here.set(key,time);
      if(time>=2)j.note(key,'watched');
    }
  };
  function aquatic(l:AquaLife,t?:TankInstance){
    const look=(key:string,p:Point,action?:Mark)=>{
      const a:V3=t?t.toWorld(p.x,p.y,p.z):[p.x,p.y,p.z];
      near('life:'+key,...a,action);
    };
    for(const f of l.fish)if(!f.debug&&!f.eat&&l.fishActive(f)&&(f.out??1)>.05&&(f.burrow??0)<.95){
      look(t?.previewFish?.id.slice(5)??l.fishKind(f),f,(f.puff??0)>.5?'puff':(f.burrow??0)>.2?'hiding':f.act==='forage'?'feeding':undefined);
    }
    if(l.shrimpOn)for(const s of l.shrimp){
      const age=l.shrimpAge?.(s)??1;
      if(!s.eat&&!s.debug&&age>0)look('shrimp',s,age<1?'young':undefined);
    }
    const w=t?.world??world;
    for(const a of (t?.garden??d.homeGarden).patches){
      if(carriedPlants.has(a))continue;
      const y=(a.y??w.sandSurfaceBelow(a.x,w.bounds.topY,a.z))+.15;
      const p:V3=t?t.toWorld(a.x,y,a.z):[a.x,y,a.z];
      near(plantKey(a),...p);
    }
  }
  let lastTank:TankInstance|undefined;
  return (dt:number)=>{
    if((timer-=dt)>0)return;
    timer=.4;
    if(!j.writable){watch.clear();lastTank=undefined;return;}
    const r=lineage.active,t=tanks.at(c.x,c.y+c.radius,c.z);
    const zone=t?.placement.id??c.region;
    if(last!==r.id+'@'+zone){watch.clear();lastTank=undefined;last=r.id+'@'+zone;}
    here.clear();
    j.note('life:'+(r.species??'sawagani'),'home');
    j.progress(r);
    if(t||!['room','stand'].includes(c.region)){
      j.note('tank:'+(t?.placement.id??'home'),'visited');
      if(t){
        // 不在中に生まれた子を、戻ってきた個体の手柄にはしない。
        if(lastTank===t&&t.garden.born>(births.get(t)??0)){
          j.note('life:shrimp','born');
          j.note('tank:'+t.placement.id,'born');
        }
        births.set(t,t.garden.born);
      }
      if(t||c.region==='tank')aquatic(t?.life??d.life,t);
    }else if(c.region==='room'&&c.grounded){
      const room=world.stand.apartment.roomAt(c.x,c.y,c.z);
      if(room){j.note('room:'+room,'visited');j.award('OUTSIDE');}
    }
    lastTank=t;
    const spot=tracker.current;
    if(!t&&spot&&tracker.visited.has(spot.id)){
      if(spot.kind==='hidden')j.secret(spot.id,r);else j.note('spot:'+spot.id,'visited');
    }
    if(!t&&c.region==='tank'){
      for(const f of d.bottomLife.fish)if(!f.debug&&d.bottomLife.active(f)&&f.state!=='burrow')near('life:'+f.kind,f.x,f.y,f.z);
      for(const f of d.newts.animals)if(!f.debug&&d.newts.active(f))near('life:newt',f.x,f.y,f.z);
      for(const f of d.frogs.animals)if(!f.debug&&d.frogs.active(f))near('life:frog',f.x,f.y,f.z);
      for(const f of d.tenagas.animals)if(!f.debug&&d.tenagas.active(f))near('life:tenaga',f.x,f.y,f.z);
      for(const f of d.hermits.animals)if(!f.debug&&d.hermits.active(f))near('life:hermit',f.x,f.y,f.z);
      for(const list of [d.fresh.larvae,d.fresh.mayflies,d.fresh.snails,d.fresh.planaria])
        for(const f of list)if(!f.debug&&d.fresh.active(f)&&!f.eat&&f.state!=='hidden')near('life:'+f.kind,f.x,f.y,f.z);
      if(d.foe.present)near('life:crayfish',d.foe.x,d.foe.y,d.foe.z);
      for(const w of d.worms.worms)if(!w.absent&&w.life!=='dead'&&w.exposedCount)near('life:gokai',...w.p);
      const tab=plantField.table;
      plantField.nearby(c.x,c.y,c.z,i=>!plantField.kit.has(i)&&near('plant:'+tab.kind[i],tab.root[i*3],tab.root[i*3+1]+.15,tab.root[i*3+2]));
    }
    for(const [id,n] of lineage.npcs){
      const rec=lineage.rec(id);
      if(rec&&!rec.test)near('life:'+(rec.species??'sawagani'),n.ctrl.x,n.ctrl.y+n.ctrl.radius,n.ctrl.z);
    }
    for(const p of props.props)if(!p.eating&&p.left>0&&!['corpse','limb'].includes(p.kind))near(propKey(p),...p.p);
    for(const {key,box} of bins.get(Math.floor(c.x/8)+','+Math.floor(c.z/8))??[]){
      const fit=(a:number,i:number)=>Math.min(box.max[i],Math.max(box.min[i],a));
      const x=fit(c.x,0),y=fit(c.y+c.radius,1),z=fit(c.z,2);
      if(Math.hypot(x-c.x,y-c.y-c.radius,z-c.z)<2.9)near(key,x,y,z);
    }
    watch=new Map(here);
  };
}
