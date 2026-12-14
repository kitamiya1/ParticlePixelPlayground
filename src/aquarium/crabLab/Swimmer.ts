import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/math';
import { slot } from './Specimen';
import type { Travel } from './SpeciesMotion';

// The ground rig has already solved the fingers. Rotate whole subchains
// about their posed pivots so the pinch and the lengths survive the stroke.
export function swimPose(pose:Matrix4[],chains:Vector3[][],move:Travel,inWorld=false){
  const water=move.profile.swim, wet=move.depth;
  if(!water||!wet)return;
  const cruise=clamp(move.speed/water.side,0,1);
  const cross=move.lateral;
  const ahead=clamp(move.vz/water.backward,-1,1);
  const yaw=move.omega/move.profile.turn;
  const q=new Quaternion(),identity=new Quaternion(),delta=new Matrix4(),temp=new Matrix4();
  const start=new Vector3(),axis=new Vector3(),goal=new Vector3();
  function rotate(i:number,j:number){
    const k=slot(i)+j;
    start.copy(chains[i][j]).applyMatrix4(pose[k]);
    delta.makeTranslation(start.x,start.y,start.z).multiply(temp.makeRotationFromQuaternion(q))
      .multiply(temp.makeTranslation(-start.x,-start.y,-start.z));
    for(let b=k;b<slot(i+1);b++)pose[b].premultiply(delta);
  }
  function aim(i:number,j:number,x:number,y:number,z:number){
    const k=slot(i)+j;
    axis.subVectors(chains[i][i>=8&&j===2?4:j+1],chains[i][j]).transformDirection(pose[k]);
    q.setFromUnitVectors(axis,goal.set(x,y,z).normalize());
    q.slerp(identity,1-wet);
    rotate(i,j);
  }
  for(const side of [-1,1]){
    const first=side<0?0:4, paddle=first+3,arm=side<0?8:9;
    const trail=smoothstep(.22,.9,-side*cross);
    const lead=smoothstep(.22,.9,side*cross);
    // Paddle sweeps above P4, broad face presented on the power stroke,
    // feathered about its own long axis during recovery.
    const t=move.phase+side*(.25+.46*cross+.24*yaw);
    const wave=Math.sin(t),press=Math.cos(t),a=.26+.58*cruise;
    const sweep=wave*a+.22*side*yaw;
    aim(paddle,0,side*.82,.46+.26*press,-.57);
    aim(paddle,1,side*(.65+sweep),.63-.2*wave,-.72);
    aim(paddle,2,side*(.54+sweep),.38-a*.7*press,-.92+.34*ahead+.5*sweep);
    aim(paddle,3,side*(.38+sweep),.12-a*.94*press,-.9+.35*ahead+.6*sweep);
    axis.subVectors(chains[paddle][4],chains[paddle][3]).transformDirection(pose[slot(paddle)+3]);
    q.setFromAxisAngle(axis,side*wet*(.5+.74*press+.27*cross*side));
    rotate(paddle,3);
    // Lift and stream P2–P4. The low-speed stance stays broad for balance.
    for(let r=0;r<3;r++){
      const i=first+r;
      aim(i,0,side,.05+.31*cruise,.24-.48*r);
      aim(i,1,side*(.54-.44*lead),-.44+.35*cruise,-.52-.19*r);
      aim(i,2,side*(.25-.7*lead),-.75+.55*cruise,-.58-.37*r);
      aim(i,3,side*(-.38+.63*trail),-.6+.37*cruise,-.84);
    }
    aim(arm,0,side*(.82-.32*lead),.04,.52-.81*trail);
    aim(arm,1,side*(-.15-.62*lead+.97*trail),-.08,.9-.98*trail);
    // Blend angles, since the resting and trailing directions are nearly
    // opposite. Interpolating those vectors makes the wrist snap on reversal.
    const angle=-.76-.45*lead+2.73*trail;
    aim(arm,2,side*Math.sin(angle),-.06+.16*cruise,Math.cos(angle));
  }
  const height=pose[25].elements[13];
  const bank=water.roll*cross+clamp(move.bank,-1,1)*.12+.025*Math.sin(move.phase);
  delta.makeTranslation(0,height+(inWorld?0:wet*(water.rise+.012*Math.cos(move.phase*2))),0)
    .multiply(temp.makeRotationZ(wet*bank))
    .multiply(temp.makeRotationX(-wet*(.06+water.pitch*ahead)))
    .multiply(temp.makeTranslation(0,-height,0));
  for(const bone of pose)bone.premultiply(delta);
}
