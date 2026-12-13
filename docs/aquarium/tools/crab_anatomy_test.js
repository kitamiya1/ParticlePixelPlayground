// Vite の crab-lab.html で実行。保存領域を使わず、関節と面を検査する。
import { anatomy } from '/src/aquarium/crabLab/Anatomy.ts';
import { CRAB_BONE_COUNT, clawShape, legTip, legBone } from '/src/aquarium/crabModel.ts';
import { LIMB_IDS, Limbs } from '/src/aquarium/AquaLimbs.ts';
import { limbMask } from '/src/aquarium/AquaEnemy.ts';

export function checkAnatomy() {
  const report=[];
  for(const species of ['sawagani','fiddler']) for(const d of [
    {},{legLength:1.24,legThickness:1.28,armLengthR:1.35,clawSizeR:1.35,clawSizeL:.75,shellThickness:1.24}
  ]) {
    const {tri,shape}=anatomy(species,d);
    const {bone,pos,nrm,index,vertexCount}=tri;
    const check=(ok,what)=>{if(!ok)throw Error(species+' '+what);};
    check(new Set(bone).size===CRAB_BONE_COUNT,'ボーン数');
    check(pos.every(Number.isFinite)&&nrm.every(Number.isFinite),'非有限値');
    const edges=new Map();
    for(let i=0;i<index.length;i+=3) for(let j=0;j<3;j++){
      const a=index[i+j],b=index[i+(j+1)%3];
      check(a<vertexCount && a!==b && bone[a]===bone[b],'関節をまたぐ面、範囲外または縮退');
      const key=Math.min(a,b)*vertexCount+Math.max(a,b);
      const e=edges.get(key)??{balance:0,count:0};
      e.balance+=a>b?1:-1;e.count++;edges.set(key,e);
    }
    for(const [key,e] of edges) check(e.count===2&&!e.balance,'開口または面反転 '+Math.floor(key/vertexCount));
    const max=(id,coord,sign=1)=>{
      let v=-Infinity;
      for(let i=0;i<vertexCount;i++) if(bone[i]===id)v=Math.max(v,sign*pos[3*i+coord]);
      return v;
    };
    check(Math.abs(max(0,0)+max(0,0,-1)-.58)<.001,'甲幅');
    for(const s of [-1,1]){
      const arm=s===1?1:4,c=clawShape(shape,s===1?'L':'R');
      check(Math.abs(max(arm+1,2)-c.pinchZ)<.006,'不動指先端');
      check(Math.abs(max(arm+2,2)+c.fingerHinge[2]-c.pinchZ)<.006,'可動指先端');
      shape.legs.forEach((leg,i)=>check(Math.abs(max(legBone(s,i,true),0,s)-legTip(leg).u)<.003,'足先'));
    }
    const limbs=new Limbs();
    let mask=0;
    for(const id of LIMB_IDS){
      check(!(mask&limbMask(id)),'欠損の重複');
      mask|=limbMask(id);limbs.lose(id,'autotomy');
    }
    check(mask===0x7ffffe&&limbs.regenerate(0).length===10&&!limbs.anyLost,'脱皮再生');
    report.push([species,tri.triCount,vertexCount]);
  }
  return report;
}
