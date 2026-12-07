import { clamp, mulberry32 } from '../core/math';
import { currentAt } from './AquaCurrent';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import { livesHere } from './AquaFresh';
import type { Threat } from './AquaLife';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';

export const BOTTOM_KINDS = ['loach', 'catfish'] as const;
export type BottomKind = typeof BOTTOM_KINDS[number];
export const BOTTOM_STATES = { forage: '底を探餌', glide: '遊泳', seek: '物陰を探す', rest: '休息', burrow: '砂に潜る', flee: '退避' };
type Mode = keyof typeof BOTTOM_STATES;
export const BOTTOM_BODY = {
  loach: { half: 0.30, width: 0.042, height: 0.045, speed: 0.17, alert: 0.85 },
  catfish: { half: 0.55, width: 0.13, height: 0.095, speed: 0.32, alert: 1.35 },
};
export interface BottomSave {
  id: string; kind: BottomKind; x: number; y: number; z: number; heading: number;
  state: Mode; timer: number; phase: number; tx: number; tz: number;
}
export interface BottomFish extends BottomSave {
  debug: boolean; size: number; pitch: number; activity: number; clock: SimClock;
}
interface Home { fid?: string; kind: BottomKind; x: number; z: number; heading: number; state: Mode }

export class BottomFishLife {
  readonly fish: BottomFish[] = [];
  private readonly rng = mulberry32(9127);
  private readonly flow = [0, 0, 0];
  private frame = 0;
  private saveTime = 0;

  constructor(private readonly world: AquariumWorld, private readonly sunlight: (x: number, y: number, z: number) => number) {
    const hut = world.landmarks.hut;
    const homes: Home[] = [
      { fid: 'bottom:loach1', kind: 'loach', x: -3.2, z: 5.9, heading: 0, state: 'forage' },
      { fid: 'bottom:loach2', kind: 'loach', x: -5.5, z: 7.4, heading: 1.5, state: 'forage' },
      { fid: 'bottom:catfish1', kind: 'catfish', x: hut.x, z: hut.z, heading: Math.PI / 2 - hut.door, state: 'rest' },
    ];
    applyLayoutTo(homes, h => h.fid!, (h, id) => {
      const y = world.groundAt(h.x, h.z), b = BOTTOM_BODY[h.kind];
      return registerField({
        id, kind: 'bottomFish', label: h.kind === 'loach' ? 'ドジョウの出現地点' : 'ナマズの出現地点',
        cat: '生き物', adapter: 'static', box: { min: [h.x - b.width, y, h.z - b.half], max: [h.x + b.width, y + b.height * 2, h.z + b.half] },
        ops: { move: [true, false, true], rot: [false, true, false], dup: true, del: true },
        attrs: [{ key: 'start', kind: 'enum', label: '初期行動', def: h.state === 'rest' ? 1 : 0, options: [[0, '底を探餌'], [1, '休息'], [2, '遊泳']] }],
        note: '反映してプレイで水中の底に配置。複製で個体を追加。'
      });
    }, (h, xf, id) => ({
      ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      state: (['forage', 'rest', 'glide'] as const)[attrOf<number>(id, 'start', h.state === 'rest' ? 1 : 0)] ?? 'forage'
    }));
    for (const h of homes) this.spawn(h.kind, h.x, h.z, 1, h.fid!, h.heading, h.state, false);
  }

  active(f: BottomFish) { return f.debug || livesHere(f.kind); }

  private inside(x: number, z: number, margin: number) {
    return x >= TANK.minX + margin && x <= TANK.maxX - margin && z >= TANK.minZ + margin && z <= TANK.maxZ - margin;
  }

  place(f: BottomFish, x: number, z: number) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, margin = b.half * f.size;
    if (!this.inside(x, z, margin)) return false;
    let top = this.world.groundAt(x, z) + r + 0.12;
    while (top < TANK.waterY && this.world.solid(x, top, z) < r) top += 0.12;
    const y = this.world.surfaceBelow(x, top, z) + r;
    if (y + r >= TANK.waterY || this.world.hardSolid(x, y, z) < r * 0.7) return false;
    f.x = x; f.y = y; f.z = z;
    f.tx = x + Math.sin(f.heading) * 0.5;
    f.tz = z + Math.cos(f.heading) * 0.5;
    f.pitch = 0;
    f.timer = 2;
    return true;
  }

  spawn(kind: BottomKind, x: number, z: number, size: number, id: string, heading: number, state: Mode = 'forage', debug = true) {
    const f: BottomFish = {
      id, kind, size, debug, heading, state, x, y: 0, z, tx: x, tz: z, timer: 0,
      phase: this.rng() * 6.28, pitch: 0, activity: 0, clock: new SimClock()
    };
    if (!this.place(f, x, z)) return null;
    this.fish.push(f);
    return f;
  }

  remove(f: BottomFish) {
    const i = this.fish.indexOf(f);
    if (i >= 0) this.fish.splice(i, 1);
  }

  snapshot(): BottomSave[] {
    return this.fish.filter(f => !f.debug).map(({ id, kind, x, y, z, heading, state, timer, phase, tx, tz }) =>
      ({ id, kind, x, y, z, heading, state, timer, phase, tx, tz }));
  }

  restore(rows: BottomSave[]) {
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const f of this.fish) {
      const saved = byId.get(f.id), body = BOTTOM_BODY[f.kind];
      if (saved && saved.kind === f.kind && this.inside(saved.x, saved.z, body.half) &&
          saved.y < TANK.waterY && saved.y >= TANK.floorY - body.height &&
          this.world.hardSolid(saved.x, saved.y, saved.z) >= 0) {
        Object.assign(f, saved);
      } else {
        // 旧版にも掘削・盛り土がある。地形を復元した後の床から始める。
        this.place(f, f.x, f.z);
      }
    }
  }

  private soft(f: BottomFish, floor: number) {
    return this.world.hardSolid(f.x, floor, f.z) > BOTTOM_BODY[f.kind].height * f.size + 0.08
      && this.world.surfaceMaterial(f.x, floor - 0.02, f.z) === 'sand';
  }

  // 周囲の候補を比較する。暗さは既存の日照格子、岩・流木の近さは現在の地形から読む。
  private target(f: BottomFish, cover: boolean) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, start = this.rng() * 6.28;
    let best = -Infinity;
    for (let i = 0; i < 10; i++) {
      const a = start + i * 2.4, d = (0.35 + this.rng() * 1.5) * (cover ? 1.8 : 1);
      const x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
      if (!this.inside(x, z, b.half * f.size)) continue;
      const y = this.world.surfaceBelow(x, f.y + 0.35, z) + r;
      const hard = this.world.hardSolid(x, y, z);
      if (hard < r || y + r >= TANK.waterY || Math.abs(y - f.y) > 0.65) continue;
      // 砂の上を選ぶドジョウ。岩の平らな面と砂底を高さだけで取り違えない。
      const onSand = f.kind === 'loach' && Math.abs(this.world.sandSolid(x, y - r, z)) < 0.04 && hard > r + 0.08;
      const score = (onSand ? 0.5 : 0) + this.rng() * 0.3 - (cover ? 1.5 : 0.28) * this.sunlight(x, y, z) - (cover ? Math.min(hard, 2) : 0);
      if (score > best) { best = score; f.tx = x; f.tz = z; }
    }
  }

  private choose(f: BottomFish, floor: number, lamp: boolean, pellets: readonly { p: readonly number[] }[]) {
    const cat = f.kind === 'catfish', previous = f.state;
    let nearest = cat ? 3.2 : 1.4, food: readonly number[] | undefined;
    for (const { p } of pellets) {
      const d = Math.hypot(p[0] - f.x, p[2] - f.z);
      if (d < nearest && Math.abs(p[1] - floor) < 0.55) { nearest = d; food = p; }
    }
    f.timer = 2 + this.rng() * 4;
    if (previous === 'flee' && !cat && this.soft(f, floor)) f.state = 'burrow';
    else if (food) { f.state = 'forage'; f.tx = food[0]; f.tz = food[2]; return; }
    else if (previous === 'seek') f.state = 'rest';
    else if (cat && (previous === 'flee' || (lamp && previous !== 'rest' && this.rng() < 0.8))) f.state = 'seek';
    else if (!cat && previous === 'forage' && this.soft(f, floor) && this.rng() < 0.34) f.state = 'burrow';
    else f.state = this.rng() < (cat && !lamp ? 0.7 : 0.2) ? 'glide' : 'forage';
    if (f.state === 'burrow') stir('loachBurrow', f.x, floor, f.z, 0.5);
    if (f.state === 'rest') f.timer *= lamp && cat ? 2 : 0.65;
    if (f.state === 'seek') f.timer *= 2;
    if (f.state === 'seek' || f.state === 'forage' || f.state === 'glide') this.target(f, f.state === 'seek');
  }

  update(dt: number, threat: Threat, lamp: boolean, pellets: readonly { p: readonly number[] }[]) {
    this.frame++;
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      if (!this.active(f)) continue;
      const dist = Math.hypot(f.x - threat.x, f.y - threat.y, f.z - threat.z);
      const t = f.clock.step(dt, simTier(dist), i, this.frame);
      if (!t) continue;
      const b = BOTTOM_BODY[f.kind], r = b.height * f.size, cat = f.kind === 'catfish';
      const floor = this.world.surfaceBelow(f.x, f.y + r + 0.16, f.z);
      f.timer -= t;
      if (f.state !== 'burrow' && f.state !== 'flee' && (threat.speed ?? 0) > 0.18 && dist < b.alert) {
        f.state = 'flee'; f.timer = 0.65;
        const a = Math.atan2(f.x - threat.x, f.z - threat.z);
        f.tx = f.x + Math.sin(a) * 2; f.tz = f.z + Math.cos(a) * 2;
        if (cat && Math.abs(f.y - floor) < r + 0.16) stir('catfishThrash', f.x, floor, f.z, 0.55);
      } else if (f.timer <= 0 || (f.state === 'burrow' && !this.soft(f, floor))) this.choose(f, floor, lamp, pellets);
      const still = f.state === 'rest' || f.state === 'burrow';
      const speed = still ? 0 : b.speed * (f.state === 'flee' ? 5 : f.state === 'glide' ? 1.7 : 1);
      f.activity = still ? 0.10 : f.state === 'flee' ? 1 : 0.52;
      f.phase = (f.phase + t * (still ? 1.6 : cat ? 4 + speed * 5 : 7 + speed * 8)) % (Math.PI * 2);
      const dx = f.tx - f.x, dz = f.tz - f.z;
      const wanted = Math.atan2(dx, dz) + (f.state === 'forage' ? Math.sin(f.phase * 0.55) * 0.25 : 0);
      const turn = Math.atan2(Math.sin(wanted - f.heading), Math.cos(wanted - f.heading));
      if (!still && Math.hypot(dx, dz) > 0.04) {
        const limit = t * (cat ? 3.2 : 6);
        f.heading = (f.heading + clamp(turn, -limit, limit)) % (Math.PI * 2);
      }
      const swim = f.state === 'glide' ? (cat ? 0.35 : 0.14) : f.state === 'flee' ? 0.14 : 0;
      const depth = f.state === 'burrow' ? -r * 0.65 : r;
      const lift = depth + swim + (f.state === 'forage' ? 0.012 * Math.sin(f.phase) : 0);
      const flow = currentAt(f.x, f.y, f.z, this.flow), drift = still ? 0 : (swim ? 0.16 : 0.045);
      const step = Math.min(speed * t, Math.hypot(dx, dz));
      const x = f.x + Math.sin(f.heading) * step + flow[0] * t * drift, z = f.z + Math.cos(f.heading) * step + flow[2] * t * drift;
      const margin = b.half * f.size, nextFloor = this.world.surfaceBelow(x, Math.max(f.y + r + 0.16, floor + 0.22), z);
      const nextY = nextFloor + lift + clamp(flow[1] * drift, -swim, 0.12);
      const noseX = x + Math.sin(f.heading) * margin * 0.8, noseZ = z + Math.cos(f.heading) * margin * 0.8;
      if (this.inside(x, z, margin) &&
        nextY + r < TANK.waterY && Math.abs(nextFloor - floor) < 0.22 &&
        this.world.hardSolid(noseX, nextY, noseZ) > r * 0.45 && this.world.hardSolid(x, nextY, z) > r * 0.65) {
        f.x = x; f.z = z; f.y += (nextY - f.y) * Math.min(1, t * 8);
      } else if (!still) {
        // 障害物に向き直している間、毎刻み全候補を再探索しない。
        if (Math.abs(turn) < 0.35) this.target(f, f.state === 'seek');
        f.timer = Math.min(f.timer, 1);
      }
      f.pitch += (clamp((nextY - f.y) * 1.8, -0.35, 0.35) + (f.state === 'forage' ? -0.12 : 0) - f.pitch) * Math.min(1, t * 6);
      if (f.state === 'seek' && Math.hypot(dx, dz) < 0.16) f.timer = 0;
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.fish.some(f => !f.debug && this.active(f));
  }
}
