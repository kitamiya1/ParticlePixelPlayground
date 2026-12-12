// 室内と園芸の生き物。長さの違うものでも歩脚・体節の動きを既存の単位で共有する。
import type { Study } from './StudyCatalog';
import { WORLD_PER_MM } from './AquaCreatureSize';
import { buildCrabMesh } from './AquariumBuild';
import { StudyParts, type Point } from './StudyParts';

const ink=0x151a21, cream=0xffedc4, honey=0xe6a642, brown=0x744331;
const sides=[-1,1];

function gecko(b:StudyParts) {
  const skin=(x:number,y:number,z:number)=>{
    const m=Math.cos(.54*x-.15*y+1.72*Math.sin(.4*z))*Math.cos(.45*y+.31*z);
    return y<12?cream:m>.43?0x462d24:m>.241?0xf8c650:honey;
  };
  b.oval([7,21,0],[48,17,21],skin);
  b.rod([34,22,0],[54,26,0],14,12,skin);
  b.oval([65,27,0],[24,15,22],skin);
  b.oval([76,21,0],[15,8,16],skin);
  b.oval([75,17,0],[16,5,16],cream);
  // 尾は根元から先にかけて太くなってから細くなる。
  const tail=(x:number,y:number)=>Math.cos(x*.39+y*.043)>.39?0x604039:cream;
  b.rod([-29,20,0],[-56,16,4],10,14,tail);
  b.rod([-56,16,4],[-81,14,14],14,13,tail);
  b.rod([-81,14,14],[-115,12,18],13,6,tail);
  b.rod([-115,12,18],[-130,14,10],6,1,tail);
  for(const s of sides) {
    b.oval([71,33,s*18],[7.5,7.6,5.9],0xd49042);
    b.oval([72,33,s*23],[2.1,6.8,1.6],ink);
    b.oval([73,36,s*24],[1.2,1.45,1],cream);
    b.oval([85,26,s*10.5],[1.6,1.1,1.3],ink);
    for(const front of sides){
      const bone=s===front?1:2;
      const hip:Point=[front*27+5,18,12*s];
      const knee:Point=[front*13,18,32*s],foot:Point=[front*27+6,4,39*s];
      b.rod(hip,knee,8,6.8,skin,bone);
      b.rod(knee,foot,6.8,4,skin,bone);
      for(let j=-2;j<=2;j++){
        const a=j*.52;
        b.rod(foot,[foot[0]+10*Math.sin(a)+4,2,(39+10*Math.cos(a))*s],1.56,1.08,cream,bone);
      }
    }
  }
}

function earthworm(b:StudyParts){
  // 一つの節の形の中にも細い縞。中ほどよりも前に環帯を付ける。
  for(let j=0;j<20;j++){
    const x=47.5-j*5,z=9*Math.sin(j*.43);
    const r=j===0||j===19?1.94:j===5||j===6?3.86:3.04;
    const next=9*Math.sin((j+1)*.43);
    b.rod([x,3.6,z],[x-5,3.6,next],r,r,(u,y)=>j===5||j===6?0xd68a72:
      Math.cos(u*4.9+.17*y)>.51?0xffb47d:y>4?0x923342:0xb94246,j+1);
  }
}

function snail(b:StudyParts) {
  b.rod([-25,3,0],[15,4,0],2,6,0xb8874e);
  b.rod([13,4,0],[23,11,0],6.1,4.2,0xb4925a);
  b.oval([-3,18,0],[16.5,15.7,11],(x,y,z)=>{
    const band=Math.hypot(x+3,y-18)+1.4*Math.atan2(y-18,x+3)+.08*z;
    return Math.cos(band*1.24)>.46?brown:cream;
  });
  for(const s of sides) {
    const bone=s<0?1:2;
    b.rod([22,12,s*2],[29,24,s*7],1.1,.72,brown,bone);
    b.oval([29,24,s*7],[1.5,1.65,1.54],ink,bone);
    b.rod([25,11,s*1],[31,13,s*4],.82,.45,honey,bone);
  }
}

function millipede(b:StudyParts){
  const line=(j:number)=>7*Math.sin(j*.352);
  for(let j=0;j<20;j++){
    const x=48-5*j, z=line(j),bone=j+1;
    b.oval([x,6,z],[3.9,4.84,6.5],(u,y,w)=>Math.abs(w-z)>5?0xeec17f:
      u>x+1?0x7e4736:y<4?0xb27353:0x38343c,bone);
    if(j>0&&j<19)for(const s of sides)for(const dx of j<=3?[0]:[-1.24,1.24]){
      b.rod([x+dx,4,z+s*3.69],[x+dx-.87,.51,z+s*7.7],.94,.54,0xf1b177,bone);
    }
  }
  for(const s of sides)b.rod([49,5,4*s],[56,5,7*s],.94,.46,brown,1);
}

function mantid(b:StudyParts){
  const leaf=0x72af43, stem=0xabcd5a, dark=0x456938;
  b.rod([-42,12,0],[3,19,0],4,8,stem);
  b.rod([2,19,0],[24,41,0],4.6,3.1,leaf);
  b.oval([27,44,0],[6,5.6,9.3],stem);
  for(const s of sides) {
    b.rod([-41,17,s],[1,24,s*4],1,5.44,leaf);
    b.rod([-34,19,s*.75],[1,29,s*3],.45,.77,stem);
    b.oval([28,46,7*s],[3.345,3.76,3.4],0xc0d86f);
    b.oval([29.9,46,9.65*s],[.8,.89,.81],ink);
    b.rod([28,47,3*s],[41,64,12*s],.59,.28,0x749945);
    const bone=s<0?1:2;
    b.rod([20,36,s*2],[35,24,s*8],2.1,1.5,stem,bone);
    b.rod([35,24,s*8],[48,40,s*10],3.2,1.6,leaf,bone);
    b.rod([48,40,10*s],[41,25,s*11],1.4,.48,stem,bone);
    for(let k=0;k<5;k++)b.rod([37+2*k,26+2*k,9*s],[40+2*k,25+2*k,10*s],.48,.31,dark,bone);
    for(let j=0;j<2;j++){
      const a:Point=[7-j*14,17,3*s], knee:Point=[4-22*j,23,s*17], foot:Point=[10-j*33,1,23*s];
      b.rod(a,knee,1.86,1.16,leaf,j+1);
      b.rod(knee,foot,1.2,.64,dark,j+1);
      b.rod(foot,[foot[0]-6,.7,foot[2]+s*2],.68,.4,stem,j+1);
    }
  }
}

function cricket(b:StudyParts,roach:boolean) {
  b.oval([-7,10,0],[20,roach?5.47:9,roach?10.6:8],(x,y,z)=>y>11&&Math.cos(z*3.8+x*.17)>.81?brown:0x3b2625);
  b.oval([8,10,0],[10,roach?6:8,9],roach?0x221a20:0x4b2b22);
  b.oval([17,10,0],[roach?5:8,roach?4:9,roach?5:8],ink);
  if(!roach)b.rod([22,14,-4],[22,14,4],1,1,cream);
  for(const s of sides){
    b.oval([19,12,6*s],[2.67,3.38,2.73],0x23141a);
    b.rod([18,13,3*s],[39,roach?14:31,s*14],.91,.65,brown);
    b.rod([39,roach?14:31,14*s],[57,roach?19:35,26*s],.66,.37,ink);
    b.rod([-23,9,s*4],[-32,13,s*9],1.26,.45,brown);
    if(roach&&s>0)b.rod([-26,10,0],[-3,15,0],.63,.8,0x744233);
    for(let j=0;j<3;j++){
      const rear=!roach&&j===2, bone=1+(j+Number(s>0))%2;
      const hip:Point=[12-8*j,9,s*4],knee:Point=[16-13*j,rear?26:10,s*14];
      const foot:Point=[20-(rear?25:20)*j,1,20*s];
      b.rod(hip,knee,rear?4.7:1.48,rear?2.59:1.16,brown,bone);
      b.rod(knee,foot,1.48,.91,ink,bone);
      b.rod(foot,[foot[0]+(j===0?5:-6),.54,23*s],.86,.55,brown,bone);
    }
  }
}

function fly(b:StudyParts,mosquito:boolean) {
  const black=0x282531, wing=0x9ebdc0;
  const stripe=(x:number,y:number,z:number)=>Math.cos(.56*x+.36*y+.29*Math.abs(z))>.72?cream:black;
  if(mosquito){
    b.rod([2,18,0],[-35,25,0],3.66,2.24,stripe);
    b.oval([8,18,0],[7.65,7,5],(x,y,z)=>y>20&&Math.abs(z)<1?cream:black);
    b.oval([17,19,0],[4,4.1,4.2],black);
    b.rod([18,19,0],[48,9,0],.94,.46,ink);
  }else{
    b.oval([-12,15,0],[15,11,11],(x,y)=>Math.cos(.72*x+y*.13)>.79?ink:0x68604e);
    b.oval([4,18,0],[12,13,12],(x,y,z)=>Math.sin(z*1.06)>.06?0x777d78:0x353338);
    b.oval([18,17,0],[8,9,9],ink);
    b.rod([21,15,0],[23,6,0],2,1.4,brown);
  }
  for(const s of sides){
    const bone=s<0?1:2;
    if(mosquito){
      b.rod([18,20,2*s],[30,23,6*s],.61,.33,ink);
      b.oval([18,20,3*s],[2.5,2.3,1.8],0x532532);
    }else{
      b.oval([21,20,s*5.9],[7,8.4,5],0x972d29);
      b.oval([25,23,s*9],[1.21,1.59,1.19],0xf89266);
    }
    const tip=mosquito?32:40;
    b.rod([2,20,s*4],[-22,24,tip*s],1.8,mosquito?3.5:6.5,wing,bone);
    b.rod([1,21,4*s],[-19,27,tip*s],.91,.57,0xdcdabb,bone);
    for(let j=0;j<3;j++){
      const knee:Point=[17-j*16,mosquito?23:12,(mosquito?23:16)*s], foot:Point=[24-j*27,1,s*(mosquito?38:22)];
      const paint=mosquito?stripe:ink;
      b.rod([11-j*4,13,3*s],knee,1.24,.84,paint);
      b.rod(knee,foot,.91,.68,paint);
      b.rod(foot,[foot[0]+(j===0?5:-5),0,foot[2]+s*3],.7,.41,paint);
    }
  }
}

type Row=[string,string,string,number,number,string,(b:StudyParts)=>void,Study['motion']];
const land:Row[]=[
  ['gecko','ヒョウモントカゲモドキ','全長',220,221,'斑紋のある背と太い尾。指は前後とも五本。',gecko,'stride'],
  ['earthworm','シマミミズ','体長',100,104,'赤い体節の間の淡い縞。前寄りに環帯がある。',earthworm,'ripple'],
  ['landSnail','ミスジマイマイ','殻径',33,33,'殻に巻く褐色の筋。長い一対の触角の先には眼。',snail,'fringe'],
  ['millipede','ヤケヤスデ','体長',20,103,'両脇の縁が黄白色。胴の中央の節に二対ずつ脚が並ぶ。',millipede,'ripple'],
  ['mantid','オオカマキリ','体長',80,79,'緑色の型。大きな複眼と体の前で折り畳んだ前脚。',mantid,'stride'],
  ['cricket','エンマコオロギ','体長',30,52,'太い後脚と頭の淡い帯。長い触角を伸ばしている。',b=>cricket(b,false),'stride'],
  ['fly','イエバエ','体長',7,55,'胸の黒い筋、赤い複眼、ひと対の翅。',b=>fly(b,false),'hover'],
  ['mosquito','ヒトスジシマカ','体長',5,58,'背の白い線と長い脚に浮かぶ白い節。',b=>fly(b,true),'hover'],
  ['roach','クロゴキブリ','体長',34,49,'つやのある黒褐色で、長い触角と扁平な体。',b=>cricket(b,true),'stride'],
];
export const landStudies=land.map(([id,label,measure,mm,model,feature,make,motion]):Study=>({
  id:'home:'+id,world:'home',group:'生き物',label,mm,measure,feature,habitat:[],motion,scale:WORLD_PER_MM*mm/model,
  build:()=>{const b=new StudyParts();make(b);return {tri:buildCrabMesh(b.parts)};},
}));
