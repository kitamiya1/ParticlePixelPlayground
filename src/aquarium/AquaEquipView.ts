// 設備の見た目（Three.js）：水槽の照明（本体・脚・光る面・電源コード）・電源タップのスイッチ（シーソー・入の表示灯）・
// 台の中のエサの袋（閉じた袋 / 開いた袋。傾き・位置・中身の減り）。2026-12-03。
// 形は AquariumStandBuild の部品（flatBox・frameBox・smoothTube・foodBag）で作り、動く部品はメッシュの行列だけを毎フレーム変える。

import * as THREE from 'three';
import { hex, mixRGB } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { BAG, EQUIP_TUNE, type Equip } from './AquaEquip';
import { boxCenter, xfMatrix, type V3 } from './AquaField';
import { tankPhotometry } from './AquaLighting';
import type { TankFixture } from './AquaTankFixtures';
import { TANK } from './aquaConst';
import { CABINET, DECK, POWER_STRIP, ROOM } from './AquariumStand';
import { flatBox, foodBag, frameBox, smoothTube } from './AquariumStandBuild';
import { triGeometry } from './AquariumRenderer';

type Host = { scene: THREE.Scene; solid: THREE.Material; glow: THREE.Material };

export class EquipView {
  private readonly fixtures = new Map<string, { part: TankFixture; body: THREE.Mesh; lamp?: THREE.Mesh; color: number }>();
  private wiring: THREE.Mesh | null = null;
  private wiredRevision = -1;
  private readonly rockers: { g: THREE.Group; lit: THREE.Mesh }[] = [];
  private readonly bagClosed: THREE.Mesh;
  private readonly bagOpen: THREE.Mesh;
  private t = 0;

  constructor(private readonly host: Host, private readonly equip: Equip) {
    const H = host;
    // ---- スイッチ：手前の側面の枠（動かない）と、口ごとのシーソー ----
    {
      const mb = new MeshBuilder();
      for (const r of equip.switches.rockers) {
        const [x, y, z] = r.pivot;
        flatBox(mb, { min: [x - 0.3, y - 0.28, z - 0.01], max: [x + 0.3, y + 0.28, z + 0.025] }, () => hex('#cfc9bd'), 0.8, (f) => f !== 'back', 0.03);
        flatBox(mb, { min: [x - 0.26, y - 0.24, z + 0.02], max: [x + 0.26, y + 0.24, z + 0.03] }, () => hex('#2a2624'), 0.6, (f) => f === 'front', 0.03);
      }
      this.add(mb, H.solid);
    }
    const rmb = new MeshBuilder();
    // シーソー：上の半分（入れると手前へ出る）は明るい赤、下の半分は暗い赤。板の座標（回る軸 = 原点）
    frameBox(rmb, [0, 0.11, 0.03], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.24, 0.11, 0.06], (f) => (f === '+z' ? hex('#e04a30') : hex('#b8382a')), 0.85, () => true, 0.05);
    frameBox(rmb, [0, -0.11, 0.03], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.24, 0.11, 0.06], (f) => (f === '+z' ? hex('#9a2e24') : hex('#7a261e')), 0.85, () => true, 0.05);
    // 「切」の印（下の半分の白い丸の代わりに細い白線）
    frameBox(rmb, [0, -0.11, 0.092], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.08, 0.012, 0.002], () => hex('#e8e0d8'), 0.9, (f) => f === '+z');
    const rGeo = triGeometry(rmb.finish());
    const lmb = new MeshBuilder();
    // 入の表示灯：上の半分の面が赤く光る（光る面）
    frameBox(lmb, [0, 0.11, 0.094], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.2, 0.08, 0.002], () => hex('#ff5a3c'), 1, (f) => f === '+z');
    const lGeo = triGeometry(lmb.finish());
    for (const r of equip.switches.rockers) {
      const g = new THREE.Group();
      g.position.set(r.pivot[0], r.pivot[1], r.pivot[2]);
      const m = new THREE.Mesh(rGeo, H.solid);
      const lit = new THREE.Mesh(lGeo, H.glow);
      for (const o of [m, lit]) o.frustumCulled = false;
      g.add(m, lit);
      H.scene.add(g);
      this.rockers.push({ g, lit });
    }
    // ---- エサの袋（閉じた袋・開いた袋。袋の座標で作る：x = 厚み（−W..0）、y = 高さ、z = 幅） ----
    const mkBag = (opened: boolean) => {
      const mb = new MeshBuilder();
      foodBag(mb, { min: [-BAG.W, 0, -BAG.D / 2], max: [0, BAG.H, BAG.D / 2] }, [-1, 0, 0], opened);
      const m = new THREE.Mesh(triGeometry(mb.finish()), H.solid);
      m.frustumCulled = false;
      m.matrixAutoUpdate = true;
      H.scene.add(m);
      return m;
    };
    this.bagClosed = mkBag(false);
    this.bagOpen = mkBag(true);
  }

  private add(mb: MeshBuilder, mat: THREE.Material): THREE.Mesh {
    const m = new THREE.Mesh(triGeometry(mb.finish()), mat);
    m.frustumCulled = false;
    this.host.scene.add(m);
    return m;
  }

  private bodyMesh(part: TankFixture) {
    const b = part.spec.box, mb = new MeshBuilder();
    if (!part.face) {
      flatBox(mb,b,f => f === 'top' ? hex('#8d949a') : hex('#6c737a'),.75,() => true,.05);
    } else {
      const ALU = hex('#3e444c'), ALU2 = hex('#59616b'), CAP = hex('#2a2e34');
      // 本体：つや消しの黒いアルミ（上面に細い放熱の溝）・下面は乳白の拡散板
      flatBox(mb, { min: [b.min[0], b.min[1] + 0.06, b.min[2] + 0.12], max: [b.max[0], b.max[1], b.max[2] - 0.12] }, (f) => (f === 'top' ? ALU : ALU2), 0.85, (f) => f !== 'bottom', 0.08);
      flatBox(mb, { min: [b.min[0] + 0.06, b.min[1], b.min[2] + 0.12], max: [b.max[0] - 0.06, b.min[1] + 0.06, b.max[2] - 0.12] }, () => hex('#c9cfd2'), 0.6, (f) => f !== 'top', 0.05);
      for (let i = 1; i < 6; i++) {
        const x = b.min[0] + ((b.max[0] - b.min[0]) * i) / 6;
        flatBox(mb, { min: [x - 0.025, b.max[1], b.min[2] + 0.3], max: [x + 0.025, b.max[1] + 0.012, b.max[2] - 0.3] }, () => CAP, 0.8, (f) => f === 'top');
      }
      // 前後の端の蓋
      for (const z of [b.min[2], b.max[2] - 0.12]) flatBox(mb, { min: [b.min[0], b.min[1], z], max: [b.max[0], b.max[1], z + 0.12] }, () => CAP, 0.8, () => true, 0.05);
    }
    return this.add(mb,this.host.solid);
  }

  private lampMesh(part: TankFixture, color: number) {
    const b = part.spec.box, [x] = boxCenter(b), gb = new MeshBuilder();
    const rgb: V3 = [(color >> 16 & 255)/255,(color >> 8 & 255)/255,(color & 255)/255];
    if (color) flatBox(gb,part.spec.panel!,() => rgb,1,f => f === 'bottom');
    flatBox(gb,{ min: [x-.1,b.max[1]-.12,b.max[2]+.001], max: [x+.1,b.max[1]-.06,b.max[2]+.004] },
      () => hex('#5ab4ff'),1,f => f === 'front');
    return this.add(gb,this.host.glow);
  }

  private remove(mesh: THREE.Mesh | undefined | null) {
    if (!mesh) return;
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }

  private pose(mesh: THREE.Mesh, part: TankFixture) {
    const m = xfMatrix(part.xf,part.spec.pivot ?? boxCenter(part.spec.box));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.set(m[0],m[1],m[2],m[3],m[4],m[5],m[6],m[7],m[8],m[9],m[10],m[11],0,0,0,1);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.frustumCulled = true;
  }

  private updateFixtures() {
    const F = this.equip.fixtures;
    for (const [id,v] of this.fixtures) if (!F.parts.has(id)) {
      this.remove(v.body);
      this.remove(v.lamp);
      this.fixtures.delete(id);
    }
    for (const [id,part] of F.parts) {
      let v = this.fixtures.get(id);
      const changed = !v || !v.part.sameShape(part);
      if (!v) {
        v = { part, body: this.bodyMesh(part), color: -1 };
        this.fixtures.set(id,v);
      }
      if (changed) this.pose(v.body,part);
      v.part = part;
      if (!part.face) continue;
      const {color,power} = tankPhotometry(part);
      if (!v.lamp || color !== v.color) {
        this.remove(v.lamp);
        v.lamp = this.lampMesh(part,color);
        this.pose(v.lamp,part);
        v.color = color;
      } else if (changed) this.pose(v.lamp,part);
      v.lamp.visible = part.gain > .4 && power > 0;
    }
    if (this.wiredRevision !== F.geometryRevision) {
      this.wiredRevision = F.geometryRevision;
      this.remove(this.wiring);
      this.wiring = this.buildWiring([...F.lights()]);
    }
  }

  private buildWiring(lights: TankFixture[]) {
    const mb = new MeshBuilder(), P = POWER_STRIP;
    const px = P.x0+P.pitch*(P.light+.5)-.12, pzc = (P.z0+P.z1)/2, ptop = P.y0+P.h+.3;
    const fl = ROOM.floorY+.07, bz = TANK.minZ-TANK.glass-.15, by = DECK.boardTop+.07;
    const ex = DECK.board.maxX+.1, sx = CABINET.maxX+.3, inX = CABINET.maxX-.9;
    const hub: V3 = [CABINET.maxX-.8,by,bz-.4];
    const wire = (points: V3[]) => smoothTube(mb,points,.065,
      u => mixRGB(hex('#e6e2d8'),hex('#ffffff'),Math.max(0,u)*.5),.75,8);
    wire([hub,[ex,by-.1,bz-.4],[ex+.05,DECK.y0-.6,bz-.4],[sx,fl+.6,bz-.3],[sx,fl,bz+.8],
      [sx,fl,0],[sx,fl,CABINET.maxZ+.5],[inX+.3,fl+.06,CABINET.maxZ+.9],[inX,fl+.2,CABINET.maxZ+.2],
      [inX-.1,CABINET.floorTop+.07,CABINET.maxZ-.9],[px+.8,CABINET.floorTop+.07,pzc+1.4],
      [px+.05,CABINET.floorTop+.3,P.z1+.15],[px,ptop,pzc+.31]]);
    if (lights.length !== 1) flatBox(mb,{ min: [hub[0]-.32,by-.07,hub[2]-.19], max: [hub[0]+.32,by+.13,hub[2]+.19] },
      () => hex('#e6e2d8'),.75,() => true,.05);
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
      wire(route);
    }
    return this.add(mb,this.host.solid);
  }

  update(dt: number) {
    const T = EQUIP_TUNE, E = this.equip;
    this.t += dt;
    this.updateFixtures();
    E.switches.rockers.forEach((r, i) => {
      const v = this.rockers[i];
      v.g.rotation.x = r.ang;
      v.lit.visible = r.on;
    });
    const B = E.bag;
    const open = B.open;
    this.bagClosed.visible = !open;
    this.bagOpen.visible = open;
    const m = open ? this.bagOpen : this.bagClosed;
    // 張っている間は封の側へ小さく震える（破れる直前の手応え）
    const shake = B.tear > 0 ? Math.sin(this.t * 55) * 0.012 * (0.4 + B.tear) : 0;
    m.position.set(B.px + shake, B.y0, B.pz);
    m.rotation.set(0, 0, -B.phi);
    // 中身が減ると袋が薄くなる（開けた袋だけ）
    const full = Math.max(1, T.pellets);
    m.scale.set(open ? 0.55 + 0.45 * Math.min(1, B.left / full) : 1, 1, 1);
  }
}
