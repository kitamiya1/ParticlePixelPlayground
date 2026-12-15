import * as THREE from 'three';
import { triGeometry } from './AquariumRenderer';
import { WORLD_PER_MM } from './AquaCreatureSize';
import { withCellScale } from '../render/pixelmesh/MeshBuild';
import { planted } from './StudyHabitats';
import { landStudies } from './StudyLand';
import type { Garden } from './HabitatLife';
import type { AquariumWorld } from './AquariumWorld';

const shapes=new Map<number,THREE.BufferGeometry>();
const snail=landStudies.find(s=>s.id==='home:landSnail')!;
function geometry(kind:number) {
  let g=shapes.get(kind);
  if(!g) {
    g=triGeometry(withCellScale(1.65,()=>kind===5?snail.build().tri:
      planted(kind===4?'fern':kind===3?'alga':'grass')));
    shapes.set(kind,g);
  }
  return g;
}

/** 別槽は TankDrawing の区画に所属し、主水槽はプレイヤーが移植した分だけを持つ。 */
export function gardenView(parent:THREE.Object3D, material:THREE.Material, world:AquariumWorld) {
  const meshes:THREE.Mesh[]=[];
  function mesh(i:number,kind:number) {
    const geo=geometry(kind);
    if (!meshes[i]) {
      meshes[i]=new THREE.Mesh(geo,material);
      parent.add(meshes[i]);
    }
    const m=meshes[i];
    m.geometry=geo;
    m.visible=true;
    return m;
  }
  const floor=(x:number,z:number)=>world.sandSurfaceBelow(x,world.bounds.topY,z);
  return (g:Garden)=>{
    let i=0;
    for (const p of g.patches) {
      if(p.kit)continue; // KitPlantView が実物の葉と把持を担当
      const m=mesh(i++,p.kind), k=WORLD_PER_MM*(.28+.72*p.size);
      m.position.set(p.x,floor(p.x,p.z)-.015,p.z);
      m.rotation.y=i*2.4;
      m.scale.set(k,p.kind===2?k*.14:k,k);
    }
    if(world.placement?.snail && world.placement.land) {
      const m=mesh(i++,5), phase=g.snailPhase;
      const x=world.bounds.maxX*.48*Math.cos(phase), z=world.bounds.maxZ*.42*Math.sin(phase);
      m.position.set(x,floor(x,z),z);
      m.rotation.y=Math.atan2(-world.bounds.maxZ*.42*Math.cos(phase),-world.bounds.maxX*.48*Math.sin(phase));
      m.scale.setScalar(snail.scale);
    }
    while(i<meshes.length) meshes[i++].visible=false;
  };
}
