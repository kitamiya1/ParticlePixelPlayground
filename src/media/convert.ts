import {check,MAX_ITEM,types} from './format';
import type {Product} from './library';

const canvas=(w:number,h:number,max:number)=>{
  const c=document.createElement('canvas'),ratio=Math.min(1,max/Math.max(w,h));
  c.width=Math.max(2,Math.round(w*ratio/2)*2);c.height=Math.max(2,Math.round(h*ratio/2)*2);
  return c;
};
const encode=(c:HTMLCanvasElement,type='image/png')=>new Promise<Blob>((resolve,reject)=>
  c.toBlob(b=>b?resolve(b):reject(Error('画像の変換に失敗しました')),type,.89));
export function video(url:string){
  const v=document.createElement('video');
  v.playsInline=true;v.muted=true;v.preload='auto';v.src=url;
  return v;
}
export function release(v:HTMLVideoElement){v.pause();v.removeAttribute('src');v.load();}
export async function ready(v:HTMLVideoElement){
  if(v.readyState>=2)return;
  await new Promise<void>((resolve,reject)=>{
    const fail=()=>{clearTimeout(t);reject(Error('この端末で再生できません。H.264 の MP4 をお試しください'));};
    const t=setTimeout(fail,18000);
    v.onloadeddata=()=>{clearTimeout(t);resolve();};v.onerror=fail;
    v.load();
  });
}
export async function preview(blob:Blob,max=224,yaw=.48){
  const url=URL.createObjectURL(blob);
  let v:HTMLVideoElement|undefined;
  try{
    if(blob.type===types[4]){
      const {meshData,thumbnail}=await import('./mesh');
      const c=canvas(max,max,max);
      thumbnail(meshData(await blob.arrayBuffer()),c,yaw);
      return c;
    }
    let source:HTMLImageElement|HTMLVideoElement,w:number,h:number;
    if(blob.type.startsWith('video/')){
      v=video(url);await ready(v);source=v;w=v.videoWidth;h=v.videoHeight;
    }else{
      const img=new Image();img.src=url;await img.decode();
      source=img;w=img.naturalWidth;h=img.naturalHeight;
    }
    check(w*h>0&&w*h<=52_000_000,'画像の解像度が上限を超えています');
    const c=canvas(w,h,max);
    c.getContext('2d')!.drawImage(source,0,0,c.width,c.height);
    return c;
  }finally{if(v)release(v);URL.revokeObjectURL(url);}
}

// Record decoded pixels and sound only. The original container is never a fallback.
async function transcode(file:File,progress:(s:string)=>void,signal:AbortSignal){
  const mime=typeof MediaRecorder!=='undefined'&&['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
  check(mime,'動画変換に対応した Safari または PC ブラウザを使用してください');
  const url=URL.createObjectURL(file),v=video(url),ctx=new AudioContext();
  let frame=0,stream:MediaStream|undefined,rec:MediaRecorder|undefined;
  try{
    await Promise.race([ctx.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('音声を開始できません。画面をタップして再度お試しください')),4000))]);
    await ready(v);
    check(v.duration>0&&v.duration<=60,'動画は60秒までです');
    const c=canvas(v.videoWidth,v.videoHeight,640),draw=c.getContext('2d')!;
    stream=c.captureStream(20);
    const dest=ctx.createMediaStreamDestination();
    ctx.createMediaElementSource(v).connect(dest);
    stream.addTrack(dest.stream.getAudioTracks()[0]);
    v.muted=false;
    const chunks:Blob[]=[];
    rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:800000,audioBitsPerSecond:96000});
    const recorder=rec;
    const step=()=>{
      draw.drawImage(v,0,0,c.width,c.height);
      progress('動画を変換中 '+Math.floor(100*v.currentTime/v.duration)+'% ・ 画面を開いたままお待ちください');
      frame=requestAnimationFrame(step);
    };
    signal.throwIfAborted();
    await v.play();
    await new Promise<void>((resolve,reject)=>{
      const cancel=()=>reject(Error('動画変換を中断しました。画面を開いたまま再度お試しください'));
      const timer=setTimeout(cancel,75000);
      signal.addEventListener('abort',cancel,{once:true});
      document.addEventListener('visibilitychange',cancel,{once:true});
      recorder.onstop=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',cancel);resolve();};
      recorder.onerror=cancel;
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      v.onended=()=>recorder.stop();
      v.onerror=cancel;
      recorder.start(1000);step();
    });
    const game=new Blob(chunks,{type:mime.split(';')[0]});
    check(game.size>0&&game.size<=MAX_ITEM,'変換後8.5 MBを超えました。短くして再度お試しください');
    return {file:game,size:[c.width,c.height]};
  }finally{
    cancelAnimationFrame(frame);
    if(rec?.state==='recording')rec.stop();
    stream?.getTracks().forEach(t=>t.stop());release(v);URL.revokeObjectURL(url);void ctx.close();
  }
}
export async function convert(file:File,progress:(s:string)=>void,signal:AbortSignal):Promise<Product>{
  const name=file.name.toLowerCase();
  let game:Omit<Product,'thumb'>;
  if(name.endsWith('.glb'))game=await (await import('./mesh')).bake(file);
  else if(/\.(mp4|mov|webm|m4v)$/.test(name))game=await transcode(file,progress,signal);
  else{
    check(/\.(png|jpe?g|webp|avif|heic|heif)$/.test(name)&&!/svg/.test(file.type),'JPEG・PNG・WebP・HEIC・AVIF・MP4・MOV・WebM・GLB に対応しています');
    const c=await preview(file,1536),transparent=/\.(png|webp|avif)$/.test(name);
    game={file:await encode(c,transparent?'image/png':'image/jpeg'),size:[c.width,c.height]};
  }
  signal.throwIfAborted();
  return {...game,thumb:await encode(await preview(game.file,160))};
}
