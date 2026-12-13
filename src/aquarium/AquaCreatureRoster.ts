// カニ以外の生き物の制作（2026-12-13）の登録表。種ごとの素材・実寸・品質の状態・承認後に置く生息環境を 1 か所にまとめる。
// 比較ページ（model-lab.html?id=batch）はこの表から「まとめて比較」を作り、本編の試し（?kitfish=）の対象もここで分かる。
// 品質承認（status: 'adopted'）までは本編の標準の出現・保存・個体数を変えない。承認後は habitat.slot の枠へ入れる。
// 資料・数値の理由・未確認点は docs/aquarium/creature-batch/report.md、素材の条件は docs/aquarium/model-ledger.md。
import type { Habitat, SpeciesId } from './AquaPopulation';

/** 品質の状態：試作（比較ページと URL 指定の本編）・標本（図鑑・比較用。動きなし）・既存を再利用・正式採用 */
export type RosterStatus = 'trial' | 'specimen' | 'reuse' | 'adopted';

export interface RosterSource {
  /** kit = なちゃっと水族館の配布キット（CC0 1.0）・specimen = ffish.asia / floraZia.com の標本（Objaverse 版。取得物の記載 CC BY 4.0）・existing = 本編の既存の形 */
  kind: 'kit' | 'specimen' | 'existing';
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
  /** 基準個体の実寸（mm）と測定部位 */
  mm: number;
  measure: string;
  source: RosterSource;
  /** 本編の既存の形（再利用・比較の相手） */
  existing?: string;
  /** 承認後に置く所：水質・本編の枠（既存の種の枠。new = 新しい枠が要る）・場所の説明 */
  habitat: { water: Habitat; slot: SpeciesId | 'new'; zone: string };
  status: RosterStatus;
  /** 比較ページの id（model-lab.html?id=） */
  lab: string;
  /** 本編で試す URL（保存なし） */
  game?: string;
  /** 種固有の体と動きで反映したこと */
  body: string;
  /** 承認までに残っていること */
  todo: string;
}

const KIT = 'https://cda-social.github.io/aquarium/models-gallery.html';
const FFISH = (title: string, uid: string) => `ffish.asia / floraZia.com「${title}」（https://sketchfab.com/3d-models/${uid}）。Objaverse 版を軽量化し、色を焼き直した（CC BY 4.0）`;

export const CREATURE_ROSTER: RosterEntry[] = [
  // ---- 魚類（配布の Fish Kit：形の準備・頂点シェーダー・FishActor をそのまま。泳ぎ方は AquaSwim の SWIM_STYLE）
  {
    id: 'takahaya', ja: 'タカハヤ', sci: 'Rhynchocypris oxycephalus jouyi', mm: 90, measure: '全長（成魚）',
    source: { kind: 'existing', label: '制作キットの手順で作った試作（PR #105・#106）', url: 'docs/aquarium/creature-model-method/report.md', license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '渓流の淵・岩陰の底層' }, status: 'trial', lab: 'takahaya', game: 'aquarium.html?nosave&kitfish=takahaya',
    body: '底層を緩い群れで泳ぎ、強い流れにも頭を向けて留まる（走流性 1・逆らえる流れ 8 体長/秒）',
    todo: 'ffish の可動版（動き 1）は取得できず（Objaverse に無い）。実機で泳ぎと渓流の流れへの反応を評価',
  },
  {
    id: 'dojou', ja: 'ドジョウ', sci: 'Misgurnus anguillicaudatus', mm: 65, measure: '全長（本編の底魚 loach と同じ若魚。成魚は 10〜14 cm）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「dojou」', url: KIT, license: 'CC0 1.0' }, existing: '本編の底魚（AquaBottomFish の loach。潜砂つき）',
    habitat: { water: 'fresh', slot: 'loach', zone: '砂泥の底' }, status: 'trial', lab: 'dojou', game: 'aquarium.html?nosave&kitfish=dojou',
    body: '底に腹をつけて休み（浮き袋が小さく沈む）、夜に動く。うなぎ型の連続した波で泳ぎ、ときどき水面へ上がって空気を吸う',
    todo: '本編の底魚（潜砂・ひげ）へ形をつなぐ。今の試しは小魚の枠で動かすので潜砂しない',
  },
  {
    id: 'guppy', ja: 'グッピー', sci: 'Poecilia reticulata', mm: 35, measure: '全長（雄。標本室の guppy と同じ）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「guppy」（改良品種の雄）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '水草の多い止水の上層' }, status: 'trial', lab: 'guppy', game: 'aquarium.html?nosave&kitfish=guppy',
    body: '上層を絶えず泳いで緩く集まり、水面の餌をよくつつく。大きな尾びれの透けはキットの柔らかいひれのまま',
    todo: '雌と稚魚は未制作。改良品種なので自然の川には置かない',
  },
  {
    id: 'cardinal', ja: 'カージナルテトラ', sci: 'Paracheirodon axelrodi', mm: 40, measure: '全長',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「cardinal」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'fish', zone: '熱帯の水草水槽の中・下層' }, status: 'trial', lab: 'cardinal', game: 'aquarium.html?nosave&kitfish=cardinal',
    body: '中・下層で密な群れ（離れる 0.7・揃える 3.5・寄る 7 体長）を作り、夜は散って低く休む',
    todo: '夜の体色の褪色は未対応。熱帯の水槽（新しい水槽の設定）が要る',
  },
  {
    id: 'kakurekumanomi', ja: 'カクレクマノミ', sci: 'Amphiprion ocellaris', mm: 100, measure: '全長（標本室の clown と同じ。キットは 7〜10 cm）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「kakurekumanomi」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'marine', slot: 'new', zone: '海水槽のイソギンチャクのそば' }, status: 'trial', lab: 'kakurekumanomi', game: 'aquarium.html?nosave&kitfish=kakurekumanomi',
    body: '胸びれで漕いで小回りし（曲がる速さ 4.6 rad/s）、隠れ家のそばで留まる（定位 60%）。群れは作らない',
    todo: '海水槽とイソギンチャク（宿主）が本編に無い。淡水の主水槽には置かない',
  },
  {
    id: 'mahaze', ja: 'マハゼ', sci: 'Acanthogobius flavimanus', mm: 150, measure: '全長',
    source: { kind: 'kit', label: 'なちゃっと水族館 Fish Kit「mahaze」', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'brackish', slot: 'new', zone: '汽水の砂泥底' }, status: 'trial', lab: 'mahaze', game: 'aquarium.html?nosave&kitfish=mahaze',
    body: '腹びれ（吸盤）で底に止まり、短く突進しては止まる（突進と惰性 0.9）。底へ沈んで休む',
    todo: '汽水の水槽が要る。150 mm は本編のカニより大きく、捕食・被食の関係を決めてから置く',
  },
  // ---- その他
  {
    id: 'tenaga', ja: 'テナガエビ', sci: 'Macrobrachium nipponense', mm: 70, measure: '体長（額角先端〜尾節。長い腕を除く）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Squid & Shrimp Kit「tenaga」（骨つき glb・逆運動学）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'fresh', slot: 'new', zone: '石・流木の陰（夜行性）' }, status: 'trial', lab: 'tenaga',
    body: '配布の骨・脚の逆運動学・長い第2胸脚・触角をそのまま。レッドビーと同じ型で動かす',
    todo: '本編の色の決め方（殻の写真の投影）と習性（夜行性・縄張り・長い腕での威嚇と捕食）が未。カニより大きい捕食者として扱いを決める',
  },
  {
    id: 'crayfish', ja: 'アメリカザリガニ', sci: 'Procambarus clarkii', mm: 94, measure: '体長（額角〜尾節。標本の実測）',
    source: { kind: 'specimen', label: 'ffish 標本（雄）', url: 'https://sketchfab.com/3d-models/2c8fd6e8f66742c48644fe725241c1a8', license: 'CC BY 4.0', credit: FFISH('アメリカザリガニ ♂ Swamp Crayfish, Procambarus clarkii', '2c8fd6e8f66742c48644fe725241c1a8') },
    existing: '本編の外敵（AquaCrayfish・crayfishModel。把持・欠損・再生つき）', habitat: { water: 'fresh', slot: 'crayfish', zone: '水路・池（今の外敵の住処）' }, status: 'specimen', lab: 'crayfish',
    body: '本編は既存の関節つきの形と動き（鋏・歩脚・腹節・欠損と再生）を再利用。標本は図鑑と比較用',
    todo: '本編の形を標本へ近づけるには、鋏・歩脚・腹節を部位ごとに再構成して既存の関節へ合わせる（次の段階）',
  },
  {
    id: 'newt', ja: 'アカハライモリ', sci: 'Cynops pyrrhogaster', mm: 75, measure: '全長',
    source: { kind: 'existing', label: '本編のイモリ（AquaNewt。泳ぎ・歩き・捕食つき）', url: 'docs/aquarium/newt.md', license: '本プロジェクト' },
    existing: '本編のイモリ', habitat: { water: 'fresh', slot: 'newt', zone: '主水槽の浅瀬と陸' }, status: 'reuse', lab: 'batch',
    body: '本編の四肢と尾の動き・接地・捕食をそのまま再利用（PR #74 で衝突・接地を改善済み）',
    todo: 'ffish の可動版（23,030面・動き 1）は Objaverse に無く取得できず。手動取得できれば皮の質感の比較から',
  },
  {
    id: 'kawanina', ja: 'カワニナ', sci: 'Semisulcospira libertina', mm: 36, measure: '殻高（標本の実測）',
    source: { kind: 'specimen', label: 'ffish 標本', url: 'https://sketchfab.com/3d-models/5255dea89c4a4c69bdea79aa9cbda09d', license: 'CC BY 4.0', credit: FFISH('カワニナ Freshwater Snail, Semisulcospira libertina', '5255dea89c4a4c69bdea79aa9cbda09d') },
    existing: '本編のカワニナ（AquaFresh の snail）', habitat: { water: 'fresh', slot: 'snail', zone: '淡水槽の石の上' }, status: 'specimen', lab: 'kawanina',
    body: '本編では数画素の小さな生き物なので既存の形を維持。標本は 4,000 三角形・512² で図鑑・比較用',
    todo: '本編へ使うなら殻だけ標本へ差し替え、軟体部と殻口のつながりを補う',
  },
  {
    id: 'aori', ja: 'アオリイカ', sci: 'Sepioteuthis lessoniana（種群）', mm: 300, measure: '外套長（キットの基準）',
    source: { kind: 'kit', label: 'なちゃっと水族館 Squid & Shrimp Kit「aori」（輪郭 JSON・3 方向の写真・頂点の動き）', url: KIT, license: 'CC0 1.0' },
    habitat: { water: 'marine', slot: 'new', zone: '海水槽の中層' }, status: 'trial', lab: 'aori',
    body: 'ひれの波・漕ぎ・ジェット・墨・体色の変化はキットの動きのまま（ホバリング・前後・旋回・逃避）',
    todo: '海水槽が本編に無い。外套長 30 cm はカニの 12 倍で、置くなら大きな水槽が要る',
  },
  {
    id: 'star', ja: 'イトマキヒトデ', sci: 'Patiria pectinifera', mm: 82, measure: '腕の先から先（標本の実測）',
    source: { kind: 'specimen', label: 'ffish 標本', url: 'https://sketchfab.com/3d-models/14319712a5f445fe8a1eb461eadf6527', license: 'CC BY 4.0', credit: FFISH('イトマキヒトデ Starfish, Patiria pectinifera', '14319712a5f445fe8a1eb461eadf6527') },
    existing: '標本室の試作（star。回転体）', habitat: { water: 'marine', slot: 'new', zone: '海水槽の岩・砂の上' }, status: 'specimen', lab: 'star',
    body: '背面の青と朱の斑、腹面の歩帯溝を標本から焼き付けた。管足でゆっくり這う動きは未',
    todo: '腕の緩い曲げ（底に沿う）と這う動き、海水槽',
  },
];

export const rosterById = (id: string) => CREATURE_ROSTER.find((r) => r.id === id);
