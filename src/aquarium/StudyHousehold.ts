// 家の可動模型。単位 mm、正面は +z。板は直接、曲面は同じメッシュへ Surface Nets で足す。
import { WORLD_PER_MM } from './AquaCreatureSize';
import { buildCrabMesh } from './AquariumBuild';
import { sdCapsule } from '../visual/sdf/sdf';
import { trimmedPanel } from './StudyPanel';
import { flatBox, smoothTube } from './AquariumStandBuild';
import type { Study } from './StudyCatalog';
import { StudyParts, rgb, type Point } from './StudyParts';
import { sdBox } from './aquaConst';
import { furnitureStudies } from './HouseholdFurniture';
import { kitStudies } from './StudyKits';
import { modernStudies } from './StudyModern';
import { PEDAL } from './AquaJoint';
import { maintenanceStudies } from './StudyMaintenance';

export interface StudyJoint {
  axis: 'x'|'y'|'z'|'slide'|'lift';
  pivot: Point;
  /** 回転は度、直線は正面または上へのストローク (mm)。 */
  amount: number;
  grip: Point;
  bar?: { half:Point; radius:number };
  /** 引き出し・取り外し式のふたで同じ方向へ力を伝えるもう一つの手掛かり。 */
  second?: {at:Point; half:Point; radius:number};
  label: string;
}

const cream=0xffebc0, white=0xeaf0da, mint=0x68b6aa, green=0x317579,
  coal=0x243649, steel=0x91a6ab, teak=0x975345, oak=0xd99758,
  pale=0xffcd84, red=0xdc5842, blue=0x5182c9, sun=0xffbd36;
const sides=[-1,1];
const tau=2*Math.PI;

export class Assembly extends StudyParts {
  trim=true;
  readonly panels: { box: { min: Point; max: Point }; bone: number; sdf: (x:number,y:number,z:number)=>number }[]=[];
  private moving:[number,number,number][]=[];
  // 底面の中央、幅、高さ、奥行き。可動部はボーン1にまとめる。
  plate(x:number,y:number,z:number,w:number,h:number,d:number,color:number,moving:boolean|2=false) {
    const first=this.mb.vertexCount;
    const box={min:[x-w/2,y,z-d/2] as Point,max:[x+w/2,y+h,z+d/2] as Point};
    this.panels.push({box,bone:Number(moving),sdf:(u,v,w)=>sdBox(u,v,w,box)});
    if(this.trim&&Math.min(w,h,d)>=3&&Math.max(w,h,d)>=35)trimmedPanel(this.mb,box.min,box.max,color,color===oak||color===teak);
    else flatBox(this.mb,box,()=>rgb(color),1);
    if(moving)this.moving.push([first,this.mb.vertexCount,Number(moving)]);
  }
  finish(){
    const tri=buildCrabMesh(this.parts,this.mb);
    for(const [a,b,bone] of this.moving)tri.bone!.fill(bone,a,b);
    return tri;
  }
}

export function cord(b:Assembly,r:number,color:number,pts:Point[]) {
  smoothTube(b.mb,pts,r,()=>rgb(color),1,10);
  for(let i=1;i<pts.length;i++) {
    const a=pts[i-1],c=pts[i];
    const min=a.map((v,k)=>Math.min(v,c[k])-r) as Point;
    const max=a.map((v,k)=>Math.max(v,c[k])+r) as Point;
    b.panels.push({box:{min,max},bone:0,sdf:(x,y,z)=>sdCapsule(x,y,z,...a,...c,r)});
  }
}

function microwave(b:Assembly) {
  for(const s of sides) {
    b.plate(233*s,23,0,22,227,320,white);
    for(const u of sides)b.plate(190*s,0,127*u,48,15,41,coal);
  }
  b.plate(0,15,0,488,14,320,steel);
  b.plate(0,250,0,488,29,320,white);
  b.plate(0,29,-151,444,221,18,steel);
  b.plate(188,29,10,83,221,340,cream);
  b.plate(190,183,182,65,48,5,coal);
  for(let i=0;i<3;i++) b.plate(168+i*18,199,186,11,19,4,mint);
  for(const s of sides)b.oval([190,103+s*37,184],[27,27,11],s>0?green:oak);
  for(let i=0;i<9;i++)b.plate(245,70,-102+i*14,3,112,7,coal);
  b.tube([-40,34,6],125,10,125,white);
  b.tube([-40,39,6],109,7,8,steel);
  // 深い窓枠と網目。扉側の取っ手も同じ蝶番で回る。
  for(const s of sides) {
    b.plate(-50,120+s*97,181,386,34,34,coal,true);
    b.plate(-50+s*161,40,181,64,177,34,coal,true);
  }
  for(let i=-9;i<=9;i++)b.plate(-50+i*13,40,178,4,172,4,green,true);
  for(let i=0;i<8;i++)b.plate(-50,50+i*21,178,261,4,4,green,true);
  for(const y of [71,190])b.plate(110,y,211,15,16,30,white,true);
  b.rod([110,74,228],[110,202,228],11,11,white,1);
}

function cooker(b:Assembly) {
  b.tube([0,13,0],90,26,90,green);
  b.tube([0,83,0],110,125,21,mint);
  b.tube([0,86,0],90,122,8,coal);
  b.tube([0,29,0],87,16,87,coal);
  b.tube([0,143,0],96,8,10,white);
  b.block([0,91,104],[52,29,15],12,cream);
  b.block([-13,91,118],[24,13,3],2,green);
  b.oval([26,91,119],[11,11,4],red);
  b.rod([-35,147,-105],[35,147,-105],14,14,green);
  b.tube([0,158,0],110,19,110,white,1);
  b.oval([0,166,0],[109,25,108],cream,1);
  b.tube([0,152,0],75,21,75,steel,1);
  b.tube([0,145,0],66,14,7,coal,1);
  b.block([0,161,110],[25,9,8],5,red,1);
  b.tube([0,188,-36],21,5,21,steel,1);
  for(const x of [-9,-3,3,9])b.plate(x,190,-36,2,1.5,22,coal,true);
  for(const s of sides)b.plate(-14+12*s,91,121,7,2,1,0xd5edbe);
  for(let j=-1;j<2;j++)b.rod([j*13,188,-32],[j*13,191,-2],3,3,green,1);
}

function drawers(b:Assembly) {
  for(const s of sides) {
    b.plate(s*262,26,-6,26,747,398,teak);
    for(const u of sides)b.plate(s*212,0,u*157,75,40,60,teak);
  }
  b.plate(0,30,-194,507,748,14,teak);
  b.plate(0,773,0,550,32,410,oak);
  for(let j=0;j<3;j++) {
    const y=37+244*j, top=j===2;
    b.plate(0,y,190,494,239,26,top?pale:oak,top);
    b.plate(0,y+12,0,481,11,355,oak,top);
    b.plate(0,y+23,-173,480,144,10,teak,top);
    for(const s of sides){
      b.plate(s*235,y+23,0,11,144,350,teak,top);
      b.plate(s*55,y+124,213,12,16,26,teak,top);
    }
    b.rod([-62,y+132,228],[62,y+132,228],11,11,coal,top?1:0);
    // 板の上端を保護する丸縁。閉じても天板との9mmのすき間に収まる。
    if(top)b.rod([-220,766,180],[220,766,180],4,4,teak,1);
    if(top)for(let k=0;k<3;k++){
      b.block([-99,y+42+k*35,29],[100,18,98],13,[mint,white,blue][k],1);
      b.plate(99,y+24+k*15,68,138,14,148,[teak,cream,red][k],true);
    }
  }
}

function pedalBin(b:Assembly) {
  // 前壁の下も台輪まで面を揃える。踏み板の付け根だけ下を通す。
  b.plate(0,0,-7,220,10,242,coal);
  b.plate(0,10,0,220,22,270,coal);
  for(const s of sides)b.plate(84*s,0,124,52,10,22,coal);
  // 滑り止めの付いた踏み板と根元のヒンジ。可動部2は押し下げる側。
  b.plate(0,PEDAL.bottom,PEDAL.z,PEDAL.width,PEDAL.height,PEDAL.depth,coal,2);
  for(let i=-2;i<=2;i++)b.plate(0,PEDAL.bottom+PEDAL.height,154+i*8,105,1,5,i===2?sun:steel,2);
  for(const x of [-45,45])b.plate(x,0,132,12,14,15,coal);
  for(const s of sides){
    b.plate(112*s,31,0,12,291,270,mint);
    b.plate(0,31,128*s,214,291,14,mint);
    b.plate(112*s,315,0,16,16,272,green);
    b.plate(0,315,128*s,215,16,16,green);
  }
  b.block([0,345,0],[120,14,139],10,cream,1);
  b.block([0,340,140],[41,9,12],6,red,1);
  b.rod([-87,332,-135],[87,332,-135],11,11,steel);
}

function pencilTin(b:Assembly) {
  for(const s of sides){
    b.plate(s*94,2,0,2,23,67,red);
    b.plate(0,2,s*33,187,23,2,red);
    b.plate(0,26,s*33,190,5,2,cream,true);
  }
  b.plate(0,0,0,190,2,68,cream);
  for(let i=0;i<4;i++){
    const z=i*14-21, x=i%2?70:78;
    b.rod([-80,9,z],[x,9,z],5,5,[blue,sun,mint,red][i]);
    b.rod([x,9,z],[x+12,9,z],5,1,oak);
    b.rod([x+10,9,z],[x+13,9,z],1.6,.8,coal);
  }
  b.plate(0,30,0,190,3,68,red,true);
  b.plate(-47,33,0,58,1,28,cream,true);
  for(let j=0;j<3;j++)b.plate(-49,34,-8+7*j,34-j*5,.7,2,teak,true);
  b.plate(0,9,36,24,21,5,steel,true);
  b.plate(0,9,40,24,5,6,white,true);
  // 銀の爪を受ける台と、手前に張り出した黄色の押しボタン。
  b.plate(-22,4,36,18,10,6,coal);
  b.plate(-22,20,35,14,11,3,steel,true);
  b.plate(-22,19,36,10,2,4,coal,true);
  b.plate(-22,12,38,16,6,10,0xffda25,2);
  for(const dx of [-5,0,5])b.plate(-22+dx,18,39,2,1,7,cream,2);
  for(const x of [-64,64])b.rod([x-12,25,-34],[x+12,25,-34],3,3,steel);
}

function capsuleStand(b:Assembly) {
  // 透明板を省いて中のカプセルも見せる。遊びは未接続。
  b.plate(0,0,0,310,38,324,coal);
  b.plate(0,38,-6,304,204,302,red);
  b.plate(0,232,0,310,22,324,cream);
  b.plate(0,516,0,310,24,324,red);
  b.plate(0,255,-151,290,261,16,green);
  for(const s of sides)for(const u of sides)b.plate(s*145,254,u*149,18,262,22,cream);
  for(let j=0;j<4;j++)for(let i=0;i<4;i++) {
    const x=-101+i*65+8*(j%2), y=284+j*60;
    b.oval([x,y,88-(i%2)*16],[33,33,33],(_,p)=>p>y?[red,sun,mint,blue][(i+j*3)%4]:cream);
  }
  b.plate(-66,53,148,130,77,17,coal);
  b.plate(-66,108,163,125,20,23,teak);
  b.plate(-71,148,150,63,64,18,white);
  b.plate(-71,157,161,8,43,8,coal);
  b.oval([65,141,151],[70,70,26],coal);
  b.oval([65,141,166],[61,61,23],sun,1);
  b.block([65,141,193],[48,12,18],9,cream,1);
  b.oval([92,141,209],[6,6,4],red,1);
}

function mediaBench(b:Assembly) {
  tvStand(b);
  tv(b,338);
}
function tvStand(b:Assembly) {
  b.plate(0,0,-7,1050,38,374,teak);
  for(const s of sides)b.plate(s*496,38,-7,32,267,364,oak);
  b.plate(0,305,-7,1050,33,374,oak);
  b.plate(0,38,-182,986,269,13,teak);
  b.plate(0,160,0,975,22,347,teak);
  b.plate(0,194,62,506,81,173,coal);
  b.plate(-37,224,152,293,19,10,steel);
  b.plate(186,221,152,28,23,10,mint);
  for(let i=0;i<9;i++)b.plate(-453+i*36,38,55,33,119,181,[cream,blue,red,green][i%4]);
}
function tv(b:Assembly,y=0) {
  b.plate(0,y,0,420,18,203,coal);
  b.plate(0,y+18,0,108,90,66,steel);
  b.plate(0,y+83,0,952,552,77,coal);
  b.plate(0,y+113,41,899,493,10,green);
  for(let i=-3;i<=3;i++)b.plate(0,y+312+i*10,48,40,4,3,0x71b7ab);
  b.plate(401,y+95,41,9,6,4,red);
}

function bottle(b:Assembly) {
  b.tube([0,82,0],32,145,32,0xa2d2d3);
  b.oval([0,148,0],[32,34,32],0xb9e3dc);
  b.tube([0,181,0],13,29,11,white);
  b.tube([0,198,0],15,17,15,blue);
  b.tube([0,187,0],14,3,2,blue);
  for(let j=0;j<26;j++){
    const a=tau*j/26,x=15*Math.cos(a),z=15*Math.sin(a);
    b.rod([x,191,z],[x,204,z],.48,.48,0x789dd9);
  }
  b.tube([0,98,0],33,68,7,(_,y,z)=>y+z*.44<102?green:cream);
  b.oval([0,105,32],[17,17,2.8],sun);
  for(let j=0;j<3;j++)b.tube([0,19+j*13,0],32.6,6,6,white);
  for(let j=0;j<5;j++)b.oval([19*Math.cos(tau*j/5),10,19*Math.sin(tau*j/5)],[12,10,12],steel);
}

function dishes(b:Assembly) {
  plates(b);
  mug(b,48.5);
}
function plates(b:Assembly) {
  for(let j=0;j<3;j++){
    const y=j*17;
    b.tube([0,7+y,0],71,14,71,white);
    b.tube([0,15+y,0],83,12,16,cream);
    b.tube([0,18+y,0],88,8,9,(x,v,z)=>{
      const angle=Math.atan2(x,z);
      return v>y+20&&Math.cos(32*angle)>.4?white:v<y+16?0x384f90:blue;
    });
  }
}
function mug(b:Assembly,y=0) {
  b.tube([0,y+11.5,0],38,23,38,cream);
  b.tube([0,y+42.5,0],43,65,8,(x,v)=>v<y+37.5+Math.sin(.15*x)*6?green:cream);
  b.tube([0,y+74.5,0],44,6,6,oak);
  const grip:Point[]=Array.from({length:17},(_,j)=>[41+25*Math.sin(j*Math.PI/16),y+45+18*Math.cos(j*Math.PI/16),0]);
  cord(b,5.9,green,grip);
  for(const h of [27,63])b.oval([41,y+h,0],[8,8,6.3],green);
  b.tube([0,y+2,0],39,3,3,0xc69559);
}

function controller(b:Assembly) {
  b.block([0,15,0],[66,12,27],11,cream);
  for(const s of sides){
    b.rod([48*s,15,4],[62*s,13,36],15,12,green);
    b.block([43*s,16,-25],[14,9,6],4,coal);
    b.oval([15*s,27,13],[8,6,8],steel);
    b.oval([15*s,31,13],[7,4,7],coal);
    b.plate(s*7,27,-9,9,3,5,teak);
  }
  for(let i=0;i<4;i++)b.oval([44+12*Math.cos(i*Math.PI/2),28,-5+12*Math.sin(i*Math.PI/2)],[5,4,5],[red,sun,blue,mint][i]);
  b.plate(-41,27,-6,31,4,10,coal);
  b.plate(-41,27,-6,10,4,31,coal);
}

function wateringCan(b:Assembly) {
  b.tube([0,10,0],76,20,76,green);
  b.tube([0,83,0],76,143,12,mint);
  b.tube([0,149,0],80,14,41,green);
  b.rod([53,44,0],[217,154,0],26,11,mint);
  b.rod([215,153,0],[245,167,0],13,31,cream);
  for(let i=0;i<7;i++){
    const a=tau*i/7;
    b.oval([265+6*Math.cos(a),179-13*Math.cos(a),18*Math.sin(a)],[4,4,4],coal);
  }
  for(const s of sides)b.rod([0,142,s*59],[0,206,s*59],10,10,green);
  b.rod([0,206,-59],[0,206,59],10,10,green);
  b.rod([-59,135,0],[-123,125,0],10,11,mint);
  b.rod([-123,125,0],[-117,49,0],11,11,mint);
  b.rod([-117,49,0],[-68,25,0],11,10,mint);
}

function toothbrushes(b:Assembly) {
  b.tube([0,45,0],37,86,7,(_,y)=>y>74?cream:mint);
  b.tube([0,7,0],35,14,35,green);
  for(const s of sides) {
    b.rod([s*6,17,0],[s*32,183,0],6,4,s>0?red:blue);
    b.rod([s*28,161,0],[s*32,184,0],5,5,white);
    for(let i=0;i<5;i++)b.plate(s*(28+i),161+i*5,8,8,4,13,i===4?green:cream);
  }
}

function sandals(b:Assembly) {
  for(const s of sides) {
    const x=58*s;
    b.block([x,8,0],[49,8,133],8,teak);
    b.block([x,17,0],[47,4,132],4,cream);
    b.solid([x,43,68],[50,40,65],3.3,(u,y,z)=>{
      const d=Math.hypot(u-x,1.03*(y-17));
      return Math.max(d-49,41-d,17-y,Math.abs(z-68)-60);
    },(_,__,z)=>z<19 || z>115?pale:green);
    for(let i=0;i<3;i++)b.oval([x,64,48+i*17],[11,4,5],mint);
  }
}

function bioRings(b:Assembly) {
  for(let j=0;j<2;j++)for(let i=0;i<3;i++){
    const x=17*(i-1),z=17*(j-.5);
    b.tube([x,8,z],8,16,4,(u,y,v)=>Math.sin(u*2)*Math.cos(v*1.4-y)> .53?oak:cream);
    if(i===1)b.tube([x,24,z],8,16,4,steel);
  }
}

function nurseryBox(b:Assembly) {
  b.plate(0,0,0,154,5,93,green);
  for(const s of sides){
    b.plate(s*75,5,0,4,84,93,mint);
    b.plate(0,83,s*44,154,7,5,green);
    b.plate(0,18,s*44,154,5,5,white);
    for(let j=-8;j<=8;j++)b.plate(j*8,5,s*44,3,80,4,mint);
    b.plate(s*48,84,-59,16,6,36,cream);
    b.plate(s*48,64,-76,16,21,5,cream);
  }
  b.plate(0,5,0,4,77,83,white);
  b.plate(0,86,0,160,4,95,cream,true);
  b.plate(0,90,37,27,8,12,red,true);
}

function bow(b:Assembly){
  for(const s of sides){
    b.rod([s*2,0,0],[s*9,0,0],1.7,4.6,s<0?red:0xf97655);
    b.rod([s*1,-1,-1],[s*5,-7,-4],2,1.5,teak);
    b.oval([s*8,3.9,0],[1.3,.6,1.3],cream);
  }
  b.oval([0,0,1.7],[3.3,3.8,3],sun);
}

function strawHat(b:Assembly){
  b.tube([0,1,0],16,2,16,pale);
  b.tube([0,4,0],10,6,10,oak);
  b.oval([0,6,0],[10,3,10],pale);
  b.tube([0,3.5,0],10.4,2.7,2,red);
  b.oval([0,4,10],[2.5,2.8,1.2],white);
}

export type HouseholdRow=[string,string,Study['group'],string,number,string,(b:Assembly)=>void,StudyJoint?];
const rows:HouseholdRow[]=[
  ['microwave','横開きの電子レンジ','家電','幅',488,'網のある扉の奥に丸皿。左の軸で庫内を開く。',microwave,
    {axis:'y',pivot:[-243,0,197],amount:-99,grip:[110,138,228],bar:{half:[0,64,0],radius:11},label:'扉'}],
  ['cooker','三合炊きの炊飯器','家電','幅',220,'湯気の抜け穴と内ぶた、黒い内釜。',cooker,
    {axis:'x',pivot:[0,148,-105],amount:-94,grip:[0,161,110],label:'ふた'}],
  ['drawers','三段の引き出し','家具','幅',550,'布を重ねた引き出しと、奥に指がかかる取っ手。',drawers,
    {axis:'slide',pivot:[0,0,0],amount:273,grip:[0,657,228],bar:{half:[62,0,0],radius:11},
      second:{at:[0,766,180],half:[220,0,0],radius:4},label:'上段'}],
  ['pedalBin','ふた付きゴミ箱','生活用品','幅',240,'踏み板と後ろの軸。中は空洞。',pedalBin,
    {axis:'x',pivot:[0,332,-135],amount:-96,grip:[0,340,140],label:'ふた'}],
  ['pencilTin','缶の筆箱','生活用品','幅',190,'名札のついたふた。長さの違う色鉛筆が四本。',pencilTin,
    {axis:'x',pivot:[0,25,-34],amount:-116,grip:[0,11.5,40],bar:{half:[9,0,0],radius:3},label:'ふた'}],
  ['capsuleStand','カプセル玩具機','生活用品','高さ',540,'窓越しに見える色とりどりのカプセル。つまみを手で回す形の試作。',capsuleStand,
    {axis:'z',pivot:[65,141,166],amount:-360,grip:[92,141,210],label:'つまみ'}],
  ['mediaBench','テレビとローボード','家具','台の幅',1050,'低い木の台。棚に並ぶケースと再生機。',mediaBench],
  ['bottle','ペットボトル','生活用品','直径',66,'胴のリング、青いキャップと五つに分かれた底。',bottle],
  ['dishes','三枚の皿とマグ','生活用品','皿の直径',176,'少しずつ縁の重なる皿に、取っ手のあるカップが載る。',dishes],
  ['controller','ゲーム用コントローラー','PC・電子機器','幅',148,'両手の握り、四つの色ボタンと左右のスティック。',controller],
  ['wateringCan','ベランダのじょうろ','生活用品','胴の直径',152,'上と後ろの取っ手に長い注ぎ口。先端の穴を大きめにした。',wateringCan],
  ['toothbrushes','歯みがきコップ','生活用品','直径',74,'赤と青の歯ブラシ。ブラシの先だけ毛の色が違う。',toothbrushes],
  ['sandals','玄関のスリッパ','生活用品','全長',266,'甲の布の下は通り抜けられる形。底は二枚重ね。',sandals],
  ['bioRings','リングろ材','飼育用品','一個の外径',16,'中心を水が抜ける素焼きの筒。',bioRings],
  ['nurseryBox','隔離用の小箱','飼育設備','ふたの幅',160,'仕切りと通水のすき間。背面の二つの爪で縁に掛ける。',nurseryBox,
    {axis:'x',pivot:[0,90,-47],amount:-106,grip:[0,94,37],bar:{half:[10,0,0],radius:4},label:'ふた'}],
  ['bow','飾りリボン','生活用品','幅',27,'左右で赤の濃さが違う小さなリボン。装着候補。',bow],
  ['strawHat','小さな麦わら帽子','生活用品','つばの直径',32,'帯に小さな貝飾りを付けた夏の帽子。装着候補。',strawHat],
  ...maintenanceStudies,
  ...furnitureStudies,
  ['tv','液晶テレビ','家電','幅',952,'ローボードから独立した画面と脚。',b=>tv(b)],
  ['tvStand','テレビ台','家具','幅',1050,'棚板、再生機とケース。テレビは別に配置。',tvStand],
  ['plates','重ねた食器','生活用品','直径',176,'三段の皿をマグと別々に置ける。',plates],
  ['mug','マグカップ','生活用品','口径（外寸）',88,'空洞の胴に、指の入る取っ手。',b=>mug(b)],
  ...kitStudies,
  ...modernStudies,
];

export const modernIds = new Set([...kitStudies,...modernStudies].map(r=>r[0]));
export function householdAssembly(id:string) {
  const row=rows.find(r=>r[0]===id);
  if(!row)throw new Error('未登録の家具 '+id);
  const b=new Assembly();
  row[6](b);
  return b;
}

export const householdStudies:Study[]=rows.map(([id,label,group,measure,mm,feature,make,joint])=>({
  id:'home:'+id,label,group,world:'home',measure,mm,feature,scale:WORLD_PER_MM,joint,
  build:()=>{const b=new Assembly();make(b);return {tri:b.finish()};},
}));
