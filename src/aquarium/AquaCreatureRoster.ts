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
  /** 追加した回（無し = 2026-12-13 の 12 種。比較ページのまとめて比較を回ごとに分ける） */
  wave?: '2026-12-15' | '2026-12-16';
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
    habitat: { water: 'fresh', slot: 'new', zone: '石・流木の陰（夜行性）' }, status: 'introduced', lab: 'tenaga', game: 'aquarium.html?trial=lab&species=tenaga',
    body: '配布の骨・脚の逆運動学・長い第2胸脚・触角をそのまま。2026-12-13：倍率つきの群れの中で脚の接地点の座標がずれ、すべての歩脚が原点へ伸びていたのを直した（KitShrimpHerd.inKitSpace）。同日の実機レビューで直した後の歩行と造形を承認',
    todo: '2026-12-16 本編へ導入（AquaTenaga。殻は写真の投影 KIT_SHELL_T、昼は物陰・夜に探餌、カニへ腕を上げる威嚇と鋏の突き、雄どうしの押し合い、尾で後ろへ跳ねる逃避、挟まれると暴れる）。標準の水槽にはいない：フィールドエディターの「テナガエビの出現地点」を置く。残り：レッドビー・小魚の捕食（今は餌の粒・カゲロウの幼虫・プラナリアだけ）',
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

// ---- 2026-12-15 出会いの種類を増やす：配布キット（Fish Kit。CC0）の魚 13 種。形・頂点シェーダー・FishActor は配布のまま、
// 泳ぎ方と習性（砂に潜る・石にとまる・縄張り・膨らむ・巣穴）を AquaSwim の SWIM_STYLE と AquaLife に足した。
// 比較用水槽の属性「小魚の種」（フィールドエディター）と生き物検証場で置ける。標準の水槽には入れない（正式な生息環境は他担当・ユーザー）。
// 資料・基準個体・値の理由・未確認点は docs/aquarium/creature-roster/report.md
const kitFish = (id: string, ja: string, sci: string, mm: number, measure: string, water: Habitat, zone: string, body: string, todo: string, place: RosterPlace): RosterEntry => ({
  id, ja, sci, mm, measure, wave: '2026-12-15',
  source: { kind: 'kit', label: `なちゃっと水族館 Fish Kit「${id}」`, url: KIT, license: 'CC0 1.0' },
  habitat: { water, slot: 'fish', zone }, status: 'trial', lab: id, game: `aquarium.html?trial=lab&species=${id}`, body, todo, place,
});
const LAB_PLACE = (tank: string, mm: number, system: string, need = ''): RosterPlace => ({
  tank, size: `全長 ${mm} mm（サワガニ甲幅の ${(mm / 25).toFixed(1)} 倍）`, system, need: need || '比較用水槽の属性「小魚の種」と生き物検証場で置ける。標準の水槽への導入はユーザーの判断',
});
CREATURE_ROSTER.push(
  kitFish('kawamutsu', 'カワムツ', 'Nipponocypris temminckii', 100, '全長（成魚。キットは 10〜15 cm）', 'fresh', '渓流の淵の表層・木や岩の陰',
    '淵の表層に留まって落ちてくる虫を待ち、水面をよくつつく（surfacePick 0.7）。本物の餌（餌粒・水生昆虫の幼虫）にも寄る',
    '水面に落ちた虫（陸の生き物）を食べる仕組みが本編に無い。雄の婚姻色は配布の形のまま（季節で変えない）',
    LAB_PLACE('渓流の淡水槽（主水槽と同じ水。サワガニと同じ川にすむ）', 100, 'AquaLife の小魚＋SWIM_STYLE.kawamutsu')),
  kitFish('oikawa_male', 'オイカワ（雄・婚姻色）', 'Opsariichthys platypus', 130, '全長（成魚の雄。キットは 12〜15 cm）', 'fresh', '瀬の流れの速い浅い所',
    '速く泳ぎ（体長 1.8/秒）、強い流れに頭を向けて留まる（逆らえる流れ 9 体長/秒）。緩い群れ',
    '雌（配布の oikawa_female）は未導入。群れが全部婚姻色の雄なのは自然でない（雌と混ぜる仕組みが要る）',
    LAB_PLACE('流れのある淡水槽（循環ポンプの流速を上げた比較用水槽）', 130, 'AquaLife の小魚＋SWIM_STYLE.oikawa_male（走流性）')),
  kitFish('yoshinobori', 'ヨシノボリ', 'Rhinogobius sp.（属まで。配布の総称）', 60, '全長（成魚。資料は約 5 cm、大きい個体で 10 cm 前後）', 'fresh', '渓流の石の上',
    '腹びれの吸盤で石や流木の上にとまり（perch 0.7）、石から石へ短く跳ぶ（突進と惰性 0.95）。同じ種が 2.5 体長まで来ると突進して追い払う（縄張り）',
    '種は未同定（台帳の rockGoby は カワヨシノボリ。配布の形は総称）。雄が石の下に巣を作り卵を守る習性は未',
    LAB_PLACE('石の多い渓流の淡水槽', 60, 'AquaLife の小魚＋SWIM_STYLE.yoshinobori（底・石にとまる・縄張り）')),
  kitFish('kamatsuka', 'カマツカ', 'Pseudogobio esocinus', 100, '全長（若魚。成魚は 15〜20 cm）', 'fresh', '川の砂底',
    '砂底で口を寄せて砂ごと餌を探す。驚くと砂に潜って眼だけ出し（気づいて逃げる距離 0.35 倍）、さらに近づくと砂を巻き上げて跳び出す',
    '砂を吸って鰓から出す濾し方（口の伸び縮み）は配布の口の動きのまま。3 種（カマツカ・スナゴカマツカ・ナガレカマツカ）の区別は未',
    LAB_PLACE('砂底の淡水槽', 100, 'AquaLife の小魚＋SWIM_STYLE.kamatsuka（底・驚くと潜る）')),
  kitFish('shimadojou', 'シマドジョウ', 'Cobitis biwae（種群）', 90, '全長（成魚。キットは 8〜11 cm）', 'fresh', '川の砂底',
    '昼は砂に体を埋めて頭を出して休み、夜に動く。驚いた後も砂に潜る',
    '「体を埋めて頭を出す」は一般的な記載で、今回の調査で一次資料を確かめていない。種群の区別は未',
    LAB_PLACE('砂底の淡水槽', 90, 'AquaLife の小魚＋SWIM_STYLE.shimadojou（底・夜行・潜る）')),
  kitFish('donko', 'ドンコ', 'Odontobutis obscura', 100, '全長（若魚。成魚は 12〜20 cm）', 'fresh', '淵の岩陰',
    '岩陰の底でじっと待ち（定位 80%）、近づいた獲物を大きな口で吸い込む（口に入る大きさ 体長の 0.3）。夜に動く',
    '待ち伏せの吸い込み（口の急な開き）は配布の口の動きのまま。カニを食べる捕食は戦闘・捕食の担当と決める（今は餌粒・水生昆虫など）。夜行性は一般的な記載で未確認',
    LAB_PLACE('岩の多い淡水槽', 100, 'AquaLife の小魚＋SWIM_STYLE.donko（底・夜行・大きな口）')),
  kitFish('yamame', 'ヤマメ（幼魚）', 'Oncorhynchus masou masou', 120, '全長（川で暮らす幼魚・パー。成魚は 15〜22 cm 以上）', 'fresh', '渓流の流れの筋',
    '流れに頭を向けて定位し（逆らえる流れ 12 体長/秒）、流れてくる物・水面の物に跳びつく。単独で縄張りを持ち（3 体長）、跳び出しは速い（18 体長/秒）',
    'パーマーク（幼魚の斑）は配布の形のまま。降海型（サクラマス）・成魚は未',
    LAB_PLACE('流れのある渓流の淡水槽', 120, 'AquaLife の小魚＋SWIM_STYLE.yamame（走流性・縄張り）')),
  kitFish('motsugo', 'モツゴ', 'Pseudorasbora parva', 70, '全長（成魚。キットは 6〜9 cm）', 'fresh', '池・水路の中・下層',
    '池や水路で緩く群れ、底や物の表面・水面を何でもつつく',
    '雄の婚姻色（黒くなる）は未',
    LAB_PLACE('池の淡水槽', 70, 'AquaLife の小魚＋SWIM_STYLE.motsugo')),
  kitFish('kusafugu', 'クサフグ', 'Takifugu alboplumbeus', 100, '全長（成魚。資料は 10〜25 cm、最大 15 cm とする資料も）', 'brackish', '河口・干潟の砂底',
    '胸びれでゆっくり泳ぐ。カニに挟まれる・すぐ近くまで来られると水を飲んで体の幅と高さが 1.75 倍に膨らみ（数秒保ってゆっくり戻る）、膨らむと速く泳げない。夜は砂に潜って休む（埋没習性）',
    '膨らみは体全体の拡大で、腹だけが膨らむ形・皮の小さな棘は未。毒（食べた捕食者への影響）は未。夜に潜る時間帯は資料で未確認',
    LAB_PLACE('汽水・海水の水槽（干潟・河口）', 100, 'AquaLife の小魚＋SWIM_STYLE.kusafugu（膨らむ・夜に潜る）')),
  kitFish('bora', 'ボラ（幼魚）', 'Mugil cephalus', 80, '全長（河口に群れる幼魚。成魚は 40〜50 cm 以上）', 'brackish', '河口の水面近く',
    '水面近くを密な群れで泳ぎ（揃える 3.5・寄る 7 体長）、水面をつつく',
    '水面から跳ねる動きは未',
    LAB_PLACE('汽水・海水の水槽（河口）', 80, 'AquaLife の小魚＋SWIM_STYLE.bora（上層の密な群れ）')),
  kitFish('gonzui', 'ゴンズイ（幼魚）', 'Plotosus japonicus', 70, '全長（群れる幼魚。キットは 12〜15 cm）', 'marine', '磯の岩礁の底',
    '密に寄り集まった玉（ゴンズイ玉。離れる 0.45・寄る 9 体長）のまま底の近くを動く',
    '胸びれ・背びれの毒の棘（触ったカニへの影響）は戦闘・防御の担当と決める。ひげで底を探る動きは配布のまま',
    LAB_PLACE('海水槽（磯）', 70, 'AquaLife の小魚＋SWIM_STYLE.gonzui（玉になる群れ）')),
  kitFish('chinanago', 'チンアナゴ', 'Heteroconger hassi', 350, '全長（資料は 30〜40 cm。ふだん見えるのは 3 分の 1 ほど）', 'marine', '海水槽の砂底（巣穴の群れ）',
    '砂に掘った巣穴から体の 35% を出し、流れの来る方へ頭を傾けてついばむ。カニが出ている長さの 1.6 倍まで近づくと素早く引っ込み、近くの仲間も続く。夜は巣穴の中。挟まれて離されると放された所に巣穴を掘る。砂より下は描かない',
    '体の S 字の曲がり（傾きだけで表す）。巣穴の穴の形（砂面のくぼみ）は未。引っ込む距離の実測値は資料に無く推定',
    LAB_PLACE('砂底の厚い海水槽', 350, 'AquaLife の小魚＋SWIM_STYLE.chinanago（garden：巣穴の出し入れ）', '比較用水槽の属性「小魚の種」と生き物検証場で置ける（出している長さで水槽の大きさを判定）。標準の水槽への導入はユーザーの判断')),
  kitFish('kyusen', 'キュウセン', 'Parajulis poecilepterus', 150, '全長（成魚。キットは 15〜25 cm）', 'marine', '磯の砂地と岩の境',
    '昼は胸びれで泳いで底の小動物を探し、夜は砂の中に全身を潜らせて眠る（近づかれても気づきにくい）',
    '「夜は砂に潜って眠る」は一般的な記載で、今回の調査で一次資料を確かめていない。雌雄で色が違う（配布の形がどちらかは未確認）',
    LAB_PLACE('海水槽（磯の砂地）', 150, 'AquaLife の小魚＋SWIM_STYLE.kyusen（夜は砂の中）')),
);

// ---- 2026-12-16 大きな魚：配布キット（Fish Kit。CC0）のブラックバス・アロワナ 2 種・コイと錦鯉 4 品種。形・頂点シェーダー・FishActor は配布のまま、
// 泳ぎ方と習性（待ち伏せの突進・水面の跳躍・底をあさる・カニを怖がらない）を AquaSwim の SWIM_STYLE（strike・leap・grub・bold）と AquaLife.bigFish に足した。
// 資料・基準個体・値の理由・未確認点は docs/aquarium/creature-fish1216/report.md
const bigFish = (id: string, ja: string, sci: string, mm: number, measure: string, zone: string, body: string, todo: string, tank: string, system: string): RosterEntry => ({
  ...kitFish(id, ja, sci, mm, measure, 'fresh', zone, body, todo, LAB_PLACE(tank, mm, system)), wave: '2026-12-16',
});
const KOI_BODY = '底近くを緩い群れで泳ぎ、口を伸ばして底の砂泥ごと長く吸い（頭を下げて 0.7〜1.6 秒）、鰓から泥を出す（濁りが立ち、ほかの魚が寄ってくる）。胃が無く一日中あさる。餌粒が浮けば水面へ上がる。口先に触れたカニを押しのける（食べない）。カニから逃げる距離はふつうの 0.45 倍';
const KOI_TODO = '口の伸び出し（吻の伸出）は配布の口の動きのまま。濁りは共通の砂煙り（AquaStir）で、水全体の濁りは変わらない。品種の色は配布の形のまま（成長で模様は変えない）';
CREATURE_ROSTER.push(
  bigFish('blackbass', 'ブラックバス（オオクチバス・若魚）', 'Micropterus salmoides', 150, '全長（2 年目ほどの若魚。キットは 30〜40 cm）', '池・湖の岸の物陰',
    '物陰で頭を前へ向けて留まり（定位 65%）、口に入る獲物が前方 2.4 体長に来ると C 字の一打ちで突進して大きな口で吸い込む（口に入る大きさ 体長の 0.3）。口に入る大きさのカニにはゆっくり向きを合わせて寄り、吸い込んで硬い殻を吐き出す（カニは前へ押し出されて跳ねる。食べられない）。カニを怖がらない（逃げる距離 0.12 倍）',
    '小魚（メダカなど）を食べる捕食は未（水槽の魚が減るため）。吸い込みの口の開きは配布の口の動きのまま。特定外来生物（飼育・放流は法律で禁止）であることを図鑑の説明に出していない',
    '池の淡水槽（物陰のある比較用水槽）', 'AquaLife の小魚＋SWIM_STYLE.blackbass（strike・bold）'),
  bigFish('silverarowana', 'シルバーアロワナ（若魚）', 'Osteoglossum bicirrhosum', 180, '全長（若魚。キットは 60〜90 cm）', '熱帯の大きな淡水槽の水面近く',
    '水面のすぐ下（水深の 85〜97%）を体をほとんど曲げずにゆっくり巡回する。水面より上にいる口に入る大きさのカニ（流木・岸・水草の上）の真下へ回り、体の 0.6 倍まで跳び上がって当てて水へ落とす。水面の餌をつつく時もときどき跳ぶ（水槽の縁より上へは跳ばない）。同じ種を追い払う',
    '水面の虫・陸の生き物を食べる仕組みが本編に無い（跳ぶ相手はカニと水面の餌）。別の水槽は水面の波紋を描かないので、跳ぶ・落ちる水しぶきは主水槽だけ。成長で体が長くなる変化は未',
    '熱帯の大きな淡水槽（奥行き 9.2 以上。成魚は 1 m 級の水槽が要る）', 'AquaLife の小魚＋SWIM_STYLE.silverarowana（leap・territory・bold）'),
  bigFish('asianarowana', 'アジアアロワナ（紅龍・若魚）', 'Scleropages formosus（スーパーレッド系統）', 180, '全長（若魚。キットは 50〜70 cm）', '熱帯の大きな淡水槽の上層',
    'シルバーと同じく水面のすぐ下を巡回し、水面より上のカニへ跳ぶ（体の 0.45 倍まで）。体高がありやや深い所も使う。同じ種を追い払う',
    'ワシントン条約の附属書 I の種（取引の登録）であることは図鑑に出していない。発色（紅）は配布の形のまま（成長・照明での変化は未）',
    '熱帯の大きな淡水槽（奥行き 9.2 以上）', 'AquaLife の小魚＋SWIM_STYLE.asianarowana（leap・territory・bold）'),
  bigFish('magoi', 'コイ（真鯉・若魚）', 'Cyprinus carpio', 150, '全長（若魚。キットは 50〜60 cm）', '池・川の淵の砂泥底', KOI_BODY, KOI_TODO,
    '池の淡水槽（砂泥の底床）', 'AquaLife の小魚＋SWIM_STYLE.magoi（grub・bold）'),
  bigFish('koi_kohaku', '錦鯉（紅白・若魚）', 'Cyprinus carpio（改良品種）', 150, '全長（若魚。キットは 30〜60 cm）', '池（観賞池）', KOI_BODY, KOI_TODO,
    '池の淡水槽。比較用水槽の「錦鯉 4 品種」で 4 品種が混ざる', 'AquaLife の小魚＋SWIM_STYLE（真鯉と同じ）。FishGroup.mix'),
  bigFish('nishikigoi', '錦鯉（大正三色・若魚）', 'Cyprinus carpio（改良品種）', 150, '全長（若魚。キットは 30〜60 cm）', '池（観賞池）', KOI_BODY, KOI_TODO,
    '池の淡水槽（錦鯉 4 品種）', 'AquaLife の小魚＋SWIM_STYLE（真鯉と同じ）。FishGroup.mix'),
  bigFish('koi_showa', '錦鯉（昭和三色・若魚）', 'Cyprinus carpio（改良品種）', 150, '全長（若魚。キットは 50〜60 cm）', '池（観賞池）', KOI_BODY, KOI_TODO,
    '池の淡水槽（錦鯉 4 品種）', 'AquaLife の小魚＋SWIM_STYLE（真鯉と同じ）。FishGroup.mix'),
  {
    ...kitFish('ishigakikaeruuo', 'イシガキカエルウオ', 'Ecsenius yaeyamaensis', 50, '全長（成魚。最大約 60 mm）', 'marine', '浅い礁の岩・生きたサンゴの上',
      '岩の上に腹びれで止まって頭を上げ（定位 75%）、岩の表面を短くついばむ。驚くと岩陰へ跳んで逃げる。同じ種を追い払う（縄張り 3 体長）',
      '同種の 3D 素材が無いため、配布キットの手順（fishgen）で作った。資料画像は実写（iNaturalist の CC BY・CC BY-SA）と照合した生成画像。岩の穴への出入り・藻の食べ跡は未。サンゴは本編に無い',
      LAB_PLACE('海水の比較用水槽（岩組み）', 50, 'AquaLife の小魚＋SWIM_STYLE.ishigakikaeruuo（perch・territory）')),
    wave: '2026-12-16',
    source: { kind: 'existing', label: '配布キットの手順で作った試作（2026-12-16。資料画像は実写と照合した生成画像）', url: 'docs/aquarium/creature-fish1216/report.md', license: '本プロジェクト' },
  },
  bigFish('koi_ogon', '錦鯉（山吹黄金・若魚）', 'Cyprinus carpio（改良品種）', 150, '全長（若魚。キットは 50〜60 cm）', '池（観賞池）', KOI_BODY, KOI_TODO,
    '池の淡水槽（錦鯉 4 品種）', 'AquaLife の小魚＋SWIM_STYLE（真鯉と同じ）。FishGroup.mix'),
);

export const rosterById = (id: string) => CREATURE_ROSTER.find((r) => r.id === id);
