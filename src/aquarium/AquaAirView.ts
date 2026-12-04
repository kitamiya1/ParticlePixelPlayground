// エアレーションの見た目（Three.js）：エアポンプ（本体・ダイヤル・吐出口・脚ゴム・振動）・半透明のエアチューブ・吸盤・電源コード・
// エアストーンから上る細かな泡・水面の泡立ち。2026-12-04。
// - 形の部品は既存の作り方（MeshBuilder・surfaceNets・smoothTube）。チューブは透明な管のシェーダー（AquariumPlumbingFx の pipe）を使う
// - 泡は泡のシェーダー（水の色・照明の霞が掛かる、不透明の点 + 大きい泡は輪）を使う、エアレーション専用の固定長の置き場（数の上限が決まっている：
//   増え続けない。泡ごとの物理はしない：浮力の上昇・揺れ・水流（AquaCurrent。4 フレームに 1 回だけ調べる）で動かす）
// - 描画の品質・数（AIR_TUNE の bubble*・quality）は見た目だけ。水流・物理（AquaAir）は変わらない

import * as THREE from 'three';
import { clamp, hex, mixRGB, type RGB } from '../core/math';
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import { AIR_STATS, AIR_TUNE, CUP, DIAL_SPAN, MM, PUMP, sdRoundBox, STONE, TUBE_R, type AirSystem } from './AquaAir';
import { qrot } from './AquaGrab';
import { currentAt } from './AquaCurrent';
import { TANK } from './aquaConst';
import { CABINET, POWER_STRIP, RACK, ROOM } from './AquariumStand';
import { smoothTube, u8 } from './AquariumStandBuild';
import { triGeometry } from './AquariumRenderer';
import { pipeFragment, pipeVertex } from './AquariumPlumbingFx';
import type { AquariumWorld } from './AquariumWorld';

/** AquariumRenderer.airHost()：置く場面・材質・共有のユニフォーム・水面の泡立ち・カメラ */
export interface AirHost {
  scene: THREE.Scene;
  fx: THREE.Scene;
  alpha: THREE.Scene;
  solid: THREE.Material;
  uniforms: Record<string, THREE.IUniform>;
  /** 泡の材質（AquariumRenderer の泡と同じ：水の色・霞） */
  bubbleMaterial: THREE.Material;
  /** 水面のエアレーションの泡立ち（x, z, 半径, 強さ） */
  water: THREE.Vector4;
  camera: () => THREE.Camera;
}

/** 泡の置き場の大きさ（固定。AIR_TUNE.bubbleMax はこの範囲で効く） */
const MAX_B = 400;
/** チューブの断面の分け方・点の数の上限 */
const TSEG = 6;
const TMAX = 160;

const v3 = (x: number, y: number, z: number): [number, number, number] => [x, y, z];

export class AirView {
  private readonly pumpG = new THREE.Group();
  private readonly body: THREE.Group = new THREE.Group();
  private readonly dialM: THREE.Mesh;
  private readonly fixed: THREE.Mesh[] = [];
  private pumpRev = -1;
  private tubeRev = -1;
  // ---- チューブ（動的な形） ----
  private readonly tubeGeo = new THREE.BufferGeometry();
  private readonly tPos = new Float32Array(TMAX * TSEG * 3);
  private readonly tNrm = new Float32Array(TMAX * TSEG * 3);
  private readonly tPts: number[][] = [];
  private readonly fixedPts: number[][] = [];
  private readonly lastN: number[] = [1e9, 0, 0];
  // ---- 泡 ----
  private readonly bx = new Float32Array(MAX_B);
  private readonly by = new Float32Array(MAX_B);
  private readonly bz = new Float32Array(MAX_B);
  private readonly bvy = new Float32Array(MAX_B);
  private readonly bcx = new Float32Array(MAX_B);
  private readonly bcz = new Float32Array(MAX_B);
  private readonly br = new Float32Array(MAX_B);
  private readonly bph = new Float32Array(MAX_B);
  private readonly bseed = new Float32Array(MAX_B);
  private n = 0;
  private emitAcc = 0;
  private frame = 0;
  private readonly bGeo = new THREE.BufferGeometry();
  private t = 0;
  private readonly tmp: [number, number, number] = [0, 0, 0];
  private readonly cur: number[] = [0, 0, 0];
  private readonly frustum = new THREE.Frustum();
  private readonly box3 = new THREE.Box3();
  private readonly m4 = new THREE.Matrix4();

  constructor(private readonly host: AirHost, private readonly air: AirSystem, private readonly world: AquariumWorld) {
    // ---- エアポンプの本体（ポンプの座標で作る。向き・位置はグループで） ----
    const P = PUMP;
    const mb = new MeshBuilder();
    const yb = P.feet, hy = P.h / 2;
    const nipZ0 = P.d / 2 - 0.02, nipZ1 = P.d / 2 + P.nipL;
    const cylZ = (x: number, y: number, z: number, cx: number, cy: number, z0: number, z1: number, r: number) =>
      Math.max(Math.hypot(x - cx, y - cy) - r, Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2);
    const body = (x: number, y: number, z: number) => sdRoundBox(x, y - yb - hy, z, P.w / 2, hy, P.d / 2, P.corner, P.edge);
    const sdf = (x: number, y: number, z: number) => {
      let d = body(x, y, z);
      // 上面の浅いくぼみ（ダイヤルのまわり）
      // 吐出口のノズル（付け根の太い部分 + 先の細い部分 + 抜け止めの返し）
      d = Math.min(d, cylZ(x, y, z, P.nipX, yb + P.nipY, nipZ0, nipZ0 + 0.07, P.nipR * 1.9));
      d = Math.min(d, cylZ(x, y, z, P.nipX, yb + P.nipY, nipZ0, nipZ1, P.nipR));
      d = Math.min(d, cylZ(x, y, z, P.nipX, yb + P.nipY, nipZ1 - 0.07, nipZ1 - 0.03, P.nipR * 1.35));
      // 脚ゴム（四隅）
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const fx = sx * (P.w / 2 - 0.16), fz = sz * (P.d / 2 - 0.22);
        d = Math.min(d, Math.max(Math.hypot(x - fx, z - fz) - 0.1, Math.abs(y - P.feet / 2 - 0.01) - P.feet / 2 - 0.01));
      }
      // 電源コードの付け根（後ろの面）
      d = Math.min(d, cylZ(x, y, z, P.w * 0.25, yb + 6 * MM, -P.d / 2 - 0.06, -P.d / 2 + 0.02, 0.06));
      return d;
    };
    const WHITE = hex('#eceeea'), SIDE = hex('#d9dcd8'), LOW = hex('#b9c0c2'), SEAM = hex('#7f878b'), RUB = hex('#26282a'), NIP = hex('#8e979c'), BLUE = hex('#3f78b8');
    const seamY = yb + P.h * 0.34;
    const color = (x: number, y: number, z: number, ny: number): RGB => {
      if (y < yb - 0.002) return RUB;
      if (z > P.d / 2 - 0.005 && Math.hypot(x - P.nipX, y - yb - P.nipY) < P.nipR * 2.1) return NIP;
      if (z < -P.d / 2 + 0.005 && Math.hypot(x - P.w * 0.25, y - yb - 6 * MM) < 0.07) return hex('#3a3c40');
      // 前の面：つまみのまわりの目盛り（MIN → MAX へ時計回りに太くなる楔）
      if (z > P.d / 2 - 0.01) {
        const dx = x - P.dialX, dy = y - yb - P.dialY, rr = Math.hypot(dx, dy);
        if (rr > P.dialR + 0.02 && rr < P.dialR + 0.08) {
          let u = (DIAL_A0 - Math.atan2(dy, dx)) / DIAL_SPAN;
          u -= Math.floor(u);
          if (u <= 1 && rr < P.dialR + 0.03 + 0.05 * u) return hex('#4e565c');
        }
      }
      if (Math.abs(y - seamY) < 0.018) return SEAM;
      if (y < seamY) return LOW;
      // 上面：後ろ寄りの青い銘板
      if (ny > 0.7) {
        if (Math.abs(x) < P.w * 0.3 && z < -P.d * 0.18 && z > -P.d * 0.34) return BLUE;
        return WHITE;
      }
      return SIDE;
    };
    surfaceNets(sdf, { min: [-P.w / 2 - 0.05, -0.02, -P.d / 2 - 0.1], max: [P.w / 2 + 0.05, yb + P.h + 0.05, nipZ1 + 0.05] }, 0.022, mb, (x, y, z, nx, ny, nz) => {
      const c = color(x, y, z, ny);
      return mb.vertex(x, y, z, nx, ny, nz, u8(c[0]), u8(c[1]), u8(c[2]), 0.85, 0);
    });
    const bm = new THREE.Mesh(triGeometry(mb.finish()), host.solid);
    bm.frustumCulled = false;
    this.body.add(bm);
    // ---- つまみ（つまみの座標：原点 = 前の面の軸、+z = 手前）。側面のぎざぎざと、表の面の白い指針（つまみの座標の角度 DIAL_A0）----
    const dmb = new MeshBuilder();
    const R = P.dialR, H = P.dialH;
    const dsdf = (x: number, y: number, z: number) => {
      const a = Math.atan2(y, x);
      const rr = Math.hypot(x, y) - R - Math.max(0, Math.sin(a * 16)) * 0.012 * (z < H - 0.02 ? 1 : 0);
      return Math.max(rr, Math.abs(z - H / 2) - H / 2);
    };
    surfaceNets(dsdf, { min: [-R - 0.04, -R - 0.04, -0.02], max: [R + 0.04, R + 0.04, H + 0.04] }, 0.016, dmb, (x, y, z, nx, ny, nz) => {
      const a = Math.atan2(y, x), da = Math.abs(Math.atan2(Math.sin(a - DIAL_A0), Math.cos(a - DIAL_A0)));
      const face = nz > 0.7;
      const c: RGB = face && da < 0.22 && Math.hypot(x, y) > R * 0.3 ? hex('#f4f4f0') : face ? hex('#4a5258') : hex('#3a4046');
      return dmb.vertex(x, y, z, nx, ny, nz, u8(c[0]), u8(c[1]), u8(c[2]), 0.8, 0);
    });
    this.dialM = new THREE.Mesh(triGeometry(dmb.finish()), host.solid);
    this.dialM.frustumCulled = false;
    this.dialM.position.set(P.dialX, P.feet + P.dialY, P.d / 2);
    this.body.add(this.dialM);
    this.pumpG.add(this.body);
    host.scene.add(this.pumpG);

    // ---- チューブ：透明な管のシェーダー（シリコンの柔らかい半透明。輪郭を少し濃く：細いので） ----
    this.tubeGeo.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.tubeGeo.setAttribute('normal', new THREE.BufferAttribute(this.tNrm, 3).setUsage(THREE.DynamicDrawUsage));
    this.tubeGeo.setAttribute('aAlong', new THREE.BufferAttribute(new Float32Array(TMAX * TSEG), 1));
    this.tubeGeo.setAttribute('aLayer', new THREE.BufferAttribute(new Float32Array(TMAX * TSEG), 1));
    const idx: number[] = [];
    for (let i = 0; i < TMAX - 1; i++) for (let k = 0; k < TSEG; k++) {
      const a = i * TSEG + k, b = i * TSEG + ((k + 1) % TSEG), c = a + TSEG, d = b + TSEG;
      idx.push(a, c, b, b, c, d);
    }
    this.tubeGeo.setIndex(idx);
    this.tubeGeo.setDrawRange(0, 0);
    const u = host.uniforms;
    const tube = new THREE.Mesh(this.tubeGeo, new THREE.ShaderMaterial({
      vertexShader: pipeVertex,
      fragmentShader: pipeFragment,
      uniforms: {
        uTime: u.uTime, uSunDir: u.uSunDir, uTint: { value: new THREE.Color(0.86, 0.94, 0.94) }, uFill: { value: 0 }, uTopY: { value: 0 }, uTopLight: { value: 0 },
        uBoost: { value: 0.55 }, uWaterY: { value: TANK.waterY }, uTankMin: { value: new THREE.Vector3(TANK.minX, TANK.floorY, TANK.minZ) }, uTankMax: { value: new THREE.Vector3(TANK.maxX, TANK.topY, TANK.maxZ) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    tube.frustumCulled = false;
    tube.renderOrder = 1.5;
    host.alpha.add(tube);

    // ---- 泡（泡のシェーダー。点の大きさ 0 = 描かない） ----
    this.bGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_B * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.bGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX_B), 1).setUsage(THREE.DynamicDrawUsage));
    this.bGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(MAX_B), 1));
    this.bGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(this.bGeo, host.bubbleMaterial);
    pts.frustumCulled = false;
    host.fx.add(pts);
  }

  /** ポンプ・吸盤・電源コード（動かない部分）を作り直す */
  private rebuildFixed() {
    const A = this.air, P = A.pump, H = this.host;
    for (const m of this.fixed) {
      H.scene.remove(m);
      m.geometry.dispose();
    }
    this.fixed.length = 0;
    const mb = new MeshBuilder();
    // ---- 吸盤（透明に近い白いシリコン：ガラスに付く円盤と、チューブを抱える爪） ----
    const gz = TANK.minZ;
    for (const c of A.cups) {
      const sdf = (x: number, y: number, z: number) => {
        const lx = x - c.x, ly = y - c.y, lz = z - gz;
        const disc = Math.max(Math.hypot(lx, ly) - CUP.r + lz * 0.6, Math.abs(lz - 0.02) - 0.02);
        const clip = Math.max(Math.abs(lx) - 0.05, Math.abs(ly) - 0.035, Math.abs(lz - CUP.t * 0.5 - 0.02) - CUP.t * 0.5 - 0.02);
        const ring = Math.max(Math.abs(Math.hypot(ly, lz - (CUP.t + TUBE_R)) - TUBE_R - 0.012) - 0.014, Math.abs(lx) - 0.05);
        return Math.min(disc, clip, ring);
      };
      surfaceNets(sdf, { min: [c.x - CUP.r - 0.04, c.y - CUP.r - 0.04, gz - 0.02], max: [c.x + CUP.r + 0.04, c.y + CUP.r + 0.04, gz + CUP.t + 2 * TUBE_R + 0.08] }, 0.014, mb, (x, y, z, nx, ny, nz) => {
        const k = 0.9 + 0.1 * Math.max(0, nz);
        return mb.vertex(x, y, z, nx, ny, nz, u8(0.86 * k), u8(0.95 * k), u8(0.96 * k), 1, 0);
      });
    }
    // ---- 電源コード（白）：ポンプの後ろ → 棚の天板の後ろの縁から床へ垂れ → 棚の柱の後ろを床に沿って右へ →
    // 照明のコードと並んで台の右の側面を手前へ → 開いた扉から台の中へ入り、電源タップの 1 口目へ ----
    {
      const o = P.cordOut(), fl = ROOM.floorY + 0.07, S = POWER_STRIP, sx = CABINET.maxX + 0.3 - 0.16, inX = CABINET.maxX - 0.9 - 0.16;
      const px = S.x0 + S.pitch * (S.air + 0.5) - 0.12, pzc = (S.z0 + S.z1) / 2, ptop = S.y0 + S.h + 0.3, bz = TANK.minZ - TANK.glass - 0.15;
      const bk = RACK.z0 - 0.08, back = Math.min(o[2] - 0.3, bk + 0.25);
      const cord: number[][] = [
        o, [o[0] + 0.05, RACK.top + 0.04, o[2] - 0.25], [o[0] + 0.1, RACK.top + 0.04, back], [o[0] + 0.14, RACK.top - 0.12, bk - 0.04],
        [o[0] + 0.18, RACK.top - 2.5, bk - 0.12], [o[0] + 0.24, fl + 0.6, bk - 0.2], [o[0] + 0.5, fl, bk - 0.32], [sx - 1.2, fl, bk - 0.32],
        [sx, fl, bk - 0.1], [sx, fl, bz + 0.8], [sx, fl, 0], [sx, fl, CABINET.maxZ + 0.5],
        [inX + 0.3, fl + 0.06, CABINET.maxZ + 0.75], [inX, fl + 0.2, CABINET.maxZ + 0.1], [inX - 0.1, CABINET.floorTop + 0.07, CABINET.maxZ - 1.05],
        [px + 0.6, CABINET.floorTop + 0.07, pzc + 1.6], [px + 0.05, CABINET.floorTop + 0.3, S.z1 + 0.15], [px, ptop, pzc + 0.31],
      ];
      smoothTube(mb, cord, 0.05, (u) => mixRGB(hex('#e2ded4'), hex('#ffffff'), Math.max(0, u) * 0.5), 0.75, 6);
    }
    const m = new THREE.Mesh(triGeometry(mb.finish()), H.solid);
    m.frustumCulled = false;
    H.scene.add(m);
    this.fixed.push(m);
    // ---- チューブの動かない部分（吐出口 → 棚の天板 → 隙間に垂れて → 水槽の後ろの縁を越え → ガラスの内側を吸盤へ）----
    const o = P.outlet(), d = P.outletDir(), c0 = A.cups[0];
    const tz = gz + CUP.t + TUBE_R, top = TANK.topY + TUBE_R + 0.005, xr = o[0] + (c0.x - o[0]) * 0.55;
    const edge = RACK.z1 + 0.02, gap = (edge + (gz - TANK.glass)) / 2;
    const ctrl: number[][] = [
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
    this.fixedPts.length = 0;
    catmull(ctrl, 4, this.fixedPts);
  }

  /** チューブの形を作り直す（最後の吸盤 → エアストーンの継ぎ手は、エアストーンが動いたときだけ） */
  private rebuildTube() {
    const A = this.air, W = this.world;
    const C = A.lastCup(), N = A.stoneNipple(this.tmp);
    const s = A.stone, ax = qrot(s.q, 1, 0, 0, [0, 0, 0]);
    const free: number[][] = [];
    const dist = Math.hypot(N[0] - C[0], N[1] - C[1], N[2] - C[2]);
    const L = Math.max(dist, AIR_TUNE.tubeLen);
    // 余ったチューブは垂れる（中ほどが下がる。底に着けば砂の上に横たわる）
    const sag = Math.sqrt(Math.max(0, L * L - dist * dist)) * 0.5;
    const ctrl = [
      C, [C[0], C[1] - Math.min(0.6, 0.25 + dist * 0.15), C[2] + 0.02],
      [N[0] + ax[0] * 0.35, N[1] + ax[1] * 0.35 + 0.1, N[2] + ax[2] * 0.35], [N[0] + ax[0] * 0.08, N[1] + ax[1] * 0.08, N[2] + ax[2] * 0.08], [N[0], N[1], N[2]],
    ];
    catmull(ctrl, 6, free);
    const nF = free.length;
    for (let i = 0; i < nF; i++) {
      const p = free[i], t = i / (nF - 1);
      // （両端は留まる。中ほどほど垂れる）
      if (t > 0.08 && t < 0.88) p[1] -= sag * Math.sin(Math.PI * (t - 0.08) / 0.8);
      // ガラスの中へ入らない・地形（砂・岩）の上に乗る：めり込んでいれば上へ押し上げる（数回まで）
      p[2] = Math.max(p[2], TANK.minZ + TUBE_R + 0.01);
      const g = W.groundAt(p[0], p[2]) + TUBE_R;
      if (p[1] < g) p[1] = g;
      if (t > 0.05 && t < 0.95) for (let k = 0; k < 5 && W.solid(p[0], p[1], p[2]) < TUBE_R; k++) p[1] += 0.06;
    }
    this.tPts.length = 0;
    for (const p of this.fixedPts) this.tPts.push(p);
    for (let i = 1; i < nF; i++) this.tPts.push(free[i]);
    this.writeTube();
  }

  private writeTube() {
    const pts = this.tPts, n = Math.min(TMAX, pts.length);
    const al = this.tubeGeo.getAttribute('aAlong') as THREE.BufferAttribute;
    let s = 0, px = 0, py = 1, pz = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      // 断面の基準：前の点の基準を接線に直交させる（ねじれない）
      let ux = px - tx * (px * tx + py * ty + pz * tz), uy = py - ty * (px * tx + py * ty + pz * tz), uz = pz - tz * (px * tx + py * ty + pz * tz);
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) {
        ux = -tz; uy = 0; uz = tx;
        ul = Math.hypot(ux, uy, uz) || 1;
      }
      ux /= ul; uy /= ul; uz /= ul;
      px = ux; py = uy; pz = uz;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      if (i > 0) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      for (let k = 0; k < TSEG; k++) {
        const th = (k / TSEG) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        const nx = ux * c + vx * sn, ny = uy * c + vy * sn, nz = uz * c + vz * sn, j = (i * TSEG + k) * 3;
        this.tPos[j] = pts[i][0] + nx * TUBE_R;
        this.tPos[j + 1] = pts[i][1] + ny * TUBE_R;
        this.tPos[j + 2] = pts[i][2] + nz * TUBE_R;
        this.tNrm[j] = nx;
        this.tNrm[j + 1] = ny;
        this.tNrm[j + 2] = nz;
        al.setX(i * TSEG + k, s);
      }
    }
    this.tubeGeo.setDrawRange(0, Math.max(0, n - 1) * TSEG * 6);
    (this.tubeGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.tubeGeo.getAttribute('normal') as THREE.BufferAttribute).needsUpdate = true;
    al.needsUpdate = true;
  }

  update(dt: number) {
    const t0 = performance.now();
    const A = this.air, P = A.pump, T = AIR_TUNE;
    this.t += dt;
    this.frame++;
    // ---- ポンプ：位置・向き・ダイヤル・振動（電源が入っている間、ごく小さく震える）----
    if (P.rev !== this.pumpRev || A.tubeRev !== this.tubeRev) {
      this.pumpRev = P.rev;
      this.tubeRev = A.tubeRev;
      this.rebuildFixed();
      this.lastN[0] = 1e9;
    }
    this.pumpG.position.set(P.x, P.y, P.z);
    this.pumpG.rotation.set(0, P.yaw, 0);
    const vib = P.vib * 0.006;
    this.body.position.set(Math.sin(this.t * 97) * vib, Math.abs(Math.sin(this.t * 131)) * vib * 0.5, Math.cos(this.t * 89) * vib);
    this.dialM.rotation.z = -P.dial * DIAL_SPAN;
    // ---- チューブ：エアストーンが動いたら、最後の吸盤からの垂れた部分を引き直す ----
    const N = A.stoneNipple(this.tmp);
    if (Math.hypot(N[0] - this.lastN[0], N[1] - this.lastN[1], N[2] - this.lastN[2]) > 0.004) {
      this.lastN[0] = N[0];
      this.lastN[1] = N[1];
      this.lastN[2] = N[2];
      this.rebuildTube();
    }
    this.updateBubbles(dt);
    const ms = performance.now() - t0;
    AIR_STATS.viewMs += (ms - AIR_STATS.viewMs) * 0.05;
  }

  /** 泡：出す（風量 × 数の倍率 × 品質 × 遠い・画面外の減らし）・動かす・水面で消す（水面の泡立ちは水面のシェーダー） */
  private updateBubbles(dt: number) {
    const A = this.air, T = AIR_TUNE, s = A.stone, wl = TANK.waterY;
    const flowK = A.pump.air / Math.max(0.1, T.flowMax);
    const on = T.bubbleOn > 0.5;
    const cap = Math.min(MAX_B, Math.max(0, Math.round(T.bubbleMax * clamp(T.quality, 0.1, 1))));
    // 遠い・画面外：出す数を減らす（水流・物理は変わらない）
    let lod = 1;
    {
      const cam = this.host.camera();
      const dc = cam.position.distanceTo(new THREE.Vector3(s.p[0], (s.p[1] + wl) / 2, s.p[2]));
      if (dc > 22) lod = clamp(22 / dc, 0.35, 1);
      this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.m4);
      this.box3.min.set(s.p[0] - 0.8, s.p[1] - 0.4, s.p[2] - 0.8);
      this.box3.max.set(s.p[0] + 0.8, wl + 0.1, s.p[2] + 0.8);
      if (!this.frustum.intersectsBox(this.box3)) lod = 0.15;
    }
    // ---- 出す：セラミックの円柱の面（継ぎ手を除く）の、下を向いていない所から ----
    if (on && A.submerged && flowK > 0.01) {
      this.emitAcc += dt * 110 * flowK * T.bubbleRate * clamp(T.quality, 0.1, 1) * lod;
      const L = STONE.half;
      let guard = 0;
      while (this.emitAcc >= 1 && guard++ < 40) {
        this.emitAcc -= 1;
        if (this.n >= cap) continue;
        let nx = 0, ny = 1, nz = 0, lx = 0, la = 0;
        for (let k = 0; k < 3; k++) {
          lx = -L + Math.random() * (2 * L - STONE.cap);
          la = Math.random() * Math.PI * 2;
          const w = qrot(s.q, 0, Math.cos(la), Math.sin(la), this.tmp);
          nx = w[0]; ny = w[1]; nz = w[2];
          if (ny > -0.3) break;
        }
        const r = STONE.r;
        const w = qrot(s.q, lx, Math.cos(la) * r, Math.sin(la) * r, this.tmp);
        const i = this.n++;
        this.bx[i] = s.p[0] + w[0] + nx * 0.012;
        this.by[i] = s.p[1] + w[1] + Math.max(0, ny) * 0.012;
        this.bz[i] = s.p[2] + w[2] + nz * 0.012;
        const big = Math.random() < 0.08;
        this.br[i] = (big ? 0.05 + Math.random() * 0.025 : 0.018 + Math.random() * Math.random() * 0.03) * T.bubbleSize;
        this.bvy[i] = 0.4 + Math.random() * 0.4;
        this.bph[i] = Math.random() * 6.28;
        this.bseed[i] = Math.random();
        this.bcx[i] = this.bcz[i] = 0;
      }
      if (this.emitAcc > 4) this.emitAcc = 4;
    } else this.emitAcc = 0;
    // ---- 動かす：浮力で加速して上る（大きい泡ほど速い）・揺れる・水流に運ばれる（水流は 4 フレームに 1 回だけ調べる）----
    const rise = T.bubbleRise, wob = T.bubbleWobble, f4 = this.frame & 3;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const r = this.br[i];
      this.bvy[i] = Math.min(this.bvy[i] + dt * 4, (1.9 + r * 18) * rise);
      if ((i & 3) === f4) {
        const c = currentAt(this.bx[i], this.by[i], this.bz[i], this.cur);
        this.bcx[i] = c[0];
        this.bcz[i] = c[2];
        this.bvy[i] = Math.max(this.bvy[i], Math.min(this.bvy[i] + c[1] * 0.5, (1.9 + r * 18) * rise + c[1]));
      }
      this.bph[i] += dt * (5 + r * 40);
      this.bx[i] += (Math.sin(this.bph[i]) * 0.18 * wob + this.bcx[i]) * dt;
      this.bz[i] += (Math.cos(this.bph[i] * 0.83) * 0.18 * wob + this.bcz[i]) * dt;
      this.by[i] += this.bvy[i] * dt;
      if (this.by[i] > wl - 0.03) continue;
      if (w !== i) {
        this.bx[w] = this.bx[i]; this.by[w] = this.by[i]; this.bz[w] = this.bz[i]; this.bvy[w] = this.bvy[i];
        this.bcx[w] = this.bcx[i]; this.bcz[w] = this.bcz[i]; this.br[w] = this.br[i]; this.bph[w] = this.bph[i]; this.bseed[w] = this.bseed[i];
      }
      w++;
    }
    this.n = w;
    // ---- 描く：透明度は泡ごとに決まった割合だけ描かない（ディザの代わり。泡は不透明の点：半透明の重ね描きをしない）----
    const pos = this.bGeo.getAttribute('position') as THREE.BufferAttribute, size = this.bGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const alpha = clamp(T.bubbleAlpha, 0, 1);
    for (let i = 0; i < this.n; i++) {
      pos.setXYZ(i, this.bx[i], this.by[i], this.bz[i]);
      size.setX(i, on && this.bseed[i] < alpha ? this.br[i] * 2 : 0);
    }
    this.bGeo.setDrawRange(0, this.n);
    if (this.n) pos.needsUpdate = size.needsUpdate = true;
    AIR_STATS.bubbles = this.n;
    // ---- 水面の泡立ち（泡の柱が水面へ着く所：絶えず広がる波紋・細かな乱れ・白い粒）----
    const k = A.curK * clamp(T.ripple, 0, 3);
    this.host.water.set(s.p[0], s.p[2], 0.45 + 0.7 * A.curK, A.submerged ? k : 0);
  }
}

/** つまみの指針の向き（つまみの座標の xy の角度）：位置 0（MIN）で左下、0.5 で真上、1（MAX）で右下を指す（前から見て時計回り） */
export const DIAL_A0 = Math.PI / 2 + DIAL_SPAN / 2;

/** なめらかな曲線（Catmull-Rom。端は端の点を繰り返す）で点を補う */
function catmull(ctrl: readonly (readonly number[])[], sub: number, out: number[][]) {
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(n - 1, i + 2)];
    for (let j = 0; j < sub; j++) {
      const t = j / sub, t2 = t * t, t3 = t2 * t;
      const f = (k: number) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push(v3(f(0), f(1), f(2)));
    }
  }
  const l = ctrl[n - 1];
  out.push(v3(l[0], l[1], l[2]));
}
