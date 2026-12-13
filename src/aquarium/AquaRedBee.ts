// レッドビーシュリンプの暮らし（ゲームロジック側。Three.js に依存しない）。docs/aquarium/redbee/report.md
//
// メダカ（AquaSwim + AquaLife）と同じ考え方：種の習性で「何をしているか」を決め、その行動を体の動き（KitShrimp の上乗せ）へ渡す。
// 位置・当たり・住みか・食べられる処理は AquaLife の今のエビの処理（壁で向きを変える・底の高さ・跳ねた後の着地）をそのまま使い、
// ここでは行動の選び方・速さ・向き・泳ぐ高さ・跳ねる回数・触角の向けどころを決める。主水槽の標準（2026-12-13 正式採用。?redbee=prev・off では使わない）。
//
// 行動（実物の資料と動画で見たこと → ゲームの決まり）：
// - 採食 forage：ほとんどの時間、止まって小さなはさみで底をつまみ口へ運ぶ（バイオフィルムを食む）。腹が減っているほど速くつまむ。
//   ときどき半歩ずれたり向きを変えたりする。
// - 歩く walk：餌場から餌場へ短く歩いて止まる（歩いては止まり、触角で前を探る）。匂い（下流へ流れる）を感じたら上流の餌へ向かう。
// - 休む rest：脚を張って体を低くし、はさみを畳み、腹肢でゆっくり水を送る（換気）。触角は後ろへ寝かせ、ゆっくり振る。
// - 泳ぐ swim：遠くへ移るときに腹肢をこいで底から浮き、脚を畳んで前へ。着く前に降りる。
// - 逃げる flee：気づいたら腹を曲げる尾の一打ち（1 回 30 ms ほど）で後ろへ跳ぶ。近いほど続けて 2〜3 回。
// - 固まる freeze：着地後しばらく低く止まり、触角を脅威へ向ける。
// - 水流：流れを感じると頭を上流へ向け（正の走流性）、体を低くして脚で踏ん張る（流されにくい）。強すぎると流される。
// 個体差：大胆さ（逃げる距離・回数、泳ぐ気）・食欲（採食の割合・速さ）・歩く速さ。空腹と疲れが時間で変わる。

import { CREATURE_SCALE, WORLD_PER_MM } from './AquaCreatureSize';

export type RedBeeAct = 'forage' | 'walk' | 'rest' | 'swim' | 'flee' | 'freeze';

/** 1 匹の頭の中と、体の動きへ渡す値（KitShrimp が読む） */
export interface RedBeeMind {
  act: RedBeeAct;
  /** 今の行動の経過・長さ（秒） */
  t: number;
  dur: number;
  /** 個体差 0..1：大胆さ・食欲・歩く速さ */
  bold: number;
  appetite: number;
  pace: number;
  /** 空腹・疲れ 0..1 */
  hunger: number;
  tired: number;
  /** 前へ進む速さ（m/秒。地面に対して、頭の向きへ）・歩きの区切り（歩く ↔ 止まって探る） */
  speed: number;
  boutT: number;
  bout: boolean;
  /** 泳ぐ高さ（底から m） */
  lift: number;
  /** 跳ねた回数（体の動きは数が増えるたびに尾を打つ）・次の一打ちまで（秒）・残り */
  flipN: number;
  flipT: number;
  flipsLeft: number;
  /** 逃げる向き（跳ぶ向き：単位ベクトル）と脅威の位置 */
  awayX: number;
  awayZ: number;
  /** 触角を向ける所（ワールド）と強さ 0..1（0 = 自由に振る） */
  aimX: number;
  aimY: number;
  aimZ: number;
  aimK: number;
  /** 底の流れ（m/秒）・踏ん張り 0..1（体を低く、流されにくく） */
  flowX: number;
  flowZ: number;
  grip: number;
  /** 驚き 0..1（触角を速く振る・小触角を速く弾く） */
  alarm: number;
  /** 匂いで向かう餌（無ければ -1）・食べている間の強さ 0..1 */
  food: number;
  feed: number;
  /** 乱数の種（触角の揺れの位相） */
  seed: number;
}

/** 体長（m）：基準個体 25 mm を共通の縮尺で（AquaCreatureSize） */
export const REDBEE_BL = CREATURE_SCALE.shrimp.mm * WORLD_PER_MM;

/** 調整値（体長あたり・秒）。資料：カリディナ類の尾の一打ちは 30 ms ほど（Daniel & Meyhöfer 1989）、遊泳の腹肢は数 Hz */
export const REDBEE_TUNE = {
  /** 歩く速さ（体長/秒）：ゆっくり〜ふつう */
  walkMin: 0.45, walkMax: 1.1,
  /** 泳ぐ速さ（体長/秒）・高さ（体長） */
  swim: 2.4, swimLift: 0.9,
  /** 尾の一打ちの初速（体長/秒）・減衰（/秒）・次の一打ちまで（秒） */
  flip: 11, flipDecay: 6.5, flipGap: 0.3,
  /** 流れを感じ始める速さ・踏ん張りきる速さ・踏ん張っても流される速さ（体長/秒） */
  flowFeel: 0.25, flowGrip: 1.6, flowLose: 4.5,
  /** 匂いが届く距離（体長。下流ほど遠くまで） */
  smell: 7,
  /** 仲間と保つ間（体長） */
  space: 0.8,
};

/** 比較ページの餌（本編では未使用）：位置と残り */
export interface RedBeeFood { x: number; y: number; z: number; left: number }

/** AquaLife から渡す周り */
export interface RedBeeEnv {
  /** 底の流れ（m/秒） */
  flow: number[];
  /** 脅威（カニ）までの距離・向き（脅威 → エビ）・気づいたか */
  threatD: number;
  threatX: number;
  threatZ: number;
  noticed: boolean;
  /** 逃げ始める距離（忍び寄りで短い） */
  fleeR: number;
  /** 仲間（自分を含む） */
  others: readonly { x: number; z: number; heading?: number; rb?: RedBeeMind }[];
  food?: readonly RedBeeFood[];
  rng: () => number;
}

export function newRedBeeMind(rng: () => number): RedBeeMind {
  return {
    act: 'forage', t: 0, dur: 2 + rng() * 6,
    bold: rng(), appetite: 0.3 + 0.7 * rng(), pace: rng(),
    hunger: 0.3 + 0.5 * rng(), tired: rng() * 0.4,
    speed: 0, boutT: 0, bout: false, lift: 0,
    flipN: 0, flipT: 0, flipsLeft: 0, awayX: 0, awayZ: 0,
    aimX: 0, aimY: 0, aimZ: 0, aimK: 0,
    flowX: 0, flowZ: 0, grip: 0, alarm: 0, food: -1, feed: 0, seed: rng() * 100,
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 本編のエビの形（AquaLife の Shrimp のうち使う所） */
export interface RedBeeBody {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  heading: number;
  state: 'idle' | 'walk' | 'dart';
  airborne: boolean;
  tx: number; tz: number;
  home: [number, number];
  range: number;
  rb?: RedBeeMind;
}

/**
 * 1 刻み考えて、次の位置（nx, nz）を返す。heading・state・airborne・vy・tx/tz を書き換える（当たりは AquaLife が後で確かめる）。
 * walkSpeed / dartSpeed は AquaLife の調整値（開発用設定ボードの shrimpWalk・shrimpDart。m/秒）で、速さの物差しに使う。
 */
export function redBeeThink(s: RedBeeBody, dt: number, env: RedBeeEnv, walkSpeed: number, dartSpeed: number): [number, number] {
  const m = (s.rb ??= newRedBeeMind(env.rng));
  const T = REDBEE_TUNE, BL = REDBEE_BL;
  const rng = env.rng;
  m.t += dt;
  // 空腹は食べると減り、時間で増える。疲れは歩く・泳ぐで増え、休むと減る
  m.hunger = Math.min(1, Math.max(0, m.hunger + dt * (m.act === 'forage' ? -0.035 * (0.5 + m.appetite) : 0.012 * (0.5 + m.appetite))));
  m.tired = Math.min(1, Math.max(0, m.tired + dt * (m.act === 'walk' ? 0.02 : m.act === 'swim' ? 0.08 : m.act === 'flee' ? 0.25 : m.act === 'rest' ? -0.06 : -0.008)));
  m.alarm *= Math.exp(-dt * (m.act === 'freeze' ? 0.4 : 0.9));

  // 底の流れ：頭を上流へ（正の走流性）・低く踏ん張る
  const fx = env.flow[0], fz = env.flow[2], fs = Math.hypot(fx, fz) / BL;
  m.flowX = env.flow[0]; m.flowZ = env.flow[2];
  const feel = smooth(T.flowFeel, T.flowGrip, fs);
  m.grip += ((m.act === 'swim' ? 0 : feel) - m.grip) * (1 - Math.exp(-dt * 3));

  // 気づいたら跳ねて逃げる（頭を脅威へ向けたまま後ろへ）。近いほど・臆病なほど続けて打つ
  if (env.noticed && m.act !== 'flee' && env.threatD < env.fleeR * (1.15 - 0.3 * m.bold)) {
    const l = Math.hypot(env.threatX, env.threatZ) || 1;
    m.awayX = env.threatX / l; m.awayZ = env.threatZ / l;
    s.heading = Math.atan2(-m.awayX, -m.awayZ);
    const close = 1 - Math.min(1, env.threatD / env.fleeR);
    m.flipsLeft = 1 + (close > 0.55 ? 1 : 0) + (close > 0.3 && m.bold < 0.45 ? 1 : 0);
    m.flipT = 0;
    m.lift = 0;
    m.alarm = 1;
    go(m, 'flee', 9);
  }

  let nx = s.x, nz = s.z;
  const fwd = (v: number) => { nx += Math.sin(s.heading) * v * dt; nz += Math.cos(s.heading) * v * dt; };
  const turnTo = (h: number, rate: number) => { s.heading += wrap(h - s.heading) * (1 - Math.exp(-dt * rate)); };
  const upstream = Math.atan2(-fx, -fz);

  switch (m.act) {
    case 'flee': {
      // 一打ち：初速で後ろへ、小さく跳ね上がる。速さは指数で落ちる。最後の一打ちが落ち着いたら固まる
      m.flipT -= dt;
      if (m.flipT <= 0 && m.flipsLeft > 0) {
        m.flipsLeft--;
        m.flipN++;
        m.flipT = T.flipGap * (0.85 + 0.3 * rng());
        const v = Math.max(dartSpeed, T.flip * BL) * (0.75 + 0.25 * m.flipsLeft);
        s.vx = m.awayX * v; s.vz = m.awayZ * v;
        s.vy = Math.max(s.vy, (0.9 + 0.4 * rng()) * BL * 2.2);
        s.airborne = true;
      }
      s.vx *= Math.exp(-dt * T.flipDecay);
      s.vz *= Math.exp(-dt * T.flipDecay);
      nx += s.vx * dt; nz += s.vz * dt;
      if (m.flipsLeft <= 0 && m.flipT < -0.15 && !s.airborne) go(m, 'freeze', (1.2 + 2.5 * (1 - m.bold)) * (0.7 + 0.6 * rng()));
      break;
    }
    case 'freeze': {
      // 低く止まって脅威を見る（触角を向ける）。流れがあれば少しずつ上流へ向き直る
      if (feel > 0.2) turnTo(upstream, 1.2 * feel);
      if (m.t > m.dur) go(m, m.bold > 0.5 || env.threatD > env.fleeR * 1.5 ? 'forage' : 'rest', 3 + rng() * 5);
      break;
    }
    case 'swim': {
      // 腹肢でこいで浮き、行き先へ。着く前に降りる
      const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz);
      turnTo(Math.atan2(dx, dz), 2.2);
      const near = smooth(0.4 * BL, 2.2 * BL, d);
      const want = T.swim * BL * (0.6 + 0.4 * near);
      m.speed += (want - m.speed) * (1 - Math.exp(-dt * 2.5));
      m.lift += (T.swimLift * BL * near - m.lift) * (1 - Math.exp(-dt * (near > 0.5 ? 1.8 : 3)));
      fwd(m.speed);
      if ((d < 0.5 * BL && m.lift < 0.08 * BL) || m.t > m.dur) { m.lift = 0; go(m, 'forage', 3 + rng() * 6); }
      break;
    }
    case 'walk': {
      // 歩いては止まって探る。止まっている間は触角を前へ。流れが強ければ上流寄りに、低く
      const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz);
      m.boutT -= dt;
      if (m.boutT <= 0) {
        m.bout = !m.bout || d < 0.6 * BL;
        if (d < 0.6 * BL) m.bout = false;
        m.boutT = m.bout ? 0.6 + rng() * 1.6 : 0.25 + rng() * 0.8;
      }
      let h = Math.atan2(dx, dz);
      if (feel > 0.3) h += wrap(upstream - h) * 0.35 * feel;
      turnTo(h, m.bout ? 3.2 : 1.4);
      const v = (T.walkMin + (T.walkMax - T.walkMin) * m.pace) * BL * Math.min(1.4, walkSpeed / Math.max(1e-6, 0.78 * BL)) * (1 - 0.6 * m.grip);
      m.speed += ((m.bout ? v * smooth(0.2 * BL, 1 * BL, d) : 0) - m.speed) * (1 - Math.exp(-dt * 6));
      fwd(m.speed);
      if (d < 0.4 * BL || m.t > m.dur) go(m, m.food >= 0 || m.hunger > 0.35 ? 'forage' : rng() < 0.5 ? 'rest' : 'forage', 4 + rng() * 8);
      break;
    }
    case 'rest':
    case 'forage': {
      // 止まって食む（ときどき半歩・向き直り）。流れの中では上流を向く
      m.speed *= Math.exp(-dt * 8);
      const meal = m.act === 'forage' && m.food >= 0 ? env.food?.[m.food] : undefined;
      if (meal) {
        // 餌の前：口を餌へ向け、届かなければ半歩ずつ寄る（仲間に押されても食べ直す）
        const dx = meal.x - s.x, dz = meal.z - s.z, d = Math.hypot(dx, dz);
        if (d < 2.5 * BL) {
          turnTo(Math.atan2(dx, dz), 3);
          if (d > 0.6 * BL && m.boutT <= 0) { m.boutT = 0.6 + rng() * 0.8; m.speed = 0.35 * BL * 3; }
        }
      } else if (feel > 0.15) turnTo(upstream, 2 * feel);
      if (m.act === 'forage' && !meal && m.boutT <= 0) {
        m.boutT = 1.5 + rng() * 3.5;
        if (rng() < 0.5) s.heading += (rng() - 0.5) * 1.2;
        else m.speed = (0.12 + 0.25 * rng()) * BL * 3;
      }
      m.boutT -= dt;
      fwd(m.speed);
      if (m.t > m.dur) choose(s, m, env, BL);
      break;
    }
  }
  if (m.act !== 'swim') m.lift = Math.max(0, m.lift - dt * BL * 2);
  m.feed += ((m.act === 'forage' ? 0.4 + 0.6 * m.hunger : m.act === 'walk' ? 0.25 : 0) - m.feed) * (1 - Math.exp(-dt * 2));

  // 仲間と重ならない：体は細長いので、頭・胴・尾の 3 点どうしで一番近い所を離す。
  // 重なった分は半分ずつその場で戻し（体が食い込まない）、近い間は横へ半歩よける
  if (m.act !== 'flee') {
    const r = T.space * BL, hard = 0.42 * BL, sx = Math.sin(s.heading), sz = Math.cos(s.heading);
    for (const o of env.others) {
      if (o === s) continue;
      if (Math.abs(nx - o.x) > 1.4 * BL || Math.abs(nz - o.z) > 1.4 * BL) continue;
      const oh = o.heading ?? 0, ux = Math.sin(oh), uz = Math.cos(oh);
      let bd = Infinity, bx = 0, bz = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const dx = nx + sx * i * 0.33 * BL - (o.x + ux * j * 0.33 * BL);
        const dz = nz + sz * i * 0.33 * BL - (o.z + uz * j * 0.33 * BL);
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; bx = dx; bz = dz; }
      }
      if (bd < 1e-6) { bx = nx - o.x || 1e-3; bz = nz - o.z; bd = Math.hypot(bx, bz); }
      if (bd < r) {
        const k = (1 - bd / r) * 0.8 * BL * dt + (bd < hard ? (hard - bd) * 0.5 : 0);
        nx += (bx / bd) * k; nz += (bz / bd) * k;
      }
    }
  }

  // 触角を向ける所：脅威（逃げた後）・餌・行き先・上流
  const food = m.food >= 0 ? env.food?.[m.food] : undefined;
  // （高さは底より少し上：触角は底をなでるように低く、先だけ下へ折れないよう）
  const ay = s.y + 0.3 * BL;
  if (m.act === 'freeze' || m.act === 'flee') { m.aimX = s.x - env.threatX; m.aimZ = s.z - env.threatZ; m.aimY = ay; m.aimK = 1; }
  else if (food) { m.aimX = food.x; m.aimY = food.y + 0.2 * BL; m.aimZ = food.z; m.aimK = 0.8; }
  else if (m.act === 'walk' && !m.bout) { m.aimX = s.x + Math.sin(s.heading) * 3 * BL; m.aimZ = s.z + Math.cos(s.heading) * 3 * BL; m.aimY = ay; m.aimK = 0.5; }
  else if (feel > 0.3) { m.aimX = s.x - fx; m.aimZ = s.z - fz; m.aimY = ay; m.aimK = 0.3 * feel; }
  else m.aimK *= Math.exp(-dt * 1.5);

  // 餌を食べる（比較ページ）：口の近くにいれば減らす
  if (food && m.act === 'forage' && Math.hypot(food.x - s.x, food.z - s.z) < 0.9 * BL) {
    food.left = Math.max(0, food.left - dt * 0.02);
    m.hunger = Math.max(0, m.hunger - dt * 0.05);
    if (food.left <= 0) m.food = -1;
  }

  // 本編の状態（当たり・描画の旧の形・捕まえる処理が読む）
  s.state = m.act === 'flee' ? 'dart' : m.act === 'walk' || m.act === 'swim' ? 'walk' : 'idle';
  return [nx, nz];
}

/**
 * ハサミから離れた時（AquaCatch）：離れた勢いのまま、頭を鋏へ向けて後ろへもう一打ちして逃げ、固まる。
 * 頭がまだ無い個体（一度も考えていない）は何もしない（AquaLife の前の跳ね方のまま）。
 */
export function redBeeStartle(s: RedBeeBody, awayX: number, awayZ: number) {
  const m = s.rb;
  if (!m) return;
  const l = Math.hypot(awayX, awayZ);
  if (l > 1e-6) { m.awayX = awayX / l; m.awayZ = awayZ / l; s.heading = Math.atan2(-m.awayX, -m.awayZ); }
  m.flipsLeft = 1;
  m.flipT = 0.15;
  m.lift = 0;
  m.alarm = 1;
  go(m, 'flee', 9);
}

function go(m: RedBeeMind, act: RedBeeAct, dur: number) {
  m.act = act; m.t = 0; m.dur = dur; m.boutT = 0;
  if (act !== 'walk' && act !== 'swim') m.speed = 0;
}

/** 次の行動：空腹なら採食、疲れていれば休む。餌の匂いがあれば向かう。遠くへ移るなら泳ぐことも */
function choose(s: RedBeeBody, m: RedBeeMind, env: RedBeeEnv, BL: number) {
  const rng = env.rng;
  // 匂い：餌から流れの下流ほど遠くまで届く（上流の餌は匂わない）
  m.food = -1;
  let best = Infinity;
  env.food?.forEach((f, i) => {
    if (f.left <= 0) return;
    const dx = s.x - f.x, dz = s.z - f.z, d = Math.hypot(dx, dz);
    const fl = Math.hypot(m.flowX, m.flowZ);
    const down = fl > 1e-4 ? (dx * m.flowX + dz * m.flowZ) / (d * fl || 1) : 0;
    const reach = REDBEE_TUNE.smell * BL * (1 + 0.8 * down * Math.min(1, fl / BL));
    if (d < reach && d < best) { best = d; m.food = i; }
  });
  const f = m.food >= 0 ? env.food![m.food] : undefined;
  if (f && best > 0.9 * BL) {
    // 餌の近く（重ならないよう少しずらす）へ
    const a = rng() * Math.PI * 2;
    s.tx = f.x + Math.cos(a) * 0.5 * BL; s.tz = f.z + Math.sin(a) * 0.5 * BL;
    return walkOrSwim(s, m, rng, BL);
  }
  if (f) return go(m, 'forage', 5 + rng() * 8);
  const r = rng();
  const wantRest = m.tired * 0.8 + (1 - m.hunger) * 0.25;
  if (m.act === 'forage' && r < wantRest * 0.6) return go(m, 'rest', 3 + rng() * 6);
  if (r < 0.55 - 0.3 * m.hunger * m.appetite + 0.2 * m.pace || m.act === 'rest') {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * s.range;
    s.tx = s.home[0] + Math.cos(a) * d; s.tz = s.home[1] + Math.sin(a) * d;
    return walkOrSwim(s, m, rng, BL);
  }
  go(m, 'forage', 4 + rng() * 9 * (0.5 + m.appetite));
}

function walkOrSwim(s: RedBeeBody, m: RedBeeMind, rng: () => number, BL: number) {
  const d = Math.hypot(s.tx - s.x, s.tz - s.z);
  // 遠い所へは、元気で大胆なほど泳いで移る（近くは歩く）
  const swim = d > 3.5 * BL && rng() < 0.25 + 0.45 * m.bold - 0.4 * m.tired;
  go(m, swim ? 'swim' : 'walk', swim ? 2 + d / (REDBEE_TUNE.swim * BL) * 2 : 3 + d / (0.6 * BL) * 1.6);
}
