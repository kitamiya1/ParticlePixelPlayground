// ゲームと公開前検査で同じ読み込み条件を使う。描画・ブラウザへの依存は持たない。
export const SOILS = ['自然', '白砂', '川砂', '黒土', '川砂利', '苔土'];
export const LITTER = ['砂利', '小石', '落ち葉', '小枝'];
export const MAX_LITTER = 1600, MAX_CUTS = 240;
export type Cut = [number,number,number,number,number,number,number];
export type Detail = [number,number,number,number,number,number]; // 種別 x y z 倍率 角度

export function readLandscape(raw:unknown) {
  const bed={cells:new Map<number,number>(),cuts:[] as Cut[],details:[] as Detail[]};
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
