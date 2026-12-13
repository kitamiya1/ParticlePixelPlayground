import type { Vector3 } from 'three';
import './tubuca.css';

const stages = [
  ['source','原本','920,544 面'],
  ['light','軽量化直後','31,000 面'],
  ['parts','分離・修復','43 部位'],
  ['bind','骨格設定後','31,400 面'],
];

export function showStages(chains:Vector3[][]){
  const section=document.createElement('section');
  section.id='stages';
  section.innerHTML=`<div class="bar"><h2>シオマネキの制作工程</h2>
    <nav aria-label="工程の撮影方向"><button value="front">正面</button><button value="back">背面</button><button value="belly">腹面</button></nav></div>
    <p>同じ向き・縮尺の Blender レンダリングです。画像を選ぶと拡大できます。原本も右大鋏に向きをそろえています。</p>
    <div class="plates"></div>
    <div class="bar"><label><input type="checkbox" checked> 骨格の支点を表示</label><a href="#view">動作を確認 ↑</a></div>
    <p>分離図の青緑は甲と基節、橙から青は付け根から先端までの各節です。鋏の掌と不動指は緑、可動指は青です。</p>`;
  document.querySelector('footer')!.before(section);
  const plates=section.querySelector('.plates')!;
  const toggle=section.querySelector('input')!;
  const buttons=section.querySelectorAll('button');
  function draw(view:string){
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.value===view));
    plates.innerHTML=stages.map(([key,title,count])=>{
      const file=key+'-'+view;
      const src=new URL(`./tubuca/${file}.webp`,import.meta.url).href;
      return `<a href="${src}" target="_blank" rel="noopener"><b>${title}<small>${count}</small></b>
        <div><img loading="lazy" src="${src}" alt="${title}">${key==='bind'?'<svg viewBox="0 0 1080 1080" aria-hidden="true"></svg>':''}</div></a>`;
    }).join('');
    const svg=plates.querySelector('svg')!;
    const scale=206/.29;
    function project(p:Vector3){
      const vertical=view==='front'?-p.y:view==='back'?p.z:-p.z;
      return [540+scale*p.x,540+scale*vertical];
    }
    svg.innerHTML=chains.map((row,i)=>{
      const pts=row.map(project);
      const paths=i===8||i===9?[[0,1,2,4],[5,6]]:[row.map((_,i)=>i)];
      return paths.map(ids=>`<polyline points="${ids.map(k=>pts[k]).join(' ')}"/>`+
        ids.map(k=>`<circle cx="${pts[k][0]}" cy="${pts[k][1]}" r="5"/>`).join('')).join('');
    }).join('');
    toggle.onchange=()=>{svg.style.display=toggle.checked?'':'none';};
    svg.style.display=toggle.checked?'':'none';
  }
  for(const b of buttons)b.onclick=()=>draw(b.value);
  draw('front');
  if(location.hash==='#stages')section.scrollIntoView();
}
