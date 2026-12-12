# 標本室のモデル台帳

[制作工程](development.md) ／ [登録データ](../../src/aquarium/StudyCatalog.ts) ／ [縮尺](../../src/aquarium/AquaCreatureSize.ts) ／ [既存種の測定と出典](creature-scale/report.md)

ブラウザ版の `atlas.html` は通常セーブを開かない。標本を選んでドラッグで回し、歩行・静止・自動回転、第二の標本と実寸比、制作情報の粗い格子を比較できる。例は `atlas.html?id=home:fiddler&pair=home:mitten&scale=1`。矢印で回転、角括弧キーで切替。パッドは左スティックと左右バンパーを想定。観察窓の直接メッシュ／SDF と9ドット書体の比較は `mesh-ui.html`。一般の漢字は端末の日本語書体で表示。

71点のうち新規38、既存33。個別の ID・世界・計測長・形状・動きは登録データが正。標準サワガニの甲幅 25 mm を 0.58 wu とする。作画用の近似値で、飼育条件や同居の判定には使わない。図鑑や製品資料は寸法・形態を参照した。外部画像、音、フォント、製品ロゴ、配布モデルの取り込みなし。メッシュは本リポジトリの形状と独自記述で生成。参照資料自体の再配布許諾は取得していない。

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

- 池・河口のヨシノボリ、ミズムシ、タニシ、イトミミズ、ミジンコ、ヨコエビ、ハゼ、アサリ。磯・海水のヒトデ、ウニ、カエルウオ、クマノミ、共生エビ、ウミウシ、サンゴ。海生捕食者は専用槽を先に検討。
- テトラ、ベタ、ディスカス、アピストグラマ、グッピー、オトシンクルス、ヤマトヌマエビ、硬水と洞窟の魚、両生類、爬虫類、陸生無脊椎動物、仮想の古代・機械生物。既存のザリガニ・ナマズの大型個体、ムカデ・タコ・ウツボ・モンハナシャコはボス候補に留める。
- 絨毯状水草・根・海藻・シダ・落ち葉、栽培用の変化。家電・引き出しの中身、飼育ケース・蓋、照明・電源と配管、網・測定具、洗面・玄関・園芸用品、玩具・アクセサリー。詳細な候補は統合仕様13章に対応する。

## 操作比較

[3つのコース](field-editor/registry.md#比較用の配置) でシオマネキ・ガザミ・アカテガニに体格と把持点を反映した。既存の操作個体へ比較用の外見と寸法を適用するため、種固有の成長・繁殖・生態・泳ぎ方は含めない。机の糸巻き・のり・本・PC本体・カプセル・マウスは配置比較のみ。可動部、つかみ、接続、通電は未実装。
