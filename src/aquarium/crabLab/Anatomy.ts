import { CRAB_BONE, legBone, legTip, LEGACY_SHAPE, type CrabShape, type LegSpec } from '../crabModel';
import { bodyClawShape, crabBodyMesh } from '../CrabBodyGeometry';
import type { CrabDimensions } from '../AquaCrabBody';
import { Surface, tint, type Ring } from './Surface';
import { carapace } from './Carapace';
import type { Scan } from './Scan';

export type Species = 'sawagani'|'fiddler';
type Side = 1|-1;
type Leg = [number,number,number,number,number,number,number,number,number];
// 股の x,z / 長節 / 腕節＋前節 / 指節 / 曲げ / 接地 x,z / 膝の開き
const legs: Record<Species,Leg[]> = {
  sawagani:[
    [.207,.094,.216,.188,.126,.51,.509,.316,-.12],
    [.226,.04,.245,.209,.144,.59,.594,.112,.08],
    [.219,-.052,.239,.204,.14,.61,.565,-.145,-.07],
    [.175,-.121,.206,.17,.112,.58,.415,-.364,-.21]],
  fiddler:[
    [.211,.061,.214,.169,.12,.41,.503,.272,-.22],
    [.208,.007,.25,.184,.138,.53,.566,.087,.1],
    [.188,-.055,.258,.19,.135,.55,.521,-.159,-.08],
    [.14,-.106,.203,.149,.092,.48,.347,-.318,-.23]],
};

// 胸板の左右で基節が前から後ろへ弧を描く。最後の対は甲の後縁の内側。
const streamLegs: Leg[] = [
  [.194,.083,.225,.197,.124,.49,.532,.291,.22],
  [.209,.019,.25,.221,.141,.57,.612,.091,.12],
  [.194,-.052,.243,.21,.138,.6,.575,-.169,-.13],
  [.151,-.119,.209,.176,.109,.56,.43,-.353,-.32],
];

function leg(m:Surface,s:Side,i:number,l:LegSpec,f:boolean) {
  const root=f?0xae2717:0xe5ab76, joint=f?0x51242a:0x8a3a1c, band=f?0xc4845c:0xffdeaa;
  const main=f?(i<2?0x98251b:0x62272a):0xce6a30;
  const a=l.l1,b=l.a,{u,v}=legTip(l);
  const stream=!f&&!!m.scan;
  const w=(i===3?.82:1)*(f?.029:stream?.026:.021), d=f?.016:stream?.021:.018;
  m.bone=legBone(s,i,false);
  if(stream) {
    m.oval(0,0,0,.042,.031,.032,0xbc6842);
    m.oval(s*.034,.002,0,.026,.024,.021,0xdf9156);
  }
  function segment(rows:Ring[],patch:number) {
    for (const r of rows) r[0]*=s;
    m.sweep(rows,9,[0,0,1],false,patch);
  }
  segment([[-.026,0,0,w,w,joint],[.003,0,0,w*1.22,w,root],[.041,0,0,w*.82,d,band],
    [.048,0,0,w*.72,d*.8,joint],[a*.37,.003,0,w*1.1,d,root],
    [a*.71,.006,0,w*1.15,d,main],[a*.94,0,0,w*.86,d,main],[a,0,0,w*.68,d*.9,joint]],7+2*i);
  m.bone=legBone(s,i,true);
  segment([[-.009,0,0,w*.54,d*.78,band],[0,0,0,w*.84,d,main],[b*.23,.002,0,w*.86,d,main],
    [b*.32,0,0,w*.61,d*.8,joint],[b*.36,0,0,w*.55,d*.69,band],[b*.43,0,0,w*.69,d*.86,main],
    [b*.89,.003,0,w*.6,d*.75,f?0x503534:0xd07632],[b,0,0,w*.43,d*.66,joint]],8+2*i);
  segment([[b-.006,0,0,.009,.009,band],[b+.007,0,0,.014,.011,f?0xac7955:0xe69954],
    [b+(u-b)*.55,v*.36,0,.01,.008,f?0x755644:0xba6029],
    [b+(u-b)*.89,v*.8,0,.005,.005,0x773a1e],[u,v,0,.0015,.0015,0x301c1a]],33+2*i);
}

const chela = {
  streamR:{arm:.192,length:.31,hinge:.148,height:.038,width:.047,depth:.067},
  streamL:{arm:.164,length:.225,hinge:.112,height:.027,width:.033,depth:.045},
  display:{arm:.206,length:.556,hinge:.245,height:.062,width:.061,depth:.099},
  feeding:{arm:.139,length:.141,hinge:.056,height:.014,width:.02,depth:.023},
};
type Claw = typeof chela.display;

function claw(m:Surface,s:Side,c:Claw,f:boolean) {
  const {arm:a,hinge:p,height:h,width:w,depth:d,length:l}=c;
  const major=f&&s===-1, small=f&&s===1;
  const stream=!f&&!!m.scan;
  const red=f?0xca2917:0xe06319, dark=f?0x79211d:0x9b3713, light=f?0xff9069:0xffac45;
  const ivory=f?0xffebd6:0xffdc91,tip=small?0x57302a:0xfff4d8;
  m.bone=s===1?CRAB_BONE.armL:CRAB_BONE.armR;
  const r=small?.024:major?.053:w*.98;
  m.sweep([[0,0,-.023,r*.61,r*.65,dark],[0,0,.01,r,r,red],
    [s*.011,0,a*.43,r*.89,r*.86,light],[s*.013,0,a*.54,r*.65,r*.72,dark],
    [s*.01,0,a*.58,r*.74,r*.73,ivory],[s*.014,.006,a*.74,r*1.08,r*1.07,red],
    [s*.008,.009,a*.92,r*1.14,r,red],[0,0,a,r*.82,r*.8,dark]],12,undefined,false,m.bone);
  m.bone=s===1?CRAB_BONE.handL:CRAB_BONE.handR;
  // 大鋏は高い掌と長い弓形の指、小鋏は細い匙状にする。
  const rows:Ring[]=[
    [0,0,-p*.08,w*.46,d*.47,dark],[0,0,.05*p,w*.8,d*.75,red],
    [0,.06*d,.22*p,w*.96,d*.91,red],[0,.09*d,.49*p,w,d,major?0xec4528:red],
    [0,.06*d,.75*p,w*.92,d*.95,red],[0,0,.94*p,w*.78,d*.82,light],
    [0,-.05*d,p,w*.65,d*.7,major?0xf3977c:light],[0,-.29*d,p*1.08,w*.38,d*.37,ivory]
  ];
  // 指の付け根で掌が急に細くなる。断面を平行に保って内側の折り返しを防ぐ。
  m.sweep(rows,18,[0,1,0],true,m.bone);
  if(major&&!m.scan) {
    for(let j=-3;j<=3;j++) for(let i=0;i<12;i++){
      const jitter=Math.sin(i*37+j*18);
      const z=(.145+.066*i+.022*(j%2)+.013*jitter)*p, y=d*(j*.201+.06+.04*Math.cos(i+j*9));
      const x=w*Math.sqrt(1-(y/d-.06)**2-1.18*(z/p-.5)**2);
      const size=.0045+.0015*jitter;
      m.oval(s*(x-.001),y,z,size,size,size*1.18,tint(0xe86749,0xffc691,.5+.5*Math.cos(i*3+j)),6);
    }
  }
  if(!f&&m.scan) {
    // 掌の背稜と指の蝶番。指の接触面には張り出さない。
    m.sweep([[0,.74*d,.14*p,.004,.003,dark],[0,1.02*d,.48*p,.007,.005,light],
      [0,.91*d,.8*p,.005,.004,light],[0,.64*d,p,.003,.002,ivory]],8);
    m.oval(0,h,p,w*.55,d*.32,d*.3,0xc05f29);
  }
  const gap=l-p;
  const low=major?-.48*d:small?-.38*d:-.41*d;
  m.sweep([[0,-.32*d,p*.91,w*.47,d*.43,light],[0,low,p+.14*gap,w*.39,d*.29,ivory],
    [0,low,p+.42*gap,w*.31,d*.215,ivory],[0,low*.74,p+.73*gap,w*.23,d*.16,ivory],
    [0,-.136*d,l-.026*gap,w*.16,d*.112,tip],[0,-.061*d,l,w*.085,d*.065,tip]],12,undefined,stream,25+m.bone);
  for(const movable of [false,true]) {
    if(movable){
      m.bone=s===1?CRAB_BONE.fingerL:CRAB_BONE.fingerR;
      m.sweep([[0,0,-.092*gap,w*.31,d*.26,dark],[0,0,0,w*.52,d*.37,light],
        [0,.04*d,.09*gap,w*.48,d*.32,ivory],[0,.04*d,.32*gap,w*.41,d*.26,ivory],
        [0,-.064*d,.54*gap,w*.32,d*.2,ivory],[0,-.23*d,.78*gap,w*.25,d*.16,tip],
        [0,-h+.155*d,.964*gap,w*.145,d*.127,tip],[0,-h+.065*d,gap,w*.086,d*.065,tip]],12,undefined,stream,m.bone);
    }
    for(let j=0;j<(major?7:4);j++){
      const t=.19+j*(major?.085:.14);
      const y=movable?-(.14+.26*t*t)*d:low+d*(.22-.035*t);
      m.oval(0,y,(movable?0:p)+gap*t,w*.13,d*(j===1?.15:.085),gap*.035,0xe1a969,6);
    }
  }
}

export function anatomy(id:Species,d:CrabDimensions={},scan?:Scan) {
  const f=id==='fiddler', m=new Surface(scan);
  carapace(m,f);
  const stream=!f&&!!scan;
  const shape:CrabShape={
    streamGait:stream,
    ...LEGACY_SHAPE,bodyHeight:f?.206:stream?.19:.183, radius:.26,
    shoulder:f?[.159,-.026,.114]:stream?[.153,-.046,.137]:[.168,-.04,.154],
    mouthHinge:[.043,-.04,f?.156:.204],mouth:{x:.012,y:-.03,z0:f?.212:.26,dz:.036},
    palm:{L:1,R:1}, armYaw:stream?.29:.15,clawFold:f?.24:stream?-.09:-.44,idleOpen:stream?.105:.15,
    legs:(stream?streamLegs:legs[id]).map(([x,z,l1,a,b,bend,out,fwd,splay])=>({hip:[x,stream?-.068:-.041,z],l1,a,b,bend,splay,rest:{out,fwd}})),
  };
  const pair=f?{L:chela.feeding,R:chela.display}:{L:chela.streamL,R:chela.streamR};
  for(const s of [-1,1] as const){
    shape.legs.forEach((l,i)=>leg(m,s,i,l,f));
    claw(m,s,s===1?pair.L:pair.R,f);
  }
  // 左右で異なる指の支点を登録してから成長倍率を掛ける。
  const contact=(side:'L'|'R')=>{
    const c=pair[side];
    return {armLength:c.arm,fingerHinge:[0,c.height,c.hinge] as [number,number,number],
      pinchZ:c.length,gripLever:c.length-c.hinge,gripContact:c.depth*.07};
  };
  shape.claws={L:contact('L'),R:contact('R')};
  const grown=bodyClawShape(shape,d);
  const tri=crabBodyMesh(m.finish(),1,d);
  return {shape:grown,tri,uv:scan?.uv(tri.vertexCount)};
}
