import { ENCOUNTERS } from './AquaHeritage';
import type { FieldAttr, FieldLayout, V3 } from './AquaField';
import type { Habitat } from './AquaPopulation';
import type { PlayId } from './crabLab/Playable';

// 版をまたいで順序を変えない。数値は飼育指南ではなく、出会いを分けるゲーム内の目安。
export const residents: readonly [PlayId, string, Habitat[], number, number, string][] = [
  ['fiddler','シオマネキ',['brackish'],16,30,'河口の泥に巣穴を掘り、大鋏で招く'],
  ['soldier','ミナミコメツキガニ',['brackish','marine'],20,31,'干潟を前歩きし、砂から餌をこし取る'],
  ['shore','イソガニ',['brackish','marine'],12,28,'波の当たる磯で脚を張る'],
  ['swimmer','ガザミ',['marine','brackish'],15,29,'遊泳脚で泳ぎ、砂に潜る'],
  ['box','トラフカラッパ',['marine'],20,30,'砂に身を隠し、両鋏で顔を守る'],
  ['sponge','カイカムリ',['marine'],17,28,'後ろの脚で軽い物を背負う'],
  ['mosaic','スベスベマンジュウガニ',['marine'],20,30,'岩礁で太い鋏を甲に収める'],
  ['giant','タスマニアキングクラブ',['marine'],8,16,'冷たい深場で右大鋏を使う'],
];
export const speciesOf = (id: unknown) => residents.find(row => row[0] === id)?.[0];
export const beds = ['砂','泥砂','砂礫','湿った土'];
export const plants = ['植えない','水草','苔','海藻','シダ'];
export const visitWorld = (() => {
  const q = new URLSearchParams(globalThis.location?.search);
  return q.has('habitats') && !['archive','trial','coop','friends','crabtrial','meshui','encounter','lineagetrial','soundtrial'].some(k => q.has(k));
})();
const options = (a:string[]) => a.map((label,i):[number,string]=>[i,label]);
export const habitatAttrs: FieldAttr[] = [
  {key:'name',label:'飼育場所の名前',kind:'text',def:''},
  {key:'land',label:'陸上ケース（水なし）',kind:'bool',def:false},
  {key:'temperature',label:'温度',kind:'num',min:6,max:32,step:1,def:23,unit:'℃'},
  {key:'bed',label:'底質',kind:'enum',options:options(beds),def:0},
  {key:'crop',label:'植生',kind:'enum',options:options(plants),def:0},
  {key:'snail',label:'陸上のミスジマイマイ',kind:'bool',def:false},
  {key:'souvenir',label:'底に貝殻を置く',kind:'bool',def:false},
  {key:'adults',label:'淡水の親エビ（初期）',kind:'enum',options:options(['なし','1匹','2匹','3匹']),def:3},
  {key:'visitor',label:'一族の出会い',kind:'enum',options:options(['なし',...ENCOUNTERS.map(v=>v.name+'・'+v.hint)]),def:0},
  {key:'visitorAt',label:'出会いの場所（幅・奥行の比率）',kind:'vec3',def:[0,0,0],min:-1,max:1,step:.05},
  ...[1,2,3].flatMap((i):FieldAttr[]=>[
    {key:'crab'+i,label:'カニ '+i,kind:'enum',options:options(['なし',...residents.map(r=>r[1])]),def:0},
    {key:'nest'+i,label:'住みか '+i+'（幅・奥行の比率）',kind:'vec3',def:[(i-2)*.55,0,0],
      min:-1,max:1,step:.05,desc:'X・Z は中央が 0、壁が ±1。Y は底床からの高さ。収まらない場合は近くの空間を探します。'},
  ]),
];

// 標準フィールドと独立した、通常の保存ができる見本。座標は比較槽からの差分。
export function habitatLayout(layout:FieldLayout) {
  const put = (i:number,t:V3,name:string,habitat:number,temperature:number,bed:number,crop:number,
    water:number,width:number,depth:number,crabs:number[],fish=0,circulation=.35) => {
    const a = {name,habitat,temperature,bed,crop,water,width,depth,fish,circulation,land:water===0,snail:water===0,
      height:Math.max(6,water+1.8),substrate:1.2,souvenir:!!water,
      crab1:crabs[0]??0,crab2:crabs[1]??0,crab3:crabs[2]??0,
      nest1:[-.48,0,.12] as V3,nest2:[.48,0,-.16] as V3,nest3:[0,0,.56] as V3};
    const src='tank:comparison';
    if (!i) layout.objects[src]={t,a};
    else layout.clones.push({src,id:src+'~'+i,t,a});
  };
  put(0,[0,0,0],'河口の干潟',1,24,1,2,1.28,16,10,[1,2],0,.08);
  put(1,[65,0,5],'内湾の砂地',2,24,0,3,9,30,16,[4,5],0,.6);
  put(2,[-46,0,6],'潮だまり',2,25,2,3,8,24,14,[6,7,3],3,1.2);
  put(3,[-55,0,123],'冷水の海',2,12,2,0,11,26,16,[8],0,.4);
  put(4,[18,0,56],'木陰の陸地',0,21,3,4,0,15,11,[],0,0);
  put(5,[39,0,56],'水草の浅瀬',0,22,0,1,6,18,12,[],0,.22);
  return layout;
}
