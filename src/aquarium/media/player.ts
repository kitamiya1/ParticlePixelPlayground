import * as T from 'three';
import {type Layer,types} from '../../media/format';
import {ready,release,video} from '../../media/convert';
import {paint,surfaceCanvas} from '../../media/paint';
import {library} from './catalog';
import type {AquaAudio} from '../AquaAudio';

export type Player={
  video?:boolean;
  object:T.Mesh;
  frame:(seconds:number,play:boolean,volume:number,pan:number)=>void;
  seek:(seconds:number)=>void;
  time:()=>number;
  dispose:()=>void;
};
const cache=new Map<string,{data:Promise<Blob>;users:number}>();
const images=new Map<string,{texture:T.CanvasTexture;users:number}>();
function acquire(id:string,privateOK:boolean){
  const k=(privateOK?'private':'public')+id;
  let entry=cache.get(k);
  if(!entry)cache.set(k,entry={data:library.game(id,privateOK),users:0});
  entry.users++;
  return {data:entry.data,drop(){if(!--entry.users)cache.delete(k);}};
}
export async function player(id:string,s:Layer,aspect:number,audio:AquaAudio,privateOK:boolean):Promise<Player>{
  const ref=acquire(id,privateOK);
  const clean=[ref.drop];
  const dispose=()=>{for(const fn of clean.splice(0))fn();};
  try{
    const blob=await ref.data;
    const material=new T.MeshBasicMaterial({side:T.DoubleSide,transparent:s.opacity<1,opacity:s.opacity,alphaTest:.08});
    material.color.setScalar(s.light);
    clean.push(()=>material.dispose());
    if(blob.type===types[4]){
      const {meshData}=await import('../../media/mesh');
      const shape=meshData(await blob.arrayBuffer()),g=new T.BufferGeometry();
      clean.push(()=>g.dispose());
      const positions=new T.BufferAttribute(new Float32Array(shape.count*3),3);
      const colors=shape.rgb;
      if(s.dots)for(let i=0;i<colors.length;i++)colors[i]=Math.min(255,Math.round(colors[i]/32)*32);
      g.setAttribute('color',new T.BufferAttribute(colors,3,true));material.vertexColors=true;
      g.setAttribute('position',positions);
      g.boundingSphere=new T.Sphere(new T.Vector3(),.9);
      let last=-1,clock=0,prev=0;
      const seek=(v:number)=>{
        clock=v;
        const f=shape.duration?Math.floor(clock/shape.duration*shape.frames):0;
        const k=s.loop?f%shape.frames:Math.min(shape.frames-1,f);
        if(k===last)return;
        last=k;
        const p=shape.frame(k);
        for(let i=0;i<p.length;i++){
          const n=p[i]/32767-.5;
          positions.array[i]=s.dots?Math.round(64*n)/64:n;
        }
        positions.needsUpdate=true;
      };
      seek(0);
      return {object:new T.Mesh(g,material),seek,time:()=>clock,dispose,frame(t,play){
        if(play&&prev)seek(clock+Math.min(.25,t-prev));
        prev=t;
      }};
    }
    const url=URL.createObjectURL(blob);
    clean.push(()=>URL.revokeObjectURL(url));
    const isVideo=blob.type.startsWith('video/');
    const c=surfaceCanvas(aspect,s.dots,isVideo?640:1024);
    const geo=new T.PlaneGeometry(1,1);
    const object=new T.Mesh(geo,material);
    clean.push(()=>geo.dispose());
    if(!isVideo){
      const key=JSON.stringify([id,c.width,c.height,s.fit,s.zoom,s.x,s.y,s.angle,s.dots]);
      if(!images.has(key)){
        const img=new Image();img.src=url;await img.decode();paint(c,img,s);img.src='';
        if(!images.has(key))images.set(key,{texture:new T.CanvasTexture(c),users:0});
      }
      const entry=images.get(key)!;
      entry.users++;
      if(s.dots){
        entry.texture.magFilter=entry.texture.minFilter=T.NearestFilter;
        entry.texture.generateMipmaps=false;
      }
      material.map=entry.texture;
      clean.push(()=>{if(!--entry.users){
        images.delete(key);entry.texture.dispose();
        const canvas=entry.texture.image as HTMLCanvasElement;
        canvas.width=canvas.height=1;
      }});
      return {object,frame(){},time:()=>0,seek(){},dispose};
    }
    const texture=new T.CanvasTexture(c);
    texture.generateMipmaps=false;
    if(s.dots)texture.magFilter=texture.minFilter=T.NearestFilter;
    else texture.minFilter=T.LinearFilter;
    material.map=texture;
    clean.push(()=>{texture.dispose();c.width=c.height=1;});
    const v=video(url);v.loop=s.loop;
    clean.push(()=>release(v));
    await ready(v);
    let last=-1,attempt=false,blocked=false,desired=false,ended=false;
    let gain:GainNode|undefined,stereo:StereoPannerNode|undefined;
    v.onended=()=>ended=true;
    const start=()=>{
      if(attempt||ended||!desired||document.hidden)return;
      attempt=true;
      void v.play().then(()=>blocked=false,()=>blocked=true).finally(()=>attempt=false);
    };
    const unlock=()=>{
      if(!s.mute&&!gain&&audio.ctx&&audio.mediaOutput){
        const src=audio.ctx.createMediaElementSource(v);
        gain=audio.ctx.createGain();gain.gain.value=0;
        stereo=audio.ctx.createStereoPanner();
        src.connect(gain).connect(stereo).connect(audio.mediaOutput);
        clean.push(()=>{src.disconnect();gain?.disconnect();stereo?.disconnect();});
        v.muted=false;
      }
      if(v.paused||blocked)start();
    };
    document.addEventListener('pointerup',unlock);
    clean.push(()=>document.removeEventListener('pointerup',unlock));
    const seek=(seconds:number)=>{ended=false;v.currentTime=seconds;last=-1;};
    return {object,video:true,dispose,seek,time:()=>v.currentTime,frame(t,play,volume,pan){
      desired=play;
      if(play&&v.paused&&!blocked)start();
      if(!play&&!v.paused)v.pause();
      if(gain&&stereo){
        gain.gain.setTargetAtTime(volume,gain.context.currentTime,.06);
        stereo.pan.value=pan;
      }
      if(v.readyState>=2&&(last<0||Math.abs(v.currentTime-last)>=.045)){
        paint(c,v,s);texture.needsUpdate=true;last=v.currentTime;
      }
    }};
  }catch(e){dispose();throw e;}
}
