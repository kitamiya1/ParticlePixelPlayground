import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';

// 対象は bake_household.py で確認した独立ノード形式だけ。未対応のキットは誤変換せず止める。
export function selectGlb(bytes,prefix){
  const end=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.toString('utf8',20,end));
  if(gltf.scenes.length!==1||gltf.buffers.length!==1||gltf.skins||gltf.animations||
    gltf.nodes.some(n=>n.children)||gltf.accessors.some(a=>a.sparse)||
    gltf.extensionsUsed?.some(k=>!k.startsWith('KHR_materials_')))
    throw Error('未対応のキット '+prefix);
  const chunks=[];
  let length=0;
  // 使用した添字だけを元の表から再帰的に移す。共有画像と共有頂点は一度だけ収録。
  function table(key,visit){
    const src=gltf[key],out=gltf[key]=[],seen=new Map();
    return i=>{
      if(seen.has(i))return seen.get(i);
      const next=out.length;
      seen.set(i,next);
      out.push(src[i]);
      visit(src[i]);
      return next;
    };
  }
  const view=table('bufferViews',v=>{
    const start=end+8+(v.byteOffset??0);
    const padding=(-v.byteLength)&3;
    chunks.push(bytes.subarray(start,start+v.byteLength),Buffer.alloc(padding));
    v.byteOffset=length;
    length+=v.byteLength+padding;
  });
  const attr=table('accessors',a=>{a.bufferView=view(a.bufferView);});
  const image=table('images',a=>{a.bufferView=view(a.bufferView);});
  const texture=table('textures',t=>{t.source=image(t.source);});
  function maps(o){
    for(const [key,value] of Object.entries(o)){
      if(key.endsWith('Texture'))value.index=texture(value.index);
      else if(value&&typeof value==='object')maps(value);
    }
  }
  const material=table('materials',maps);
  const mesh=table('meshes',m=>{
    for(const p of m.primitives){
      if(p.targets||p.extensions)throw Error('未対応の形状 '+prefix);
      p.indices=attr(p.indices);
      p.material=material(p.material);
      for(const key of Object.keys(p.attributes))p.attributes[key]=attr(p.attributes[key]);
    }
  });
  const nodes=gltf.nodes;
  const node=table('nodes',n=>{n.mesh=mesh(n.mesh);});
  const scene=gltf.scenes[0];
  scene.nodes=scene.nodes.filter(i=>nodes[i].name.startsWith(prefix+'_')).map(node);
  if(!scene.nodes.length)throw Error('キットに対象がありません '+prefix);
  gltf.buffers[0].byteLength=length;
  const json=Buffer.from(JSON.stringify(gltf)),pad=Buffer.alloc((-json.length)&3,32);
  const header=Buffer.from(bytes.subarray(0,20)),binary=Buffer.from(bytes.subarray(end,end+8));
  header.writeUInt32LE(28+json.length+pad.length+length,8);
  header.writeUInt32LE(json.length+pad.length,12);
  binary.writeUInt32LE(length,0);
  return Buffer.concat([header,json,pad,binary,...chunks]);
}

export function householdAssets(){
  const kits=JSON.parse(readFileSync(new URL('./src/aquarium/home/kits.json',import.meta.url),'utf8'));
  kits['room-open-shelf-kit']={pieces:{OSV:0}};
  kits['room-cupboard-kit']={pieces:{CBW:0}};
  return {
    name:'household-assets',apply:'build',enforce:'pre',
    load(id){
      if(!id.endsWith('.glb?url'))return;
      const path=id.slice(0,-4),kit=kits[basename(path,'.glb')];
      if(!kit)return;
      const bytes=readFileSync(path);
      if(kit.sha256&&createHash('sha256').update(bytes).digest('hex')!==kit.sha256)throw Error('取得版が異なります '+path);
      const files=Object.keys(kit.pieces).map(prefix=>{
        const ref=this.emitFile({type:'asset',name:prefix+'.glb',source:selectGlb(bytes,prefix)});
        return JSON.stringify(prefix+'_')+':import.meta.ROLLDOWN_FILE_URL_'+ref;
      });
      return 'export default {'+files.join(',')+'}';
    },
  };
}
