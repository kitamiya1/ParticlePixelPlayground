// Vite 開発サーバー上のブラウザで実行。比較室と同じメッシュと CrabRig を使う。
export async function checkTubuca() {
  const {loadSpecimen,slot}=await import('/src/aquarium/crabLab/Specimen.ts');
  const {specimenShape}=await import('/src/aquarium/crabLab/SpecimenRig.ts');
  const {model,limbs}=await import('/src/aquarium/crabLab/Studio.ts');
  const sample=await loadSpecimen('fiddler',true);
  const motion={phase:0,amount:0,control:0};
  const shape=specimenShape('fiddler',sample.chains,{},motion,true);
  const original=shape.articulate, targets=[];
  shape.articulate=pose=>{
    const impl=original(pose), leg=impl.leg;
    impl.leg=(side,row,target)=>{
      targets[row+(side<0?0:4)]=target.clone().applyMatrix4(pose[0]);
      return leg(side,row,target);
    };
    return impl;
  };
  const m=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight);
  const {pose}=m;
  const point=(i,j,k)=>sample.chains[i][j].clone().applyMatrix4(pose[slot(i)+k]);
  const result={target:0,pivot:0,rigidity:0,closed:0};
  const gap=[0,0];
  try {
    for(let frame=0;frame<360;frame++){
      const time=frame/60;
      motion.phase=time;
      motion.amount=Math.sin(time)**2;
      const walk=frame<90,run=frame>=90&&frame<180,wave=frame>=180&&frame<270;
      m.step(1/60,time,walk,0,0,frame>=270,wave,run);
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
          result.target=Math.max(result.target,targets[i].distanceTo(point(i,4,3)));
        }else{
          const distance=point(i,4,2).distanceTo(point(i,6,3));
          gap[i-8]=Math.max(gap[i-8],distance);
          if(frame>=345)result.closed=Math.max(result.closed,distance);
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
