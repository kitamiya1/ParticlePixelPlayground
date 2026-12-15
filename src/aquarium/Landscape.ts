import { clamp, lerp } from '../core/math';
import type { FieldLayout, V3 } from './AquaField';

// 地形は共通配置の属性。0.2 格子で変えた所だけ記録する。高さは 1/100 単位。
export const BED_ID = 'terrain:substrate';
export const SOILS = ['自然', '白砂', '川砂', '黒土', '川砂利', '苔土'];
export const LITTER = ['砂利', '小石', '落ち葉', '小枝'];
export const MAX_LITTER = 1600, MAX_CUTS = 240;
export type Cut = [number,number,number,number,number,number,number];
export type Detail = [number,number,number,number,number,number]; // 種別 x y z 倍率 角度
export const round = (x:number)=>Math.round(x*100)/100;
export type Sculpt = 'raise'|'lower'|'level'|'smooth'|'slope'|'paint'|'reset';
export interface Limits {minX:number; maxX:number; minZ:number; maxZ:number; topY:number; floorY:number}

export function bedEntry(l:FieldLayout,id:string) {
  return id.includes('~') ? l.clones.find(c=>c.id===id) : l.objects[id];
}
export function storeBed(l:FieldLayout,id:string,value:string) {
  const e=bedEntry(l,id) ?? (id.includes('~') ? undefined : l.objects[id]={});
  if(!e) throw Error('水槽が見つかりません');
  (e.a??={}).landscape=value;
}

// 水槽の中心基準。槽の幅を変えても格子の行番号がずれない。
const key=(i:number,j:number)=>(j+8192)*16384+i+8192;
const unit=.2;
export class Landscape {
  readonly cells=new Map<number,number>();
  cuts:Cut[]=[];
  details:Detail[]=[];
  static read(raw:unknown) {
    const bed=new Landscape();
    if(!raw)return bed;
    const invalid=()=>{throw Error('地形データの形式・数値・上限を確認してください');};
    if(typeof raw!=='string'||raw.length>2500000)return invalid();
    const a=JSON.parse(raw);
    const row=(v:unknown,n:number):v is number[]=>Array.isArray(v)&&v.length===n&&v.every(t=>Number.isFinite(t)&&Math.abs(t)<1500);
    if(!Array.isArray(a)||a.length!==4||a[0]!==1||!a.slice(1).every(Array.isArray)
      ||a[1].length%2||a[1].length>240000||a[2].length>MAX_CUTS||a[3].length>MAX_LITTER)return invalid();
    let k=0;
    for(let i=0;i<a[1].length;i+=2){
      const delta=a[1][i],v=a[1][i+1];
      if(!Number.isInteger(delta)||delta<=0||(k+=delta)>=16384**2||!Number.isInteger(v)||v<0||v>1500000||v%10>=SOILS.length)return invalid();
      bed.cells.set(k,v);
    }
    if(!a[2].every((c:number[])=>row(c,7)&&c[6]>=.12&&c[6]<=.58&&Math.hypot(c[3]-c[0],c[4]-c[1],c[5]-c[2])<=2)
      ||!a[3].every((d:number[])=>row(d,6)&&Number.isInteger(d[0])&&!!LITTER[d[0]]&&d[4]>=.1&&d[4]<=4))return invalid();
    bed.cuts=a[2];bed.details=a[3];
    return bed;
  }
  encode(){
    const pairs:number[]=[];
    let last=0;
    for(const k of [...this.cells.keys()].sort((a,b)=>a-b)){
      pairs.push(k-last,this.cells.get(k)!);last=k;
    }
    return JSON.stringify([1,pairs,this.cuts,this.details]);
  }
  get(x:number,z:number){return this.cells.get(key(Math.round(x/unit),Math.round(z/unit)));}
  material(x:number,z:number){return (this.get(x,z)??0)%10;}
  height(x:number,z:number,base:number){
    const v=this.get(x,z);
    return v===undefined||v<10?base:Math.floor(v/10)/100;
  }
  put(x:number,z:number,h:number|undefined,m:number){
    const k=key(Math.round(x/unit),Math.round(z/unit));
    const v=h===undefined?m:Math.round(h*100)*10+m;
    if(v)this.cells.set(k,v);else this.cells.delete(k);
  }
  each(cx:number,cz:number,r:number,square:boolean,fn:(x:number,z:number,d:number)=>void){
    for(let j=Math.ceil((cz-r)/unit);j<=Math.floor((cz+r)/unit);j++)
      for(let i=Math.ceil((cx-r)/unit);i<=Math.floor((cx+r)/unit);i++){
        const x=i*unit,z=j*unit,dx=Math.abs(x-cx),dz=Math.abs(z-cz);
        const d=(square?Math.max(dx,dz):Math.hypot(dx,dz))/r;
        if(d<=1)fn(x,z,d);
      }
  }
  sculpt(tool:Sculpt,p:V3,r:number,amount:number,hard:number,mat:number,square:boolean,
    b:Limits,base:(x:number,z:number)=>number,target:(x:number,z:number)=>number){
    const h=(x:number,z:number)=>this.height(x,z,base(x,z));
    const changes:[number,number,number|undefined,number][]=[];
    this.each(p[0],p[2],r,square,(x,z,d)=>{
      if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ)return;
      const u=clamp((1-d)/Math.max(.001,1-hard),0,1),w=u*u*(3-2*u);
      if(tool==='reset')return void changes.push([x,z,undefined,0]);
      if(tool==='paint'){
        const v=this.get(x,z);
        if(w>.18)changes.push([x,z,v===undefined||v<10?undefined:h(x,z),mat]);
        return;
      }
      const y=h(x,z);
      let next=y;
      if(tool==='raise'||tool==='lower')next+=(tool==='raise'?1:-1)*amount*w;
      else if(tool==='smooth'){
        let sum=0;
        for(const f of [.2,.4])sum+=h(x-f,z)+h(x+f,z)+h(x,z-f)+h(x,z+f);
        next=lerp(y,sum/8,w*Math.min(1,amount*2));
      }else next=lerp(y,target(x,z),w*Math.min(1,amount*2));
      if(round(y)!==round(next))changes.push([x,z,clamp(next,b.floorY+.12,b.topY-.15),mat||this.material(x,z)]);
    });
    for(const c of changes)this.put(...c);
  }
}
