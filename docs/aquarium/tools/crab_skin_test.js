// Vite の crab-lab.html?skins で checkSkins()。保存には触れない。
import { Vector3 } from 'three';
import { realSkin } from '/src/aquarium/crabLab/RealSkin.ts';
import { anatomy } from '/src/aquarium/crabLab/Anatomy.ts';
import { Scan, loadScan } from '/src/aquarium/crabLab/Scan.ts';
import { studyCrab } from '/src/aquarium/StudyCrabs.ts';
import { LIMB_IDS, Limbs } from '/src/aquarium/AquaLimbs.ts';
import { limbMask } from '/src/aquarium/AquaEnemy.ts';
import { model } from '/src/aquarium/crabLab/Studio.ts';

function assert(test, message) {
  if (!test) throw Error(message);
}

// 描画と同じ4ウェイトで頂点の到達位置を検査。IK に渡した目標値では代用しない。
function point(tri,pose,i){
  const {joints,weights}=tri.skin;
  const [x,y,z]=tri.pos.subarray(i*3,i*3+3), out=[0,0,0];
  for(let k=i*4;k<i*4+4;k++){
    const e=pose[joints[k]].elements;
    for(let j=0;j<3;j++)out[j]+=weights[k]*(x*e[j]+y*e[j+4]+z*e[j+8]+e[j+12]);
  }
  return out;
}
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));

export async function checkSkins(){
  const real=await realSkin(), tri=real.mesh(false), scan=await loadScan('sawagani');
  const classic=studyCrab(), standard=anatomy('sawagani',{},new Scan(scan,false));
  const report=[];
  try{
    assert(tri.triCount===12774&&tri.skin.uv.length===tri.vertexCount*2,'原本の面とUV');
    assert(tri.pos.every(Number.isFinite)&&tri.nrm.every(Number.isFinite),'有限値');
    assert(real.mesh(true).pos===tri.pos&&real.mesh(true).col!==tri.col,'色型');
    for(let k=0;k<tri.index.length;k+=3){
      const part=tri.bone[tri.index[k]];
      assert([1,2].every(j=>part===tri.bone[tri.index[k+j]]),'欠損部位の境界');
    }
    for(let i=0;i<tri.vertexCount;i++){
      const {weights,joints,count}=tri.skin;
      assert(Math.abs(weights.subarray(i*4,i*4+4).reduce((a,b)=>a+b)-1)<1e-5,'ウェイト');
      assert(joints.subarray(i*4,i*4+4).every(j=>j<count),'関節番号');
    }
    for(const scale of [1,.55,1.35]){
      const d=scale===1?{}:{legLength:1.24,legThickness:1.28,armLengthR:1.35,clawSizeL:.75,clawSizeR:1.35,shellThickness:1.24};
      const shape=real.shape(scale,d),limbs=new Limbs();
      const actor=model({shape,tri,uv:tri.skin.uv},real.texture,limbs);
      const actors=[actor,...(scale===1?[model(classic,undefined,limbs),model(standard,undefined,limbs)]:[])];
      const {pose,rig}=actor, at=k=>point(tri,pose,real.contacts[k]);
      try{
        assert(pose.length===tri.skin.count&&pose.length>25,'可変骨格');
        const probe=new Vector3();
        let planted=0,slip=0,low=0,high=0,pinch=0,closed=0;
        let prev=[];
        for(let j=0;j<180;j++){
          actor.step(.01,j*.01,true,0,0,false,false);
          if(j<50)continue;
          for(let i=0;i<8;i++){
            const [x,y,z]=at(i);
            low=Math.min(low,y);high=Math.max(high,y);
            if(prev[i]&&Math.abs(y)<1e-5&&Math.abs(prev[i].y)<1e-5){
              slip=Math.max(slip,Math.hypot(x-prev[i].x+.64*.075*.05,z-prev[i].z));
              planted++;
            }
            prev[i]={x,y,z};
          }
        }
        for(let j=0;j<60;j++){
          actor.step(.016,2+j*.016,false,0,0,true,false);
          const inv=rig.root.clone().invert();
          for(const [k,target] of [[8,rig.pinch],[10,rig.pinchL]]){
            const p=probe.fromArray(target).applyMatrix4(inv).toArray();
            pinch=Math.max(pinch,distance(at(k),p));
            if(j===59)closed=Math.max(closed,distance(at(k),at(k+1)));
          }
        }
        const maskStep=(mask)=>{
          for(const a of actors){
            a.step(.016,3,true,.2,.8,true,false);
            a.pose.forEach((m,i)=>{
              assert(m.elements.every(Number.isFinite),'行列');
              assert((m.determinant()===0)===(i<25&&!!(mask&(1<<i))),'欠損マスク');
            });
          }
        };
        for(const id of LIMB_IDS){
          limbs.lose(id,'autotomy');maskStep(limbMask(id));
          limbs.regenerate(0);maskStep(0);
        }
        assert(planted>440 && slip<.001, '支持不足・横滑り');
        assert(low>-.0001 && high<.06, '地中への貫入・持ち上げ過多');
        assert(pinch<.0001 && closed<.011*scale*(d.clawSizeR??1), '鋏の接触端・閉鎖');
        report.push({scale,planted,slip,low,high,pinch,closed});
      }finally{actors.forEach(a=>a.dispose());}
    }
  }finally{real.texture.dispose();}
  return report;
}
