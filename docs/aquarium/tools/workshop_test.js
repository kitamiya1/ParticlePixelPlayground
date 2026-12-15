// Vite の aquarium.html?trial=workshop で実行。通常セーブ・配置は変更しない。
// await (await import('/docs/aquarium/tools/workshop_test.js')).run()
import { validateSave } from '/src/aquarium/AquaSave.ts';
import { GrabSystem, Prop, HOLD_CTX, PROP_TUNE } from '/src/aquarium/AquaGrab.ts';
import { FIELD_TRIAL, FIELD_REG } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';

export function run(a=window.__aqua){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  check(FIELD_TRIAL==='workshop'&&a.save.store.kind==='memory','試し場のみ');
  const {equip:e,props,world,flex,air,crab}=a,t=1/60;
  const id=k=>'prop:trial-'+k,part=k=>e.joints.get(id(k));
  const tick=(n=1,blocks=[])=>{for(let i=0;i<n;i++)e.update(t,blocks)};
  const grip=(h,off=0)=>{const p=[...h.center];p[0]+=off;h.aim(p);h.onGrab()};
  const pull=(h,x,y,z)=>{const p=h.gripPoint();h.stepHeld(t,p,[p[0]+x,p[1]+y,p[2]+z])};
  const old={...HOLD_CTX},saved=e.toSave(0),ring=props.fieldBodies.get(id('spareRing')),home=[...ring.p];
  const tube=flex.bodies.get('equip:airTube'),hose=flex.bodies.get('flex:hose~1');
  const jet=()=>world.stand.hoseJets.get(hose.id);
  const results=[];
  try{
    // 候補の選択だけを既存の手から隔離。表面までの距離、腕の長さ、遮蔽は実際の判定を使う。
    const tip=[-23,-10,-1.5], claw={pinch:tip,anchor:tip,shoulder:[-23,-10,-1.25],reachErr:0};
    const picker=new GrabSystem(world,props);
    const pick=(kind,offset=0,held=true)=>{
      const item=new Prop('test',kind,1,[tip[0]+offset,tip[1],tip[2]],0,{semi:[.025,.025,.025]});
      picker.ghosts=()=>[item];
      return picker.pick(claw,tip,.26,held,held)?.prop===item;
    };
    check(!pick('weed')&&!pick('pebble')&&pick('weed',0,false)&&pick('pebble',0,false),'小石と水草は押した時だけ');
    check(pick('rod')&&!pick('rod',.18),'手元の道具だけを自動把持');
    results.push('長押しと誤吸着');
    HOLD_CTX.arm=8;HOLD_CTX.friction=14;
    const tin=part('pencilTin'),hand=tin.hands[0];
    tin.set(0);
    grip(hand);pull(hand,0,.08,0);tick(8);
    check(!tin.value&&hand.held,'単独で留め金を貫通');
    grip(tin.press);tick(10);hand.onRelease();tin.press.onRelease();tick(100);
    check(tin.value===1&&world.contactSolid(-23,-12+31*.0232,-3)>.16,'筆箱の開口');
    tin.set(0);
    check(world.contactSolid(-23,-12+31*.0232,-3)<0,'蓋と当たり判定');
    grip(tin.press);tick();tin.press.onRelease();tick(100);
    check(tin.value===1,'片手で押してすぐ放した留め金');
    tin.set(0);
    results.push('筆箱・留め金・片手開き');
    const d=part('drawers'),[r,l]=d.hands;
    d.set(0);grip(r,.1);HOLD_CTX.arm=3;
    pull(r,0,0,.1);tick(5);
    check(d.value===0,'片腕の上限');
    grip(l,-.1);pull(l,0,0,.1);tick(25);
    check(d.value>0,'左右合力');
    r.onRelease();l.onRelease();HOLD_CTX.arm=8;
    const def=FIELD_PROP_DEFS.find(s=>s.id===id('drawers'));
    const clone=def.shape(k=>k==='handleDrag'?1:0).articulate({t:[5,0,0],r:[0,90,0],s:[1,1,1]},[0,0,0]);
    const h=clone.hands[0],x=h.center[0],was=d.value;
    grip(h);pull(h,.1,0,0);clone.step(t,[],props,()=>{});
    check(h.center[0]>x&&was===d.value,'回転した別個体');
    check(FIELD_REG.get(id('drawers')).attrs.some(a=>a.key==='handleDrag'),'抵抗の登録');
    const endGrip=h.nearest([h.center[0],h.center[1],h.center[2]+1.3]);
    check(endGrip && endGrip.d<.01 && clone.hands[2].span,'回転後の長い横棒と上縁');
    results.push('両腕・回転・独立性・端の把持');
    const bin=part('pedalBin'),p=bin.press.center,y=p[1]+.21;
    // 踏み板の手前から壁へ押す。旧処理では最初の1刻みで壁内へ約 .29 飛んでいた。
    for (const z of [-1.69,-1.55]) {
      props.place(ring,[-31,y,z],ring.homeQ);
      const body={x:-31,y:y-.24,z:z+.15,radius:.24,speed:0};
      for(let i=0;i<24;i++){
        const before=ring.p[2];
        props.updateMany(t/2,body,[]);
        check(Math.abs(ring.p[2]-before)<=PROP_TUNE.maxStep && ring.p[2]>-1.75,'ろ材の壁抜け');
      }
    }
    results.push('踏み板の前壁・押し込み');
    props.place(ring,[p[0],p[1]+.19,p[2]],ring.homeQ);tick(180);
    check(bin.value===1,'踏み板のろ材');
    props.place(ring,ring.home,ring.homeQ);tick(340);
    check(bin.value===0,'戻りばね');
    tick(40,[{x:p[0],y:p[1]+.1,z:p[2],r:.1}]);
    check(bin.value>0,'仲間サイズの接地');
    const pedalDef=FIELD_PROP_DEFS.find(s=>s.id===id('pedalBin'));
    const rotated=pedalDef.shape(k=>k==='handleDrag'?1:0).articulate({t:[5,0,0],r:[0,90,0],s:[1,1,1]},[0,0,0]);
    const [px,py,pz]=rotated.press.center;
    rotated.step(t,[{x:px,y:py+.1,z:pz+1.16,r:.1}],props,()=>{});
    check(rotated.value>0,'回転後の踏み板の端');
    results.push('踏み板・ろ材・復帰・回転');
    const door=part('serviceBox'),rope=flex.bodies.get('flex:rope~1'),pin=rope.pins[0];
    const g=rope.grips[0],end=rope.pos.at(-1);
    g.aim(end);g.onGrab();g.stepHeld(t,end,[end[0],end[1],end[2]+4]);g.limitReach(t);tick();g.onRelease();
    pin.update(pin.at);
    check(door.value>0&&pin.at.every((v,i)=>v===door.center[i]),'ひもの張力・追従');
    results.push('ひもと扉');
    const light=e.plugs.find(p=>p.device==='light'),plug=light.hands[0];
    grip(plug);pull(plug,0,.1,0);tick();
    check(!e.lightOn&&light.slot===-1&&plug.held,'抜いたまま保持');
    pull(plug,0,-.1,0);tick(4);check(light.slot===-1,'抜いた反動で再接続');
    pull(plug,.1,0,0);tick(32);pull(plug,0,-.1,0);tick();
    check(light.slot===3&&!e.lightOn,'消灯中の空き口');
    plug.onRelease();e.switches.set(3,true);e.switches.set(2,false);
    check(e.lightOn&&e.switches.rockers[2].device==='none','切替先');
    const wire=flex.bodies.get(light.cordId).pins.at(-1);
    wire.update(wire.at);check(Math.abs(wire.at[0]-light.center[0])<.01,'コード追従');
    results.push('プラグ・給電・コード');
    const snap=a.save.gather(),read=()=>validateSave(snap,a.save.ctx).data.equip;
    e.restore(read());check(light.slot===3&&door.value>0,'復元');
    snap.equip.plugs[0].slot=3;check(!read().plugs,'二重挿し');
    delete snap.equip.plugs;delete snap.equip.openings;e.restore(read());
    check(light.slot===2&&d.value===d.initial,'旧形式');
    e.restore(saved);results.push('保存・破損・旧形式');
    const update=()=>flex.step(t,crab,[]);
    update();
    check(!world.stand.fittings.ports.length && !hose.pins.length &&
      world.stand.mainFlow===1 && !jet().speed,'戻り管に余計な分岐・常時吐水がない');
    const pinch=(b,i=Math.floor(b.pos.length/2))=>{
      const h=b.grips[0],p=b.pos[i];
      h.aim(p);h.onGrab();h.stepHeld(t,p,p);update();return h;
    };
    const hp=pinch(hose);check(!jet().speed,'首を持つだけでは水は出ない');hp.onRelease();
    e.setPower('pump',false);e.updatePower(100);
    const bulb=pinch(hose,2);
    check(jet().speed>0 && hose.squeeze>0,'濾過停止中の手押し');
    for(let i=0;i<24;i++)update();
    check(!jet().speed,'握り続けても水は出切る');
    bulb.onRelease();for(let i=0;i<35;i++)update();
    check(hose.squeeze===0 && !jet().speed,'ゴム球の復帰');
    const tp=pinch(tube);check(!air.tubeFlow,'エアを絞る');tp.onRelease();update();check(air.tubeFlow===1,'エア復帰');
    results.push('掃除スポイト・独立水流・エア');
    return results;
  }finally{
    Object.assign(HOLD_CTX,old);
    for(const b of [tube,hose,flex.bodies.get('flex:rope~1')])b.grips[0].onRelease();
    for(const j of [...e.joints.values(),...e.plugs])for(const h of j.hands)h.onRelease();
    props.place(ring,home,ring.homeQ);
    e.restore(saved);e.drain();
  }
}
