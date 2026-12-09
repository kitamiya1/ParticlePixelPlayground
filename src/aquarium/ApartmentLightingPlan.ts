import { APARTMENT, type Fixture, type Piece } from './ApartmentPlan';

interface RoomCircuit {
  id: string;
  label: string;
  lamp: [number, number]; // 平面上の器具中心
  switch: [number, number, 1 | -1]; // 壁面の x, z、室内を向く z の符号
}

/** 原図の確認中は両方の間取りで器具をドア脇に置く。回路の ID は移設しても維持する。 */
function circuits(fixtures: Fixture[]): RoomCircuit[] {
  const traced = fixtures.some(f => f.id === 'home:southEastFloor');
  if (traced) return [
    { id: 'bed', label: '寝室', lamp: [1.65, 1.34], switch: [1.57, 2.505, -1] },
    { id: 'living', label: 'LDK', lamp: [6.52, 1.85], switch: [6.10, 3.355, -1] },
    { id: 'entry', label: '玄関', lamp: [1.26, 2.98], switch: [1.30, 3.355, -1] },
    { id: 'hall', label: '廊下', lamp: [3.12, 2.98], switch: [2.69, 2.595, 1] },
    { id: 'fish', label: '南西居室', lamp: [2.55, 4.66], switch: [2.66, 3.445, 1] },
    { id: 'animal', label: '飼育室', lamp: [8.12, 4.74], switch: [8.70, 3.445, 1] },
    { id: 'wash', label: '洗面所', lamp: [5.30, 3.82], switch: [4.93, 3.445, 1] },
    { id: 'bath', label: '浴室', lamp: [5.16, 5.13], switch: [4.91, 4.205, -1] },
  ];
  return [
    { id: 'bed', label: '寝室', lamp: [1.67, 1.61], switch: [3.29, 3.45, -1] },
    { id: 'living', label: 'LDK', lamp: [6.27, 1.85], switch: [3.59, 3.45, -1] },
    { id: 'entry', label: '玄関', lamp: [.62, 4.00], switch: [.95, 3.55, 1] },
    { id: 'hall', label: '廊下', lamp: [4.62, 4.01], switch: [3.53, 3.55, 1] },
    { id: 'fish', label: '水槽部屋', lamp: [1.56, 5.76], switch: [2.73, 4.55, 1] },
    { id: 'animal', label: '爬虫類室', lamp: [6.85, 5.72], switch: [5.72, 4.55, 1] },
    { id: 'wash', label: '洗面所', lamp: [3.77, 5.12], switch: [3.14, 4.55, 1] },
    { id: 'bath', label: '浴室', lamp: [4.26, 6.25], switch: [3.60, 5.68, -1] },
    { id: 'toilet', label: 'トイレ', lamp: [5.00, 5.10], switch: [5.45, 4.45, -1] },
  ];
}

export const SWITCH_HEIGHT = 1.15;
export const SWITCH_DEPTH = .012;
export const LAMP_HEIGHT = APARTMENT.height - .095;

export function apartmentLightingFixtures(fixtures: Fixture[]): Fixture[] {
  const bed = fixtures.find(f => f.id === 'home:bed')?.pieces[0];
  return circuits(fixtures).flatMap(room => {
    const [lx, lz] = room.lamp, [sx, sz, dir] = room.switch;
    const small = ['wash', 'bath', 'hall', 'entry', 'toilet'].includes(room.id);
    const w = small ? .24 : .52, d = small ? .21 : .43;
    const lamp: Piece = { x: lx-w/2, z: lz-d/2, y: LAMP_HEIGHT, w, d, h: .095, finish: 'porcelain' };
    const fixture: Fixture = { id: 'home:lamp-' + room.id, label: room.label + 'の蛍光灯', cat: '設備', pieces: [lamp], lighting: { room: room.id, name: room.label, kind: 'lamp' } };
    if (room.id === 'bed' && bed) {
      const x = bed.w < bed.d ? bed.x+bed.w+.08 : bed.x+.08;
      const z = bed.w < bed.d ? bed.z : bed.z+bed.d+.08;
      const top = .36;
      return [fixture, {
        id: 'home:bedside', label: 'ベッド脇の木製サイドテーブル', cat: '寝室・収納', climb: true,
        pieces: [{ x, z, y: 0, w: .34, d: .34, h: top, finish: 'oak' }],
      }, {
        id: 'home:remote-bed', label: '寝室の照明リモコン', cat: '設備', parent: 'home:bedside', climb: true,
        pieces: [
          { x: x+.146, z: z+.350, y: .195, w: .047, d: .014, h: .135, finish: 'porcelain' },
          { x: x+.140, z: z+.340, y: .185, w: .059, d: .032, h: .044, finish: 'trim' },
        ],
        lighting: { room: room.id, name: room.label, kind: 'remote' },
      }];
    }
    const trimDepth = .018;
    const front = sz + dir * trimDepth;
    const plate: Piece = {
      x: sx-.035, z: front + (dir === 1 ? 0 : -SWITCH_DEPTH), y: SWITCH_HEIGHT-.060,
      w: .070, d: SWITCH_DEPTH, h: .120, finish: 'porcelain',
    };
    // 木の化粧枠を登ってスイッチに届く。
    const trim: Piece = {
      x: sx-.044, z: sz + (dir === 1 ? 0 : -trimDepth), y: 0,
      w: .088, d: trimDepth, h: 2, finish: 'trim',
    };
    return [
      fixture,
      { id: 'home:switch-' + room.id, label: room.label + 'の壁スイッチ', cat: '設備', parent: 'home:switchTrim-' + room.id, pieces: [plate], climb: true, lighting: { room: room.id, name: room.label, kind: 'switch', dir } },
      { id: 'home:switchTrim-' + room.id, label: room.label + 'のスイッチの木縁', cat: '壁・建具', pieces: [trim], climb: true },
    ];
  });
}
