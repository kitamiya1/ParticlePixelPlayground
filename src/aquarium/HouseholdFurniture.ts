// Free Game 3D Assets の選択部品。変換と元ファイルの照合は bake_household.py。
import shelf from './OSV.bin?url&inline';
import cabinet from './CBW.bin?url&inline';
import type { Assembly, HouseholdRow } from './StudyHousehold';
import type { Point } from './StudyParts';
import { sdBox } from './aquaConst';

// 家具の比較案。面取りと部品は取得版のまま、木口、板の方向に沿う色、金物を加える。
function finish(name:string,p:Point,source:Point,shelf:boolean):Point {
  const [x,y,z]=p;
  const front=/^Door|^Drawer\d$/.test(name);
  const handle=front && z>247;
  const side=/Side|Divider|Back|Door/.test(name);
  const along=side?y:x, across=(/Side|Divider/.test(name)?z:side?x:/Top|Shelf|Bottom/.test(name)?z:y);
  const ring=across+.04*along+2.7*Math.sin(.016*along+.032*across)+1.2*Math.sin(.026*along);
  const grain=.055*Math.sin(.33*ring)+.04*Math.cos(.16*ring)+.022*Math.sin(.71*ring);
  const wood=shelf?[209,160,109]:[165,106,67];
  const base=handle?[255,208,118]:name==='Plinth'?[85,55,44]:name.includes('Runner')?[91,91,92]:
    name.includes('Back')?(shelf?[146,97,69]:[115,76,56]):wood;
  const ao=(source[0]+source[1]+source[2])/720;
  const shade=handle?1:(.56+.44*ao)*(1+grain);
  return base.map(c=>Math.min(255,Math.round(c*shade))) as Point;
}

function hardware(b:Assembly,shelf:boolean,joint:string) {
  if(shelf) {
    // 柱の外側に棚板の締結ねじと化粧キャップ。天板と二枚の棚板には木口テープ。
    for(const [y,h] of [[0,15],[290.3,12],[577.7,12],[865,15]]) {
      b.plate(0,y, y===0||y===865?145.5:142.5,390,h,1,0xb37846);
      for(const s of [-1,1])for(const z of [-106,106]) {
        const cy=y+h/2;
        b.oval([210*s,cy,z],[1.4,5.4,5.4],0x805438);
        b.oval([211*s,cy,z],[1.4,4.7,4.7],0xd8a66c);
      }
    }
    return;
  }
  // 三枚の扉の框と羽目板、蝶番。左の扉と一緒に動く部品は同じ骨に載せる。
  for(let i=0;i<3;i++) {
    const x=(i-1)*398.66, moving=joint==='Door3' && i===0;
    for(const side of [-1,1]) {
      b.plate(x+side*177,74,249,36,694,8,0x855237,moving);
      b.plate(x,side===1?727:74,249,318,41,8,0x95603c,moving);
      b.plate(x+side*157,115,247,4,612,5,0x613925,moving);
    }
    for(let j=-6;j<=6;j++) b.plate(x+j*23,116,246,3,610,2,0x79442e,moving);
    // 前板間に影の見切りを付ける。取っ手の根元には真鍮の座金。
    const tray=joint==='Drawer1' && i===1;
    b.plate(x,774,246,394,5,2,0x41281c,tray);
    for(const sign of [-1,1]) b.plate(x+sign*197,779,246,4,141,2,0x422719,tray);
    b.plate(x,839,271,129,18,6,0x4c392b,tray);
    b.plate(x,843,276.5,126,10,3,0xffcc7e,tray);
    const pullX=x+(i===0?159:-159);
    b.plate(pullX,559,271,17,168,6,0x493627,moving);
    b.plate(pullX,562,276.5,10,162,3,0xffcc7e,moving);
    for(const sign of [-1,1]) {
      b.oval([x+sign*60,848,246],[10,10,3],0xb08043,Number(tray));
      b.oval([x+(i===0?159:-159),643+sign*80,251],[10,10,4],0xc69452,Number(moving));
    }
  }
  for(const cy of [171,670]) {
    b.tube([-596,cy,224],5,57,10,0xb78852);
    b.plate(-569,cy-14,222,46,28,4,0x98724d,joint==='Door3');
  }
  b.plate(0,916,227,1198,8,8,0x69402c);
  b.plate(0,64,216,1176,7,6,0x55372b);
}

export type Contact = (name:string,lo:Point,hi:Point,bone:number)=>void;
export function furniture(b:Assembly, url:string, joint='', detailed=false, contact?:Contact) {
  b.trim=false; // 暫定承認済みの追加金物と板の輪郭は固定。
  const bytes=Uint8Array.from(atob(url.split(',')[1]), c=>c.charCodeAt(0));
  const data=new DataView(bytes.buffer);
  const decoder=new TextDecoder();
  let offset=0;
  function word() { offset+=2; return data.getUint16(offset-2,true); }
  function coord() { offset+=2; return data.getInt16(offset-2,true)/10; }
  function normal() { return data.getInt8(offset++)/127; }
  while(offset<bytes.length) {
    const n=bytes[offset++], count=word(), indices=word();
    const name=decoder.decode(bytes.subarray(offset,offset+n));
    offset+=n;
    const base=b.mb.vertexCount, bone=Number(name===joint);
    const lo:Point=[Infinity,Infinity,Infinity], hi:Point=[-Infinity,-Infinity,-Infinity];
    const points:Point[]=[], normals:Point[]=[], colors:Point[]=[];
    const vertex=(p:Point,n:Point,c:Point)=>{
      points.push(p); normals.push(n); colors.push(c);
      b.mb.vertex(...p,...n,...(detailed?finish(name,p,c,url===shelf):c),1,0,bone);
      return points.length-1;
    };
    for(let i=0;i<count;i++) {
      const p:Point=[coord(),coord(),coord()];
      for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[j]);hi[j]=Math.max(hi[j],p[j]);}
      vertex(p,[normal(),normal(),normal()],[bytes[offset++],bytes[offset++],bytes[offset++]]);
    }
    // 大きな平面だけを分割。ベベルや金物の細い三角形には元の頂点を使う。
    const mid=(a:Point,b:Point)=>a.map((v,i)=>(v+b[i])/2) as Point;
    const halves=new Map<number,number>();
    const split=(i:number,j:number)=>{
      const key=Math.min(i,j)*65536+Math.max(i,j);
      let v=halves.get(key);
      if(v===undefined) {
        v=vertex(mid(points[i],points[j]),mid(normals[i],normals[j]),mid(colors[i],colors[j]));
        halves.set(key,v);
      }
      return v;
    };
    const face=(i:number,j:number,k:number)=>{
      if(detailed) {
        const a=points[i],u=points[j].map((v,t)=>v-a[t]),v=points[k].map((v,t)=>v-a[t]);
        const area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
        if(area>1200) {
          const x=split(i,j),y=split(j,k),z=split(k,i);
          face(i,x,z);face(x,j,y);face(z,y,k);face(x,y,z);
          return;
        }
      }
      b.mb.triByNormals(base+i,base+j,base+k);
    };
    for(let i=0;i<indices;i+=3)face(word(),word(),word());
    if(contact) { contact(name,lo,hi,bone); continue; }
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
  if(detailed)hardware(b,url===shelf,joint);
}

const credit='Free Game 3D Assets ／ CC0';
export const furnitureStudies:HouseholdRow[]=[
  ['openShelfFine','三段棚・改善案','家具','幅',420,credit+'。オーク調の化粧板。木口、背板、側面のねじキャップを確認。',b=>furniture(b,shelf,'',true)],
  ['cupboardFine','食器棚・改善案','家具','幅',1220,credit+'。木目の框扉、真鍮色の引き手、蝶番、台輪。左扉が開く。',b=>furniture(b,cabinet,'Door3',true),
    {axis:'y',pivot:[-598,69,225],amount:-90,grip:[-239,643,271],label:'左扉'}],
  ['cupboardTrayFine','食器棚・改善案（引き出し）','家具','幅',1220,credit+'。引き手と座金、箱の底とレールを確認。',b=>furniture(b,cabinet,'Drawer1',true),
    {axis:'slide',pivot:[0,0,0],amount:280,grip:[0,848,271],label:'中央段'}],
  ['openShelf','三段カラーボックス','家具','幅',420,credit+'。板厚15 mmの側板と薄い背板。水換え用品をしまう棚。',b=>furniture(b,shelf)],
  ['cupboard','腰高の食器棚・扉','家具','幅',1220,credit+'。左扉を開いて棚板と仕切りを確認。',b=>furniture(b,cabinet,'Door3'),
    {axis:'y',pivot:[-598,69,225],amount:-90,grip:[-239,643,271],label:'左扉'}],
  ['cupboardTray','腰高の食器棚・引き出し','家具','幅',1220,credit+'。同じ棚の中央の引き出し。レールは本体側に固定。',b=>furniture(b,cabinet,'Drawer1'),
    {axis:'slide',pivot:[0,0,0],amount:280,grip:[0,848,271],label:'中央段'}],
];
