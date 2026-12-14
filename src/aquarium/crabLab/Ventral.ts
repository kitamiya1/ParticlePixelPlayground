import { BufferAttribute, Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import type { EggState } from '../AquaLineage';
import type { Bee } from '../AquaNursery';
import { displayColor, type model } from './Studio';
import { clamp } from '../../core/math';

// 接続先は個体の性別と Lineage.eggOf(id) の結果。外観から抱卵を推測しない。
export type Appearance={sex:Bee['sex'],egg?:Pick<EggState,'carrier'>};
export function ventral(m:ReturnType<typeof model>,mitten:boolean,state:Appearance){
  const male=state.sex==='M',brood=!male&&!!state.egg;
  if(!male&&!brood)return;
  const {geometry}=m.mesh, p=geometry.getAttribute('position').array.slice() as Float32Array;
  const joints=geometry.getAttribute('aJoint');
  const back=mitten?-.24:-.18,front=mitten?.016:.102;
  // Move the original abdominal plates and their UVs together. The taper
  // fades into the sternum, with a fixed posterior hinge in the brooding pose.
  for(let i=0;i<p.length;i+=3){
    if(joints.getX(i/3)!==25)continue;
    const x=Math.abs(p[i]),y=p[i+1],z=p[i+2],t=(z-back)/(front-back);
    if(t<-.1||t>1.1||x>=.26||y>-.083)continue;
    const edge=(mitten?.201:.193)*Math.sqrt(Math.max(.03,1-Math.pow(clamp(t,0,1),4)));
    const fade=clamp((-y-.083)/.062,0,1)*clamp((t+.1)*10,0,1)*clamp((1.1-t)*10,0,1);
    if(male){
      const narrow=edge*(.44-.23*t);
      const r=x<edge?x*narrow/edge:narrow+(x-edge)*(.26-narrow)/(.26-edge);
      p[i]+=Math.sign(p[i])*(r-x)*fade;
      p[i+1]-=.009*clamp(1-x/edge,0,1)*fade;
    }else{
      const lift=fade*clamp((edge+.027-x)/.048,0,1)*clamp(t,0,1);
      p[i+1]-=.059*lift;
      p[i+2]-=.029*lift;
    }
  }
  geometry.setAttribute('position',new BufferAttribute(p,3));
  if(!brood)return;

  // One batch of visible granules between the free margin and the chest.
  const mat=new MeshStandardMaterial({roughness:.88});
  displayColor(mat);
  const eggs=new InstancedMesh(new IcosahedronGeometry(1,0),mat,540);
  eggs.name='腹肢の卵塊';
  eggs.matrixAutoUpdate=false;
  eggs.frustumCulled=false;
  const transform=new Matrix4(),color=new Color();
  for(let i=0;i<eggs.count;i++){
    const a=i*2.399963,r=Math.sqrt((i+.5)/eggs.count);
    const x=.177*r*Math.cos(a);
    const z=front+.017+.063*r*Math.sin(a)-.084*(x/.177)**2;
    const size=.009+.002*Math.sin(i*1.79);
    const y=(mitten?-.162:-.145)-.031*Math.sqrt(1-r*r)+.005*Math.sin(i*2.17)-.15*Math.abs(x);
    eggs.setMatrixAt(i,transform.makeScale(size,size,size).setPosition(x,y,z));
    eggs.setColorAt(i,color.setHSL(mitten?.059:.037,.37+.12*Math.sin(i),.093+.041*Math.sin(i*2.3)+(mitten?0:.034)));
  }
  m.mesh.add(eggs);
  return {
    frame(show:boolean){eggs.visible=show;eggs.matrix.copy(m.pose[25]);eggs.matrixWorldNeedsUpdate=true;},
    dispose(){eggs.dispose();eggs.geometry.dispose();mat.dispose();}
  };
}
