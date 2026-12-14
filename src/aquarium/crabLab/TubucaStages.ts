import type { Vector3 } from 'three';
import './tubuca.css';

type Meta={centre:number[],radius:number,counts:Record<string,number>};
const meta=import.meta.glob<Meta>('./review/*/review.json',{import:'default',eager:true});
const photos=import.meta.glob<string>('./review/*/*.webp',{import:'default',eager:true});
const tubuca:Meta={centre:[250,0,250],radius:103,counts:{source:920544,light:31000,split:30162,parts:43,bind:31400}};

export function showStages(chains:Vector3[][],id:string,name:string){
  const {centre,radius,counts}=id==='fiddler'?tubuca:meta[`./review/${id}/review.json`];
  const reference=!counts.source;
  const stages=[['source','原本'],['light','軽量化直後'],['split',id==='box'?'甲の抽出':'分離直後'],['parts',id==='box'?'部位を再構成':reference?'部位別の造形':counts.split?'切断面の修復後':'分離・修復'],['bind','骨格設定後']]
    .filter(([key])=>counts[key]);
  const section=document.createElement('section');
  section.id='stages';
  section.innerHTML=`<div class="bar"><h2>${name}の制作工程</h2>
    <nav aria-label="工程の撮影方向"><button value="front">正面</button>${counts.split||id==='mitten'?'<button value="side">側面</button>':''}<button value="back">背面（真上）</button><button value="belly">腹面</button></nav></div>
    <p>同じ向き・縮尺の Blender レンダリングです。画像を選ぶと拡大できます。${id==='fiddler'?'原本も右大鋏に向きをそろえています。':reference?'実物資料に基づき各部を別々に造形したため、分離図と骨格設定後の2段階です。':''}</p>
    <div class="plates"></div>
    <div class="bar"><label><input type="checkbox" checked> 骨格の支点を表示</label><a href="#view">動作を確認 ↑</a></div>
    <p>分離図の青緑は甲と基節、橙から青は付け根から先端までの各節です。鋏の掌と不動指は緑、可動指は青です。</p>`;
  document.querySelector('footer')!.before(section);
  const plates=section.querySelector<HTMLElement>('.plates')!;
  if(counts.split)plates.classList.add('five');
  if(reference)plates.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';
  const toggle=section.querySelector('input')!;
  const buttons=section.querySelectorAll('button');
  function draw(view:string){
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.value===view));
    plates.innerHTML=stages.map(([key,title])=>{
      const count=counts[key].toLocaleString()+(key==='parts'?' 部位':' 面');
      const file=key+'-'+view;
      const src=id!=='fiddler'?photos[`./review/${id}/${file}.webp`]:new URL(`./tubuca/${file}.webp`,import.meta.url).href;
      return `<a href="${src}" target="_blank" rel="noopener"><b>${title}<small>${count}</small></b>
        <div><img loading="lazy" src="${src}" alt="${title}">${key==='bind'?'<svg viewBox="0 0 1080 1080" aria-hidden="true"></svg>':''}</div></a>`;
    }).join('');
    const svg=plates.querySelector('svg')!;
    const scale=2*radius/.29;
    function project(p:Vector3){
      if(view==='side')return [540-2*(centre[2]-250)-scale*p.z,540-2*centre[1]-scale*p.y];
      const vertical=view==='front'?-p.y:view==='back'?p.z:-p.z;
      const offset=view==='front'?-centre[1]:view==='back'?centre[2]-250:250-centre[2];
      return [540+2*(centre[0]-250)+scale*p.x,540+2*offset+scale*vertical];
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
