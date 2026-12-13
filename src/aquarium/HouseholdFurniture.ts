// Free Game 3D Assets の選択部品。変換と元ファイルの照合は bake_household.py。
import shelf from './OSV.bin?url&inline';
import cabinet from './CBW.bin?url&inline';
import type { Assembly, HouseholdRow } from './StudyHousehold';
import type { Point } from './StudyParts';
import { sdBox } from './aquaConst';

function furniture(b:Assembly, url:string, joint='') {
  const bytes=Uint8Array.from(atob(url.split(',')[1]), c=>c.charCodeAt(0));
  const data=new DataView(bytes.buffer);
  let offset=0;
  function word() { offset+=2; return data.getUint16(offset-2,true); }
  function coord() { offset+=2; return data.getInt16(offset-2,true)/10; }
  function normal() { return data.getInt8(offset++)/127; }
  while(offset<bytes.length) {
    const n=bytes[offset++], count=word(), indices=word();
    const name=String.fromCharCode(...bytes.subarray(offset,offset+n));
    offset+=n;
    const base=b.mb.vertexCount, bone=Number(name===joint);
    const lo:Point=[Infinity,Infinity,Infinity], hi:Point=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<count;i++) {
      const p:Point=[coord(),coord(),coord()];
      for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j]);}
      b.mb.vertex(...p,normal(),normal(),normal(),bytes[offset++],bytes[offset++],bytes[offset++],1,0,bone);
    }
    for(let i=0;i<indices;i+=3)b.mb.triByNormals(base+word(),base+word(),base+word());
    // 板は面取りを除いた外寸。結合されている引き手・引き出しは内部を塞がない。
    const panel=(min:Point,max:Point)=>{
      const box={min,max};
      b.panels.push({box,bone,sdf:(x,y,z)=>sdBox(x,y,z,box)});
    };
    const [x,y,z]=lo,[u,v,w]=hi;
    if(name.startsWith('Door')) {
      panel(lo,[u,v,245]);
      const cx=name==='Door3'?u-40:x+40;
      panel([cx-5,y+489,266],[cx+5,y+659,w]);
      for(const h of [y+494,y+654])panel([cx-5,h-5,245],[cx+5,h+5,270]);
    } else if(/^Drawer\d$/.test(name)) {
      panel([x,y,224],[u,v,245]);
      panel([x+23,y+8,z],[u-23,y+20,221]);
      panel([x+23,y+20,z],[u-23,y+125,z+12]);
      for(const a of [x+23,u-35])panel([a,y+20,z+12],[a+12,y+125,221]);
      const cx=(x+u)/2;
      panel([cx-65,y+70,266],[cx+65,y+80,w]);
      for(const a of [cx-60,cx+60])panel([a-5,y+70,245],[a+5,y+80,270]);
    } else panel(lo,hi);
  }
}

const credit='Free Game 3D Assets ／ CC0';
export const furnitureStudies:HouseholdRow[]=[
  ['openShelf','三段カラーボックス','家具','幅',420,credit+'。板厚15 mmの側板と薄い背板。水換え用品をしまう棚。',b=>furniture(b,shelf)],
  ['cupboard','腰高の食器棚・扉','家具','幅',1220,credit+'。左扉を開いて棚板と仕切りを確認。',b=>furniture(b,cabinet,'Door3'),
    {axis:'y',pivot:[-598,69,225],amount:-90,grip:[-239,643,271],label:'左扉'}],
  ['cupboardTray','腰高の食器棚・引き出し','家具','幅',1220,credit+'。同じ棚の中央の引き出し。レールは本体側に固定。',b=>furniture(b,cabinet,'Drawer1'),
    {axis:'slide',pivot:[0,0,0],amount:280,grip:[0,848,271],label:'中央段'}],
];
