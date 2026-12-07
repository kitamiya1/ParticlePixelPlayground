import { clamp, mulberry32 } from '../core/math';
import { currentAt } from './AquaCurrent';
import { CREATURE_SIZE } from './AquaCreatureSize';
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
interface Home { fid: string; kind: BottomKind; x: number; z: number; heading: number; state: Mode; size?: number }

export class BottomFishLife {
  readonly fish: BottomFish[] = [];
  private readonly rng = mulberry32(9127);
  private readonly flow = [0, 0, 0];
  private frame = 0;
  private saveTime = 0;

  constructor(private readonly world: AquariumWorld, private readonly sunlight: (x: number, y: number, z: number) => number) {
    const homes: Home[] = [
      { fid: 'bottom:loach1', kind: 'loach', x: -3.2, z: 5.9, heading: 0, state: 'forage' },
      { fid: 'bottom:loach2', kind: 'loach', x: -5.5, z: 7.4, heading: 1.5, state: 'forage', size: 1.07 },
      { fid: 'bottom:catfish1', kind: 'catfish', x: -9, z: -7, heading: 0, state: 'rest' },
    ];
    applyLayoutTo(homes, h => h.fid, (h, id) => {
      const y = world.groundAt(h.x, h.z), b = BOTTOM_BODY[h.kind], size = CREATURE_SIZE[h.kind] * (h.size ?? 1);
      return registerField({
        id, kind: 'bottomFish', label: h.kind === 'loach' ? 'ドジョウの出現地点' : 'ナマズの出現地点',
        cat: '生き物', adapter: 'static', box: { min: [h.x - b.width * size, y, h.z - b.half * size], max: [h.x + b.width * size, y + b.height * 2 * size, h.z + b.half * size] },
        ops: { move: [true, false, true], rot: [false, true, false], dup: true, del: true },
        attrs: [{ key: 'size', kind: 'num', label: '個体の大きさ', def: h.size ?? 1, min: .7, max: 1.25, step: .05 },
          { key: 'start', kind: 'enum', label: '初期行動', def: h.state === 'rest' ? 1 : 0, options: [[0, '底を探餌'], [1, '休息'], [2, '遊泳']] }],
        note: '反映してプレイで水中の底に配置。複製で個体を追加。'
      });
    }, (h, xf, id) => ({
      ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      size: clamp(attrOf(id, 'size', h.size ?? 1), .7, 1.25),
      state: (['forage', 'rest', 'glide'] as const)[attrOf<number>(id, 'start', h.state === 'rest' ? 1 : 0)] ?? 'forage'
    }));
    for (const h of homes) this.spawn(h.kind, h.x, h.z, h.size ?? 1, h.fid, h.heading, h.state, false);
  }

  active(f: BottomFish) { return f.debug || livesHere(f.kind); }

  private inside(x: number, z: number, margin: number) {
    return x >= TANK.minX + margin && x <= TANK.maxX - margin && z >= TANK.minZ + margin && z <= TANK.maxZ - margin;
  }

  /** 頭・胴・尾を確認する。砂に潜る間だけ底床を除外し、岩・流木は常に避ける。 */
  fits(f: BottomFish, x: number, y: number, z: number, heading: number, buried = false) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, half = b.half * f.size;
    if (!this.inside(x, z, half) || y - r < TANK.floorY || y + r >= TANK.waterY) return false;
    const sx = Math.sin(heading) * half, sz = Math.cos(heading) * half;
    for (const a of [-.92, -.52, 0, .48, .88]) {
      const px = x + sx * a, pz = z + sz * a;
      // 胴は上下が薄い。横幅は別に見ることで、底近くでも岩や小屋の壁を横切らない。
      const height = r * (Math.abs(a) > .8 ? .38 : .78);
      const solid = buried ? this.world.hardSolid(px, y, pz) : this.world.contactSolid(px, y, pz);
      if (solid < height) return false;
      const width = b.width * f.size * (a < -.5 ? .34 : a > .8 ? .75 : 1);
      if (solid < width && (this.world.hardSolid(px + sz / half * width, y, pz - sx / half * width) < 0 ||
        this.world.hardSolid(px - sz / half * width, y, pz + sx / half * width) < 0)) return false;
    }
    return true;
  }

  place(f: BottomFish, x: number, z: number) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, margin = b.half * f.size;
    if (!this.inside(x, z, margin)) return false;
    const bottom = this.world.surfaceBelow(x, TANK.topY, z);
    // 出現時は 180° 向き直せる場所を選ぶ。小屋の内部や狭い溝に入れない。
    let y = bottom + r + .05;
    while (![0, 1, 2, 3].every(i => this.fits(f, x, y, z, f.heading + i * Math.PI / 4))) {
      y += .12;
      if (y > bottom + r + .42 || y + r >= TANK.waterY) return false;
    }
    f.x = x; f.y = y; f.z = z;
    f.tx = x + Math.sin(f.heading) * 0.5;
    f.tz = z + Math.cos(f.heading) * 0.5;
    f.pitch = 0;
    f.timer = 2;
    return true;
  }

  private recover(f: BottomFish, x: number, z: number) {
    const step = Math.max(.5, BOTTOM_BODY[f.kind].half * f.size * .65);
    for (let ring = 0; ring <= 8; ring++) {
      for (let i = 0; i < (ring ? 12 : 1); i++) {
        const a = f.heading + i * Math.PI / 6;
        if (this.place(f, x + Math.sin(a) * ring * step, z + Math.cos(a) * ring * step)) {
          if (f.state === 'burrow' || f.state === 'seek') f.state = 'forage';
          return true;
        }
      }
    }
    return false;
  }

  resize(kind: BottomKind) {
    for (const f of this.fish) {
      if (f.kind === kind && !this.fits(f, f.x, f.y, f.z, f.heading, f.state === 'burrow')) this.recover(f, f.x, f.z);
    }
  }

  spawn(kind: BottomKind, x: number, z: number, size: number, id: string, heading: number, state: Mode = 'forage', debug = true) {
    const f: BottomFish = {
      id, kind, get size() { return size * CREATURE_SIZE[kind]; }, debug, heading, state, x, y: 0, z, tx: x, tz: z, timer: 0,
      phase: this.rng() * 6.28, pitch: 0, activity: 0, clock: new SimClock()
    };
    if (!(debug ? this.place(f, x, z) : this.recover(f, x, z))) return null;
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
      const saved = byId.get(f.id);
      if (saved && saved.kind === f.kind &&
          this.fits(f, saved.x, saved.y, saved.z, saved.heading, saved.state === 'burrow')) {
        Object.assign(f, saved);
      } else {
        this.recover(f, f.x, f.z);
      }
    }
  }

  private soft(f: BottomFish, floor: number) {
    const half = BOTTOM_BODY[f.kind].half * f.size;
    for (const a of [-.8, 0, .8]) {
      const x = f.x + Math.sin(f.heading) * half * a, z = f.z + Math.cos(f.heading) * half * a;
      if (this.world.surfaceMaterial(x, floor - .02, z) !== 'sand') return false;
    }
    return this.fits(f, f.x, floor - BOTTOM_BODY[f.kind].height * f.size * .65, f.z, f.heading, true);
  }

  // 周囲の候補を比較する。暗さは既存の日照格子、岩・流木の近さは現在の地形から読む。
  private target(f: BottomFish, cover: boolean) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, start = this.rng() * 6.28;
    let best = -Infinity;
    f.tx = f.x; f.tz = f.z;
    for (let i = 0; i < 10; i++) {
      const a = start + i * 2.4, d = (0.35 + this.rng() * 1.5) * (cover ? 1.8 : 1) * Math.sqrt(f.size);
      const x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
      if (!this.inside(x, z, b.half * f.size)) continue;
      const y = this.world.surfaceBelow(x, f.y + r + .3, z) + r + .06;
      const hard = this.world.hardSolid(x, y, z);
      if (Math.abs(y - f.y) > .65 || !this.fits(f, x, y, z, a)) continue;
      // 砂の上を選ぶドジョウ。岩の平らな面と砂底を高さだけで取り違えない。
      const onSand = f.kind === 'loach' && Math.abs(this.world.sandSolid(x, y - r, z)) < 0.04 && hard > r + 0.08;
      const score = (onSand ? 0.5 : 0) + this.rng() * 0.3 - (cover ? 1.5 : 0.28) * this.sunlight(x, y, z) - (cover ? Math.min(hard, 2) : 0);
      if (score > best) { best = score; f.tx = x; f.tz = z; }
    }
  }

  private choose(f: BottomFish, floor: number, lamp: boolean, pellets: readonly { p: readonly number[] }[]) {
    const cat = f.kind === 'catfish', previous = f.state;
    let nearest = (cat ? 3.2 : 1.4) * Math.sqrt(f.size), food: readonly number[] | undefined;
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
      const pace = Math.sqrt(f.size);
      const floor = this.world.surfaceBelow(f.x, f.y + r + 0.16, f.z);
      f.timer -= t;
      if (f.state !== 'burrow' && f.state !== 'flee' && (threat.speed ?? 0) > 0.18 && dist < b.alert * pace) {
        f.state = 'flee'; f.timer = 0.65;
        const a = Math.atan2(f.x - threat.x, f.z - threat.z);
        f.tx = f.x + Math.sin(a) * 2 * pace; f.tz = f.z + Math.cos(a) * 2 * pace;
        if (cat && Math.abs(f.y - floor) < r + 0.16) stir('catfishThrash', f.x, floor, f.z, 0.55);
      } else if (f.timer <= 0 || (f.state === 'burrow' && !this.soft(f, floor))) this.choose(f, floor, lamp, pellets);
      const still = f.state === 'rest' || f.state === 'burrow';
      const speed = still ? 0 : b.speed * pace * (f.state === 'flee' ? 5 : f.state === 'glide' ? 1.7 : 1);
      f.activity = still ? 0.10 : f.state === 'flee' ? 1 : 0.52;
      f.phase = (f.phase + t * (still ? 1.6 : cat ? 4 + speed * 5 : 7 + speed * 8)) % (Math.PI * 2);
      const dx = f.tx - f.x, dz = f.tz - f.z;
      const wanted = Math.atan2(dx, dz) + (f.state === 'forage' ? Math.sin(f.phase * 0.55) * 0.25 : 0);
      const turn = Math.atan2(Math.sin(wanted - f.heading), Math.cos(wanted - f.heading));
      const limit = t * (cat ? 3.2 : 6) / pace;
      const steer = !still && Math.hypot(dx, dz) > .04 ? clamp(turn, -limit, limit) : 0;
      const heading = (f.heading + steer) % (Math.PI * 2);
      const swim = (f.state === 'glide' ? (cat ? .35 : .14) : f.state === 'flee' ? .14 : 0) * pace;
      const buried = f.state === 'burrow';
      const depth = buried ? -r * .65 : r + .035;
      const lift = depth + swim + (f.state === 'forage' ? .012 * Math.sin(f.phase) : 0);
      const flow = currentAt(f.x, f.y, f.z, this.flow), drift = still ? 0 : (swim ? 0.16 : 0.045);
      const step = Math.min(speed * t, Math.hypot(dx, dz)) * Math.max(.15, Math.cos(turn));
      const x = f.x + Math.sin(heading) * step + flow[0] * t * drift;
      const z = f.z + Math.cos(heading) * step + flow[2] * t * drift;
      const nextFloor = this.world.surfaceBelow(x, Math.max(f.y + r + .16, floor + .22), z);
      const nextY = nextFloor + lift + clamp(flow[1] * drift, -swim, .12);
      const y = f.y + (nextY - f.y) * Math.min(1, t * 8);
      const emerging = !buried && f.y < floor;
      if (Math.abs(nextFloor - floor) < .22 && this.fits(f, x, y, z, heading, buried || emerging)) {
        f.x = x; f.y = y; f.z = z; f.heading = heading;
      } else {
        // 鼻先が斜面についたら上にかわす。旋回だけできる場合は現在地で向きを変える。
        const rise = f.y + t * .75;
        if (this.fits(f, f.x, rise, f.z, heading, buried || emerging)) {
          f.y = rise; f.heading = heading;
        } else if (steer && this.fits(f, f.x, f.y, f.z, heading, buried)) {
          f.heading = heading;
        }
        if (!still) f.timer = Math.min(f.timer, .65);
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
