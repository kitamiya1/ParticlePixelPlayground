import { Matrix4, Quaternion, Vector3 as V } from 'three';
import { clamp } from '../../core/math';
import { LEGACY_SHAPE, scaleCrabShape, legBone, type CrabShape } from '../crabModel';
import type { CrabDimensions } from '../AquaCrabBody';
import { travelProfiles } from './SpeciesMotion';
import { SawaganiGait } from './SawaganiGait';
import { signalTargets, type Wave } from './TubucaWave';
import { slot, type Specimen } from './Specimen';

type Point=[number,number,number];
const height={soldier:.386,fiddler:.23,swimmer:.17,mitten:.26,shore:.20,sponge:.24,box:.208,redhand:.21,rock:.177,mosaic:.16,giant:.20};
const inverseOrigin=(p:V)=>new Matrix4().makeTranslation(-p.x,-p.y,-p.z);
const between=(a:V,b:V)=>new Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize());

// Rise first, turn the palms inward, hold the display, then release.
export function redhandThreat(seconds:number){
  const t=seconds%4.2;
  const ease=(start:number,end:number)=>{
    const u=clamp((t-start)/(end-start),0,1);
    return u*u*(3-2*u);
  };
  return ease(.1,.84)*(1-ease(2.04,2.95));
}

// タスマニアキングクラブの大鋏：ゆっくり開いて溜め、一気に噛み合わせて保つ（rad、静止時の開きへの追加分）。
export function giantCrunch(seconds:number){
  const t=seconds%2.6;
  const ease=(start:number,end:number)=>{
    const u=clamp((t-start)/(end-start),0,1);
    return u*u*(3-2*u);
  };
  return .52*ease(.15,1.05)*(1-ease(1.5,1.62));
}

export function specimenShape(id:Specimen, chains:V[][], d:CrabDimensions, motion:{phase:number,amount:number,control:number,wave?:Wave,previousGait?:boolean}, revised=false, worldScale?:number):CrabShape {
  const unit=worldScale??1;
  const scale=d.legLength??1;
  let bodyHeight=revised&&id==='swimmer'?.149:revised&&id==='box'?.218:revised&&id==='shore'?.164:height[id];
  bodyHeight*=unit;
  const carrier=revised&&id==='sponge'&&!motion.previousGait;
  const walking={
    fiddler:{yaw:[.39,.09,-.39,-.99],span:.69,stride:.88,arm:.09,fold:.34},
    shore:{yaw:[.67,.19,-.38,-1.03],span:.58,stride:.51,arm:.18,fold:.16},
    soldier:{yaw:[1.04,.52,-.03,-.59],span:.68,stride:.72,arm:.09,fold:.12},
    sponge:{yaw:[.64,-.56,-.8,-1],span:.67,stride:carrier?.61:.74,arm:.32,fold:.20},
    box:{yaw:[.087,.018,-.12,-.31],span:.76,stride:.42,arm:.24,fold:.12},
    redhand:{yaw:[.86,.26,-.35,-1.02],span:.63,stride:.86,arm:.40,fold:.08},
    swimmer:{yaw:[.18,-.51,-1.19,-1.52],span:.64,stride:.45,arm:.16,fold:.02},
    mitten:{yaw:[.90,.27,-.44,-1.06],span:.71,stride:.95,arm:.24,fold:.17},
    rock:{yaw:[.65,.12,-.42,-.98],span:.75,stride:.72,arm:.36,fold:.16},
    mosaic:{yaw:[.44,.01,-.46,-1.01],span:.70,stride:.55,arm:.19,fold:.24},
    // 重い大型種。短い歩幅で脚を広く張り、大鋏は体の前に寄せる。
    giant:{yaw:[.66,.20,-.34,-.86],span:.70,stride:.60,arm:.14,fold:.22},
  };
  const profile=revised&&id in walking?walking[id as keyof typeof walking]:undefined;
  const legs=chains.slice(0,8).map((points,i)=>{
    const side=i<4?-1:1,row=i%4,hip=points[0];
    const lengths=points.slice(1).map((p,j)=>scale*p.distanceTo(points[j]));
    const [l1,a,b,c]=lengths, reach=l1+a+b+c;
    const yaw=(profile?.yaw??[.75,.23,-.32,-.93])[row];
    // The short last pair needs room to extend at the end of stance.
    const spread=revised&&id==='box'&&row===3?.72:profile?.span??(id==='box'?.55:.68);
    const span=Math.sqrt(Math.max(.0001,reach**2-(bodyHeight+hip.y)**2))*spread;
    // 長節と腕節が作る曲げ面を基準に、各節の長軸まわりの向きを固定。
    const frames:Matrix4[]=[];
    if(revised){
      const hinge=points[1].clone().sub(hip).cross(points[2].clone().sub(points[1])).normalize();
      for(let j=0;j<4;j++){
        const along=points[j+1].clone().sub(points[j]).normalize();
        const radial=hinge.clone().cross(along).normalize();
        frames.push(new Matrix4().makeBasis(along,radial,along.clone().cross(radial)).transpose());
      }
    }
    return {lengths, frames, probe:{hip:[side*hip.x,hip.y,hip.z] as Point,l1,a:a+b,b:c,bend:.65,
      rest:{out:side*hip.x+span*Math.cos(yaw),fwd:hip.z+span*Math.sin(yaw)}}};
  });
  const support=travelProfiles[id].support;
  const turnRadius=Math.max(...legs.filter((_,i)=>i%4<support).map(({probe:{rest}})=>Math.hypot(rest.out,rest.fwd)));
  const arms=chains.slice(8,10).map(([root,elbow,wrist,,fixed,hinge,tip],i)=>{
    const size=(i?d.clawSizeL:d.clawSizeR)??1;
    const a=root.distanceTo(elbow), b=elbow.distanceTo(wrist);
    // 掌の局所+Zを不動指先に、+Yを可動指の付け根側に合わせる。
    const forward=fixed.clone().sub(wrist).normalize();
    const lift=hinge.clone().sub(wrist);
    const across=lift.clone().cross(forward).normalize();
    const basis=new Matrix4().makeBasis(across,forward.clone().cross(across),forward).invert();
    const pivot=lift.applyMatrix4(basis).multiplyScalar(size);
    const pinchZ=wrist.distanceTo(fixed)*size;
    const shut=new V(0,0,pinchZ).sub(pivot);
    const finger=tip.clone().sub(hinge).applyMatrix4(basis);
    const closed=new Matrix4().makeRotationFromQuaternion(between(finger,shut)).multiply(basis);
    const shoulder:Point=[Math.abs(root.x),root.y,root.z];
    const spec={armLength:Math.max(Math.abs(a-b)+.001,(a+b)*.84),pinchZ,
      fingerHinge:pivot.toArray() as Point,gripLever:shut.length(),gripContact:.004*size*unit};
    return {root,a,b,basis,closed,size,fingerSize:revised?size:shut.length()/finger.length(),shoulder,spec};
  });
  const [right,left]=arms;
  // The feet stay planted. Raise the thorax before the common display pitch,
  // allowing for shorter legs on the growth control.
  const stretch=id==='redhand'&&revised?.147*clamp((scale-.65)/.35,0,1):0;
  return {
    ...scaleCrabShape(LEGACY_SHAPE,unit),streamGait:true,radius:.267*unit,
    get bodyHeight(){return bodyHeight+stretch*motion.amount;},
    set bodyHeight(h){bodyHeight=h;},
    legs:legs.slice(0,4).map(x=>x.probe),leftLegs:legs.slice(4).map(x=>x.probe),
    shoulder:right.shoulder,shoulders:{R:right.shoulder,L:left.shoulder},
    claws:{R:right.spec,L:left.spec},palm:{R:1,L:1},maxFold:2.85,
    armYaw:profile?.arm??(revised?.06:id==='box'?.16:.22),armPitch:id==='fiddler'?-.08:.04,
    clawFold:profile?.fold??(revised?.34:id==='box'?.25:id==='fiddler'?.14:.28),idleOpen:.09,
    maxOpen:{R:id==='box'?.38:.74,L:id==='box'?.38:.74},
    articulate(pose){
      while(pose.length<slot(chains.length))pose.push(new Matrix4());
      const body=pose[0];
      const origins=chains.map(chain=>chain.map(inverseOrigin));
      const direction=new V(),delta=new V(),rotation=new Quaternion(),factor=new V();
      const hingeAxis=new V(),radial=new V(),frame=new Matrix4();
      const local=new Matrix4(), axis=new V(), point=new V(), next=new V(), restQ=new Quaternion(), restS=new V();
      function segment(i:number,j:number,start:V,end:V,size:number){
        const chain=chains[i];
        direction.subVectors(chain[j+1],chain[j]).normalize();
        delta.subVectors(end,start).normalize();
        if(revised&&i<8){
          hingeAxis.set(axis.z,0,-axis.x);
          radial.crossVectors(hingeAxis,delta);
          rotation.setFromRotationMatrix(frame.makeBasis(delta,radial,hingeAxis).multiply(legs[i].frames[j]));
        }else rotation.setFromUnitVectors(direction,delta);
        pose[slot(i)+j].compose(start,rotation,factor.setScalar(size)).multiply(origins[i][j]).premultiply(body);
      }
      return {
        gait:new SawaganiGait(unit*(profile?.stride??(id==='box'?.48:id==='shore'?.68:1)),
          revised&&!motion.previousGait?{rows:support,forward:carrier?.08:id==='soldier'?.19:.44,swing:carrier?.36:.39,
            lift:carrier?.092:.079,turnRadius,pace:id==='soldier'?[unit*travelProfiles[id].forward,unit*travelProfiles[id].run]:undefined,lean:carrier ? (worldScale ? .016 : .046) : id==='soldier' ? .03 : 0}:undefined),
        leg(side,row,target,joints){
          const i=(side<0?0:4)+row, chain=chains[i], hip=chain[0];
          const {phase,amount}=motion;
          if((id==='sponge'&&row>=2)||(id==='swimmer'&&row===3)){
            // 遊泳脚と背負い脚は歩行の支持点へ降ろさない。
            const swim=id==='swimmer', cycle=phase*4+side*1.15;
            if(id==='sponge'&&revised){
              // P4 and P5 already point dorsally in the scan. Raise from
              // the shoulder and turn the terminal hooks towards each other.
              const raise=amount*(row===2?.87:.88);
              local.makeTranslation(hip.x,hip.y,hip.z)
                .multiply(frame.makeRotationZ(side*raise))
                .multiply(frame.makeRotationY(side*(row===2?-.36:.47)*amount))
                .scale(factor.setScalar(scale)).multiply(origins[i][0]);
              for(let j=0;j<4;j++){
                if(j>=2){
                  const p=chain[j];
                  local.multiply(frame.makeTranslation(p.x,p.y,p.z))
                    .multiply(frame.makeRotationX((row===2?1:-1)*amount*(j===2?.24:.44)))
                    .multiply(origins[i][j]);
                }
                pose[slot(i)+j].multiplyMatrices(body,local);
              }
              return;
            }
            const sweep=swim?.58*Math.sin(cycle)*amount:.08*Math.sin(cycle+row)*amount;
            const lift=swim?.19+.56*Math.cos(cycle)*amount:.48+.58*amount;
            local.makeTranslation(hip.x,hip.y,hip.z).multiply(new Matrix4().makeRotationY(side*sweep))
              .multiply(new Matrix4().makeRotationX(lift)).scale(factor.setScalar(scale)).multiply(origins[i][0]);
            for(let j=0;j<4;j++){
              const m=pose[slot(i)+j].multiplyMatrices(body,local);
              if(j===3){
                const p=chain[j],angle=swim?side*amount*.95*Math.sin(cycle+.9):side*.58*amount;
                m.multiply(new Matrix4().makeTranslation(p.x,p.y,p.z)).multiply(new Matrix4().makeRotationZ(angle)).multiply(origins[i][j]);
              }
            }
            return;
          }
          if(id==='rock'){
            target.x+=side*.035*amount;
            target.z+=Math.sign(hip.z)*.025*amount;
          }
          if(id==='shore')target.x+=side*(revised?.035:.058)*amount*unit;
          if(id==='box'&&revised){
            // Draw the toes under the skirt as the shields close.
            target.x+=(hip.x-target.x)*.34*amount;
            target.z+=(hip.z-target.z)*.27*amount;
          }
          const [a,b,c,e]=legs[i].lengths;
          const dx=target.x-hip.x, dz=target.z-hip.z, dy=target.y-hip.y;
          const span=Math.hypot(dx,dz), dist=Math.hypot(span,dy);
          // 甲の下で足先が支点直下を横切っても屈曲面を裏返さない。
          if (worldScale && revised && id==='box') {
            const floor=(a+b+c+e)*.22;
            // 滑らかな下限。通常の接地範囲では目標へ正確に向ける。
            const outward=side*dx<floor*1.5 ? floor*(1+.5*Math.exp(2*side*dx/floor-3)) : side*dx;
            axis.set(side*outward,0,dz).normalize();
          } else axis.set(dx,0,dz).normalize();
          if (worldScale) {
            const yaw=this.gait!.joint(i,0,Math.atan2(axis.z,side*axis.x));
            axis.set(side*Math.cos(yaw),0,Math.sin(yaw));
          }
          // リアルサワガニ同様、腕節から先の三節を合成して長節の角度を解く。
          let flex=clamp((1-dist/(a+b+c+e))*3,.05,1.65);
          // The box crab's short wrist forms a distinct hinge. Use the same
          // angle in the reach constraint and the four rigid segment frames.
          const wrist=id==='box'&&revised ? (worldScale ? .81 : .73) : .34;
          if(id==='box'&&revised){
            // Share the swing between the merus and wrist. Avoid snapping the
            // toe backwards when the support point passes under the skirt.
            flex=Math.min(2.22,.52+.94*flex+.42*amount);
            // On the short proximal segments the returning toes have to fold
            // further during swing, otherwise the minimum IK radius is too large.
            const radius=(f:number)=>Math.hypot(b+c*Math.cos(wrist*f)+e*Math.cos(f),c*Math.sin(wrist*f)+e*Math.sin(f));
            const slack=worldScale ? .022*(a+b+c+e) : .001;
            if(radius(flex)>a+dist-slack){
              let lo=flex,hi=2.55;
              for(let k=0;k<12;k++){
                const mid=(lo+hi)/2;
                if(radius(mid)>a+dist-slack)lo=mid;
                else hi=mid;
              }
              flex=hi;
            }
          }
          const u=b+c*Math.cos(wrist*flex)+e*Math.cos(flex), v=c*Math.sin(wrist*flex)+e*Math.sin(flex);
          const lower=Math.hypot(u,v);
          // 伸び切りで acos の勾配が発散しないよう、可動限界へ滑らかに近づける。
          const min=Math.abs(a-lower), max=a+lower;
          const pad=worldScale && revised && id==='box' ? .045*Math.min(a,lower) : 0;
          const reach=pad && dist>max-2*pad ? max-pad*(1+Math.exp(-(dist-max+2*pad)/pad))
            : pad && dist<min+2*pad ? min+pad*(1+Math.exp((dist-min-2*pad)/pad))
            : clamp(dist,min+.00001,max);
          const elevation=Math.atan2(dy,span);
          const up=elevation+Math.acos(clamp((a*a+reach*reach-lower*lower)/(2*a*reach),-1,1));
          const down=elevation-Math.acos(clamp((lower*lower+reach*reach-a*a)/(2*lower*reach),-1,1))+Math.atan2(v,u);
          point.copy(hip);
          joints?.[0].copy(hip).applyMatrix4(body);
          for(let j=0;j<4;j++){
            const raw=j===0?up:j===1?down:j===2?down-wrist*flex:down-flex;
            const pitch=worldScale ? this.gait!.joint(i,j+1,raw) : raw;
            const length=legs[i].lengths[j];
            next.copy(point).addScaledVector(axis,length*Math.cos(pitch));
            next.y+=length*Math.sin(pitch);
            segment(i,j,point,next,scale);
            joints?.[j+1].copy(next).applyMatrix4(body);
            if(j<2)pose[legBone(side,row,j===1)].copy(pose[slot(i)+j]);
            point.copy(next);
          }
        },
        claw(side){
          const index=side<0?0:1,i=index+8, arm=side<0?4:1;
          const {root,a,b,basis,closed,size,fingerSize,spec}=arms[index];
          if(id==='fiddler'&&revised&&motion.wave){
            signalTargets(pose,arm,motion.wave,root,spec.armLength,spec.fingerHinge);
          }
          if(id==='box'&&revised&&(!worldScale||motion.control<1)){
            // Keep the broad palms in front of the mouth even when gripping.
            // Rotate around successive measured pivots, then express the
            // existing grip angle in this wrist frame for the marker and skin.
            const palm=pose[arm+1],finger=pose[arm+2],chain=chains[i];
            const grip=frame.copy(palm).invert().multiply(finger);
            // 生体は横歩きでも鋏を顔の前に保つ。手動の構え・把持時だけ腕を開く。
            const unfold=(.04+.96*motion.control)*(1-motion.amount);
            const opening=[-.23,.19,.57];
            local.copy(body);
            for(let j=0;j<3;j++){
              const p=chain[j];
              const angle=side*opening[j]*Math.pow(unfold,1.4-.4*j);
              local.multiply(new Matrix4().makeTranslation(p.x,p.y,p.z))
                .multiply(new Matrix4().makeRotationY(angle)).multiply(origins[i][j]);
              if(j<2)pose[slot(i)+j].copy(local);
            }
            const wrist=chain[2];
            palm.copy(local).multiply(new Matrix4().makeTranslation(wrist.x,wrist.y,wrist.z))
              .multiply(basis.clone().invert());
            finger.copy(palm).multiply(grip);
            pose[slot(i)+2].copy(palm).scale(factor.setScalar(size)).multiply(basis).multiply(origins[i][2]);
            pose[slot(i)+3].copy(finger).scale(factor.setScalar(size)).multiply(closed).multiply(origins[i][5]);
            return;
          }
          local.copy(body).invert().multiply(pose[arm]);
          const threat=id==='redhand'&&revised?motion.amount:0;
          // 大鋏だけを顔の前へ構える。小鋏は通常の操作のまま。
          const guard=id==='giant'&&revised&&side<0?motion.amount:0;
          let reach=Math.max(Math.abs(a-b)+.001,spec.armLength*(1-.30*threat-.16*guard));
          const wrist=point.set(0,0,reach).applyMatrix4(local);
          if(guard>0){
            // 指の開きは掌の局所X軸まわり、可動指の支点を中心に足す。
            const hand=pose[arm+1],finger=pose[arm+2];
            const grip=hand.clone().invert().multiply(finger);
            const open=giantCrunch(motion.phase)*guard;
            const [px,py,pz]=spec.fingerHinge;
            grip.premultiply(frame.makeTranslation(-px,-py,-pz))
              .premultiply(new Matrix4().makeRotationX(-open))
              .premultiply(frame.makeTranslation(px,py,pz));
            const aim=new V(-side*.30,.34,.89).normalize();
            const from=wrist.clone().sub(root).normalize();
            from.applyQuaternion(new Quaternion().slerp(between(from,aim),guard));
            wrist.copy(root).addScaledVector(from,reach);
            // 不動指を内側へ、可動指の付け根を上に向ける。
            const tipward=new V(-side*.86,.16,.48).normalize();
            const across=new V(0,1,0).cross(tipward).normalize();
            frame.makeBasis(across,new V().crossVectors(tipward,across),tipward).premultiply(body);
            rotation.setFromRotationMatrix(hand).slerp(restQ.setFromRotationMatrix(frame),guard*guard*(3-2*guard));
            hand.makeRotationFromQuaternion(rotation).setPosition(next.copy(wrist).applyMatrix4(body));
            finger.copy(hand).multiply(grip);
          }
          if(threat>0){
            // Use the same wrist for the IK chain and both digits. The
            // chela's local +Z points to the fixed tip, +Y to the hinge.
            const hand=pose[arm+1],finger=pose[arm+2];
            const grip=hand.clone().invert().multiply(finger);
            const aim=new V(side*.47,.74,.54).normalize();
            const from=wrist.clone().sub(root).normalize();
            const rotate=between(from,aim);
            from.applyQuaternion(new Quaternion().slerp(rotate,threat));
            wrist.copy(root).addScaledVector(from,reach);
            const down=new V(-side*.14,-1,.26).normalize();
            const normal=new V(0,0,side).cross(down).cross(down).negate().normalize();
            frame.makeBasis(normal,new V().crossVectors(down,normal),down).premultiply(body);
            rotation.setFromRotationMatrix(hand).slerp(restQ.setFromRotationMatrix(frame),threat*threat*(3-2*threat));
            hand.makeRotationFromQuaternion(rotation).setPosition(next.copy(wrist).applyMatrix4(body));
            finger.copy(hand).multiply(grip);
          }
          axis.set(side,0,0).transformDirection(local);
          if(threat>0)axis.lerp(new V(side,.21,-.30),threat);
          if(id==='soldier'&&motion.control<.99999){
            // The photographed fingertips point down. Alternate scoop and
            // transfer, solving the elbow from the measured merus and carpus.
            const mix=1-motion.control,feed=motion.amount;
            const phase=motion.phase*5.4+(side<0?Math.PI:0);
            const carry=(.5-.5*Math.cos(phase))*feed;
            const down=new V(-side*(.15+.45*carry),-1+.47*carry,.24-.97*carry).normalize();
            const tip=new V(side*(.29-.24*carry),-.305-.076*feed+.353*carry,
              .68-.33*carry+.065*feed*Math.sin(phase)).multiplyScalar(unit);
            const aim=tip.addScaledVector(down,-spec.pinchZ).sub(root);
            const span=clamp(aim.length(),Math.abs(a-b)+.005,a+b-.005);
            wrist.lerp(aim.setLength(span).add(root),mix);
            reach=wrist.distanceTo(root);
            axis.lerp(new V(side*.34,1,-.12),mix);
            const hand=pose[arm+1],finger=pose[arm+2];
            const grip=hand.clone().invert().multiply(finger);
            const radial=new V(-side,.08,.43);
            const normal=radial.cross(down).normalize();
            frame.makeBasis(normal,new V().crossVectors(down,normal),down).premultiply(body);
            rotation.setFromRotationMatrix(hand).slerp(restQ.setFromRotationMatrix(frame),mix);
            hand.makeRotationFromQuaternion(rotation).setPosition(next.copy(wrist).applyMatrix4(body));
            finger.copy(hand).multiply(grip);
          }
          const line=next.subVectors(wrist,root).normalize();
          const h=(a*a-b*b+reach**2)/(2*reach);
          axis.addScaledVector(line,-axis.dot(line)).normalize();
          const elbow=root.clone().addScaledVector(line,h).addScaledVector(axis,Math.sqrt(Math.max(0,a*a-h*h)));
          segment(i,0,root,elbow,1);
          segment(i,1,elbow,wrist,1);
          pose[slot(i)+2].copy(pose[arm+1]).scale(factor.setScalar(size)).multiply(basis).multiply(origins[i][2]);
          pose[slot(i)+3].copy(pose[arm+2]).scale(factor.setScalar(fingerSize)).multiply(closed).multiply(origins[i][5]);
          // 防御時は原標本で噛み合っていた位置に両鋏を戻す。
          if(id==='box'&&!worldScale){
            const wristOrigin=chains[i][2];
            for(let j=0;j<4;j++){
              const mat=pose[slot(i)+j], mix=(1-motion.control)*(.74+.26*motion.amount);
              local.copy(body);
              if(j>=2)local.multiply(new Matrix4().makeTranslation(wristOrigin.x,wristOrigin.y,wristOrigin.z))
                .scale(factor.setScalar(size)).multiply(origins[i][2]);
              mat.decompose(point,rotation,factor);
              local.decompose(next,restQ,restS);
              mat.compose(point.lerp(next,mix),rotation.slerp(restQ,mix),factor.lerp(restS,mix));
            }
          }
        },
        mouth(){
          pose[25].copy(body);
          for(let i=10;i<chains.length;i++){
            const p=chains[i][0];
            pose[slot(i)].copy(body).multiply(local.makeTranslation(p.x,p.y,p.z))
              .multiply(local.makeRotationZ((i===10?1:-1)*(revised?.025:.19)*motion.amount*Math.sin(motion.phase*3+i))).multiply(origins[i][0]);
          }
        }
      };
    }
  };
}
