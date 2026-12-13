import { noise2 } from '../../core/math';
import { Vector3 } from 'three';
import type { Species } from './Anatomy';
import { tint, type Surface } from './Surface';
import stream from './sawagani.bin?url';
import mud from './fiddler.bin?url';
import animation from './grip.bin?url';
import streamMap from './sawagani.webp';
import mudMap from './fiddler.webp';

type Patch={x:number,y:number,w:number,h:number,n:number,k:number,samples:Uint8Array};
const tau=2*Math.PI;
async function binary(url:string){
  const response=await fetch(url);
  if(!response.ok) throw Error('標本を読み込めません');
  return response.arrayBuffer();
}

export async function loadScan(id:Species){
  const bytes=await binary(id==='fiddler'?mud:stream);
  const patches=new Map<number,Patch>();
  for(let offset=0;offset<bytes.byteLength;){
    const [key,x,y,w,h,n,k]=new Uint16Array(bytes,offset,7);
    offset+=14;
    const samples=new Uint8Array(bytes,offset,4*n*k);
    patches.set(key,{x,y,w,h,n,k,samples});
    offset+=samples.length;
  }
  return {patches,url:id==='fiddler'?mudMap:streamMap};
}

export async function loadMotion(){
  const frames=new Uint8Array(await binary(animation));
  return (t:number)=>{
    const index=t*24%(frames.length/2), i=Math.floor(index), k=index-i;
    const open=(s:number)=>(frames[2*i+s]*(1-k)+frames[(2*i+2+s)%frames.length]*k)/255;
    return [open(0),open(1)] as const;
  };
}

export class Scan {
  // UV展開が必要なときだけ周の継ぎ目を複製する。眼や歯は元の頂点色。
  private coords:number[]=[];
  constructor(private data:Awaited<ReturnType<typeof loadScan>>,readonly photo:boolean){}

  private stream=false;
  shell(m:Surface,f:boolean){
    this.stream=!f;
    const {n,k}=this.data.patches.get(0)!;
    const depth=f?.184:.23, height=f?.119:.119;
    const rings=Array.from({length:k},(_,i)=>{
      const lat=Math.PI*((i+1)/(k+1)-.5);
      return Array.from({length:n},(_,j)=>new Vector3(.29*Math.cos(lat)*Math.sin(tau*j/n),
        height*Math.sin(lat),depth*Math.cos(lat)*Math.cos(tau*j/n)));
    });
    m.skin(rings,rings.map(()=>Array(n).fill(0)),new Vector3(0,-height,0),new Vector3(0,height,0),0);
  }

  transfer(key:number,rings:Vector3[][],colors:number[][],first:number){
    const {x,y,w,h,n,k,samples}=this.data.patches.get(key)!;
    if(rings.length!==k||rings[0].length!==n) throw Error('標本の断面数が一致しません '+key);
    if(this.photo){
      while(this.coords.length<2*first) this.coords.push(-1,-1);
      for(const i of [0,1]) this.coords.push((x+w/2)/512,1-(y+.5+i*(h-1))/512);
    }
    rings.forEach((ring,i)=>{
      const center=new Vector3();
      if(key) for(const p of ring) center.addScaledVector(p,1/n);
      for(let j=0;j<n;j++){
        const offset=4*(i*n+j),p=ring[j];
        // 甲は実測半径、関節は支点と接触端を固定し断面変位を抑える。
        const gain=!key?1:i===0||i===k-1?0:.72;
        p.lerp(center,gain*(1-samples[offset+3]/128));
        const sampled=samples[offset]<<16|samples[offset+1]<<8|samples[offset+2];
        if(!this.stream) colors[i][j]=sampled;
        else if(key) {
          // 標本の影を弱め、節境界と先端の色を復元。
          colors[i][j]=tint(sampled,colors[i][j],key>=25?.76:.55);
        } else {
          const a=Math.abs(p.x),z=p.z;
          const dorsal=Math.max(0,Math.min(1,p.y/.055));
          const groove=Math.exp(-(((a-.071-.25*z)/.015)**2+((z+.035)/.09)**2))
            +Math.exp(-(((z+.052)/.014)**2+(a/.077)**4));
          // 甲の前縁を起こし、左右の眼窩に浅い切れ込みを設ける。
          p.z-=.025*Math.exp(-(((a-.125)/.036)**2+((z-.216)/.046)**2));
          p.y+=.065*z-dorsal*.011*groove;
          const ventral=Math.max(0,Math.min(1,-p.y/.094));
          const red=tint(0xb94e23,0x45201a,dorsal*(.65+.28*noise2(a*46,z*46,27)));
          colors[i][j]=tint(tint(sampled,red,.62),0xe3ac76,ventral*.83);
          if(dorsal>0)colors[i][j]=tint(colors[i][j],0x2c1518,dorsal*groove*.74);
        }
      }
      if(this.photo) for(let j=0;j<=n;j++) this.coords.push((x+.5+w*j/n)/512,1-(y+.5+(h-1)*i/(k-1))/512);
    });
    if(!key){
      if(this.stream) {
        // 原標本で歩脚と重なる後側縁だけを周囲の断面でならす。
        for(let pass=0;pass<4;pass++) for(const row of rings) {
          const src=row.map(p=>p.clone());
          row.forEach((p,j)=>{
            if(p.z<-.035 || p.y<-.035)
              p.lerp(src[(j+n-1)%n].add(src[(j+1)%n]).multiplyScalar(.5),.61);
          });
        }
      }
      const xs=rings.flat().map(p=>p.x);
      const min=Math.min(...xs), max=Math.max(...xs);
      for(const row of rings) for(const p of row) p.x=(p.x-min)*.58/(max-min)-.29;
    }
  }
  uv(count:number){
    if(!this.photo)return;
    while(this.coords.length<2*count)this.coords.push(-1,-1);
    return new Float32Array(this.coords);
  }
}
