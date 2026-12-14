# タスマニアキングクラブ（独自造形・操作比較）

2026-12-14　[比較室](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=giant&rig&action=special) ／ [水槽で操作（保存なし）](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=lab&nosave&play=giant) ／ [素材台帳](model-ledger.md#カニの素材) ／ [操作比較の一覧](playable-crabs.md)

**実機評価待ち。** 造形・動作とも比較室と保存なしの検証場までの接続。通常セーブ・自然出現・繁殖には登録していない。

## 素材の選定

[素材台帳](model-ledger.md#生き物の3d素材)の順で確認した。2026-12-14 時点で、利用許諾済みの同種3D素材は見つからなかった。

- Sketchfab の検索（`pseudocarcinus`・`tasmanian giant crab`・`tasmanian king crab`・`giant crab`）：同名の「Tasmanian King Crab」は684面・ダウンロード不可。他は別種・架空の怪物・商用モデル。
- 博物館の標本記録（ビクトリア博物館、オーストラリア博物館 P.8056）は写真と記録のみで3D化の記載なし。CGTrader の同種向け可動モデルは商用でスキャンではない。
- ffish.asia（日本産中心）には収録なし。

このため[制作方針](game-design.md#生き物の制作方針)の 4（実物資料からの新規制作）とした。写真・画像は転載しない。AI 生成画像は使っていない。

## 実物資料と基準個体

| 項目 | 資料から | ゲーム内 |
|---|---|---|
| 学名・科 | *Pseudocarcinus gigas*（Menippidae） | 同じ |
| 大きさ | 甲幅最大 46 cm、体重最大 17.6 kg。雌は 7 kg を超えない | **甲幅 200 mm の若い成体の雄**（`STUDY_SCALE.giant`）。水槽（幅 36 wu）に収まり、脚を広げても探索できる大きさ。最大個体の4割強 |
| 鋏 | 雄は片方が大きく、最大個体では甲幅を超える長さ。雌は左右ほぼ同じ | 右を砕く大鋏（前節長 124、掌高 68、厚み 52／甲幅200の単位）、左を切る小鋏（92・41・30） |
| 色 | 成体は背が赤、腹側は黄白色、鋏の先が黒。幼体は黄色と赤のまだら | 成体の配色。赤は水槽の緑の水でも沈まないよう写真より明るく彩度を上げた |
| 測定部位 | 甲幅（側縁の最大幅） | モデル原寸 0.58（サワガニの甲幅と同じ）。倍率は `sizeRatio` |

出典：[Tasmanian giant crab（Wikipedia）](https://en.wikipedia.org/wiki/Tasmanian_giant_crab)、[タスマニア博物館・美術館 Shaping Tasmania](https://shapingtasmania.tmag.tas.gov.au/M/object.aspx?id=52)、[ビクトリア博物館 Caught and Coloured](https://museumsvictoria.com.au/discover/websites/caughtandcoloured/the-collection-by-fauna/crustaceans/tasmanian-giant-crab-em-pseudocarcinus-gigas-em)。大きさ・雌雄差・色は検索で得た各資料の記述の要約で確認した。甲の輪郭（横長の楕円、前側縁の4つの低い葉状の歯、小さな眼窩、2葉の額）、歩脚の太さと剛毛、大鋏の臼歯は公開写真を見て決めた推定で、標本の計測値ではない。

## ゲーム映えのための選択

- **左右差の大きい雄を基準にした。** 体の前で構える右の大鋏が遠景でも一目で分かる。左右とも同じ骨格で、鋏ごとに長さ・掌の高さと厚み・歯の形が違う。
- **3色に絞った配色。** 背の朱赤、側面から腹の乳白、指の黒。甲の頂は橙に明るく、側面へ桃色を経て乳白へ移る。細かな顆粒と前側縁の淡色で大型の甲殻の質感を出す。ピクセル表示でも面が分かれる。
- **固有動作「大鋏で砕く」。** 大鋏を顔の前へ上げ、可動指をゆっくり約30°開いて溜め、0.12秒で噛み合わせて1秒保つ（2.6秒周期）。水槽では脚先を前へ寄せて踏ん張る。小鋏は通常の操作のまま使える。周期と開きは動作資料のない推定（下記の未確認事項）。
- **重く遅い歩き。** 横歩き 0.5、前進 0.2、旋回 1.02（比較室の wu/s・rad/s、実測ではない）。歩幅を短く、脚を広く張る。

## 造形と骨格

[独自造形の手順](creature-model-method/making/README.md#静止標本から可動モデルを作る標準手順)（イワガニ・スベスベマンジュウガニの `reference_plates.py`）と同じ規則で、種専用の [giant.py](creature-model-method/making/scripts/crabs/giant.py) を作った。

- 41部位、1頂点1骨・重み1の剛体板。甲・眼・口器・腹節は胴（25）、P2〜P5 の各4節（26〜57）、右腕（58〜61）、左腕（62〜65）。部位ごとに閉じた面で、成分ごとのオイラー標数2・向き・面積ゼロなしを `pack` で検査。
- 29,952三角形・15,148頂点・2048²の色アトラス（上限32,768面）。甲は152点の輪郭から37段、脚は扁平で中央が膨らむ断面、指節の先端は支持点に一致（トラフカラッパのような先端の再計算は不要）。
- 鋏は掌から不動指へ続く一体の面と可動指の2部位。蝶番は掌の上縁、不動指先は下縁。閉じると可動指先が不動指先に重なる距離で作り、指を伸ばして閉じない。大鋏に丸い臼歯3＋2、小鋏に細かい歯5＋4。
- 色は頂点法線を面内で補間して塗る（面ごとの法線では縞になったため変更）。背向きの面は赤、腹向きは乳白、鋏は外上面が赤・内下面が乳白、指は付け根から黒へ。
- 工程画像（色分けした部位・骨格設定後の正面・側面・背面・腹面）は比較室の「制作工程を比較」。

## 再制作

必要環境は[シオマネキと同じ](crab-tubuca.md#再現)（Python の NumPy・Pillow、Blender 5.2.5 と Blender-Agent）。リポジトリ直下で：

```powershell
$s = 'docs/aquarium/creature-model-method/making/scripts/crabs'
$agent = Join-Path $HOME 'Documents/Codex/MCP-Tools/Blender-Agent.ps1'
$work = (New-Item -ItemType Directory -Path ('試し/回_'+(Get-Date -Format yyyyMMdd_HHmmss))).FullName
python -B "$s/giant.py" "$work/giant"
powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir "$work/views/giant" "$work/giant" rig
$env:PYTHONPATH = $s; python -B "$s/measured_review.py" $work "$work/views" giant
```

`measured_review.py` が `src/aquarium/crabLab/review/giant/` に `rig.bin`・`rig.webp`・工程画像を書く。

## 本編への接続

- 種ID `giant`。[Specimen.ts](../../src/aquarium/crabLab/Specimen.ts)、[SpecimenRig.ts](../../src/aquarium/crabLab/SpecimenRig.ts)（体高 0.20、歩行の脚の向き・歩幅、`giantCrunch` と大鋏の構え）、[SpeciesMotion.ts](../../src/aquarium/crabLab/SpeciesMotion.ts)、[Playable.ts](../../src/aquarium/crabLab/Playable.ts)、[SpecimenLab.ts](../../src/aquarium/crabLab/SpecimenLab.ts)、`crab-lab.html`、`STUDY_SCALE.giant`。
- 入力・物理・足場・把持・欠損・脱皮は他の操作比較種と共通（[操作比較](playable-crabs.md#接続と適用範囲)）。体の衝突球、接地、登攀、左右の把持点に同じ縮尺を渡す。
- 固有動作は把持・登攀・脱皮中は止まり、大鋏を失うと構えない（腕の欠損は共通処理）。

## 検査（2026-12-14、Edge・開発サーバー）

- [check-tubuca.mjs](creature-model-method/making/scripts/crabs/check-tubuca.mjs) `checkTubuca('giant',true)`：歩行・走行・固有動作・開閉の900コマ。支持脚の目標差 4.4×10⁻¹⁶、親子の支点差 3.3×10⁻¹⁶、回転の直交性 1.6×10⁻¹⁵、閉鎖時の指先の接点差 3.7×10⁻⁸ wu（許容 10⁻⁵）。開いたときの指の隙間は右 0.139・左 0.097。
- [play_crab_test.js](tools/play_crab_test.js) `checkPlayable()`：骨格66行列、左右の腕の到達 4.37／3.43 wu、支持脚4対、15コマで 0.22 wu 移動、歩行 0.42 ＜ 走行 0.63 wu/s、右第1歩脚の欠損と復元、保存への書き込み0。
- 比較室（正面・側面・後方、歩行と固有動作）と水槽の検証場（後方・前方から固有動作）を目視。保護対象7種の可動データは `approved.py` で一致を確認。

## 未確認・制限

- **閉じたときの歯の重なり。** 噛み合わせ面の検査値は右 0.027・左 0.012 の重なり（シオマネキ・ガザミの合格条件は 0.001 未満）。指先の接点は一致するが、太い臼歯どうしが閉鎖時に少し食い込む。拡大での目視と、必要なら歯の高さの調整が残る。
- **把持力が左右同じ。** 共通の規則（基準鋏との指長比の平方根を 0.5〜2 倍に制限）で、大型のため両鋏とも上限 2 倍になる。大鋏と小鋏の力の差はまだ出ない。規則の変更は他種に影響するため今回は行わない。
- **動作資料。** 固有動作と歩行の速さは同種の映像で確かめていない。砕く周期・開き・歩幅は推定。
- **形の照合。** 甲の輪郭・脚の比率・歯は写真を見た推定で、同一個体の多方向写真や計測値との照合はしていない。腹面（胸板・雄の腹節）は簡略化した形。
- 実機（スマートフォン）の操作感・負荷、全地形の踏破、全対象の把持、長時間・連続脱皮は未確認。ブラウザ枠の表示は 4 fps 前後だったが、背面のプレビュー枠のため性能の判断には使っていない。
