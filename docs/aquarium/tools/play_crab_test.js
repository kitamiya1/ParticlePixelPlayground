// 開発サーバーの aquarium.html?trial=lab&nosave&play=... で実行。
// 操作個体を動かす。実行後は再読み込みする。描画は別に通常フレームで確認する。
export function checkPlayable(a = window.__aqua) {
  const id = new URLSearchParams(location.search).get('play');
  if (!id || !a?.save.saver.suspended || !a.crab.shape.travel) throw Error('保存なしの操作比較専用');
  const {crab:c, rig, limbs, view, enemy, input} = a;
  const assert = (ok, message) => { if (!ok) throw Error(id+' '+message); };
  const support = id==='sponge'?2:id==='swimmer'?3:4;
  const count = id==='fiddler'?74:66;
  const tri = view.crabPose().tri;
  assert(tri.skin.count===count && rig.bones.length===count, '骨格');
  assert(a.grab.armReach>0 && a.grabL.armReach>0, '鋏の長さ');
  assert(limbs.legs().n===2*support, '支持脚の数');
  const old = view.render, frozen=a.freeze;
  const x=c.x, z=c.z, yaw=c.heading;
  // Skip GPU submission during fixed-step probes only.
  try {
    view.render=()=>{};
    a.freeze=false;
    a.moveYaw=Math.PI;
    const speeds=[];
    const forward=c.shape.travel.forward;
    const xDir=forward?0:1, zDir=forward?1:0;
    const rate=run=>c.shape.travel.speed(xDir,zDir,run,false)*(run?c.runSpeed:c.walkSpeed);
    assert(rate(true)>rate(false),'走行の目標速度が歩行以下');
    input.touchMove={x:forward?0:1,y:forward?1:0};
    for (const run of [false,true]) {
      input.touchRun=run;
      a.step(15);
      speeds.push(c.speed);
      assert(rig.bones.every(m=>m.elements.every(Number.isFinite)), '非有限の関節');
    }
    input.touchRun=false;
    input.touchMove={x:0,y:0};
    const distance=Math.hypot(c.x-x,c.z-z);
    assert(distance>.025, '移動できない');
    a.step(15);
    if (support<4) {
      const speed=limbs.mul.speed;
      enemy.debugLose('L3');
      assert(limbs.legs().n===support*2 && limbs.mul.speed===speed, '非支持脚で減速');
      enemy.debugRestore('L3');
    }
    enemy.debugLose('R0');
    const mask=view.crabMiss;
    assert(mask && rig.feet.missing[4] && limbs.legs().n===support*2-1,'欠損');
    enemy.debugRestore('R0');
    assert(!view.crabMiss && !rig.feet.missing[4],'回復');
    assert(a.save.store.stats.writes===0,'保存への書き込み');
    return {id,distance,speeds,turn:c.heading-yaw,support,mask};
  } finally {
    a.freeze=frozen;
    a.moveYaw=null;
    input.touchMove={x:0,y:0};
    input.touchRun=false;
    view.render=old;
  }
}

// 専用検証場の左壁・登攀壁。メッシュの姿勢に使う実際の節端を測る。
// 比較室から取り込んだ追加8種またはリアルサワガニで実行し、終了後は再読み込みする。
export function checkWalkingSpace(a=window.__aqua) {
  const {world,crab,rig,input,view}=a, art=rig.articulation;
  if (!world.stand.lab || !a.save.saver.suspended || !art) throw Error('保存なしの可動モデル検証専用');
  const before={render:view.render,leg:art.leg,freeze:a.freeze,yaw:a.moveYaw,move:input.touchMove,run:input.touchRun};
  const ends=new Map();
  const place=(x,z)=>{
    crab.teleport(x,z,1.27);
    crab.heading=0;
    input.touchMove={x:0,y:0};
    input.touchRun=false;
    a.step(36);
  };
  const lengths=()=>[...ends.values()].flatMap(row=>row.slice(1).map((v,i)=>v.distanceTo(row[i])));
  try {
    a.freeze=false;
    a.moveYaw=Math.PI;
    view.render=()=>{};
    art.leg=function(side,row,target,joints,avoidance) {
      const points=joints ?? Array.from({length:7},()=>target.clone());
      before.leg.call(this,side,row,target,points,avoidance);
      const k=(side===1?0:4)+row;
      if (!rig.feet.missing[k]) ends.set(k,points.slice(0,1+(art.legSegments??4)).map(p=>p.clone().applyMatrix4(rig.root)));
    };
    place(-4,0);
    const rest=lengths(), x=world.bounds.minX+crab.radius*1.15;
    place(x,0);
    const gap=Math.min(...[...ends.values()].flat().map(p=>p.x-world.bounds.minX));
    const drift=Math.abs(x-crab.x), error=Math.max(...lengths().map((n,i)=>Math.abs(rest[i]-n)));
    if (!(gap>=0 && drift<.001 && error<.0001)) throw Error(JSON.stringify({gap,drift,error}));
    place(-17+crab.radius+.06,-7);
    const grips=crab.climbStats.grabs;
    input.touchMove={x:1,y:0};
    a.step(135);
    const climbed=crab.climbStats.grabs>grips;
    if (!climbed) throw Error('登攀壁への移行に失敗');
    return {gap,drift,error,climbed};
  } finally {
    view.render=before.render;
    art.leg=before.leg;
    a.freeze=before.freeze;
    a.moveYaw=before.yaw;
    input.touchMove=before.move;
    input.touchRun=before.run;
  }
}

// 編集用検証場専用。実際に採用した最終解を記録し、回避探索中の候補は比較しない。
export function checkTravelReview(a=window.__aqua) {
  const {world:w,crab:c,rig:r,input:i,view:v}=a, art=r.articulation;
  if (!w.stand.lab || !a.save.saver.suspended || !art) throw Error('保存なしの可動モデル検証専用');
  const original={render:v.render,leg:art.leg,freeze:a.freeze,yaw:a.moveYaw,move:i.touchMove,run:i.touchRun};
  const report={}, ends=[], forward=c.shape.travel?.forward;
  const assert=(ok,why)=>{if(!ok) throw Error(why+' '+JSON.stringify(report))};
  function place(x,z=0) {
    i.touchMove={x:0,y:0};
    i.touchRun=false;
    c.teleport(x,z,w.groundAt(x,z)+.02);
    c.heading=forward?-Math.PI/2:0;
    a.step(80);
  }
  function measure(count) {
    const stats=r.feet.stats, steps=stats.steps, probes=stats.probes;
    let angle=0, tip=0, edges=0, prev;
    for(let j=0;j<count;j++) {
      a.step(1);
      if(c.ledge) edges++;
      if(prev) ends.forEach((pts,k)=>{
        const p=prev[k];
        tip=Math.max(tip,pts.at(-1).distanceTo(p.at(-1)));
        for(let l=1;l<pts.length;l++) {
          const u=pts[l].clone().sub(pts[l-1]), b=p[l].clone().sub(p[l-1]);
          // サワガニ左後脚の基節には長さゼロの予約区間がある。
          if(u.lengthSq()*b.lengthSq()>1e-16) angle=Math.max(angle,u.angleTo(b)*180/Math.PI);
        }
      });
      prev=ends.slice();
    }
    return {tip,angle,edges,steps:stats.steps-steps,probes:stats.probes-probes};
  }
  try {
    a.freeze=false;
    a.moveYaw=Math.PI;
    v.render=()=>{};
    art.leg=function(side,row,target,joints,avoidance) {
      const pts=joints??Array.from({length:7},()=>target.clone());
      original.leg.call(this,side,row,target,pts,avoidance);
      const k=(side===1?0:4)+row;
      if(!r.feet.missing[k]) ends[k]=pts.slice(0,1+(art.legSegments??4)).map(p=>p.clone().applyMatrix4(r.root));
    };
    const x=w.bounds.minX+c.radius*1.15;
    for(const [name,px,pz] of [['flat',-4,0],['side',x,0],['corner',x,w.bounds.minZ+c.radius*1.15]]) {
      place(px,pz);
      const q=report[name]=measure(90);
      assert(q.steps===0 && q.probes===0 && q.tip<.01,name);
    }
    // 登攀壁の面・高さは検証場の岩（検証壁）から読む。壁が甲幅の 2 倍より低い種（タスマニアキングクラブ）は登る場面ではなく
    // 段差として乗り越える場面なので、登攀の静止は測らず理由を残す（open-issues の大型種の課題。crab_regress_test.js と同じ扱い）。
    // 足先の動きの上限は、以前の 0.01 wu と体の半径に比例した値（サワガニ 0.24 で 0.01）の小さい方（小型種では厳しく、緩めない）
    const wall=w.rocks.find(q=>q.name==='検証壁'), face=wall.box.max[0]-.3, top=wall.box.max[1]-.3, ground=w.groundAt(face+1,-7);
    if(top-ground<4*c.radius) report.wall={skip:'壁が甲幅の2倍より低い'};
    else {
      place(face+c.radius+.06,-7);
      i.touchMove={x:1,y:0}; i.touchRun=true;
      const goal=Math.min(2.1,top-2*c.radius);
      for(let k=0;k<400 && !(c.climbing && c.y>goal);k++) a.step(1);
      i.touchMove={x:0,y:0}; i.touchRun=false;
      a.step(100);
      report.wall=measure(120);
      assert(c.climbing && report.wall.steps===0 && report.wall.probes===0 && report.wall.tip<Math.min(.01,.01*c.radius/.24),'登攀静止');
    }
    place(12);
    i.touchMove={x:1,y:0}; i.touchRun=true;
    report.slope=measure(100);
    report.down=12-c.x;
    assert(report.down>.5 && report.slope.edges===0 && report.slope.angle<30,'下り坂');
    place(-8,8);
    i.touchMove={x:1,y:0};
    report.step=measure(100);
    assert(report.step.angle<35 && c.x< -8.1,'段差岩');
    place(-4);
    c.heading=0;
    i.touchMove={x:forward?0:1,y:forward?-1:0};
    i.consumeDoubleRun(false);
    i.touchRun=true; a.step(1);
    assert(!c.burstT,'単押し');
    i.touchRun=false; a.step(1);
    i.touchRun=true; a.step(1);
    assert(c.burstT>0 && Math.abs(c.heading)<.4,'二度押し初動');
    i.touchRun=false; a.step(15);
    report.burst=[c.heading,c.speed];
    assert(c.speed>0 && (forward?Math.cos(c.heading)<-.95:Math.abs(Math.sin(c.heading))<.1),'加速と旋回');
    assert(a.save.store.stats.writes===0,'保存への書き込み');
    return report;
  } finally {
    v.render=original.render; art.leg=original.leg; a.freeze=original.freeze;
    a.moveYaw=original.yaw; i.touchMove=original.move; i.touchRun=original.run; i.consumeDoubleRun(false);
  }
}
