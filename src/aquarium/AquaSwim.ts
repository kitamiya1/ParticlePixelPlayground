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
  // ---- 2026-12-15 出会いの種類を増やす（docs/aquarium/creature-roster/report.md）。どれも省略できる共通の性質で、AquaLife が扱う
  /**
   * 砂に潜る：砂の上で休む間に体を沈め、背と眼だけを出す（深く潜る種は全身を隠す）。潜っている間は見破られにくく（気づいて逃げる距離 × hide）、
   * ぎりぎりまで近づかれてから砂を巻き上げて跳び出す。depth = 潜り終えた時の体の中心の、砂面からの深さ（全長あたり。体高の半分より浅いと背が出る）。
   * when：'rest' = 休む（夜）時だけ・'alarm' = 驚いた後に潜って隠れる・'both' = 両方
   */
  bury?: { depth: number; hide: number; when: 'rest' | 'alarm' | 'both' };
  /** 石の上にとまる割合（腹びれの吸盤で石・流木の上に張り付く。底の魚の定位・休息の行き先を、周りより高い硬い面にする） */
  perch?: number;
  /** 同じ種が何体長まで近づくと追い払うか（縄張り。定位中の個体が突進する） */
  territory?: number;
  /** 膨らむ：挟まれた・すぐ近くで驚いた時に水を飲んで膨らむ。体の幅・高さの倍率（全長はほぼ変えない） */
  puff?: number;
  /**
   * 砂に掘った巣穴から体の前だけを出して、流れてくる餌を食べる（チンアナゴ）。out = 出している長さの割合（全長あたり）、
   * retreat = 近づかれると引っ込む距離（出している長さあたり）。夜は巣穴に入る。一匹が引っ込むと近くの仲間も続く
   */
  garden?: { out: number; retreat: number };
  // ---- 2026-12-16 大きな魚（ブラックバス・アロワナ・コイ。docs/aquarium/creature-fish1216/report.md）。どれも省略できる共通の性質
  /** カニを怖がる度合い（逃げ始める距離に掛ける。0 = カニから逃げない・1 = ふつう）。カニより何倍も大きい魚は小さく。省略 = 1 */
  bold?: number;
  /**
   * 待ち伏せの突進（オオクチバス）：定位中、前方 reach 体長以内に入った獲物（本物の餌・カニ）へ一気に突進して吸い込む。
   * crab = 狙うカニの甲幅の上限（全長あたり。これより大きいカニは狙わない）・spit = 吸い込んだカニを吐き出す強さ（0..1。カニは食べられない）・
   * cool = 次に狙うまで（秒）
   */
  strike?: { reach: number; crab: number; spit: number; cool: number };
  /** 水面の跳躍（アロワナ）：水面すぐ下で待ち、水面の物を下から狙って体の leap 倍の高さまで跳び上がって取る。水面より上のカニも狙う */
  leap?: number;
  /** 底をあさる（コイ）：口を底へ差し込み、砂ごと吸って鰓から出す（濁りの強さ 0..1）。口先に触れたカニを押しのける */
  grub?: number;
}

/**
 * コイ（真鯉・若魚）：底近くを緩い群れで泳ぎ、口を伸ばして底の砂泥ごと吸い込み、餌を選り分けて鰓から泥を出す（濁りが立つ）。
 * 胃が無く一日中あさる。餌が水面に浮けば水面へ上がってくる。カニは口先で押しのける
 */
const CARP: SwimStyle = {
  cruise: 0.7, cruiseVar: 0.35, hover: 0.1, burst: 10, flee: 4,
  glide: 0.3, accel: 2, decel: 1.4,
  turn: 2.2, turnAlarm: 8, turnLag: 0.16,
  drag: 0.9, rheo: 0.6, hold: 5,
  depth: [0.08, 0.45], nightDepth: [0.04, 0.25],
  sep: 1.2, align: 1.5, coh: 4,
  acts: { school: 0.35, hover: 0.15, forage: 0.5 },
  surfacePick: 0.12, hunts: 10, gape: 0.1, bold: 0.45, grub: 0.8,
};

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
  // ---- 2026-12-15 出会いの種類を増やす。配布キット（Fish Kit。CC0）の形と泳ぎに、資料から決めた泳ぎ方と習性を足す。
  //      資料・基準個体・値の理由・未確認点は docs/aquarium/creature-roster/report.md。速さは体長あたり（キットの cruise・glide も参照）
  /** カワムツ：渓流の淵の表層で、上から落ちてくる虫を待ち受ける（落下昆虫を好む）。木や岩の陰に多い */
  kawamutsu: {
    cruise: 1.3, cruiseVar: 0.35, hover: 0.15, burst: 13, flee: 5,
    glide: 0.25, accel: 2.4, decel: 1.4,
    turn: 3.4, turnAlarm: 10, turnLag: 0.12,
    drag: 1.8, rheo: 0.8, hold: 6,
    depth: [0.55, 0.95], nightDepth: [0.1, 0.4],
    sep: 1.1, align: 2, coh: 5,
    acts: { school: 0.3, hover: 0.45, forage: 0.25 },
    surfacePick: 0.7, hunts: 6, gape: 0.14,
  },
  /** オイカワ（雄・婚姻色）：瀬の流れの速い浅い所を速く泳ぎ、緩い群れを作る。強い流れに頭を向けて留まる */
  oikawa_male: {
    cruise: 1.8, cruiseVar: 0.4, hover: 0.15, burst: 15, flee: 6,
    glide: 0.3, accel: 2.8, decel: 1.4,
    turn: 3.6, turnAlarm: 11, turnLag: 0.1,
    drag: 1.6, rheo: 1, hold: 9,
    depth: [0.3, 0.7], nightDepth: [0.1, 0.35],
    sep: 1.2, align: 2.5, coh: 6,
    acts: { school: 0.5, hover: 0.3, forage: 0.2 },
    surfacePick: 0.35, hunts: 5, gape: 0.1,
  },
  /** ヨシノボリ：腹びれの吸盤で石に張り付き、石から石へ短く跳ぶ。流れにも流されにくい。石の上に縄張りを持つ */
  yoshinobori: {
    cruise: 0.8, cruiseVar: 0.5, hover: 0.02, burst: 14, flee: 4,
    glide: 0.95, accel: 5, decel: 4,
    turn: 3.6, turnAlarm: 10, turnLag: 0.1,
    drag: 1.0, rheo: 0.9, hold: 12,
    depth: [0, 0.05], nightDepth: [0, 0.05],
    sep: 2, align: 0, coh: 0,
    acts: { school: 0, hover: 0.7, forage: 0.3 },
    surfacePick: 0, bottom: 0.09, perch: 0.7, territory: 2.5, hunts: 5, gape: 0.14,
  },
  /** カマツカ：砂底で口を伸ばして砂ごと吸い、餌を濾す。驚くと砂に潜り、眼だけを出して辺りをうかがう */
  kamatsuka: {
    cruise: 0.6, cruiseVar: 0.5, hover: 0.03, burst: 10, flee: 3.5,
    glide: 0.6, accel: 3, decel: 2.6,
    turn: 2.8, turnAlarm: 9, turnLag: 0.14,
    drag: 1.2, rheo: 0.7, hold: 6,
    depth: [0, 0.05], nightDepth: [0, 0.05],
    sep: 1.6, align: 0, coh: 0,
    acts: { school: 0, hover: 0.45, forage: 0.55 },
    surfacePick: 0, bottom: 0.07, bury: { depth: 0.02, hide: 0.35, when: 'alarm' },
  },
  /** シマドジョウ：川の砂底で体を砂に埋め、頭を出して休む。夜に動く */
  shimadojou: {
    cruise: 0.5, cruiseVar: 0.5, hover: 0.03, burst: 8, flee: 3,
    glide: 0.1, accel: 1.8, decel: 2.2,
    turn: 2.6, turnAlarm: 8, turnLag: 0.16,
    drag: 1.3, rheo: 0.6, hold: 4,
    depth: [0, 0.05], nightDepth: [0, 0.08],
    sep: 1.3, align: 0, coh: 0,
    acts: { school: 0, hover: 0.55, forage: 0.45 },
    surfacePick: 0, bottom: 0.07, nocturnal: true, bury: { depth: 0.02, hide: 0.4, when: 'both' },
  },
  /** ドンコ：岩陰でじっと待ち、近づいた小魚・エビ・カニを大きな口で吸い込む（待ち伏せ）。夜に動く */
  donko: {
    cruise: 0.5, cruiseVar: 0.5, hover: 0.01, burst: 12, flee: 3,
    glide: 0.9, accel: 5, decel: 4,
    turn: 2.4, turnAlarm: 9, turnLag: 0.15,
    drag: 1.0, rheo: 0.5, hold: 4,
    depth: [0, 0.05], nightDepth: [0, 0.05],
    sep: 3, align: 0, coh: 0,
    acts: { school: 0, hover: 0.8, forage: 0.2 },
    surfacePick: 0, bottom: 0.1, nocturnal: true, hunts: 5, gape: 0.3,
  },
  /** ヤマメ（幼魚・パー）：流れに頭を向けて定位し、流れてくる虫に跳びつく。単独で縄張りを持ち、とても臆病 */
  yamame: {
    cruise: 1.2, cruiseVar: 0.3, hover: 0.4, burst: 18, flee: 7,
    glide: 0.25, accel: 3, decel: 1.6,
    turn: 3.4, turnAlarm: 12, turnLag: 0.1,
    drag: 1.4, rheo: 1, hold: 12,
    depth: [0.25, 0.7], nightDepth: [0.05, 0.3],
    sep: 2.5, align: 0.5, coh: 2,
    acts: { school: 0.1, hover: 0.6, forage: 0.3 },
    surfacePick: 0.5, hunts: 8, gape: 0.15, territory: 3,
  },
  /** モツゴ：池や水路の中・下層で緩く群れ、何でもつつく雑食 */
  motsugo: {
    cruise: 1.3, cruiseVar: 0.4, hover: 0.15, burst: 13, flee: 5,
    glide: 0.25, accel: 2.6, decel: 1.4,
    turn: 3.6, turnAlarm: 10, turnLag: 0.11,
    drag: 2.2, rheo: 0.5, hold: 3.5,
    depth: [0.2, 0.6], nightDepth: [0.05, 0.3],
    sep: 1, align: 2.2, coh: 5,
    acts: { school: 0.4, hover: 0.25, forage: 0.35 },
    surfacePick: 0.3, hunts: 5, gape: 0.12,
  },
  /** クサフグ：胸びれでゆっくり泳ぎ、底の小動物をかじる。砂に潜る習性があり、挟まれると水を飲んで膨らむ */
  kusafugu: {
    cruise: 0.8, cruiseVar: 0.4, hover: 0.25, burst: 7, flee: 3,
    glide: 0.5, accel: 2.4, decel: 2.2,
    turn: 3.8, turnAlarm: 8, turnLag: 0.12,
    drag: 1.4, rheo: 0.4, hold: 3,
    depth: [0.05, 0.4], nightDepth: [0, 0.05],
    sep: 1.5, align: 1, coh: 4,
    acts: { school: 0.25, hover: 0.35, forage: 0.4 },
    surfacePick: 0.05, hunts: 5, gape: 0.15, puff: 1.75, bury: { depth: 0.08, hide: 0.4, when: 'rest' },
  },
  /** ボラ（幼魚）：河口の水面近くを密な群れで泳ぐ */
  bora: {
    cruise: 1.6, cruiseVar: 0.35, hover: 0.15, burst: 15, flee: 6,
    glide: 0.3, accel: 2.6, decel: 1.4,
    turn: 3.2, turnAlarm: 10, turnLag: 0.12,
    drag: 1.8, rheo: 0.6, hold: 5,
    depth: [0.65, 0.95], nightDepth: [0.3, 0.6],
    sep: 0.9, align: 3.5, coh: 7,
    acts: { school: 0.7, hover: 0.1, forage: 0.2 },
    surfacePick: 0.4,
  },
  /** ゴンズイ（幼魚）：密に寄り集まった玉（ゴンズイ玉）のまま底の近くを転がるように動く。ひれに毒の棘 */
  gonzui: {
    cruise: 1.0, cruiseVar: 0.25, hover: 0.1, burst: 8, flee: 4,
    glide: 0.1, accel: 2.2, decel: 1.6,
    turn: 3, turnAlarm: 9, turnLag: 0.12,
    drag: 1.6, rheo: 0.5, hold: 3,
    depth: [0.03, 0.2], nightDepth: [0.03, 0.3],
    sep: 0.45, align: 3, coh: 9,
    acts: { school: 0.9, hover: 0.05, forage: 0.05 },
    surfacePick: 0,
  },
  /** チンアナゴ：砂に掘った巣穴から体の 3 分の 1 ほどを出し、流れてくる動物プランクトンを食べる。近づかれると全身を引っ込める */
  chinanago: {
    cruise: 0.1, cruiseVar: 0.3, hover: 0.05, burst: 2, flee: 1,
    glide: 0.2, accel: 2, decel: 2,
    turn: 2, turnAlarm: 6, turnLag: 0.2,
    drag: 0, rheo: 1, hold: 2,
    depth: [0, 0.3], nightDepth: [0, 0],
    sep: 1, align: 0, coh: 0,
    acts: { school: 0, hover: 0.6, forage: 0.4 },
    surfacePick: 0, garden: { out: 0.35, retreat: 1.6 },
  },
  /** キュウセン：昼は砂や岩の上を胸びれで泳いで小さな甲殻類・貝を探し、夜は砂に潜って眠る */
  kyusen: {
    cruise: 1.1, cruiseVar: 0.4, hover: 0.2, burst: 12, flee: 5,
    glide: 0.5, accel: 2.6, decel: 2,
    turn: 3.6, turnAlarm: 10, turnLag: 0.1,
    drag: 1.4, rheo: 0.4, hold: 4,
    depth: [0.08, 0.4], nightDepth: [0, 0.03],
    sep: 1.5, align: 1, coh: 4,
    acts: { school: 0.2, hover: 0.3, forage: 0.5 },
    surfacePick: 0, hunts: 6, gape: 0.15, bury: { depth: 0.14, hide: 0.6, when: 'rest' },
  },
  // ---- 2026-12-16 大きな魚（配布キットの形。資料・基準個体・値の理由・未確認点は docs/aquarium/creature-fish1216/report.md）
  /**
   * オオクチバス（若魚）：物陰で頭を前へ向けて留まり（定位が主）、近づいた獲物へ一気に突進して大きな口で吸い込む待ち伏せ型。
   * 大きくなるほど水生昆虫・甲殻類・魚を食べる。カニは怖がらず（bold）、口に入る大きさなら吸い込むが、硬い殻のカニは吐き出す
   */
  blackbass: {
    cruise: 0.8, cruiseVar: 0.4, hover: 0.08, burst: 14, flee: 4,
    glide: 0.6, accel: 3.4, decel: 2.2,
    turn: 2.8, turnAlarm: 9, turnLag: 0.12,
    drag: 0.9, rheo: 0.5, hold: 5,
    depth: [0.2, 0.6], nightDepth: [0.1, 0.4],
    sep: 3, align: 0.5, coh: 2,
    acts: { school: 0.1, hover: 0.65, forage: 0.25 },
    surfacePick: 0.15, hunts: 7, gape: 0.3, bold: 0.12, strike: { reach: 2.4, crab: 0.26, spit: 0.85, cool: 18 },
  },
  /**
   * シルバーアロワナ（若魚）：水面のすぐ下を体をほとんど曲げずにゆっくり巡回し（上向きの大きな口・下あごのひげ）、
   * 水面の虫や水面より上の獲物へ下から跳び上がって取る。単独で、同じ種を追い払う
   */
  silverarowana: {
    cruise: 0.55, cruiseVar: 0.3, hover: 0.1, burst: 9, flee: 3.5,
    glide: 0.35, accel: 1.8, decel: 1.2,
    turn: 1.6, turnAlarm: 6, turnLag: 0.2,
    drag: 0.7, rheo: 0.4, hold: 3,
    depth: [0.85, 0.97], nightDepth: [0.7, 0.92],
    sep: 3, align: 0.5, coh: 1.5,
    acts: { school: 0.55, hover: 0.25, forage: 0.2 },
    surfacePick: 0.95, hunts: 8, gape: 0.25, bold: 0.25, leap: 0.6, territory: 2,
  },
  /** アジアアロワナ（紅龍・若魚）：シルバーと同じく水面のすぐ下を巡回し、跳び上がって取る。体高があり、やや深い所も使う */
  asianarowana: {
    cruise: 0.5, cruiseVar: 0.3, hover: 0.12, burst: 8, flee: 3.5,
    glide: 0.35, accel: 1.8, decel: 1.2,
    turn: 1.7, turnAlarm: 6, turnLag: 0.2,
    drag: 0.7, rheo: 0.4, hold: 3,
    depth: [0.75, 0.96], nightDepth: [0.6, 0.9],
    sep: 3, align: 0.5, coh: 1.5,
    acts: { school: 0.5, hover: 0.3, forage: 0.2 },
    surfacePick: 0.9, hunts: 8, gape: 0.25, bold: 0.25, leap: 0.45, territory: 2,
  },
  /** イシガキカエルウオ（2026-12-16）：浅い礁の岩・生きたサンゴの上に腹びれで止まり、頭を上げて辺りを見る。
   *  岩の表面の藻を短くついばみ、驚くと岩陰へ跳んで逃げる。同じ種を追い払う（ヨシノボリの石の上の暮らしに近い） */
  ishigakikaeruuo: {
    cruise: 0.7, cruiseVar: 0.5, hover: 0.02, burst: 12, flee: 4,
    glide: 0.9, accel: 5, decel: 4,
    turn: 3.8, turnAlarm: 10, turnLag: 0.1,
    drag: 1.0, rheo: 0.6, hold: 8,
    depth: [0, 0.1], nightDepth: [0, 0.05],
    sep: 2.5, align: 0, coh: 0,
    acts: { school: 0, hover: 0.75, forage: 0.25 },
    surfacePick: 0, bottom: 0.1, perch: 0.85, territory: 3, hunts: 3, gape: 0.08,
  },
  magoi: CARP,
  // 錦鯉はコイの品種（Cyprinus carpio）。泳ぎ方と習性は真鯉と同じで、色と模様だけが違う（配布キットの 4 品種の形）
  nishikigoi: CARP, koi_kohaku: CARP, koi_showa: CARP, koi_ogon: CARP,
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
