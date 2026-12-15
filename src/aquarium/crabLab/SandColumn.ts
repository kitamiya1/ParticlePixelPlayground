import { Matrix4, type Vector3 } from 'three';
import type { AquariumRenderer } from '../AquariumRenderer';
import type { AquariumWorld } from '../AquariumWorld';
import { CrabController } from '../CrabController';
import { CrabRig } from '../CrabRig';
import type { CrabTravel } from '../crabModel';
import { specimenShape } from './SpecimenRig';

// Two demonstrators in the unsaved test tank only. Follow the feeding front
// with independent foot contacts. No additions to the family or buddy roster.
export function sandColumn(world:AquariumWorld,view:AquariumRenderer,leader:CrabController,
  chains:Vector3[][],unit:number,tri:Parameters<AquariumRenderer['addBonedMesh']>[0],travel:CrabTravel){
  const spin=new Matrix4();
  const group=[-1,1].map(side=>{
    const motion={phase:side,amount:0,control:0};
    const shape=specimenShape('soldier',chains,{},motion,true,unit);
    shape.travel={...travel,lock:false};
    const c=new CrabController(world,shape);
    c.npc=true;
    const rig=new CrabRig(shape);
    rig.attachFeet(world);
    const mesh=view.addBonedMesh(tri,rig.bones);
    c.teleport(leader.x+side*.5,leader.z,leader.y+.03);
    return {side,c,rig,motion,mesh};
  });
  return (dt:number,head:CrabController,feed:boolean,depth:number)=>{
    let nearby=0;
    const h=head.heading, cs=Math.cos(h), sn=Math.sin(h);
    for(const {side,c,rig,motion,mesh} of group){
      const x=head.x+side*.5*cs-.2*sn-c.x, z=head.z-side*.5*sn-.2*cs-c.z;
      const d=Math.hypot(x,z), k=d<.07?0:1/Math.max(d,.28);
      c.update(dt,{move:{x:-x*k,y:z*k},cameraYaw:Math.PI,run:d>.56,jumpHeld:false,
        support:rig.feet?.support,lead:true});
      c.drainEvents();
      const close=c.grounded&&Math.hypot(c.x-head.x,c.y-head.y,c.z-head.z)<.84 &&
        Math.abs(world.sandSolid(c.x,c.y,c.z))<.045;
      if(close) nearby++;
      motion.phase+=dt;
      motion.amount=feed&&close?1:0;
      rig.update(dt,c);
      mesh.matrix.copy(rig.root);
      if(close && depth){
        mesh.matrix.makeTranslation(0,-.77*unit*depth,0).multiply(rig.root).multiply(
          spin.makeRotationY(Math.PI*2*depth));
      }
      mesh.matrixWorld.copy(mesh.matrix);
    }
    return nearby;
  };
}
