// 比較ページ（model-lab.html）の「レッドビーの暮らし」：同じ水槽・同じ水流・同じ脅威で、配布・従来・改善の動きを並べる（保存しない）。
// - 配布：キット自身の歩き回り（Shrimp.plan と自動の行動：食べる・歩く・泳ぐ・跳ねる）。脅威・餌・水流には反応しない
// - 従来：本編の AquaLife の今のエビ（休む・歩く・跳ねる）を、キットへ位置・向き・状態だけ渡す（main の ?redbee と同じ）
// - 改善：本編の AquaLife に、レッドビーの習性（AquaRedBee）と体の上乗せ・間引き（KitShrimp の improved・RedBeeBody）
// 描画はどれも同じ（配布の骨つき glb を本編の色の決め方で）。水槽：平らな底・なだらかな石の盛り上がり・横たわる流木・水草（見た目だけ）。
import * as THREE from 'three';
import { AquaLife, type Shrimp, type Threat } from './AquaLife';
import { TankCurrents } from './AquaCurrent';
import { REDBEE_BL, type RedBeeFood } from './AquaRedBee';
import type { AquariumWorld } from './AquariumWorld';
import type { TankPopulation } from './AquaPopulation';
import type { HerdShrimp, KitShrimpHerd } from './KitShrimp';

const L = REDBEE_BL;
/** 水槽：幅 16・奥行 9・水深 7 体長（25 mm なら 40 × 22 × 18 cm） */
export const SHRIMP_TANK = { w: 16 * L, d: 9 * L, h: 7 * L };
/** 比較の水流（体長/秒）・向き（度）・乱れ・脅威・餌 */
export const SHRIMP_LAB = { flow: 0, dir: 0, turb: 0 };
/** なだらかな石（高さ H・広がり R のガウスの丘）と、横たわる流木（x0〜x1・奥行 z・中心の高さ y・半径 r） */
const MOUND = { x: 3.2 * L, z: -1.2 * L, H: 1.3 * L, R: 1.7 * L };
const LOG = { x0: -6.5 * L, x1: -1.6 * L, z: 1.9 * L, y: 0.32 * L, r: 0.55 * L };
/** 水草の根元（見た目だけ） */
const PLANTS: [number, number][] = [[-4.8 * L, -2.8 * L], [-3.9 * L, -3.2 * L], [5.9 * L, 2.6 * L], [6.6 * L, 2.0 * L], [0.6 * L, 3.3 * L]];

function mound(x: number, z: number) {
  const r2 = ((x - MOUND.x) ** 2 + (z - MOUND.z) ** 2) / (MOUND.R * MOUND.R);
  return MOUND.H * Math.exp(-r2);
}
function logDist(x: number, y: number, z: number) {
  const cx = Math.min(LOG.x1, Math.max(LOG.x0, x));
  return Math.hypot(x - cx, y - LOG.y, z - LOG.z) - LOG.r;
}
function logTop(x: number, z: number) {
  const dz = z - LOG.z;
  if (x < LOG.x0 || x > LOG.x1 || Math.abs(dz) >= LOG.r) return -Infinity;
  return LOG.y + Math.sqrt(LOG.r * LOG.r - dz * dz);
}
function sdf(x: number, y: number, z: number) {
  // 丘は高さの差を傾きで割って距離に近づける
  const e = 1e-3, h = mound(x, z);
  const gx = (mound(x + e, z) - mound(x - e, z)) / (2 * e), gz = (mound(x, z + e) - mound(x, z - e)) / (2 * e);
  return Math.min((y - Math.max(0, h)) / Math.sqrt(1 + gx * gx + gz * gz), logDist(x, y, z));
}
/** 底の高さ（y から下へ）：丘・流木の上・平らな底 */
export function shrimpFloor(x: number, z: number, y = 99) {
  const lt = logTop(x, z);
  return Math.max(mound(x, z), lt <= y ? lt : 0, 0);
}

function labWorld(currents: TankCurrents): AquariumWorld {
  const b = { minX: -SHRIMP_TANK.w / 2, maxX: SHRIMP_TANK.w / 2, minZ: -SHRIMP_TANK.d / 2, maxZ: SHRIMP_TANK.d / 2, floorY: 0, waterY: SHRIMP_TANK.h };
  const e = 1e-3;
  return {
    bounds: b,
    placement: undefined,
    landmarks: { hut: { x: 0, z: 0 }, logA: [0, 0, 0], logB: [0, 0, 0] },
    currents,
    groundAt: (x: number, z: number) => mound(x, z),
    solid: sdf,
    contactSolid: sdf,
    contactNormal: (x: number, y: number, z: number): [number, number, number] => {
      const nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    },
    surfaceBelow: (x: number, y: number, z: number) => shrimpFloor(x, z, y),
    insideTank: (x: number, z: number, m = 0) => x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m,
    pipeClear: () => 9,
  } as unknown as AquariumWorld;
}

const noPopulation = {
  allows: () => false,
  preySlots: { fish: [], shrimp: [] },
  schoolRadius: undefined,
  distance: { prey: 4, caddis: 2, mayfly: 3, snail: 3, planaria: 4 },
  preyRespawn: { fish: 60, shrimp: 45 },
} as unknown as TankPopulation;

/** 住みか（x, z, 範囲）：石のまわり・流木の前・開けた底・水草の根元 */
function homes(n: number): [number, number, number][] {
  const base: [number, number, number][] = [
    [MOUND.x - 0.5 * L, MOUND.z + 0.4 * L, 2.2 * L], [-3.6 * L, 0.4 * L, 2.4 * L], [0, -0.5 * L, 2.6 * L],
    [5.6 * L, 1.8 * L, 2 * L], [-4.3 * L, -2.3 * L, 2 * L], [1.2 * L, 2.4 * L, 2.2 * L],
  ];
  return Array.from({ length: n }, (_, i) => {
    const h = base[i % base.length], k = Math.floor(i / base.length);
    return [h[0] + (k % 3 - 1) * 0.7 * L, h[1] + ((k >> 1) % 3 - 1) * 0.6 * L, h[2]];
  });
}

function applyFlow(c: TankCurrents) {
  c.ambient.speed = SHRIMP_LAB.flow * L;
  c.ambient.dir = (SHRIMP_LAB.dir * Math.PI) / 180;
  c.ambient.turb = SHRIMP_LAB.turb * L;
}

export type ShrimpLabMode = 'kit' | 'prev' | 'new';

export interface ShrimpSim {
  readonly mode: ShrimpLabMode;
  readonly currents: TankCurrents;
  readonly food: RedBeeFood[];
  reset(n: number): void;
  step(dt: number, threat: Threat): void;
  /** 地面に対する実際の速さ（体長/秒） */
  readonly speeds: number[];
  /** 行動の内訳 */
  acts(): Map<string, number>;
  /** 1 匹目の位置（寄って見る） */
  focus(out: THREE.Vector3): THREE.Vector3;
  /** （検証用）本編の AquaLife のエビ */
  shrimp?: () => Shrimp[];
}

/** 従来・改善：本編の AquaLife（エビだけ）。改善は redBee を入れ、キットの群れも改善版 */
export function lifeSim(mode: 'prev' | 'new', herd: KitShrimpHerd): ShrimpSim {
  const currents = new TankCurrents();
  const world = labWorld(currents);
  let life: AquaLife;
  const list: HerdShrimp[] = [];
  const prev: number[] = [];
  const food: RedBeeFood[] = [];
  herd.floor = (x, z, y) => shrimpFloor(x, z, y);
  const sim: ShrimpSim = {
    mode, currents, food, speeds: [],
    reset(n) {
      life = new AquaLife(world, noPopulation);
      life.redBee = mode === 'new';
      life.food = food;
      for (const [x, z, r] of homes(n)) life.spawnShrimp(x, z, r);
      sim.speeds.length = 0;
    },
    step(dt, threat) {
      if (dt <= 0) return;
      applyFlow(currents);
      life.shrimp.forEach((s, i) => { prev[2 * i] = s.x; prev[2 * i + 1] = s.z; });
      life.update(dt, threat, dt);
      list.length = life.shrimp.length;
      life.shrimp.forEach((s: Shrimp, i) => {
        sim.speeds[i] = Math.hypot(s.x - prev[2 * i], s.z - prev[2 * i + 1]) / (dt * L);
        const h = (list[i] ??= { x: 0, y: 0, z: 0, heading: 0, state: 'idle', airborne: false, scale: 1 });
        h.x = s.x; h.y = s.y; h.z = s.z; h.heading = s.heading; h.state = s.state; h.airborne = s.airborne; h.rb = s.rb;
      });
      herd.update(dt, list);
    },
    acts() {
      const m = new Map<string, number>();
      for (const s of life.shrimp) {
        const k = s.rb?.act ?? (s.state === 'walk' ? 'walk' : s.state === 'dart' ? 'flee' : 'rest');
        m.set(k, (m.get(k) ?? 0) + 1);
      }
      return m;
    },
    shrimp: () => life.shrimp,
    focus: (out) => { const s = life.shrimp[0]; return s ? out.set(s.x, s.y, s.z) : out.set(0, 0, 0); },
  };
  return sim;
}

/** 配布：キット自身の歩き回り（本編の位置・脅威・餌・水流は使わない） */
export function kitSim(herd: KitShrimpHerd): ShrimpSim {
  const currents = new TankCurrents();
  const food: RedBeeFood[] = [];
  let hs: [number, number, number][] = [];
  const sim: ShrimpSim = {
    mode: 'kit', currents, food, speeds: [],
    reset(n) {
      hs = homes(n);
      herd.kitAuto(n, hs, true);
    },
    step(dt) {
      applyFlow(currents);
      herd.kitAuto(hs.length, hs, false, dt, (x, z) => shrimpFloor(x, z), (x, z) => logDist(x, LOG.y, z) < 0.1 * L, sim.speeds, L);
    },
    acts() { return herd.kitActs(); },
    focus: (out) => herd.kitFocus(out),
  };
  return sim;
}

/** 水槽の見た目：底・丘・流木・水草・餌・ガラスの枠・水の動きを見せる粒 */
export function shrimpTankScene(sim: ShrimpSim): { group: THREE.Group; tick(dt: number, t: number): void } {
  const g = new THREE.Group();
  const T = SHRIMP_TANK;
  const floorGeo = new THREE.PlaneGeometry(T.w, T.d, 64, 36);
  floorGeo.rotateX(-Math.PI / 2);
  const pos = floorGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, mound(pos.getX(i), pos.getZ(i)));
  floorGeo.computeVertexNormals();
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / MOUND.H, n = Math.sin(pos.getX(i) * 37.1) * Math.cos(pos.getZ(i) * 29.3);
    const c = new THREE.Color(0x7d6a4c).lerp(new THREE.Color(0x6f7376), Math.min(1, h * 1.6)).offsetHSL(0, 0, n * 0.03);
    cols.set([c.r, c.g, c.b], i * 3);
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.add(new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));
  const log = new THREE.Mesh(new THREE.CylinderGeometry(LOG.r, LOG.r * 0.92, LOG.x1 - LOG.x0, 18), new THREE.MeshLambertMaterial({ color: 0x5b4330 }));
  log.rotation.z = Math.PI / 2;
  log.position.set((LOG.x0 + LOG.x1) / 2, LOG.y, LOG.z);
  g.add(log);
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x4f8a3c });
  const stems: THREE.Mesh[] = [];
  for (const [x, z] of PLANTS) for (let k = 0; k < 3; k++) {
    const h = (3 + k * 0.6) * L;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * L, 0.05 * L, h, 5), stemMat);
    m.position.set(x + (k - 1) * 0.15 * L, h / 2, z + ((k * 7) % 3 - 1) * 0.12 * L);
    m.userData.h = h;
    stems.push(m);
    g.add(m);
  }
  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(T.w, T.h, T.d)), new THREE.LineBasicMaterial({ color: 0x5aa0b0 }));
  box.position.y = T.h / 2;
  g.add(box, new THREE.HemisphereLight(0xdfe8ff, 0x46413a, 2.2));
  const pelletGeo = new THREE.SphereGeometry(0.14 * L, 8, 6), pelletMat = new THREE.MeshLambertMaterial({ color: 0x9c6b2f });
  const pellets: THREE.Mesh[] = [];
  const N = 220, pp = new Float32Array(N * 3), v = [0, 0, 0];
  for (let i = 0; i < N; i++) { pp[i * 3] = (Math.random() - 0.5) * T.w; pp[i * 3 + 1] = Math.random() * T.h; pp[i * 3 + 2] = (Math.random() - 0.5) * T.d; }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xcfe8ee, size: 0.04 * L, transparent: true, opacity: 0.5 })));
  return {
    group: g,
    tick(dt, t) {
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        sim.currents.flowAt(pp[o], pp[o + 1], pp[o + 2], t, v);
        pp[o] += v[0] * dt; pp[o + 1] += v[1] * dt; pp[o + 2] += v[2] * dt;
        if (pp[o] > T.w / 2) pp[o] -= T.w; else if (pp[o] < -T.w / 2) pp[o] += T.w;
        if (pp[o + 2] > T.d / 2) pp[o + 2] -= T.d; else if (pp[o + 2] < -T.d / 2) pp[o + 2] += T.d;
        if (pp[o + 1] > T.h) pp[o + 1] -= T.h; else if (pp[o + 1] < 0) pp[o + 1] += T.h;
      }
      pg.attributes.position.needsUpdate = true;
      // 水草は流れに少し傾く
      const sp = SHRIMP_LAB.flow, a = (SHRIMP_LAB.dir * Math.PI) / 180;
      stems.forEach((m, i) => {
        const k = Math.min(0.5, sp * 0.12) + 0.03 * Math.sin(t * 1.3 + i);
        m.rotation.set(Math.sin(a) * k, 0, -Math.cos(a) * k);
      });
      // 餌の粒
      while (pellets.length < sim.food.length) { const m = new THREE.Mesh(pelletGeo, pelletMat); g.add(m); pellets.push(m); }
      pellets.forEach((m, i) => {
        const f = sim.food[i];
        m.visible = !!f && f.left > 0;
        if (f) { m.position.set(f.x, f.y + 0.08 * L, f.z); m.scale.setScalar(0.4 + 0.6 * f.left); }
      });
    },
  };
}

/** 餌を落とす（各水槽へ同じ所に）。i 回目ごとに場所を変える */
export function dropFood(sims: ShrimpSim[], i: number) {
  const spots: [number, number][] = [[-0.8 * L, -1.4 * L], [4.6 * L, 1.4 * L], [-3.2 * L, -0.6 * L]];
  const [x, z] = spots[i % spots.length];
  for (const s of sims) s.food.push({ x, y: shrimpFloor(x, z), z, left: 1 });
}

/** 札に出す数字：平均の速さ（体長/秒）・行動の内訳 */
export function shrimpMetrics(sim: ShrimpSim): string {
  const n = sim.speeds.length;
  const sp = n ? sim.speeds.reduce((a, b) => a + b, 0) / n : 0;
  const names: Record<string, string> = { forage: '採食', graze: '採食', walk: '歩く', rest: '休む', swim: '泳ぐ', flee: '逃げる', flip: '逃げる', freeze: '固まる' };
  const acts = [...sim.acts()].map(([k, v]) => `${names[k] ?? k} ${v}`).join('・');
  const food = sim.food.filter((f) => f.left > 0).length;
  return `速さ ${sp.toFixed(2)} 体長/秒${acts ? `・${acts}` : ''}${food ? `・餌 ${food}` : ''}`;
}
