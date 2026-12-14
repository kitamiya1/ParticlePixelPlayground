import { LinearFilter, Texture, Vector3 } from 'three';
import type { CrabSurface } from '../AquariumRenderer';
import { legBone } from '../crabModel';

export const specimens = {
  fiddler: ['シオマネキ','Tubuca arcuata','雄','290ed6a2d8b74bf491662aad3ecb0465','招きと採餌','標本全体を左右反転。右の大鋏を掲げ、左の小鋏で底をつまみます。長い眼柄も別々に動きます。'],
  swimmer: ['ガザミ','Portunus trituberculatus','雌','b0a61a9b9e654739acc43a18ac7b9129','遊泳脚でかく','前3対で歩き、後ろ1対の遊泳脚で水をかきます。高速の横泳ぎでは進行側の鋏を寄せ、反対側を伸ばします。'],
  mitten: ['モクズガニ','Eriocheir japonica','雌','8f689be8a2734d6c905050c1da06f0a1','毛のある鋏でつまむ','毛に覆われた掌を交互に返します。指先の接触点と毛の境目を正面から確認できます。'],
  redhand: ['アカテガニ','Chiromantes haematocheir','雌 S3','0422cebe7a454498b870e3aa83aa5586','威嚇する','歩脚で伸び上がり、肘を曲げて赤い掌を正面へ返します。腹面の雄は雌 S3 を基にした推定です。'],
  rock: ['イワガニ','Pachygrapsus crassipes','','','岩陰で踏ん張る','横すじのある扁平な甲を低くして歩脚を張ります。イソガニとは別種です。'],
  mosaic: ['スベスベマンジュウガニ','Atergatis floridus','','','鋏をしまう','体の前へ太い鋏を寄せて静止し、ゆっくり元の姿勢に戻ります。'],
  box: ['トラフカラッパ','Calappa lophos','','01ccc4a955334f30b3529555d27d71c6','鋏で顔を守る','原本から甲と鋏の外面を採り、鋏の内面・歩脚・口器を補いました。横歩きでも鋏を顔の前に保ちます。防御時は歩脚を引き込み、鋏を合わせます。'],
  soldier: ['ミナミコメツキガニ','Mictyris guinotae','性別未判定','24c2366329c64f5f9b0158cb0562b17d','砂から採餌','丸い体を高く支えて前進します。左右の鋏で砂を口へ運び、潜砂時は回転しながら沈みます。'],
  sponge: ['カイカムリ','Lauridromia dehaani','雄','6d53b6fe69ff4f88afa40658e022e3b2','背負い脚を上げる','前後を主に前2対で歩き、後2対は背負う物のために空けます。「旧歩行と比較」で同じ標本を並べられます。'],
  shore: ['イソガニ','Hemigrapsus sanguineus','雌','7fead18e47bc467a9a91f933ac807b26','脚を広げて踏ん張る','縞のある歩脚を左右に張ります。鋏脚と歩脚の基節を腹面から取り直しました。付け根と各脚を個別に確認できます。'],
  giant: ['タスマニアキングクラブ','Pseudocarcinus gigas','雄','','大鋏で砕く','右の大鋏（臼歯のある砕く鋏）を顔の前へ構え、ゆっくり開いてから一気に噛み合わせます。左の小鋏は切る鋏です。'],
} as const;
export type Specimen = keyof typeof specimens;

// 先頭25行列はCrabRigの部位マスク用。甲、左右の歩脚、両腕、眼柄の順。
export const slot = (i:number) => 26 + i*4;
// S3 の手首を固定し、左右それぞれの鋏の長軸と厚み方向を分ける。
// 指の先端と蝶番には厚み補正を掛けず、閉鎖時の接点を維持する。
function redhandPalms(chains:Vector3[][],pos:Float32Array,nrm:Float32Array,joints:Uint8Array){
  const point=new Vector3(),normal=new Vector3();
  for(const i of [8,9]){
    const row=chains[i],wrist=row[2],length=1.14;
    const axis=row[4].clone().sub(wrist),span=axis.length();
    axis.normalize();
    const depth=row[5].clone().sub(wrist).cross(axis).normalize();
    const width=axis.clone().cross(depth);
    for(let k=0;k<joints.length;k+=4){
      const bone=joints[k]-slot(i);
      if(bone!==2&&bone!==3)continue;
      const offset=k/4*3;
      point.fromArray(pos,offset).sub(wrist);
      normal.fromArray(nrm,offset);
      if(bone===2){
        const t=Math.min(1,Math.max(0,point.dot(axis)/span));
        const swell=Math.sin(t*Math.PI)**2;
        for(const v of [depth,width]){
          const gain=swell*(v===depth?.34:.19);
          point.addScaledVector(v,gain*v.dot(point));
          normal.addScaledVector(v,-gain/(1+gain)*v.dot(normal));
        }
      }
      point.multiplyScalar(length).add(wrist).toArray(pos,offset);
      normal.normalize().toArray(nrm,offset);
    }
    for(const p of row.slice(3))p.sub(wrist).multiplyScalar(length).add(wrist);
  }
}

export async function loadSpecimen(id:Specimen, revised=false) {
  const batch=revised&&id!=='fiddler';
  const img=new Image();
  img.src=batch?new URL(`./review/${id}/rig.webp`,import.meta.url).href:revised?new URL("./tubuca/rig.webp",import.meta.url).href:new URL(`./specimens/${id}.webp`,import.meta.url).href;
  const [buffer]=await Promise.all([
    fetch(batch?new URL(`./review/${id}/rig.bin`,import.meta.url):revised?new URL("./tubuca/rig.bin",import.meta.url):new URL(`./specimens/${id}.bin`,import.meta.url)).then(r=>{
      if(!r.ok)throw Error(String(r.status));
      return r.arrayBuffer();
    }),img.decode()
  ]);
  const [size,n]=new Uint32Array(buffer,0,2);
  const [sourceFaces,data]:[number,number[][][]]=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,size)));
  const chains=data.map(row=>row.map(v=>new Vector3().fromArray(v)));
  const start=8+size, faces=new Uint16Array(buffer,start+n*12);
  const coord=new Int16Array(buffer,start,n*6),normal=new Int8Array(buffer,start,n*12),skin=new Uint8Array(buffer,start,n*12);
  const count=slot(chains.length), triCount=faces.length/4, vertexCount=triCount*3;
  const pos=new Float32Array(vertexCount*3),nrm=new Float32Array(pos.length),uv=new Float32Array(vertexCount*2);
  const joints=new Uint8Array(vertexCount*4),weights=new Float32Array(joints.length),bone=new Uint8Array(vertexCount);
  const index=new Uint32Array(vertexCount);
  for(let f=0;f<triCount;f++){
    // 二つの直角三角形を16px角の対角線で分ける。外周には写真の余白を残す。
    const tile=faces[4*f+3];
    for(let j=0;j<3;j++){
      const v=3*f+j, k=faces[4*f+j];
      index[v]=v;
      for(let c=0;c<3;c++){
        pos[3*v+c]=coord[6*k+c]/16000;
        nrm[3*v+c]=normal[12*k+6+c]/127;
      }
      // 改訂版は鏡映時に面の巻き順を反転済み。写真の角も同じ順に読む。
      const corner=revised&&!batch&&j!==0?3-j:j;
      const x=corner===1?12.5:1.5,y=corner===2?12.5:1.5;
      uv[2*v]=(((tile>>1)%128)*16+(tile&1?16-x:x))/2048;
      uv[2*v+1]=((tile>>8)*16+(tile&1?16-y:y))/2048;
      const a=skin[12*k+9],w=skin[12*k+11]/255;
      const part=Math.floor((a-26)/4);
      bone[v]=part<0||part>=10?0:part<8?legBone(part<4?-1:1,part%4,false):part===8?4:1;
      joints[4*v]=a;joints[4*v+1]=skin[12*k+10];
      weights[4*v]=1-w;weights[4*v+1]=w;
    }
  }
  if(id==='box'&&revised){
    // Plates.segment の終端は中心線の 1.065 倍。指節の先端面を接地点にする。
    for(let i=0;i<8;i++){
      const chain=chains[i],base=chain[3],tip=chain[4];
      const axis=tip.clone().sub(base),v=new Vector3(),centre=new Vector3();
      let count=0;
      for(let k=0;k<n;k++){
        if(skin[12*k+9]!==slot(i)+3)continue;
        v.fromArray(coord,6*k).multiplyScalar(1/16000).sub(base);
        if(v.dot(axis)>1.05*axis.lengthSq()){centre.add(v);count++;}
      }
      if(!count)throw Error('Missing Calappa toe cap');
      tip.copy(centre).divideScalar(count).add(base);
    }
  }
  if(id==='redhand'&&revised)redhandPalms(chains,pos,nrm,joints);
  const texture=new Texture(img);
  texture.flipY=false;texture.generateMipmaps=false;texture.minFilter=LinearFilter;texture.needsUpdate=true;
  const tri:CrabSurface={pos,nrm,bone,index,vertexCount,triCount,col:new Uint8Array(pos.length),
    misc:new Uint8Array(vertexCount*2),skin:{joints,weights,uv,count,texture}};
  // 短い歩脚の支持区間で運べる速度。比較相手にも同じ移動量を渡す。
  const pace=revised&&id==='box'?{walk:.26,run:.86}:undefined;
  return {tri,uv,texture,chains,pace,sourceFaces,photograph:true,bufferBytes:buffer.byteLength};
}
