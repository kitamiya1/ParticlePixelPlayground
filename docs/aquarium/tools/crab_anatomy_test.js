// Vite の crab-lab.html で実行。保存領域を使わず、関節と面を検査する。
import { anatomy } from '/src/aquarium/crabLab/Anatomy.ts';
import { CRAB_BONE_COUNT, clawShape, legTip, legBone } from '/src/aquarium/crabModel.ts';
import { LIMB_IDS, Limbs } from '/src/aquarium/AquaLimbs.ts';
import { limbMask } from '/src/aquarium/AquaEnemy.ts';

export function checkAnatomy(make=anatomy) {
  const report=[];
  for(const species of ['sawagani','fiddler']) for(const d of [
    {},{legLength:1.24,legThickness:1.28,armLengthR:1.35,clawSizeR:1.35,clawSizeL:.75,shellThickness:1.24}
  ]) {
    const {tri,shape,uv}=make(species,d);
    const {bone,pos,nrm,index,vertexCount}=tri;
    const check=(ok,what)=>{if(!ok)throw Error(species+' '+what);};
    check(new Set(bone).size===CRAB_BONE_COUNT,'ボーン数');
    check(pos.every(Number.isFinite)&&nrm.every(Number.isFinite),'非有限値');
    // 写真のUV継ぎ目だけ同一骨・同一座標で溶接して辺を数える。
    const edges=new Map(),unique=new Map(),weld=[];
    if(uv){
      check(uv.length===2*vertexCount && uv.every(v=>v===-1||v>=0&&v<=1),'UV');
      for(let i=0;i<vertexCount;i++){
        const key=bone[i]+':'+pos.subarray(i*3,i*3+3).join(',');
        if(!unique.has(key))unique.set(key,i);
        weld.push(unique.get(key));
      }
    }
    for(let i=0;i<index.length;i+=3) for(let j=0;j<3;j++){
      const x=index[i+j],y=index[i+(j+1)%3];
      const a=uv?weld[x]:x,b=uv?weld[y]:y;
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

export async function checkScans(){
  const {loadScan,Scan,loadMotion}=await import('/src/aquarium/crabLab/Scan.ts');
  const {model}=await import('/src/aquarium/crabLab/Studio.ts');
  const limbs=new Limbs();
  const [sawagani,fiddler,curve]=await Promise.all([loadScan('sawagani'),loadScan('fiddler'),loadMotion()]);
  const sources={sawagani,fiddler},report=[];
  if(Math.abs(curve(.4)[0]-curve(.4)[1])<.1)throw Error('リグの左右差');
  for(const photo of [false,true]){
    const build=(id,d)=>anatomy(id,d,new Scan(sources[id],photo));
    report.push(...checkAnatomy(build));
    if(photo)continue;
    for(const id of Object.keys(sources)){
      const m=model(build(id),undefined,limbs);
      const angles=(l,r)=>{
        for(let i=0;i<20;i++)m.step(.05,0,false,l,r,true,false);
        return [2,5].map(b=>{
          const a=m.pose[b].clone().invert().multiply(m.pose[b+1]);
          return Math.atan2(a.elements[9],a.elements[10]);
        });
      };
      try{
        const base=angles(0,0),left=angles(1,0),right=angles(0,1);
        if(!(left[0]>base[0]+.1 && right[1]>base[1]+.1 &&
          Math.abs(left[1]-base[1])<.001 && Math.abs(right[0]-base[0])<.001))throw Error(id+' 独立操作');
        for(const limb of LIMB_IDS){
          limbs.lose(limb,'autotomy');
          m.step(.05,.5,true,1,1,true,true);
          m.pose.forEach((matrix,i)=>{
            if((matrix.determinant()===0)!==!!(limbMask(limb)&(1<<i)))throw Error(id+' 欠損 '+limb);
          });
          limbs.regenerate(0);
          m.step(.05,1,true,1,1,true,true);
          if(!m.pose.every(matrix=>matrix.determinant()>0))throw Error(id+' 再生 '+limb);
        }
      }finally{limbs.regenerate(0);limbs.events.length=0;m.dispose();}
    }
  }
  return report;
}
