// 脱皮・成長・能力（ゲームロジック側。Three.js に依存しない）。
import { legSupport, limbBulk, readCrabDevelopment, type CrabDevelopment } from './AquaCrabBody';
import type { CrabRemnant } from './AquaCrabRemnant';
//
// - 脱皮による成長（既存の能力が上がる）と、世代交代による進化（新しい能力を得る）を分ける。
//   既存の脱皮段階に、個体ごとの身体寸法と獲得した能力の倍率を重ねる。
//   地上ジャンプの強化と砂の固化（盛った砂を宙へ伸ばして橋にする）は ABILITY の能力で、脱皮では増えない。
//   ABILITY は操作している個体の能力（2026-12-03：繁殖で生まれる砂固化型が sandBridge を持つ。切り替えで個体ごとに入れ替える。AquaLineage）。
// - 栄養（AquaEat の蓄積型の栄養）が GROWTH.moltAt の段階に届くと脱皮できる（控えめに知らせ、プレイヤーが好きなときに脱皮する）。
//   空腹による栄養の減少・死亡は無い。
// - 脱皮の直後はソフトシェル（soft = 1 → 時間で 0 へ硬化）：体が白っぽく淡い色になり、狭い所で体を縮められる（当たり判定の
//   壁・天井への押し戻しの半径を squeeze だけ小さくする。体全体は縮めない）。濾過槽の中・濾過槽へつながる管の中では硬化が止まる
//   （濾過槽で脱皮して大きくなっても、柔らかいうちに管を通って帰れる）。ソフトシェルの間は次の脱皮はできない。
// - 管（排水管・滝へ戻る管・給水管）を通れるかは、管の内径（AquariumStand の PIPE_R）と体の当たり判定の球で自然に決まる
//   （2026-12-03：見えない格子をやめた）。柔らかい間は壁・天井へ体を縮められるので、体の半径 ×（1 − 柔らかさ × squeeze）（passRadius）が
//   内径より小さければ通れる。濾過槽への入り口（排水管）より帰り道（滝へ戻る管）を太くして、濾過槽で脱皮しても柔らかいうちに帰れる。

/** 能力（進化で得る。保存する）。標準はどちらも無し */
export const ABILITY = { landJump: false, sandBridge: false, swimLegs: false, climbHooks: false };
export type AbilityKey = keyof typeof ABILITY;
export const ABILITY_LABEL: Record<AbilityKey, string> = { landJump: '地上ジャンプ', sandBridge: '砂の固化・橋づくり', swimLegs: '遊泳脚', climbHooks: '登攀の鉤爪' };
/**
 * 遺伝する身体的特徴の効果（2026-12-11。AquaGenetics.TRAITS）：遊泳脚 = 泳ぐ速さ・泳げる時間、登攀の鉤爪 = 壁を登る速さ。
 * 獲得した遊泳力・登攀力に掛ける（能力の上限 CRAB_ABILITIES とは別に、形の違いとして働く）
 */
export const TRAIT_FX = { swimLegsSpeed: 1.3, swimLegsTime: 1.6, climbHooks: 1.25 };

/**
 * 成長・初期能力の調整（開発用設定ボード「成長・脱皮」「初期能力」）
 * - sizeStep：脱皮 1 回の体の大きさの増加率（0.12 = 12%）
 * - moltTime：脱皮の演出の長さ（秒）・softTime：ソフトシェルが硬くなるまで（秒）
 * - squeeze：柔らかさ（狭い所で体を縮められる割合。当たり判定の壁・天井への押し戻しの半径に掛ける）
 * - softColor / softTint：ソフトシェルの色と、その色へ寄せる強さ（硬化につれて元の色へ戻る）
 * - sandCap0：初期の砂の所持上限（体積。1 杯 = 0.05）・sandRate：脱皮 1 回あたりの所持上限の倍率
 * - speedRate / gripRate / digRate / stepRate：脱皮 1 回あたりの倍率（移動の速さ・握る力（運ぶ力）・掘る / 盛る届く距離・段を越える高さ）。
 *   ハサミの届く距離・当たり判定・IK・接地は体の大きさそのもの（形の拡大）で変わる。stepRate は体の半径に比例する分に掛ける追加分
 * - waterJump：水中ジャンプの強さ（従来に対する割合）・swimTime：泳げる時間（秒。従来 2.6）・swimSpeed：泳ぐ速さ（従来に対する割合）
 * - shedMax：残しておく抜け殻の数（越えたら挟んでいないいちばん古い殻を消す）
 * - shedColor / shedTint：抜け殻の色（古い殻の色をこの色へ寄せる強さ。新しい白っぽい体と見分ける）
 * - moltOpen：抜け殻の甲羅の後ろが開く角度（rad）・moltPull：脱皮で古い殻から後ろへ抜け出す速さ（倍率）
 *   脱皮の流れ（moltTime の割合）：身を低くして体を揺する 0〜0.18 → 甲羅の後ろが開く 0.18〜0.4 → 後ろへ抜け出す 0.34〜0.84 → 大きくなる 0.84〜1
 */
export const GROWTH_TUNE = {
  sizeStep: 0.12,
  moltTime: 6.0,
  softTime: 240,
  squeeze: 0.2,
  softColor: 0xf3ead9,
  softTint: 0.72,
  sandCap0: 2.5,
  sandRate: 1.4,
  speedRate: 1.04,
  gripRate: 1.18,
  digRate: 1.08,
  stepRate: 1.0,
  landJumpBase: 2,
  landJumpBoost: 5,
  waterJump: 0.72,
  swimTime: 1.5,
  swimSpeed: 0.85,
  shedMax: 3,
  shedColor: 0xe6c49a,
  shedTint: 0.42,
  shedStyle: 1,
  moltOpen: 0.5,
  moltPull: 1,
};

/**
 * 幼体（繁殖で生まれた子ガニ。2026-12-03）の調整（開発用設定ボード「繁殖・個体」）
 * - size0：生まれたときの体の大きさ（初期のカニに対する倍率。標準の甲幅は約 11 mm 相当）
 * - stages：幼体の脱皮の回数（これだけ脱皮すると初期のカニの大きさ＝成体の段階 0 になり、以後は MOLT_AT の脱皮へつながる）
 * - need：幼体の脱皮 1 回に要る栄養（脱皮で使う＝合計から引く。成体の段階 MOLT_AT の数え方は変えない）
 * - speedPow / gripPow / digPow / sandPow：体の大きさ s に対する倍率の指数（速さ s^speedPow・握る力・掘る距離・砂の所持上限）。
 *   掘る距離は形の縮小（腕の長さ）でも短くなるので digPow は控えめ。holePow：掘る穴の半径（AquariumDig.radiusScale）
 * - camPow：カメラの距離の倍率（s^camPow）・graze：立ち止まっている間に底・岩の表面をついばむ栄養（/秒。小さな体でも育てる）
 * 体の大きさ：幼体の残りの段階 j（stages → 0）で size0^(j / stages)（等比で初期の大きさ 1 へ）
 */
export const JUV_TUNE = { size0: 0.45, stages: 3, need: 12, speedPow: 0.55, gripPow: 2, digPow: 0.5, holePow: 1, sandPow: 2, camPow: 0.85, graze: 0.12 };

/** 幼体の残りの段階 j の体の大きさ */
export function juvSize(j: number): number {
  const N = Math.max(1, Math.round(JUV_TUNE.stages));
  return j <= 0 ? 1 : Math.pow(Math.max(0.1, Math.min(1, JUV_TUNE.size0)), Math.min(j, N) / N);
}

/** 栄養の段階（累積の栄養。暫定）：これに届くと次の脱皮ができる */
export const MOLT_AT = [40, 100, 180, 300, 460] as const;

/** 体の大きさに応じた倍率（main が毎フレーム Growth から決める。各機能はここを読む） */
export const GROWTH_MUL = {
  size: 1, speed: 1, grip: 1, dig: 1, step: 1, sandCap: GROWTH_TUNE.sandCap0, soft: 0, squeeze: 0,
  armL: 1, armR: 1, gripL: 1, gripR: 1, clawSpeedL: 1, clawSpeedR: 1,
  paddle: 0, hook: 0, shellHardness: 1, bulk: 1, legStrength: 1, swim: 1, swimTime: 1, climb: 1, chewRate: 1, biteSize: 1,
  bright: 1, dim: 1, dark: 1, fresh: 1, brackish: 1, marine: 1, land: 1,
};

export interface GrowthSave {
  molts: number;
  soft: number;
  development?: CrabDevelopment;
  /** 成体の全身倍率。導入前の個体は従来の段階倍率を使う。 */
  adultSize?: number;
  abilities: Record<string, boolean>;
  /** 抜け殻（位置・向き・大きさ） */
  /** 抜け殻（miss = 脱皮の前に失っていた部位のボーンの印。版 6 から。無ければ全部そろった殻） */
  sheds: { x: number; y: number; z: number; q: [number, number, number, number]; s: number; miss?: number; pose?: CrabRemnant; open?: number }[];
  /** 幼体の残りの脱皮の段階（版 7 から。無い・0 = 成体） */
  juv?: number;
}

export function growthSize(g: Pick<GrowthSave, 'molts' | 'juv' | 'development' | 'adultSize'>): number {
  const base = g.juv ? juvSize(g.juv) : g.adultSize ?? Math.pow(1 + GROWTH_TUNE.sizeStep, g.molts);
  return base * (g.development?.dimensions.size ?? 1);
}

export const rearSupportOf = (lost:readonly string[])=>1 - .5 * (+lost.includes('L3') + +lost.includes('R3'));

/** 段階・寸法・獲得済みの能力から物理に渡す値。操作中は出力先を再利用する。 */
export function growthMultipliers(g: Pick<GrowthSave, 'molts' | 'juv' | 'soft' | 'development' | 'adultSize'> & { abilities?: Record<string, boolean> }, size: number, out = { ...GROWTH_MUL }, abilities = g.abilities, rearSupport = 1) {
  const T = GROWTH_TUNE, J = JUV_TUNE;
  const juvenile = (g.juv ?? 0) > 0;
  out.size = size;
  out.soft = g.soft;
  const a = g.development?.acquired, d = g.development?.dimensions;
  out.shellHardness = (a?.shellHardness ?? 1) * Math.sqrt(d?.shellThickness ?? 1);
  out.squeeze = g.soft * T.squeeze / out.shellHardness;
  out.bulk = limbBulk(d);
  const step = g.adultSize === undefined ? g.molts : Math.log(Math.max(1, size)) / Math.log(1.12);
  out.speed = juvenile ? Math.pow(size, J.speedPow) : Math.pow(T.speedRate, step);
  out.grip = juvenile ? Math.pow(size, J.gripPow) : Math.pow(T.gripRate, step);
  out.dig = juvenile ? Math.pow(size, J.digPow) : Math.pow(T.digRate, step);
  out.step = juvenile ? 1 : Math.pow(T.stepRate, step);
  out.sandCap = T.sandCap0 * (juvenile ? Math.pow(size, J.sandPow) : Math.pow(T.sandRate, step));

  for (const side of ['L', 'R'] as const) {
    const thickness = d?.[`armThickness${side}`] ?? 1;
    const length = d?.[`armLength${side}`];
    const claw = d?.[`clawSize${side}`] ?? 1;
    out[`arm${side}`] = out.grip * (a?.[`armStrength${side}`] ?? 1) * thickness ** 2 / (length ?? 1);
    out[`grip${side}`] = (a?.[`grip${side}`] ?? 1) * Math.sqrt(a?.[`clawHardness${side}`] ?? 1) * claw;
    out[`clawSpeed${side}`] = (a?.[`clawSpeed${side}`] ?? 1) / Math.sqrt(claw);
  }
  out.legStrength = (a?.legStrength ?? 1) * Math.sqrt(legSupport(d));
  out.step *= out.legStrength * (d?.legLength ?? 1);
  out.paddle = abilities?.swimLegs ? rearSupport : 0;
  out.hook = abilities?.climbHooks ? 1 : 0;
  out.step *= 1 + .16 * out.hook;
  out.climb = (a?.climb ?? 1) * (abilities?.climbHooks ? TRAIT_FX.climbHooks : 1);
  out.swim = (a?.swim ?? 1) * (1 + out.paddle * (TRAIT_FX.swimLegsSpeed - 1));
  out.swimTime = 1 + out.paddle * (TRAIT_FX.swimLegsTime - 1);
  out.dig *= a?.dig ?? 1;
  out.chewRate = a?.chewRate ?? 1;
  out.biteSize = a?.biteSize ?? 1;
  for (const band of ['bright', 'dim', 'dark', 'fresh', 'brackish', 'marine', 'land'] as const) out[band] = a?.[band] ?? 1;
  return out;
}

export class Growth {
  development = readCrabDevelopment();
  adultSize?: number;
  /** 脱皮した回数（成長段階。成体になってからの回数：幼体の脱皮は数えない＝繁殖・管の条件は変わらない） */
  molts = 0;
  /** 幼体の残りの脱皮の段階（0 = 成体。JUV_TUNE） */
  juv = 0;
  /** ソフトシェル（1 = 脱皮直後 → 0 = 硬い） */
  soft = 0;
  /** 脱皮の演出の進み（0..1）。-1 = していない */
  molting = -1;
  /** 硬化が止まっている（濾過槽・管の中） */
  paused = false;
  /** 脱皮できるようになったことを知らせた段階（同じ段階で何度も知らせない） */
  notified = -99;

  /** 段階の通し番号（幼体は負：−juv。成体は脱皮した回数） */
  get stage(): number {
    return this.juv > 0 ? -this.juv : this.molts;
  }

  /** 体の大きさ（倍率） */
  get size(): number {
    return growthSize(this);
  }

  /** 既存の段階に必要な栄養。この段階を終えた後の脱皮は生活履歴と発達余地で判定する。 */
  nextAt(): number | null {
    if (this.juv > 0) return Math.max(0, JUV_TUNE.need);
    return this.molts < MOLT_AT.length ? MOLT_AT[this.molts] : null;
  }

  /** いま脱皮できるか（栄養が届いた・ソフトシェルでない・脱皮の途中でない） */
  canMolt(total: number): boolean {
    const n = this.nextAt();
    return n !== null && total >= n && this.soft <= 0 && this.molting < 0;
  }

  /** 脱皮できない理由（表示用。できるなら null） */
  whyNot(total: number): string | null {
    const n = this.nextAt();
    if (this.molting >= 0) return '脱皮の途中';
    if (n === null) return 'これ以上は大きくなれない';
    if (this.soft > 0) return '殻がまだ柔らかい';
    if (total < n) return `栄養 ${Math.floor(total)} / ${n}`;
    return null;
  }

  /** 倍率を GROWTH_MUL へ書く */
  applyMul(rearSupport=1) {
    growthMultipliers(this, this.size, GROWTH_MUL, ABILITY, rearSupport);
  }

  /** 管を通るときの体の半径（柔らかいほど小さい） */
  passRadius(radius: number): number {
    return radius * (1 - this.soft * GROWTH_TUNE.squeeze / ((this.development.acquired.shellHardness ?? 1) * Math.sqrt(this.development.dimensions.shellThickness ?? 1)));
  }

  /** 時間を進める：硬化（止まっていなければ） */
  update(dt: number) {
    if (this.soft > 0 && !this.paused && this.molting < 0) this.soft = Math.max(0, this.soft - dt / Math.max(1, GROWTH_TUNE.softTime));
  }

  toSave(sheds: GrowthSave['sheds']): GrowthSave {
    return { molts: this.molts, soft: this.soft, abilities: { ...ABILITY }, development: readCrabDevelopment(this.development), ...(this.adultSize !== undefined ? { adultSize: this.adultSize } : {}), sheds, ...(this.juv > 0 ? { juv: this.juv } : {}) };
  }

  restore(s: GrowthSave) {
    this.molts = Math.max(0, Math.min(MOLT_AT.length, Math.round(s.molts)));
    this.soft = Math.max(0, Math.min(1, s.soft));
    this.juv = Math.max(0, Math.min(10, Math.round(s.juv ?? 0)));
    this.molting = -1;
    this.notified = -99;
    this.development = readCrabDevelopment(s.development);
    this.adultSize = s.adultSize;
    for (const k of Object.keys(ABILITY) as AbilityKey[]) ABILITY[k] = !!s.abilities[k];
    this.applyMul();
  }
}
