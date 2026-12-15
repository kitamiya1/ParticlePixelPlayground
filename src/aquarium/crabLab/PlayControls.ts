import { specimens } from './Specimen';
import type { CrabSpecies as PlayId } from '../CrabAbility';

const guide: Record<PlayId,string> = {
  sawagani:'小石を正面に捉え、鋏で返して下を探ろう。通常プレイでは掘る動作の初めにも働きます。',
  fiddler:'右の大鋏を振り、正面の魚を追い込もう。捕まえるときは招きを止めて鋏を使います。',
  swimmer:'水中で遊泳かジャンプ長押し。砂に隠れて待ち、遊泳で飛び出そう。',
  sponge:'軽い物の近くで背負うと両鋏が自由に。もう一度で降ろせます。大きな荷物は目隠しにも。',
  shore:'足を張ると歩みは遅くなります。重い石を挟んだまま引いてみよう。',
  box:'外敵に正面を向けて両鋏で守ろう。横と背後は無防備です。',
  soldier:'群れと一緒に歩きながら砂の有機物をこし取ろう。同じ場所の餌は有限です。',
  mosaic:'滑らかな甲に鋏を寄せ、外敵の鋏を受け流そう。歩脚は狙われます。',
  giant:'割れる材料を右鋏で挟んでから力を溜めます。左鋏で支えて破片を運ぼう。',
};
import './play.css';

export function mountPlayControls(id: PlayId, actions: Record<PlayId,string>, blue: boolean, mm: number,
  controls: { special():void; sand():void; lock():boolean; resetCamera():void; lure?:(kind:'fish'|'shrimp'|'crayfish')=>void }) {
  const bar = document.createElement('section');
  bar.id = 'crab-play';
  bar.setAttribute('aria-label', '操作するカニの比較');
  const [name,latin,,source] = id==='sawagani'?['サワガニ','Geothelphusa dehaani','','']:specimens[id];
  const bury = id==='soldier' || id==='swimmer' || id==='box';
  bar.innerHTML = `<div class="cp-line">
    <button data-cp="menu" aria-expanded="false" aria-label="種と体格を選ぶ">${name}${blue?'・青':''} ▾</button>
    <button data-cp="special" aria-pressed="false">${actions[id]}</button>
    ${bury?'<button data-cp="sand" aria-pressed="false">潜砂</button>':''}
    </div>
    <div class="cp-line cp-small"><b>保存なし</b><output></output></div>
    <div class="cp-options" hidden>
      <label>操作種<select aria-label="操作種"></select></label>
      <label>個体差<select aria-label="個体差"><option value="small">小柄 80%</option><option value="normal">標準</option><option value="large">大柄 115%</option></select></label>
      <div class="cp-line">${id==='sawagani'?'':'<button data-cp="lock" aria-pressed="false">向き固定</button>'}<button data-cp="camera">視点を戻す</button></div>
      <p>${guide[id]}</p>
      ${controls.lure?'<div class="cp-line"><button data-cp="fish">小魚</button><button data-cp="shrimp">エビ</button><button data-cp="crayfish">外敵を出す</button></div>':''}
      <p>固有動作は U ／ LB 短押し。${bury?'潜砂は O ／ 左スティック押し込み長押し。':''}種・体格の変更で検証場をリセットします。</p>
      ${bury?'<p>潜砂は砂地で停止して操作。移動で解除します。</p>':''}

      <a href="./crab-lab.html?species=${id}&rig${blue?'&color=blue':''}">標本と制作工程</a>
      ${source?`<p><a href="https://sketchfab.com/3d-models/${source}">${latin}</a> · ffish.asia / floraZia.com · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>（軽量化・可動化・色調整）</p>`:''}
    </div>`;
  const button = (key:string) => bar.querySelector<HTMLButtonElement>('[data-cp="'+key+'"]')!;
  const menu = bar.querySelector<HTMLElement>('.cp-options')!;
  const [species, size] = bar.querySelectorAll('select');
  const url = new URL(location.href);
  for (const key of Object.keys(actions) as PlayId[]) {
    species.add(new Option(key==='sawagani'?'サワガニ':specimens[key][0],key));
    if (key==='swimmer') species.add(new Option('ガザミ・青','blue'));
  }
  species.value = blue ? 'blue' : id;
  if(id==='sawagani') size.parentElement!.style.display='none';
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
  if(controls.lure) for(const kind of ['fish','shrimp','crayfish'] as const) button(kind).onclick=()=>{
    controls.lure!(kind);
    button('menu').click();
  };
  if(id!=='sawagani') button('lock').onclick = () => button('lock').setAttribute('aria-pressed',String(controls.lock()));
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
    if(id==='sponge') special.textContent=active?'降ろす':'背負う';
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
