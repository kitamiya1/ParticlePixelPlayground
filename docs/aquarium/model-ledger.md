# 標本室のモデル台帳

2026-12-14 更新　[全資産の照合と制作手順](quality.md) ／ [今回の改善と全件の判定](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=quality&id=home:leaf&versions=1&pixel=0)。家具5品の材質保持方式を承認済み手順に変更。個別のユーザー承認とは区別する。

[制作工程](development.md) ／ [登録データ](../../src/aquarium/StudyCatalog.ts) ／ [縮尺](../../src/aquarium/AquaCreatureSize.ts) ／ [既存種の測定と出典](creature-scale/report.md)

ブラウザ版の `atlas.html` は通常セーブを開かない。標本を選んでドラッグで回し、歩行・静止・自動回転、第二の標本と実寸比、制作情報の粗い格子を比較できる。例は `atlas.html?id=home:fiddler&pair=home:mitten&scale=1`。矢印で回転、角括弧キーで切替。パッドは左スティックと左右バンパーを想定。観察窓の直接メッシュ／SDF と9ドット書体の比較は `mesh-ui.html`。一般の漢字は端末の日本語書体で表示。

住戸素材の追加時点で237点（新規204、既存33）。個別の ID・世界・計測長・形状・動きは登録データとそこから参照する [水辺](../../src/aquarium/StudyShore.ts)・[植物と設備](../../src/aquarium/StudyHabitats.ts)・[海と陸の生物](../../src/aquarium/StudyCreatures.ts)・[室内の道具と家具](../../src/aquarium/StudyHousehold.ts)・[水換え用品](../../src/aquarium/StudyMaintenance.ts) が正。標準サワガニの甲幅 25 mm を 0.58 wu とする。作画用の近似値で、飼育条件や同居の判定には使わない。図鑑や製品資料は寸法・形態を参照した。参照資料自体の再配布許諾は取得していない。

主水槽では[配布キットのメダカ](fish-swim/report.md)と[配布キットのレッドビー](redbee/report.md)（2026-12-13 正式採用）を標準で読む。2026-12-14 にタカハヤ（小魚の枠の別種の群れ 3 匹）とドジョウ（底魚の枠の形を配布の dojou に）を本編へ導入した（[共通基盤の記録](creature-intro/report.md)）。グッピー・カージナルテトラ・カクレクマノミ・マハゼはURL指定の試作（`?kitfish=<id>`。実寸で描く）で、2026-12-15 から比較用水槽の属性「小魚の種」でも入れられる（[記録](nature-scans/report.md#4-比較用水槽の小魚の種)。標準の水槽は変えない）。カニ以外の12種の素材・状態・承認後の置き場所は[記録](creature-batch/report.md)と[登録表](../../src/aquarium/AquaCreatureRoster.ts)。2026-12-15 に配布キットの魚 13 種（カワムツ・オイカワ雄・ヨシノボリ・カマツカ・シマドジョウ・ドンコ・ヤマメ・モツゴ・クサフグ・ボラ・ゴンズイ・チンアナゴ・キュウセン）を同梱し、比較用水槽の「小魚の種」と生き物検証場で出せるようにした（[記録](creature-roster/report.md)。標準の水槽は変えない）。キット関連の模型・画像は `public/creature-kit/` に、配布コードは `src/vendor/creature-kit/` に置く（[制作手法とCC0の範囲](creature-model-method/report.md)）。

## 生き物の3D素材

2026-12-13 照合。[制作方針](game-design.md#生き物の制作方針) ／ [選定手順](creature-model-method/making/README.md#素材の選定と記録) ／ [カニ](#カニの素材) ／ [魚](#魚の素材) ／ [エビ・水生生物](#エビとその他の水生生物) ／ [昆虫など](#昆虫と陸上の生き物) ／ [保留](#適合する素材を確認できなかったもの)

**制作の基準は正式採用済みのリアルサワガニと主水槽のメダカ。** この欄は既存の標本室IDと本編の生き物を素材に対応付けたもの。候補を見つけても本編の種・出現数・配置は増やさない。下の形状試作・寸法・参照資料は引き続き利用する。

- **出典と条件**　ffish は ffish.asia / floraZia.com。Sketchfab は個別ページのモデルIDで[公開情報](https://api.sketchfab.com/v3/models/8f689be8a2734d6c905050c1da06f0a1)の提供者・ライセンス・配布可否・面数・画像数・動きの数を照合した。学名は配布表記または対象種の照合名。属・品種までしか特定できないものを種の同定に使わない。
- **利用範囲**　[CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.ja) は改変・商用利用・再配布可、表示不要。[CC BY](https://creativecommons.org/licenses/by/4.0/deed.ja) は作者・出典・ライセンス・変更内容を表示し、取得版の条件を引き継ぐ。配布サイト全体、外部写真、別ライブラリには広げない。なちゃっと水族館（cda-social）は[配布目録](https://cda-social.github.io/aquarium/kit/manifest.json)の [Fish Kit](../../public/creature-kit/LICENSE-fish-kit.txt) と [Squid & Shrimp Kit](../../public/creature-kit/LICENSE-squid-shrimp-kit.txt) のモデル・画像・コード・スクリプトがCC0。three.js は別途MIT。
- **読み方**　面は三角形。Sketchfab の「画像」は公開テクスチャ数で、寸法・鮮明さ・UVの継ぎ目は記載がなければ未確認。「動き0」は登録アニメーション0件。骨の有無は別に扱う。原本を解析済みのものは実測を優先した。難度は本編への適用見積もりで、低は既存の移植経路を流用、中は固有の動き・材質・接触の調整、高は部位の分離や複数の関節・物理の連携が必要なもの。
- **次の調査**　同じIDと取得版は下記の記録を再利用する。採用候補に絞って不足する骨格・画像・利用条件を確認し、変更があれば確認日と根拠を同じ行に追記する。面数の多さだけでは選ばない。

### 素材の確認状況

2026-12-13 時点。下の種別表と合わせて、素材・版ごとに5項目を独立して管理する。個別の記録がある項目を優先し、追加確認時は該当行に日付と根拠を添える。ダウンロード可能という表示だけで取得済みとせず、面数・画像数や推奨方式から品質・採否を推定しない。

| 素材・版 | 存在確認 | 実ファイル取得 | ライセンス確認 | 造形品質 | ゲームへの適用 |
|---|---|---|---|---|---|
| 公開情報のみの候補（共通） | 個別ページ・配布目録で確認 | 未確認 | 種別表は公開表示。取得版は未確認 | 未評価 | 未判定 |
| 同種の候補が未発見 | 未確認 | 未取得 | 未確認 | 未評価 | 保留 |
| [リアルサワガニ](crab-lab.md#正式採用)・[主水槽のメダカ](fish-swim/report.md#主水槽への正式採用) | 確認済み | 同梱済み | 各原本CC0 | 実機承認済み | 本編に正式採用 |
| [ミナミコメツキガニ](crab-motion.md) | 琉球の種に訂正、2点確認 | 指定種1点取得・ハッシュ固定 | 取得版CC BY 4.0 | 砂床を分離し両鋏と左右4対を可動化。実機暫定OK。動作良好、腹面・前方メッシュに不自然な部分あり | 比較室・保存なし操作 |
| [六種の可動標本](crab-review.md) | 6種確認 | Objaverse GLB 6点（ガザミは雌） | 公開表示CC0、取得版は全件CC BY 4.0 | シオマネキ雄・ガザミ雌・カイカムリ雄・イソガニ雌を実機承認。モクズガニはシェル方式を採用。腹面と抱卵は不合格、トラフカラッパの修正後の歩行モーションは実機OK。造形全体と防御姿勢は未承認。[再審査の対象](crab-review.md#実機判定と保護) | 比較室。モクズガニを除く5種は保存なし操作にも導入 |
| [アカテガニ雄 S1](crab-lab.md) | 公開ビューアで確認 | 未取得（認証が必要、HTTP 401） | 公開表示CC0 | 外観のみ確認 | リアル系の原本候補。手動取得待ち |
| [アカテガニ雌 S2](https://sketchfab.com/3d-models/dddb9180df394788933bdfa712cf9782) | 確認済み | Objaverse 取得・4方向確認 | 公開表示 CC0、取得版 CC BY 4.0 | 校正物を除く669,362面。台座が腹側を遮り、抱卵状態を判定できない | [腹面再制作には不採用](crab-review.md#腹面の資料と採否)。ゲーム未使用 |
| アカテガニ雌 S3 | 確認済み | Objaverse版を解析済み | 公開表示CC0、取得版CC BY 4.0 | 甲の13断面を計測。2026-12-14に雌の可動標本も制作 | AK-01の形状資料・雌S3の比較版 |
| [アカテガニ AK-01](crab-lab.md) | 確認済み | 精細・軽量の両版を同梱 | CC BY 4.0 | クラシック系は目以外ほぼ合格、目は3案を比較中。リアル系は不採用 | 比較室のみ。歩行・把持は未実装 |
| [レッドビー](redbee/report.md#9-正式採用2026-12-13) | 確認済み | 骨付きGLB・投影画像を同梱 | 配布キットCC0 | 実機承認済み（造形・色彩、歩脚と関節、脚先の接地、触角、採食） | 主水槽のエビに正式採用（2026-12-13）。遊泳・逃避・水流・岩や流木での移動・スマホ性能は未評価 |
| [カニ以外の生き物](creature-batch/report.md)：配布キットの魚5種（ドジョウ・グッピー・カージナルテトラ・カクレクマノミ・マハゼ）とタカハヤ | 確認済み | 近遠GLB・頭の写真を同梱 | 配布キットCC0（タカハヤは制作キット） | **造形承認（2026-12-13）**。タカハヤ・ドジョウは**本編へ導入**（2026-12-14、実機評価待ち） | タカハヤ・ドジョウは主水槽に標準で出る（[共通基盤](creature-intro/report.md)）。ほかは本編への配置を準備中（`?kitfish=<id>`）。置く水槽・実寸・残りは[登録表](../../src/aquarium/AquaCreatureRoster.ts)の `place` と[報告 8 章](creature-batch/report.md#8-レビューの反映2026-12-13) |
| [出会える魚 13 種](creature-roster/report.md)（2026-12-15） | 目録と配布 URL で確認 | 近遠GLB・頭と皮の画像を同梱（9.4 MB、SHA-256 を記録） | 配布キットCC0 | 原形・質感のまま。標本室で 13 種を確認、**ユーザー承認待ち** | 比較用水槽の「小魚の種」・生き物検証場・`?kitfish=<id>`。種ごとの習性（潜砂・飛び出し・膨らむ・縄張り・巣穴）あり。標準の水槽には未導入 |
| [大きな魚 8 種](creature-fish1216/report.md)（2026-12-16） | 目録と配布 URL で確認 | 近遠GLB・頭と皮の画像を同梱（5.4 MB、SHA-256 を記録） | 配布キットCC0 | 原形・質感のまま。`model-lab.html?id=fish1216` で確認、**ユーザー承認待ち** | 比較用水槽の「小魚の種」・生き物検証場。待ち伏せの突進・水面の跳躍・底あさり・カニへの作用あり。標準の水槽には未導入 |
| [カニ以外の生き物](creature-batch/report.md)：テナガエビ・アオリイカ | 確認済み | 骨付きGLB・写真／輪郭JSON・写真と `squid-kit.js` を同梱 | 配布キットCC0 | アオリイカは**造形承認**。テナガエビは歩脚が原点へ伸びる不具合を直し、実機レビューで歩行・造形を**承認**（2026-12-13） | 比較ページのみ。本編の色・習性・水槽は未 |
| [カニ以外の生き物](creature-batch/report.md)：ザリガニ・カワニナ・イトマキヒトデ標本 | 確認済み | Objaverse版を取得し軽量化（3万・4千・1.6万三角形） | 公開表示CC0、取得版CC BY 4.0（取得版に従い表記） | カワニナ・イトマキヒトデは**造形承認**。ザリガニは体色を赤へ寄せ（模様・濃淡は保つ。[報告 9 章](creature-batch/report.md#9-実機レビューの反映2026-12-13)）、2026-12-14 の実機レビューで**暫定承認** | カワニナは近景の殻にも使用。殻と軟体の接続は実機再確認待ち（[記録](device-review.md)） |
| [アカハライモリの可動版（ffish）](creature-batch/report.md#93-アカハライモリffish-の可動版を取り込む) | 個別ページで確認（2026-12-13。ダウンロード可・CC0・23,030面・動き 1） | **取得・同梱済み**（利用者が Sketchfab から取得した glb をそのまま `public/creature-kit/ffish/newt.glb`。3.4 MB・SHA-256 `568595f4…fb3dca`） | CC0（公開表示。glb の記載は ffish.asia / floraZia.com） | 2026-12-14 の実機レビューで**暫定承認**（比較ページ `model-lab.html?id=newt`） | 本編は NewtRig。第2版の全身・動きは実機NG。第3版の歩行・遊泳は[再確認待ち](device-review.md) |
| タカハヤの可動版（ffish） | 個別ページで確認 | 未取得（Sketchfab のダウンロードは認証が要る：API 401。Objaverse に無い）。手動取得待ち | 公開表示CC0 | 未評価 | 既存の形を再利用 |

### カニの素材

**操作比較への導入（2026-12-14）**　[本編の保存なし検証場・7種のリンクと設計](playable-crabs.md)。シオマネキ、ガザミ（原本色・青）、カイカムリ、イソガニ、トラフカラッパ、ミナミコメツキガニ、クラシック系スベスベマンジュウガニ。**7種の本編接続はすべて実機評価待ち。** 比較室での造形・動作の判定は維持する。通常セーブや自然出現への登録は保留。

[移動方式・固有能力・追加候補と出典](crab-motion.md)。承認された造形・動作と今回の移動試作を区別する。

操作比較の3種を先に扱う。アカテガニは既存の可動試作、シオマネキは解析済みの標本、ガザミは遊泳脚を含む標本から始める。[既存の解析記録](crab-lab.md#配布モデルの確認)・[形状と甲幅](#標本室の比較対象)も参照。

| 和名・ID | 学名 | 提供元・利用条件 | メッシュ・質感 | 骨格・動作 | 難度 | 推奨方式とゲームへの適用 |
|---|---|---|---|---|---|---|
| サワガニ `sawagani` | *Geothelphusa dehaani* | [ffish 可動雄](https://sketchfab.com/3d-models/35559c2236d04c1a80ccbe08cae863c6) CC0 | 原本12,774面・2048²写真。採用版11,736面 | 原本183関節・動き1、採用版87行列 | 中 | **正式採用**。2色の原形・写真・固有関節を維持。成長、接地と指先の接触を[基準](crab-lab.md#正式採用)にする |
| アサヒガニ `ranina` | *Ranina ranina* | ffish [雄](https://sketchfab.com/3d-models/f52203070eb64785b0b4696e40871cf1)・[雌](https://sketchfab.com/3d-models/dfc2d31732174dbc82a84d3237783590) 公開表示CC0、Objaverse取得版は各CC BY 4.0 | 校正物を除く雄801,123面・雌967,575面、原写真各2枚 | 静止標本 | 高 | [原本比較](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=ranina) 雄31,000面・雌30,999面。各2048²。歩脚の付け根と腹面に欠損があり可動化は保留 |
| ミナミコメツキガニ `soldier` | *Mictyris guinotae* | ffish.asia / floraZia.com [原本](https://sketchfab.com/3d-models/24c2366329c64f5f9b0158cb0562b17d) CC0、[Objaverse 取得版](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-137/24c2366329c64f5f9b0158cb0562b17d.glb) CC BY 4.0 | 砂床込み910,020面・写真4枚 | 可動化41部位・原本動き0 | 背面・側面は良好、腹側は砂面と癒着あり | [比較版27,652面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=walk) 2048²、実機暫定OK。動作は良好。腹面と前方メッシュの局所的な違和感は要再確認。現行版をハッシュ保護。性別・撮影地未確認。[別の雄](https://sketchfab.com/3d-models/a40045feb4414228a3327a43ebbc6bd2)は同じ配布経路に原本なし。未取得・未採用 |
| アロークラブ | *Stenorhynchus seticornis* | [映像と商品候補](crab-motion.md#新規3種の選定) | 条件を満たす3D未取得 | 未確認 | 未判定 | 脚の節・許諾と優先方向の確認を保留 |
| サワガニ（参照） | *Geothelphusa dehaani* | [ffish 高密度雄](https://sketchfab.com/3d-models/aaee9bc9d2d94b06aea231c42d8abd16) CC0 | 384,909面・最大8016² | 骨なし・動き0 | 高 | 形の照合用。既に不採用の断面転写を繰り返さない |
| アカテガニ雄 `redhand` | *Chiromantes haematocheir* | AK-01 第1版 [原写真](https://ffish.asia/f/73086)・[S3](https://sketchfab.com/3d-models/0422cebe7a454498b870e3aa83aa5586) 由来、CC BY 4.0 | 精細128,278面・2048²色と法線、軽量27,978面・1024²色 | 65骨・確認動作1（1.8秒） | 中 | [比較室に収録](crab-lab.md)。2026-12-13 クラシック系の[目3案](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=akategani&eyes)を精細・軽量で比較。歩行・指の完全閉鎖・把持と陸上の接地は別途接続 |
| アカテガニ 雄 `redhand` | *Chiromantes haematocheir* | [ffish](https://sketchfab.com/3d-models/a12e384f84254f1dbf4bfd918e502fa3) CC0 | 422,496面・画像2 | 骨未確認・動き0 | 高 | 2026-12-13 [雄S1の原本参照](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=akategani&real)。リアル系はこの雄の原形・質感を優先し、取得後に固有の支点と軽量化を検討 |
| アカテガニ雌 S3 `redhand` | *Chiromantes haematocheir* | [ffish S3](https://sketchfab.com/3d-models/0422cebe7a454498b870e3aa83aa5586) 取得版 CC BY 4.0 | 校正物を除く478,863面、画像2枚 | 静止標本から41部位 | 高 | [雌標本 30,814面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&action=special)。リアル系。鋏の厚み・伸び上がりを改訂。腹面3案は不合格。標本の抱卵状態は未判定。雄M3は写真照合のみ。[不足資料と再制作条件](crab-review.md#腹面の資料と採否)。[実機レビュー反映](crab-review.md) |
| イワガニ `rock` | *Pachygrapsus crassipes* | [米国国立公園局](https://www.nps.gov/cabr/learn/nature/biomodel-library.htm) のSTLは形態照合のみ、個別の再配布条件未確定 | 取得版984,340面、写真なし。欠損と台座状の癒着あり | 独自造形41部位 | 高 | [比較版 17,584面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=rock&rig&action=special)。独自造形不合格。再配布条件と欠損、同一個体の多方向資料が未解決。再制作保留。[実機レビュー反映](crab-review.md) |
| スベスベマンジュウガニ `mosaic` | *Atergatis floridus* | [同名モデル](https://sketchfab.com/3d-models/9798c54c0f8c46a781248a1bd15ef1b2)と[パーツ](https://sketchfab.com/3d-models/8a2be2ebbb0c4e0eb5d32b58a5059f51)は取得不可 | 再配布可能な同種原本未確認。写真は参照のみ | 独自造形41部位 | 高 | [比較版 17,584面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mosaic&rig&action=special)。クラシック系として承認・保護。造形・模様と固有動作を保持。リアル系の素材は未確定。[実機レビュー反映](crab-review.md) |
| シオマネキ雄 `fiddler` | *Tubuca arcuata* | [ffish](https://sketchfab.com/3d-models/290ed6a2d8b74bf491662aad3ecb0465) CC0 | 920,556面・1024² JPEG 3枚、16メッシュは部位別でない | 原本スキン0・動き0 | 高 | [比較版 31,400面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig&action=special)。リアル系。造形・骨格・基本動作・固有動作（招き）を実機承認。保護対象。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&v1)。[実機レビュー反映](crab-review.md) |
| ガザミ 雄 `swimmer` | *Portunus trituberculatus* | [ffish](https://sketchfab.com/3d-models/dccae23666244795b75254b8152886cd) CC0 | 519,061面・画像3 | 骨未確認・動き0 | 高 | 雄は公式取得HTTP 401、同一IDのObjaverse版なし。比較室は下記の雌を採用 |
| ガザミ 雌 `swimmer` | *Portunus trituberculatus* | [ffish](https://sketchfab.com/3d-models/b0a61a9b9e654739acc43a18ac7b9129) CC0 | 1,403,494面・画像3 | 原本スキン0・動き0 | 高 | [比較版 30,348面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special)。リアル系。造形・骨格・基本動作・旧遊泳脚を実機承認。保護対象。側棘込み。前3対で接地。全身遊泳は実機暫定OK。原本色を初期値とし、[鮮やかな青](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special&color=blue)は実機暫定OK。やや青みが強く、現行の色変換を保護。潜砂は審査待ち。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&v1)。[実機レビュー反映](crab-review.md) |
| モクズガニ 雌 `mitten` | *Eriocheir japonica* | [ffish](https://sketchfab.com/3d-models/8f689be8a2734d6c905050c1da06f0a1) CC0 | 1,273,538面・画像5 | 原本スキン0・動き0 | 高 | [雌標本 31,576面＋毛](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&action=special)。リアル系。基本造形・動作はほぼ承認。毛は4層シェルを採用。腹面3案は不合格。標本の抱卵状態は未判定。[不足資料と再制作条件](crab-review.md#腹面の資料と採否)。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&v1)。[実機レビュー反映](crab-review.md) |
| トラフカラッパ `box` | *Calappa lophos* | [ffish](https://sketchfab.com/3d-models/01ccc4a955334f30b3529555d27d71c6) CC0 | 1,278,854面・画像4 | 原本スキン0・動き0 | 高 | [比較版 30,592面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=walk)。リアル系試作。歩脚32節の写真を原本腹面から再投影。甲・鋏と骨格は維持。**修正後の歩行モーションは実機OK。** 造形全体と防御姿勢は未承認。[同種の歩行映像2本と生体写真を照合](crab-review.md#トラフカラッパの歩脚)。本編接続は実機評価待ち。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&v1)。[実機レビュー反映](crab-review.md) |
| カイカムリ 雄 `sponge` | *Lauridromia dehaani* | [ffish](https://sketchfab.com/3d-models/6d53b6fe69ff4f88afa40658e022e3b2) CC0 | 1,144,002面・画像5 | 原本スキン0・動き0 | 高 | [比較版 25,456面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&action=special)。リアル系。造形・骨格・旧動作は実機承認・保護。[新旧歩行](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&gaits)の前後歩行と背負い脚は実機暫定OK。甲の側面を腕から分離。鋏脚・前脚の基部と背負い脚を部分再構成。後2対は接地から除外。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&v1)。[実機レビュー反映](crab-review.md) |
| イソガニ 雌 `shore` | *Hemigrapsus sanguineus* | [ffish](https://sketchfab.com/3d-models/7fead18e47bc467a9a91f933ac807b26) CC0 | 358,675面・画像2 | 原本スキン0・動き0 | 高 | [比較版 25,644面](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&rig&action=special)。リアル系。基節改訂後の造形と動作を実機承認。保護対象（比較室・保存なし操作）。 取得版CC BY 4.0。[旧版不合格](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&v1)。[実機レビュー反映](crab-review.md) |
| タスマニアキングクラブ雄 `giant` | *Pseudocarcinus gigas* | 同種の利用許諾済み3D素材なし（Sketchfab 同名684面はダウンロード不可、博物館は写真と標本記録のみ）。実物資料から独自造形 | 29,952面・2048²の生成色（写真の転載なし） | 独自造形41部位・剛体板 | 高 | 2026-12-14 [比較室](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=giant&rig&action=special)・[水槽で操作](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=lab&nosave&play=giant)。甲幅200 mmの若い雄。クラシック系の新種。右の砕く大鋏と固有動作「大鋏で砕く」。閉鎖時のめり込みを修正済み。実機評価待ち。[制作記録](crab-giant.md) |
| キンチャクガニ `boxer` | *Lybia tessellata* | [東京都公園協会の実物資料](https://www.tokyo-park.or.jp/park/hachijo/creature/detail/0869.html)・参照のみ | 同種の許諾済み3D未確認 | 外部骨格・動き未確認 | 高 | [現試作](#標本室の比較対象)を生かす。実写・学術資料から左右の鋏とイソギンチャクを分け、共生相手の保持を表現 |

**アカテガニの版に注意**　ローカルの `codex/crab-reference-akategani`、コミット `458905a` の `docs/aquarium/nachatto/akategani/model/README.md` と同階層の `result/lite.glb` を参照。PR #116で[比較室](crab-lab.md)に同一の精細版・軽量版を収録した。S3の公開表示はCC0だが、同作業で取得したGLBの記載はCC BY 4.0。AK-01は後者に従い、ffish.asia / floraZia.com の[背](https://ffish.asia/f/73086)・[正面](https://ffish.asia/f/73084)・[腹](https://ffish.asia/f/73085)・S3、部分投影・色調整・断面抽出と補間、ライセンスを明記する。雄S1の条件と混同しない。

### 魚の素材

[キット解析](creature-model-method/report.md)で確認した魚の移植方式は、通常・遠景GLB、皮とひれの透過画像、頭部画像、読込時の補正と `FishActor` を一緒に使う。解析済みの魚は骨やクリップを要しない頂点変形。目録だけで照合した種は同方式を前提とする候補で、ひれの接続・画質・泳ぎは未評価。和名が広い場合は対象を絞ってから使う。

| 和名・ID | 学名 | 提供元・利用条件 | メッシュ・質感 | 骨格・動作 | 難度 | 推奨方式とゲームへの適用 |
|---|---|---|---|---|---|---|
| メダカ `fish / medaka` | *Oryzias latipes*（照合種） | [なちゃっと medaka](https://cda-social.github.io/aquarium/fish/v2/medaka.glb) CC0 | 原本5,014面、遠景678面・本編512×320 | 骨なし・FishActor | 中 | **正式採用**。[主水槽](fish-swim/report.md)40 mm、標本室35 mm。対水速度・旋回と尾の拍を同期 |
| カージナルテトラ `tetra` | *Paracheirodon axelrodi* | [なちゃっと cardinal](https://cda-social.github.io/aquarium/fish/v2/cardinal.glb) CC0 | 4,982面・透過アトラス | 骨なし・FishActor | 低 | 完成品を移植。青と赤の帯、群れの旋回を比較。2026-12-13 同梱し `?kitfish=cardinal`・比較ページで試作（密な群れ・中下層。[カニ以外の生き物](creature-batch/report.md)） |
| マハゼ `bayGoby` | *Acanthogobius flavimanus* | [なちゃっと mahaze](https://cda-social.github.io/aquarium/fish/v2/mahaze.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 中 | 底での定位と短い遊泳を切り替え、腹側の接地を合わせる。2026-12-13 同梱し `?kitfish=mahaze` で試作（底に止まり短く突進。汽水の水槽が要る） |
| グッピー `guppy` | *Poecilia reticulata* | [なちゃっと guppy](https://cda-social.github.io/aquarium/fish/v2/guppy.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 低 | 雄の尾びれの形・斑紋を照合し、展開時の透けを保つ。2026-12-13 同梱し `?kitfish=guppy` で試作（上層・水面の餌） |
| カクレクマノミ `clown` | *Amphiprion ocellaris* | [なちゃっと kakurekumanomi](https://cda-social.github.io/aquarium/fish/v2/kakurekumanomi.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 中 | 白帯と縁取りを維持し、隠れ場所付近の小回りを調整。2026-12-13 同梱し `?kitfish=kakurekumanomi` で試作（胸びれで小回り・定位。海水槽が要る） |
| ディスカス `discus` | *Symphysodon spp.* | [なちゃっと discus_turq](https://cda-social.github.io/aquarium/fish/v2/discus_turq.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 低 | 赤い筋の品種から比較。円盤状の側面と腹びれを維持 |
| アピストグラマ・カカトゥオイデス `apisto` | *Apistogramma cacatuoides* | [なちゃっと apisto](https://cda-social.github.io/aquarium/fish/v2/apisto.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 低 | 背びれの突起の変形と尾の開きを比較 |
| オトシンクルス `oto` | *Otocinclus spp.* | [なちゃっと otocinclus](https://cda-social.github.io/aquarium/fish/v2/otocinclus.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 中 | 参照種 O. vittatus との相違を確認し、吸着中の姿勢と口の接触を追加 |
| ウツボ `moray` | *Gymnothorax kidako* | [なちゃっと utsubo](https://cda-social.github.io/aquarium/fish/v2/utsubo.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 中 | 全身のうねりと岩穴での胴の衝突を合わせる |
| ドジョウ `loach` | *Misgurnus anguillicaudatus* | [なちゃっと dojou](https://cda-social.github.io/aquarium/fish/v2/dojou.glb) CC0 | 近遠GLB・頭部画像2枚 | FishActor想定・骨未確認 | 中 | 完成品と既存の底魚を比較。ひげを保ち潜砂時の接触を合わせる。2026-12-13 同梱し `?kitfish=dojou` で試作（底に腹をつけ夜行性・腸呼吸）。2026-12-14 に本編の底魚（潜砂）へ導入済み |
| タカハヤ 雌 `takahaya` | *Rhynchocypris oxycephalus jouyi*（配布表記。[琵琶湖博物館](https://jmapps.ne.jp/biwahaku_n/det.html?data_id=191485)では *R. oxycephala jouyi*） | [ffish](https://sketchfab.com/3d-models/774e791a64d84822bc7394c9fe8587cf) CC0 | 21,920面・画像1 | 骨未確認・動き1 | 中 | 可動版を[既存の画像由来試作](#カニ以外の生物と水草)と先に比較。遊泳の速度と尾の拍を接続。2026-12-13 可動版は Objaverse に無く取得できず。既存の試作に渓流の泳ぎ方（`SWIM_STYLE.takahaya`）を足した |
| カワヨシノボリ 雄 `rockGoby` | *Rhinogobius flumineus* | [ffish](https://sketchfab.com/3d-models/fd7718d6144848b983fc9b6d94a4d3e5) CC0 | 669,170面・画像3 | 骨未確認・動き0 | 中 | 配布キットの総称「ヨシノボリ」は種未同定。同種標本を軽量化し背びれ2枚と腹側を残す |
| トビハゼ `mudskipper` | *Periophthalmus modestus* | [ffish](https://sketchfab.com/3d-models/3e868e81be79482c80619d93476eb663) CC0 | 314,863面・画像2 | 骨未確認・動き0 | 高 | 胸びれ・眼を分け、泥上の支持と水中の推進を切り替える |
| ナマズ `catfish` | *Silurus asotus* | [ffish](https://sketchfab.com/3d-models/6beb29062ece43299b52062173d8684b) CC0 | 749,386面・画像3 | 骨未確認・動き0 | 中 | 標本を軽量化。若魚の比率を確認し、口ひげと尾の連動を既存の底魚へ接続 |
| ベタ `betta` | *Betta splendens* | [BlueMesh](https://sketchfab.com/3d-models/f4eeb7f50ad24873842bd954ad27d23b) CC BY | 10,668面・画像6 | 骨未確認・動き1 | 中 | 条件付き可動候補。雄の長いひれと色を照合し、動きと推進を同期 |
| カワムツ `kawamutsu` | *Nipponocypris temminckii* | [なちゃっと kawamutsu](https://cda-social.github.io/aquarium/fish/v2/kawamutsu.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（表層・落下昆虫。[記録](creature-roster/report.md)） |
| オイカワ 雄 `oikawa_male` | *Opsariichthys platypus* | [なちゃっと oikawa_male](https://cda-social.github.io/aquarium/fish/v2/oikawa_male.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（婚姻色の雄。流れに定位。雌は配布に無い。[記録](creature-roster/report.md)） |
| ヨシノボリ `yoshinobori` | *Rhinogobius* sp.（属の総称） | [なちゃっと yoshinobori](https://cda-social.github.io/aquarium/fish/v2/yoshinobori.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（石の上に乗る・縄張り。種は未同定。[記録](creature-roster/report.md)） |
| カマツカ `kamatsuka` | *Pseudogobio esocinus* | [なちゃっと kamatsuka](https://cda-social.github.io/aquarium/fish/v2/kamatsuka.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（驚くと砂に潜り、触れると飛び出す。[記録](creature-roster/report.md)） |
| シマドジョウ `shimadojou` | *Cobitis biwae*（種群） | [なちゃっと shimadojou](https://cda-social.github.io/aquarium/fish/v2/shimadojou.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（夜行性・砂に潜る。[記録](creature-roster/report.md)） |
| ドンコ `donko` | *Odontobutis obscura* | [なちゃっと donko](https://cda-social.github.io/aquarium/fish/v2/donko.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（物陰で待ち伏せ・夜行性。[記録](creature-roster/report.md)） |
| ヤマメ 幼魚 `yamame` | *Oncorhynchus masou masou* | [なちゃっと yamame](https://cda-social.github.io/aquarium/fish/v2/yamame.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（流れに定位・突進・縄張り。[記録](creature-roster/report.md)） |
| モツゴ `motsugo` | *Pseudorasbora parva* | [なちゃっと motsugo](https://cda-social.github.io/aquarium/fish/v2/motsugo.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（中層の群れ。[記録](creature-roster/report.md)） |
| クサフグ `kusafugu` | *Takifugu alboplumbeus* | [なちゃっと kusafugu](https://cda-social.github.io/aquarium/fish/v2/kusafugu.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（近づく・挟むと膨らむ。休むと砂に潜る。[記録](creature-roster/report.md)） |
| ボラ 幼魚 `bora` | *Mugil cephalus* | [なちゃっと bora](https://cda-social.github.io/aquarium/fish/v2/bora.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（表層の密な群れ（汽水・海水）。[記録](creature-roster/report.md)） |
| ゴンズイ 幼魚 `gonzui` | *Plotosus japonicus* | [なちゃっと gonzui](https://cda-social.github.io/aquarium/fish/v2/gonzui.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（ゴンズイ玉（密な群れ）。毒棘は未実装。[記録](creature-roster/report.md)） |
| チンアナゴ `chinanago` | *Heteroconger hassi* | [なちゃっと chinanago](https://cda-social.github.io/aquarium/fish/v2/chinanago.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（巣穴から出入りするだけ。一斉に引っ込む。砂の下は描かない。[記録](creature-roster/report.md)） |
| キュウセン `kyusen` | *Parajulis poecilepterus* | [なちゃっと kyusen](https://cda-social.github.io/aquarium/fish/v2/kyusen.glb) CC0 | 近遠GLB・皮と頭の画像（[面数](creature-roster/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-15 同梱し、比較用水槽・生き物検証場で試作（夜は砂に潜って眠る。[記録](creature-roster/report.md)） |
| ブラックバス 若魚 `blackbass` | *Micropterus salmoides* | [なちゃっと blackbass](https://cda-social.github.io/aquarium/fish/v2/blackbass.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 29cdd9c0a3f424cb / 遠景 688ebacb9297d0ef。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（物陰の待ち伏せ・突進・カニを吸って吐き出す。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| シルバーアロワナ 若魚 `silverarowana` | *Osteoglossum bicirrhosum* | [なちゃっと silverarowana](https://cda-social.github.io/aquarium/fish/v2/silverarowana.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 c03748551ec9d78c / 遠景 747fa0d605be45cd。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（水面直下の巡回・水面の上のカニへ跳ぶ・縄張り。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| アジアアロワナ 紅龍 若魚 `asianarowana` | *Scleropages formosus* | [なちゃっと asianarowana](https://cda-social.github.io/aquarium/fish/v2/asianarowana.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 d597245bf2696e9b / 遠景 dbfa3a74e22bb8b5。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（水面直下の巡回・跳躍・縄張り。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| コイ 真鯉 若魚 `magoi` | *Cyprinus carpio* | [なちゃっと magoi](https://cda-social.github.io/aquarium/fish/v2/magoi.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 9478c0ae301fb6e6 / 遠景 95d084a6e973808c。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（底あさり（砂を吐く）・カニを押しのける。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| 錦鯉 紅白 `koi_kohaku` | *Cyprinus carpio（改良品種）* | [なちゃっと koi_kohaku](https://cda-social.github.io/aquarium/fish/v2/koi_kohaku.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 28f1a66081d27045 / 遠景 c3a6c8590fda0165。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（真鯉と同じ。比較用水槽「錦鯉 4 品種」。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| 錦鯉 大正三色 `nishikigoi` | *Cyprinus carpio（改良品種）* | [なちゃっと nishikigoi](https://cda-social.github.io/aquarium/fish/v2/nishikigoi.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 d4680521d4efbedc / 遠景 0b83f174e3464a53。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（同上。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| 錦鯉 昭和三色 `koi_showa` | *Cyprinus carpio（改良品種）* | [なちゃっと koi_showa](https://cda-social.github.io/aquarium/fish/v2/koi_showa.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 a955ee3d7b282936 / 遠景 2338c4f63e58f72d。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（同上。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| 錦鯉 山吹黄金 `koi_ogon` | *Cyprinus carpio（改良品種）* | [なちゃっと koi_ogon](https://cda-social.github.io/aquarium/fish/v2/koi_ogon.glb) CC0 | 近遠GLB・皮と頭の画像（SHA-256 先頭 d448072053df59f4 / 遠景 d328383bc54d45d2。[面数](creature-fish1216/report.md#2-素材)） | 骨なし・FishActor | 低 | 2026-12-16 同梱し、比較用水槽・生き物検証場で試作（同上。全長 150〜180 mm の若魚。[記録](creature-fish1216/report.md)） |
| イシガキカエルウオ `ishigakikaeruuo` | *Ecsenius yaeyamaensis* | 同種の3D素材なし（キット・ffish・Objaverse を確認）。配布キットの手順で制作（資料画像は Codex の生成。iNaturalist 42658182 CC BY・Commons EcsenYaeyamJasonMarks.jpg CC BY-SA 3.0 ほかの実写と照合のみ） | 近遠GLB（5,130 / 714 三角形）。頭の写真なし | FishActor（キットのヨシノボリの泳ぎの値） | 中 | 2026-12-16 比較用水槽（海水）・生き物検証場で試作（岩の上に止まる・縄張り。全長 50 mm。[記録](creature-fish1216/report.md#5-制作の記録イシガキカエルウオ)） |

### エビとその他の水生生物

[現行のエビの比較](redbee/report.md)を再利用する。テナガエビとイカの数値はローカル `458905a:docs/aquarium/nachatto/README.md` の近景値。イカはキットの再利用例で、配置予定は未確定。

| 和名・ID | 学名 | 提供元・利用条件 | メッシュ・質感 | 骨格・動作 | 難度 | 推奨方式とゲームへの適用 |
|---|---|---|---|---|---|---|
| レッドビーシュリンプ `redBee` | *Caridina* sp.（改良品種） | [なちゃっと redbee](https://cda-social.github.io/aquarium/shrimp/redbee.glb) CC0 | 20,984面・横と上の投影、付属肢は頂点色 | 骨付き、脚IK・触角・腹肢、クリップなし | 中 | **主水槽のエビ枠 `shrimp` に正式採用**（2026-12-13）。習性（`AquaRedBee`）と体の上乗せ（`RedBeeBody`）を足した改善版。今後のエビ類の品質基準（[採用基準](creature-model-method/making/README.md#エビ類の採用基準)） |
| テナガエビ | [*Macrobrachium nipponense*](https://www.nies.go.jp/biwako_specimens/contents/species.php?spid=57)（照合種） | [なちゃっと tenaga](https://cda-social.github.io/aquarium/tenaga/tenaga.glb) CC0 | 23,008面・斜めと上の投影 | 骨付き・脚IK、クリップなし | 中 | 同キットを移植。70 mmの原寸を確認し、長い腕の到達と干渉を調整。2026-12-13 同梱し比較ページで配布のまま試作。同日、倍率つきの群れの中で脚の接地点の座標が食い違い、すべての歩脚が原点へ伸びていたのを直した（`KitShrimpHerd.inKitSpace`）。2026-12-13 の実機レビューで直した後の歩行と造形を**承認**（登録表 `approved`）。2026-12-16 本編へ導入（殻は写真の投影を本編の材質へ、威嚇・突き・押し合い・逃避。[記録](creature-shrimp-hermit/report.md)）。置く水槽は利用者が決める |
| アオリイカ／コウイカ | *Sepioteuthis lessoniana* 種群／*Sepia esculenta* | なちゃっと [aori](https://cda-social.github.io/aquarium/squid/aori.json)・[kouika](https://cda-social.github.io/aquarium/squid/kouika.json) CC0 | 各11,012面・背・側・腹の3画像 | 骨・クリップなし、頂点更新 | 中 | 輪郭JSONと発色・ひれ・腕の処理を移植。推進と位置更新は本編で統一。2026-12-13 アオリイカを同梱（`squid-kit.js` は改変なし、疑似餌は同梱しない）。比較ページで配布のまま |
| アメリカザリガニ 雄 `crayfish` | *Procambarus clarkii* | [ffish](https://sketchfab.com/3d-models/2c8fd6e8f66742c48644fe725241c1a8) CC0 | 1,377,024面・画像5 | 骨未確認・動き0 | 高 | 標本を軽量化し、鋏・歩脚・腹節を分ける。既存の把持・欠損・再生と対応。2026-12-13 Objaverse版（取得版CC BY 4.0）を3万三角形・2048²に軽量化し標本として比較ページへ。同日の実機レビューで造形OK、焼き付けの体色を赤へ寄せた（暖色の画素だけ色相 0.4 倍・彩度 1.35 倍・明るさ 1.15 倍。変更内容として CC BY の表記に含める）。本編は既存の関節つきの形を再利用 |
| アカハライモリ 雌 `newt` | *Cynops pyrrhogaster* | [ffish](https://sketchfab.com/3d-models/162a62976ebd4b7180db6723564b72ab) CC0 | 23,030面・画像2 | 骨 97・動き 1（取得版で確認） | 中 | 可動版の四肢と尾を既存の遊泳・捕食に合わせ、陸上で接地を確認。2026-12-13 可動版は Objaverse に無く、利用者が Sketchfab から glb を取得。骨 97（四肢の逆運動学の目標つき）・動き 1 本（メダカと組の 12.5 秒。メダカも骨 39 で同じ glb）・テクスチャ 2048² を変えずに比較ページで再生。本編も同じ原本を使い、歩行の接地と遊泳の四肢を調整 |
| シャコ `coastalMantis` | *Oratosquilla oratoria* | [ffish](https://sketchfab.com/3d-models/5aa726fd3a0842e0b6e35681134ea2c5) CC0 | 2,345,377面・画像7 | 骨未確認・動き0 | 高 | 高密度標本から捕脚・腹節・尾扇を分離。モンハナシャコへの流用は避ける |
| マダコ 雄 `octopus` | [*Octopus sinensis*](https://www.godac.jamstec.go.jp/bismal/j/view/9060818)（配布表記 *O. vulgaris*） | [ffish](https://sketchfab.com/3d-models/db7cab212b95485d8257deaf951e3706) CC0 | 1,238,896面・画像4 | 骨未確認・動き0 | 高 | 対象種を再照合し、腕ごとに曲げと吸着点を設定。吸盤列を保持 |
| ニホンイシガメ 雌 `turtle` | *Mauremys japonica* | [ffish](https://sketchfab.com/3d-models/f9dbea5a423543a9a38dc0ec0c30a7a9) CC0 | 1,614,570面・画像2 | 骨未確認・動き0 | 高 | 台帳は雄。雌標本は甲の照合に限り、尾と比率は雄の資料を優先 |
| イトマキヒトデ `star` | *Patiria pectinifera* | [ffish](https://sketchfab.com/3d-models/14319712a5f445fe8a1eb461eadf6527) CC0 | 723,304面・画像3 | 骨未確認・動き0 | 中 | 標本を軽量化。腹面を床に沿わせ腕を緩く変形。2026-12-13 Objaverse版（取得版CC BY 4.0）を1.6万三角形・1024²に軽量化（背面を上に）。腕の曲げ・這う動きは未 |
| アサリ `clam` | *Ruditapes philippinarum* | [ffish](https://sketchfab.com/3d-models/b8e09b60b70944018dd15e50ca80b9d9) CC0 | 1,626,936面・画像6 | 骨未確認・動き0 | 中 | 殻紋を保持し左右の殻を分離、蝶番を設定して潜砂に同期 |
| ヒメタニシ `pondSnail` | *Sinotaia quadrata* | [ffish](https://sketchfab.com/3d-models/2b854593a76c4cf3a638af1c148cf78c) CC0 | 549,178面・画像2 | 骨未確認・動き0 | 中 | 殻形を残し、軟体部と殻口の接続を補う |
| カワニナ `snail` | *Semisulcospira libertina* | [ffish](https://sketchfab.com/3d-models/5255dea89c4a4c69bdea79aa9cbda09d) CC0 | 601,286面・画像2 | 骨未確認・動き0 | 中 | 殻を軽量化し、岩上の移動姿勢に追従。2026-12-13 Objaverse版（取得版CC BY 4.0）を4千三角形・512²に軽量化し標本へ。本編の遠景は簡易版、近景は標本の殻と独立生成した軟体部 |
| ミジンコ `daphnia` | *Daphnia sp.* | [チリ国立自然史博物館](https://sketchfab.com/3d-models/b605ff408ce347b2a690152efbe6aa2f) CC0 | 216,988面・画像3 | 骨未確認・動き0 | 中 | 展示用模型。触角と複眼を残し、跳ねる移動に同期。種・実寸は別資料で確認 |
| ミドリイシの仲間 `coral` | *Acropora valenciennesi* | [Smithsonian Institution](https://sketchfab.com/3d-models/ad2212f48b0047809101354d096a8302) CC0 | 100,000面・画像3 | 骨未確認・動き0 | 低 | 標本から枝先を残して軽量化し、群体の寸法と設置面を合わせる |

### 昆虫と陸上の生き物

| 和名・ID | 学名 | 提供元・利用条件 | メッシュ・質感 | 骨格・動作 | 難度 | 推奨方式とゲームへの適用 |
|---|---|---|---|---|---|---|
| カブトムシ雄 `beetle` | *Trypoxylus dichotomus* | [ffish](https://sketchfab.com/3d-models/4c63da789a9f441a98bef9ce83a7dc3e) CC0 | 374,354面・画像2 | 骨未確認・動き0 | 高 | 成虫標本を軽量化。角を除く体長で合わせ、胸部と6脚の支持を設定 |
| ノコギリクワガタ 雄 `stag` | *Prosopocoilus inclinatus inclinatus* | [ffish](https://sketchfab.com/3d-models/5957188ae0994850add29f9038553c95) CC0 | 182,849面・画像2 | 骨未確認・動き0 | 高 | 大顎の左右の支点を復元。大顎込みの全長で接触と開閉を調整 |
| オオカマキリ 雌 `mantid` | *Tenodera aridifolia* | [ffish](https://sketchfab.com/3d-models/1ad8391d8a1e421682e8f4db1902708a) CC0 | 279,036面・画像2 | 骨未確認・動き0 | 高 | 頭・鎌状の前脚と支持脚を分離。[軽量候補](https://sketchfab.com/3d-models/c43d018456204345b32d00df7d62b949)も同作者・CC0、11,003面、画像1、骨未確認・動き0 |
| エンマコオロギ 雌 `cricket` | *Teleogryllus emma* | [ffish](https://sketchfab.com/3d-models/718fb6335a1c4b01a3a8a92d835d3020) CC0 | 150,893面・画像2 | 骨未確認・動き0 | 高 | 長い後脚と触角を分け、屈伸・跳躍・着地の順を合わせる |
| イエバエ `fly` | *Musca domestica* | [DiNArDa](https://sketchfab.com/3d-models/157900941156422fbd9dcdfc38a3be19) CC0 | 96,816面・画像1 | 骨未確認・動き0 | 中 | 約5 mmのスキャン。胸の縞・複眼を維持して翅と脚を分け、台帳の7 mmとの差を確認 |
| クロゴキブリ 雄 `roach` | *Periplaneta fuliginosa* | [ffish](https://sketchfab.com/3d-models/90cd28150c6b4bb2b777f3e4d398e20a) CC0 | 191,134面・画像3 | 骨未確認・動き0 | 高 | 扁平な胴と触角を保つ。壁面で脚先を支持面に合わせる |
| トビズムカデ `centipede` | *Scolopendra mutilans* | [ffish](https://sketchfab.com/3d-models/8f8d1c0305d04637b7abaf4cb54d25a8) CC0 | 178,633面・画像2 | 骨未確認・動き0 | 高 | 節別に再構成し、脚列の位相と体の追従を合わせる |
| オカダンゴムシ `woodlouse` | *Armadillidium vulgare* | [nferre53](https://sketchfab.com/3d-models/f2b3ef3543c24c2f981a18c783f84889) CC BY | 356,122面・画像4 | 骨未確認・動き0 | 高 | 条件付き標本。背板と7対の脚を分け、丸まる動きと接触を照合 |

### 適合する素材を確認できなかったもの

なちゃっとの配布目録と[Sketchfabの配布候補](https://sketchfab.com/search?type=models&features=downloadable)を和名・学名・英名から照合した範囲での保留。未発見は不存在を意味しない。リンクがない行は適合する外部3DのURL・提供元・許諾・メッシュ・画像・骨格・動作が未確認。[既存形状](#カニ以外の生物と水草)・[水域](#水域の魚と小動物追加21点)・[陸上](#陸上と室内の生き物追加10点)・[本編の資料](creature-scale/report.md)を先に使い、足りない部位だけ実物資料で補う。種未確定のものは検索用の代表種・分類群を記す。

| 和名・ID | 照合名 | 難度 | 保留理由・適用案 |
|---|---|---|---|
| イシガキカエルウオ `blenny` ／ ギンガハゼ `watchman` | *Ecsenius yaeyamaensis* ／ *Cryptocentrus cinctus* | 中 | 同種未確認。前者は皮弁、後者は黄地と青斑を維持。ギンガハゼは共生相手との位置を調整 |
| ブラインドケーブフィッシュ `cave` ／ マルチファスキアータス `shellDweller` | *Astyanax mexicanus*（洞窟型）／ *Neolamprologus multifasciatus* | 中 | 洞窟型の眼の形態、貝殻に入る際のひれのたたみ方をそれぞれ補う |
| エビ `shrimp` ／ レッドチェリー `cherry` | *Neocaridina denticulata* 相当 ／ *N. davidi* 系 | 中 | 既存の25／23 mmを維持。主水槽のエビ枠は 2026-12-13 からレッドビー（上の表）。標本室の旧形状とチェリーは種ごとの額角・帯・背筋を照合 |
| ヤマトヌマエビ `amano` | *Caridina multidentata* | 中 | 45 mmの体型と側面斑を実写から補う。配布エビの変形処理を活用 |
| ニシキテッポウエビ `pistolShrimp` | *Alpheus bellulus* | 高 | [boxgizmoの科レベル候補](https://sketchfab.com/3d-models/662f6f42afc94b009d967d6a8ac60058) はFree Standard、123,873面・画像3、骨未確認・動き0。種と配布条件の確認まで保留。左右非対称の鋏を個別に扱う |
| ホンヤドカリ `hermit` ／ スナモグリ `sunamogri` | *Pagurus filholi* ／ *Nihonotrypaea japonica* 相当 | 高 | 前者は殻と腹を分け、後者は現行の穴からの引き抜きに節の変形を合わせる。2026-12-16 ヤドカリは手続きの部位の形と巻き貝の殻（挟める物）で本編へ（[記録](creature-shrimp-hermit/report.md)）。標本の形との比較は未 |
| モンハナシャコ `mantis` | *Odontodactylus scyllarus* | 高 | [splasq](https://sketchfab.com/3d-models/69306fe880fb43379b7c2b8cace45263) はFree Standard、852面・画像1、骨未確認・動き1。角張った様式が基準と合わず見送り。眼と捕脚を別に動かす |
| ミズムシ `isopod` ／ ヨコエビ類 `amphipod` | *Asellus hilgendorfii* ／ Amphipoda | 中 | 扁平な体と側扁した体を区別。歩脚と腹肢の運動を補う |
| アオウミウシ `seaSlug` | *Hypselodoris festiva* | 中 | [yuma727の菓子表現](https://sketchfab.com/3d-models/306e91f844be4471a399110e4c0e6902) はCC BY、10,240面・画像1、骨未確認・動き0。実物の鰓と触角の根拠に使わない |
| キタムラサキウニ `urchin` ／ ウメボシイソギンチャク `anemone` | *Mesocentrotus nudus* ／ *Actinia equina* | 中 | 棘の長短と接地、触手の伸縮と水流応答を個別に補う |
| ゴカイ `gokai` ／ イトミミズ `worms` ／ プラナリア `planaria` | *Hediste diadroma* 相当 ／ *Tubifex tubifex* ／ *Dugesia japonica* | 中 | 動的メッシュを生かし、節の伸縮、群れの揺れ、切断・再生をそれぞれ維持 |
| トウキョウダルマガエルと幼生 `frog` ／ `tadpole` | *Pelophylax porosus porosus* | 高 | [ffishの別亜種](https://sketchfab.com/3d-models/05ed3e3e4c2047f3b077e03beb9d3c2a) はCC0、388,766面・画像2、骨未確認・動き0。成体と幼生の実物を別々に照合 |
| ウーパールーパー `axolotl` | *Ambystoma mexicanum* | 高 | [Animal Animator](https://sketchfab.com/3d-models/d9740a64074d40c98f87bc793f12cef5) はCC BY-NC、140,694面・画像6、骨未確認・動き4。商用候補から除外。既存の外鰓と尾に四肢の支持を追加 |
| トビケラ幼虫 `caddis` ／ カゲロウ幼虫 `mayfly` | *Goera japonica* ／ *Epeorus latifolium* 相当 | 中 | 成虫を除外。筒巣と体、腹部の鰓と尾毛を区別する |
| クロオオアリ `ant` ／ ヒトスジシマカ `mosquito` | *Camponotus japonicus* ／ *Aedes albopictus* | 中 | 働きアリの触角と歩行、蚊の白線と翅の運動を実写で補う |
| アダンソンハエトリ `spider` ／ ヤケヤスデ `millipede` | *Hasarius adansoni* ／ *Oxidus gracilis* | 高 | 眼と4対の脚、胴節ごとの脚列を個別に照合 |
| ワラジムシ `sowbug` | *Porcellio scaber* | 中 | [EvoBiomech](https://sketchfab.com/3d-models/a64b7162dbde44daabe7a50c9233cd8f) はCC BY-NC、675,316面・画像1、骨未確認・動き0。商用候補から除外。既存の尾部の形と脚を維持 |
| シマミミズ `earthworm` ／ ミスジマイマイ `landSnail` | *Eisenia fetida* ／ *Euhadra peliomphala* | 中 | 環帯を保って伸縮、殻を保って足を変形。各々の支持面を合わせる |
| ヒョウモントカゲモドキ `gecko` | *Eublepharis macularius* | 高 | 四肢の指、太い尾と姿勢の連動を実物から補う |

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
| box | 120 | [美ら海](https://www.oki-churaumi.jp/fishbook/1494836674/)・[寸法資料](https://zoobrary.jp/species/calappa-lophos)。トラフカラッパの丸い甲と虎斑の鋏。比較室・保存なし操作で歩脚と鋏を畳む防御姿勢を実装。効果量は未設定 |
| sponge | 100 | [カイカムリ](https://paleontology.sakura.ne.jp/kaikamuri.html)。比較室では前2対で歩行し、後2対を独立して上げる。実物の持ち替えは未実装 |
| boxer | 8 | [小型の観察個体](https://www.youtube.com/watch?v=KMV3YB9U3O0)・[鳥羽水族館](https://aquarium.co.jp/diary/2014/08/12107)。両手の共生相手は一体の造形 |
| shore | 28 | [鳥取県](https://www.pref.tottori.lg.jp/secure/1032976/handbook_marinelife3.pdf#page=5)。歩脚の縞、掌の斑点 |

`pc:` 専用のオリジナル形状は clay（土の甲板）、ivy（鉤脚）、flat（薄甲）、titan（巨腕）、firefly（発光器）、thorn（棘）、wing（遊泳脚）、micro（極小）。固有能力と周囲への発光は未接続。leviathan は節ごとにひれを動かす仮想ボス候補。ruin は結晶の浮遊門。名前・寸法とも暫定。本編の出生・出現テーブルには登録しない。

## カニ以外の生物と水草

2026-12-15　[Objects Kit の水草13点](kit-plants/report.md)。公式目録・取得済み実ファイル・CC0 許諾文を確認。葉の切り抜きと頂点色を維持し、標本室と本編に導入。エディター配置、両鋏、栽培、水槽間の苗の移送に対応。実機での造形承認は未実施。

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

### 現代の住戸の追加素材

[分類別の標本室](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&versions=1) ／ [通常の住戸を編集](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?dev=1&editor=1) ／ [タブ内だけの試作](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household&editor=1)

**配置可・品質評価待ち 65点**。下の配布モデル27点、実物資料や既存の部品から組んだ28点、既存の一体物を分けた4点、既存の植物標本6点。標本の追加は59点。実装上の標本IDは `home:<名前>`、配置原型は `prop:trial-<名前>`。新規品を部屋に自動配置しない。原本があるものは上の比較画面で配布時の状態と配置版を照合できる。冷蔵庫と洗濯機は従来の仮配置版も並ぶ。

[5品の品質再審査](household/materials.md) ／ [標本室で原本・現行・移植を比較](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=materials)。LT・FF・FTF・AC・KBF の承認方式を17キット30品へ展開。原本の選択部品・旧頂点色・移植版を比較できる。

#### 取得した原本

すべて Free Game 3D Assets、[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。商用利用・改変可、クレジット不要。このライブラリは生成AIを使用した素材を含む。販売・公開時は各プラットフォームの規約に従い、生成AI利用を申告する。下表は原本の配布ページと採用部品（代表寸法は mm、概数）。

| キット | GLB バイト数 | 配置版の標本と部品接頭辞 |
| --- | ---: | --- |
| [elec-kbd-kit](https://3d.freegameui.net/models/elec-kbd-kit) | 2,539,460 | [フルキーボード](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:keyboard&versions=1)（KBF・幅450）、[テンキーレスキーボード](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:compactKeyboard&versions=1)（KBT・幅360） |
| [room-cleaning-tools-kit](https://3d.freegameui.net/models/room-cleaning-tools-kit) | 11,962,796 | [掃除用ほうき](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:broom&versions=1)（BR・全長1100）、[ちりとり](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:dustpan&versions=1)（DP・幅250） |
| [room-electric-fan-kit](https://3d.freegameui.net/models/room-electric-fan-kit) | 517,764 | [リビング扇風機](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:floorFan&versions=1)（FF・高さ978） |
| [room-folded-clothes-kit](https://3d.freegameui.net/models/room-folded-clothes-kit) | 20,182,752 | [畳んだTシャツ](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:shirt&versions=1)（TSH・幅306）、[重ねたタオル](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:towels&versions=1)（TWL・幅323）、[畳んだスウェット](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:sweater&versions=1)（SWT・幅328） |
| [room-futon-kit](https://3d.freegameui.net/models/room-futon-kit) | 6,629,984 | [敷いた布団と枕](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:futon&versions=1)（FTL・敷布団の幅1000）、[畳んだ布団と枕](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:foldedFuton&versions=1)（FTF・幅1000） |
| [room-game-console-kit](https://3d.freegameui.net/models/room-game-console-kit) | 4,311,824 | [携帯ゲーム機](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:handheld&versions=1)（HH・幅240）、[折りたたみ携帯ゲーム機](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:pocketGame&versions=1)（CL・幅150）、[携帯ゲーム機のドック](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:gameDock&versions=1)（DK・幅140） |
| [room-monitor-kit](https://3d.freegameui.net/models/room-monitor-kit) | 265,460 | [液晶モニター](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:monitor&versions=1)（MON・幅620） |
| [room-refrigerator-kit](https://3d.freegameui.net/models/room-refrigerator-kit) | 4,554,104 | [二扉冷蔵庫](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:fridgeFine&versions=1)（FR2・幅600） |
| [room-remote-control-kit](https://3d.freegameui.net/models/room-remote-control-kit) | 3,219,304 | [テレビのリモコン](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:tvRemote&versions=1)（TV・長さ170）、[エアコンのリモコン](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:acRemote&versions=1)（AC・長さ145） |
| [room-rug-kit](https://3d.freegameui.net/models/room-rug-kit) | 8,017,032 | [円形ラグ](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:roundRug&versions=1)（RGC・直径1400）、[長方形カーペット](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:carpet&versions=1)（RGR・長辺1900） |
| [room-table-clock-kit](https://3d.freegameui.net/models/room-table-clock-kit) | 1,122,260 | [置き時計](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:clock&versions=1)（MC・幅260） |
| [room-table-kit](https://3d.freegameui.net/models/room-table-kit) | 10,711,516 | [棚付きローテーブル](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:lowTable&versions=1)（LT・幅1050）、[丸いちゃぶ台](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:teaTable&versions=1)（CB・直径800）、[四人掛け食卓](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:familyTable&versions=1)（DT4・幅1350） |
| [room-tissue-box-kit](https://3d.freegameui.net/models/room-tissue-box-kit) | 542,444 | [ティッシュ箱](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:tissue&versions=1)（TB・奥行120） |
| [room-vacuum-cleaner-kit](https://3d.freegameui.net/models/room-vacuum-cleaner-kit) | 734,576 | [ロボット掃除機](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:robotVacuum&versions=1)（RV・本体径340）、[スティック掃除機](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:stickVacuum&versions=1)（SV・高さ1106） |
| [room-washing-machine-kit](https://3d.freegameui.net/models/room-washing-machine-kit) | 3,756,092 | [縦型洗濯機・内槽付き](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:washerFine&versions=1)（WTO・幅560） |

[取得版の SHA-256・採用部品・横原点](../../src/aquarium/home/kits.json)を照合する。[既存の変換](tools/bake_household.py)を引数なしで実行（NumPy、Pillow）。再取得は `npx -y freegame3d@1 download model/<キット名> --out src/aquarium/home --format glb --json`。各 GLB の選択部品の全三角形を入力し、部品名を保持して m を mm に変換し 0.1 mm 刻みに量子化。HH・CL・DK・TV・AC の計94面は量子化でつぶれ、描画メッシュでは除外される。UV のベース色と遮蔽を頂点に焼き、ラグ・木製天板・布団の広い面を細分。印刷・木目の細部、透過、法線マップ、粗さ、金属度の再現には限界がある。頂点色は遠景・編集中・読込待ちに使用。近景は選択した部品の材質保持版を読む。[部品別の接触](../../src/aquarium/StudyKits.ts)は箱、円筒、環などで近似し、冷蔵庫の庫内と洗濯槽は中を空けた。手が触れる扉とふたには原本の回転軸を使用。

ロボット掃除機は RV の本体・バンパー・センサー帯・ブラシ・開始ボタン・測距塔・車輪が分かれている。車輪3個は同じノード。内部、開閉部、モーター、ダストボックスは原本にない。現時点の接触は外周、ブラシの回転域、車輪など。内部用の部品と侵入可能な空洞を持つ原本は保留。充電台は別の静止模型。[将来案](game-design.md#ロボット掃除機の検討案)

#### 配布モデル以外の配置版

製品資料は構造と寸法の参考に限定。写真・図面・ブランド意匠は取り込まない。特定製品の再現を意図せず、寸法は標本室に表示する模型用の値。採用できる個別の完成品がないものは既存の板・曲面・配線・開度の部品を組み合わせた。以下の形と素材感は未承認。

| 分類と加工 | 対象・参照資料 |
| --- | --- |
| [家電](../../src/aquarium/StudyModern.ts) | [充電台](https://store.irobot-jp.com/client_info/FS/html/20190222_Roomba.pdf)の接点と窓、[壁掛けエアコン](https://panasonic.jp/catalog/ctlg/j_aircon/j_aircon.pdf)の吸込口と可動風向板、[加湿器](https://jp.sharp/support/air_purifier/doc/hve70_50_mn.pdf)の給水部・水位窓、スマート照明の拡散カバー。通電なし。 |
| PC・電子機器、電源 | [スマートフォン](https://images.apple.com/jp/iphone-17/specs/)の背面レンズと充電口、[ワイヤレス充電器](https://www.ankerjapan.com/products/b2519)の滑り止め、スマートスピーカー、[見守りカメラ](https://store.google.com/product/nest_cam_indoor_wired_3rd_gen_specs?hl=en-US)の脚、USB充電器・USB-Cケーブル、元スイッチ付き延長タップ。台内の個別スイッチ式と区別。 |
| [机と内装](../../src/aquarium/StudyInterior.ts) | [ヘッドホン](https://www.sony.jp/headphone/special/park/products_eb/tech3.html)のイヤーパッド、[マウスパッド](https://www.logicool.co.jp/ja-jp/shop/c/logi-mousepads)の縁、[3Dプリンター](https://cdn1.bambulab.com/documentation/quick-start-f507128172bdf/Quick%20start%20guide%20-%20A1%20mini-EN.pdf)の片持ち桁・造形台、A4雑誌、幅1 m丈2 mのカーテン、[25 mmのブラインド](https://www.toso.co.jp/products/aluminumblind/clear/)、高さ60 mmの巾木。布と羽根は固定。 |
| [飼育設備と用品](../../src/aquarium/StudyCare.ts) | [上部式](https://product.gex-fp.co.jp/p_manuals/234/grande%20custom%20600.pdf)・[外掛け式](https://product.gex-fp.co.jp/fish/?cid=337&id=202&m=ProductListDetail)の濾過槽と取水口、[自動給餌器](https://product.gex-fp.co.jp/p_manuals/739/Digital_FoodClock.pdf)のドラムと固定ねじ、[飼育ケース](https://product.gex-fp.co.jp/exoterra/index.php?cid=1&did=3&m=CatalogList)の陸場と網ぶた、霧吹き、[水草用ピンセット](https://product.gex-fp.co.jp/fish/?cid=8&did=246&m=CatalogList)、吸盤付き水温計、既存の餌袋を未開封で転用。水陸ケースは上半分の透明壁・水を省略。濾過や給餌は動作しない。 |
| その他 | プルタブ付き飲料缶、樹皮・節・切り口のある小枝。 |
| 既存形状の再利用 | mediaBench をテレビと台、dishes を重ねた皿とマグに分離。旧IDと一体物も維持。ショートヘアーグラス、ブセファランドラ、アナアオサ、タマシダ、落ち葉、マングローブ風の根の形を登録。固定標本で成長なし。 |

#### 既存のまま利用する物

[3LDKの寸法表](apartment/dimensions.md)のソファ、食卓・椅子、ベッド、ドア・窓などは標準配置を維持。収納・食器棚は #129、電子レンジ・炊飯器・家庭用ゲーム機・コントローラー・PC本体・マウス・スピーカー・折りたたみ携帯・本・ペットボトル・文房具・ゴミ箱・玩具・スリッパは既存標本を使用する。大きさ・縦横比を変えられる比較水槽、キューブ枠、水槽台、外部式・スポンジ式フィルター、水槽灯、ヒーター、エアレーション、小動物用ケース、魚網、餌容器、バケツ、ろ材、水換えと掃除用品、岩と流木は既存登録を使う。キューブ枠・小動物用ケースの透明面は未実装。円筒など矩形以外の水を保持する槽は、現行の水域と底床が直方体を前提とするため保留。

### 既存の棚と水換え用品

- [水換えと家具の標本、取得履歴と加工条件](household/report.md#素材の出典)。保存なしの試作で外部家具2点を既存の三段収納・道具箱と併用。標本室では食器棚の扉と引き出しを個別に比較できる。下記の未接続項目は通常プレイでの状態。

| 取得元・利用条件 | GLB取得・形状確認 | ゲーム内の幅×奥行×高さ（mm） | 可動部・接触・使用先 |
| --- | --- | --- | --- |
| [Room Open Shelf Kit](https://3d.freegameui.net/models/room-open-shelf-kit)・CC0 1.0 | 3,106,424 B、SHA-256照合済み。縦型 OSV の7部品、660面 | 420×292×880 | 固定。棚板・側板・背板に個別の当たり。標本 `home:openShelf` と二槽の間。 |
| [Room Cupboard Kit](https://3d.freegameui.net/models/room-cupboard-kit)・CC0 1.0 | 1,883,620 B、SHA-256照合済み。腰高 CBW の22部品、1,208面 | 1,220×503×950（引き手込み） | 左扉0～90°は `home:cupboard` とLDK、中央段0～280 mmは標本 `home:cupboardTray`。扉・引き手・中棚・レールを分離。 |

この2点は OSV・CBW を品別に抽出し、通常版3件の近景にも使用。形状・ハッシュを再照合し、家具の候補に限って板・金物の表現を追加。三段棚、食器棚の扉と引き出しは [暫定OKの比較案](household/report.md#代表例の選定)。正式配置には未採用。

両キットとも商用利用・改変可、クレジット不要。[CC0](https://creativecommons.org/publicdomain/zero/1.0/)。Free Game 3D Assets には生成AIを使用した素材が含まれる。公開・販売時は各プラットフォームの規約に従って生成AIの利用を申告する。

- 家具23点は [住戸の ID と寸法](apartment/dimensions.md) をそのまま参照し、箱の面を直接描画。既存の配置・衝突は本編に残す。画面の幅は各部品を含めた外接幅。
- phone は [2012年頃の折りたたみ端末](https://www.docomo.ne.jp/support/product/p01e/spec.html) の閉時 111 × 51 mm を参考にした独自の筐体。キーを太くして蝶番で開閉。heater は [ジェックス](https://product.gex-fp.co.jp/fish/?cid=5&did=535&m=CatalogList) の本体長 116 mm を参考にカバー・吸盤・短いコードを表現。通電・加温なし。
- tower、mouse、speaker、book、thread、ruler、glue、food、bucket、pot、capsule は汎用の独自形状。参考は [ケース](https://www.monotaro.com/g/04273519/)、[有線マウス](https://www.elecom.co.jp/photo/ps1/M-K8URBK_s1.pdf#page=3)、[のり](https://my.ebook5.net/tombow/catalog2026_2027/)、[バケツ](https://item.rakuten.co.jp/vivahome/46113217/)。製品の特定型番を再現せず、実寸は暫定。可動・収納・破壊・結束・浮力・共通登録は別判定。

### 自然物の実物スキャンと机・台所の小物（2026-12-15）

[記録・出典・寸法の変更理由](nature-scans/report.md) ／ [標本室：地衣の付いた川石とサワガニ](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:mossStone&pair=home:sawagani&scale=1) ／ [りんご](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:apple&pair=home:sawagani&scale=1)

- **自然物 12 点**：Poly Haven（CC0）の rock_moss_set_02・namaqualand_stones_01・stone_01・dry_branches_medium_01・bark_debris_01・single_root・dead_quiver_branch_01・dead_tree_trunk・lambis_shell。頂点色へ焼き込み、当たりは楕円体の和。岩・幹は大きく縮めて形を流用（実寸の再現ではない）。標本の分類「自然物」、配置原型 `prop:trial-<ID>`。
- **景色の小石・持てる小石と石**：上と同じスキャンの 8 形状。旧形は `aquarium.html?pebbles=old`。
- **机・台所の小物 20 点**：Free Game 3D Assets（CC0）の room-stationery-kit・food-fruit-kit（原本は未収録、頂点色のみ）、room-cup-kit・room-vase-kit（原本も収録）。SHA-256 は [kits.json](../../src/aquarium/home/kits.json)。
- 存在・取得・ライセンスは確認済み。造形品質はユーザー未承認（標本室の品質一覧は「改善」）。新しい物を部屋に自動配置しない。

### フィールド制作の配置素材 50 点（2026-12-15）

[記録・出典・寸法・検証](prop-scans/report.md) ／ [標本室：素焼きの植木鉢とサワガニ](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:clayPot&pair=home:sawagani&scale=1) ／ [風山石](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:fuzan1&pair=home:sawagani&scale=1)

- **自然物 22 点**：なちゃっと水族館 Objects Kit（CC0）の風山石 5・岩 4・流木 3、Poly Haven（CC0）の苔の岩 2・松の根・苔の切り株・絡んだ根、Free Game 3D Assets（CC0）food-shellfish-kit の貝殻 5（アサリ・ハマグリ・ホタテ・カキ・サザエ）。
- **生活用品・工具・電子物 28 点**：Poly Haven のゴムのアヒル・虫眼鏡・ドライバー・プライヤー・園芸用の手袋・プラスチックのかご・育苗トレー・素焼きの植木鉢・移植ごて・ブリキのじょうろ・洗剤のスプレー・付箋・メモ帳・丸眼鏡・腕時計・電子基板・錆びた缶・木のスプーン・目覚まし時計・懐中電灯・籐のかご・長靴、Free Game 3D Assets room-toy-block-kit の積み木 5・ブロック玩具。
- 頂点色の焼き込みは既存の自然物と同じ。当たりは**距離の格子**（中空の物は壁の厚みだけで、口から入れる）。材質・質量・浮力・摩擦は `SCAN_PROPS`。
- 存在・取得・ライセンス・ゲーム適用は確認済み。造形品質はユーザー未承認（品質一覧は「改善」）。部屋・水槽へ自動配置しない。原本は `試し/原本素材_配置素材拡充_20261215/`（SHA-256 付き）。

## 次の制作候補

- 水域は下の21点を追加。水槽ごとの同居、共生の行動、餌・水質・繁殖、現場での表示距離は未決。
- 陸上と室内の10点は下の台帳へ追加。既存のザリガニ・ナマズの大型個体、ムカデ・タコ・ウツボ・モンハナシャコはボス候補に留める。
- 配置素材（2026-12-15 の 50 点の続き）：ヤドカリ（貝殻の住み替え）・テナガエビは 2026-12-16 に本編へ導入。ナマズ・カエル・水生昆虫の品質改善は未着手。Poly Haven の苔（moss_01）は透明な板の束で、今の焼き込みでは使えない。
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
| blenny | イシガキカエルウオ 50 | [WEB魚図鑑](https://zukan.com/fish/internal3434_new) | 頭の小黒点と皮弁。2026-12-16：本編用の形は配布キットの手順で別に作った（`ishigakikaeruuo`。下の行） |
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
