# 水草を育てて水景をつくる

2026-12-15　[本編](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html) ・ [検証場の13株](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=lab&kitplants=all&dev&nosave) ・ [標本室でロタラとナナを比較](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=plant:kit-rotala&pair=plant:kit-anubias)

## はじめの一株

1. 「水槽」→「初めての水草を選ぶ」で、まだ苗袋にも水槽にもない品種を受け取る。正式フィールドへの初期配置は増やしていない。
2. 淡水中の空いた砂に立ち、もう一度「水槽」を開いて品種名の「植える」を選ぶ。ナナ、ミクロソリウム、モスは岩や流木にも着生する。浅い底や壁際では若い姿に収める。前景に低い葉、奥に有茎草を置くと見通しを残せる。
3. 左は Q、右は E。タッチでは各鋏の「挟む」を使う。葉の途中を挟み J（ちぎる）で切る。両鋏で上下を挟むと、間で切れて根側が残る。切れ端は運んだり食べたりできる。
4. 移植するときは根元近くを片方の鋏で挟み、J（抜く）を押しながら後退。運んだ株を底の近くで下向きにして鋏を開く。水質・地面・姿勢が合わない場合は漂う株を拾い直せる。切り口は植え直しても残る。
5. 65%育った株は「水槽」で摘める。親株は22%から伸び、苗は別の淡水槽にも持ち込める。1槽の栽培枠・持てる苗は各12。エディター由来の株は栽培枠の外。既存の水草・海藻・苔・シダの苗も使える。

## 出典・許諾と寸法

なちゃっと水族館 [配布目録](https://cda-social.github.io/aquarium/kit/manifest.json) の Objects Kit、group plant。既存作業 66c4997 の取得済み GLB を加工せず採用。13点の配布名とバイト数を目録と照合。原本と配布ライセンスの再取得、再圧縮、造形の作り直しは行っていない。[同梱の許諾文](../../../public/creature-kit/LICENSE-objects-kit.txt) は CC0 1.0、改変・再配布・商用利用可、クレジット任意。three.js は別の MIT ライセンス。

草丈は配布模型の底面から上の寸法。幅・奥行は株の広がり。学名は模型のおおよその対応で、立ち葉は同じソードの別姿勢。分類学上の13種を意味しない。1 mm は初期サワガニの甲幅25 mmを基準に 0.58 / 25 ワールド単位。成長速度、照明・流速の係数、株分け、移植の許容範囲は遊び用の設定。

| 配布名・出典 | ID | 対応 | 幅 × 高さ × 奥行 cm | 三角形 | バイト |
| --- | --- | --- | --- | ---: | ---: |
| [バリスネリア](https://cda-social.github.io/aquarium/objects/vallis.glb) | vallis | Vallisneria spiralis 相当 | 55 × 62 × 44 | 2912 | 213748 |
| [アマゾンソード](https://cda-social.github.io/aquarium/objects/sword.glb) | sword | Echinodorus grisebachii 相当 | 62 × 30 × 55 | 9288 | 678180 |
| [アマゾンソード（立つ）](https://cda-social.github.io/aquarium/objects/swordUp.glb) | swordUp | Echinodorus grisebachii 相当 | 33 × 33 × 24 | 9396 | 667224 |
| [ロタラ](https://cda-social.github.io/aquarium/objects/rotala.glb) | rotala | Rotala rotundifolia 相当 | 17 × 22 × 17 | 7184 | 438960 |
| [ルドウィジア・ルビン](https://cda-social.github.io/aquarium/objects/ludwigia.glb) | ludwigia | Ludwigia repens × arcuata | 21 × 22 × 17 | 5431 | 252276 |
| [ハイグロフィラ](https://cda-social.github.io/aquarium/objects/hygro.glb) | hygro | Hygrophila polysperma 相当 | 18 × 24 × 17 | 5497 | 258104 |
| [クリプトコリネ](https://cda-social.github.io/aquarium/objects/crypt.glb) | crypt | Cryptocoryne wendtii 相当 | 26 × 14 × 20 | 7350 | 328120 |
| [アヌビアス・ナナ](https://cda-social.github.io/aquarium/objects/anubias.glb) | anubias | Anubias barteri var. nana | 12 × 7 × 11 | 2420 | 493792 |
| [ミクロソリウム](https://cda-social.github.io/aquarium/objects/fern.glb) | fern | Leptochilus pteropus（旧 Microsorum pteropus） | 20 × 9 × 28 | 9415 | 464016 |
| [ウィローモス](https://cda-social.github.io/aquarium/objects/moss.glb) | moss | Taxiphyllum barbieri 相当 | 14 × 2 × 15 | 4728 | 588288 |
| [ショートヘアーグラス](https://cda-social.github.io/aquarium/objects/hair.glb) | hair | Eleocharis acicularis 相当 | 14 × 8 × 14 | 16900 | 954796 |
| [キューバパールグラス](https://cda-social.github.io/aquarium/objects/hc.glb) | hc | Hemianthus callitrichoides | 14 × 2 × 14 | 26002 | 2472120 |
| [ニューラージパールグラス](https://cda-social.github.io/aquarium/objects/montecarlo.glb) | montecarlo | Micranthemum tweediei | 16 × 3 × 16 | 11892 | 1156572 |

## 仕組みと負荷

- [登録表](../../../src/aquarium/KitPlantDefs.ts)を本編、標本室、図鑑、苗袋で共用。フィールドの「水草」から未配置の原型を選び、株元を基準に複製・回転・拡縮できる。「下の面に植える」を外すと指定した高さ・倍率を保つ。編集時は軽い葉束で範囲を示し、反映後は配布の葉を表示。
- 全13点で 8,966,196 バイト、118,415 三角形。置かれた品種だけ読み込み、同じ GLB の形・画像・読込中の要求を共有する。標本室と図鑑は選択中の標本を読み込む。葉の両面、透過のしきい値、頂点色を保持。水流は各水槽で採り、葉先ほど大きく曲げる。ScaleView の視錐台・遮蔽判定後に流れを反映する。
- 接触は株ごとの茎・幅で近似。既存の水草と曲げの式を共有。草を挟んだままのときは把持を保ち、切断片と根株の範囲を別々に描く。切断面より上は再生まで当たりからも外す。砂の編集や着生先の可動物に根元を追従。個々の葉の剛体計算や側面への巻き付けは行わない。
- 成長は [水槽めぐり](../habitats.md) の時計・温度・明かり・循環・仲間の世話を使う。エビの食害と稚エビの隠れ場所に反映。運搬中は元の場所での採餌・再収穫を止める。比較専用の飼育手帳は独立したまま。
- 魚は b3ccf12 の遅延読込を継承し、DEV 生成や検証場の再生成後、活動している種の要求をまとめる。読込中は別種の表示枠に混ぜず、完了後に遠景も交換し旧の GPU 資源を解放。一時的な失敗は表示中に一度再試行する。未収録・読込失敗時と loach=old は従来模型を使う。

## 検証

[回帰テスト](../tools/check_kit_plants.mjs) は既存 Playwright を NODE_PATH に通し、リポジトリ直下で node docs/aquarium/tools/check_kit_plants.mjs を実行。独立した Edge のタッチ対応画面で通常入力・物理の模擬入力・メニュー操作を分けて確認する。2026-12-15 に13株の表示、グッピー・ドジョウ・メダカの後発生成、両鋏と連続切断、運搬・再植栽、苗の受け取り、照明による成長差、稚エビの誕生、旧版の移行、移送、図鑑の記録、保存と再開、標本室の比較を確認。実機のフレームレート、メモリ上限、葉ごとの造形の承認は未確認。
