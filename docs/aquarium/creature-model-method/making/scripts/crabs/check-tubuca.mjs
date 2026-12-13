// Vite 開発サーバー上のブラウザで実行。比較室と同じメッシュと CrabRig を使う。
export async function checkTubuca(id='fiddler') {
  const {loadSpecimen,slot}=await import('/src/aquarium/crabLab/Specimen.ts');
  const {specimenShape}=await import('/src/aquarium/crabLab/SpecimenRig.ts');
  const {model,limbs}=await import('/src/aquarium/crabLab/Studio.ts');
  const {tubucaWave}=await import('/src/aquarium/crabLab/TubucaWave.ts');
  const sample=await loadSpecimen(id,true);
  const motion={phase:0,amount:0,control:0};
  const shape=specimenShape(id,sample.chains,{},motion,true);
  const original=shape.articulate, targets=[];
  shape.articulate=pose=>{
    const impl=original(pose), leg=impl.leg;
    impl.leg=(side,row,target)=>{
      const result=leg(side,row,target);
      // Include species-specific changes to the intended foothold.
      targets[row+(side<0?0:4)]=target.clone().applyMatrix4(pose[0]);
      return result;
    };
    return impl;
  };
  const m=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight);
  const {pose}=m;
  const point=(i,j,k)=>sample.chains[i][j].clone().applyMatrix4(pose[slot(i)+k]);
  const result={target:0,pivot:0,rigidity:0,closed:0};
  const gap=[0,0];
  try {
    for(let frame=0;frame<900;frame++){
      const time=frame/60;
      motion.phase=time;
      const walk=frame<90,run=frame>=90&&frame<180,special=frame>=180&&frame<810;
      const phase=time-3;
      motion.wave=special&&id==='fiddler'?tubucaWave(phase):undefined;
      motion.amount=motion.wave?.body??(special?(id==='swimmer'?1:.5-.5*Math.cos(phase*2.8)):0);
      m.rig.displayTarget=motion.wave?.body*.67||(special&&id==='redhand'?.65*motion.amount:0);
      if(id==='rock')shape.bodyHeight=.177-.039*motion.amount;
      if(id==='mosaic'){
        motion.amount=special?Math.min(1,1.45*(1-Math.cos(phase*1.4))):0;
        m.rig.stanceOffset=-.34*motion.amount;
      }
      const open=special&&id==='mitten';
      const a=(1+Math.sin(phase*4))*.5;
      m.step(1/60,time,walk,open?a:0,open?1-a:0,frame>=810||open,false,run,r=>{
        if(open){
          r.armAimL.y=.46*a;
          r.armAim.y=.46*(1-a);
        }
      });
      for(let i=0;i<10;i++){
        for(let j=0;j<4;j++){
          const mat=pose[slot(i)+j];
          const gram=mat.clone().transpose();
          gram.elements[3]=gram.elements[7]=gram.elements[11]=0;
          gram.multiply(mat);
          for(let r=0;r<3;r++)for(let c=0;c<3;c++){
            const diff=gram.elements[r+4*c]-(r===c?1:0);
            result.rigidity=Math.max(result.rigidity,Math.abs(diff));
          }
          const idx=i>=8&&j===3?5:j;
          const parent=j?point(i,idx,j-1):sample.chains[i][0].clone().applyMatrix4(pose[25]);
          result.pivot=Math.max(result.pivot,point(i,idx,j).distanceTo(parent));
        }
        if(i<8){
          if(id==='swimmer'&&i%4===3)continue;
          result.target=Math.max(result.target,targets[i].distanceTo(point(i,4,3)));
        }else{
          const distance=point(i,4,2).distanceTo(point(i,6,3));
          gap[i-8]=Math.max(gap[i-8],distance);
          if(frame>=890)result.closed=Math.max(result.closed,distance);
        }
      }
    }
    if(!Object.values(result).every(x=>x<1e-5)||!gap.every(x=>x>.01)){
      throw Error(JSON.stringify({result,gap}));
    }
    return {...result,gap};
  }finally{
    m.dispose();
    sample.texture.dispose();
  }
}
