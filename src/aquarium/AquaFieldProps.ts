// 自作の置き物（静的な距離関数の物）の共通アダプター（2026-12-04。登録方法：docs/aquarium/field-editor/registry.md）。
// defineFieldProp で「形（距離関数と外接箱）・色・固有属性・できる操作」を 1 回定義すると、
// - 組み立て：AquaStand が配置データ（移動・回転・拡大・削除・複製・固有属性）をかけて当たり判定（opaqueSolid）に入れ、
//   AquariumStandBuild が同じ距離関数から三角形を作る（見た目と当たり判定が一致する）
// - フィールドエディター：共通の登録（registerField）から一覧・ギズモ・数値・属性の入力欄・JSON がそのまま使える
// エディター本体・保存の形式・描画の処理は変えずに、新しい物を足せる。
// Three.js に依存しない（AquariumStand から呼ぶので AquariumStand を import しない：循環を避ける）。

import type { Sdf } from '../visual/sdf/sdf';
import { MeshBuilder, surfaceNets } from '../render/pixelmesh/MeshBuild';
import type { FieldBodyPhysics } from './AquariumWorld';
import { hiddenField, boxCenter, type FieldLayout, clonesOf, editOf, effXf, IDENT, pivotOf, attrOf, registerField, xfBox, xfMatrix, xfSdf, type BoxLike, type FieldEntry, type FieldAttr, type FieldAttrValue, type FieldOps, type FieldXf, type V3 } from './AquaField';
import type { FieldJoint } from './AquaJoint';

interface MaterialModel { id:string; origin:V3; joint:Float64Array; mm:number }

export interface FieldPropShape {
  articulate?:(xf:FieldXf,pivot:V3)=>FieldJoint;
  model?:MaterialModel;
  /** 標準の外接箱 */
  box: BoxLike;
  /** 当たり判定と見た目の形（標準の座標） */
  sd: Sdf;
  /** 色（0xRRGGBB） */
  color: number;
  /** 当たり判定を持つか（false = 見た目だけ） */
  solid?: boolean;
  /** 登攀でき、鋏で保持できる固定面の名前。 */
  gripName?: string;
  /** 開度などの属性を適用した後の接続点。 */
  anchors?: Record<string,V3>;
  /** 粗い表面では接地中の横滑りを抑える。 */
  highFriction?: boolean;
  /** 部品ごとに色や解像度を持つ模型は、同じ形を個別に描く。 */
  draw?: (mb: MeshBuilder, xf: FieldXf, pivot: V3) => void;
  physics?: FieldBodyPhysics;
}

export interface FieldPropDef {
  catalogOnly?: boolean;
  /** 安定した ID（`prop:名前`） */
  id: string;
  label: string;
  /** 一覧の分類（省略 = 置き物） */
  cat?: string;
  attrs?: FieldAttr[];
  /** 形状生成のためだけに保存し、手入力させない属性の型と初期値。 */
  shapeDefaults?: Record<string,FieldAttrValue>;
  /** できる操作（省略 = 移動・回転・拡大・複製・削除） */
  ops?: FieldOps;
  parent?: string;
  /** 扉を開いて外接箱が広がっても本体の回転中心を固定できる。 */
  pivot?: V3;
  anchors?: Record<string, V3>;
  note?: string;
  /** 形。a(key) = 固有属性の値（配置データ → 無ければ標準。「反映してプレイ」の値） */
  shape(a: (key: string) => FieldAttrValue): FieldPropShape;
  /** 置くかどうか（省略 = 置く） */
  when?: () => boolean;
}

/** 組み立て済みの置き物（配置データをかけた後） */
export interface FieldPropInst {
  joint?:FieldJoint;
  model?:MaterialModel & { placement:Float64Array };
  fid: string;
  box: { min: V3; max: V3 };
  sd: Sdf;
  color: number;
  solid: boolean;
  gripName?: string;
  highFriction?: boolean;
  draw?: (mb: MeshBuilder) => void;
  physics?: FieldBodyPhysics;
}

export const FIELD_PROP_DEFS: FieldPropDef[] = [];

export function defineFieldProp(d: FieldPropDef) {
  FIELD_PROP_DEFS.push(d);
}

/** 属性変更・新規配置では編集中の一個だけを作り直す。 */
function shapeFor(d:FieldPropDef,id:string,layout?:FieldLayout){
  return d.shape(key=>attrOf(id,key,d.attrs?.find(q=>q.key===key)?.def??d.shapeDefaults?.[key]??0,layout));
}

function variant(d:FieldPropDef, id:string, layout:FieldLayout) {
  const shape = shapeFor(d,id,layout);
  const {box, sd, color, draw} = shape;
  return {box, sd, noContact:shape.solid===false, preview:() => {
    const mb = new MeshBuilder();
    if (draw) draw(mb,IDENT,d.pivot ?? boxCenter(box));
    else {
      const size=Math.max(...box.max.map((n,i)=>n-box.min[i]));
      surfaceNets(sd,{ min:box.min.map(n=>n-.08) as V3, max:box.max.map(n=>n+.08) as V3 },
        Math.min(.2,Math.max(.04,size/40)),mb,(x,y,z,nx,ny,nz)=>{
          const channel=(shift:number)=>Math.round(((color>>shift)&255)*(.88+.12*ny));
          return mb.vertex(x,y,z,nx,ny,nz,channel(16),channel(8),channel(0),.7,.15);
        });
    }
    return mb.finish();
  }};
}

/** 置き物を組み立てる（AquaStand.applyField から 1 回） */
export function buildFieldProps(): FieldPropInst[] {
  const out: FieldPropInst[] = [];
  for (const d of FIELD_PROP_DEFS) {
    if (d.when && !d.when()) continue;
    // 可動部の姿勢・接触形状・登攀設定は複製ごとに独立して組み立てる。
    for (const id of [d.id, ...clonesOf(d.id).map(c => c.id)]) {
      const s = shapeFor(d,id);
      const catalogOnly = id === d.id && d.catalogOnly;
      const { draw, physics } = s;
      const entry: FieldEntry = registerField({
        id, src: id === d.id ? undefined : d.id, label: id === d.id ? d.label : d.label+'（複製 '+id.split('~')[1]+'）',
        kind: 'prop', cat: d.cat ?? '置き物', adapter: 'static', box: s.box, sd: s.sd, attrs: d.attrs,
        parent: d.parent, pivot: d.pivot, anchors: s.anchors ?? d.anchors, note: d.note, catalogOnly, noContact: s.solid === false,
        variant:(id,l)=>variant(d,id,l),
        preview: draw && (() => {
          const mb = new MeshBuilder();
          draw(mb, IDENT, pivotOf(entry));
          return mb.finish();
        }),
        ops: d.ops ?? { rot: [true, true, true], scale: [true, true, true], create: true, dup: true, del: true },
      });
      if (catalogOnly || editOf(id)?.deleted || hiddenField(id)) continue;
      const pivot = pivotOf(entry), x = effXf(id);
      if (physics && !draw) throw new Error('可動の置き物に描画定義がありません '+id);
      const joint=s.articulate?.(x,pivot);
      if(joint){
        entry.liveBox=()=>joint.box;
        entry.jointBounds=()=>joint.localBox;
      }
      out.push({ fid: id, joint, model:s.model && {...s.model,placement:xfMatrix(x,pivot)}, box: joint?.box ?? xfBox(s.box, xfMatrix(x, pivot)), sd: xfSdf(s.sd, x, pivot), color: s.color, gripName: s.gripName, highFriction: s.highFriction,
        solid: s.solid !== false && !physics, physics, draw: draw && (mb => draw(mb, x, pivot)) });
    }
  }
  return out;
}

/** 部屋の床の高さ（AquariumStand の ROOM.floorY。循環 import を避けて写す） */
const ROOM_FLOOR_Y = -12;

// ---------------- 見本：共通の登録だけで編集できるテスト用の置き物（?fieldsample=1 のときだけ置く） ----------------

function sdRoundBox(x: number, y: number, z: number, c: V3, h: V3, r: number): number {
  const qx = Math.abs(x - c[0]) - h[0] + r, qy = Math.abs(y - c[1]) - h[1] + r, qz = Math.abs(z - c[2]) - h[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

defineFieldProp({
  id: 'prop:fieldSample',
  label: 'テスト用の置き物（共通登録の見本）',
  note: '登録だけで編集できることの確認用（?fieldsample=1 のときだけ置く）。形・色・大きさと当たり判定を編集中に確認できます',
  when: () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('fieldsample'),
  attrs: [
    { key: 'shape', label: '形', kind: 'enum', def: 0, options: [[0, '箱'], [1, '円柱'], [2, '楕円体']] },
    { key: 'size', label: '大きさ（幅・高さ・奥行）', kind: 'vec3', def: [1.6, 1.2, 1.2], min: 0.1, max: 8, step: 0.05, unit: 'm' },
    { key: 'round', label: '角の丸み', kind: 'num', def: 0.1, min: 0, max: 0.6, step: 0.01, unit: 'm' },
    { key: 'color', label: '色', kind: 'color', def: 0x3f8fd8 },
    { key: 'solid', label: '当たり判定', kind: 'bool', def: true },
    { key: 'memo', label: 'メモ', kind: 'text', def: '見本' },
  ],
  shape(a) {
    const size = a('size') as V3, kind = a('shape') as number, r = Math.min(a('round') as number, Math.min(...size) / 2);
    const fl = ROOM_FLOOR_Y + 0.06;
    const h: V3 = [size[0] / 2, size[1] / 2, size[2] / 2], c: V3 = [12, fl + h[1], 21];
    const sd: Sdf =
      kind === 1
        ? (x, y, z) => {
            const dx = Math.hypot((x - c[0]) / h[0], (z - c[2]) / h[2]) * Math.min(h[0], h[2]) - Math.min(h[0], h[2]), dy = Math.abs(y - c[1]) - h[1];
            return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
          }
        : kind === 2
          ? (x, y, z) => {
              const k0 = Math.hypot((x - c[0]) / h[0], (y - c[1]) / h[1], (z - c[2]) / h[2]);
              return (k0 - 1) * Math.min(...h);
            }
          : (x, y, z) => sdRoundBox(x, y, z, c, h, r);
    return { box: { min: [c[0] - h[0], c[1] - h[1], c[2] - h[2]], max: [c[0] + h[0], c[1] + h[1], c[2] + h[2]] }, sd, color: a('color') as number, solid: a('solid') as boolean };
  },
});
