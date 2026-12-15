import { ENCOUNTERS } from './AquaHeritage';
import { habitatAttrs, residents } from './HabitatPlan';
import { apartmentPlan, APARTMENT, METRE, planPoint } from './ApartmentPlan';
import { clamp } from '../core/math';
import { attrOf, clonesOf, editOf, effXf, FIELD, mapPoint, registerField, xfBox, xfMatrix,
  type BoxLike, type FieldAttr, type FieldLayout, type V3 } from './AquaField';
import { HABITATS, HABITAT_LABEL, TANK_FISH, TANK_FISH_NONE, type Habitat } from './AquaPopulation';
import { housePoint, mainTankBounds, mainTankPose, HOUSE_FROM_MAIN, MAIN_DIMENSIONS, MAIN_TANK_FIELD_ID, type TankBounds } from './aquaConst';

export const COMPARISON_TANK = 'comparison';
const idOf = (id: string) => 'tank:' + id;
const BASE_ID = idOf(COMPARISON_TANK);

const defaults = { width: 15.7, depth: 9.7, height: 10, glass: .15, water: 8.7, substrate: 1.2, habitat: 1 };
const dimensions = [
  ['width', '幅（内寸）', 4, 48], ['depth', '奥行き（内寸）', 4, 28], ['height', '高さ（内寸）', 2, 20],
  ['glass', 'ガラス厚', .08, .6], ['water', '水位（底板から）', 0, 19.9], ['substrate', '底床の厚さ', .3, 5],
] as const;
const attrs: FieldAttr[] = [
  ...dimensions.map(([key, label, min, max]) => ({ key, label, min, max, def: defaults[key], kind: 'num' as const, step: .01, unit: 'wu' })),
  { key: 'lampOn', label: '水槽灯', kind: 'bool', def: true },
  { key: 'circulation', label: '循環ポンプの流速', kind: 'num', def: .7, min: 0, max: 2, step: .05, unit: 'wu/秒' },
  { key: 'habitat', label: '飼育環境', kind: 'enum', def: defaults.habitat, options: HABITATS.map((h, i) => [i, HABITAT_LABEL[h]]) },
  ...habitatAttrs,
  // 配布キットの魚を水槽ごとに選ぶ（AquaPopulation.TANK_FISH）。水質が合わない種は出ない。
  // 値は保存済みの配置の番号のまま、一覧では「入れない」を最後に並べる（2026-12-15 に種を後ろへ足したため）
  { key: 'fish', label: '小魚の種', kind: 'enum', def: 0, options: [
    ...TANK_FISH.flatMap((f, i): [number, string][] => i === TANK_FISH_NONE ? [] : [[i, f.label]]),
    [TANK_FISH_NONE, TANK_FISH[TANK_FISH_NONE].label],
  ] },
];
// 主水槽と同じ居室の床に置く。住戸の壁芯が変わっても、比較用の架台が入口をまたがないようにする。
const floor = apartmentPlan().filter(f => f.cat === '床・天井').flatMap(f => f.pieces).find(p =>
  Math.abs(p.y+p.h) < .01 && APARTMENT.tankX >= p.x && APARTMENT.tankX <= p.x+p.w &&
  APARTMENT.tankZ >= p.z && APARTMENT.tankZ <= p.z+p.d);
const halfWidth = (defaults.width/2 + .8) / METRE;
const halfDepth = (defaults.depth/2 + .8) / METRE;
const preferredX = APARTMENT.tankX - 32/METRE, preferredZ = APARTMENT.tankZ - 19/METRE;
const base = housePoint(planPoint(
  floor ? clamp(preferredX, floor.x+halfWidth, floor.x+floor.w-halfWidth) : preferredX,
  9.5/METRE,
  floor ? clamp(preferredZ, floor.z+halfDepth, floor.z+floor.d-halfDepth) : preferredZ,
));

type TankPart = { box: BoxLike; material: 'glass' | 'bottom' | 'stand' | 'frame' | 'fixture' };
export interface TankPlacement {
  id: string;
  label: string;
  origin: V3;
  yaw: number;
  bounds: TankBounds;
  substrate: number;
  habitat: Habitat;
  lampOn: boolean;
  circulation: number;
  /** 小魚の種（TANK_FISH の番号） */
  fish: number;
  land: boolean;
  temperature: number;
  bed: number;
  crop: number;
  souvenir: boolean;
  snail:boolean;
  adults?:number; visitor?:number; visitorAt?:V3;
  nests: { index:number; species:number; at:V3 }[];
}

export function tankBox(t: TankBounds): BoxLike {
  return { min: [t.minX - t.glass, t.floorY - t.glass, t.minZ - t.glass],
    max: [t.maxX + t.glass, t.topY, t.maxZ + t.glass] };
}

/** ガラスの寸法を描画と当たり判定で共有する。 */
export function tankPanels(t: TankBounds): TankPart[] {
  const { minX, maxX, minZ, maxZ, floorY, topY, glass: g } = t;
  const box = (min: V3, max: V3, material: TankPart['material'] = 'glass'): TankPart => ({ box: { min, max }, material });
  return [
    box([minX-g, floorY, minZ-g], [minX, topY, maxZ+g]),
    box([maxX, floorY, minZ-g], [maxX+g, topY, maxZ+g]),
    box([minX, floorY, minZ-g], [maxX, topY, minZ]),
    box([minX, floorY, maxZ], [maxX, topY, maxZ+g]),
    box([minX-g, floorY-g, minZ-g], [maxX+g, floorY, maxZ+g], 'bottom'),
  ];
}

/** 架台・四隅の枠・照明筐体。編集プレビューでもプレイ時と同じ床まで脚を伸ばす。 */
export function tankHardware(b:TankBounds, bottom:number) {
  const panels:TankPart[]=[];
  for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) {
    panels.push({ material: 'stand', box: { min: [x-.27, bottom, z-.27], max: [x+.27, -.15, z+.27] } });
  }
  panels.push({ material: 'stand', box: { min: [b.minX-.6, -b.glass-.35, b.minZ-.6], max: [b.maxX+.6, -b.glass, b.maxZ+.6] } });
  for (const x of [b.minX-b.glass, b.maxX+b.glass]) for (const z of [b.minZ-b.glass, b.maxZ+b.glass]) {
    panels.push({ material: 'frame', box: { min: [x-.12, -b.glass-.1, z-.12], max: [x+.12, b.topY+.1, z+.12] } });
  }
  const lamp={ min: [-1, b.topY, b.minZ] as V3, max: [1, b.topY + .22, b.maxZ] as V3 };
  return {panels,lamp};
}

export const standBottom=(y:number)=>Math.min(-.6,housePoint(planPoint(0,0,0))[1]-y);

function read(layout: FieldLayout, id: string): TankPlacement {
  const a = (k: keyof typeof defaults, min: number, max: number) => {
    const value = attrOf(id, k, defaults[k], layout);
    return Number.isFinite(value) ? clamp(value, min, max) : defaults[k];
  };
  const w = a('width', 4, 48);
  const d = a('depth', 4, 28), h = a('height', 2, 20);
  const xf = effXf(id, layout);
  const land = attrOf<boolean>(id,'land',false,layout) === true;
  const name = attrOf<string>(id,'name','',layout);
  const choice = (key:string, max:number, def=0) => {
    const v = attrOf<number>(id,key,def,layout);
    return Number.isFinite(v) ? clamp(Math.round(v),0,max) : def;
  };
  return {
    id: id.slice(5), label: (typeof name==='string' && name.trim().slice(0,24)) || (id === BASE_ID ? '比較用水槽' : '水槽 ' + id.split('~')[1]),
    land, temperature: Math.max(6,choice('temperature',32,23)), bed:choice('bed',3), crop:choice('crop',4),
    snail:attrOf<boolean>(id,'snail',false,layout)===true,
    souvenir:attrOf<boolean>(id,'souvenir',false,layout)===true,
    adults:choice('adults',3,3),visitor:choice('visitor',ENCOUNTERS.length),visitorAt:attrOf<V3>(id,'visitorAt',[0,0,0],layout),
    nests:[1,2,3].map(index=>{
      const at=attrOf<V3>(id,'nest'+index,[(index-2)*.55,0,0],layout);
      return {index,species:choice('crab'+index,residents.length),at:Array.isArray(at) ? at : [0,0,0] as V3};
    }).filter(n=>n.species),
    origin: base.map((v, k) => v + xf.t[k]) as V3, yaw: (xf.r[1] - mainTankPose(FIELD.layout).r[1]) * Math.PI / 180,
    bounds: { minX: -w/2, maxX: w/2, minZ: -d/2, maxZ: d/2, floorY: 0, topY: h,
      glass: a('glass', .08, .6), waterY: land ? 0 : a('water', 0, h - .1) },
    substrate: a('substrate', .3, Math.min(5, h - .25)),
    lampOn: attrOf(id, 'lampOn', true as boolean, layout),
    circulation: land ? 0 : clamp(attrOf(id, 'circulation', .7 as number, layout), 0, 2),
    habitat: HABITATS[Math.round(a('habitat', 0, HABITATS.length - 1))],
    fish: Math.round(clamp(Number(attrOf(id, 'fish', 0 as number, layout)) || 0, 0, TANK_FISH.length - 1)),
  };
}

export function tankPlacements(layout = FIELD.layout): TankPlacement[] {
  const ids = new Set([BASE_ID, ...clonesOf(BASE_ID, layout).map(c => c.id).filter(id => /^tank:comparison~[1-9][0-9]*$/.test(id))]);
  return [...ids].filter(id => !editOf(id, layout)?.deleted).map(id => read(layout, id));
}

export function registerTankPlacements() {
  const standard = tankBox(read(FIELD.layout, BASE_ID).bounds);
  const box = { min: standard.min.map((v, i) => v + base[i]) as V3, max: standard.max.map((v, i) => v + base[i]) as V3 };
  registerField({
    id: BASE_ID, label: '比較用水槽', kind: 'tank', cat: '別の水槽', adapter: 'static', box, pivot: base,
    ops: { rot: [false, true, false], dup: true, del: true, create: true }, attrs,
    layoutBox: (id, layout) => {
      const tank = read(layout, id);
      return xfBox(tankBox(tank.bounds), xfMatrix({ t: tank.origin, r: [0, tank.yaw * 180 / Math.PI, 0], s: [1, 1, 1] }, [0, 0, 0]));
    },
    note: '幅・奥行き・高さは内寸です。水位と底床の厚さは底板から測ります。',
  });
  registerField({
    id: MAIN_TANK_FIELD_ID, label: 'メイン水槽', kind: 'tank', cat: '別の水槽', adapter: 'static',
    box: tankBox(mainTankBounds()), pivot: [0, 0, 0],
    ops: { rot: [false, true, false] },
    viewTransform: xf => ({ ...xf, t: housePoint(xf.t), r: [0, xf.r[1]-mainTankPose(FIELD.layout).r[1], 0] }),
    editTransform: xf => ({ ...xf, t: mapPoint(HOUSE_FROM_MAIN, ...xf.t), r: [0, xf.r[1]+mainTankPose(FIELD.layout).r[1], 0] }),
    attrs: [...MAIN_DIMENSIONS.map(([key, label, min, max, def, step]): FieldAttr =>
      ({ key, label, min, max, def, step, kind: 'num', unit: 'wu' })),
      { ...attrs.find(a=>a.key==='habitat')!, def: 0 },
    ],
    layoutBox: (_, layout) => {
      const pose = mainTankPose(layout);
      const relative = { ...pose, t: housePoint(pose.t), r: [0, pose.r[1] - mainTankPose(FIELD.layout).r[1], 0] as V3 };
      return xfBox(tankBox(mainTankBounds(layout)), xfMatrix(relative, [0, 0, 0]));
    },
    note: '水槽台・濾過槽と設備も一緒に移動します。内寸は既存の地形が収まる範囲で変更できます。',
  });
}
