// 標本の部品・ボーンをフィールドの接触形状と彩色メッシュに共用する。
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import { mapPoint, xfBox, xfInverse, xfMatrix, type FieldXf, type V3 } from './AquaField';
import { defineFieldProp } from './AquaFieldProps';
import { studyById } from './StudyCatalog';
import { Assembly, householdAssembly, type StudyJoint } from './StudyHousehold';
import { itemParts } from './StudyObjects';

function assembly(id:string) {
  if(id!=='bucket' && id!=='food') return householdAssembly(id);
  const b=new Assembly();
  b.parts.push(...itemParts(id));
  return b;
}

function pose(j:StudyJoint|undefined, open:number):FieldXf {
  const t:V3=[0,0,0], r:V3=[0,0,0];
  if(j) {
    const v=j.amount*open;
    if(j.axis==='slide') t[2]=v;
    else if(j.axis==='lift') t[1]=v;
    else r['xyz'.indexOf(j.axis)]=v;
  }
  return {t,r,s:[1,1,1]};
}

const worktop=-12+805*mm;
const placement: [string,V3][]=[
  ['shrimpTubes',[-42.6,3.3,-5.65]],
  ['openShelf',[-25.65,-12,-9.02]],
  ['cupboard',[-41.6,-12,24.8]],
  ['mainMat',[-18.11,13,-7.75]],
  ['rinseMat',[-32.965,9.5,-7.75]],
  ['drawers',[-26.12,-12,-4.5]],
  ['serviceBox',[-40,-12,-7.45]],
  ['bucket',[-32.7,-12,10.1]],
  ['siphon',[-7.5,1.46,-4.35]],
  ['food',[-30.9,worktop,-1.4]],
  ['spareRing',[-28.7,worktop,-1.2]],
  ['landingNet',[-24.3,worktop,-2.2]],
];

export function registerHousehold() {
  for(const [id,origin] of placement) {
    const {label,joint}=studyById('home','home:'+id)!;
    const movable=id==='spareRing';
    defineFieldProp({
      id:'prop:trial-'+id, label, cat:'水換え用品',
      pivot:id==='cupboard'?origin:undefined,
      note:joint?'開き具合を変えて「反映してプレイ」で内部と足場を確認。':movable?'鋏でつかめる素焼きのろ材。':'水換え中の仮配置。固定。',
      attrs:joint?[{key:'opening',kind:'num',label:joint.label+'の開き具合',min:0,max:100,step:1,unit:'%',def:0}]:[],
      ops:{rot:[true,true,true],scale:[true,true,true],del:true,dup:!joint},
      shape(a) {
        const b=assembly(id), pivot:V3=joint?.pivot??[0,0,0];
        const xf=pose(joint,Math.min(100,Math.max(0,Number(a('opening'))||0))/100);
        const forward=xfMatrix(xf,pivot), inverse=xfInverse(xf,pivot);
        const parts=[...b.parts,...b.panels];
        const boxes=parts.map(p=>p.bone?xfBox(p.box,forward):p.box);
        const bound=(side:'min'|'max')=>origin.map((v,i)=>v+mm*Math[side](...boxes.map(box=>box[side][i]))) as V3;
        const box={min:bound('min'),max:bound('max')};
        const toWorld=(x:number,y:number,z:number):V3=>[origin[0]+mm*x,origin[1]+mm*y,origin[2]+mm*z];
        return {
          box,color:0xffffff,
          highFriction:id==='siphon'||id==='mainMat'||id==='rinseMat',
          gripName:id==='mainMat'||id==='rinseMat'?'ろ過マット':id==='openShelf'?'棚板':undefined,
          physics:movable?{material:'rock',mass:.18,friction:.52,buoyancy:.55,soaked:0,absorption:.1}:undefined,
          sd(x,y,z) {
            const u=(x-origin[0])/mm, v=(y-origin[1])/mm, w=(z-origin[2])/mm;
            const local=joint?mapPoint(inverse,u,v,w):undefined;
            let d=Infinity;
            for(let i=0;i<parts.length;i++) {
              const p=parts[i], {min,max}=boxes[i];
              if(u<min[0]-d||u>max[0]+d||v<min[1]-d||v>max[1]+d||w<min[2]-d||w>max[2]+d)continue;
              d=Math.min(d,local&&p.bone?p.sdf(...local):p.sdf(u,v,w));
            }
            return d*mm;
          },
          draw(mb,edit,center) {
            const tri=b.finish(), base=mb.vertexCount;
            const m=xfMatrix(edit,center), n=xfInverse(edit,center);
            for(let k=0;k<tri.pos.length;k+=3) {
              const moved=tri.bone?.[k/3];
              const pt:V3=[tri.pos[k],tri.pos[k+1],tri.pos[k+2]];
              const position=mapPoint(m,...toWorld(...(moved?mapPoint(forward,...pt):pt)));
              let x=tri.nrm[k],y=tri.nrm[k+1],z=tri.nrm[k+2];
              if(moved) [x,y,z]=[forward[0]*x+forward[1]*y+forward[2]*z,
                forward[4]*x+forward[5]*y+forward[6]*z,forward[8]*x+forward[9]*y+forward[10]*z];
              // 逆転置で法線を移す。軸ごとに異なる編集倍率にも対応する。
              mb.vertex(...position,n[0]*x+n[4]*y+n[8]*z,n[1]*x+n[5]*y+n[9]*z,n[2]*x+n[6]*y+n[10]*z,
                tri.col[k],tri.col[k+1],tri.col[k+2],.8,.15);
            }
            for(let k=0;k<tri.index.length;k+=3)mb.triByNormals(base+tri.index[k],base+tri.index[k+1],base+tri.index[k+2]);
          },
        };
      },
    });
  }
}
