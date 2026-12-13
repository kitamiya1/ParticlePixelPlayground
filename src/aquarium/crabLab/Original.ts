import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import url from './sawagani-rig.glb?url';
import { displayColor } from './Studio';

// 原本（SHA-256 は制作記録参照）。配置は親だけで行い、バインド姿勢や頂点を編集しない。
export async function loadOriginal(){
  const {scene,animations}=await new GLTFLoader().loadAsync(url);
  const clip=animations[0];
  const mesh=scene.getObjectByProperty('isSkinnedMesh',true) as THREE.SkinnedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
  const image=mesh.material.map?.image as {width:number,height:number}|undefined;
  if(mesh.geometry.index?.count!==38322||mesh.geometry.getAttribute('position').count!==20869||
    image?.width!==2048||image.height!==2048||mesh.skeleton.bones.length!==183||
    animations.length!==1||clip.tracks.length!==549)throw Error('配布版と異なるGLBです');
  displayColor(mesh.material);
  mesh.frustumCulled=false;
  function player(root:THREE.Object3D){
    const pivot=new THREE.Group(),alignment=new THREE.Group();
    // 甲の側縁間は約1.90。比較室の甲幅0.58に合わせる。
    alignment.scale.setScalar(.58/1.90);
    alignment.position.set(0,-.06,-.055);
    alignment.add(root);pivot.add(alignment);
    const mixer=new THREE.AnimationMixer(root);
    mixer.clipAction(clip).play();
    return {pivot,sample(frame:number){
      mixer.setTime(Math.min(clip.duration-1e-6,frame/24));
    }};
  }
  const source=player(scene),copy=clone(scene),control=player(copy);
  // GLTFLoader はノード名からピリオドを除く。可動指の局所回転だけを取り出す。
  function finger(name:string,closed:number){
    const bone=copy.getObjectByName(name)!;
    control.sample(1);
    const open=bone.quaternion.clone();
    control.sample(closed);
    const shut=bone.quaternion.clone();
    const ref=scene.getObjectByName(name)!;
    return (amount?:number)=>{
      if(amount===undefined)bone.quaternion.copy(ref.quaternion);
      else bone.quaternion.slerpQuaternions(shut,open,amount);
    };
  }
  const left=finger('Bone172',14),right=finger('Bone077',54);
  return {source,control,
    sample(frame:number,manual?:readonly [number,number]){
      source.sample(frame);
      control.sample(frame);
      // 同じ時刻に戻したときも前の手動値を残さない。
      left(manual?.[0]);
      right(manual?.[1]);
    }
  };
}
