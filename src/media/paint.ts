import type {Layer} from './format';

// Use the same crop, rotation and quantisation in the inspector and in the world.
export function paint(c:HTMLCanvasElement,source:HTMLImageElement|HTMLVideoElement|HTMLCanvasElement,l:Layer){
  const ctx=c.getContext('2d')!,w=c.width,h=c.height;
  const sw=source instanceof HTMLVideoElement?source.videoWidth:source.width;
  const sh=source instanceof HTMLVideoElement?source.videoHeight:source.height;
  if(!sw||!sh)return;
  const k=l.fit===1?Math.max(w/sw,h/sh):Math.min(w/sw,h/sh);
  const dx=(l.fit===2?w:k*sw)*l.zoom,dy=(l.fit===2?h:k*sh)*l.zoom;
  ctx.clearRect(0,0,w,h);ctx.save();
  ctx.translate(w*(.5+l.x),h*(.5+l.y));ctx.rotate(l.angle*Math.PI/180);
  ctx.drawImage(source,-dx/2,-dy/2,dx,dy);
  ctx.restore();
  if(l.dots){
    const pixels=ctx.getImageData(0,0,w,h);
    for(let i=0;i<pixels.data.length;i+=4)for(let j=0;j<3;j++)pixels.data[i+j]=Math.round(pixels.data[i+j]/32)*32;
    ctx.putImageData(pixels,0,0);
  }
}
export function surfaceCanvas(aspect:number,dots:boolean,max=1024){
  const c=document.createElement('canvas'),n=dots?128:max;
  c.width=Math.max(1,Math.round(n*Math.min(1,aspect)));
  c.height=Math.max(1,Math.round(n*Math.min(1,1/aspect)));
  return c;
}
