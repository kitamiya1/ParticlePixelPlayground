# シオマネキ雄の可動標本　第2版

最新の[実機レビュー反映・承認区分と保留事項](crab-review.md)を参照。以下の面数・承認状況・動作は各制作時点の記録。

[動作を確認](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig) ／ [制作工程](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig#stages) ／ [不採用の第1版](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&v1)

2026-12-14　実機で造形・メッシュ・付け根・関節・開閉・歩行・接地・質感を承認。制作工程を正式採用し、[招きのみを改訂](crab-rig-series.md)。以下は PR #126 時点の記録。

2026-12-13。6種の第1版は実機レビューで不合格。今回は *Tubuca arcuata* 雄1体の比較専用。甲幅は標本室の代表値35 mm、比較室では0.58 wu。原本の甲幅の実測ではない。残り5種は承認後に再検討する。

## 選定と原因

旧版の補完前の面を種ごとに画面に収めて投影して、脚の欠け、鋏の露出、節をまたぐ面を確認した。下表の右列は各三角形の主ボーン番号の最大差が2以上の枚数。番号は部位ごとに振り直す前の旧データの値で、破綻の有無そのものを表さない。

|標本|旧版で追加された面|非隣接の節をまたぐ面|
|---|---:|---:|
|シオマネキ|2,340|0|
|モクズガニ|2,348|6|
|ガザミ|3,102|26|
|イソガニ|3,066|45|
|カイカムリ|1,846|91|
|トラフカラッパ|5,060|375|

シオマネキは歩脚8本がそろい、大小の鋏の指間と眼柄が原本上で見分けやすい。欠けた歩脚の復元、毛で隠れた指の推定、遊泳脚や背負い脚の別制御を避けられる。大鋏の指先に局所的な癒着、小鋏には細い突起状のスキャンノイズがあった。

- **採用済みサワガニ**　[RealSkin.ts](../../src/aquarium/crabLab/RealSkin.ts) は配布GLBの183関節、逆バインド行列、元のウェイトと各面のUVを使用する。個々の関節の初期回転を基に動かし、切断輪を別々に閉じる。標本6種には配布骨格も動作もない。
- **部位分離**　[landmarks.py](creature-model-method/making/scripts/crabs/landmarks.py) は正投影上の目印と半径。旧 [specimen.py](creature-model-method/making/scripts/crabs/specimen.py) は甲の楕円体と中心線からの距離・近傍票で肢を選ぶ。近接した脚や基節が混ざり得る。掌と可動指は同じ肢で、指の付け根も癒着した指先も独立した切断輪にならない。
- **補完と伸び**　旧説明の「露出する歩脚の内側」より範囲が広く、欠損判定なしで対象の全節に円筒を重ねていた。シオマネキは8脚×4節×16面で512面。開口を中心線へ折り込むだけでは輪の端が閉じない。各頂点の近い2節に距離差で重みを与えるので、同一面の両端を違う骨が引く。旧シオマネキでも主ボーンの混在は1,505面。
- **座標・接触**　この原本では祖先の軸回転が相殺され、共通の表示姿勢と縮尺を正規化し、写真2枚のUを0～1と1～2からまとめる。旧版の全身鏡映では位置と法線を反転して面順を保持していた。改訂版は巻き順と写真の角も交換。座標変換だけで二重脚が発生した証拠はない。旧 [SpecimenRig.ts](../../src/aquarium/crabLab/SpecimenRig.ts) は各節の最短回転だけで長軸回りの向きが定まらず、閉鎖距離に合わせて可動指を拡縮していた。改訂版は長節と腕節の作る面を基準にねじれを固定し、実頂点の接点から等距離に蝶番を調整した。掌と可動指は同倍率。

## 制作と確認

[原本GLB](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-045/290ed6a2d8b74bf491662aad3ecb0465.glb) ／ [ffish.asia / floraZia.com](https://sketchfab.com/3d-models/290ed6a2d8b74bf491662aad3ecb0465) ／ 取得版と改変モデル・写真は [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。配布ページのCC0表示とは異なる。校正立方体を除き、比較用に全身を鏡映した。原本の3Dファイルは変更しない。

1. **軽量化**　920,544面を位置で溶接し、Blenderで31,000面に減面。原写真を最近面から2048²へ再投影。工程図は同一の正投影・照明。原本の無照明材質は形状比較のため照明付きで表示。
2. **分離**　計測した中心線と関節の二等分面、辺を共有する面の連結性で分ける。脚の基部、左右の指の分岐、大鋏の歯先には固有の切断条件を使用。甲と基節、8脚×4節、両鋏脚×4節、眼柄2本で43部位。
3. **修復**　切断輪ごとに丸い端面を作り、癒着した歯先は浅く閉じる。閉じた辺の数だけでは残る小さな貫通部を検出できなかった。オイラー標数が2を外れた41部位のみ、別々に最小段からボクセル再構築し再減面。小鋏のノイズをならし、最終面へ再投影。細かな突起、関節の隠れ面、写真の陰影は近似。
4. **骨格と重み**　切断輪の中心から支点を求め、鋏は手首・不動指・蝶番の局所座標で開閉。Blenderのアーマチュアと比較室の行列に同じ支点を渡す。1頂点1骨、重み1。標本の静止形状から推定した回転軸と可動域で、生体の測定値ではない。
5. **検証**　最終31,400面、15,786頂点。各部位の全辺が逆向きの2面に接し、連結成分43、各部位のオイラー標数2、面積ゼロ・複数骨にまたがる面は0。ブラウザ展開後のバッファ5,704 KiB（写真別）、通常時は背景込み2描画。Blenderで正面・背面・腹面、Edgeで静止・歩行・走行・招き・小球・個別拡大・サワガニ比較・ピクセル表示・390px幅を確認。
6. **動作**　CrabController、CrabRig、SawaganiGait、左右の把持制御に接続。標準倍率で歩行・走行・招き・閉鎖を各90コマ、60 Hzで計測。支点ずれ・足先目標との差・閉鎖時の接点差は各0.00001 wu未満。小球は指先間の目印。物体との衝突や実荷重、全姿勢でのめり込み、実機の性能と本編採用は未判定。

## 再現

リポジトリ直下で、Python（NumPy・Pillow）、既存のNode依存、Blender 5.2.5 と Blender-Agent を使用する。下の `$glb` は上記の取得版の場所。原本のSHA-256を照合する。各工程の出力を見てから次へ進む。

```powershell
$s = 'docs/aquarium/creature-model-method/making/scripts/crabs'
$agent = Join-Path $HOME 'Documents/Codex/MCP-Tools/Blender-Agent.ps1'
$work = (New-Item -ItemType Directory -Path ('試し/回_'+(Get-Date -Format yyyyMMdd_HHmmss))).FullName
python -B "$s/fiddler_source.py" $work $glb
powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir $work $work lighten
python -B "$s/fiddler_source.py" $work
python -B "$s/fiddler_parts.py" $work
powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir $work $work repair
python -B "$s/fiddler_parts.py" $work export
python -B "$s/fiddler_source.py" $work final
$renders = (New-Item -ItemType Directory -Path ('試し/回_'+(Get-Date -Format yyyyMMdd_HHmmss))).FullName
powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir $renders $work rig
python -B "$s/fiddler_review.py" $work $renders
```

編集用の `Tubuca.blend` は描画先に出力する。Web用のファイルは [tubuca](../../src/aquarium/crabLab/tubuca/) のみに書き出す。開発サーバーの比較ページで次を実行すると現在は[900コマの検査](crab-rig-series.md#検査)を実行できる。

```js
await (await import('/docs/aquarium/creature-model-method/making/scripts/crabs/check-tubuca.mjs')).checkTubuca()
```
