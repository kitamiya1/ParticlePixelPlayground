import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { displayColor } from './AquaPixel';
import { softenFabric, fabricLimit } from './StudyFabric';
import { kitSource, kitStudies, shelfIds } from './StudyKits';

export const samples = [...kitStudies.map(([id])=>'home:'+id),...shelfIds];
const urls=import.meta.glob<string|Record<string,string>>(['./home/*/*.glb','./room-*-kit.glb'],{query:'?url',import:'default',eager:true});

// 開発時は取得版、公開時は同じ部品・画像を使う品別のGLB。
export function kitUrl(id:string){
  const kit=kitSource(id)!;
  const src=urls['./home/'+kit.slug+'/'+kit.slug+'.glb']??urls['./'+kit.slug+'.glb'];
  return typeof src==='string'?src:src[kit.prefix];
}

// 現行の頂点色データを同じ光源で観察する対照。格納された表示用 RGB を線形に戻す。
export function litVertexColors(joint:THREE.Matrix4) {
  const mat=new THREE.MeshStandardMaterial({roughness:1,metalness:0,side:THREE.DoubleSide});
  displayColor(mat);
  const output=mat.onBeforeCompile;
  mat.onBeforeCompile=(shader,renderer)=>{
    output(shader,renderer);
    shader.uniforms.joint={value:joint};
    shader.vertexShader='attribute float aBone; attribute vec3 aColor; uniform mat4 joint; varying vec3 pigment;\n'+
      shader.vertexShader
        .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
          if(aBone>.5) objectNormal=mat3(joint)*objectNormal;
          pigment=aColor;`)
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          if(aBone>.5) transformed=(joint*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader='varying vec3 pigment;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      'diffuseColor.rgb=sRGBTransferEOTF(vec4(pigment,1.)).rgb;');
  };
  return mat;
}

export function meshCost(root:THREE.Object3D) {
  let calls=0,faces=0,bytes=0;
  const buffers=new Set<ArrayBufferLike>(), images=new Set<THREE.Texture['source']>();
  root.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    const geo:THREE.BufferGeometry=node.geometry;
    calls++;
    faces+=(geo.index?.count??geo.attributes.position.count)/3;
    for(const attr of [geo.index,...Object.values(geo.attributes)]){
      if(!attr||buffers.has(attr.array.buffer))continue;
      buffers.add(attr.array.buffer);
      bytes+=attr.array.byteLength;
    }
    for(const tex of Object.values(node.material)){
      if(!(tex instanceof THREE.Texture)||images.has(tex.source))continue;
      images.add(tex.source);
      bytes+=tex.image.width*tex.image.height*4*(tex.generateMipmaps?4/3:1);
    }
  });
  return faces.toLocaleString()+' 面 / '+calls+' 描画 / '+(bytes/1048576).toFixed(2)+' MiB';
}

// 台帳のキットは独立した最上位ノードの集合。該当しない品の画像はデコードしない。
// 原本と移植は同じ画像を使い、移植だけを同一材質・同一関節ごとに結合する。
export async function loadMaterials(id:string, signal:AbortSignal, field=false) {
  const kit=kitSource(id)!;
  const start=performance.now();
  const [{GLTFLoader},response]=await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    fetch(kitUrl(id),{signal}),
  ]);
  if(!response.ok)throw new Error('GLB '+response.status);
  const bytes=await response.arrayBuffer();
  const loader=new GLTFLoader();
  loader.register(({json})=>({
    name:'HouseholdSelection',
    beforeRoot(){
      for(const scene of json.scenes)
        scene.nodes=scene.nodes.filter((i:number)=>json.nodes[i].name.startsWith(kit.prefix));
      return null;
    },
  }));
  const {scene}=await loader.parseAsync(bytes,'');
  const decoded=performance.now();
  const cloth=fabricLimit(id);
  const original=new THREE.Group(), port=new THREE.Group();
  const moving:THREE.Group[]=[];
  const materials=new Map<THREE.MeshStandardMaterial,THREE.MeshStandardMaterial>();
  const geometries=new Set<THREE.BufferGeometry>();
  const textures=new Set<THREE.Texture>();
  const dispose=()=>{
    original.removeFromParent();
    port.removeFromParent();
    for(const g of geometries)g.dispose();
    for(const [m,copy] of materials){if(m!==copy)m.dispose();copy.dispose();}
    for(const tex of textures)tex.dispose();
    for(const image of new Set([...textures].map(t=>t.image)))if(image instanceof ImageBitmap)image.close();
  };
  // 先に m → mm とキット内の横並びを解消。関節の原点・向きは登録済みの mm 座標。
  // 原点：x のずれ（数）または底面の中央 [x, y, z]（kits.json）
  const c=Array.isArray(kit.center)?kit.center:[kit.center,0,0];
  const mm=new THREE.Matrix4().makeScale(1000,1000,1000).setPosition(-c[0],-c[1],-c[2]);
  scene.updateMatrixWorld(true);
  try {
    for(const movable of [false,true]){
      const parts=new Map<THREE.MeshStandardMaterial,THREE.BufferGeometry[]>();
      const src=new THREE.Group(), dst=new THREE.Group();
      original.add(src);
      port.add(dst);
      if(movable)moving.push(src,dst);
      for(const part of scene.children){
        if((!!kit.moving&&part.name===kit.prefix+kit.moving)!==movable)continue;
        part.traverse(node=>{
          if(!(node instanceof THREE.Mesh))return;
          const mat:THREE.MeshStandardMaterial=node.material;
          if(!materials.has(mat)){
            const copy=mat.clone();
            displayColor(mat);
            displayColor(copy);
            materials.set(mat,copy);
            for(const v of Object.values(mat))if(v instanceof THREE.Texture)textures.add(v);
          }
          const transform=new THREE.Matrix4().multiplyMatrices(mm,node.matrixWorld);
          if(!field){
            const reference=new THREE.Mesh(node.geometry,mat);
            reference.applyMatrix4(transform);
            src.add(reference);
            geometries.add(node.geometry);
          }
          if(!parts.has(mat))parts.set(mat,[]);
          const piece=node.geometry.clone().applyMatrix4(transform);
          parts.get(mat)!.push(cloth?softenFabric(piece,part.name):piece);
        });
      }
      for(const [mat,pieces] of parts){
        const merged=mergeGeometries(pieces);
        if(!merged)throw new Error('GLB の頂点属性が一致しません');
        geometries.add(merged);
        dst.add(new THREE.Mesh(merged,materials.get(mat)!));
      }
    }
    if(!materials.size || (kit.moving&&!moving[1].children.length))throw new Error('GLB の部品不足');
    // 材質が参照する画像ごとに一度だけ縮小。法線・ORMも元の色空間を維持する。
    const limit=cloth||1024;
    const scaled=new Map<THREE.Texture['source'],THREE.Source<ImageBitmap>>();
    for(const copy of materials.values())for(const [key,tex] of Object.entries(copy)){
      signal.throwIfAborted();
      if(!(tex instanceof THREE.Texture))continue;
      const {width,height}=tex.image,scale=limit/Math.max(width,height);
      if(scale>=1)continue;
      let source=scaled.get(tex.source);
      if(!source){
        const bitmap=await createImageBitmap(tex.image,{resizeWidth:Math.max(1,Math.round(width*scale)),
          resizeHeight:Math.max(1,Math.round(height*scale)),resizeQuality:'high',colorSpaceConversion:'none',premultiplyAlpha:'none'});
        source=new THREE.Source(bitmap);
        scaled.set(tex.source,source);
      }
      const small=tex.clone();
      small.source=source;
      small.needsUpdate=true;
      textures.add(small);
      Object.assign(copy,{[key]:small});
    }
    if(field){
      const keep=new Set<THREE.Texture>();
      for(const copy of materials.values())for(const tex of Object.values(copy))if(tex instanceof THREE.Texture)keep.add(tex);
      for(const tex of textures)if(!keep.has(tex)){
        tex.dispose();
        if(tex.image instanceof ImageBitmap)tex.image.close();
        textures.delete(tex);
      }
      materials.clear();
      // 解放時は移植版だけが残る。原本の画像や形を参照し続けない。
      port.traverse(node=>{if(node instanceof THREE.Mesh)materials.set(node.material,node.material);});
    }
    const maps=[...materials.values()].map(copy=>({copy,normalMap:copy.normalMap,roughnessMap:copy.roughnessMap,
      metalnessMap:copy.metalnessMap,aoMap:copy.aoMap,metalness:copy.metalness,roughness:copy.roughness}));
    const merged=performance.now();
    return {original,port,dispose,
      timing:`GLB ${(bytes.byteLength/1048576).toFixed(2)} MiB ・ 取得と展開 ${Math.round(decoded-start)} ms ・ 結合 ${(merged-decoded).toFixed(1)} ms`,
      pose(matrix:THREE.Matrix4){
        for(const group of moving){group.matrixAutoUpdate=false;group.matrix.copy(matrix);group.matrixWorldNeedsUpdate=true;}
      },
      surface(mode:string){
        for(const mat of maps){
          const copy=mat.copy;
          copy.normalMap=mode==='normal'?null:mat.normalMap;
          copy.roughnessMap=mode==='orm'?null:mat.roughnessMap;
          copy.metalnessMap=mode==='orm'?null:mat.metalnessMap;
          copy.metalness=mode==='orm'?0:mat.metalness;
          copy.roughness=mode==='orm'?1:mat.roughness;
          copy.aoMap=mode==='ao'?null:mat.aoMap;
          copy.needsUpdate=true;
        }
      },
    };
  }catch(e){dispose();throw e;}
}
