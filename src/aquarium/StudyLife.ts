import { buildCrabMesh, buildFishMesh, buildShrimpMesh } from './AquariumBuild';
import { StudyParts, bytes, type Point } from './StudyParts';

// 既存の尾の重みと眼を保ち、品種ごとに帯・発色を変える。
export function shrimpVariety(bee: boolean, band = 1, red = 1) {
  const tri = buildShrimpMesh();
  for (let i=0; i<tri.vertexCount; i++) {
    const [x,y,z] = tri.pos.subarray(3*i,3*i+3);
    if (tri.col[i*3]<20) continue;
    const stripe = Math.cos((z+y*.14)*58+1) > 1-.96*band;
    const color = bee && stripe ? 0xfffae4 : y<.022 ? 0xf38a5f : bee ? red>.8?0xe91e1c:red>.6?0xd84736:0xb65042 :
      Math.abs(x)<.013 && y>.074 ? 0xffaf7d : Math.sin((z+y*.2)*120)>0 ? 0xcb2926 : 0xee4b37;
    tri.col.set(bytes(color),i*3);
  }
  return tri;
}

export function medaka() {
  const m = buildFishMesh();
  for (let i=0;i<m.vertexCount;i++) {
    const p = 3*i, z = m.pos[p+2];
    m.pos[p] *= .79;
    m.pos[p+1] = m.pos[p+1]*.61+Math.max(0,z-.09)*.19;
    if (m.col[p]>20) m.col.set(bytes(z<-.132 ? 0xdeb882 : m.pos[p+1]>.018 ? 0x917957 :
      m.pos[p+1]>.008 ? 0xc9e6cf : 0xf0d7a4),p);
  }
  return m;
}

export function mudskipper() {
  const b = new StudyParts(), skin = (x:number,y:number,z:number) =>
    y<.055 ? 0xf6ddaf : Math.sin(59*z+7*y)+Math.sin(71*x+24*y)>1.35 ? 0x98d5ca :
      Math.sin(z*56+y*8)>.12 ? 0x67533c : 0x997350;
  b.rod([0,.108,.19],[0,.056,-.32],.123,.023,skin);
  b.oval([0,.11,.24],[.137,.106,.12],skin);
  b.oval([0,.052,.299],[.112,.039,.066],0xd4ac7f);
  b.oval([0,.066,-.356],[.014,.069,.083],0xc7815e);
  b.oval([0,.2,.02],[.014,.08,.078],0x845737);
  for(const s of [1,-1]) {
    b.oval([s*.059,.205,.268],[.045,.056,.05],skin);
    b.oval([s*.064,.218,.298],[.033,.04,.033],(_x,y,z)=>y>.224&&z>.319?0xfaf7da:0x0f2431);
    b.rod([s*.085,.1,.148],[s*.17,.035,.109],.047,.035,skin,1+(s>0?1:0));
    for(let j=0;j<5;j++) b.rod([s*.17,.036,.109],[s*(.21-j*.018),.014,.093-j*.026],.019,.009,0xd89665,1+(s>0?1:0));
  }
  return buildCrabMesh(b.parts);
}

export function hermit() {
  const b = new StudyParts(), shell = (x:number,y:number,z:number) =>
    Math.sin(z*91+Math.atan2(y-.2,x)*3)>.4 ? 0x89634b : 0xe1bc86;
  b.oval([0,.126,.115],[.104,.068,.1],0x657353);
  for (let i=0;i<6;i++) {
    const r=.188*Math.pow(.78,i);
    b.oval([i*.028,.203+i*.027,-.088-.069*i],[r,r,.114-i*.011],shell);
  }
  for (const s of [-1,1]) {
    const k=s<0 ? 1.25:.72;
    b.rod([s*.034,.146,.17],[s*.06,.217,.24],.014,.01,0xbda55c);
    b.oval([s*.06,.219,.24],[.019,.024,.02],0x172623);
    b.rod([s*.027,.153,.192],[s*.14,.29,.315],.007,.004,0xed9137);
    b.rod([s*.084,.105,.126],[s*.14,.065,.22],.027,.03,0x627047);
    b.oval([s*.14,.07,.249],[.044*k,.05*k,.075*k],0x9b9b61);
    for (const t of [-1,1]) b.rod([s*.14,.07+t*.026*k,.28],[s*.13,.07+t*.01,.28+.076*k],.019*k,.005,0xf8e2c2);
    for(let j=0;j<2;j++) {
      const knee:Point = [s*(.192+j*.04),.15,.167-j*.103];
      b.rod([s*.062,.1,.102],knee,.026,.021,0x647558);
      b.rod(knee,[s*(.237+j*.048),0,.246-j*.15],.022,.006,(_x,y)=>y<.025?0xe3c591:y<.055?0x393c35:0x8b9758);
    }
  }
  return buildCrabMesh(b.parts);
}

export function waterPlant(floating: boolean, stage=1) {
  const b = new StudyParts();
  if (floating) {
    for (let i=0;i<Math.ceil(stage*4);i++) {
      const a=i*2.4, x=Math.cos(a)*.23*Math.sqrt(i), z=Math.sin(a)*.255*Math.sqrt(i);
      b.oval([x,i*.011,z],[.17,.032,.25],(u,_y,v) => Math.abs(u-x)<.014 ? 0xe6ef94 :
        (((u-x)/.17)**2+((v-z)/.25)**2)>.82 ? 0xabcc4a : 0x66ae42);
      b.rod([x,0,z],[x+.041,-.52*stage-.18,z-.06],.018,.006,0xd8c88f);
    }
  } else {
    b.rod([0,0,0],[0,stage,0],.011,.007,0x447938);
    for(let i=0;i<Math.round(12*stage);i++) for(let j=0;j<6;j++) {
      const a=j*Math.PI/3+i*1.52, y=i*.08+.025;
      const fork:Point=[Math.cos(a)*.046,y+.04,Math.sin(a)*.046];
      b.rod([0,y,0],fork,.007,.005,0x64aa4a);
      for(const d of [-.32,.32]) b.rod(fork,[Math.cos(a+d)*.081,y+.081,Math.sin(a+d)*.081],.005,.002,
        i%3===0 ? 0xa9d960 : 0x88c253);
    }
    // 葉の先へ向かう細い枝は一画素以下になる。輪生の本数を保って分割を減らす。
    for (const part of b.parts) part.cell = Math.max(part.cell, .00285);
  }
  return buildCrabMesh(b.parts);
}

export function leviathan() {
  const b = new StudyParts();
  for (let i=0;i<10;i++) {
    const z=.36-i*.086, r=.165-.011*i;
    b.oval([0,0,z],[r,r*.67,.076],(x,y)=>Math.abs(x)<.025 && y>0 ? 0xcaff56 : i%2 ? 0x236474 : 0x192b54);
    for(const s of [1,-1]) {
      b.rod([s*r*.7,0,z],[s*r*2.16,-.053,z-.09],.036,.006,i%2?0x76f5e5:0x45a6d0,1+i);
      if (!i) {
        b.oval([s*.071,.057,.414],[.044,.047,.044],0xffcc48);
        b.rod([s*.093,-.032,.399],[s*.179,.012,.564],.04,.014,0x94ffff);
        b.rod([s*.179,.012,.564],[s*.103,.043,.607],.019,.004,0xf8ffff);
      }
    }
  }
  return buildCrabMesh(b.parts);
}
