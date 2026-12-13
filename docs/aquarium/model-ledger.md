# 標本室のモデル台帳

[制作工程](development.md) ／ [登録データ](../../src/aquarium/StudyCatalog.ts) ／ [縮尺](../../src/aquarium/AquaCreatureSize.ts) ／ [既存種の測定と出典](creature-scale/report.md)

ブラウザ版の `atlas.html` は通常セーブを開かない。標本を選んでドラッグで回し、歩行・静止・自動回転、第二の標本と実寸比、制作情報の粗い格子を比較できる。例は `atlas.html?id=home:fiddler&pair=home:mitten&scale=1`。矢印で回転、角括弧キーで切替。パッドは左スティックと左右バンパーを想定。観察窓の直接メッシュ／SDF と9ドット書体の比較は `mesh-ui.html`。一般の漢字は端末の日本語書体で表示。

163点のうち新規130、既存33。個別の ID・世界・計測長・形状・動きは登録データとそこから参照する [水辺](../../src/aquarium/StudyShore.ts)・[植物と設備](../../src/aquarium/StudyHabitats.ts)・[海と陸の生物](../../src/aquarium/StudyCreatures.ts)・[室内の道具と家具](../../src/aquarium/StudyHousehold.ts) が正。標準サワガニの甲幅 25 mm を 0.58 wu とする。作画用の近似値で、飼育条件や同居の判定には使わない。図鑑や製品資料は寸法・形態を参照した。参照資料自体の再配布許諾は取得していない。

主水槽では[配布キットのメダカ](fish-swim/report.md)と[配布キットのレッドビー](redbee/report.md)（2026-12-13 正式採用）を標準で読む。タカハヤはURL指定の試作。キット関連の模型・画像は `public/creature-kit/` に、配布コードは `src/vendor/creature-kit/` に置く（[制作手法とCC0の範囲](creature-model-method/report.md)）。

## カニの形状

### 操作するサワガニ（2026-12-13 正式採用）

| モデル | 構造と由来 | 扱い |
|---|---|---|
| クラシック | 従来のSDF造形、25骨 | 初期値、既存セーブの標準 |
| リアル・赤褐色型 | [ffish.asia / floraZia.com の可動GLB](https://sketchfab.com/3d-models/35559c2236d04c1a80ccbe08cae863c6)（CC0）。原本の関節・写真と小鋏の鏡映、11,736面 | 正式採用、今後のリアル系カニの品質基準 |
| リアル・青灰色型 | 同じ原本・87行列・2048²の写真を共有し、頂点の色を変更 | 正式採用、同じ身体寸法と操作 |
| 標準候補（断面転写） | [旧資料と再生成手順](crab-lab.md) | 不採用。専用の断面・写真データを配布から除外 |

甲幅25 mmを0.58 wuとして比較。リアルの手首から指先は初期約0.281 wu、左右別に成長する。標本室の種IDは維持。操作中の選択は端末単位で、[記録と確認手順](crab-lab.md#正式採用)を参照。

### 標本室の比較対象

本編候補はすべて `home:`。成体相当の代表甲幅で、脚と鋏は測らない。ガザミは横の棘を含む。既存の鋏・指・脚・口器の骨格、左右の把持点を使う。脚先や毛は画素に残るよう太くした。固有の器官の接触、習性、雌雄差、欠損と再生、成長段階での干渉、出現・移送・復元位置は通常プレイへの登録前に要検証。

| ID | 甲幅 mm | 形状試作と根拠 |
| --- | ---: | --- |
| sawagani | 25 | [縮尺](creature-scale/report.md)。本編の操作個体は上記3種類から選択 |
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
| medaka | 35 | [国交省](https://www.kkr.mlit.go.jp/daido/gaiyo/about/env-commit/mf3iqs000000046b-att/an_5-1-6-2_kekka_doubutsu-2.pdf#page=43)。標本室の成魚全長。旧小魚を細身に、口先を上に変更 |
| shrimp（主水槽のレッドビー） | 25 | 2026-12-13 正式採用。実機で承認された造形・色彩、歩脚と関節、脚先の接地、触角、採食を維持する。配布の骨つき glb・`shrimp-kit.js`（逆運動学）に、習性（`AquaRedBee.ts`）と体の上乗せ（`RedBeeBody.ts`）を足し、姿勢を共通の仕組みで間引く。体長・生息数・捕獲判定・保存は従来のエビ枠のまま。**今後のエビ類の品質基準**（[採用基準](creature-model-method/making/README.md#エビ類の採用基準)・[採用記録](redbee/report.md#9-正式採用2026-12-13)） |
| fish（主水槽のメダカ） | 40 | 実機承認時の全長と捕獲判定を維持。配布の形・ひれ・FishActorと本編の遊泳を使用。[採用記録](fish-swim/report.md) |
| takahaya（試作） | 90 | [Honda 釣魚図鑑](https://www.honda.co.jp/fishing/picture-book/takahaya/)：通常 10 cm・最大 13 cm（全長）。成魚の全長 90 mm を基準に、配布キットの手順（生成画像 2 枚 → Blender の fishgen）で glb を作成。本編では `aquarium.html?kitfish=takahaya` のときだけ小魚と同じ長さで描く（当たり判定・食べる大きさを変えないため）。[制作手法](creature-model-method/report.md) |
| mudskipper | 80 | [広島県](https://www.pref.hiroshima.lg.jp/soshiki/47/investigation-tobihaze.html)の泥干潟のトビハゼ。口から尾までの概寸。背側の眼と動く胸びれ |
| hermit | 10 | [甲長](https://kids.yahoo.co.jp/zukan/animal/kind/invertebrate/0035.html)・[浦安](https://sanbanze-suisou.icurus.jp/hermitcrab_2/honyadokari)。殻を除く甲長。右の大鋏と巻貝を一体で造形 |
| hornwort | 200 | [琵琶湖環境科学研究センター](https://www.lberi.jp/iframe_dir/data/ceratophyllum-demersum/index.html)。短い株の茎。輪生の葉を二又に簡略化 |
| duckweed | 6 | [霞ヶ浦河川事務所](https://www.ktr.mlit.go.jp/kasumi/kasumi00089.html)。葉状体の長さ。裏に一本ずつ根を持つ |

標本室の小魚は旧模型を維持。エビ、ドジョウ、ナマズ、トビケラ幼虫、カゲロウ幼虫、カワニナ、プラナリア、スナモグリは本編の形を流用。ゴカイ・カエル・イモリ・ザリガニは専用の動きと一緒に本編で確認。

## 家具・生活用品・設備

- 家具23点は [住戸の ID と寸法](apartment/dimensions.md) をそのまま参照し、箱の面を直接描画。既存の配置・衝突は本編に残す。画面の幅は各部品を含めた外接幅。
- phone は [2012年頃の折りたたみ端末](https://www.docomo.ne.jp/support/product/p01e/spec.html) の閉時 111 × 51 mm を参考にした独自の筐体。キーを太くして蝶番で開閉。heater は [ジェックス](https://product.gex-fp.co.jp/fish/?cid=5&did=535&m=CatalogList) の本体長 116 mm を参考にカバー・吸盤・短いコードを表現。通電・加温なし。
- tower、mouse、speaker、book、thread、ruler、glue、food、bucket、pot、capsule は汎用の独自形状。参考は [ケース](https://www.monotaro.com/g/04273519/)、[有線マウス](https://www.elecom.co.jp/photo/ps1/M-K8URBK_s1.pdf#page=3)、[のり](https://my.ebook5.net/tombow/catalog2026_2027/)、[バケツ](https://item.rakuten.co.jp/vivahome/46113217/)。製品の特定型番を再現せず、実寸は暫定。可動・収納・破壊・結束・浮力・共通登録は別判定。

## 次の制作候補

- 水域は下の21点を追加。水槽ごとの同居、共生の行動、餌・水質・繁殖、現場での表示距離は未決。
- 陸上と室内の10点は下の台帳へ追加。既存のザリガニ・ナマズの大型個体、ムカデ・タコ・ウツボ・モンハナシャコはボス候補に留める。
- 栽培用の変化、株立ち水草、朽木・腐葉土・貝殻、電源・保温灯・薬浴設備、家電や家具を開いたときの衝突・把持。詳細な候補は統合仕様13章に対応する。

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

## 水域の魚と小動物（追加21点）

[魚11種](../../src/aquarium/StudyFish.ts)は体の比率、尾びれと背びれ、顔、模様を変え、尾柄の回転を共用する。[小動物とサンゴ](../../src/aquarium/StudySmallWater.ts)と[シャコ](../../src/aquarium/StudyCreatures.ts)を含め、本編候補として比較する。数字は形状比較用の代表長 mm。資料ごとに全長と体長で計測点が異なるため、尾やひれの長さを含めた比率はおおよそ。分類上サンゴは生き物に含めた。遊泳・共生・捕食・植え付けの判定は未接続。

| ID | 種類・計測 | 参考 | 試作内容 |
| --- | --- | --- | --- |
| rockGoby | カワヨシノボリ 60 | [大阪府立環境農林水産総合研究所](https://www.knsk-osaka.jp/zukan/zukan_database/tansui/2150b2c26b1c855/6550b5bc69565c7.html) | 二枚の背びれと短い胴 |
| bayGoby | マハゼ 150 | [Honda 釣魚図鑑](https://www.honda.co.jp/fishing/picture-book/mahaze/) | 細い胴と点列 |
| blenny | イシガキカエルウオ 50 | [WEB魚図鑑](https://zukan.com/fish/internal3434_new) | 頭の小黒点と皮弁 |
| watchman | ギンガハゼ 60 | [WEB魚図鑑](https://zukan.com/fish/internal3761) | 黄色型と青斑 |
| betta | ベタ 70 | [コメリ](https://www.komeri.com/contents/howto/html/04680.html) | 長く伸びるひれと筋 |
| guppy | グッピー 35 | [国立環境研究所](https://www.nies.go.jp/biodiversity/invasive/DB/detail/50240.html) | 雄の斑紋と扇形の尾 |
| discus | ディスカス 160 | [コトバンク](https://kotobank.jp/word/%E3%81%A7%E3%81%84%E3%81%99%E3%81%8B%E3%81%99-3160143) | 円形に近い胴 |
| oto | オトシンクルス 33 | [素人が作ったお魚図鑑](https://diving.tank.jp/sports/fish/4actinopterygii/2neopterygii/07namazu/10loricariidae/ba1_otocinclus-vittatus.htm) | 腹側の吸い付く口と帯 |
| cave | ブラインドケーブフィッシュ 90 | [魚類図鑑](https://aqua.stardust31.com/karasin/karasin/blindcave.shtml) | 薄桃色の体表 |
| apisto | アピストグラマ・カカトゥオイデス 70 | [中野愛魚園](https://www.nakano-aigyoen.com/pic/cichlid/data/ci_ap_cacato.html) | 背びれのとさか |
| shellDweller | マルチファスキアータス 40 | [FishBase](https://www.fishbase.org/summary/8744) | 殻を利用する小型のシクリッド |
| daphnia | ミジンコ 2 | [Yahoo!きっず](https://kids.yahoo.co.jp/zukan/animal/kind/invertebrate/0025.html) | 二叉の触角と複眼 |
| pondSnail | ヒメタニシ 25 | [長野県水産試験場](https://www.pref.nagano.lg.jp/suisan/joho/sakanatachi/s-tanishi.html) | 螺層を重ねた殻の高さ |
| isopod | ミズムシ 10 | [九州地方整備局](https://www.qsr.mlit.go.jp/chikugo/siryo/02-kawa/02_yabe/teisei/mizumusi.html) | 扁平な体と歩脚 |
| amphipod | ヨコエビの仲間 10 | [東京都内湾水生生物調査](https://www.kankyo.metro.tokyo.lg.jp/documents/d/kankyo/r5_11_-#page=2) | 弓形の背と側扁した体 |
| amano | ヤマトヌマエビ 45 | [仁淀川漁協](https://www.niyodogawa-gyokyo.com/ccke6h9d/%E3%83%A4%E3%83%9E%E3%83%88%E3%83%8C%E3%83%9E%E3%82%A8%E3%83%93) | 既存エビからの配色・体長の派生 |
| pistolShrimp | ニシキテッポウエビ 45 | [新潟市水族館](https://www.marinepia.or.jp/picturebook/invertebrate/entry-11619.html) | 大きさの異なる鋏と帯 |
| seaSlug | アオウミウシ 30 | [千葉県立中央博物館](https://www.chiba-muse.or.jp/umihaku/shizen/iso/nantai/aoumiushi.htm) | 黄の縁と触角・鰓 |
| coral | ミドリイシの仲間 100 | [国立環境研究所](https://www.nies.go.jp/biology/pdfs/pu_3.pdf#page=24) | 群体を切り出した高さ。枝先は淡色 |
| worms | イトミミズ 40 | [琵琶湖環境科学研究センター](https://www.lberi.jp/iframe_dir/data/tubifex-tubifex/index.html) | 根元を動かさず身を揺らす |
| coastalMantis | シャコ 110 | [神奈川県](https://www.pref.kanagawa.jp/docs/mx7/cnt/f430693/zukan-shako.html) | モンハナシャコの節を流用し、細い捕脚に変更 |

## 陸上と室内の生き物（追加10点）

[陸上の模型](../../src/aquarium/StudyLand.ts)と[ワラジムシの派生](../../src/aquarium/StudyShore.ts)。計測は mm。歩調は共通の確認用、翅の動きは観察できるよう遅くした。操作や飼育の可否、室内で出会う条件は未確定。

| ID | 種類・計測 | 参考 | 見分ける点 |
| --- | --- | --- | --- |
| gecko | ヒョウモントカゲモドキ 全長220 | [国立環境研究所](https://www.nies.go.jp/biodiversity/invasive/DB/detail/30370.html) | 暗色の斑と太い尾、各足の五指 |
| sowbug | ワラジムシ 体長12 | [環境コントロールセンター](https://www.e-c-c.co.jp/gaichu/hokougaichu/warajimushi.html) | 既存のダンゴムシ試作から背高と模様、尾の突起を変更 |
| earthworm | シマミミズ 体長100 | [コトバンク](https://kotobank.jp/word/%E3%81%97%E3%81%BE%E3%81%BF%E3%81%BF%E3%81%9A-3154171) | 淡色の縞と環帯、体のうねり |
| landSnail | ミスジマイマイ 殻径33 | [東京の環境指標種](https://www.muef.or.jp/muef/images/pdffile/keihatu/tokyonosizen.pdf#page=63) | 褐色の帯と二対の触角 |
| millipede | ヤケヤスデ 体長20 | [エンビュー](https://www.jp.envu.com/Pest-Management/What-To-Control/Oxidus-gracilis) | 淡色の縁と、節ごとに並ぶ小さな脚 |
| mantid | オオカマキリ 体長80 | [九州地方整備局](https://www.qsr.mlit.go.jp/chikugo/siryo/02-kawa/02_yabe/rikujoukontyurui/ookamakiri.html) | 大きな眼と折り畳む前脚 |
| cricket | エンマコオロギ 体長30 | [玉川大学](https://zukan.com/tamagaku/internal33674) | 黒い頭と発達した後脚 |
| fly | イエバエ 体長7 | [東京都ペストコントロール協会](https://pestcontrol-tokyo.jp/o-hae/o-hae_syurui.html) | 胸の縞と赤い複眼 |
| mosquito | ヒトスジシマカ 体長5 | [環境コントロールセンター](https://www.e-c-c.co.jp/gaichu/ka/hitosujishimaka.html) | 背の線と脚の縞 |
| roach | クロゴキブリ 体長34 | [東京文化財研究所](https://www.tobunken.go.jp/ccr/pest-search/species/Blattodea-cockroach/kuro_gokiburi/kuro_gokiburi.html) | 扁平な背と長い触角 |
