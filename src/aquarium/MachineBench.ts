import type { FieldLayout, V3 } from './AquaField';
import type { Part } from './MachineParts';
import { planPoint } from './ApartmentPlan';

export const benchMode = new URLSearchParams(globalThis.location?.search).get('start') || 'car';
const water = benchMode==='raft', lift=benchMode==='lift', loose=benchMode==='loose';
const origin:V3 = water ? [-6,5.5,0] : planPoint(2.79,.72,1.976);
const at=(x:number,y:number,z:number):V3=>[origin[0]+x,origin[1]+y,origin[2]+z];
export const machineStart = water ? at(0,.375,0) : benchMode==='ride' ? at(0,.385,-.84) : lift ? at(0,.035,1.67) : at(0,.035,1.97);
export const initialLinks:[string,string][]=[];

export function benchLayout(layout:FieldLayout){
  initialLinks.length=0;
  layout.objects['tank:comparison']={deleted:true};
  const put=(k:Part,x:number,y:number,z:number,parent?:string,turn=false)=>{
    const src='prop:kit-'+k, id=src+'~'+(layout.clones.length+1);
    layout.clones.push({id,src,t:at(x,y,z),r:turn?[0,0,90]:undefined,a:{climbMode:1,climbAngle:90}});
    if(parent)initialLinks.push([id,parent]);
    return id;
  };
  const base=water ? .28 : lift||loose ? .09 : .28;
  const deck=put('deck',0,base,0);
  if(water){
    for(const s of [-1,1])put('pontoon',s*.47,-.04,0,deck);
    put('magnet',0,.45,-.88,deck);
    return layout;
  }
  if(lift){
    const post=put('beam',.47,base+1.04,0,deck);
    const arm=put('beam',.66,base+2.14,0,post,true);
    put('pulley',1.41,base+1.76,0,arm);
    put('deck',1.56,.091,0);
    put('gear',-.44,base+.24,.05,deck);
    put('bolt',0,base+.18,-.65,deck);
  }else for(const s of [-1,1]){
    const axle=put('axle',loose?2.16:0,loose?.08:.32,s*.79,loose?undefined:deck);
    for(const side of [-1,1])put('wheel',side*(loose?1.14:.8),.32,s*(loose?1.45:.79),loose?undefined:axle);
  }
  if(!loose){
    put('motor',0,base+.26,-.32,deck);
    put('wire',-.29,base+.145,.36,deck);
    put('switch',.35,base+.17,.43,deck);
    if(lift||benchMode==='ride')put('cell',0,base+.22,.89,deck);
  }else{
    put('motor',-1.38,.195,0);
    put('switch',-1.31,.1,.53);
    put('wire',-1.37,.08,-.53);
  }
  if(!lift&&benchMode!=='ride')put('cell',.24,.15,1.45);
  put('magnet',-1.92,.1,1.37);
  put('gear',-1.95,.175,.66);
  put('bolt',-1.88,.105,-.09);
  put('pulley',-1.85,.25,-.78);
  put('beam',-2.28,.15,-1.65,undefined,true);
  for(const s of [-1,1])put('pontoon',3.48+s*.31,.25,-.33);
  for(const [k,x,y,z] of [['ruler',-3.8,.03,2.4],['capsule',-3.9,.65,.1],['twig',3.2,.18,2.35],['thread',-4.64,.02,-1.78]] as const)
    layout.objects['prop:trial-'+k]={t:at(x,y,z),a:{fixed:false}};
  return layout;
}

