// Vite の crab-lab.html?skins で checkSkins()。ブラウザの記録には触れない。
import { prepareCrabTrial } from '/src/aquarium/crabLab/Trial.ts';
import { legBone, legTip, clawShape } from '/src/aquarium/crabModel.ts';
import { LIMB_IDS, Limbs } from '/src/aquarium/AquaLimbs.ts';
import { limbMask } from '/src/aquarium/AquaEnemy.ts';
import { model } from '/src/aquarium/crabLab/Studio.ts';

function assert(test, message) {
  if (!test) throw Error(message);
}

function closed(tri) {
  const { pos, bone, index } = tri;
  const ids = new Map(), edges = new Map(), vertex = [];
  for (let i=0; i<bone.length; i++) {
    const key = bone[i] + ':' + pos.subarray(3*i,3*i+3).join();
    if (!ids.has(key)) ids.set(key, ids.size);
    vertex.push(ids.get(key));
  }
  for (let i=0; i<index.length; i+=3) for (let j=0; j<3; j++) {
    const x=index[i+j], y=index[i+(j+1)%3], a=vertex[x], b=vertex[y];
    assert(bone[x]===bone[y] && a!==b, '関節をまたぐ面・縮退');
    const key = Math.min(a,b)*ids.size + Math.max(a,b);
    const edge = edges.get(key) ?? { count:0, balance:0 };
    edge.count++;edge.balance+=a<b?1:-1;
    edges.set(key,edge);
  }
  for (const edge of edges.values()) assert(edge.count===2 && !edge.balance, '境界の開口・重複');
}

export async function checkSkins() {
  const trial = await prepareCrabTrial();
  const report=[];
  trial.mount(()=>{});
  const bar=document.getElementById('crab-trial');
  try {
    for (const scale of [1,.55,1.35]) {
      const d=scale===1?{}:{legLength:1.24,legThickness:1.28,armLengthR:1.35,clawSizeL:.75,clawSizeR:1.35,shellThickness:1.24};
      const shape=trial.shape(scale,d);
      const limbs=new Limbs();
      const actors=[];
      try {
        for (const [i,button] of [...bar.querySelectorAll('button')].entries()) {
          button.click();
          const tri=trial.mesh(scale,d);
          assert(!!tri.skin===!!i && JSON.stringify(trial.shape(scale,d))===JSON.stringify(shape),'外見と身体の分離');
          assert(tri.pos.every(Number.isFinite)&&tri.nrm.every(Number.isFinite),'頂点');
          assert(new Set(tri.bone).size===25,'25骨');
          if (scale===1) closed(tri);
          if (i) assert(tri.skin.uv.length===2*tri.vertexCount&&tri.skin.uv.every(Number.isFinite),'UV');
          const max=(b,axis,s=1)=>{
            let m=-Infinity;
            tri.bone.forEach((id,k)=>{if(id===b)m=Math.max(m,s*tri.pos[3*k+axis]);});
            return m;
          };
          assert(Math.abs(max(0,0)+max(0,0,-1)-.58*scale)<.002,'甲幅');
          for (const s of [1,-1]) {
            const c=clawShape(shape,s===1?'L':'R'),hand=s===1?2:5;
            assert(Math.abs(max(hand,2)-c.pinchZ)<.006,'不動指');
            assert(Math.abs(max(hand+1,2)+c.fingerHinge[2]-c.pinchZ)<.006,'可動指');
            shape.legs.forEach((l,j)=>assert(Math.abs(max(legBone(s,j,true),0,s)-legTip(l).u)<.004,'歩脚'));
          }
          actors.push(model({shape,tri,uv:tri.skin?.uv},tri.skin?.texture,limbs));
          report.push([scale,tri.triCount]);
        }
        const step=(t,mask)=>{
          for (const actor of actors) actor.step(1/60,t,true,.2,.8,true,false);
          actors[0].pose.forEach((m,b)=>{
            assert(m.equals(actors[1].pose[b]),'骨の不一致');
            assert((m.determinant()===0)===!!(mask&(1<<b)),'欠損マスク');
          });
        };
        for(let k=0;k<90;k++)step(k/60,0);
        // 平地の等速横歩き。体の揺れが接地中の足先に二重に伝わらないこと。
        if(scale===1) {
          const prev=[];
          let contacts=0;
          for(let j=0;j<130;j++){
            const t=1.5+j*.01;
            for(const a of actors) a.step(.016,t,true,0,0,false,false);
            for(const s of [1,-1])shape.legs.forEach((l,i)=>{
              const k=legBone(s,i,true),m=actors[0].pose[k].elements,{u,v}=legTip(l);
              const x=m[12]+s*u*m[0]+v*m[4],y=m[13]+s*u*m[1]+v*m[5];
              assert(y>-.0001&&y<.06,'離地と接地');
              if(prev[k]&&Math.abs(y)<1e-6&&Math.abs(prev[k].y)<1e-6) {
                assert(Math.abs(x-prev[k].x+.64*.075*.05)<.001,'支持中の横滑り');
                contacts++;
              }
              prev[k]={x,y};
            });
          }
          assert(contacts>400,'支持脚の不足');
        }
        for(const id of LIMB_IDS){
          limbs.lose(id,'autotomy');step(1.5,limbMask(id));
          limbs.regenerate(0);step(1.6,0);
        }
      } finally { actors.forEach(a=>a.dispose()); }
    }
  } finally { bar.remove(); }
  return report;
}
