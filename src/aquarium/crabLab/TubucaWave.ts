import { Matrix4, Vector3 } from 'three';

// Tubuca arcuata, vLpXUl18sHg 8.4–11.6 s. The wrist trails the arm and
// turns over at the crest. The preceding low interval lasts several seconds.
function ease(t:number,a:number,b:number){
  const k=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return k*k*(3-2*k);
}

export function tubucaWave(seconds:number){
  const t=seconds%9.55;
  const pulse=(a:number,b:number,c:number,d:number)=>ease(t,a,b)*(1-ease(t,c,d));
  return {
    body:pulse(.04,1.63,2.56,3.16),
    arm:pulse(.16,2.18,2.53,3.04),
    reach:pulse(.33,1.54,2.46,2.99),
    roll:pulse(.78,2.32,2.59,3.05),
    flick:pulse(1.90,2.50,2.54,2.84),
    tuck:pulse(.02,.68,2.78,3.28),
  };
}

export type Wave = ReturnType<typeof tubucaWave>;

// Only the special action overrides the three targets. SpecimenRig still solves
// the elbow and transforms the approved rigid skin at its measured pivots.
export function signalTargets(pose:Matrix4[],arm:number,w:Wave,root:Vector3,
  length:number,hinge:[number,number,number]){
  const right=arm===4;
  const yaw=right?-.99-.18*w.reach:.61;
  const pitch=right?-.08-.99*w.arm:.02+.25*w.tuck;
  const tilt=right?-.08-.14*w.roll-.56*w.flick:.12;
  const bearing=right?.95+.3*w.arm:-1.48;
  const transform=pose[arm],palm=pose[arm+1];
  const rotate=new Matrix4();
  transform.copy(pose[0]).multiply(rotate.makeTranslation(root.x,root.y,root.z))
    .multiply(rotate.makeRotationY(yaw)).multiply(rotate.makeRotationX(pitch));
  const wrist=new Vector3(0,0,length).applyMatrix4(transform);
  palm.copy(pose[0]).setPosition(wrist).multiply(rotate.makeRotationY(bearing))
    .multiply(rotate.makeRotationX(tilt)).multiply(rotate.makeRotationZ(right?-.84*w.roll:0));
  const gap=right?.12-.092*w.roll:.1;
  pose[arm+2].copy(palm).multiply(rotate.makeTranslation(...hinge)).multiply(rotate.makeRotationX(-gap));
}
