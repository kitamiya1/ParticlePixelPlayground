// 水域・飼育室・室内の候補。座標は mm。個体ごとに表示する時だけ形状を生成する。
import { walkingLeg, feeler } from './StudyInsect';
import { blend, filament, sheet } from './StudySurface';
import type { Study } from './StudyCatalog';
import { StudyParts, type Point } from './StudyParts';
import { buildCrabMesh } from './AquariumBuild';
import { STUDY_SCALE, sizeRatio } from './AquaCreatureSize';

const dark=0x152134, ivory=0xffefd3;
const tau=2*Math.PI, sides=[-1,1];
const point=(angle:number,r:number,y:number):Point=>[Math.cos(angle)*r,y,Math.sin(angle)*r];

function octopus(b:StudyParts){
  const skin=(x:number,y:number,z:number)=>Math.sin(.14*x+Math.sin(.32*z))+.65*Math.cos(.19*y+.33*z)>1.1?0xf3ad7d:
    Math.cos(.066*x+.14*y)*Math.cos(.092*z)>.28?0x973d39:0xb4553c;
  b.oval([-39,123,0],[88,94,79],skin);
  b.oval([26,83,0],[68,62,78],skin);
  b.oval([0,41,0],[103,33,94],skin);
  for(const s of sides){
    b.oval([57,111,s*49],[34,37,29],skin);
    b.oval([73,115,s*61],[23,22,18],0xfbc366);
    b.oval([85,117,s*71],[17,5,9],dark);
    b.oval([90,120,s*75],[6,3,4],ivory);
  }
  for(let j=0;j<8;j++){
    const a=tau*(j+.15)/8;
    let prev=point(a,51,46);
    for(let k=0;k<9;k++){
      const f=(k+1)/9,turn=a+.36*Math.sin(4.2*f+j*.55);
      const tip=point(turn,89+212*Math.sin(f*1.95),23+32*f**4*(1+.89*Math.sin(j*9)));
      const r=33-29*f;
      b.rod(prev,tip,r+3.8,r,skin,j+1);
      if(k>1&&k<8) for(const s of sides){
        const u=tip[0]+s*r*.43*Math.sin(turn),v=tip[2]-s*r*.43*Math.cos(turn);
        b.oval([u,tip[1]-.81*r,v],[.42*r,.27*r,.42*r],0xf9b595,j+1);
      }
      prev=tip;
    }
  }
}

function moray(b:StudyParts){
  const spot=(x:number,y:number,z:number)=>{
    const a=Math.sin(x*.104+1.2*Math.cos(z*.13)),d=Math.cos(y*.13+z*.047);
    return y<-24?0xd6b77b:Math.abs(a+d)<.36?0xf7c96a:a*d>.32?0x423336:0x785237;
  };
  for(let i=0;i<14;i++){
    const f=i/14,x=-i*45,h=54-43*f*f,z=64*Math.sin(i*.55)*Math.min(1,i*.48);
    const next=64*Math.sin((i+1)*.55)*Math.min(1,(i+1)*.48);
    b.rod([x,0,z],[x-45,0,next],h,h-3,spot,i+1);
    b.rod([x,h*.91,z],[x-45,h*.88,next],h*.32,h*.3,0x93643a,i+1);
  }
  b.oval([35,7,0],[77,48,47],spot);
  b.rod([55,12,0],[139,13,0],31,22,spot);
  b.rod([52,-22,0],[138,-30,0],24,12,0xd39a62);
  for(const s of sides) {
    b.oval([86,25,28*s],[11,11,8],0xf6c953);
    b.oval([88,26,s*33],[7,7,5],dark);
    for(let i=0;i<6;i++)b.rod([86+i*10,-8,s*15],[88+i*10,-16,s*15],3,.7,ivory);
  }
}

function mantis(b:StudyParts,coastal=false){
  const paint=(x:number,y:number,z:number)=>coastal?0x97887d:Math.cos(x*2+y+z*1.3)>.59?0x286664:0x4db766;
  for(let j=0;j<7;j++){
    const x=12-j*10,h=(coastal?12:14)-j*.68;
    b.oval([x,15,0],[10,h,h+1],(_x,y)=>coastal?y<11?ivory:0xb4a99a:y<11?0xc77c45:j%2?0x478b49:0x5ab85e);
    b.oval([x-5,15,0],[5,h+1,h+1.6],coastal?0x826f6b:0x256b5a);
  }
  b.oval([27,18,0],[25,19,17],paint);
  for(const s of sides){
    for(let i=0;i<3;i++){
      const z=s*(i*6+4);
      b.oval([-61,13,z],[15-i*2,4,6],(x)=>coastal?x<-65?0x814c76:0xb18979:x<-65?0x217eae:x<-58?0xff7336:0x40b878);
      const p:Point=[23-i*10,3,s*(23+i)];
      b.rod([25-i*10,13,s*11],p,2.9,2.3,coastal?0xb68a67:0xe89732);
      b.rod(p,[p[0]+5,0,p[2]+6*s],2.4,1.1,coastal?ivory:0x306c9b);
    }
    if(coastal){
      b.rod([39,22,s*8],[56,32,s*13],3.9,3,ivory);
      b.oval([57,32,s*13],[6,5.7,7.4],(_x,y)=>Math.abs(y-32)<1.6?dark:0xb6a78a);
      b.rod([38,18,s*11],[62,7,s*17],5.1,3.2,0xa98e72);
      b.rod([62,7,s*17],[43,4,s*18],3.4,1.1,ivory);
      for(let j=0;j<5;j++)b.rod([46+j*3,5,s*18],[44+j*3,8,s*18],.93,.54,0xd8af90);
      b.rod([43,24,s*6],[78,34,s*31],1.1,.8,ivory,1+(s>0?1:0));
      continue;
    }
    b.rod([37,25,s*6],[51,39,s*12],5,4,0xdf8227);
    b.oval([53,40,s*13],[8,7,9],(_x,y,z)=>Math.abs(y-40)<1.5?dark:Math.abs(z)>17?0x77c8d5:0x45aba9);
    b.rod([39,20,s*14],[52,6,s*22],5.3,4,0x24558c);
    b.rod([52,6,s*22],[63,23,s*19],5,6,0xf07845);
    b.oval([63,24,s*19],[8,7.2,6.1],0xe73e36);
    b.rod([39,24,s*8],[72,32,s*34],1.1,.7,0xffaf49,1+(s>0?1:0));
    b.oval([37,23,s*26],[12,2.3,8],0x278fbb);
  }
}

function turtle(b:StudyParts){
  const golden=0xc59b55;
  b.oval([0,28,0],[63,19,45],0x49423a);
  b.solid([0,39,0],[65,33,47],2,(x,y,z)=>Math.max((Math.hypot(x/65,(y-31)/36,z/47)-1)*38,25-y),
    (x,_y,z)=>{
      const keel=Math.abs(z);
      const border=Math.sin(x*.28+(keel>14?1.2:0));
      return keel<2?0xffcb6b:Math.abs(border)<.15||Math.abs(keel-14)<1.5||Math.abs(keel-33)<1.2?0x563d31:
        border>0?0xb68447:0x986431;
    });
  b.rod([41,21,0],[76,27,0],13,10,0x786844);
  b.oval([79,27,0],[17,12,14],golden);
  b.rod([-49,19,0],[-109,4,4],9,1.6,0x65513b);
  for(const s of sides) {
    b.oval([85,31,s*11],[4,4,3],dark);
    for(const j of sides){
      const to:Point=[45*j,7,50*s];
      b.rod([j*33,22,s*28],to,11,8,0x574538);
      for(let i=0;i<(j>0?5:4);i++)b.rod([to[0]+3*i-5,6,to[2]],[to[0]+3*i-1,2,s*60],1.55,.61,0xd6ac62);
    }
  }
}

function tadpole(b:StudyParts){
  const spot=(x:number,y:number,z:number)=>Math.cos(2*x+y-2*z)>.64?0x352e27:0x6b6042;
  b.oval([0,0,0],[10,6,7],spot);
  b.rod([-5,0,0],[-39,0,0],4,.5,spot,1);
  sheet(b.mb,28,10,(t,u)=>[-4-35*t,u*(.34+6*Math.sin(Math.PI*t)**.66),.31*Math.sin(5*t)*u],.37,
    (t,u)=>blend(0x865c38,0xd3b985,.23+.44*Math.abs(u)+.18*Math.cos(51*t+4*u)),1);
  for(const s of sides)b.oval([4.5,3.8,4.6*s],[1.7,1.9,1.8],(_x,y)=>y>5.3?ivory:dark);
}

// 昆虫・クモは体長50を基準にする。脚は交互に持ち上げ、接地の比較用に色を分ける。
function bug(b:StudyParts,kind:'stag'|'beetle'|'ant'|'spider'){
  const spider=kind==='spider',ant=kind==='ant',stag=kind==='stag';
  const hull=ant?0x32303a:spider?0x302d3a:stag?0x783c2c:0x543126;
  const leg=ant?0x482f29:spider?0x554342:0x48261f;
  const count=spider?4:3;
  for(let i=0;i<count;i++){
    const x=(ant?10:13)-i*(spider?5:ant?5:7),reach=(i-(count-1)/2)*(spider?9:12);
    for(const s of sides){
      const bone=1+(i+Number(s>0))%2;
      const h=ant?1.25:spider?2.9:1.92;
      const knee:Point=[x-reach*.72,ant?15:13,s*(spider?20:18)];
      const ankle:Point=[x-reach,1.5,26*s];
      walkingLeg(b,[x,8,s*(ant?2:7)],knee,ankle,[ankle[0]+(i===0?5:-5),.45,s*29],h,leg,bone,spider);
    }
  }
  if(spider){
    b.oval([-12,11,0],[14,10,10],(x,_y,z)=>x> -6||Math.abs(x+17)<2&&Math.abs(Math.abs(z)-4)<1.5?ivory:hull);
    b.oval([11,12,0],[14,12,13],x=>x<3?ivory:hull);
    for(const s of sides){
      for(const [x,y,z,r] of [[23,16,4.5,4.5],[20,16,10,2.5],[15,19,10,1.4],[9,20,10,1.9]]){
        b.oval([x,y,s*z],[r,r,r],(_x,v,w)=>v>y+r*.35&&Math.abs(w-s*z)<r*.27?ivory:0x121421);
      }
      b.rod([19,8,7*s],[27,9,6*s],2.6,3.2,ivory);
      b.rod([20,9,2.4*s],[24,5,2.8*s],2.2,1.55,0x43302c);
      b.rod([24,5,2.8*s],[23,3,.85*s],1.1,.19,0x231a22);
      for(let j=0;j<32;j++){
        const a=j*2.4,u=Math.sin(j*13.2)*.77,v=Math.sqrt(1-u*u);
        filament(b.mb,t=>[11+14*u-1.26*t,12+(11.8+t)*v*Math.sin(a),s*(12.8+t)*v*Math.cos(a)],2,.18,.03,()=>j%4?0x817460:ivory);
      }
    }
    return;
  }
  if(ant){
    b.oval([-14,12,0],[11,8,8],(x,y,z)=>blend(0x17151b,0x756458,.08+.16*Math.sin(.68*x)+.54*Math.max(0,Math.cos(.96*x-y*.09+.012*z*z))**8));
    b.rod([-5,9,0],[5,9,0],2,2,leg);
    b.oval([-3.8,10,0],[1.4,3.65,3.3],0x231c20);
    b.oval([5,9,0],[9,6,5],hull);
    b.oval([18,11,0],[7,8,7],hull);
  }else{
    for(const s of sides){
      b.solid([-9,11,6.8*s],[16,11,7],.69,(x,y,z)=>Math.max(.13-s*z,
        10*(Math.hypot((x+9)/16,(y-11)/11,z/14)-1)+.19*Math.sin(z*3+.09*x)),
        (x,y,z)=>Math.abs(z)<.58?dark:blend(hull,0xb57448,.08+.14*Math.cos(3*z+.09*x)+.17*Math.sin(x*.86)*Math.sin(y*1.9)));
    }
    b.oval([9,11,0],[10,12,13],hull);
    b.oval([19,9,0],[6,7,10],hull);
    if(!stag) {
      b.rod([19,11,0],[33,21,0],3.8,2.6,leg);
      b.rod([33,21,0],[42,24,0],2.7,2.3,leg);
      b.rod([12,20,0],[24,27,0],4,1.8,leg);
      for(const s of sides){
        b.rod([42,24,0],[48,26,s*6],2.5,1.9,leg);
        for(const j of sides)b.rod([48,26,s*6],[52,27,s*6+2.9*j],1.9,1,leg);
        b.rod([24,27,0],[27,26,s*3],1.9,1.1,leg);
      }
    }
  }
  for(const s of sides){
    b.oval([20,12,(ant?6:9)*s],[2,2,1.6],dark);
    const joint:Point=[ant?30:26,ant?22:14,s*14];
    feeler(b,[21,13,s*4],joint,[ant?44:30,ant?16:15,s*19],.9);
    if(!ant)for(let k=0;k<3;k++)b.rod([28+k,14.6,s*(16+k)],[27+k,16.3,s*(18+k)],.62,.47,leg);
    if(stag){
      b.rod([21,10,s*6],[32,13,s*11],3.4,2.5,0x783a23);
      b.rod([32,13,s*11],[42,11,8*s],2.56,1.92,0x682f1d);
      b.rod([42,11,8*s],[48,7,s*2],2,.85,leg);
      for(let i=0;i<4;i++)b.rod([32+i*2.5,13-i*.5,(11-.61*i)*s],[34+i*2.5,11,(i?6:3.5)*s],1.3,.36,leg);
    }
    if(ant){
      b.rod([23,9,4*s],[27,7,2.4*s],1.74,1,leg);
      b.rod([27,7,2.4*s],[28,7,.2*s],1,.29,0x863f25);
      b.rod([23,7,2.8*s],[26,5,4.6*s],.46,.21,0x875333);
    }
  }
}

function centipede(b:StudyParts){
  const joint=(i:number)=>4*Math.sin(.36*i);
  for(let j=0;j<21;j++){
    const x=49-j*5.2,z=joint(j);
    b.oval([x,5,z],[4.28,3.4,6],(u,y)=>u>x+2?0x845139:y<4?0xc4803d:j%2?0x273446:0x3c4052,j+1);
    for(const s of sides){
      const knee:Point=[x-2,3,z+9*s];
      b.rod([x,4,z+4*s],knee,1.18,1.08,0xd5792f,j+1);
      const rear=j===20;
      const ankle:Point=[x-(rear?11:4.4),rear?4:1,z+(rear?12:10.7)*s];
      b.rod(knee,ankle,1.08,.73,0xe99635,j+1);
      b.rod(ankle,[x-(rear?17:7),rear?5:.31,z+(rear?13:11.42)*s],.73,.31,0xffbf46,j+1);
    }
  }
  b.oval([55,5,0],[6.4,4.5,7.5],0xb93722,1);
  for(const s of sides){
    b.oval([58,7,s*5.5],[1.1,1.08,.87],dark,1);
    feeler(b,[59,6,3*s],[66,8,7*s],[76,8,14*s],1,1);
  }
}

function ancient(b:StudyParts,trilobite:boolean){
  if(trilobite){
    b.oval([19,4,0],[11,7,19],0xad7752);
    for(const s of sides) {
      b.rod([19,4,15*s],[5,1,21*s],4,1,0x99634c);
      b.oval([21,9,11*s],[4,3,2.4],0x442e33);
    }
    for(let i=0;i<12;i++){
      const x=12-i*3.5,w=17-.06*i*i;
      b.oval([x,4,0],[3,4,w],i%2?0x9b6c46:0xb27a4d);
      b.oval([x,7,0],[2.85,4.6,w*.38],i%2?0xd49a54:0xc48342);
    }
  }else{
    b.oval([180,7,0],[68,51,70],0xde8b49);
    for(let i=0;i<11;i++){
      const x=117-34*i,w=72-i*4;
      b.oval([x,4,0],[40,32-i*1.7,w],i%2?0xd47a43:0xec9343);
      for(const s of sides) b.rod([x,0,s*w*.52],[x-42,0,s*w*1.93],19,7,0x58aab3,i+1);
    }
    for(const s of sides) {
      b.rod([-224,0,0],[-278,11,s*64],23,9,0xd88f50);
      b.rod([204,19,s*43],[231,38,s*81],10,9,0x7d5135);
      b.oval([231,38,s*81],[21,20,18],(_x,y)=>y>52?0xbbe9cb:dark);
      let from:Point=[218,-12,s*37];
      for(let j=0;j<7;j++){
        const to:Point=[218+15*j,-24-37*Math.sin(j*.53),s*(38+4*Math.sin(j))];
        b.rod(from,to,14-j,13-j,0xb45735);
        b.rod(to,[to[0]-8,to[1]-13,s*27],4.5,1.8,0xf4c878);
        from=to;
      }
    }
  }
}

type Row=[keyof typeof STUDY_SCALE,string,string,string,Study['habitat'],(b:StudyParts)=>void,Study['motion']?];
const animals:Row[]=[
  ['octopus','マダコ','伸ばした全長','八本の腕を曲げ、内側に二列の吸盤がのぞく。',['marine'],octopus,'curl'],
  ['moray','ウツボ','全長','岩陰から姿を見せる細長い体。帯と網目が重なる。',['marine'],moray,'eel'],
  ['mantis','モンハナシャコ','体長','突き出した複眼と鮮やかな脚、尾扇。',['marine'],mantis,'fringe'],
  ['coastalMantis','シャコ','体長','灰褐色の腹節と櫛のような捕脚、扇状の尾。',['marine'],b=>mantis(b,true),'fringe'],
  ['turtle','ニホンイシガメ','背甲長','甲の中央を通る隆起と細長い尾。通常生物の候補。',['fresh'],turtle],
  ['tadpole','トウキョウダルマガエルの幼生','全長','水中を進むオタマジャクシ。半透明の尾びれを淡い色で表現。',['fresh'],tadpole,'flick'],
  ['centipede','トビズムカデ','体長','赤い頭から尾へ、二十一対の脚に波が伝わる。',[],centipede,'ripple'],
  ['beetle','カブトムシ','角を除いた長さ','太い角の先は二度枝分かれする。',[],b=>bug(b,'beetle'),'stride'],
  ['stag','ノコギリクワガタ','大顎を含む長さ','赤褐色の体と、弧を描く左右の大顎。',[],b=>bug(b,'stag'),'stride'],
  ['ant','クロオオアリ','体長','細くくびれた腰と長く折れ曲がった触角。',[],b=>bug(b,'ant'),'stride'],
  ['spider','アダンソンハエトリ','体長','大きな前の眼と白い触肢が目印。雄の姿。',[],b=>bug(b,'spider'),'stride'],
  ['radiodont','アノマロカリス','全長','左右のひれを順に動かす古代生物のイメージ。',undefined,b=>ancient(b,false),'flap'],
  ['trilobite','三葉虫','全長','盛り上がった中央の軸が尾まで続く。復元色は想像。',undefined,b=>ancient(b,true)],
];

export const creatures=animals.map(([id,label,measure,feature,habitat,draw,motion]):Study=>{
  const world=habitat?'home':'pc';
  return {id:world+':'+id,label,measure,mm:STUDY_SCALE[id].mm,feature,habitat,motion,world,group:'生き物',
    scale:sizeRatio(STUDY_SCALE[id]),build:()=>{
      const b=new StudyParts();draw(b);
      if(b.parts.length>90)for(const p of b.parts)p.cell*=1.28;
      return {tri:buildCrabMesh(b.parts,b.mb)};
    }};
});
