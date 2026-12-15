import { IS_APP } from '../AquaPlatform';

// 小さな入口だけを常駐させ、一覧と画面は初回の操作時に読む。
const enabledKey = 'aqua.hub.active';
const browser = window.top === window && !IS_APP;
let shortcut: HTMLButtonElement | undefined;
let observer: MutationObserver | undefined;
let modals: MutationObserver | undefined;
let loading = false;
export const hub = {
  open: false,
  release: () => {},
  beforeLeave: async () => true,
};

function disable() {
  try { sessionStorage.removeItem(enabledKey); } catch { /* このページだけ */ }
  observer?.disconnect();
  modals?.disconnect();
  shortcut?.remove();
  shortcut = undefined;
}

function enable() {
  if (shortcut) return;
  try { sessionStorage.setItem(enabledKey, '1'); } catch { /* 左上の操作でも開ける */ }
  const b = shortcut = document.createElement('button');
  b.id = 'aqua-hub-key';
  b.type = 'button';
  b.textContent = '開発';
  b.title = '開発メニュー（上下にドラッグで移動）';
  b.setAttribute('aria-label','開発メニュー');
  b.style.cssText = 'position:fixed;display:block!important;visibility:visible;z-index:2147483646;top:42%;left:env(safe-area-inset-left,0px);width:46px;min-width:0;height:44px;min-height:0;padding:0;margin:0;border:1px solid #76bcb6;border-radius:0 14px 14px 0;background:#06323bea;color:#a7f5dc;font:bold 13px sans-serif;touch-action:none;pointer-events:auto;box-shadow:0 2px 10px #00182050';
  let origin = 0, moved = false;
  b.onpointerdown = e => { e.stopPropagation(); moved=false; origin=e.clientY; b.setPointerCapture(e.pointerId); };
  b.onpointermove = e => {
    if (!b.hasPointerCapture(e.pointerId) || Math.abs(e.clientY-origin)<6 && !moved) return;
    moved=true;
    b.style.top = Math.max(4, Math.min(innerHeight-48,e.clientY-22))/innerHeight*100+'%';
  };
  b.onclick = e => { e.stopPropagation(); if (!moved || !e.detail) void openHub(); };
  // モーダルの外は inert。タイトル、休憩、制作ダイアログでも同じボタンに戻れるようにする。
  const place = () => {
    if (hub.open) return;
    const target = Array.from(document.querySelectorAll('dialog[open]')).at(-1) ?? document.body;
    if (b.parentElement !== target) target.append(b);
    // ゲーム中の HUD 全体の書き換えは監視しない。
    observer?.disconnect();
    observer?.observe(document.body,{childList:true});
    if (target!==document.body) observer?.observe(target,{childList:true});
  };
  observer = new MutationObserver(()=>{ if (!b.isConnected) place(); });
  modals=new MutationObserver(place);
  modals.observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']});
  place();
}

export async function openHub() {
  if (!browser || loading || hub.open) return;
  loading=true;
  try {
    const { showHub } = await import('./menu');
    enable();
    hub.release();
    hub.open=true;
    showHub(disable);
  } catch {
    hub.open=false;
    alert('開発メニューを読み込めませんでした。通信を確認してもう一度お試しください。');
  } finally { loading=false; }
}

if (browser) {
  try { if (sessionStorage.getItem(enabledKey)==='1') enable(); } catch { /* 記憶しない */ }
  let first=0, taps=0, last='';
  window.addEventListener('pointerup', e=>{
    if (hub.open || !e.isPrimary || e.button!==0) return;
    const target = (e.target as Element).closest('.sea-title .sea-logo,.sea-menu header h2');
    const key = target ? 'title' : e.clientX<48 && e.clientY<64 ? 'corner' : '';
    if (!key || (key==='corner' && document.getElementById('dev-board'))) return;
    const now=performance.now();
    if (key!==last || now-first>2400) { taps=0; first=now; last=key; }
    if (++taps===5) { taps=0; void openHub(); }
  }, true);
  // ゲームと背面のダイアログに検索中のキーを渡さない。
  for (const type of ['keydown','keyup'] as const) window.addEventListener(type,e=>{
    if (hub.open) e.stopImmediatePropagation();
  },true);
}
