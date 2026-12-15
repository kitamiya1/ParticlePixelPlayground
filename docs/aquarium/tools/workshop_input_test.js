// 試し場の起動直後に実行。実入力と同じイベント・Gamepad の読み取り・物理更新を通す。
import { FIELD_TRIAL } from '/src/aquarium/AquaField.ts';

export function run(device='keys', a=window.__aqua) {
  const check=(ok,msg)=>{if(!ok)throw Error(device+' / '+msg)};
  check(FIELD_TRIAL==='workshop' && a.save.store.kind==='memory','試し場のみ');
  const start=new URLSearchParams(location.search).get('start') || 'tin';
  check(!a.focus.on && !a.grab.held && !a.grabL.held && !a.freeze,'起動直後の状態で実行');
  const step=n=>a.step(n), key=(code,down=true)=>window.dispatchEvent(
    new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
  const tap=code=>{key(code);key(code,false)};
  const tin=a.equip.joints.get('prop:trial-pencilTin');
  const both=()=>check(a.grabL.held===tin.press && tin.hands.slice(0,2).includes(a.grab.held),'留め金とふたの独立把持');
  const leftOnly=()=>check(a.grabL.held===tin.press && !a.grab.held,'左だけ保持');
  const free=()=>check(!a.focus.on && !a.grab.held && !a.grabL.held &&
    !a.pad.lockL && !a.pad.lockR && !a.input.touchGrabLatch && !a.input.touchGrabLatchL,'通常に復帰・両手解放');
  try {
    if(start==='hose'){
      const hose=a.flex.bodies.get('flex:hose~1');
      step(90);
      key('KeyE');step(16);
      check(!a.grab.held,'離れた場所で吸着');
      key('KeyW');
      for(let i=0;i<36 && !a.grab.held;i++)step(1);
      key('KeyW',false);
      check(hose.grips.includes(a.grab.held),'空振りから給水ホース');
      tap('Tab');key('KeyE',false);step(10);
      check(hose.grips.includes(a.grab.held),'ホースを集中へ持ち込む');
      tap('Tab');step(5);tap('KeyE');step(8);free();
      return 'ホースに歩み寄る・保持・解放';
    }
    check(start==='tin' && tin.value===0,'筆箱の開始位置で実行');
    if(device==='keys'){
      key('KeyQ');key('KeyE');step(16);both();
      tap('Tab');key('KeyQ',false);key('KeyE',false);step(15);both();
      const up=a.focus.scheme==='screen'?'ArrowUp':'PageUp';
      key(up);step(50);key(up,false);
      check(tin.value>=.028,'右を持ち上げる');
      tap('Enter');step(10);leftOnly();
      tap('Tab');step(6);leftOnly();
      // 1フレームより短い押し直しも取りこぼさない。
      tap('KeyQ');
    } else if(device==='pad'){
      const orig=Object.getOwnPropertyDescriptor(navigator,'getGamepads');
      const pad={index:0,id:'test',mapping:'standard',connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
      const button=(i,value)=>Object.assign(pad.buttons[i],{value,pressed:value>.5});
      const press=i=>{button(i,1);step(3);button(i,0);step(3)};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
      try {
        button(6,1);button(7,1);step(16);both();
        press(1);step(12);both();
        const screen=a.focus.scheme==='screen';
        button(5,screen?0:1);pad.axes=[0,0,screen?0:.09,-1];step(50);
        check(tin.value>=.028 && Math.abs(a.focus.R.roll)<.01,'高さ調整と手首の分離');
        pad.axes.fill(0);button(5,0);press(14);
        button(6,0);button(7,0);step(8);leftOnly();
        press(1);leftOnly();press(6);
      } finally {
        if(orig)Object.defineProperty(navigator,'getGamepads',orig);
        else delete navigator.getGamepads;
        a.pad.clear();
      }
    } else if(device==='touch'){
      check(a.focusTouch && a.uiPrefs.prefs.grabMode==='toggle','タッチ有効・通常はタップ式');
      const send=(q,t,id,x=0,y=0)=>document.querySelector(q).dispatchEvent(
        new PointerEvent('pointer'+t,{pointerId:id,pointerType:'touch',buttons:t==='up'?0:1,
          bubbles:true,cancelable:true,clientX:x,clientY:y}));
      const button=q=>{send(q,'down',10);send(q,'up',10)};
      const zone=(t,i,y)=>send(i<3?'.fzone.L':'.fzone.R',t,i,i<3?140:730,y);
      const scheme=a.uiPrefs.prefs.focusScheme;
      document.querySelector('.menu-btn.focus').click();
      button('.flayout');step(40);
      try {
        check(a.focusTouch.root.classList.contains('four'),'4本指へ切替');
        // 左右とも空のまま閉じてから目標へ動かす。
        for(let i=1;i<=4;i++)zone('down',i,i%2?175:275);
        const move=(lx,rx,ly,ry)=>{
          for(let i=1;i<=4;i++)send(i<3?'.fzone.L':'.fzone.R','move',i,
            i<3?140+lx:730+rx,(i%2?198:252)+(i<3?ly:ry));
          step(18);
        };
        move(0,0,0,0);move(-69,39,-64,-25);step(10);both();
        move(-69,39,-64,-135);step(12);
        check(tin.value>=.028,'右2本だけ上げる');
        zone('up',3,63);step(3);both();
        zone('up',4,117);step(8);leftOnly();
        button('.fexit');zone('up',1,134);zone('up',2,188);step(8);leftOnly();
        button('.tb.grabL');
      } finally {
        if (a.focusTouch.root.classList.contains('four')) button('.flayout');
        check(a.uiPrefs.prefs.focusScheme===scheme,'4本指で保存設定を変更');
      }
    } else throw Error('keys / pad / touch');
    step(90);free();
    check(tin.value===1,'筆箱が最後まで開く');
    return device+' / 筆箱・片手保持・通常へ復帰・解放';
  } finally {
    a.input.releaseAll();
  }
}
