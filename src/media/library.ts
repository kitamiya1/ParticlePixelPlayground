import {check,hash,pack,unpack,verify,zip,MAX_PACK,type Item,type Kind} from './format';

export type Card=Item & {name:string;category:string;source?:string;originalBytes?:number;thumb?:Blob;
  shared?:boolean;size?:number[];profile?:string};
export type Product={file:Blob;thumb:Blob;size:number[];profile?:string};
let db:Promise<IDBDatabase>|undefined;
function open(){
  return db??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('aqua.media.v1',1);
    req.onupgradeneeded=()=>{
      const cards=req.result.createObjectStore('cards',{keyPath:'id'});
      cards.createIndex('source','source');
      req.result.createObjectStore('files');
      req.result.createObjectStore('originals');
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>{db=undefined;reject(req.error);};
  });
}
function result<T>(r:IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
}
async function write(run:(tx:IDBTransaction)=>void){
  const tx=(await open()).transaction(['cards','files','originals'],'readwrite');
  const done=new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(Error('端末に保存できません。空き容量を確認してください'));
  });
  run(tx);
  await done;
}
const itemOf=({id,bytes,type,terms}:Item)=>({id,bytes,type,terms});
export const bytesLabel=(n:number)=>n<1000000?Math.ceil(n/1000)+' KB':(n/1000000).toFixed(2)+' MB';

export class Library {
  readonly published:Record<string,Item>;
  constructor(published:Record<string,Item>){this.published=published;}
  async list():Promise<Card[]>{
    const rows:Card[]=await result((await open()).transaction('cards').objectStore('cards').getAll());
    const ids=new Set(rows.map(r=>r.id));
    for(const item of Object.values(this.published))if(!ids.has(item.id))rows.push({...item,name:'公開素材 '+item.id.slice(0,8),category:'正式公開'});
    return rows;
  }
  async card(id:string):Promise<Card|undefined>{
    const item=this.published[id];
    return await result((await open()).transaction('cards').objectStore('cards').get(id))??
      (item&&{...item,name:'公開素材 '+id.slice(0,8),category:'正式公開'});
  }
  async import(file:File,convert:(file:File)=>Promise<Product>){
    check(file.size>0&&file.size<=64_000_000,'原本は1点64 MBまでです');
    const source=await hash(file);
    const prior:Card|undefined=await result((await open()).transaction('cards').objectStore('cards').index('source').get(source));
    if(prior&&await this.local(prior.id))return prior;
    const {file:game,thumb,size,profile}=await convert(file);
    const id=await hash(game), old=await this.card(id);
    const row:Card={id,type:game.type as Kind,bytes:game.size,terms:'',name:file.name.slice(0,100),category:'',
      ...old,source:old?.source??source,originalBytes:old?.originalBytes??file.size,thumb,size,profile};
    await verify(row,game);
    await write(tx=>{
      tx.objectStore('originals').put(file,source);
      tx.objectStore('files').put(game,id);
      tx.objectStore('cards').put(row);
    });
    return row;
  }
  async edit(id:string,changes:Partial<Pick<Card,'name'|'category'|'terms'|'shared'>>){
    await write(tx=>{
      const store=tx.objectStore('cards'),r=store.get(id);
      r.onsuccess=()=>{if(r.result)store.put({...r.result,...changes});};
    });
  }
  async local(id:string):Promise<Blob|undefined>{
    return result((await open()).transaction('files').objectStore('files').get(id));
  }
  async original(source:string):Promise<File|undefined>{
    return result((await open()).transaction('originals').objectStore('originals').get(source));
  }
  async game(id:string,privateOK=true){
    const publicItem=this.published[id];
    // Private identifiers never become network requests, even when a draft is incomplete.
    if(privateOK){
      const file=await this.local(id).catch(()=>undefined);
      if(file&&await hash(file)===id)return file;
    }
    check(publicItem,'この端末に素材がありません。制作ファイルを復元してください');
    const res=await fetch('./field-media/'+id+'.bin',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
    check(res.ok,'公開素材を取得できません');
    const blob=(await res.blob()).slice(0,publicItem.bytes+1,publicItem.type);
    await verify(publicItem,blob);
    return blob;
  }
  async bundle(ids:Iterable<string>,draft?:unknown){
    const items:(Item|Card)[]=[],parts:Blob[]=[];
    let total=0;
    for(const id of ids){
      if(this.published[id])continue;
      const row=await this.card(id);
      check(row,'欠損素材 '+id.slice(0,8)+' を復元または差し替えてください');
      if(!draft)check(row.terms.trim(),row.name+' の公開利用条件を記入してください');
      const file=await this.game(id);
      total+=file.size;
      check(total<=(draft?60_000_000:MAX_PACK),'素材の合計が上限を超えています');
      await verify(row,file);
      items.push(draft?{...itemOf(row),name:row.name,category:row.category,size:row.size,profile:row.profile}:itemOf(row));
      parts.push(file);
    }
    const data=pack({items,draft},parts);
    return draft?data:zip(data);
  }
  async restore(data:Blob,refs:(draft:unknown)=>Map<string,number>,shared=false){
    check(data.size<=64_000_000);
    const {header,items,files}=await unpack(data),wanted=refs(header.draft);
    const rows:Card[]=[];
    for(const item of items as Card[]){
      check(wanted.has(item.id)&&typeof item.name==='string'&&typeof item.category==='string');
      const old=await this.card(item.id);
      const size=Array.isArray(item.size)&&item.size.length<=3&&item.size.every(n=>Number.isFinite(n)&&n>0)?item.size:undefined;
      rows.push({...itemOf(item),name:item.name.slice(0,100),category:item.category.slice(0,48),size,
        profile:typeof item.profile==='string'?item.profile.slice(0,500):undefined,...old,shared:old?.shared||shared});
    }
    for(const id of wanted.keys())check(files.has(id)||this.published[id],'制作ファイルに必要な素材がありません');
    await write(tx=>{for(const row of rows){
      tx.objectStore('cards').put(row);tx.objectStore('files').put(files.get(row.id)!,row.id);
    }});
    return header.draft;
  }
}
export function download(file:Blob,name:string){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(file);a.click();
  window.setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
