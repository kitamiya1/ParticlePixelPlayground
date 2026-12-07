import { clamp, mulberry32 } from '../core/math';
import type { V3 } from './AquaGrab';
import { amphibianMesh } from './amphibianMesh';
import { noiseGrid, packedSkin } from './bottomFishModel';

const olive: V3 = [127, 136, 62], ochre: V3 = [154, 148, 83], cream: V3 = [194, 185, 133];
const black: V3 = [27, 25, 17];

// Local +Z is the snout. Vertex groups carry the hind-leg extension and vocal-sac weights.
export function buildFrog(coarse = false) {
  const { mb, join, tube } = amphibianMesh();
  const sections = [
    [-.19,.008,.013,-.018],[-.16,.081,.05,-.008],[-.09,.12,.081,.002],
    [0,.124,.083,.008],[.072,.117,.073,.018],[.12,.111,.061,.019],
    [.163,.088,.043,.015],[.201,.048,.025,.012],[.215,.003,.006,.013],
  ];
  let prev: number[] = [];
  const sides = coarse ? 10 : 18;
  sections.forEach(([z,w,h,cy], i) => {
    const ring: number[] = [], a=sections[Math.max(i-1,0)], b=sections[Math.min(i+1,sections.length-1)];
    for (let j=0;j<sides;j++) {
      const u=Math.cos(2*Math.PI*j/sides), v=Math.sin(2*Math.PI*j/sides);
      const nx=u/w, ny=v/h, nz=-(nx*u*(b[1]-a[1])+ny*(v*(b[2]-a[2])+b[3]-a[3]))/(b[0]-a[0]);
      ring.push(mb.vertex(w*u,cy+h*v,z,nx,ny,nz,...olive,1,0));
    }
    if (prev.length) join(prev,ring);
    if (!i || i===sections.length-1) {
      const end=mb.vertex(0,cy,z,0,0,Math.sign(z),...olive,1,0);
      for (let j=0;j<sides;j++) mb.tri(end,ring[j],ring[(j+1)%sides],0,0,Math.sign(z));
    }
    prev=ring;
  });
  // An oriented oval presents the iris towards both the front and the flank.
  function oval(center:V3, radii:V3, yaw:number, color:V3, group=0) {
    const c=Math.cos(yaw), s=Math.sin(yaw), rings=coarse?4:7, slices=coarse?8:14;
    let previous:number[]=[];
    for(let i=0;i<=rings;i++) {
      const lat=(i/rings-.5)*Math.PI, ring:number[]=[];
      for(let j=0;j<slices;j++) {
        const lon=j*2*Math.PI/slices, u=Math.cos(lat)*Math.cos(lon), v=Math.sin(lat), w=Math.cos(lat)*Math.sin(lon);
        const [rx,ry,rz]=radii;
        ring.push(mb.vertex(center[0]+c*u*rx+s*w*rz,center[1]+v*ry,center[2]-s*u*rx+c*w*rz,
          c*u/rx+s*w/rz,v/ry,-s*u/rx+c*w/rz,...color,group,1));
      }
      if(previous.length) join(previous,ring);
      previous=ring;
    }
  }
  for (const s of [-1,1]) {
    const at=(x:number,y:number,z:number): V3 => [s*x,y,z];
    const facets=coarse?5:9;
    // Folded thigh runs forwards; the narrower shank doubles back to the ankle.
    const hip=at(.077,-.012,-.119), knee=at(.158,-.026,-.004), ankle=at(.153,-.061,-.177);
    const foot=at(.188,-.076,-.086);
    // Continuous joint rings keep the folded knee and heel closed throughout the stroke.
    tube([at(.057,-.012,-.11),hip,at(.13,-.013,-.068),knee,at(.161,-.035,-.088),ankle,foot],
      [.013,.034,.054,.034,.032,.018,.014],.65,[0,0,.26,.48,.58,.82,1],olive,facets);
    const toes: V3[]=[];
    for (let j=0;j<5;j++) {
      const tip=at(.159+j*.016,-.081,-.041+.034*Math.sin(j*.78));
      tube([foot,tip],[.008,.0018],.55,[1,1],ochre,coarse?3:5);
      toes.push(tip);
    }
    for (let j=1;j<toes.length;j++) {
      for(const normalY of [1,-1]) {
        const web=(p:V3,k:number)=>mb.vertex(...(p.map((v,i)=>foot[i]+k*(v-foot[i])) as V3),0,normalY,0,...ochre,.55,1);
        mb.tri(web(foot,1),web(toes[j-1],.80),web(toes[j],.80),0,normalY,0);
      }
    }
    const hand=at(.135,-.074,.126);
    tube([at(.086,-.003,.069),at(.145,-.039,.029),hand],[.027,.021,.011],.35,[0,.42,1],ochre,facets);
    for(let j=0;j<4;j++) tube([hand,at(.106+j*.018,-.081,.154+.022*Math.sin(j))],[.006,.0015],.35,[1,1],cream,coarse?3:5);
    // Dorsolateral fold, raised gold iris, horizontal pupil, tympanum and pale upper lip.
    tube([at(.058,.034,-.145),at(.087,.060,-.072),at(.083,.068,.023),at(.073,.071,.098)],
      [.001,.006,.007,.003],0,[0,0,0,0],ochre,facets);
    oval(at(.071,.067,.111),[.043,.035,.045],s*.65,olive);
    oval(at(.083,.077,.130),[.030,.024,.019],s*.65,[104,99,48]);
    oval(at(.090,.081,.140),[.024,.021,.012],s*.65,[190,157,64]);
    oval(at(.095,.083,.148),[.018,.009,.006],s*.65,black);
    if(!coarse) oval(at(.098,.088,.151),[.003,.003,.002],s*.65,[211,213,172]);
    oval(at(.111,.028,.066),[.018,.017,.007],s*1.30,[106,94,57]);
    const lip=[at(.117,.008,.071),at(.111,.007,.12),at(.088,.006,.163),at(.048,.008,.201),at(0,.012,.216)];
    tube(lip,[.001,.004,.004,.003,.001],0,[0,0,0,0,0],black,facets);
    tube(lip.map(([x,y,z])=>[x,y-.004,z]),[.001,.004,.004,.003,.001],.2,[0,.3,.6,.9,1],cream,facets);
    oval(at(.105,-.014,.086),[.026,.020,.017],s*1.2,[165,163,142],.8);
    if(!coarse) tube([at(.043,.035,.177),at(.047,.036,.18),at(.045,.034,.184)],[.001,.003,.001],0,[0,0,0],black);
  }
  // Padded lower jaw opens down and forward at the strike.
  tube([[0,-.024,.085],[0,-.022,.137],[0,-.007,.197]],[.032,.033,.011],.2,[0,.6,1],cream,coarse ? 6 : 10);
  return mb.finish();
}

// One tile shared by every instance; R pigment, GB tangent slopes, A roughness.
export function frogSkin() {
  const w=256,h=64, data=new Uint8Array(w*h*4), rng=mulberry32(2937);
  const grain=noiseGrid(87,31,rng), relief=(u:number,v:number)=>grain(u,v)**2;
  const spots=Array.from({length:40},(_,i)=>[(i%8+.22+.55*rng())/8,(Math.floor(i/8)+.2+.55*rng())/5,.024+.020*rng(),.031+.031*rng()]);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const u=x/w,v=y/h,g=grain(u,v), i=(x+w*y)*4;
    let d=2;
    for(const [cx,cy,rx,ry] of spots) {
      const dx=Math.abs(u-cx), dy=Math.abs(v-cy);
      d=Math.min(d,Math.hypot(Math.min(dx,1-dx)/rx,Math.min(dy,1-dy)/ry));
    }
    data[i]=255*clamp((1-d+.13*(g-.5))*6,0,1);
    data[i+1]=128+90*(relief(u-1/w+1,v)-relief(u+1/w,v));
    data[i+2]=128+90*(relief(u,v-1/h+1)-relief(u,v+1/h));
    data[i+3]=54+65*g;
  }
  return packedSkin(data,w,h);
}
