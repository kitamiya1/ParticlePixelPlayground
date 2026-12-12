# 標本室のモデル台帳

[制作工程](development.md) ／ [登録データ](../../src/aquarium/StudyCatalog.ts) ／ [縮尺](../../src/aquarium/AquaCreatureSize.ts) ／ [既存種の測定と出典](creature-scale/report.md)

ブラウザ版の `atlas.html` は通常セーブを開かない。標本を選んでドラッグで回し、歩行・静止・自動回転、第二の標本と実寸比、制作情報の粗い格子を比較できる。例は `atlas.html?id=home:fiddler&pair=home:mitten&scale=1`。矢印で回転、角括弧キーで切替。パッドは左スティックと左右バンパーを想定。観察窓の直接メッシュ／SDF と9ドット書体の比較は `mesh-ui.html`。一般の漢字は端末の日本語書体で表示。

132点のうち新規99、既存33。個別の ID・世界・計測長・形状・動きは登録データとそこから参照する [水辺](../../src/aquarium/StudyShore.ts)・[植物と設備](../../src/aquarium/StudyHabitats.ts)・[海と陸の生物](../../src/aquarium/StudyCreatures.ts)・[室内の道具と家具](../../src/aquarium/StudyHousehold.ts) が正。標準サワガニの甲幅 25 mm を 0.58 wu とする。作画用の近似値で、飼育条件や同居の判定には使わない。図鑑や製品資料は寸法・形態を参照した。外部画像、音、フォント、製品ロゴ、配布モデルの取り込みなし。メッシュは本リポジトリの形状と独自記述で生成。参照資料自体の再配布許諾は取得していない。

## カニの形状

本編候補はすべて `home:`。成体相当の代表甲幅で、脚と鋏は測らない。ガザミは横の棘を含む。既存の鋏・指・脚・口器の骨格、左右の把持点を使う。脚先や毛は画素に残るよう太くした。固有の器官の接触、習性、雌雄差、欠損と再生、成長段階での干渉、出現・移送・復元位置は通常プレイへの登録前に要検証。

| ID | 甲幅 mm | 形状試作と根拠 |
| --- | ---: | --- |
| sawagani | 25 | [既存](creature-scale/report.md)。本編の描画・物理・操作・保存を維持 |
| mitten | 60 | [国交省](https://www.cgr.mlit.go.jp/izumokasen/chumoku/fureai/01/files/fureai56.pdf#page=1)の暗褐色の甲と毛のある鋏。毛は束で表現 |
| redhand | 30 | [広島県](https://www.pref.hiroshima.lg.jp/soshiki/47/investigation-akategani.html)の雄。厚い四角い甲と赤い鋏。水辺の陸場を想定 |
| fiddler | 35 | [三重県](https://www.pref.mie.lg.jp/common/content/000967930.pdf#page=1)・[宮崎県総合博物館](https://miyazaki-archive.jp/museum/faq/doubutu/)。雄の右大鋏を選択。眼柄を強調 |
| swimmer | 150 | [加茂水族館](https://kamo-kurage.jp/shonaizukan/gazami/)。大きい個体。後脚のパドルと側棘 |
| box | 120 | [美ら海](https://www.oki-churaumi.jp/fishbook/1494836674/)・[寸法資料](https://zoobrary.jp/species/calappa-lophos)。トラフカラッパの丸い甲と虎斑の鋏。閉じて守る姿勢は未実装 |
| sponge | 100 | [カイカムリ](https://paleontology.sakura.ne.jp/kaikamuri.html)。後方二対は固定の背負い姿勢。持ち替えと専用の脚運びは未実装 |
| boxer | 8 | [小型の観察個体](https://www.youtube.com/watch?v=KMV3YB9U3O0)・[鳥羽水族館](https://aquarium.co.jp/diary/2014/08/12107)。両手の共生相手は一体の造形 |
| shore | 28 | [鳥取県](https://www.pref.tottori.lg.jp/secure/1032976/handbook_marinelife3.pdf#page=5)。歩脚の縞、掌の斑点 |

`pc:` 専用のオリジナル形状は clay（土の甲板）、ivy（鉤脚）、flat（薄甲）、titan（巨腕）、firefly（発光器）、thorn（棘）、wing（遊泳脚）、micro（極小）。固有能力と周囲への発光は未接続。leviathan は節ごとにひれを動かす仮想ボス候補。ruin は結晶の浮遊門。名前・寸法とも暫定。本編の出生・出現テーブルには登録しない。

## カニ以外の生物と水草

| ID | 代表長 mm | 根拠と実装範囲 |
| --- | ---: | --- |
| redBee / cherry | 25 / 23 | [紅白](https://www.aquariumdb.com/fish/crystal-red-shrimp/)・[赤](https://masukoap.com/aquacrypt/レッドチェリーシュリンプの飼い方と図鑑情報/) の成体相当。触角を除き既存エビの体軸と尾の重みを共有。品種の帯・背筋を変更 |
| medaka | 35 | [国交省](https://www.kkr.mlit.go.jp/daido/gaiyo/about/env-commit/mf3iqs000000046b-att/an_5-1-6-2_kekka_doubutsu-2.pdf#page=43)。成魚全長。小魚を細身に、口先を上に変更 |
| mudskipper | 80 | [広島県](https://www.pref.hiroshima.lg.jp/soshiki/47/investigation-tobihaze.html)の泥干潟のトビハゼ。口から尾までの概寸。背側の眼と動く胸びれ |
| hermit | 10 | [甲長](https://kids.yahoo.co.jp/zukan/animal/kind/invertebrate/0035.html)・[浦安](https://sanbanze-suisou.icurus.jp/hermitcrab_2/honyadokari)。殻を除く甲長。右の大鋏と巻貝を一体で造形 |
| hornwort | 200 | [琵琶湖環境科学研究センター](https://www.lberi.jp/iframe_dir/data/ceratophyllum-demersum/index.html)。短い株の茎。輪生の葉を二又に簡略化 |
| duckweed | 6 | [霞ヶ浦河川事務所](https://www.ktr.mlit.go.jp/kasumi/kasumi00089.html)。葉状体の長さ。裏に一本ずつ根を持つ |

既存の小魚、エビ、ドジョウ、ナマズ、トビケラ幼虫、カゲロウ幼虫、カワニナ、プラナリア、スナモグリは本編の形を流用。ゴカイ・カエル・イモリ・ザリガニは専用の動きと一緒に本編で確認。標本室のために別の形を作らない。

## 家具・生活用品・設備

- 家具23点は [住戸の ID と寸法](apartment/dimensions.md) をそのまま参照し、箱の面を直接描画。既存の配置・衝突は本編に残す。画面の幅は各部品を含めた外接幅。
- phone は [2012年頃の折りたたみ端末](https://www.docomo.ne.jp/support/product/p01e/spec.html) の閉時 111 × 51 mm を参考にした独自の筐体。キーを太くして蝶番で開閉。heater は [ジェックス](https://product.gex-fp.co.jp/fish/?cid=5&did=535&m=CatalogList) の本体長 116 mm を参考にカバー・吸盤・短いコードを表現。通電・加温なし。
- tower、mouse、speaker、book、thread、ruler、glue、food、bucket、pot、capsule は汎用の独自形状。参考は [ケース](https://www.monotaro.com/g/04273519/)、[有線マウス](https://www.elecom.co.jp/photo/ps1/M-K8URBK_s1.pdf#page=3)、[のり](https://my.ebook5.net/tombow/catalog2026_2027/)、[バケツ](https://item.rakuten.co.jp/vivahome/46113217/)。製品の特定型番を再現せず、実寸は暫定。可動・収納・破壊・結束・浮力・共通登録は別判定。

## 次の制作候補

- 池・河口のヨシノボリ、ミズムシ、タニシ、イトミミズ、ミジンコ、ヨコエビ、ハゼ。磯・海水のカエルウオ、共生エビ、ウミウシ、サンゴ。海生捕食者は専用槽を先に検討。
- ベタ、ディスカス、アピストグラマ、グッピー、オトシンクルス、ヤマトヌマエビ、硬水と洞窟の魚、ヤモリ、カマキリ、コオロギ、ハエなど。既存のザリガニ・ナマズの大型個体、ムカデ・タコ・ウツボ・モンハナシャコはボス候補に留める。
- 栽培用の変化、家電・引き出しの中身、電源・ろ材・保温灯・薬浴設備、洗面・玄関・園芸用品、玩具・アクセサリー。詳細な候補は統合仕様13章に対応する。

## 操作比較

[3つのコース](field-editor/registry.md#比較用の配置) でシオマネキ・ガザミ・アカテガニに体格と把持点を反映した。既存の操作個体へ比較用の外見と寸法を適用するため、種固有の成長・繁殖・生態・泳ぎ方は含めない。机の糸巻き・のり・本・PC本体・カプセル・マウスは配置比較のみ。可動部、つかみ、接続、通電は未実装。

## 水辺と道具の追加試作

次の32点は標本室と飼育比較のために作った。通常の水槽の出現、捕食・戦闘、把持や破損・通電、物語の条件には未登録。寸法の単位は mm。参照資料の中で個体差がある長さは代表値に丸めた。形態のみを参照したものは制作上の仮寸法。

| ID | モデルと計測 | 参照した特徴 |
| --- | --- | --- |
| star | イトマキヒトデ 腕長60 | [世界大百科事典](https://kotobank.jp/word/%E3%81%84%E3%81%A8%E3%81%BE%E3%81%8D%E3%81%B2%E3%81%A8%E3%81%A7-3143197)の浅い切れ込み。中央と腕を同じ面にした |
| urchin | キタムラサキウニ 殻径64 | [北海道](https://www.pref.hokkaido.lg.jp/sr/gid/fis084.html)の長短の棘 |
| anemone | ウメボシイソギンチャク 直径30 | [千葉県立中央博物館](https://www.chiba-muse.or.jp/umihaku/shizen/iso/shiho/umeboshi.htm)の開いた姿。触手の先を交互に揺らす |
| clam | アサリ 殻長40 | [北海道](https://www.pref.hokkaido.lg.jp/sr/gid/fis067.html)の大きさと[消費者庁](https://www.caa.go.jp/policies/policy/food_labeling/meeting_materials/assets/food_labeling_cms202_250731_07.pdf#page=9)の貝の模様 |
| clown / tetra | カクレクマノミ 全長100、カージナルテトラ 体長40 | [桂浜水族館](https://katurahama-aquarium.note.jp/n/n6876fcf137fe)の縁取りのある三本の帯と[動物図譜](https://animalpng.com/cardinal-tetra/)の配色。尾柄を中心に振る |
| axolotl | ウーパールーパー 全長200 | [東京動物園協会](https://www.tokyo-zoo.net/topics/news/ueno/5331_21482_2013-04-05.html)の外鰓と尾。脚は固定 |
| woodlouse | オカダンゴムシ 体長12 | [奈良教育大学](https://www.nara-edu.ac.jp/cnee/NUE-KINDER-INSECT-GUIDE/web-content/musipage/okadangomusi.html)の七対の脚。二群を交互に運ぶ |
| pc:clockfish | 時刻魚 全長120 | 仮想水槽専用の創作。ぜんまいと歯車。泳ぎの比較用 |

- grass は [Eleocharis](https://tropica.com/products/eleocharis-pusilla-mini?variant=53816292639058) の走出枝と草丈39、rhizome は [Bucephalandra](https://tropica.com/en/plants/plantdetails/Bucephalandrapygmaea%27WavyGreen%27%28139YLS%29/18758) の根茎と波打つ葉長50。alga は [千葉県立中央博物館](https://www.chiba-muse.or.jp/UMIHAKU/files/1521849666827/simple/note2.pdf#page=7) のアナアオサ、fern は [タマシダ](https://www.botanic.jp/plants-ta/tamasi.htm) の羽片、mangrove は [沖縄県](https://www.pref.okinawa.jp/_res/projects/default_project/_page_/001/004/860/mangurobu_syokusai_shishin.pdf#page=11) の支柱根を参考にした部分模型。leaf は落ち葉の創作。
- cube は [30 cm 水槽](https://product.gex-fp.co.jp/fish/?cid=317&id=1856&m=ProductListDetail)、vivarium は [小型ケース](https://product.gex-fp.co.jp/p_manuals/3028/RepteriorTV300.pdf#page=4) の外寸を参考に、枠と蓋受け・網蓋を表現。透明面は省略。airPump は [エアーポンプ](https://product.gex-fp.co.jp/p_manuals/1886/SILENTFORCE_2021.pdf#page=1) の幅、fan は [冷却ファン](https://product.gex-fp.co.jp/p_manuals/460/aquacoolfan.pdf#page=6) の奥行と羽根の回転、net は [魚網](https://product.gex-fp.co.jp/fish/?cid=358&id=1786&m=ProductListDetail) の枠幅を参照。いずれも既製品の再現を避けた独自形状。
- rack・rail・stone・filter・testVial・suction・valve・hose は本編機材を参考にした仮寸法。planter・console・calendar・pinboard は園芸と生活の痕跡の候補。写真と紙面の柄は幾何形状だけで構成。

## 海と陸の生物、古代生物の追加試作

いずれも標本室の形状試作。ボス候補の所属や正式配置、行動、接触、生活史は未確定。海水の大型種、陸生の種、通常の淡水生物は別の環境を想定する。

| ID | 計測 mm | 形と動きの根拠 |
| --- | --- | --- |
| octopus | 全長600 | [葛西臨海水族園](https://www.tokyo-zoo.net/kasai/encyclopedia/common-octopus/index.html)のマダコ。腕を曲げた姿で二列の吸盤を簡略化。付け根から八本が揺れる |
| moray | 全長800 | [かぎけん生物図鑑](https://zukan.kagiken.co.jp/kojimachi/fish-utsubo_large.html)のウツボ。褐色の網目と長い尾のうねり |
| mantis | 体長150 | [粟国アーカイブス](https://www.aguni-archive.jp/search/detail.jsp?id__=681)のモンハナシャコ。緑の胴体と鮮やかな付属肢。動きは触角 |
| turtle | 背甲長130 | [環境省](https://ikilog.biodic.go.jp/rl_rdb/a/952.html)のニホンイシガメ雄。長い尾と背甲、前後の指。通常生物で、ボスに使わない |
| tadpole | 全長50 | [WEB両爬図鑑](https://herpetology.raindrop.jp/pelophylax-porosus-porosus)のトウキョウダルマガエルの幼生。尾を振る。既存の成体への変態は未実装 |
| centipede | 体長120 | [奈良教育大学](https://www.nara-edu.ac.jp/cnee/NUE-KINDER-INSECT-GUIDE/web-content/musipage/tobizumukade.html)のトビズムカデ。頭から順に21対の脚の節を動かす |
| beetle / stag | 角を除く50、大顎を含む65 | [カブトムシ](https://www.env.go.jp/content/000074678.pdf#page=17)・[ノコギリクワガタ](https://www.env.go.jp/content/000118143.pdf#page=33)の雄。角と大顎、体色の差を付けた |
| ant / spider | 体長10 / 7 | [クロオオアリ](https://www.nara-edu.ac.jp/cnee/NUE-KINDER-INSECT-GUIDE/web-content/musipage/kuroooari.html)の働きアリと[アダンソンハエトリ](https://www.haetorihiroba.com/adanson)の雄。脚は三対と四対で歩行の位相を交互に変える |
| pc:radiodont / pc:trilobite | 全長600 / 60 | [蒲郡市生命の海科学館](https://www.city.gamagori.lg.jp/site/kagakukan/anomalo.html)・[三笠市立博物館](https://www.city.mikasa.hokkaido.jp/museum/detail_sp/00012415.html)。ひれを波打たせるアノマロカリスと、三つの縦の区画がある三葉虫。復元色は創作。PC内専用 |

## 室内の道具と家具（追加17点）

`atlas.html?id=home:microwave&pair=home:drawers&open=80&grip=1` で扉と上段を同時に動かせる。正面は +z。計測は mm、角度は度。閉じた状態を原点にし、把持候補の黄色い点は可動部と同じボーンで動く。実際の爪の到達判定や可動部の衝突・荷重、フィールド配置は未接続。実在品の寸法は目安にし、色・形・細部は独自に作った。

| ID | 模型・寸法の根拠 | 試す動き |
| --- | --- | --- |
| microwave | [パナソニックの単機能レンジ](https://panasonic.jp/range/products/NE-EH229/spec.html)の幅488、丸皿と扉の窓 | 左軸で99° |
| cooker | [象印の三合炊き](https://www.zojirushi.co.jp/syohin/rice/ricecooker/ns-nh/)の幅220、内釜とふた | 後ろに94° |
| drawers | [アイリスオーヤマの三段収納](https://www.irisplaza.co.jp/index.php?KB=SHOSAI&SID=K225808)の幅550、奥行410、高さ805 | 上の箱を中身ごと273引く |
| pedalBin / pencilTin / nurseryBox | ごみ箱幅240、筆箱幅190、隔離箱のふた幅160 | 後ろに96°、116°、106° |
| capsuleStand | [卓上機の寸法例](https://www.mod.go.jp/pco/kagawa/nyuusatsu/open36.pdf#page=6)から高さ540、幅310の玩具 | つまみ一回転。排出・抽選・課金なし |
| mediaBench / dishes / bottle / controller | テレビと台、マグと重ねた皿、ボトル、ゲームパッド | 固定 |
| wateringCan / toothbrushes / sandals / bioRings | じょうろ、歯みがきコップ、スリッパ、リングろ材 | 固定 |
| bow / strawHat | 幅27のリボン、直径32の麦わら帽子 | 装飾用の形状。遺伝や能力への影響なし |
