// 底質の攪拌・砂煙り（2026-12-04）：底砂・泥を乱す出来事を 1 つの形で受け取る共通の仕組み（ゲームロジック側。Three.js に依存しない）。
//
// 呼ぶ側は stir(種類, x, y, z, 強さ, 追加の情報) を呼ぶだけ。描画（AquaSiltFx）が毎フレーム受け取り：
// - 発生した所の真下の面が砂・土（泥）で、底から近いときだけ出す（岩・ガラス・流木の上、泳いでいるだけの所からは出ない）
// - 砂粒（重力・水の抵抗で沈む。底の色）と、細かい砂・泥の濁り（ふわっと広がって薄くなる）を、強さ・底との接し方に応じた量で出す
// - 濁り・粒は局所的な水流（AquaCurrent）に流される
// 砂煙りは演出だけ：地形の砂の量には数えない。地形を動かす処理（掘る・盛る・崩れる・流れる：AquaSand）とは別（terrain = 地形が動いた出来事か、の印）。
//
// 新しい生き物・設備：STIR_KINDS に行動の種類（強さ・範囲・量・濁りの割合）を足して stir を呼ぶ。動きから自動で出すなら StirMotion.check に
// 毎フレームの位置と速さを渡す（急な加速・着地・底のそばで暴れる・物を引きずる）。

/** 底質（auto = 発生した所の面の材質から決める） */
export type Substrate = 'sand' | 'soil' | 'mud';

/** 攪拌の種類（強さ・広がり・量の基準） */
export interface StirKind {
  label: string;
  /** 範囲（m） */
  radius: number;
  /** 粒・濁りの量の倍率 */
  amount: number;
  /** 濁り（細かい砂・泥）の割合（0 = 粒だけ・1 = 濁りだけ） */
  cloud: number;
  /** 舞い上がる初めの速さ（m/秒） */
  up: number;
}

export const STIR_KINDS = {
  crabDig: { label: 'カニ：掘る', radius: 0.25, amount: 1, cloud: 0.5, up: 0.9 },
  crabFill: { label: 'カニ：盛る', radius: 0.25, amount: 0.6, cloud: 0.45, up: 0.4 },
  crabLand: { label: 'カニ：着地', radius: 0.35, amount: 1, cloud: 0.55, up: 0.6 },
  crabKick: { label: 'カニ：蹴る・急な加速', radius: 0.25, amount: 0.7, cloud: 0.5, up: 0.7 },
  collapse: { label: '砂山の崩落', radius: 0.35, amount: 0.9, cloud: 0.6, up: 0.35 },
  slide: { label: '砂が斜面を流れる', radius: 0.2, amount: 0.35, cloud: 0.5, up: 0.2 },
  sandLand: { label: '落ちてきた砂が積もる', radius: 0.25, amount: 0.7, cloud: 0.6, up: 0.3 },
  fall: { label: '滝の着水点', radius: 0.6, amount: 0.8, cloud: 0.7, up: 0.8 },
  current: { label: '強い水流が底を洗う', radius: 0.5, amount: 0.6, cloud: 0.75, up: 0.35 },
  creatureKick: { label: '生き物：底を蹴る・急に動く', radius: 0.25, amount: 0.6, cloud: 0.55, up: 0.5 },
  creatureThrash: { label: '生き物：底のそばで暴れる・逃げる', radius: 0.4, amount: 1, cloud: 0.6, up: 0.6 },
  creatureBurrow: { label: '生き物：砂にもぐる・出る', radius: 0.25, amount: 0.8, cloud: 0.55, up: 0.5 },
  forage: { label: '生き物：餌を探して砂を乱す', radius: 0.2, amount: 0.35, cloud: 0.7, up: 0.25 },
  objectDrop: { label: '物が底へ落ちる', radius: 0.35, amount: 1, cloud: 0.55, up: 0.6 },
  objectDrag: { label: '物を引きずる・動かす', radius: 0.25, amount: 0.45, cloud: 0.6, up: 0.3 },
  test: { label: '開発用：試す', radius: 0.4, amount: 1, cloud: 0.55, up: 0.6 },
  // 今後の生き物（ドジョウ・ナマズなど）：stir('loachBurrow', ...) のように使う
  loachBurrow: { label: 'ドジョウ：砂にもぐる', radius: 0.25, amount: 0.9, cloud: 0.6, up: 0.5 },
  loachWiggle: { label: 'ドジョウ：底で体をくねらせる', radius: 0.3, amount: 0.6, cloud: 0.6, up: 0.4 },
  catfishThrash: { label: 'ナマズ：底で暴れる', radius: 0.6, amount: 1.4, cloud: 0.65, up: 0.7 },
  catfishTurn: { label: 'ナマズ：急旋回・急加速', radius: 0.45, amount: 1, cloud: 0.6, up: 0.5 },
} satisfies Record<string, StirKind>;

export type StirKindId = keyof typeof STIR_KINDS;

/** 1 回の攪拌 */
export interface StirEvent {
  kind: StirKindId;
  x: number; y: number; z: number;
  /** 強さ（0..1.5 くらい。軽く触れた 0.2・通常の掘削 0.6・激しい衝突 1.2） */
  power: number;
  /** 発生した向き（舞い上がる向きに片寄る。無ければ上へ） */
  dir?: readonly number[];
  /** 範囲（m。無ければ種類の値） */
  radius?: number;
  /** 量の倍率 */
  amount?: number;
  substrate?: Substrate | 'auto';
  /** 継続時間（秒。0 = 1 回だけ。続く間は少しずつ出す） */
  duration?: number;
  /** 予約項目。現在の描画は AquaCurrent.currentAt の局所水流を読む */
  flow?: readonly number[];
  /** 地形の砂が動いた出来事か（掘る・盛る・崩れる。砂煙り自体は砂の量に数えない） */
  terrain?: boolean;
}

/** 砂煙り・濁りの調整（開発用設定ボード「砂煙り・濁り」） */
export const STIR_TUNE = {
  /**
   * 0 ディザ / 1 半透明 / 2 微粒子 / 3 床沿い / 4 局所フォグ / 5 複合。既定は柔らかい半透明（実機レビュー 2026-12-14：
   * ディザの粒が粗く見えた。ディザは開発用設定ボード・比較で選べる）
   */
  method: 1,
  opacity: 1,
  cloudSize: 1,
  /** 出す（1）・出さない（0） */
  on: 1,
  /** 量の倍率 */
  amount: 1,
  /** これより弱い攪拌は出さない（強さ） */
  threshold: 0.08,
  /** 砂粒の大きさの倍率 */
  grainSize: 1,
  /** 舞い上がる初めの速さの倍率 */
  speed: 1,
  /** 沈む速さの倍率 */
  settle: 1,
  /** 濁りの広がる速さの倍率 */
  spread: 1,
  /** 濁りの濃さ（0..1） */
  density: 0.7,
  /** 消えるまでの時間の倍率 */
  life: 1,
  /** 底の色を水の色へ寄せる割合（濁りの色） */
  tint: 0.18,
  /** 水流への追従（0 = 流されない・1 = 流れと同じ速さ） */
  follow: 0.8,
  /** 粒の最大数・濁りの最大数 */
  maxGrains: 500,
  maxClouds: 140,
  /** 品質（1 = 全部・0.5 = 半分の量。遠く（farDist より先）は自動で減らす） */
  quality: 1,
  farDist: 10,
};

/** 統計（開発用設定ボード・自動検証） */
export const STIR_STATS = { events: 0, shown: 0, noSubstrate: 0, far: 0, weak: 0, grains: 0, clouds: 0, lastMs: 0, maxMs: 0, byKind: {} as Record<string, number> };

/** まだ描画側が受け取っていない攪拌（上限を越えた分は古い物から捨てる） */
export const stirQueue: StirEvent[] = [];

export function stir(kind: StirKindId, x: number, y: number, z: number, power: number, opt: Partial<Omit<StirEvent, 'kind' | 'x' | 'y' | 'z' | 'power'>> = {}) {
  if (!STIR_TUNE.on || !Number.isFinite(x + y + z + power)) return;
  STIR_STATS.events++;
  STIR_STATS.byKind[kind] = (STIR_STATS.byKind[kind] ?? 0) + 1;
  if (power < STIR_TUNE.threshold) {
    STIR_STATS.weak++;
    return;
  }
  if (stirQueue.length >= 64) stirQueue.shift();
  stirQueue.push({ kind, x, y, z, power, ...opt });
  for (const watch of stirWatchers) watch(kind, x, y, z, power);
}

/** 攪拌を知りたい側（舞った粒に寄る魚：AquaLife.stirred）。描画の砂煙りとは別に、起きた時に呼ぶ */
export const stirWatchers: ((kind: StirKindId, x: number, y: number, z: number, power: number) => void)[] = [];

/** StirMotion.check の追加の情報 */
export interface MotionOpts {
  /** 急な加速・着地のときの種類（既定 creatureKick） */
  kind?: StirKindId;
  /** 速く動き続けるときの種類（既定 creatureThrash） */
  thrash?: StirKindId;
  /** 着地の種類（既定 objectDrop。null = 着地は見ない：カニは CrabController が着地の出来事から出す） */
  land?: StirKindId | null;
  /** 着地とみなす落ちる速さ（m/秒。既定 1.2） */
  landSpeed?: number;
  /** 体の大きさの倍率（量・範囲に掛ける） */
  scale?: number;
  /** 底に触れている（物：接地。分からなければ undefined = 描画側が底からの高さで決める） */
  contact?: boolean;
  /** 体の下の端の高さのずれ（位置 y − この値 = 底に触れる所） */
  foot?: number;
  /** 暴れているとみなす速さ（m/秒） */
  thrashSpeed?: number;
  /** 急な加速とみなす加速度（m/秒²） */
  kickAccel?: number;
}

/**
 * 動きから攪拌を出す（生き物・物・カニ：毎フレーム key ごとに位置と速さを渡すだけ）。
 * - 着地：下向きに速く動いていたのが止まった（強さ = 落ちる速さ）
 * - 蹴る・急な加速：水平の加速度が kickAccel を越えた
 * - 暴れる・逃げる・引きずる：thrashSpeed より速く動き続けている（0.25 秒ごと）
 * 底から遠い・底が砂でない所では、描画側が出さない（ここでは底の材質を調べない）
 */
export class StirMotion {
  private readonly prev = new Map<unknown, { vx: number; vy: number; vz: number; cool: number; seen: number }>();
  private readonly pos = new Map<unknown, [number, number, number]>();
  private frame = 0;

  /** 毎フレームの初めに 1 回（見なくなった key を忘れる） */
  begin() {
    this.frame++;
    if (this.frame % 120 === 0) for (const [k, v] of this.prev) if (this.frame - v.seen > 120) {
      this.prev.delete(k);
      this.pos.delete(k);
    }
  }

  check(key: unknown, x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number, o: MotionOpts = {}) {
    if (dt <= 0) return;
    let s = this.prev.get(key);
    if (!s) {
      this.prev.set(key, (s = { vx, vy, vz, cool: 0.3, seen: this.frame }));
      return;
    }
    s.seen = this.frame;
    s.cool -= dt;
    const sc = o.scale ?? 1, fy = y - (o.foot ?? 0);
    const ax = (vx - s.vx) / dt, az = (vz - s.vz) / dt;
    const hs = Math.hypot(vx, vz);
    if (s.cool <= 0) {
      const ls = o.landSpeed ?? 1.2;
      if (o.land !== null && s.vy < -ls && vy > s.vy * 0.4 && o.contact !== false) {
        // 着地
        const lk = o.land ?? 'objectDrop';
        stir(lk, x, fy, z, Math.min(1.5, (-s.vy - ls * 0.6) * (0.55 / ls)) * sc, { radius: STIR_KINDS[lk].radius * Math.sqrt(sc), dir: [0, 1, 0] });
        s.cool = 0.35;
      } else if (Math.hypot(ax, az) > (o.kickAccel ?? 9) && o.contact !== false) {
        // 蹴る・急な加速（加速した向きの反対へ砂が飛ぶ）
        const a = Math.hypot(ax, az);
        stir(o.kind ?? 'creatureKick', x, fy, z, Math.min(1.2, a / (o.kickAccel ?? 9) * 0.35) * sc, { dir: [-ax / a, 0.6, -az / a] });
        s.cool = 0.3;
      } else if (hs > (o.thrashSpeed ?? 1.6) && o.contact !== false) {
        stir(o.thrash ?? 'creatureThrash', x, fy, z, Math.min(1, hs / (o.thrashSpeed ?? 1.6) * 0.3) * sc, { dir: [-vx / hs, 0.4, -vz / hs] });
        s.cool = 0.25;
      }
    }
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
  }

  /** 速さを持たない物（位置だけ分かる生き物）：前のフレームの位置から速さを求めて check */
  checkPos(key: unknown, x: number, y: number, z: number, dt: number, o: MotionOpts = {}) {
    if (dt <= 0) return;
    const p = this.pos.get(key);
    this.pos.set(key, [x, y, z]);
    if (!p) return;
    // （瞬間移動：切り替え・置き直し）
    if (Math.hypot(x - p[0], y - p[1], z - p[2]) > 1.5) return;
    this.check(key, x, y, z, (x - p[0]) / dt, (y - p[1]) / dt, (z - p[2]) / dt, dt, o);
  }
}

export const stirMotion = new StirMotion();
