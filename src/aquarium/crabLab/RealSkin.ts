import { AnimationMixer, Matrix4, Quaternion, Vector3, NoColorSpace, type SkinnedMesh, type MeshStandardMaterial, type BufferGeometry } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CRAB_BONE_COUNT, LEGACY_SHAPE, legBone, type CrabShape } from '../crabModel';
import type { CrabSurface } from '../AquariumRenderer';
import type { CrabDimensions } from '../AquaCrabBody';
import { clamp } from '../../core/math';
import url from './sawagani-rig.glb?url';

type V = Vector3;
type Point = [number,number,number];
const v = (x=0,y=0,z=0) => new Vector3(x,y,z);
const unit = .58 / 1.90;
const center = v(-.015,.32,.195);
const level = new Matrix4().makeRotationX(.465);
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
  for(const [a,w,h,last,arm] of [[64,67,77,85,4],[164,168,172,176,1]]){
    for(let i=a;i<w;i++)group(i,i,arm);
    group(w,last,arm+1);
    group(h,h+(arm===4?2:1),arm+2);
  }
  group(127,129,23);
  group(130,132,24);
  const shellSlot=count++;
  const tips=new Map<number,V>();
  for(const id of [...rows.map(r=>r[1]),68,79,170,173])tips.set(id,bind[id]);
  const source=Array.from({length:position.count},(_,i)=>{
    const p=convert(v().fromBufferAttribute(position,i));
    const id=ids[skinIndex.getX(i)];
    const prev=tips.get(id);
    if(prev&&p.distanceToSquared(bind[id])>prev.distanceToSquared(bind[id]))tips.set(id,p);
    return p;
  });

  // 部位境界でだけ同じ頂点を複製。両側とも同じ4ウェイトなので健常時は継ぎ目が開かない。
  const pos:number[]=[],nrm:number[]=[],coords:number[]=[],bones:number[]=[],indices:number[]=[];
  const weights:number[]=[],joints:number[]=[],red:number[]=[],blue:number[]=[];
  const lookup=new Map<number,number>(),score=new Float32Array(CRAB_BONE_COUNT);
  for(let f=0;f<g.index.count;f+=3){
    const face=[g.index.getX(f),g.index.getX(f+1),g.index.getX(f+2)];
    score.fill(0);
    for(const i of face)for(let j=0;j<4;j++)score[part[ids[skinIndex.getComponent(i,j)]]]+=skinWeight.getComponent(i,j);
    const bone=score.indexOf(Math.max(...score));
    for(const i of face){
      const key=i*CRAB_BONE_COUNT+bone;
      let dest=lookup.get(key);
      if(dest===undefined){
        dest=bones.length;
        lookup.set(key,dest);
        const p=source[i];
        pos.push(p.x,p.y,p.z);
        v().fromBufferAttribute(normal,i).transformDirection(level).toArray(nrm,nrm.length);
        coords.push(uv.getX(i),uv.getY(i));
        bones.push(bone);
        for(let j=0;j<4;j++){
          joints.push(slot[ids[skinIndex.getComponent(i,j)]]||shellSlot);
          weights.push(skinWeight.getComponent(i,j));
        }
        const dorsal=!bone&&p.y>-.026;
        const pale=bone===3||bone===6||bone>=23||!bone&&!dorsal;
        red.push(...(dorsal?[212,79,40]:pale?[233,193,149]:[255,105,28]));
        blue.push(...(dorsal?[99,159,186]:pale?[241,230,198]:[226,198,149]));
      }
      indices.push(dest);
    }
  }
  // 脚先8点、右の不動指・可動指、左の不動指・可動指。描画後の接地・把持検査にも使う。
  const contacts=[...tips.values()].map(p=>{
    const index=source.indexOf(p);
    const dest=lookup.get(index*CRAB_BONE_COUNT+part[ids[skinIndex.getX(index)]]);
    if(dest===undefined)throw Error('サワガニの接触端が見つかりません');
    return dest;
  });
  const skin={texture,uv:new Float32Array(coords),joints:new Uint8Array(joints),weights:new Float32Array(weights),count};
  const tri:CrabSurface={skin,vertexCount:bones.length,triCount:indices.length/3,pos:new Float32Array(pos),
    nrm:new Float32Array(nrm),index:new Uint32Array(indices),bone:new Uint8Array(bones),
    col:new Uint8Array(red),misc:Uint8Array.from({length:bones.length*2},(_,i)=>i%2?0:255)};
  const cool={...tri,col:new Uint8Array(blue)};
  g.dispose();mesh.material.dispose();

  function shape(scale:number,d:CrabDimensions):CrabShape {
    const shell=d.shellThickness??1, leg=scale*(d.legLength??1);
    const bodyPoint=(p:V)=>v(p.x,p.y*shell,p.z).multiplyScalar(scale);
    const legs=rows.map(([first,end],k)=>{
      const base=end-3, side=k<4?-1:1, row=k%4;
      const root=bodyPoint(bind[first]);
      const hip=bind[base].clone().sub(bind[first]).multiplyScalar(leg).add(root);
      const lengths=[base,base+1,base+2,end].map(i=>bind[i].distanceTo(i===end?tips.get(i)!:bind[i+1])*leg);
      const reach=lengths.reduce((a,b)=>a+b);
      const yaw=[.44,.115,-.25,-.78][row];
      const span=reach*[.755,.765,.76,.74][row];
      return {first,end,base,side,root,hip,lengths,yaw,span};
    });
    const arms=sides.map((side,k)=>{
      const left=side==='L', sign=left?1:-1;
      const first=left?164:64, wrist=left?168:67, hinge=left?172:77;
      const size=scale*(d[`clawSize${side}`]??1), length=scale*(d[`armLength${side}`]??1);
      const root=bodyPoint(bind[first]);
      const fixed=tips.get(left?170:68)!, moving=tips.get(left?173:79)!;
      const forward=fixed.clone().sub(bind[wrist]),lift=bind[hinge].clone().sub(bind[wrist]);
      const pinchZ=forward.length()*size;
      const palm=axes(forward,lift).invert();
      const pivot=lift.applyMatrix4(palm).multiplyScalar(size);
      const axis=moving.clone().sub(bind[hinge]).applyMatrix4(palm);
      const closed=v(0,0,pinchZ).sub(pivot);
      const shut=new Quaternion().setFromUnitVectors(axis.clone().normalize(),closed.clone().normalize());
      // 掌は一様倍率。可動指は支点を中心に回し、実測した左右の先端差は残す。
      const finger=new Matrix4().makeRotationFromQuaternion(shut).multiply(palm);
      const shoulder:Point=[sign*root.x,root.y,root.z];
      // 基節側を外に出した状態で、長節と腕節に少し曲げ代を残す。
      let lateral=0;
      for(let i=first;i<wrist-2;i++)lateral+=bind[i].distanceTo(bind[i+1]);
      const reach=bind[wrist-2].distanceTo(bind[wrist-1])+bind[wrist-1].distanceTo(bind[wrist]);
      const projected=reach*(left?.978:.93);
      const armLength=length*Math.sqrt(projected*projected-lateral*lateral);
      const spec={armLength,pinchZ,fingerHinge:pivot.toArray() as Point,gripLever:axis.length()*size,
        gripContact:Math.abs(closed.length()-axis.length()*size)*.5};
      return {first,wrist,hinge,size,length,root,palm,finger,shoulder,spec};
    });
    const hinge=bodyPoint(bind[127]);
    const probes=legs.map(({hip,side,span,yaw,lengths})=>{
      const [l1,a,b,c]=lengths;
      const x=side*hip.x;
      return {hip:[x,hip.y,hip.z] as Point,l1,a:a+b,b:c,bend:.68,
        rest:{out:x+span*Math.cos(yaw),fwd:hip.z+span*Math.sin(yaw)}};
    });
    const shape:CrabShape={
      ...LEGACY_SHAPE,streamGait:true,bodyHeight:.233*scale*shell,radius:.267*scale*(1+(shell-1)*.25),
      legs:probes.slice(0,4),leftLegs:probes.slice(4),
      mouthHinge:hinge.toArray() as Point,mouth:{x:.014*scale,y:-.045*scale,z0:.285*scale,dz:.053*scale},
      shoulder:arms[0].shoulder,shoulders:{L:arms[1].shoulder,R:arms[0].shoulder},
      claws:{L:arms[1].spec,R:arms[0].spec},palm:{L:1,R:1},armYaw:.39,armPitch:-.07,
      clawFold:.17,idleOpen:.12,maxOpen:{L:.61,R:.55},maxFold:2.72,
      pressRadius:{L:.011*arms[1].size,R:.016*arms[0].size},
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
          leg(sx,row,target){
            const {first,base,hip,root,lengths,yaw}=legs[row+(sx===1?4:0)];
            const width=scale*(d.legThickness??1);
            const [a,b,c,e]=lengths;
            let start=root;
            for(let i=first;i<base;i++){
              const next=segmentPoints[i-first].subVectors(bind[i+1],bind[first]).multiplyScalar(leg).add(root);
              segment(i,start,next,leg,width);
              start=next;
            }
            const dx=sx*(target.x-hip.x), dz=target.z-hip.z, dy=target.y-hip.y;
            const angle=clamp(Math.atan2(dz,dx),yaw-.49,yaw+.49);
            const horizontal=v(sx*Math.cos(angle),0,Math.sin(angle));
            const span=Math.max(.14*leg,dx*Math.cos(angle)+dz*Math.sin(angle));
            const reach=Math.hypot(span,dy);
            // 伸展時は腕節と指節を少しずつ伸ばす。下の三節を合成し、長節の角を余弦定理で解く。
            const flex=clamp((1-reach/(a+b+c+e))*4.8,.26,1.25);
            const carpus=.34*flex,toe=carpus+.69*flex;
            const u=b+c*Math.cos(carpus)+e*Math.cos(toe), h=c*Math.sin(carpus)+e*Math.sin(toe);
            const lower=Math.hypot(u,h), distance=clamp(reach,Math.abs(a-lower)+.001*leg,(a+lower)*.998);
            const incline=Math.atan2(dy,span);
            const lift=clamp(incline+Math.acos(clamp((a*a+distance*distance-lower*lower)/(2*a*distance),-1,1)),-.64,1.16);
            const down=incline-Math.acos(clamp((lower*lower+distance*distance-a*a)/(2*lower*distance),-1,1))+Math.atan2(h,u);
            let joint=hip;
            for(const [j,pitch] of [lift,down,down-carpus,down-toe].entries()){
              const next=segmentPoints[2+j].copy(joint).addScaledVector(horizontal,lengths[j]*Math.cos(pitch));
              next.y+=lengths[j]*Math.sin(pitch);
              segment(base+j,joint,next,leg,width);
              // 被食・接触・切り離しの共通座標も実際の長節と腕節に追従。
              if(j<2)pose[legBone(sx,row,j===1)].copy(body).multiply(matrix.makeTranslation(joint.x,joint.y,joint.z))
                .multiply(matrix.makeRotationY(-sx*angle)).multiply(matrix.makeRotationZ(sx*pitch));
              joint=next;
            }
          },
          claw(sx){
            const k=sx===1?1:0, arm=k?1:4;
            const {first,wrist,hinge,size,length,root,palm,finger,spec}=arms[k];
            const width=scale*(d[k?'armThicknessL':'armThicknessR']??1);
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
              mat(id).copy(pose[control]).multiply(basis).scale(unitScale.setScalar(size))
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
