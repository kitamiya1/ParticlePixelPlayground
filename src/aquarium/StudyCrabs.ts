import type { CrabDimensions } from './AquaCrabBody';
import { crabParts, CRAB_BONE, legBone, LEGS, legTip, CLAWS, LEGACY_SHAPE } from './crabModel';
import { bodyClawShape, crabBodyMesh } from './CrabBodyGeometry';
import { buildCrabMesh } from './AquariumBuild';
import { StudyParts, rgb, type Point } from './StudyParts';
import { mixRGB, scaleRGB } from '../core/math';

export type Organ = 'fur' | 'ridge' | 'stalk' | 'paddle' | 'shield' | 'carry' | 'anemone' | 'rings'
  | 'clay' | 'hook' | 'flat' | 'muscle' | 'lantern' | 'spines' | 'wing' | 'pearl';
export interface Morph {
  organ: Organ;
  shell: number;
  claw: number;
  leg: number;
  dimensions: CrabDimensions;
}

export const morphs = {
  mitten: { organ:'fur', shell:0x62533d, claw:0x745438, leg:0x92804a, dimensions:{ clawSizeL:1.25, armThicknessL:1.2, armThicknessR:1.2, legLength:1.19 } },
  redhand:{ organ:'ridge', shell:0x765343, claw:0xff3322, leg:0x854537, dimensions:{ shellThickness:1.21, clawSizeL:1.16, legLength:1.16 } },
  fiddler:{ organ:'stalk', shell:0x414156, claw:0xfa542c, leg:0x9d5244, dimensions:{ clawSizeL:.56, clawSizeR:1.85, armLengthR:1.28, armThicknessR:1.34, legThickness:.74 } },
  swimmer:{ organ:'paddle', shell:0x426b72, claw:0x4282a0, leg:0x619ca7, dimensions:{ shellThickness:.88, armLengthL:1.5, armLengthR:1.5, legThickness:.85 } },
  box:    { organ:'shield', shell:0xe5ab71, claw:0xffda9c, leg:0xd88655, dimensions:{ shellThickness:1.38, legLength:.78, clawSizeL:1.6, clawSizeR:1.4 } },
  sponge: { organ:'carry', shell:0x955b32, claw:0xf6a487, leg:0xb0713f, dimensions:{ shellThickness:1.24, legThickness:1.18 } },
  boxer:  { organ:'anemone', shell:0xffb688, claw:0xcc6041, leg:0xffd49b, dimensions:{ legThickness:.75, clawSizeL:.79, clawSizeR:.65 } },
  shore:  { organ:'rings', shell:0x4a5545, claw:0xd49f79, leg:0xc4b494, dimensions:{ legLength:1.08, shellThickness:.97 } },
  clay:   { organ:'clay', shell:0xb86d34, claw:0xf3ad42, leg:0x97532d, dimensions:{ legThickness:1.26, armThicknessR:1.38 } },
  ivy:    { organ:'hook', shell:0x326952, claw:0xb4ce63, leg:0x6faf63, dimensions:{ legLength:1.36, legThickness:.75 } },
  flat:   { organ:'flat', shell:0x6b65ac, claw:0xaa91de, leg:0xb18ccd, dimensions:{ shellThickness:.48, legThickness:.75, clawSizeL:.76, clawSizeR:.68 } },
  titan:  { organ:'muscle', shell:0x672348, claw:0xec444a, leg:0x8e3657, dimensions:{ armThicknessL:1.65, armThicknessR:1.65, armLengthL:1.5, armLengthR:1.5, clawSizeL:1.95, clawSizeR:1.6 } },
  firefly:{ organ:'lantern', shell:0x13405a, claw:0x3bc6ba, leg:0x208c92, dimensions:{ legThickness:.88, shellThickness:1.16 } },
  thorn:  { organ:'spines', shell:0x563574, claw:0xb85794, leg:0x9655a1, dimensions:{ legThickness:1.14, shellThickness:1.17 } },
  wing:   { organ:'wing', shell:0x3159ad, claw:0x76e4f3, leg:0x488bc5, dimensions:{ legLength:1.24, shellThickness:.85 } },
  micro:  { organ:'pearl', shell:0xf67ba6, claw:0xffaba4, leg:0xfa85ba, dimensions:{ legLength:.74, shellThickness:1.34, clawSizeL:.84, clawSizeR:.69 } },
} satisfies Record<string, Morph>;

function organs(b: StudyParts, o: Organ) {
  if (o === 'ridge' || o === 'fur' || o === 'rings') {
    b.block([0,.012,0],[.26,.064,.176],.055, (_x,y,z) =>
      o === 'ridge' ? z > .115 ? 0xeb8b38 : 0x785648 : o === 'rings' ? 0x515742 : y > .06 ? 0x726241 : 0x473e31);
  }
  if (o === 'shield' || o === 'carry') {
    b.oval([0,.025,-.026],[.29,.098,.21],(x,y,z) =>
      o === 'carry' ? 0x9c6b47 : Math.sin(x*96+z*8)*Math.cos(z*70+y*15) > .42 ? 0xa84c29 : 0xf4b575);
  }
  if (o === 'carry') {
    // 後ろの二対は歩脚の代わりに背面でカイメンを支える。
    for (let j=0;j<9;j++) {
      const a = j * 2.4, r = .067*Math.sqrt(j);
      b.oval([r*Math.cos(a),.196-r*.27,-.065+r*Math.sin(a)],[.137,.095,.129],
        (x,y,z) => Math.cos(x*102)*Math.sin(y*69)*Math.cos(z*84)>.52 ? 0x9c4225 : 0xff9c3d);
    }
  }
  if (o === 'lantern' || o === 'pearl') b.oval([0,.092,-.052],[.118,.088,.114],o === 'lantern' ? 0xdfff78 : 0xffeddd);
  if (o === 'clay') for (let j=-1;j<=1;j++) b.block([j*.121,.084-Math.abs(j)*.015,-.04],[.058,.043,.082],.018,0xe5974e);
  if (o === 'flat') b.oval([0,.01,-.037],[.29,.056,.256],0x907cdf);
  for (const s of [1,-1] as const) {
    const hand = s>0 ? CRAB_BONE.handL : CRAB_BONE.handR;
    const k = s>0 ? CLAWS.scale.L : CLAWS.scale.R;
    if (o === 'fur') {
      b.oval([0,0,.057*k],[.048*k,.061*k,.082*k],0x432f26,hand);
      for (let i=0;i<26;i++) {
        const a=i*2.4, y=.046*Math.cos(a)*k, z=(.012+i*.0037)*k, x=.034*Math.sin(a)*k;
        b.rod([x,y,z],[1.7*x,1.64*y,z+.018],.009,.003,i%3 ? 0x583a24 : 0x8c603a,hand);
      }
    }
    if (o === 'stalk') {
      b.rod([s*.075,.09,.212],[s*.124,.202,.19],.025,.015,0xc4895e);
      b.oval([s*.124,.208,.191],[.028,.046,.028],(_x,y,z)=>z>.21 && y>.216 ? 0xfff9c8 : 0x161728);
    }
    if (o === 'shield' || o === 'muscle') {
      b.oval([0,.017,.071*k],[.053,.085,.091*k],(x,y,z) => o === 'muscle' ? y>.068 ? 0xffac56 : 0xdb3546 :
        Math.sin(58*z+Math.sin(70*y)+x*9)>.28 ? 0x863a2a : 0xffdaad,hand);
    }
    if (o === 'anemone') {
      b.oval([0,0,.176*k],[.066,.057,.063],0xffa9a2,hand);
      for (let j=0;j<18;j++) {
        const a=j*2.4, r=.055+.049*(j%3)/2;
        b.rod([0,0,.17*k],[Math.sin(a)*r,Math.cos(a)*r,.22*k+j%4*.016],.019,.012,j%2 ? 0xffb8cc : 0xffeed4,hand);
      }
    }
    if (o === 'paddle') {
      b.rod([.22*s,0,.01],[.384*s,.007,-.066],.064,.006,0x6ba3a5);
      for(let i=0;i<4;i++) b.rod([.216*s,0,.036*i],[s*(.312-i*.014),.016,.045*i],.031,.004,0x8dbec1);
    }
    if (o === 'spines' || o === 'lantern') for(let j=0;j<6;j++) {
      const a=j*.52, x=s*.215*Math.sin(a), z=.153*Math.cos(a);
      if (o === 'spines') b.rod([x,.045,z],[1.42*x,.15+j%2*.068,z*1.4],.04,.004,(_x,y)=>y>.117?0xffcca8:0xd35c9d);
      else b.oval([x,.057,z],[.029,.026,.029],0xa4ff98);
    }
    for (const [i,leg] of LEGS.entries()) {
      const bone=legBone(s,i,true), tip=legTip(leg);
      if (o === 'carry' && i>=2) {
        const knee: Point = [s*(.318-(i-2)*.091),.065,leg.hip[2]-.042];
        b.rod([s*leg.hip[0],leg.hip[1],leg.hip[2]],knee,.03,.023,0x9b552e);
        b.rod(knee,[knee[0]*.81,.17,knee[2]],.023,.014,0xe8a178);
      }
      if (i===3 && (o==='paddle'||o==='wing')) {
        const n = o==='wing' ? 1.7 : 1;
        b.oval([s*.194,-.021,0],[n*.107,.019,n*.063],(x,_y,z)=>Math.abs(z)>.044*n ? 0xffd88f : o==='wing' ? 0x72e3ff : 0x478fad,bone);
      }
      if (o === 'hook') b.rod([s*tip.u,tip.v,0],[s*(tip.u-.046),tip.v-.051,.008],.018,.004,0xd7e774,bone);
    }
  }
}

export function studyCrab(m?: Morph, applyDimensions=true) {
  const b = new StudyParts(crabParts().filter(p => m?.organ!=='carry'|| !(p.bone>=11 && p.bone<=14 || p.bone>=19 && p.bone<=22)));
  if (m) {
    for (const part of b.parts) {
      const original = part.color, bone = part.bone;
      part.color = (x,y,z,nx,ny,nz) => {
        const c = original(x,y,z,nx,ny,nz);
        if (!bone && z>.19 && y>.065) return m.organ==='stalk' ? rgb(0xc4895e) : c;
        if (bone===0 && y<-.036 || bone>=23 || bone>0 && bone<=6 && z>.172) return c;
        const tone = !bone ? m.shell : bone<=6 ? m.claw : m.leg;
        let light = .52 + (c[0]+c[1]) / 2;
        if (m.organ==='rings' || m.organ==='anemone') {
          if (bone>6 && Math.cos(x*104)>.24 || bone<7 && Math.sin(z*63)*Math.sin(x*66)>.45) light*=.35;
        }
        if (m.organ==='paddle' && bone===0 && Math.cos(z*100)*Math.cos(x*79)>.65) return rgb(0xefe6c7);
        return mixRGB(c,scaleRGB(rgb(tone),light),.91);
      };
    }
    organs(b,m.organ);
  }
  const d = applyDimensions ? m?.dimensions : undefined;
  return { tri:crabBodyMesh(buildCrabMesh(b.parts),1,d), shape:bodyClawShape(LEGACY_SHAPE,d) };
}
