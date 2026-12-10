// 設備の見た目（Three.js）：水槽の照明（本体・脚・光る面・電源コード）・電源タップのスイッチ（シーソー・入の表示灯）・
// 台の中のエサの袋（閉じた袋 / 開いた袋。傾き・位置・中身の減り）。2026-12-03。
// 形は AquariumStandBuild の部品（flatBox・frameBox・smoothTube・foodBag）で作り、動く部品はメッシュの行列だけを毎フレーム変える。

import * as THREE from 'three';
import { hex, mixRGB } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { LIGHT_EMIT_INSET, LIGHT_EMIT_Z, BAG, EQUIP_TUNE, type Equip } from './AquaEquip';
import { TANK } from './aquaConst';
import { CABINET, DECK, POWER_STRIP, ROOM } from './AquariumStand';
import { flatBox, foodBag, frameBox, smoothTube } from './AquariumStandBuild';
import { triGeometry } from './AquariumRenderer';

type Host = { scene: THREE.Scene; solid: THREE.Material; glow: THREE.Material };

export class EquipView {
  private lightMesh: THREE.Mesh | null = null;
  private lampMesh: THREE.Mesh | null = null;
  private lightKey = '';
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

  /** 照明（調整値が変わったら作り直す） */
  private buildLight() {
    const T = EQUIP_TUNE, E = this.equip.light, H = this.host;
    for (const m of [this.lightMesh, this.lampMesh]) if (m) {
      H.scene.remove(m);
      m.geometry.dispose();
    }
    const mb = new MeshBuilder();
    const b = E.body;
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
    // 脚（ガラスの上縁にまたがる透明に近い灰色の留め具）
    for (const l of E.legs) flatBox(mb, l, (f) => (f === 'top' ? hex('#8d949a') : hex('#6c737a')), 0.75, () => true, 0.05);
    // 電源の小さな青い表示（点いているときだけ光る：光る面のメッシュ）
    // 電源コード：照明の下から水槽の裏のガラスを下り、台の天板の上を右の端へ → 天板の縁から部屋の床へ垂れ →
    // 台の右の側面に沿って手前へ → 開いた扉（足ふき・雑誌の右の端）から台の中へ入り、電源タップの 3 口目へ
    const P = POWER_STRIP, px = P.x0 + P.pitch * (P.light + 0.5) - 0.12, pzc = (P.z0 + P.z1) / 2, ptop = P.y0 + P.h + 0.3;
    const cx = T.lightX + T.lightW * 0.3, fl = ROOM.floorY + 0.07, bz = TANK.minZ - TANK.glass - 0.15, by = DECK.boardTop + 0.07;
    const ex = DECK.board.maxX + 0.1, sx = CABINET.maxX + 0.3, inX = CABINET.maxX - 0.9;
    const cord: number[][] = [
      [cx, b.min[1] + 0.05, bz - 0.2], [cx + 0.3, 9, bz], [cx + 0.8, by + 0.5, bz], [cx + 1.6, by, bz - 0.25], [CABINET.maxX - 0.8, by, bz - 0.4],
      [ex, by - 0.1, bz - 0.4], [ex + 0.05, DECK.y0 - 0.6, bz - 0.4], [sx, fl + 0.6, bz - 0.3], [sx, fl, bz + 0.8], [sx, fl, 0], [sx, fl, CABINET.maxZ + 0.5],
      [inX + 0.3, fl + 0.06, CABINET.maxZ + 0.9], [inX, fl + 0.2, CABINET.maxZ + 0.2], [inX - 0.1, CABINET.floorTop + 0.07, CABINET.maxZ - 0.9],
      [px + 0.8, CABINET.floorTop + 0.07, pzc + 1.4], [px + 0.05, CABINET.floorTop + 0.3, P.z1 + 0.15], [px, ptop, pzc + 0.31],
    ];
    smoothTube(mb, cord, 0.065, (u) => mixRGB(hex('#e6e2d8'), hex('#ffffff'), Math.max(0, u) * 0.5), 0.75, 8);
    this.lightMesh = this.add(mb, H.solid);
    // 光る面：拡散板の下面（照明の色）と、前の端の小さな青い電源の表示
    const gb = new MeshBuilder();
    const c = T.lightColor;
    const rgb: [number, number, number] = [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
    if (T.lightPower > 0 && c !== 0) {
      flatBox(gb, { min: [b.min[0] + LIGHT_EMIT_INSET, b.min[1] - 0.004, LIGHT_EMIT_Z.z0], max: [b.max[0] - LIGHT_EMIT_INSET, b.min[1] + 0.001, LIGHT_EMIT_Z.z1] }, () => rgb, 1, (f) => f === 'bottom');
    }
    flatBox(gb, { min: [T.lightX - 0.1, b.max[1] - 0.12, b.max[2] + 0.001], max: [T.lightX + 0.1, b.max[1] - 0.06, b.max[2] + 0.004] }, () => hex('#5ab4ff'), 1, (f) => f === 'front');
    this.lampMesh = this.add(gb, H.glow);
  }

  update(dt: number) {
    const T = EQUIP_TUNE, E = this.equip;
    this.t += dt;
    const key = `${T.lightX},${T.lightW},${T.lightY},${T.lightH},${T.lightColor},${T.lightPower > 0}`;
    if (key !== this.lightKey) {
      this.lightKey = key;
      this.buildLight();
    }
    if (this.lampMesh) this.lampMesh.visible = E.lampK > 0.4;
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
