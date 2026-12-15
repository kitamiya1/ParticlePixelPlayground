// 水換え中の用具。標本室・フィールドとも mm で組み、正面は +Z。
import type { Assembly, HouseholdRow } from './StudyHousehold';
import { WORLD_PER_MM as mm } from './AquaCreatureSize';
import { SERVICE_TANK } from './AquaField';
import { tankHardware, tankPanels } from './AquaTankPlacement';

const ink=0x263441, brass=0xd99041, mint=0x72c7bb, teal=0x187b80, ivory=0xf6e5bd;
const sides=[-1,1];

function serviceBox(b:Assembly) {
  // 底・背・天板、棚板。扉は左端の縦軸で外へ開く。
  for(const y of [0,286]) b.plate(0,y,0,440,14,268,teal);
  for(const s of sides) b.plate(213*s,14,0,14,272,268,mint);
  b.plate(0,14,-129,412,272,10,teal);
  b.plate(0,147,-4,412,11,240,ivory);
  for(const s of sides) {
    b.plate(208*s,14,137,14,272,14,ink);
    b.tube([-200,150+s*101,145],8,45,16,brass);
    b.plate(0,149+s*113,143,390,32,14,teal,true);
    b.plate(s*180,52,143,30,194,14,teal,true);
  }
  // すのこ扉。縦長の引き手は中空。
  for(let i=-5;i<=5;i++) b.plate(0,145+i*17,141,330,11,9,mint,true);
  for(const y of [112,188]) b.rod([152,y,144],[152,y,174],5,5,brass,1);
  b.rod([152,112,174],[152,188,174],7,7,brass,1);
}

function landingNet(b:Assembly) {
  // 横置きの網。袋が自重でつぶれている状態。縁の四角い針金と被覆した二本柄。
  for(const s of sides) {
    b.rod([-162,3,47*s],[-85,3,47*s],2.8,2.8,teal);
    b.rod([-85,3,47*s],[-60,3,2*s],2,2,teal);
    for(let x=-60;x<90;x+=50) b.rod([x,3,2*s],[x+50,3,2*s],1.8,1.8,ink);
    b.rod([148,4,3*s],[158,4,7*s],2,2,teal);
    b.rod([158,4,7*s],[163,4,0],2,2,teal);
  }
  for(const x of [-162,-85]) b.rod([x,3,-47],[x,3,47],2.8,2.8,teal);
  for(let x=-157;x<-85;x+=6) b.rod([x,2,-47],[x,2,47],1.3,1.3,ink);
  for(let z=-42;z<47;z+=6) b.rod([-162,2,z],[-85,2,z],1.3,1.3,ink);
  b.rod([82,6,0],[148,6,0],6,6,teal);
  for(let x=91;x<146;x+=8) b.rod([x,6,0],[x+1,6,0],6.5,6.5,mint);
  b.rod([-62,4,0],[-48,4,0],4,4,brass);
}

// 途中に手押し球を挟む蛇腹ホース。両端はストレーナー付き。折れ線は中心線。
// 原点は主槽側の吸い口。直線の継ぎ目にも同径の丸みを残す。
const hose=[
  [0,0],[-120,141],[-366,433],[-410,483],[-438,511],[-457,520],[-477,520],
  [-501,508],[-528,483],[-691,298],[-728,266],[-753,255],[-785,253],
  [-849,253],[-887,258],[-930,275],[-1063,347],[-1097,361],[-1116,361],
  [-1140,350],[-1164,327],[-1245,232],[-1350,102],
];
function siphon(b:Assembly) {
  // 砂を吸い込みにくい扁平なストレーナー。底に接する口から蛇腹まで一体の傾斜。
  b.solid([-1360,127,0],[49,50,29],2.8,(x,y,z)=>{
    const u=x+1408;
    return Math.max(-u,u-96,79-y,(y-81-u*.97)/1.394,(Math.abs(z)-28+Math.max(0,u-54)*.27)/1.036);
  },(x,y,z)=>Math.abs(z)>22?teal:x<-1356&&Math.abs(z)<17&&Math.floor(x/5)%2===0?ink:mint);
  for(let i=1;i<hose.length;i++) {
    const [x,y]=hose[i-1], [u,v]=hose[i];
    const bulb=i===13, collar=i===12||i===14, intake=i===1||i===hose.length-1;
    const r=bulb?28:collar?20:intake?18:16;
    const length=Math.hypot(u-x,v-y);
    b.rod([x,y,0],[u,v,0],r,r,(a,h,z)=>{
      const t=((a-x)*(u-x)+(h-y)*(v-y))/length;
      if(bulb)return Math.abs(z)<3?ivory:brass;
      if(collar)return ink;
      if(intake)return t%13<5 && Math.abs(z)>7?ink:mint;
      return (t+length)%12<4?teal:mint;
    });
  }
}

function canister(b:Assembly) {
  // 外部式の整備見本。ホースは外し、ふたを開けたときに積層ろ材が見える。
  b.tube([0,11,0],88,22,176,ink);
  b.tube([0,137,0],83,232,7,teal);
  for(let i=0;i<3;i++) {
    const y=57+i*74;
    b.tube([0,y,0],73,67,5,ivory);
    b.tube([0,y+20,0],69,15,138,i===2?ink:mint);
    for(let j=0;j<8;j++) {
      const a=j*Math.PI/4;
      b.tube([46*Math.cos(a),y+29,46*Math.sin(a)],9,9,4,brass);
    }
  }
  b.tube([0,265,0],89,24,178,ink,1);
  b.tube([0,286,0],80,18,160,teal,1);
  for(const s of sides) {
    b.block([s*83,240,0],[10,24,18],5,ink);
    b.tube([s*40,310,0],14,38,5,ink,1);
    b.tube([s*40,324,0],16,6,7,s===1?brass:mint,1);
    b.rod([s*42,290,47],[s*42,322,47],5,5,ivory,1);
  }
  b.rod([-42,322,47],[42,322,47],6,6,ivory,1);
}

function serviceTank(b:Assembly) {
  const {width,depth,height,glass,water,substrate}=SERVICE_TANK;
  const bounds={minX:-width/2,maxX:width/2,minZ:-depth/2,maxZ:depth/2,topY:height,floorY:0,waterY:water,glass};
  const {panels,lamp}=tankHardware(bounds,-14.3);
  for(const {box,material} of [...tankPanels(bounds),...panels,{box:lamp,material:'lamp'}]) {
    const {min:a,max:c}=box;
    const x=(a[0]+c[0])/2/mm, z=(a[2]+c[2])/2/mm, w=(c[0]-a[0])/mm, d=(c[2]-a[2])/mm;
    if(material==='glass') {
      // 標本の不透明シェーダーでは切り口と水線のみ示す。
      b.plate(x,height/mm-6,z,w,6,d,0xaeede0);
      b.plate(x,water/mm,z,w,4,d,mint);
    } else b.plate(x,a[1]/mm,z,w,(c[1]-a[1])/mm,d,material==='stand'?0x986249:ink);
  }
  b.plate(0,0,0,width/mm,substrate/mm,depth/mm,0xd1a576);
  b.plate(0,height/mm-.6,0,72,1,depth/mm-14,ivory);
}

// すすいだスポンジを縁に掛け、外側は収納の天板で受ける。原点はガラスの上端。
// 折れ目ごとの継ぎ目で足を取られないよう、断面を一つの距離関数で掃引する。
function filterMat(b:Assembly, main:boolean) {
  const drop=main?197.6:46.7, width=132, r=9;
  const path=main
    ? [[-215,r-drop],[-155,r-drop],[-134,-178],[-30,-2],[-18,8],[14,9],[28,2],[42,-21],[134,-382],[146,-470]]
    : [[-195,r-drop],[-136,r-drop],[-36,7],[-18,10],[16,10],[33,2],[48,-20],[125,-184],[138,-259]];
  const strips=path.slice(1).map(([x,y],i)=>{
    const [u,v]=path[i], dx=x-u, dy=y-v;
    return {u,v,dx,dy,len2:dx*dx+dy*dy};
  });
  const h=main?470:259;
  b.solid([0,-h/2,0],[230,h/2+22,70],5,(x,y,z)=>{
    if(!main)x=-x;
    let d=Infinity;
    for(const {u,v,dx,dy,len2} of strips) {
      const a=x-u,c=y-v,t=Math.min(1,Math.max(0,(a*dx+c*dy)/len2));
      d=Math.min(d,(a-t*dx)**2+(c-t*dy)**2);
    }
    // 天板に押しつけられた端は薄い。側面からも歩脚を掛けられる。
    const end=main?215:195;
    const thickness=1+Math.max(0,x+end)*.25;
    return Math.max(Math.sqrt(d)-r,Math.abs(z)-width/2,Math.min(y+drop-thickness,-end+75-x));
  },(x,y,z)=>{
    const side=Math.abs(z);
    if(side>60)return ink;
    if(side>48&&side<55)return ivory;
    const weave=Math.sin(z*.45)*Math.cos((x-y)*.37);
    return main?(weave>.26?0xf8b75b:0xcb7435):(weave>.26?0x8fd6cc:0x338e91);
  });
}

// 比較槽に沈めた素焼きのエビ筒。底の二本の間に細い一本を積む。軸は X。
function shrimpTubes(b:Assembly) {
  for(const [cy,cz,r] of [[27,-27,27],[27,27,27],[63,0,18]]) {
    b.solid([0,cy,cz],[65,r,r],2.1,(x,y,z)=>{
      const rho=Math.hypot(y-cy,z-cz);
      const rim=Math.abs(x)>58?1.5:0;
      return Math.max(Math.abs(x)-64,rho-r-rim,r-5-rho);
    },(x,y,z)=>{
      const rho=Math.hypot(y-cy,z-cz);
      if(rho<r-3)return 0x814230;
      if(Math.abs(x)>58)return 0xe3a66e;
      return Math.sin(1.3*x+.08*y+.12*z)>.4?0xb55e3e:0xc57950;
    });
  }
}

export const maintenanceStudies:HouseholdRow[]=[
  ['shrimpTubes','素焼きのエビ筒','飼育設備','長さ',128,'内径44 mmの下段と26 mmの上段。脱皮すると通れる穴が変わる。',shrimpTubes],
  ['mainMat','水切り中のろ過マット・主槽','飼育設備','幅',132,'橙の粗目スポンジ。濡れた端は主槽の内側。鋏が掛かる。',b=>filterMat(b,true)],
  ['rinseMat','水切り中のろ過マット・比較槽','飼育設備','幅',132,'青緑のスポンジ。棚に置いた端から比較槽の縁へ。',b=>filterMat(b,false)],
  ['serviceTank','淡水槽と四脚の水槽台','飼育設備','内幅',600,'水換え中の比較槽。ガラスは上端と水線を表示。脚と照明は実際の接触寸法。',serviceTank],
  ['siphon','水換え用の蛇腹ホース','飼育設備','外径',32,'両端の吸い口と、途中の橙色の手押し球。水換えの休止中。',siphon],
  ['landingNet','平置きの小型魚網','飼育設備','全長',330,'網目の透けた袋と二本の芯線。柄の後ろに吊り輪。',landingNet],
  ['serviceBox','水槽台下の道具箱','家具','幅',440,'すのこ扉の内側に一枚の棚板。取っ手の裏にも隙間がある。',serviceBox,
    {axis:'y',pivot:[-200,0,145],amount:-96,grip:[152,150,174],bar:{half:[0,38,0],radius:7},label:'左開き扉'}],
  ['canister','外部式フィルター','飼育設備','本体外径',166,'整備中の見本。ろ材かご三段と二つのホース口。ヘッドは上に取り外す。',canister,
    {axis:'lift',pivot:[0,0,0],amount:145,grip:[0,322,47],bar:{half:[42,0,0],radius:6},label:'ヘッド'}],
  ['spareRing','予備のろ材','飼育設備','外径',16,'空洞のある素焼きのリング。水換えの試作で一個ずつ運べる。',b=>b.tube([0,8,0],8,16,4,ivory)],
];
