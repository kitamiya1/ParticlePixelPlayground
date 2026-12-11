// 脱皮・成長・能力（ゲームロジック側。Three.js に依存しない）。2026-12-02。
//
// - 脱皮による成長（既存の能力が上がる）と、世代交代による進化（新しい能力を得る）を分ける。
//   脱皮で変わるのは体の大きさと、その大きさに応じた倍率（GROWTH_MUL：速さ・握る力・掘れる距離・段を越える高さ・砂の所持上限）だけ。
//   地上のジャンプ・砂の固化（盛った砂を宙へ伸ばして橋にする）は ABILITY の能力で、脱皮では増えない。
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
export const ABILITY = { landJump: false, sandBridge: false };
export type AbilityKey = keyof typeof ABILITY;
export const ABILITY_LABEL: Record<AbilityKey, string> = { landJump: '地上ジャンプ', sandBridge: '砂の固化・橋づくり' };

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
export const GROWTH_MUL = { size: 1, speed: 1, grip: 1, dig: 1, step: 1, sandCap: GROWTH_TUNE.sandCap0, soft: 0, squeeze: 0 };

export interface GrowthSave {
  molts: number;
  soft: number;
  abilities: Record<string, boolean>;
  /** 抜け殻（位置・向き・大きさ） */
  /** 抜け殻（miss = 脱皮の前に失っていた部位のボーンの印。版 6 から。無ければ全部そろった殻） */
  sheds: { x: number; y: number; z: number; q: [number, number, number, number]; s: number; miss?: number }[];
  /** 幼体の残りの脱皮の段階（版 7 から。無い・0 = 成体） */
  juv?: number;
}

/** 保存済みの体からも、操作中と同じ成長倍率を読めるようにする。 */
export function growthMultipliers(g: Pick<GrowthSave, 'molts' | 'juv' | 'soft'>, size: number, out = { ...GROWTH_MUL }) {
  const T = GROWTH_TUNE, J = JUV_TUNE;
  const juvenile = (g.juv ?? 0) > 0;
  out.size = size;
  out.soft = g.soft;
  out.squeeze = g.soft * T.squeeze;
  out.speed = juvenile ? Math.pow(size, J.speedPow) : Math.pow(T.speedRate, g.molts);
  out.grip = juvenile ? Math.pow(size, J.gripPow) : Math.pow(T.gripRate, g.molts);
  out.dig = juvenile ? Math.pow(size, J.digPow) : Math.pow(T.digRate, g.molts);
  out.step = juvenile ? 1 : Math.pow(T.stepRate, g.molts);
  out.sandCap = T.sandCap0 * (juvenile ? Math.pow(size, J.sandPow) : Math.pow(T.sandRate, g.molts));
  return out;
}

export class Growth {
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
    return this.juv > 0 ? juvSize(this.juv) : Math.pow(1 + GROWTH_TUNE.sizeStep, this.molts);
  }

  /** 次の脱皮に要る栄養（もう脱皮できない段階なら null。幼体は 1 回分の栄養 JUV_TUNE.need：脱皮で使う） */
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
  applyMul() {
    growthMultipliers(this, this.size, GROWTH_MUL);
  }

  /** 管を通るときの体の半径（柔らかいほど小さい） */
  passRadius(radius: number): number {
    return radius * (1 - this.soft * GROWTH_TUNE.squeeze);
  }

  /** 時間を進める：硬化（止まっていなければ） */
  update(dt: number) {
    if (this.soft > 0 && !this.paused && this.molting < 0) this.soft = Math.max(0, this.soft - dt / Math.max(1, GROWTH_TUNE.softTime));
  }

  toSave(sheds: GrowthSave['sheds']): GrowthSave {
    return { molts: this.molts, soft: this.soft, abilities: { ...ABILITY }, sheds, ...(this.juv > 0 ? { juv: this.juv } : {}) };
  }

  restore(s: GrowthSave) {
    this.molts = Math.max(0, Math.min(MOLT_AT.length, Math.round(s.molts)));
    this.soft = Math.max(0, Math.min(1, s.soft));
    this.juv = Math.max(0, Math.min(10, Math.round(s.juv ?? 0)));
    this.molting = -1;
    this.notified = -99;
    for (const k of Object.keys(ABILITY) as AbilityKey[]) ABILITY[k] = !!s.abilities[k];
    this.applyMul();
  }
}
