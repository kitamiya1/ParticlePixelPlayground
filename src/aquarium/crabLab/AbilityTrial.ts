import type { CrabSpecies } from '../CrabAbility';
import type { CrabController } from '../CrabController';
import type { AquariumWorld } from '../AquariumWorld';
import type { PropSystem } from '../AquaGrab';
import type { FractureSystem } from '../AquaFracture';
import type { FractureView } from '../AquaFractureView';

// Reserve ordinary prop instances before the renderer builds its batches.
// The specimen's actual starting patch is known only after the tank loads.
export function trialSamples(id:CrabSpecies,props:PropSystem,world:AquariumWorld){
  const items=id==='sponge'?[props.add('trial-cap','shell',-5,-3,6,6.6),props.add('trial-rod','rod',-6,-3,6,1.5)]:
    id==='shore'?[props.add('trial-weight','stone',-5,-3,6,1.3)]:
    id==='sawagani'?[props.add('trial-stone','pebble',-5,-3,6)]:[];
  // Hollow cap rather than a solid lump scaled in all three axes.
  if(id==='sponge') items[0].setBaseMass(1.18);
  return (c:CrabController,fractures:FractureSystem,view:FractureView)=>{
    const R=c.radius;
    for(const [i,p] of items.entries()){
      const x=c.x+(i?.93:-.44)*R,z=c.z+(i?1.92:1.46)*R;
      const y=world.contactSurfaceBelow(x,c.y+R,z);
      p.home.splice(0,3,x,y+p.semi[1]+.012,z);
      props.reset(p);
    }
    if(id!=='giant') return;
    const x=c.x-R*.26,z=c.z+R*1.86;
    const y=world.contactSurfaceBelow(x,c.y+R,z);
    const piece=fractures.add({
      id:'trial-shell',name:'割れる殻',signature:'shell1',origin:[x,y+.92,z],
      box:{min:[-.72,-.92,-.62],max:[.72,.92,.62]},
      sd:(x,y,z)=>(Math.hypot(x/.72,y/.92,z/.62)-1)*.62,
      material:{surface:'rock',friction:.64,density:()=>1.24,displacement:()=>1,
        strength:()=>10,minSize:()=>.22,maxPieces:()=>5,
        color:(x,y,z,fresh)=>fresh?[250,228,187]:Math.sin(32*x+4*y+3*z)>.55?[174,99,65]:[232,178,126]},
    });
    if(piece){piece.body.wake();view.add(piece);}
  };
}
