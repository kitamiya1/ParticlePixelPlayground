// ヤドカリ（ホンヤドカリ Pagurus filholi）。2026-12-16。記録は docs/aquarium/creature-shrimp-hermit/report.md
//
// 実物（Wikipedia「ホンヤドカリ」「ヤドカリ」・千葉県立中央博物館 分館海の博物館の解説・Hazlett 1981 Annu. Rev. Ecol. Syst. の総説から）：
// - 日本の岩礁の潮だまりで最も普通のヤドカリ。甲長（頭胸甲の前の硬い盾の長さ）5〜10 mm。右の鋏が大きい（ホンヤドカリ科）
// - 柔らかい腹を巻貝の殻に入れ、腹の先の付属肢で殻の軸をつかんで背負って歩く。殻は自分では作らず、空の殻を探して住み替える
// - 殻の選び方：殻を見つけると歩脚で転がして向きを変え、鋏を殻の口に差し入れて中の広さを確かめ（調べる）、
//   良さそうなら素早く体を移す（数秒、柔らかい腹が出る）。新しい殻が合わないと、元の殻へ戻ることがある（比べる）
// - 小さすぎる殻は入れず、大きすぎる殻は重くて歩きが遅くなる。体が育つと大きな殻が要る
// - 危険を感じると殻の奥へ引っ込み、大きい方の鋏で殻の口をふさぐ。しばらくすると眼から先に出てくる
//
// 遊びへのつなぎ：
// - 殻は本編の物理の物（挟める物 snailShell。カワニナの空の殻と同じ）。プレイヤーが鋏で殻を運べば、ヤドカリに新しい殻を届けられる
// - ヤドカリは近くの空の殻を見つけると寄って調べ、今の殻より合いそうなら住み替える。見積もりは外れることがあり、試して合わなければ戻る
// - 殻の大きさで歩く速さが変わる（大きい殻は重い）。殻ごと鋏で挟むと引っ込み、運ばれる。離すと殻が落ち着いてから起き直って出てくる
// - カニが速く近づく・鋏の先が体に触れると、殻へ引っ込む（体は挟めない：柔らかい体は殻の奥）
//
// 体・地形の接触は共通の仕組み（AmphibiousMotion）。描画は部位ごとのインスタンス（AquariumRenderer.drawHermits）。
import { clamp, mulberry32 } from '../core/math';
import { AmphibiousContact, AmphibiousMotion, type AmphibiousBody, type BodySphere } from './AmphibiousMotion';
import { CREATURE_SIZE } from './AquaCreatureSize';
import { applyLayoutTo, attrOf, registerField } from './AquaField';
import type { Prop, PropSystem } from './AquaGrab';
import type { Threat } from './AquaLife';
import type { TankPopulation } from './AquaPopulation';
import { SimClock, simTier } from './AquaScale';
import { TANK, type AquariumWorld } from './AquariumWorld';

/** 調整値（開発用設定ボード）。速さは体の大きさ 1 あたり。notice・search は甲長の倍率 */
export const HERMIT_TUNE = { walk: .28, notice: 6, startle: 1.6, hide: 5, search: 14, inspect: 2.4, swap: .7, misjudge: .14, margin: .08, struggle: 0 };
/**
 * 体（甲長 1 あたり。+Z が前・原点 = 胴の中心）。clearance = 歩脚で立った胴の中心の高さ。
 * IDEAL = ちょうど良い殻の長さ（甲長の倍率。ホンヤドカリの甲長 7 mm に殻高 19 mm 前後）
 */
export const HERMIT_BODY = { half: .5, width: .45, clearance: .42, ideal: 2.7 };
const spheres: readonly BodySphere[] = [[0, 0, .2, .3], [0, -.02, .55, .18], [0, .1, -.35, .3]];
export const HERMIT_CONTACT = { clearance: HERMIT_BODY.clearance, spheres, feet: [[.5, -.4, .42], [.55, -.4, .05]] } as const;
/** 殻の口：殻の物の座標（snailShell の形。AquariumBuild：口 = (0, −0.006, 0.07)、殻頂 = −z） */
export const APERTURE: readonly [number, number, number] = [0, -.006, .07];
/** 殻の物の大きさ 1 あたりの殻の長さ（口から殻頂まで。形の z の幅 0.17 と殻の厚み） */
const SHELL_LEN = .2;
/** 背負った殻の傾き（殻頂が上・後ろ） */
export const TILT = .38;

export const HERMIT_STATES = { walk: '歩く', seek: '殻へ向かう', inspect: '殻を調べる', swap: '住み替え', try: '新しい殻を試す', hide: '殻に引っ込む', peek: '眼を出す', carried: '殻ごと運ばれる', naked: '殻を探す（裸）' };
type Mode = keyof typeof HERMIT_STATES;

export interface HermitSave {
  id: string; x: number; y: number; z: number; heading: number; state: Mode; timer: number;
  /** 背負っている殻の大きさ（殻の物の倍率。0 = 殻なし） */
  shell: number;
}
export interface Hermit extends AmphibiousBody {
  id: string; debug: boolean; clock: SimClock; state: Mode; timer: number; tx: number; tz: number;
  shell: Prop | null;
  /** 調べている・向かっている殻と、元の殻（試して合わなければ戻る） */
  target: Prop | null; prev: Prop | null; prevScore: number;
  /** 調べた殻ごとの見積もり（外れることがある）と、調べた時刻 */
  judged: Map<Prop, { score: number; at: number }>;
  /** 引っ込み 0（出ている）..1（奥）。描画が体を殻の口へ動かす */
  retract: number;
  /** 腹が見えている（住み替えの途中・殻なし） */
  bare: number;
  /** 調べる時の鋏の動き 0..1 */
  probe: number;
  /** 殻に入っている間、殻の重さに足した分（出ていく時に戻す） */
  added: number;
  home: [number, number];
  /** 次に殻を探す（秒） */
  look: number;
}
type Home = { fid: string; x: number; z: number; heading: number; size: number; spares: number };
const PROTO = 'hermit:home';

/** 殻の長さ（世界の単位） */
export const shellLength = (pr: Prop) => SHELL_LEN * pr.scale;
/** 殻の合い方（1 = ちょうど良い。小さいほど窮屈、大きいほど重い） */
export const shellFit = (h: Hermit, pr: Prop) => shellLength(pr) / (HERMIT_BODY.ideal * h.size);
/** 殻の良さ：0.78 未満は入れない（−1）。1.1 前後が最良。大きいほど重さで下がる */
export function shellScore(fit: number) {
  if (fit < .78) return -1;
  return 1 - Math.abs(Math.log(fit / 1.1)) * 2.2 - Math.max(0, fit - 1.45) * 1.2;
}
/** 殻の重さによる歩く速さの倍率 */
export const shellPace = (fit: number) => clamp(1.25 - .3 * fit * fit, .35, 1);

const _q: [number, number, number, number] = [0, 0, 0, 1];
function yawPitch(h: number, a: number, out = _q) {
  // Ry(h) · Rx(a)
  const cy = Math.cos(h / 2), sy = Math.sin(h / 2), cx = Math.cos(a / 2), sx = Math.sin(a / 2);
  out[0] = cy * sx; out[1] = sy * cx; out[2] = -sy * sx; out[3] = cy * cx;
  return out;
}
/** 物の座標 l を世界へ（q で回して p を足す） */
function toWorld(p: readonly number[], q: readonly number[], l: readonly number[], out: number[] = [0, 0, 0]) {
  const [x, y, z, w] = q, [lx, ly, lz] = l;
  const ix = w * lx + y * lz - z * ly, iy = w * ly + z * lx - x * lz, iz = w * lz + x * ly - y * lx, iw = -x * lx - y * ly - z * lz;
  out[0] = p[0] + ix * w + iw * -x + iy * -z - iz * -y;
  out[1] = p[1] + iy * w + iw * -y + iz * -x - ix * -z;
  out[2] = p[2] + iz * w + iw * -z + ix * -y - iy * -x;
  return out;
}

export class HermitLife {
  readonly animals: Hermit[] = [];
  /** ヤドカリが作った殻（予備の殻を含む。描画は AquariumRenderer.extraProps へ足す） */
  readonly shells: Prop[] = [];
  readonly motion: AmphibiousMotion;
  private rng = mulberry32(4421);
  private frame = 0;
  private time = 0;
  private shellN = 0;
  private saveTime = 0;
  readonly stats = { inspects: 0, swaps: 0, backs: 0, rejects: 0, hides: 0, carried: 0 };

  constructor(readonly world: AquariumWorld, private readonly props: PropSystem, private readonly population: TankPopulation) {
    this.motion = new AmphibiousMotion(world, HERMIT_CONTACT);
    // 標準の水槽にはいない（淡水の主水槽に合わない）。フィールドエディターの一覧の原型を「新規配置」した汽水・海水の水槽に出る
    const homes: Home[] = [{ fid: PROTO, x: 0, z: 0, heading: 0, size: 1, spares: 3 }];
    applyLayoutTo(homes, h => h.fid, (h, id) => {
      const size = h.size * CREATURE_SIZE.hermit, y = this.motion.top(h.x, h.z);
      return registerField({ id, parent: 'tank:home', localToParent: true, kind: 'hermit', label: 'ヤドカリの出現地点', cat: '生き物', adapter: 'static',
        catalogOnly: id === PROTO,
        box: { min: [h.x - 1.5 * size, y, h.z - 1.5 * size], max: [h.x + 1.5 * size, y + 1.2 * size, h.z + 1.5 * size] },
        ops: { move: [true, false, true], rot: [false, true, false], create: true, dup: true, del: true },
        attrs: [{ key: 'size', label: '体の大きさ（甲長 7 mm が 1）', kind: 'num', def: 1, min: .6, max: 1.6, step: .05 },
          { key: 'spares', label: '近くに置く空の殻の数（大きさはいろいろ）', kind: 'int', def: 3, min: 0, max: 6, step: 1 }],
        note: '汽水・海水の水槽だけに出る。背負う殻と、住み替え先の空の殻をまわりに置く。複製で個体を追加。' });
    }, (h, xf, id) => ({ ...h, x: h.x + xf.t[0], z: h.z + xf.t[2], heading: h.heading + xf.r[1] * Math.PI / 180,
      size: clamp(attrOf<number>(id, 'size', 1), .6, 1.6), spares: Math.round(clamp(attrOf<number>(id, 'spares', 3), 0, 6)) }));
    for (const h of homes) if (h.fid !== PROTO) this.spawn(h.x, h.z, h.size, h.fid, h.heading, false, 1.1, h.spares);
  }

  active(h: Hermit) { return h.debug || this.population.placed('hermit'); }

  /** 空の殻を足す（大きさ fit = ちょうど良い殻の何倍か。size = ヤドカリの体の大きさ：世界の単位の甲長） */
  addShell(x: number, z: number, size: number, fit: number, yaw = this.rng() * 6.28) {
    const scale = fit * HERMIT_BODY.ideal * size / SHELL_LEN;
    const pr = this.props.add(`hermit-shell${this.shellN++}`, 'snailShell', x, z, this.motion.top(x, z) + .3, scale, yaw);
    this.shells.push(pr);
    return pr;
  }

  spawn(x: number, z: number, size: number, id: string, heading: number, debug = true, fit = 1.1, spares = 0) {
    const s = size * CREATURE_SIZE.hermit;
    const h: Hermit = {
      id, debug, get size() { return size * CREATURE_SIZE.hermit; }, x, y: 0, z, heading, pitch: 0, phase: this.rng() * 6.28, activity: 0, held: false,
      contact: new AmphibiousContact(), clock: new SimClock(), state: 'walk', timer: 2, tx: x, tz: z,
      shell: null, target: null, prev: null, prevScore: -1, judged: new Map(), retract: 0, bare: 0, probe: 0, added: 0, home: [x, z], look: 3 + this.rng() * 3,
    };
    if (!this.place(h, x, z) && !this.motion.recover(h, (px, pz) => this.place(h, px, pz))) return null;
    this.animals.push(h);
    if (fit > 0) this.enter(h, this.addShell(h.x, h.z, s, fit));
    else h.state = 'naked';
    // 予備の空の殻：小さすぎる・少し小さい・ちょうど良い・大きい・大きすぎる…を、まわりの 2〜4 甲長に
    const fits = [.72, 1.25, .92, 1.6, 1.05, 1.95];
    for (let i = 0; i < spares; i++) {
      const a = heading + (i + .5) * 2.1 + this.rng() * .4, d = (2.5 + 1.5 * this.rng()) * s * 1.6;
      this.addShell(h.x + Math.sin(a) * d, h.z + Math.cos(a) * d, s, fits[i % fits.length]);
    }
    this.carry(h, 0);
    return h;
  }

  /** 個体とその殻・まわりの予備の殻を消す（開発用の生成の後片付け） */
  remove(h: Hermit, withShells = true) {
    const i = this.animals.indexOf(h);
    if (i >= 0) this.animals.splice(i, 1);
    if (h.shell) this.leave(h);
    if (!withShells) return;
    for (const pr of [...this.shells]) {
      if (this.animals.some(o => o.shell === pr)) continue;
      if (Math.hypot(pr.p[0] - h.home[0], pr.p[2] - h.home[1]) > 8 * h.size) continue;
      this.props.remove(pr);
      this.shells.splice(this.shells.indexOf(pr), 1);
    }
  }

  place(h: Hermit, x: number, z: number) {
    const y = this.motion.placement(h, x, z);
    if (y === undefined || y > TANK.waterY - .3 * h.size) return false;
    Object.assign(h, { x, y, z, pitch: 0, contact: new AmphibiousContact(), tx: x, tz: z });
    return true;
  }

  resize() { for (const h of this.animals) if (h.state !== 'carried' && !this.motion.fits(h, h.x, h.y, h.z, h.heading, h.pitch)) this.motion.recover(h, (x, z) => this.place(h, x, z)); }

  snapshot(): HermitSave[] {
    return this.animals.filter(h => !h.debug).map(({ id, x, y, z, heading, state, timer, shell }) =>
      ({ id, x, y, z, heading, state: state === 'carried' || state === 'swap' || state === 'inspect' || state === 'try' ? 'walk' : state, timer, shell: shell?.scale ?? 0 }));
  }
  restore(rows: readonly HermitSave[] | undefined) {
    const byId = new Map((rows ?? []).map(r => [r.id, r]));
    for (const h of this.animals) {
      const r = byId.get(h.id);
      if (!r) continue;
      if (this.motion.canRestore(h, { ...r, pitch: 0 })) Object.assign(h, { x: r.x, y: r.y, z: r.z, heading: r.heading, state: r.state, timer: r.timer, contact: new AmphibiousContact() });
      else this.motion.recover(h, (x, z) => this.place(h, x, z));
      // 背負っていた殻の大きさを戻す（今の殻と違えば、今の殻を予備に回して、同じ大きさの殻へ入れ替える）
      if (r.shell > 0 && h.shell && Math.abs(h.shell.scale - r.shell) > 1e-3) {
        const old = h.shell;
        this.leave(h);
        this.enter(h, this.addShell(h.x, h.z, h.size, r.shell * SHELL_LEN / (HERMIT_BODY.ideal * h.size)));
        old.p[0] += Math.sin(h.heading) * 2 * h.size;
      } else if (r.shell <= 0 && h.shell) { this.leave(h); h.state = 'naked'; }
      this.carry(h, 0);
    }
  }

  /** 殻に入る：殻を物理から外して背負う（重さにヤドカリの分を足す） */
  private enter(h: Hermit, pr: Prop) {
    h.shell = pr;
    pr.carrier = h;
    h.added = pr.baseMass * .6;
    pr.setBaseMass(pr.baseMass + h.added);
    pr.awake = false;
  }
  /** 殻を出る：殻は物理の物に戻る（空の殻） */
  private leave(h: Hermit) {
    const pr = h.shell;
    if (!pr) return;
    pr.carrier = null;
    pr.setBaseMass(pr.baseMass - h.added);
    h.added = 0;
    pr.v[0] = pr.v[1] = pr.v[2] = 0;
    pr.wake();
    h.shell = null;
  }
  /** 空いている殻か（ほかのヤドカリが背負っていない・調べている最中でない） */
  private free(pr: Prop, me: Hermit) {
    return !pr.carrier && !this.animals.some(o => o !== me && o.target === pr);
  }

  /** 殻の口（世界の座標）と、口から外へ向かう水平の向き */
  aperture(pr: Prop): [number, number, number, number] {
    const a = toWorld(pr.p, pr.q, APERTURE.map(v => v * pr.scale));
    const tip = toWorld(pr.p, pr.q, [0, 0, 1]);
    return [a[0], a[1], a[2], Math.atan2(tip[0] - pr.p[0], tip[2] - pr.p[2])];
  }

  /** 背負った殻を体の後ろへ置く（殻の口 = 胴の後ろの端。殻頂は後ろ上へ TILT） */
  private carry(h: Hermit, dt: number) {
    const pr = h.shell;
    if (!pr || pr.carrier !== h || pr.held) return;
    const q = yawPitch(h.heading, TILT - h.pitch * .5 + (h.state === 'hide' ? .12 : 0));
    const back = -.22 * h.size;
    const ax = h.x + Math.sin(h.heading) * back, az = h.z + Math.cos(h.heading) * back, ay = h.y + .02 * h.size;
    const off = toWorld([0, 0, 0], q, APERTURE.map(v => v * pr.scale));
    pr.q.splice(0, 4, q[0], q[1], q[2], q[3]);
    pr.p.splice(0, 3, ax - off[0], ay - off[1], az - off[2]);
    pr.v[0] = pr.v[1] = pr.v[2] = 0;
    pr.w[0] = pr.w[1] = pr.w[2] = 0;
    pr.awake = false;
    // 殻の下側が底へもぐらないように（大きな殻は胴を持ち上げる：体の高さは殻の太さで決まる）
    const r = pr.semi[0];
    const floor = this.world.surfaceBelow(pr.p[0], pr.p[1] + r, pr.p[2]);
    if (pr.p[1] - r * .8 < floor) pr.p[1] = floor + r * .8;
    void dt;
  }

  /** 殻の中にいる時：殻の姿勢から体の位置を決める（運ばれる・転がる殻に乗っている） */
  private ride(h: Hermit) {
    const pr = h.shell!;
    const [ax, ay, az, yaw] = this.aperture(pr);
    h.x = ax + Math.sin(yaw) * .22 * h.size; h.y = ay; h.z = az + Math.cos(yaw) * .22 * h.size;
    h.heading = yaw; h.pitch = 0;
    h.contact.planted = false;
  }

  /** 調べた殻の良さ：一度調べた殻は覚えた見積もり（30 秒で忘れる）、まだなら見た目からの見積もり（外れることがある） */
  private judge(h: Hermit, pr: Prop) {
    const j = h.judged.get(pr);
    if (j && this.time - j.at < 30) return j.score;
    return shellScore(shellFit(h, pr) * (1 + (this.rng() * 2 - 1) * HERMIT_TUNE.misjudge));
  }

  private findShell(h: Hermit) {
    const cur = h.shell ? shellScore(shellFit(h, h.shell)) : -2;
    let best: Prop | null = null, bestS = cur + HERMIT_TUNE.margin;
    const R = HERMIT_TUNE.search * h.size;
    for (const pr of this.props.props) {
      if (pr.kind !== 'snailShell' || pr === h.shell || pr.held || !this.free(pr, h)) continue;
      const d = Math.hypot(pr.p[0] - h.x, pr.p[2] - h.z);
      if (d > R || Math.abs(pr.p[1] - h.y) > 3 * h.size) continue;
      const j = h.judged.get(pr);
      if (j && this.time - j.at < 30 && j.score <= bestS) continue;
      // 遠い殻ほど少し割り引く（近くで済むなら近くへ）
      const s = shellScore(shellFit(h, pr)) - d / R * .1;
      if (s > bestS) { best = pr; bestS = s; }
    }
    return best;
  }

  update(dt: number, threat: Threat, tips: readonly (readonly number[])[]) {
    this.frame++;
    this.time += dt;
    for (const [i, h] of this.animals.entries()) {
      if (!this.active(h)) continue;
      const dist = Math.hypot(h.x - threat.x, h.y - threat.y, h.z - threat.z);
      const t = h.clock.step(dt, simTier(dist, h.state === 'carried' || h.state === 'swap'), i, this.frame);
      if (!t) continue;
      h.timer -= t; h.look -= t;
      const s = h.size;
      // ---- 殻ごと挟まれた・殻が転がっている：引っ込んで殻に乗る
      const pr = h.shell;
      if (pr && (pr.held || pr.carrier !== h || h.state === 'carried')) {
        if (h.state !== 'carried') { h.state = 'carried'; this.stats.carried++; h.target = null; }
        if (pr.carrier === h && pr.held) { pr.carrier = null; pr.wake(); }
        h.retract = Math.min(1, h.retract + t * 6);
        this.ride(h);
        // 鋏が離して殻が落ち着いたら、少し待ってから起き直る（殻の口を下へ・歩く向きへ）
        const still = !pr.held && (!pr.awake || Math.hypot(pr.v[0], pr.v[1], pr.v[2]) < .05);
        if (!still) { h.timer = 1.5 + this.rng() * 1.5; continue; }
        if (h.timer > 0) continue;
        if (this.place(h, h.x, h.z) || this.motion.recover(h, (x, z) => this.place(h, x, z))) {
          pr.carrier = h; h.state = 'peek'; h.timer = 1.2; this.carry(h, t);
        } else h.timer = 1;
        continue;
      }
      // ---- 危険：カニが速く寄る・鋏の先が体に触れる → 引っ込む
      const head = [h.x + Math.sin(h.heading) * .3 * s, h.y, h.z + Math.cos(h.heading) * .3 * s];
      const touched = tips.some(p => Math.hypot(p[0] - head[0], p[1] - head[1], p[2] - head[2]) < .55 * s);
      const rushed = dist < HERMIT_TUNE.notice * s + (threat.radius ?? .3) && (threat.speed ?? 0) > HERMIT_TUNE.startle;
      if (h.shell && (touched || rushed) && h.state !== 'hide' && h.state !== 'swap') {
        if (h.state === 'inspect' || h.state === 'seek') h.target = null;
        h.state = 'hide'; h.timer = HERMIT_TUNE.hide * (.7 + .6 * this.rng()); this.stats.hides++;
      } else if (h.state === 'hide' && (touched || rushed)) h.timer = Math.max(h.timer, 2);
      if (!h.shell && (touched || rushed) && h.state !== 'swap') {
        // 殻の無い時は引っ込めない：カニから離れる向きへ急ぐ
        const a = Math.atan2(h.x - threat.x, h.z - threat.z);
        h.tx = h.x + Math.sin(a) * 4 * s; h.tz = h.z + Math.cos(a) * 4 * s;
      }
      // ---- 状態ごと
      let speed = 0;
      const fit = h.shell ? shellFit(h, h.shell) : 1;
      const pace = HERMIT_TUNE.walk * (h.shell ? shellPace(fit) : 1.4);
      h.probe = Math.max(0, h.probe - t * 2);
      switch (h.state) {
        case 'hide':
          if (h.timer <= 0) { h.state = 'peek'; h.timer = 1.2 + this.rng(); }
          break;
        case 'peek':
          if (h.timer <= 0) { h.state = 'walk'; h.timer = 0; }
          break;
        case 'walk':
        case 'naked': {
          if (h.timer <= 0) {
            // 住みかのまわりをゆっくり歩き回る（底の藻・有機物をついばむ：歩いては止まる）
            const a = this.rng() * 6.28, d = (1 + 3 * this.rng()) * s * 2;
            const hx = h.home[0] - h.x, hz = h.home[1] - h.z, far = Math.hypot(hx, hz) > 10 * s;
            h.tx = far ? h.home[0] : h.x + Math.sin(a) * d; h.tz = far ? h.home[1] : h.z + Math.cos(a) * d;
            h.timer = 2 + 4 * this.rng();
          }
          speed = Math.hypot(h.tx - h.x, h.tz - h.z) > .2 * s && h.timer > 1 ? pace : 0;
          if (h.look <= 0 || (!h.shell && h.look <= 3)) {
            h.look = h.shell ? 4 + 4 * this.rng() : .8;
            const target = this.findShell(h);
            if (target) { h.target = target; h.state = 'seek'; h.timer = 20; }
          }
          break;
        }
        case 'seek': {
          const T = h.target;
          if (!T || T.held || !this.free(T, h) || h.timer <= 0) { h.target = null; h.state = h.shell ? 'walk' : 'naked'; h.timer = 0; break; }
          // 殻の口の前へ回り込む
          const [ax, , az, yaw] = this.aperture(T);
          const fx = ax + Math.sin(yaw) * .7 * s, fz = az + Math.cos(yaw) * .7 * s;
          h.tx = fx; h.tz = fz; speed = pace;
          if (Math.hypot(fx - h.x, fz - h.z) < .35 * s || (Math.hypot(ax - h.x, az - h.z) < .9 * s)) {
            h.state = h.prev === T ? 'swap' : 'inspect';
            h.timer = h.state === 'swap' ? HERMIT_TUNE.swap : HERMIT_TUNE.inspect;
            if (h.state === 'inspect') this.stats.inspects++;
          }
          break;
        }
        case 'inspect': {
          const T = h.target;
          if (!T || T.held || !this.free(T, h)) { h.target = null; h.state = h.shell ? 'walk' : 'naked'; break; }
          // 殻の口へ向き直り、歩脚で殻を少し転がして（向きを変えて）、鋏を口に差し入れる
          const [ax, , az] = this.aperture(T);
          const aim = Math.atan2(ax - h.x, az - h.z), turn = Math.atan2(Math.sin(aim - h.heading), Math.cos(aim - h.heading));
          const nh = h.heading + clamp(turn, -3 * t, 3 * t);
          if (this.motion.fits(h, h.x, h.y, h.z, nh, h.pitch)) h.heading = nh;
          h.probe = 1;
          if (h.timer > HERMIT_TUNE.inspect * .5 && !T.awake) {
            // 殻を少し揺する（物理の物として起こす：殻の口が上・下を向き直る）
            T.w[1] += (this.rng() - .5) * 6 * t; T.v[0] += Math.sin(aim) * -.2 * t; T.v[2] += Math.cos(aim) * -.2 * t;
            T.wake();
          }
          if (h.timer <= 0) {
            const est = this.judge(h, T);
            h.judged.set(T, { score: est, at: this.time });
            const cur = h.shell ? this.judge(h, h.shell) : -2;
            if (est >= 0 && est > cur + HERMIT_TUNE.margin * .5) { h.state = 'swap'; h.timer = HERMIT_TUNE.swap; }
            else { h.target = null; h.state = h.shell ? 'walk' : 'naked'; h.timer = 0; this.stats.rejects++; }
          }
          break;
        }
        case 'swap': {
          // 素早く体を移す：古い殻を出て（腹が見える）、新しい殻の口へ腹から入る
          const T = h.target;
          if (!T || T.held || !this.free(T, h)) { h.target = null; h.bare = 0; h.state = h.shell ? 'walk' : 'naked'; break; }
          h.bare = 1;
          if (h.timer > 0) break;
          const old = h.shell, oldScore = old ? shellScore(shellFit(h, old)) : -2;
          if (old) this.leave(h);
          const [ax, , az, yaw] = this.aperture(T);
          if (!this.place(h, ax + Math.sin(yaw) * .2 * s, az + Math.cos(yaw) * .2 * s)) this.place(h, h.x, h.z);
          h.heading = yaw;
          this.enter(h, T);
          this.stats.swaps++;
          h.bare = 0;
          // 元の殻へ戻ってきた：試しは終わり
          if (h.prev === T) { h.prev = null; h.prevScore = -1; h.state = 'walk'; h.timer = 1; h.target = null; break; }
          h.prev = old; h.prevScore = oldScore;
          h.target = null; h.state = 'try'; h.timer = 3;
          break;
        }
        case 'try': {
          // 入ってみて分かる本当の合い方。元の殻の方が良く、まだ近くにあれば戻る
          if (h.timer > 0) break;
          const real = h.shell ? shellScore(shellFit(h, h.shell)) : -2;
          if (h.shell) h.judged.set(h.shell, { score: real, at: this.time });
          const P = h.prev;
          if (P && h.prevScore > real + .03 && !P.held && this.free(P, h) && Math.hypot(P.p[0] - h.x, P.p[2] - h.z) < 6 * s) {
            h.target = P; h.state = 'seek'; h.timer = 15; this.stats.backs++;
          } else { h.prev = null; h.state = 'walk'; h.timer = 0; }
          break;
        }
      }
      // ---- 引っ込み・腹の見え方・動く
      const inShell = h.state === 'hide' ? 1 : h.state === 'peek' ? clamp(h.timer / 1.2, 0, 1) * .7 : 0;
      h.retract += (inShell - h.retract) * Math.min(1, t * (inShell > h.retract ? 10 : 2.5));
      if (!h.shell) h.bare = 1;
      else if (h.state !== 'swap') h.bare = Math.max(0, h.bare - t * 4);
      h.activity = speed ? -.6 : 0;
      h.phase = (h.phase + t * (speed ? 9 : .6)) % (Math.PI * 2);
      this.motion.move(h, t, h.tx, h.tz, speed);
      if (speed && h.contact.recovery.watch(h, t, true, .03 * s, false)) {
        if (h.state === 'seek') { h.target && h.judged.set(h.target, { score: -1, at: this.time }); h.target = null; h.state = h.shell ? 'walk' : 'naked'; }
        h.timer = 0;
      }
      this.carry(h, t);
    }
    this.saveTime += dt;
    if (this.saveTime < 8) return false;
    this.saveTime = 0;
    return this.animals.some(h => !h.debug && this.active(h));
  }
}
