// 水槽の小さな生き物。モデル空間と実寸の対応は登録行の最後に置く。
import { buildCrabMesh, buildShrimpMesh } from './AquariumBuild';
import { STUDY_SCALE, sizeRatio } from './AquaCreatureSize';
import type { Habitat } from './AquaPopulation';
import { filament } from './StudySurface';
import type { Study } from './StudyCatalog';
import { StudyParts, bytes, type Point } from './StudyParts';

const ink=0x202433, cream=0xffefc8, ochre=0xba7433, rose=0xc55736;
const sides=[-1,1];
const tau=Math.PI*2;

function amano() {
  const tri=buildShrimpMesh();
  for(let i=0;i<tri.vertexCount;i++){
    const k=i*3;
    if(tri.col[k]<20)continue;
    const x=tri.pos[k],y=tri.pos[k+1],z=tri.pos[k+2];
    const line=.049-.94*z*z+z*.15;
    const dots=Math.sin(z*152)>.12&&Math.abs(y-line)<.01;
    const c=dots?0x9b5135:Math.abs(x)<.009&&y>.067?cream:y<.025?0xbb9e79:0xb9c7ad;
    tri.col.set(bytes(c),k);
  }
  return tri;
}

function daphnia(b:StudyParts) {
  b.oval([-.24,-.05,0],[.68,.52,.347],(x,y)=>x<-.6?0xe7a951:y<-.2?0xe08648:0xffda8d);
  b.oval([.42,.2,0],[.42,.384,.31],cream);
  for(const s of sides)for(let j=0;j<5;j++){
    filament(b.mb,t=>[.21-.123*j-.14*t,-.08-.38*t,.29*s*(1-.46*t)],6,.032,.009,
      t=>t<.31?0x925527:0xf7c677);
  }
  b.oval([.666,.3,0],[.18,.189,.35],ink);
  b.rod([-.78,-.29,0],[-1.04,-.79,0],.074,.018,ochre);
  for(const s of sides) {
    b.oval([.72,.375,.315*s],[.048,.05,.036],cream);
    for(let i=0;i<3;i++)b.oval([-.551+.223*i,.185,.256*s],[.102,.108,.067],0xc3863f);
    const bone=s<0?1:2;
    b.rod([.23,.33,.16*s],[.18,.835,.486*s],.081,.048,ochre,bone);
    for(const t of sides){
      const tip:Point=[.18+.32*t,1.123,.707*s];
      b.rod([.18,.824,.48*s],tip,.049,.03,0xf5c784,bone);
      for(let j=0;j<3;j++){
        const [x,y,z]=tip;
        b.rod(tip,[x+.137*(j-1),y+.261,z+.115*s],.02,.011,cream,bone);
      }
    }
  }
}

function pondSnail(b:StudyParts) {
  b.oval([.96,1.5,0],[13,1.55,5],0x676750);
  b.oval([7,4,0],[7,3.2,4.8],0x4d574c);
  for(let i=0;i<5;i++){
    const r=10*.689**i, h=i===0?9.2:r*.706;
    const y=[10.7,18.5,22.27,24.63,26.5][i];
    b.oval([-i*.83,y,0],[r,h,r*.91],(x,v,z)=>{
      const angle=Math.atan2(z,x+i*.83);
      const ridge=Math.sin(v*5+angle)+.32*Math.cos(32*angle+v*.8);
      return ridge>.74?0x594837:v<y-h*.53?0x433831:ridge<-.71?0xa39352:0x7a7140;
    });
  }
  for(const s of sides) {
    b.rod([9,5,2*s],[17,10,s*5.9],.97,.26,0xa1945b,s<0?1:2);
    b.oval([10,6.315,s*3.61],[.77,.82,.66],ink);
  }
}

function isopod(b:StudyParts,amphipod:boolean) {
  for(let i=0;i<11;i++){
    const x=4.2-i*.858;
    const y=amphipod?2.54-.094*(x-.52)**2:.68;
    const h=Math.sqrt(Math.max(.17,1-(x/5)**2));
    b.oval([x,y,0],[.78,(amphipod?1.25:.69)*h,(amphipod ? .86:1.68)*h],
      (u,v)=>u-x>.26?amphipod?cream:0xc19868:amphipod?v>y?ochre:0xcfab6f:i%2?0x615642:0x7f7658);
    if(i>=1&&i<=7)for(const s of sides){
      const bone=1+((i+(s>0?1:0))%2);
      const z=(amphipod ? .83:1.69)*s, dx=i>4?-.61:.47;
      const joint:Point=[x+.4*dx,y*.5,z];
      b.rod([x,y,z*.36],joint,.17,.12,ochre,bone);
      const k:Point=[x+dx*.51,y*.23,z*1.33];
      b.rod(joint,k,.132,.095,0xc39a60,bone);
      b.rod(k,[x+dx,-.25,z*1.46],.103,.07,0xe5b879,bone);
      filament(b.mb,t=>[x+dx+.41*t*dx,-.25-.12*t,z*(1.46+.06*t)],3,.07,.027,()=>0x76502b,bone);
    }
  }
  for(const s of sides){
    const y=amphipod?1.37:.96;
    b.oval([4.52,y,.677*s],[.243,.247,.183],ink);
    b.rod([4.76,y-.28,.33*s],[6.127,y+.57,s*.966],.137,.079,ochre);
    b.rod([6.127,y+.57,s*.966],[8.05,y-.21,s*2.115],.079,.049,cream);
    filament(b.mb,t=>[4.58+2.29*t,y+.14+.72*t,s*(.48+.56*t)],10,.086,.026,t=>Math.sin(t*35)>.4?ochre:cream);
    b.rod([-3.73,.59,s*.38],[-5.09,.12,s*.75],.176,.069,0x836333);
  }
}

function pistol(b:StudyParts) {
  const band=(x:number,y:number)=>Math.sin(x*1.176+y*.302)>.09?rose:cream;
  b.oval([7,8,0],[11,6,5.6],band);
  for(let i=0;i<6;i++)b.oval([-2-i*3,8-.13*i*i,0],[3.7,4-i*.35,4.56-i*.28],band);
  for(let i=-1;i<=1;i++)b.oval([-20,3,i*3],[4.1,1.36,2.4],i===0?rose:cream);
  b.rod([13,11,0],[20,13,0],1.55,.43,rose);
  for(const s of sides){
    const bone=s<0?1:2;
    b.oval([15,10,3.2*s],[1.33,1.77,1.15],ink);
    b.rod([15,9,s*2],[35,13,s*11],.49,.21,cream,bone);
    for(let j=0;j<4;j++){
      b.rod([5-2*j,5,s*3],[9-j*2,3,s*6],.87,.57,rose);
      b.rod([9-j*2,3,s*6],[11-j*2,.49,s*8],.57,.45,cream);
    }
    const k=s>0?1:.456;
    b.rod([8,5,s*4],[15,4,s*8],1.78,2.11*k,cream);
    b.oval([16+2*k,5,s*8],[6.1*k,4.67*k,3.61*k],(x,y)=>x>19&&y>3?cream:rose);
    for(const t of sides)b.rod([16+5*k,5+t*1.79*k,8*s],[16+11*k,5+t*1.13*k,8*s],1.59*k,.74*k,rose);
  }
}

function seaSlug(b:StudyParts) {
  const blue=0x1970df, gold=0xffcc3d;
  b.oval([0,2,0],[14,1.95,4.18],0x20429e);
  b.oval([0,4,0],[14.86,3.3,6.22],(x,y,z)=>{
    const edge=Math.hypot(x/14.86,z/6.22);
    return edge>.864||Math.abs(z-.46*Math.sin(x))<1.15&&y>5?gold:blue;
  });
  for(const s of sides){
    const j=s>0?1:2;
    b.rod([9,4.5,2.23*s],[10,9,2.76*s],.78,.58,blue,j);
    b.oval([10.15,9.36,2.76*s],[1,2,1],rose,j);
  }
  for(let j=0;j<7;j++){
    const a=tau*j/7;
    b.rod([-7,6,0],[-7+2.76*Math.cos(a),10.73,2.76*Math.sin(a)],1.04,.52,j%2===0?rose:0xf58046);
  }
}

function coral(b:StudyParts) {
  for(let j=0;j<7;j++) {
    const angle=j*2.4, s=Math.sin(angle), c=Math.cos(angle), r=j===0?0:34;
    const base:Point=[r*c,20+j%3*9,r*s];
    b.rod([0,0,0],base,10,6,0xa26975);
    const tip:Point=[r*1.33*c,92-j%3*17,r*1.33*s];
    b.rod(base,tip,7,4,(x,y)=>y>tip[1]-11?cream:0xd69a9d);
    for(const k of sides){
      const end:Point=[(base[0]+tip[0])/2-13*s*k,tip[1]-8+4*k,(base[2]+tip[2])/2+13*c*k];
      b.rod(base,end,5,3.55,(x,y)=>y>end[1]-7?0xe5cbd7:0xa37bb2);
      b.oval(end,[3.44,3.9,3.44],cream);
    }
  }
}

function worms(b:StudyParts) {
  for(let j=0;j<7;j++){
    const a=j*2.4, root:Point=[6*Math.sin(a),0,6*Math.cos(a)];
    let last=root;
    for(let i=1;i<=9;i++){
      const u=i/9;
      const end:Point=[root[0]+u*3*Math.cos(a+u*8),u*(38-j),root[2]+u*3*Math.sin(a+u*8)];
      filament(b.mb,t=>[last[0]+(end[0]-last[0])*t,last[1]+(end[1]-last[1])*t,last[2]+(end[2]-last[2])*t],
        10,.69,.69,t=>Math.cos(10*t*Math.PI)>.6?0xeb876e:i%2?0xb3364c:0xe5545a,j+1,8);
      last=end;
    }
  }
}

type Row=[keyof typeof STUDY_SCALE,string,string,string,Habitat[],(b:StudyParts)=>void,Study['motion']?];
const rows:Row[]=[
  ['daphnia','ミジンコ','体長','一つの複眼と、二つに枝分かれした長い触角。',['fresh'],daphnia,'fringe'],
  ['pondSnail','ヒメタニシ','殻高','丸みのある巻貝。殻に細い筋が走る。',['fresh'],pondSnail,'fringe'],
  ['isopod','ミズムシ','体長','水底を歩く七対の脚と、平たい背中。',['fresh'],b=>isopod(b,false),'scuttle'],
  ['amphipod','ヨコエビの仲間','体長','横から見ると弓なりで、上から見ると細い。',['brackish','marine'],b=>isopod(b,true),'scuttle'],
  ['pistolShrimp','ニシキテッポウエビ','体長','片方の鋏が大きい。触角を伸ばした紅白の姿。',['marine'],pistol,'fringe'],
  ['seaSlug','アオウミウシ','体長','青い外套膜を囲む黄色、朱色の触角と房状の鰓。',['marine'],seaSlug,'fringe'],
  ['coral','ミドリイシの仲間','群体の高さ','枝の基部から上へ伸び、先端が淡い色に。',['marine'],coral],
  ['worms','イトミミズ','一匹の目安','底泥からまとまって出た赤い尾端を簡略化。',['fresh'],worms,'sway'],
];
export const smallWaterStudies:Study[]=rows.map(([id,label,measure,feature,habitat,draw,motion])=>({
  id:'home:'+id,world:'home',group:'生き物',label,mm:STUDY_SCALE[id].mm,measure,feature,habitat,motion,scale:sizeRatio(STUDY_SCALE[id]),
  build:()=>{const b=new StudyParts();draw(b);return {tri:buildCrabMesh(b.parts,b.mb)};},
}));
smallWaterStudies.push({
  id:'home:amano',world:'home',label:'ヤマトヌマエビ',group:'生き物',measure:'体長',mm:STUDY_SCALE.amano.mm,
  feature:'半透明感のある腹節を淡い緑で表現。側面に小さな斑点が並ぶ。',habitat:['fresh'],
  scale:sizeRatio(STUDY_SCALE.amano),motion:'tail',build:()=>({tri:amano()}),
});
