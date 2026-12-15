// Vite の ?trial=machines&start=...&nosave で各経路を新規に開く。
import { validateSave, encodeSaveFile, decodeSaveFile } from '/src/aquarium/AquaSave.ts';
import { FIELD_TRIAL, FIELD_REG } from '/src/aquarium/AquaField.ts';
import { kind } from '/src/aquarium/MachineParts.ts';

export function run(device='keys',a=window.__aqua){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  check(FIELD_TRIAL==='machines' && a.save.store.kind==='memory','工作の試し場専用');
  const {machines:m,crab,props}=a, step=n=>a.step(n);
  const part=k=>m.items.filter(p=>kind(p.id)===k);
  const deck=part('deck')[0],cell=part('cell')[0];
  const key=(code,on=true)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
  const tap=code=>{key(code);key(code,false)};
  const result=[];
  const group=()=>m.group(deck);
  const save=()=>{
    const snap=decodeSaveFile(encodeSaveFile(a.save.gather()));
    const v=validateSave(snap,a.save.ctx);
    check(v.ok&&v.data.equip.machines.links.length===m.links.size,'接続の保存');
    const n=m.links.size;
    m.restore(v.data.equip.machines);
    check(m.links.size===n,'接続の復元');
    delete snap.equip.machines;
    check(validateSave(snap,a.save.ctx).ok,'旧セーブ');
    result.push('保存・復元・旧形式');
  };
  const start=new URLSearchParams(location.search).get('start')||'car';
  check(FIELD_REG.get('prop:kit-wheel').ops.create,'登録');
  step(18);
  if(start==='loose'){
    const axle=part('axle'),wheel=part('wheel');
    // 接合操作の単体検査。運搬を省き、つかんだ後の距離・相手・空き口と版の再検証を通す。
    const join=(p,t,x,y,z,slot)=>{
      props.place(p,[deck.p[0]+x,deck.p[1]+y,deck.p[2]+z],[0,0,0,1]);
      const actor={id:'a',hands:[p],at:[p.p[0]+Math.sign(x)*.44,p.p[1]+.32,p.p[2]],radius:.24};
      const pick=m.choices(actor).find(c=>c.command.target===t.id&&c.command.slot===slot);
      check(pick,'接続候補 '+p.id);
      check(!m.apply({...actor,hands:[]},pick.command),'保持の再検査');
      check(!m.apply({...actor,id:'b'},pick.command),'本人の再検査');
      check(m.apply(actor,pick.command),'接続 '+p.id);
      check(!m.apply(actor,pick.command),'古い版を拒否');
    };
    for(let i=0;i<2;i++){
      const s=2*i-1;
      join(axle[i],deck,0,.23,s*1.27,i);
      for(let j=0;j<2;j++)join(wheel[2*i+j],axle[i],(2*j-1)*1.17,.27,s*.79,j);
    }
    step(36);
    check(group().wheels.length===4 && group().body.contact && deck.p[1]>4.92,'四輪台車の接地');
    result.push('ばらの車軸・車輪で台車、競合拒否');
    save();
  }else if(start==='raft'){
    step(90);
    check(crab.grounded && Math.abs(crab.y-deck.p[1]-.08)<.12 && deck.p[1]>5.5,'いかだの支持と浮力');
    result.push('乗ったまま浮く');
  }else if(start==='lift'){
    const platform=part('deck')[1],y=platform.p[1];
    tap('KeyU');step(125);
    check(platform.p[1]>y+.64,'巻き上げ');
    tap('KeyU');step(100);tap('KeyU');step(12);
    check(platform.p[1]<y+.52 && !group().direction,'反転・停止');
    save();
    check(m.lines.size===1,'ひも復元');
    result.push('上昇・下降・停止');
  }else{
    if(start!=='ride'){
      check(m.power(group()).missing==='電池','断線');
      const old=Object.getOwnPropertyDescriptor(navigator,'getGamepads');
      const pad={index:0,id:'test',mapping:'standard',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
      const btn=(i,v)=>Object.assign(pad.buttons[i],{value:v,pressed:v>.5});
      const touch=()=>{for(const t of ['down','up'])document.querySelector('#touch-ui .grab:not(.grabL)').dispatchEvent(new PointerEvent('pointer'+t,{pointerId:10,pointerType:'touch',buttons:t==='up'?0:1,bubbles:true,cancelable:true}))};
      const act=()=>{
        if(device==='pad'){btn(3,1);step(2);btn(3,0)}
        else if(device==='touch')document.querySelector('.machine-controls button').click();
        else tap('KeyU');
        step(6);
      };
      try{
        if(device==='pad'){
          Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
          btn(7,1);
        }else if(device==='touch')touch();
        else key('KeyE');
        step(20);
        check(a.grab.holding===cell,'右鋏で電池');
        if(device==='focus'){
          tap('Tab');key('KeyE',false);step(20);
          check(a.grab.holding===cell&&a.focus.on,'集中へ持ち込み');
        }
        act();
        check(m.links.get(cell)===deck&&a.grab.holding===cell,'固定と保持');
        if(device==='focus'){
          act();check(!m.links.has(cell)&&a.grab.holding===cell,'外しても保持');
          act();check(m.links.get(cell)===deck,'付け直し');
          tap('Enter');step(10);tap('Tab');
        }else if(device==='pad')btn(7,0);
        else if(device==='touch')touch();
        else key('KeyE',false);
        step(28);
        check(!a.grab.held && !m.power(group()).missing,'解放と通電');
      }finally{
        if(device==='pad'){
          if(old)Object.defineProperty(navigator,'getGamepads',old);else delete navigator.getGamepads;
          a.pad.clear();
        }
        key('KeyE',false);
      }
      result.push(device+' 電池の把持・固定・解放');
      save();
      if(device!=='keys')return result;
      key('KeyW');step(118);key('KeyW',false);step(12);
    }
    check(crab.grounded && crab.y>4.96,'車に登る');
    const z=deck.p[2],cz=crab.z;
    tap('KeyU');step(72);
    check(group().direction===1 && deck.p[2]<z-.7 && crab.z<cz-.62 && crab.grounded,'乗車と走行');
    result.push('乗車走行 '+(z-deck.p[2]).toFixed(2));
  }
  return result;
}
