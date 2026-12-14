# 家具の品質比較と水換え用品

[三段棚](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:openShelfFine&versions=1) ／ [食器棚の扉](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:cupboardFine&versions=1&open=40) ／ [中央の引き出し](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:cupboardTrayFine&versions=1&open=60) ／ [フィールド](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household) ／ [床でカメラを試す](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household&start=floor) ／ [配置 JSON](placement.json)

## 家具の品質比較

[原本・旧版・移植の30品を比較](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=materials) ／ [原因の切り分け・負荷・制作手順案](materials.md)。PR #134 の後に5品の材質保持方式を承認。[今回の展開と制約](../quality.md)。下記の従来の比較とは別に、同じ照明と本編初期値のピクセル描画で確認できる。

## 現代の住戸の追加素材

[追加素材を分類別に見る](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&versions=1) ／ [冷蔵庫の三者比較](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=modern&id=home:fridgeFine&versions=1&open=90&grip=1) ／ [台帳と保留事項](../model-ledger.md#現代の住戸の追加素材)

「住戸の追加素材」の選択欄は分類別。ゲームのピクセル描画を外すと通常解像度で比較できる。原本のない物は「並べてみる」で既存の標本やサワガニを選び、同じ縮尺にする。配置可否と評価状況を確認し、標本ごとのリンクで試作の一覧を絞り込める。試作には従来の配置がある。通常の3LDKを編集する場合は[こちら](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?dev=1&editor=1)。

## 評価の手順

- 標本室で「既存・原本・改善案を比較」を選ぶ。左が #125、中央は取得した GLB の該当品、右は候補。同じ縮尺、回転、ズームで比較する。原本は元の UV・材質を使い閉じた状態。左右はゲーム用の頂点色と標本用シェーダー。開き具合と把持点を確認できる。
- 試作には既存家具を残し、蛇腹ホース・主槽と比較槽のろ過マットの配置、植生の間引き、流木の移設、経路用の天井許可を撤回した。常設の循環系統は変更していない。以前のタブに下書きが残っていれば先に JSON を書き出し、標準へ戻すと新しい初期状態を確認できる。
- 開発用設定ボードの「フィールド」で確認・編集を開始。一覧の「家具」「飼育設備」「生活用品」から「新規配置」し、向きや倍率、扉・引き出しの開き具合を設定する。[登攀の範囲・角度](../field-editor/registry.md#登攀と天井歩行の許可範囲)を決めたら「反映してプレイ」。試作の下書きはタブ内のみ。正式反映には配置 JSON を使う。
- 標本の縮尺は 1 m = 23.2 wu。PR #129 の改善案は暫定OKで、通常プレイにも試作にも自動配置しない。扉と引き出しは個別に検証するため別の候補。開度は配置属性であり、プレイ中の手動開閉には対応していない。

## 代表例の選定

- 三段棚は [アイリスオーヤマ CX-3](https://www.irisplaza.co.jp/index.php?KB=SHOSAI&SID=K254022) の幅415、奥行290、高さ880 mm、化粧板と MDF 背板を参考にした。取得版の幅420 mm と面取りを保ち、板ごとの木目方向、木口テープ、背板、側面のねじキャップを追加した。
- 食器棚は取得版の幅1,220、高さ950 mm、三列の箱、台輪、レールと扉を維持。[IKEA BJÖRKÖVIKEN](https://www.ikea.com/jp/ja/p/bjoerkoeviken-door-drawer-front-oak-veneer-90638623/) のオーク突き板の前板を参考に、框と縦の凹凸、真鍮色の引き手、座金、蝶番、引き出しの見切りを追加した。特定製品の複製ではない。
- 原本の面数を減らさず、広い面を細分して木目の明暗を頂点へ持たせた。共通のピクセル描画では粗さ・金属度は色と陰影による近似。金具・框も可動部と一緒に動き、追加部品の接触形状にも同じ変換を使う。

## 素材の出典

[素材台帳](../model-ledger.md#家具生活用品設備)の2キットを `npx -y freegame3d@1 download model/room-open-shelf-kit model/room-cupboard-kit --format glb --out <取得先> --json` で取得。どちらも CC0 1.0、商用可・表記不要。Free Game 3D Assets には生成AI使用素材が含まれる。販売・公開時は各プラットフォームの規約に従って申告する。

[変換スクリプト](../tools/bake_household.py)をリポジトリ直下で `python docs/aquarium/tools/bake_household.py <取得先>` と実行する（NumPy・Pillow）。原本のハッシュを照合し、GLBのメートル単位をmmにする。選んだ家具の全三角形、面取り、法線、部品名を保持し、位置を0.1 mm刻みに量子化。元の色画像は棚が3色、食器棚が6色。UVで色と遮蔽を頂点へ焼いて共通のピクセル描画へ渡す。材質ごとの粗さと金属度は再現しない。既存のゲーム用データは `OSV.bin` 11,230 B、`CBW.bin` 27,202 B。衝突は板単位の箱で近似し、把手や中空部は分ける。

| 標本 ID（home: 以下） | 構造と寸法の根拠 |
| --- | --- |
| mainMat / rinseMat | 清掃時の独自寸法。幅132、厚さ18 mm。端の潰れ方と折れ目を連続した断面で表現。 |
| shrimpTubes | 素焼きのエビ用隠れ家を想定した独自寸法。長さ128 mm、肉厚5 mm。 |
| serviceTank | 比較槽のガラス、天板、脚、枠、照明の部品を共用。標本はガラス上端と水位線を表示。 |
| siphon | [ジェックスの水換え用品解説](https://www.gex-fp.co.jp/fish/blog/qa/vol-19-1/)を参照。蛇腹の外径32 mmと手押し球はこの試作用の設計値。比較槽側は底に沿う扁平な吸い口を付けた。スリットは着色で示し、内部は通れない。 |
| landingNet | [魚にやさしいネット S](https://product.gex-fp.co.jp/fish/?cid=358&m=ProductList)の幅100、全長330 mmを参考に、平たく置いた網、柄の二本芯、吊り輪を作った。既存の深い魚網と比較できる。 |
| canister | [メガパワー6090](https://product.gex-fp.co.jp/fish/index.php?cid=342&id=253&m=ProductListDetail)の吸送水の区別とろ材を参考にした独自の整備見本。本体外径166 mm、三段かご、ヘッドの取り外し量145 mmは模型用。編集用の原型としても登録。 |
| serviceBox / spareRing | 独自寸法のすのこ扉と中棚。ろ材は既存の bioRings と同じ外径・高さ16 mm、内径8 mmの一個。 |
| drawers / bucket / food | [既存台帳](../model-ledger.md#室内の道具と家具追加17点)の三段収納・バケツ・餌の容器を彩色、接触形状とともに再利用。 |

## ブラウザ検証

追加素材は新しいタブの `aquarium.html?trial=household&editor=1` で `window.__aqua` の初期化後に `editModern()` を実行。65点の原型、当たり範囲、冷蔵庫と洗濯機の開口・把持点、検索、配置と削除、複製ごとの開度、登攀設定、可動化、配置JSONの復元を検査する。反映後はロボット掃除機、二台の冷蔵庫、スマートフォンが追加され、最後の一台だけが追加分の剛体となる。試作タブを閉じると下書きは消える。

[Vite 上の確認用モジュール](../tools/household_trial_test.js)の testHousehold は初期配置と保存領域、開閉時の接触、棚の把持、ろ材の持ち上げを確認する。testClimb は棚の下半分を許可して反映した後に実行し、接地 IK と通常移動で側面を登る。testCamera は主槽、室内、比較槽で体格・距離と方式を変え、回転・静止時の侵入と掘削・盛土への追従を検査する。穴と盛土の検査は試作タブのみで行う。

過去の配置記録（#125 時点）　[全景](overview.jpg) ／ [食器棚](cupboard.jpg) ／ [マット](climb.jpg)
