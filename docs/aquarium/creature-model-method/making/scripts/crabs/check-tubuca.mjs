// Vite 開発サーバー上のブラウザで実行。比較室と同じメッシュと CrabRig を使う。
export async function checkTubuca(id='fiddler', render=false) {
  const {loadSpecimen,slot}=await import('/src/aquarium/crabLab/Specimen.ts');
  const {specimenShape,redhandThreat}=await import('/src/aquarium/crabLab/SpecimenRig.ts');
  const {model,limbs}=await import('/src/aquarium/crabLab/Studio.ts');
  const {tubucaWave}=await import('/src/aquarium/crabLab/TubucaWave.ts');
  const sample=await loadSpecimen(id,true);
  const motion={phase:0,amount:0,control:0};
  const shape=specimenShape(id,sample.chains,{},motion,true);
  const original=shape.articulate, targets=[];
  shape.articulate=pose=>{
    const impl=original(pose), leg=impl.leg;
    impl.leg=(side,row,target)=>{
      const result=leg(side,row,target);
      // Include species-specific changes to the intended foothold.
      targets[row+(side<0?0:4)]=target.clone().applyMatrix4(pose[0]);
      return result;
    };
    return impl;
  };
  const m=model({...sample,shape},sample.texture,limbs,-shape.bodyHeight);
  const {pose}=m;
  const point=(i,j,k)=>sample.chains[i][j].clone().applyMatrix4(pose[slot(i)+k]);
  const result={target:0,pivot:0,rigidity:0,closed:0};
  const gap=[0,0];
  let worst;
  const surfaces=[];
  const {tri}=sample;
  const views=[],protectedPoses=[],steps=Array.from({length:8},()=>[]);
  const tips=steps.map(()=>[]);
  if(id==='box'){
    for(let v=0;v<tri.vertexCount;v++){
      const k=tri.skin.joints[4*v]-slot(0);
      if(k>=0&&k<32&&k%4===3)tips[k>>2].push(v);
    }
  }
  let studio,canvas;
  if(render){
    const {Studio}=await import('/src/aquarium/crabLab/Studio.ts');
    canvas=document.createElement('canvas');
    canvas.style.cssText='width:480px;height:360px;position:fixed;left:-500px';
    document.body.append(canvas);
    studio=new Studio(canvas);
  }
  // Evaluate the actual facing edges near closure in palm coordinates.
  function tooth(i){
    const palm=pose[i===8?5:2].clone().invert();
    const z=shape.claws[i===8?'R':'L'].pinchZ;
    const band=z*.14;
    const edges=[2,3].map(j=>{
      const mat=palm.clone().multiply(pose[slot(i)+j]);
      const p=sample.chains[i][0].clone();
      let min=Infinity,max=-Infinity,inner=-Infinity;
      for(let v=0;v<tri.vertexCount;v++){
        if(tri.skin.joints[4*v]!==slot(i)+j)continue;
        p.fromArray(tri.pos,3*v).applyMatrix4(mat);
        if(Math.abs(p.z-z)>band)continue;
        min=Math.min(min,p.x);max=Math.max(max,p.x);
        inner=Math.max(inner,j===2?p.y:-p.y);
      }
      return {min,max,inner};
    });
    const [a,b]=edges;
    return {width:Math.min(a.max,b.max)-Math.max(a.min,b.min),overlap:a.inner+b.inner};
  }
  function capture(label,detail=false){
    if(!studio)return;
    const previous=m.mesh.position.clone();
    studio.zoom=({fiddler:1.12,swimmer:1.84,redhand:1.38,mitten:1.2,box:2,sponge:1.48,shore:1.59})[id]??1.35;
    if(id==='fiddler')m.mesh.position.set(0,-.38,-.28);
    if(detail){
      const joints=tri.skin.joints;
      const start=joints.findIndex((v,i)=>i%4===0&&v===64)/4;
      const end=joints.findIndex((v,i)=>i%4===0&&v>65)/4;
      m.mesh.geometry.setDrawRange(start,(end<0?tri.vertexCount:end)-start);
      const chain=sample.chains[9];
      m.mesh.position.copy(chain[2]).lerp(chain[4],.5).applyMatrix4(pose[64]).negate();
      studio.zoom=6;
    }
    for(const [yaw,pitch] of [[0,0],[-Math.PI/2,0],[Math.PI,0],[0,-Math.PI/2]]){
      studio.yaw=yaw;studio.pitch=pitch;studio.draw([m],false,true);
      views.push([label,canvas.toDataURL('image/jpeg',.93)]);
    }
    m.mesh.geometry.setDrawRange(0,Infinity);
    m.mesh.position.copy(previous);
  }
  try {
    for(let frame=0;frame<900;frame++){
      const time=frame/60;
      motion.phase=time;
      const walk=frame<90,run=frame>=90&&frame<180,special=frame>=180&&frame<810;
      const phase=time-3;
      motion.wave=special&&id==='fiddler'?tubucaWave(phase):undefined;
      motion.amount=motion.wave?.body??(special?(id==='swimmer'?1:.5-.5*Math.cos(phase*2.8)):0);
      if(special&&id==='soldier')motion.amount=1;
      if(special&&id==='redhand')motion.amount=redhandThreat(phase);
      m.rig.displayTarget=motion.wave?.body*.67||(special&&id==='redhand'?1.12*motion.amount:0);
      if(id==='rock')shape.bodyHeight=.177-.039*motion.amount;
      if(id==='giant')motion.amount=special?Math.min(1,1.6*(1-Math.cos(phase*.6))):0;
      if(id==='mosaic'){
        motion.amount=special?Math.min(1,1.45*(1-Math.cos(phase*1.4))):0;
        m.rig.stanceOffset=-.34*motion.amount;
      }
      const open=special&&id==='mitten';
      const a=(1+Math.sin(phase*4))*.5;
      const spread=frame>=810&&frame<848;
      motion.control=frame>=810?1:0;
      m.step(1/60,time,walk,open?a:+spread,open?1-a:+spread,frame>=810||open,false,run,r=>{
        if(open){
          r.armAimL.y=.46*a;
          r.armAim.y=.46*(1-a);
        }
      });
      if(frame===899)surfaces.push(tooth(8),tooth(9));
      const label=({72:'walk',153:'run',212:'special',[id==='fiddler'?298:247]:'peak',846:'open',899:'closed'})[frame];
      if(label){
        if(id==='shore'||id==='sponge')protectedPoses.push(...pose.slice(25).flatMap(m=>m.elements.map(v=>Math.round(v*1e5))));
        capture(label);
        if(frame>=810)capture(label+'-left',true);
      }
      for(let i=0;i<10;i++){
        for(let j=0;j<4;j++){
          const mat=pose[slot(i)+j];
          const gram=mat.clone().transpose();
          gram.elements[3]=gram.elements[7]=gram.elements[11]=0;
          gram.multiply(mat);
          for(let r=0;r<3;r++)for(let c=0;c<3;c++){
            const diff=gram.elements[r+4*c]-(r===c?1:0);
            result.rigidity=Math.max(result.rigidity,Math.abs(diff));
          }
          const idx=i>=8&&j===3?5:j;
          const parent=j?point(i,idx,j-1):sample.chains[i][0].clone().applyMatrix4(pose[25]);
          result.pivot=Math.max(result.pivot,point(i,idx,j).distanceTo(parent));
        }
        if(i<8){
          if((id==='swimmer'&&i%4===3)||(id==='sponge'&&i%4>=2))continue;
          const toe=point(i,4,3);
          if(id==='box'&&walk&&frame>=30){
            const last=steps[i].at(-1);
            if(last&&Math.abs(last.y)<1e-6&&Math.abs(toe.y)<1e-6&&Math.abs(toe.x-last.x+sample.pace.walk/60)>1e-5)
              throw Error('Calappa stance slip '+i);
            // Bone targets alone do not include the end cap of the rendered toe.
            const mat=pose[slot(i)+3],v=toe.clone();
            let low=Infinity;
            for(const k of tips[i])low=Math.min(low,v.fromArray(tri.pos,3*k).applyMatrix4(mat).y);
            if(low<-.001||(Math.abs(toe.y)<1e-6&&low>.001))throw Error('Calappa contact '+i+' '+low);
            steps[i].push(toe);
          }
          const error=targets[i].distanceTo(toe);
          if(error>result.target){
            result.target=error;
            worst={frame,i,dist:targets[i].distanceTo(point(i,0,0))};
          }
        }else{
          const distance=point(i,4,2).distanceTo(point(i,6,3));
          gap[i-8]=Math.max(gap[i-8],distance);
          if(frame>=890)result.closed=Math.max(result.closed,distance);
        }
      }
    }
    if(protectedPoses.length){
      const bytes=await crypto.subtle.digest('SHA-256',new Int32Array(protectedPoses));
      const digest=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
      const expected=id==='shore'?'349a720e6fb094b313c5c1795315b843d101c9b10f9a8d8f0c8dc3c0229a7f17':
        '1ce97633bd8974c9b3902bdffc61643530138f419e24360b1ab12b386dc5cb2a';
      if(digest!==expected)throw Error(id+' pose change '+digest);
    }
    if(id==='box'){
      for(const feet of steps){
        const x=feet.map(p=>p.x),height=feet.map(p=>p.y);
        const span=Math.max(...x)-Math.min(...x);
        const rises=height.filter((h,i)=>h>.0001&&height[i-1]<=.0001).length;
        const planted=height.filter(h=>Math.abs(h)<.0001).length;
        if(span<.105||span>.13||Math.max(...height)<.02||rises<1||rises>2||planted<26||planted>47)
          throw Error('Calappa gait '+JSON.stringify({span,rises,planted}));
      }
    }
    if(id==='soldier'&&!surfaces.every(({width,overlap})=>width>.004&&Math.abs(overlap)<.001)){
      throw Error('Mictyris biting edges outside measured tolerance '+JSON.stringify(surfaces));
    }
    const left=surfaces[1];
    if((id==='fiddler'||id==='swimmer')&&!(left.width>.004&&Math.abs(left.overlap)<.001)){
      throw Error('Left biting edges outside measured tolerance '+JSON.stringify(left));
    }
    if(!Object.values(result).every(x=>x<1e-5)||!gap.every(x=>x>.01)){
      throw Error(JSON.stringify({result,gap,worst}));
    }
    return {...result,gap,surfaces,views};
  }finally{
    canvas?.remove();
    m.dispose();
    sample.texture.dispose();
  }
}
