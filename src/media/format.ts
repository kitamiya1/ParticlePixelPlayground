// Portability boundary. No DOM, network, editor or engine state. Also used by the Pages gate.
export const MAX_PACK=9_000_000, MAX_ITEM=8_500_000;
export const mediaId=/^[0-9a-f]{64}$/;
export const types=['image/jpeg','image/png','video/mp4','video/webm','application/x-aqua-mesh'] as const;
export type Kind=typeof types[number];
export type Item={id:string;type:Kind;bytes:number;terms:string};
export type Layer={
  ids:string[]; fit:number; zoom:number; x:number; y:number; angle:number; opacity:number; light:number;
  dots:boolean; loop:boolean; mute:boolean; volume:number; power:number; play:boolean; on:boolean;
  width:number; height:number; u:number; v:number; depth:number;
};
export function layer(id:string):Layer {
  return {ids:[id],fit:0,zoom:1,x:0,y:0,angle:0,opacity:1,light:1,dots:false,loop:true,mute:true,volume:.6,
    power:0,play:true,on:true,width:1,height:1,u:0,v:0,depth:0};
}
export function check(ok:unknown,why='素材データを確認できません'):asserts ok {if(!ok)throw Error(why);}
export function readLayer(value:unknown):Layer{
  check(typeof value==='string'&&value.length<2048);
  const v=JSON.parse(value), sample=layer('');
  check(v&&Array.isArray(v.ids)&&v.ids.length>=1&&v.ids.length<=8&&v.ids.every((x:unknown)=>typeof x==='string'&&mediaId.test(x)));
  check(Object.keys(v).every(k=>Object.hasOwn(sample,k))&&Object.entries(sample).every(([k,d])=>
    typeof d==='number'?Number.isFinite(v[k])&&Math.abs(v[k])<=360:typeof v[k]===typeof d));
  check(v.width>0&&v.height>0&&v.zoom>0&&v.opacity>=0&&v.opacity<=1&&v.volume>=0&&v.volume<=1);
  return v;
}
type Entry={a?:Record<string,unknown>;deleted?:boolean};
type Layout={objects:Record<string,Entry>;clones:(Entry&{id:string;src:string})[]};
export function surfaces(layout:Layout){
  const out:{id:string;face:number;settings:Layer}[]=[];
  function visit(id:string,e:Entry){
    if(e.deleted)return;
    for(const [k,v] of Object.entries(e.a??{}))if(/^picture[0-5]$/.test(k))out.push({id,face:+k[7],settings:readLayer(v)});
  }
  for(const [id,e] of Object.entries(layout.objects))visit(id,e);
  for(const c of layout.clones)visit(c.id,c);
  check(out.length<=64,'素材を貼れる面は64面までです');
  return out;
}
export function references(layout:Layout){
  const counts=new Map<string,number>();
  for(const {settings} of surfaces(layout))for(const id of settings.ids)counts.set(id,(counts.get(id)??0)+1);
  return counts;
}
export async function hash(data:Blob){
  const digest=await crypto.subtle.digest('SHA-256',await data.arrayBuffer());
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function validate(data:Uint8Array,type:Kind){
  check(data.length>=16&&data.length<=MAX_ITEM,'ゲーム用の素材は1点8.5 MBまでです');
  const dv=new DataView(data.buffer,data.byteOffset,data.byteLength), magic=dv.getUint32(0);
  if(type==='image/png')check(magic===0x89504e47&&dv.getUint32(4)===0x0d0a1a0a);
  else if(type==='image/jpeg')check(magic>>>8===0xffd8ff&&dv.getUint16(data.length-2)===0xffd9);
  else if(type==='video/mp4')check(dv.getUint32(4)===0x66747970);
  else if(type==='video/webm')check(magic===0x1a45dfa3);
  else {
    check(type===types[4]&&magic===0x41514d31);
    const n=dv.getUint32(4,true),frames=dv.getUint32(8,true),duration=dv.getFloat32(12,true);
    check(n>0&&n%3===0&&n<=90000&&frames>=1&&frames<=60&&duration>=0&&duration<=6&&data.length===16+n*(frames*6+3));
  }
}
export async function verify(item:Item,blob:Blob){
  check(typeof item.id==='string'&&mediaId.test(item.id)&&item.bytes===blob.size&&item.bytes<=MAX_ITEM&&
    typeof item.terms==='string'&&item.terms.length<=180&&types.includes(item.type));
  validate(new Uint8Array(await blob.arrayBuffer()),item.type);
  check(await hash(blob)===item.id,'破損した素材です。元の端末から再度書き出してください');
}
export function pack(header:unknown,parts:Blob[]){
  const json=new TextEncoder().encode(JSON.stringify(header)), n=new DataView(new ArrayBuffer(4));
  n.setUint32(0,json.length,true);
  return new Blob([n.buffer,json,...parts],{type:'application/octet-stream'});
}
export async function unpack(data:Blob,limit=4_000_000){
  const size=new DataView(await data.slice(0,4).arrayBuffer()).getUint32(0,true);
  check(size>0&&size<=limit&&size+4<=data.size);
  const header=JSON.parse(await data.slice(4,size+4).text());
  check(Array.isArray(header?.items)&&header.items.length<=512);
  const items:Item[]=header.items, files=new Map<string,Blob>();
  let offset=size+4;
  for(const item of items){
    check(Number.isSafeInteger(item.bytes)&&item.bytes>=16&&item.bytes<=MAX_ITEM&&!files.has(item.id));
    const blob=data.slice(offset,offset+item.bytes,item.type);
    await verify(item,blob);
    files.set(item.id,blob);
    offset+=item.bytes;
  }
  check(offset===data.size);
  return {header,items,files};
}

// A single STORE entry. The receiver never extracts paths or inflates arbitrary archives.
export async function zip(data:Blob){
  const name=new TextEncoder().encode('media.bin'), n=name.length;
  check(data.size+98+2*n<=MAX_PACK,'新規公開分は合計9 MBまでです。分けて公開してください');
  let crc=-1;
  for(const b of new Uint8Array(await data.arrayBuffer())){
    crc^=b;
    for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const local=new DataView(new ArrayBuffer(30)),dir=new DataView(new ArrayBuffer(46)),end=new DataView(new ArrayBuffer(22));
  local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(12,33,true);
  local.setUint32(14,~crc,true);local.setUint32(18,data.size,true);local.setUint32(22,data.size,true);local.setUint16(26,n,true);
  dir.setUint32(0,0x02014b50,true);dir.setUint16(4,20,true);
  new Uint8Array(dir.buffer).set(new Uint8Array(local.buffer,4),6);
  end.setUint32(0,0x06054b50,true);end.setUint16(8,1,true);end.setUint16(10,1,true);
  end.setUint32(12,46+n,true);end.setUint32(16,30+n+data.size,true);
  return new Blob([local.buffer,name,data,dir.buffer,name,end.buffer],{type:'application/zip'});
}
export async function openZip(data:Blob){
  check(data.size<=MAX_PACK);
  const payload=data.slice(39,-77);
  check(await hash(await zip(payload))===await hash(data),'公開素材 ZIP が一致しません');
  return unpack(payload,200000);
}
