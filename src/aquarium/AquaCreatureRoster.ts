// カニ以外の生き物の制作（2026-12-13）の登録表。種ごとの素材・実寸・品質の状態・承認後に置く生息環境を 1 か所にまとめる。
// 比較ページ（model-lab.html?id=batch）はこの表から「まとめて比較」を作り、本編の試し（?kitfish=）の対象もここで分かる。
// 品質承認（status: 'adopted'）までは本編の標準の出現・保存・個体数を変えない。承認後は habitat.slot の枠へ入れる。
// 2026-12-13 の造形レビューで 9 種、同日の実機レビューでテナガエビの形を承認（status: 'approved'）。2026-12-14 にザリガニ・イモリを暫定承認（provisional）し、
// 主水槽に合うタカハヤ・ドジョウを本編へ導入（status: 'introduced'。小魚の枠の別種の群れ・底魚の枠の模型）。本編へ置く前に揃えることを place に書く（実寸・水槽・つなぐ仕組み・残り）。
// 資料・数値の理由・未確認点は docs/aquarium/creature-batch/report.md、素材の条件は docs/aquarium/model-ledger.md。
import type { Habitat, SpeciesId } from './AquaPopulation';
import { CREATURE_SCALE } from './AquaCreatureSize';

/**
 * 品質の状態：試作（比較ページと URL 指定の本編）・標本（図鑑・比較用。動きなし）・既存を再利用・造形承認（形は確定、本編への配置は準備中）・
 * 本編へ導入（標準の出現に入れた。実機評価待ち）・正式採用（実機評価も済み）
 */
export type RosterStatus = 'trial' | 'specimen' | 'reuse' | 'approved' | 'introduced' | 'adopted';

/** 本編へ置く準備（造形承認後）：置く水槽・本編での大きさ・つなぐ既存の仕組み・置く前に要ること */
export interface RosterPlace {
  /** 置く水槽（今の本編にあるか） */
  tank: string;
  /** 本編で描く大きさ：実寸と、今の試しの大きさ（小魚の枠 40 mm など）との比 */
  size: string;
  /** 動き・生態をつなぐ既存の仕組み */
  system: string;
  /** 置く前に要ること（無ければ空） */
  need: string;
}

export interface RosterSource {
  /** kit = なちゃっと水族館の配布キット（CC0 1.0）・specimen = ffish.asia / floraZia.com の標本（Objaverse 版。取得物の記載 CC BY 4.0）・
   *  rigged = ffish の可動モデル（Sketchfab から取得した glb をそのまま。CC0 1.0）・existing = 本編の既存の形 */
  kind: 'kit' | 'specimen' | 'rigged' | 'existing';
  label: string;
  url: string;
  license: 'CC0 1.0' | 'CC BY 4.0' | '本プロジェクト';
  /** CC BY の表記（作者・出典・変更） */
  credit?: string;
}

export interface RosterEntry {
  id: string;
  ja: string;
  sci: string;
  /** 基準個体の実寸（mm）と測定部位。本編に枠がある種は CREATURE_SCALE（描画・当たり判定と同じ値）を参照する */
  mm: number;
  measure: string;
  /** 標本の実測（mm。本編の基準個体と違うとき。比較ページの標本はこの大きさ） */
  specimenMm?: number;
  source: RosterSource;
  /** 本編の既存の形（再利用・比較の相手） */
  existing?: string;
  /** 承認後に置く所：水質・本編の枠（既存の種の枠。new = 新しい枠が要る）・場所の説明 */
  habitat: { water: Habitat; slot: SpeciesId | 'new'; zone: string };
  status: RosterStatus;
  /** 実機レビューが暫定の承認（2026-12-14：ザリガニ・イモリ） */
  provisional?: boolean;
  /** 比較ページの id（model-lab.html?id=） */
  lab: string;
  /** 本編で試す URL（保存なし） */
  game?: string;
  /** 種固有の体と動きで反映したこと */
  body: string;
  /** 承認までに残っていること */
  todo: string;
  /** 造形承認後：本編へ置く準備 */
  place?: RosterPlace;
}

const KIT = 'https://cda-social.github.io/aquarium/models-gallery.html';
const FFISH = (title: string, uid: string) => `ffish.asia / floraZia.com「${title}」（https://sketchfab.com/3d-models/${uid}）。Objaverse 版を軽量化し、色を焼き直した（CC BY 4.0）`;

export const CREATURE_ROSTER: RosterEntry[] = [
  // ---- 魚類（配布の Fish Kit：形の準備・頂点シェーダー・FishActor をそのまま。泳ぎ方は AquaSwim の SWIM_STYLE）
  {
    id: 'takahaya', ja: 'タカハヤ', sci: 'Rhynchocypris oxycephalus jouyi', mm: CREATURE_SCALE.takahaya.mm, measure: '全長（成魚）',
    source: { kind: 'existing', label: '制作キットの手順で作った試作（PR #105・#106）', url: 'docs/aquarium/creature-model-method/report.md', license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '渓流の淵・岩陰の底層' }, status: 'introduced', lab: 'takahaya', game: 'aquarium.html?nosave',
    body: '底層を緩い群れで泳ぎ、強い流れにも頭を向けて留まる（走流性 1・逆らえる流れ 8 体長/秒）',
    todo: '実機で泳ぎと渓流の流れへの反応・大きさを評価。カニの幼体や小さな生き物を食べる側の行動は未（今は食べられる側だけ）',
    place: { tank: '主水槽（淡水・渓流）。2026-12-14 導入：滝壺の下流の深みに 3 匹（AquaPopulation の fishGroups・保存の番号 24〜26）', size: '全長 90 mm（CREATURE_SCALE.takahaya）× 個体差 0.88〜1.12。描画・当たり・泳ぐ速さ・把持・食べる大きさに同じ倍率', system: 'AquaLife の小魚の枠に同居する別種の群れ＋SWIM_STYLE.takahaya（底層・緩い群れ・走流性 1）。模型は配布キットの手順の takahaya', need: '2026-12-14：挟めるかは部位の太さで決まる（AquaCatch の FISH_HALF_W）。初期のカニでも尾柄・尾びれは挟めるが、胴は挟めない。尾を挟むと泳いで引きずる・弱るまで口へ運べない。採餌（沈んだ餌粒・カゲロウの幼虫・プラナリア）は SWIM_STYLE.takahaya.hunts。カニの幼体の捕食・成長は未実装' },
  },
  {
    id: 'dojou', ja: 'ドジョウ', sci: 'Misgurnus anguillicaudatus', mm: CREATURE_SCALE.loach.mm, measure: '全長（本編の底魚 loach と同じ若魚。成魚は 10〜14 cm）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「dojou」', url: KIT, license: 'CC0 1.0' }, existing: '本編の底魚（AquaBottomFish の loach。潜砂つき）',
    habitat: { water: 'fresh', slot: 'loach', zone: '砂泥の底' }, status: 'introduced', lab: 'dojou', game: 'aquarium.html?nosave',
    body: '底に腹をつけて休み（浮き袋が小さく沈む）、夜に動く。うなぎ型の連続した波で泳ぎ、ときどき水面へ上がって空気を吸う',
    todo: '実機で底を這う・潜砂・逃げる時の体のくねりを評価（?loach=old で従来の形と比べる）。水面へ空気を吸いに上がる動きは底魚の行動に未',
    place: { tank: '主水槽（淡水。底魚の枠 loach）。2026-12-14 導入：今の 2 匹の形を配布の dojou に替えた（出現地点・保存は同じ）', size: '全長 65 mm（CREATURE_SCALE.loach）× 出現地点の個体の大きさ。模型の長さを底魚の体 0.60 にそろえる', system: 'AquaBottomFish の loach（潜砂・底を這う・ひげで探る・逃げる）。体のくねりは配布の FishActor へ動いた速さと曲がる速さを渡す（AquariumRenderer.bottomKit）', need: '' },
  },
  {
    id: 'guppy', ja: 'グッピー', sci: 'Poecilia reticulata', mm: 35, measure: '全長（雄。標本室の guppy と同じ）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「guppy」（改良品種の雄）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '水草の多い止水の上層' }, status: 'approved', lab: 'guppy', game: 'aquarium.html?nosave&kitfish=guppy',
    body: '上層を絶えず泳いで緩く集まり、水面の餌をよくつつく。大きな尾びれの透けはキットの柔らかいひれのまま',
    todo: '雌と稚魚は未制作。改良品種なので自然の川には置かない',
    place: { tank: '別の淡水槽（改良品種なので渓流の主水槽には置かない。createTankPopulation の淡水槽）', size: '全長 35 mm（小魚の枠 40 mm の 0.875 倍）', system: 'AquaLife の小魚＋SWIM_STYLE.guppy（上層・水面の餌）', need: '2026-12-15：比較用水槽の属性「小魚の種」で入れられる（AquaPopulation.TANK_FISH。標準の水槽には未導入）。残り：種ごとの体長。水槽ごとに小魚の種を選ぶ設定（今は水槽全体で 1 種：AquaLife.fishSpecies）。雌・稚魚は未制作' },
  },
  {
    id: 'cardinal', ja: 'カージナルテトラ', sci: 'Paracheirodon axelrodi', mm: 40, measure: '全長',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「cardinal」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '熱帯の水草水槽の中・下層' }, status: 'approved', lab: 'cardinal', game: 'aquarium.html?nosave&kitfish=cardinal',
    body: '中・下層で密な群れ（離れる 0.7・揃える 3.5・寄る 7 体長）を作り、夜は散って低く休む',
    todo: '夜の体色の褪色は未対応。熱帯の水槽（新しい水槽の設定）が要る',
    place: { tank: '熱帯の淡水槽（水温の区別は本編に無い。別の淡水槽として置く）', size: '全長 40 mm＝小魚の枠と同じ（倍率の変更なし）', system: 'AquaLife の小魚＋SWIM_STYLE.cardinal（密な群れ・夜は散る）', need: '2026-12-15：比較用水槽の属性「小魚の種」で入れられる（AquaPopulation.TANK_FISH。標準の水槽には未導入）。残り：水槽ごとに小魚の種を選ぶ設定。夜の体色の褪色' },
  },
  {
    id: 'kakurekumanomi', ja: 'カクレクマノミ', sci: 'Amphiprion ocellaris', mm: 100, measure: '全長（標本室の clown と同じ。キットは 7〜10 cm）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「kakurekumanomi」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'marine', slot: 'new', zone: '海水槽のイソギンチャクのそば' }, status: 'approved', lab: 'kakurekumanomi', game: 'aquarium.html?nosave&kitfish=kakurekumanomi',
    body: '胸びれで漕いで小回りし（曲がる速さ 4.6 rad/s）、隠れ家のそばで留まる（定位 60%）。群れは作らない',
    todo: '海水槽とイソギンチャク（宿主）が本編に無い。淡水の主水槽には置かない',
    place: { tank: '海水槽（水槽の水質 marine は選べるが、海の生き物の枠が無い）', size: '全長 100 mm（小魚の枠の 2.5 倍）', system: 'AquaLife の小魚＋SWIM_STYLE.kakurekumanomi（胸びれの小回り・定位）', need: '2026-12-15：比較用水槽の属性「小魚の種」で入れられる（AquaPopulation.TANK_FISH。標準の水槽には未導入）。残り：海水の魚の枠（AquaPopulation の SPECIES・保存）。宿主のイソギンチャク（定位の中心）。種ごとの体長' },
  },
  {
    id: 'mahaze', ja: 'マハゼ', sci: 'Acanthogobius flavimanus', mm: 150, measure: '全長',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「mahaze」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'brackish', slot: 'new', zone: '汽水の砂泥底' }, status: 'approved', lab: 'mahaze', game: 'aquarium.html?nosave&kitfish=mahaze',
    body: '腹びれ（吸盤）で底に止まり、短く突進しては止まる（突進と惰性 0.9）。底へ沈んで休む',
    todo: '汽水の水槽が要る。150 mm は本編のカニより大きく、捕食・被食の関係を決めてから置く',
    place: { tank: '汽水槽（水質 brackish は選べる。ゴカイ・スナモグリと同じ水）', size: '全長 150 mm（小魚の枠の 3.75 倍・サワガニ甲幅の 6 倍）', system: 'SWIM_STYLE.mahaze（底に止まって突進）。底魚としては AquaBottomFish の方が近い', need: '2026-12-15：比較用水槽の属性「小魚の種」で入れられる（AquaPopulation.TANK_FISH。標準の水槽には未導入）。残り：汽水の魚の枠。150 mm はカニより大きい捕食者：ゴカイ・カニとの捕食・被食を決める。種ごとの体長' },
  },
  // ---- その他
  {
    id: 'tenaga', ja: 'テナガエビ', sci: 'Macrobrachium nipponense', mm: 70, measure: '体長（額角先端〜尾節。長い腕を除く）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Squid & Shrimp Kit「tenaga」（骨つき glb・逆運動学）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'new', zone: '石・流木の陰（夜行性）' }, status: 'approved', lab: 'tenaga',
    body: '配布の骨・脚の逆運動学・長い第2胸脚・触角をそのまま。2026-12-13：倍率つきの群れの中で脚の接地点の座標がずれ、すべての歩脚が原点へ伸びていたのを直した（KitShrimpHerd.inKitSpace）。同日の実機レビューで直した後の歩行と造形を承認',
    todo: '本編の色の決め方（殻の写真の投影）と習性（夜行性・縄張り・長い腕での威嚇と捕食）が未。カニより大きい捕食者として扱いを決める',
    place: { tank: '別の淡水槽（湖沼・河川の下流の石や流木の陰。渓流の主水槽はサワガニの住処で、テナガエビの生息域と合わない）', size: '体長 70 mm（サワガニ甲幅の 2.8 倍）。長い第2胸脚はさらに体長ほど張り出す', system: 'KitShrimpHerd（種 tenaga・配布の骨と逆運動学）へ AquaLife のエビの位置・向き・状態を渡す（レッドビーと同じつなぎ方）', need: 'CREATURE_SCALE への種の登録（描画・当たり判定・把持を同じ倍率で）。夜行性・縄張り・長い腕での威嚇と捕食の習性。カニとの捕食・被食。本編の光での殻の色' },
  },
  {
    id: 'crayfish', ja: 'アメリカザリガニ', sci: 'Procambarus clarkii', mm: CREATURE_SCALE.crayfish.mm, specimenMm: 94, measure: '体長（額角〜尾節。本編の外敵の基準個体。標本は 94 mm の雄）',
    source: { kind: 'specimen', label: 'ffish 標本（雄）', url: 'https://sketchfab.com/3d-models/2c8fd6e8f66742c48644fe725241c1a8', license: 'CC BY 4.0', credit: FFISH('アメリカザリガニ ♂ Swamp Crayfish, Procambarus clarkii', '2c8fd6e8f66742c48644fe725241c1a8') },
    existing: '本編の外敵（AquaCrayfish・crayfishModel。把持・欠損・再生つき）', habitat: { water: 'fresh', slot: 'crayfish', zone: '水路・池（今の外敵の住処）' }, status: 'approved', provisional: true, lab: 'crayfish',
    body: '本編は既存の関節つきの形と動き（鋏・歩脚・腹節・欠損と再生）を再利用。標本は図鑑と比較用。2026-12-13 の実機レビューで造形は承認、体色を赤へ寄せた（暖色の画素だけ色相を 0.4 倍へ・彩度 1.35 倍・明るさ 1.15 倍。模様と濃淡は保つ。docs/aquarium/creature-batch/recolor.py）',
    todo: '2026-12-14 実機レビューで暫定承認（造形・赤へ寄せた体色）。本編の形を標本へ近づけるには、鋏・歩脚・腹節を部位ごとに再構成して既存の関節へ合わせる（次の段階）',
  },
  {
    id: 'newt', ja: 'アカハライモリ', sci: 'Cynops pyrrhogaster', mm: CREATURE_SCALE.newt.mm, measure: '全長',
    source: { kind: 'rigged', label: 'ffish 可動モデル（雌。骨 97・動き 1）', url: 'https://sketchfab.com/3d-models/cc0-japanese-fire-bellied-newt-162a62976ebd4b7180db6723564b72ab', license: 'CC0 1.0', credit: 'ffish.asia / floraZia.com「CC0 Japanese Fire-bellied Newt」（https://sketchfab.com/3d-models/162a62976ebd4b7180db6723564b72ab）。利用者が Sketchfab から取得した glb（23,030 面・テクスチャ 2048² × 2・メダカと組の動き）を変えずに同梱' },
    existing: '本編のイモリ（AquaNewt・newtModel。泳ぎ・歩き・捕食つき）', habitat: { water: 'fresh', slot: 'newt', zone: '主水槽の浅瀬と陸' }, status: 'approved', provisional: true, lab: 'newt',
    body: '可動版は配布の骨・動き・材質のまま比較ページで再生（2026-12-13 取得）。本編でも可動版を描く（NewtRig）。2026-12-14 第 2 版：骨を名前で探すと同じ glb の隠したメダカの骨に当たり、イモリの骨が動いていなかったのを直した。配布の動きの待機（口を閉じた構え）と突き（口を開く）の姿勢、上腕 → 前腕 → 手首の鎖への 2 関節の IK（着いた足は地面に止め、浮かせて踏み替える）、歩きの C 字の胴のくねり、食いつき・息継ぎの顎、挟まれた時のばたつき。第3版は足裏に合わせて支持点と歩幅を変更し、配布の遊泳姿勢を使う。?newt=old で従来の形',
    todo: '2026-12-14 実機レビューで可動版の造形・質感を暫定承認、第2版の脚と浮きは実機不合格。第3版は実機の再評価待ち（歩きの踏み替え・顎の開き・泳ぎのたたみ・挟まれた暴れ方）',
  },
  {
    id: 'kawanina', ja: 'カワニナ', sci: 'Semisulcospira libertina', mm: CREATURE_SCALE.snail.mm, specimenMm: 36, measure: '殻高（本編の枠 snail の基準個体。標本は 36 mm。どちらも資料の 20〜50 mm の範囲）',
    source: { kind: 'specimen', label: 'ffish 標本', url: 'https://sketchfab.com/3d-models/5255dea89c4a4c69bdea79aa9cbda09d', license: 'CC BY 4.0', credit: FFISH('カワニナ Freshwater Snail, Semisulcospira libertina', '5255dea89c4a4c69bdea79aa9cbda09d') },
    existing: '本編のカワニナ（AquaFresh の snail）', habitat: { water: 'fresh', slot: 'snail', zone: '淡水槽の石の上' }, status: 'approved', lab: 'kawanina',
    body: '2026-12-14：近くは標本の殻（テクスチャの色を頂点の色へ）＋殻口に差し込む独立した軟体部、遠くは簡易版（KawaninaSpecimen。共通の詳細度 InstLod で殻が画面で約 17 ドットを越えると標本）。?kawanina=old で簡易版だけ',
    todo: '殻と身体の接続・収縮は実機再確認待ち。空の殻（挟める物 snailShell）は簡易版の形のまま',
    place: { tank: '主水槽（淡水。カワニナの枠 snail が今ある）', size: '本編の枠は殻高 23 mm（標本は 36 mm。どちらも資料の 20〜50 mm の範囲）。枠の 23 mm に合わせて縮める', system: 'FreshLife の snail（面に沿って這う・殻に引っ込む・食べると空の殻 snailShell が残る）', need: '近景の標本と軟体部の再確認。空の殻（挟める物）も同じ形に。主水槽では数画素なので遠景は今の形のまま' },
  },
  {
    id: 'aori', ja: 'アオリイカ', sci: 'Sepioteuthis lessoniana（種群）', mm: 300, measure: '外套長（キットの基準）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Squid & Shrimp Kit「aori」（輪郭 JSON・3 方向の写真・頂点の動き）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'marine', slot: 'new', zone: '海水槽の中層' }, status: 'approved', lab: 'aori',
    body: 'ひれの波・漕ぎ・ジェット・墨・体色の変化はキットの動きのまま（ホバリング・前後・旋回・逃避）',
    todo: '海水槽が本編に無い。外套長 30 cm はカニの 12 倍で、置くなら大きな水槽が要る',
    place: { tank: '大きな海水槽（外套長 300 mm はサワガニ甲幅の 12 倍。今の水槽の大きさでは泳ぐ場所が無い）', size: '外套長 300 mm（配布の m 単位から WORLD_PER_MM で 6.96 単位）', system: '配布の squid-kit.js の泳ぎ（自分で位置を決める。本編の AquaSwim とは別）', need: '海水の枠・大きな水槽。位置を本編から渡す接続（テナガエビの KitShrimp と同じ形）。カニを捕食する側としての扱い' },
  },
  {
    id: 'star', ja: 'イトマキヒトデ', sci: 'Patiria pectinifera', mm: 82, measure: '腕の先から先（標本の実測）',
    source: { kind: 'specimen', label: 'ffish 標本', url: 'https://sketchfab.com/3d-models/14319712a5f445fe8a1eb461eadf6527', license: 'CC BY 4.0', credit: FFISH('イトマキヒトデ Starfish, Patiria pectinifera', '14319712a5f445fe8a1eb461eadf6527') },
    existing: '標本室の試作（star。回転体）', habitat: { water: 'marine', slot: 'new', zone: '海水槽の岩・砂の上' }, status: 'approved', lab: 'star',
    body: '背面の青と朱の斑、腹面の歩帯溝を標本から焼き付けた。管足でゆっくり這う動きは未',
    todo: '腕の緩い曲げ（底に沿う）と這う動き、海水槽',
    place: { tank: '海水槽（海の生き物の枠が無い）', size: '腕の先から先 82 mm（標本の実測。STUDY_SCALE.starSpecimen）。標本室の回転体の試作 STUDY_SCALE.star は腕長 60 mm で、測る部位が違う', system: '無し（動かない標本）。這う動きは FreshLife の snail の面に沿う移動が近い', need: '海水の枠。腕の緩い曲げ（底に沿う）と管足で這う動き' },
  },
];

export const rosterById = (id: string) => CREATURE_ROSTER.find((r) => r.id === id);
