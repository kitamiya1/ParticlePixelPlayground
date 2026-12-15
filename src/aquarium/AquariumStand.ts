// 水槽の外側の定義（ゲームロジック側。Three.js に依存しない）：水槽台・濾過槽（サンプ）・配管・部屋。
// 位置関係（上から）：水槽本体（y 0〜13）→ 底板・台の天板（y -1〜0）→ 水槽台の箱（y -12〜-1）の中に濾過槽 → 部屋の床（y -12）。
// - 排水管（drain）：水面の少し下に開いた縦穴（透明な管の上端）から真下へ。水槽の底・台の天板を貫いて濾過槽の落水室へ。
// - 給水管（ret）：ポンプ室の吸い込み口 → ポンプ → 台の中を回って天板・水槽の底を貫き、水槽の奥の水中へ吐き出す。
// - 滝へ戻る管（fall。2026-12-03）：ポンプ室の別の吸い込み口 → 台の中を奥へ → 天板を貫いて水槽の裏を立ち上がり、ガラスの上を越えて
//   滝の頂上の上で下へ開く。濾過槽の水はここを通って滝になり水槽へ戻る。カニが濾過槽から水槽へ帰る道（管の中は給水管と同じ区画 'return'）。
// - 管を通れるかは、管の内径とカニの体（当たり判定の球）の大きさだけで決まる（見えない格子は無い）：PIPE_R。
// - 濾過槽：落水室 →（下をくぐる仕切り）→ スポンジ室 →（越流の仕切り）→ ろ材室 →（越流・水位差）→ ポンプ室。
// 当たり判定はすべて距離関数（箱・円柱・管）で、AquariumWorld.contactSolid が水槽の中身と合わせて使う。
// 見た目は AquariumStandBuild（三角形）と AquariumPlumbingFx（透明な管・水面・水流）が、この定義から作る。

import { clamp } from '../core/math';
import { ApartmentField, HOME_BOUNDS, indexSolids, unionBoxes } from './ApartmentField';
export { sdBox } from './aquaConst';
import { TANK, sdBox } from './aquaConst';
import { previewDistance, replaced, FIELD_TRIAL, applyLayoutTo, boxCenter, effXf, PIPE_BASE, pipeOf, returnFittings, registerField, type FieldEntry, type FieldOps, type FieldXf } from './AquaField';
import { indentAttrs, SoftTop } from './AquaIndent';
import { buildFieldProps, type FieldPropInst } from './AquaFieldProps';

export type Vec3 = [number, number, number];

/**
 * 管の内径（2026-12-03）。カニの当たり判定の球の半径がこれより小さければ通れる（ソフトシェルは壁・天井へは体を縮められる：GROWTH_MUL.squeeze）
 * - drain：水槽 → 濾過槽の入り口。小さい体だけが通れる（脱皮 2 回まで。柔らかければ 4 回目まで）
 * - fall：濾過槽 → 滝の頂上の帰り道。入り口より太い（濾過槽の中で脱皮して大きくなっても、柔らかいうちに帰れる。最後の段階でも柔らかければ通れる）
 * - ret：給水管（水中の吐き出し口へ。従来の太さ）
 */
export const PIPE_R = { drain: 0.31, fall: 0.36, ret: 0.42 } as const;

/** カニのいる区画（カメラ・表示・水の判定に使う） */
export type Region = 'tank' | 'drain' | 'return' | 'sump' | 'stand' | 'room';
export const REGION_LABEL: Record<Region, string> = { tank: '水槽', drain: '排水管', return: '給水管', sump: '濾過槽', stand: '水槽台', room: '部屋' };

const G = TANK.glass;

/** 水槽の底板（ガラスの内側）と台の天板（ガラスの外へ張り出す） */
export const DECK = {
  y0: -1.0,
  boardTop: -0.35,
  top: TANK.floorY,
  plate: { minX: TANK.minX - G, maxX: TANK.maxX + G, minZ: TANK.minZ - G, maxZ: TANK.maxZ + G },
  board: { minX: TANK.minX - G - 1.4, maxX: TANK.maxX + G + 1.4, minZ: TANK.minZ - G - 1.4, maxZ: TANK.maxZ + G + 1.4 },
} as const;

/** 水槽台の箱（中は空洞。前面は 3 枚の扉で、右の扉が開いている） */
export const CABINET = {
  minX: TANK.minX - G - 1.0,
  maxX: TANK.maxX + G + 1.0,
  minZ: TANK.minZ - G - 1.0,
  maxZ: TANK.maxZ + G + 1.0,
  minY: -12,
  maxY: DECK.y0,
  wall: 0.4,
  /** 台の中の床の上面 */
  floorTop: -11.6,
  /** 扉の上の桟の下端 */
  railY: -1.4,
} as const;

/** 住戸・ベランダの探索範囲。LDKの床は既存の水槽台下端に合わせる。 */
export const ROOM = HOME_BOUNDS;

export interface Chamber {
  id: 'drop' | 'sponge' | 'media' | 'pump';
  name: string;
  /** 内側の x の範囲（仕切りの面まで） */
  x0: number;
  x1: number;
  /** 水面の高さ */
  level: number;
}

/** 濾過槽（透明なアクリルの箱。上は開いていて、上縁には内向きのつば） */
export const SUMP = {
  minX: -9.5,
  maxX: 8.5,
  minZ: -7.0,
  maxZ: 7.8,
  bottomY: CABINET.floorTop,
  floorTop: CABINET.floorTop + 0.15,
  rimY: -7.0,
  wall: 0.12,
  /** 上縁のつばの幅・厚み（カニが歩ける） */
  flange: 0.6,
  flangeT: 0.12,
  /** 仕切りの位置（x）と種類：under = 下をくぐる、over = 上を越える */
  baffles: [
    { x: -4.5, kind: 'under' as const, top: -7.0, bottom: -10.45 },
    { x: -0.5, kind: 'over' as const, top: -7.75, bottom: CABINET.floorTop + 0.15 },
    { x: 4.0, kind: 'over' as const, top: -7.9, bottom: CABINET.floorTop + 0.15 },
  ],
  chambers: [
    { id: 'drop', name: '落水室', x0: -9.38, x1: -4.56, level: -7.6 },
    { id: 'sponge', name: 'スポンジ室', x0: -4.44, x1: -0.56, level: -7.6 },
    { id: 'media', name: 'ろ材室', x0: -0.44, x1: 3.94, level: -7.85 },
    { id: 'pump', name: 'ポンプ室', x0: 4.06, x1: 8.38, level: -8.5 },
  ] as Chamber[],
} as const;

/** 濾過槽の内側の範囲 */
export const SUMP_IN = {
  minX: SUMP.minX + SUMP.wall,
  maxX: SUMP.maxX - SUMP.wall,
  minZ: SUMP.minZ + SUMP.wall,
  maxZ: SUMP.maxZ - SUMP.wall,
} as const;

/** 水槽の裏の棚（2026-12-03：天板の高さ = 照明の上面の少し下。照明の後ろの端から歩いて移れる） */
export const RACK = { x0: 1.0, x1: 15.5, z0: -16.6, z1: -11.36, top: 13.4 } as const;
/** 棚に立てかけた板（傾き rad・厚み・z の範囲） */
export const RAMP = { angle: (40 * Math.PI) / 180, thick: 0.3, z0: -15.6, z1: -12.6 } as const;

// ---------------- 形の部品 ----------------

export interface Box {
  min: Vec3;
  max: Vec3;
}

/**
 * スイッチ付きの電源タップ（水槽台の中の床。ポンプ室の右のアクリル越し・開いた扉から見える）：範囲・床の高さ・本体の高さ・
 * 口の数と間隔・プラグを差した口・切ってある口（初期状態）。
 * 2026-12-03：スイッチ（シーソー）は手前の側面に付け替えた（床に立ったカニのハサミが届く）。動く部品は AquaEquip の SwitchBank。
 * 口ごとの機器：plug = ポンプ（濾過）、light = 水槽の照明、air = エアポンプ（2026-12-04。AquaAir）。4 口目は何も差していない
 */
export const POWER_STRIP = { x0: 10.2, x1: 17.4, z0: 2.7, z1: 3.75, y0: -11.6, h: 0.62, n: 4, pitch: 1.8, plug: 1, light: 2, air: 0, off: [3] as number[] } as const;

/**
 * 濾過槽の蓋（2026-12-03）：上縁に載せた透明なアクリルの板。配管（排水管・給水管・滝へ戻る管）とポンプのコードの所だけ丸く開いている
 * （穴は管の外径にぴったりで、管の壁がふさぐ）。濾過槽の中からは、どの大きさの体でも上へ出られない（帰り道は滝へ戻る管だけ）。
 * 外からは蓋の上に乗って、中を見下ろせる
 */
export const SUMP_LID = { t: 0.12, cableX: 7.55, cableZ: -5.3, cableRadius: .105 } as const;

/** 動く物・調整で位置の変わる物（照明・エサの袋）の当たり判定。AquaEquip が登録する。box = 外接の箱（遠い点は箱までの距離で済ます） */
export interface Mover {
  readonly name: string;
  readonly box: Box;
  sd(x: number, y: number, z: number): number;
}

/** 見た目の種類（AquariumStandBuild が色・作りを決める） */
export type PartLook = 'cabinet' | 'door' | 'sponge' | 'wool' | 'basket' | 'pump' | 'box' | 'bucket' | 'rug' | 'book' | 'can' | 'rack' | 'bag' | 'strip' | 'switch' | 'plug' | 'sand2' | 'rock2';

export interface BoxPart extends Box {
  top?:SoftTop;
  look: PartLook;
  name: string;
  /** フィールドの配置データの ID（AquaField。組み立て時に付ける） */
  fid?: string;
  /** 色の番号（同じ種類での色違い） */
  tint?: number;
}

/** 縦の円柱（バケツ・缶など） */
export interface CylPart {
  look: PartLook;
  name: string;
  /** フィールドの配置データの ID（AquaField。組み立て時に付ける） */
  fid?: string;
  c: [number, number];
  r: number;
  y0: number;
  y1: number;
  tint?: number;
}

/** y 軸まわりに回した箱（開いた扉）。中心・半分の大きさ・回転角 */
export interface OrientedPart {
  look: PartLook;
  name: string;
  /** フィールドの配置データの ID（AquaField。組み立て時に付ける） */
  fid?: string;
  c: Vec3;
  half: Vec3;
  rot: number;
}

/** 箱の移動と倍率（中心まわり。回転は使わない） */
function boxXf(b: Box, x: FieldXf): Box {
  const c = boxCenter(b);
  const h = [0, 1, 2].map((k) => ((b.max[k] - b.min[k]) / 2) * Math.abs(x.s[k]));
  return { min: [c[0] + x.t[0] - h[0], c[1] + x.t[1] - h[1], c[2] + x.t[2] - h[2]] as Vec3, max: [c[0] + x.t[0] + h[0], c[1] + x.t[1] + h[1], c[2] + x.t[2] + h[2]] as Vec3 };
}

/** 水槽台・設備・家具の名前（フィールドエディターの一覧。共通の登録 registerField の label） */
const STAND_LABEL: Record<string, string> = {
  step1: '段の箱 1', step2: '段の箱 2', step3: '段の箱 3', step4: '段の箱 4', step5: '段の箱 5', step6: '段の箱 6',
  floor: '台の底板', left: '台の左の板', right: '台の右の板', back: '台の奥の板', rail: '扉の上の桟', doorL: '左の扉', doorM: '中の扉', doorR: '右の扉（開）',
  sponge1: 'スポンジ 1', sponge2: 'スポンジ 2', wool: 'ウールマット', spongeWall: 'スポンジの壁', basket1: 'ろ材かご 1', basket2: 'ろ材かご 2', basket3: 'ろ材かご 3',
  basket3_1: 'かごの段 1', basket3_2: 'かごの段 2', basket5: '奥の低いかご', wool2: '帰り道の段 1', wool3: '帰り道の段 2', basketR1: '帰り道のかご 1', basketR2: '帰り道のかご 2', basketR3: '帰り道のかご 3',
  pump: 'ポンプ', motor: 'モーター', rug: 'ラグ', books1: '本の山', books2: '本の山（上）', carton: '段ボール箱', bucket: 'バケツ', foodcan: 'エサの缶',
  rackTop: '棚の天板', rackMid: '棚の中段', rackPost: '棚の柱', rackBox: '棚の箱', ramp: '立てかけた板', doormat: '足ふき', magazine: '雑誌',
  powerStrip: '電源タップ', plug: 'プラグ（ポンプ）', plug2: 'プラグ（照明）', plug3: 'プラグ（エアポンプ）',
};

/** 一覧の分類（見た目の種類と名前から） */
function standCat(name: string, look: PartLook): string {
  if (look === 'cabinet' || look === 'door') return '水槽台';
  if (look === 'sponge' || look === 'wool' || look === 'basket' || look === 'pump') return '濾過槽の中身';
  if (name.startsWith('step') || look === 'strip' || look === 'plug') return '台の中';
  if (look === 'rack' || look === 'bag' || name === 'rackBox') return '裏の棚';
  return '部屋の家具';
}

export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { min: [x0, y0, z0], max: [x1, y1, z1] };
}

function sdCyl(x: number, y: number, z: number, c: CylPart): number {
  const dx = Math.hypot(x - c.c[0], z - c.c[1]) - c.r;
  const dy = Math.max(c.y0 - y, y - c.y1);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}

function sdOriented(x: number, y: number, z: number, o: OrientedPart): number {
  const dx = x - o.c[0], dz = z - o.c[2];
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  // ワールド → 箱のローカル（rot だけ逆に回す）
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return sdBox(lx, y - o.c[1], lz, { min: [-o.half[0], -o.half[1], -o.half[2]], max: [o.half[0], o.half[1], o.half[2]] });
}

/** z 軸まわりに傾けた箱（棚に立てかけた板）。中心・半分の大きさ・傾き（rad。+x の端が下がる向き） */
export interface TiltPart {
  look: PartLook;
  name: string;
  /** フィールドの配置データの ID（AquaField。組み立て時に付ける） */
  fid?: string;
  c: Vec3;
  half: Vec3;
  rot: number;
}

export function sdTilted(x: number, y: number, z: number, o: TiltPart): number {
  const dx = x - o.c[0], dy = y - o.c[1];
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  // ワールド → 箱のローカル（板の長さの向き = (cos, −sin)、上面の法線 = (sin, cos)）
  return sdBox(dx * c - dy * s, dx * s + dy * c, z - o.c[2], { min: [-o.half[0], -o.half[1], -o.half[2]], max: [o.half[0], o.half[1], o.half[2]] });
}

function inBox(b: Box, x: number, y: number, z: number, m = 0): boolean {
  return x > b.min[0] - m && x < b.max[0] + m && y > b.min[1] - m && y < b.max[1] + m && z > b.min[2] - m && z < b.max[2] + m;
}

// ---------------- 管 ----------------

interface Seg {
  a: Vec3;
  u: Vec3;
  len: number;
  s0: number;
}

/** 管の中心線への最も近い点の情報（毎回の割り当てを避けて使い回す） */
export interface PipeHit {
  /** 中心線までの距離 */
  d: number;
  /** 中心線に沿った位置（0..length） */
  s: number;
  /** 端の外側か（-1 = 始点の外, 1 = 終点の外, 0 = 管の範囲） */
  end: -1 | 0 | 1;
  /** 端の外側のとき、端の面からの距離と、軸からの距離 */
  axial: number;
  radial: number;
  seg: number;
}

/**
 * 管：折れ線の中心線（角は丸める）+ 内径・肉厚。両端は開いている。
 * - wall：管の壁（肉厚の筒。端は丸い縁）までの距離 → 当たり判定
 * - interior：管の中（端は平らに切る）までの距離。負なら管の中 → 管が貫く物（砂・底板・天板・ポンプ）を削る
 */
export class Pipe {
  readonly pts: Vec3[];
  readonly segs: Seg[] = [];
  readonly length: number;
  readonly rMid: number;
  readonly halfT: number;
  readonly outer: number;
  readonly box: Box;
  private readonly hit: PipeHit = { d: 0, s: 0, end: 0, axial: 0, radial: 0, seg: 0 };

  constructor(readonly name: string, corners: Vec3[], readonly inner: number, wall: number, fillet = 0) {
    this.pts = fillet > 0 ? filletPolyline(corners, fillet) : corners.map((p) => [...p] as Vec3);
    let s = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      if (len < 1e-6) continue;
      this.segs.push({ a, u: [d[0] / len, d[1] / len, d[2] / len], len, s0: s });
      s += len;
    }
    this.length = s;
    this.rMid = inner + wall * 0.5;
    this.halfT = wall * 0.5;
    this.outer = inner + wall;
    const m = this.outer + 0.6;
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const p of this.pts) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k] - m);
      max[k] = Math.max(max[k], p[k] + m);
    }
    this.box = { min, max };
  }

  /** 中心線に最も近い点（結果は使い回しの PipeHit） */
  closest(x: number, y: number, z: number): PipeHit {
    let best = Infinity, bs = 0, bseg = 0, bt = 0, braw = 0;
    for (let i = 0; i < this.segs.length; i++) {
      const g = this.segs[i];
      const vx = x - g.a[0], vy = y - g.a[1], vz = z - g.a[2];
      const raw = vx * g.u[0] + vy * g.u[1] + vz * g.u[2];
      const t = clamp(raw, 0, g.len);
      const qx = vx - g.u[0] * t, qy = vy - g.u[1] * t, qz = vz - g.u[2] * t;
      const d2 = qx * qx + qy * qy + qz * qz;
      if (d2 < best) {
        best = d2;
        bs = g.s0 + t;
        bseg = i;
        bt = t;
        braw = raw;
      }
    }
    const h = this.hit;
    h.d = Math.sqrt(best);
    h.s = bs;
    h.seg = bseg;
    h.end = 0;
    const g = this.segs[bseg];
    if (bseg === 0 && bt <= 0 && braw < 0) {
      h.end = -1;
      h.axial = -braw;
    } else if (bseg === this.segs.length - 1 && bt >= g.len && braw > g.len) {
      h.end = 1;
      h.axial = braw - g.len;
    }
    if (h.end !== 0) h.radial = Math.sqrt(Math.max(0, best - h.axial * h.axial));
    return h;
  }

  /** 管の壁までの距離 */
  wall(x: number, y: number, z: number): number {
    if (!inBox(this.box, x, y, z)) return boxOutside(this.box, x, y, z) + 0.5;
    const h = this.closest(x, y, z);
    if (h.end !== 0) return Math.hypot(h.radial - this.rMid, h.axial) - this.halfT;
    return Math.abs(h.d - this.rMid) - this.halfT;
  }

  /** 管の中までの距離（負 = 管の中）。端は平らに切る */
  interior(x: number, y: number, z: number): number {
    if (!inBox(this.box, x, y, z)) return boxOutside(this.box, x, y, z) + 0.5;
    const h = this.closest(x, y, z);
    if (h.end !== 0) return Math.max(h.radial - this.inner, h.axial);
    return h.d - this.inner;
  }

  pointAt(s: number, out: Vec3 = [0, 0, 0]): Vec3 {
    const g = this.segAt(s);
    const t = clamp(s - g.s0, 0, g.len);
    out[0] = g.a[0] + g.u[0] * t;
    out[1] = g.a[1] + g.u[1] * t;
    out[2] = g.a[2] + g.u[2] * t;
    return out;
  }

  tangentAt(s: number): Vec3 {
    return this.segAt(s).u;
  }

  private segAt(s: number): Seg {
    let g = this.segs[0];
    for (const q of this.segs) if (s >= q.s0) g = q;
    return g;
  }
}

function boxOutside(b: Box, x: number, y: number, z: number): number {
  const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
  const dy = Math.max(b.min[1] - y, 0, y - b.max[1]);
  const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
  return Math.sqrt(dx*dx + dy*dy + dz*dz);
}

/** 折れ線の角を丸める（角ごとに二次ベジェで 6 分割。半径は隣の辺の半分まで） */
function filletPolyline(c: Vec3[], radius: number): Vec3[] {
  const out: Vec3[] = [[...c[0]] as Vec3];
  for (let i = 1; i < c.length - 1; i++) {
    const p = c[i], a = c[i - 1], b = c[i + 1];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]);
    const r = Math.min(radius, la * 0.5, lb * 0.5);
    const p0: Vec3 = [p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r, p[2] + ((a[2] - p[2]) / la) * r];
    const p2: Vec3 = [p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r, p[2] + ((b[2] - p[2]) / lb) * r];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      out.push([u * u * p0[0] + 2 * u * t * p[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p[1] + t * t * p2[1], u * u * p0[2] + 2 * u * t * p[2] + t * t * p2[2]]);
    }
  }
  out.push([...c[c.length - 1]] as Vec3);
  return out;
}

// ---------------- 水の流れ ----------------

/** 流れ：目標の速度と、そこへ寄せる強さ（1/秒）。ride = 管の中（重力・ジャンプ・遊泳なし） */
export interface Flow {
  vx: number;
  vy: number;
  vz: number;
  k: number;
  ride: boolean;
  /** 水槽の中の開いた水の流れ（AquaCurrent。AquariumWorld.flowAt が立てる）：接地中のカニは弱く受ける */
  open?: boolean;
}

// ---------------- 全体 ----------------

function returnColumn(pts:Vec3[]) {
  const i=pts.findIndex((a,i)=>i<pts.length-1 && Math.abs(a[0]-pts[i+1][0])<1e-3 && Math.abs(a[2]-pts[i+1][2])<1e-3
    && Math.min(a[1],pts[i+1][1])<DECK.y0 && Math.max(a[1],pts[i+1][1])>TANK.floorY);
  return i<0 ? Math.min(4,pts.length-2) : i;
}

export class AquaStand {
  readonly lab = FIELD_TRIAL === 'lab';
  /** 縦穴式の排水管（透明）。上端が水面の少し下に開く */
  drain: Pipe;
  /** ポンプからの給水管（透明） */
  ret: Pipe;
  /** 排水管の軸（x, z）と上端の高さ */
  readonly drainAxis: [number, number];
  drainRim: number;
  /** 水面の穴の半径（渦の外側） */
  readonly mouthR = 1.6;
  /** 砂・底板・天板を縦に貫く管の柱（x, z, 外径, 内径, 上端の高さ）：排水管・給水管の縦の部分 */
  readonly columns: { x: number; z: number; r: number; inner: number; top: number }[];
  /** 給水管の吐き出し口と向き */
  readonly hoseJets=new Map<string,import('./AquaCurrent').CurrentSource>();
  fittings: ReturnType<typeof returnFittings>;
  get outlet(){ return this.fittings.end; }
  get outletDir(){ return this.fittings.dir; }
  get mainFlow(){ return this.fittings.ports.length && this.hoseJets.size ? .8 : 1; }
  readonly apartment = new ApartmentField();
  /** 不透明な箱（水槽台・濾過槽の中のろ材・ポンプ・段・家具） */
  readonly opaque: BoxPart[] = [];
  readonly cyls: CylPart[] = [];
  readonly oriented: OrientedPart[] = [];
  /** 透明な箱（濾過槽のアクリルの壁・仕切り・つば） */
  readonly acrylic: Box[] = [];
  /** 水槽のガラス */
  readonly glass: Box[] = [];
  /** ポンプの外箱（給水管の中だけ削る） */
  readonly pumpHousing: Box;
  /**
   * 滝へ戻る管（透明でつるつるの管。2026-12-03）：ポンプ室の吸い込み口から台の中を奥へ → 天板を貫いて水槽の裏を立ち上がり、
   * ガラスの上を越えて滝の頂上の上で下を向いて開く（管から出た水が岩を伝って水槽へ戻る滝）。カニの帰り道（中は水に乗って運ばれる）。
   * 外側は当たり判定がある（上に乗れば足場）が、登れる面（climbSolid）には入れない（つるつるで、ふつうの壁登りでは登れない）。
   * 管の上は裏の棚（エサの袋）へ続く（将来の探索の道）
   */
  fall: Pipe;
  /**
   * 大きなカニが管の口をふさいでいる（体が管の内径より大きい：main が毎フレーム決める）。当たり判定は変えない（体が口の縁・内壁に
   * 引っかかるのは管の形そのもの）。ふさいでいる間は排水口の渦・吸い込み口の流れを弱める（口へ押し付け続けて震えない）
   */
  readonly gate = { drain: false, ret: false, fall: false };
  private readonly deckBoard: Box;
  private readonly deckPlate: Box;
  /** 濾過槽の蓋（acrylic の 1 枚。配管の穴を開ける） */
  readonly lid: Box;
  /** 動く物・調整で位置の変わる物（照明・エサの袋。AquaEquip が登録する）。opaqueSolid に入る（登れない） */
  readonly movers: Mover[] = [];
  /** 自作の置き物（AquaFieldProps。共通の登録で編集できる距離関数の物） */
  props: FieldPropInst[] = [];
  private fixed!: ReturnType<typeof indexSolids>;
  private readonly plugs: BoxPart[] = [];
  private readonly propGroups: { box: Box; items: FieldPropInst[] }[] = [];
  /** 立てかけた物（z 軸まわりに傾けた箱：棚に立てかけた板） */
  readonly tilted: TiltPart[] = [];
  /**
   * 電源（AquaEquip が毎フレーム書く）：pumpK = ポンプの流れの強さ（0..1。止めると数秒かけて弱まる）、lampK = 水槽の照明の明るさ（0..1）。
   * 管の中の流れ・吸い込み口・吐き出し口・排水口の渦・滝の見た目・着水点の侵食がポンプに従う。
   * crawl = 止まっている間に管の中のカニが脚で進む速さ（流れの割合。管・濾過槽に閉じ込められない）
   */
  readonly power = { pumpK: 1, lampK: 1, crawl: 0.35 };

  constructor() {
    // ---- 配管 ----
    const dx = -6.5, dz = 5.6;
    this.drainAxis = [dx, dz];
    this.drainRim = TANK.waterY - 0.85;
    // （内径：小さいカニだけが通れる太さ。通れるかは管の内径と体の大きさで決まる：PIPE_R）
    // （フィールドの配置データで折れ線・内径を置き換えられる：AquaField の pipeOf。縦穴の軸と上端は折れ線の始点から決める）
    const dP = this.basePipe('drain', '排水管', [[dx, this.drainRim, dz], [dx, -8.1, dz]], PIPE_R.drain);
    this.drainAxis = [dP.pts[0][0], dP.pts[0][2]];
    this.drainRim = dP.pts[0][1];
    this.drain = new Pipe('drain', dP.pts, dP.inner, 0.08);
    // 吸い込み口（ポンプ室の床ぎわ、手前 +z を向く）→ ポンプ → 上へ → 台の中を奥・左へ → 天板と水槽の底を貫いて上へ → 手前へ吐き出す
    const fy = SUMP.floorTop + 0.5;
    const retPts: Vec3[] = [
      [6.6, fy, -3.6],
      [6.6, fy, -5.0],
      [6.6, -3.0, -5.0],
      [6.6, -3.0, TANK.minZ+.7],
      [1.5, -3.0, TANK.minZ+.7],
      [1.5, TANK.waterY - 0.95, TANK.minZ+.7],
      [1.5, TANK.waterY - 0.95, TANK.minZ+1.8],
    ];
    const rP = this.basePipe('ret', '給水管', retPts, PIPE_R.ret);
    this.ret = new Pipe('return', rP.pts, rP.inner, 0.07, 0.9);
    // 滝へ戻る管：ポンプ室の床ぎわの吸い込み口（手前 +z を向く。下の内壁が床とほぼ同じ高さ）→ 上へ（濾過槽の開いた上を、上縁のつばの内側で抜ける）→
    // 台の中を奥へ → 水槽の裏で天板・台の奥の板を貫いて上へ → ガラスの上を越えて手前へ → 滝の岩の頂上の上で下へ向いて開く（口の位置は従来どおり）
    const fx = 8.6, fz0 = TANK.minZ - .9, fyTop = TANK.topY + 1.15, fi = 7.2, fiy = SUMP.floorTop + PIPE_R.fall + 0.06;
    // （台の中の横の区間の高さ：給水管の曲がり角の上を越え、台の天板の下に収まる）
    const hy = -1.75;
    const fP = this.basePipe('fall', '滝へ戻る管', [
      [fi, fiy, -1.3], [fi, fiy, -2.3], [fi, hy, -2.3], [fi, hy, fz0], [fx, hy, fz0],
      [fx, fyTop, fz0], [fx, fyTop, -9.25], [fx, 12.85, -9.25],
    ], PIPE_R.fall);
    this.fall = new Pipe('fall', fP.pts, fP.inner, 0.08, 0.45);
    const rp = rP.pts;
    this.fittings = returnFittings(rp,rP.inner);
    // 給水管の縦の部分（水槽の底を貫く区間。標準は retPts[4] → [5]）：上端は吐き出し口へ曲がる手前（角の丸めの分だけ下）
    const rc = returnColumn(rp);
    this.columns = [
      { x: this.drainAxis[0], z: this.drainAxis[1], r: this.drain.outer, inner: this.drain.inner, top: this.drainRim },
      { x: rp[rc][0], z: rp[rc][2], r: this.ret.outer, inner: this.ret.inner, top: Math.max(rp[rc][1], rp[rc + 1][1]) - 0.9 },
    ];

    // ---- 底板・天板（管の通る穴は interior で削る） ----
    this.deckPlate = box(DECK.plate.minX, DECK.boardTop, DECK.plate.minZ, DECK.plate.maxX, DECK.top, DECK.plate.maxZ);
    this.deckBoard = box(DECK.board.minX, DECK.y0, DECK.board.minZ, DECK.board.maxX, DECK.boardTop, DECK.board.maxZ);

    // ---- 水槽のガラス ----
    const gy0 = DECK.boardTop, gy1 = TANK.topY;
    this.glass.push(
      box(TANK.minX - G, gy0, TANK.minZ - G, TANK.minX, gy1, TANK.maxZ + G),
      box(TANK.maxX, gy0, TANK.minZ - G, TANK.maxX + G, gy1, TANK.maxZ + G),
      box(TANK.minX, gy0, TANK.minZ - G, TANK.maxX, gy1, TANK.minZ),
      box(TANK.minX, gy0, TANK.maxZ, TANK.maxX, gy1, TANK.maxZ + G),
    );

    if (this.lab) {
      this.columns = [];
      this.doorway = { x0:0,x1:0,y0:0,y1:0 };
      this.lid = this.pumpHousing = this.deckBoard;
      this.props = buildFieldProps();
      this.indexFixtures();
      return;
    }

    // ---- 水槽台の箱 ----
    const C = CABINET, w = C.wall;
    const cab = (name: string, b: Box) => this.opaque.push({ ...b, look: 'cabinet', name });
    cab('floor', box(C.minX, C.minY, C.minZ, C.maxX, C.floorTop, C.maxZ));
    cab('left', box(C.minX, C.floorTop, C.minZ, C.minX + w, C.maxY, C.maxZ));
    cab('right', box(C.maxX - w, C.floorTop, C.minZ, C.maxX, C.maxY, C.maxZ));
    cab('back', box(C.minX + w, C.floorTop, C.minZ, C.maxX - w, C.maxY, C.minZ + w));
    cab('rail', box(C.minX + w, C.railY, C.maxZ - w, C.maxX - w, C.maxY, C.maxZ));
    // 前面の扉：左・中は閉じている、右は開いている（蝶番は右端）
    const ix0 = C.minX + w, ix1 = C.maxX - w;
    const dw = (ix1 - ix0) / 3;
    this.opaque.push({ ...box(ix0, C.floorTop, C.maxZ - w, ix0 + dw, C.railY, C.maxZ), look: 'door', name: 'doorL' });
    this.opaque.push({ ...box(ix0 + dw, C.floorTop, C.maxZ - w, ix0 + dw * 2, C.railY, C.maxZ), look: 'door', name: 'doorM', tint: 1 });
    // 閉じていると蝶番（右端・前面の角）から −x へ伸び、厚みは −z 側。蝶番まわりに y 軸で ang だけ外へ開く
    // （ローカル → ワールド：x' = x cos + z sin, z' = −x sin + z cos）
    const ang = (105 * Math.PI) / 180;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const along: [number, number] = [-ca, sa], thick: [number, number] = [-sa, -ca];
    this.oriented.push({
      look: 'door',
      name: 'doorR',
      c: [ix1 + along[0] * dw * 0.5 + thick[0] * w * 0.5, (C.floorTop + C.railY) / 2 + 0.05, C.maxZ + along[1] * dw * 0.5 + thick[1] * w * 0.5],
      half: [dw * 0.5, (C.railY - C.floorTop) / 2 - 0.05, w * 0.5],
      rot: ang,
    });
    /** 開口部（右の扉の跡） */
    this.doorway = { x0: ix0 + dw * 2, x1: ix1, y0: C.floorTop, y1: C.railY };

    // ---- 濾過槽（アクリル） ----
    const S = SUMP, t = S.wall;
    this.acrylic.push(
      box(S.minX, S.bottomY, S.minZ, S.maxX, S.floorTop, S.maxZ),
      box(S.minX, S.floorTop, S.minZ, S.minX + t, S.rimY, S.maxZ),
      box(S.maxX - t, S.floorTop, S.minZ, S.maxX, S.rimY, S.maxZ),
      box(S.minX + t, S.floorTop, S.minZ, S.maxX - t, S.rimY, S.minZ + t),
      box(S.minX + t, S.floorTop, S.maxZ - t, S.maxX - t, S.rimY, S.maxZ),
    );
    // 上縁のつば（内向き。四辺）
    const f = S.flange, fy0 = S.rimY - S.flangeT;
    this.acrylic.push(
      box(S.minX + t, fy0, S.maxZ - t - f, S.maxX - t, S.rimY, S.maxZ - t),
      box(S.minX + t, fy0, S.minZ + t, S.maxX - t, S.rimY, S.minZ + t + f),
      box(S.minX + t, fy0, S.minZ + t + f, S.minX + t + f, S.rimY, S.maxZ - t - f),
      box(S.maxX - t - f, fy0, S.minZ + t + f, S.maxX - t, S.rimY, S.maxZ - t - f),
    );
    for (const b of S.baffles) this.acrylic.push(box(b.x - t / 2, b.bottom, S.minZ + t, b.x + t / 2, b.top, S.maxZ - t));
    // 蓋（2026-12-03）：上縁の上に載せた板（配管の穴は acrylicSolid で開ける）
    this.lid = box(S.minX, S.rimY, S.minZ, S.maxX, S.rimY + SUMP_LID.t, S.maxZ);
    this.acrylic.push(this.lid);

    // ---- 濾過槽の中身 ----
    const ft = S.floorTop;
    const put = (look: PartLook, name: string, b: Box, tint = 0) => this.opaque.push({ ...b, look, name, tint });
    // スポンジ室：段になったスポンジと、いちばん上のウールマット。奥はスポンジの壁で仕切られた隙間（隠れた場所）
    // （落水室から仕切りの下をくぐって出た所は空けておく：x −4.44〜−3.75）
    put('sponge', 'sponge1', box(-3.75, ft, -2.6, -2.4, -10.25, 3.6));
    put('sponge', 'sponge2', box(-2.4, ft, -1.6, -0.6, -9.05, 4.6), 1);
    put('wool', 'wool', box(-1.9, -9.05, -0.6, -0.6, -8.1, 4.2));
    put('sponge', 'spongeWall', box(-4.4, ft, -3.4, -1.45, -8.0, -2.6), 1);
    // ろ材室：リングろ材を詰めたかごの階段（手前の壁ぎわ。いちばん上は水面より上）と、奥の低いかご
    put('basket', 'basket1', box(-0.4, ft, 3.4, 1.1, -10.35, 7.0));
    put('basket', 'basket2', box(1.1, ft, 3.4, 2.5, -9.25, 7.0));
    // 3 段目の上の小さな段（2026-12-02 は上縁のつばまで続き、3 回脱皮すると外へ出られた。2026-12-03：濾過槽から直接外へは
    // 出られない（蓋）ので、水面から顔を出す 2 段だけ残す。外へは水槽の上の照明・裏の棚を通る別の道で出る）
    put('basket', 'basket3', box(2.5, ft, 3.4, 3.9, -8.44, 7.0));
    for (let i = 1; i <= 2; i++) put('basket', `basket3_${i}`, box(2.5, -8.44, 3.4 + i * 0.6, 3.9, -8.44 + i * 0.24, 7.0));
    put('basket', 'basket5', box(-0.4, ft, -6.8, 3.9, -10.0, -3.0));
    // 帰り道の段（2026-12-03）：越流の仕切りを、どの大きさの体でも越えられるように（ポンプ室の滝へ戻る管の吸い込み口へ行ける）。
    // 泳いで足が届く高さ（水面 − いちばん大きな体の半径より下）に最初の段を置き、そこから越えられる段の高さ（いちばん小さな体）より
    // 低い段で仕切りの上まで上る。外へ出る段（basket3_n：成長で越える）とは別
    put('wool', 'wool2', box(-1.3, -8.1, -0.6, -0.6, -7.97, 4.2), 1);
    put('wool', 'wool3', box(-0.92, -7.97, -0.6, -0.6, -7.84, 4.2));
    put('basket', 'basketR1', box(2.2, ft, -2.9, 3.9, -8.36, 3.2));
    put('basket', 'basketR2', box(2.85, -8.36, -2.9, 3.9, -8.21, 3.2));
    put('basket', 'basketR3', box(3.45, -8.21, -2.9, 3.9, -8.06, 3.2));
    // ポンプ室：給水管の付け根のポンプ（外箱）とモーター
    this.pumpHousing = box(5.75, ft, -5.85, 7.45, -9.1, -4.15);
    put('pump', 'pump', this.pumpHousing);
    put('pump', 'motor', box(7.45, ft + 0.15, -5.55, 8.2, -9.6, -4.45), 1);

    // ---- 台の中：濾過槽の手前に積んだ用品の箱（濾過槽の上縁へ登る段。いちばん上はろ材かごの階段の正面） ----
    const st = [-10.85, -10.1, -9.35, -8.6, -7.85, -7.1];
    st.forEach((top, i) => put('box', `step${i + 1}`, box(10.4 - i * 1.6, C.floorTop, S.maxZ + 0.05, 12.0 - i * 1.6, top, S.maxZ + 2.6), i % 3));

    // ---- 部屋の家具 ----
    const fl = ROOM.floorY;
    put('rug', 'rug', box(-16, fl, 13, 16, fl + 0.06, 26));
    put('book', 'books1', box(-31, fl, 2, -24, fl + 1.1, 7.5));
    put('book', 'books2', box(-30.2, fl + 1.1, 2.6, -25, fl + 2.0, 7.0), 1);
    put('box', 'carton', box(26, fl, -6, 33, fl + 3.4, 1), 2);
    this.cyls.push({ look: 'bucket', name: 'bucket', c: [-24, 16], r: 1.6, y0: fl, y1: fl + 2.8 });
    this.cyls.push({ look: 'can', name: 'foodcan', c: [3.5, 17.5], r: 0.7, y0: fl, y1: fl + 1.4 });
    // ---- 水槽の外の、あとで触って遊びたくなる物（2026-12-02。滝の頂上・濾過槽のアクリル越しに見える） ----
    // 水槽の裏の背の高い棚（2026-12-03：天板を照明の後ろの端と同じ高さへ下げた。照明の上を伝って渡れる）。
    // 天板の上はエアポンプ（2026-12-04：以前の袋を置いていた所。AquaAir の動く物。エサの袋は台の中の袋だけ）
    const rk = RACK;
    put('rack', 'rackTop', box(rk.x0, rk.top - 0.3, rk.z0, rk.x1, rk.top, rk.z1));
    put('rack', 'rackMid', box(rk.x0, 4.7, rk.z0, rk.x1, 5.0, rk.z1));
    for (const [x, z] of [[rk.x0, rk.z0], [rk.x1 - 0.4, rk.z0], [rk.x0, rk.z1 - 0.4], [rk.x1 - 0.4, rk.z1 - 0.4]] as const) put('rack', 'rackPost', box(x, fl, z, x + 0.4, rk.top - 0.3, z + 0.4));
    put('box', 'rackBox', box(10.5, 5.0, -16.0, 14.5, 7.4, -12.4), 1);
    // 棚の右の端に立てかけた長い板（2026-12-03）：部屋の床 ↔ 棚の天板の坂道（約 40°。どの大きさの体でも歩いて上り下りできる）。
    // 上の端は天板の右の縁に掛かり、下の端は床に埋まって段が無い
    {
      const a = RAMP.angle, ca = Math.cos(a), sa = Math.sin(a), th = RAMP.thick;
      // 上面の線：(top.x, top.y) から右下へ。上面の中心 → 板の中心は面の法線（−sin, −cos を回した向き）の逆へ厚みの半分
      const run = (rk.top - ROOM.floorY + 0.6) / Math.tan(a);
      const len = Math.hypot(run, rk.top - ROOM.floorY + 0.6) + 0.4;
      // （上の端は天板の右の角にちょうど載せる：上面が天板の縁と同じ高さから始まる。角が板の上へ突き出して段にならない）
      const tx = rk.x1, ty = rk.top + 0.005;
      const mx = tx + (ca * len) / 2, my = ty - (sa * len) / 2;
      this.tilted.push({ look: 'rack', name: 'ramp', c: [mx - (th / 2) * sa, my - (th / 2) * ca, (RAMP.z0 + RAMP.z1) / 2], half: [len / 2, th / 2, (RAMP.z1 - RAMP.z0) / 2], rot: a });
    }
    // 開いた扉の前の足ふきと雑誌（2026-12-03）：部屋の床 → 台の中の床（0.4 の段）を、小さな体でも越えられる 3 段に
    put('rug', 'doormat', box(this.doorway.x0 + 0.3, fl, CABINET.maxZ, this.doorway.x1, fl + 0.13, CABINET.maxZ + 2.6));
    put('book', 'magazine', box(this.doorway.x0 + 0.8, fl + 0.13, CABINET.maxZ - 0.05, this.doorway.x1 - 0.6, fl + 0.26, CABINET.maxZ + 1.2), 1);
    // エサの袋（台の中の袋）・スイッチ（シーソー）は動く部品（AquaEquip）。ここは差したプラグだけ：
    // 2 口目 = ポンプ（コードは濾過槽のポンプへ）、3 口目 = 照明（コードは扉から部屋を回って水槽の裏の照明へ。AquaEquip の見た目）、
    // 1 口目 = エアポンプ（コードは照明のコードと並んで裏の棚のエアポンプへ。AquaAirView）
    const ps = POWER_STRIP, py0 = ps.y0;
    put('strip', 'powerStrip', box(ps.x0, py0, ps.z0, ps.x1, py0 + ps.h, ps.z1));
    for (const [i, name] of [[ps.plug, 'plug'], [ps.light, 'plug2'], [ps.air, 'plug3']] as const) {
      const cx = ps.x0 + ps.pitch * (i + 0.5) - 0.12;
      put('plug', name, box(cx - 0.26, py0 + ps.h, (ps.z0 + ps.z1) / 2 - 0.3, cx + 0.26, py0 + ps.h + 0.42, (ps.z0 + ps.z1) / 2 + 0.3), i === ps.light ? 1 : 0);
    }
    this.applyField();
    this.indexFixtures();
  }

  // 最終配置の外接箱で住戸と同じ木を作る。プラグと関節付きの物は箱自体が動く。
  private indexFixtures() {
    const fixed: Parameters<typeof indexSolids>[0] = [];
    for (const b of this.opaque) {
      if (b.look === 'plug') { this.plugs.push(b); continue; }
      fixed.push({ box: b, fid: b.fid, sd: (x,y,z) => {
        let e = sdBox(x,y,z,b);
        if (b.top?.depth) e = Math.max(e,y-b.top.height(x,z));
        if (e < .8 && b.name === 'pump') e = Math.max(e,-this.ret.interior(x,y,z));
        else if (e < .8 && b.name === 'back') e = Math.max(e,-this.fall.interior(x,y,z));
        return e;
      } });
    }
    for (const c of this.cyls) {
      const [x,z] = c.c;
      fixed.push({ box: box(x-c.r,c.y0,z-c.r,x+c.r,c.y1,z+c.r), fid:c.fid, sd:(x,y,z) => sdCyl(x,y,z,c) });
    }
    this.fixed = indexSolids(fixed);
    // 非均一倍率の距離関数は最小倍率で縮む。元の判定順と箱の内側での比較を守り、
    // 連続した固定物だけをまとめる。可動関節は更新される箱を直接参照する。
    let items: FieldPropInst[] = [];
    const flush = () => {
      if (items.length) this.propGroups.push({ box: unionBoxes(items.map(p => p.box)), items });
      items = [];
    };
    for (const p of this.props) if (p.solid) {
      if (p.joint) {
        flush();
        this.propGroups.push({ box:p.box, items:[p] });
      } else {
        items.push(p);
        if (items.length === 16) flush();
      }
    }
    flush();
  }

  /** 配管の標準の折れ線を記録し、配置データがあれば置き換えた折れ線と内径を返す */
  private basePipe(name: string, label: string, pts: Vec3[], inner: number): { pts: Vec3[]; inner: number } {
    if (this.lab) return {pts,inner};
    PIPE_BASE[name] = { pts: pts.map((p) => [...p] as Vec3), inner, label };
    const r = pipeOf(name, pts, inner);
    // （配管は折れ線の拡張で編集する：形・外接箱はエディターが下書きの折れ線から作る）
    const min = [0, 1, 2].map((k) => Math.min(...r.pts.map((p) => p[k])) - 0.6) as Vec3, max = [0, 1, 2].map((k) => Math.max(...r.pts.map((p) => p[k])) + 0.6) as Vec3;
    registerField({ id: `pipe:${name}`, label, kind: 'pipe', cat: '配管', adapter: 'pipe', box: { min, max },
      anchors:name==='ret'?{outlet:r.pts[r.pts.length-1]}:undefined, ops: { move: [true, true, true], dup: false, del: false } });
    return r;
  }

  /**
   * フィールドの配置データ（AquaField）を箱・円柱・扉・立てかけた板へかける。部品ごとに共通の登録（registerField）をしてから変換する。
   * ID は `種類:名前`（同じ名前が続くときは `#番号`）。箱と円柱は移動と大きさ（回転は軸に沿った形のまま扱えないので使わない）、
   * 扉は y 軸、板は z 軸の回転も使う。親（棚ぜんたい・別の水槽・電源タップ）を動かすと子が付いてくる
   */
  private applyField() {
    const seen = new Map<string, number>();
    const idOf = (kind: string, name: string) => {
      const k = `${kind}:${name}`;
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      return n > 1 ? `${k}#${n}` : k;
    };
    // まとまり（形を持たない親）
    const groups: Record<string, { label: string; cat: string; kids: (n: string) => boolean }> = {
      'group:rack': { label: '裏の棚ぜんたい', cat: '裏の棚', kids: (n) => n.startsWith('rack') || n === 'ramp' },
    };
    const parentOfName = (n: string) => (n === 'plug' || n === 'plug2' || n === 'plug3' ? 'box:powerStrip' : Object.keys(groups).find((g) => groups[g].kids(n)));
    const all: Box[] = [];
    const hasSoftTop = (look: PartLook) => look==='sponge' || look==='wool' || look==='rug';
    const reg = (kind: string, p: { name: string; look: PartLook }, id: string, b: Box, sd: (x: number, y: number, z: number) => number, ops: FieldOps): FieldEntry => {
      all.push(b);
      const parent = parentOfName(p.name);
      if (parent && groups[parent]) {
        const g = groups[parent] as { label: string; cat: string; kids: (n: string) => boolean; box?: Box };
        g.box = g.box ? { min: g.box.min.map((v, k) => Math.min(v, b.min[k])) as Vec3, max: g.box.max.map((v, k) => Math.max(v, b.max[k])) as Vec3 } : { min: [...b.min] as Vec3, max: [...b.max] as Vec3 };
      }
      const strip = p.name === 'powerStrip' || p.name === 'plug' || p.name === 'plug2' || p.name === 'plug3';
      return registerField({
        id, label: STAND_LABEL[p.name] ?? p.name, kind, cat: standCat(p.name, p.look), adapter: 'static', box: b, sd, parent,
        attrs: hasSoftTop(p.look) ? [...indentAttrs] : undefined,
        ops: strip ? { del: false, dup: false, ...(p.name === 'powerStrip' ? {} : { move: [false, false, false] }) } : { dup: true, del: true, ...ops },
        note: p.name === 'powerStrip' ? '電源タップを動かすと、差したプラグ・スイッチ・コードの付け根も付いてくる（反映してプレイの後）' : strip ? '電源タップの子（タップを動かすと付いてくる）' : undefined,
      });
    };
    const S3: [boolean, boolean, boolean] = [true, true, true];
    applyLayoutTo(this.opaque, (p) => idOf('box', p.name), (p, id) => reg('box', p, id, { min: [...p.min] as Vec3, max: [...p.max] as Vec3 }, (x, y, z) => sdBox(x, y, z, p), { scale: S3 }), (p, x) => ({ ...p, ...boxXf(p, x) }));
    for (const b of this.opaque) if (b.fid && hasSoftTop(b.look))
      b.top=new SoftTop(b,STAND_LABEL[b.name] ?? b.name,b.fid);
    applyLayoutTo(this.cyls, (p) => idOf('cyl', p.name), (p, id) => reg('cyl', p, id, { min: [p.c[0] - p.r, p.y0, p.c[1] - p.r], max: [p.c[0] + p.r, p.y1, p.c[1] + p.r] }, (x, y, z) => sdCyl(x, y, z, p), { scale: S3, uniformXZ: true }), (p, x) => {
      const cy = (p.y0 + p.y1) / 2, hh = ((p.y1 - p.y0) / 2) * Math.abs(x.s[1]);
      return { ...p, c: [p.c[0] + x.t[0], p.c[1] + x.t[2]] as [number, number], r: p.r * Math.abs(x.s[0]), y0: cy + x.t[1] - hh, y1: cy + x.t[1] + hh };
    });
    applyLayoutTo(this.oriented, (p) => idOf('door', p.name), (p, id) => {
      const cs = Math.abs(Math.cos(p.rot)), sn = Math.abs(Math.sin(p.rot));
      const ex = cs * p.half[0] + sn * p.half[2], ez = sn * p.half[0] + cs * p.half[2];
      return reg('door', p, id, { min: [p.c[0] - ex, p.c[1] - p.half[1], p.c[2] - ez], max: [p.c[0] + ex, p.c[1] + p.half[1], p.c[2] + ez] }, (x, y, z) => sdOriented(x, y, z, p), { rot: [false, true, false], scale: S3 });
    }, (p, x) => ({ ...p, c: [p.c[0] + x.t[0], p.c[1] + x.t[1], p.c[2] + x.t[2]] as Vec3, half: [p.half[0] * x.s[0], p.half[1] * x.s[1], p.half[2] * x.s[2]] as Vec3, rot: p.rot + (x.r[1] * Math.PI) / 180 }));
    applyLayoutTo(this.tilted, (p) => idOf('tilt', p.name), (p, id) => {
      const cs = Math.abs(Math.cos(p.rot)), sn = Math.abs(Math.sin(p.rot));
      const ex = cs * p.half[0] + sn * p.half[1], ey = sn * p.half[0] + cs * p.half[1];
      return reg('tilt', p, id, { min: [p.c[0] - ex, p.c[1] - ey, p.c[2] - p.half[2]], max: [p.c[0] + ex, p.c[1] + ey, p.c[2] + p.half[2]] }, (x, y, z) => sdTilted(x, y, z, p), { rot: [false, false, true], scale: S3 });
    }, (p, x) => ({ ...p, c: [p.c[0] + x.t[0], p.c[1] + x.t[1], p.c[2] + x.t[2]] as Vec3, half: [p.half[0] * x.s[0], p.half[1] * x.s[1], p.half[2] * x.s[2]] as Vec3, rot: p.rot - (x.r[2] * Math.PI) / 180 }));
    for (const [id, g] of Object.entries(groups) as [string, { label: string; cat: string; box?: Box }][]) {
      if (g.box) registerField({ id, label: g.label, kind: 'group', cat: 'まとまり', adapter: 'group', box: g.box, ops: { dup: false, del: false }, note: `${g.cat}の物をまとめて動かす（移動だけ）` });
    }
    // 電源タップの位置の定数（スイッチ・プラグ・コードの付け根・照明のコード）をタップの移動に合わせる（接続の追従）
    const t = effXf('box:powerStrip').t;
    if (t.some((v) => v !== 0)) {
      const P = POWER_STRIP as unknown as { x0: number; x1: number; y0: number; z0: number; z1: number };
      P.x0 += t[0];
      P.x1 += t[0];
      P.y0 += t[1];
      P.z0 += t[2];
      P.z1 += t[2];
    }
    // 自作の置き物（AquaFieldProps：共通の登録だけで描画・当たり判定・編集できる）
    this.props = buildFieldProps();
  }

  /** 編集中の一本だけを差し替える。砂と登攀にも同じ貫通位置を渡す。 */
  editPipe(name:string, pts:Vec3[], inner:number) {
    if (name==='drain') {
      this.drain = new Pipe(name,pts,inner,.08);
      const [x,y,z]=pts[0];
      this.drainAxis[0]=x;
      this.drainAxis[1]=z;
      this.drainRim=y;
      Object.assign(this.columns[0],{x,z,r:this.drain.outer,inner,top:y});
      return this.drain;
    }
    if (name==='ret') {
      this.ret = new Pipe('return',pts,inner,.07,.9);
      this.fittings = returnFittings(pts,inner);
      const i=returnColumn(pts);
      Object.assign(this.columns[1],{x:pts[i][0],z:pts[i][2],r:this.ret.outer,inner,top:Math.max(pts[i][1],pts[i+1][1])-.9});
      return this.ret;
    }
    return this.fall = new Pipe('fall',pts,inner,.08,.45);
  }

  /** 右の扉の開口部（x の範囲・高さ） */
  readonly doorway: { x0: number; x1: number; y0: number; y1: number };

  // ---------------- 距離関数 ----------------

  pipeWalls(x: number, y: number, z: number): number {
    if (this.lab) return Infinity;
    let d = Math.min(this.drain.wall(x, y, z), this.ret.wall(x, y, z), this.fall.wall(x, y, z));
    const u = this.outletDir;
    for (const {at,radius} of this.fittings.ports) {
      const dx=x-at[0], dy=y-at[1], dz=z-at[2], h=dx*u[0]+dy*u[1]+dz*u[2];
      d = Math.min(d, Math.max(Math.hypot(dx-h*u[0],dy-h*u[1],dz-h*u[2])-radius, h, -h-.32));
    }
    return d;
  }

  /**
   * 縦の管の柱の中までの距離（負 = 柱の中）。砂・底板・天板を削るのに使う（管の折れ線を調べるより速い）。
   * 柱は上端より下の無限の円柱として扱う（柱が貫く物は、どれも柱の範囲の高さにしか無い）
   */
  columnInterior(x: number, y: number, z: number): number {
    let d = Infinity;
    for (const c of this.columns) {
      if (y > c.top) continue;
      const dx = x - c.x, dz = z - c.z;
      d = Math.min(d, Math.sqrt(dx * dx + dz * dz) - c.inner);
    }
    return d;
  }

  /** 底板・天板（管の穴あき） */
  deck(x: number, y: number, z: number): number {
    if (y > DECK.top + 1.5 || y < DECK.y0 - 1.5) return Math.min(Math.abs(y - DECK.top), Math.abs(y - DECK.y0));
    const d = Math.min(sdBox(x, y, z, this.deckPlate), sdBox(x, y, z, this.deckBoard));
    if (this.lab || d > 1.2) return d;
    // （滝へ戻る管が台の天板を貫く穴）
    return Math.max(d, -this.columnInterior(x, y, z), -this.fall.interior(x, y, z));
  }

  glassSolid(x: number, y: number, z: number): number {
    let d = Infinity;
    for (const b of this.glass) d = Math.min(d, sdBox(x, y, z, b));
    return d;
  }

  acrylicSolid(x: number, y: number, z: number): number {
    if (this.lab) return Infinity;
    // 濾過槽から離れていれば箱までの距離（下限）
    const o = boxOutside({ min: [SUMP.minX, SUMP.bottomY, SUMP.minZ], max: [SUMP.maxX, SUMP.rimY + SUMP_LID.t, SUMP.maxZ] }, x, y, z);
    if (o > 0.6) return o;
    let d = Infinity;
    for (const b of this.acrylic) {
      let e = sdBox(x, y, z, b);
      // 蓋：配管の通る丸い穴（管の外径 + 少しの余白。管の壁がふさぐので、すき間からは出入りできない）
      if (b === this.lid && e < 0.8) {
        for (const p of [this.drain, this.ret, this.fall]) e = Math.max(e, -(p.interior(x, y, z) - (p.outer - p.inner) - 0.02));
        e = Math.max(e, SUMP_LID.cableRadius - Math.hypot(x - SUMP_LID.cableX, z - SUMP_LID.cableZ));
      }
      d = Math.min(d, e);
    }
    return d;
  }

  /** 不透明な物（水槽台・ろ材・ポンプ・段・家具・部屋の床と壁） */
  opaqueSolid(x: number, y: number, z: number, includeApartment = true, limit = Infinity, skip?: BoxPart): number {
    let d = Math.min(limit,previewDistance(x,y,z,'stand'));
    d = this.fixed(x,y,z,d,skip);
    for (const b of this.plugs) if (b !== skip && !replaced(b.fid)) d = Math.min(d, sdBox(x,y,z,b));
    for (const o of this.oriented) if (!replaced(o.fid)) d = Math.min(d, sdOriented(x, y, z, o));
    for (const o of this.tilted) if (!replaced(o.fid)) d = Math.min(d, sdTilted(x, y, z, o));
    for (const group of this.propGroups) {
      const lower = boxOutside(group.box,x,y,z);
      if (lower > 0 && lower >= d) continue;
      for (const p of group.items) {
        if (replaced(p.fid)) continue;
        const e = boxOutside(p.box, x, y, z);
        if (e === 0 || e < d) d = Math.min(d, p.sd(x, y, z));
      }
    }
    for (const m of this.movers) {
      const e = boxOutside(m.box, x, y, z);
      d = Math.min(d, e > 0.3 ? e : m.sd(x, y, z));
    }
    return includeApartment ? this.apartment.distance(x, y, z, d) : d;
  }

  // ---------------- 区画・水・流れ ----------------

  regionAt(x: number, y: number, z: number): Region {
    if (this.lab) return x>TANK.minX && x<TANK.maxX && z>TANK.minZ && z<TANK.maxZ && y>DECK.top-.1 ? 'tank' : 'room';
    if (this.drain.interior(x, y, z) < 0) return 'drain';
    if (this.ret.interior(x, y, z) < 0 || this.fall.interior(x, y, z) < 0) return 'return';
    if (x > TANK.minX && x < TANK.maxX && z > TANK.minZ && z < TANK.maxZ && y > DECK.top - 0.1) return 'tank';
    if (x > SUMP_IN.minX && x < SUMP_IN.maxX && z > SUMP_IN.minZ && z < SUMP_IN.maxZ && y > SUMP.floorTop - 0.1 && y < SUMP.rimY) return 'sump';
    if (x > CABINET.minX + CABINET.wall && x < CABINET.maxX - CABINET.wall && z > CABINET.minZ + CABINET.wall && z < CABINET.maxZ - CABINET.wall && y > CABINET.floorTop - 0.1 && y < CABINET.maxY) return 'stand';
    return 'room';
  }

  /** 濾過槽の x の位置の部屋 */
  chamberAt(x: number): Chamber {
    const ch = SUMP.chambers;
    for (const c of ch) if (x <= c.x1 + 0.06) return c;
    return ch[ch.length - 1];
  }

  /**
   * 点のある水の水面の高さ。管の中は水といっしょに流れるので常に水中（大きな値）、水の無い所は小さな値。
   * 水槽の中は水面より上（陸地）でも水槽の水面の高さを返す（submerged の計算は水面との比較で決まる）
   */
  waterLevelAt(x: number, y: number, z: number): number {
    const r = this.regionAt(x, y, z);
    if (r === 'drain' || r === 'return') return 1e3;
    if (r === 'tank') return TANK.waterY;
    if (r === 'sump') return this.chamberAt(x).level;
    return -1e3;
  }

  /** 水の流れ（排水口の渦・管の中・吸い込み口・吐き出し口・落水口）。out に書いて返す */
  flowAt(x: number, y: number, z: number, out: Flow): Flow {
    out.vx = out.vy = out.vz = 0;
    out.k = 0;
    out.ride = false;
    if (this.lab) return out;
    // ポンプ（2026-12-03）：pk = 流れの強さ。管の中は止まっていても脚で進める（crawl）。管の外の流れは pk に比例して弱まる
    const pk = this.power.pumpK, ps = Math.max(pk, this.power.crawl);
    const [ax, az] = this.drainAxis;
    const rx = x - ax, rz = z - az;
    const r = Math.hypot(rx, rz) || 1e-4;
    const inv = 1 / r;
    // 排水管の中：水といっしょに真下へ。軸へ寄せ、少し回る
    const hd = this.drain.closest(x, y, z);
    if (hd.end === 0 && hd.d < this.drain.inner) {
      out.vx = -rx * 1.4 + -rz * inv * 0.35;
      out.vz = -rz * 1.4 + rx * inv * 0.35;
      out.vy = -6.2 * ps;
      out.k = 5;
      out.ride = true;
      return out;
    }
    // 排水口の渦：水面の近くで穴へ向かう緩やかな流れ + 回転。穴の真上では下向き
    if (pk > 0.02 && r < 2.9 && y > TANK.waterY - 1.7 && y < TANK.waterY + 0.4 && y > this.drainRim - 0.2) {
      // （格子が閉じている＝大きなカニが口をふさいでいる：流れを弱く。真上でも下向きに強く引かない）
      const f = (1 - r / 2.9) * (this.gate.drain ? 0.3 : 1) * pk;
      const toward = (0.45 + 1.7 * f) * pk;
      out.vx = -rx * inv * toward - rz * inv * 0.9 * f;
      out.vz = -rz * inv * toward + rx * inv * 0.9 * f;
      if (r < this.drain.inner && !this.gate.drain) {
        out.vx *= 0.3;
        out.vz *= 0.3;
        out.vy = -2.8 * pk;
        out.k = 8 * pk;
      } else {
        out.vy = r < this.drain.outer + 0.15 ? -0.2 : 0;
        out.k = (0.9 + 2.2 * f) * pk;
      }
      return out;
    }
    // 滝へ戻る管の中：ポンプの流れで滝の頂上の口へ（給水管の吸い込み口の流れより先に見る：2 つの口は近い）（給水管と同じ。口から出たら重力で頂上の岩へ落ちる）
    const F = this.fall;
    if (inBox(F.box, x, y, z)) {
      const hf = F.closest(x, y, z);
      if (hf.end === 0 && hf.d < F.inner) {
        const u = F.tangentAt(hf.s);
        const p = F.pointAt(hf.s, this.tmp);
        out.vx = u[0] * 5.6 * ps + (p[0] - x) * 3;
        out.vy = u[1] * 5.6 * ps + (p[1] - y) * 3;
        out.vz = u[2] * 5.6 * ps + (p[2] - z) * 3;
        out.k = 5;
        out.ride = true;
        return out;
      }
      // 吸い込み口のまわり（ポンプ室の床ぎわ）。大きなカニが口をふさいでいる間は弱く
      const q0 = F.pts[0];
      const jx = q0[0] - x, jy = q0[1] - y, jz = q0[2] - z;
      const jd = Math.hypot(jx, jy, jz);
      if (pk > 0.02 && jd < 1.5 && hf.end === -1) {
        const f = (1 - jd / 1.5) * (this.gate.fall ? 0.25 : 1) * pk;
        const sp = (0.5 + 2.0 * f) * pk;
        const u = F.tangentAt(0);
        out.vx = (jx / jd) * sp * 0.6 + u[0] * sp * 0.6;
        out.vy = (jy / jd) * sp * 0.6 + u[1] * sp * 0.6;
        out.vz = (jz / jd) * sp * 0.6 + u[2] * sp * 0.6;
        out.k = 1.2 + 3 * f;
        return out;
      }
    }
    // 給水管の中：ポンプの流れで吐き出し口へ
    const R = this.ret;
    const hr = R.closest(x, y, z);
    if (hr.end === 0 && hr.d < R.inner) {
      const u = R.tangentAt(hr.s);
      const p = R.pointAt(hr.s, this.tmp);
      out.vx = u[0] * 6.4 * ps + (p[0] - x) * 3;
      out.vy = u[1] * 6.4 * ps + (p[1] - y) * 3;
      out.vz = u[2] * 6.4 * ps + (p[2] - z) * 3;
      out.k = 5;
      out.ride = true;
      return out;
    }
    // 吸い込み口のまわり（ポンプ室の床ぎわ）
    const p0 = R.pts[0];
    const ix = p0[0] - x, iy = p0[1] - y, iz = p0[2] - z;
    const id = Math.hypot(ix, iy, iz);
    if (pk > 0.02 && id < 1.7 && hr.end === -1) {
      const f = (1 - id / 1.7) * (this.gate.ret ? 0.3 : 1) * pk;
      const sp = (0.5 + 2.2 * f) * pk;
      const u = R.tangentAt(0);
      out.vx = (ix / id) * sp * 0.6 + u[0] * sp * 0.6;
      out.vy = (iy / id) * sp * 0.6 + u[1] * sp * 0.6;
      out.vz = (iz / id) * sp * 0.6 + u[2] * sp * 0.6;
      out.k = 1.2 + 3 * f;
      return out;
    }
    // 吐き出し口の先：手前へ押し出す水流
    const o = this.outlet;
    const ox = x - o[0], oy = y - o[1], oz = z - o[2];
    const od = Math.hypot(ox, oy, oz);
    const u = this.outletDir;
    if (pk > 0.02 && od < 2.6 && ox*u[0]+oy*u[1]+oz*u[2] > -0.3) {
      const f = (1 - od / 2.6) * pk * this.mainFlow;
      out.vx = u[0] * 3.6 * f;
      out.vz = u[2] * 3.6 * f;
      out.vy = (u[1] * 3.6 + 0.3) * f;
      out.k = 2.5 * f;
      return out;
    }
    // 落水室：排水管の出口の下は、落ちた水が下と外へ押す（管へ戻りにくい）
    if (pk > 0.02 && r < 1.3 && y < this.drain.pts[1][1] && y > this.drain.pts[1][1] - 1.6) {
      const f = (1 - r / 1.3) * pk;
      out.vx = rx * inv * 0.8 * f;
      out.vz = rz * inv * 0.8 * f;
      out.vy = -1.4 * f;
      out.k = 2 * f;
      return out;
    }
    return out;
  }

  private readonly tmp: Vec3 = [0, 0, 0];

  /** 縦の管の柱からの水平距離 − 外径（負 = 柱の中。底床の網はここに張らない） */
  columnClear(x: number, z: number): number {
    let d = Infinity;
    for (const c of this.columns) d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r);
    return d;
  }

  /** 水槽の中の管（縦の柱 + 給水管の吐き出し口）からの水平の余白（植物・小石・生き物を管に重ねないため） */
  pipeClear(x: number, z: number): number {
    if (this.lab) return Infinity;
    const r = this.outlet, c = this.columns[1];
    const d2 = Math.hypot(x - r[0], z - Math.min(Math.max(z, c.z), r[2])) - this.ret.outer;
    return Math.min(this.columnClear(x, z), d2);
  }
}
