# フィールド制作の配置素材 50 点：石・流木・根・貝殻・積み木・生活の小物（2026-12-15）

担当範囲：ユーザーが正式フィールドと探索経路を作り始めた時に素材不足で止まらないよう、**配置できる物**を増やす。AI は利用許諾済み 3D 素材の調査・取得・加工、当たり・物理・共通登録まで。正式フィールドと検証場の標準配置には何も置いていない（新しい物はフィールドエディターの「＋」から置く）。

## 1. 洗い出しと優先順位

[素材台帳](../model-ledger.md)・[品質の照合](../quality.md)・標本室の品質一覧（保留 130 件）・フィールドエディターの目録・[ロードマップ](../roadmap.md)・[未解決事項](../open-issues.md)を照合し、住戸試走（`aquarium.html?trial=household`）の景色を見て判断した。

| 判断の材料 | 分かったこと | 判断 |
| --- | --- | --- |
| 既存の充実度 | 自然物はスキャン 12 点（[nature-scans](../nature-scans/report.md)）だけ。岩・流木は地形の一部で、置いて動かせる大きな石・流木・根・苔の物が無い。貝殻はスキャンのラムビス 1 点のみ | 自然物を最優先（17 点）＋貝殻 5 点 |
| 造形品質 | 標本室の「保留」に、手作りの低品質な生活用品（じょうろ・歯ブラシ・スプレー・サンダル・電子機器など）が多い | 実物スキャンの生活用品・工具・電子物 22 点で置き換えの候補を作る（既存は消さない） |
| ゲーム性 | カニの目線で入れる・登る・持てる・浮く物が探索の幅を作る | 中空の物（植木鉢・かご・長靴・育苗トレー）は壁の厚みだけを当たりにし、口から入れる。浮く物（アヒル・積み木・流木）と沈む物（石・貝殻）を揃える |
| 利用許諾 | CC0 の大きな供給元が 3 つ取得済み・未使用で残っていた | なちゃっと水族館 Objects Kit・Poly Haven・Free Game 3D Assets のみ使用 |
| 制作コスト | 既存のスキャン焼き込み（[bake_scans.py](../tools/bake_scans.py)）を拡張すれば 1 点あたりの追加作業がほぼ無い | 同じ工程で 50 点を一括処理 |
| 生き物（ヤドカリ・テナガエビ導入・ナマズ／カエル／水生昆虫の品質） | 生き物は種ごとに行動・寸法・繁殖・捕食の接続が要り、1 種ずつ実機比較が必要（[生き物の制作](../../../CLAUDE.md)） | 今回は扱わず、別の作業として残す（[未解決事項](../open-issues.md)） |

## 2. 出典と利用条件

すべて [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)（改変・商用利用・再配布可、表示不要）。2026-12-15 に取得。原本は主チェックアウトの `試し/原本素材_配置素材拡充_20261215/`（約 115 MiB、README・`sha256.txt` 付き）に置き、リポジトリには焼き込み後の頂点・色・距離の格子だけを入れる（`src/aquarium/scan/propScans.json` 2.8 MB、開発モードか `prop:trial-` を含む配置の時だけ遅延読み込み）。

| 供給元 | 取得方法 | 使った物 |
| --- | --- | --- |
| [なちゃっと水族館 Objects Kit](https://cda-social.github.io/aquarium/kit/manifest.json) | `objects/{k1-k5,r0-r3,w1-w3}.glb`。ライセンス文は既存の [LICENSE-objects-kit.txt](../../../public/creature-kit/LICENSE-objects-kit.txt) と同じ | 風山石 5・岩 4・流木 3 |
| [Poly Haven](https://polyhaven.com/models) | API `https://api.polyhaven.com/files/<id>` の 1k glTF | 苔の岩・根・切り株 5、生活用品・工具・電子物 22 |
| [Free Game 3D Assets](https://3d.freegameui.net/) | `npx -y freegame3d@1 download model/<kit> --format glb` | food-shellfish-kit（貝殻 5）・room-toy-block-kit（積み木・ブロック 6） |

Free Game 3D Assets は生成AIを使用した素材を含むため、公開・販売時は各プラットフォームの規約に従い申告する（既存の 20 点と同じ扱い）。

取得したが使わなかった物：Poly Haven の moss_01（苔は透明な板の束で、頂点色の焼き込みでは形にならない）・lightbulb_01・plastic_container・sand_rocks_small_01（既存の小石・容器と重なる）。

## 3. 一覧（標本の分類：自然物 22・生活用品 27・PC・電子機器 1）

配置原型は `prop:trial-<ID>`（標本室では `home:<ID>`）。原本の外寸は glTF の単位（m）を mm に直した値。ゲーム内の外寸は焼き込み後の外接箱。当たりは「符号付き」＝中身の詰まった物、「殻」＝壁の厚みだけ（中空・薄い物）。格子は距離の格子の分割数。

| ID | 名前 | 原本（供給元 / 部品） | 原本の外寸 mm | ゲーム内 mm | 三角形 | 当たり・格子 | 質量・材質・浮力 / 自重 |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| fuzan1 | 風山石（大） | objects-kit/k1.glb / 全体 | 559×392×501 | 220×154×197 | 3,600 | 符号付き・31×24×29 | 7.05 kg・rock・浮力 .38 |
| fuzan2 | 風山石（中・高） | objects-kit/k2.glb / 全体 | 445×322×490 | 172×125×190 | 3,400 | 符号付き・29×23×31 | 4.67 kg・rock・浮力 .38 |
| fuzan3 | 風山石（中） | objects-kit/k3.glb / 全体 | 397×291×402 | 163×120×165 | 3,200 | 符号付き・31×24×32 | 3.31 kg・rock・浮力 .38 |
| fuzan4 | 風山石（小） | objects-kit/k4.glb / 全体 | 368×254×377 | 142×98×145 | 3,000 | 符号付き・31×23×32 | 2.15 kg・rock・浮力 .38 |
| fuzan5 | 風山石（添え石） | objects-kit/k5.glb / 全体 | 251×169×260 | 106×71×110 | 2,600 | 符号付き・31×22×31 | .9 kg・rock・浮力 .38 |
| blackRock | 黒い大岩 | objects-kit/r0.glb / 全体 | 957×506×507 | 300×159×159 | 4,000 | 符号付き・31×19×19 | 8 kg・rock・浮力 .36 |
| slabRock | 平たい岩 | objects-kit/r1.glb / 全体 | 430×91×266 | 200×42×124 | 3,200 | 符号付き・31×11×22 | 1.17 kg・rock・浮力 .38 |
| boulderRock | 丸い岩 | objects-kit/r2.glb / 全体 | 270×149×208 | 150×83×115 | 3,000 | 符号付き・31×20×25 | 1.76 kg・rock・浮力 .38 |
| blockRock | 角ばった岩 | objects-kit/r3.glb / 全体 | 158×102×146 | 100×65×93 | 2,400 | 符号付き・31×22×30 | .66 kg・rock・浮力 .38 |
| branchWood | 枝流木 | objects-kit/w1.glb / 全体 | 547×311×104 | 350×199×67 | 4,199 | 符号付き・49×30×14 | .22 kg・wood・浮力 1.15 |
| forkWood | 太い流木（Y 字） | objects-kit/w2.glb / 全体 | 392×233×119 | 250×148×76 | 3,600 | 符号付き・50×32×19 | .44 kg・wood・浮力 1.15 |
| curveWood | 太い流木（S 字） | objects-kit/w3.glb / 全体 | 439×157×83 | 280×100×53 | 3,600 | 符号付き・49×21×14 | .24 kg・wood・浮力 1.15 |
| mossBoulder | 苔むした岩 | polyhaven/rock_moss_set_01 / rock_moss_set_01_rock01 | 2240×1468×3369 | 133×87×200 | 3,598 | 符号付き・23×17×31 | 1.9 kg・rock・浮力 .38 |
| mossCobble | 苔むした丸石 | polyhaven/rock_moss_set_01 / rock_moss_set_01_rock03 | 2107×1099×2074 | 140×73×138 | 2,800 | 符号付き・31×19×31 | 1.67 kg・rock・浮力 .38 |
| pineRoots | 松の根 | polyhaven/pine_roots / pine_roots_a | 1741×143×826 | 420×34×199 | 4,999 | 符号付き・49×9×26 | .35 kg・wood・浮力 1.3 |
| mossStump | 苔の付いた切り株 | polyhaven/tree_stump_01 / 全体 | 1424×572×1591 | 233×93×260 | 4,599 | 符号付き・29×15×31 | 1.8 kg・wood・浮力 1.2 |
| rootCluster | 絡んだ根 | polyhaven/root_cluster_01 / 全体 | 4121×1508×2684 | 420×154×274 | 6,000 | 符号付き・49×22×34 | .6 kg・wood・浮力 1.25 |
| asariShell | アサリの貝殻 | freegame3d/food-shellfish-kit/food-shellfish-kit.glb / ASARI_Shell | 41×19×31 | 40×18×30 | 1,600 | 符号付き・19×12×15 | .016 kg・rock・浮力 .4 |
| hamaguriShell | ハマグリの貝殻 | freegame3d/food-shellfish-kit/food-shellfish-kit.glb / HAMA_Shell | 60×29×46 | 60×29×46 | 1,800 | 符号付き・25×15×21 | .056 kg・rock・浮力 .4 |
| hotateShell | ホタテの貝殻 | freegame3d/food-shellfish-kit/food-shellfish-kit.glb / HOTATE_Shell | 120×38×121 | 119×38×120 | 2,400 | 殻 3mm・31×14×31 | .06 kg・rock・浮力 .4 |
| kakiShell | カキの貝殻 | freegame3d/food-shellfish-kit/food-shellfish-kit.glb / KAKI_Shell | 101×30×71 | 100×30×70 | 1,998 | 符号付き・31×13×24 | .08 kg・rock・浮力 .4 |
| sazaeShell | サザエの貝殻 | freegame3d/food-shellfish-kit/food-shellfish-kit.glb / SAZAE_Shell,SAZAE_Horns | 71×56×64 | 80×64×73 | 1,192 | 符号付き・32×26×29 | .15 kg・rock・浮力 .4 |
| blockArch | 積み木（アーチ） | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / AR_Arch | 80×40×40 | 80×40×40 | 900 | 符号付き・31×19×19 | .06 kg・wood・浮力 1.35 |
| blockCube | 積み木（立方体） | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / CB_Cube | 40×40×40 | 40×40×40 | 700 | 符号付き・19×19×19 | .045 kg・wood・浮力 1.4 |
| blockCylinder | 積み木（円柱） | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / CY_Cylinder | 40×80×40 | 40×80×40 | 800 | 符号付き・18×32×19 | .07 kg・wood・浮力 1.4 |
| blockPlank | 積み木（板） | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / PL_Plank | 80×20×40 | 80×20×40 | 700 | 符号付き・31×12×18 | .045 kg・wood・浮力 1.4 |
| blockRoof | 積み木（三角） | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / TR_Roof | 78×39×40 | 78×39×40 | 700 | 符号付き・31×18×19 | .03 kg・wood・浮力 1.4 |
| studBlock | ブロック玩具 | freegame3d/room-toy-block-kit/room-toy-block-kit.glb / SB_Body,SB_Stud1,SB_Stud2,SB_Stud3,SB_Stud4,SB_UnderTube | 80×58×80 | 32×23×32 | 732 | 符号付き・16×13×16 | .006 kg・rock・浮力 1.6 |
| rubberDuck | ゴムのアヒル | polyhaven/rubber_duck_toy / 全体 | 214×286×300 | 71×95×100 | 2,400 | 符号付き・24×30×31 | .045 kg・foam・浮力 4 |
| magnifier | 虫眼鏡 | polyhaven/magnifying_glass_01 / 全体 | 132×27×272 | 112×23×230 | 2,400 | 殻 8mm・18×8×31 | .12 kg・rock・浮力 .55 |
| screwdriver | ドライバー | polyhaven/screwdriver / 全体 | 27×27×209 | 26×26×200 | 1,600 | 符号付き・9×9×31 | .07 kg・rock・浮力 .5 |
| pliers | ウォーターポンププライヤー | polyhaven/tongue_groove_pliers / 全体 | 62×14×244 | 61×14×240 | 2,000 | 殻 10mm・12×7×31 | .28 kg・rock・浮力 .13 |
| gardenGloves | 園芸用の手袋 | polyhaven/garden_gloves_01 / 全体 | 226×76×299 | 197×66×260 | 3,000 | 符号付き・39×17×49 | .06 kg・foam・浮力 1.1 |
| plasticCrate | プラスチックのかご | polyhaven/plastic_crate_01 / 全体 | 299×263×408 | 264×232×360 | 4,000 | 殻 5mm・32×29×41 | .9 kg・rock・浮力 .95 |
| seedTray | 育苗トレー | polyhaven/seeding_tray_01 / 全体 | 220×61×220 | 220×61×220 | 3,000 | 殻 3mm・31×13×31 | .08 kg・rock・浮力 .95 |
| clayPot | 素焼きの植木鉢 | polyhaven/planter_pot_clay / 全体 | 266×222×264 | 170×142×168 | 2,600 | 殻 8mm・31×27×31 | .75 kg・rock・浮力 .55 |
| trowel | 移植ごて | polyhaven/trowel_01 / 全体 | 99×103×347 | 86×89×300 | 1,800 | 殻 6mm・13×13×31 | .16 kg・rock・浮力 .35 |
| wateringTin | ブリキのじょうろ | polyhaven/watering_can_metal_01 / 全体 | 191×197×452 | 169×174×400 | 3,599 | 符号付き・24×25×49 | .45 kg・rock・浮力 .35 |
| sprayCleaner | 洗剤のスプレー | polyhaven/multi_cleaner_bottle / 全体 | 88×228×90 | 89×230×90 | 2,399 | 符号付き・16×31×16 | .12 kg・rock・浮力 1.6 |
| stickyNotes | 付箋の束 | polyhaven/office_notepads / office_notepads_sticky_stack | 72×22×72 | 72×22×72 | 600 | 符号付き・29×13×29 | .04 kg・wood・浮力 1.2 |
| memoPad | メモ帳 | polyhaven/office_notepads / office_notepads_yellow_pad | 223×10×307 | 218×10×300 | 900 | 殻 10mm・24×6×31 | .12 kg・wood・浮力 1.15 |
| spectacles | 丸眼鏡 | polyhaven/round_spectacles / 全体 | 158×46×149 | 140×41×132 | 2,400 | 殻 4mm・31×13×30 | .03 kg・rock・浮力 .6 |
| wristWatch | デジタル腕時計 | polyhaven/digital_wrist_watch / 全体 | 36×8×217 | 39×9×230 | 2,000 | 殻 8mm・10×7×31 | .045 kg・rock・浮力 .6 |
| circuitBoard | 電子基板 | polyhaven/circuit_board / 全体 | 404×78×398 | 240×47×237 | 4,000 | 殻 5mm・32×11×31 | .15 kg・rock・浮力 .55 |
| rustyCan | 砂利の詰まった錆びた缶 | polyhaven/can_rusted / 全体 | 124×151×125 | 99×120×99 | 2,000 | 符号付き・27×31×27 | 1.1 kg・rock・浮力 .45 |
| woodSpoon | 木のスプーン | polyhaven/wooden_spoon / 全体 | 87×25×278 | 78×23×250 | 1,400 | 殻 6mm・14×8×31 | .03 kg・wood・浮力 1.3 |
| alarmClock | 目覚まし時計 | polyhaven/alarm_clock_01 / 全体 | 132×174×67 | 128×170×65 | 2,599 | 符号付き・25×31×15 | .32 kg・rock・浮力 .7 |
| flashlight | 懐中電灯 | polyhaven/small_plastic_torch / 全体 | 100×55×228 | 88×48×200 | 2,399 | 符号付き・17×12×31 | .14 kg・rock・浮力 1.1 |
| wickerBasket | 籐のかご | polyhaven/wicker_basket_01 / 全体 | 386×119×295 | 340×105×260 | 3,998 | 殻 8mm・31×14×25 | .35 kg・wood・浮力 1.2 |
| rubberBoot | 長靴 | polyhaven/rubber_boots / rubber_boots_l | 91×373×266 | 81×330×236 | 3,400 | 殻 6mm・14×41×31 | .55 kg・foam・浮力 .9 |

寸法の判断：
- 実物どおり：貝殻（アサリ 40・ハマグリ 60・ホタテ 120・カキ 100・サザエ 80 mm）、積み木（一辺 40 mm 系）、ブロック玩具（幼児向けの大きい 2×2、約 32 mm。焼き込み当初の 80 mm は実物より大きすぎたので直した）、生活用品と工具（原本の実寸に近い値）。
- 縮めて形を流用（実寸の再現ではない）：苔の岩・根・切り株・絡んだ根は原本が 1.4〜4.1 m の岩や根株で、カニの水槽と部屋に置ける 0.2〜0.4 m にした。風山石・Objects Kit の岩と流木は配布元の大きさの 0.4〜0.6 倍で、水槽のレイアウト用の石と流木の一般的な大きさにした。
- 質量：石・流木は焼き込みで測った体積 × 密度（石 2.6〜2.8、流木 0.85 g/cm3）。それ以外は実物の目安。錆びた缶は中に砂利が詰まった形なので中身の詰まった物（1.1 kg、沈む）として名前を「砂利の詰まった錆びた缶」にした。

## 4. 制作の工程

1. [bake_scans.py](../tools/bake_scans.py) を拡張：`SCAN_SPECS=<scan_specs.json>`・`SCAN_OUT`・`SCAN_ONLY`。GLB をそのまま読み、部品名で選んで結合、`rot` で置く向きを直す。粗い原本（積み木など）は単純な細分をしてから減らす。仕様は [scan_specs.json](scan_specs.json)。
2. 既存の自然物と同じく、元の色 × 遮蔽を頂点色へ焼き、位置を 16 bit に量子化。
3. **当たりは距離の格子**（今回の新方式）。楕円体の和では面の 5 割が長さの 5% 以上膨らみ、約 18% に穴があった。最長辺 26 分割（殻・細長い物は 36〜50）、1 マスは 3 mm 以上。中身の詰まった物は格子の外周からの塗りつぶし ＋ 3 軸の光線の交差数の多数決で内外を決め、殻の物は表面からの距離 − 厚みの半分。読み込み時に三線形補間で SDF にする（`ScanMesh.gridSdf`）。外接箱は描いた形 ± 殻の厚み。
4. [pack_scans.mjs](../tools/pack_scans.mjs) `<焼き込み結果> propScans` で `src/aquarium/scan/propScans.json` を書き出す。
5. 登録：[StudyScanProps.ts](../../../src/aquarium/StudyScanProps.ts) の行を StudyModern の配置候補へ足すだけ（共通登録 `registerHousehold`、専用 UI・専用の保存形式なし）。物理の材質（rock / wood / foam）・質量・浮力・摩擦・高摩擦は `SCAN_PROPS` から HouseholdTrial の既定値へ渡す。木は吸水して重くなる（既存の吸水）。foam（アヒル・手袋・長靴）は把持が柔らかい。

再生成：原本を取得し、`SCAN_SPECS=docs/aquarium/prop-scans/scan_specs.json SCAN_OUT=propScans.json` を付けて Blender 5.2 の背景実行で `bake_scans.py <原本のフォルダ> <出力先>`、続けて `node docs/aquarium/tools/pack_scans.mjs <出力先>/propScans.json propScans`。

## 5. 使い方

- フィールド制作画面（`aquarium.html?studio=1` →「＋ 追加」の配置カタログ）と、開発用設定ボードのフィールドエディター（フィールド → 確認・編集を始める）の追加一覧に「＋苔むした岩」「＋長靴」など 50 点が出る。既定は「固定する」。外すと物理の物になり、沈む・浮く・押せる・挟んで持てる。
- 標本室：分類「自然物」「生活用品」「PC・電子機器」、品質一覧では「改善」（ユーザー未承認）。`atlas.html?id=home:clayPot&pair=home:sawagani&scale=1` のようにサワガニと並べ、ゲームのピクセル描画で確認できる。「エディターで配置を試す」から置ける。
- 水辺の図鑑：置いた 50 点は「道具と物」の頁に載る（2026-12-16 訂正。2026-12-15 版の「物は載らない」は誤り）。経路は次のとおり。
  - 発見：[JournalWalk.ts](../../../src/aquarium/JournalWalk.ts) の `surroundings` が共通登録（FIELD_REG）の実配置（`prop:trial-<id>`。原型 catalogOnly・非表示・削除済みを除く）から近傍の索引を起動時に作り、カニから約 2.9（世界の単位）以内・画角内・岩や底床に遮られない物を `field:prop:trial-<id>` として記録する。「固定する」を外した物は物理の物（`props.props`・`propKey`）として同じ鍵で記録する。
  - 頁：[JournalPages.ts](../../../src/aquarium/JournalPages.ts) の `describe` が標本の目録（`home:<id>`）から名前・分類（自然物・生活用品・PC・電子機器）・寸法・説明を出す。分類が「植物」の物だけ「草木」の頁。
  - 立体標本：[JournalModels.ts](../../../src/aquarium/JournalModels.ts)。走査の形の表は別のチャンクで、その物を今のフィールドに置いていない時は起動時に読まないため、2026-12-16 に頁を開く時に読む処理を足した（それまでは外接の楕円体の仮の形になっていた）。
  - 記録されない場合：フィールドエディターの「反映してプレイ」・個人用の配置（`FIELD.local`）・開発モード・試し（`?trial=`）・`nosave` では生活の記録を止めるので、図鑑にも載らない（意図どおり）。通常のプレイで載るのは、ユーザーが作った配置が正式なフィールド（`FIELD_STANDARD`）に組み込まれた後。索引は起動時に一度だけ作る（配置は読み込み直しで反映されるので問題ない）。
  - 確認（2026-12-16、PC の内蔵ブラウザ・開発サーバー）：標準の配置へ一時的に風山石（大）と素焼きの植木鉢を足して通常のプレイを始め、カニの前に置くと「道具と物」に 2 点が載り、頁に名前・長径・説明・走査の立体が出た。走査の表を起動時に読まない状態（配置から外した後）でも、頁を開くと走査の立体が出ることを確かめた。一時的な変更は戻した。

## 6. 検証（2026-12-15、ブラウザ版・Vite・PC の内蔵ブラウザ）

回帰検査 [prop_scans_test.js](../tools/prop_scans_test.js)：

- `testPropRegistry()`：50 点すべて合格。原型の登録・標本の分類・外寸が記載の長さの 0.8〜1.35 倍・既定で固定・外の点が当たりの外・**描いた面の 90% 以上が長さの 4% 以内で当たりの面に一致（全点 1.00）**・中空の 5 点（植木鉢・かご・籐のかご・長靴・育苗トレー）は口の中心が当たりの外（中へ入れる）。
- `placeProps()` → 読み直し → `testPropPhysics()`：固定を外したアヒルと積み木は水面まで浮き（+2.5・+2.3）、流木は浮き上がり、風山石・アサリ・植木鉢は沈んだまま。アサリの貝殻を鋏の目標で持ち上げて +0.28。
- フィールドエディター（開発用設定ボード）の追加一覧と、main に入ったスマホ向けのフィールド制作画面（`aquarium.html?studio=1` の「＋ 追加」の配置カタログ、分類「自然物」などで絞り込み・縮小画像あり）に 50 点すべてが出ることを確認。標本室で植木鉢・苔の切り株・ホタテ・ブロック玩具・園芸用の手袋・風山石・黒い大岩をサワガニと並べてピクセル描画で目視。
- `npx tsc --noEmit` 合格。

未検証：スマートフォン実機の読み込み時間とメモリ（スキャンの JSON は 2.8 MB 増）、カニが植木鉢・長靴の中へ実際に歩いて入る操作、全 50 点のカニ目線の近景、登攀の手応え。造形品質はユーザー未承認。
