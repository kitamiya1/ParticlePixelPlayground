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
