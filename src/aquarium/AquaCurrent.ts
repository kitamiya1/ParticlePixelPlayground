// 局所的な水流（2026-12-04）：設備・自然の流れが「ここで、この向きへ、この速さで水が流れている」を登録する共通の仕組み。
// 使う側：
// - 通常の砂（AquaSand.SandFlow）：底のそばの流れが強ければ、通常の砂山を流れる向きへ運ぶ（restStep の push）
// - 砂煙・濁り（AquaSiltFx）：漂う粒・濁りが流れに乗る。流れが底を強く洗う所では、底砂がある範囲で砂煙が続けて上がる（stirRate）
// - 落ちている砂の粒（SandFlow.packets）：流れに流される
// 登録する側：滝の着水点（main が毎フレーム、ポンプの電源・水量に合わせて speed を更新）。今後のエアレーション（上昇流が水面・底で広がる）・
// ポンプの吐出口なども setCurrent を呼ぶだけでよい（流体の計算はしない：形の決まった流れの足し合わせ）。

/** 流れの形：'radial' = 中心から外へ広がる（着水点・上昇流の足もと）＋ dir へ片寄る、'jet' = dir の向きへまっすぐ（吐出口） */
export type CurrentShape = 'radial' | 'jet';

export interface CurrentSource {
  id: string;
  /** 流れの中心（底に当たる所なら底の高さ） */
  x: number; y: number; z: number;
  /** 片寄る向き・吹く向き（単位） */
  dir: [number, number, number];
  /** 中心での流れの速さ（m/秒。0 = 止まっている） */
  speed: number;
  /** 届く半径（m。外へ行くほど弱い） */
  radius: number;
  /** 高さの方向に届く範囲（m。中心の y からこの範囲） */
  height: number;
  shape: CurrentShape;
  /** 底砂を巻き上げる強さの倍率（0 = 巻き上げない。AquaSiltFx が継続的な砂煙に使う） */
  stir: number;
  /** 上向きの流れ（エアレーションの上昇流など。m/秒） */
  up?: number;
}

/**
 * 乱れ（2026-12-13）：細かく揺らぐ流れの波（向きのそろった平面波の足し合わせ。それぞれ進む向きと直角に揺れるので、水が湧いたり消えたりしない）。
 * 生き物の体を揺らすだけ（flowAt）。砂・濁り・泡の動き（currentAt）には足さない。波長は 0.5〜4 m（小魚の体長の約 1.3〜10 倍）。
 */
const TURB = (() => {
  let seed = 20261213;
  const r = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = 7, out: { k: number[]; a: number[]; w: number; ph: number; eT: number; eP: number }[] = [];
  for (let i = 0; i < n; i++) {
    const lam = 0.5 * 8 ** (i / (n - 1));
    let kx = r() * 2 - 1, ky = (r() * 2 - 1) * 0.5, kz = r() * 2 - 1;
    const kl = Math.hypot(kx, ky, kz) || 1;
    kx /= kl; ky /= kl; kz /= kl;
    let ax = r() * 2 - 1, ay = (r() * 2 - 1) * 0.6, az = r() * 2 - 1;
    const d = ax * kx + ay * ky + az * kz;
    ax -= d * kx; ay -= d * ky; az -= d * kz;
    const al = Math.hypot(ax, ay, az) || 1, big = Math.cbrt(lam / 1.5);
    const g = (2 * Math.PI) / lam;
    out.push({ k: [kx * g, ky * g, kz * g], a: [ax / al * big, ay / al * big, az / al * big], w: (2 * Math.PI) / (2.5 + 6 * r()), ph: r() * Math.PI * 2, eT: 7 + 12 * r(), eP: r() * Math.PI * 2 });
  }
  let e = 0;
  for (const m of out) e += (m.a[0] ** 2 + m.a[1] ** 2 + m.a[2] ** 2) * 0.5;
  const s = 1 / Math.sqrt(e / 3);
  for (const m of out) for (let j = 0; j < 3; j++) m.a[j] *= s;
  return out;
})();
/** 局所の流れ（吐出口・泡の柱など）が作る乱れの強さ（流れの速さに対する割合） */
const TURB_LOCAL = 0.35;

export class TankCurrents {
  readonly sources = new Map<string, CurrentSource>();
  /**
   * 水槽全体の流れ（比較ページの水流の設定。本編は今のところ 0）：speed（m/秒）・dir（向き。(sin dir, 0, cos dir) へ流れる）・
   * turb（乱れの強さ m/秒。生き物の体だけを揺らす）
   */
  readonly ambient = { speed: 0, dir: 0, turb: 0 };

  /** 動いている流れの数（speed > 0。setCurrent / removeCurrent で数え直す） */
  private live = 0;
  private recount() {
    this.live = 0;
    for (const s of this.sources.values()) if (s.speed > 0.001) this.live++;
  }

  setCurrent(s: CurrentSource) {
    const prev = this.sources.get(s.id);
    this.sources.set(s.id, s);
    if (!prev || (prev.speed > 0.001) !== (s.speed > 0.001)) this.recount();
  }

  removeCurrent(id: string) {
    if (this.sources.delete(id)) this.recount();
  }

  /** どこかで水が動いているか（無ければ currentAt を呼ばなくてよい：物・生き物・泡の処理を省く） */
  anyCurrent(): boolean {
    return this.live > 0 || this.ambient.speed > 0.001;
  }

  /** 生き物の体に当たる水の動き（流れか乱れ）がどこかにあるか */
  anyFlow(): boolean {
    return this.anyCurrent() || this.ambient.turb > 0.001;
  }

  /**
   * 生き物の体に当たる流れ（m/秒）：currentAt に、細かな乱れを足したもの（t = 時刻・秒）。乱れの強さ = 水槽全体の乱れ ＋ その場の流れの速さ × TURB_LOCAL。
   * 乱れの波は水槽全体の流れに乗って流れていく。
   */
  flowAt(x: number, y: number, z: number, t: number, out: number[] = [0, 0, 0]): number[] {
    this.currentAt(x, y, z, out);
    const ms = this.ambient.speed, mx = Math.sin(this.ambient.dir) * ms, mz = Math.cos(this.ambient.dir) * ms;
    // 比較用の一様流は「乱れなし」なら一様のまま。吐出口などの局所流だけ乱れを生む。
    const A = this.ambient.turb + TURB_LOCAL * Math.hypot(out[0] - mx, out[1], out[2] - mz);
    if (A < 1e-4) return out;
    const px = x - mx * t, pz = z - mz * t;
    const swell = 0.6 + 0.25 * Math.sin(t * 0.083 + 1.1) + 0.15 * Math.sin(t * 0.191 + 0.3);
    for (const m of TURB) {
      const env = 0.5 + 0.5 * Math.sin((t * 2 * Math.PI) / m.eT + m.eP);
      const v = Math.sin(m.k[0] * px + m.k[1] * y + m.k[2] * pz - m.w * t + m.ph) * A * swell * (0.3 + 0.7 * env * env);
      out[0] += m.a[0] * v; out[1] += m.a[1] * v; out[2] += m.a[2] * v;
    }
    return out;
  }

  /** (x, y, z) の流れ（m/秒）を out へ（[vx, vy, vz]）。返り値 = out */
  currentAt(x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
    const am = this.ambient.speed;
    out[0] = am > 0.001 ? Math.sin(this.ambient.dir) * am : 0;
    out[1] = 0;
    out[2] = am > 0.001 ? Math.cos(this.ambient.dir) * am : 0;
    for (const s of this.sources.values()) {
      if (s.speed <= 0.001) continue;
      const dx = x - s.x, dy = y - s.y, dz = z - s.z;
      if (Math.abs(dy) > s.height) continue;
      const dh = Math.hypot(dx, dz);
      if (dh >= s.radius) continue;
      const fr = (1 - dh / s.radius) ** 2, ay = Math.abs(dy) / s.height;
      const f = fr * (1 - ay);
      const v = s.speed * f;
      // 上向きの流れ（泡の柱）は高さの方向にほぼ一様（端だけ弱まる）
      const fu = s.up ? s.up * fr * (1 - ay * ay * ay) : 0;
      if (s.shape === 'radial') {
        // 中心のすぐそばは向きが定まらないので、片寄る向きを強める
        const k = Math.min(1, dh / 0.25);
        const ux = dh > 1e-4 ? dx / dh : 0, uz = dh > 1e-4 ? dz / dh : 0;
        out[0] += v * (ux * k * 0.75 + s.dir[0] * 0.45);
        out[2] += v * (uz * k * 0.75 + s.dir[2] * 0.45);
        out[1] += v * 0.15 + fu;
      } else {
        out[0] += v * s.dir[0];
        out[1] += v * s.dir[1] + fu;
        out[2] += v * s.dir[2];
      }
    }
    return out;
  }
}

export const homeCurrents = new TankCurrents();
export const CURRENTS = homeCurrents.sources;
export const setCurrent = homeCurrents.setCurrent.bind(homeCurrents);
export const removeCurrent = homeCurrents.removeCurrent.bind(homeCurrents);
export const anyCurrent = homeCurrents.anyCurrent.bind(homeCurrents);
export const currentAt = homeCurrents.currentAt.bind(homeCurrents);
