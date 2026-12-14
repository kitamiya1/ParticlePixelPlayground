import { specimens } from './Specimen';
import type { PlayId } from './Playable';
import './play.css';

export function mountPlayControls(id: PlayId, actions: Record<PlayId,string>, blue: boolean, mm: number,
  controls: { special():void; sand():void; lock():boolean; resetCamera():void }) {
  const bar = document.createElement('section');
  bar.id = 'crab-play';
  bar.setAttribute('aria-label', '操作するカニの比較');
  const [name,latin,,source] = specimens[id];
  const bury = id==='soldier' || id==='swimmer';
  bar.innerHTML = `<div class="cp-line">
    <button data-cp="menu" aria-expanded="false" aria-label="種と体格を選ぶ">${name}${blue?'・青':''} ▾</button>
    <button data-cp="special" aria-pressed="false">${actions[id]}</button>
    ${bury?'<button data-cp="sand" aria-pressed="false">潜砂</button>':''}
    </div>
    <div class="cp-line cp-small"><b>保存なし</b><output></output></div>
    <div class="cp-options" hidden>
      <label>操作種<select aria-label="操作種"></select></label>
      <label>個体差<select aria-label="個体差"><option value="small">小柄 80%</option><option value="normal">標準</option><option value="large">大柄 115%</option></select></label>
      <div class="cp-line"><button data-cp="lock" aria-pressed="false">向き固定</button><button data-cp="camera">視点を戻す</button></div>
      <p>種・体格の変更で検証場をリセット。向き固定で前後左右の速度を比較できます。把持と登攀が固有動作に優先します。</p>
      ${bury?'<p>潜砂は砂地で停止して操作。移動で解除します。</p>':''}
      ${id==='swimmer'?'<p>水中で遊泳ボタンかジャンプ長押し。スタミナを使います。</p>':''}
      <a href="./crab-lab.html?species=${id}&rig${blue?'&color=blue':''}">標本と制作工程</a>
      ${source?`<p><a href="https://sketchfab.com/3d-models/${source}">${latin}</a> · ffish.asia / floraZia.com · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>（軽量化・可動化・色調整）</p>`:''}
    </div>`;
  const button = (key:string) => bar.querySelector<HTMLButtonElement>('[data-cp="'+key+'"]')!;
  const menu = bar.querySelector<HTMLElement>('.cp-options')!;
  const [species, size] = bar.querySelectorAll('select');
  const url = new URL(location.href);
  for (const key of Object.keys(actions) as PlayId[]) {
    species.add(new Option(specimens[key][0],key));
    if (key==='swimmer') species.add(new Option('ガザミ・青','blue'));
  }
  species.value = blue ? 'blue' : id;
  size.value = url.searchParams.get('individual') || 'normal';
  if (size.selectedIndex<0) size.value='normal';
  species.onchange = size.onchange = () => {
    url.searchParams.set('play',species.value==='blue'?'swimmer':species.value);
    if (species.value==='blue') url.searchParams.set('color','blue');
    else url.searchParams.delete('color');
    url.searchParams.set('individual',size.value);
    location.assign(url.href);
  };
  button('menu').onclick = () => {
    menu.hidden = !menu.hidden;
    button('menu').setAttribute('aria-expanded',String(!menu.hidden));
  };
  button('camera').onclick = () => { controls.resetCamera(); button('menu').click(); };
  button('lock').onclick = () => button('lock').setAttribute('aria-pressed',String(controls.lock()));
  const special = button('special'), sand = button('sand'), info = bar.querySelector('output')!;
  special.onclick = controls.special;
  if (sand) sand.onclick = controls.sand;
  for (const event of ['pointerdown','touchstart','wheel']) bar.addEventListener(event,e=>e.stopPropagation());
  document.body.append(bar);
  let last = '';
  function refresh(width:number, active:boolean, buried:boolean, note:string) {
    const status = '甲幅 '+Number(width.toFixed(1))+' mm　'+note;
    const key = status + active + buried;
    if (last===key) return;
    last = key;
    special.setAttribute('aria-pressed',String(active));
    if (sand) {
      sand.setAttribute('aria-pressed',String(buried));
      sand.textContent = buried?'出る':'潜砂';
    }
    info.textContent = status;
  }
  refresh(mm,false,false,'');
  return refresh;
}
