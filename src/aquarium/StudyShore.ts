import { filament, blend } from './StudySurface';
import { buildCrabMesh } from './AquariumBuild';
import { StudyParts, type Point } from './StudyParts';
import type { Study } from './StudyCatalog';
import { STUDY_SCALE, sizeRatio } from './AquaCreatureSize';

const tau = 2*Math.PI, ink=0x162637, ivory=0xfff6d6;
const radial = (angle:number,r:number,y:number):Point=>[Math.sin(angle)*r,y,Math.cos(angle)*r];

function star(b:StudyParts) {
  // 腕の中間にも組織が続く。五角形の面がとぎれないよう輪郭を一つの距離場にまとめる。
  b.solid([0,7,0],[60,12,60],1.5,(x,y,z)=>{
    const a=Math.atan2(x,z), r=Math.hypot(x,z);
    const edge=39+21*Math.pow(.5+.5*Math.cos(5*a),2);
    return (Math.hypot(r/edge,(y-6)/11)-1)*14;
  },(x,y,z)=>{
    if(y<4) return 0xf3d4a4;
    const n=Math.cos(x*.52+Math.sin(z)) + Math.sin(z*.69);
    return n>1.31 ? 0xf4774a : n<-.36 ? 0x355e89 : 0x508ead;
  });
  for(let i=0;i<5;i++) for(let j=1;j<=5;j++) {
    const a=tau*i/5, r=9*j;
    b.oval(radial(a+.04*Math.sin(j*2),r,5.9+11*Math.sqrt(1-(r/60)**2)),[2.3,1.5,2.1],j%3 ? 0xe6683c : 0xffae5b);
  }
}

function urchin(b:StudyParts) {
  b.oval([0,19,0],[32,20,32],(x,_y,z)=>Math.sin(Math.atan2(z,x)*10)>.3?0x67517e:0x392c51);
  for(let j=0;j<6;j++) {
    const pitch=(j-.65)*.31;
    const count=Math.round(26*Math.cos(pitch));
    for(let i=0;i<count;i++) {
      const a=tau*i/count+j*.23, length=(i+j)%3===1?21:11;
      const from=radial(a,30*Math.cos(pitch),19+18*Math.sin(pitch));
      const to=radial(a+.032,(31+length)*Math.cos(pitch),19+(20+length)*Math.sin(pitch));
      b.rod(from,to,2.1,.54,(_x,y)=>y>to[1]-2?0x876499:length>12?0x44325e:0x644374);
    }
  }
}

function anemone(b:StudyParts) {
  b.rod([0,3.6,0],[0,10,0],6.8,6,0xb52e29);
  b.oval([0,12,0],[7.8,2.2,7.8],0xda3322);
  b.oval([0,14,0],[2.1,1.1,1.3],0xffb566);
  for(let i=0;i<42;i++) {
    const a=tau*i/16+i*.04, r=7.3-i*.12, h=16+2.5*Math.cos(i*4.7);
    const elbow=radial(a+.11,r*1.57,h);
    b.rod(radial(a,r,12),elbow,.87,.72,0xe2492d);
    b.rod(elbow,radial(a-.08,r*1.92,h+3),.74,.35,i%3?0xff8252:0xffb374,1+i%2);
  }
}

function clam(b:StudyParts) {
  for(const s of [-1,1]) {
    b.oval([0,0,3.9*s],[20,13,5.9],(x,y,z)=>{
      const a=Math.atan2(x,y-17);
      const ring=Math.hypot(x*.67,y-14);
      if(y>9)return 0x9b6e58;
      return Math.cos(75*a+ring*.27)+Math.cos(ring*5)>1.13?0x876249:
        Math.cos(17*a+2*Math.sin(ring*.77))>.33?0xb69a75:Math.abs(z)>7?0xf2dcb3:0xe6c086;
    });
    b.rod([-5,11,0],[3,10,s*2],2,2.2,0x99725e);
  }
  b.rod([-14,-1,0],[11,-1,0],3,4,0xc68155);
}

// 正面は +X。魚体の長さを1とし、尾柄を原点から 0.24 後ろに置く。
function reefFish(b:StudyParts,style:'clown'|'tetra'|'clock') {
  const clown=style==='clown', gear=style==='clock';
  const h=clown?.21:gear?.24:.125, w=clown?.123:.09;
  const paint=(x:number,y:number,z:number)=>{
    if(gear)return y<-.09?0xebc77e:Math.cos(x*51)>.96?0xbb8250:0x398689;
    if(!clown)return y>.035?0x497992:y>-.011?0x59ecff:y<-.069?0xf9ceb1:0xdb3236;
    const d=Math.min(Math.abs(x-.212-y*.23),Math.abs(x+.015+Math.max(0,y)*.34-.023*Math.cos(y*19)),Math.abs(x+.258));
    return d<.039?0xfff8db:d<.059||Math.abs(z)<.028&&y>.17?ink:0xff791b;
  };
  b.oval([.045,0,0],[.386,h,w],paint);
  b.oval([.341,-.018,0],[.112,h*.55,w*.72],clown?0xff8a21:gear?0xd38c48:0xdd7455);
  b.rod([.433,-.033,-w*.35],[.433,-.033,w*.35],.009,.009,ink);
  b.oval([-.204,.001,0],[.166,h*.49,w*.49],paint);
  b.oval([.008,h*.85,0],[.198,.075,.025],paint);
  const fin=gear?0xdda652:clown?0xff7619:0xd09883;
  for (const s of [-1,1]) {
    b.oval([.325,.037,s*w*.64],[.05,.046,.021],gear?0xffd574:ivory);
    b.oval([.33,.037,s*(w*.64+.014)],[.035,.035,.02],ink);
    b.oval([.338,.051,s*(w*.64+.03)],[.009,.009,.007],ivory);
    b.rod([.13,-.026,w*.83*s],[.017,-.086,w*1.48*s],.022,.048,fin);
    if(gear) {
      b.oval([-.064,0,w*s],[.126,.126,.027],0xe4ab54);
      b.oval([-.064,0,(w+.02)*s],[.086,.086,.02],ink);
      for(let j=0;j<6;j++) {
        const a=tau*j/6;
        b.rod([-.064,0,(w+.042)*s],[-.064+.085*Math.sin(a),.085*Math.cos(a),(w+.042)*s],.012,.009,0xffc14c);
      }
    }
    const tip:Point=[-.457,s*(clown?.045:.097),0];
    b.rod([-.292,0,0],tip,.045,.049,fin,1);
    b.oval([-.424,s*(clown?.051:.085),0],[.104,.089,.02],(x,y)=>clown&&(x<-.502||Math.abs(y)>.11)?ink:fin,1);
  }
}

function axolotl(b:StudyParts) {
  const skin=0xf6cfb9,rose=0xd6495a;
  b.rod([.26,0,0],[-.19,0,0],.086,.054,skin);
  b.oval([.32,.016,0],[.164,.095,.145],skin);
  b.rod([-.18,0,0],[-.5,.01,0],.056,.012,skin,1);
  b.oval([-.271,.01,0],[.235,.098,.016],0xf0b7ac,1);
  for(const s of [-1,1]) {
    b.oval([.385,.07,.106*s],[.024,.024,.022],ink);
    b.oval([.392,.082,.12*s],[.007,.007,.008],ivory);
    b.rod([.48,-.004,0],[.458,.002,.076*s],.006,.005,rose);
    for(let i=0;i<3;i++){
      const z=.118+.054*i, y=.199-.055*i;
      const stem:Point=[.152-i*.03,y,s*z];
      b.rod([.246,.028,s*.09],stem,.023,.013,rose);
      for(let j=1;j<=4;j++) {
        const f=.32+j*.16, a=.246+(stem[0]-.246)*f, h=.028+f*(y-.028), d=s*(.09+(z-.09)*f);
        b.rod([a,h,d],[a-.038,h+.025,d-.018*s],.009,.006,0xf7767a);
        b.rod([a,h,d],[a+.027,h+.015,d+.023*s],.009,.006,0xff8c8e);
      }
    }
    for(const x of [-.119,.166]){
      const direction=x>0?1:-1;
      const end:Point=[x+.028*direction,-.088,.152*s];
      b.rod([x,0,.05*s],[x-.029,-.03,.124*s],.03,.024,skin);
      b.rod([x-.029,-.03,.124*s],end,.026,.019,skin);
      const n=x>0?4:5;
      for(let j=0;j<n;j++)b.rod(end,[end[0]+direction*.034,-.092,end[2]+(j-(n-1)/2)*.018],.009,.005,0xf08f87);
    }
  }
}

function woodlouse(b:StudyParts,flat=false) {
  for(let j=0;j<11;j++) {
    const x=5-j*1.025,r=2.96*Math.sqrt(1-(x/6)**2);
    const h=r*(flat?.42:.73);
    b.solid([x,1.2,0],[1.16,h+.34,r+.18],.183,(u,y,z)=>{
      const arch=Math.hypot(z/r,(y-1.2)/h);
      return Math.max((Math.hypot((u-x-.22*arch)/1.14,arch)-1)*h,.52-y);
    },(u,y,z)=>flat
      ? Math.abs(z)>r*.81?0xb9a48a:Math.cos(z*7+u*4)>.61?0x857866:0x5c5c5a
      : u>x+.51?blend(0x656771,0xb3ada0,.5+.32*Math.sin(9*z)):y<1?0x444559:
      Math.abs(Math.abs(z)-1.15)<.28&&j%2===1?0xe9c676:j%2?0x626476:0x505569);
  }
  for(const s of [-1,1]){
    b.oval([5.34,1.65,1.35*s],[.3,.31,.25],ink);
    b.rod([5.5,1.56,.62*s],[6.7,2,1.73*s],.148,.114,0x7c7677);
    b.rod([6.7,2,1.73*s],[7.9,.52,s*2.48],.118,.078,0x55586b);
    if(flat)b.rod([-5.2,1.03,s*.91],[-6.96,.84,s*1.55],.24,.084,0x9e876b);
    for(let j=0;j<7;j++){
      const x=3.48-1.11*j;
      const bone=1+(j+(s>0?1:0))%2;
      b.rod([x,1.08,s*1.47],[x+.17,.68,s*2.72],.21,.15,0xd1b691,bone);
      const direction=j>3?-1:1;
      filament(b.mb,t=>[x+.17+direction*t*.43,.68-t*.99,s*(2.72+.51*t)],4,.165,.09,()=>0xb19883,bone);
      filament(b.mb,t=>[x+.17+direction*(.43+t*.37),-.31-.18*t,s*(3.23+.29*t)],3,.1,.046,()=>0x966c45,bone);
    }
  }
}

type Species = [keyof typeof STUDY_SCALE,string,string,string,Study['habitat'],(b:StudyParts)=>void,Study['motion']?];
const studies: Species[]=[
  ['sowbug','ワラジムシ','体長','低い背中と尾端の二つの突起。ダンゴムシと並べて観察できる。',[],b=>woodlouse(b,true),'scuttle'],
  ['star','イトマキヒトデ','腕長','切れ込みの浅い五本の腕に、橙色の小さな突起。',['marine'],star],
  ['urchin','キタムラサキウニ','殻径','上下に平たい殻から、長短二種類の棘がのびる。',['marine'],urchin],
  ['anemone','ウメボシイソギンチャク','開いた直径','赤い円柱の先、口の周りに何重にも並んだ触手。',['marine'],anemone,'fringe'],
  ['clam','アサリ','殻長','放射状の筋に細い成長線が重なる、厚みのある二枚貝。',['brackish','marine'],clam],
  ['clown','カクレクマノミ','全長','白い帯が三本。中央の帯は背中側が前に張り出す。',['marine'],b=>reefFish(b,'clown'),'paddle'],
  ['tetra','カージナルテトラ','体長','青い光沢の下に、目の後ろまで続く赤い帯。',['fresh'],b=>reefFish(b,'tetra'),'paddle'],
  ['axolotl','ウーパールーパー','全長','頭の後ろの三対の外鰓と、尾を囲むひれ。',['fresh'],axolotl,'paddle'],
  ['woodlouse','オカダンゴムシ','体長','背中は節が重なったよろい。七対の脚が交互に動く。',[],woodlouse,'scuttle'],
  ['clockfish','時刻魚','全長','水の流れで発条を巻き、時計の歯車を運ぶ。',undefined,b=>reefFish(b,'clock'),'paddle'],
];

export const shoreStudies=studies.map(([id,label,measure,feature,habitat,draw,motion]):Study=>{
  const world=habitat?'home':'pc';
  return {id:world+':'+id,label,measure,mm:STUDY_SCALE[id].mm,feature,habitat,motion,world,group:'生き物',scale:sizeRatio(STUDY_SCALE[id]),
    school:id==='clown'?1:id==='tetra'?3:undefined,
    build:()=>{const b=new StudyParts();draw(b);return {tri:buildCrabMesh(b.parts,b.mb)};}};
});
