// 入力は GitHub 固定イベントだけ。リクエストからファイル名・ref・コマンドを受け取らない。
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {splitRequest,addMedia} from './field_media.mjs';

const target = 'src/aquarium/fieldStandard.json';
const owner = 184830508;
const check = (ok,message) => { if (!ok) throw Error(message); };

export function candidate(event,env) {
  const {issue,repository,sender,action} = event;
  check(env.GITHUB_EVENT_NAME==='issues' && action==='opened' && env.GITHUB_REF==='refs/heads/main' &&
    repository.id===1467113258 && repository.owner.id===owner && sender.id===owner &&
    issue.user.id===owner && !issue.pull_request && env.GITHUB_ACTOR_ID===String(owner) &&
    env.GITHUB_TRIGGERING_ACTOR==='kitamiya1','本人の新規公開依頼に限ります');
  check(/^正式公開 [a-f0-9]{16}$/.test(issue.title),'確認番号が不正です');
  const match = /^全員の正式フィールドをこの配置に置き換えます。エディターの確認番号と一致する場合だけ作成してください。\n\n    field-v1 ([a-f0-9]{40}) ([\w-]{1,63000})$/.exec(splitRequest(issue.body).layout);
  check(match && match[1]===env.GITHUB_SHA,'依頼形式が不正、または main が更新されました。差分を再確認してください');
  const raw = gunzipSync(Buffer.from(match[2],'base64url'),{maxOutputLength:512000});
  const layout = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw), (key,value)=>{
    check(!['__proto__','constructor','prototype'].includes(key),'禁止されたキー');
    if (typeof value==='number') check(Number.isFinite(value),'数値が不正です');
    return value;
  });
  check(Object.keys(layout).every(k=>['format','version','objects','clones','pipes','equip','note'].includes(k)),'未対応の項目');
  check(layout.note===undefined || typeof layout.note==='string','メモの形式');
  check(layout.equip && typeof layout.equip==='object' && !Array.isArray(layout.equip) &&
    Object.values(layout.equip).every(Number.isFinite),'設備の形式');
  for (const obj of [...Object.values(layout.objects),...layout.clones]) {
    check(obj.deleted===undefined || typeof obj.deleted==='boolean','削除指定の形式');
    check(obj.a===undefined || (obj.a && typeof obj.a==='object' && !Array.isArray(obj.a)),'属性の形式');
  }
  return layout;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const layout = JSON.parse(readFileSync(target,'utf8'));
  if (process.argv[2]==='receipt') {
    writeFileSync('dist/field-release.json',JSON.stringify({layout,enabled:process.env.PUBLISH_ENABLED==='true'}));
  } else {
    const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
    const next = candidate(event,process.env);
    check(!isDeepStrictEqual(layout,next),'すでに同じ正式配置です');
    await addMedia(next,event.issue.body);
    writeFileSync(target,JSON.stringify(next,null,2)+'\n');
  }
}
