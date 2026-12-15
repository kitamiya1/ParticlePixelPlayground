import type { Revision } from './FieldHistory';

const owner = 'kitamiya1';
const game = owner+'/ParticlePixelPlayground';
const vault = owner+'/CrabFieldDrafts';
const file = 'src/aquarium/fieldStandard.json';
export const github = 'https://github.com/'+game;
export const site = 'https://kitamiya1.github.io/ParticlePixelPlayground/';
const api = 'https://api.github.com/';
const repo = 'repos/'+game+'/';
const privateRepo = 'repos/'+vault;
const encoder = new TextEncoder();

function to64(data:Uint8Array) {
  let result = '';
  for (let i=0;i<data.length;i+=8192) result += String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(result);
}
function decode(text:string) {
  return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(text),c=>c.charCodeAt(0)));
}

async function request(path:string,token='',method='GET',body?:unknown) {
  const res = await fetch(api+path,{method,redirect:'error',cache:'no-store',credentials:'omit',
    referrerPolicy:'no-referrer',headers:{
      Accept:'application/vnd.github+json',...(token ? {Authorization:'Bearer '+token} : {}),
      ...(body ? {'Content-Type':'application/json'} : {})
    },body:body ? JSON.stringify(body) : undefined,signal:AbortSignal.timeout(20000)});
  if (!res.ok) {
    const message:Record<number,string> = {401:'認証の有効期限を確認してください',403:'権限または利用回数の上限を確認してください',
      404:'保存先または対象が見つかりません。設定と権限を確認してください',409:'他の変更があります。一覧を更新してください',
      422:'保存が競合したか、入力が上限を超えました。履歴を確認してください'};
    throw Error('GitHub '+res.status+' '+(message[res.status] ?? '通信に失敗しました'));
  }
  return res.json();
}

export function production() {
  if (!location.href.startsWith(site)) throw Error('認証と送信は公式 Pages でのみ使えます');
}

export async function authenticate(token:string) {
  production();
  if (!/^github_pat_[a-zA-Z0-9_]+$/.test(token)) throw Error('専用の Fine-grained token を入力してください');
  if ((await request('user',token)).id!==184830508) throw Error('制作者のアカウントに限ります');
}

// 保存ごとに別パスを作る。既存ファイルの更新（sha 指定）・削除は行わない。
export async function verifyVault(token:string) {
  await authenticate(token);
  const info = await request(privateRepo,token);
  if (info.private!==true || info.owner.id!==184830508 || info.full_name!==vault)
    throw Error('専用の非公開リポジトリを確認できません');
}
export async function upload(item:Revision,token:string,bundle?:Blob) {
  await verifyVault(token);
  if (bundle&&bundle.size>9_000_000) throw Error('非公開共有は9 MBまでです。ファイルで共有してください');
  const content = to64(bundle?new Uint8Array(await bundle.arrayBuffer()):encoder.encode(JSON.stringify(item)));
  if (!bundle&&content.length > 1300000) throw Error('共有サイズを超えました。ファイルで共有してください');
  return request(privateRepo+'/contents/'+item.id+(bundle?'.aqua':'.json'),token,'PUT',{
    message:'フィールド案 '+item.name,content,branch:'main'
  });
}
export interface HistoryRow { sha:string; commit:{message:string;author:{date:string}} }
export async function listHistory(token='',page=1):Promise<HistoryRow[]> {
  if (token) await verifyVault(token);
  const path = token ? privateRepo+'/commits?' : repo+'commits?path='+file+'&';
  return request(path+'sha=main&per_page=15&page='+page,token);
}
export async function cloudVersion(sha:string,token:string):Promise<Revision|Blob> {
  await verifyVault(token);
  const commit = await request(privateRepo+'/commits/'+sha,token);
  const name = commit.files?.[0]?.filename;
  if (/^[a-f0-9-]{36}\.aqua$/.test(name)) {
    const file=await request(privateRepo+'/git/blobs/'+commit.files[0].sha,token);
    if(file.size>9_000_000||file.encoding!=='base64')throw Error('共有サイズまたは形式が不正です');
    return new Blob([Uint8Array.from(atob(file.content),c=>c.charCodeAt(0))]);
  }
  if (!/^[a-f0-9-]{36}\.json$/.test(name)) throw Error('配置の履歴ではありません');
  const result = await request(privateRepo+'/contents/'+name+'?ref='+sha,token);
  return JSON.parse(decode(result.content));
}
export async function standard(sha:string):Promise<string> {
  return decode((await request(repo+'contents/'+file+'?ref='+sha)).content);
}
export async function mainHead():Promise<string> {
  return (await request(repo+'commits/main')).sha;
}

export interface Ticket { id:string; head:string; data:string; time:number; media?:string }
export async function packet(ticket:Ticket) {
  const zip = new Blob([ticket.data]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(zip).arrayBuffer());
  const payload = to64(bytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  if (payload.length>63000 || encoder.encode(ticket.data).length>512000)
    throw Error('公開サイズの上限を超えました。複製数などを確認してください');
  return {
    title:'正式公開 '+ticket.id,
    body:'全員の正式フィールドをこの配置に置き換えます。エディターの確認番号と一致する場合だけ作成してください。\n\n'+
      '    field-v1 '+ticket.head+' '+payload+(ticket.media?'\n\n    media-v1 '+ticket.media+'\n\n':'')
  };
}

export async function submit(ticket:Ticket,token:string) {
  await authenticate(token);
  return request(repo+'issues',token,'POST',await packet(ticket));
}
export async function progress(ticket:Ticket) {
  const receipt = await fetch(site+'field-release.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (receipt.ok) {
    const deployed = await receipt.json();
    if (JSON.stringify(deployed.layout)===ticket.data)
      return {message:'公開済み · Pages の正式配置を確認しました',done:true};
  }
  const runs = await request(repo+'actions/workflows/pages.yml/runs?event=issues&actor=kitamiya1&per_page=50');
  const run = runs.workflow_runs.find((r:{display_title:string})=>r.display_title==='正式公開 '+ticket.id);
  if (!run) return {message:'GitHub の本人確認・受付待ち。作成済みならしばらくお待ちください。',done:false};
  const url = github+'/actions/runs/'+run.id;
  if (run.conclusion && run.conclusion!=='success')
    return {message:'公開停止 · 検査、競合、権限、配信を確認してください。下書きと履歴から再試行できます。',done:true,url};
  return {message:run.conclusion ? '配信完了 · Pages の反映を確認中' :
    run.status==='queued' ? '受付済み · 順番待ち' : '検査・正式反映・配信中',done:false,url};
}
