// Run once on a fresh ?trial=lab&nosave&play=... page. Reload after probing.
export function checkAbility(a=window.__aqua) {
  const {ability:s,crab:c,enemy,view,grab,grabL,input,rig,save}=a;
  if(!a.world.stand.lab||!save.saver.suspended||new URLSearchParams(location.search).get('play')!==s.id)
    throw Error('保存なしの固有動作検証場専用');
  const assert=(v,m)=>{if(!v)throw Error(s.id+' '+m+' / '+s.note)};
  const step=n=>a.step(n);
  const click=(id='special')=>document.querySelector('[data-cp="'+id+'"]').click();
  const render=view.render, frozen=a.freeze, oldPads=Object.getOwnPropertyDescriptor(navigator,'getGamepads');
  const buttons=Array.from({length:17},()=>({value:0,pressed:false}));
  const pad={connected:true,id:'trial',index:0,mapping:'standard',axes:[0,0,0,0],buttons};
  function press(i,n){buttons[i].pressed=true;step(n);buttons[i].pressed=false;step(2)}
  try {
    view.render=()=>{};
    a.freeze=false;
    step(35);
    if(s.canBury){
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
      step(3);
      press(10,34); step(116);
      assert(s.bury&&s.depth===1&&s.concealment>.8,'パッド潜砂');
      input.touchMove={x:1,y:0};step(2);input.touchMove={x:0,y:0};
      assert(!s.bury&&!s.concealment,'移動で解除');
      step(48);
      enemy.debugLose('clawL');
      click('sand');step(2);
      assert(!s.bury,'欠損中の潜砂');
      enemy.debugRestore('clawL');step(2);
      click('sand');step(8);
      assert(s.bury&&s.depth>0,'再生後の潜砂');
      click('sand');step(55);
      assert(!s.depth,'手動解除');
      press(4,4);
    }else if(s.id==='giant'||s.id==='shore'){
      a.hold=true;step(26);
      assert(grab.holding,'右で試料を把持');
      click();
    }else click();
    switch(s.id){
      case 'giant':{
        const before=grab.holding;
        step(50);assert(a.fractures.stats.splits===0,'溜め');
        step(60);assert(a.fractures.stats.splits===1&&grab.holding&&grab.holding!==before,'破片の保持');
        assert(a.fractures.pieces.has(grab.holding)&&!s.active,'一度の入力で一回');
        a.hold=false;step(20);assert(!grab.held,'鋏を開く');
        break;
      }
      case 'shore':
        step(30);assert(c.footing>1&&grab.holding,'荷重時の踏ん張り');
        click();step(2);assert(c.footing===1&&grab.holding,'解除しても保持');break;
      case 'sponge':{
        step(180);
        const p=s.cargo;
        assert(p&&p.p[1]>c.y+1.5*c.radius&&s.concealment>0&&!grab.held&&!grabL.held,'背負い');
        a.hold=true;step(15);a.hold=false;step(15);
        assert(s.cargo===p,'鋏を使っても背負う');
        click();step(4);assert(!p.held&&!s.cargo,'降ろす');
        click();step(4);assert(s.cargo,'背負い直す');
        enemy.debugLose('L2');enemy.debugLose('L3');step(2);
        assert(!s.cargo&&!p.held,'背負い脚欠損');break;
      }
      case 'soldier':{
        const n=a.eat.nutrition.total;
        step(160);
        const fed=a.eat.nutrition.total;
        assert(s.group>0&&fed>n,'群れの採餌');
        step(70);assert(a.eat.nutrition.total===fed,'同じ砂は有限');
        input.touchMove={x:0,y:1};step(98);
        assert(a.eat.nutrition.total>fed,'新しい砂で再開');break;
      }
      case 'fiddler':
        step(29);assert(s.signal>.3&&rig.display.power>.3&&a.life.fish.some(f=>f.debug),'招きと小魚');
        enemy.debugLose('clawR');step(2);assert(!s.active&&!s.signal,'大鋏欠損');break;
      case 'swimmer':
        step(35);assert(c.state==='swim','遊泳');
        enemy.debugLose('L3');enemy.debugLose('R3');step(6);
        assert(!s.active&&!c.shape.travel.swim,'遊泳脚欠損');break;
      case 'sawagani':{
        const p=a.props.props.find(p=>p.id==='trial-stone');
        step(40);assert(Math.hypot(p.p[0]-p.home[0],p.p[2]-p.home[2])>.2,'石返し');break;
      }
      case 'box':
      case 'mosaic':{
        step(32);
        const hit=(id,k)=>s.deflect(id,c.x+k*Math.sin(c.heading),c.z+k*Math.cos(c.heading));
        assert(hit('body',1)&&hit('body',-1)===(s.id==='mosaic'),'防御方向');
        assert(!hit('L1',-1),'歩脚');
        click();step(2);assert(!hit('body',1),'防御解除');break;
      }
    }
    assert(rig.bones.every(m=>m.elements.every(Number.isFinite)),'関節');
    assert(save.store.stats.writes===0,'セーブ書き込み');
    return s.id+' OK';
  }finally{
    if(oldPads) Object.defineProperty(navigator,'getGamepads',oldPads);
    else delete navigator.getGamepads;
    a.hold=false; input.touchMove={x:0,y:0}; view.render=render; a.freeze=frozen;
  }
}
