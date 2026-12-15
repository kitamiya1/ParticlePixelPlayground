// 配置比較時のみ読み込む。試作の大きさ・骨格・接触点で操作感を比較する。
import { FIELD_TRIAL, SCHOOL_WATER, mapPoint, type V3 } from './AquaField';
import { defineFieldProp } from './AquaFieldProps';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import type { CrabDimensions } from './AquaCrabBody';
import { machineStart } from './MachineBench';
import { socket } from './AquaPlugs';
import { housePoint } from './aquaConst';
import { planPoint } from './ApartmentPlan';
import { itemParts } from './StudyObjects';
import { studyCrab } from './StudyCrabs';
import { studyById } from './StudyCatalog';
import type { AquariumWorld } from './AquariumWorld';
import type { TankSpace } from './AquaTankSpace';
import { withCellScale } from '../render/pixelmesh/MeshBuild';

const supplies = [
  ['glue',2.811,1.765,0x5587be],['thread',2.744,1.766,0xd16b51],['capsule',2.703,1.864,0xff916a],
  ['book',2.712,2.036,0x4c608a],['tower',2.967,1.812,0x344658],['mouse',2.548,2.006,0xd5c6b5],
] as const;

function registerDesk() {
  for(const [id,x,z,color] of supplies) {
    const row=studyById('home','home:'+id)!;
    const parts=itemParts(id);
    // 標本室と同じ形。机上では外形の SDF を共通の静的配置登録に渡す。
    const origin=housePoint(planPoint(x,.72+(id==='capsule' ? .024 : 0),z));
    const bound=(side:'min'|'max')=>origin.map((v,i)=>v+mm*Math[side](...parts.map(p=>p.box[side][i]))) as V3;
    const box={min:bound('min'),max:bound('max')};
    defineFieldProp({
      id:'prop:trial-'+id,label:row.label,ops:{create:true,dup:true,del:true,rot:[true,true,true],scale:[true,true,true]},cat:'置き物',parent:'home:desk',
      note:'机の配置比較用。位置と接触を確認するため、プレイ中は固定。',
      attrs:[{key:'color',label:'色',kind:'color',def:color}],
      shape: a=>({box,color:a('color') as number,solid:true,sd:(x,y,z)=>{
        const u=(x-origin[0])/mm,v=(y-origin[1])/mm,w=(z-origin[2])/mm;
        let nearest=Infinity;
        for(const p of parts) nearest=Math.min(nearest,p.sdf(u,v,w));
        return nearest*mm;
      }}),
    });
  }
}

export function prepareTrial() {
  if(FIELD_TRIAL==='desk') registerDesk();
  const shoal=FIELD_TRIAL==='shoal';
  const id=shoal ? ({fresh:'sawagani',brackish:'fiddler',marine:'swimmer'} as const)[SCHOOL_WATER]
    : FIELD_TRIAL==='nursery'||FIELD_TRIAL==='household'||FIELD_TRIAL==='machines'||FIELD_TRIAL==='workshop'?'sawagani':FIELD_TRIAL==='desk'?'redhand':FIELD_TRIAL==='reef'?'swimmer':'fiddler';
  const candidate=shoal ? studyById('home',new URLSearchParams(location.search).get('fish')??'home:tetra') : undefined;
  const row=studyById('home','home:'+id)!;
  const m=row.morph;
  const profile:CrabDimensions=m?.dimensions??{};
  const keys=Object.keys(profile) as (keyof CrabDimensions)[];
  return {
    label:row.label,
    workshopMenu(tip:string){
      const menu=document.createElement('details');
      menu.className='workshop-menu';
      const title=document.createElement('summary');
      menu.append(title);
      const current=new URLSearchParams(location.search).get('start')||'tin';
      title.textContent='道具の試し場';
      for(const [key,label] of [['tin','筆箱と留め金'],['door','ひも付き収納扉'],['pedal','踏み板とろ材'],
        ['plug','電源タップ'],['hose','掃除スポイト'],['box','隔離箱'],['drawer','三段引き出し']]){
        const link=document.createElement('a');
        link.href='?trial=workshop&start='+key;
        link.textContent=label;
        if(current===key){
          title.textContent='試し場　'+label;
          link.setAttribute('aria-current','page');
        }
        menu.append(link);
      }
      const hint=document.createElement('p');
      hint.textContent=tip;
      title.after(hint);
      const note=document.createElement('small');
      note.textContent='場所を選ぶと最初から。通常セーブは変わりません。';
      menu.append(note);
      document.body.append(menu);
    },
    fish:candidate?.school && candidate.habitat?.includes(SCHOOL_WATER) ? candidate : undefined,
    mm:row.mm,
    scale:row.scale,
    mesh:m?withCellScale(1,()=>studyCrab(m,false).tri):undefined,
    dimensions(base:CrabDimensions): CrabDimensions {
      const d={...base};
      for(const key of keys)d[key]=(base[key]??1)*profile[key]!;
      return d;
    },
    start(world:AquariumWorld,tanks:TankSpace):V3|undefined {
      if(FIELD_TRIAL==='machines')return machineStart;
      if(FIELD_TRIAL==='workshop'){
        const start=new URLSearchParams(location.search).get('start');
        if(start==='hose')return [-4.73,world.contactSurfaceBelow(-4.73,5.4,-2.57)+.04,-2.57];
        if(start==='plug'){
          const [x,y,z]=socket(2);
          return [x+.64,y-.18,z];
        }
        if(start==='pedal')return [-31,-11.97,-.15];
        if(start==='box')return [-23,-11.97,5.1];
        if(start==='door')return [-36.62,-11.97,-.92];
        if(start==='drawer')return [-31.12,-12+765*mm,18.32];
        return [-23.25,-11.97,-1.66];
      }
      if (FIELD_TRIAL === 'household') {
        // 操作比較の開始位置だけを切り替える。以後は同じ物理で自力移動。
        const start=new URLSearchParams(location.search).get('start');
        if(start==='floor')return [-19.85,-11.98,-11];
        return [-13.5,world.contactSurfaceBelow(-13.5,5,-7.75)+.45,-7.75];
      }
      if(FIELD_TRIAL==='desk'){
        const desk=world.stand.apartment.shapes.find(s=>s.fid==='home:desk');
        if(!desk)return;
        return mapPoint(desk.matrix,...planPoint(1.9,.728,2.036));
      }
      const tank=tanks.instances.get('comparison');
      if(!tank)return;
      // 上端の中央には照明があるため、外枠より内側から底床を探す。
      const y=tank.world.contactSurfaceBelow(0,tank.placement.bounds.topY-.7,0);
      return tank.toWorld(0,y+.045,0);
    },
  };
}
