import { applyLayoutTo, attrOf, registerField, xfBox, xfMatrix, xfSdf, type FieldAttr, type FieldXf } from './AquaField';
import type { FractureMaterial, FractureShape, FractureSystem } from './AquaFracture';
import type { V3 } from './AquaGrab';
import { RACK } from './AquariumStand';

export const FOAM_TUNE = { density: 0.52, displacement: 1.65, strength: 4.2, minSize: 0.34, maxPieces: 7 };
const ID = 'foam:packing';
const NAME = '機器の梱包用発泡スチロール';
const ORIGIN: V3 = [4.68, RACK.top + 0.168, -13.62];
const LOCAL_BOX: { min: V3; max: V3 } = { min: [-1.24, -0.16, -0.77], max: [1.24, 0.21, 0.77] };
const ZERO: V3 = [0, 0, 0];
const YAW: FieldXf = { t: ZERO, r: [0, -13, 0], s: [1, 1, 1] };

function roundBox(x: number, y: number, z: number, a: number, b: number, c: number, r: number) {
  const dx = Math.abs(x) - a + r, dy = Math.abs(y) - b + r, dz = Math.abs(z) - c + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0) - r;
}

/** 成形された機器用トレー。薄い底、厚い四隅、機器と配線を通す深さの違う凹み。 */
function packing(x: number, y: number, z: number) {
  const tray = roundBox(x, y, z, 1.24, 0.16, 0.77, 0.062);
  const corner = roundBox(Math.abs(x) - 0.97, y - 0.105, Math.abs(z) - 0.55, 0.24, 0.105, 0.195, 0.055);
  const device = roundBox(x + 0.1, y - 0.184, z - 0.065, 0.88, 0.246, 0.465, 0.085);
  const shoulder = roundBox(x + 0.11, y - 0.225, z - 0.065, 1.03, 0.142, 0.525, 0.048);
  const cable = roundBox(x - 0.87, y - 0.117, z + 0.13, 0.43, 0.115, 0.125, 0.048);
  const finger = roundBox(x + 0.33, y - 0.163, z - 0.63, 0.224, 0.153, 0.23, 0.062);
  return Math.max(Math.min(tray, corner), -Math.min(device, shoulder, cable, finger));
}

const angled = xfSdf(packing, YAW, ZERO);
const angledBox = xfBox(LOCAL_BOX, xfMatrix(YAW, ZERO));
const baseBox = xfBox(angledBox, xfMatrix({ ...YAW, t: ORIGIN, r: ZERO }, ZERO));

const keys = Object.keys(FOAM_TUNE) as (keyof typeof FOAM_TUNE)[];
const attrs: FieldAttr[] = keys.map(key => ({ key, kind: key === 'maxPieces' ? 'int' : 'num', param: `foam.${key}`, apply: 'rebuild' }));

export function addPackingFoam(fractures: FractureSystem) {
  const items: { fid?: string; shape?: FractureShape }[] = [{}];
  applyLayoutTo(items, () => ID, (_, id) => registerField({
    id, label: NAME, kind: 'prop', cat: '裏の棚', adapter: 'static', parent: 'group:rack',
    box: baseBox, pivot: ORIGIN, sd: (x, y, z) => angled(x - ORIGIN[0], y - ORIGIN[1], z - ORIGIN[2]), attrs,
    ops: { rot: [true, true, true], scale: [true, true, true], dup: true, del: true },
    note: '初期の板を編集します。遊んでできた破片はゲームのセーブに記録されます。',
  }), (_, xf, id) => {
    const low = { density: 0.1, displacement: 0.25, strength: 1, minSize: 0.12, maxPieces: 2 };
    const high = { density: 3, displacement: 5, strength: 14, minSize: 0.75, maxPieces: 12 };
    const value = (key: keyof typeof FOAM_TUNE) => Math.max(low[key], Math.min(high[key], attrOf(id, key, FOAM_TUNE[key])));
    const material: FractureMaterial = {
      surface: 'foam', friction: 0.68, density: () => value('density'), displacement: () => value('displacement'),
      strength: () => value('strength'), minSize: () => value('minSize'), maxPieces: () => Math.round(value('maxPieces')),
      color(x, y, z, fresh) {
        const grain = Math.sin(x * 92 + y * 26) * Math.sin(y * 97 + z * 39) * Math.sin(z * 82 + x * 29);
        const light = 241 + (fresh ? 8 : 0) + grain * (fresh ? 15 : 9);
        return [light, light - 2, light - 8];
      },
    };
    const local = { ...xf, t: ZERO };
    const origin = ORIGIN.map((v, i) => v + xf.t[i]) as V3;
    return { shape: { id, name: NAME, origin, box: xfBox(angledBox, xfMatrix(local, ZERO)), sd: xfSdf(angled, local, ZERO),
      signature: `eps1:${[...xf.r, ...xf.s].map(v => v.toFixed(5)).join(',')}`, material } };
  });
  return items.flatMap(({ shape }) => {
    const piece = fractures.add(shape!);
    return piece ? [piece] : [];
  });
}
