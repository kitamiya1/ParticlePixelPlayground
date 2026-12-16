import { Assembly } from './StudyHousehold';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { flatBox } from './AquariumStandBuild';
import { apartmentPlan, PAINT } from './ApartmentPlan';
import { blend } from './StudySurface';
import { detailPiece } from './ApartmentDetail';
import { hex } from '../core/math';
import { StudyParts, rgb, type Point } from './StudyParts';
import { buildCrabMesh } from './AquariumBuild';

export const furnishings = apartmentPlan().filter(f => ['desk','deskChair','computer','bed','sofa','dining','diningChair','bench',
  'fridge','kitchen','fishRack','growRack','terrarium','insects','washer','bath','vanity','shoeCabinet','serviceCabinet',
  'linenCabinet','wardrobe','wc','store'].includes(f.id.slice(5)));

export function furnishing(f: typeof furnishings[number]) {
  const minX=Math.min(...f.pieces.map(p=>p.x)), maxX=Math.max(...f.pieces.map(p=>p.x+p.w));
  return {
    mm:Math.round((maxX-minX)*1000),
    build: () => {
      const mb=new MeshBuilder();
      for (const p of f.pieces) {
        const {x,y,z,w,h,d}=p;
        if(detailPiece(mb,f.id,[x,y,z],[x+w,y+h,z+d],PAINT[p.finish],1))continue;
        flatBox(mb,{min:[x,y,z],max:[x+w,y+h,z+d]},()=>hex(PAINT[p.finish]),1);
      }
      return mb.finish();
    },
  };
}

// 生活用品は mm。平板は既存の箱、円筒や丸みは SDF。携帯の上半分は蝶番の原点を共有する。
export function phone() {
  const b=new Assembly();
  phoneAssembly(b);
  return b.finish();
}

export function phoneAssembly(b:Assembly) {
  let moving=false;
  const plate=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>b.plate(x,y,z,w,h,d,c,moving);
  plate(0,-8,55,51,7,111,0x532936);
  plate(0,-2,55,49,2,107,0x9c3f54);
  for(let j=0;j<4;j++) for(let i=-1;i<=1;i++) plate(i*15,0,52+j*14,13,1.5,11,0xead9c2);
  for(const s of [-1,1]) {
    plate(s*16,0,20,11,1.8,7,0xf5cf99);
    plate(s*16,0,31,11,1.8,7,s>0?0xe47167:0x69b699);
  }
  plate(0,0,25,15,2,16,0x543445);
  plate(0,2,25,8,1,8,0xffe4a6);
  plate(0,-3,1,51,6,6,0xe8b374);
  moving=true;
  plate(0,-6,-54,51,6,108,0xa8415a);
  plate(0,0,-54,49,.8,105,0x382c3d);
  plate(0,.8,-54,44,.6,81,0x3f8591);
  plate(0,.8,-100,16,.6,2,0x9a999b);
  for(let j=0;j<4;j++) plate(-18+j*2.5,1.4,-91,1.7,.3,1+j,0xffffce);

}

export type ObjectKind = 'heater'|'glue'|'bucket'|'thread'|'pot'|'capsule'|'ruler'|'tower'|'mouse'|'speaker'|'book'|'food'|'ruin';
export function item(kind:ObjectKind) {
  if(kind==='ruler'){
    const mb=new MeshBuilder();
    flatBox(mb,{min:[-75,0,-10],max:[75,2,10]},()=>rgb(0xe6c27d),1);
    for(let j=-74;j<=74;j++) flatBox(mb,{min:[j-.16,2,-10],max:[j+.16,2.1,Math.abs(j%10)===5?-3:j%5===0?-6:-8]},()=>rgb(0x354250),1);
    return mb.finish();
  }
  return buildCrabMesh(itemParts(kind));
}

export function itemParts(kind: Exclude<ObjectKind,'ruler'>) {
  const b=new StudyParts();
  const charcoal=0x354250, steel=0x99a8a4, cream=0xf4e6c2;
  const cylinder = (y:number,r:number,h:number,c:number) => b.tube([0,y,0],r,h,r*2,c);
  if (kind==='heater') {
    cylinder(58,15,116,charcoal);
    for(let i=0;i<11;i++) b.tube([0,17+i*7,0],16,3,3,steel);
    for(const y of [23,85]) {
      b.rod([0,y,0],[0,y,-25],5,4,charcoal);
      b.oval([0,y,-24],[17,17,5],charcoal);
    }
    b.rod([0,116,0],[0,144,0],3.4,3.4,0x2d2c33);
    b.oval([0,101,15],[4,4,2],0xff7733);
  } else if(kind==='glue' || kind==='food') {
    cylinder(27,15,54,cream);
    cylinder(28,15.6,37,kind==='glue'?0x4c9ad6:0x347b76);
    cylinder(34,15.9,5,0xffc54d);
    cylinder(61,16,14,kind==='glue'?0x225279:0xf3993e);
    for(let j=0;j<18;j++) {
      const a=j*Math.PI/9, x=16*Math.cos(a),z=16*Math.sin(a);
      b.rod([x,56,z],[x,66,z],.8,.8,kind==='glue'?0x447ca8:0xffb96a);
    }
  } else if(kind==='thread') {
    cylinder(21,10,42,cream);
    for (const y of [2,40]) cylinder(y,18,4,0xbb764a);
    for (let j=0;j<10;j++) b.tube([0,6+j*3.4,0],15,3.5,6,j%2 ? 0xdb624d : 0xf87558);
    b.rod([15,13,0],[40,0,6],1,1,0xee6653);
  } else if(kind==='bucket'||kind==='pot') {
    const pot=kind==='pot', r=pot?55:130,h=pot?95:227,c=pot?0xae5a3c:0x458fb2;
    b.solid([0,h/2,0],[r,h/2,r],r*.04,(x,y,z)=>{
      const d=Math.hypot(x,z)-r*(.76+.24*y/h);
      return Math.max(d,-y,y-h, Math.min(-d-r*.07,r*.07-y));
    },c);
    b.tube([0,h*.95,0],r*1.025,h*.12,r*.12,pot?0xd77c50:0x74bdd2);
    if (pot) {
      cylinder(80,49,10,0x4b3227);
      for(let i=0;i<7;i++) {
        const a=i*2.4;
        const tip:Point=[43*Math.cos(a),130+i*11,43*Math.sin(a)];
        b.rod([0,83,0],tip,3,2,0x60834c);
        const dx=Math.cos(a),dz=Math.sin(a);
        b.solid(tip,[34,13,34],1.1,(u,v,w)=>{
          const x=u-tip[0],z=w-tip[2],t=(x*dx+z*dz)/28,q=x*dz-z*dx;
          const arch=v-tip[1]+5*t*t-.24*Math.abs(q)-2*t;
          return Math.max(Math.abs(arch)-1.19,(Math.hypot(t,q/(14-4*t))-1)*9);
        },(u,v,w)=>{
          const x=u-tip[0],z=w-tip[2],q=Math.abs(x*dz-z*dx);
          return blend(i%2?0x37652f:0x164c33,0xa3bf58,q<1?.86:.27+.24*Math.max(0,Math.cos(x*dx+z*dz-q*.76))**4);
        });
      }
    } else {
      const at=(a:number):Point=>[134*Math.cos(a),188+134*Math.sin(a),0];
      for(let i=0;i<16;i++) b.rod(at(i*Math.PI/16),at((i+1)*Math.PI/16),4,4,steel);
      b.rod([-42,320,0],[42,320,0],10,10,cream);
      for(const s of [-1,1]){
        b.rod([119*s,188,0],[136*s,188,0],12,10,0x26658c);
        b.oval([136*s,188,0],[3,7,7],steel);
      }
      for(const y of [54,104,154])b.rod([-17,y,99+y*.138],[17,y,99+y*.138],1,1,0xb6dae0);
    }
  } else if(kind==='capsule') {
    b.oval([0,0,0],[24,24,24],(_x,y)=>y>1?0xff7551:y< -1?0xfdf0d5:0xba4836);
    b.tube([0,0,0],25,3,3,0xe85943);
  } else if(kind==='tower') {
    b.block([0,170,0],[85,170,180],7,charcoal);
    b.block([0,173,180],[80,165,5],4,0x222a33);
    b.block([0,292,185],[72,18,4],3,0x394354);
    b.block([0,295,189],[61,2,2],1,0x121d28);
    b.oval([47,230,186],[12,12,5],0x77ecce);
    for(const x of [-53,-28]){
      b.block([x,230,186],[9,4,1],.83,steel);
      b.block([x,230,187],[7.4,2.8,1],.6,0x152536);
      b.block([x,231,188],[5.7,.83,.6],.3,0x386fbd);
    }
    for(const x of [-3,13])b.oval([x,230,186],[4,4,2],x>0?0x9b5053:0x518161);
    for(let i=0;i<11;i++) b.block([0,30+i*9,185],[62,2,2],1,0x53646e);
  } else if(kind==='mouse') {
    b.oval([0,15,0],[31,20,53],(_x,y)=>y<12?charcoal:cream);
    b.oval([0,33,-17],[4,4,11],(_x,y,z)=>Math.sin(y*.86+z*1.64)>.24?0x4b5051:0x212633);
    for(const s of [-1,1])b.solid([s*13,26,-21],[15,12,28],1.05,(x,y,z)=>{
      const body=(Math.hypot(x/31,(y-15)/20,z/53)-1)*20;
      return Math.max(Math.abs(body-.32)-1.33,1-s*x,z+1,11-y);
    },(_x,y)=>blend(0xb2aa96,cream,(y-16)/20));
    b.rod([0,15,-49],[0,6,-108],2,2,charcoal);
  } else if(kind==='speaker') {
    b.block([0,81,0],[46,81,48],5,0x995d38);
    for(const [y,r] of [[53,34],[124,20]]) {
      b.oval([0,y,48],[r,r,6],(x,v)=>blend(0x1d2227,0x566166,.45+.26*Math.cos(Math.hypot(x,v-y)*1.28)));
      for(const s of [-1,1])for(const t of [-1,1])b.oval([s*r*.85,y+t*r*.85,48],[2,2,1.7],steel);
      b.oval([0,y,51],[r*.48,r*.48,9],steel);
    }
  } else if(kind==='book') {
    b.block([0,10,0],[63,8,90],1,(_x,y,z)=>blend(cream,0xa7906b,.24+.18*Math.cos(y*2.97+z*.015)));
    for(const y of [1,19]) b.block([0,y,0],[65,1.5,92],1,0x323e75,y===19?1:0);
    b.block([-64,10,0],[3,10,92],2,0x323e75);
    b.block([12,21,-38],[36,1,8],1,0xdbac5e,1);
    b.rod([-27,10,86],[-18,8,108],2,2,0xda5840);
  } else {
    for (const s of [1,-1]) {
      b.block([s*72,96,0],[19,96,27],6,0x364569);
      for (const y of [32,68,156]) b.block([s*72,y,0],[22,4,31],2,0x67f6ff);
      b.rod([s*72,186,0],[0,231,0],22,15,0x526398);
    }
    b.oval([0,122,0],[29,42,29],0x9cffe8,1);
  }
  return b.parts;
}
