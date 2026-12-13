import { Matrix4, Quaternion, Vector3, NoColorSpace, type SkinnedMesh, type MeshStandardMaterial, type BufferGeometry } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { legBone, legTip, clawShape, type CrabShape } from '../crabModel';
import type { TriMesh } from '../../render/pixelmesh/MeshBuild';
import url from './sawagani-rig.glb?url';

type V = Vector3;
const v = (x=0,y=0,z=0) => new Vector3(x,y,z);
const unit = .58 / 1.90;

// 原本のバインド姿勢の節軸を、操作用の骨の局所座標へ移す。軸に直交する断面は実測のまま。
function align(a:V,b:V,start:V,end:V,thickness=unit) {
  const from=b.clone().sub(a), to=end.clone().sub(start);
  const length=to.length()/from.length();
  const q=new Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
  return (p:V) => {
    const d=p.clone().sub(a);
    const height=from.dot(d);
    return d.multiplyScalar(thickness).addScaledVector(from,(length-thickness)*height)
      .applyQuaternion(q).add(start);
  };
}

export async function realSkin(shape:CrabShape) {
  const {scene}=await new GLTFLoader().loadAsync(url);
  const mesh=scene.getObjectByProperty('isSkinnedMesh',true) as SkinnedMesh<BufferGeometry,MeshStandardMaterial>;
  const g=mesh.geometry, texture=mesh.material.map!;
  const {position,uv,skinIndex,skinWeight}=g.attributes;
  const image=texture.image as {width:number;height:number};
  if(position.count!==20869 || g.index?.count!==38322 || mesh.skeleton.bones.length!==183 ||
    image.width!==2048 || image.height!==2048) throw Error('サワガニ原本の版が違います');
  texture.colorSpace=NoColorSpace; // 本編の照明入力は表示用 RGB
  const ids=mesh.skeleton.bones.map(b=>Number(b.name.slice(4)));
  const joint=(id:number)=>v().setFromMatrixPosition(mesh.skeleton.boneInverses[ids.indexOf(id)].clone().invert());
  const body=new Matrix4().makeRotationX(.41);
  const map=Array.from({length:183},()=>({bone:0,local:(p:V)=>p.clone().sub(v(-.015,.34,.225)).applyMatrix4(body).multiplyScalar(unit)}));
  function part(first:number,last:number,bone:number,local:(p:V)=>V) {
    for(let i=first;i<=last;i++)map[i]={bone,local};
  }

  // 各列の基節、膝、指節、爪先。原本で折り畳まれた脚を節ごとに伸ばす。
  const feet=[
    [89,92,94,-.93,-1.02,.66],[96,99,101,-1.05,-1.5,-.66],
    [102,105,107,-.51,-.94,-1.4],[108,111,113,-.07,-.39,-1.67],
    [139,142,144,2.51,-.30,.63],[145,148,150,2.48,-.93,-.26],
    [151,154,156,2.21,-.54,-1.31],[157,159,161,1.79,-.13,-1.54],
  ];
  feet.forEach(([hip,knee,toe,x,y,z],i)=>{
    const s=i<4?-1:1, l=shape.legs[i%4], tip=legTip(l), upper=legBone(s,i%4,false);
    const ankle=knee+1;
    const base=knee-1;
    part(hip,base-1,upper,align(joint(hip),joint(base),v(),v(s*.051)));
    part(base,base,upper,align(joint(base),joint(knee),v(s*.051),v(s*l.l1)));
    const mid=v(s*.39*l.a,.003);
    part(knee,knee,upper+1,align(joint(knee),joint(ankle),v(),mid,.255));
    part(ankle,ankle,upper+1,align(joint(ankle),joint(toe),mid,v(s*l.a),.245));
    part(toe,toe,upper+1,align(joint(toe),v(x,y,z),v(s*l.a),v(s*tip.u,tip.v),.198));
  });

  for(const left of [false,true]){
    const arm=left?1:4, claw=clawShape(shape,left?'L':'R');
    const shoulder=left?164:64, wrist=left?168:67, hinge=left?172:77;
    const hand=joint(wrist), pivot=joint(hinge), root=joint(shoulder);
    const fixed=left?v(.69,-1.03,1.48):v(-2.60,-.37,1.99);
    const moving=left?v(.49,-.96,1.86):v(-2.97,.08,2.19);
    const elbow=joint(wrist-1), mid=v(left?.017:-.017,.013,claw.armLength*.67);
    part(shoulder,wrist-2,arm,align(root,elbow,v(),mid,.245));
    part(wrist-1,wrist-1,arm,align(elbow,hand,mid,v(0,0,claw.armLength),.235));
    // 掌の平面を手首・蝶番・不動指で決め、左右別々に噛み合わせる。
    const forward=fixed.clone().sub(hand), lift=pivot.clone().sub(hand);
    const width=lift.clone().cross(forward).normalize();
    const basis=new Matrix4().makeBasis(width,lift,forward).invert();
    const h=v(...claw.fingerHinge);
    const goal=new Matrix4().makeBasis(v(left?.21:.19),h,v(0,-claw.gripContact,claw.pinchZ)).multiply(basis);
    const palm=(p:V)=>{
      const q=p.clone().sub(hand).applyMatrix4(goal);
      const t=Math.min(1,Math.max(0,q.z/claw.pinchZ));
      // 掌心を膨らませて腹側に丸みを戻す。支点と接触端は固定する。
      q.y+=(q.y-h.y*t)*Math.sin(t*Math.PI)*.58;
      return q;
    };
    part(wrist,left?176:85,arm+1,palm);
    part(hinge,left?173:79,arm+2,align(pivot,moving,v(),v(0,claw.gripContact,claw.pinchZ).sub(h),.2));
  }
  for(const s of [1,-1]){
    const first=s===1?127:130;
    const [x,y,z]=shape.mouthHinge;
    const local=map[0].local;
    part(first,first+2,s===1?23:24,p=>local(p).sub(v(s*x,y,z)));
  }

  // 同一骨内は原本の混合ウェイトで曲面を保つ。切断境界でだけ頂点を分け、
  // マスクされた脚と生きている甲をつなぐ三角形を残さない。
  const pos:number[]=[], coords:number[]=[], bones:number[]=[], indices:number[]=[];
  const lookup=new Map<number,number>();
  const points=Array.from({length:position.count},(_,i)=>v().fromBufferAttribute(position,i));
  const weights=points.map((_,i)=>Array.from({length:4},(_,k)=>({
    ...map[ids[skinIndex.getComponent(i,k)]],w:skinWeight.getComponent(i,k)
  })).filter(t=>t.w>0));
  // 同位置の UV 分割は法線と輪郭検査だけで溶接。画像座標は各面の原本値を残す。
  const welded=new Map<string,number>(), smooth:number[]=[];
  const vertex=(i:number,bone:number,near:number)=>{
    const key=i*25+bone, existing=lookup.get(key);
    if(existing!==undefined)return existing;
    const dest=v(), p=points[i];
    let total=0;
    for(const t of weights[i])if(t.bone===bone){dest.addScaledVector(t.local(p),t.w);total+=t.w;}
    if(total)dest.divideScalar(total);
    else {
      // ごく細い境界面で隣の骨しか影響しない頂点は最寄りの縁に寄せる。
      const edge=weights[near].find(t=>t.bone===bone)!;
      dest.copy(edge.local(p));
    }
    const index=bones.length;
    lookup.set(key,index);
    const weldKey=bone+':'+p.toArray().join(',');
    if(!welded.has(weldKey))welded.set(weldKey,index);
    smooth.push(welded.get(weldKey)!);
    pos.push(dest.x,dest.y,dest.z);coords.push(uv.getX(i),uv.getY(i));bones.push(bone);
    return index;
  };
  const score=new Float32Array(25);
  for(let i=0;i<g.index.count;i+=3) {
    score.fill(0);
    const face=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
    for(const k of face)for(const t of weights[k])score[t.bone]+=t.w;
    const bone=score.indexOf(Math.max(...score));
    const near=face.find(k=>weights[k].some(t=>t.bone===bone))!;
    for(const k of face)indices.push(vertex(k,bone,near));
  }

  // 指の先・足先の実測誤差を先端側だけで吸収。根元と関節の切り口は動かさない。
  function contact(bone:number,axis:0|2,sign:number,tip:V) {
    let last=-1;
    for(let i=0;i<bones.length;i++)if(bones[i]===bone &&
      (last<0||sign*pos[3*i+axis]>sign*pos[3*last+axis]))last=i;
    const delta=tip.sub(v().fromArray(pos,last*3)),length=pos[last*3+axis];
    for(let i=0;i<bones.length;i++)if(bones[i]===bone) {
      const t=Math.max(0,(pos[3*i+axis]/length-.61)/.39);
      for(let k=0;k<3;k++)pos[i*3+k]+=t*delta.getComponent(k);
    }
  }
  for(const side of [1,-1] as const) {
    shape.legs.forEach((l,i)=>{
      const {u,v:y}=legTip(l);
      contact(legBone(side,i,true),0,side,v(side*u,y));
    });
    const c=clawShape(shape,side===1?'L':'R'), hand=side===1?2:5;
    contact(hand,2,1,v(0,-c.gripContact,c.pinchZ));
    contact(hand+1,2,1,v(0,c.gripContact,c.pinchZ).sub(v(...c.fingerHinge)));
  }

  // 各骨の切り口を閉じる。元の面には手を加えず、境界を一周して内側に扇を張る。
  const boundary=new Map<number,[number,number]>(), stride=bones.length;
  for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++) {
    const x=indices[i+j], y=indices[i+(j+1)%3], a=smooth[x], b=smooth[y];
    if(!boundary.delete(b*stride+a))boundary.set(a*stride+b,[x,y]);
  }
  const edges=[...boundary.values()];
  while(edges.length) {
    const loop=[edges.pop()!];
    while(smooth[loop[0][0]]!==smooth[loop[loop.length-1][1]]) {
      const end=smooth[loop[loop.length-1][1]];
      // 一点で接する二つの切り口には別々の中心を作る（一本の辺に四面を集めない）。
      const repeat=loop.findIndex(e=>smooth[e[0]]===end);
      if(repeat>=0) {
        edges.push(...loop.splice(0,repeat));
        break;
      }
      const next=edges.findIndex(e=>smooth[e[0]]===end);
      if(next<0)throw Error('サワガニの切断境界が閉じません');
      loop.push(edges.splice(next,1)[0]);
    }
    const center=v(),face=v(),a=v(),b=v();
    for(const [x] of loop)center.add(a.fromArray(pos,x*3));
    center.divideScalar(loop.length);
    for(const [x,y] of loop)face.add(a.fromArray(pos,y*3).sub(center).cross(b.fromArray(pos,x*3).sub(center)));
    center.addScaledVector(face.normalize(),.009);
    const hub=bones.length;
    for(const [x,y] of loop) {
      indices.push(y,x,bones.length);
      bones.push(bones[x]);smooth.push(hub);
      pos.push(center.x,center.y,center.z);
      coords.push((coords[2*x]+coords[2*y])*.5,(coords[2*x+1]+coords[2*y+1])*.5);
    }
  }
  const n=bones.length, normal=new Float32Array(pos.length);
  const ab=v(),ac=v(),a=v();
  for(let i=0;i<indices.length;i+=3){
    a.fromArray(pos,3*indices[i]);
    ab.fromArray(pos,3*indices[i+1]).sub(a).cross(ac.fromArray(pos,3*indices[i+2]).sub(a));
    for(let k=i;k<i+3;k++)for(let j=0;j<3;j++)normal[3*smooth[indices[k]]+j]+=ab.getComponent(j);
  }
  for(let i=0;i<n;i++)a.fromArray(normal,3*smooth[i]).normalize().toArray(normal,3*i);
  const tri:TriMesh={vertexCount:n,triCount:indices.length/3,pos:new Float32Array(pos),nrm:normal,
    index:new Uint32Array(indices),bone:new Uint8Array(bones),misc:Uint8Array.from({length:n*2},(_,i)=>i%2?0:255),
    col:new Uint8Array(n*3).fill(154)};
  g.dispose();mesh.material.dispose();
  return {tri,uv:new Float32Array(coords),texture};
}
