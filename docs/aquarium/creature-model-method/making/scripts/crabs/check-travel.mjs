// Run against the dev server. Use the same skin transforms as the comparison room.
import { loadSpecimen,slot } from '/src/aquarium/crabLab/Specimen.ts';
import { specimenShape } from '/src/aquarium/crabLab/SpecimenRig.ts';
import { Travel,travelProfiles } from '/src/aquarium/crabLab/SpeciesMotion.ts';
import { model,limbs } from '/src/aquarium/crabLab/Studio.ts';
import { swimPose } from '/src/aquarium/crabLab/Swimmer.ts';

export async function checkTravel(id,frames=180){
  const sample=await loadSpecimen(id,true),profile=travelProfiles[id];
  const result={gap:0,slide:0,ground:0,clearance:Infinity,swing:0,change:0,reach:[],steps:{}};
  const motion={phase:0,control:0,amount:0};
  const protect=frames===180&&(id==='sponge'||id==='swimmer');
  const signature=[];
  const directions=['forward','backward','left','right','frontLeft','turnRight'];
  for(const dir of [...directions,...(profile.swim?['water']:[])]){
    const move=new Travel(profile),water=dir==='water';
    move.direction=water?'left':dir;
    const shape=specimenShape(id,sample.chains,{},motion,true);
    const m=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight),pose=m.pose;
    const pt=(i,j,b)=>sample.chains[i][j].clone().applyMatrix4(pose[slot(i)+b]);
    const anchors=[],last=[],cycles=Array(8).fill(0);
    try{
      for(let f=0;f<(water?660:frames);f++){
        const t=motion.phase=f/60;
        const action=!water?'walk':f<105?'hover':f<195?'slow':f<430?'fast':f<520?'reverse':f<610?'land':'walk';
        if(f===305)move.direction='right';
        move.update(1/60,action,action==='land'?(f-520)/60:t);
        m.step(1/60,t,action==='walk',.4,.4,false,false,false,undefined,move);
        swimPose(pose,sample.chains,move);
        // Protect all 41 plates, including the raised carrying legs.
        if(protect&&(water||id==='sponge')&&f%6===0)
          for(const matrix of pose.slice(25))for(const v of matrix.elements)signature.push(Math.round(v*1e5));
        for(let i=0;i<10;i++){
          for(let j=0;j<4;j++){
            const k=i>=8&&j===3?5:j;
            const parent=j?pt(i,k,j-1):sample.chains[i][0].clone().applyMatrix4(pose[25]);
            result.gap=Math.max(result.gap,pt(i,k,j).distanceTo(parent));
          }
          const tip=i>=8?pt(i,4,2):pt(i,4,3);
          if(last[i]&&water)result.change=Math.max(result.change,last[i].distanceTo(tip));
          last[i]=tip;
          if(i>=8||water||f<45)continue;
          if(i%4>=profile.support){
            result.clearance=Math.min(result.clearance,tip.y);
            continue;
          }
          result.ground=Math.min(result.ground,tip.y);
          result.swing=Math.max(result.swing,tip.y);
          if(Math.abs(tip.y)<1e-5){
            const c=Math.cos(move.yaw),s=Math.sin(move.yaw);
            const x=move.x+tip.x*c+tip.z*s,z=move.z+tip.z*c-tip.x*s;
            if(anchors[i])result.slide=Math.max(result.slide,Math.hypot(x-anchors[i].x,z-anchors[i].z));
            else cycles[i]++;
            anchors[i]={x,z};
          }else anchors[i]=null;
        }
        if(water&&(f===290||f===405))result.reach.push([8,9].map(i=>pt(i,4,2).distanceTo(pt(i,0,0))));
      }
      if(!water)result.steps[dir]=cycles.filter((_,i)=>i%4<profile.support);
      if(move.airborne)throw Error('Still airborne');
    }finally{m.dispose();}
  }
  sample.texture.dispose();
  if(!(result.gap<1e-5&&result.slide<.003&&result.ground>-.001&&result.swing>.015&&result.change<.12))
    throw Error(id+' motion '+JSON.stringify(result));
  if(profile.support<4&&result.clearance<.04)throw Error(id+' non-supporting leg on floor');
  if(Object.values(result.steps).flat().some(n=>n<1))throw Error(id+' missing step');
  if(profile.swim){
    const [[r1,l1],[r2,l2]]=result.reach;
    if(!(r1>l1+.1&&l2>r2+.1))throw Error(id+' missing arm reversal');
  }
  if(protect){
    const approved={
      sponge:'6b0306f8dea8f7fabe5c92d109c9eb57031f6d4a0b9d161ee020829addb28758',
      swimmer:'c1468d83b5394e2bd074445f5fa3eefa4511999339da2765310fd2cc9f280693',
    };
    const bytes=await crypto.subtle.digest('SHA-256',new Int32Array(signature));
    result.digest=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    if(result.digest!==approved[id])throw Error(id+' provisional motion changed');
  }
  return result;
}
