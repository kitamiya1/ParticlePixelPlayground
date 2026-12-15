import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {check,types,validate} from './format';

export function meshData(data: ArrayBuffer){
  validate(new Uint8Array(data),types[4]);
  const view=new DataView(data),count=view.getUint32(4,true),frames=view.getUint32(8,true);
  const rgb=new Uint8Array(data,16+frames*count*6,count*3);
  const frame=(at:number)=>new Int16Array(data,16+at*count*6,count*3);
  return {count,frames,rgb,frame,duration:view.getFloat32(12,true)};
}
type Mesh=ReturnType<typeof meshData>;
export function thumbnail(mesh:Mesh,c:HTMLCanvasElement,yaw=.48){
  const ctx=c.getContext('2d')!,p=mesh.frame(0),w=c.width,h=c.height;
  ctx.clearRect(0,0,w,h);
  const coord=(i:number)=>{
    const x=p[i]/32767-.5,y=p[i+1]/32767-.5,z=p[i+2]/32767-.5;
    const depth=z*Math.cos(yaw)-x*Math.sin(yaw);
    return [w/2+(x*Math.cos(yaw)+z*Math.sin(yaw))*w*.66,h/2+(-y+depth*.32)*h*.66,depth+y*.32];
  };
  const faces=[];
  for(let i=0;i<p.length;i+=9){
    const a=coord(i),b=coord(i+3),d=coord(i+6);
    faces.push({a,b,d,z:a[2]+b[2]+d[2],i});
  }
  for(const {a,b,d,i} of faces.sort((a,b)=>a.z-b.z)){
    ctx.fillStyle='rgb('+mesh.rgb.slice(i,i+3).join(',')+')';
    ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(d[0],d[1]);ctx.fill();
  }
}
function inspect(buffer:ArrayBuffer){
  const v=new DataView(buffer);
  check(buffer.byteLength<=24_000_000&&v.getUint32(0,true)===0x46546c67&&v.getUint32(4,true)===2&&
    v.getUint32(8,true)===buffer.byteLength&&v.getUint32(16,true)===0x4e4f534a,'GLB 2.0（24 MB以下）を選んでください');
  const n=v.getUint32(12,true);
  check(n<2_000_000);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)),(key,value)=>{
    check(!['uri','extensions','__proto__','constructor','prototype'].includes(key),'外部参照・拡張なしの埋め込み GLB を使用してください');
    return value;
  });
  check(json.buffers?.length===1&&json.buffers[0].byteLength<=buffer.byteLength&&json.nodes?.length<=512&&
    (json.images?.length??0)<=8&&(json.animations?.length??0)<=24,'モデルの部品数・画像数が多すぎます');
  let budget=0;
  for(const a of json.accessors??[]){
    check(Number.isSafeInteger(a.count)&&a.count>=0&&a.count<=300000&&!a.sparse);
    budget+=a.count;
  }
  check(budget<=2000000,'モデルの頂点・アニメーションが多すぎます');
  let imagePixels=0;
  for(const image of json.images??[]){
    check(['image/png','image/jpeg'].includes(image.mimeType)&&Number.isInteger(image.bufferView));
    const b=json.bufferViews[image.bufferView],start=28+n+(b.byteOffset??0);
    check(Number.isSafeInteger(start)&&start>=28+n&&start+b.byteLength<=buffer.byteLength);
    const bytes=new DataView(buffer,start,b.byteLength);
    let width=0,height=0;
    if(image.mimeType==='image/png'){
      check(bytes.getUint32(0)===0x89504e47);width=bytes.getUint32(16);height=bytes.getUint32(20);
    }else{
      check(bytes.getUint16(0)===0xffd8);
      for(let i=2;i+9<bytes.byteLength;){
        const marker=bytes.getUint16(i),length=bytes.getUint16(i+2);
        if([0xffc0,0xffc1,0xffc2].includes(marker)){height=bytes.getUint16(i+5);width=bytes.getUint16(i+7);break;}
        check(length>=2);i+=length+2;
      }
    }
    imagePixels+=width*height;
    check(width>0&&height>0&&width<=4096&&height<=4096&&imagePixels<=20_000_000,'モデルのテクスチャを小さくしてください');
  }
  const visited=new Set<number>();
  function node(i:number){
    check(Number.isInteger(i)&&!visited.has(i)&&json.nodes[i]);
    visited.add(i);
    for(const child of json.nodes[i].children??[])node(child);
  }
  for(const scene of json.scenes??[]){visited.clear();for(const i of scene.nodes??[])node(i);}
}
// Sample the first clip in world space. The portable file contains no original names, URIs, extras or scripts.
export async function bake(file:File){
  const buffer=await file.arrayBuffer();
  inspect(buffer);
  const manager=new T.LoadingManager().setURLModifier(url=>{check(url.startsWith('blob:'));return url;});
  const {scene,animations}=await new GLTFLoader(manager).parseAsync(buffer,'');
  const mixer=new T.AnimationMixer(scene),clip=animations[0],materials=new Set<T.MeshStandardMaterial>();
  const parts:T.Mesh[]=[];
  scene.traverse(o=>{if(o instanceof T.Mesh){parts.push(o);for(const m of [o.material].flat())materials.add(m);}});
  try{
    let count=0;
    for(const mesh of parts){
      const g=mesh.geometry;
      count+=g.index?.count??g.attributes.position.count;
    }
    check(count>0&&count<=90000&&count%3===0,'GLB は三角形3万枚までです');
    const duration=clip?Math.min(6,clip.duration):0;
    const frames=duration?Math.min(60,Math.ceil(duration*12),Math.floor((8_400_000/count-3)/6)):1;
    const data=new ArrayBuffer(16+count*(6*frames+3)),v=new DataView(data);
    v.setUint32(0,0x41514d31);v.setUint32(4,count,true);v.setUint32(8,frames,true);v.setFloat32(12,duration,true);
    const out=meshData(data),p=new T.Vector3(),uv=new T.Vector2(),rgb=new T.Color();
    const pixels=new Map<T.Texture,ImageData>(),bounds=new T.Box3();
    function sample(index:number){
      if(clip)mixer.setTime(index*duration/frames);
      scene.updateMatrixWorld(true);
      let k=0;
      const frame=out.frame(Math.max(0,index));
      for(const mesh of parts){
        const g=mesh.geometry,m=mesh.material as T.MeshStandardMaterial;
        if(mesh instanceof T.SkinnedMesh)mesh.skeleton.update();
        const map=m.map;
        if(map&&!pixels.has(map)){
          const c=document.createElement('canvas');
          const image=map.image as ImageBitmap;
          c.width=Math.min(1024,image.width);c.height=Math.min(1024,image.height);
          const ctx=c.getContext('2d')!;
          ctx.drawImage(image,0,0,c.width,c.height);
          pixels.set(map,ctx.getImageData(0,0,c.width,c.height));
        }
        for(let i=0;i<(g.index?.count??g.attributes.position.count);i++){
          const j=g.index?.getX(i)??i;
          mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld);
          const size=bounds.max,lo=bounds.min;
          for(let a=0;a<3;a++)frame[k+a]=Math.round(32767*T.MathUtils.clamp((p.getComponent(a)-lo.getComponent(a))/Math.max(.000001,size.getComponent(a)-lo.getComponent(a)),0,1));
          if(index===0){
            rgb.copy(m.color??new T.Color(1,1,1));
            if(g.attributes.color)rgb.multiply(new T.Color().fromBufferAttribute(g.attributes.color,j));
            rgb.convertLinearToSRGB();
            if(map&&g.attributes.uv){
              const image=pixels.get(map)!;
              map.transformUv(uv.set(g.attributes.uv.getX(j),g.attributes.uv.getY(j)));
              const px=4*(Math.min(image.width-1,Math.floor(uv.x*image.width))+image.width*Math.min(image.height-1,Math.floor(uv.y*image.height)));
              rgb.multiply(new T.Color(image.data[px]/255,image.data[px+1]/255,image.data[px+2]/255));
            }
            out.rgb.set([rgb.r*255,rgb.g*255,rgb.b*255],k);
          }
          k+=3;
        }
      }
    }
    if(clip)mixer.clipAction(clip).play();
    // Bound all poses first, including translations of animated children.
    for(let i=0;i<frames;i++){
      if(clip)mixer.setTime(i*duration/frames);
      scene.updateMatrixWorld(true);
      bounds.expandByObject(scene,true);
    }
    const size=bounds.getSize(new T.Vector3()).toArray().map(n=>Math.max(.1,n*1000));
    check(size.every(Number.isFinite)&&Math.max(...size)>.1,'モデルの寸法が不正です');
    for(let i=0;i<frames;i++)sample(i);
    const profile:number[][]=[];
    const f=out.frame(0);
    for(let band=0;band<5;band++){
      const b=[1,1,0,0];
      const include=(x:number,z:number)=>{
        b[0]=Math.min(b[0],x/32767);b[1]=Math.min(b[1],z/32767);
        b[2]=Math.max(b[2],x/32767);b[3]=Math.max(b[3],z/32767);
      };
      // Clip long triangle edges to the slab, so a point at the tip cannot widen the base.
      for(let i=0;i<f.length;i+=9)for(let j=i;j<i+9;j+=3){
        const k=j===i+6?i:j+3,y=f[j+1]*5/32767,end=f[k+1]*5/32767;
        if(y>=band&&y<=band+1)include(f[j],f[j+2]);
        if(y===end)continue;
        for(let edge=band;edge<=band+1;edge++){
          const t=(edge-y)/(end-y);
          if(t>0&&t<1)include(f[j]+(f[k]-f[j])*t,f[j+2]+(f[k+2]-f[j+2])*t);
        }
      }
      profile.push(b.map(x=>+x.toFixed(3)));
    }
    return {file:new Blob([data],{type:types[4]}),size,profile:JSON.stringify(profile)};
  }finally{
    mixer.stopAllAction();mixer.uncacheRoot(scene);
    for(const mesh of parts){mesh.geometry.dispose();if(mesh instanceof T.SkinnedMesh)mesh.skeleton.dispose();}
    for(const m of materials){m.map?.dispose();(m.map?.image as ImageBitmap)?.close?.();m.dispose();}
  }
}
