// 単位 mm。長い薄板と配線は輪郭を直接描き、同じ寸法で接触面を作る。
import { cord, type Assembly, type HouseholdRow } from './StudyHousehold';
import { bytes, type Point } from './StudyParts';

const black=0x26323d, ash=0x475965, steel=0x9bacb8, milk=0xede5cc,
  teal=0x29787d, orange=0xeb8152, blue=0x5081ab, wood=0xa96743;
const sides=[-1,1];

function headphones(b:Assembly) {
  // 横に寝かせたヘッドバンド。内側クッションは中央がくぼんだ楕円環。
  const arc=(r:number)=>Array.from({length:29},(_,i):Point=>{
    const a=Math.PI*i/28;
    return [r*Math.cos(a),49,-79*Math.sin(a)];
  });
  for(const y of [42,56])cord(b,5,black,arc(83).map(([x,,z])=>[x,y,z]));
  cord(b,8,ash,arc(76).slice(4,25));
  for(const s of sides){
    b.plate(s*83,43,12,6,12,32,steel);
    b.block([s*83,49,38],[8,11,17],6,black);
    b.oval([s*72,49,65],[19,47,37],ash);
    b.oval([s*85,49,65],[9,36,28],black);
    b.oval([s*58,49,65],[6,35,25],black);
    b.solid([s*53,49,65],[12,49,40],3,(x,y,z)=>
      Math.hypot(x-s*53,Math.hypot((y-49)*.77,z-65)-28)-10,0x4f4a47);
    b.plate(s*90,44,80,2,10,6,s>0?orange:blue);
  }
}

function printer(b:Assembly) {
  // 単柱式 FDM。床、Z の送りねじ、横桁、ヘッドを別々の形にする。
  b.block([0,26,0],[157,25,155],9,milk);
  for(const s of sides){
    for(const t of sides)b.plate(125*s,0,120*t,24,8,23,black);
    b.plate(s*51,51,0,19,12,273,ash);
    b.plate(s*51,63,0,8,4,273,steel);
  }
  b.plate(0,68,0,190,10,190,black);
  b.plate(0,78,0,184,2,184,0xb99e6d);
  b.plate(126,48,-18,40,292,52,ash);
  b.plate(126,55,9,14,271,4,black);
  b.rod([126,60,12],[126,327,12],4,4,steel);
  for(let i=0;i<25;i++)b.plate(126,72+i*10,16,9,2,1,ash);
  b.plate(126,337,-18,47,12,56,milk);
  b.block([126,236,-12],[29,28,38],6,milk);
  b.plate(4,216,17,286,34,24,steel);
  b.plate(3,230,30,283,6,3,black);
  b.plate(-143,214,18,15,38,29,ash);
  b.block([-29,223,36],[30,33,21],7,milk);
  b.oval([-29,223,57],[20,20,4],black);
  for(let j=-3;j<=3;j++)b.plate(-29+j*5,207,62,2,32,2,ash);
  b.rod([-29,189,36],[-29,174,36],8,2,0xc69044);
  cord(b,3,teal,[[-29,256,36],[-22,294,35],[16,325,28],[67,332,26],[108,317,18],[128,295,7],[133,263,0]]);
  b.plate(96,18,156,80,29,4,black);
  b.plate(93,22,159,63,21,2,blue);
  b.plate(128,24,159,5,6,2,orange);
  for(let i=0;i<11;i++)b.plate(-122+7*i,16,155,3,20,2,ash);
}

function mousePad(b:Assembly) {
  b.plate(0,0,0,230,2,200,black);
  b.plate(0,2,0,226,1,196,teal);
  for(const s of sides){
    cord(b,1.3,ash,[[-114,2,s*99],[114,2,s*99]]);
    cord(b,1.3,ash,[[s*114,2,-99],[s*114,2,99]]);
  }
  for(let i=0;i<3;i++)b.plate(84+5*i,3,85,3,.2,5+4*i,milk);
}

function magazine(b:Assembly) {
  b.plate(0,0,0,210,6,297,milk);
  for(let i=0;i<4;i++)b.plate(0,1+i,0,210.4,.15,297.2,steel);
  b.plate(0,6,0,210,1,297,teal);
  b.plate(-103,0,0,5,7,297,black);
  b.plate(0,7,-101,178,.3,39,milk);
  for(let i=0;i<7;i++)b.plate(-75+i*24,7.3,-101,16,.2,i%2?19:25,teal);
  b.plate(0,7,5,184,.4,151,blue);
  b.oval([-5,7.5,5],[52,1,28],orange);
  b.oval([53,7.5,5],[14,1,22],orange);
  b.oval([-40,8.5,0],[5,1,5],black);
  for(let i=0;i<4;i++)b.plate(-24,7,96+i*10,131-6*i,.5,4,milk);
  b.plate(67,7,112,42,.6,34,orange);
}

function curtain(b:Assembly) {
  // 十山のひだを二重の曲面にする。裾と上の帯は縫い返し。
  const count=160, bands=[0,13,86,...Array.from({length:17},(_,i)=>160+i*101),1895,1960,2000], tau=2*Math.PI;
  const depth=(x:number,y:number)=>{
    const f=1-y/2000;
    return (31+3*f)*Math.cos(x*tau/100+f*(.59*Math.sin(x*.018+f*4)+.3*Math.sin(y*.007)));
  };
  for(const side of sides) {
    for(let i=0;i<=count;i++){
      const x=1000*i/count-500;
      for(let j=0;j<bands.length;j++){
        const y=bands[j],slope=(depth(x-1,y)-depth(x+1,y))/2;
        const rise=(depth(x,y-1)-depth(x,y+1))/2;
        const length=Math.hypot(1,slope,rise);
        const shade=j===0||j===bands.length-1?0x6a8c92:j===1||j===bands.length-2?0x7d9ea5:0x98b6ba;
        const k=b.mb.vertex(x,bands[j],depth(x,y)+side*2,side*slope/length,side*rise/length,side/length,...bytes(shade),1,.12);
        if(i&&j) {
          const u=k-bands.length;
          b.mb.triByNormals(u-1,u,k);
          b.mb.triByNormals(u-1,k,k-1);
        }
      }
    }
  }
  b.panels.push({box:{min:[-500,0,-36],max:[500,2000,36]},bone:0,sdf:(x,y,z)=>
    Math.max(Math.abs(x)-500,Math.abs(y-1000)-1000,(Math.abs(z-depth(x,y))-2)/2.4)});
  b.plate(0,2022,-22,1020,12,18,steel);
  for(let j=-5;j<=5;j++)b.plate(j*96,1981,-22,8,42,6,milk);
}

function blind(b:Assembly) {
  b.plate(0,981,0,1200,30,36,ash);
  for(let i=0;i<45;i++){
    b.plate(0,21+i*21,0,1190,1.5,25,milk);
    b.plate(0,20+i*21,12,1190,2,1,steel);
  }
  for(const x of [-490,0,490])for(const s of sides)b.plate(x,8,13*s,4,981,2,steel);
  b.plate(0,0,0,1194,13,28,ash);
  cord(b,2,milk,[[566,995,18],[566,309,18],[572,293,18],[581,309,18],[581,995,18]]);
  b.rod([572,288,18],[572,320,18],6,6,wood);
}

function baseboard(b:Assembly) {
  b.plate(0,0,0,1000,56,9,wood);
  b.plate(0,56,-1,1000,4,7,0xc68858);
  b.plate(0,49,5,1000,2,1,0x693e2c);
  b.plate(0,0,6,1000,6,5,0x623b2b);
}
export const interiorStudies:HouseholdRow[]=[
  ['headphones','ヘッドホン','PC・電子機器','外幅',188,'弓形のバンド、長さ調整部、内側がくぼんだイヤーパッド。',headphones],
  ['mousePad','マウスパッド','PC・電子機器','幅',230,'布張りの表、滑り止めの裏と縁の縫製。',mousePad],
  ['printer3d','卓上3Dプリンター','PC・電子機器','本体幅',314,'片持ちの横桁、送りねじ、造形台、ノズルと配線。動作なし。',printer],
  ['magazine','観賞魚の雑誌','生活用品','長辺',297,'A4判。魚を描いた表紙と綴じた背。',magazine],
  ['drape','ひだ付きカーテン','建具・内装','布丈',2000,'十山のドレープと上下の縫い返し、レール。開閉なし。',curtain],
  ['blind','横型ブラインド','建具・内装','幅',1200,'25 mm幅の羽根と昇降コード。開閉なし。',blind],
  ['baseboard','木目調の巾木','建具・内装','高さ',60,'上端の段と見切り溝、床側の軟質部。',baseboard],
];
