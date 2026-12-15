// Node 24。GitHub への投稿や配置ファイルへの書き込みは行わない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packet } from '../../../src/aquarium/FieldRemote.ts';
import { differences, canonical } from '../../../src/aquarium/FieldHistory.ts';
import { candidate } from './field_publish.mjs';

const owner = {id:184830508};
const env = {GITHUB_EVENT_NAME:'issues',GITHUB_REF:'refs/heads/main',GITHUB_SHA:'a'.repeat(40),
  GITHUB_ACTOR_ID:String(owner.id),GITHUB_TRIGGERING_ACTOR:'kitamiya1'};
const layout = {format:'aqua-field',version:2,objects:{'equip:light':{t:[1,0,0]}},clones:[],pipes:{},equip:{},note:'検証'};
const ticket = {head:env.GITHUB_SHA,id:'b'.repeat(16),data:JSON.stringify(layout)};
const issue = {user:owner,...await packet(ticket)};
const event = {action:'opened',sender:owner,repository:{owner,id:1467113258},issue};
assert.deepEqual(candidate(event,env),layout);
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
