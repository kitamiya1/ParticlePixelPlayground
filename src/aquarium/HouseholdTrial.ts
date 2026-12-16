// 標本の部品・ボーンをフィールドの接触形状と彩色メッシュに共用する。
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import { FIELD_TRIAL, editOf, mapPoint, xfBox, xfInverse, xfMatrix, type FieldAttr, type V3 } from './AquaField';
import { defineFieldProp, FIELD_PROP_DEFS } from './AquaFieldProps';
import { goods, studyById, placeableStudies } from './StudyCatalog';
import { FieldJoint, pose } from './AquaJoint';
import { Assembly, householdAssembly, modernIds, type StudyJoint } from './StudyHousehold';
import { habitatObject, habitatStudies, plantAssembly } from './StudyHabitats';
import { kitSource } from './StudyKits';
import { NATURE_PHYSICS } from './StudyNature';
import { SCAN_PROPS } from './StudyScanProps';
import { phoneAssembly, itemParts } from './StudyObjects';

const plants=['grass','rhizome','alga','fern','mangrove','leaf'] as const;
const equipment=habitatStudies.filter(r=>r.group==='飼育設備'||r.group==='生活用品').map(r=>r.id.slice(5));
function assembly(id:string) {
  const plant=plants.find(k=>k===id);
  if(plant)return plantAssembly(plant);
  if(equipment.includes(id)||id==='phone') {
    const b=new Assembly();
    if(id==='phone')phoneAssembly(b);
    else habitatObject(id,b);
    return b;
  }
  const kind=goods.find(row=>row[0]===id)?.[0];
  if(!kind) return householdAssembly(id);
  const b=new Assembly();
  if(kind==='ruler') {
    b.plate(0,0,0,150,2,20,0xe6c27d);
    for(let j=-74;j<=74;j++) {
      const d=Math.abs(j%10)===5?7:j%5===0?10:4;
      b.plate(j,2,10-d/2,.32,.1,d,0x354250);
    }
  } else b.parts.push(...itemParts(kind));
  return b;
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

// 可動にできる軽い小物のみ。初期値は演出用の概算 kg。登録だけでは動かさない。
const portable:Record<string,number>={
  ruler:.012,book:.22,glue:.02,thread:.018,capsule:.012,food:.085,
  smartphone:.175,charger:.065,tvRemote:.11,acRemote:.09,wirelessPad:.085,handheld:.32,pocketGame:.2,
  forceps:.035,thermometer:.015,drinkCan:.35,twig:.01,mug:.28,gameDock:.12,
  // 2026-12-15 机・台所の小物（StudyKits）。概算の実重量
  ballpen:.01,pencil:.006,marker:.015,stapler:.16,tapeDispenser:.4,penCup:.09,notebook:.16,
  apple:.28,mikan:.1,strawberry:.02,banana:.45,grapes:.35,glassCup:.22,mugFine:.32,yunomi:.18,budVase:.3,
  ...Object.fromEntries(Object.entries(NATURE_PHYSICS).map(([k,v])=>[k,v.mass])),
  // 2026-12-15 水景の石・流木・根・貝殻・積み木・生活の小物（StudyScanProps）
  ...Object.fromEntries(Object.entries(SCAN_PROPS).map(([k,v])=>[k,v.mass])),
};
// 全没時の浮力 / 自重：木の鉛筆・空気を含む果実は浮き、ぶどう・バナナは沈みがち。器は口から水が入る前提で沈む
const KIT_BUOYANCY:Record<string,number>={pencil:1.6,marker:1.1,ballpen:.85,notebook:1.15,apple:1.2,mikan:1.1,strawberry:1.05,banana:.95,grapes:.92,
  glassCup:.4,mugFine:.45,yunomi:.45,budVase:.45,penCup:.7,stapler:.25,tapeDispenser:.3};
export function registerHousehold() {
  for(const id of placeableStudies) {
    // 比較槽は水・照明も連動する tank:comparison を使う。机の試作は既存の ID を優先。
    const key='prop:trial-'+id;
    if(FIELD_PROP_DEFS.some(d=>d.id===key))continue;
    const legacy=placement.find(p=>p[0]===id);
    const origin:V3=legacy?.[1]??[0,0,0];
    const placed=FIELD_TRIAL==='household' && legacy && !['mainMat','rinseMat','siphon'].includes(id);
    const catalogOnly=!placed && !editOf(key);
    const {label,joint:part,group,mm:length}=studyById('home','home:'+id)!;
    const joint:StudyJoint|undefined=id==='phone'
      ? {axis:'x',pivot:[0,0,0],amount:172,grip:[0,0,-96],label:'液晶側'}
      : id==='book'?{axis:'z',pivot:[-64,19,0],amount:165,grip:[64,19,0],label:'表紙'}
      : id==='fan' ? {axis:'y',pivot:[0,26,0],amount:360,grip:[16,26,0],label:'羽根'} : part;
    const mass=portable[id];
    const attrs:FieldAttr[]=joint?[{key:'opening',kind:'num',label:joint.label+(id==='phone'?'の折りたたみ量':'の開き具合'),min:0,max:100,step:1,unit:'%',def:0}]:[];
    if(joint)attrs.push(
      {key:'handleDrag',kind:'num',label:'取っ手の抵抗',min:0,max:24,step:.1,def:joint.axis==='slide'?4:id==='fridgeFine'?6:1.2},
      {key:'handleSpring',kind:'bool',label:'手を離すと閉じる',def:id==='pedalBin'||joint.axis==='lift'},
    );
    if(mass)attrs.push(
      {key:'fixed',label:'固定する',kind:'bool',def:true},
      {key:'mass',label:'質量',kind:'num',def:mass,min:.005,max:Math.max(10,Math.ceil(mass*2)),step:.005,unit:'kg'},
      {key:'friction',label:'摩擦係数',kind:'num',def:SCAN_PROPS[id]?.friction??.55,min:0,max:2,step:.01},
      {key:'buoyancy',label:'全没時の浮力 / 自重',kind:'num',def:NATURE_PHYSICS[id]?.buoyancy??SCAN_PROPS[id]?.buoyancy??KIT_BUOYANCY[id]??(['twig','ruler','capsule'].includes(id)?1.2:.6),min:0,max:Math.max(3,SCAN_PROPS[id]?.buoyancy??0),step:.01},
    );
    defineFieldProp({
      id:key, label, cat:group, catalogOnly,
      pivot:id==='cupboard'||id.endsWith('Fine')||(joint && modernIds.has(id))?origin:undefined,
      note:[
        mass?'標準は固定。「固定する」を外して反映すると物性と把持が有効。':
          id==='spareRing'?'鋏でつかめる素焼きのろ材。':joint?'本体は固定。':'プレイ中は固定。',
        id==='handheld'||id==='pocketGame'?'空いた鋏で触れると「机の中の海」を遊べます。':
        id==='tv'||id==='monitor'?'素材から画面を貼ると再生と電源を設定できます。':
        equipment.includes(id)||['飼育設備','家電','PC・電子機器'].includes(group)?'模型のため通電・通水なし。':'',
        id==='phone'?'0%で平らに開き、100%で折りたたみます。':joint?'開き具合は初期値。固定時は鋏で取っ手を動かせます。':'',
        id==='pencilTin'?'留め金を片方で押すとふたが開きます。もう片方で縁を持つと開き加減を調整できます。':id==='pedalBin'?'踏み板に物を置いても開きます。':'',
      ].join(''),
      attrs,
      ops:{rot:[true,true,true],scale:[true,true,true],create:true,del:true,dup:true},
      shape(a) {
        const b=assembly(id), pivot:V3=joint?.pivot??[0,0,0];
        const initial=Math.min(100,Math.max(0,Number(a('opening'))||0))/100;
        const xf=pose(joint,initial);
        const forward=xfMatrix(xf,pivot), inverse=xfInverse(xf,pivot);
        const parts=[...b.parts,...b.panels];
        let shift=0;
        const boxes=parts.map(p=>p.bone===1?xfBox(p.box,forward):p.box);
        const bound=(side:'min'|'max')=>origin.map((v,i)=>v+mm*Math[side](...boxes.map(box=>box[side][i]))) as V3;
        const bounds=()=>({min:bound('min'),max:bound('max')});
        const box=bounds();
        const toWorld=(x:number,y:number,z:number):V3=>[origin[0]+mm*x,origin[1]+mm*y,origin[2]+mm*z];
        let mesh:ReturnType<Assembly['finish']>|undefined;
        const movable=mass && a('fixed')===false;
        const distance=(x:number,y:number,z:number,moving=false)=>{
          const u=(x-origin[0])/mm, v=(y-origin[1])/mm, w=(z-origin[2])/mm;
          const local=joint?mapPoint(inverse,u,v,w):undefined;
          let d=Infinity;
          for(let i=0;i<parts.length;i++) {
            const p=parts[i], {min,max}=boxes[i];
            if(moving&&p.bone!==1)continue;
            if(u<min[0]-d||u>max[0]+d||v<min[1]-d||v>max[1]+d||w<min[2]-d||w>max[2]+d)continue;
            d=Math.min(d,local&&p.bone===1?p.sdf(...local):p.sdf(u,v-(p.bone===2?shift:0),w));
          }
          return d*mm;
        };
        return {
          box,color:0xffffff,
          articulate:joint&&!movable?(edit,center)=>new FieldJoint(id,joint,initial,Number(a('handleDrag')),!!a('handleSpring'),
            origin,edit,center,forward,bounds,(open,dy)=>{
              shift=dy;
              const next=pose(joint,open);
              forward.set(xfMatrix(next,pivot));
              inverse.set(xfInverse(next,pivot));
              for(let i=0;i<parts.length;i++){
                const part=parts[i];
                if(part.bone===1)boxes[i]=xfBox(part.box,forward);
                if(part.bone===2){
                  const {min,max}=part.box;
                  boxes[i]={min:[min[0],min[1]+dy,min[2]],max:[max[0],max[1]+dy,max[2]]};
                }
              }
            },(x,y,z)=>distance(x,y,z,true),()=>mesh??=b.finish()):undefined,
          model:kitSource('home:'+id)?{id:'home:'+id,origin,joint:forward,mm:length}:undefined,
          anchors:joint?{grip:toWorld(...mapPoint(forward,...joint.grip))}:undefined,
          highFriction:(NATURE_PHYSICS[id]&&!NATURE_PHYSICS[id].wood)||!!SCAN_PROPS[id]?.grippy||id==='roundRug'||id==='carpet'||id==='siphon'||id==='mainMat'||id==='rinseMat',
          gripName:id==='mainMat'||id==='rinseMat'?'ろ過マット':id.startsWith('openShelf')?'棚板':joint?joint.label:label,
          physics:movable?{material:SCAN_PROPS[id]?.material??(id==='twig'||id==='ruler'||id==='book'||NATURE_PHYSICS[id]?.wood?'wood':'rock'),mass:Number(a('mass')),friction:Number(a('friction')),
            buoyancy:Number(a('buoyancy')),soaked:0,absorption:NATURE_PHYSICS[id]?.wood||SCAN_PROPS[id]?.material==='wood'?.25:0}:id==='spareRing'?{material:'rock',mass:.18,friction:.52,buoyancy:.55,soaked:0,absorption:.1}:undefined,
          sd:distance,
          draw(mb,edit,center) {
            const tri=mesh??=b.finish(), base=mb.vertexCount;
            const m=xfMatrix(edit,center), n=xfInverse(edit,center);
            for(let k=0;k<tri.pos.length;k+=3) {
              const moved=tri.bone?.[k/3]===1;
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
