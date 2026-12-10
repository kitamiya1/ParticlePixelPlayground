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

export class TankCurrents {
  readonly sources = new Map<string, CurrentSource>();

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
    return this.live > 0;
  }

  /** (x, y, z) の流れ（m/秒）を out へ（[vx, vy, vz]）。返り値 = out */
  currentAt(x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
    out[0] = out[1] = out[2] = 0;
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
