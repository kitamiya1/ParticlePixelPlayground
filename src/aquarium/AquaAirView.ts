// エアレーションの見た目（Three.js）：エアポンプ（本体・ダイヤル・吐出口・脚ゴム・振動）・吸盤・
// エアストーンから上る細かな泡・水面の泡立ち。2026-12-04。
// - 形の部品は既存の作り方（MeshBuilder・surfaceNets）。チューブ・コードは AquaFlexView
// - 泡は泡のシェーダー（水の色・照明の霞が掛かる、不透明の点 + 大きい泡は輪）を使う、エアレーション専用の固定長の置き場（数の上限が決まっている：
//   増え続けない。泡ごとの物理はしない：浮力の上昇・揺れ・水流（AquaCurrent。4 フレームに 1 回だけ調べる）で動かす）
// - 描画の品質・数（AIR_TUNE の bubble*・quality）は見た目だけ。水流・物理（AquaAir）は変わらない

import * as THREE from 'three';
import { clamp, hex, type RGB } from '../core/math';
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import { AIR_STATS, AIR_TUNE, cupBox, cupSd, DIAL_SPAN, MM, PUMP, sdRoundBox, STONE, type AirSystem } from './AquaAir';
import { qrot } from './AquaGrab';
import { currentAt } from './AquaCurrent';
import { TANK } from './aquaConst';
import { u8 } from './AquariumStandBuild';
import { triGeometry } from './AquariumRenderer';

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
export class AirView {
  private readonly pumpG = new THREE.Group();
  private readonly body: THREE.Group = new THREE.Group();
  private readonly dialM: THREE.Mesh;
  private readonly fixed: THREE.Mesh[] = [];
  private pumpRev = -1;
  private tubeRev = -1;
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

  constructor(private readonly host: AirHost, private readonly air: AirSystem) {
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

    // ---- 泡（泡のシェーダー。点の大きさ 0 = 描かない） ----
    this.bGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_B * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.bGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX_B), 1).setUsage(THREE.DynamicDrawUsage));
    this.bGeo.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(MAX_B), 1));
    this.bGeo.setDrawRange(0, 0);
    const pts = new THREE.Points(this.bGeo, host.bubbleMaterial);
    pts.frustumCulled = false;
    host.fx.add(pts);
  }

  /** ポンプ・吸盤（動かない部分）を作り直す */
  private rebuildFixed() {
    const A = this.air, P = A.pump, H = this.host;
    for (const m of this.fixed) {
      H.scene.remove(m);
      m.geometry.dispose();
    }
    this.fixed.length = 0;
    const mb = new MeshBuilder();
    // ---- 吸盤（透明に近い白いシリコン：ガラスに付く円盤と、チューブを抱える爪） ----
    for (const c of A.cups) {
      const b = cupBox(c);
      surfaceNets((x, y, z) => cupSd(c, x, y, z), b, 0.014, mb, (x, y, z, nx, ny, nz) => {
        const k = 0.9 + 0.1 * Math.max(0, nz);
        return mb.vertex(x, y, z, nx, ny, nz, u8(0.86 * k), u8(0.95 * k), u8(0.96 * k), 1, 0);
      });
    }
    const m = new THREE.Mesh(triGeometry(mb.finish()), H.solid);
    m.frustumCulled = false;
    H.scene.add(m);
    this.fixed.push(m);
  }

  syncShape() {
    const A = this.air, P = A.pump;
    if (P.rev !== this.pumpRev || A.tubeRev !== this.tubeRev) {
      this.pumpRev = P.rev;
      this.tubeRev = A.tubeRev;
      this.rebuildFixed();
    }
    this.pumpG.position.set(P.x, P.y, P.z);
    this.pumpG.rotation.set(0, P.yaw, 0);
  }

  update(dt: number) {
    const t0 = performance.now();
    const A = this.air, P = A.pump, T = AIR_TUNE;
    this.t += dt;
    this.frame++;
    // ---- ポンプ：位置・向き・ダイヤル・振動（電源が入っている間、ごく小さく震える）----
    this.syncShape();
    const vib = P.vib * 0.006;
    this.body.position.set(Math.sin(this.t * 97) * vib, Math.abs(Math.sin(this.t * 131)) * vib * 0.5, Math.cos(this.t * 89) * vib);
    this.dialM.rotation.z = -P.dial * DIAL_SPAN;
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
