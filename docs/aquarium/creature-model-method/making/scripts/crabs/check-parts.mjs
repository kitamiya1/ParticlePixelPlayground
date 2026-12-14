// Isolate every rigid chain in two poses and test the packed ownership.
// Call from the comparison room's Vite server. Results include JPEG pairs.
export async function checkParts(id, render=true) {
  const {loadSpecimen,slot}=await import('/src/aquarium/crabLab/Specimen.ts');
  const {specimenShape}=await import('/src/aquarium/crabLab/SpecimenRig.ts');
  const {model,Studio}=await import('/src/aquarium/crabLab/Studio.ts');
  const sample=await loadSpecimen(id,true);
  const {tri,chains}=sample;
  const {joints,weights}=tri.skin;
  const motion={phase:0,amount:0,control:0};
  const shape=specimenShape(id,chains,{},motion,true);
  const m=model({...sample,shape},sample.texture);
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:380px;height:260px;position:fixed;left:-500px';
  document.body.append(canvas);
  const studio=render?new Studio(canvas):null;
  const groups=Array.from({length:11},()=>[]);
  const views=[];
  try{
    for(let v=0;v<tri.vertexCount;v++){
      const key=joints[v*4];
      if(key!==joints[(v-v%3)*4]||weights[v*4]!==1)throw Error('mixed triangle '+v);
      if(key<66)groups[key===25?10:Math.floor((key-26)/4)].push(v);
    }
    const step=(walk,open)=>m.step(1/60,motion.phase+=1/60,walk,open,open,true,false);
    for(let k=0;k<50;k++)step(false,0);
    const rest=m.pose.map(p=>p.clone());
    motion.amount=1;
    for(let k=0;k<22;k++)step(true,1);
    const active=m.pose.map(p=>p.clone());
    for(const [i,ids] of groups.entries()){
      if(!ids.length||ids.at(-1)-ids[0]+1!==ids.length)throw Error('split index range '+i);
      const base=i===10?25:slot(i), count=i===10?1:4;
      const mask=tri.bone[ids[0]];
      if(ids.some(v=>tri.bone[v]!==mask))throw Error('mixed loss mask '+i);
      m.mesh.geometry.setDrawRange(ids[0],ids.length);
      const center=chains[0][0].clone(),p=center.clone();
      for(const moving of [false,true]){
        // Only the selected chain receives the new transforms.
        m.pose.forEach((pose,k)=>pose.copy(moving&&k>=base&&k<base+count?active[k]:rest[k]));
        if(moving&&i<10&&m.pose[base].equals(rest[base]))throw Error('static chain '+i);
        if(!studio)continue;
        const points=ids.map(v=>p.fromArray(tri.pos,v*3).clone().applyMatrix4(m.pose[joints[v*4]]));
        center.setScalar(0);
        for(const v of points)center.add(v);
        center.divideScalar(points.length);
        m.mesh.position.copy(center).negate();
        studio.zoom=.93/Math.max(...points.map(v=>v.distanceTo(center)));
        studio.yaw=moving?-.61:.19;
        studio.pitch=moving?-.72:.56;
        studio.draw([m],false,true);
        views.push([i,+moving,canvas.toDataURL('image/jpeg',.94)]);
      }
    }
    return {faces:groups.map(g=>g.length/3),views};
  }finally{
    canvas.remove();m.dispose();sample.texture.dispose();
  }
}
