import * as THREE from 'three';

export function fabricLimit(id:string){
  return ['home:foldedFuton','home:futon','home:towels','home:shirt','home:sweater'].includes(id)?512:0;
}

// 同じ辺は一度だけ分割し、UV の切れ目では別頂点のまま同じ座標へ変位させる。
// 底と縫い合わせの輪郭を保ち、上面に中綿の膨らみ・端から入る斜めのしわを付ける。
export function softenFabric(g:THREE.BufferGeometry,name:string) {
  const bedding=name.startsWith('FT'), pillow=name.endsWith('Pillow');
  if(!g.index||(!bedding&&!/Layer|Towel|Folded/.test(name)))return g;
  g.computeBoundingBox();
  const {min,max}=g.boundingBox!,size=max.clone().sub(min);
  if(Math.min(size.x,size.y,size.z)<5)return g;
  const xyz=Array.from(g.attributes.position.array), uv=Array.from(g.attributes.uv.array);
  let index=Array.from(g.index.array);
  for(let pass=0;pass<(bedding?2:1);pass++){
    const mid=new Map<number,number>(), next:number[]=[],stride=xyz.length/3;
    const half=(a:number,b:number)=>{
      const key=Math.min(a,b)*stride+Math.max(a,b);
      const found=mid.get(key);
      if(found!==undefined)return found;
      const v=xyz.length/3;
      for(let i=0;i<3;i++)xyz.push((xyz[a*3+i]+xyz[b*3+i])/2);
      for(let i=0;i<2;i++)uv.push((uv[a*2+i]+uv[b*2+i])/2);
      mid.set(key,v);
      return v;
    };
    for(let i=0;i<index.length;i+=3){
      const a=index[i],b=index[i+1],c=index[i+2],d=half(a,b),e=half(b,c),f=half(c,a);
      next.push(a,d,f,d,b,e,e,c,f,d,e,f);
    }
    index=next;
  }
  for(let i=0;i<xyz.length;i+=3){
    const x=2*(xyz[i]-min.x)/size.x-1,z=2*(xyz[i+2]-min.z)/size.z-1;
    const y=(xyz[i+1]-min.y)/size.y;
    const rim=Math.max(x*x,z*z),centre=(1-x*x)*(1-z*z);
    const roll=Math.sin(11*z+3*x+Math.sin(6*x))+.63*Math.cos(16*x-4*z);
    const dent=pillow?.17*Math.exp(-6*(x*x+z*z)):0;
    const bulge=pillow?.39:name.includes('Kake')?.14:.047;
    const dip=Math.exp(-((rim-.76)**2)*88);
    const quilt=name.includes('Kake')?Math.max(0,Math.cos(10*x+.5*z))**8+Math.max(0,Math.cos(11*z+.6*x))**8:0;
    const fold=bedding?Math.sin(y*Math.PI):0;
    const seam=.16*Math.exp(-((y-.48)**2)*135);
    xyz[i+1]+=Math.min(size.y,150)*y*(bulge*centre-dent-.055*dip+.058*roll*(.21+rim)-.055*quilt);
    xyz[i+2]+=Math.min(size.y,145)*z*((.19+.041*roll)*fold-seam-.09);
    xyz[i]+=Math.min(size.y,110)*x*(.17*fold-.74*seam-.084);
    xyz[i]+=Math.min(size.y,100)*x*y*.031*Math.sin(8*z+3*y);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
