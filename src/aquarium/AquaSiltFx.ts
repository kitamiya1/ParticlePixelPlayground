// 砂煙り・濁りの描画（Three.js 側。2026-12-04）：AquaStir の攪拌の出来事を受け取り、底砂がある所だけ、
// - 砂粒（比較的大きな粒。重力と水の抵抗で沈む・水流に流される・底の色。既存の砂粒と同じ点の描き方：sandVertex）と、
// - 濁り（細かい砂・泥。ふわっと広がって薄くなって消える。輪郭の柔らかい大きな点を、低解像度の画面の格子でディザ（4×4 の組織的ディザ）して
//   不透明の画素だけで描く：水槽全体の霞ではなく、その所だけ透明度が下がったように見える。色は底の色を水の色へ寄せ、水中の色味（pppWaterTint）を掛ける）
// を出す。泡（水色の輪・白い点）とは色と形で見分けられる。宙を落ちている砂（AquaSand.SandFlow.packets）からは粒の列をこぼす。
// 局所的な水流（AquaCurrent）が底を強く洗う所では、底砂がある範囲で続けて巻き上げる。
// 負荷：粒・濁りは上限つきの配列を使い回す（毎フレームの割り当てなし）。遠く（STIR_TUNE.farDist の先）は量を減らし、その 2 倍より先は出さない。
// 粒の当たり判定は出したときの底の高さだけ（地形の距離関数を毎フレーム引かない）。

import * as THREE from 'three';
import { hex, mixRGB, type RGB } from '../core/math';
import { LIGHTING_CHUNK } from '../render/shaders';
import { CURRENTS, currentAt } from './AquaCurrent';
import type { SandFlow } from './AquaSand';
import { STIR_KINDS, STIR_STATS, STIR_TUNE, stirQueue, type StirEvent, type Substrate } from './AquaStir';
import { sandVertex, pointFragment } from './aquaShaders';
import { TANK, type AquariumWorld } from './AquariumWorld';

const MAXG = 900, MAXC = 260;

const PAL: Record<Substrate, RGB[]> = {
  sand: [hex('#dccba0'), hex('#c5b085'), hex('#a48f6a'), hex('#8c7656')],
  soil: [hex('#4a3a2a'), hex('#5b4431'), hex('#3b5529'), hex('#6e5139')],
  mud: [hex('#6b6450'), hex('#5a5444'), hex('#7a725a'), hex('#4d473a')],
};
const WATER = hex('#7fa89a');
/** 濁りの明るさ：細かい粒が光を散らすので、もとの底質より白っぽく見える（砂の床と同じ色だと見分けがつかない） */
const HAZE: Record<Substrate, [RGB, number]> = {
  sand: [hex('#f4efdf'), 0.55],
  soil: [hex('#b9a587'), 0.4],
  mud: [hex('#c9c2a6'), 0.45],
};

const cloudVertex = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aDens;
uniform float uPxPerUnit;
${LIGHTING_CHUNK}
varying vec3 vColor;
varying float vDens;
void main() {
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vColor = pppWaterTint(aColor, position);
  vDens = aDens;
  float px = aSize * uPxPerUnit / max(-mv.z, 0.05);
  gl_PointSize = aSize <= 0.0 ? 0.0 : clamp(px, 2.0, 72.0);
  gl_Position = aSize <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}
`;

/** 輪郭の柔らかい濁り：中心ほど濃く、画面の画素ごとの 4×4 組織的ディザで不透明の画素だけ残す */
const cloudFragment = /* glsl */ `
varying vec3 vColor;
varying float vDens;
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float a = vDens * (1.0 - r2) * (1.0 - r2 * 0.5);
  if (a <= bayer4(gl_FragCoord.xy) * 0.94 + 0.03) discard;
  gl_FragColor = vec4(vColor * (0.95 + 0.12 * (1.0 - r2)), 1.0);
}
`;

interface Cont {
  e: StirEvent;
  t: number;
  acc: number;
}

export class AquaSiltFx {
  // 砂粒：位置・速さ・残り・最初の残り・大きさ・止まる高さ・色・止まった
  private readonly g = { n: 0, p: new Float32Array(MAXG * 3), v: new Float32Array(MAXG * 3), life: new Float32Array(MAXG), max: new Float32Array(MAXG), size: new Float32Array(MAXG), floor: new Float32Array(MAXG), col: new Float32Array(MAXG * 3), rest: new Uint8Array(MAXG) };
  // 濁り：位置・速さ・残り・最初の残り・大きさ・濃さ・止まる高さ・色
  private readonly c = { n: 0, p: new Float32Array(MAXC * 3), v: new Float32Array(MAXC * 3), life: new Float32Array(MAXC), max: new Float32Array(MAXC), size: new Float32Array(MAXC), dens: new Float32Array(MAXC), floor: new Float32Array(MAXC), col: new Float32Array(MAXC * 3) };
  private readonly grainGeo = new THREE.BufferGeometry();
  private readonly cloudGeo = new THREE.BufferGeometry();
  private readonly cont: Cont[] = [];
  private readonly f = [0, 0, 0];
  private currentAcc = 0;

  constructor(private readonly world: AquariumWorld, fxScene: THREE.Scene, uniforms: Record<string, THREE.IUniform>) {
    const G = this.grainGeo;
    G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXG * 3), 3).setUsage(THREE.DynamicDrawUsage));
    G.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(MAXG * 3), 3).setUsage(THREE.DynamicDrawUsage));
    G.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAXG), 1).setUsage(THREE.DynamicDrawUsage));
    const gp = new THREE.Points(G, new THREE.ShaderMaterial({ vertexShader: sandVertex, fragmentShader: pointFragment, uniforms: { ...uniforms }, defines: { PPP_WATER: '' } }));
    gp.frustumCulled = false;
    fxScene.add(gp);
    const C = this.cloudGeo;
    C.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXC * 3), 3).setUsage(THREE.DynamicDrawUsage));
    C.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(MAXC * 3), 3).setUsage(THREE.DynamicDrawUsage));
    C.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAXC), 1).setUsage(THREE.DynamicDrawUsage));
    C.setAttribute('aDens', new THREE.BufferAttribute(new Float32Array(MAXC), 1).setUsage(THREE.DynamicDrawUsage));
    const cp = new THREE.Points(C, new THREE.ShaderMaterial({ vertexShader: cloudVertex, fragmentShader: cloudFragment, uniforms: { ...uniforms }, defines: { PPP_WATER: '' }, depthWrite: false }));
    cp.frustumCulled = false;
    cp.renderOrder = 2;
    fxScene.add(cp);
  }

  update(dt: number, cam: readonly number[], flow: SandFlow | null) {
    const t0 = performance.now();
    const T = STIR_TUNE;
    if (T.on) {
      while (stirQueue.length) this.emit(stirQueue.shift()!, cam, 1);
      // 続く攪拌（継続時間つき）
      for (let i = this.cont.length - 1; i >= 0; i--) {
        const k = this.cont[i];
        k.t -= dt;
        k.acc += dt;
        if (k.acc >= 0.15) {
          k.acc = 0;
          this.emit({ ...k.e, duration: 0 }, cam, 0.35);
        }
        if (k.t <= 0) this.cont.splice(i, 1);
      }
      // 強い水流が底を洗う所（底砂がある範囲だけ：emit が底の材質を調べる）
      this.currentAcc += dt;
      if (this.currentAcc >= 0.12) {
        this.currentAcc = 0;
        for (const s of CURRENTS.values()) {
          if (s.stir <= 0 || s.speed < 0.3) continue;
          const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * s.radius * 0.55;
          const x = s.x + Math.cos(a) * rr, z = s.z + Math.sin(a) * rr;
          const y = this.world.contactSurfaceBelow(x, s.y + s.height * 0.5, z);
          this.emit({ kind: s.id === 'waterfall' ? 'fall' : 'current', x, y: y + 0.03, z, power: Math.min(1.2, s.speed * s.stir * 0.45) * (1 - rr / s.radius), dir: [Math.cos(a), 0.8, Math.sin(a)] }, cam, 0.6);
        }
      }
      // 宙を落ちている砂：粒の列
      if (flow) for (const p of flow.packets) {
        const n = Math.random() < 0.7 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const pal = PAL.sand, col = mixRGB(pal[(Math.random() * pal.length) | 0], pal[0], Math.random() * 0.3);
          this.addGrain(p.x + rs(p.r * 0.9), p.y + rs(p.r * 0.6), p.z + rs(p.r * 0.9), p.vx * 0.9 + rs(0.1), p.vy * 0.95, p.vz * 0.9 + rs(0.1), 0.5 + Math.random() * 0.4, 0.03 + Math.random() * 0.025, this.world.sandSurfaceBelow(p.x, p.y, p.z), col);
        }
      }
    } else stirQueue.length = 0;
    this.step(dt);
    this.upload();
    const ms = performance.now() - t0;
    STIR_STATS.lastMs = ms;
    STIR_STATS.maxMs = Math.max(STIR_STATS.maxMs * 0.995, ms);
  }

  /** 1 回の攪拌を粒・濁りにする（底砂がある所だけ）。k = 量の倍率（続く攪拌の 1 回分は小さく） */
  private emit(e: StirEvent, cam: readonly number[], k: number) {
    const T = STIR_TUNE, w = this.world;
    const K = STIR_KINDS[e.kind];
    const rad = e.radius ?? K.radius;
    // 底からの高さ・材質（岩・ガラス・流木・管の上や、底から遠い所では出さない）
    const g = w.contactSurfaceBelow(e.x, e.y + 0.12, e.z);
    if (e.y - g > rad + 0.45) {
      STIR_STATS.noSubstrate++;
      return;
    }
    let sub: Substrate | null = e.substrate && e.substrate !== 'auto' ? e.substrate : null;
    let frac = 1;
    if (!sub) {
      // 中心と、範囲の中の 2 か所：砂・土の割合
      let n = 0, soil = 0;
      const a0 = Math.random() * Math.PI * 2;
      for (let i = 0; i < 3; i++) {
        const x = i === 0 ? e.x : e.x + Math.cos(a0 + i * 2.1) * rad, z = i === 0 ? e.z : e.z + Math.sin(a0 + i * 2.1) * rad;
        const gy = i === 0 ? g : w.contactSurfaceBelow(x, e.y + 0.12, z);
        const m = w.surfaceMaterial(x, gy - 0.03, z);
        if (m === 'sand') n++;
        else if (m === 'soil') {
          n++;
          soil++;
        }
      }
      if (!n) {
        STIR_STATS.noSubstrate++;
        return;
      }
      frac = n / 3;
      sub = soil * 2 > n ? 'soil' : 'sand';
    }
    // 遠い：量を減らす・とても遠い：出さない
    const d = Math.hypot(e.x - cam[0], e.y - cam[1], e.z - cam[2]);
    if (d > T.farDist * 2) {
      STIR_STATS.far++;
      return;
    }
    const lod = d > T.farDist ? 0.35 : 1;
    STIR_STATS.shown++;
    const amt = e.power * K.amount * (e.amount ?? 1) * T.amount * T.quality * lod * frac * k;
    const under = e.y < TANK.waterY;
    const nG = Math.round(amt * 16 * (1 - K.cloud * 0.5) + Math.random() * 0.8);
    const nC = under ? Math.round(amt * 5 * K.cloud + Math.random() * 0.7) : 0;
    const pal = PAL[sub];
    const dir = e.dir ?? [0, 1, 0];
    const dh = Math.hypot(dir[0], dir[2]);
    const ux = dh > 1e-3 ? dir[0] / dh : 0, uz = dh > 1e-3 ? dir[2] / dh : 0;
    const up = K.up * T.speed * (0.6 + Math.min(1.2, e.power) * 0.6);
    for (let i = 0; i < nG; i++) {
      const sp = up * (0.4 + Math.random() * 0.8);
      const col = mixRGB(pal[(Math.random() * pal.length) | 0], pal[0], Math.random() * 0.3);
      const r = Math.sqrt(Math.random()) * rad;
      const a = Math.random() * Math.PI * 2;
      this.addGrain(e.x + Math.cos(a) * r * 0.6, g + 0.02 + Math.random() * 0.05, e.z + Math.sin(a) * r * 0.6, ux * sp * 0.6 + Math.cos(a) * sp * 0.5, sp * (0.7 + Math.random() * 0.6), uz * sp * 0.6 + Math.sin(a) * sp * 0.5, (under ? 1.1 + Math.random() * 0.9 : 0.5 + Math.random() * 0.3) * T.life, (0.022 + Math.random() * 0.026) * T.grainSize, g, col);
    }
    // （濁りの色：底の明るい色寄り（舞った細かい粒は光を散らして明るく見える）→ 水の色へ tint だけ寄せる）
    const hz = HAZE[sub];
    const cc = mixRGB(mixRGB(mixRGB(pal[0], pal[1], 0.35), hz[0], hz[1]), WATER, T.tint);
    for (let i = 0; i < nC; i++) {
      const r = Math.sqrt(Math.random()) * rad;
      const a = Math.random() * Math.PI * 2;
      const sp = up * 0.35 * (0.5 + Math.random());
      const size = (0.16 + Math.random() * 0.14) * (0.7 + Math.min(1.4, e.power) * 0.5) * Math.max(0.6, Math.sqrt(rad / 0.3));
      this.addCloud(e.x + Math.cos(a) * r, g + 0.06 + Math.random() * 0.1, e.z + Math.sin(a) * r, ux * sp + Math.cos(a) * sp * 0.6, sp * (0.4 + Math.random() * 0.5), uz * sp + Math.sin(a) * sp * 0.6, (3 + Math.random() * 3) * T.life * (0.7 + Math.min(1.2, e.power) * 0.4), size, T.density * (0.55 + Math.random() * 0.45) * Math.min(1, 0.5 + e.power * 0.6), g, mixRGB(cc, hz[0], Math.random() * 0.2));
    }
    if (e.duration && e.duration > 0 && this.cont.length < 12) this.cont.push({ e, t: e.duration, acc: 0 });
  }

  private addGrain(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, c: RGB) {
    const G = this.g, cap = Math.min(MAXG, Math.max(16, Math.round(STIR_TUNE.maxGrains)));
    // （いっぱい：いちばん古い物の所へ。配列の先頭ほど古い）
    let i = G.n;
    if (i >= cap) i = (Math.random() * cap) | 0;
    else G.n++;
    G.p[i * 3] = x; G.p[i * 3 + 1] = y; G.p[i * 3 + 2] = z;
    G.v[i * 3] = vx; G.v[i * 3 + 1] = vy; G.v[i * 3 + 2] = vz;
    G.life[i] = G.max[i] = life;
    G.size[i] = size;
    G.floor[i] = floor;
    G.col[i * 3] = c[0]; G.col[i * 3 + 1] = c[1]; G.col[i * 3 + 2] = c[2];
    G.rest[i] = 0;
  }

  private addCloud(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, dens: number, floor: number, c: RGB) {
    const C = this.c, cap = Math.min(MAXC, Math.max(8, Math.round(STIR_TUNE.maxClouds)));
    let i = C.n;
    if (i >= cap) {
      // （いっぱい：いちばん薄くなった物の所へ）
      let best = 0, bl = Infinity;
      for (let j = 0; j < cap; j++) if (C.life[j] < bl) {
        bl = C.life[j];
        best = j;
      }
      i = best;
    } else C.n++;
    C.p[i * 3] = x; C.p[i * 3 + 1] = y; C.p[i * 3 + 2] = z;
    C.v[i * 3] = vx; C.v[i * 3 + 1] = vy; C.v[i * 3 + 2] = vz;
    C.life[i] = C.max[i] = life;
    C.size[i] = size;
    C.dens[i] = dens;
    C.floor[i] = floor;
    C.col[i * 3] = c[0]; C.col[i * 3 + 1] = c[1]; C.col[i * 3 + 2] = c[2];
  }

  private step(dt: number) {
    const T = STIR_TUNE, f = this.f;
    const G = this.g;
    const kw = 1 - Math.exp(-dt * 3), kf = 1 - Math.exp(-dt * 1.4);
    let o = 0;
    for (let i = 0; i < G.n; i++) {
      G.life[i] -= dt;
      if (G.life[i] <= 0) continue;
      const i3 = i * 3;
      if (!G.rest[i]) {
        const under = G.p[i3 + 1] < TANK.waterY;
        if (under) {
          currentAt(G.p[i3], G.p[i3 + 1], G.p[i3 + 2], f);
          G.v[i3] += (f[0] * T.follow - G.v[i3]) * kw;
          G.v[i3 + 2] += (f[2] * T.follow - G.v[i3 + 2]) * kw;
          G.v[i3 + 1] = Math.max(G.v[i3 + 1] * Math.exp(-dt * 2.2) - 2.6 * T.settle * dt + f[1] * T.follow * kw, -0.75 * T.settle);
        } else G.v[i3 + 1] -= 13 * dt;
        G.p[i3] += G.v[i3] * dt;
        G.p[i3 + 1] += G.v[i3 + 1] * dt;
        G.p[i3 + 2] += G.v[i3 + 2] * dt;
        if (G.p[i3 + 1] <= G.floor[i] && G.v[i3 + 1] < 0) {
          G.p[i3 + 1] = G.floor[i];
          G.rest[i] = 1;
          G.life[i] = Math.min(G.life[i], 0.3 + Math.random() * 0.3);
        }
      }
      if (o !== i) this.moveG(i, o);
      o++;
    }
    G.n = o;
    const C = this.c;
    o = 0;
    for (let i = 0; i < C.n; i++) {
      C.life[i] -= dt;
      if (C.life[i] <= 0) continue;
      const i3 = i * 3;
      currentAt(C.p[i3], C.p[i3 + 1], C.p[i3 + 2], f);
      C.v[i3] += (f[0] * T.follow - C.v[i3]) * kf;
      C.v[i3 + 1] += (f[1] * T.follow * 0.6 - 0.035 * T.settle - C.v[i3 + 1]) * kf;
      C.v[i3 + 2] += (f[2] * T.follow - C.v[i3 + 2]) * kf;
      C.p[i3] += C.v[i3] * dt;
      C.p[i3 + 1] = Math.max(C.floor[i] + C.size[i] * 0.2, Math.min(TANK.waterY - 0.05, C.p[i3 + 1] + C.v[i3 + 1] * dt));
      C.p[i3 + 2] += C.v[i3 + 2] * dt;
      // ふくらむ（はじめ速く、だんだん遅く）
      C.size[i] += dt * 0.28 * T.spread * (C.life[i] / C.max[i] + 0.2);
      if (o !== i) this.moveC(i, o);
      o++;
    }
    C.n = o;
    STIR_STATS.grains = G.n;
    STIR_STATS.clouds = C.n;
  }

  private moveG(i: number, o: number) {
    const G = this.g;
    for (let k = 0; k < 3; k++) {
      G.p[o * 3 + k] = G.p[i * 3 + k];
      G.v[o * 3 + k] = G.v[i * 3 + k];
      G.col[o * 3 + k] = G.col[i * 3 + k];
    }
    G.life[o] = G.life[i]; G.max[o] = G.max[i]; G.size[o] = G.size[i]; G.floor[o] = G.floor[i]; G.rest[o] = G.rest[i];
  }

  private moveC(i: number, o: number) {
    const C = this.c;
    for (let k = 0; k < 3; k++) {
      C.p[o * 3 + k] = C.p[i * 3 + k];
      C.v[o * 3 + k] = C.v[i * 3 + k];
      C.col[o * 3 + k] = C.col[i * 3 + k];
    }
    C.life[o] = C.life[i]; C.max[o] = C.max[i]; C.size[o] = C.size[i]; C.dens[o] = C.dens[i]; C.floor[o] = C.floor[i];
  }

  private upload() {
    const G = this.g, C = this.c;
    {
      const pos = this.grainGeo.getAttribute('position') as THREE.BufferAttribute, col = this.grainGeo.getAttribute('aColor') as THREE.BufferAttribute, sz = this.grainGeo.getAttribute('aSize') as THREE.BufferAttribute;
      (pos.array as Float32Array).set(G.p.subarray(0, G.n * 3));
      (col.array as Float32Array).set(G.col.subarray(0, G.n * 3));
      const s = sz.array as Float32Array;
      for (let i = 0; i < G.n; i++) s[i] = G.size[i] * Math.min(1, (G.life[i] / G.max[i]) * 4);
      s.fill(0, G.n, Math.max(G.n, this.prevG));
      this.prevG = G.n;
      pos.needsUpdate = col.needsUpdate = sz.needsUpdate = true;
      this.grainGeo.setDrawRange(0, Math.max(1, G.n));
    }
    {
      const pos = this.cloudGeo.getAttribute('position') as THREE.BufferAttribute, col = this.cloudGeo.getAttribute('aColor') as THREE.BufferAttribute;
      const sz = this.cloudGeo.getAttribute('aSize') as THREE.BufferAttribute, dn = this.cloudGeo.getAttribute('aDens') as THREE.BufferAttribute;
      (pos.array as Float32Array).set(C.p.subarray(0, C.n * 3));
      (col.array as Float32Array).set(C.col.subarray(0, C.n * 3));
      const s = sz.array as Float32Array, d = dn.array as Float32Array;
      for (let i = 0; i < C.n; i++) {
        const f = C.life[i] / C.max[i];
        s[i] = C.size[i];
        // 前半はほぼ同じ濃さで広がり、後半で薄れて消える（ディザなので薄い所は画素がまばらになる）
        d[i] = C.dens[i] * Math.min(1, (1 - f) * 7) * Math.min(1, f * 2.2);
      }
      s.fill(0, C.n, Math.max(C.n, this.prevC));
      this.prevC = C.n;
      pos.needsUpdate = col.needsUpdate = sz.needsUpdate = dn.needsUpdate = true;
      this.cloudGeo.setDrawRange(0, Math.max(1, C.n));
    }
  }

  private prevG = 0;
  private prevC = 0;

  /** 開発用：いまの粒・濁りを消す */
  clear() {
    this.g.n = 0;
    this.c.n = 0;
    this.cont.length = 0;
  }
}

function rs(a: number): number {
  return (Math.random() - 0.5) * a;
}
