// 家電・机上の小物。mm、前は +Z。実機の機能は持たない。
import { cord, type Assembly, type HouseholdRow } from './StudyHousehold';
import type { Point } from './StudyParts';
import { interiorStudies } from './StudyInterior';
import { careStudies } from './StudyCare';
import { natureStudies } from './StudyNature';
import { scanPropStudies } from './StudyScanProps';

const ink=0x1e2731, rubber=0x394655, steel=0x95a5b4, ivory=0xe9e7df, ice=0xc8d8d9,
  sea=0x378a91, led=0x7af2cc, brass=0xdcad59, orange=0xe17640;
const sides=[-1,1];

function chargingBase(b:Assembly) {
  // 接点の高さと左右の間隔は本体底面に合わせたもの。前方は車輪を避けて薄い。
  b.plate(0,0,14,158,5,166,rubber);
  b.block([0,49,-48],[77,49,24],9,ivory);
  b.block([0,63,-24],[68,28,5],5,ink);
  b.oval([0,66,-19],[13,13,3],0x425973);
  b.plate(0,84,-18,14,2,2,led);
  for(const s of sides) {
    b.plate(68*s,5,25,6,4,115,steel);
    b.plate(42*s,5,65,27,2,33,ink);
    b.block([42*s,8,65],[8,2,12],1.6,brass);
    for(let j=0;j<6;j++)b.plate(s*77,18+j*5,-48,1,2,21,rubber);
  }
  b.plate(-43,8,-74,18,12,11,ink);
  cord(b,2.4,ink,[[-43,13,-76],[-45,9,-90],[-61,3,-105],[-99,3,-108],[-160,3,-90],[-218,3,-87]]);
  plug(b,-232,-87);
}

function plug(b:Assembly,x:number,z:number) {
  b.block([x,9,z],[15,9,12],4,ink);
  for(const s of sides)b.plate(x-22,6,z+6.35*s,15,6.3,1.5,steel);
  for(let i=0;i<4;i++)b.plate(x+14+i*2,3,z,1,7,9,rubber);
}

function smartphone(b:Assembly) {
  b.block([0,6,0],[36,4,74],3.8,steel);
  b.plate(0,9,0,68,1.5,143,ink);
  b.plate(0,10.5,0,65,.4,139,0x213856);
  b.plate(0,10.9,-66,14,.3,4,ink);
  b.tube([4,11.2,-66],1.5,.34,1.5,0x465264);
  b.plate(-2,11.2,-66,6,.33,.8,steel);
  b.plate(0,10.9,66,21,.3,1,ice);
  b.plate(0,3.8,74,9,3,1,ink);
  for(const s of sides)for(let i=0;i<5;i++)b.plate((10+2.6*i)*s,4.6,74,1.4,1.4,.8,rubber);
  for(const z of [-39,-25])b.plate(-36,5,z,1,2,11,ice);
  b.plate(36,5,-22,1,2,16,ice);
  b.plate(-17,1,-53,29,2,36,rubber);
  for(const z of [-61,-45]) {
    b.tube([-21,1,z],7,2,7,steel);
    b.tube([-21,.4,z],6,.8,6,ink);
    b.oval([-21,.3,z],[3,.3,3],0x40567d);
  }
  b.tube([-8,1,-53],3,1,3,ivory);
}

function power(b:Assembly,strip:boolean) {
  if(strip) {
    b.block([0,13,0],[118,13,24],7,ivory);
    b.plate(-95,26,0,24,1,27,ink);
    b.block([-95,28,0],[9,3,11],2,orange);
    for(let j=0;j<5;j++){
      const x=-60+j*38;
      b.plate(x,26,0,32,1,36,ice);
      for(const s of sides)b.plate(x,27,6.35*s,7,.6,1.8,ink);
    }
    for(const x of [-114,111])b.tube([x,25,0],2.5,2,2.5,steel);
    for(let i=0;i<5;i++)b.rod([-120-i*3,12,0],[-121-i*3,12,0],6.2-i*.35,6-i*.35,ice);
    cord(b,3.6,ivory,[[-115,12,0],[-148,8,0],[-184,4,15],[-209,4,58],[-239,4,85],[-298,4,89]]);
    plug(b,-312,89);
  } else {
    b.block([0,15,0],[21,15,20],5,ivory);
    for(const s of sides) {
      b.plate(-28,12,6.35*s,16,6,1.5,steel);
      b.oval([-32,15,7*s],[1.2,1.2,.24],rubber);
      b.plate(21,13+5*s,0,1,4,11,rubber);
      b.plate(22,14.4+5*s,0,1,1,8,sea);
    }
    b.plate(13,30,0,3,1,3,led);
  }
}
function usb(b:Assembly) {
  const path:Point[]=[];
  for(let i=0;i<=42;i++){
    const a=i*.24;
    path.push([54*Math.cos(a),2+.19*i,54*Math.sin(a)]);
  }
  const [x,y,z]=path[path.length-1];
  cord(b,1.7,ice,[[54,2,-89],...path,[x+13,y,z-23],[x+13,4,-90]]);
  for(const [u,v] of [[54,2],[x+13,4]]) {
    b.plate(u,v-2,-98,11,5,18,ivory);
    b.plate(u,v-1,-110,8.4,2.4,7,steel);
    b.plate(u,v-.4,-113.5,6,1,.4,ink);
    for(let i=-3;i<=3;i++)b.plate(u+i*.7,v-.3,-113.75,.29,.42,.22,0xe4ba77);
    for(let j=0;j<3;j++)b.plate(u,v-1.6,-88+j*2,5,4,1,rubber);
  }
}

function puck(b:Assembly,smart:boolean) {
  b.tube([0,3,0],44,6,44,rubber);
  if(smart) {
    b.oval([0,21,0],[50,21,50],(x,y,z)=>Math.sin(x*3+z*2)*Math.sin(y*4)>.3?0x697685:0x49586a);
    for(let j=0;j<4;j++)b.oval([j*7-10.5,42,0],[1.8,1,1.8],led);
    b.plate(0,14,-48,11,4,2,ink);
    b.plate(22,12,-43,9,4,3,orange);
  } else {
    b.tube([0,6,0],49,7,49,ink);
    b.tube([0,10,0],44,2,44,rubber);
    b.tube([0,11,0],16,1.6,2,steel);
    b.plate(0,5,49,11,1,1,led);
    b.plate(0,4,-49,10,4,1,steel);
    b.plate(0,5,-49.5,8,2,.4,ink);
    for(let j=0;j<8;j++)b.plate(38*Math.sin(j*.7854),0,38*Math.cos(j*.7854),4,1.2,4,steel);
  }
}

function camera(b:Assembly) {
  b.tube([0,5,0],32,10,32,ivory);
  b.rod([0,10,0],[0,47,-12],7,9,ice);
  b.oval([0,45,-12],[13,13,12],steel);
  b.oval([0,68,1],[34,34,29],ivory);
  b.oval([0,68,21],[29,29,12],ink);
  b.oval([0,68,32],[12,12,3],steel);
  b.oval([0,68,34],[10,10,3],0x172137);
  b.oval([-2,71,36],[3,3,1.2],0x6792ab);
  b.oval([0,87,29],[2,2,2],led);
  for(const s of sides)b.oval([s*16,68,30],[2,2,1],rubber);
  b.plate(0,3,-32,11,4,1,rubber);
}

function splitAC(b:Assembly) {
  b.block([0,151,-5],[390,134,111],23,ice);
  b.block([0,192,100],[387,90,19],15,ivory);
  b.plate(0,24,98,714,78,24,ink);
  for(let j=-14;j<=14;j++)b.plate(j*23,25,110,3,73,14,rubber);
  for(let j=-16;j<=16;j++)b.plate(j*21,284,-15,10,2,118,steel);
  b.plate(0,83,111,710,18,10,ivory,true);
  b.plate(0,22,116,710,63,6,ivory,true);
  for(const s of sides)b.oval([s*355,94,115],[5,6,6],steel);
  for(let j=0;j<3;j++)b.plate(296+j*16,120,120,9,4,2,j?steel:led);
  b.plate(-316,132,120,45,5,2,steel);
}

function humidifier(b:Assembly) {
  b.block([0,18,0],[119,18,109],14,rubber);
  b.block([0,156,0],[125,131,112],20,ivory);
  b.plate(0,286,0,222,4,195,rubber);
  b.block([0,299,0],[121,10,108],8,ice,1);
  for(let j=-5;j<=5;j++)b.plate(j*13,309,-22,7,1,92,ink,true);
  b.plate(0,117,112,30,147,2,steel);
  b.plate(0,126,114,21,129,2,sea);
  for(let j=0;j<6;j++)b.plate(-5,132+j*22,116,9,2,1,ice);
  for(const s of sides)for(let j=0;j<10;j++)b.plate(s*125,61+8*j,0,1,4,147,steel);
  b.plate(0,53,112,84,38,3,rubber);
  for(let j=-1;j<2;j++)b.oval([24*j,72,115],[7,7,2],j?ice:led);
}

function ceiling(b:Assembly) {
  b.tube([0,70,0],157,28,157,steel);
  b.tube([0,55,0],229,18,229,ivory);
  b.tube([0,44,0],225,7,5,sea);
  b.oval([0,45,0],[222,45,222],0xfff4da);
  b.oval([0,2,0],[13,2,13],ice);
  for(const s of sides)b.plate(s*157,63,0,23,11,32,rubber);
}

export const modernStudies:HouseholdRow[]=[
  ['vacuumDock','ロボット掃除機の充電ステーション','家電','幅（コード除く）',158,'低い進入板、二つの接点、赤外線窓と電源プラグ。',chargingBase],
  ['airConditioner','壁掛けエアコン','家電','幅',780,'吸込グリル、縦フィンと風向板。',splitAC,
    {axis:'x',pivot:[0,94,115],amount:-72,grip:[0,25,116],label:'風向板'}],
  ['humidifier','上給水式加湿器','家電','幅',250,'水位窓、側面吸気口と持ち上がる天板。内部タンクは省略。',humidifier,
    {axis:'lift',pivot:[0,0,0],amount:80,grip:[0,300,104],label:'天板'}],
  ['smartLight','スマート照明・シーリング','家電','直径',458,'天井取付部、拡散カバーと中央センサー。発光・通信なし。',ceiling],
  ['smartphone','スマートフォン','PC・電子機器','長さ',148,'背面二眼、側面キーと底面の充電口。',smartphone],
  ['wirelessPad','ワイヤレス充電器','PC・電子機器','直径',98,'滑り止めの円と通電表示、背面給電口。',b=>puck(b,false)],
  ['smartSpeaker','スマートスピーカー','PC・電子機器','直径',100,'織り地と四つの状態灯、背面のミュートスイッチ。',b=>puck(b,true)],
  ['watchCam','見守りカメラ','PC・電子機器','高さ',102,'球継ぎ手のある脚、レンズの反射と状態灯。',camera],
  ['charger','USB充電器','PC・電子機器','幅',42,'二つのUSB-Cポートと平行刃。',b=>power(b,false)],
  ['usbCable','USB-C充電ケーブル','PC・電子機器','巻き径',108,'一周半のコードと両端の補強スリーブ。',usb],
  ['powerStrip','延長コード・電源タップ','生活用品','本体幅',236,'五口、元スイッチ、コードと二極プラグ。',b=>power(b,true)],
  ...careStudies,
  ...natureStudies,
  ...scanPropStudies,
  ...interiorStudies,
];
