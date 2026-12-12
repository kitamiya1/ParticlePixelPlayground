// aquarium.html?nosave の開発サーバーで実行。実データに触れない。
export async function testAlbum(a=window.__aqua){
  const store=a.save.store;
  const check=(pass,why)=>{if(!pass)throw new Error(why);};
  check(store.kind==='memory','保存なしの画面だけで実行');
  const album=store.album(123,true);
  const p={crab:'c1',at:456,place:'広場',name:'比較',note:'',image:new Blob(['test'],{type:'image/jpeg'})};
  check(!album.persistent,'一時');
  check(!await album.add({...p,image:new Blob([new Uint8Array(256*1024+1)])}),'容量');
  for(let i=0;i<album.limit;i++)check(await album.add(p),'登録');
  check(!await album.add(p),'満杯');
  const keys=await album.keys();
  check(keys.length===album.limit&&(await album.read(keys[0])).crab===p.crab,'一意な鍵');
  check((await album.read('current'))===null,'通常スロット');
  check((await album.read(keys[0].replace('/123/','/124/')))===null,'別の世界');
  await album.remove(keys[0]);
  check((await album.keys()).length===album.limit-1&&await album.add(p),'空きの再利用');
  return 'アルバムの容量・キー分離 OK';
}
