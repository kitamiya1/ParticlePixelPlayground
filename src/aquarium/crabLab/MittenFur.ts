import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 as V } from 'three';
import { pickLevel } from '../AquaScale';
import type { Flow } from '../AquariumStand';
import type { loadSpecimen } from './Specimen';
import { limbs, type model } from './Studio';

export type Coat='cards'|'shell'|'scan';
type Sample=Awaited<ReturnType<typeof loadSpecimen>>;

// Palm and proximal dactyl only. Use the same roots and shaft lengths
// to compare layered shells and tapered, double-sided tufts.
export function mittenFur(m:ReturnType<typeof model>,sample:Sample,coat:Coat,male:boolean,young:boolean){
  if(coat==='scan')return;
  const {pos,nrm,skin}=sample.tri;
  const vertices:number[]=[],strands:number[]=[],props:number[]=[];
  const bones=[60,61,64,65].map(k=>m.pose[k]);
  const anchor=[8,9].map(i=>sample.chains[i][2].clone().lerp(sample.chains[i][4],.38));
  const last=[new V(),new V()],drag=[new V(),new V()];
  const base=new V(),normal=new V(),tangent=new V(),end=new V();
  let seed=737;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const shell=coat==='shell';
  function add(p:V,n:V,h:number,u:number,bone:number,tone:number){
    vertices.push(p.x,p.y,p.z);
    strands.push(n.x,n.y,n.z,h);
    props.push(u,bone,tone);
  }
  for(let v=0;v<sample.tri.vertexCount;v+=3){
    const key=skin!.joints[v*4];
    if(key!==60&&key!==61&&key!==64&&key!==65)continue;
    const side=key>=64?1:0, bone=side*2+(key&1);
    const chain=sample.chains[8+side];
    const a=new V().fromArray(pos,3*v),b=new V().fromArray(pos,3*v+3),c=new V().fromArray(pos,3*v+6);
    base.copy(a).add(b).add(c).multiplyScalar(1/3);
    normal.fromArray(nrm,3*v).add(end.fromArray(nrm,3*v+3)).add(end.fromArray(nrm,3*v+6)).normalize();
    const outer=normal.x*(side?1:-1);
    const nearHinge=base.distanceTo(chain[5])<.062;
    const length=chain[2].distanceTo(chain[4]);
    const distal=base.distanceTo(chain[4])/length;
    if(distal<.36||distal>1.05||((key&1)&&distal<.45))continue;
    if(young?outer<.24:!male&&outer<-.12&&!nearHinge)continue;
    // Keep the cutting edges bare even where the scan joins the teeth.
    if(distal<.59&&Math.abs(outer)<.46)continue;
    const height=(young?.013:male?.041:.031)*(.65+.58*rand());
    const direction=normal.clone().multiplyScalar(height);
    direction.y-=height*.23;
    if(shell){
      const offset=rand();
      for(let layer=1;layer<=4;layer++){
        for(const p of [a,b,c]){
          end.fromArray(nrm,3*(v+(p===a?0:p===b?1:2))).multiplyScalar(height);
          add(p,end,layer/4,p===a?0:p===b?1:.5,bone,offset);
        }
      }
      continue;
    }
    const area=end.subVectors(b,a).cross(tangent.subVectors(c,a)).length()*.5;
    const count=Math.min(6,Math.floor(area*(young?5200:male?16800:12500)+rand()));
    for(let i=0;i<count;i++){
      const u=Math.sqrt(rand()),w=rand();
      base.copy(a).multiplyScalar(1-u).addScaledVector(b,u*(1-w)).addScaledVector(c,u*w);
      tangent.set(rand()-.5,rand()-.5,rand()-.5).cross(normal).normalize().multiplyScalar(.0045+.004*rand());
      end.copy(direction).addScaledVector(tangent,rand()-.5);
      const tone=rand();
      for(const j of [0,1,2,2,1,3]){
        const h=j>>1,edge=j&1;
        const p=base.clone().addScaledVector(tangent,(edge?1:-1)*(h?.49:1));
        add(p,end,h,edge,bone,tone);
      }
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3));
  geometry.setAttribute('strand',new BufferAttribute(new Float32Array(strands),4));
  geometry.setAttribute('tuft',new BufferAttribute(new Float32Array(props),3));
  const uniforms={bones:{value:bones},drag:{value:drag},clock:{value:0},show:{value:[1,1]}};
  const material=new ShaderMaterial({
    uniforms,side:DoubleSide,
    vertexShader:`
      attribute vec4 strand;
      attribute vec3 tuft;
      uniform mat4 bones[4];
      uniform vec3 drag[2];
      uniform float show[2],clock;
      varying vec3 hair;
      void main(){
        int k=int(tuft.y),s=k/2;
        float h=strand.w;
        vec3 p=(bones[k]*vec4(position+strand.xyz*h,1.)).xyz;
        float phase=clock*3.+position.x*24.+position.y*18.+tuft.z;
        p+=h*h*(drag[s]+.003*vec3(sin(phase),.3*cos(phase),sin(phase*.83)));
        gl_Position=show[s]>.5?projectionMatrix*modelViewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);
        hair=vec3(tuft.x,h,tuft.z);
      }`,
    fragmentShader:`
      varying vec3 hair;
      void main(){
        float x=hair.x,h=hair.y;
        float strand=fract(5.*x+hair.z+.16*sin(h*4.));
        if(${shell?'fract(x*8.+hair.z*23.)<h*.82':'abs(strand-.5)>.48-.29*h*h || h>.87+.13*sin(24.*x+hair.z)'})discard;
        vec3 rgb=mix(vec3(.105,.072,.052),vec3(.44,.345,.238),.49*h+.36*hair.z+.15*strand);
        gl_FragColor=vec4(rgb,1.);
      }`
  });
  const fur=new Mesh(geometry,material);
  fur.frustumCulled=false;
  m.mesh.add(fur);
  let previous=-1,lod=0;
  const velocity=new V();
  return {
    triangles:vertices.length/9,
    bytes:(vertices.length+strands.length+props.length)*4,
    frame(time:number,part:number,px:number,flow:Pick<Flow,'vx'|'vy'|'vz'>){
      lod=pickLevel(lod,[0,.027],px,1.45);
      const dt=time-previous;
      uniforms.clock.value=time;
      for(let s=0;s<2;s++){
        uniforms.show.value[s]=+(limbs.has(s?'clawL':'clawR')&&(part===-1||part===8+s));
        base.copy(anchor[s]).applyMatrix4(bones[2*s]);
        if(previous<0||dt<0)drag[s].set(0,0,0);
        else if(dt>0){
          velocity.subVectors(last[s],base).multiplyScalar(1/dt);
          velocity.x+=flow.vx;velocity.y+=flow.vy;velocity.z+=flow.vz;
          drag[s].lerp(velocity.multiplyScalar(.018).clampLength(0,young?.005:.018),1-Math.exp(-dt*9));
        }
        last[s].copy(base);
      }
      previous=time;
      fur.visible=!lod&&uniforms.show.value.some(Boolean);
      return fur.visible;
    },
    dispose(){fur.removeFromParent();geometry.dispose();material.dispose();}
  };
}
