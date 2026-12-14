import { BufferAttribute, DoubleSide, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import { smoothstep } from '../../core/math';
import { displayColor, type model } from './Studio';
import { slot } from './Specimen';

// Comparison-room sand only. The claws clear a shallow pit and the displaced
// sand forms a rim. Only the top of the shell remains above the bed.
export function sandBath(){
  const geometry=new PlaneGeometry(1.9,1.9,96,96);
  geometry.rotateX(-Math.PI/2);
  const pos=geometry.getAttribute('position'),colors:number[]=[],base:number[]=[],mound:number[]=[];
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),v=pos.getZ(i);
    const x=u*Math.sqrt(1-.5*v*v),z=v*Math.sqrt(1-.5*u*u),r=Math.hypot(x,z);
    pos.setX(i,x);pos.setZ(i,z);
    const h=Math.sin(i*72.13)*34719.87,grain=2*(h-Math.floor(h))-1;
    const lip=Math.exp(-(((r-.445)/.106)**2));
    const light=.92+.16*grain-.21*lip;
    colors.push(light*.66,light*.54,light*.34);
    base.push(.003*grain-.11*smoothstep(.76,.96,r));
    mound.push(.051*lip-.026*(1-smoothstep(.16,.36,r)));
  }
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));
  const mat=new MeshStandardMaterial({vertexColors:true,roughness:1,side:DoubleSide});
  displayColor(mat);
  const bed=new Mesh(geometry,mat);
  const pivot=new Vector3(),change=new Matrix4(),tmp=new Matrix4();
  return {
    bed,
    frame(m:ReturnType<typeof model>,chains:Vector3[][],time:number,soldier=false,feeding=false){
      const t=feeding?0:time%6,deep=smoothstep(.35,3.15,t)*(1-smoothstep(4.35,5.85,t));
      const work=smoothstep(0,.35,t)*(1-smoothstep(2.55,3.25,t));
      const pose=m.pose;
      for(let i=0;i<10;i++){
        const arm=i>=8,side=arm?(i===8?-1:1):i<4?-1:1;
        const phase=t*(soldier?12:9)+(side<0?Math.PI:0)+(arm?0:(i%4)*.82);
        const sweep=Math.sin(phase)*work;
        pivot.copy(chains[i][0]).applyMatrix4(pose[25]);
        change.makeTranslation(pivot.x,pivot.y,pivot.z)
          .multiply(tmp.makeRotationY((soldier?-.23:side*(arm?.36:.16))*sweep))
          .multiply(tmp.makeRotationX(arm?.25*work*(1+Math.cos(phase)):-.13*sweep))
          .multiply(tmp.makeTranslation(-pivot.x,-pivot.y,-pivot.z));
        for(let j=0;j<4;j++)pose[slot(i)+j].premultiply(change);
      }
      change.makeTranslation(0,-.207*deep,-.105*deep)
        .multiply(tmp.makeRotationX(-.2*Math.sin(Math.PI*deep)))
        .multiply(tmp.makeRotationZ(.061*work*Math.sin(t*9)));
      if(soldier){
        // Screw into the bed. Complete the last fraction of the turn
        // below the surface so re-emergence does not unwind the crab.
        const turn=smoothstep(.12,3.55,t);
        change.makeRotationY(turn*2*Math.PI)
          .multiply(tmp.makeRotationZ(.18*work))
          .setPosition(.076*work,-.79*deep,0);
      }
      for(const bone of pose)bone.premultiply(change);
      for(let i=0;i<pos.count;i++){
        const wave=.009*work*Math.sin(19*pos.getX(i)+t*9)*Math.cos(17*pos.getZ(i));
        pos.setY(i,base[i]+mound[i]*deep+wave);
      }
      pos.needsUpdate=true;
      geometry.computeVertexNormals();
      bed.position.set(0,-m.shape.bodyHeight-.005,soldier?-.06:m.mesh.position.z);
      if(bed.parent!==m.pivot)m.pivot.add(bed);
    }
  };
}
