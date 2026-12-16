// 通常のセーブ・確定した個人配置とは別の追記専用履歴。自動分だけ世代を制限する。
export interface Revision {
  id: string;
  time: number;
  name: string;
  data: string;
  base: string;
  auto: boolean;
}

let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const lab=new URLSearchParams(globalThis.location?.search).has('mediaLab');
    const request = indexedDB.open('aqua.fieldStudio.v1'+(lab?'.mediaLab':''),1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('history',{keyPath:'id'}).createIndex('time','time');
    };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onsuccess = () => resolve(request.result);
  });
}

export async function versions() {
  const db = await open();
  return new Promise<Revision[]>((resolve,reject)=>{
    const request = db.transaction('history').objectStore('history').index('time').getAll();
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function archive(name:string,data:string,base:string,auto=false) {
  const item:Revision = {id:crypto.randomUUID(),time:Date.now(),name,data,base,auto};
  const db = await open();
  return new Promise<Revision>((resolve,reject)=>{
    const tx = db.transaction('history','readwrite');
    const store = tx.objectStore('history');
    store.add(item);
    if (auto) {
      let count = 0;
      const cursor = store.index('time').openCursor(null,'prev');
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) return;
        if (entry.value.auto && ++count > 24) entry.delete();
        entry.continue();
      };
    }
    tx.oncomplete = () => resolve(item);
    tx.onabort = () => reject(tx.error ?? Error('履歴の保存に失敗しました'));
  });
}

// キー順の異なる旧ファイルも同じ配置とみなす。配列の順序は保持。
export function canonical(value:unknown):string {
  return JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}

export function differences(before:string,after:string) {
  function rows(text:string) {
    const layout = JSON.parse(text);
    const result = new Map<string,string>();
    for (const [key,group] of Object.entries(layout)) {
      if (key==='clones') {
        for (const clone of layout.clones) result.set('複製 '+clone.id,canonical(clone));
        result.set('複製の順序',canonical(layout.clones.map((c:{id:string})=>c.id)));
      } else if (['objects','pipes','equip'].includes(key)) {
        for (const [id,value] of Object.entries(group as object)) result.set(key+' '+id,canonical(value));
      } else result.set(key,canonical(group));
    }
    return result;
  }
  const a = rows(before), b = rows(after);
  return [...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k))
    .map(key=>({key,before:a.get(key),after:b.get(key)}));
}
