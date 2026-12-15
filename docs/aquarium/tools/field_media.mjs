// A content-addressed, append-only store. Do not use the attachment name as a path.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {check,hash,MAX_PACK,openZip,references,verify} from '../../../src/media/format.ts';

const manifest='src/aquarium/fieldMedia.json', folder='public/field-media';
const path=id=>folder+'/'+id+'.bin';
export function splitRequest(body){
  const raw=body.replaceAll('\r\n','\n').trim();
  const m=/^([\s\S]*?)\n\n    media-v1 ([a-f0-9]{64})\s+\[media-[a-f0-9]{16}\.zip\]\((https:\/\/github\.com\/user-attachments\/files\/[0-9]+\/media-[a-f0-9]{16}\.zip)\)$/.exec(raw);
  return m?{layout:m[1],digest:m[2],url:m[3]}:{layout:raw};
}
async function fetchAttachment(url){
  const signal=AbortSignal.timeout(30000);
  for(let i=0;i<3;i++){
    const target=new URL(url);
    check(target.protocol==='https:'&&!target.username&&!target.password&&!target.port&&
      (i===0?target.hostname==='github.com'&&/^\/user-attachments\/files\/\d+\/media-[a-f0-9]{16}\.zip$/.test(target.pathname):
        ['objects.githubusercontent.com','github.com','user-attachments.githubusercontent.com','github-production-user-asset-6210df.s3.amazonaws.com'].includes(target.hostname)),
      'GitHub の公開依頼に直接添付してください');
    const res=await fetch(target,{redirect:'manual',signal,credentials:'omit'});
    if([301,302,303,307,308].includes(res.status)){
      await res.body?.cancel();
      url=new URL(res.headers.get('location'),target).href;
      continue;
    }
    check(res.ok&&Number(res.headers.get('content-length'))<=MAX_PACK,'添付を取得できません');
    const chunks=[];let size=0;
    for await(const chunk of res.body){
      size+=chunk.length;check(size<=MAX_PACK);chunks.push(chunk);
    }
    return new Blob(chunks);
  }
  throw Error('添付の転送回数が多すぎます');
}
export async function accepted(layout,existing,attachment,read=fetchAttachment){
  const required=new Set([...references(layout).keys()].filter(id=>!Object.hasOwn(existing,id)));
  if(!required.size){check(!attachment.digest,'使わない素材は送信できません');return [];}
  check(attachment.digest&&attachment.url,'新しい素材には公開用 ZIP が必要です');
  const data=await read(attachment.url);
  check(await hash(data)===attachment.digest,'確認した ZIP とは異なります');
  const {items,files,header}=await openZip(data);
  check(!header.draft&&items.length===required.size);
  const result=[];
  for(const item of items){
    const {id,type,bytes,terms}=item;
    check(required.delete(id)&&terms.trim()&&!/[\x00-\x1f]/.test(terms)&&
      Object.keys(item).every(k=>['id','type','bytes','terms'].includes(k)));
    const binary=Buffer.from(await files.get(id).arrayBuffer());
    if(!type.startsWith('application/')){
      // Reject common camera and author metadata even for third-party draft imports.
      check(!/Exif\x00\x00|eXIf|iTXt|zTXt|com\.apple\.quicktime\.location|\xA9xyz|GPSLatitude|xmpmeta|LocationInformation/i.test(binary.toString('latin1')),
        '位置情報や端末メタデータを含む素材です。原本を取り込み直してください');
    }
    result.push({item:{id,type,bytes,terms},binary});
  }
  return result;
}
export async function addMedia(layout,body){
  const existing=JSON.parse(readFileSync(manifest,'utf8'));
  const additions=await accepted(layout,existing,splitRequest(body));
  if(!additions.length)return;
  mkdirSync(folder,{recursive:true});
  for(const {item,binary} of additions){
    writeFileSync(path(item.id),binary,{flag:'wx'});
    existing[item.id]=item;
  }
  writeFileSync(manifest,JSON.stringify(existing,null,2)+'\n');
}
export async function checkMedia(layout){
  const known=JSON.parse(readFileSync(manifest,'utf8'));
  for(const id of references(layout).keys()){
    const item=known[id];
    check(item?.id===id,'未公開の素材が含まれています');
    await verify(item,new Blob([readFileSync(path(id))]));
  }
}
