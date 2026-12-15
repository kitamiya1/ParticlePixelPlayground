import { AnimationMixer, Matrix4, Quaternion, Vector3, NoColorSpace, type SkinnedMesh, type MeshStandardMaterial, type BufferGeometry } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CRAB_BONE_COUNT, LEGACY_SHAPE, legBone, type CrabShape } from '../crabModel';
import type { CrabSurface } from '../AquariumRenderer';
import { legWidth, type CrabDimensions } from '../AquaCrabBody';
import { clamp } from '../../core/math';
import { SawaganiGait } from './SawaganiGait';
import { SAWAGANI_POSE_COUNT } from '../AquaSawagani';
import url from './sawagani-rig.glb?url';

type V = Vector3;
type Point = [number,number,number];
const v = (x=0,y=0,z=0) => new Vector3(x,y,z);
const unit = .58 / 1.90;
const center = v(-.015,.32,.195);
// +Z が頭側。胸板の前後の基節列を基準に構え、背甲の丸みと後縁の下りは残す。
const pitchCorrection = .30;
const blueAngle = .465 - pitchCorrection;
const level = new Matrix4().makeRotationX(pitchCorrection);
const convert = (p:V) => p.sub(center).applyMatrix4(level).multiplyScalar(unit);
const rows = [[89,94],[96,101],[102,107],[108,113],[139,144],[145,150],[151,156],[157,161]];
const sides = ['R','L'] as const;
const axes = (z:V,y:V) => {
  const x=y.clone().cross(z).normalize();
  return new Matrix4().makeBasis(x,z.clone().cross(x).normalize(),z.normalize());
};

// 指先を含む各節のバインド位置を保存。初期コマは折り畳まれた節の「ねじれ」の基準だけに使う。
export async function realSkin() {
  const {scene,animations}=await new GLTFLoader().loadAsync(url);
  const mesh=scene.getObjectByProperty('isSkinnedMesh',true) as SkinnedMesh<BufferGeometry,MeshStandardMaterial>;
  const g=mesh.geometry, texture=mesh.material.map!;
  const {position,normal,uv,skinIndex,skinWeight}=g.attributes;
  const image=texture.image as {width:number;height:number};
  const skeleton=mesh.skeleton;
  const ids=skeleton.bones.map(b=>Number(b.name.slice(4)));
  if(position.count!==20869 || g.index?.count!==38322 || new Set(ids).size!==183 ||
    animations[0].tracks.length!==549 || image.width!==2048 || image.height!==2048)
    throw Error('サワガニ原本の版が違います');
  texture.colorSpace=NoColorSpace;
  const mixer=new AnimationMixer(scene);
  mixer.clipAction(animations[0]).play();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  const bind:V[]=[], initial:Quaternion[]=[];
  const tilt=new Quaternion().setFromRotationMatrix(level);
  ids.forEach((id,i)=>{
    const inverse=skeleton.boneInverses[i];
    bind[id]=convert(v().setFromMatrixPosition(inverse.clone().invert()));
    const rotation=skeleton.bones[i].matrixWorld.clone().multiply(inverse);
    initial[id]=new Quaternion().setFromRotationMatrix(rotation).premultiply(tilt).multiply(tilt.clone().invert()).normalize();
  });

  // 原本の全ウェイトを保持。胴に固定する細部と掌の補助骨だけを同じ変換にまとめる。
  const slot=new Uint8Array(ids.length), part=new Uint8Array(ids.length);
  let count=CRAB_BONE_COUNT;
  const group=(first:number,last:number,bodyPart:number)=>{
    slot.fill(count++,first,last+1);
    part.fill(bodyPart,first,last+1);
  };
  rows.forEach(([start,end],k)=>{
    for(let i=start;i<=end;i++)group(i,i,legBone(k<4?-1:1,k%4,i>=end-2));
  });
  // 原本の小鋏側（164–176）を腕の基部から鏡映。右の制御スロットは100を引いて対応させる。
  const mirror=v(-1,1,1);
  for(let i=164;i<=176;i++){
    bind[i-100]=bind[i].clone().multiply(mirror);
    const q=initial[i];
    initial[i-100]=new Quaternion(q.x,-q.y,-q.z,q.w);
  }
  for(let i=64;i<=85;i++)part[i]=4;
  for(const [a,w,h,last,arm] of [[64,68,72,76,4],[164,168,172,176,1]]){
    for(let i=a;i<w;i++)group(i,i,arm);
    group(w,last,arm+1);
    group(h,h+1,arm+2);
  }
  group(127,129,23);
  group(130,132,24);
  const shellSlot=count++;
  if(count!==SAWAGANI_POSE_COUNT)throw Error('保存姿勢の関節数と一致しません');
  const tips=new Map<number,V>();
  for(const id of [...rows.map(r=>r[1]),170,173])tips.set(id,bind[id]);
  const source=Array.from({length:position.count},(_,i)=>{
    const p=convert(v().fromBufferAttribute(position,i));
    const id=ids[skinIndex.getX(i)];
    const prev=tips.get(id);
    if(prev&&p.distanceToSquared(bind[id])>prev.distanceToSquared(bind[id]))tips.set(id,p);
    return p;
  });

  tips.set(70,tips.get(170)!.clone().multiply(mirror));
  tips.set(73,tips.get(173)!.clone().multiply(mirror));

  // 部位境界でだけ同じ頂点を複製。両側とも同じ4ウェイトなので健常時は継ぎ目が開かない。
  const pos:number[]=[],nrm:number[]=[],coords:number[]=[],bones:number[]=[],indices:number[]=[];
  const weights:number[]=[],joints:number[]=[],red:number[]=[],blue:number[]=[];
  const lookup=new Map<number,number>(),score=new Float32Array(CRAB_BONE_COUNT);
  function emit(face:number[],bone:number,reflect:boolean){
    for(const i of face){
      const key=i*CRAB_BONE_COUNT+bone;
      let dest=lookup.get(key);
      if(dest===undefined){
        dest=bones.length;
        lookup.set(key,dest);
        const p=source[i], sign=reflect?-1:1;
        pos.push(p.x*sign,p.y,p.z);
        const n=v().fromBufferAttribute(normal,i).transformDirection(level);
        nrm.push(n.x*sign,n.y,n.z);
        coords.push(uv.getX(i),uv.getY(i));
        bones.push(bone);
        for(let j=0;j<4;j++){
          const id=ids[skinIndex.getComponent(i,j)];
          const joint=reflect?(id>=164&&id<=176?slot[id-100]:0):slot[id];
          joints.push(joint||shellSlot);
          weights.push(skinWeight.getComponent(i,j));
        }
        // 青灰色の部位境界は従来の座標で判定する。
        const oldY=p.y*Math.cos(blueAngle)-p.z*Math.sin(blueAngle);
        const dorsal=!bone&&oldY>-.026;
        const pale=bone===3||bone===6||bone>=23||!bone&&!dorsal;
        const id=ids[skinIndex.getX(i)];
        const membrane=skinWeight.getX(i)<.73;
        const tip=tips.has(id)&&p.distanceTo(tips.get(id)!)<((id===173||id===170) ? .075 : .035);
        const back=clamp((-p.z-.03)*6,0,1);
        const pigment=!bone?(p.y<-.066?[224,184,144]:p.y>.025?[95+68*back,47+23*back,39]:[149,68,40])
          :bone>=23?[206,161,117]:tip?[242,193,131]:membrane?[210,144,96]:
          bone<=6?[225,115,54]:[209,89,41];
        red.push(...pigment);
        blue.push(...(dorsal?[99,159,186]:pale?[241,230,198]:[226,198,149]));
      }
      indices.push(dest);
    }
  }
  for(let f=0;f<g.index.count;f+=3){
    const face=[g.index.getX(f),g.index.getX(f+1),g.index.getX(f+2)];
    score.fill(0);
    for(const i of face)for(let j=0;j<4;j++)score[part[ids[skinIndex.getComponent(i,j)]]]+=skinWeight.getComponent(i,j);
    const bone=score.indexOf(Math.max(...score));
    if(bone>=4&&bone<=6)continue;
    emit(face,bone,false);
    if(bone>=1&&bone<=3)emit(face.reverse(),bone+3,true);
  }
  // 脚先8点、右の不動指・可動指、左の不動指・可動指。描画後の接地・把持検査にも使う。
  const contacts=[...rows.map(r=>r[1]),70,73,170,173].map(id=>{
    const reflected=id===70||id===73;
    const index=source.indexOf(tips.get(reflected?id+100:id)!);
    const dest=lookup.get(index*CRAB_BONE_COUNT+part[id]);
    if(dest===undefined)throw Error('サワガニの接触端が見つかりません');
    return dest;
  });
  const skin={texture,uv:new Float32Array(coords),joints:new Uint8Array(joints),weights:new Float32Array(weights),count};
  const tri:CrabSurface={skin,vertexCount:bones.length,triCount:indices.length/3,pos:new Float32Array(pos),
    nrm:new Float32Array(nrm),index:new Uint32Array(indices),bone:new Uint8Array(bones),
    col:new Uint8Array(red),misc:Uint8Array.from({length:bones.length*2},(_,i)=>i%2?0:255)};
  const cool={...tri,col:new Uint8Array(blue)};
  g.dispose();mesh.material.dispose();

  function shape(scale:number,d:CrabDimensions,paddle=false):CrabShape {
    const shell=d.shellThickness??1, leg=scale*(d.legLength??1);
    const bodyPoint=(p:V)=>v(p.x,p.y*shell,p.z).multiplyScalar(scale);
    const legs=rows.map(([first,end],k)=>{
      const base=end-3, side=k<4?-1:1, row=k%4;
      const root=bodyPoint(bind[first]);
      // 胸板に埋まる第1支点は固定。付け根から長節までを一緒に振り、節長を保って高低差を吸収。
      const offset=bind[base].clone().sub(bind[first]);
      const hinge=v(-offset.z,0,offset.x).normalize();
      const pitch=Math.asin(clamp((-.106*scale*shell-root.y)/(leg*offset.length()),-.84,.84))
        -Math.asin(offset.y/offset.length());
      const socket=new Quaternion().setFromAxisAngle(hinge,pitch);
      const hip=offset.applyQuaternion(socket).multiplyScalar(leg).add(root);
      const lengths=[base,base+1,base+2,end].map(i=>bind[i].distanceTo(i===end?tips.get(i)!:bind[i+1])*leg);
      const reach=lengths.reduce((a,b)=>a+b);
      const yaw=[.79,.25,-.31,-.99][row];
      const span=reach*[.57,.55,.57,.60][row];
      return {first,end,base,side,root,socket,hip,lengths,yaw,span};
    });
    const arms=sides.map((side,k)=>{
      const left=side==='L', sign=left?1:-1;
      const first=left?164:64, wrist=left?168:68, hinge=left?172:72;
      const growth=d[`clawSize${side}`]??1;
      const size=.90*scale*growth, length=.91*scale*(d[`armLength${side}`]??1);
      // 掌の厚みと高さは同側の腕の発達にも応じる。支点を同じ倍率で変換する。
      const depth=1.09*size*(1+.45*(growth-1)+.32*((d[`armThickness${side}`]??1)-1));
      // 顎脚の両脇から前へ。支点は外骨格と把持の共通原点。
      const root=bodyPoint(bind[first]);
      root.y+=.01*scale;
      root.z+=.018*scale;
      const fixed=tips.get(left?170:70)!, moving=tips.get(left?173:73)!;
      const forward=fixed.clone().sub(bind[wrist]),lift=bind[hinge].clone().sub(bind[wrist]);
      const pinchZ=forward.length()*size;
      const palm=axes(forward,lift).invert();
      const pivot=lift.applyMatrix4(palm).multiply(v(depth,depth,size));
      const axis=moving.clone().sub(bind[hinge]).applyMatrix4(palm);
      const closed=v(0,0,pinchZ).sub(pivot);
      const shut=new Quaternion().setFromUnitVectors(axis.clone().normalize(),closed.clone().normalize());
      // 閉鎖時の両端を合わせたうえで、可動指の回転を重ねる。
      const fingerSize=closed.length()/axis.length();
      const finger=new Matrix4().makeRotationFromQuaternion(shut).multiply(palm);
      const shoulder:Point=[sign*root.x,root.y,root.z];
      // 基節側を外に出した状態で、長節と腕節に少し曲げ代を残す。
      let lateral=0;
      for(let i=first;i<wrist-2;i++)lateral+=bind[i].distanceTo(bind[i+1]);
      const reach=bind[wrist-2].distanceTo(bind[wrist-1])+bind[wrist-1].distanceTo(bind[wrist]);
      const projected=reach*.93;
      const armLength=length*Math.sqrt(projected*projected-lateral*lateral);
      const spec={armLength,pinchZ,fingerHinge:pivot.toArray() as Point,gripLever:closed.length(),
        gripContact:.005*depth};
      return {first,wrist,hinge,size,depth,fingerSize,length,root,palm,finger,shoulder,spec};
    });
    const hinge=bodyPoint(bind[127]);
    const probes=legs.map(({hip,side,span,yaw,lengths})=>{
      const [l1,a,b,c]=lengths;
      const x=side*hip.x;
      return {hip:[x,hip.y,hip.z] as Point,l1,a:a+b,b:c,bend:.68,
        rest:{out:x+span*Math.cos(yaw),fwd:hip.z+span*Math.sin(yaw)}};
    });
    const shape:CrabShape={
      ...LEGACY_SHAPE,streamGait:true,bodyHeight:.245*scale*shell,radius:.267*scale*(1+(shell-1)*.25),
      legs:probes.slice(0,4),leftLegs:probes.slice(4),
      mouthHinge:hinge.toArray() as Point,mouth:{x:.014*scale,y:-.045*scale,z0:.285*scale,dz:.053*scale},
      shoulder:arms[0].shoulder,shoulders:{L:arms[1].shoulder,R:arms[0].shoulder},
      claws:{L:arms[1].spec,R:arms[0].spec},palm:{L:1,R:1},armYaw:.26,armPitch:-.13,
      clawFold:.33,idleOpen:.055,maxOpen:{L:.78,R:.78},maxFold:2.72,
      pressRadius:{L:.011*arms[1].depth,R:.011*arms[0].depth},
      articulate(pose){
        while(pose.length<count)pose.push(new Matrix4());
        const body=pose[0], mat=(i:number)=>pose[slot[i]];
        const matrix=new Matrix4(),rotation=new Quaternion(),direction=v(),unitScale=v();
        const normal=v(),deltaAxis=v(),segmentPoints=Array.from({length:7},()=>v());
        // 先頭コマから最短の回転で各節の軸を合わせる。節長を目標距離に合わせて伸ばさない。
        function segment(i:number,start:V,finish:V,length:number,width:number){
          const dir=direction.subVectors(tips.get(i)??bind[i+1],bind[i]).normalize();
          normal.copy(dir).applyQuaternion(initial[i]);
          rotation.setFromUnitVectors(normal,deltaAxis.subVectors(finish,start).normalize()).multiply(initial[i]);
          const m=mat(i).compose(start,rotation,unitScale.setScalar(width));
          if(width!==length){
            const stretch=matrix.identity(), delta=length/width-1;
            for(let a=0;a<3;a++)for(let b=0;b<3;b++)stretch.elements[4*a+b]+=delta*dir.getComponent(a)*dir.getComponent(b);
            m.multiply(stretch);
          }
          m.multiply(matrix.makeTranslation(-bind[i].x,-bind[i].y,-bind[i].z)).premultiply(body);
        }
        return {
          gait:new SawaganiGait(leg),
          legSegments:6,
          leg(sx,row,target,joints,avoidance=0){
            const {first,base,hip:restHip,root,socket,lengths,yaw}=legs[row+(sx===1?4:0)];
            // 壁際で足場を横へ逃がすときは胸板に固定した基節と長節で振りを分担。
            // 通常姿勢では原本の向きと支点をそのまま使う。
            const aim=Math.atan2(target.z-restHip.z,sx*(target.x-restHip.x));
            const k=row+(sx===1?4:0);
            const swivel=this.gait!.joint(k,0,clamp((aim-yaw)*.84,-1.04,1.04)*avoidance);
            const rotationY=swivel ? new Quaternion().setFromAxisAngle(v(0,1,0),-sx*swivel).multiply(socket) : socket;
            joints?.[0].copy(root).applyMatrix4(body);
            const width=scale*legWidth(d,row+(sx===1?0:4));
            const [a,b,c,e]=lengths;
            let start=root;
            // 左の最後の脚だけ基節が一つ短い。余分な区間をゼロ長にする。
            if (joints && base-first===1) joints[1].copy(joints[0]);
            for(let i=first;i<base;i++){
              const next=segmentPoints[i-first].subVectors(bind[i+1],bind[first]).applyQuaternion(rotationY).multiplyScalar(leg).add(root);
              joints?.[i-base+3].copy(next).applyMatrix4(body);
              segment(i,start,next,leg,width);
              start=next;
            }
            const hip=swivel ? start : restHip;
            const dx=sx*(target.x-hip.x), dz=target.z-hip.z, dy=target.y-hip.y;
            const angle=this.gait!.joint(k,1,clamp(Math.atan2(dz,dx),yaw+swivel-.72,yaw+swivel+.72));
            const horizontal=v(sx*Math.cos(angle),0,Math.sin(angle));
            const span=Math.max(.075*leg,dx*Math.cos(angle)+dz*Math.sin(angle));
            const reach=Math.hypot(span,dy);
            // 伸展時は腕節と指節を少しずつ伸ばす。下の三節を合成し、長節の角を余弦定理で解く。
            const flex=clamp((1-reach/(a+b+c+e))*3.05,.24,1.58);
            const carpus=.34*flex,toe=carpus+.69*flex;
            const u=b+c*Math.cos(carpus)+e*Math.cos(toe), h=c*Math.sin(carpus)+e*Math.sin(toe);
            const lower=Math.hypot(u,h), distance=clamp(reach,Math.abs(a-lower)+.001*leg,(a+lower)*.998);
            const incline=Math.atan2(dy,span);
            const lift=clamp(incline+Math.acos(clamp((a*a+distance*distance-lower*lower)/(2*a*distance),-1,1)),-.78,1.47);
            const down=incline-Math.acos(clamp((lower*lower+distance*distance-a*a)/(2*lower*distance),-1,1))+Math.atan2(h,u);
            let joint=hip;
            joints?.[2].copy(hip).applyMatrix4(body);
            for(let j=0;j<4;j++){
              const pitch=this.gait!.joint(k,j+2,j===0?lift:j===1?down:j===2?down-carpus:down-toe);
              const next=segmentPoints[2+j].copy(joint).addScaledVector(horizontal,lengths[j]*Math.cos(pitch));
              next.y+=lengths[j]*Math.sin(pitch);
              // 遊泳脚は最後の対の末端だけを太くする。節長・骨と原本の頂点は保つ。
              segment(base+j,joint,next,leg,width*(paddle && row===3 && j>=2 ? 1.7 : 1));
              joints?.[j+3].copy(next).applyMatrix4(body);
              // 被食・接触・切り離しの共通座標も実際の長節と腕節に追従。
              if(j<2)pose[legBone(sx,row,j===1)].copy(body).multiply(matrix.makeTranslation(joint.x,joint.y,joint.z))
                .multiply(matrix.makeRotationY(-sx*angle)).multiply(matrix.makeRotationZ(sx*pitch));
              joint=next;
            }
          },
          claw(sx){
            const k=sx===1?1:0, arm=k?1:4;
            const {first,wrist,hinge,size,depth,fingerSize,length,root,palm,finger,spec}=arms[k];
            const width=.91*scale*(d[k?'armThicknessL':'armThicknessR']??1);
            const local=matrix.copy(body).invert().multiply(pose[arm]);
            const wristPos=v(0,0,spec.armLength).applyMatrix4(local);
            const outside=v(sx,0,0).transformDirection(local);
            let start=root;
            for(let i=first;i<wrist-2;i++){
              const next=start.clone().addScaledVector(outside,bind[i+1].distanceTo(bind[i])*length);
              segment(i,start,next,length,width);
              start=next;
            }
            const a=bind[wrist-2].distanceTo(bind[wrist-1])*length;
            const b=bind[wrist-1].distanceTo(bind[wrist])*length;
            const line=wristPos.clone().sub(start), dist=line.length();
            const along=(a*a+dist*dist-b*b)/(2*dist);
            line.normalize();
            outside.addScaledVector(line,-outside.dot(line)).normalize();
            const elbow=start.clone().addScaledVector(line,along).addScaledVector(outside,Math.sqrt(Math.max(0,a*a-along*along)));
            segment(wrist-2,start,elbow,length,width);
            segment(wrist-1,elbow,wristPos,length,width);
            for(const [id,control,basis] of [[wrist,arm+1,palm],[hinge,arm+2,finger]] as const){
              const p=bind[id];
              mat(id).copy(pose[control]);
              if(id===wrist)mat(id).scale(unitScale.set(depth,depth,size));
              else mat(id).scale(unitScale.setScalar(fingerSize));
              mat(id).multiply(basis)
                .multiply(matrix.makeTranslation(-p.x,-p.y,-p.z));
            }
          },
          mouth(){
            pose[shellSlot].copy(body).scale(unitScale.set(scale,scale*shell,scale));
            for(const id of [127,130]){
              const p=bind[id];
              mat(id).copy(pose[part[id]]).scale(unitScale.setScalar(scale))
                .multiply(matrix.makeTranslation(-p.x,-p.y,-p.z));
            }
          }
        };
      }
    };
    return shape;
  }
  return {shape,texture,contacts,mesh:(blue:boolean)=>blue?cool:tri};
}
