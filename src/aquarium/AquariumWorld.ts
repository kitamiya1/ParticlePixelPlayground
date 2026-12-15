// 水槽（アクアテラリウム）のワールド定義（ゲームロジック側。Three.js に依存しない）。
// - 水槽の内寸・水面の高さ（全域で一定）
// - 底床の高さ場（水中の砂地 → 浅瀬の斜面 → 陸地）
// - 岩（洞窟・水中の柱・陸地の足場・滝の崖）と流木の SDF
// - 当たり判定用の距離関数 solid()（高さ場 + 岩 + 流木。見た目の三角形も同じ関数から作るので形が一致する）
//   縦の管（排水管・給水管）が砂を貫く柱の中は空けてある
// - カニが掘った空洞（AquariumDig の DigField）は、砂（高さ場）の距離だけを削る。岩・流木・設備は削れない
// - 水槽の外（水槽台・濾過槽・配管・部屋）は AquariumStand（stand）。カニの当たり判定は contactSolid（水槽の中身 +
//   ガラス・底板・天板・管・濾過槽・水槽台・部屋）、カメラの遮蔽は viewSolid、水面の高さは waterLevelAt、水流は flowAt
// - 壁登りで脚を掛けられる面（砂・土・岩・流木）だけの距離は climbSolid（材質の判定は surfaceMaterial）
// 見た目（メッシュ・サーフェル）は AquariumBuild が、この定義から作る。

import { clamp, fbm2, lerp, noise3, smoothstep } from '../core/math';
import { sdCapsule, sdEllipsoid, smin, type Box3Like, type Sdf } from '../visual/sdf/sdf';
import { LAMP_DIR, mainTankDimensions, sdBox, TANK } from './aquaConst';
import { AquaStand, DECK, ROOM, type Flow, type Region } from './AquariumStand';
import { DigField, type DigMaterial, type DigView } from './AquariumDig';
import { AquaDigCollision } from './AquaDigCollision';
import { previewDistance, replaced, applyLayoutTo, attrOf, boxCenter, customClimb, fieldClimbDistance, FIELD, fieldPoint, registerField, xfBox, xfMatrix, xfSdf, type FieldAttr, type V3 } from './AquaField';
import { homeCurrents, TankCurrents } from './AquaCurrent';
import { tankPanels, type TankPlacement } from './AquaTankPlacement';
import type { TankSpace } from './AquaTankSpace';

/** 水槽の中の局所的な流れ（AquaCurrent）に、泳いでいる・沈んでいるカニの速さを寄せる強さ（1/秒。接地中は CrabController が弱める） */
import { Landscape, BED_ID, bedEntry } from './Landscape';
import { ARCHIVE, LANDSCAPE_LAB } from './AquaField';
import { BED, LANDING, SHELVES } from './ArchiveMap';

export const CURRENT_COUPLE = 0.9;

export { TANK, LAMP_DIR };

export type RockZone = 'water' | 'land';

/** 岩・流木の名前（フィールドエディターの一覧。共通の登録 registerField の label） */
const ROCK_LABEL: Record<string, string> = {
  cave: '洞窟の岩', pillar: '水中の岩の柱', step: '低い平らな岩', shore: '汀線の岩', ledge1: '陸の足場 1', ledge2: '陸の足場 2', ledge3: '陸の足場 3', landfront: '陸の手前の岩',
  cliff: '滝の崖', summit: '滝の頂上の岩', spire: '頂上の尖った岩', plateau: '浅瀬の高台', mossball1: '苔玉 1', mossball2: '苔玉 2', mossball3: '苔玉 3', mossball4: '苔玉 4',
  log: '斜めの流木', branchy: '枝分かれの流木', hollowlog: '中空の倒木', hut: '流木の小屋',
};

/** 頂上の尖った岩の上面の高さ（照明の上面 LIGHT_TOP − 段 0.24） */
export const SPIRE_TOP = 13.26;

/** カニが触れている物の材質（壁登り・表示用。none = 近くに何も無い） */
export type SurfaceMaterial = 'sand' | 'soil' | 'rock' | 'wood' | 'glass' | 'acrylic' | 'pipe' | 'deck' | 'opaque' | 'none';
/** 脚を掛けて登れる材質（ガラス・アクリル・滑らかな管・設備・家具は登れない） */
export const CLIMBABLE: ReadonlySet<SurfaceMaterial> = new Set(['sand', 'soil', 'rock', 'wood']);

/** 共通剛体として登録するフィールド物の物性。 */
export interface FieldBodyPhysics {
  peel?:boolean;
  material: 'rock' | 'wood' | 'foam';
  mass: number;
  buoyancy: number;
  absorption: number;
  soaked: number;
  friction: number;
}

/** 岩のかたまり（なめらかに合成した楕円体 + でこぼこ + くり抜き） */
export interface RockFormation {
  name: string;
  zone: RockZone;
  parts: { c: [number, number, number]; r: [number, number, number] }[];
  /** くり抜くカプセル（洞窟のトンネル） */
  holes: { a: [number, number, number]; b: [number, number, number]; r: number }[];
  seed: number;
  rough: number;
  box: Box3Like;
  sdf: Sdf;
  /** フィールドの配置データ（AquaField）：ID・標準の距離関数と外接箱・基準点（標準の外接箱の中心） */
  fid?: string;
  physics?: FieldBodyPhysics;
  base?: { sdf: Sdf; box: Box3Like; pivot: V3 };
}

/** 流木（カプセルの枝の集まり。holes で中をくり抜くと中空の倒木になる） */
export interface Driftwood {
  name: string;
  branches: { a: [number, number, number]; b: [number, number, number]; ra: number; rb: number }[];
  holes: { a: [number, number, number]; b: [number, number, number]; r: number }[];
  seed: number;
  box: Box3Like;
  sdf: Sdf;
  fid?: string;
  physics?: FieldBodyPhysics;
  base?: { sdf: Sdf; box: Box3Like; pivot: V3 };
}

const MOVABLE = new Set(['step', 'pillar', 'shore', 'ledge1', 'landfront', 'branchy', 'mossball1', 'mossball2', 'mossball3', 'mossball4']);
const bodyAttrs = (name: string, wood: boolean): FieldAttr[] => [
  { key: 'fixed', label: '固定する', kind: 'bool', def: !MOVABLE.has(name) },
  // 吸水・全没した大型流木の実効重量が、初期カニの両腕（計 16 N）を超えるようにする。
  { key: 'mass', label: '質量', kind: 'num', def: wood ? 3.1 : 12, min: 0.05, max: 250, step: 0.05, unit: 'kg' },
  { key: 'buoyancy', label: '全没時の浮力 / 自重（乾燥時）', kind: 'num', def: wood ? 1.35 : 0.38, min: 0, max: 3, step: 0.01 },
  { key: 'absorption', label: '吸水時の浮力の減少', kind: 'num', def: wood ? 0.58 : 0, min: 0, max: 3, step: 0.01 },
  { key: 'soaked', label: '初期吸水率', kind: 'num', def: wood ? 1 : 0, min: 0, max: 1, step: 0.01 },
  { key: 'friction', label: '摩擦係数', kind: 'num', def: wood ? 0.72 : 0.9, min: 0, max: 2, step: 0.01 },
];

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** 点から箱までの距離（箱の中なら 0） */
function boxDist(b: Box3Like, x: number, y: number, z: number): number {
  const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
  const dy = Math.max(b.min[1] - y, 0, y - b.max[1]);
  const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
  return Math.sqrt(dx*dx + dy*dy + dz*dz);
}

/** cap を指定すると、その高さで上面を平らに削る（台地・高台） */
function makeRock(name: string, zone: RockZone, parts: RockFormation['parts'], seed: number, rough: number, holes: RockFormation['holes'] = [], cap?: number): RockFormation {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p.c[k] - p.r[k] - 0.6);
      max[k] = Math.max(max[k], p.c[k] + p.r[k] + 0.6);
    }
  }
  min[1] = Math.max(min[1], TANK.floorY - 0.2);
  const k = Math.min(...parts.map((p) => Math.min(p.r[0], p.r[1], p.r[2]))) * 0.9;
  const sdf: Sdf = (x, y, z) => {
    let d = Infinity;
    for (const p of parts) d = smin(d, sdEllipsoid(x, y, z, p.c[0], p.c[1], p.c[2], p.r[0], p.r[1], p.r[2]), k);
    // 大きなうねり + 角ばった細かい凹凸（層状の割れ目に見えるよう、縦方向に圧縮したノイズ）
    d -= noise3(x * 0.55, y * 0.55, z * 0.55, seed) * rough * 0.55;
    d -= noise3(x * 1.7, y * 2.6, z * 1.7, seed + 7) * rough * 0.16;
    if (cap !== undefined) d = smax(d, y - cap, 0.18);
    for (const h of holes) d = smax(d, -sdCapsule(x, y, z, h.a[0], h.a[1], h.a[2], h.b[0], h.b[1], h.b[2], h.r), 0.3);
    return d;
  };
  return { name, zone, parts, holes, seed, rough, box: { min, max }, sdf };
}

function makeWood(name: string, branches: Driftwood['branches'], seed: number, holes: Driftwood['holes'] = []): Driftwood {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const b of branches) {
    const r = Math.max(b.ra, b.rb) + 0.25;
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.a[k] - r, b.b[k] - r);
      max[k] = Math.max(max[k], b.a[k] + r, b.b[k] + r);
    }
  }
  // 枝ごとの外接球（中心・半径）。smin(d, e, k) は e ≥ d + k なら d のままなので、
  // 外接球までの距離がそれ以上の枝は計算を省いても結果は変わらない（枝の多い流木の生成を速くする）
  const K = 0.18;
  const spheres = branches.map((b) => {
    const c = [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2];
    return { c, r: Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]) / 2 + Math.max(b.ra, b.rb) };
  });
  const sdf: Sdf = (x, y, z) => {
    let d = Infinity;
    for (let i = 0; i < branches.length; i++) {
      const s = spheres[i];
      const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2];
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r >= d + K) continue;
      const b = branches[i];
      d = smin(d, sdCapsule(x, y, z, b.a[0], b.a[1], b.a[2], b.b[0], b.b[1], b.b[2], b.ra, b.rb), K);
    }
    // 木目に沿った溝（枝の向きにかかわらず効くよう、3 軸のノイズを細く）
    d -= noise3(x * 2.2, y * 2.2, z * 2.2, seed) * 0.035;
    for (const h of holes) d = smax(d, -sdCapsule(x, y, z, h.a[0], h.a[1], h.a[2], h.b[0], h.b[1], h.b[2], h.r), 0.06);
    return d;
  };
  return { name, branches, holes, seed, box: { min, max }, sdf };
}

export class AquariumWorld {
  /** 水槽の外側：水槽台・濾過槽・配管・部屋（AquariumStand） */
  readonly stand: AquaStand;
  readonly bounds: typeof TANK;
  readonly currents: TankCurrents;
  readonly panels: ReturnType<typeof tankPanels>;
  private readonly bedOffset: number;
  tanks: TankSpace | null = null;
  /** カニが掘った空洞（砂だけを削る） */
  readonly dig: DigField;
  readonly digCollision: AquaDigCollision;
  readonly rocks: RockFormation[] = [];
  readonly woods: Driftwood[] = [];
  readonly fieldShapes: (RockFormation | Driftwood)[] = [];
  /** 高さ場（底床の上面）。格子の一辺 cell */
  readonly cell = 0.2;
  private readonly nx: number;
  private readonly nz: number;
  private readonly height: Float32Array;
  readonly landscape:Landscape;
  readonly bedId:string;
  readonly spawn = { x: -4, z: 5 };
  /**
   * 滝：崖の上の流れの始まり（source。x, z）→ 落ち口（top）→ 滝壺（bottom。水面）。
   * 落ち口は崖の西の肩、落ちる弧は崖の面から 0.4 以上離れる（崖の SDF で確認した値）
   */
  // （2026-12-02：崖の上に頂上の岩を足して高くした。水は濾過槽から戻る管（AquaStand.fall）の口から頂上へ落ち、岩を伝って西の落ち口へ。
  //   outlet = 管の口（ここから source へ落ちる））
  readonly waterfall = { outlet: [8.6, 12.85, -9.25] as [number, number, number], source: [8.6, -9.25] as [number, number], top: [5.9, 10.3, -8.3] as [number, number, number], bottom: [3.9, TANK.waterY, -8.0] as [number, number, number], width: 1.2 };
  /** 滝の頂上（最初の探索の目的地）：見晴らしの平らな所の中心と、着いたとみなす半径 */
  readonly summit = { c: [9.4, 12.2, -8.6] as [number, number, number], r: 1.6 };
  /**
   * 探索スポットの基準点（AquariumSpots・AquariumBuild が参照する。地形を作るときに決まる位置）
   * - forestPath：水草の森の奥へ続く細い通路（折れ線。x, z）、forestRoom：通路の先の小部屋（x, z, 半径）
   * - caveRoom：洞窟の脇道の先の小部屋の中心、caveCrack：小部屋から岩の裏へ抜ける割れ目の出口
   * - logA / logB：中空の倒木の両端（軸の中心）、hut：流木の小屋の中心（x, z）と入口の向き
   * - plateau：浅瀬の高台の上面の中心、tunnelIn / tunnelOut：崖の抜け道の入口・出口（崖の上）
   */
  readonly landmarks = {
    forestPath: [] as [number, number][],
    forestRoom: [0, 0, 0] as [number, number, number],
    caveRoom: [0, 0, 0] as [number, number, number],
    caveCrack: [0, 0, 0] as [number, number, number],
    logA: [0, 0, 0] as [number, number, number],
    logB: [0, 0, 0] as [number, number, number],
    hut: { x: 0, z: 0, door: 0 },
    plateau: [0, 0, 0] as [number, number, number],
    tunnelIn: [0, 0, 0] as [number, number, number],
    tunnelOut: [0, 0, 0] as [number, number, number],
    /** 中空の倒木の節穴（光の差し込む穴の中心と半径）。光の筋・床の光だまりの位置になる */
    knots: [] as { c: [number, number, number]; r: number }[],
  };

  constructor(readonly placement?: TankPlacement, sharedStand?: AquaStand) {
    this.stand = sharedStand ?? new AquaStand();
    this.bounds = placement?.bounds ?? TANK;
    this.currents = placement ? new TankCurrents() : homeCurrents;
    this.panels = placement ? tankPanels(this.bounds) : [];
    this.bedOffset = placement ? 0 : mainTankDimensions().substrate - 1.25;
    this.nx = Math.round((this.bounds.maxX - this.bounds.minX) / this.cell) + 1;
    this.nz = Math.round((this.bounds.maxZ - this.bounds.minZ) / this.cell) + 1;
    this.height = new Float32Array(this.nx * this.nz);
    this.dig = new DigField(placement ? [] : this.stand.columns, this.bounds);
    this.bedId=placement?'tank:'+placement.id:BED_ID;
    this.landscape=Landscape.read(bedEntry(FIELD.layout,this.bedId)?.a?.landscape);
    this.dig.setLandscape(this.validCuts(this.landscape));
    this.waterfall.bottom[1] = this.bounds.waterY;
    this.digCollision = new AquaDigCollision(this.dig);
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const x=this.bounds.minX+i*this.cell,z=this.bounds.minZ+j*this.cell;
        this.height[j*this.nx+i]=this.designedHeight(x,z);
        if(placement && this.landscape.get(x,z)!==undefined){
          for(const dx of [-.3,.3])for(const dz of [-.3,.3])
            this.dig.dirty.add(this.dig.chunkId(this.dig.ci(x+dx),this.dig.cj(z+dz)));
        }
      }
    }
    if(this.landscape.cells.size)this.digCollision.markSlopes(this.height,this.nx,this.nz,this.cell);
    if (placement) {
      this.spawn.x = this.spawn.z = 0;
      return;
    }
    if (this.stand.lab) {
      // 中央は大型個体の旋回用。左奥に登攀面、左手前に低い段、奥に屋根付きの暗所。
      const block = (name:string,min:V3,max:V3): RockFormation => {
        const box = {min,max};
        return {name,zone:'water',parts:[],holes:[],
          box:{min:min.map(n=>n-.3) as V3,max:max.map(n=>n+.3) as V3},seed:42,rough:0,
          sdf:(x,y,z) => sdBox(x,y,z,box)};
      };
      if(ARCHIVE){
        this.spawn.x=LANDING[0];
        this.spawn.z=LANDING[2];
        this.rocks.push(...SHELVES.map(([name,min,max])=>block(name,min,max)));
      } else if(LANDSCAPE_LAB){
        this.buildWoods();
        const samples=this.woods.filter(w=>w.name==='branchy'||w.name==='hollowlog');
        this.woods.splice(0,this.woods.length,...samples);
        this.rocks.push(makeRock('段差岩','water',[{c:[-12,1.15,8],r:[2.4,1.05,1.8]}],29,.08,[],1.93));
      } else this.rocks.push(
        block('検証壁',[-19,.7,-10],[-17,5.2,-3]),
        makeRock('段差岩','water',[{c:[-12,1.15,8],r:[2.4,1.05,1.8]}],29,.08,[],1.93),
        block('岩陰の屋根',[-5,4.6,-13],[4,5.4,-6]),
        block('岩陰の左壁',[-5,.8,-13],[-4.4,4.6,-6]),
        block('岩陰の右壁',[3.4,.8,-13],[4,4.6,-6]),
      );
    } else {
      this.buildRocks();
      this.buildWoods();
    }
    this.applyField();
    this.fieldShapes.push(...this.rocks, ...this.woods);
    if (!this.stand.lab) this.buildForestPath();
    // （以前の見えないエアストーンの泡の湧き場所 (-16.6, -8.6) は廃止。エアストーンは AquaAir の物：2026-12-04）
  }

  /** 底床の形：水中の砂地（手前が低く奥が高い）→ 曲がった汀線の緩やかな斜面 → 陸地 */
  private validCuts(bed:Landscape){
    const b=this.bounds;
    const valid=(x:number,y:number,z:number)=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ&&y>=b.floorY&&y<=b.topY;
    return bed.cuts.filter(c=>valid(c[0],c[1],c[2])&&valid(c[3],c[4],c[5]));
  }

  // 編集用の高さ場・掘削だけ分離。部屋、岩・流木の形、設備は読み取り専用で共有。
  previewBed(landscape:Landscape){
    const dig=this.dig.previewField();
    dig.setLandscape(this.validCuts(landscape));
    dig.snapshot();dig.commit();
    const preview:AquariumWorld=Object.create(this);
    Object.assign(preview,{landscape,dig,digCollision:new AquaDigCollision(dig),height:new Float32Array(this.height.length)});
    preview.updateBed(0,0,Infinity);
    if(landscape.cells.size)preview.digCollision.markSlopes(preview.height,this.nx,this.nz,this.cell);
    return preview;
  }
  updateBed(cx:number,cz:number,r:number){
    const {minX,minZ}=this.bounds,s=this.cell;
    for(let j=Math.max(0,Math.floor((cz-r-minZ)/s));j<this.nz&&minZ+j*s<=cz+r;j++)
      for(let i=Math.max(0,Math.floor((cx-r-minX)/s));i<this.nx&&minX+i*s<=cx+r;i++)
        this.height[j*this.nx+i]=this.designedHeight(minX+i*s,minZ+j*s);
  }
  private designedHeight(x:number,z:number){
    const base=this.rawHeight(x,z);
    return this.landscape.cells.size?clamp(this.landscape.height(x,z,base),this.bounds.floorY+.12,this.bounds.topY-.15):base;
  }
  bedMaterial(x:number,y:number,z:number):'sand'|'soil' {
    const m=this.landscape.material(x,z);
    return m ? (m===3||m===5?'soil':'sand') : y>this.bounds.waterY?'soil':'sand';
  }
  rawHeight(x: number, z: number): number {
    if (this.placement) return this.placement.substrate;
    if(ARCHIVE){
      return BED - 1.55*smoothstep(19,23,Math.abs(x)) - .45*smoothstep(10,14,z);
    }
    if (this.stand.lab) return lerp(1.25,this.bounds.waterY+.85,smoothstep(5,16,x));
    // 汀線を z 方向にうねらせる
    const xs = x + 2.4 * Math.sin(z * 0.26 + 0.6);
    const back = (this.bounds.maxZ - z) / (this.bounds.maxZ - this.bounds.minZ); // 0 = 手前, 1 = 奥
    const sand = 0.75 + this.bedOffset + 1.25 * back + 0.28 * fbm2(x * 0.18, z * 0.18, 3, 11) + 0.06 * fbm2(x * 0.9, z * 0.9, 2, 12);
    // 陸地：手前右に苔の丘のふくらみ
    const hill = 0.6 * Math.exp(-((x - 12.5) ** 2 + (z - 5.5) ** 2) / 8);
    const land = 6.7 + 0.45 * fbm2(x * 0.16, z * 0.16, 3, 13) + 0.1 * fbm2(x * 0.7, z * 0.7, 2, 14) + hill;
    const t = smoothstep(-6, 11, xs);
    let h = lerp(sand, land, t);
    // ガラス際は少しだけ下げる（底床の断面が見えるように）
    const edge = Math.min(x - this.bounds.minX, this.bounds.maxX - x, z - this.bounds.minZ, this.bounds.maxZ - z);
    h -= (1 - smoothstep(0, 0.8, edge)) * 0.12;
    return Math.max(h, this.bounds.floorY + 0.25);
  }

  private buildRocks() {
    const sandY = (x: number, z: number) => this.rawHeight(x, z);
    // 水中：カニが通れる洞窟（x 方向に貫くトンネル）
    const tz0 = -1.2, tz1 = -1.9;
    const ta: [number, number, number] = [-15.2, sandY(-14, tz0) + 0.62, tz0];
    const tb: [number, number, number] = [-4.8, sandY(-6, tz1) + 0.62, tz1];
    // 隠れた場所：トンネルの途中から奥（-z）へ細い脇道 → 小部屋（光る石）→ 岩の裏（水草の森の側）へ抜ける割れ目
    const sx = -10.8, sz = lerp(tz0, tz1, (sx - ta[0]) / (tb[0] - ta[0]));
    const room: [number, number, number] = [-10.2, sandY(-10.2, -3.0) + 0.5, -3.0];
    const crackOut: [number, number, number] = [-9.8, sandY(-9.8, -5.0) + 0.42, -5.0];
    this.landmarks.caveRoom = room;
    this.landmarks.caveCrack = [crackOut[0], crackOut[1] - 0.42, -4.4];
    const caveHoles: RockFormation['holes'] = [
      { a: ta, b: tb, r: 0.82 },
      { a: [sx, sandY(sx, sz) + 0.42, sz], b: [room[0] - 0.3, room[1] - 0.08, room[2] + 0.4], r: 0.42 },
      { a: [room[0] - 0.35, room[1], room[2] + 0.1], b: [room[0] + 0.35, room[1] + 0.05, room[2] - 0.1], r: 0.8 },
      { a: [room[0] + 0.1, room[1] - 0.08, room[2] - 0.3], b: crackOut, r: 0.42 },
    ];
    this.rocks.push(
      makeRock(
        'cave',
        'water',
        [
          { c: [-10, 1.7, -1.6], r: [3.5, 2.3, 2.5] },
          { c: [-7.4, 1.3, -2.4], r: [2.2, 1.8, 2.0] },
          { c: [-12.6, 1.1, -0.7], r: [2.0, 1.6, 2.0] },
          { c: [-9.4, 3.3, -2.3], r: [1.9, 1.3, 1.6] },
        ],
        21,
        0.55,
        caveHoles,
      ),
    );
    // 水中：水面のすぐ下まで届く岩の柱（泳いで乗れる）
    this.rocks.push(makeRock('pillar', 'water', [{ c: [-3.3, 2.6, -6.6], r: [1.5, 2.6, 1.35] }, { c: [-2.2, 1.3, -5.7], r: [1.4, 1.3, 1.3] }], 31, 0.5));
    // 水中：低い平らな岩（手前左）。底板まで余裕を取り、下の砂を掘ると岩が沈む。
    this.rocks.push(makeRock('step', 'water', [{ c: [-14.6, 1.53, 5.4], r: [2.2, 0.95, 1.6] }, { c: [-12.9, 1.28, 6.3], r: [1.2, 0.8, 1.1] }], 41, 0.4));
    // 浅瀬：汀線の近くの岩
    this.rocks.push(makeRock('shore', 'water', [{ c: [2.8, 2.9, 6.4], r: [1.6, 1.0, 1.3] }], 51, 0.4));
    // 陸地：高低差のある足場（約 1 単位ずつ高くなる）
    this.rocks.push(makeRock('ledge1', 'land', [{ c: [11.2, 6.75, -0.6], r: [1.7, 0.85, 1.5] }], 61, 0.35));
    this.rocks.push(makeRock('ledge2', 'land', [{ c: [13.2, 7.1, -4.4], r: [2.4, 1.55, 2.0] }, { c: [14.8, 6.8, -6.2], r: [1.6, 1.3, 1.4] }], 71, 0.45));
    this.rocks.push(makeRock('ledge3', 'land', [{ c: [15.9, 7.9, -1.6], r: [1.7, 1.85, 1.7] }], 81, 0.45));
    this.rocks.push(makeRock('landfront', 'land', [{ c: [14.6, 6.9, 6.4], r: [1.8, 1.25, 1.5] }], 91, 0.4));
    // 陸地の奥：滝の崖（西側の面は水中に立つ）
    // 隠れた場所：陸地の奥の角（段々の岩の裏）から崖の中を登って崖の上（滝の落ち口の東）へ抜ける道
    // 入口は地面の高さのまま崖の中まで水平に入り、そこから登る（入口で段差にならないように）
    const gin = sandY(16.9, -8.9);
    const tin: [number, number, number] = [16.9, gin + 0.3, -8.9];
    const tbend: [number, number, number] = [14.2, gin + 0.38, -8.9];
    const tmid: [number, number, number] = [12.0, 9.0, -8.9];
    const tout0: [number, number, number] = [10.0, 11.1, -8.7];
    // （頂上の岩を足したので、抜け道はその中を登って頂上の東の肩へ抜ける）
    const tout: [number, number, number] = [10.9, 12.35, -8.1];
    this.landmarks.tunnelIn = [15.5, gin, -8.9];
    this.landmarks.tunnelOut = tout;
    const cliffHoles: RockFormation['holes'] = [
      { a: tin, b: tbend, r: 0.55 },
      { a: tbend, b: tmid, r: 0.55 },
      { a: tmid, b: tout0, r: 0.55 },
      { a: tout0, b: tout, r: 0.55 },
    ];
    this.rocks.push(
      makeRock(
        'cliff',
        'land',
        [
          { c: [9.6, 7.6, -8.4], r: [3.9, 3.7, 1.8] },
          { c: [6.6, 6.6, -8.3], r: [1.6, 3.7, 1.7] },
          { c: [12.8, 7.0, -8.0], r: [2.0, 2.6, 1.9] },
        ],
        101,
        0.5,
        cliffHoles,
      ),
    );
    // 滝の頂上（2026-12-02）：崖の上に重ねた岩。上面は平らな見晴らし（cap）で、水槽の外の棚・別の水槽を見渡せる。
    // 岩なので脚を掛けて登れる（初期能力でも、崖の面・段々の岩・盛った砂・運んだ物を工夫して登れる）
    this.rocks.push(
      makeRock(
        'summit',
        'land',
        [
          { c: [9.4, 10.9, -8.6], r: [2.3, 1.6, 1.45] },
          { c: [8.0, 10.3, -8.4], r: [1.3, 1.4, 1.3] },
          { c: [11.0, 10.2, -8.3], r: [1.4, 1.3, 1.4] },
        ],
        107,
        0.32,
        cliffHoles,
        12.2,
      ),
    );
    // 頂上の尖った岩（2026-12-03）：頂上の手前に立つ細い岩。上面（SPIRE_TOP）は水槽の上の照明の上面より段 1 つ分低く、
    // 照明の右の縁のすぐ横にある。岩なので小さな体でも登れるが、照明へ移る段は 3 回脱皮して大きくなった体でないと越えられない
    // （段を越えられる高さ 0.75 × 半径。濾過槽の旧出口と同じ 0.24）。盛った砂で段を埋めても越えられる（物理の工夫）。
    // 照明 → 棚 → 立てかけた板 → 部屋の床 → 台の中（電源タップ・エサの袋）が水槽の外への道（AquariumStand・AquaEquip）
    this.rocks.push(makeRock('spire', 'land', [{ c: [8.6, 11.9, -7.3], r: [0.95, 1.55, 0.95] }], 109, 0.12, [], SPIRE_TOP));
    // 浅瀬の高台：汀線の水中から立ち上がる上の平らな岩（上面は水面より少し上。西の水中を見渡せる）
    this.rocks.push(
      makeRock(
        'plateau',
        'water',
        [
          { c: [2.4, 4.9, 3.6], r: [1.9, 1.4, 1.6] },
          { c: [1.0, 4.3, 4.9], r: [1.2, 0.85, 1.0] },
          { c: [3.6, 5.1, 2.6], r: [1.1, 0.75, 0.9] },
        ],
        111,
        0.3,
        [],
        6.0,
      ),
    );
    this.landmarks.plateau = [2.4, 6.0, 3.6];
    // 陸地の苔の丘：苔に覆われた丸い石（苔玉）
    for (const [i, [x, z, r]] of ([[10.0, 5.0, 0.85], [11.4, 7.8, 0.65], [16.4, 2.4, 0.75], [13.6, 3.6, 0.5]] as const).entries()) {
      const g = sandY(x, z);
      this.rocks.push(makeRock(`mossball${i + 1}`, 'land', [{ c: [x, g + r * 0.35, z], r: [r, r * 0.78, r] }], 121 + i * 10, 0.2));
    }
  }

  private buildWoods() {
    // 陸地から水中へ斜めに入る流木（上を歩いて上陸・入水できる）
    this.woods.push(
      makeWood(
        'log',
        [
          { a: [12.0, 7.0, 2.6], b: [4.2, 4.6, 1.0], ra: 0.42, rb: 0.36 },
          { a: [4.2, 4.6, 1.0], b: [-1.6, 2.35, -0.6], ra: 0.36, rb: 0.26 },
          { a: [4.2, 4.6, 1.0], b: [2.4, 7.6, 3.3], ra: 0.22, rb: 0.1 },
          { a: [7.6, 5.9, 1.7], b: [8.8, 6.6, 5.6], ra: 0.2, rb: 0.1 },
          { a: [0.8, 3.3, 0.1], b: [-0.6, 3.9, -2.6], ra: 0.16, rb: 0.07 },
        ],
        5,
      ),
    );
    // 水中の奥：苔の付いた枝分かれした流木
    this.woods.push(
      makeWood(
        'branchy',
        [
          { a: [-16.4, 1.55, -6.6], b: [-11.6, 2.1, -8.2], ra: 0.32, rb: 0.24 },
          { a: [-13.5, 1.85, -7.6], b: [-12.4, 4.4, -8.9], ra: 0.2, rb: 0.09 },
          { a: [-12.2, 2.0, -8.0], b: [-9.6, 3.6, -6.4], ra: 0.17, rb: 0.07 },
          { a: [-15.0, 1.7, -7.1], b: [-15.8, 3.5, -4.8], ra: 0.15, rb: 0.06 },
        ],
        6,
      ),
    );
    // 中空の倒木（流木のトンネル）：砂の広場と洞窟の間に横たわり、中をくぐって抜けられる。上に節穴が開いている
    const g = (x: number, z: number) => this.groundAt(x, z);
    const la: [number, number, number] = [-9.6, g(-9.6, 3.4) + 0.5, 3.4];
    const lb: [number, number, number] = [-5.0, g(-5.0, 2.9) + 0.5, 2.9];
    this.landmarks.logA = la;
    this.landmarks.logB = lb;
    const ld = [lb[0] - la[0], lb[1] - la[1], lb[2] - la[2]];
    const ll = Math.hypot(ld[0], ld[1], ld[2]);
    const u = ld.map((v) => v / ll);
    const ext = (p: number[], s: number): [number, number, number] => [p[0] + u[0] * s, p[1] + u[1] * s, p[2] + u[2] * s];
    const knot = ext(la, ll * 0.58);
    // 節穴：真上の穴（既存）に加え、照明の向きに沿って開いた穴を 2 つ（光の筋がまっすぐ中へ届く）
    const lampHole = (p: [number, number, number], r: number) => ({ a: [p[0] + LAMP_DIR[0] * 0.3, p[1] + LAMP_DIR[1] * 0.3, p[2] + LAMP_DIR[2] * 0.3] as [number, number, number], b: [p[0] + LAMP_DIR[0] * 1.4, p[1] + LAMP_DIR[1] * 1.4, p[2] + LAMP_DIR[2] * 1.4] as [number, number, number], r });
    const knot2 = ext(la, ll * 0.3), knot3 = ext(la, ll * 0.8);
    this.landmarks.knots = [
      { c: [knot[0], knot[1] + 0.85, knot[2]], r: 0.3 },
      { c: [knot2[0] + LAMP_DIR[0] * 0.85, knot2[1] + LAMP_DIR[1] * 0.85, knot2[2] + LAMP_DIR[2] * 0.85], r: 0.24 },
      { c: [knot3[0] + LAMP_DIR[0] * 0.85, knot3[1] + LAMP_DIR[1] * 0.85, knot3[2] + LAMP_DIR[2] * 0.85], r: 0.2 },
    ];
    this.woods.push(
      makeWood(
        'hollowlog',
        [
          { a: la, b: lb, ra: 0.9, rb: 0.82 },
          // 折れた枝の付け根と、根元の張り出し
          { a: ext(la, ll * 0.3), b: [la[0] + 1.2, la[1] + 1.5, la[2] + 1.1], ra: 0.2, rb: 0.08 },
          { a: ext(la, 0.2), b: [la[0] - 0.9, la[1] - 0.3, la[2] - 0.9], ra: 0.32, rb: 0.14 },
          { a: ext(la, 0.2), b: [la[0] - 0.6, la[1] + 0.9, la[2] + 0.5], ra: 0.26, rb: 0.08 },
        ],
        7,
        [
          { a: ext(la, -0.9), b: ext(lb, 0.9), r: 0.62 },
          { a: [knot[0], knot[1] + 0.4, knot[2]], b: [knot[0] + 0.1, knot[1] + 1.3, knot[2]], r: 0.3 },
          lampHole(knot2, 0.24),
          lampHole(knot3, 0.2),
        ],
      ),
    );
    // 流木の小屋（隠れた場所）：細い流木を円錐に立てかけた小部屋。入口は奥（岩の柱の側）を向き、手前からは見えない
    const hx = 0.6, hz = -3.6, door = -Math.PI / 2;
    this.landmarks.hut = { x: hx, z: hz, door };
    const top: [number, number, number] = [hx, g(hx, hz) + 2.1, hz];
    const sticks: Driftwood['branches'] = [];
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = door + (i / N) * Math.PI * 2;
      if (i === 0) continue; // 入口
      const bx = hx + Math.cos(a) * 1.5, bz = hz + Math.sin(a) * 1.5;
      const base: [number, number, number] = [bx, g(bx, bz) - 0.12, bz];
      // 先端は頂点を少し越えて突き出す
      const tip: [number, number, number] = [top[0] + (top[0] - base[0]) * 0.22 + Math.sin(i * 2.3) * 0.08, top[1] + (top[1] - base[1]) * 0.22, top[2] + (top[2] - base[2]) * 0.22];
      sticks.push({ a: base, b: tip, ra: 0.14 + 0.03 * Math.sin(i * 1.7), rb: 0.06 });
    }
    // 外側に絡んだ枝（屋根の上）
    sticks.push({ a: [hx - 1.0, top[1] - 0.8, hz + 0.75], b: [hx + 0.9, top[1] - 0.15, hz - 0.3], ra: 0.09, rb: 0.05 });
    sticks.push({ a: [hx + 0.95, top[1] - 0.9, hz + 0.8], b: [hx - 0.5, top[1] + 0.1, hz - 0.6], ra: 0.08, rb: 0.04 });
    this.woods.push(makeWood('hut', sticks, 8));
  }

  /**
   * フィールドの配置データ（AquaField の FIELD）を岩・流木へかける：共通の登録（registerField）→ 移動・回転・拡大（距離関数の変換）・削除・複製。
   * 見た目（AquariumBuild）も当たり判定（solid）も同じ距離関数を使うので一致する。滝の口は滝へ戻る管の口に、
   * 場所の基準点（洞窟の小部屋・倒木・小屋・高台・崖の抜け道）は持ち主の岩・流木の変換に合わせる
   */
  private applyField() {
    const apply = <T extends RockFormation | Driftwood>(list: T[], kind: 'rock' | 'wood') =>
      applyLayoutTo(
        list,
        (o) => `${kind}:${o.name}`,
        (o, id) => {
          const base = { sdf: o.sdf, box: o.box, pivot: boxCenter(o.box) };
          o.base = base;
          return registerField({
            id, parent: 'tank:home', localToParent: true, label: ROCK_LABEL[o.name] ?? o.name, kind, cat: kind === 'rock' ? '岩' : '流木', adapter: 'static', box: base.box, pivot: base.pivot, sd: base.sdf,
            attrs: bodyAttrs(o.name, kind === 'wood'),
            ops: { rot: [true, true, true], scale: [true, true, true], dup: true, del: true },
          });
        },
        (o, x, id) => {
          const base = o.base!;
          const attrs = bodyAttrs(o.name, kind === 'wood');
          const value = (key: string) => {
            const a = attrs.find(a => a.key === key)!;
            const n = attrOf(id, key, a.def as number);
            return clamp(Number.isFinite(n) ? n : a.def as number, a.min!, a.max!);
          };
          const physics = attrOf(id, 'fixed', !MOVABLE.has(o.name)) ? undefined : {
            material: kind, mass: value('mass'), buoyancy: value('buoyancy'), absorption: value('absorption'), soaked: value('soaked'), friction: value('friction'),
          };
          return { ...o, physics, name: id.includes('~') ? `${o.name}~${id.split('~')[1]}` : o.name, base, sdf: xfSdf(base.sdf, x, base.pivot), box: xfBox(base.box, xfMatrix(x, base.pivot)) };
        },
      );
    apply(this.rocks, 'rock');
    apply(this.woods, 'wood');
    registerField({
      id: 'terrain:substrate', parent: 'tank:home', localToParent: true, label: '水槽の底床・掘った穴', kind: 'terrain', cat: '地形', adapter: 'static',
      box: { min: [this.bounds.minX, this.bounds.floorY, this.bounds.minZ], max: [this.bounds.maxX, this.bounds.topY, this.bounds.maxZ] },
      sd: (x, y, z) => this.substrateDistance(x, y, z, 'live'),
      ops: { move: [false, false, false] },
    });
    const f = this.stand.fall.pts[this.stand.fall.pts.length - 1];
    if (FIELD.layout.pipes.fall?.pts) this.waterfall.outlet = [f[0], f[1], f[2]];
    // 場所の基準点を持ち主に追従させる（標準の配置なら変わらない）
    const L = this.landmarks, fp = (id: string, p: [number, number, number]) => fieldPoint(id, p) as [number, number, number];
    L.caveRoom = fp('rock:cave', L.caveRoom);
    L.caveCrack = fp('rock:cave', L.caveCrack);
    L.plateau = fp('rock:plateau', L.plateau);
    L.tunnelIn = fp('rock:cliff', L.tunnelIn);
    L.tunnelOut = fp('rock:cliff', L.tunnelOut);
    L.logA = fp('wood:hollowlog', L.logA);
    L.logB = fp('wood:hollowlog', L.logB);
    L.knots = L.knots.map((k) => ({ c: fp('wood:hollowlog', k.c), r: k.r }));
    const h = fieldPoint('wood:hut', [L.hut.x, 0, L.hut.z]);
    L.hut = { x: h[0], z: h[2], door: L.hut.door };
  }

  /** 水草の森の細い通路と、その先の小部屋（植物の配置で作る。当たり判定は無い） */
  private buildForestPath() {
    this.landmarks.forestPath = [[-4.6, -4.4], [-6.0, -5.6], [-5.6, -7.0], [-7.0, -8.0], [-8.2, -8.5]];
    this.landmarks.forestRoom = [-8.6, this.groundAt(-8.6, -8.9), -8.9];
  }

  /** 点から水草の森の通路・小部屋までの距離（植物を避けて置くのに使う） */
  forestPathDist(x: number, z: number): number {
    const P = this.landmarks.forestPath;
    let d = Infinity;
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1];
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
    const [rx, , rz] = this.landmarks.forestRoom;
    return Math.min(d, Math.hypot(x - rx, z - rz) - 0.9);
  }

  /** (x, y, z) から真下へ探って、最初に当たる固体の上面の高さ（無ければ底床） */
  surfaceBelow(x: number, y: number, z: number): number {
    let py = y;
    for (let i = 0; i < 40; i++) {
      const d = this.solid(x, py, z);
      if (d < 0.01) return py;
      py -= Math.max(d * 0.9, 0.015);
      if (py < this.bounds.floorY) break;
    }
    return this.groundAt(x, z);
  }

  // ---------------- 穴掘り ----------------

  /** 計量格子の差や、一かきのうち持ちきれなかった砂。次の通常砂の堆積に含める。 */
  looseSandRemainder = 0;

  /** 掘った・盛った後の砂（高さ場 − 空洞 + 盛った砂）の距離 */
  sandSolid(x: number, y: number, z: number, view: DigView = 'live', includeFill = true): number {
    return this.dig.cut((y - this.groundAt(x, z)) * this.groundNormal(x, z)[1], x, y, z, view, undefined, includeFill);
  }

  /**
   * 直前の編集（dig.beginEdit から）で取り除いた（負）・足した（正）砂の体積を測り始める（格子 0.12 の点で前後の砂を比べる。
   * 高さ場の砂の距離は列ごとに使い回す）。DigField.measureStep でフレームに分けて進み、終わったら done(体積)
   */
  startMeasureEdit(done: (v: number) => void, h = 0.12) {
    let cx = NaN, cz = NaN, g = 0, ny = 1;
    this.dig.startMeasure((x, y, z, view) => {
      if (x !== cx || z !== cz) {
        cx = x; cz = z;
        g = this.groundAt(x, z);
        ny = this.groundNormal(x, z)[1];
      }
      return this.dig.cut((y - g) * ny, x, y, z, view);
    }, done, h);
  }

  /**
   * 第 10 段階（救済）：全部の編集で変わった砂の体積（取り除いた分は負）を測り始める（DigField.auditStep で進み、終わったら done(体積)）。
   * 掘った砂 − 盛った砂 = 手元にあるはずの砂（−体積）
   */
  startSandAudit(done: (v: number) => void) {
    let cx = NaN, cz = NaN, g = 0, ny = 1;
    const base = (x: number, y: number, z: number) => {
      if (x !== cx || z !== cz) {
        cx = x; cz = z;
        g = this.groundAt(x, z);
        ny = this.groundNormal(x, z)[1];
      }
      return (y - g) * ny;
    };
    this.dig.startAudit((x, y, z) => this.dig.cut(base(x, y, z), x, y, z, 'latest'), (x,y,z)=>this.dig.initialSand(base(x,y,z),x,y,z), done);
  }

  /** 直前の編集の量をすぐ測る（自動検証用） */
  measureEdit(): number {
    let v = 0;
    this.startMeasureEdit((r) => (v = r));
    this.dig.measureStep(Infinity);
    return v;
  }

  /**
   * 掘る向きを探る：体の中心 (ox, oy, oz) から dir へ、カニの当たり判定（contactSolid）を reach まで進めて
   * 最初に当たった物と、それが掘れるか（砂・土なら掘れる。岩・流木・ガラス・底・管・発見物のそばは掘れない）
   */
  digProbe(ox: number, oy: number, oz: number, dir: readonly number[], reach: number): { t: number | null; p: [number, number, number]; material: DigMaterial } {
    let t = 0;
    let hit = false;
    for (let i = 0; i < 40; i++) {
      const d = this.contactSolid(ox + dir[0] * t, oy + dir[1] * t, oz + dir[2] * t);
      if (d < 0.02) {
        hit = true;
        break;
      }
      t += Math.max(d * 0.9, 0.02);
      if (t > reach) break;
    }
    const p: [number, number, number] = [ox + dir[0] * Math.min(t, reach), oy + dir[1] * Math.min(t, reach), oz + dir[2] * Math.min(t, reach)];
    if (!hit) return { t: null, p, material: 'none' };
    const [x, y, z] = p;
    if (!this.insideTank(x, z)) return { t, p, material: 'glass' };
    // 当たった物のうち、いちばん近い面の物
    const sand = this.sandSolid(x, y, z);
    let rock = previewDistance(x,y,z,'rock'), wood = previewDistance(x,y,z,'wood');
    for (const r of this.rocks) if (!replaced(r.fid) && (!this.dyn?.fieldDist || !r.physics) && boxDist(r.box, x, y, z) < 0.3) rock = Math.min(rock, r.sdf(x, y, z));
    for (const w of this.woods) if (!replaced(w.fid) && (!this.dyn?.fieldDist || !w.physics) && boxDist(w.box, x, y, z) < 0.3) wood = Math.min(wood, w.sdf(x, y, z));
    const S = this.stand;
    const pipe = this.placement ? Infinity : S.pipeWalls(x, y, z);
    const fix = this.placement ? this.panelDistance(x, y, z) : Math.min(S.deck(x, y, z), S.glassSolid(x, y, z), pipe);
    rock = Math.min(rock, this.dyn?.fieldDist?.(x, y, z, 'rock', true) ?? Infinity);
    wood = Math.min(wood, this.dyn?.fieldDist?.(x, y, z, 'wood', true) ?? Infinity);
    const m = Math.min(sand, rock, wood, fix);
    if (m === rock) return { t, p, material: 'rock' };
    if (m === wood) return { t, p, material: 'wood' };
    if (m === fix) return { t, p, material: fix === pipe ? 'pipe' : 'glass' };
    // 砂：少し奥（掘る空洞の中心のあたり）が打ち切りの範囲なら掘れない
    const q = 0.2;
    const cx = x + dir[0] * q, cy = y + dir[1] * q, cz = z + dir[2] * q;
    if (this.dig.clip(cx, cy, cz) > -0.08) return { t, p, material: this.dig.clipReason(cx, cy, cz) };
    return { t, p, material: this.bedMaterial(x,y,z) };
  }

  // ---------------- 高さ場 ----------------

  /** 底床の上面の高さ（双一次補間） */
  groundAt(x: number, z: number): number {
    const fx = clamp((x - this.bounds.minX) / this.cell, 0, this.nx - 1.001);
    const fz = clamp((z - this.bounds.minZ) / this.cell, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const n = this.nx, h = this.height;
    if(this.landscape.cells.size){
      const k=j*n+i,a=h[k],b=h[k+1],c=h[k+n],d=h[k+n+1];
      if(Math.max(a,b,c,d)-Math.min(a,b,c,d)>=1.5*this.cell)
        return a+(u>=v?(b-a)*u+(d-b)*v:(c-a)*v+(d-c)*u);
    }
    return lerp(lerp(h[j * n + i], h[j * n + i + 1], u), lerp(h[(j + 1) * n + i], h[(j + 1) * n + i + 1], u), v);
  }

  groundNormal(x: number, z: number): [number, number, number] {
    const e = 0.15;
    const hx = this.groundAt(x - e, z) - this.groundAt(x + e, z);
    const hz = this.groundAt(x, z - e) - this.groundAt(x, z + e);
    const l = Math.hypot(hx, 2 * e, hz);
    return [hx / l, (2 * e) / l, hz / l];
  }

  // ---------------- 当たり判定 ----------------

  /**
   * 固体（底床・岩・流木）までのおおよその符号付き距離（内側が負）。
   * 岩・流木は外接箱から離れていれば箱までの距離を返す（下限なので球の追跡にそのまま使える）。
   */
  private substrateDistance(x: number, y: number, z: number, view: DigView, loose?: (id: number) => boolean): number {
    const n = this.groundNormal(x, z);
    // 砂（高さ場）。カニが掘った空洞はここだけを削る（岩・流木は下で min するので削れない）
    let base=(y-this.groundAt(x,z))*n[1];
    if(this.landscape.cells.size&&view==='live')
      base=this.digCollision.slopeDistance(x,y,z,base,this.height,this.nx,this.nz,this.cell);
    const d = this.dig.cut(base,x,y,z,view,loose);
    // 縦の管が砂を貫く所は、管の中を空ける（管の中を落ちられる・登れる）
    if (this.placement) return d;
    const pi = this.stand.columnInterior(x, y, z);
    return pi < 0.6 ? Math.max(d, -pi) : d;
  }

  private refineBodySand(d: number, x: number, y: number, z: number, reach: number): number {
    if (d <= 0.025 || d >= reach || !this.digCollision.hasChunk(x, z)) return d;
    // SDF が指す接触点に砂があれば、通常の接触（固めた砂や斜面を含む）。
    // 空洞の継ぎ目など、接触点まで行っても空いている場合だけ表面の距離を調べ直す。
    const sd = (a: number, b: number, c: number) => this.substrateDistance(a, b, c, 'live');
    if (Math.abs(sd(x, y - d, z)) <= 0.02) return d;
    const n = gradient(sd, x, y, z);
    const gap = sd(x - n[0] * d, y - n[1] * d, z - n[2] * d);
    if (gap <= 0.045) return d;
    return lerp(d, this.digCollision.refine(d, x, y, z, reach), smoothstep(0.045, 0.12, gap));
  }

  solid(x: number, y: number, z: number, view: DigView = 'live', loose?: (id: number) => boolean): number {
    return Math.min(this.substrateDistance(x, y, z, view, loose), this.hardSolid(x, y, z));
  }

  /** 岩・流木だけの距離（砂は含まない）。 */
  hardSolid(x: number, y: number, z: number): number {
    return Math.min(this.fixedHardSolid(x, y, z), this.dyn?.fieldDist?.(x, y, z) ?? Infinity);
  }

  // 大型個体では外接箱の余白が接触球に届く。接触・法線・登攀のどれも
  // 球の届く距離までは箱の下限で打ち切らず実際の形を調べる。
  contactRadius = 0;
  private fixedHardSolid(x: number, y: number, z: number, climbing = false, reach = 0): number {
    const exact = Math.max(.5,reach,this.contactRadius + .2);
    let d = previewDistance(x,y,z,'hard',climbing);
    for (const shape of this.fieldShapes) {
      if (replaced(shape.fid)) continue;
      if (climbing && customClimb(shape.fid!)) continue;
      if (this.dyn?.fieldDist && shape.physics) continue;
      const bd = boxDist(shape.box, x, y, z);
      d = Math.min(d, bd > exact || (bd > 0 && bd > d) ? bd : shape.sdf(x, y, z));
    }
    return d;
  }

  /** solid の勾配（外向きの単位法線） */
  solidNormal(x: number, y: number, z: number): [number, number, number] {
    const e = 0.03;
    const gx = this.solid(x + e, y, z) - this.solid(x - e, y, z);
    const gy = this.solid(x, y + e, z) - this.solid(x, y - e, z);
    const gz = this.solid(x, y, z + e) - this.solid(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  }

  /**
   * 点 (x, y, z) から光の向きへ固体を追跡した日照（0 = 影, 1 = 日なた。半影つき）。
   * 見た目の焼き込み用（ゲームロジックでは使わない）
   */
  sunVisibility(x: number, y: number, z: number, dir: readonly number[] = LAMP_DIR): number {
    let t = 0.12, vis = 1;
    for (let i = 0; i < 40 && t < 16; i++) {
      const px = x + dir[0] * t, py = y + dir[1] * t, pz = z + dir[2] * t;
      if (py > this.bounds.topY) break;
      const d = this.solid(px, py, pz);
      if (d < 0.02) return 0.08;
      vis = Math.min(vis, (5 * d) / t);
      t += Math.max(d * 0.9, 0.08);
    }
    return clamp(vis, 0.08, 1);
  }

  // ---------------- 水槽の外まで含めた当たり判定（カニ・カメラ） ----------------

  /**
   * カニの当たり判定：水槽の中身（solid）+ ガラス・底板・台の天板・透明な管・濾過槽・水槽台・部屋。
   * solid は水槽の中身だけ（植物の配置・日照の焼き込み・生き物が使う）で、こちらはカニの移動用。
   */
  contactSolid(x: number, y: number, z: number, bodyReach = 0): number {
    const d = this.staticContactSolid(x, y, z, 'live', undefined, 0, bodyReach);
    return this.dyn ? Math.min(d, this.dyn.dist(x, y, z, false, d)) : d;
  }

  /** 潜砂中の魚もガラス・設備・可動物とは接触する。 */
  contactWithoutSubstrate(x: number, y: number, z: number): number {
    const d = this.staticContactSolid(x, y, z, 'live', undefined, Infinity);
    return this.dyn ? Math.min(d, this.dyn.dist(x, y, z, false, d)) : d;
  }

  /**
   * 動く固体（積み木の検証エリアの箱。AquaGrab の PropSystem）：contactSolid に足す（カニ・小石・生き物が箱に乗る・ぶつかる）。
   * 岩・流木の距離は fieldDist で掘削・登攀・カメラにも使う
   */
  dyn: { dist(x: number, y: number, z: number, includeHeld?: boolean, limit?: number): number; sandDist?(x: number, y: number, z: number): number; fieldDist?(x: number, y: number, z: number, material?: FieldBodyPhysics['material'], includeHeld?: boolean, climbing?: boolean): number } | null = null;

  flexContact?:(x:number,y:number,z:number,limit:number)=>number;

  /** contactSolid のうち箱以外の支持面 */
  staticContactSolid(x: number, y: number, z: number, view: DigView = 'live', loose?: (id: number) => boolean, bedAllowance = 0, bodyReach = 0): number {
    const S = this.stand;
    let d = this.placement ? this.panelDistance(x, y, z)
      : Math.min(S.deck(x, y, z), S.glassSolid(x, y, z), S.acrylicSolid(x, y, z), S.pipeWalls(x, y, z));
    if (!this.placement) d = S.opaqueSolid(x, y, z, true, d);
    if (this.tanks) d = this.tanks.distance(x, y, z, d, 'contact', bodyReach, view, bedAllowance);
    if (this.insideTank(x, z) && y > this.bounds.floorY - .5) {
      d = Math.min(d, this.fixedHardSolid(x, y, z, false, bodyReach));
      if (bedAllowance !== Infinity) {
        let sand = this.substrateDistance(x, y, z, view, loose);
        if (bodyReach > 0 && sand < d) sand = this.refineBodySand(sand, x, y, z, bodyReach);
        d = Math.min(d, sand + bedAllowance);
      }
    }
    return this.flexContact ? this.flexContact(x,y,z,d) : d;
  }

  panelDistance(x: number, y: number, z: number, glass = true): number {
    let d = Infinity;
    for (const panel of this.panels) if (glass || panel.material !== 'glass') d = Math.min(d, sdBox(x, y, z, panel.box));
    return d;
  }

  // ---------------- 砂の物理（AquaSand） ----------------

  /**
   * 通常の砂が載る・埋まる形。砂の編集は最新の版で読む。支持の判定では通常の砂を選んで含められる。
   */
  sandContact(x: number, y: number, z: number, loose?: (id: number) => boolean): number {
    const d = this.staticContactSolid(x, y, z, 'latest', loose), dyn = this.dyn;
    return dyn ? Math.min(d, dyn.sandDist?.(x, y, z) ?? dyn.dist(x, y, z)) : d;
  }

  /** 上向きの面だけを拾う。側面の距離がゼロでも下降を続け、未命中を上面として返さない。 */
  sandTop(x: number, y: number, z: number, bottom: number, loose?: (id: number) => boolean): number {
    let py = y;
    const cap = this.dyn && !this.dyn.sandDist ? 0.25 : Infinity;
    while (py >= bottom) {
      const d = this.sandContact(x, py, z, loose);
      if (d < 0.008 && d - this.sandContact(x, py - 0.025, z, loose) > 0.0075) return py;
      if (py === bottom) break;
      py = Math.max(bottom, py - Math.min(cap, Math.max(0.025, d * 0.85)));
    }
    return -Infinity;
  }

  sandSurfaceBelow(x: number, y: number, z: number): number {
    const bottom = this.placement ? this.bounds.floorY : ROOM.minY;
    return Math.max(bottom, this.sandTop(x, y, z, bottom));
  }

  contactNormal(x: number, y: number, z: number, bodyReach = 0): [number, number, number] {
    return gradient((a, b, c) => this.contactSolid(a, b, c, bodyReach), x, y, z);
  }

  /**
   * contactSolid の部品ごとの距離（引っ掛かりの診断・不具合報告用。2026-12-05）：near より近い物だけ（m、小数 3 桁）。
   * sand = 底砂と掘った・盛った砂（当たり判定の版 'live'）、sandBase = 編集の前の高さ場、sandLatest = まだ見た目に入っていない編集まで、
   * rock:名前・wood:名前 = 岩・流木、box = 動く箱（積み木・エアストーン）。重い（岩・流木をすべて測る）ので毎フレームは使わない
   */
  contactParts(x: number, y: number, z: number, near = 0.6): Record<string, number> {
    const S = this.stand, out: Record<string, number> = {};
    const add = (k: string, v: number) => {
      if (v < near) out[k] = Math.round(v * 1000) / 1000;
    };
    add('deck', S.deck(x, y, z));
    add('glass', S.glassSolid(x, y, z));
    add('acrylic', S.acrylicSolid(x, y, z));
    add('opaque', S.opaqueSolid(x, y, z));
    add('pipe', S.pipeWalls(x, y, z));
    if (x > this.bounds.minX && x < this.bounds.maxX && z > this.bounds.minZ && z < this.bounds.maxZ && y > DECK.top - 0.5) {
      const base = (y - this.groundAt(x, z)) * this.groundNormal(x, z)[1];
      add('sandBase', base);
      add('sand', this.dig.cut(base, x, y, z, 'live'));
      add('sandLatest', this.dig.cut(base, x, y, z, 'latest'));
      for (const shape of this.fieldShapes) if (!this.dyn?.fieldDist || !shape.physics) add(shape.fid!, shape.sdf(x, y, z));
    }
    if (this.dyn) add('box', this.dyn.dist(x, y, z));
    add('contact', this.contactSolid(x, y, z));
    return out;
  }

  // ---------------- 壁登り（登れる面だけの距離関数） ----------------

  /**
   * カニが脚を掛けて登れる面（砂・土・岩・流木）だけの距離。contactSolid（全部の物の min）からは何に触れているか
   * 分からないので、登れる物だけで別の距離関数を作る：水槽の中身 solid を、縦の管の柱で切ったもの。
   * - ガラス・アクリル・管・底板・水槽台・部屋は入れない（ガラスへ押し付けても、この距離は足もとの砂までのまま＝床）。
   * - ガラスの内側の面では切らない（切ると、ガラス際まで掘った穴の床・壁とガラスの面が交わる所に、ありもしない
   *   急な角ができて張り付いてしまう）。高さ場はガラスの外へもそのまま続き、ガラス際の空洞は面の外 DIG.glassClip まで
   *   あるので、ガラスの裏の砂の壁はカニの体（ガラスから半径 0.24 より近づけない）から張り付ける距離より遠い。
   * - 縦の管の柱（外径の円柱。管の上端より下）の中は空ける（管が砂を貫く穴の内壁は管の壁の内側にあるので）。
   * 当たり判定（押し戻し）は従来どおり contactSolid が行う。これは「いま触れている面が登れるか」とその向きだけに使う
   */
  private readonly climbContact = (x:number,y:number,z:number) => this.contactSolid(x,y,z);

  footClimbAllowed(x:number,y:number,z:number,material:SurfaceMaterial) {
    if (Math.abs(this.contactSolid(x,y,z)) >= .035) return false;
    return Math.abs(this.climbSolid(x,y,z)) < .035 && (CLIMBABLE.has(material) ||
      Math.abs(this.equipmentClimbDistance(x,y,z)) < .035);
  }

  ceilingAllowed(x: number, y: number, z: number): boolean {
    const distance = fieldClimbDistance(x, y, z, true, this.climbContact);
    return Math.abs(distance) < 0.035 && Math.abs(this.contactSolid(x, y, z)) < 0.035;
  }

  equipmentClimbDistance(x: number, y: number, z: number): number {
    const d = Math.min(fieldClimbDistance(x, y, z, false, this.climbContact), this.stand.apartment.climbDistance(x, y, z), this.tanks?.distance(x, y, z, .8, 'climb') ?? Infinity);
    // 登録の選択形状だけでは支持できない。実際の固体形状とも接していること。
    return d < 1 ? Math.max(d, this.contactSolid(x, y, z)) : Infinity;
  }

  climbSolid(x: number, y: number, z: number, bodyReach = 0): number {
    const extra = this.equipmentClimbDistance(x, y, z);
    const e = Math.min(x - this.bounds.minX, this.bounds.maxX - x, z - this.bounds.minZ, this.bounds.maxZ - z);
    const moving = this.dyn?.fieldDist?.(x,y,z,undefined,false,true) ?? Infinity;
    if (e < -0.6 || y < DECK.top - 0.5) return Math.min(extra, moving, Math.max(-e, DECK.top - 0.5 - y, 0.6));
    const hard = Math.min(this.fixedHardSolid(x,y,z,true,bodyReach), moving);
    let sand = customClimb('terrain:substrate') ? Infinity : this.substrateDistance(x, y, z, 'live');
    if (bodyReach > 0 && sand < hard && this.insideTank(x, z)) sand = this.refineBodySand(sand, x, y, z, bodyReach);
    let d = Math.min(sand, hard);
    for (const c of this.stand.columns) {
      if (y > c.top + 0.4) continue;
      d = Math.max(d, c.r + 0.02 - Math.hypot(x - c.x, z - c.z));
    }
    return Math.min(d, extra);
  }

  climbNormal(x: number, y: number, z: number, bodyReach = 0): [number, number, number] {
    return gradient((a, b, c) => this.climbSolid(a, b, c, bodyReach), x, y, z);
  }

  /** 高さ場が接触面のときは、坂の入口でも高さ場自体の傾きを使う。 */
  climbEntryNormal(x: number, y: number, z: number, bodyReach = 0): [number, number, number] {
    const n = this.groundNormal(x, z);
    const base = (y - this.groundAt(x, z)) * n[1];
    const d = this.climbSolid(x, y, z, bodyReach);
    if (Math.abs(base - d) < 1e-6 && Math.abs(this.dig.cut(base, x, y, z) - base) < 1e-6) return n;
    return this.climbNormal(x, y, z, bodyReach);
  }

  /**
   * 点のいちばん近くにある物の材質（表示・自動検証用）。登れる = sand / soil / rock / wood（CLIMBABLE）
   */
  surfaceMaterial(x: number, y: number, z: number): SurfaceMaterial {
    const S = this.stand;
    if (this.placement) {
      const sand = this.sandSolid(x, y, z);
      if (this.insideTank(x, z) && sand < this.panelDistance(x, y, z)) return this.bedMaterial(x,y,z);
      return this.panelDistance(x, y, z) < this.panelDistance(x, y, z, false) ? 'glass' : 'deck';
    }
    const auxiliary = this.tanks?.at(x, y, z);
    if (auxiliary) return auxiliary.world.surfaceMaterial(...auxiliary.toLocal(x, y, z));
    const homeWood = S.apartment.climbDistance(x, y, z);
    const parts: [SurfaceMaterial, number][] = [
      ['glass', S.glassSolid(x, y, z)],
      ['acrylic', S.acrylicSolid(x, y, z)],
      ['pipe', S.pipeWalls(x, y, z)],
      ['deck', S.deck(x, y, z)],
      ['wood', homeWood < 1 ? homeWood : Infinity],
      ['opaque', S.opaqueSolid(x, y, z)],
    ];
    let rock = this.dyn?.fieldDist?.(x, y, z, 'rock') ?? Infinity;
    let wood = this.dyn?.fieldDist?.(x, y, z, 'wood') ?? Infinity;
    if (this.insideTank(x, z) && y > DECK.top - 0.5) {
      parts.push([this.bedMaterial(x,y,z), this.sandSolid(x, y, z)]);
      for (const r of this.rocks) if (!replaced(r.fid) && (!this.dyn?.fieldDist || !r.physics) && boxDist(r.box, x, y, z) < 0.5) rock = Math.min(rock, r.sdf(x, y, z));
      for (const w of this.woods) if (!replaced(w.fid) && (!this.dyn?.fieldDist || !w.physics) && boxDist(w.box, x, y, z) < 0.5) wood = Math.min(wood, w.sdf(x, y, z));
    }
    parts.push(['rock', Math.min(rock,previewDistance(x,y,z,'rock'))], ['wood', Math.min(wood,previewDistance(x,y,z,'wood'))]);
    let best: SurfaceMaterial = 'none', bd = Infinity;
    for (const [m, d] of parts) if (d < bd) { bd = d; best = m; }
    return best;
  }

  /**
   * カメラの遮蔽判定：不透明な物だけ。透明な物（ガラス・濾過槽・管）は、カニがその内側にいないときだけ遮る
   * （外からカメラが入り込まない。内側にいるときはカメラを内側に留める範囲で別に制限する）
   */
  viewSolid(x: number, y: number, z: number, region: Region): number {
    const S = this.stand;
    let d = Math.min(S.deck(x, y, z), S.opaqueSolid(x, y, z), this.dyn?.fieldDist?.(x, y, z, undefined, true) ?? Infinity);
    if (x > this.bounds.minX && x < this.bounds.maxX && z > this.bounds.minZ && z < this.bounds.maxZ && y > DECK.top - 0.5) d = Math.min(d, this.substrateDistance(x, y, z, 'live'), this.fixedHardSolid(x, y, z));
    if (region !== 'tank') d = Math.min(d, S.glassSolid(x, y, z));
    if (region !== 'sump') d = Math.min(d, S.acrylicSolid(x, y, z));
    if (region !== 'drain' && region !== 'return') d = Math.min(d, S.pipeWalls(x, y, z));
    return this.tanks?.distance(x, y, z, d, 'view') ?? d;
  }

  /** 水槽灯の格子を焼く時の不透明な距離。住戸は専用の線分判定で別に調べる。 */
  lightSolid(x: number, y: number, z: number): number {
    const S = this.stand;
    const edge = Math.max(this.bounds.minX-x,x-this.bounds.maxX,this.bounds.minZ-z,z-this.bounds.maxZ,DECK.top-.5-y);
    const sand = edge > 2 ? edge : Math.max(edge,this.substrateDistance(x,y,z,'live'));
    const rock = Math.min(this.fixedHardSolid(x,y,z),this.dyn?.fieldDist?.(x,y,z,undefined,true) ?? Infinity);
    return Math.min(sand,rock,S.deck(x,y,z),S.opaqueSolid(x,y,z,false));
  }

  viewNormal(x: number, y: number, z: number, region: Region): [number, number, number] {
    return gradient((a, b, c) => this.viewSolid(a, b, c, region), x, y, z);
  }

  /**
   * カメラ自身が入ってはいけない所（カニの当たり判定 contactSolid とは別）。遮蔽（viewSolid）と同じ物に加えて、
   * 水槽の中を追うときは砂の高さを水槽の外へも延ばす（ガラスの外へ出たカメラが、砂の断面より下へ潜って中が見えなくならない）。
   * 透明な板（ガラス・アクリル）はカメラが通り抜けてよい物として含めない（板の中に留まらないことだけ panelSolid で守る）
   */
  cameraSolid(x: number, y: number, z: number, region: Region): number {
    let d = this.viewSolid(x, y, z, region);
    if (region === 'tank' && (x < this.bounds.minX || x > this.bounds.maxX || z < this.bounds.minZ || z > this.bounds.maxZ)) d = Math.min(d, y - this.groundAt(x, z));
    return d;
  }

  /** 底床は描画と同じ掘削・盛土の版。台の下の空間と配管内は残す。 */
  cameraBed(x:number,y:number,z:number) {
    const b = this.bounds;
    const edge = Math.max(b.minX-x,x-b.maxX,b.minZ-z,z-b.maxZ,b.floorY-y-.18);
    if (edge > .6) return edge;
    return Math.max(edge,this.substrateDistance(x,y,z,'live'));
  }

  cameraTerrain(x:number,y:number,z:number) {
    const d = Math.min(this.stand.apartment.cameraFloor(x,y,z),this.cameraBed(x,y,z));
    return this.tanks?.distance(x,y,z,d,'terrain') ?? d;
  }

  cameraNormal(x: number, y: number, z: number, region: Region): [number, number, number] {
    return gradient((a, b, c) => this.cameraSolid(a, b, c, region), x, y, z);
  }

  /** カメラが通り抜けてよい透明な板（カニが水槽の中ならガラス、濾過槽の中ならアクリル）。無ければ大きな値 */
  panelSolid(x: number, y: number, z: number, region: Region): number {
    if (region === 'tank') return this.stand.glassSolid(x, y, z);
    if (region === 'sump') return this.stand.acrylicSolid(x, y, z);
    return 1e3;
  }

  panelNormal(x: number, y: number, z: number, region: Region): [number, number, number] {
    return gradient((a, b, c) => this.panelSolid(a, b, c, region), x, y, z);
  }

  regionAt(x: number, y: number, z: number): Region {
    if (this.placement) return this.insideTank(x, z) && y >= 0 && y <= this.bounds.topY ? 'tank' : 'room';
    return this.stand.regionAt(x, y, z);
  }

  /** 点のある水の水面の高さ（水の外は −1000、管の中は +1000） */
  waterLevelAt(x: number, y: number, z: number): number {
    if (this.placement) return this.regionAt(x, y, z) === 'tank' ? this.bounds.waterY : -1e3;
    const auxiliary = this.tanks?.at(x, y, z);
    return auxiliary ? auxiliary.placement.origin[1] + auxiliary.world.bounds.waterY : this.stand.waterLevelAt(x, y, z);
  }

  flowAt(x: number, y: number, z: number, out: Flow): Flow {
    if (!this.placement) {
      const auxiliary = this.tanks?.at(x, y, z);
      if (auxiliary) {
        auxiliary.world.flowAt(...auxiliary.toLocal(x, y, z), out);
        [out.vx, out.vy, out.vz] = auxiliary.toWorldVector(out.vx, out.vy, out.vz);
        return out;
      }
      this.stand.flowAt(x, y, z, out);
    } else {
      out.vx = out.vy = out.vz = out.k = 0;
      out.ride = false;
    }
    out.open = false;
    // 水槽の中の局所的な流れ（AquaCurrent：エアレーションの上昇流・滝の着水点。2026-12-04）。管・渦の流れの無い所だけ。
    // open = 開いた水の流れ（CrabController：接地中は脚で踏ん張って弱く受け、縦の流れは宙・水中だけ受ける。体が大きいほど受けにくい）
    if (out.k === 0 && this.currents.anyCurrent() && y < this.bounds.waterY && this.insideTank(x, z)) {
      const c = this.currents.currentAt(x, y, z, this.curTmp);
      if (Math.abs(c[0]) + Math.abs(c[1]) + Math.abs(c[2]) > 0.01) {
        out.vx = c[0];
        out.vy = c[1];
        out.vz = c[2];
        out.k = CURRENT_COUPLE;
        out.open = true;
      }
    }
    return out;
  }

  private readonly curTmp = [0, 0, 0];

  /** 縦の管からの水平の余白（植物・小石を管に重ねない） */
  pipeClear(x: number, z: number): number {
    return this.placement ? Infinity : this.stand.pipeClear(x, z);
  }

  /** contactSolid で真下へ探った最初の上面（水槽の外の床・濾過槽の中でも使える） */
  contactSurfaceBelow(x: number, y: number, z: number): number {
    let py = y;
    for (let i = 0; i < 80; i++) {
      const d = this.contactSolid(x, py, z);
      if (d < 0.01) return py;
      py -= Math.max(d * 0.9, 0.015);
      const bottom = this.placement ? this.bounds.floorY : ROOM.minY;
      if (py < bottom) return bottom;
    }
    return py;
  }

  /** 点が水槽の内側か */
  insideTank(x: number, z: number, margin = 0): boolean {
    return x > this.bounds.minX + margin && x < this.bounds.maxX - margin && z > this.bounds.minZ + margin && z < this.bounds.maxZ - margin;
  }
}

function gradient(f: (x: number, y: number, z: number) => number, x: number, y: number, z: number): [number, number, number] {
  const e = 0.03;
  const gx = f(x + e, y, z) - f(x - e, y, z);
  const gy = f(x, y + e, z) - f(x, y - e, z);
  const gz = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}
