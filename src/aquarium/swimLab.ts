// 比較ページ（model-lab.html）の「メダカの泳ぎ」：同じ水槽・同じ水流で、旧の動きと新しい動きを並べる（保存しない）。
// - 新：本編の AquaLife（AquaSwim の泳ぐ体・メダカの行動）をそのまま、比較用の小さな水槽（平らな底・岩 1 つ）で動かす
// - 旧：2026-12-13 より前の AquaLife の小魚の動き（輪を回る目標点 + 群れの中の決まった位置へ速度で寄る・水流は位置へ後から足す）の写し
// どちらも描画は同じ（配布の形・頂点シェーダー・1 匹ごとの FishActor。KitFish）。違いは動きだけ。
import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import { AquaLife, LIFE_TUNE, type Fish, type SchoolDef, type Threat } from './AquaLife';
import { TankCurrents } from './AquaCurrent';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import type { AquariumWorld } from './AquariumWorld';
import type { TankPopulation } from './AquaPopulation';
import type { KitFishModel } from './KitFish';

/** 比較の水流の設定（体長あたり。比較ページの選択） */
export const SWIM_LAB = { flow: 0, dir: 0, turb: 0, night: false };

const L = CREATURE_SCALE.fish.model * CREATURE_SIZE.fish;
/** 水槽：幅 22・奥行 9・水深 9 体長（メダカ 4 cm なら 90 × 36 × 36 cm）。岩を 1 つ */
export const TANK = { w: 22 * L, d: 9 * L, h: 9 * L };
const ROCK = { x: 4 * L, y: -0.6 * L, z: -0.5 * L, r: 2.4 * L };

function sdf(x: number, y: number, z: number) {
  return Math.min(y, Math.hypot(x - ROCK.x, y - ROCK.y, z - ROCK.z) - ROCK.r);
}

function labWorld(currents: TankCurrents): AquariumWorld {
  const b = { minX: -TANK.w / 2, maxX: TANK.w / 2, minZ: -TANK.d / 2, maxZ: TANK.d / 2, floorY: 0, waterY: TANK.h };
  const e = 1e-3;
  const w = {
    bounds: b,
    placement: undefined,
    landmarks: { hut: { x: 0, z: 0 }, logA: [0, 0, 0], logB: [0, 0, 0] },
    currents,
    groundAt: () => 0,
    solid: sdf,
    contactSolid: sdf,
    contactNormal: (x: number, y: number, z: number): [number, number, number] => {
      const nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    },
    surfaceBelow: (x: number, y: number, z: number) => {
      const dx = x - ROCK.x, dz = z - ROCK.z, h2 = ROCK.r * ROCK.r - dx * dx - dz * dz;
      const top = h2 > 0 ? ROCK.y + Math.sqrt(h2) : 0;
      return top <= y ? Math.max(0, top) : 0;
    },
    insideTank: (x: number, z: number, m = 0) => x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m,
    pipeClear: () => 9,
  };
  return w as unknown as AquariumWorld;
}

function labPopulation(n: number): TankPopulation {
  const slots = Array.from({ length: n }, (_, i) => i);
  return {
    allows: (id: string) => id === 'fish',
    preySlots: { fish: slots, shrimp: [] },
    schoolRadius: undefined,
    distance: { prey: 4, caddis: 2, mayfly: 3, snail: 3, planaria: 4 },
    preyRespawn: { fish: 60, shrimp: 45 },
  } as unknown as TankPopulation;
}

/** 水流の設定を水槽へ（体長/秒 → m/秒） */
function applyFlow(c: TankCurrents) {
  c.ambient.speed = SWIM_LAB.flow * L;
  c.ambient.dir = (SWIM_LAB.dir * Math.PI) / 180;
  c.ambient.turb = SWIM_LAB.turb * L;
}

export interface SwimSim {
  readonly fish: Fish[];
  readonly currents: TankCurrents;
  /** n 匹にする（作り直す） */
  reset(n: number): void;
  step(dt: number, threat: Threat): void;
  /** 実際の移動速度（壁の押し戻し・水流込み）。描画用の対水速度とは分ける */
  readonly groundSpeed: number[];
  /** 個体ごとの速さ（体長/秒）・曲がる速さ・推進の強さ（undefined = キットに任せる：旧） */
  drive(f: Fish, i: number, dt: number): [number, number, number | undefined];
}

/** 新旧ともに移動距離から計測。旧の vx 等には水流が含まれない。 */
function measured(sim: SwimSim): SwimSim {
  const step = sim.step, prev: number[] = [];
  sim.step = (dt, threat) => {
    if (dt <= 0) return;
    sim.fish.forEach((f, i) => {
      prev[3 * i] = f.x; prev[3 * i + 1] = f.y; prev[3 * i + 2] = f.z;
    });
    step(dt, threat);
    sim.fish.forEach((f, i) => {
      sim.groundSpeed[i] = Math.hypot(f.x - prev[3 * i], f.y - prev[3 * i + 1], f.z - prev[3 * i + 2]) / (dt * L);
    });
  };
  return sim;
}

/** 新：本編の AquaLife をそのまま */
export function newSwimSim(): SwimSim {
  const currents = new TankCurrents();
  let life: AquaLife;
  const sim: SwimSim = {
    fish: [],
    groundSpeed: [],
    currents,
    reset(n) {
      const layout: SchoolDef[] = [[0, TANK.h * 0.62, 0, TANK.w * 0.32, TANK.d * 0.25, TANK.h * 0.08, 0.75, n]];
      life = new AquaLife(labWorld(currents), labPopulation(n), layout);
      sim.fish.length = 0;
      sim.fish.push(...life.fish);
    },
    step(dt, threat) {
      applyFlow(currents);
      life.update(dt, threat, dt, !SWIM_LAB.night);
    },
    drive: (f) => [(f.speed ?? 0) / L, f.turn ?? 0, f.thrust],
  };
  return measured(sim);
}

/** 旧：2026-12-13 より前の AquaLife.updateFish の写し（輪を回る目標点・群れの中の決まった位置・水流は位置へ 0.55 倍で足す） */
export function oldSwimSim(): SwimSim {
  const currents = new TankCurrents();
  const world = labWorld(currents);
  const size = CREATURE_SIZE.fish, clearance = 0.22 * size, margin = 0.3 * size;
  const school = { c: [0, TANK.h * 0.62, 0], rx: TANK.w * 0.32, rz: TANK.d * 0.25, ry: TANK.h * 0.08, speed: 0.75, a: 0 };
  let prevH: number[] = [];
  const cur = [0, 0, 0];
  const sim: SwimSim = {
    fish: [],
    groundSpeed: [],
    currents,
    reset(n) {
      let seed = 77;
      school.a = 0;
      const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      sim.fish.length = 0;
      for (let i = 0; i < n; i++) {
        const off: [number, number, number] = [(r() - 0.5) * 1.3, (r() - 0.5) * 0.6, (r() - 0.5) * 1.3];
        sim.fish.push({ x: school.c[0] + off[0] + school.rx, y: school.c[1] + off[1], z: school.c[2] + off[2], vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, phase: r() * 6.28, school: 0, off, fear: 0 });
      }
      prevH = sim.fish.map((f) => f.heading);
    },
    step(dt, t) {
      applyFlow(currents);
      const s = school, b = world.bounds;
      s.a += (dt * s.speed * LIFE_TUNE.fishSpeed) / Math.max(1, (s.rx + s.rz) * 0.5);
      for (const f of sim.fish) {
        const tx = s.c[0] + Math.cos(s.a) * s.rx + f.off[0];
        const ty = s.c[1] + Math.sin(s.a * 2) * s.ry + f.off[1] + Math.sin(f.phase * 0.13) * 0.12;
        const tz = s.c[2] + Math.sin(s.a) * s.rz + f.off[2];
        let dx = (tx - f.x) * 1.4, dy = (ty - f.y) * 1.4, dz = (tz - f.z) * 1.4;
        const ex = f.x - t.x, ey = f.y - t.y, ez = f.z - t.z, ed = Math.hypot(ex, ey, ez);
        let fear = 0;
        const fr = (t.speed ?? 9) < LIFE_TUNE.sneakSpeed ? LIFE_TUNE.sneakFish : LIFE_TUNE.fleeFish;
        f.alertT = ed < fr ? (f.alertT ?? 0) + dt : 0;
        if (ed < fr && f.alertT > LIFE_TUNE.noticeFish) {
          fear = 1 - ed / LIFE_TUNE.fleeFish;
          const k = (fear * LIFE_TUNE.fishFear) / Math.max(ed, 0.1);
          dx += ex * k; dy += ey * k * 0.5; dz += ez * k;
        }
        f.fear += (fear - f.fear) * (1 - Math.exp(-dt * 6));
        const maxV = lerp(1.5, 4.2, f.fear) * size, dl = Math.hypot(dx, dy, dz);
        if (dl > maxV) { dx *= maxV / dl; dy *= maxV / dl; dz *= maxV / dl; }
        const k = 1 - Math.exp(-dt * lerp(2.5, 7, f.fear));
        f.vx += (dx - f.vx) * k; f.vy += (dy - f.vy) * k; f.vz += (dz - f.vz) * k;
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        if (currents.anyCurrent()) {
          currents.currentAt(f.x, f.y, f.z, cur);
          f.x += cur[0] * 0.55 * dt;
          f.y = Math.min(b.waterY - 0.15, f.y + cur[1] * 0.55 * 0.5 * dt);
          f.z += cur[2] * 0.55 * dt;
        }
        const d = world.contactSolid(f.x, f.y, f.z);
        if (d < clearance) {
          const n = world.contactNormal(f.x, f.y, f.z), push = clearance - d;
          f.x += n[0] * push; f.y += n[1] * push; f.z += n[2] * push;
          const vn = f.vx * n[0] + f.vy * n[1] + f.vz * n[2];
          if (vn < 0) { f.vx -= n[0] * vn; f.vy -= n[1] * vn; f.vz -= n[2] * vn; }
        }
        f.x = clamp(f.x, b.minX + margin, b.maxX - margin);
        f.z = clamp(f.z, b.minZ + margin, b.maxZ - margin);
        f.y = clamp(f.y, 0.2 * size, b.waterY - 0.25 * size);
        const sp = Math.hypot(f.vx, f.vz);
        if (sp > 0.05) f.heading += Math.atan2(Math.sin(Math.atan2(f.vx, f.vz) - f.heading), Math.cos(Math.atan2(f.vx, f.vz) - f.heading)) * (1 - Math.exp(-dt * 8));
        f.pitch += (clamp(Math.atan2(f.vy, Math.max(sp, 0.2)), -0.6, 0.6) - f.pitch) * (1 - Math.exp(-dt * 5));
        f.phase += dt * (7 + Math.hypot(f.vx, f.vy, f.vz) * 5 + f.fear * 10);
      }
    },
    // 旧の描画：地面に対する速度の大きさ・前のフレームとの向きの差（キットの突進と惰性は種の glide のまま）
    drive(f, i, dt) {
      const dh = Math.atan2(Math.sin(f.heading - (prevH[i] ?? f.heading)), Math.cos(f.heading - (prevH[i] ?? f.heading)));
      prevH[i] = f.heading;
      return [Math.hypot(f.vx, f.vy, f.vz) / L, dt > 0 ? dh / dt : 0, undefined];
    },
  };
  return measured(sim);
}

/** 水槽の見た目（底・ガラスの枠・岩）と、水の動きを見せる漂う粒 */
export function tankScene(currents: TankCurrents): { group: THREE.Group; tick(dt: number, t: number): void } {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(TANK.w, TANK.d), new THREE.MeshBasicMaterial({ color: 0x8a7a5c }));
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);
  const grid = new THREE.GridHelper(TANK.w, 22, 0x6f6248, 0x7d6e52);
  grid.scale.z = TANK.d / TANK.w;
  grid.position.y = 0.002;
  g.add(grid);
  const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(TANK.w, TANK.h, TANK.d)), new THREE.LineBasicMaterial({ color: 0x5aa0b0 }));
  box.position.y = TANK.h / 2;
  g.add(box);
  const rock = new THREE.Mesh(new THREE.SphereGeometry(ROCK.r, 20, 14), new THREE.MeshLambertMaterial({ color: 0x6b6f72 }));
  rock.position.set(ROCK.x, ROCK.y, ROCK.z);
  g.add(rock, new THREE.HemisphereLight(0xdfe8ff, 0x46413a, 2.2));
  const N = 260, pos = new Float32Array(N * 3), v = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * TANK.w; pos[i * 3 + 1] = Math.random() * TANK.h; pos[i * 3 + 2] = (Math.random() - 0.5) * TANK.d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfe8ee, size: 0.035 * TANK.d / 3, transparent: true, opacity: 0.55 }));
  g.add(pts);
  return {
    group: g,
    tick(dt, t) {
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        currents.flowAt(pos[o], pos[o + 1], pos[o + 2], t, v);
        pos[o] += v[0] * dt; pos[o + 1] += v[1] * dt; pos[o + 2] += v[2] * dt;
        if (pos[o] > TANK.w / 2) pos[o] -= TANK.w; else if (pos[o] < -TANK.w / 2) pos[o] += TANK.w;
        if (pos[o + 2] > TANK.d / 2) pos[o + 2] -= TANK.d; else if (pos[o + 2] < -TANK.d / 2) pos[o + 2] += TANK.d;
        if (pos[o + 1] > TANK.h) pos[o + 1] -= TANK.h; else if (pos[o + 1] < 0) pos[o + 1] += TANK.h;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

const e4 = new THREE.Euler(), q4 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();

/** 個体の位置・向きをインスタンスへ、動きを配布の FishActor へ */
export function drawSwim(sim: SwimSim, kit: KitFishModel, mesh: THREE.InstancedMesh, dt: number) {
  const anim = mesh.geometry.getAttribute('iAnim') as THREE.InstancedBufferAttribute;
  const n = Math.min(sim.fish.length, mesh.instanceMatrix.count);
  s4.setScalar(CREATURE_SIZE.fish);
  for (let i = 0; i < n; i++) {
    const f = sim.fish[i];
    e4.set(-f.pitch, f.heading, 0, 'YXZ');
    q4.setFromEuler(e4);
    mesh.setMatrixAt(i, m4.compose(v4.set(f.x, f.y, f.z), q4, s4));
    anim.setXY(i, i, 0);
    const [bl, turn, thrust] = sim.drive(f, i, dt);
    kit.school.drive(i, bl, turn, thrust);
  }
  kit.school.step(dt, n);
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = anim.needsUpdate = true;
}

/** 見て比べるための数字：平均の速さ（体長/秒）・ほぼ止まっている割合・群れの広がり（中心からの平均距離・体長） */
export function swimMetrics(sim: SwimSim): string {
  const n = sim.fish.length;
  if (!n) return '';
  let sp = 0, still = 0, cx = 0, cy = 0, cz = 0;
  for (const [i, f] of sim.fish.entries()) {
    const v = sim.groundSpeed[i] ?? 0;
    sp += v; if (v < 0.3) still++;
    cx += f.x; cy += f.y; cz += f.z;
  }
  cx /= n; cy /= n; cz /= n;
  let spread = 0;
  for (const f of sim.fish) spread += Math.hypot(f.x - cx, f.y - cy, f.z - cz) / L;
  const acts = new Map<string, number>();
  for (const f of sim.fish) if (f.act) acts.set(f.act, (acts.get(f.act) ?? 0) + 1);
  const names: Record<string, string> = { school: '群泳', hover: '定位', forage: '採食', rest: '休息', flee: '退避' };
  const actText = [...acts].map(([k, v]) => `${names[k] ?? k} ${v}`).join('・');
  return `速さ ${(sp / n).toFixed(1)} 体長/秒・ほぼ止まる ${still}/${n}・広がり ${(spread / n).toFixed(1)} 体長${actText ? `・${actText}` : ''}`;
}
