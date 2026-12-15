import type { FieldEditor } from './AquaFieldEditor';

type Tools = ReturnType<FieldEditor['studio']>;

// ゲームと同じ三角形を小さな深度バッファに投影。端末の WebGL コンテキストを増やさない。
function draw(canvas:HTMLCanvasElement, meshes:ReturnType<Tools['thumbnail']>) {
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d')!;
  const pixels=ctx.createImageData(w,h), depth=new Float32Array(w*h).fill(-Infinity);
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  const parts=meshes.map(mesh=>{
    const g=mesh.geometry, pos=g.getAttribute('position'), col=g.getAttribute('aColor'), idx=g.index!;
    const p=new Float32Array(idx.count*3);
    for(let i=0;i<idx.count;i++){
      const k=idx.getX(i), x=pos.getX(k), y=pos.getY(k), z=pos.getZ(k);
      const u=.8*x-.6*z, v=.3*x+.4*z-.866*y;
      p[i*3]=u; p[i*3+1]=v; p[i*3+2]=.52*x+.5*y+.693*z;
      left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,v);bottom=Math.max(bottom,v);
    }
    return {p,idx,col};
  });
  const scale=Math.min((w-8)/(right-left||1),(h-8)/(bottom-top||1));
  for(const {p,idx,col} of parts){
    for(let i=0;i<p.length;i+=3) {
      p[i]=(p[i]-(left+right)/2)*scale+w/2;
      p[i+1]=(p[i+1]-(top+bottom)/2)*scale+h/2;
      p[i+2]*=scale;
    }
    for(let i=0;i<p.length;i+=9){
      const x=p[i], y=p[i+1], z=p[i+2];
      const a=p[i+3]-x,b=p[i+4]-y,c=p[i+5]-z,d=p[i+6]-x,e=p[i+7]-y,f=p[i+8]-z;
      const det=a*e-b*d;
      if(Math.abs(det)<.00001) continue;
      const nx=b*f-c*e,ny=c*d-a*f;
      const light=.65+.62*Math.abs((-.4*nx-.72*ny+.56*det)/Math.hypot(nx,ny,det));
      const k=idx.getX(i/3),r=(col?.getX(k)??.65)*255*light,g=(col?.getY(k)??.77)*255*light,blue=(col?.getZ(k)??.8)*255*light;
      const x0=Math.floor(Math.min(x,x+a,x+d)),x1=Math.max(x,x+a,x+d),y1=Math.max(y,y+b,y+e);
      for(let v=Math.floor(Math.min(y,y+b,y+e));v<=y1;v++) for(let u=x0;u<=x1;u++){
        const s=((u-x)*e-(v-y)*d)/det,t=((v-y)*a-(u-x)*b)/det;
        if(s<0||t<0||s+t>1) continue;
        const j=v*w+u, zz=z+c*s+f*t;
        if(zz<=depth[j]) continue;
        depth[j]=zz;
        pixels.data.set([r,g,blue,255],4*j);
      }
    }
  }
  ctx.putImageData(pixels,0,0);
  for(const m of meshes) m.geometry.dispose();
}

export function thumbnails(tools:Tools) {
  const cache=new Map<string,HTMLCanvasElement>();
  const queue=new Set<HTMLCanvasElement>();
  let scheduled=false;
  function next(){
    scheduled=false;
    for (const canvas of queue) {
      queue.delete(canvas);
      const o=tools.find(canvas.dataset.thumb!);
      if(!canvas.isConnected || !o) continue;
      const key=o.id+':'+(o.variant??'');
      let src=cache.get(key);
      if(!src){
        src=document.createElement('canvas');
        src.width=144; src.height=104;
        draw(src,tools.thumbnail(o));
        if(cache.size>=96) cache.delete(cache.keys().next().value!);
        cache.set(key,src);
      }
      canvas.getContext('2d')!.drawImage(src,0,0);
      if(queue.size) schedule();
      break;
    }
  }
  function schedule(){ if(!scheduled){scheduled=true;requestAnimationFrame(next);} }
  const observer=new IntersectionObserver(entries=>{
    for(const e of entries){
      const canvas=e.target as HTMLCanvasElement;
      if(e.isIntersecting) queue.add(canvas); else queue.delete(canvas);
    }
    schedule();
  });
  return (root:HTMLElement)=>{
    observer.disconnect();queue.clear();
    root.querySelectorAll('canvas[data-thumb]').forEach(c=>observer.observe(c));
  };
}
