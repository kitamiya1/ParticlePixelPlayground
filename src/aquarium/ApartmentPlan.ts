import { WORLD_PER_MM } from './AquaCreatureSize';

// 原図と同じ上から下へ +z、左から右へ +x。寸法は m。水槽だけは既存の世界座標を保持する。
export const METRE = WORLD_PER_MM * 1000;
export const APARTMENT = { width: 8.5, depth: 6.8, balcony: 1.05, height: 2.4, tankX: 5.55, tankZ: 1.22, floor: -12 };
export function planPoint(x: number, y: number, z: number): [number, number, number] {
  return [(x - APARTMENT.tankX) * METRE, APARTMENT.floor + y * METRE, (z - APARTMENT.tankZ) * METRE];
}
export const PAINT = {
  plaster: '#ded6c5', oak: '#b78f68', trim: '#887362', tile: '#b5b9b3', concrete: '#989a91',
  metal: '#606a69', glass: '#99c8cc', porcelain: '#e3e6dc', linen: '#729093', pillow: '#eadfc4',
  soil: '#997756', leaf: '#84946a', screen: '#34494e', water: '#649ca4', case: '#a99277',
};
type Finish = keyof typeof PAINT;
// x, z は左奥、y は下面。遠景で省ける小部品だけ detail を立てる。
export interface Piece { x: number; z: number; y: number; w: number; d: number; h: number; finish: Finish; detail?: boolean; rise?: 'x' | 'z' | '-z' }
export interface Fixture {
  id: string;
  label: string;
  cat: string;
  pieces: Piece[];
  climb?: boolean;
  parent?: string;
  lighting?: { room: string; name: string; kind: 'lamp' | 'switch' | 'remote'; dir?: 1 | -1 };
}
const WET_WALL = { toiletX: 4.55, bathZ: 5.73 };
const FLOOR_ROOMS: Record<string, string> = {
  'home:bedFloor': 'bed', 'home:livingFloor': 'living', 'home:entryFloor': 'entry', 'home:hallFloor': 'hall',
  'home:fishFloor': 'fish', 'home:wetFloor': 'wet', 'home:animalFloor': 'animal', 'home:balconyFloor': 'balcony',
};
export const ROOM_NAMES: Record<string, string> = {
  bed: '寝室', living: 'LDK', entry: '玄関', hall: '廊下', fish: '水槽部屋', animal: '爬虫類室',
  wash: '洗面所', bath: '浴室', toilet: 'トイレ', balcony: 'ベランダ',
};

/** 間取りの床から部屋を判定する。水槽を含む室内の高さを対象にする。 */
export function apartmentRoomLocator(plan: readonly Fixture[]) {
  const floors = plan.filter(fixture => FLOOR_ROOMS[fixture.id]);
  return (x: number, y: number, z: number): string | undefined => {
    const px = x / METRE + APARTMENT.tankX, pz = z / METRE + APARTMENT.tankZ;
    for (const fixture of floors) {
      const p = fixture.pieces[0];
      if (px < p.x || px >= p.x + p.w || pz < p.z || pz >= p.z + p.d || y < APARTMENT.floor + (p.y + p.h) * METRE - 0.1
        || y > APARTMENT.floor + APARTMENT.height * METRE) continue;
      const room = FLOOR_ROOMS[fixture.id];
      if (room !== 'wet') return room;
      if (pz >= WET_WALL.bathZ) return 'bath';
      return px >= WET_WALL.toiletX ? 'toilet' : 'wash';
    }
  };
}
function piece(x: number, z: number, y: number, w: number, d: number, h: number, finish: Finish, detail = false): Piece {
  return { x, z, y, w, d, h, finish, detail };
}
export function apartmentPlan(): Fixture[] {
  const entries: Fixture[] = [];
  let cat = '床・天井';
  const add = (id: string, label: string, ...pieces: Piece[]) => entries.push({ id: 'home:' + id, label, cat, pieces });
  const slab = (id: string, label: string, x: number, z: number, w: number, d: number, top: number, finish: Finish) =>
    add(id, label, piece(x, z, top - 0.14, w, d, 0.14, finish));
  slab('bedFloor', '寝室の床', 0, 0, 3.45, 3.5, 0, 'oak');
  slab('livingFloor', 'LDKの床', 3.45, 0, 5.05, 3.5, 0, 'oak');
  slab('entryFloor', '玄関のたたき', 0, 3.5, 1.05, 1, -0.09, 'tile');
  slab('hallFloor', '廊下・上がり框', 1.05, 3.5, 7.45, 1, 0, 'oak');
  slab('fishFloor', '水槽部屋の床', 0, 4.5, 3.05, 2.3, 0, 'oak');
  slab('wetFloor', '水回りの床', 3.05, 4.5, 2.45, 2.3, 0, 'tile');
  slab('animalFloor', '爬虫類室の床', 5.5, 4.5, 3, 2.3, 0, 'oak');
  slab('balconyFloor', 'ベランダの防水床', 0, -1.05, 8.5, 1.05, -0.035, 'concrete');
  slab('ceiling', '住戸の天井', 0, 0, 8.5, 6.8, APARTMENT.height + 0.14, 'plaster');

  cat = '壁・建具';
  // 水平方向と奥行き方向の壁。開口の左右・腰壁・まぐさを同じ建築部位として扱う。
  function wall(id: string, label: string, alongX: boolean, fixed: number, start: number, end: number,
    openings: [number, number, number, number][] = [], thickness = 0.10) {
    const pieces: Piece[] = [];
    const run = (from: number, to: number, low: number, high: number) => {
      if (to <= from || high <= low) return;
      pieces.push(alongX ? piece(from, fixed - thickness / 2, low, to - from, thickness, high - low, 'plaster')
        : piece(fixed - thickness / 2, from, low, thickness, to - from, high - low, 'plaster'));
    };
    let left = start;
    for (const [a, b, low, high] of openings) {
      run(left, a, -0.10, 2.4); run(a, b, -0.10, low); run(a, b, high, 2.4);
      left = b;
    }
    run(left, end, -0.10, 2.4);
    add(id, label, ...pieces);
  }
  wall('balconyWall', '掃き出し窓の外壁', true, 0, 0, 8.5, [[1.5, 3.1, 0.012, 2], [6.35, 7.95, 0.012, 2]], 0.14);
  wall('entryWall', '玄関側の外壁', false, 0, 0, 6.8, [[3.57, 4.43, -0.09, 2]], 0.14);
  wall('eastWall', '台所側の外壁', false, 8.5, 0, 6.8, [], 0.14);
  wall('southWall', '飼育室の窓付き外壁', true, 6.8, 0, 8.5, [[1.4, 2.6, 0.95, 1.95], [6.25, 7.45, 0.95, 1.95]], 0.14);
  wall('bedParty', '寝室とLDKの壁', false, 3.45, 0.07, 3.45);
  wall('upperHall', '廊下と寝室・LDKの壁', true, 3.5, 0.07, 8.43, [[2.35, 3.17, 0, 2], [3.75, 4.65, 0, 2]]);
  wall('lowerHall', '廊下と飼育室・水回りの壁', true, 4.5, 0.07, 8.43,
    [[1.76, 2.58, 0, 2], [3.26, 4.01, 0, 2], [4.69, 5.37, 0, 2], [5.87, 6.69, 0, 2]]);
  wall('wetWest', '水槽部屋と洗面室の壁', false, 3.05, 4.55, 6.73);
  wall('wetEast', 'トイレと爬虫類室の壁', false, 5.5, 4.55, 6.73);
  wall('wcWall', 'トイレの間仕切り', false, WET_WALL.toiletX, 4.55, 5.68);
  wall('bathWall', '浴室の間仕切り', true, WET_WALL.bathZ, 3.10, 5.45, [[3.77, 4.47, 0.002, 1.95]]);
  for (const [id, label, x, z, w] of [
    ['bedDoor', '寝室の引戸', 1.50, 3.42, 0.83], ['livingDoor', 'LDKの引戸', 4.67, 3.42, 0.92],
    ['fishDoor', '水槽部屋の引戸', 0.92, 4.57, 0.83], ['washDoor', '洗面室の引戸', 4.02, 4.42, 0.76],
    ['animalDoor', '爬虫類室の引戸', 6.71, 4.57, 0.84], ['bathDoor', '浴室の引戸', 4.48, 5.80, 0.74],
  ] as const) add(id, label, piece(x, z, 0.015, w, 0.035, 1.96, 'trim'));
  add('wcDoor', 'トイレの開き戸（開）', piece(5.33, 4.57, 0.015, 0.035, 0.66, 1.95, 'trim'));
  add('frontDoor', '玄関扉（閉）', piece(-0.025, 3.57, -0.09, 0.05, 0.86, 2.09, 'metal'),
    piece(0.025, 4.27, 0.85, 0.055, 0.105, 0.025, 'trim', true));
  for (const [id, label, x, z, w, y, h, sliding] of [
    ['bedSash', '寝室の掃き出しサッシ', 1.5, 0, 1.6, 0.012, 1.988, true],
    ['livingSash', 'LDKの掃き出しサッシ', 6.35, 0, 1.6, 0.012, 1.988, true],
    ['fishWindow', '水槽部屋の腰窓', 1.4, 6.8, 1.2, 0.95, 1, false],
    ['animalWindow', '爬虫類室の腰窓', 6.25, 6.8, 1.2, 0.95, 1, false],
  ] as const) {
    const pane = sliding ? w / 2 : w;
    add(id, label, piece(x, z-0.017, y, pane, 0.034, h, 'glass'), piece(x, z-0.025, y, pane, 0.05, 0.016, 'metal'),
      piece(x, z-0.025, y+h-0.034, w, 0.05, 0.034, 'metal'), piece(x+pane-0.03, z-0.025, y, 0.03, 0.05, h, 'metal', true));
  }
  for (const [id, x] of [['bed', 2.30], ['living', 7.15]] as const) {
    // 開いた半分はレールを埋め込み、水切りの傾斜で室内外の床高をつなぐ。
    add(id+'Sill', '掃き出し窓の水切り（'+(id==='bed'?'寝室':'LDK')+'）',
      { ...piece(x, -0.27, -0.035, 0.80, 0.202, 0.047, 'metal'), rise:'z' },
      { ...piece(x, 0.068, 0, 0.80, 0.085, 0.012, 'metal'), rise:'-z' });
  }
  add('entryRamp', '玄関の飼育用品用台車スロープ',
    { ...piece(0.59, 3.90, -0.09, 0.46, 0.44, 0.09, 'trim'), rise:'x' });
  add('guard', 'ベランダの腰壁と笠木', piece(0, -1.05, -0.035, 8.5, 0.10, 1.1, 'concrete'),
    piece(0, -1.05, -0.035, 0.10, 1.05, 1.1, 'concrete'), piece(8.4, -1.05, -0.035, 0.10, 1.05, 1.1, 'concrete'),
    piece(0, -1.06, 1.065, 8.5, 0.12, 0.035, 'metal'));
  cat = '寝室・PC';
  add('bed', 'シングルベッド', piece(0.18, 0.30, 0, 0.98, 1.98, 0.25, 'trim'), piece(0.16, 0.28, 0.25, 1.02, 2.02, 0.15, 'linen'),
    piece(0.29, 0.36, 0.40, 0.74, 0.33, 0.095, 'pillow', true), piece(0.16, 0.26, 0, 1.02, 0.06, 0.72, 'oak'));
  function table(id: string, label: string, x: number, z: number, w: number, d: number, h: number, finish: Finish) {
    const parts = [piece(x, z, h-0.055, w, d, 0.055, finish)];
    for (const dx of [0.035, w-0.085]) for (const dz of [0.035, d-0.085]) parts.push(piece(x+dx, z+dz, 0, 0.05, 0.05, h-0.055, 'trim'));
    add(id, label, ...parts);
  }
  table('desk', 'PCデスク', 1.76, 1.55, 1.38, 0.65, 0.72, 'oak');
  add('computer', '液晶モニター・キーボード', piece(2.09, 1.62, 0.72, 0.38, 0.18, 0.04, 'metal'),
    piece(2.24, 1.66, 0.76, 0.08, 0.05, 0.15, 'metal'), piece(1.98, 1.64, 0.88, 0.62, 0.055, 0.36, 'screen'),
    piece(2.01, 1.97, 0.72, 0.46, 0.15, 0.022, 'metal', true));
  function chair(id: string, label: string, x: number, z: number, back: boolean) {
    add(id, label, piece(x+0.16, z+0.14, 0, 0.14, 0.15, 0.41, 'trim'), piece(x, z, 0.41, 0.46, 0.42, 0.06, 'linen'),
      piece(x, z+(back ? 0.36 : 0), 0.47, 0.46, 0.06, 0.37, 'linen'));
  }
  chair('deskChair', 'デスクチェア', 2.24, 2.36, true);
  add('wardrobe', '衣類収納', piece(0.20, 2.77, 0, 1.04, 0.56, 1.86, 'case'));
  cat = 'LDK・キッチン';
  add('sofa', '二人掛けソファ', piece(3.57, 1.46, 0, 0.62, 1.38, 0.33, 'trim'), piece(3.58, 1.45, 0.33, 0.62, 1.40, 0.13, 'linen'),
    piece(3.56, 1.45, 0.46, 0.12, 1.40, 0.36, 'linen'), piece(3.68, 1.45, 0.46, 0.50, 0.09, 0.13, 'linen'), piece(3.68, 2.76, 0.46, 0.50, 0.09, 0.13, 'linen'));
  table('dining', '二人掛け食卓', 6.34, 2.34, 1.00, 0.64, 0.71, 'oak');
  chair('diningChair', '食卓の椅子', 6.59, 2.98, true);
  add('bench', '食卓のベンチ', piece(6.39, 1.96, 0.38, 0.88, 0.33, 0.065, 'linen'), piece(6.42, 1.98, 0, 0.085, 0.28, 0.38, 'trim'), piece(7.15, 1.98, 0, 0.085, 0.28, 0.38, 'trim'));
  add('kitchen', '流し台・コンロ', piece(7.83, 1.18, 0, 0.60, 1.68, 0.83, 'case'), piece(7.81, 1.17, 0.83, 0.62, 1.7, 0.035, 'porcelain'),
    piece(7.90, 1.28, 0.865, 0.43, 0.52, 0.013, 'metal'), piece(8.29, 1.38, 0.87, 0.035, 0.05, 0.23, 'metal', true),
    piece(7.90, 2.15, 0.865, 0.43, 0.55, 0.025, 'screen'));
  add('fridge', '冷蔵庫', piece(7.83, 2.89, 0, 0.60, 0.53, 1.68, 'porcelain'));
  cat = '水槽部屋・爬虫類室';
  function rack(id: string, label: string, x: number, z: number, w: number, d: number, substrate: Finish) {
    const p: Piece[] = [];
    for (const dx of [0, w-0.04]) for (const dz of [0, d-0.04]) p.push(piece(x+dx, z+dz, 0, 0.04, 0.04, 1.57, 'metal'));
    for (const y of [0.15, 0.89, 1.54]) p.push(piece(x, z, y, w, d, 0.04, 'trim'));
    for (const y of [0.19, 0.93]) {
      p.push(piece(x+0.08, z+0.04, y, w-0.16, d-0.08, 0.035, 'metal'), piece(x+0.09, z+0.06, y+0.035, w-0.18, d-0.12, 0.27, substrate),
        piece(x+0.075, z+0.04, y+0.30, w-0.15, d-0.08, 0.035, 'metal'));
    }
    add(id, label, ...p);
  }
  rack('fishRack', '小型水槽の二段ラック', 0.20, 4.82, 1.25, 0.48, 'water');
  rack('growRack', '育成水槽ラック', 0.20, 6.10, 1.02, 0.46, 'water');
  add('serviceCabinet', '水換え用品収納', piece(2.40, 5.65, 0, 0.51, 1.01, 0.78, 'case'));
  rack('terrarium', '爬虫類ケージラック', 7.04, 5.10, 1.22, 0.54, 'leaf');
  rack('insects', '昆虫ケースラック', 5.70, 6.12, 1.04, 0.44, 'soil');
  add('store', '飼育用品の戸棚', piece(7.46, 6.17, 0, 0.81, 0.46, 1.65, 'case'));
  cat = '水回り・玄関';
  add('shoeCabinet', '玄関の下足入れ', piece(0.17, 3.56, -0.09, 0.68, 0.24, 0.86, 'case'));
  add('linenCabinet', '廊下のリネン収納', piece(7.94, 3.58, 0, 0.47, 0.80, 1.83, 'case'));
  add('vanity', '洗面台', piece(3.96, 4.59, 0, 0.45, 0.58, 0.77, 'case'), piece(3.95, 4.58, 0.77, 0.48, 0.60, 0.07, 'porcelain'),
    piece(3.98, 4.60, 1.07, 0.42, 0.035, 0.61, 'glass'));
  add('washer', '縦型洗濯機', piece(3.14, 5.11, 0, 0.49, 0.55, 0.88, 'porcelain'), piece(3.17, 5.15, 0.88, 0.43, 0.44, 0.025, 'metal'));
  add('wc', '洋式トイレ', piece(4.82, 5.23, 0, 0.39, 0.39, 0.38, 'porcelain'), piece(4.78, 5.07, 0.38, 0.47, 0.55, 0.065, 'porcelain'),
    piece(4.80, 5.52, 0.43, 0.44, 0.15, 0.37, 'porcelain'));
  add('bath', '浴槽', piece(4.21, 5.91, 0, 1.17, 0.74, 0.15, 'tile'), piece(4.21, 5.91, 0.15, 1.17, 0.07, 0.40, 'porcelain'),
    piece(4.21, 6.58, 0.15, 1.17, 0.07, 0.40, 'porcelain'), piece(4.21, 5.98, 0.15, 0.07, 0.60, 0.40, 'porcelain'),
    piece(5.31, 5.98, 0.15, 0.07, 0.60, 0.40, 'porcelain'));
  return entries;
}
