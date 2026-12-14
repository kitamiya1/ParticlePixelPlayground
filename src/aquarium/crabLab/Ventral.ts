import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Vector3, Texture, SRGBColorSpace, LinearFilter } from 'three';
import type { EggState } from '../AquaLineage';
import type { Bee } from '../AquaNursery';
import { displayColor, type model } from './Studio';
import { clamp, smoothstep } from '../../core/math';

// 飼育個体の性別と Lineage.eggOf(id) の返り値。比較室では同じ入力を手動で与える。
export type Appearance={sex:Bee['sex'],egg?:Pick<EggState,'carrier'>};

// 原本腹面の外周を後縁から前端へたどった半幅。座標は制作工程の標本単位。
// 横の節境界は卵の輪郭に使わず、復元する腹節の基準にする。
const profiles={
  mitten:{cy:24,cz:298,unit:.29/97,back:209,step:12,
    edge:[47,64,67,67,61,58,55,47,35,27,0],sutures:[222,243,265,299]},
  redhand:{cy:22,cz:255,unit:.29/98,back:185,step:12,
    edge:[45,62,68,69,68,65,62,58,47,28,0],sutures:[198,209,220,247,273]}
};

// S3 は顔横の再分離時に腹面の一部も再三角形化された。共通する閉じた
// 境界で切り出した旧写真と旧メッシュだけを読み込む（ventral.py）。
export async function previousS3(){
  const img=new Image();
  img.src=new URL('./review/redhand/brood.webp',import.meta.url).href;
  const [buffer]=await Promise.all([
    fetch(new URL('./review/redhand/brood.bin',import.meta.url)).then(r=>{
      if(!r.ok)throw Error('S3 '+r.status);
      return r.arrayBuffer();
    }),img.decode()
  ]);
  const [count,faces,bytes]=new Uint32Array(buffer,0,3);
  if(buffer.byteLength!==12+2*count+27*faces)throw Error('Invalid S3 surface');
  const removed=new Set(new Uint16Array(buffer,12,count));
  const raw=new DataView(buffer,12+2*count);
  const pos=new Float32Array(9*faces),normal=new Float32Array(pos.length),uv=new Float32Array(6*faces);
  for(let v=0;v<faces*3;v++){
    for(let k=0;k<3;k++){
      pos[3*v+k]=raw.getInt16(v*9+2*k,true)/16000;
      normal[3*v+k]=raw.getInt8(v*9+6+k)/127;
    }
    const tile=Math.floor(v/3),x=v%3===1?12.5:1.5,y=v%3===2?12.5:1.5;
    uv[2*v]=((tile>>1)%32*16+(tile%2?16-x:x))/img.width;
    uv[2*v+1]=((tile>>6)*16+(tile%2?16-y:y))/img.height;
  }
  const map=new Texture(img);
  map.colorSpace=SRGBColorSpace;map.minFilter=LinearFilter;
  map.flipY=false;map.generateMipmaps=false;map.needsUpdate=true;
  return {removed,bytes,pos,normal,uv,map};
}

// 不合格版の比較専用。通常表示や新しい繁殖表示には使わない。
export function ventral(m:ReturnType<typeof model>,mitten:boolean,state:Appearance,atlas:Texture,legacy?:Awaited<ReturnType<typeof previousS3>>){
  const male=state.sex==='M',brood=!male&&!!state.egg;
  if(brood&&mitten)return; // 旧版・現行版は同一の写真メッシュ
  const {geometry:skin}=m.mesh;
  const pos=skin.getAttribute('position'),joint=skin.getAttribute('aJoint'),uv=skin.getAttribute('uv');
  const {cy,cz,unit,back,step,edge,sutures}=mitten?profiles.mitten:profiles.redhand;
  // 甲幅中心から両標本とも標本座標で1だけ右にずれた腹面正中。
  const toLocal=(v:number)=>new Vector3(pos.getX(v)/unit+1,pos.getY(v)/unit+cy,pos.getZ(v)/unit+cz);
  function coverage(x:number,y:number,z:number){
    const u=clamp((z-back)/step,0,edge.length-1),i=Math.min(edge.length-2,Math.floor(u));
    const width=edge[i]+(edge[i+1]-edge[i])*(u-i);
    return smoothstep(-7,1,Math.min(z-back,back+step*(edge.length-1)-z,width-Math.abs(x),-y-9));
  }
  // 分離前の配列は共有。胴体のうち対象面だけを前へ集め、残りの10肢の
  // drawRange をずらさない。抱卵時は前版の面・法線・写真を一組だけ使う。
  const surface:number[]=[],chest:number[]=[];
  for(let v=0;v<pos.count&&joint.getX(v)===25;v+=3){
    const selected=brood&&legacy?legacy.removed.has(v/3):[v,v+1,v+2].some(k=>{
      const p=toLocal(k);
      return coverage(p.x,p.y,p.z)>0;
    });
    (selected?surface:chest).push(v,v+1,v+2);
  }
  if(!surface.length)throw Error('Missing ventral surface');
  const index=skin.index!.array.slice() as Uint32Array;
  index.set(surface);index.set(chest,surface.length);
  skin.setIndex(new BufferAttribute(index,1));
  function attach(geometry:BufferGeometry,material:MeshStandardMaterial,name:string,added:number){
    const plates=new Mesh(geometry,material);
    plates.name=name;
    plates.matrixAutoUpdate=false;plates.frustumCulled=false;
    m.mesh.add(plates);
    return {
      removed:surface.length,added,
      frame(show:boolean){plates.visible=show;plates.matrix.copy(m.pose[25]);plates.matrixWorldNeedsUpdate=true;},
      dispose(){plates.removeFromParent();geometry.dispose();material.dispose();}
    };
  }
  if(brood){
    if(!legacy||surface.length!==legacy.removed.size*3)throw Error('S3 shell mismatch');
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new BufferAttribute(legacy.pos,3));
    geometry.setAttribute('normal',new BufferAttribute(legacy.normal,3));
    geometry.setAttribute('uv',new BufferAttribute(legacy.uv,2));
    const material=new MeshStandardMaterial({map:legacy.map,metalness:.6,roughness:1,side:m.mesh.material.side});
    displayColor(material);
    return attach(geometry,material,'旧版の抱卵面',legacy.pos.length/3);
  }

  // 胸板の曲面と、その上に重なる各腹節を独立に求める。旧写真の斑紋を
  // 新しい面に転写しない。周縁だけは元の位置・法線・UV に戻して接続する。
  const coords:number[]=[],normals:number[]=[],patch:number[]=[],pigment:number[]=[],indices:number[]=[];
  const normal=skin.getAttribute('normal');
  const point=new Vector3(),n=new Vector3();
  const shade=(x:number,z:number)=>{
    const r=Math.abs(x),length=mitten?94:106,t=clamp((z-back)/length,0,1);
    const width=male?38-25*t:56-12*t*t;
    const rim=Math.min(width*Math.sqrt(Math.max(0,1-Math.pow(t,7)))-r,back+length-z);
    const plate=smoothstep(-1.6,1.6,rim)*smoothstep(0,5,z-back);
    const suture=Math.min(...sutures.map((s,i)=>Math.abs(z-s-(i+1)*.00035*x*x)));
    const thorax=Math.abs(((z-back+9+.16*r)%23)-11.5);
    const groove=plate*Math.exp(-suture*suture/3)+(1-plate)*Math.exp(-thorax*thorax/5);
    const lip=Math.exp(-rim*rim/5);
    const depth=(mitten?-26:-27)+.0029*(z-back-61)**2-.0009*r*r;
    const y=depth-plate*(4.6+1.9*Math.cos(x/22))+1.8*groove+1.3*lip;
    const marbling=6*Math.sin(.17*x+Math.sin(z*.37))*Math.cos(z*.21)+4*Math.sin(.45*x-.24*z);
    const tone=(mitten?112:107)+plate*34-20*groove-28*lip+marbling-9*Math.cos(.13*r+.11*z);
    return {y,tone};
  };
  const divisions=3;
  for(let f=0;f<surface.length;f+=3){
    const start=surface[f],a=toLocal(start),b=toLocal(start+1),c=toLocal(start+2);
    const covered=[a,b,c].map(p=>coverage(p.x,p.y,p.z)>0);
    for(let i=0;i<=divisions;i++){
      for(let j=0;j<=divisions-i;j++){
        const v=coords.length/3,u=i/divisions,w=j/divisions;
        const at=(arr:typeof pos,k:number)=>arr.getComponent(start,k)*(1-u-w)+arr.getComponent(start+1,k)*u+arr.getComponent(start+2,k)*w;
        point.copy(a).multiplyScalar(1-u-w).addScaledVector(b,u).addScaledVector(c,w);
        const {x,y,z}=point;
        // Keep the shared edge straight against an unsubdivided neighbour.
        const interior=(covered[0]&&i+j<divisions)||(covered[1]&&i>0)||(covered[2]&&j>0);
        const blend=interior?coverage(x,y,z):0;
        const {y:floor,tone}=shade(x,z);
        coords.push(at(pos,0),at(pos,1)+unit*blend*(floor-y),at(pos,2));
        const dx=(shade(x+1,z).y-shade(x-1,z).y)/2,dz=(shade(x,z+1).y-shade(x,z-1).y)/2;
        n.set(dx,-1,dz).normalize().multiplyScalar(blend);
        for(let k=0;k<3;k++)normals.push(n.getComponent(k)+(1-blend)*at(normal,k));
        patch.push(at(uv,0),at(uv,1));
        pigment.push(tone/255,blend);
        if(i+j<divisions){
          const next=v+divisions+1-i;
          indices.push(v,next,v+1);
          if(i+j<divisions-1)indices.push(v+1,next,next+1);
        }
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(coords),3));
  geometry.setAttribute('normal',new BufferAttribute(new Float32Array(normals),3));
  geometry.setAttribute('uv',new BufferAttribute(new Float32Array(patch),2));
  geometry.setAttribute('plate',new BufferAttribute(new Float32Array(pigment),2));
  geometry.setIndex(indices);
  const material=new MeshStandardMaterial({metalness:.6,roughness:1,side:m.mesh.material.side});
  displayColor(material);
  const output=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    output(shader,renderer);
    shader.uniforms.atlas={value:atlas};
    shader.vertexShader='attribute vec2 plate; varying vec2 colour; varying vec2 photo; varying vec2 localXZ;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n colour=plate; photo=uv; localXZ=position.xz;');
    shader.fragmentShader='uniform sampler2D atlas; varying vec2 colour; varying vec2 photo; varying vec2 localXZ;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        float grain=fract(sin(dot(floor(localXZ*1450.),vec2(37.81,71.93)))*43758.5)-.5;
        float speck=fract(sin(dot(floor(localXZ*428.),vec2(69.1,13.47)))*13917.);
        vec3 horn=(colour.x+.093*grain+.037*(speck-.5))*vec3(1.,.874,.714);
        vec3 rgb=mix(texture2D(atlas,photo).rgb,horn,colour.y);
        diffuseColor.rgb=sRGBTransferEOTF(vec4(rgb,1.)).rgb;`);
  };
  return attach(geometry,material,male?'胸板と雄の腹節':'胸板と非抱卵雌の腹節',indices.length);
}
