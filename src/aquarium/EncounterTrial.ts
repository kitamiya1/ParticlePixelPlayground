import { CRAY_STATE_LABEL, CRAY_TUNE } from './AquaCrayfish';
import { baseCreatureSize } from './AquaCreatureSize';
import type { EnemySystem } from './AquaEnemy';
import type { AquaFriends } from './AquaFriends';
import type { Equip } from './AquaEquip';
import type { AquaLife } from './AquaLife';
import type { AquaCamera } from './AquaCamera';
import type { AquariumWorld } from './AquariumWorld';
import type { CrabController } from './CrabController';
import './encounter.css';

interface Context {
  world:AquariumWorld; crab:CrabController; enemy:EnemySystem; camera:AquaCamera;
  equip:Equip; life:AquaLife; friends:AquaFriends; params:URLSearchParams; lab:boolean;
  resetMate:(p:{x:number;y:number;z:number;heading:number})=>void;
  time:(seconds:number)=>void;
  toast:(msg:string)=>void;
}

// 通常の配置・入力・物理を使う。条件を変える時はページごとやり直し、部位や拘束を持ち越さない。
export function mountEncounter({world,crab:c,camera,enemy,equip,life,friends,params,lab,resetMate,time,toast}:Context) {
  const cf=enemy.cf;
  const panel=document.createElement('details');
  panel.id='encounter';
  panel.innerHTML=`<summary>岩陰の稽古　·　保存なし</summary>
    <div><label>相手<select name="opponent">
      <option value="adult">ザリガニ 70 mm</option><option value="small">小柄 46 mm</option>
      <option value="large">大柄 86 mm</option><option value="shrimp">エビの追い込み</option>
    </select></label>
    <label>環境<select name="clock"><option value="day">昼</option><option value="night">夜</option></select></label>
    <label>仲間<select name="help"><option value="solo">ひとり</option><option value="rescue">救助に同行</option><option value="guard">見張り</option></select></label>
    <label>気質<select name="temper"><option value="normal">自然</option><option value="shy">慎重</option><option value="bold">強気</option></select></label></div>
    <p>鋏を引いたら横へ。空の鋏を閉じて受け、踏み込んで押す。集中では相手の鋏や尾を狙おう。</p>
    <p>左 Q　右 E　集中 Tab　食べる J　自切 T</p>
    <footer><button>始める</button><button>粒餌を落とす</button></footer>`;
  document.body.append(panel);
  for (const e of ['pointerdown','touchstart','wheel','contextmenu']) panel.addEventListener(e,event=>event.stopPropagation());
  const fields=Array.from(panel.querySelectorAll('select'));
  const [opponent,clock,helper,temper]=fields;
  for (const field of fields) {
    const choice=params.get(field.name);
    if (choice && Array.from(field.options).some(o=>o.value===choice)) field.value=choice;
  }
  const [start,drop]=panel.querySelectorAll('button');
  const title=panel.querySelector('summary')!;
  const hint=panel.querySelector('p')!;
  let playing=false;
  enemy.testOn=false;
  enemy.setPresent(false);
  function begin() {
    const query=new URLSearchParams(params);
    for (const field of fields) query.set(field.name,field.value);
    query.set('go','1');
    if (playing) { location.assign('?'+query); return; }
    const hunting=opponent.value==='shrimp';
    CRAY_TUNE.size=baseCreatureSize('crayfish')*(opponent.value==='large'?86:opponent.value==='small'?46:70)/70;
    cf.temperament=temper.value==='bold'?1:temper.value==='shy'?0:undefined;
    enemy.resizeCray();
    time(clock.value==='night'?495:195);
    // 比較用の種はその検証場の出発点を優先し、通常は水底の平らな一角を探す。
    const r=hunting?1.05:Math.max(2.1,cf.s*1.55+c.radius);
    const floor=(x:number,z:number)=>world.surfaceBelow(x,8,z);
    let ready=false;
    for (const [cx,cz] of [[c.x,c.z],[0,-4],[2,-5],[-4,-4],[3,-2],[-2,-6],[1,-7]]) {
      const y=floor(cx,cz);
      if (world.waterLevelAt(cx,y,cz)-y<.85 || world.contactSolid(cx,y+c.radius,cz)<c.radius*.87) continue;
      for (let i=0;i<12;i++) {
        const h=i*Math.PI/6, x=cx+Math.sin(h)*r, z=cz+Math.cos(h)*r, fy=floor(x,z);
        if (Math.abs(fy-y)>.38 || world.waterLevelAt(x,fy,z)-fy<cf.clearR*2 ||
            !cf.fits(x,fy,z,h+Math.PI) || !cf.lineClear([cx,y+c.radius,cz],[x,fy+cf.clearR,z])) continue;
        c.teleport(cx,cz,y+.025);
        c.heading=h;
        camera.frameSubject(c,Math.max(3.1,r*1.25),.84);
        if (helper.value!=='solo') {
          const mx=cx+.83*Math.cos(h),mz=cz-.83*Math.sin(h);
          resetMate({x:mx,y:floor(mx,mz)+.02,z:mz,heading:h});
          const n=friends.npc('mate')!;
          n.home[0]=mx; n.home[1]=mz;
          friends.greet(n);
          friends.ask(n,helper.value==='guard'?'guard':'rescue');
        }
        if (hunting) {
          life.spawnShrimp(x,z,.34);
          hint.textContent='そっと近づき、片方の鋏で驚かせて、逃げ道でもう一方を閉じる。挟んだまま J で食べる。';
        } else {
          cf.setHome(x,z);
          cf.homeYaw=h+Math.PI;
          enemy.testOn=true;
          enemy.setPresent(true);
          cf.hunger=.82;
          cf.cooldown=1;
        }
        ready=true;
        break;
      }
      if (ready) break;
    }
    if (!ready) { toast('開けた水底に移動して、もう一度始めてください'); return; }
    playing=true;
    panel.open=false;
    start.textContent='やり直す';
    drop.disabled=false;
    const refresh=()=>{
      const state=hunting?'エビを追う':!cf.present?'捕食完了':cf.holding?'捕まった！ 逆へ引く':
        cf.state==='windup'?'横へかわす':CRAY_STATE_LABEL[cf.state];
      const text='稽古 · 保存なし　'+state;
      if (title.textContent!==text) title.textContent=text;
    };
    refresh();
    window.setInterval(refresh,200);
  }
  start.onclick=begin;
  drop.disabled=true;
  drop.onclick=()=>{
    if (equip.pellets.length>=12) return toast('水底にある餌を使おう');
    const h=c.heading+.68,x=c.x+Math.sin(h)*1.95,z=c.z+Math.cos(h)*1.95,y=world.surfaceBelow(x,8,z)+.15;
    if (world.waterLevelAt(x,y,z)<=y || world.contactSolid(x,y,z)<.1) return toast('開けた水底に向こう');
    equip.spawnPellet([x,y,z],[0,0,0]).wake();
    panel.open=false;
  };
  panel.open=true;
  if (lab) hint.textContent+='　種の能力は U。ここでは水質を越えた比較ができます。';
  if (params.get('go')==='1') begin();
}
