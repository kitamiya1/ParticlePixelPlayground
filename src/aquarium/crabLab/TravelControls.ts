import { Travel, vectors, type Direction } from './SpeciesMotion';

const names:Record<Direction,string>={
  frontLeft:'左前',forward:'前進',frontRight:'右前',left:'左へ',right:'右へ',
  backLeft:'左後',backward:'後退',backRight:'右後',turnLeft:'左旋回',turnRight:'右旋回',
};

export function travelControls(move:Travel,choose:(dir:Direction)=>void){
  const panel=document.createElement('section');
  panel.className='travel';
  const p=move.profile;
  panel.innerHTML='<div><b>'+(p.preferred==='forward'?(p.backward<p.forward*.5?'前進':'前後移動'):'横移動')+'が得意</b> · 歩脚 '+p.support+'対 <output></output></div>'+
    '<nav aria-label="カニから見た移動方向"></nav>';
  const buttons=panel.querySelector('nav')!,status=panel.querySelector('output')!;
  const initial=new URLSearchParams(location.search).get('dir');
  if(initial&&Object.hasOwn(vectors,initial))move.direction=initial as Direction;
  for(const [key,label] of Object.entries(names)){
    const button=document.createElement('button');
    button.value=key;button.textContent=label;
    button.setAttribute('aria-pressed',String(key===move.direction));
    button.onclick=()=>{
      for(const b of buttons.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
      move.direction=key as Direction;
      choose(move.direction);
    };
    buttons.append(button);
  }
  return {panel,update(){
    status.textContent=(move.airborne?'遊泳 ':'')+move.speed.toFixed(2)+' wu/s'+(Math.abs(move.omega)>.01?' · '+Math.round(Math.abs(move.omega)*180/Math.PI)+'°/秒':'');
  }};
}
