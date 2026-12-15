/** 植物の種類（AquaPlants.PLANT_PARAMS・AquaCatch.PLANT_PULL の番号）：しなり方・抜く強さ・ちぎれるか */
const KIND = { tape: 0, stem: 1, fern: 2, broad: 3, fine: 4 } as const;

export interface KitPlantDef {
  id: string;
  label: string;
  feature:string;
  sci: string;
  /** 配布の大きさ（砂の上。幅 × 高さ × 奥行、cm）。配布の README の値 */
  cm: readonly [number, number, number];
  kind: number;
  triangles:number;
  /** 岩・流木に着生する（根元は置いた所の真下の面。砂でも岩でも） */
  epiphyte?: boolean;
  /** 静かな水での葉先の揺れ（世界の長さ。草の高さに対して） */
  sway: number;
  /** 水流でのなびきやすさ（流れの速さに掛ける） */
  drag: number;
}

export const KIT_PLANTS: readonly KitPlantDef[] = [
  { id: 'vallis', feature:'水面に向かって伸びるリボン状の葉。', triangles: 2912, label: 'バリスネリア', sci: 'Vallisneria spiralis 相当', cm: [55, 62, 44], kind: KIND.tape, sway: 0.05, drag: 1.2 },
  { id: 'sword', feature:'株元から剣形の葉が横へ大きく開く。', triangles: 9288, label: 'アマゾンソード', sci: 'Echinodorus grisebachii 相当', cm: [62, 30, 55], kind: KIND.broad, sway: 0.015, drag: 0.35 },
  { id: 'swordUp', feature:'同じアマゾンソードの立ち葉。細い空間にも収まる姿。', triangles: 9396, label: 'アマゾンソード（立つ）', sci: 'Echinodorus grisebachii 相当', cm: [33, 33, 24], kind: KIND.broad, sway: 0.015, drag: 0.35 },
  { id: 'rotala', feature:'細かな葉が茎に沿って並び、先端に赤みが差す。', triangles: 7184, label: 'ロタラ', sci: 'Rotala rotundifolia 相当', cm: [17, 22, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'ludwigia', feature:'深い赤の葉が緑の茂みに映える。', triangles: 5431, label: 'ルドウィジア・ルビン', sci: 'Ludwigia repens × arcuata', cm: [21, 22, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'hygro', feature:'明るい緑の対生葉が段々に重なる。', triangles: 5497, label: 'ハイグロフィラ', sci: 'Hygrophila polysperma 相当', cm: [18, 24, 17], kind: KIND.stem, sway: 0.03, drag: 0.7 },
  { id: 'crypt', feature:'波打った葉が低いロゼットを作る。', triangles: 7350, label: 'クリプトコリネ', sci: 'Cryptocoryne wendtii 相当', cm: [26, 14, 20], kind: KIND.broad, sway: 0.012, drag: 0.3 },
  { id: 'anubias', feature:'短い根茎から丸く厚い葉を出す。', triangles: 2420, label: 'アヌビアス・ナナ', sci: 'Anubias barteri var. nana', cm: [12, 7, 11], kind: KIND.broad, epiphyte: true, sway: 0.006, drag: 0.15 },
  { id: 'fern', feature:'細長く尖った葉が根茎から立ち上がる。', triangles: 9415, label: 'ミクロソリウム', sci: 'Leptochilus pteropus（旧 Microsorum pteropus）', cm: [20, 9, 28], kind: KIND.fern, epiphyte: true, sway: 0.012, drag: 0.3 },
  { id: 'moss', feature:'細い枝が絡み、低い房を作る。', triangles: 4728, label: 'ウィローモス', sci: 'Taxiphyllum barbieri 相当', cm: [14, 2, 15], kind: KIND.fine, epiphyte: true, sway: 0.004, drag: 0.2 },
  { id: 'hair', feature:'細い針のような葉がまとまって立つ。', triangles: 16900, label: 'ショートヘアーグラス', sci: 'Eleocharis acicularis 相当', cm: [14, 8, 14], kind: KIND.fine, sway: 0.012, drag: 0.6 },
  { id: 'hc', feature:'ごく小さな丸い葉が密に並ぶ。', triangles: 26002, label: 'キューバパールグラス', sci: 'Hemianthus callitrichoides', cm: [14, 2, 14], kind: KIND.fine, sway: 0.003, drag: 0.15 },
  { id: 'montecarlo', feature:'丸い葉をつけた茎が横に這う。', triangles: 11892, label: 'ニューラージパールグラス', sci: 'Micranthemum tweediei', cm: [16, 3, 16], kind: KIND.fine, sway: 0.004, drag: 0.2 },
];


export const kitDef = (id?:string) => KIT_PLANTS.find(d=>d.id===id);
export const plantKey = (p:{kind:number;kit?:string}) => p.kit?'kit:'+p.kit:'crop:'+p.kind;

/** 景観と遊びの目安。時間は水槽の成長時計に合わせた相対値。 */
export function care(d:KitPlantDef) {
  if(d.epiphyte)return '岩や流木の上にも着生。弱い光でもゆっくり育つ。';
  if(d.kind===KIND.stem)return '奥に植え、鋏で高さを整える。明るい淡水の砂地を好む。';
  if(d.kind===KIND.fine)return '手前の砂地に間隔をあけて植える。明るい場所で低く茂る。';
  if(d.kind===KIND.tape)return '奥の深い砂地で長い葉が流れになびく。';
  return '淡水の砂地に植える。葉が広がる余白を残す。';
}

export function growthRate(id:string,light:boolean,flow:number) {
  const d=kitDef(id)!;
  const rate=d.epiphyte ? .58 : d.kind===KIND.stem ? 1.22 : d.kind===KIND.fine ? .85 : 1;
  return rate*(light ? 1 : d.epiphyte ? .42 : .10)/(1+Math.max(0,flow-.7)*d.drag);
}
