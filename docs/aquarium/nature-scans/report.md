# 通常世界の自然物・小物・比較用水槽の小魚（2026-12-15）

担当範囲：通常世界の生き物・オブジェクトの拡充と品質改善。正式フィールドの配置・探索経路はユーザーが作るので、AI は **共通登録への追加・当たり・物理・描画** までにとどめ、標準の配置は変えていない（比較用水槽の小魚は属性を選んだ時だけ入る）。

## 1. 洗い出し

[素材台帳](../model-ledger.md)・[品質の照合](../quality.md)・標本室の品質一覧・フィールドエディターの目録を照合し、ゲーム画面で差が見えるものを優先した。

| 不足・低品質 | 根拠 | 今回の対応 |
| --- | --- | --- |
| 自然物（石・枝・流木・樹皮・貝殻）が SDF の手作り形状のみ | 標本室の「自然物」は落ち葉・小枝など少数。岩・流木は地形の一部で持てない | 実物スキャン 12 点を配置可能な物に（2 章） |
| 景色の小石 520 個・持てる小石と石が楕円体の変形 | 近くで見ると同じ丸い粒が並ぶ | 実物スキャン 8 形状へ（3 章） |
| 承認済みの配布キットの魚 4 種（グッピー・カージナルテトラ・カクレクマノミ・マハゼ）に置き場所が無い | [登録表](../../../src/aquarium/AquaCreatureRoster.ts) の need「水槽ごとに小魚の種を選ぶ設定」 | 比較用水槽の属性「小魚の種」（4 章） |
| 比較用水槽の小魚が旧形（手作りの紡錘形）で描かれる | `AquaTankView` が一つの旧メッシュを使っていた | 主水槽と同じ配布キットのメダカの束で描く（4 章） |
| 机・台所の生活感の小物（文房具・果物・器・花器）が無い・粗い | 住戸の追加素材 65 点は家具・家電が中心 | Free Game 3D Assets（CC0）から 20 点（5 章） |

## 2. 自然物の実物スキャン（標本の分類「自然物」・12 点）

**出典**：すべて [Poly Haven](https://polyhaven.com/models)、[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)（改変・商用利用・再配布可、表示不要）。1k の glTF を 2026-12-15 に取得。原本は `試し/` に置き、リポジトリには焼き込み後の頂点・色・当たりだけを入れる（`src/aquarium/scan/natureScans.json` 446 KB、遅延読み込み）。

| 標本 ID（`prop:trial-<ID>`） | 名前 | 原本（Poly Haven の ID・部品） | 原本の外寸 mm | ゲーム内の長さ mm | 三角形 | 重さ・浮力 / 自重 |
| --- | --- | --- | --- | ---: | ---: | --- |
| mossStone | 地衣の付いた川石 | rock_moss_set_02 / rock10 | 2203×1552×769 | 160 | 3,200 | 2.4 kg・0.38 |
| roundStone | 丸みのある川石 | rock_moss_set_02 / rock11 | 1954×1529×1311 | 120 | 2,600 | 1.1 kg・0.38 |
| flatStone | 平たい川石 | rock_moss_set_02 / rock08 | 1206×984×529 | 90 | 2,000 | 0.35 kg・0.38 |
| quartzPebble | 白い小石 | namaqualand_stones_01 / e | 111×112×77 | 40 | 1,400 | 45 g・0.38 |
| riverPebble | 赤茶の小石 | stone_01 | 147×89×72 | 55 | 1,600 | 120 g・0.38 |
| dryTwig | 枯れ枝 | dry_branches_medium_01 / c | 131×777×143 | 180 | 2,000 | 18 g・木 1.6 |
| forkBranch | 枝分かれした枯れ枝 | dry_branches_medium_01 / a | 323×1299×341 | 300 | 3,200 | 70 g・木 1.6 |
| barkChip | 樹皮のかけら | bark_debris_01 / a | 187×399×66 | 90 | 1,400 | 12 g・木 1.8 |
| rootWood | 木の根の流木 | single_root | 555×1836×178 | 420 | 4,200 | 450 g・木 1.25 |
| driftBranch | ねじれた流木 | dead_quiver_branch_01 | 255×227×439 | 260 | 3,200 | 160 g・木 1.3 |
| driftLog | 朽ちた細い幹 | dead_tree_trunk | 3051×278×290 | 360 | 3,000 | 0.6 kg・木 1.3 |
| conch | クモガイの仲間の殻 | lambis_shell | 140×75×47 | 140 | 3,000 | 0.28 kg・0.45 |

**ゲーム内で変えたところと理由**

- 石 3 点は 1〜2 m の岩のスキャンを 90〜160 mm へ縮めた（約 1/13）。岩の割れ方・地衣の付き方を小石の形として流用しており、実物の川石の寸法の再現ではない。白い小石・赤茶の小石・貝殻は原本がほぼ実寸。
- 枝・樹皮・根・流木は、水槽と住戸でカニ（甲幅 25 mm）が登る・くぐる大きさに縮めた。`dead_tree_trunk` は 3 m の幹を 360 mm にしたので、太さ 34 mm の細い朽ち木になる（名前を「倒木の流木」から「朽ちた細い幹」へ）。
- クモガイの仲間（*Lambis* sp.）は原本の表記。種は未同定。海の貝殻で、淡水の主水槽の生態とは結び付けない（置き物・殻として）。
- 色：選択した部品の基本色と遮蔽を Blender（Cycles）で頂点色へ焼き込み（`col = albedo × (0.5 + 0.5 × AO)`）。法線・粗さ・細かい凹凸の画像は持たない。三角形を減らした形へ高精細の原本から転写した。
- 当たり：表面の点を k-means で 5〜22 個の向きの付いた楕円体に分け、その和を距離場にした（`ScanMesh.ellipsoidUnion`。枝の細い先端は太めに近似）。持ち上げ・沈む・浮くは共通の物理（FieldBodyPhysics）。標準は固定で、エディターの「固定する」を外すと物理と把持が有効になる。
- 処理：[bake_scans.py](../tools/bake_scans.py)（Blender 5.2、`Blender-Agent.ps1 run-bg -Isolated`）→ [pack_scans.mjs](../tools/pack_scans.mjs)。読み込みは [ScanMesh.ts](../../../src/aquarium/ScanMesh.ts)、標本と物性は [StudyNature.ts](../../../src/aquarium/StudyNature.ts)。

## 3. 景色の小石と持てる小石・石

- 主水槽の底の景色の小石 520 個（`AquariumBuild.buildPebbles`）を、スキャン 8 形状（namaqualand_stones_01 の a〜e、stone_01、rock_moss_set_02 の rock08・rock09）を回して使う形へ。配置・大きさ・回転・地色の乱数の消費順は旧版と同じなので、位置と大きさは変わらない。明るさは形ごとに平均の明るさを 0.62 にそろえ（0.8〜1.9 倍）、地色を 3 割混ぜて周りの砂となじませた。三角形は 1 個 140（旧版の正二十面体の細分と同程度）。
- 持てる小石（PROP_KIND pebble）と重い石（stone）も同じスキャンの形を当たりの楕円体に合わせて伸縮。当たり・重さ・保存は変えていない。
- 比較：`aquarium.html?pebbles=old` で旧形。

## 4. 比較用水槽の「小魚の種」

- 比較用水槽（`tank:comparison` と複製）の属性に「小魚の種」を追加（[AquaTankPlacement.ts](../../../src/aquarium/AquaTankPlacement.ts)）。0 は従来どおり（淡水ならメダカ 4 匹、汽水・海水は魚なし）なので、標準の配置・保存は変わらない。
- 選択肢と数（[AquaPopulation.TANK_FISH](../../../src/aquarium/AquaPopulation.ts)）：グッピー 5（上層の緩い群れ）・カージナルテトラ 8（中層の密な群れ）・カクレクマノミ 2（隠れ家のそばに留まる）・マハゼ 2（底に止まる）・入れない。泳ぎ方は既存の `SWIM_STYLE`、実寸は `CREATURE_SCALE`（マハゼ 150 mm はサワガニ甲幅の 6 倍）。水質が合わない種、水深・幅に体が収まらない水槽には入れない。保存の番号は従来の小魚（0〜23）の後ろの 24〜。
- 描画：別の水槽の小魚を、主水槽と同じ種ごとのインスタンスの束（配布キットの FishActor）へ水槽の位置・向きで移して描く（`AquariumRenderer.tankFish`）。比較用水槽の従来のメダカも旧形から承認済みの配布キットのメダカになる。遊泳比較（`?trial=shoal`）の標本の群れは従来どおり `AquaTankView`。
- 未実装：カクレクマノミの宿主のイソギンチャク、マハゼがゴカイ・カニを食べる捕食、種間の同居の判定。種の承認は造形まで（[登録表](../../../src/aquarium/AquaCreatureRoster.ts)）で、標準の水槽への導入はユーザーの判断。

## 5. 机・台所の小物（Free Game 3D Assets・CC0・20 点）

[Free Game 3D Assets](https://3d.freegameui.net/)、[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。このライブラリは生成AIを使用した素材を含むため、公開・販売時は各プラットフォームの規約に従い申告する。2026-12-15 に `npx -y freegame3d@1 download` で取得し、SHA-256 を [kits.json](../../../src/aquarium/home/kits.json) に記録。

| キット（GLB バイト数） | 標本 ID・名前・代表寸法 mm | 収録 |
| --- | --- | --- |
| [room-stationery-kit](https://3d.freegameui.net/models/room-stationery-kit)（27,658,676） | ballpen ノック式ボールペン 140、pencil 鉛筆 175、marker キャップ付きマーカー 130、stapler ホッチキス 140、tapeDispenser テープカッター 100、penCup 丸いペン立て 100、notebook 閉じたノート 257 | 頂点色のみ（`glb: false`） |
| [food-fruit-kit](https://3d.freegameui.net/models/food-fruit-kit)（17,189,528） | apple りんご 85、mikan みかん 70、strawberry いちご 52、banana バナナの房 205、grapes ぶどうの房 178 | 頂点色のみ（`glb: false`） |
| [room-cup-kit](https://3d.freegameui.net/models/room-cup-kit)（96,348） | glassCup ガラスのコップ 100、mugFine 取っ手付きマグカップ 95、yunomi 湯呑み 70 | 原本も収録（近景の材質版） |
| [room-vase-kit](https://3d.freegameui.net/models/room-vase-kit)（354,804） | budVase 一輪挿し 150、cylinderVase 筒形の花瓶 250、gourdVase ひょうたん形の花瓶 380、glassVase ガラスの花瓶 150、tokkuri 徳利形の花器 180 | 原本も収録（近景の材質版） |

- 文房具・果物の原本は画像 36・18 枚で 17〜28 MB あり、スマートフォンでの読み込みと容量を考えて収録しない。色と遮蔽を頂点へ焼いた版（1 点 2〜39 KB）だけを使う。近景の材質保持版はない（`kitSource` が返さない）。再生成は原本を取得して `KIT_SRC=<取得先> BAKE_ONLY=<キット名>` で [bake_household.py](../tools/bake_household.py)。
- 採用しなかった部品：はさみ（可動の部品が原本で離れた位置にあり組み直しが必要）、リングノート（リングだけで 4,056 面）、角型ペン立てと中のペン（ペンが別ノード）、開いたノート（回転付きのノード）、スイカ。
- 持てる物（「固定する」を外す）：文房具・果物・器の全部と、花器は一輪挿しだけ（ほかの花器は固定）。重さは概算の実重量（鉛筆 6 g〜テープカッター 0.4 kg）。浮力は木の鉛筆・果実は浮き、ぶどう・器は沈む（[HouseholdTrial.ts](../../../src/aquarium/HouseholdTrial.ts) の `KIT_BUOYANCY`）。当たりは部品ごとの外接箱（既存のキットと同じ）。
- 新しい物を部屋に自動配置しない。

## 6. 検証（2026-12-15、ブラウザ版・Vite）

| 確認 | 方法 | 結果 |
| --- | --- | --- |
| 型 | `npx tsc --noEmit -p .` | 通過 |
| 自然物の登録・大きさ・当たり | [nature_scans_test.js](../tools/nature_scans_test.js) `testNatureRegistry()` | 12 点とも catalogOnly、最長辺が長さの 0.85〜1.25 倍、楕円体の中心が内側 |
| 自然物の物理 | 同 `placeNature()` → 反映してプレイ → `testNaturePhysics()` | 白い小石は沈んだまま、枯れ枝は 2.9 wu 浮き上がる、白い小石を鋏の目標で 0.34 wu 持ち上げ |
| 標本室での見た目 | `atlas.html?id=home:<ID>&pair=home:sawagani&scale=1` | 地衣の川石・流木・貝殻・りんご・テープカッター・ぶどう・徳利の実寸比を目視 |
| 比較用水槽の小魚 | `?trial=reef` の下書きで「小魚の種」をカクレクマノミ・マハゼ | 2 匹ずつ出現、配布キットの模型で泳ぐ・底に止まるのを画面で確認 |

未検証：スマートフォン実機での描画負荷、グッピー・カージナルテトラの画面確認（同じ経路）、自然物を水槽の中に多数置いた時の負荷、浮いた枯れ枝の上下の揺れ（共通の浮力の減衰。数秒で収まる）。
