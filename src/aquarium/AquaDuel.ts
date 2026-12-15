import { clamp } from '../core/math';
import type { Crayfish } from './AquaCrayfish';
import type { GrabSystem, Prop } from './AquaGrab';
import type { CrabController } from './CrabController';
import type { CrabRig } from './CrabRig';
import type { AquariumWorld } from './AquariumWorld';

type Side = 'L'|'R';
export interface Guard {
  side: Side;
  tip: readonly number[];
  shoulder: readonly number[];
  strength: number;
  reach: number;
}

// 足の接地点が減る、腕を伸ばして重心が前へ出る、水流を正面から受けると押し負けやすい。
export function bracing(c: CrabController, rig: CrabRig, world: AquariumWorld, nx:number, nz:number) {
  if (!c.grounded) return .18;
  const feet=rig.feet?.support;
  const base=feet ? .42+.58*Math.min(1,feet.planted/6) : 1;
  const material=world.surfaceMaterial(c.x,c.y,c.z);
  const friction=material==='sand' ? .81 : material==='glass' ? .6 : 1;
  const flow=world.currents.currentAt(c.x,c.y+c.radius,c.z,[0,0,0]);
  return c.footing*base*friction*clamp(1+.32*(flow[0]*nx+flow[2]*nz),.55,1.25);
}

export function guardArm(c:CrabController, rig:CrabRig, side:Side, brace:number, hand?:GrabSystem, braced=false): Guard|null {
  const left=side==='L';
  if (hand ? hand.disabled || hand.held || (!braced && (hand.close<.42 || (hand.state!=='empty' && !(hand.focus && hand.state==='idle'))))
           : !(left ? c.digLeft : c.digRight)) return null;
  const tip=left ? rig.pinchL : rig.pinch, shoulder=left ? rig.shoulderL : rig.shoulder;
  const dx=tip[0]-shoulder[0], dz=tip[2]-shoulder[2];
  const leverage=clamp(1.35-.26*Math.hypot(dx,dz)/c.radius,.52,1.05);
  const g=c.bodyGrowth;
  const arm=g[left?'armL':'armR']*Math.sqrt(g[left?'gripL':'gripR']);
  const legs=g.legStrength*c.limbGrowth.pull*g.bulk*brace;
  const strength=Math.min(arm*leverage,legs*1.25)*(.6+.4*(hand?.close??1))*
    clamp(1-.48*g.soft/g.shellHardness,.35,1);
  return {side,tip,shoulder,strength,reach:c.radius*.7};
}

// 閉じる先と相手の肩を結ぶ線分に、自分の鋏が割り込んでいるか。
export function intercepts(arm:Guard, end:readonly number[], from:readonly number[], size:number) {
  const dx=end[0]-from[0], dy=end[1]-from[1], dz=end[2]-from[2];
  const x=arm.tip[0]-from[0], y=arm.tip[1]-from[1], z=arm.tip[2]-from[2];
  const t=clamp((x*dx+y*dy+z*dz)/Math.max(.001,dx*dx+dy*dy+dz*dz),0,1);
  return Math.hypot(x-dx*t,y-dy*t,z-dz*t)<arm.reach+.085*size;
}

// 流れの下手ほど匂いが届く。つかんだ餌や別の水域の粒は選ばない。
export function scent(cf:Crayfish, world:AquariumWorld, pellets:Prop[], consume:(p:Prop)=>void) {
  let best=Infinity, food:Prop|undefined;
  for (const p of pellets) {
    if (p.held || p.left<=0) continue;
    const [x,y,z]=p.p, dx=cf.x-x, dz=cf.z-z, d=Math.hypot(dx,dz);
    if (d>5 || Math.abs(y-cf.y)>1.1 || y>=world.waterLevelAt(x,y,z) ||
        Math.hypot(x-cf.home[0],z-cf.home[2])>6) continue;
    const v=world.currents.currentAt(x,y,z,[0,0,0]);
    const drift=clamp((v[0]*dx+v[2]*dz)/Math.max(.01,d),-1,1);
    const score=d/(2.3+1.1*cf.hunger+1.55*drift);
    if (score<1 && score<best && cf.lineClear(cf.eye(),p.p)) { best=score; food=p; }
  }
  if (!food) return;
  const p=food;
  return {point:p.p,eat:()=>{
    if (p.held || !pellets.includes(p) || p.left<=0) return false;
    consume(p);
    return true;
  }};
}
