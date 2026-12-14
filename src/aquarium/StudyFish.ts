// 観賞魚・底生魚の比較。口から尾までを概ね 1、尾柄の回転軸を x=-.24 にそろえる。
import { buildCrabMesh } from './AquariumBuild';
import { STUDY_SCALE, sizeRatio } from './AquaCreatureSize';
import type { Habitat } from './AquaPopulation';
import type { Study } from './StudyCatalog';
import { sheet, blend, filament } from './StudySurface';
import { StudyParts } from './StudyParts';

const ink=0x192638, silver=0xf2f3cc, yellow=0xffc540, rust=0xe05635;
const sides=[-1,1];
const forms={
  rockGoby: [.124,.105,0xaf936a,0x98794d],
  bayGoby: [.098,.088,0xa29375,0xc1a16a],
  blenny: [.12,.082,0xeedda9,0x88b6ac],
  watchman: [.14,.105,0xfac337,0xed9829],
  betta: [.142,.074,0x277abf,0xd33166],
  guppy: [.111,.062,0x65b6bc,0xef6927],
  discus: [.338,.101,0x258caa,0xd14e33],
  oto: [.112,.114,0xafa57c,0xb9b083],
  cave: [.166,.093,0xffd6ca,0xf0a394],
  apisto: [.183,.094,0x7eab91,0xff7c29],
  shellDweller: [.151,.084,0xb5a579,0xcab584],
} as const;
type Species=keyof typeof forms;
function fish(kind:Species) {
  const b=new StudyParts();
  const [h,w,body,fin]=forms[kind];
  const disc=kind==='discus', betta=kind==='betta', guppy=kind==='guppy', oto=kind==='oto';
  const blenny=kind==='blenny', goby=kind==='rockGoby'||kind==='bayGoby'||kind==='watchman';
  const bottom=goby||blenny||oto, apisto=kind==='apisto';
  const spotted=(x:number,y:number)=>Math.cos(66*x+2*Math.sin(58*y))*Math.cos(74*y)>.64;
  const paint=(x:number,y:number,z:number)=>{
    const Y=y/h;
    switch(kind){
      case 'rockGoby':return Y<-.52?silver:Math.sin(x*48+y*24)>.13&&Y<.39?0x524446:Y>.63?0x797446:body;
      case 'bayGoby':return Y<-.45?0xe2cea1:Math.cos(x*53)>.47&&Math.abs(Y)<.34?0x594637:spotted(x,y)?0x6c5940:body;
      case 'blenny':return x>.06&&spotted(x,y)?ink:Y<-.46?0xfff9dd:body;
      case 'watchman':return spotted(x,y)?0x8cf2ff:Y<-.37?yellow:body;
      case 'betta':return Y<-.6?0x872657:Math.cos(105*x+y*28)*Math.sin(y*83)>.2?0x47d7d3:body;
      case 'guppy':return Math.hypot(x-.098,y)<.039||Math.hypot(x+.121,y-.038)<.039?ink:
        x<-.14?0x254e9d:x<-.046||Math.abs(y+.03)<.019?0xff8e24:body;
      case 'discus':return Math.sin(74*y+4*Math.sin(x*39+Math.cos(33*y)))>.24?rust:
        Math.cos(56*x+2*y)>.65?0x175473:0x52d0d2;
      case 'oto':return Math.abs(Y+.07)<.27&&Math.abs(z)>.01?0x312d32:Y<-.35?silver:spotted(x,y)?0x776555:body;
      case 'cave':return y<-.044?0xffebcb:x>.16&&x<.27&&y<.068?0xf49686:body;
      case 'apisto':return Math.abs(y-.06*x)<.033?ink:Y<-.32?yellow:spotted(x,y)?0x48ddd6:body;
      case 'shellDweller':return x<.22&&Math.cos(121*x+1.8*y)>.19?0x52433e:Y<-.55?0xf6d794:body;
    }
  };
  // 体側の輪郭に厚みの差を付け、鱗の列を半周期ずつずらす。
  if(guppy)b.oval([.06,0,0],[.37,h,w],paint);
  else {
    const length=disc?.354:.37;
    b.solid([.06,0,0],[length,h,w],.011,(x,y,z)=>{
      const flank=1+.075*Math.sin((x-.03)*8);
      return (Math.hypot((x-.06)/length,y/h,z/(w*flank))-1)*w;
    },(x,y,z)=>{
      const row=Math.round(y*57);
      const sheen=Math.cos(253*x+row*Math.PI+.61*Math.cos(335*y));
      const value=paint(x,y,z);
      return blend(value,y>0?0xe6ebe3:0xe7c995,.032+.11*Math.max(0,sheen)**3);
    });
  }
  b.oval([-.188,0,0],[.143,.56*h,w*.62],paint);
  const head=bottom ? .332:.308;
  b.oval([head,0,0],[bottom ? .148:.133,h*(bottom?1.02:.64),w*(bottom ? .983:.718)],paint);
  const mouth=oto?-.087:blenny?-.061:guppy ? .035:-.027;
  if(oto){
    b.tube([.39,mouth,0],.056,.042,.012,0xc18064);
    b.oval([.39,mouth,0],[.04,.018,.04],ink);
  }else b.rod([bottom ? .467:.432,mouth,-w*.38],[bottom ? .467:.432,mouth,w*.38],.009,.009,ink);
  for(const s of sides){
    if(kind!=='cave'){
      const y=h*(bottom ? .695:.31), z=s*w*(bottom ? .68:.63), x=head+.019;
      const eye=blenny ? .057:disc ? .049:.041;
      b.oval([x,y,z],[eye,eye,eye*.67],disc?rust:kind==='shellDweller'?0x76daea:silver);
      b.oval([x+.004,y,z+s*eye*.44],[eye*.75,eye*.75,eye*.48],ink);
      b.oval([x+.012,y+.013,z+s*eye*.89],[.008,.008,.006],silver);
      if(blenny){
        b.rod([x-.044,y+.017,z],[x-.069,y+.09,z],.013,.009,fin);
        b.rod([x-.059,y+.053,z],[x-.094,y+.083,z+.028*s],.009,.005,fin);
      }
    }
    const end=bottom?-.94*h:-.76*h;
    if(guppy)b.rod([.177,-.011,s*w*.75],[.046,end,s*w*1.3],.025,.035,fin);
    else {
      const reach=bottom?1.84:1.32;
      sheet(b.mb,20,18,(t,u)=>{
        const edge=1-.22*u*u;
        return [.19-t*.164*edge+.038*t*u,-.011+t*end*edge+u*(.012+.054*t),s*w*(.77+(reach-.77)*t*edge)];
      },.0045,(t,u)=>blend(fin,body,.28+.25*Math.cos(27*u)+.25*t));
      filament(b.mb,t=>{
        const x=.238-.029*Math.sin(Math.PI*t),y=h*(.47-1.04*t);
        return [x,y,s*w*1.074*Math.sqrt(Math.max(.01,1-((x-.06)/.37)**2-(y/h)**2))];
      },22,.004,.002,t=>blend(ink,fin,t));
    }
    if(blenny)for(const j of [-1,1])b.rod([.135,-.013,s*w*1.21],[.071+j*.017,-.065+j*.016,s*w*1.765],.009,.007,ink);
    if(betta||disc)b.rod([.194,-h*.66,s*.028],[.072,-h*1.7,s*.061],.018,.007,betta?rust:yellow);
  }
  // 不対鰭は薄い面を一体で抜く。尾は別骨で、根元から先へ放射状に模様を流す。
  const tailLength=betta ? .383:guppy ? .333:.274;
  const tailHeight=betta ? .281:guppy ? .221:disc ? .172:kind==='bayGoby' ? .08:.124;
  b.solid([-.24-tailLength/2,0,0],[tailLength*.56,tailHeight+.02,.024],.01,(x,y,z)=>{
    const u=(-x-.24)/tailLength, a=Math.atan2(y,-x-.24);
    const tip=kind==='cave' ? .21*Math.abs(Math.cos(12*a)):betta ? .045*Math.sin(23*a):0;
    const edge=Math.max(0,u)**(guppy?1:.78);
    const profile=.039+(tailHeight-.039)*edge;
    return Math.max(x+.24,(-u+.001)*tailLength,(u-1+tip)*tailLength,Math.abs(y)-profile,
      Math.abs(z)-.015,Math.hypot(x+.24,y*(guppy ? .46:.78))-tailLength*1.035);
  },(x,y)=>{
    const ray=Math.sin(Math.atan2(y,-x-.24)*43);
    if(guppy||apisto)return spotted(x,y)?ink:fin;
    if(betta)return x<-.54?0x932765:ray>.2?0x52c1e0:fin;
    return ray>.76?body:fin;
  },1);
  if(goby){
    b.oval([.105,h*.92,0],[.092,.073,.017],kind==='watchman'?yellow:fin);
    b.oval([-.097,h*.85,0],[.119,.054,.016],fin);
  }else{
    const crest=betta ? .139:disc ? .099:.069;
    b.oval([-.034,h*.875,0],[disc||blenny ? .269:.173,crest,.019],
      (x,y)=>Math.sin(98*x-31*y)>.56?body:fin);
    if(apisto)for(let j=0;j<5;j++)
      b.rod([.105-.052*j,h,0],[.084-.056*j,h+.153-.02*j,0],.02,.009,j===0?ink:fin);
    if(oto)b.rod([.052,.083,0],[-.048,.227,0],.039,.012,fin);
  }
  if(!bottom)b.oval([-.094,-h*.85,0],[disc||betta ? .25:.136,betta ? .126:disc ? .091:.054,.02],fin);
  return buildCrabMesh(b.parts,b.mb);
}

const rows: [Species,string,Habitat[],string][]=[
  ['rockGoby','カワヨシノボリ',['fresh'],'川を暮らしの場にする小さなハゼ。二つの背びれと斜めの斑紋。'],
  ['bayGoby','マハゼ',['brackish'],'大きな頭と細長い胴、脇腹に並ぶ褐色の斑点。'],
  ['blenny','イシガキカエルウオ',['marine'],'顔に散る小黒点と目の上の皮弁。胸びれの付け根に細い模様がある。'],
  ['watchman','ギンガハゼ',['marine'],'黄色い型。背と顔に水色の斑点が散る。共生の候補。'],
  ['betta','ベタ',['fresh'],'青緑のうろこと、赤から青へ筋が走る長いひれの雄。'],
  ['guppy','グッピー',['fresh'],'黒い斑点と橙色の扇形の尾をもつ雄。'],
  ['discus','ディスカス',['fresh'],'円盤状の体に波打つ赤い筋。細長い腹びれは一対。'],
  ['oto','オトシンクルス',['fresh'],'横に走る暗い帯と平たい腹。吸い付く口を下から見られる。'],
  ['cave','ブラインドケーブフィッシュ',['fresh'],'暗い洞窟に適応した淡い体色。体表に眼が見えない。'],
  ['apisto','アピストグラマ・カカトゥオイデス',['fresh'],'とさかのような背びれを張った雄。'],
  ['shellDweller','マルチファスキアータス',['fresh'],'細かい縞の入った小型シクリッド。空の巻き貝を使う。'],
];

export const fishStudies:Study[]=rows.map(([kind,label,habitat,feature])=>({
  id:'home:'+kind,label,world:'home',group:'生き物',mm:STUDY_SCALE[kind].mm,measure:'代表長',feature,habitat,motion:'paddle',
  school:kind==='guppy'?3:1,
  scale:sizeRatio(STUDY_SCALE[kind]),
  build:()=>({tri:fish(kind)}),
}));
