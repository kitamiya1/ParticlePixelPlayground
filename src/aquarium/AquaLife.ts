// 水槽の小さな生き物（ゲームロジック側。Three.js に依存しない）。見た目は AquariumRenderer がインスタンス描画する。
// - 小魚：群れごとに水中の決まった輪を回る目標点を追い、群れの中の決まった位置へ寄る。
//   カニが近づくと離れる向きへ速く逃げ、岩・流木・底床・水面・ガラスからは押し戻す。
// - ハサミに挟まれている生き物（caught）は、ふだんの動きを止める（位置は AquaCatch の LifeGrab）。
// - 気づくまでの間（第 5 段階）：近くに来てもすぐには逃げない（小魚 0.35 秒・エビ 0.28 秒）。ゆっくり忍び寄ると（速さ 0.7 未満）、
//   逃げ始める距離が短い。その間にハサミが届けば捕まえられる
// - エビ：決まった住みかのまわりの底（岩・流木の上を含む）を歩いて止まってを繰り返し、
//   カニが近づくと後ろへ跳ねて逃げる（エビの尾の一打ちのような、短く速い後退 + 小さな跳ね上がり）。

import { clamp, lerp, mulberry32, type Rng } from '../core/math';
import type { AquariumWorld } from './AquariumWorld';
import { SimClock, simTier } from './AquaScale';
import { MovementRecovery } from './CreatureMotion';
import type { TankPopulation } from './AquaPopulation';

/** 局所的な水流（AquaCurrent：エアレーション・滝の着水点）に流される割合（小魚は泳いで逆らうので弱め、エビは底を歩くので底の流れだけ） */
import { CREATURE_SIZE } from './AquaCreatureSize';

const DRIFT = { fish: 0.55, shrimp: 0.6 };
const curTmp = [0, 0, 0];

export interface Fish {
  recovery?: MovementRecovery;
  /** 遠くで間引いている間に溜めた時間（AquaScale.SimClock。更新の細かさ） */
  clk?: SimClock;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  heading: number;
  pitch: number;
  /** 尾の振りの位相 */
  phase: number;
  school: number;
  off: [number, number, number];
  /** 逃げている強さ（0..1。尾を速く振る） */
  fear: number;
  /** カニが近くに来てからの時間（気づくまでの間。第 5 段階） */
  alertT?: number;
  /** 食べられている（AquaEat）：動かない・残り（0..1。小さくなる）・食べ終えて消えた */
  eat?: Eaten;
  /** 開発用設定ボードで生成した個体（保存しない） */
  debug?: boolean;
  /** 標準配置の個体番号（捕食の保存用）。 */
  slot?: number;
}

/** 食べられた生き物の状態（1 口目から動かなくなり、残りに合わせて小さくなる。食べ終えると消える） */
export interface Eaten {
  left: number;
  gone: boolean;
  /** 底へ沈む速さ（離された食べかけ） */
  vy: number;
  /** 食べ終えて消えてからの時間（秒）。 */
  goneT?: number;
}

interface School {
  c: [number, number, number];
  rx: number;
  rz: number;
  ry: number;
  speed: number;
  a: number;
  /** 回る向き（1 / -1） */
  dir: number;
}

export type ShrimpState = 'idle' | 'walk' | 'dart';

export interface Shrimp {
  recovery?: MovementRecovery;
  clk?: SimClock;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  heading: number;
  state: ShrimpState;
  timer: number;
  home: [number, number];
  range: number;
  /** 脚・触角の動きの位相 */
  phase: number;
  /** 歩く目標 */
  tx: number;
  tz: number;
  airborne: boolean;
  /** カニが近くに来てからの時間（気づくまでの間。第 5 段階） */
  alertT?: number;
  /** 食べられている（AquaEat） */
  eat?: Eaten;
  /** 開発用設定ボードで生成した個体（保存しない） */
  debug?: boolean;
  /** 標準配置の個体番号（捕食の保存用）。 */
  slot?: number;
}

/** カニの位置（体の中心） */
export interface Threat {
  x: number;
  y: number;
  z: number;
  /** カニの速さ（ゆっくり忍び寄ると、近くまで逃げない。第 5 段階） */
  speed?: number;
}

/**
 * 第 5 段階：気づくまでの間（秒。近くに来てもすぐには逃げない。その間にハサミが届けば捕まえられる）と、忍び寄る速さ・
 * そのときの逃げ始める距離
 */
/**
 * 小さな生き物の調整値（開発用設定ボード「生き物の挙動」。ここの値が標準 = これまでの挙動）
 * - noticeFish / noticeShrimp：気づくまでの間（秒）・sneakSpeed：これより遅いカニは忍び寄っている（m/秒）
 * - fleeFish / fleeShrimp：逃げ始める距離（m）・sneakFish / sneakShrimp：忍び寄られたときの逃げ始める距離（m）
 * - fishSpeed：群れの回る速さの倍率・fishFear：小魚の逃げる強さ（加速度の係数）
 * - shrimpWalk：エビの歩く速さ（m/秒）・shrimpDart：跳ねて逃げる速さ（m/秒）・shrimpRest：止まって休む時間の倍率（小さいほどよく動く）
 */
export const LIFE_TUNE = {
  noticeFish: 0.35, noticeShrimp: 0.28, sneakSpeed: 0.7, sneakFish: 0.9, sneakShrimp: 0.55, fleeFish: 1.9, fleeShrimp: 1.15,
  fishSpeed: 1, fishFear: 9, shrimpWalk: 0.32, shrimpDart: 3.2, shrimpRest: 1,
};

export class AquaLife {
  readonly fish: Fish[] = [];
  readonly shrimp: Shrimp[] = [];
  /** ハサミに挟まれている生き物（第 5 段階。ふだんの動きを止め、位置は AquaCatch の LifeGrab が決める） */
  readonly caught = new Set<Fish | Shrimp>();
  private readonly schools: School[] = [];
  private readonly rng: Rng = mulberry32(77);
  get fishOn() { return this.population.allows('fish'); }
  get shrimpOn() { return this.population.allows('shrimp'); }
  private goneT = 0;

  constructor(private readonly world: AquariumWorld, private readonly population: TankPopulation) {
    const rng = this.rng;
    const t = world.bounds;
    const wet = t.waterY > world.groundAt(0, 0) + .5;
    // 群れ：砂の広場の上 / 洞窟と柱のあいだの開けた水 / 柱の奥（滝壺の手前）
    const defs: [number, number, number, number, number, number, number, number][] = [
      [-10.4, 3.4, 5.4, 2.8, 1.9, 0.5, 0.9, 9], // 排水管（x −6.5, z 5.6）にかからないよう西寄り
      [-3.4, 4.1, -0.6, 2.6, 2.0, 0.6, 1.1, 8],
      [-0.2, 3.9, -7.4, 2.2, 1.3, 0.4, 0.8, 7],
    ];
    if (world.placement) {
      const floor = world.groundAt(0, 0);
      const r=population.schoolRadius;
      const water=t.waterY-floor;
      const lane=r ? Math.min(water*.5,r+.91) : water*.5;
      defs.splice(0, defs.length, [0,floor+lane,0,
        r ? Math.min(t.maxX*.4,t.maxX-r-.7) : t.maxX*.55,
        r ? Math.min(t.maxZ*.44,t.maxZ-r-.7) : t.maxZ*.55,
        Math.max(0,r ? (lane-r)*.42 : water*.16),.75,4]);
    }
    let slot = 0;
    defs.forEach(([cx, cy, cz, rx, rz, ry, speed, n], si) => {
      this.schools.push({ c: [cx, cy, cz], rx, rz, ry, speed, a: rng() * Math.PI * 2, dir: si % 2 ? -1 : 1 });
      for (let i = 0; i < n; i++, slot++) {
        const off: [number, number, number] = [(rng() - 0.5) * 1.3, (rng() - 0.5) * 0.6, (rng() - 0.5) * 1.3];
        const phase = rng() * 6.28;
        if ((!world.placement || wet) && population.preySlots.fish.includes(slot)) {
          if(population.schoolRadius){
            const spread=population.preySlots.fish.length===1?0:Math.min(t.maxX-rx-population.schoolRadius,.12+2*population.schoolRadius);
            off[0]=(i-1)*spread;
            off[1]*=.32;
            off[2]*=.7;
          }
          this.fish.push({ x: cx + off[0] + rx, y: cy + off[1], z: cz + off[2], vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, phase, school: si, off, fear: 0, slot });
        }
      }
    });
    // エビの住みか（x, z, 歩き回る範囲）：広場・森・岩の柱の根元・浅瀬・流木の小屋の中・倒木の中・洞窟の中
    const L = world.landmarks;
    const homes: [number, number, number][] = [
      [-4.4, 7.4, 1.0], [-10.4, 7.4, 1.0], [-2.6, 6.6, 0.9],
      [-11.4, -5.6, 1.2], [-6.8, -6.2, 0.9],
      [-1.3, -5.0, 0.9], [0.6, 5.6, 0.8],
      [L.hut.x, L.hut.z, 0.6],
      [(L.logA[0] + L.logB[0]) / 2, (L.logA[2] + L.logB[2]) / 2, 1.0],
      [-12.6, -1.3, 0.8],
    ];
    if (world.placement) homes.splice(0, homes.length, [-t.maxX*.45, t.maxZ*.35, .8], [0, -t.maxZ*.35, .7], [t.maxX*.4, t.maxZ*.2, .6]);
    for (const [slot, [hx, hz, range]] of homes.entries()) {
      const heading = rng() * 6.28, timer = rng() * 2, phase = rng() * 6.28;
      if ((world.placement && !wet) || !population.preySlots.shrimp.includes(slot)) continue;
      const y = this.homeFloor(hx, hz);
      this.shrimp.push({ x: hx, y, z: hz, vx: 0, vy: 0, vz: 0, heading, state: 'idle', timer, home: [hx, hz], range, phase, tx: hx, tz: hz, airborne: false, slot });
    }
  }

  /** 屋根のある場所（小屋・倒木・洞窟）では、床から探し始める高さ */
  private homeFloor(x: number, z: number): number {
    let start = this.world.groundAt(x, z) + 0.35;
    // 岩に埋まった位置から下向きに探すと、その位置自体が床になってしまう。
    while (start < this.world.bounds.waterY && this.world.solid(x, start, z) < 0) start += 0.12;
    return this.floorAt(x, z, start);
  }

  private floorAt(x: number, z: number, yFrom: number): number {
    return this.world.surfaceBelow(x, yFrom, z);
  }

  /** 底の高さ（yFrom から下へ探す）。描画の差し替え（配布のエビの脚の接地：KitShrimp）が読む */
  floorBelow(x: number, z: number, yFrom: number): number {
    return this.floorAt(x, z, yFrom);
  }

  /** 遠くの小魚の更新を間引く距離（0 = 間引かない。画質の設定）・間引いた数（検証） */
  lodSkipped = 0;
  private frameNo = 0;

  update(dt: number, threat: Threat, elapsed = dt) {
    if (dt <= 0) return;
    this.updateFish(dt, threat);
    this.updateShrimp(dt, threat);
    this.goneT += elapsed;
    if (this.goneT >= 1) {
      const changed = this.respawn(this.goneT, threat);
      this.goneT = 0;
      return changed;
    }
  }

  /** 食べ終えて消えた個体：時間が経つと、カニから離れた群れ・住みかに新しい個体として戻る */
  private respawn(dt: number, t: Threat) {
    let changed = false;
    const back = (b: Fish | Shrimp, wait: number, x: number, y: number, z: number): boolean => {
      const e = b.eat;
      if (!e?.gone || this.caught.has(b)) return false;
      const elapsed = e.goneT ?? 0;
      e.goneT = Math.min(wait, elapsed + dt);
      if (!b.debug && elapsed !== e.goneT) changed = true;
      if (e.goneT < wait || Math.hypot(x - t.x, z - t.z) < this.population.distance.prey) return false;
      if (!b.debug) changed = true;
      b.eat = undefined;
      b.vx = b.vy = b.vz = b.alertT = 0;
      b.x = x;
      b.y = y;
      b.z = z;
      return true;
    };
    const { preyRespawn } = this.population;
    const fishOn = this.fishOn, shrimpOn = this.shrimpOn;
    for (const f of this.fish) {
      if (!fishOn && !f.debug) continue;
      const s = this.schools[f.school];
      if (s) back(f, preyRespawn.fish, s.c[0] + f.off[0], s.c[1] + f.off[1], s.c[2] + f.off[2]) && (f.fear = 0);
    }
    for (const s of this.shrimp) {
      if (!s.eat?.gone || (!shrimpOn && !s.debug)) continue;
      if (back(s, preyRespawn.shrimp, s.home[0], this.homeFloor(s.home[0], s.home[1]), s.home[1])) {
        s.state = 'idle';
        s.airborne = false;
        s.timer = 1;
      }
    }
    return changed;
  }

  /**
   * 食べかけ（離された・落ちた）：底まで沈んで止まる（動かない。食べ終えて消えた個体は何もしない）。lift = 底からの高さ
   */
  private sinkEaten(dt: number, b: Fish | Shrimp, lift: number) {
    const e = b.eat!;
    if (e.gone) return;
    const floor = this.world.surfaceBelow(b.x, b.y + 0.3, b.z) + lift;
    if (b.y > floor + 1e-3) {
      e.vy = Math.max(-0.9, e.vy - 1.6 * dt);
      b.y = Math.max(floor, b.y + e.vy * dt);
    } else {
      b.y = floor;
      e.vy = 0;
    }
    if ('pitch' in b) b.pitch *= Math.exp(-dt * 3);
  }

  /** ボード／不具合報告用。距離待ちは時間を満たしても帰還点にカニが近い個体。 */
  status(kind: 'fish' | 'shrimp', drawn: number) {
    const list = this[kind], enabled = kind === 'fish' ? this.fishOn : this.shrimpOn;
    let waiting = 0, distanceWait = 0, partial = 0, caught = 0, invalid = 0, outside = 0, buried = 0;
    for (const b of list) {
      if (this.caught.has(b)) caught++;
      if (b.eat?.gone) {
        waiting++;
        if (!this.caught.has(b) && (b.eat.goneT ?? 0) >= this.population.preyRespawn[kind]) distanceWait++;
        continue;
      }
      if (b.eat) partial++;
      if (![b.x, b.y, b.z, b.vx, b.vy, b.vz, b.phase, b.heading, 'pitch' in b ? b.pitch : 0].every(Number.isFinite)) invalid++;
      else if (!this.world.insideTank(b.x, b.z) || b.y < this.world.bounds.floorY || b.y > this.world.bounds.waterY) outside++;
      else if (this.world.contactSolid(b.x, b.y + (kind === 'shrimp' ? 0.08 : 0), b.z) < -0.03) buried++;
    }
    return { registered: list.length, alive: list.length - waiting - partial, partial, drawn, waiting, distanceWait, caught, enabled, invalid, outside, buried };
  }

  /** 食べられた生き物の一覧（保存用） */
  eatenList(): AquaLifeEaten[] {
    const out: AquaLifeEaten[] = [];
    for (const kind of ['fish', 'shrimp'] as const) {
      for (const { eat, slot, x, y, z } of this[kind]) {
        if (eat && slot !== undefined) out.push({ kind, i: slot, left: eat.left, gone: eat.gone, goneT: eat.goneT, x, y, z });
      }
    }
    return out;
  }

  /** 開発用設定ボード：エビを (x, z) に置く（巣 = その場所、歩き回る範囲 range）。保存しない */
  spawnShrimp(x: number, z: number, range = 0.8): Shrimp {
    const y = this.homeFloor(x, z);
    const s: Shrimp = { x, y, z, vx: 0, vy: 0, vz: 0, heading: this.rng() * 6.28, state: 'idle', timer: this.rng() * 2, home: [x, z], range, phase: this.rng() * 6.28, tx: x, tz: z, airborne: false, debug: true };
    this.shrimp.push(s);
    return s;
  }

  /** 開発用設定ボード：小魚を (x, y, z) に置く（いちばん近い群れに入る。保存しない） */
  spawnFish(x: number, y: number, z: number): Fish {
    let si = 0, bd = Infinity;
    this.schools.forEach((sc, i) => {
      const d = Math.hypot(sc.c[0] - x, sc.c[2] - z);
      if (d < bd) [bd, si] = [d, i];
    });
    const r = this.rng;
    const f: Fish = { x, y, z, vx: 0, vy: 0, vz: 0, heading: r() * 6.28, pitch: 0, phase: r() * 6.28, school: si, off: [(r() - 0.5) * 1.2, (r() - 0.5) * 0.5, (r() - 0.5) * 1.2], fear: 0, debug: true };
    this.fish.push(f);
    return f;
  }

  /** 開発用設定ボードで置いた個体を取り除く（挟まれている・食べられている個体も） */
  removeCritter(b: Fish | Shrimp) {
    this.caught.delete(b);
    const list = (this.fish as (Fish | Shrimp)[]).includes(b) ? (this.fish as (Fish | Shrimp)[]) : (this.shrimp as (Fish | Shrimp)[]);
    const i = list.indexOf(b);
    if (i >= 0) list.splice(i, 1);
  }

  /** 保存から戻す（番号が範囲外の物は捨てる）。戻した数 */
  restoreEaten(list: readonly AquaLifeEaten[]): number {
    let n = 0;
    for (const e of list) {
      const b = this[e.kind].find((c) => c.slot === e.i);
      if (!b) continue;
      b.eat = { left: clamp(e.left, 0, 1), gone: e.gone || e.left <= 0, goneT: e.goneT ?? 0, vy: 0 };
      if (!b.eat.gone) {
        b.x = clamp(e.x, this.world.bounds.minX + 0.2, this.world.bounds.maxX - 0.2);
        b.z = clamp(e.z, this.world.bounds.minZ + 0.2, this.world.bounds.maxZ - 0.2);
        b.y = clamp(e.y, this.world.bounds.floorY, this.world.bounds.waterY - 0.15);
      }
      n++;
    }
    return n;
  }

  private updateFish(dt: number, t: Threat) {
    const w = this.world;
    const radius = this.population.schoolRadius;
    const size = CREATURE_SIZE.fish, clearance = radius ?? 0.22 * size, margin = radius ?? 0.3 * size;
    for (const s of this.schools) s.a += (dt * s.speed * LIFE_TUNE.fishSpeed * s.dir) / Math.max(1, (s.rx + s.rz) * 0.5);
    this.frameNo++;
    let fi = 0;
    for (const f of this.fish) {
      // 遠くの小魚は数フレームおきに、溜めた時間でまとめて進める（共通の更新の細かさ AquaScale.SIM：近く = 毎フレーム・中 = 2・遠く = 4 フレームおき。
      // 食べられている・掴まれている個体は毎フレーム）
      fi++;
      f.clk ??= new SimClock();
      const dtF = f.clk.step(dt, simTier(Math.hypot(f.x - t.x, f.z - t.z), !!f.eat || this.caught.has(f)), fi, this.frameNo);
      if (dtF <= 0) {
        this.lodSkipped++;
        continue;
      }
      if (this.caught.has(f) || (!this.fishOn && !f.debug)) continue;
      if (f.eat) {
        this.sinkEaten(dtF, f, 0.03 * size);
        continue;
      }
      const s = this.schools[f.school];
      // 群れの目標点（輪の上を回る） + 群れの中の位置。輪の進む向きへ並ぶよう、位置は少しずつ揺らす
      const tx = s.c[0] + Math.cos(s.a) * s.rx + f.off[0];
      const ty = s.c[1] + Math.sin(s.a * 2) * s.ry + f.off[1] + Math.sin(f.phase * 0.13) * 0.12;
      const tz = s.c[2] + Math.sin(s.a) * s.rz + f.off[2];
      let dx = (tx - f.x) * 1.4, dy = (ty - f.y) * 1.4, dz = (tz - f.z) * 1.4;
      // カニから逃げる
      const ex = f.x - t.x, ey = f.y - t.y, ez = f.z - t.z;
      const ed = Math.hypot(ex, ey, ez);
      let fear = 0;
      const fr = (t.speed ?? 9) < LIFE_TUNE.sneakSpeed ? LIFE_TUNE.sneakFish : LIFE_TUNE.fleeFish;
      f.alertT = ed < fr ? (f.alertT ?? 0) + dtF : 0;
      if (ed < fr && f.alertT > LIFE_TUNE.noticeFish) {
        fear = 1 - ed / LIFE_TUNE.fleeFish;
        const k = (fear * LIFE_TUNE.fishFear) / Math.max(ed, 0.1);
        dx += ex * k;
        dy += ey * k * 0.5;
        dz += ez * k;
      }
      f.fear += (fear - f.fear) * (1 - Math.exp(-dtF * 6));
      const maxV = lerp(1.5, 4.2, f.fear) * size;
      const dl = Math.hypot(dx, dy, dz);
      const recovery = f.recovery ??= new MovementRecovery();
      recovery.tickDetour(f, dtF, .1 * size);
      if (recovery.detourFor > 0) {
        dx = Math.sin(recovery.detourHeading) * maxV;
        dz = Math.cos(recovery.detourHeading) * maxV;
        dy = Math.max(0, dy);
      }
      else if (dl > maxV) {
        dx *= maxV / dl;
        dy *= maxV / dl;
        dz *= maxV / dl;
      }
      const k = 1 - Math.exp(-dtF * lerp(2.5, 7, f.fear));
      f.vx += (dx - f.vx) * k;
      f.vy += (dy - f.vy) * k;
      f.vz += (dz - f.vz) * k;
      f.x += f.vx * dtF;
      f.y += f.vy * dtF;
      f.z += f.vz * dtF;
      // 水流に流される（エアレーションの上昇流で少し持ち上がり、水面で外へ流される）
      if (this.world.currents.anyCurrent()) {
        const c = this.world.currents.currentAt(f.x, f.y, f.z, curTmp);
        f.x += c[0] * DRIFT.fish * dtF;
        f.y = Math.min(this.world.bounds.waterY - 0.15, f.y + c[1] * DRIFT.fish * 0.5 * dtF);
        f.z += c[2] * DRIFT.fish * dtF;
      }
      // 岩・流木・底床・透明な管から押し戻す
      const d = w.contactSolid(f.x, f.y, f.z);
      if (d < clearance) {
        recovery.contact(f.x,f.y,f.z);
        const n = w.contactNormal(f.x, f.y, f.z);
        const push = clearance - d;
        f.x += n[0] * push;
        f.y += n[1] * push;
        f.z += n[2] * push;
        const vn = f.vx * n[0] + f.vy * n[1] + f.vz * n[2];
        if (vn < 0) {
          f.vx -= n[0] * vn;
          f.vy -= n[1] * vn;
          f.vz -= n[2] * vn;
        }
      }
      f.x = clamp(f.x, this.world.bounds.minX + margin, this.world.bounds.maxX - margin);
      f.z = clamp(f.z, this.world.bounds.minZ + margin, this.world.bounds.maxZ - margin);
      f.y = clamp(f.y, w.groundAt(f.x, f.z) + (radius ?? 0.2 * size), this.world.bounds.waterY - (radius ?? 0.25 * size));
      if (recovery.watch(f,dtF,dl>.12,.06*size,true) && recovery.detourFor===0) {
        recovery.detour(f,Math.atan2(dx,dz),.8);
      }
      // 向き：進む向きへなめらかに
      const sp = Math.hypot(f.vx, f.vz);
      if (sp > 0.05) {
        const h = Math.atan2(f.vx, f.vz);
        f.heading = f.heading + wrap(h - f.heading) * (1 - Math.exp(-dtF * 8));
      }
      f.pitch += (clamp(Math.atan2(f.vy, Math.max(sp, 0.2)), -0.6, 0.6) - f.pitch) * (1 - Math.exp(-dtF * 5));
      f.phase += dtF * (7 + Math.hypot(f.vx, f.vy, f.vz) * 5 + f.fear * 10);
    }
  }

  private updateShrimp(dt: number, t: Threat) {
    const w = this.world;
    const size = CREATURE_SIZE.shrimp, lift = 0.08 * size, margin = 0.2 * size;
    const rng = this.rng;
    let si = 0;
    const dt0 = dt;
    for (const s of this.shrimp) {
      if (this.caught.has(s) || (!this.shrimpOn && !s.debug)) continue;
      // （遠くの小エビは間引いて溜めた時間で進める：AquaScale.SIM。跳ねて逃げている・食べられている個体は毎フレーム）
      s.clk ??= new SimClock();
      const dtS = s.clk.step(dt0, simTier(Math.hypot(s.x - t.x, s.z - t.z), !!s.eat || s.state === 'dart'), si++, this.frameNo);
      if (dtS <= 0) continue;
      dt = dtS;
      if (s.eat) {
        this.sinkEaten(dt, s, 0);
        continue;
      }
      s.phase += dt * (s.state === 'walk' ? 9 : s.state === 'dart' ? 18 : 2.5);
      const ex = s.x - t.x, ez = s.z - t.z, ey = s.y - t.y;
      const ed = Math.hypot(ex, ey, ez);
      const sr = (t.speed ?? 9) < LIFE_TUNE.sneakSpeed ? LIFE_TUNE.sneakShrimp : LIFE_TUNE.fleeShrimp;
      s.alertT = ed < sr ? (s.alertT ?? 0) + dt : 0;
      if (ed < sr && s.alertT > LIFE_TUNE.noticeShrimp && s.state !== 'dart') {
        // 頭をカニへ向けたまま、尾の方（後ろ）へ跳ねて逃げる
        const l = Math.hypot(ex, ez) || 1;
        s.heading = Math.atan2(-ex, -ez);
        s.vx = (ex / l) * LIFE_TUNE.shrimpDart * size;
        s.vz = (ez / l) * LIFE_TUNE.shrimpDart * size;
        s.vy = 1.3 * size;
        s.airborne = true;
        s.state = 'dart';
        s.timer = 0.7;
      }
      s.timer -= dt;
      if (s.state === 'idle' && s.timer <= 0) {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * s.range;
        s.tx = s.home[0] + Math.cos(a) * r;
        s.tz = s.home[1] + Math.sin(a) * r;
        s.state = 'walk';
        s.timer = 4;
      }
      let nx = s.x, nz = s.z;
      if (s.state === 'walk') {
        const dx = s.tx - s.x, dz = s.tz - s.z;
        const dl = Math.hypot(dx, dz);
        if (dl < 0.05 || s.timer <= 0) {
          s.state = 'idle';
          s.timer = (0.8 + rng() * 2.5) * LIFE_TUNE.shrimpRest;
        } else {
          const h = Math.atan2(dx, dz);
          s.heading += wrap(h - s.heading) * (1 - Math.exp(-dt * 5));
          const v = LIFE_TUNE.shrimpWalk * size;
          nx += Math.sin(s.heading) * v * dt;
          nz += Math.cos(s.heading) * v * dt;
        }
      } else if (s.state === 'dart') {
        s.vx *= Math.exp(-dt * 3.2);
        s.vz *= Math.exp(-dt * 3.2);
        nx += s.vx * dt;
        nz += s.vz * dt;
        if (s.timer <= 0 && !s.airborne) {
          s.state = 'idle';
          s.timer = (1.5 + rng() * 2) * LIFE_TUNE.shrimpRest;
        }
      }
      // 底の水流に流される（底を歩いている・跳ねている間）
      if (this.world.currents.anyCurrent()) {
        const c = this.world.currents.currentAt(s.x, s.y + lift, s.z, curTmp);
        nx += c[0] * DRIFT.shrimp * dt;
        nz += c[2] * DRIFT.shrimp * dt;
      }
      // 住みかから離れすぎない
      const hx = nx - s.home[0], hz = nz - s.home[1];
      const hl = Math.hypot(hx, hz), lim = s.range + 0.9;
      if (hl > lim) {
        nx = s.home[0] + (hx / hl) * lim;
        nz = s.home[1] + (hz / hl) * lim;
      }
      nx = clamp(nx, this.world.bounds.minX + margin, this.world.bounds.maxX - margin);
      nz = clamp(nz, this.world.bounds.minZ + margin, this.world.bounds.maxZ - margin);
      // 壁（岩・流木の側面）には入らない
      const recovery = s.recovery ??= new MovementRecovery();
      recovery.tickDetour(s,dt,.08*size);
      if (w.contactSolid(nx, s.y + lift, nz) > 0.03 * size && w.pipeClear(nx, nz) > lift) {
        s.x = nx;
        s.z = nz;
      } else {
        s.vx = s.vz = 0;
        if (s.state !== 'idle') recovery.contact(nx,s.y+lift,nz);
        if (s.state === 'walk') {
          // 段や岩に当たっても休息へ直行せず、向きを変える。
          if (!recovery.detourFor) recovery.detour(s,s.heading,1);
          const a = recovery.detourHeading;
          s.tx = s.x + Math.sin(a)*.45*size; s.tz = s.z + Math.cos(a)*.45*size;
          const backX = s.x-Math.sin(s.heading)*dt*.14*size;
          const backZ = s.z-Math.cos(s.heading)*dt*.14*size;
          if (w.insideTank(backX,backZ,margin) && w.contactSolid(backX,s.y+lift,backZ) > .03*size) {
            s.x=backX; s.z=backZ;
          }
        }
      }
      if (recovery.watch(s,dt,s.state!=='idle',.035*size)) {
        const a = recovery.detourHeading + Math.PI;
        s.tx = s.x + Math.sin(a)*.55*size; s.tz = s.z + Math.cos(a)*.55*size;
      }
      const floor = this.floorAt(s.x, s.z, s.y + 0.3 * size);
      if (s.airborne) {
        s.vy -= 3.4 * size * dt;
        s.y += s.vy * dt;
        if (s.y <= floor) {
          s.y = floor;
          s.airborne = false;
          s.vy = 0;
        }
      } else s.y += (floor - s.y) * (1 - Math.exp(-dt * 20));
      s.y = Math.min(s.y, this.world.bounds.waterY - 0.15 * size);
    }
  }
}

export interface AquaLifeEaten {
  kind: 'fish' | 'shrimp';
  i: number;
  left: number;
  gone: boolean;
  goneT?: number;
  x: number;
  y: number;
  z: number;
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
