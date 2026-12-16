// テナガエビ（Macrobrachium nipponense）。2026-12-16。記録は docs/aquarium/creature-shrimp-hermit/report.md
//
// 実物（国立環境研究所 琵琶湖の標本・Wikipedia「テナガエビ」・水産総合研究センターの解説から）：
// - 体長 4〜9 cm（額角の先から尾節の先。雄が大きい）。雄の第 2 胸脚（長い腕）は体長を超える。基準個体は体長 70 mm の雄
// - 湖沼・河川の下流・汽水域の石の間・水草・流木の陰。昼は物陰に潜み、夜に出て歩き回る（夜行性）
// - 雑食：底の有機物・藻・水生昆虫の幼虫・小さな動物の死骸や生きた小動物を、小さな第 1 胸脚で拾って口へ運ぶ
// - 雄は縄張りを持ち、長い腕を持ち上げて広げる威嚇から、腕を突き合わせて押し合う。負けた方は退く
// - 驚くと腹を強く曲げて尾扇で水を打ち、後ろへ跳ねて逃げる
//
// 遊びへのつなぎ：
// - 昼は物陰で長い腕と触角だけを動かして待ち、夜に出てくる（明かりの切り替えで出入りが変わる）
// - カニが近づくと向き直って腕を上げる（威嚇）。さらに腕の届く所まで来ると鋏で突いて引き寄せる。カニより大きいので押し負ける
// - 餌の粒・カゲロウの幼虫・プラナリアを拾って食べる。カニの近くの餌を横取りしに来る
// - 2 匹がいると腕を突き合わせて押し合い、小さい方が跳ねて退く
// - カニが挟むと尾で跳ねて暴れる（鋏を開くまで離れない：AmphibianGrip）。放すと後ろへ跳ねて逃げる
//
// 体・地形との接触・挟まれた時の力は両生類と同じ共通の仕組み（AmphibiousMotion・AmphibianGrip）。描画は配布の骨つきの形
// （KitShrimpHerd の種 tenaga。威嚇の姿勢は配布の threat、鋏の突きは腕の行き先の上書き）。
import { clamp, mulberry32 } from '../core/math';
import { AmphibiousContact, AmphibiousMotion, type AmphibiousBody, type BodySphere } from './AmphibiousMotion';
import { AmphibianGrip } from './AmphibianGrip';
import { CREATURE_SIZE } from './AquaCreatureSize';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import { freshRadius, type Critter, type FreshLife } from './AquaFresh';
import type { Prop } from './AquaGrab';
import { brightResponse } from './AquaLighting';
import type { CrabHitKind, Threat } from './AquaLife';
import type { TankPopulation } from './AquaPopulation';
import { SimClock, simTier } from './AquaScale';
import { stir } from './AquaStir';
import { TANK, type AquariumWorld } from './AquariumWorld';

/**
 * 調整値（開発用設定ボード）。速さは体の大きさ 1 あたりの m/秒（AmphibiousMotion.move が √大きさ を掛ける）。
 * notice・reach は体長の倍率。reach = 長い腕の届く距離（雄は体長ほど）
 */
export const TENAGA_TUNE = { startle: 3.6, walk: .34, forage: .22, notice: 1.6, reach: .95, strikeCool: 5, flip: 5.5, struggle: 1.4, pull: .35 };
/** 体（体長 1 あたり。+Z が額角）。clearance = 歩脚で立った胴の中心の高さ（配布の形は胴の中心が底から 14 mm／体長 70 mm） */
export const TENAGA_BODY = { half: .5, width: .075, height: .08, clearance: .2 };
const spheres: readonly BodySphere[] = [
  [0, .01, .40, .022], [0, 0, .27, .068], [0, 0, .14, .072],
  [0, -.005, .01, .064], [0, -.01, -.12, .056], [0, -.015, -.24, .046], [0, -.02, -.34, .036], [0, -.03, -.43, .03],
];
export const TENAGA_CONTACT = { clearance: TENAGA_BODY.clearance, spheres, feet: [[.07, -.2, .16], [.08, -.2, -.02]] } as const;

export const TENAGA_STATES = { hide: '物陰で休む', walk: '歩く', forage: '底を探餌', display: '腕を上げて威嚇', strike: '鋏で突く', spar: '腕を突き合わせる', flip: '尾で跳ねて逃げる', eat: '食べる' };
type Mode = keyof typeof TENAGA_STATES;
export interface TenagaSave {
  id: string; x: number; y: number; z: number; heading: number; pitch: number; phase: number;
  state: Mode; timer: number; tx: number; tz: number; satiated: number;
  /** 両生類と同じ読み込み（AquaSave.readAmphibians）に合わせた欄。エラ呼吸なので使わない（常に 0） */
  air: number;
}
export interface Tenaga extends TenagaSave, AmphibiousBody {
  debug: boolean; male: boolean; clock: SimClock; foodRetry: number;
  /** 威嚇の強さ 0..1（描画の腕の持ち上げ・胴の起こし） */
  threat: number;
  /** 鋏の突き：腕の先の行き先（世界の座標）と、閉じる強さ 0..1。突いていない時は undefined */
  reach?: [number, number, number]; pinch: number;
  /** 次に突けるまで（秒）・跳ねる速さ（体長/秒）・押し合いの相手 */
  cool: number; flipV: number; rival?: Tenaga;
  /** 威嚇を続けた時間（秒）と、物陰へ戻った後にカニを相手にしない残り時間（腕の届く所まで来たら相手にする） */
  glare: number; calm: number;
}
type Home = { fid: string; x: number; z: number; heading: number; size: number; male: boolean };
const PROTO = 'tenaga:home';

/** 物陰らしさ：体の高さで横の岩・流木が近く、頭の上もふさがっているほど高い（0..1） */
function shelterScore(world: AquariumWorld, x: number, z: number, size: number) {
  const g = world.surfaceBelow(x, TANK.topY, z), h = g + TENAGA_BODY.clearance * size;
  const side = world.contactSolid(x, h, z, .6 * size);
  const over = world.contactSolid(x, h + .35 * size, z, .6 * size);
  return clamp(1 - side / (.45 * size), 0, 1) * .6 + clamp(1 - over / (.45 * size), 0, 1) * .4;
}

export class TenagaLife {
  readonly animals: Tenaga[] = [];
  readonly motion: AmphibiousMotion;
  private rng = mulberry32(7019);
  private frame = 0;
  private saveTime = 0;
  /** カニを鋏で突いた（main が CrabController.stagger へ。向き dx, dz はカニを動かす向き） */
  crabHit?: (kind: CrabHitKind, dx: number, dz: number, power: number) => void;
  readonly stats = { displays: 0, strikes: 0, hits: 0, spars: 0, flips: 0, meals: 0 };

  constructor(readonly world: AquariumWorld, private readonly light: (x: number, y: number, z: number) => number, private readonly population: TankPopulation) {
    this.motion = new AmphibiousMotion(world, TENAGA_CONTACT);
    // 標準の水槽にはいない（渓流の主水槽はサワガニの住処で、テナガエビの湖沼・下流と合わない）。
    // フィールドエディターの一覧に出現地点の原型を置き、利用者が「新規配置」した所に出る（水質が合う水槽だけ）
    const homes: Home[] = [{ fid: PROTO, x: 0, z: 0, heading: 0, size: 1, male: true }];
    applyLayoutTo(homes, h => h.fid, (h, id) => {
      const size = h.size * CREATURE_SIZE.tenaga, y = this.motion.top(h.x, h.z);
      return registerField({ id, parent: 'tank:home', localToParent: true, kind: 'tenaga', label: 'テナガエビの出現地点', cat: '生き物', adapter: 'static',
        catalogOnly: id === PROTO,
        box: { min: [h.x - .25 * size, y, h.z - .5 * size], max: [h.x + .25 * size, y + .3 * size, h.z + .5 * size] },
        ops: { move: [true, false, true], rot: [false, true, false], create: true, dup: true, del: true },
        attrs: [{ key: 'size', label: '体の大きさ（体長 70 mm が 1）', kind: 'num', def: 1, min: .6, max: 1.3, step: .05 },
          { key: 'male', label: '雌雄', kind: 'enum', def: 1, options: [[1, '雄（長い腕）'], [0, '雌']] }],
        note: '昼は物陰に潜み、夜に出る。淡水・汽水の水槽だけに出る。複製で個体を追加。' });
    }, (h, xf, id) => ({ ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      size: clamp(attrOf(id, 'size', 1), .6, 1.3), male: attrOf<number>(id, 'male', 1) !== 0 }));
    // 原型（一覧だけの物）は出さない。置いた複製だけ
    for (const h of homes) if (h.fid !== PROTO) this.spawn(h.x, h.z, h.size, h.fid, h.heading, 'hide', false, h.male);
  }

  active(f: Tenaga) { return f.debug || this.population.placed('tenaga'); }

  place(f: Tenaga, x: number, z: number) {
    if (f.held) return false;
    const y = this.motion.placement(f, x, z);
    if (y === undefined || y > TANK.waterY - TENAGA_BODY.height * f.size) return false;
    Object.assign(f, { x, y, z, pitch: 0, contact: new AmphibiousContact(), tx: x, tz: z, flipV: 0, reach: undefined, threat: 0 });
    return true;
  }

  spawn(x: number, z: number, size: number, id: string, heading: number, state: Mode = 'hide', debug = true, male = true) {
    const f: Tenaga = {
      id, debug, male, get size() { return size * CREATURE_SIZE.tenaga * (male ? 1 : .85); }, state, x, y: 0, z, heading, pitch: 0,
      phase: this.rng() * 6.28, activity: 0, held: false, contact: new AmphibiousContact(), clock: new SimClock(),
      timer: 2 + this.rng() * 3, tx: x, tz: z, satiated: 0, air: 0, foodRetry: 0, glare: 0, calm: 0, threat: 0, pinch: 0, cool: 0, flipV: 0,
    };
    if (!this.place(f, x, z) && !this.motion.recover(f, (px, pz) => this.place(f, px, pz))) return null;
    this.animals.push(f);
    return f;
  }
  remove(f: Tenaga) { const i = this.animals.indexOf(f); if (i >= 0) this.animals.splice(i, 1); }
  resize() { for (const f of this.animals) if (!f.held && !this.motion.fits(f, f.x, f.y, f.z, f.heading, f.pitch)) this.motion.recover(f, (x, z) => this.place(f, x, z)); }

  snapshot(): TenagaSave[] {
    return this.animals.filter(f => !f.debug).map(({ id, x, y, z, heading, pitch, phase, state, timer, tx, tz, satiated }) =>
      ({ id, x, y, z, heading, pitch, phase, state: state === 'strike' || state === 'flip' || state === 'spar' ? 'walk' : state, timer, tx, tz, satiated, air: 0 }));
  }
  restore(rows: readonly TenagaSave[] | undefined) {
    const byId = new Map((rows ?? []).map(r => [r.id, r]));
    for (const f of this.animals) {
      const r = byId.get(f.id);
      if (r && this.motion.canRestore(f, r)) Object.assign(f, r, { contact: new AmphibiousContact(), reach: undefined, threat: 0, flipV: 0 });
      else if (r) this.motion.recover(f, (x, z) => this.place(f, x, z));
    }
  }

  /** 体長（世界の単位） */
  length(f: Tenaga) { return 2 * TENAGA_BODY.half * f.size; }
  /** 額角の付け根（口・腕の付け根の近く）の位置 */
  head(f: Tenaga): [number, number, number] {
    const d = .3 * f.size;
    return [f.x + Math.sin(f.heading) * d, f.y, f.z + Math.cos(f.heading) * d];
  }

  /** 物陰を探す：住みかのまわりの 12 点で物陰らしさを測り、いちばん高い所へ */
  private seekShelter(f: Tenaga) {
    let best = -1, bx = f.x, bz = f.z;
    const r = 2.2 * f.size;
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + this.rng() * .4, d = r * (.3 + .7 * this.rng());
      const x = clamp(f.x + Math.sin(a) * d, TANK.minX + .5, TANK.maxX - .5), z = clamp(f.z + Math.cos(a) * d, TANK.minZ + .5, TANK.maxZ - .5);
      if (this.world.surfaceBelow(x, TANK.topY, z) > TANK.waterY - .5) continue;
      const s = shelterScore(this.world, x, z, f.size);
      if (s > best) { best = s; bx = x; bz = z; }
    }
    f.tx = bx; f.tz = bz;
  }
  private wander(f: Tenaga, range: number) {
    const a = this.rng() * Math.PI * 2, d = range * (.4 + .6 * this.rng());
    f.tx = clamp(f.x + Math.sin(a) * d, TANK.minX + .5, TANK.maxX - .5);
    f.tz = clamp(f.z + Math.cos(a) * d, TANK.minZ + .5, TANK.maxZ - .5);
  }

  /** 後ろへ跳ねる（腹を曲げて尾扇で水を打つ）：体が収まる所まで、向きを保ったまま後ろ・少し上へ */
  private flipStep(f: Tenaga, t: number) {
    const steps = Math.max(1, Math.ceil(t * 60)), dt = t / steps;
    for (let i = 0; i < steps && f.flipV > .05; i++) {
      const v = f.flipV * this.length(f) * dt;
      const x = f.x - Math.sin(f.heading) * v, z = f.z - Math.cos(f.heading) * v;
      const y = Math.min(f.y + v * .18, TANK.waterY - TENAGA_BODY.height * f.size * 1.5);
      if (this.motion.fits(f, x, y, z, f.heading, f.pitch)) { f.x = x; f.y = y; f.z = z; }
      else if (this.motion.fits(f, x, f.y, z, f.heading, f.pitch)) { f.x = x; f.z = z; }
      else f.flipV = 0;
      f.flipV *= Math.exp(-dt * 5);
    }
    f.contact.planted = false;
  }

  private startFlip(f: Tenaga, power = 1) {
    if (f.state === 'flip') return;
    f.state = 'flip'; f.timer = .55; f.flipV = TENAGA_TUNE.flip * power; f.reach = undefined; f.threat = 0; f.rival = undefined;
    this.stats.flips++;
    const g = this.world.surfaceBelow(f.x, f.y, f.z);
    if (f.y - g < .4 * f.size) stir('creatureKick', f.x, g, f.z, .5 * power);
  }

  update(dt: number, threat: Threat, lamp: boolean | undefined, fresh: FreshLife, pellets: readonly Prop[], eatPellet: (p: Prop) => void) {
    this.frame++;
    for (const [i, f] of this.animals.entries()) {
      if (!this.active(f) || f.held) continue;
      const dist = Math.hypot(f.x - threat.x, f.y - threat.y, f.z - threat.z);
      const t = f.clock.step(dt, simTier(dist, f.state === 'flip' || f.state === 'strike'), i, this.frame);
      if (!t) continue;
      const L = this.length(f);
      const bright = lamp === undefined ? brightResponse(this.light(f.x, f.y, f.z)) : Number(lamp);
      const wet = f.y < TANK.waterY - .02;
      f.timer -= t; f.cool = Math.max(0, f.cool - t); f.calm = Math.max(0, f.calm - t);
      f.satiated = Math.max(0, f.satiated - t); f.foodRetry = Math.max(0, f.foodRetry - t);
      if (f.state === 'flip') {
        this.flipStep(f, t);
        if (f.timer <= 0 || f.flipV <= .05) { f.state = 'hide'; f.timer = 2 + 3 * bright; this.seekShelter(f); }
        this.motion.move(f, t, f.x, f.z, 0);
        continue;
      }
      // ---- カニ：向き直って腕を上げる → 腕の届く所なら突いて引き寄せる。速く迫られたら跳ねて逃げる
      const [hx, hy, hz] = this.head(f);
      const cr = threat.radius ?? .3;
      const toCrab = Math.hypot(threat.x - hx, threat.z - hz) - cr;
      const near = toCrab < (f.calm > 0 ? TENAGA_TUNE.reach * .8 : TENAGA_TUNE.notice) * L && Math.abs(threat.y - f.y) < .8 * L;
      f.glare = near ? f.glare + t : 0;
      // 威嚇を長く続けても相手が退かない：明るい間は物陰へ戻り、しばらくは腕の届く所まで来ない限り相手にしない
      if (near && f.glare > 9 + 4 * (1 - bright) && f.state === 'display') {
        f.state = 'hide'; f.timer = 4; f.calm = 8; f.glare = 0; this.seekShelter(f); continue;
      }
      if (near && (threat.speed ?? 0) > TENAGA_TUNE.startle && toCrab < .45 * L && f.state !== 'strike') { this.startFlip(f, .9); continue; }
      if (near && f.state !== 'strike' && f.state !== 'eat') {
        if (f.state !== 'display') { f.state = 'display'; f.timer = 1.6 + this.rng() * 1.4; this.stats.displays++; }
        f.tx = threat.x; f.tz = threat.z;
        if (toCrab < TENAGA_TUNE.reach * L && f.cool <= 0 && f.timer < 1.2) {
          f.state = 'strike'; f.timer = .45; f.pinch = 0; f.cool = TENAGA_TUNE.strikeCool * (.8 + .4 * this.rng());
          this.stats.strikes++;
        }
      } else if (f.state === 'display' && f.timer <= 0) { f.state = bright > .5 ? 'hide' : 'forage'; f.timer = 2; if (bright > .5) this.seekShelter(f); }
      // ---- 鋏で突く：腕の先をカニへ伸ばし、届いたら挟んで手前へ引く
      if (f.state === 'strike') {
        const k = clamp(1 - f.timer / .45, 0, 1);
        const tip: [number, number, number] = [hx + (threat.x - hx) * Math.min(1, k * 1.4), Math.max(hy, threat.y) , hz + (threat.z - hz) * Math.min(1, k * 1.4)];
        f.reach = tip; f.pinch = k > .6 ? 1 : 0;
        if (k > .65 && f.pinch && toCrab < TENAGA_TUNE.reach * L * 1.05 && f.timer > 0) {
          const d = Math.hypot(hx - threat.x, hz - threat.z) || 1;
          this.crabHit?.('pinch', (hx - threat.x) / d, (hz - threat.z) / d, TENAGA_TUNE.pull);
          this.stats.hits++;
          f.timer = 0;
        }
        if (f.timer <= 0) { f.state = 'display'; f.timer = 1.2; f.reach = undefined; f.pinch = 0; }
      } else f.reach = undefined;
      // ---- 同じ種：夜、近くに来た相手と腕を突き合わせて押し合う。体の小さい方が跳ねて退く
      if (!near && f.state !== 'spar' && f.male && bright < .5 && f.calm <= 0) {
        for (const o of this.animals) {
          if (o === f || !this.active(o) || o.held || !o.male || o.state === 'flip' || o.calm > 0) continue;
          const d = Math.hypot(o.x - f.x, o.z - f.z);
          if (d < 1.5 * L) { f.state = 'spar'; f.rival = o; f.timer = 2.5 + this.rng() * 2; this.stats.spars++; break; }
        }
      }
      if (f.state === 'spar') {
        const o = f.rival;
        if (!o || !this.animals.includes(o) || o.held || o.state === 'flip') { f.state = 'forage'; f.timer = 1; f.rival = undefined; }
        else {
          f.tx = o.x; f.tz = o.z;
          const d = Math.hypot(o.x - f.x, o.z - f.z);
          if (d < .9 * L) f.reach = [(f.x + o.x) / 2, f.y + .12 * L, (f.z + o.z) / 2];
          if (f.timer <= 0) {
            // 負けた方は跳ねて退き、しばらく争わない（勝った方の縄張りから離れて物陰へ）
            if (f.size < o.size || (f.size === o.size && this.rng() < .5)) { this.startFlip(f, .7); f.calm = 10; }
            else { f.state = 'forage'; f.timer = 2; f.rival = undefined; }
            continue;
          }
        }
      }
      // ---- 昼と夜：昼は物陰で待ち、夜に出て歩き回る
      if ((f.state === 'hide' || f.state === 'walk' || f.state === 'forage' || f.state === 'eat') && f.timer <= 0) {
        const p = this.rng();
        if (bright > .5) { f.state = p < .85 ? 'hide' : 'walk'; f.timer = 4 + 6 * this.rng(); if (f.state === 'hide') this.seekShelter(f); else this.wander(f, 1.5 * L); }
        else { f.state = p < .6 ? 'forage' : p < .85 ? 'walk' : 'hide'; f.timer = 3 + 4 * this.rng(); if (f.state === 'hide') this.seekShelter(f); else this.wander(f, (f.state === 'walk' ? 4 : 2.2) * L); }
      }
      // ---- 餌：沈んだ粒・カゲロウの幼虫・プラナリア（小さな第 1 胸脚で拾う）。夜ほど遠くまで気づく
      let prey: Critter | undefined, pellet: Prop | undefined;
      if (wet && !f.satiated && !f.foodRetry && (f.state === 'forage' || f.state === 'walk' || f.state === 'hide' || f.state === 'eat')) {
        let nearest = (1.4 + 1.6 * (1 - bright)) * L;
        const consider = (x: number, y: number, z: number) => {
          const d = Math.hypot(hx - x, (hy - y) * 1.5, hz - z);
          if (d >= nearest) return false;
          nearest = d; f.tx = x; f.tz = z; return true;
        };
        for (const p of pellets) if (!p.held && consider(p.p[0], p.p[1], p.p[2])) pellet = p;
        for (const list of [fresh.mayflies, fresh.planaria]) for (const c of list) {
          if (fresh.active(c) && !c.eat && !fresh.caught.has(c) && c.state !== 'hidden' && freshRadius(c) < .2 * L && consider(c.x, c.y, c.z)) { prey = c; pellet = undefined; }
        }
        if (prey || pellet) {
          if (f.state !== 'eat') f.timer = 1.4;
          f.state = nearest < .32 * L ? 'eat' : 'forage';
          if (f.state === 'eat' && f.timer <= .3) {
            if (pellet) eatPellet(pellet); else fresh.eaten(prey!);
            f.satiated = 25; f.state = 'walk'; f.timer = 2; this.stats.meals++;
          }
        }
      }
      // ---- 動く
      const state = f.state;
      // 威嚇は腕の届く手前（届く距離の 0.75）まで詰めて止まる
      const speed = state === 'hide' && Math.hypot(f.tx - f.x, f.tz - f.z) < .15 * L ? 0 : state === 'display' ? (toCrab > .75 * TENAGA_TUNE.reach * L ? .05 : 0) : state === 'strike' || state === 'eat' ? 0
        : state === 'spar' ? .08 : state === 'forage' ? TENAGA_TUNE.forage : TENAGA_TUNE.walk;
      f.threat = clamp(f.threat + ((state === 'display' || state === 'strike' || state === 'spar' ? 1 : 0) - f.threat) * Math.min(1, t * (state === 'display' ? 5 : 2.5)), 0, 1);
      f.activity = speed ? -.8 : .05;
      f.phase = (f.phase + t * (speed ? 6 : 1)) % (Math.PI * 2);
      // 向き直る（威嚇・突き・押し合いはその場で相手へ）
      if (state === 'display' || state === 'strike' || state === 'spar') {
        const aim = Math.atan2(f.tx - f.x, f.tz - f.z), turn = Math.atan2(Math.sin(aim - f.heading), Math.cos(aim - f.heading));
        const h = f.heading + clamp(turn, -3 * t, 3 * t);
        if (this.motion.fits(f, f.x, f.y, f.z, h, f.pitch)) f.heading = h;
      }
      this.motion.move(f, t, f.tx, f.tz, speed);
      if (speed && f.contact.recovery.watch(f, t, true, .03 * f.size, false)) {
        if (state === 'forage' || state === 'eat') f.foodRetry = 4;
        this.wander(f, 2 * L); f.timer = Math.max(f.timer, 1.5);
      }
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.animals.some(f => !f.debug && this.active(f));
  }
}

/** カニに挟まれたテナガエビ：尾を打って暴れる（鋏を開くまで離れない）。放されたら後ろへ跳ねて逃げる */
export class TenagaGrip extends AmphibianGrip<Tenaga> {
  constructor(life: TenagaLife, animal: Tenaga) {
    super(life, animal, 'テナガエビ', TENAGA_BODY.width, () => TENAGA_TUNE.struggle, f => {
      f.state = 'flip'; f.timer = .5; f.flipV = TENAGA_TUNE.flip * .8; f.reach = undefined; f.threat = 0;
    });
  }
}
