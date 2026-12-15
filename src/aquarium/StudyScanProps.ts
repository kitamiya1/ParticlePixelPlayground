// フィールド制作の配置素材（2026-12-15 追加 50 点）。水景の石と流木・苔むした岩と根・貝殻・積み木・生活の小物。
// 原本は利用許諾済みの 3D 素材（なちゃっと水族館 Objects Kit・Poly Haven・Free Game 3D Assets。すべて CC0 1.0）。
// 既存の自然物（StudyNature）と同じ手順で、Blender で軽くして元の色と陰影を頂点色へ焼き（bake_scans.py、SCAN_SPECS）、
// 当たりは楕円体の和。植木鉢・長靴・コンテナなど中空の物は表面からの距離の格子で壁だけを当たりにして、口から中へ入れる。
// 寸法は mm、底面の中央が原点。出典・縮尺・物性の根拠は docs/aquarium/prop-scans/report.md。
import { scanned } from './StudyNature';
import type { HouseholdRow } from './StudyHousehold';

export type ScanSource = 'objects-kit' | 'polyhaven' | 'freegame3d';
export interface ScanProp {
  /** 質量 kg。石と流木は原本の閉じた面の体積 × 密度（石 2.6〜2.8、乾いた流木 0.85 g/cm3） */
  mass: number;
  /** 物理の材質：rock = 硬い（石・陶器・金属・樹脂）、wood = 吸水して沈む、foam = 柔らかく鋏が食い込む（ゴム・布） */
  material: 'rock' | 'wood' | 'foam';
  /** 全没時の浮力 / 自重（1 を超えると浮く） */
  buoyancy: number;
  friction: number;
  /** 表面がざらつき、脚が滑りにくい */
  grippy?: boolean;
  source: ScanSource;
}

const P = (mass: number, material: ScanProp['material'], buoyancy: number, friction: number, source: ScanSource, grippy = false): ScanProp =>
  ({ mass, material, buoyancy, friction, source, grippy });

export const SCAN_PROPS: Record<string, ScanProp> = {
  // 水景の石と流木（なちゃっと水族館 Objects Kit）。石の浮力 / 自重は 1 / 2.6。質量は焼き込み時の体積 × 密度（prop-scans/report.md）
  fuzan1: P(7.05, 'rock', .38, .75, 'objects-kit', true),
  fuzan2: P(4.67, 'rock', .38, .75, 'objects-kit', true),
  fuzan3: P(3.31, 'rock', .38, .75, 'objects-kit', true),
  fuzan4: P(2.15, 'rock', .38, .75, 'objects-kit', true),
  fuzan5: P(.9, 'rock', .38, .75, 'objects-kit', true),
  blackRock: P(8, 'rock', .36, .7, 'objects-kit', true),
  slabRock: P(1.17, 'rock', .38, .7, 'objects-kit', true),
  boulderRock: P(1.76, 'rock', .38, .65, 'objects-kit', true),
  blockRock: P(.66, 'rock', .38, .7, 'objects-kit', true),
  branchWood: P(.22, 'wood', 1.15, .6, 'objects-kit'),
  forkWood: P(.44, 'wood', 1.15, .6, 'objects-kit'),
  curveWood: P(.24, 'wood', 1.15, .6, 'objects-kit'),
  // 苔むした岩・根・切り株（Poly Haven）
  mossBoulder: P(1.9, 'rock', .38, .8, 'polyhaven', true),
  mossCobble: P(1.67, 'rock', .38, .8, 'polyhaven', true),
  pineRoots: P(.35, 'wood', 1.3, .65, 'polyhaven'),
  mossStump: P(1.8, 'wood', 1.2, .7, 'polyhaven', true),
  rootCluster: P(.6, 'wood', 1.25, .65, 'polyhaven'),
  // 貝殻（Free Game 3D Assets の魚介キットから殻だけ）。炭酸カルシウム 2.7 g/cm3
  asariShell: P(.016, 'rock', .4, .5, 'freegame3d'),
  hamaguriShell: P(.056, 'rock', .4, .5, 'freegame3d'),
  hotateShell: P(.06, 'rock', .4, .45, 'freegame3d'),
  kakiShell: P(.08, 'rock', .4, .7, 'freegame3d', true),
  sazaeShell: P(.15, 'rock', .4, .65, 'freegame3d', true),
  // 積み木（Free Game 3D Assets）。ブナ相当 0.7 g/cm3。樹脂のブロックは中空で浮く
  blockArch: P(.06, 'wood', 1.35, .55, 'freegame3d'),
  blockCube: P(.045, 'wood', 1.4, .55, 'freegame3d'),
  blockCylinder: P(.07, 'wood', 1.4, .55, 'freegame3d'),
  blockPlank: P(.045, 'wood', 1.4, .55, 'freegame3d'),
  blockRoof: P(.03, 'wood', 1.4, .55, 'freegame3d'),
  studBlock: P(.006, 'rock', 1.6, .45, 'freegame3d'),
  // 生活の小物・道具（Poly Haven）
  rubberDuck: P(.045, 'foam', 4, .9, 'polyhaven'),
  magnifier: P(.12, 'rock', .55, .4, 'polyhaven'),
  screwdriver: P(.07, 'rock', .5, .45, 'polyhaven'),
  pliers: P(.28, 'rock', .13, .35, 'polyhaven'),
  gardenGloves: P(.06, 'foam', 1.1, 1, 'polyhaven', true),
  plasticCrate: P(.9, 'rock', .95, .4, 'polyhaven'),
  seedTray: P(.08, 'rock', .95, .4, 'polyhaven'),
  clayPot: P(.75, 'rock', .55, .75, 'polyhaven', true),
  trowel: P(.16, 'rock', .35, .45, 'polyhaven'),
  wateringTin: P(.45, 'rock', .35, .35, 'polyhaven'),
  sprayCleaner: P(.12, 'rock', 1.6, .4, 'polyhaven'),
  stickyNotes: P(.04, 'wood', 1.2, .7, 'polyhaven'),
  memoPad: P(.12, 'wood', 1.15, .7, 'polyhaven'),
  spectacles: P(.03, 'rock', .6, .4, 'polyhaven'),
  wristWatch: P(.045, 'rock', .6, .6, 'polyhaven'),
  circuitBoard: P(.15, 'rock', .55, .55, 'polyhaven', true),
  rustyCan: P(1.1, 'rock', .45, .6, 'polyhaven', true),
  woodSpoon: P(.03, 'wood', 1.3, .55, 'polyhaven'),
  alarmClock: P(.32, 'rock', .7, .5, 'polyhaven'),
  flashlight: P(.14, 'rock', 1.1, .45, 'polyhaven'),
  wickerBasket: P(.35, 'wood', 1.2, .8, 'polyhaven', true),
  rubberBoot: P(.55, 'foam', .9, .9, 'polyhaven', true),
};

const N = '自然物', L = '生活用品', E = 'PC・電子機器';
export const scanPropStudies: HouseholdRow[] = ([
  ['fuzan1', '風山石（大）', N, '長径', 220, '縞の走る灰色の山石。段になった割れ肌が足場とくぼみを作る。'],
  ['fuzan2', '風山石（中・高）', N, '長径', 190, '背の高い山石。片側が切り立ち、反対は緩い斜面。'],
  ['fuzan3', '風山石（中）', N, '長径', 165, '稜線のある山石。組み石の脇役に向く。'],
  ['fuzan4', '風山石（小）', N, '長径', 145, '低くまとまった山石。上面に浅い溝。'],
  ['fuzan5', '風山石（添え石）', N, '長径', 110, '小さな山石。根元や前景に添える。'],
  ['blackRock', '黒い大岩', N, '長径', 300, '黒く細かな穴のある大きな岩。洞や張り出しを組める。'],
  ['slabRock', '平たい岩', N, '長径', 200, '板のように薄い岩。橋や屋根、段に使える。'],
  ['boulderRock', '丸い岩', N, '長径', 150, '角の取れた丸い岩。上は乗れるが滑りやすい。'],
  ['blockRock', '角ばった岩', N, '長径', 100, '直方体に近い小岩。積んで段を作れる。'],
  ['branchWood', '枝流木', N, '全長', 350, '細い枝が張り出した流木。枝先は細く、枝の付け根はくぐれる。'],
  ['forkWood', '太い流木（Y 字）', N, '全長', 250, '二股に分かれた太い流木。股に身を寄せられる。'],
  ['curveWood', '太い流木（S 字）', N, '全長', 280, '大きくうねる太い流木。斜めに立てかけると坂になる。'],
  ['mossBoulder', '苔むした岩', N, '長径', 200, '上面を苔が覆う岩。陸上や水辺の足場。'],
  ['mossCobble', '苔むした丸石', N, '長径', 140, '苔の筋が入った丸い石。'],
  ['pineRoots', '松の根', N, '全長', 420, '地表を這う太い根。根の間に隙間とトンネル。'],
  ['mossStump', '苔の付いた切り株', N, '直径', 260, '年輪の残る低い切り株。苔と根張りの段差。'],
  ['rootCluster', '絡んだ根', N, '全長', 420, '何本も絡み合った根の塊。くぐり抜けと登りが混じる。'],
  ['asariShell', 'アサリの貝殻', N, '殻長', 40, '布目の模様が残る二枚貝。閉じた殻。'],
  ['hamaguriShell', 'ハマグリの貝殻', N, '殻長', 60, 'なめらかで厚い二枚貝。閉じた殻。'],
  ['hotateShell', 'ホタテの貝殻', N, '殻長', 120, '放射肋の並ぶ片殻。伏せると屋根、返すと皿。'],
  ['kakiShell', 'カキの貝殻', N, '殻長', 100, '層の重なったごつごつした殻。'],
  ['sazaeShell', 'サザエの貝殻', N, '殻高', 80, '角の並ぶ巻貝の殻。口から中をのぞける。'],
  ['blockArch', '積み木（アーチ）', L, '幅', 80, '下をくぐれる木の積み木。'],
  ['blockCube', '積み木（立方体）', L, '一辺', 40, '色を塗った木の立方体。'],
  ['blockCylinder', '積み木（円柱）', L, '高さ', 80, '立てても寝かせても使える木の円柱。'],
  ['blockPlank', '積み木（板）', L, '長さ', 80, '橋渡しや段に使える平たい板。'],
  ['blockRoof', '積み木（三角）', L, '幅', 78, '屋根の形の三角柱。斜面になる。'],
  ['studBlock', 'ブロック玩具', L, '幅', 32, '幼児向けの大きい 2×2 の樹脂ブロック。上の四つの突起と下の筒でかみ合う。'],
  ['rubberDuck', 'ゴムのアヒル', L, '全長', 100, '水に浮く黄色いおもちゃ。柔らかい。'],
  ['magnifier', '虫眼鏡', L, '全長', 230, '木の柄とレンズ。観察の道具。レンズは不透明で表現。'],
  ['screwdriver', 'ドライバー', L, '全長', 200, '樹脂の握りと鋼の軸。工作の道具。'],
  ['pliers', 'ウォーターポンププライヤー', L, '全長', 240, '赤い柄の大きなはさみ形の工具。'],
  ['gardenGloves', '園芸用の手袋', L, '長さ', 260, '土の付いた布の手袋。柔らかく、脚がかかる。'],
  ['plasticCrate', 'プラスチックのかご', L, '長さ', 360, '格子の側面と取っ手の穴。中に入って隠れられる。'],
  ['seedTray', '育苗トレー', L, '幅', 220, '小さな升目の並ぶ浅いトレー。'],
  ['clayPot', '素焼きの植木鉢', L, '口径', 170, '使い込まれた素焼きの鉢。横に倒すと隠れ家になる。'],
  ['trowel', '移植ごて', L, '全長', 300, '土の付いた金属のへらと木の柄。'],
  ['wateringTin', 'ブリキのじょうろ', L, '全長', 400, '注ぎ口の長い金属のじょうろ。'],
  ['sprayCleaner', '洗剤のスプレー', L, '高さ', 230, '引き金のある掃除用のボトル。ラベルは無地の形のみ。'],
  ['stickyNotes', '付箋の束', L, '一辺', 76, '黄色い付箋の厚い束。'],
  ['memoPad', 'メモ帳', L, '長さ', 300, '罫線の入った黄色いメモ帳。'],
  ['spectacles', '丸眼鏡', L, '幅', 140, '細い金属の縁の丸眼鏡。'],
  ['wristWatch', 'デジタル腕時計', E, '全長', 230, '樹脂のベルトと小さな液晶。'],
  ['circuitBoard', '電子基板', E, '長辺', 240, '部品の並ぶ緑の基板。工作の部品取りに。通電なし。'],
  ['rustyCan', '砂利の詰まった錆びた缶', L, '高さ', 120, '口まで砂利と土の詰まった古い塗料缶。重く、乗って足場にできる。'],
  ['woodSpoon', '木のスプーン', L, '全長', 250, '使い込まれた木のスプーン。'],
  ['alarmClock', '目覚まし時計', L, '高さ', 170, '二つのベルと針のある金属の時計。針は止まっている。'],
  ['flashlight', '懐中電灯', E, '全長', 200, '樹脂の小さな懐中電灯。点灯しない。'],
  ['wickerBasket', '籐のかご', L, '長さ', 340, '編み目の浅いかご。中に入れる。'],
  ['rubberBoot', '長靴', L, '高さ', 330, '片方だけの長靴。履き口から中へ潜れる。'],
] as [string, string, HouseholdRow[2], string, number, string][]).map(([id, label, group, measure, mm, feature]) =>
  [id, label, group, measure, mm, feature, scanned(id)] as HouseholdRow);

export const scanPropIds = new Set(scanPropStudies.map(r => r[0]));
