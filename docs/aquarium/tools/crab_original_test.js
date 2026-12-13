// Viteの比較ページで実行。見た目の判定方法は crab-lab.md を参照。
import { loadOriginal } from '/src/aquarium/crabLab/Original.ts';

export async function checkOriginal(){
  const {source,control,sample}=await loadOriginal();
  const mesh=p=>p.pivot.getObjectByProperty('isSkinnedMesh',true);
  const a=mesh(source),b=mesh(control);
  if(a.geometry!==b.geometry||a.material!==b.material||a.skeleton===b.skeleton)throw Error('原本の共有範囲');
  const set=(frame,input)=>{
    sample(frame,input);
    source.pivot.updateMatrixWorld(true);
    control.pivot.updateMatrixWorld(true);
  };
  const same=()=>a.skeleton.bones.every((bone,i)=>bone.matrixWorld.equals(b.skeleton.bones[i].matrixWorld));
  for(let frame=1;frame<=250;frame++){
    set(frame);
    if(!same())throw Error('原本と異なる関節 '+frame);
  }
  const tip=i=>b.getVertexPosition(i,b.position.clone()).applyMatrix4(b.matrixWorld);
  const gap=(l,r)=>{
    set(54,[l,r]);
    return [tip(4321).distanceTo(tip(4951)),tip(19567).distanceTo(tip(19456))];
  };
  const closed=gap(0,0),left=gap(1,0),right=gap(0,1);
  if(!(left[0]>closed[0]+.08 && right[1]>closed[1]+.15 &&
       Math.abs(left[1]-closed[1])<1e-6 && Math.abs(right[0]-closed[0])<1e-6))throw Error('左右の独立開閉');
  set(54);
  if(!same())throw Error('手動解除後の復帰');
  return {frames:250,bones:a.skeleton.bones.length,closed,left,right};
}
