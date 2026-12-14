// Vite の ?dev&nosave で実行する。通常配置と ?trial=lab&flex=plant は別々に再読み込みする。
// await (await import('/docs/aquarium/tools/flex_test.js')).run()
import { makeFlex } from '/src/aquarium/AquaFlexField.ts';
import { FIELD_REG, IDENT, parseLayout } from '/src/aquarium/AquaField.ts';
import { validateSave } from '/src/aquarium/AquaSave.ts';

const check=(condition,message)=>{if(!condition) throw Error(message);};
const dt=1/60;
const distance=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]));
const hand=p=>({anchor:[...p],pinch:p,shoulder:[p[0],p[1]+.14,p[2]+.08],reachErr:0});

function equipment(a){
  const {flex:f,grab:r,grabL:l,crab:c,air,equip}=a;
  const tube=f.bodies.get('equip:airTube'),cord=f.bodies.get('equip:airCord');
  check(tube.pins.length===air.cups.length+2,'吸盤・両端');
  const p=[...tube.pos.at(-7)],q=[...cord.pos[101]],R=hand(p),L=hand(q);
  for(let i=0;i<60;i++){
    r.pre(dt,true,c,R);l.pre(dt,true,c,L);
    r.post(dt,c,R,{force:[0,0,0],stretch:0});
    l.post(dt,c,L,{force:[0,0,0],stretch:0});
    f.step(dt,c,[]);
    if(i>25){R.anchor[1]+=.018;L.anchor[1]+=.012;}
    if(i>=15) check(r.held===tube.grips[0] && l.held===cord.grips[1],'両鋏の把持を継続');
  }
  const lift=[distance(r.gripAt(),p),distance(l.gripAt(),q)];
  check(lift.every(d=>d>.02),'持ち上げ');
  r.release();l.release();

  const g=tube.grips[0],base=[...air.stone.p],point=[...tube.pos.at(-5)];
  let load=0;
  g.aim(point);g.onGrab();
  for(let i=0;i<90;i++){
    const t=Math.min(i/60,1);
    g.stepHeld(dt,point,[point[0]+1.5*t,point[1]+1.3*t,point[2]+1.5*t]);
    a.props.updateMany(dt,c,[],[]);f.step(dt,c,[]);air.update(dt);
    load=Math.max(load,Math.hypot(...tube.pins.at(-1).load));
  }
  g.onRelease();
  const moved=distance(base,air.stone.p);
  check(load>0 && moved>.1,'張力が接続先へ伝わる');
  const b=equip.bag,body=equip.bagBody,seal=equip.bagSeal;
  const hold=b.toWorld(-.1,2,0,[]);
  body.aim(hold);body.onGrab();seal.aim(b.toWorld(-.65,4.55,0,[]));seal.onGrab();
  for(let i=0;i<90;i++){
    body.stepHeld(dt,hold,hold);
    const v=[...seal.gripPoint()];v[1]+=.9;
    check(!seal.stepHeld(dt,v,v).done,'開封の瞬間も保持');
    equip.update(dt,[]);a.equipView.update(dt);
  }
  check(b.open && b.skin.depth>0,'袋の変形と開封');
  body.onRelease();seal.onRelease();b.phi=Math.PI/2;b.vx=.5;
  for(let i=0;i<20;i++) equip.update(dt,[]);
  const pellets=equip.pellets.length;
  check(pellets>0,'こぼれた餌');
  equip.removePellet(equip.pellets[0]);
  check(equip.pellets.length===pellets-1,'粒の消費');
  return {lift,load,moved,pellets};
}

function layout(a){
  const src='flex:hose',id=src+'~1';
  const data={format:'aqua-field',version:2,objects:{},clones:[{src,id,t:[2,4,0],a:{length:3,pin1:.45,fix:1,thickness:.13,mass:.2,radiusLimit:.61,memory:.28}}]};
  const l=parseLayout(JSON.stringify(parseLayout(JSON.stringify(data))));
  const b=makeFlex('hose',id,{...IDENT,t:l.clones[0].t},l);
  check(FIELD_REG.get(src).catalogOnly && b.pins.length===2 && b.mat.thickness===.13 && b.mat.radiusLimit===.61 && b.mat.memory===.28,'共通配置の復元');
  check(distance(b.pins[1].at,[1.85,4,0])<1e-5,'途中固定点');
  check(parseLayout(JSON.stringify({...data,version:1})).clones.length===1,'旧配置');
  const s=a.save.gather(),v=validateSave(s,a.save.ctx);
  check(v.ok && Object.keys(v.data.equip.flex).length>=6,'通常セーブ');
  const tube=a.flex.bodies.get('equip:airTube'),point=[...tube.pos[5]];
  tube.pos[5][0]+=.04;
  a.flex.restore(v.data.equip.flex);
  check(distance(tube.pos[5],point)<.001,'節点復元');
  delete s.equip.flex;
  check(validateSave(s,a.save.ctx).ok,'旧セーブ');
}

function materials(a){
  const f=a.flex,c=a.crab,out={};
  for(const key of ['cloth','film','paper','sponge','rubber','cushion']){
    const b=f.add(makeFlex(key,'lab:'+key,{...IDENT,t:[-4,1.6,1]}));
    const step=()=>f.step(dt,c,[]);
    for(let i=0;i<100;i++) step();
    const g=b.grips[0],j=b.layers===2?Math.floor(b.pos.length*.75):0,p=[...b.pos[j]];
    const target=[...p];target[1]+=b.layers===2?-.2:.68;
    g.aim(p);g.onGrab();
    for(let i=0;i<50;i++){g.stepHeld(dt,p,target);step();}
    const displacement=b.pos[j][1]-p[1];
    g.onRelease();
    for(let i=0;i<100;i++) step();
    if(b.layers===2) {
      check(displacement<-.005,key+' 圧縮');
      check(Math.abs(b.box.max[1]-b.box.min[1]-b.mat.thickness-.07)<.04,key+' 復元');
    } else check(displacement>.35,key+' 持ち上げ');
    out[key]=displacement;
    f.remove(b);
  }
  check(out.sponge<out.rubber,'硬さの違い');
  return out;
}

function loads(a){
  const f=a.flex,c=a.crab;
  const add=(key,y)=>f.add(makeFlex(key,'lab:'+key,{...IDENT,t:[-4,y,1]}));
  const pad=add('sponge',1.34),sheet=add('towel',2.2);
  const advance=n=>{
    for(let i=0;i<n;i++){
      a.props.updateMany(dt,c,[],[]);
      f.step(dt,c,[]);
    }
  };
  advance(250);
  check(sheet.box.min[1]>pad.box.max[1]-.02,'タオルがスポンジを覆う');
  f.remove(sheet);
  advance(60);
  const middle=pad.cols*pad.rows+Math.floor(pad.cols*pad.rows/2);
  const y=pad.pos[middle][1];
  const stone=a.props.add('flex-weight','stone',-4,1,4,1.4,0);
  check(a.props.lowest(stone)>y,'上から探したときに支持面を飛び越えない');
  advance(150);
  const compression=y-pad.pos[middle][1];
  check(compression>.005 && a.props.lowest(stone)>y-.15,'石を支えながら沈む');
  a.props.remove(stone);
  advance(120);
  check(Math.abs(pad.pos[middle][1]-y)<.005,'除荷で復元');
  f.remove(pad);
  return compression;
}

// 上から順に落とし、休止に入った後の4秒間の全節点と、支持を外した時の落下を調べる。
function stacks(a){
  const f=a.flex,out=[];
  for(const keys of [['hose','cord','tube'],['cloth','towel'],['sponge','cloth'],['tube','tube']]){
    const list=keys.map((key,i)=>f.add(makeFlex(key,'lab:stack'+i,{...IDENT,t:[-4,1.6+i*(keys[0]==='sponge'?.8:.18),1]})));
    for(let i=0;i<360;i++) f.step(dt,a.crab,[]);
    const at=list.map(b=>b.pos.map(p=>[...p]));
    let drift=0;
    for(let i=0;i<240;i++){
      f.step(dt,a.crab,[]);
      list.forEach((b,k)=>{
        check(b.sleeping,keys+' 休止維持');
        b.pos.forEach((p,j)=>{drift=Math.max(drift,distance(p,at[k][j]));});
      });
    }
    check(drift<.001,keys+' 自発運動なし');
    const bottom=list[0],top=list.at(-1),y=top.box.max[1];
    check(top.box.min[1]>bottom.box.max[1]-.015,keys+' 上下の接触');
    f.remove(bottom);
    for(let i=0;i<150;i++) f.step(dt,a.crab,[]);
    check(top.box.max[1]<y-.02,keys+' 支持を外して落下');
    list.slice(1).forEach(b=>f.remove(b));
    out.push({keys,drift});
  }
  return out;
}

// 端を持ち上げて内側へたたみ、横へ引いてから放す。単独と接触する組を同じ軌道で試す。
function folds(a){
  const f=a.flex,step=()=>f.step(dt,a.crab,[]),report=[];
  const samples=['hose','cord','tube','rope','cloth','paper','film','towel','curtain'];
  for(const keys of [...samples.map(k=>[k]),['hose','cord'],['cloth','paper','film']]){
    const list=keys.map((k,i)=>f.add(makeFlex(k,'lab:fold'+i,{...IDENT,t:[-4,1.85+i*.18,1]})));
    for(let i=0;i<90;i++) step();
    const hands=list.map(b=>{
      const p=[...b.pos[b.rows===1?0:(b.rows-1)*b.cols]],g=b.grips[0];
      g.aim(p);g.onGrab();
      return {p,g,b};
    });
    let stretch=0;
    for(let i=0;i<125;i++){
      const t=Math.min(1,i/60),dx=.94*t-.6*Math.max(0,(i-85)/40);
      for(const {p,g} of hands) check(!g.stepHeld(dt,p,[p[0]+dx,p[1]+.52*Math.sin(t*Math.PI)+.12*t,p[2]]).done,'保持 '+keys);
      step();
      for(const {b} of hands) if(b.rows===1) for(const e of b.edges) if(!e.bend)
        stretch=Math.max(stretch,distance(b.pos[e.a],b.pos[e.b])/e.rest-1);
    }
    for(const {p,g} of hands){
      check(distance(p,g.gripPoint())>.08,'把持点が移動 '+keys);
      g.onRelease();
    }
    check(stretch<.15,'局所的な伸長 '+keys+' '+stretch);
    for(let i=0;i<300;i++) step();
    const drift=Math.max(...list.map(b=>Math.max(...b.pos.map((p,i)=>distance(p,b.prev[i])))));
    check(drift<.004,'解放後の振動 '+keys+' '+drift);
    const folds=list.map(b=>b.edges.filter(e=>e.fold>.01).length);
    if(keys[0]==='paper') check(folds[0]>0,'紙の折れ目');
    report.push({keys,stretch:+stretch.toFixed(3),folds,drift});
    for(const b of list) f.remove(b);
  }
  return report;
}

function benchmark(a){
  const f=a.flex,c=a.crab,list=[],results=[];
  for(const n of [0,1,6,12]){
    for(let i=list.length;i<n;i++){
      const k=['tube','cloth','sponge','cord','paper','rubber'][i%6];
      const x=-7+(i%4-1.5)*2.8,z=1+(Math.floor(i/4)-1)*2.6;
      list.push(f.add(makeFlex(k,'lab:bench'+i,{...IDENT,t:[x,a.world.groundAt(x,z)+.32,z]})));
    }
    for(let i=0;i<90;i++) f.step(dt,c,[]);
    const grips=list.map(b=>b.grips[0]);
    const anchors=list.map((b,j)=>{const p=[...b.pos[0]];grips[j].aim(p);grips[j].onGrab();return p;});
    const ticks=[],draws=[];
    for(let i=0;i<200;i++){
      for(let j=0;j<n;j++){
        const p=anchors[j];
        grips[j].stepHeld(dt,p,[p[0]+.1*Math.sin(i*.11),p[1]+.4+.3*Math.cos(i*.1),p[2]]);
      }
      const t=performance.now();f.step(dt,c,[]);const end=performance.now();f.draw();
      if(i>=20){draws.push(performance.now()-end);ticks.push(end-t);}
    }
    for(const g of grips) g.onRelease();
    check(list.every(b=>b.pos.every(p=>p.every(Number.isFinite))),'発散なし');
    const avg=T=>+(T.reduce((p,v)=>p+v,0)/T.length).toFixed(3);
    ticks.sort((x,y)=>x-y);
    results.push({n,nodes:f.stats.nodes,mean:avg(ticks),p95:+ticks[170].toFixed(2),mesh:avg(draws)});
  }
  for(const b of list) f.remove(b);
  return results;
}

export function run(){
  const a=window.__aqua;
  check(a && new URLSearchParams(location.search).has('nosave'),'開発版の保存なしで実行してください');
  if(a.world.stand.lab){
    check(a.plantField.n && !a.flex.bodies.size,'?trial=lab&flex=plant を使用してください');
    return {plants:a.plantField.n,materials:materials(a),compression:loads(a),stacks:stacks(a),folds:folds(a),timing:benchmark(a)};
  }
  for(let i=0;i<90;i++) a.flex.step(dt,a.crab,[]);
  layout(a);
  return equipment(a);
}
