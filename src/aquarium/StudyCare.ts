import { cord, type Assembly, type HouseholdRow } from './StudyHousehold';
import { foodBag } from './AquariumStandBuild';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import type { Point } from './StudyParts';
import { sdBox } from './aquaConst';

const black=0x25323a, grey=0x536471, silver=0xbccacc, white=0xeee6d5,
  teal=0x38877e, water=0x90ccd0, amber=0xea9833, red=0xc74734;
const sides=[-1,1];

// 濾過槽の仕切りと濾材は分離。ふたを持ち上げても支持する縁は残る。
function filter(b:Assembly,top:boolean) {
  const w=top?590:160,h=top?102:135,d=top?125:82;
  b.plate(0,0,0,w,5,d,grey);
  b.plate(0,4,-d/2+2,w, h-4,4,black);
  for(const s of sides){
    b.plate(s*(w/2-2),4,0,4,h-4,d,grey);
    b.plate(s*(w/2-9),h-9,0,10,5,d,black);
  }
  b.plate(0,4,d/2-2,w,top?h-4:h-22,4,grey);
  b.plate(0,h,0,w+4,6,d+4,black,true);
  b.plate(0,h+6,0,47,6,12,grey,true);
  for(let i=-4;i<=4;i++)b.plate(i*11,h+6,-d*.29,5,1,14,silver,true);
  if(top){
    for(const x of [-190,190])b.plate(x,5,0,4,80,113,black);
    b.plate(0,23,0,369,35,105,white);
    b.plate(0,58,0,369,12,105,teal);
    b.tube([-238,-64,0],17,171,4,grey);
    b.tube([-238,-149,0],22,12,22,black);
    for(let i=0;i<10;i++)b.plate(-238,-135+i*6,17,18,2,2,black);
    b.block([-238,51,0],[41,43,45],8,grey);
    b.rod([-201,89,0],[158,89,0],9,9,silver);
    for(let i=-8;i<=8;i++)b.plate(i*19,79,5,5,4,6,black);
    b.tube([235,-9,0],25,97,4,grey);
    for(const x of [-272,272])b.plate(x,-10,0,9,10,117,black);
  } else {
    b.plate(-22,5,-6,89,102,16,teal);
    b.plate(-22,5,-24,89,102,12,white);
    b.plate(-22,103,0,76,8,18,grey);
    b.plate(-25,113,53,95,5,32,black);
    for(const x of [-66,15])b.plate(x,94,56,5,24,8,grey);
    cord(b,7,black,[[50,69,10],[50,124,10],[50,129,17],[50,129,65],[50,123,71],[50,-46,71]]);
    b.block([50,38,71],[20,24,19],6,grey);
    b.tube([50,-60,71],12,44,12,black);
    for(let i=0;i<7;i++)b.tube([50,-78+5*i,71],14,2.5,4,grey);
  }
}

function feeder(b:Assembly) {
  b.block([-24,54,0],[39,34,33],8,grey);
  b.plate(-24,87,0,65,3,52,black);
  b.plate(-24,90,-6,45,1,20,water);
  for(let j=0;j<3;j++)b.plate(-42+17*j,91,13,11,3,8,j===2?amber:silver);
  b.rod([12,55,0],[57,55,0],32,32,teal);
  b.oval([64,55,0],[6,32,32],black);
  b.oval([69,55,0],[3,27,27],grey);
  b.plate(42,28,23,23,12,5,black);
  b.plate(44,36,26,15,4,8,amber);
  b.plate(-27,12,0,46,10,66,black);
  for(const s of sides)b.plate(-27,-25,27*s,40,39,7,grey);
  b.rod([-27,-9,-46],[-27,-9,7],4,4,silver);
  b.oval([-27,-9,-48],[13,13,5],black);
  b.oval([-27,-9,8],[10,10,3],grey);
}

function habitat(b:Assembly) {
  // 前面は開いたまま。水場と陸場を隔てる仕切りと、着脱式の金網。
  b.plate(0,0,0,315,13,315,black);
  for(const s of sides){
    for(const t of sides)b.plate(151*s,13,151*t,10,302,10,grey);
    b.plate(154*s,13,0,6,81,305,water);
    b.plate(0,13,154*s,305,81,6,water);
    b.plate(151*s,307,0,13,10,315,black);
    b.plate(0,307,151*s,315,10,13,black);
    b.plate(150*s,317,0,12,12,315,grey,true);
    b.plate(0,317,150*s,315,12,12,grey,true);
    b.plate(s*91,310,157,29,20,6,amber,true);
  }
  b.plate(0,13,-17,303,73,6,water);
  b.plate(0,13,-86,301,69,130,0x745039);
  for(let i=-12;i<=12;i++){
    b.plate(i*11,321,0,2,2,291,black,true);
    b.plate(0,323,i*11,291,2,2,black,true);
    b.plate(i*11,94,154,6,15,4,black);
  }
}

function spray(b:Assembly) {
  b.tube([0,52,0],37,100,37,water);
  b.oval([0,101,0],[37,23,37],water);
  b.tube([0,126,0],14,24,14,white);
  b.tube([0,134,0],18,15,18,teal);
  b.block([0,151,-7],[15,14,38],7,white);
  b.rod([0,156,23],[0,156,41],10,9,teal);
  b.oval([0,156,50],[4,4,1],black);
  b.rod([0,142,23],[0,118,37],5,4,teal);
  b.rod([0,118,37],[0,104,40],4,4,teal);
  for(let i=0;i<6;i++)b.plate(0,22+i*12,37,i%2?9:16,1,1,teal);
}

function forceps(b:Assembly) {
  for(const s of sides) {
    b.rod([0,3,-117],[5*s,3,-35],3,2,silver);
    b.rod([5*s,3,-35],[4*s,3,90],2,1.6,silver);
    b.rod([4*s,3,90],[2*s,14,118],1.6,1.1,grey);
    for(let j=0;j<17;j++)b.plate(s*(4.9-.1*j),1,-34-j*2.5,1,4,1,grey);
  }
}
function thermometer(b:Assembly) {
  b.tube([0,53,0],4,96,4,white);
  b.oval([0,7,0],[5,7,5],red);
  b.plate(0,7,4,1.6,55,1,red);
  for(let j=0;j<31;j++)b.plate(1.8,20+j*2.4,4,j%5?1.8:4,.55,.7,black);
  b.oval([0,79,-10],[13,13,5],water);
  b.tube([0,79,0],6,5,3,teal);
}

function can(b:Assembly) {
  b.tube([0,60,0],33,104,33,teal);
  b.tube([0,5,0],30,10,30,silver);
  b.tube([0,114,0],29,9,29,silver);
  b.tube([0,119,0],30,3,3,white);
  b.oval([0,119,12],[7,1,9],black);
  b.tube([0,120,-5],6,2,2,silver);
  b.plate(0,119,1,9,2,9,silver);
  for(let i=0;i<3;i++)b.tube([0,34+i*9,0],33.5,4,3,i===1?amber:white);
}

function branch(b:Assembly) {
  const bark=(x:number,y:number,z:number)=>{
    const ridge=Math.sin(.16*x+2.46*y+1.8*z+Math.sin(.27*x-z));
    const pore=Math.cos(x*1.4-y*.37)*Math.sin(z*1.83);
    return ridge<-.78?0x452d21:pore>.86?0xc59d72:ridge+pore>.63?0x956848:0x65432e;
  };
  b.rod([-86,5,2],[-3,6,-9],5,4,bark);
  b.rod([-3,6,-9],[76,7,4],4,2,bark);
  b.rod([-14,6,-7],[26,19,-30],3,2,bark);
  b.rod([26,19,-30],[48,26,-29],2,1,bark);
  b.rod([41,7,0],[55,10,16],2,1,bark);
  b.oval([-90,5,2],[1.45,4,4],(_x,y,z)=>{
    const r=Math.hypot(y-5,z-2);
    return r>3.55?0x69422d:Math.cos(5*r)>.44?0xac7742:0xe3b778;
  });
  for(const s of [-1,1])b.rod([-89,5+s*2,1],[-92.8,5+s*2,1.45],.75,.21,0xbd9164);
  for(const x of [16,41,68]){
    const z=-9+(x+3)*13/79;
    b.rod([x,7,z],[x+2,11,z+1],2.7,1.52,bark);
    b.oval([x+2,12,z+1],[1.51,.77,1.45],0xb38858);
  }
}

export const careStudies:HouseholdRow[]=[
  ['overheadFilter','上部式濾過装置','飼育設備','槽幅',590,'60 cm槽用。ポンプ、散水管、マットと排水筒。',b=>filter(b,true),
    {axis:'lift',pivot:[0,0,0],amount:130,grip:[0,110,0],label:'上ぶた'}],
  ['hangFilter','外掛け式濾過装置','飼育設備','槽幅',160,'取水管、カートリッジ、戻り口と掛け爪。',b=>filter(b,false),
    {axis:'lift',pivot:[0,0,0],amount:75,grip:[0,144,0],label:'上ぶた'}],
  ['autoFeeder','自動給餌器','飼育設備','本体幅',133,'横ドラムの餌口、タイマーと縁を挟む調整ねじ。',feeder],
  ['paludarium','水陸両用飼育ケース','飼育設備','幅',315,'低い水場と背面の陸場。網ぶたが外れる。上半分の透明壁と水は省略。',habitat,
    {axis:'lift',pivot:[0,0,0],amount:120,grip:[91,320,157],bar:{half:[11,0,0],radius:3},
      second:{at:[-91,320,157],half:[11,0,0],radius:3},label:'網ぶた'}],
  ['spray','霧吹き','飼育用品','胴径',74,'トリガー、ノズル、容量目盛り。',spray],
  ['forceps','水草用ピンセット','飼育用品','全長',240,'先端を反らせた二本の腕と滑り止め。',forceps],
  ['thermometer','吸盤付き水温計','飼育用品','全長',101,'赤い液柱、目盛りと固定リング。',thermometer],
  ['foodPouch','餌の袋・未開封','飼育用品','高さ',150,'既存の餌袋の封と印刷を使用。給餌用の袋とは別の固定模型。',b=>{
    const box={min:[-50,0,-16] as Point,max:[50,150,16] as Point};
    // foodBag の格子間隔・封の厚さはワールド単位。出力頂点だけ標本の mm に戻す。
    foodBag(b.mb,{min:[-50*mm,0,-16*mm],max:[50*mm,150*mm,16*mm]},[0,0,1],false,1/mm);
    b.panels.push({box,bone:0,sdf:(x,y,z)=>sdBox(x,y,z,box)});
  }],
  ['drinkCan','飲料缶','生活用品','直径',66,'巻き締め、開口とプルタブ。',can],
  ['twig','二股の小枝','自然物','全長',170,'樹皮と折れ口。二本の枝に節が残る。',branch],
];
