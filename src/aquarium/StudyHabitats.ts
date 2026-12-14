import { buildCrabMesh } from './AquariumBuild';
import { oakLeaf, fern } from './StudyFoliage';
import { blend } from './StudySurface';
import { Assembly } from './StudyHousehold';
import { StudyParts, type Point } from './StudyParts';
import type { Study } from './StudyCatalog';
import { WORLD_PER_MM } from './AquaCreatureSize';

const body=0x344858, rubber=0x233440, pale=0xabc9c8, white=0xeceadb, sun=0xffb44b;
const tau=2*Math.PI;

function container(kind:string) {
  const b=new Assembly();
  habitatObject(kind,b);
  return b.finish();
}

export function habitatObject(kind:string,b:Assembly) {
  const slab=b.plate.bind(b);
  if(kind==='cube'||kind==='vivarium'){
    const glass=kind==='cube', w=glass?300:310, d=glass?300:195,h=glass?300:185;
    const tint=glass?0x90dcd4:body;
    slab(0,0,0,w,glass?6:16,d,tint);
    for(const s of [1,-1]){
      for(const j of [1,-1])slab(s*(w/2-3),5,j*(d/2-3),6,h-5,6,tint);
      slab(0,h-6,s*(d/2-3),w,6,6,tint);
      slab(s*(w/2-3),h-6,0,6,6,d,tint);
    }
    if(glass) {
      for(const s of [-1,1])slab(s*139,291,0,21,4,272,0xc2e8e6);
      slab(0,2,-146,282,6,6,white);
    } else {
      for(let j=-14;j<=14;j++)slab(j*10,h-6,0,2,3,d-12,pale);
      for(let j=-8;j<=8;j++)slab(0,h-6,j*10,w-12,3,2,pale);
      slab(0,h-18,d/2,49,14,8,sun);
    }
  }else if(kind==='rack'){
    for(const x of [-323,323])for(const z of [-168,168]) {
      slab(x,0,z,24,1050,24,body);
      for(let j=2;j<41;j++) slab(x,25*j,z+12,7,9,1,rubber);
    }
    for(const y of [68,548,1010]){
      slab(0,y,0,670,32,360,body);
      slab(0,y+30,0,620,9,310,0xa87145);
    }
  }else if(kind==='planter'){
    const c=0xba6941;
    slab(0,0,0,460,13,180,c);
    for(const s of [-1,1]){
      slab(s*225,12,0,10,133,180,c);
      slab(0,12,s*85,460,133,10,c);
      slab(0,135,s*90,478,12,16,0xe59769);
      slab(s*230,135,0,18,12,196,0xe59769);
    }
    slab(0,10,0,440,97,160,0x765240);
    for(let j=0;j<9;j++)slab(-190+j*47,103,32*Math.cos(j*9),18,9,11,0x9d775b);
  }else if(kind==='rail'){
    for(const x of [-88,88]){
      slab(x,0,0,8,34,18,body);
      slab(x,29,17,8,5,46,pale);
    }
    slab(0,31,35,200,12,38,body);
    for(let j=-8;j<=8;j++)slab(j*10,29,35,5,3,24,j%3?0xfff4ae:0xadf4f3);
    slab(88,34,54,12,6,2,0x7dd39f);
  }else if(kind==='console'){
    slab(0,0,0,270,46,193,white);
    slab(0,45,0,179,5,149,pale);
    slab(0,16,97,124,7,4,rubber);
    for(const x of [-101,101]) slab(x,13,96,24,12,6,0x825673);
    for(let i=0;i<17;i++)slab(110,12,i*9-79,51,2,4,rubber);
    slab(-107,46,39,22,4,22,0xce5e56);
  }else if(kind==='calendar'){
    slab(0,0,0,195,145,7,0x8a4840);
    slab(0,3,4,189,133,4,white);
    slab(0,77,6,183,55,2,0x80bbcf);
    slab(0,77,8,183,22,1,0x508da2);
    slab(43,99,8,24,22,1,0xf6d575);
    for(let j=0;j<31;j++)slab((j%7-3)*24,61-13*Math.floor(j/7),8,9,7,1,j%7?body:0xb44947);
    for(const x of [-63,0,63])slab(x,130,0,9,21,14,pale);
  }else if(kind==='pinboard'){
    slab(0,0,0,310,214,13,0x976644);
    slab(0,9,6,292,196,3,0xc38f60);
    for(const x of [-70,54]){
      slab(x,47+x/3,10,107,139,4,x<0?white:0xf6dfa2);
      slab(x,56+x/3,14,97,109,2,x<0?0x558c9a:0xf6dfa2);
      if(x<0){
        slab(x,49,16,97,43,2,0x315c5b);
        slab(x+18,97,16,19,19,2,sun);
      }else for(let j=0;j<6;j++)slab(x,110+j*11,16,76-j%3*12,2,1,0xb49474);
      slab(x,172+x/3,14,8,9,9,0xb64636);
    }
  } else equipment(kind,b);
}

function equipment(kind:string,b:StudyParts){
  switch(kind){
    case 'airPump':
      b.block([0,29,0],[56,20,61],15,body);
      b.block([0,49,0],[56,19,61],16,white);
      b.oval([0,65,0],[24,4,24],pale);
      b.oval([0,67,0],[13,4,13],body);
      b.rod([0,70,1],[0,70,10],1,1,white);
      for(let j=-3;j<=3;j++){
        const t=j*.42;
        b.rod([17*Math.sin(t),68,17*Math.cos(t)],[20*Math.sin(t),68,20*Math.cos(t)],.67,.53,body);
        b.block([j*8,29,-60],[2.1,6,1.8],.9,rubber);
      }
      for(const s of [-1,1]){
        b.rod([s*13,31,58],[s*13,31,74],3,2.5,pale);
        for(const j of [-1,1])b.oval([s*39,7,j*41],[10,7,10],rubber);
      }
      break;
    case 'fan':
      b.tube([0,19,0],24,23,3,body);
      b.block([0,18,-46],[24,12,25],4,body);
      b.tube([0,27,0],5,8,10,sun);
      for(let j=0;j<7;j++){
        const a=tau*j/7;
        b.rod([3*Math.cos(a),26,3*Math.sin(a)],[16*Math.cos(a+.37),26,16*Math.sin(a+.37)],2.8,4.3,0x7ce7e2,1);
      }
      for(const x of [-16,-8,0,8,16])b.rod([x,32,-20],[x,32,20],.94,.94,body);
      for(const z of [-62,-48])b.block([0,0,z],[13,13,4],2,rubber);
      break;
    case 'stone':
      b.tube([0,17,0],9,32,18,(x,y,z)=> Math.cos(y*5+x*2+z)>0?0x66abbf:0x4387a2);
      b.tube([0,34,0],9.5,4,19,white);
      b.tube([0,40,0],3,9,1.5,white);
      for(const y of [39,42])b.tube([0,y,0],3.5,1.2,1.2,pale);
      break;
    case 'filter':
      b.tube([0,9,0],45,17,90,body);
      for(let i=0;i<9;i++)b.tube([0,20+i*8,0],40,6,35,(x,y,z)=>Math.cos(2*x+3*z)*Math.sin(y*5-z)>.57?0x24252a:i%2?0x494751:0x393942);
      b.tube([0,79,0],12,132,3,pale);
      b.tube([0,92,0],15,11,7,rubber);
      b.tube([0,123,0],4,81,1.6,white);
      break;
    case 'net':
      for(const s of [-1,1]){
        b.rod([60*s,2,0],[60*s,98,0],2.5,2.5,body);
        b.rod([-60,50+s*48,0],[60,50+s*48,0],2.5,2.5,body);
        b.rod([s*27,99,0],[s*2,133,0],2.4,2.4,pale);
        for(let j=-4;j<=4;j++){
          b.rod([s*60,50+j*11,0],[s*33,50+j*7,-59],1.3,1.3,rubber);
          b.rod([j*14,50+s*48,0],[j*8,50+s*32,-59],1.3,1.3,rubber);
        }
      }
      for(let j=-4;j<=4;j++)b.rod([-34,j*7+50,-59],[34,j*7+50,-59],1.25,1.25,rubber);
      for(let j=-4;j<=4;j++)b.rod([j*8,18,-59],[j*8,82,-59],.94,.94,rubber);
      b.rod([0,129,0],[0,346,0],5,8,0x578d99);
      b.tube([0,342,0],9,13,18,0x88b5b3);
      break;
    case 'testVial':
      b.tube([0,34,0],9,68,2,0xa5cccc);
      b.tube([0,71,0],10,11,20,0x438d9a);
      for(let j=0;j<24;j++){
        const x=10*Math.cos(tau*j/24),z=10*Math.sin(tau*j/24);
        b.rod([x,67,z],[x,75,z],.53,.53,0x6aa7ad);
      }
      for(let j=0;j<6;j++)b.rod([-5,12+8*j,8],[j%2?3:0,12+8*j,8],.69,.69,body);
      break;
    case 'suction':
      b.tube([0,3,0],14,4,3,0x708790);
      b.oval([0,5,0],[13,4,13],0x809ca1);
      for(const s of [-1,1])b.rod([0,8,0],[s*5,17,0],3,2,0x9eb6bc);
      break;
    case 'valve':
      for(const s of [-1,1])b.rod([0,0,0],[s*19,0,0],4,3,pale);
      for(const s of [-1,1])for(const x of [11,15])b.rod([s*x,0,0],[s*(x+1.5),0,0],4.17,3.43,white);
      b.tube([0,3,0],7,17,14,body);
      b.rod([0,13,-9],[0,13,9],3,3,0xe56849);
      break;
    case 'hose':
      for(let i=0;i<36;i++){
        const pt=(j:number):Point=>[Math.cos(tau*j/18)*63,j*.48,Math.sin(tau*j/18)*63];
        b.rod(pt(i),pt(i+1),4,4,0x679d93);
      }
      b.rod([63,17,0],[63,17,72],4,4,0x679d93);
      break;
  }
}

// 伸び始め・成株と収穫後を同じ形状から生成する。根元を原点に固定。
type PlantKind='grass'|'rhizome'|'alga'|'fern'|'mangrove'|'leaf';
export function planted(kind:PlantKind, stage=1, hue=0) {
  return plantAssembly(kind,stage,hue).finish();
}
export function plantAssembly(kind:PlantKind, stage=1, hue=0, previous=false) {
  const b=new Assembly();
  const size=Math.min(1,Math.max(.24,stage));
  if(!previous&&kind==='leaf')oakLeaf(b);
  else if(!previous&&kind==='fern')fern(b,size);
  else if(kind==='grass') {
    for(let j=0;j<5;j++){
      const x=16*(j-2), z=Math.sin(j*9)*11;
      if(j>0)b.rod([x-16,0,Math.sin((j-1)*9)*11],[x,0,z],1.1,1.1,0x899255);
      for(let k=-1;k<=1;k++)b.rod([x,0,z],[x+k*4,-size*(5+2*k),z+2],.47,.2,0xb3a379);
      for(let i=0;i<8;i++){
        const a=tau*i/8,h=size*(29+10*Math.cos(i*21+j*5));
        const mid:Point=[x+2*Math.cos(a),h*.59,z+1.7*Math.sin(a)];
        const blade=(_x:number,y:number)=>blend(0x567534,hue>0?0xc5dc5a:i%3?0x88c24d:0xbad662,y/h);
        b.rod([x,0,z],mid,.86,.63,blade);
        b.rod(mid,[x+9*Math.cos(a),h,z+8*Math.sin(a)],.63,.24,blade);
      }
    }
  } else if(kind==='rhizome'){
    b.rod([-31,4,0],[31,6,0],4.4,4.2,0x536840);
    for(let j=0;j<Math.ceil(10*size);j++){
      const x=-27+6*j,s=j%2?1:-1,y=(24+9*Math.cos(j*37))*size;
      b.rod([x,4,0],[x-4,0,s*13],1.65,.8,0xd1b491);
      b.rod([x,5,0],[x,y,s*11],1.32,1.26,0x729256);
      b.solid([x,y+5,s*35],[11,12,26],1.1,(u,v,w)=>{
        const t=(s*w-35)/25;
        return (Math.hypot((u-x)/(9.7+1.15*Math.cos(12*t)),(v-y-5-5*t-1.67*Math.sin(t*7))/2,t)-1)*3;
      },(u,v,w)=>{
        const d=Math.abs(u-x),vein=Math.cos((w*s-.76*d)*1.2);
        return blend(hue>0?0x285259:0x194931,hue>0?0x86aaa5:0x83aa65,
          d<.78?.94:.28+.12*Math.sin(w*.43)+.31*Math.max(0,vein)**5+.014*(v-y));
      });
    }
  } else if(kind==='alga'){
    for(let j=0;j<3;j++){
      const k=j-1,h=(j===1?100:72)*size;
      b.solid([k*29,h/2,0],[45,h/2+3,23],1.95,(x,y,z)=>{
        const t=y/h;
        const u=x-k*t*48-6*Math.sin(t*8),v=z-9*Math.cos(t*9+j*5)-4*Math.sin(x*.18);
        return Math.max(Math.abs(v)-2.9,(Math.hypot(u/(19+14*t),2*t-1)-1)*10,4-Math.hypot(u+4,y-55));
      },(x,y)=>blend(0x1f693d,0x9cd65a,.2+.48*y/h+.15*Math.sin(.22*x+.07*y)+.09*Math.cos(x*.61-y*.31)));
    }
  }else if(kind==='fern'||kind==='leaf'){
    const count=kind==='leaf'?1:6;
    for(let j=0;j<count;j++){
      const a=tau*j/count, dx=Math.cos(a),dz=Math.sin(a);
      const stem=(t:number):Point=>[dx*t*size*(count===1?94:145),count===1?11*Math.sin(t*3):size*(250*t-147*t*t),dz*t*size*145];
      for(let i=1;i<=12;i++){
        const t=i/12, p=stem(t);
        b.rod(stem((i-1)/12),p,1.7,1.35,count===1?0xdfa35b:0x68994c);
        if(i<3)continue;
        const len=size*(6+14*Math.sin(Math.PI*t));
        for(const s of [-1,1]){
          const color=count===1?(i%4?0xb76b34:0xc7823a):(i%2?0x508542:0x739e3c);
          b.rod(p,[p[0]+dx*8-dz*len*s,p[1]+(count===1?2:8),p[2]+dz*8+dx*len*s],count===1?5.5:3.6,2.25,color);
        }
      }
    }
  }else {
    const bark=(x:number,y:number,z:number)=>blend(0x483427,0xa77c58,.36+.22*Math.sin(x*1.5+z*.74+.1*y)+.17*Math.cos(z*2.1-.045*y)+y*.001);
    b.rod([0,63,0],[0,201,0],22,12,bark);
    for(let i=0;i<8;i++){
      const a=tau*i/8, x=Math.cos(a),z=Math.sin(a);
      const joint:Point=[68*x,86+22*Math.sin(i*37),68*z];
      b.rod([0,110+i*9,0],joint,11,8,bark);
      b.rod(joint,[111*x,0,111*z],8,4,bark);
      b.rod(joint,[84*x-38*z,0,84*z+38*x],6,3,bark);
    }
  }
  if(kind==='fern'||kind==='grass') for(const part of b.parts) part.cell*=1.28;
  return b;
}

type Prototype = [string,string,string,number,string,()=>ReturnType<typeof buildCrabMesh>,Study['motion']?,Study['habitat']?];
function rows(group:Study['group'],list:Prototype[]) {
  return list.map(([id,label,measure,mm,feature,shape,motion,habitat]):Study=>({
    id:'home:'+id,world:'home',label,measure,mm,group,feature,motion,habitat,scale:WORLD_PER_MM,
    build:()=>({tri:shape()}),
  }));
}
function tool(id:string) {
  return ()=>{const b=new StudyParts();equipment(id,b);return buildCrabMesh(b.parts);};
}
export const habitatStudies=[
  ...rows('植物',[
    ['grass','ショートヘアーグラス','草丈',39,'細い葉が走出枝で絨毯のように広がる。',()=>planted('grass'),undefined,['fresh']],
    ['rhizome','ブセファランドラ','葉長',50,'這う根茎に波打つ青緑の葉。',()=>planted('rhizome'),undefined,['fresh']],
    ['alga','アナアオサ','高さ',100,'ちぢれた緑色の薄い葉状体と小さな穴。',()=>planted('alga'),undefined,['marine']],
    ['fern','タマシダ','葉の広がり',290,'弧を描く葉軸の両側に小葉が並ぶ。',()=>planted('fern')],
    ['leaf','落ち葉','葉の長さ',100,'コナラを参考にした枯れ葉。側脈の先の鋸歯、縁の欠けと反り、裏面の退色。',()=>planted('leaf')],
    ['mangrove','マングローブ風の根','切り出した高さ',210,'幹から何本もの支柱根が伸び、小さな生き物が潜れる。',()=>planted('mangrove'),undefined,['brackish']],
  ]),
  ...rows('飼育設備',[
    ['cube','小型水槽の枠','幅',300,'角の継ぎ目と蓋受け。透明面は省略。',()=>container('cube')],
    ['vivarium','小動物用ケース','幅',310,'網蓋と前の留め具。透明面は省略。',()=>container('vivarium')],
    ['rack','二段水槽台','高さ',1050,'穴のある金属支柱と木製の敷板。',()=>container('rack')],
    ['rail','水槽用ライト','幅',200,'左右の脚と二色の光源。',()=>container('rail')],
    ['airPump','エアーポンプ','本体幅',112,'二つの吐出口と防振用の脚。',tool('airPump')],
    ['fan','冷却ファン','奥行',95,'保護桟の下で七枚の羽根が回る。',tool('fan'),'fan'],
    ['stone','エアーストーン','直径',18,'細かな粒を焼き固めた円柱と差し込み口。',tool('stone')],
    ['filter','スポンジフィルター','台座の幅',90,'積み重なるろ材と中央の揚水管。',tool('filter')],
    ['net','魚網','枠の幅',125,'深さのある網袋を太い糸で表現。',tool('net')],
    ['testVial','水質測定管','高さ',77,'側面に目盛りを刻んだふた付きの小管。',tool('testVial')],
    ['suction','吸盤とホルダー','直径',28,'チューブを挟む二本の爪。',tool('suction')],
    ['valve','調整コック','全長',38,'赤いつまみと両端の継ぎ手。',tool('valve')],
    ['hose','巻いたホース','巻き径',134,'二周させたホースと引き出した先端。',tool('hose')],
  ]),
  ...rows('生活用品',[
    ['planter','角型プランター','内側の長さ',440,'土と広い縁のあるベランダ用の鉢。',()=>container('planter')],
    ['calendar','卓上カレンダー','幅',195,'海辺の日の出と升目の暦。',()=>container('calendar')],
    ['console','家庭用ゲーム機','幅',270,'赤い電源と二つの端子がある古い機器。',()=>container('console')],
    ['pinboard','写真と置き手紙','幅',310,'夕暮れの写真と手書きの紙を留めた板。',()=>container('pinboard')],
  ]),
];
