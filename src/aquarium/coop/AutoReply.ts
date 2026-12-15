import { bodies, type Body } from './Link';

export function shortCode(id: string, taken: Body[]) {
  const mask = taken.reduce((bits,k)=>bits | (1 << Object.keys(bodies).indexOf(k)),0);
  return 'meet3.'+id+'.'+mask.toString(16);
}

export function readShort(text: string) {
  const match = /^meet3\.([a-f0-9]{32})\.([a-f0-9]{1,2})$/.exec(text.trim().split('#').pop()!);
  if (!match) return null;
  const taken = (Object.keys(bodies) as Body[]).filter((_,i)=>parseInt(match[2],16)&(1<<i));
  return { id:match[1], taken, internet:true, auto:true };
}

// The random invitation secret stays in the URL fragment. Only its digest is public.
// No recording, directory, cached replies or relay of gameplay/media.
async function address(id: string) {
  const bytes = Uint8Array.from(id.match(/../g)!, hex => parseInt(hex,16));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const topic = 'crab-' + Array.from(hash.slice(0,16), b => b.toString(16).padStart(2,'0')).join('');
  const key = await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
  return { topic, key };
}

export async function postSignal(id: string, code: string) {
  const { topic, key } = await address(id);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(code)));
  const body = btoa(String.fromCharCode(...iv,...data));
  if (body.length > 4096) throw Error('長い返信');
  const res = await fetch('https://ntfy.sh/'+topic+'?cache=no&firebase=no', {
    method:'POST', body, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw Error('送信できません');
}

export async function listen(id: string, receive: (code: string) => void, offline: () => void, ready?: () => void) {
  const { topic, key } = await address(id);
  const ws = new WebSocket('wss://ntfy.sh/'+topic+'/ws');
  let count = 0;
  ws.onclose = offline;
  ws.onmessage = async ({ data }) => {
    if (typeof data !== 'string' || data.length > 6000) return;
    try {
      const packet = JSON.parse(data);
      if (packet.event === 'open') { ready?.(); return; }
      if (packet.event !== 'message' || typeof packet.message !== 'string') return;
      if (++count > 8) { ws.close(); return; }
      const bytes = Uint8Array.from(atob(packet.message),c=>c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
      receive(new TextDecoder().decode(plain));
    } catch { /* Ignore malformed or unauthenticated notifications. */ }
  };
  return () => { ws.onmessage = ws.onclose = null; ws.close(); };
}

export async function requestOffer(id: string, abort: AbortSignal) {
  let close: (()=>void) | undefined;
  let timer = 0;
  try {
    return await new Promise<string>((resolve,reject)=>{
      const fail = () => reject(Error('短い招待が届きません。ホストから長い招待リンクを受け取ってください。'));
      timer = window.setTimeout(fail,10000);
      abort.addEventListener('abort',fail,{once:true});
      void listen(id,code=>{
        if (code.startsWith('offer:')) resolve(code.slice(6));
      },fail,()=>{ void postSignal(id,'request').catch(fail); }).then(stop=>{
        if (abort.aborted || !timer) stop(); else close = stop;
      }).catch(fail);
    });
  } finally {
    clearTimeout(timer);
    timer = 0;
    close?.();
  }
}
