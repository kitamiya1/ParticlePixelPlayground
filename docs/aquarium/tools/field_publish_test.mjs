// Node 24。GitHub への投稿や配置ファイルへの書き込みは行わない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packet } from '../../../src/aquarium/FieldRemote.ts';
import { differences, canonical } from '../../../src/aquarium/FieldHistory.ts';
import { candidate } from './field_publish.mjs';
import {accepted,splitRequest} from './field_media.mjs';
import {layer,pack,zip,hash,references} from '../../../src/media/format.ts';
import { readLandscape } from '../../../src/aquarium/LandscapeData.ts';

const owner = {id:184830508};
const env = {GITHUB_EVENT_NAME:'issues',GITHUB_REF:'refs/heads/main',GITHUB_SHA:'a'.repeat(40),
  GITHUB_ACTOR_ID:String(owner.id),GITHUB_TRIGGERING_ACTOR:'kitamiya1'};
const layout = {format:'aqua-field',version:2,objects:{'equip:light':{t:[1,0,0]}},clones:[],pipes:{},equip:{},note:'検証'};
const ticket = {head:env.GITHUB_SHA,id:'b'.repeat(16),data:JSON.stringify(layout)};
const issue = {user:owner,...await packet(ticket)};
const event = {action:'opened',sender:owner,repository:{owner,id:1467113258},issue};
assert.deepEqual(candidate(event,env),layout);
const bed = '[1,[134225920,1201,1,1503],[],[[2,0,1,0,1,0]]]';
const withTerrain = {...layout,objects:{...layout.objects,'terrain:substrate':{a:{landscape:bed}}}};
const request = await packet({...ticket,data:JSON.stringify(withTerrain)});
const received = candidate({...event,issue:{...issue,...request}},env);
assert.deepEqual(received,withTerrain);
const restored = readLandscape(received.objects['terrain:substrate'].a.landscape);
assert.equal(restored.cells.size,2);
assert.equal(restored.details.length,1);
for (const invalid of ['[1,[0,12],[],[]]','[1,[],[[1,2]],[]]','[1,[],[],[[99,0,1,0,1,0]]]']) {
  assert.throws(()=>readLandscape(invalid));
}
assert.deepEqual(candidate({...event,issue:{...issue,body:issue.body.replaceAll('\n','\r\n')}},env),layout);
for (const change of [{action:'edited'},{sender:{id:2}},{repository:{owner,id:1}},
  {issue:{...issue,user:{id:2}}},{issue:{...issue,title:'公開'}},{issue:{...issue,body:'別の依頼'}}]) {
  assert.throws(()=>candidate({...event,...change},env));
}
for (const change of [{GITHUB_REF:'refs/heads/test'},{GITHUB_ACTOR_ID:'1'},{GITHUB_TRIGGERING_ACTOR:'other'},
  {GITHUB_SHA:'b'.repeat(40)},{GITHUB_EVENT_NAME:'push'}]) {
  assert.throws(()=>candidate(event,{...env,...change}));
}
for (const data of ['{"__proto__":{}}',JSON.stringify({...layout,path:'other'}),JSON.stringify({...layout,equip:[]})]) {
  const bad = await packet({...ticket,data});
  assert.throws(()=>candidate({...event,issue:{...issue,...bad}},env));
}
await assert.rejects(packet({...ticket,data:'x'.repeat(512001)}));
const original = readFileSync(new URL('../../../src/aquarium/fieldStandard.json',import.meta.url),'utf8');
assert.deepEqual(differences(original,canonical(JSON.parse(original))),[]);
assert.equal(differences(ticket.data,JSON.stringify({...layout,objects:{}}))[0].key,'objects equip:light');
console.log('field publish · round trip, owner, ref, race, schema, size and diff OK');
const image=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')]);
const item={id:await hash(image),type:'image/png',bytes:image.size,terms:'test'};
const mediaLayout=structuredClone(layout);
const attr=JSON.stringify(layer(item.id));
mediaLayout.clones.push({id:'prop:media~1',src:'prop:media',a:{picture0:attr}});
mediaLayout.objects.tv={a:{picture1:attr}};
assert.equal(references(mediaLayout).get(item.id),2);
const file=await zip(pack({items:[item]},[image]));
const msg=await packet({...ticket,data:JSON.stringify(mediaLayout),media:await hash(file)});
const filename='media-'+ticket.id+'.zip';
const body=msg.body+'['+filename+'](https://github.com/user-attachments/files/123/'+filename+')';
const attachment=splitRequest(body);
assert.deepEqual(candidate({...event,issue:{...issue,body}},env),mediaLayout);
const additions=await accepted(mediaLayout,{},attachment,async()=>file);
assert.deepEqual(additions[0].item,item);
assert.equal(additions.length,1);
assert.equal(splitRequest(body.replace('github.com','example.org')).digest,undefined);
await assert.rejects(accepted(layout,{},attachment));
await assert.rejects(accepted(mediaLayout,{},{}));
await assert.rejects(accepted(mediaLayout,{},attachment,async()=>file.slice(0,-1)));
for(const bad of [{...item,terms:''},{...item,type:'text/html'},{...item,id:'../outside'},{...item,name:'private'}]){
  const data=await zip(pack({items:[bad]},[image]));
  await assert.rejects(accepted(mediaLayout,{},{...attachment,digest:await hash(data)},async()=>data));
}
assert.deepEqual(await accepted(mediaLayout,{[item.id]:item},{}),[]);
console.log('media · ZIP, digest, duplicate, reference, missing, type, license and host OK');
