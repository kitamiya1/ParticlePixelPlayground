// 魚の泳ぐ体（2026-12-13）。Three.js に依存しない。小魚（AquaLife）が使い、行動（群れ・採食・定位・休息・逃避）は AquaLife が決める。
//
// 以前は「目標点へ向かう速度」をそのまま位置に足し、向きはその速度の向きへ寄せていた。そのため
//   ・体の向きと関係なく位置が滑り、尾の打ち方（配布の FishActor が作る）と進み方がつながらない（棒が滑るように見える）
//   ・速さが群れの輪の目標までの距離で決まり、ほぼ一定（体長の約 4 倍/秒）で止まらない
//   ・水流はできた位置へ後から足すだけで、体はまったく反応しない
// 今は配布元（なちゃっと水族館。配布キット fish-kit.js は CC0）の考え方にそろえる：
//   ・魚は「頭の向き × 水に対する速さ」で進み、その上に体が水に持っていかれる分（slip）を足す
//   ・曲がる速さに上限と遅れがあり、急な旋回では速さが落ちる。C 字の跳び出しで逃げる
//   ・突進と惰性（glide）は配布キットの式（FishActor.update の drive の部分。CC0）と同じ決まりで、
//     描画側の FishActor には同じ速さと推進の強さ（thrust）を渡すので、尾の打ち方と進み方が一致する
//   ・水流：体の中心・頭・尾の 3 点の流れを見る。体は流れに持っていかれ（drag）、頭と尾の流れの差で向きが揺れ、
//     ゆっくりした流れには頭を向けて逆らって泳ぐ（正の走流性）。逆らえない強さなら流される
// 配布元の水族館本体のコード（current・school など）は利用条件の記載が無いため写さず、考え方だけを参考にした（docs/aquarium/fish-swim/report.md）。

import { clamp, smoothstep } from '../core/math';

export type SwimAct = 'school' | 'hover' | 'forage' | 'rest' | 'flee';

/** 種ごとの泳ぎ方（速さは体長あたり。新しい魚はここへ足す） */
export interface SwimStyle {
  /** ふだんの速さ（体長/秒）と、個体・時間による揺らぎ（割合） */
  cruise: number; cruiseVar: number;
  /** その場に留まるときの速さ（体長/秒。胸びれで定位する） */
  hover: number;
  /** 逃げる：跳び出しの最高速（体長/秒）と、その後しばらく続ける速さ */
  burst: number; flee: number;
  /** 突進と惰性（0 = 体をくねらせて連続で泳ぐ・1 = 突進と惰性を繰り返す。配布の fish-kit の種の glide と同じ意味） */
  glide: number;
  /** 速さを上げる・下げる速さ（1/秒） */
  accel: number; decel: number;
  /** 曲がる速さの上限（rad/秒：ふだん・驚いたとき）と、曲がり始めの遅れ（秒） */
  turn: number; turnAlarm: number; turnLag: number;
  /** 体が水に持っていかれる速さ（1/秒。小さく軽い魚ほど大きい） */
  drag: number;
  /** 流れに頭を向けて逆らう強さ（0..1）・逆らい続けられる流れ（体長/秒。超えると流される） */
  rheo: number; hold: number;
  /** 好む深さ（水深の割合 0 = 底・1 = 水面）：昼・夜 */
  depth: [number, number]; nightDepth: [number, number];
  /** 群れ：離れる・揃える・寄る範囲（体長） */
  sep: number; align: number; coh: number;
  /** 昼の行動の割合 */
  acts: { school: number; hover: number; forage: number };
  /** 採食で水面をつつく割合（残りは底や物の表面） */
  surfacePick: number;
  /** 底で暮らす魚：体の中心を底から何体長に置くか（定位・休息は底に腹をつけて止まる。行き先も底）。無し = 中層の魚 */
  bottom?: number;
  /** 夜に動き、昼に休む（明かりの昼夜を入れ替える） */
  nocturnal?: boolean;
  /**
   * 本物の餌を探して食べる（2026-12-14）：何体長先まで餌に気づくか。沈んだ餌粒・水生昆虫の幼虫・プラナリアなど、口に入る大きさの
   * 生き物（AquaLife.meals が探す）。無し = つつく動きだけ（メダカなど主水槽の魚は従来どおり）
   */
  hunts?: number;
  /** 口に入る獲物の大きさ（体長に対する半径の割合）。hunts の種だけ */
  gape?: number;
}

/**
 * メダカ（Oryzias latipes）。資料と値の理由は docs/aquarium/fish-swim/report.md
 * - 仔魚の観察で尾の連続したうねりと断続的な加速が見られる → glide 0.06（キットのメダカは 0.3）
 * - 突進は体長の 14〜24 倍/秒（ミナミメダカ）→ burst 15
 * - 止水・緩流に住み、水面近くで群れる・水面の餌をつつく → depth 上寄り、surfacePick 0.7
 * - 水槽の消灯を夜の目安にして休息を増やす
 */
export const SWIM_STYLE = {
  medaka: {
    cruise: 1.5, cruiseVar: 0.4, hover: 0.12, burst: 15, flee: 5,
    glide: 0.06, accel: 2.4, decel: 1.3,
    turn: 3.4, turnAlarm: 10, turnLag: 0.12,
    drag: 2.6, rheo: 0.9, hold: 5,
    depth: [0.5, 0.9], nightDepth: [0.15, 0.45],
    sep: 0.9, align: 3, coh: 6,
    acts: { school: 0.55, hover: 0.25, forage: 0.2 },
    surfacePick: 0.7,
  },
  // ---- 2026-12-13 カニ以外の生き物の制作（docs/aquarium/creature-batch/report.md 3 章に資料と値の理由）。キットの体と同じ id
  /** タカハヤ：渓流の淵の底層。緩い群れ、岩陰に寄る。強い正の走流性 */
  takahaya: {
    cruise: 1.2, cruiseVar: 0.35, hover: 0.15, burst: 12, flee: 5,
    glide: 0.2, accel: 2.4, decel: 1.4,
    turn: 3.2, turnAlarm: 9, turnLag: 0.13,
    drag: 1.8, rheo: 1, hold: 8,
    depth: [0.1, 0.45], nightDepth: [0.03, 0.2],
    sep: 1, align: 2.5, coh: 5,
    acts: { school: 0.35, hover: 0.35, forage: 0.3 },
    surfacePick: 0.25,
    // 雑食：水生昆虫の幼虫・落下昆虫・付着藻を食べる（渓流の底層で流下物と底生動物を拾う）。口は小さく、体長の 1 割ほどの獲物まで
    hunts: 6, gape: 0.1,
  },
  /** ドジョウ：底に腹をつけて休み、夜に動く。うなぎ型の連続した波。ときどき水面へ上がって空気を吸う（腸呼吸） */
  dojou: {
    cruise: 0.6, cruiseVar: 0.5, hover: 0.04, burst: 8, flee: 3,
    glide: 0.1, accel: 1.6, decel: 2.2,
    turn: 2.6, turnAlarm: 8, turnLag: 0.16,
    drag: 1.4, rheo: 0.5, hold: 3,
    depth: [0, 0.06], nightDepth: [0, 0.1],
    sep: 1.2, align: 0, coh: 0,
    acts: { school: 0, hover: 0.6, forage: 0.4 },
    surfacePick: 0.1, bottom: 0.1, nocturnal: true,
  },
  /** グッピー：上層を絶えず泳ぎ、緩く集まる。水面の餌をよくつつく */
  guppy: {
    cruise: 1.8, cruiseVar: 0.45, hover: 0.15, burst: 14, flee: 5,
    glide: 0.25, accel: 2.8, decel: 1.4,
    turn: 3.8, turnAlarm: 10, turnLag: 0.1,
    drag: 2.8, rheo: 0.6, hold: 3.5,
    depth: [0.6, 0.95], nightDepth: [0.3, 0.6],
    sep: 0.9, align: 2, coh: 5,
    acts: { school: 0.45, hover: 0.2, forage: 0.35 },
    surfacePick: 0.6,
  },
  /** カージナルテトラ：中・下層で密な群れを作り、向きをそろえる。夜は散って低く休む */
  cardinal: {
    cruise: 1.6, cruiseVar: 0.3, hover: 0.12, burst: 15, flee: 5,
    glide: 0.2, accel: 2.6, decel: 1.4,
    turn: 3.6, turnAlarm: 11, turnLag: 0.1,
    drag: 2.8, rheo: 0.6, hold: 4,
    depth: [0.25, 0.6], nightDepth: [0.08, 0.35],
    sep: 0.7, align: 3.5, coh: 7,
    acts: { school: 0.75, hover: 0.15, forage: 0.1 },
    surfacePick: 0.3,
  },
  /** カクレクマノミ：胸びれで漕ぎ、隠れ家（イソギンチャク）のそばで小回りして留まる。群れは作らず数匹が近くにいる */
  kakurekumanomi: {
    cruise: 0.9, cruiseVar: 0.3, hover: 0.2, burst: 8, flee: 3.5,
    glide: 0.1, accel: 3, decel: 2.4,
    turn: 4.6, turnAlarm: 10, turnLag: 0.08,
    drag: 1.6, rheo: 0.4, hold: 3,
    depth: [0.25, 0.6], nightDepth: [0.15, 0.4],
    sep: 1.4, align: 1, coh: 3,
    acts: { school: 0.15, hover: 0.6, forage: 0.25 },
    surfacePick: 0.15,
  },
  /** マハゼ：底に腹びれ（吸盤）で止まり、短く突進しては止まる。汽水の砂泥底 */
  mahaze: {
    cruise: 0.9, cruiseVar: 0.5, hover: 0.03, burst: 12, flee: 4,
    glide: 0.9, accel: 4, decel: 3,
    turn: 3, turnAlarm: 9, turnLag: 0.12,
    drag: 1.2, rheo: 0.5, hold: 4,
    depth: [0, 0.05], nightDepth: [0, 0.05],
    sep: 1.5, align: 0, coh: 0,
    acts: { school: 0, hover: 0.65, forage: 0.35 },
    surfacePick: 0, bottom: 0.12,
  },
} satisfies Record<string, SwimStyle>;
export type SwimSpecies = keyof typeof SWIM_STYLE;

/** 泳ぐ体の状態（Fish が持つ。保存しない） */
export interface SwimBody {
  x: number; y: number; z: number;
  heading: number;
  pitch: number;
  /** 水に対する速さ（頭の向き。m/秒）。描画の FishActor の速さ */
  speed: number;
  /** 推進の強さ（0..1。尾を打つ強さ。惰性で滑る間は小さい）。描画の FishActor の thrust */
  thrust: number;
  /** 曲がる速さ（rad/秒。描画の体の曲がり・胸びれへ） */
  turn: number;
  yawW: number;
  pitchV: number;
  /** 体が水から受けている流れ（m/秒） */
  sx: number; sy: number; sz: number;
  /** ゆっくり平均した流れ（走流性の判断に使う） */
  wx: number; wz: number;
  /** 突進と惰性の切り替え */
  bursting: boolean; gaitT: number;
  /** 逃げる跳び出しの経過（秒。< 0 = していない）と向き */
  escT: number; escYaw: number;
}

export function newSwimBody(): Omit<SwimBody, 'x' | 'y' | 'z' | 'heading' | 'pitch'> {
  return { speed: 0, thrust: 0.6, turn: 0, yawW: 0, pitchV: 0, sx: 0, sy: 0, sz: 0, wx: 0, wz: 0, bursting: true, gaitT: Math.random(), escT: -1, escYaw: 0 };
}

/** 行動から体への指示 */
export interface SwimCommand {
  /** 水に対して出したい速さ（m/秒） */
  want: number;
  /** 向きたい向き・上下の角度（rad） */
  yaw: number; pitch: number;
  /** 驚き（0..1。曲がる速さの上限が上がる） */
  alarm: number;
  /** 曲がる速さの倍率（定位・休息は小さい） */
  turnK: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** C 字の跳び出しを始める（yaw = 逃げる向き） */
export function startEscape(b: SwimBody, yaw: number) {
  if (b.escT >= 0 && b.escT < 0.3) return;
  b.escT = 0;
  b.escYaw = yaw;
}

/**
 * 体を dt 進める。flow = 体の中心・頭・尾の流れ（m/秒）、L = 体長（m）。
 * 位置は動かさない（地面に対する速度を out へ）：当たり判定と押し戻しは呼ぶ側。
 */
export function swimStep(b: SwimBody, st: SwimStyle, cmd: SwimCommand, flow: { c: number[]; head: number[]; tail: number[] } | null, dt: number, L: number, out: number[]) {
  // ---- 速さ：配布キットの突進と惰性の決まり（FishActor.update の drive。CC0）＋ 連続して泳ぐ魚は加速・減速に合わせて尾の強さが変わる
  let want = Math.max(0, cmd.want);
  const err = wrap(cmd.yaw - b.heading);
  want *= 1 - 0.3 * Math.min(1, Math.abs(err));
  const bl = want / Math.max(L, 1e-3);
  const inter = st.glide * (1 - smoothstep(1, 2.5, bl));
  let target = want, accel = want > b.speed ? st.accel : st.decel, thrustT: number;
  if (want <= 0) {
    // 止まる（底の魚の定位・休息）：尾を打たず、ひれだけで静かに止まる。突進と惰性の切り替えもしない
    thrustT = 0.05;
  } else if (inter < 0.05) {
    thrustT = clamp(0.8 + 0.35 * (want - b.speed) / Math.max(0.3 * L, want), 0.15, 1);
  } else {
    b.gaitT -= dt;
    if (b.gaitT <= 0) {
      b.bursting = !b.bursting;
      b.gaitT = b.bursting ? 0.3 + Math.random() * 0.4 : (0.3 + Math.random() * 1.1) * inter * 2.5;
    }
    if (b.bursting) { target = want * (1 + inter * 1.5); accel = 3; thrustT = 1; }
    else { target = 0; accel = 0.8; thrustT = 0.12; }
  }
  // C 字の跳び出し（逃げる向きへ体を急に曲げ、尾の一打ちで最高速へ。その後は惰性で落ちる）
  let yawCap = st.turn + (st.turnAlarm - st.turn) * cmd.alarm;
  let yawTo = cmd.yaw;
  if (b.escT >= 0) {
    b.escT += dt;
    const t = b.escT;
    // 跳び出しの一打ちを終えたら、減速中も前方の障害物を避けられるようにする。
    if (t < 0.15) yawTo = b.escYaw;
    if (t < 0.06) { yawCap = 26; b.speed *= 1 - Math.min(1, dt * 6); target = b.speed; thrustT = 1; }
    else if (t < 0.15) { yawCap = 10; target = st.burst * L; accel = 30; thrustT = 1; }
    else if (t < 0.6) { target = Math.max(want, st.flee * L); accel = st.decel * 2.5; }
    else b.escT = -1;
  }
  b.speed += (target - b.speed) * Math.min(1, dt * accel);
  b.thrust += (thrustT - b.thrust) * Math.min(1, dt * 6);

  // ---- 向き：曲がる速さに上限と遅れ（急に向きが変わらない）
  const e2 = wrap(yawTo - b.heading);
  const cap = yawCap * (b.escT >= 0 ? 1 : cmd.turnK);
  const yawGain = b.escT >= 0 && b.escT < 0.15 ? 18 : 5;
  b.yawW += (clamp(e2 * Math.min(yawGain, 1 / dt), -cap, cap) - b.yawW) * Math.min(1, dt / (b.escT >= 0 ? 0.03 : st.turnLag));
  // 頭と尾の流れの差で向きが揺れる（乱れ・流れの縁）
  let dist = 0;
  if (flow) {
    const rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
    const latH = flow.head[0] * rx + flow.head[2] * rz, latT = flow.tail[0] * rx + flow.tail[2] * rz;
    // 頭が横へ押された側へ頭が回る（向き +：前 (sin h, cos h) が +x 側へ回る）
    dist = clamp((latH - latT) / Math.max(L, 1e-3) * 0.5, -2, 2);
  }
  b.heading = wrap(b.heading + (b.yawW + dist) * dt);
  b.turn += (b.yawW + dist - b.turn) * Math.min(1, dt * 10);

  // 上下：ばねで寄せる（驚くと速い）
  const k = 3 + 4 * cmd.alarm;
  b.pitchV += (k * k * (clamp(cmd.pitch, -0.55, 0.55) - b.pitch) - 2 * k * b.pitchV) * Math.min(dt, 0.05);
  b.pitchV = clamp(b.pitchV, -1.6, 1.6);
  b.pitch = clamp(b.pitch + b.pitchV * dt, -0.6, 0.6);

  // ---- 水：体は流れに持っていかれる（小さい魚ほど速く）。走流性の判断用にゆっくり平均した流れも持つ
  if (flow) {
    const c = flow.c, kd = Math.min(1, dt * st.drag), kw = Math.min(1, dt / 1.5);
    b.sx += (c[0] - b.sx) * kd; b.sy += (c[1] * 0.5 - b.sy) * kd; b.sz += (c[2] - b.sz) * kd;
    b.wx += (c[0] - b.wx) * kw; b.wz += (c[2] - b.wz) * kw;
  } else {
    const kd = Math.min(1, dt * st.drag);
    b.sx -= b.sx * kd; b.sy -= b.sy * kd; b.sz -= b.sz * kd;
    b.wx -= b.wx * kd; b.wz -= b.wz * kd;
  }
  const cp = Math.cos(b.pitch);
  out[0] = Math.sin(b.heading) * cp * b.speed + b.sx;
  out[1] = Math.sin(b.pitch) * b.speed + b.sy;
  out[2] = Math.cos(b.heading) * cp * b.speed + b.sz;
  return out;
}

/** 尾を打つ速さ（Hz）：配布キットの FishActor と同じ式（旧の形の位相にも使う） */
export function tailHz(b: SwimBody, L: number): number {
  const bl = b.speed / Math.max(L, 0.05);
  return (4 * bl + 4) / 3 * (0.35 + 0.65 * b.thrust);
}

/**
 * 走流性：ゆっくりした流れ（体長/秒）に頭を向けて逆らう度合い（0..1）と、上流の向き。
 * 流れが弱すぎると反応せず、逆らえないほど強いと諦めて流される。
 */
export function rheotaxis(b: SwimBody, st: SwimStyle, L: number): { k: number; yaw: number; hold: number } {
  const u = Math.hypot(b.wx, b.wz);
  const ubl = u / Math.max(L, 1e-3);
  const k = st.rheo * smoothstep(0.25, 1.2, ubl) * (1 - 0.7 * smoothstep(st.hold, st.hold * 1.6, ubl));
  return { k, yaw: Math.atan2(-b.wx, -b.wz), hold: Math.min(u, st.hold * L) };
}
