import {
  BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial,
  SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three';
import { displayColor } from './Studio';

export const eyeNames = ['第1版', 'A 淡い複眼', 'B 丸い黒目', 'C 青灰の縁'] as const;

// A: M1・M2の縦長の複眼。B: クラシックサワガニの黒い球と上縁の明点。
// C: 青灰色の外周を残して正面の暗部を広げる。寸法は候補ごとの造形値 (mm)。
const styles = [
  {size:[1.26,1.64,1.27], tilt:.31, aperture:.22, glint:.086},
  {size:[1.67,1.67,1.67], tilt:0, aperture:Math.PI, glint:.32},
  {size:[1.52,1.71,1.46], tilt:.18, aperture:.73, glint:.205},
];

function makeEyes(mesh:SkinnedMesh,kind:number,lite:boolean) {
  const style=styles[kind-1];
  const pos:number[]=[],normal:number[]=[],rgb:number[]=[],indices:number[]=[];
  const joint:number[]=[],weight:number[]=[];
  for(const sign of [-1,1]){
    const side=sign===1?'L':'R';
    const index=mesh.skeleton.bones.findIndex(b=>b.name===side+'_eye');
    if(index<0)throw Error('目のボーンがありません');
    // 逆バインドを使い、再生途中の切り替えでも同じ支点に戻す。
    const pivot=new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[index].clone().invert());
    const radii=new Vector3(...style.size).multiplyScalar(.001);
    const axis=new Vector3(sign*.23,kind===1?.16:.24,1).normalize();
    const right=new Vector3(0,1,0).cross(axis).normalize();
    const up=axis.clone().cross(right);
    const tilt=-sign*style.tilt;
    const orient=(v:Vector3)=>v.applyAxisAngle(new Vector3(0,0,1),tilt);
    const surface=(v:Vector3)=>orient(v.clone().multiply(radii)).add(pivot);

    // 極軸を視線側に置き、黒点の縁に環を追加。表面と黒点を一体化する。
    function globe(rings:number[],segments:number,light?:Vector3){
      const start=pos.length/3;
      for(const [i,a] of rings.entries()){
        for(let j=0;j<segments;j++){
          const b=2*Math.PI*j/segments;
          const q=axis.clone().multiplyScalar(Math.cos(a))
            .addScaledVector(right,Math.sin(a)*Math.cos(b))
            .addScaledVector(up,Math.sin(a)*Math.sin(b));
          const point=light?light.clone().addScaledVector(q,style.glint*.001):surface(q);
          const n=light?q:orient(q.clone().divide(radii)).normalize();
          const color=new Color(0x141012);
          if(light)color.setHex(0xe8eef2);
          else if(a>style.aperture){
            const pale=kind===1;
            color.setHex(pale?0x485f6c:0x365868)
              .lerp(new Color(pale?0xf4f5dc:0xb7e1db),Math.max(0,Math.min(1,.54+q.y*.56)));
            if(pale)color.multiplyScalar(.94+.06*Math.cos(b*11+q.y*3));
          }else if(kind!==2)color.setHex(kind===1?0x2a2020:0x16181e);
          pos.push(...point.toArray());
          normal.push(...n.toArray());
          rgb.push(...color.toArray());
          joint.push(index,0,0,0);
          weight.push(1,0,0,0);
          if(!i)continue;
          const u=start+(i-1)*segments+j,v=start+(i-1)*segments+(j+1)%segments;
          if(i>1)indices.push(u,u+segments,v);
          if(i<rings.length-1)indices.push(v,u+segments,v+segments);
        }
      }
    }
    const rings=(n:number)=>Array.from({length:n+1},(_,i)=>i*Math.PI/n);
    const base=rings(lite?9:20);
    if(kind!==2)base.push(style.aperture,style.aperture+.044);
    globe(base.sort((a,b)=>a-b),lite?14:28);
    const shine=axis.clone().addScaledVector(right,kind===1?-.12:-.32)
      .addScaledVector(up,kind===1?.16:.42).normalize();
    globe(rings(lite?4:8),lite?7:12,surface(shine));
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normal,3));
  geometry.setAttribute('color',new Float32BufferAttribute(rgb,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(joint,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weight,4));
  return geometry;
}

// 交換するのは元GLBのEyesだけ。眼柄と他のメッシュ、ウェイト、モーションは共有する。
export function eyeOptions(mesh:SkinnedMesh,lite:boolean){
  const original=mesh.geometry,material=mesh.material;
  const glossy=new MeshStandardMaterial({vertexColors:true,roughness:.24});
  displayColor(glossy);
  const geometries=[original];
  return (kind:number)=>{
    mesh.geometry=geometries[kind]??=makeEyes(mesh,kind,lite);
    mesh.material=kind===0?material:glossy;
    return (mesh.geometry.index!.count-original.index!.count)/3;
  };
}
