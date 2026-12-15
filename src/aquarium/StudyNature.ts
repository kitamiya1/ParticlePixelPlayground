// 実物スキャンの自然物（2026-12-15）。Poly Haven の CC0 1.0 のスキャンを Blender で軽くし、元の色と陰影を頂点色へ焼いた（ScanMesh）。
// 標本室・フィールドエディター（prop:trial-<id>、新規配置で置く）・物理（固定を外すと把持・浮沈）に、同じ形と当たり判定（楕円体の和。
// 配置素材 50 点 StudyScanProps は焼き込んだ距離の格子）を使う。
// 寸法は mm、底面の中央が原点。出典・元の大きさ・縮めた理由は docs/aquarium/nature-scans/report.md。
import { gridSdf, natureScan } from './ScanMesh';
import type { Assembly, HouseholdRow } from './StudyHousehold';

/** スキャンの三角形と、当たり判定（距離の格子があればそれ、なければ楕円体の和）を組み立てに入れる */
export function scanned(id: string) {
  return (b: Assembly) => {
    const s = natureScan(id);
    if (!s) {
      // 読み込み前（ScanMesh.loadNatureScans を待たずに組み立てた）：形の代わりに外接の楕円体を置く
      console.warn('自然物のスキャンが未読込', id);
      b.oval([0, 20, 0], [40, 20, 40], 0x7a6e60);
      return;
    }
    const v0 = b.mb.vertexCount;
    for (let i = 0; i < s.pos.length / 3; i++)
      b.mb.vertex(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2], s.nrm[i * 3], s.nrm[i * 3 + 1], s.nrm[i * 3 + 2],
        s.col[i * 3], s.col[i * 3 + 1], s.col[i * 3 + 2], 1, 0);
    for (let t = 0; t < s.idx.length; t += 3) b.mb.triByNormals(v0 + s.idx[t], v0 + s.idx[t + 1], v0 + s.idx[t + 2]);
    if (s.grid) {
      // 2026-12-15 の追加素材：焼き込んだ距離の格子。植木鉢・長靴などは壁の厚みだけが当たりで、口から中へ入れる
      // 外接箱は描いた形の範囲（格子は余白を持つので広すぎる）。殻は厚みの半分だけ外へ
      const g = s.grid, pad = g.half + 0.5;
      b.panels.push({ box: { min: s.min.map(v => v - pad) as [number, number, number], max: s.max.map(v => v + pad) as [number, number, number] },
        bone: 0, sdf: gridSdf(g) });
      return;
    }
    for (const e of s.ell) {
      // 傾いた楕円体の外接箱：各世界軸への半径の射影
      const half = [0, 1, 2].map(i => Math.hypot(e[3 + i] * e[12], e[6 + i] * e[13], e[9 + i] * e[14]));
      const box = { min: [e[0] - half[0], e[1] - half[1], e[2] - half[2]] as [number, number, number],
        max: [e[0] + half[0], e[1] + half[1], e[2] + half[2]] as [number, number, number] };
      const r = Math.min(e[12], e[13], e[14]);
      b.panels.push({ box, bone: 0, sdf: (x, y, z) => {
        const px = x - e[0], py = y - e[1], pz = z - e[2];
        return (Math.hypot((px * e[3] + py * e[4] + pz * e[5]) / e[12], (px * e[6] + py * e[7] + pz * e[8]) / e[13],
          (px * e[9] + py * e[10] + pz * e[11]) / e[14]) - 1) * r;
      } });
    }
  };
}

/** 物理の材質と初期の質量（kg）・全没時の浮力 / 自重。木は吸水して沈む（AquaFieldBodies の吸水） */
export const NATURE_PHYSICS: Record<string, { mass: number; wood: boolean; buoyancy: number }> = {
  mossStone: { mass: 2.4, wood: false, buoyancy: .38 },
  roundStone: { mass: 1.1, wood: false, buoyancy: .38 },
  flatStone: { mass: .35, wood: false, buoyancy: .38 },
  quartzPebble: { mass: .045, wood: false, buoyancy: .38 },
  riverPebble: { mass: .12, wood: false, buoyancy: .38 },
  dryTwig: { mass: .018, wood: true, buoyancy: 1.6 },
  forkBranch: { mass: .07, wood: true, buoyancy: 1.6 },
  barkChip: { mass: .012, wood: true, buoyancy: 1.8 },
  rootWood: { mass: .45, wood: true, buoyancy: 1.25 },
  driftBranch: { mass: .16, wood: true, buoyancy: 1.3 },
  driftLog: { mass: .6, wood: true, buoyancy: 1.3 },
  conch: { mass: .28, wood: false, buoyancy: .45 },
};

export const natureStudies: HouseholdRow[] = [
  ['mossStone', '地衣の付いた川石', '自然物', '長径', 160, '灰色の岩肌に白と緑の地衣。割れ目と段が足場になる。', scanned('mossStone')],
  ['roundStone', '丸みのある川石', '自然物', '長径', 120, '角の取れた灰褐色の石。上面がなだらか。', scanned('roundStone')],
  ['flatStone', '平たい川石', '自然物', '長径', 90, '薄く割れた板状の石。立てても寝かせても使える。', scanned('flatStone')],
  ['quartzPebble', '白い小石', '自然物', '長径', 40, '石英の多い白っぽい小石。挟んで運べる大きさ。', scanned('quartzPebble')],
  ['riverPebble', '赤茶の小石', '自然物', '長径', 55, '鉄分で赤茶に染まった小石。表面の細かな凹凸。', scanned('riverPebble')],
  ['dryTwig', '枯れ枝', '自然物', '全長', 180, '樹皮の剥げた細い枯れ枝。折れ口と節が残る。', scanned('dryTwig')],
  ['forkBranch', '枝分かれした枯れ枝', '自然物', '全長', 300, '曲がった幹から細い枝が三方へ分かれる。', scanned('forkBranch')],
  ['barkChip', '樹皮のかけら', '自然物', '長さ', 90, '縦に裂けた厚い樹皮。裏は滑らかな木肌。', scanned('barkChip')],
  ['rootWood', '木の根の流木', '自然物', '全長', 420, '長く伸びた根の一本。ねじれと細い側根。', scanned('rootWood')],
  ['driftBranch', 'ねじれた流木', '自然物', '全長', 260, '乾いて白っぽくなった枝。割れ目とこぶ。', scanned('driftBranch')],
  ['driftLog', '朽ちた細い幹', '自然物', '全長', 360, '樹皮が残り、芯の割れた枯れ幹。くぼみに身を寄せられる。', scanned('driftLog')],
  ['conch', 'クモガイの仲間の殻', '自然物', '殻長', 140, '指のような突起が並ぶ巻貝の殻。海水槽の飾り。', scanned('conch')],
];
