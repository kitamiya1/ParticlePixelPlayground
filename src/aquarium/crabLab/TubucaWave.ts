import { Matrix4, Vector3 } from 'three';

function ease(t:number,a:number,b:number){
  const k=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return k*k*(3-2*k);
}

// 同種動画の脚の伸び、手首の返しと速い降下を基にした比較用の連続招き。
// 各組の拍の開始、長さ、強さを分ける。休みの長さは生体の測定値ではない。
const bouts=[
  [[0,.81,.83],[.69,.72,.68],[1.31,1.06,1]],
  [[3.26,.92,.76],[4.06,1.13,1]],
  [[6.72,1.14,1],[7.72,.66,.57],[8.28,.84,.81],[9.02,1.03,.93]],
];

export function tubucaWave(seconds:number){
  const t=seconds%11.84;
  const pulse=(delay:number,peak:number,release:number,end:number)=>{
    let power=0;
    for(const group of bouts)for(const [start,duration,height] of group){
      const u=(t-start)/duration;
      power+=height*ease(u,delay,peak)*(1-ease(u,release,end));
    }
    return power;
  };
  return {
    body:pulse(0,.41,.58,.87),
    arm:pulse(.07,.55,.66,.96),
    reach:pulse(.04,.37,.6,.95),
    roll:pulse(.20,.56,.7,.96),
    flick:pulse(.42,.64,.67,.84),
    minor:pulse(.02,.44,.66,.94),
  };
}

export type Wave = ReturnType<typeof tubucaWave>;

export function signalTargets(pose:Matrix4[],arm:number,w:Wave,root:Vector3,
  length:number,hinge:[number,number,number]){
  const right=arm===4;
  const yaw=right?-.72-.28*w.reach:.47+.27*w.minor;
  const pitch=right?-.17-.91*w.arm:.09-1.16*w.minor;
  const tilt=right?-.08-.14*w.roll-.56*w.flick:.22-.91*w.minor;
  const bearing=right?1.16+.14*w.arm:-1.25+.23*w.minor;
  const transform=pose[arm],palm=pose[arm+1];
  const rotate=new Matrix4();
  transform.copy(pose[0]).multiply(rotate.makeTranslation(root.x,root.y,root.z))
    .multiply(rotate.makeRotationY(yaw)).multiply(rotate.makeRotationX(pitch));
  const wrist=new Vector3(0,0,length).applyMatrix4(transform);
  palm.copy(pose[0]).setPosition(wrist).multiply(rotate.makeRotationY(bearing))
    .multiply(rotate.makeRotationX(tilt)).multiply(rotate.makeRotationZ(right?-.84*w.roll:.23*w.minor));
  const gap=right?.12-.092*w.roll:.12-.07*w.minor;
  pose[arm+2].copy(palm).multiply(rotate.makeTranslation(...hinge)).multiply(rotate.makeRotationX(-gap));
}
