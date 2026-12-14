import { clamp, mulberry32, smoothstep } from '../core/math';
import { brightResponse } from './AquaLighting';
import { currentAt } from './AquaCurrent';
import { CREATURE_SIZE } from './AquaCreatureSize';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import type { TankPopulation } from './AquaPopulation';
import type { Threat } from './AquaLife';
import { easeOut, MovementRecovery } from './CreatureMotion';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';

export const BOTTOM_KINDS = ['loach', 'catfish'] as const;
export type BottomKind = typeof BOTTOM_KINDS[number];
export const BOTTOM_STATES = { forage: '底を探餌', glide: '遊泳', seek: '物陰を探す', rest: '休息', burrow: '砂に潜る', flee: '退避', rise: '空気を吸いに浮上', gulp: '水面で空気を吸う', dive: '底へ戻る' };
/**
 * ドジョウの腸呼吸（2026-12-14）：ドジョウは鰓のほかに、水面で空気を吸い、腸で酸素を取り込む（吸った空気は肛門から泡で出す）。
 * 酸素の少ない水・水温の高い時ほど頻繁に上がり、垂直に近い姿勢で一気に水面へ上がって口を出し、すぐ底へ戻る。
 * giveUp = 上が塞がっていて水面へ届かないとき、諦めて底へ戻るまで（秒）。airTime = 次に上がるまでの時間（秒。実物は数分〜数十分に 1 回だが、遊びの尺度で縮めた）・lowAir = エアレーションが止まって
 * いる間の倍率（酸素が少ない：早く上がる）・gulp = 水面にいる時間・rise = 浮上・潜る速さ（m/秒）
 */
export const LOACH_AIR = { airTime: 70, lowAir: 0.45, gulp: 0.45, rise: 0.9, giveUp: 8 };
/**
 * ドジョウの潜砂（実機レビュー 2026-12-14）：真下へ沈むのではなく、頭を下げて砂へ突っ込み、体を強くくねらせながら前へ押し進み、
 * 頭から尾へ順に砂へ入る。time = 潜り終えるまで（秒）・pitch = 頭を下げる最大の角度（rad）・push = 潜りながら前へ進む速さ
 * （遊泳の速さに対する割合）・wave / hz = 体のくねりの大きさの倍率と足す拍（Hz。描画の配布キット FishActor へ）
 */
export const LOACH_DIG = { time: 1.4, pitch: 0.6, push: 0.55, wave: 3.4, hz: 3.6 };
/**
 * ドジョウのふだんのくねり（実機レビュー 2026-12-14）：配布キットの dojou は一般の魚と同じ尾の振りで、ゆっくり這う間の振れが小さい。
 * 体の細長いドジョウらしく、体全体の横の波を大きくする（wave = 振れの倍率・hz = 足す拍）
 */
export const LOACH_WAVE = { wave: 2.4, hz: 0.9 };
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
  recovery: MovementRecovery; foodRetry: number;
  /** 次に空気を吸いに上がるまで（秒。ドジョウだけ。保存しない：読み直すと間を選び直す） */
  air: number;
  /** 潜砂の進み（0 = 砂に頭を入れ始め … 1 = 潜り終えた・潜っていない。保存しない） */
  dig: number;
}
interface Home { fid: string; kind: BottomKind; x: number; z: number; heading: number; state: Mode; size?: number }

export class BottomFishLife {
  readonly fish: BottomFish[] = [];
  private readonly rng = mulberry32(9127);
  private readonly flow = [0, 0, 0];
  private frame = 0;
  private saveTime = 0;
  private hitX = 0;
  private hitY = 0;
  private hitZ = 0;

  /** 水面を破る出来事（ドジョウが空気を吸った波紋。main が描画の swimmerSurface へ） */
  surface: ((e: { kind: 'kick' | 'wake' | 'entry'; x: number; z: number; level: number; heading: number; power: number; size: number }) => void) | null = null;
  /** エアレーションが動いているか（main が毎フレーム書く。止まっている = 酸素が少ない：ドジョウが早く空気を吸いに上がる） */
  aerated = true;
  readonly airStats = { rises: 0, gulps: 0 };

  constructor(private readonly world: AquariumWorld, private readonly sunlight: (x: number, y: number, z: number) => number, private readonly population: TankPopulation) {
    const homes: Home[] = [
      { fid: 'bottom:loach1', kind: 'loach', x: -3.2, z: 5.9, heading: 0, state: 'forage' },
      { fid: 'bottom:loach2', kind: 'loach', x: -5.5, z: 7.4, heading: 1.5, state: 'forage', size: 1.07 },
      { fid: 'bottom:catfish1', kind: 'catfish', x: -9, z: -7, heading: 0, state: 'rest' },
    ];
    const stock = BOTTOM_KINDS.flatMap(kind => homes.filter(h => h.kind === kind).slice(0, population.count(kind)));
    applyLayoutTo(stock, h => h.fid, (h, id) => {
      const y = world.groundAt(h.x, h.z), b = BOTTOM_BODY[h.kind], size = CREATURE_SIZE[h.kind] * (h.size ?? 1);
      return registerField({
        parent: 'tank:home', localToParent: true,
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
    for (const h of stock) this.spawn(h.kind, h.x, h.z, h.size ?? 1, h.fid, h.heading, h.state, false);
  }

  active(f: BottomFish) { return f.debug || this.population.allows(f.kind); }

  /** 次に空気を吸いに上がるまで（個体ごとに揺らぐ。エアレーションが止まっていると早い） */
  private nextAir() { return LOACH_AIR.airTime * (0.6 + this.rng() * 0.8) * (this.aerated ? 1 : LOACH_AIR.lowAir); }

  private inside(x: number, z: number, margin: number) {
    return x >= TANK.minX + margin && x <= TANK.maxX - margin && z >= TANK.minZ + margin && z <= TANK.maxZ - margin;
  }

  /** 頭・胴・尾を確認する。砂に潜る間だけ底床を除外し、岩・流木は常に避ける。 */
  fits(f: BottomFish, x: number, y: number, z: number, heading: number, buried = false, pitch = f.pitch) {
    return this.clearance(f, x, y, z, heading, buried, pitch, false) >= 0;
  }

  private clearance(f: BottomFish, x: number, y: number, z: number, heading: number, buried: boolean, pitch: number, deepest: boolean) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, half = b.half * f.size;
    const sx = Math.sin(heading), sz = Math.cos(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const loach = f.kind === 'loach';
    let gap = Infinity;
    for (const a of [-.92, -.52, 0, .48, .88]) {
      const tail = Math.max(0, -a);
      const bend = Math.sin(f.phase + a * (loach ? 4.8 : 2.9)) *
        (loach ? (.07 + .93 * tail) * .22 : (.015 + tail * tail) * .15) * half * f.activity;
      const px = x + sx * half * a * cp + sz * bend, pz = z + sz * half * a * cp - sx * bend;
      const py = y + half * a * sp;
      const height = r * (Math.abs(a) > .8 ? .38 : .78);
      const solid = buried ? this.world.contactWithoutSubstrate(px, py, pz) : this.world.contactSolid(px, py, pz, height);
      // 空気を吸う間（ドジョウ）は、頭の先だけ水面を破ってよい
      const top = TANK.waterY + (a > .3 && (f.state === 'rise' || f.state === 'gulp') ? r * 1.2 : 0);
      let d = Math.min(solid - height, py - TANK.floorY - height, top - py - height,
        px - TANK.minX, TANK.maxX - px, pz - TANK.minZ, TANK.maxZ - pz);
      let hx = px, hz = pz;
      const width = b.width * f.size * (a < -.5 ? .34 : a > .8 ? .75 : 1);
      // 横幅は薄い楕円断面の端で測る。底との距離だけで横幅を球に膨らませない。
      if (solid < width) {
        for (const side of [-width, width]) {
          const bx = px + sz * side, bz = pz - sx * side;
          const edge = buried ? this.world.contactWithoutSubstrate(bx, py, bz) : this.world.contactSolid(bx, py, bz);
          if (edge < d) { d = edge; hx = bx; hz = bz; }
        }
      }
      if (d < gap) { gap = d; this.hitX = hx; this.hitY = py; this.hitZ = hz; }
      if (gap < 0 && !deepest) break;
    }
    return gap;
  }

  place(f: BottomFish, x: number, z: number) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, margin = b.half * f.size;
    if (!this.inside(x, z, margin)) return false;
    const bottom = this.world.surfaceBelow(x, TANK.topY, z);
    // 出現時は 180° 向き直せる場所を選ぶ。小屋の内部や狭い溝に入れない。
    let y = bottom + r + .05;
    while (![0, 1, 2, 3, 4, 5, 6, 7].every(i => this.fits(f, x, y, z, f.heading + i * Math.PI / 4, false, 0))) {
      y += .12;
      if (y > bottom + r + .42 || y + r >= TANK.waterY) return false;
    }
    f.x = x; f.y = y; f.z = z;
    f.tx = x + Math.sin(f.heading) * 0.5;
    f.tz = z + Math.cos(f.heading) * 0.5;
    f.pitch = 0;
    f.timer = 2;
    f.recovery = new MovementRecovery();
    f.foodRetry = 0;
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
      phase: this.rng() * 6.28, pitch: 0, activity: 0, clock: new SimClock(),
      recovery: new MovementRecovery(), foodRetry: 0, air: this.nextAir(), dig: 1,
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
      if (saved && saved.kind === f.kind && this.inside(saved.x, saved.z, 0) &&
          saved.y >= TANK.floorY && saved.y < TANK.waterY &&
          this.clearance(f,saved.x,saved.y,saved.z,saved.heading,saved.state==='burrow',0,true) > -.035*f.size) {
        Object.assign(f, saved, { pitch: 0, activity: 0, recovery: new MovementRecovery(), foodRetry: 0, air: this.nextAir(), dig: 1 });
        // 呼吸の途中で保存された個体は、底へ戻るところから
        if (f.state === 'rise' || f.state === 'gulp') { f.state = 'dive'; f.timer = 3; }
      } else {
        if (!saved || !this.inside(saved.x,saved.z,0) || !this.recover(f,saved.x,saved.z)) this.recover(f, f.x, f.z);
      }
    }
  }

  private soft(f: BottomFish, floor: number) {
    const half = BOTTOM_BODY[f.kind].half * f.size;
    for (const a of [-.8, 0, .8]) {
      const x = f.x + Math.sin(f.heading) * half * a, z = f.z + Math.cos(f.heading) * half * a;
      if (this.world.surfaceMaterial(x, floor - .02, z) !== 'sand') return false;
    }
    return this.fits(f, f.x, floor - BOTTOM_BODY[f.kind].height * f.size * .65, f.z, f.heading, true, 0);
  }

  // 周囲の候補を比較する。暗さは既存の日照格子、岩・流木の近さは現在の地形から読む。
  private target(f: BottomFish, cover: boolean, avoid?: number) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, start = this.rng() * 6.28;
    let best = -Infinity;
    f.tx = f.x; f.tz = f.z;
    for (let i = 0; i < 10; i++) {
      const a = start + i * 2.4, d = (0.35 + this.rng() * 1.5) * (cover ? 1.8 : 1) * Math.sqrt(f.size);
      const x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
      if (!this.inside(x, z, b.half * f.size)) continue;
      const y = this.world.surfaceBelow(x, f.y + r + .3, z) + r + .06;
      const hard = this.world.hardSolid(x, y, z);
      if (Math.abs(y - f.y) > .9 || !this.fits(f, x, y, z, a, false, 0)) continue;
      // 砂の上を選ぶドジョウ。岩の平らな面と砂底を高さだけで取り違えない。
      const onSand = f.kind === 'loach' && Math.abs(this.world.sandSolid(x, y - r, z)) < 0.04 && hard > r + 0.08;
      const score = (onSand ? 0.5 : 0) + this.rng() * 0.3 - (cover ? 1.5 : 0.28) * this.sunlight(x, y, z) -
        (cover ? Math.min(hard, 2) : 0) - (avoid === undefined ? 0 : Math.max(0, Math.cos(a - avoid)) * 2);
      if (score > best) { best = score; f.tx = x; f.tz = z; }
    }
  }

  private choose(f: BottomFish, floor: number, bright: number, pellets: readonly { p: readonly number[] }[]) {
    const cat = f.kind === 'catfish', previous = f.state;
    let nearest = (cat ? 3.2 : 1.4) * Math.sqrt(f.size), food: readonly number[] | undefined;
    for (const { p } of f.foodRetry ? [] : pellets) {
      const d = Math.hypot(p[0] - f.x, p[2] - f.z);
      if (d < nearest && Math.abs(p[1] - floor) < 0.55) { nearest = d; food = p; }
    }
    f.timer = 2 + this.rng() * 4;
    if (previous === 'flee' && !cat && this.soft(f, floor)) f.state = 'burrow';
    else if (food) { f.state = 'forage'; f.tx = food[0]; f.tz = food[2]; return; }
    else if (previous === 'seek') f.state = 'rest';
    else if (cat && (previous === 'flee' || (previous !== 'rest' && bright > 0 && this.rng() < .8*bright))) f.state = 'seek';
    else if (!cat && previous === 'forage' && this.soft(f, floor) && this.rng() < .15+.45*bright) f.state = 'burrow';
    else f.state = this.rng() < (cat ? .7-.5*bright : .2) ? 'glide' : 'forage';
    if (f.state === 'burrow' && previous !== 'burrow') {
      // 頭から砂へ：少し前（体長の半分ほど先）へ押し進みながら潜る
      stir('loachBurrow', f.x + Math.sin(f.heading) * BOTTOM_BODY[f.kind].half * f.size, floor, f.z + Math.cos(f.heading) * BOTTOM_BODY[f.kind].half * f.size, 0.5);
      f.dig = 0;
      f.tx = f.x + Math.sin(f.heading) * BOTTOM_BODY[f.kind].half * f.size * 0.6;
      f.tz = f.z + Math.cos(f.heading) * BOTTOM_BODY[f.kind].half * f.size * 0.6;
    }
    if (f.state === 'rest') f.timer *= cat ? .65+1.35*bright : .65;
    if (f.state === 'burrow') f.timer *= .55+1.3*bright;
    if (f.state === 'seek') f.timer *= 2;
    if (f.state === 'seek' || f.state === 'forage' || f.state === 'glide') this.target(f, f.state === 'seek');
  }

  private swim(f: BottomFish, dt: number, floor: number, speed: number, aimY?: number) {
    const b = BOTTOM_BODY[f.kind], r = b.height * f.size, pace = Math.sqrt(f.size);
    const cat = f.kind === 'catfish', buried = f.state === 'burrow', recovery = f.recovery;
    // 潜砂の途中：中心は頭から少し遅れて沈み、頭を下げた姿勢で（潜り終えると水平）
    const dig = buried ? f.dig : 1;
    const digPitch = dig < 1 ? -LOACH_DIG.pitch * smoothstep(0, .22, dig) * (1 - smoothstep(.7, 1, dig)) : 0;
    const emerging = !buried && f.y < floor + r * .55;
    const dx = f.tx - f.x, dz = f.tz - f.z, distance = Math.hypot(dx, dz);
    const steer = speed > 0 && distance > .04 && !emerging;
    const aim = Math.atan2(dx, dz);
    recovery.tickDetour(f,dt,.15*f.size);
    const detour = steer && recovery.detourFor > 0;
    const wanted = detour ? recovery.detourHeading : aim;
    const turn = Math.atan2(Math.sin(wanted-f.heading), Math.cos(wanted-f.heading));
    const limit = dt * (cat ? 3.2 : 6) / pace;
    const heading = steer ? f.heading + clamp(turn,-limit,limit) : f.heading;
    const swim = (f.state === 'glide' ? (cat ? .35 : .14) : f.state === 'flee' ? .14 : 0) * pace;
    const flow = currentAt(f.x,f.y,f.z,this.flow), drift = steer ? (swim ? .16 : .045) : 0;
    const step = steer ? Math.min(speed*dt,distance) * (detour && Math.abs(turn) > 1.05 ? -.65 : Math.max(0,Math.cos(turn))) : 0;
    const nx = f.x + Math.sin(heading)*step + flow[0]*dt*drift;
    const nz = f.z + Math.cos(heading)*step + flow[2]*dt*drift;
    const nextFloor = nx === f.x && nz === f.z ? floor
      : this.world.surfaceBelow(nx,Math.max(f.y+r+.16,floor+.22),nz);
    // 空気を吸いに上がる・戻る（aimY）：底からの高さではなく、決めた高さへ。頭を上へ向けて垂直に近い姿勢で（ドジョウの浮上）
    const nextY = aimY !== undefined ? Math.min(TANK.waterY - r * .35, Math.max(nextFloor + r + .065, aimY))
      : Math.min(TANK.waterY-r-.006, nextFloor + (buried ? r+.065 - (r*1.65+.065)*smoothstep(.12,1,dig) : r+.065) + swim + clamp(flow[1]*drift,-swim,.12));
    const vmax = aimY !== undefined ? LOACH_AIR.rise * pace : 1.4;
    const y = f.y + clamp((nextY-f.y)*Math.min(1,dt*8),-dt*vmax,dt*vmax);
    const tilt = aimY !== undefined ? 1.15 : .28;
    const up = f.state === 'rise' || f.state === 'gulp';
    const pitch = f.pitch + ((up ? tilt * .9 : clamp((nextY-f.y)*(aimY !== undefined ? 6 : 1.5),-tilt,tilt))-f.pitch)*Math.min(1,dt*6);
    const phase = f.phase;
    f.phase = (phase + dt * (speed === 0 ? 1.6 : cat ? 4+speed*5 : 7+speed*8)) % (Math.PI*2);
    const ignoreSand = buried || emerging;
    if (this.fits(f,nx,y,nz,heading,ignoreSand,emerging || buried ? digPitch : pitch)) {
      f.x=nx; f.y=y; f.z=nz; f.heading=heading; f.pitch=emerging || buried ? digPitch : pitch;
      recovery.separating=false;
      return;
    }
    if (steer && !detour) {
      recovery.contact(this.hitX,this.hitY,this.hitZ);
      recovery.detour(f,aim,Math.max(1.4,pace*.55 / Math.max(speed,.2)));
    }
    // くねり・傾き・旋回で引っ掛かったら、今の姿勢のまま後退または浮上できるか試す。
    f.phase=phase;
    const back = Math.max(b.speed*pace,speed)*dt*.75;
    if (steer && this.fits(f,f.x-Math.sin(f.heading)*back,f.y,f.z-Math.cos(f.heading)*back,f.heading)) {
      f.x-=Math.sin(f.heading)*back; f.z-=Math.cos(f.heading)*back;
      return;
    }
    const rise = f.y + dt*(cat ? .9 : .65);
    // 頭と尾が別々の面に近い場合、水平に戻すだけでも尾が岩と交差する。
    // まず現在の姿勢を保って少し浮き、旋回できる空間を作る。
    if (!buried && this.fits(f,f.x,rise,f.z,f.heading,ignoreSand)) {
      f.y=rise;
      return;
    }
    if (steer && this.fits(f,f.x,f.y,f.z,heading)) {
      f.heading=heading;
      return;
    }
    const gap = this.clearance(f,f.x,f.y,f.z,f.heading,ignoreSand,f.pitch,true);
    recovery.separating=gap<0;
    if (gap>=0 && (!steer || recovery.blockedFor<.45)) return;
    recovery.contact(this.hitX,this.hitY,this.hitZ);
    const n = this.world.contactNormal(this.hitX,this.hitY,this.hitZ);
    easeOut(f,gap,dt*1.5,n,(x,y,z) => this.clearance(f,x,y,z,f.heading,ignoreSand,f.pitch,true));
  }

  update(dt: number, threat: Threat, lamp: boolean | undefined, pellets: readonly { p: readonly number[] }[]) {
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
      const loach = f.kind === 'loach';
      if (loach) f.air -= t * (this.aerated ? 1 : 1 / LOACH_AIR.lowAir);
      const breathing = f.state === 'rise' || f.state === 'gulp' || f.state === 'dive';
      // 吻端の高さ（頭を上げた姿勢）
      const snoutY = loach ? f.y + BOTTOM_BODY.loach.half * f.size * .92 * Math.sin(f.pitch) : f.y;
      if (loach && f.state === 'rise' && snoutY >= TANK.waterY - r * .3) {
        // 水面に口を出した：空気を吸う（小さな波紋）
        f.state = 'gulp'; f.timer = LOACH_AIR.gulp;
        this.airStats.gulps++;
        this.surface?.({ kind: 'kick', x: f.x + Math.sin(f.heading) * BOTTOM_BODY.loach.half * f.size, z: f.z + Math.cos(f.heading) * BOTTOM_BODY.loach.half * f.size,
          level: TANK.waterY, heading: f.heading, power: .35, size: f.size * .5 });
      } else if (loach && f.state === 'gulp' && f.timer <= 0) {
        f.state = 'dive'; f.timer = 4; f.air = this.nextAir();
      } else if (loach && f.state === 'dive' && (f.y <= floor + r + .09 || f.timer <= 0)) {
        f.state = 'forage'; f.timer = 1.5 + this.rng() * 2; this.target(f, false);
      } else if (loach && f.state === 'rise' && f.air < -LOACH_AIR.giveUp) {
        // 上がれない（岩の下など）：底へ戻り、少し後でもう一度
        f.state = 'dive'; f.timer = 3; f.air = 6;
      } else if (loach && !breathing && f.air <= 0 && f.state !== 'flee' && TANK.waterY - floor > r * 3) {
        // 空気を吸いに上がる（潜っていたら砂から出て）
        f.state = 'rise'; f.timer = LOACH_AIR.giveUp; f.tx = f.x; f.tz = f.z;
        this.airStats.rises++;
        if (Math.abs(f.y - floor) < r) stir('loachBurrow', f.x, floor, f.z, 0.3);
      } else if (breathing) {
        // （呼吸の間は驚いても続ける：水面で吸ってすぐ戻る方が早い）
      } else if (f.state !== 'burrow' && f.state !== 'flee' && (threat.speed ?? 0) > 0.18 && dist < b.alert * pace) {
        f.state = 'flee'; f.timer = 0.65;
        const a = Math.atan2(f.x - threat.x, f.z - threat.z);
        f.tx = f.x + Math.sin(a) * 2 * pace; f.tz = f.z + Math.cos(a) * 2 * pace;
        if (cat && Math.abs(f.y - floor) < r + 0.16) stir('catfishThrash', f.x, floor, f.z, 0.55);
      } else if (f.timer <= 0 || (f.state === 'burrow' && !this.soft(f, floor))) {
        const bright = lamp === undefined ? brightResponse(this.sunlight(f.x, f.y, f.z)) : Number(lamp);
        this.choose(f, floor, bright, pellets);
      }
      if (f.state !== 'burrow') f.dig = 1;
      else if (f.dig < 1) {
        const d0 = f.dig;
        f.dig = Math.min(1, f.dig + t / LOACH_DIG.time);
        // 尾が砂へ入るところで、もう一度砂を巻き上げる
        if (d0 < .6 && f.dig >= .6) stir('loachBurrow', f.x, floor, f.z, 0.3);
      }
      const digging = f.state === 'burrow' && f.dig < 1;
      const still = !digging && (f.state === 'rest' || f.state === 'burrow' || f.state === 'gulp');
      const speed = still ? 0 : b.speed * pace * (digging ? LOACH_DIG.push : f.state === 'flee' ? 5 : f.state === 'glide' ? 1.7 : f.state === 'rise' || f.state === 'dive' ? .6 : 1);
      f.activity = f.state === 'gulp' ? .4 : digging ? 1 : still ? 0.10 : f.state === 'flee' || f.state === 'rise' ? 1 : 0.52;
      // 浮上：吻端が水面に届く体の中心の高さへ（頭を上げた姿勢の分だけ下）
      const aimY = f.state === 'rise' || f.state === 'gulp' ? TANK.waterY + r * .2 - b.half * f.size * .92 * Math.sin(Math.max(.6, f.pitch))
        : f.state === 'dive' ? floor + r + .065 : undefined;
      const recovery = f.recovery;
      f.foodRetry = Math.max(0, f.foodRetry - t);
      const previousDistance = Math.hypot(f.tx-f.x,f.tz-f.z);
      const steps = Math.max(1, Math.ceil(Math.max(t * 45, speed * t / (.04 * f.size))));
      for (let j = 0; j < steps; j++) {
        const bottom = j === 0 ? floor : this.world.surfaceBelow(f.x, f.y + r + .16, f.z);
        this.swim(f, t / steps, bottom, speed, aimY);
      }
      const distance = Math.hypot(f.tx-f.x, f.tz-f.z);
      if (f.state === 'seek' && previousDistance > 0 && distance < .16 && recovery.detourFor === 0) f.timer = 0;
      else if (!still && !digging && previousDistance >= .08 && distance < .08 && recovery.detourFor === 0) this.target(f, f.state === 'seek');
      if (recovery.watch(f,t,!still && !digging,.035*f.size)) {
        f.foodRetry = 4;
        this.target(f, f.state === 'seek', Math.atan2(f.tx-f.x,f.tz-f.z));
        if (f.state === 'forage' && recovery.blockedFor > 2.5) f.state = 'glide';
        f.timer = Math.max(f.timer, 2.5);
      }
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.fish.some(f => !f.debug && this.active(f));
  }
}
