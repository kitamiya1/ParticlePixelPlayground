// 既存の配線経路。固定具・ノズル以外は初期位置だけを与え、以後は共通の制約で動く。
import { AIR_TUNE, CUP, TUBE_R, type AirSystem } from './AquaAir';
import { TANK } from './aquaConst';
import { CABINET, DECK, POWER_STRIP, RACK, ROOM, SUMP, SUMP_LID, type AquaStand } from './AquariumStand';
import type { TankFixtures } from './AquaTankFixtures';
import type { V3 } from './AquaGrab';
import { MATERIALS, type Pattern, type Material } from './AquaFlex';

export type Route = { id:string; label:string; mat:Material; pattern:Pattern };
export function wiring(air:AirSystem, stand:AquaStand, fixtures:TankFixtures) {
  const routes:Route[]=[];
  const add=(id:string,label:string,path:V3[],thickness:number,color=0xe5e1d8)=>{
    routes.push({ id:'equip:'+id, label, mat:{...MATERIALS.cord,thickness,color,mass:Math.max(.12,path.length*.09)},
      pattern:{path,fixed:[0,path.length-1],spacing:.34,slack:1.012} });
  };
  {
    const P=air.pump,A=air,gz=TANK.minZ;
    const o = P.outlet(), d = P.outletDir(), c0 = A.cups[0];
    const tz = gz + CUP.t + TUBE_R, top = TANK.topY + TUBE_R + 0.005, xr = o[0] + (c0.x - o[0]) * 0.55;
    const edge = RACK.z1 + 0.02, gap = (edge + (gz - TANK.glass)) / 2;
    const ctrl: V3[] = [
      o, [o[0] + d[0] * 0.12, o[1], o[2] + d[2] * 0.12], [o[0] + d[0] * 0.3, RACK.top + TUBE_R + 0.01, o[2] + d[2] * 0.3],
    ];
    // （ポンプの吐出口が棚の前の縁より奥なら、天板の上を縁まで這う）
    if (o[2] + d[2] * 0.3 < edge - 0.2) ctrl.push([o[0] + (xr - o[0]) * 0.3, RACK.top + TUBE_R + 0.01, edge - 0.08]);
    ctrl.push(
      [o[0] + (xr - o[0]) * 0.45, RACK.top + 0.02, edge + 0.1], [o[0] + (xr - o[0]) * 0.7, Math.min(RACK.top, TANK.topY) - 0.18, gap],
      [xr, top, gz - TANK.glass - 0.06], [xr, top + 0.02, gz - TANK.glass / 2], [xr, top, gz + 0.06], [xr, TANK.topY - 0.25, tz],
      [xr + (c0.x - xr) * 0.6, (TANK.topY + c0.y) / 2, tz],
    );
    for (const c of A.cups) ctrl.push([c.x, c.y, tz]);
    const fixed=[0,...A.cups.map((_,i)=>ctrl.length-A.cups.length+i),ctrl.length];
    ctrl.push(A.stoneNipple());
    routes.push({ id:'equip:airTube', label:'エアチューブ', mat:{...MATERIALS.tube,mass:.28},
      pattern:{path:ctrl,fixed,tail:AIR_TUNE.tubeLen} });
  }
  {
    const P=air.pump;
      const o = P.cordOut(), fl = ROOM.floorY + 0.07, S = POWER_STRIP, sx = CABINET.maxX + 0.3 - 0.16, inX = CABINET.maxX - 0.9 - 0.16;
      const px = S.x0 + S.pitch * (S.air + 0.5) - 0.12, pzc = (S.z0 + S.z1) / 2, ptop = S.y0 + S.h + 0.3, bz = TANK.minZ - TANK.glass - 0.15;
      const bk = RACK.z0 - 0.08, back = Math.min(o[2] - 0.3, bk + 0.25);
      const cord: V3[] = [
        o, [o[0] + 0.05, RACK.top + 0.04, o[2] - 0.25], [o[0] + 0.1, RACK.top + 0.04, back], [o[0] + 0.14, RACK.top - 0.12, bk - 0.04],
        [o[0] + 0.18, RACK.top - 2.5, bk - 0.12], [o[0] + 0.24, fl + 0.6, bk - 0.2], [o[0] + 0.5, fl, bk - 0.32], [sx - 1.2, fl, bk - 0.32],
        [sx, fl, bk - 0.1], [sx, fl, bz + 0.8], [sx, fl, 0], [sx, fl, CABINET.maxZ + 0.5],
        [inX + 0.3, fl + 0.06, CABINET.maxZ + 0.75], [inX, fl + 0.2, CABINET.maxZ + 0.1], [inX - 0.1, CABINET.floorTop + 0.07, CABINET.maxZ - 1.05],
        [px + 0.6, CABINET.floorTop + 0.07, pzc + 1.6], [px + 0.05, CABINET.floorTop + 0.3, S.z1 + 0.15], [px, ptop, pzc + 0.31],
      ];
    add('airCord','エアポンプの電源コード',cord,.1);
  }
  {
    const P=POWER_STRIP, lights=[...fixtures.lights()];
    const px = P.x0+P.pitch*(P.light+.5)-.12, pzc = (P.z0+P.z1)/2, ptop = P.y0+P.h+.3;
    const fl = ROOM.floorY+.07, bz = TANK.minZ-TANK.glass-.15, by = DECK.boardTop+.07;
    const ex = DECK.board.maxX+.1, sx = CABINET.maxX+.3, inX = CABINET.maxX-.9;
    const hub: V3 = [CABINET.maxX-.8,by,bz-.4];
    const trunk: V3[] = [hub,[ex,by-.1,bz-.4],[ex+.05,DECK.y0-.6,bz-.4],[sx,fl+.6,bz-.3],[sx,fl,bz+.8],
      [sx,fl,0],[sx,fl,CABINET.maxZ+.5],[inX+.3,fl+.06,CABINET.maxZ+.9],[inX,fl+.2,CABINET.maxZ+.2],
      [inX-.1,CABINET.floorTop+.07,CABINET.maxZ-.9],[px+.8,CABINET.floorTop+.07,pzc+1.4],
      [px+.05,CABINET.floorTop+.3,P.z1+.15],[px,ptop,pzc+.31]];
    add("lightCord","照明の電源コード",trunk,.13);
    for (const [i,light] of lights.entries()) {
      const p = light.cable!, back = light.axes[2];
      const exit = p.map((v,k) => v-back[k]*.2) as V3;
      const z = bz-.15-i*.09;
      const rearY = Math.max(exit[1],TANK.topY+.15);
      const route: V3[] = [p,exit];
      const overTank = exit[0] > TANK.minX && exit[0] < TANK.maxX && exit[2] > bz && exit[2] < TANK.maxZ+.4;
      if (overTank && rearY > exit[1]+.05) route.push([exit[0],rearY,exit[2]]);
      route.push([exit[0]+.2,overTank ? rearY : exit[1]-.1,z],[exit[0]+.4,(exit[1]+by)*.5,z],
        [exit[0]+.8,by+.12,z],hub);
      add("lampCord-"+light.id.slice(6),light.label+"の配線",route,.13);
    }
  }
  const P=POWER_STRIP, fl=P.y0, zc=(P.z0+P.z1)/2;
  const pl=stand.opaque.find(q=>q.name==='plug');
  if(pl){
    const px = (pl.min[0] + pl.max[0]) / 2, py = pl.max[1] - 0.12;
    const cord: V3[] = [
      [px, py, pl.min[2] + 0.02], [px, py - 0.05, pl.min[2] - 0.35], [px - 0.2, fl + 0.07, pl.min[2] - 0.9],
      // エサ袋を倒す幅の外側を通しておく。床と袋の間に初期節点を挟まない。
      [SUMP.maxX + .65, fl + .07, .95], [SUMP.maxX + 0.25, fl + 0.07, -4.6], [SUMP.maxX + 0.1, fl + 0.5, -5.2], [SUMP.maxX + 0.1, SUMP.rimY + 0.28, -5.3],
      [SUMP_LID.cableX, SUMP.rimY + .28, SUMP_LID.cableZ],
      [SUMP_LID.cableX, SUMP.rimY + .06, SUMP_LID.cableZ],
      [SUMP_LID.cableX, SUMP.rimY - .26, SUMP_LID.cableZ], [7.6, -9.0, -5.1],
    ];
    const pump=stand.opaque.find(q=>q.name==='motor');
    if(pump) cord[cord.length-1]=[(pump.min[0]+pump.max[0])/2,pump.max[1],(pump.min[2]+pump.max[2])/2];
    add('filterCord','濾過ポンプの電源コード',cord,.14,0x35383d);
    routes[routes.length-1].pattern.fixed.push(cord.length-3);
  }
  const rf = ROOM.floorY + 0.08;
  const pc: V3[] = [[P.x1 + 0.02, fl + 0.3, zc], [P.x1 + 0.5, fl + 0.08, zc + 0.6], [17.3, fl + 0.08, 8.0], [16.8, fl + 0.08, CABINET.maxZ - 0.5], [16.4, rf, CABINET.maxZ + 0.6], [14.0, rf, 15.5], [8.0, rf, 19.0]];
  add('stripCord','タップの電源コード',pc,.15);
  return routes;
}
