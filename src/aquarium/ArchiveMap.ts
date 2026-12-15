import type { FieldLayout, V3 } from './AquaField';

// 住戸の配置・下書きには入れない。位置はすべて本編と同じワールド座標。
export const BED = 3.25;
export const LANDING: V3 = [0, BED, 9];
export const SHELVES: [string,V3,V3][] = [
  ['風切りの棚',[6,4.55,-2],[10,5,2]],
  ['風切りの棚・上段',[10,6.4,-6],[15,6.9,-2]],
  ['月の書架',[15,8.7,-10],[21,9.3,-4]],
  ['琥珀の柱',[-17,2,-8],[-15.5,7,-6.5]],
  ['琥珀の梁',[-17,6.6,-8],[-8,7,-6.5]],
  ['琥珀の柱・東',[-9.5,2,-8],[-8,7,-6.5]],
  ['巻貝の回廊',[-6,3,-2],[-4,4.5,1]],
  ['巻貝の回廊・奥',[-5,3,-4],[-3,5.6,-2]],
  ['天球儀の台座',[-3,10.8,-12],[3,11.4,-7]],
];
export const gates:V3[] = [[0,BED,4],[-12.5,BED,-5],[18,9.3,-7],[0,11.4,-9.5]];
export const names = ['時刻魚の港','琥珀の砂庭','月の書架','天球儀'];
export const inks:V3[] = [[-1,BED,6],[1.1,BED,5.1],[-7,BED,4],[-12,BED,0],[-18,BED,-4],
  [-4,BED,-9],[4,BED,2],[8,5,0],[12,6.9,-4],[19,9.3,-9],[2,11.4,-10],[-4,5.6,-3]];
export const chimes:V3[] = [[16,9.3,-8.7],[20,9.3,-6],[16,9.3,-5.3]];
export const seal:V3 = [-12.5,BED,-3.3];
export function archiveLayout(layout:FieldLayout){
  layout.objects['tank:home']={a:{width:48,depth:28,height:20,water:2.5}};
  const kit = (id:string,x:number,z:number,h:number) => {
    layout.objects['prop:kit-'+id]={t:[x,BED+h+.01,z]};
  };
  kit('deck',4,7,.08);
  kit('cell',2.75,7,.14);
  kit('motor',2.75,6,.18);
  kit('switch',2.75,8,.09);
  kit('wire',3.25,8.65,.065);
  kit('magnet',4.35,8.65,.09);
  kit('bolt',2.75,5.3,.095);
  for(const z of [6,8]){
    for(const [part,x,y] of [['axle',6,.065],['wheel',7.4,.31],['wheel',8.4,.31]] as const){
      const src='prop:kit-'+part;
      layout.clones.push({src,id:src+'~'+(layout.clones.length+1),t:[x,BED+y+.01,z]});
    }
  }
}

export interface ArchiveState {
  ink:number; // 位置ごとに一度だけ
  awake:number;
  unearthed:boolean;
  melody:number;
}
export const freshState = ():ArchiveState=>({ink:0,awake:0,unearthed:false,melody:0});
export function validState(s:ArchiveState){
  const bits=(x:number,max:number)=>Number.isInteger(x)&&x>=0&&x<=max;
  return s && bits(s.ink,(1<<inks.length)-1) && bits(s.awake,15) && typeof s.unearthed==='boolean'
    && bits(s.melody,3) && (!(s.awake&2)||s.unearthed) && (!(s.awake&4)||s.melody===3)
    && (!(s.awake&8)||s.awake===15);
}
export const inkCount=(s:ArchiveState)=>inks.filter((_,i)=>s.ink&(1<<i)).length;
export const distance=(p:V3,q:V3)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);

// 射程と進行条件の判定を入力・描画から分離。同時に届いた採集も重複加算しない。
export function collect(s:ArchiveState,p:V3){
  const before=s.ink;
  inks.forEach((q,i)=>{if(distance(p,q)<1.12)s.ink|=1<<i});
  return before!==s.ink;
}
export function pulse(s:ArchiveState,p:V3){
  const target = (at:V3,text:string)=>({at,text});
  const j=chimes.findIndex(q=>distance(p,q)<1.25);
  if(j>=0 && s.melody<3){
    s.melody=j===s.melody ? j+1 : j===0 ? 1 : 0;
    return target(chimes[j],s.melody===3?'三つの灯が揃った。中央の輪に光を送ろう':
      s.melody?'点灯 '+s.melody+' / 3　次は結晶が '+(s.melody+1)+' 個の灯':'灯が消えた。結晶が 1 個の灯から');
  }
  const i=gates.findIndex(q=>distance(p,q)<2.45);
  if(i<0)return target(p,'光の輪か、月の書架の灯に近づこう');
  const report=(text:string)=>target(gates[i],text);
  if(s.awake&(1<<i))return report(names[i]+' は起動済み');
  if(i===0 && inkCount(s)<2)return report('近くの金色の光墨を 2 粒集めよう');
  if(i===1 && !s.unearthed)return report('輪の手前、金色の渦を掘って記憶を探そう');
  if(i===2 && s.melody<3)return report('結晶の数が少ない灯から、近づいて光を送ろう');
  if(i===3 && s.awake!==7)return report('港・砂庭・書架の三つの輪を起動しよう');
  s.awake|=1<<i;
  return report(['時刻魚が目覚めた！ ジャンプ長押しで飛行','砂が固まるようになった！ G で盛るに替え、F で橋作り','月の書架が回り始めた','空に潮が戻った。環の主が泳ぎだす'][i]);
}
