import { PAINT } from './ApartmentPlan';
import type { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { bytes, type Point } from './StudyParts';
import { blend } from './StudySurface';
import { trimmedPanel } from './StudyPanel';

// 標本室は m、住戸はワールド座標。接触箱の中で表面を分割し、引き手や目地を納める。
export function detailPiece(m:MeshBuilder,id:string,lo:Point,hi:Point,paint:string,metre:number){
  const mm=metre/1000, tint=parseInt(paint.slice(1),16);
  const [w,h,d]=hi.map((x,i)=>(x-lo[i])/mm);
  const panel=(x:number,y:number,z:number,a:number,b:number,c:number,col:number,wood=false,soft=false)=>{
    const p:Point=[lo[0]+x*mm,lo[1]+y*mm,lo[2]+z*mm];
    trimmedPanel(m,p,[p[0]+a*mm,p[1]+b*mm,p[2]+c*mm],col,wood,mm,soft);
  };
  if(id.endsWith('Floor')&&paint!==PAINT.concrete){
    // 元の床を目地の底に使う。上面の四隅は基準高のまま。木の継ぎ目は列ごとにずらす。
    const wood=paint===PAINT.oak,pitch=wood?145:300;
    for(let j=0;j<Math.ceil(d/pitch);j++){
      const a=j*pitch+1,b=Math.min(d,(j+1)*pitch)-1;
      for(let x=wood?-(j%3)*460:0;x<w;x+=wood?1510:300){
        const left=Math.max(0,x)+1,right=Math.min(w,x+(wood?1510:300))-1;
        if(right<=left||b<=a)continue;
        const steps=wood?5:1;
        for(let k=0;k<=steps;k++)for(const u of [left,right]){
          const z=a+(b-a)*k/steps;
          const grain=.085*Math.sin(x+j*7.73)+.036*Math.sin(1.68*k+.004*u);
          const c=blend(tint,grain>0?0xffe0b3:0x332118,Math.abs(grain));
          const v=m.vertex(lo[0]+u*mm,hi[1],lo[2]+z*mm,0,1,0,...bytes(c),.75,.15);
          if(k&&u===right){m.triByNormals(v-3,v-2,v);m.triByNormals(v-3,v,v-1);}
        }
      }
    }
    trimmedPanel(m,lo,[hi[0],hi[1]-.45*mm,hi[2]],wood?0x664b33:0x8c8f87,false,mm);
    return true;
  }
  if(paint===PAINT.plaster||paint===PAINT.concrete||paint===PAINT.tile||Math.max(w,h,d)>2600)return false;
  if(paint===PAINT.linen||paint===PAINT.pillow){
    const n=id==='home:sofa'&&d>1000?2:1;
    for(let i=0;i<n;i++)panel(0,0,d*i/n,w,h,d/n,tint,false,true);
    return true;
  }
  const cabinet=paint===PAINT.case,fridge=id==='home:fridge';
  if(id.startsWith('home:lamp-')){
    panel(0,0,0,w,h,d,0x9b9e95);
    panel(12,-.4,12,w-24,9,d-24,0xf6f1d9);
    for(const z of [5,d-9])panel(18,-.6,z,w-36,2,4,0x687271);
  }else if(id.startsWith('home:switch-')||id==='home:remote-bed'&&h>80){
    panel(0,0,0,w,h,d,tint);
    for(const z of [-.6,d-.4]){
      panel(6,h*.34,z,w-12,h*.32,1,0x625d52);
      panel(7,h*.34+1,z-.17,w-14,h*.32-2,1.34,0xe1dfcf);
      panel(w-18,h*.49,z-.29,6,2,1.58,0x66b6a4);
    }
  }else if((cabinet||fridge)&&h>500){
    // 柱と扉の間に暗い目地。玄関の戸棚は廊下側、台所とリネン収納は左側に開く。
    const side=['home:serviceCabinet','home:linenCabinet','home:kitchen','home:fridge'].includes(id);
    const back=id==='home:wardrobe'||id==='home:store';
    const width=side?d:w,depth=side?w:d;
    const front=(x:number,y:number,z:number,a:number,b:number,c:number,col:number,grain=false)=>{
      if(side)panel(depth-z-c,y,x,c,b,a,col,grain);
      else panel(x,y,back?depth-z-c:z,a,b,c,col,grain);
    };
    front(0,0,0,width,h,depth-33,cabinet?0x78614b:0x9caaa8);
    const count=fridge?1:Math.max(2,Math.round(width/480));
    const span=width/count;
    for(let j=0;j<count;j++){
      for(const [low,high] of fridge?[[52,h*.32],[h*.32+4,h-3]]:[[48,h-3]]){
        front(span*j+2,low,depth-33,span-4,high-low,17,tint,cabinet);
        const grip=span*j+(j%2?26:span-36),y=low+Math.min(795,(high-low)*.69);
        for(const dy of [0,93])front(grip,y+dy,depth-16,10,9,12,0x665b50);
        front(grip,y,depth-6,10,102,6,0xc1baaa);
      }
    }
  }else if(id==='home:computer'&&paint===PAINT.screen){
    panel(0,0,0,w,h,d-2,0x2a3135);
    panel(9,21,d-2,w-18,h-30,2,tint);
    panel(w-37,8,d-2,5,2,2,0x8ac5ac);
  }else if(id==='home:computer'&&h<25&&w>420){
    panel(0,0,0,w,h-5,d,0x383f42);
    for(let j=0;j<6;j++)for(let i=0;i<22;i++){
      if((i===15||i===16)&&j<3||j===5&&i>3&&i<9)continue;
      panel(9+20*i,h-5,9+22*j,j===5&&i===3?118:18,5,19,j===0&&i===0?0xa56d50:0x868889);
    }
  }else if(/Door$/.test(id)&&h>1700){
    const horizontal=w>d;
    const face=(x:number,y:number,z:number,a:number,b:number,c:number,col:number,grain=false)=>{
      if(horizontal)panel(x,y,z,a,b,c,col,grain);else panel(z,y,x,c,b,a,col,grain);
    };
    const length=Math.max(w,d),width=Math.min(w,d);
    face(0,0,0,length,h,width-2,tint,true);
    face(length-93,850,width-2,44,165,2,0xb4a78d);
    face(length-87,856,width-2,32,153,2.2,0x413a33);
  }else if([PAINT.leaf,PAINT.water,PAINT.soil,PAINT.glass].includes(paint)&&h>200){
    panel(0,0,0,w,h,d,tint);
    // 水槽の四隅のシールと床材の境界。
    for(const x of [0,w-9])for(const z of [-.3,d-8.7])panel(x,0,z,9,h,9,0x435153);
    if(paint!==PAINT.glass)for(const z of [-.35,d-1.65])panel(0,0,z,w,22,2,0x67584b);
  }else{
    panel(0,0,0,w,h,d,tint,paint===PAINT.oak||paint===PAINT.trim);
  }
  return true;
}
