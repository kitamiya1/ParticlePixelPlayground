// Vite の crab-lab.html?skins で checkSkins()。保存には触れない。
import { Vector3 } from 'three';
import { legBone } from '/src/aquarium/crabModel.ts';
import { realSkin } from '/src/aquarium/crabLab/RealSkin.ts';
import { anatomy } from '/src/aquarium/crabLab/Anatomy.ts';
import { Scan, loadScan } from '/src/aquarium/crabLab/Scan.ts';
import { studyCrab } from '/src/aquarium/StudyCrabs.ts';
import { LIMB_IDS, Limbs } from '/src/aquarium/AquaLimbs.ts';
import { limbMask } from '/src/aquarium/AquaEnemy.ts';
import { model } from '/src/aquarium/crabLab/Studio.ts';
import { displayPose, perceivedDisplay } from '/src/aquarium/AquaThreat.ts';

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
    assert(tri.triCount===11736&&tri.skin.uv.length===tri.vertexCount*2,'小鋏の鏡映とUV');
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
    const {L,R}=real.shape(1,{}).claws;
    assert(Math.abs(L.pinchZ-R.pinchZ)<1e-7 && Math.abs(L.gripLever-R.gripLever)<1e-7
      && L.pinchZ/.58>.47 && L.pinchZ/.58<.50 && L.armLength/.58>.42 && L.armLength/.58<.47,'初期の鋏');
    for(const side of ['L','R']){
      const grown=real.shape(1,{['clawSize'+side]:1.35,['armThickness'+side]:1.4});
      const other=side==='L'?'R':'L';
      assert(grown.claws[side].pinchZ>L.pinchZ*1.34 && grown.claws[other].pinchZ===L.pinchZ,'片側の成長');
      assert(grown.claws[side].fingerHinge[1]>L.fingerHinge[1]*1.4 && grown.pressRadius[side]>grown.pressRadius[other],'掌の厚みと接触');
    }
    for(const scale of [1,.55,1.35])for(const run of [false,true]){
      const d=scale===1?{}:{legLength:1.24,legThickness:1.28,armLengthR:1.35,clawSizeL:.75,clawSizeR:1.35,shellThickness:1.24};
      const shape=real.shape(scale,d),limbs=new Limbs();
      const actor=model({shape,tri,uv:tri.skin.uv},real.texture,limbs);
      const actors=[actor,...(scale===1?[model(classic,undefined,limbs),model(standard,undefined,limbs)]:[])];
      const {pose,rig}=actor, at=k=>point(tri,pose,real.contacts[k]);
      try{
        assert(pose.length===tri.skin.count&&pose.length>25,'可変骨格');
        const probe=new Vector3();
        let contacts=0,planted=0,slip=0,low=0,high=0,pinch=0,closed=0;
        let prev=[];
        const dt=1/60, speed=run?4:.72, dx=speed*dt;
        const minPitch=Array(8).fill(Infinity),maxPitch=Array(8).fill(-Infinity);
        const minX=Array(8).fill(Infinity),maxX=Array(8).fill(-Infinity);
        for(let j=0;j<180;j++){
          actor.step(dt,j*dt,true,0,0,false,false,run);
          if(j<50)continue;
          for(let i=0;i<8;i++){
            const [x,y,z]=at(i);
            const pitch=Math.asin(pose[legBone(i<4?-1:1,i%4,false)].elements[1]);
            minPitch[i]=Math.min(minPitch[i],pitch);maxPitch[i]=Math.max(maxPitch[i],pitch);
            if(Math.abs(y)<1e-5)contacts++;
            minX[i]=Math.min(minX[i],x);maxX[i]=Math.max(maxX[i],x);
            low=Math.min(low,y);high=Math.max(high,y);
            if(prev[i]&&Math.abs(y)<1e-5&&Math.abs(prev[i].y)<1e-5){
              slip=Math.max(slip,Math.hypot(x-prev[i].x+dx,z-prev[i].z));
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
        const range=Math.min(...maxX.map((x,i)=>x-minX[i]));
        const flex=Math.min(...maxPitch.map((p,i)=>p-minPitch[i]));
        assert(flex>.15,'長節が動かない');
        assert(range>(run ? .30 : .24)*scale*(d.legLength??1) && high>(run ? .105 : .07)*scale*(d.legLength??1),'歩幅・屈伸不足');
        assert(contacts>130*8*(run ? .46 : .55) && planted>340 && slip<.001, '支持不足・横滑り');
        assert(low>-.0001 && high<.16*scale*(d.legLength??1), '地中への貫入・持ち上げ過多');
        assert(pinch<.0001 && closed<.0001, '鋏の接触端・閉鎖');
        if(!run){
          const settle=()=>{for(let n=0;n<80;n++)actor.step(dt,n*dt,false,1,1,false,false);};
          settle();
          const base=pose[0].elements[13];
          assert(rig.display.power===0,'待機中に誤認');
          rig.displayTarget=1;
          actor.step(dt,0,false,1,1,false,false);
          assert(pose[0].elements[13]-base<.01*scale,'威嚇開始時に跳ぶ');
          settle();
          const full=rig.display.power, up=pose[0].elements[13];
          assert(full>.6 && up>base+.045*scale,'威嚇・胴上げ');
          for(const k of [8,10])assert(at(k)[1]>up && Math.abs(at(k)[0])>.27*scale,'威嚇の高さ・広がり');
          limbs.lose('clawL','autotomy');settle();
          assert(rig.display.power>0 && rig.display.power<full,'片鋏');
          limbs.lose('clawR','autotomy');settle();
          assert(rig.display.power===0,'両方欠損');
          limbs.regenerate(0);settle();
          assert(Math.abs(rig.display.power-full)<.03,'再生後');
          rig.displayTarget=0;settle();
          assert(!rig.display.power && Math.abs(pose[0].elements[13]-base)<.01,'解除');
        }
        report.push({scale,run,range,flex,contacts,planted,slip,low,high,pinch,closed});
      }finally{actors.forEach(a=>a.dispose());}
    }
  }finally{real.texture.dispose();}
  const d={heading:0,power:1,size:1};
  assert(perceivedDisplay(d,0,0,1,Math.PI)>.8 && !perceivedDisplay(d,0,0,-1,0)
    && !perceivedDisplay(d,0,0,3,Math.PI),'距離・方向');
  assert(!displayPose(.1,.4,1)&&!displayPose(.7,0,1)&&!displayPose(.7,.4,.1),'高さ・広がり・開き');
  return report;
}
