# カニ比較室の実機レビュー反映

## 再レビュー

2026-12-14。起点は前回の公開版 `fae6d48`。作業中の main `13802e3` も取り込んだ。[素材台帳](model-ledger.md#カニの素材)に実機判定を反映。比較室専用で、本編・セーブ・正式採用のサワガニ・ゲーム内の縮尺は変更していない。

| 個体 | 可動版の面数 | 実機判定と今回の扱い |
|---|---:|---|
| [シオマネキ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig&action=special) | 31,400 | 造形・骨格・基本動作・招きのすべてを承認。現行版を保護 |
| [ガザミ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special) | 30,348 | 造形・骨格・基本動作・遊泳脚のすべてを承認。現行版を保護 |
| [アカテガニ雌 S3](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&action=special) | 30,814 | 顔横を再分離。威嚇と腹面の試作を再審査。雄 AK-01 は維持 |
| [モクズガニ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&action=special) | 31,576＋毛 | 基本造形と動作はほぼ承認。既存データを保持し、毛と腹面を比較 |
| [トラフカラッパ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=special) | 28,432 | 前回の再修正版も不合格。部位ごとに作り分けた試作。承認保留 |
| [カイカムリ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&action=special) | 25,456 | 甲と腕の境界、前脚、背負い脚を再審査 |
| [イソガニ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&rig&action=special) | 27,254 | 8本の基部と長節を復元。歩行と付け根を再審査 |

### 部位と運動

比較室で「胴体のみ」「右鋏のみ」「左鋏のみ」と左右の脚を選択する。歩行、走行、固有動作、静止・コマ送りと併用できる。「標本の姿勢」は骨格設定時の復元姿勢。元の静止標本は下の制作工程で確認する。前回の「分離済み」という記録に対し、支点検査が通った状態でも別部位の面が残っていた。

- **アカテガニ**　S3 原本の正面と側面、色分け、骨格適用後を照合。中央の対の口器とその外側の幅広い頬は残した。正面投影だけで決めた前後座標284の境界が、高さ43で約263まで回り込む腕の裏側を切っていた。高さごとに頬との境と後縁を取り直し、右後方に残った突起は辺を共有する第3歩脚へ戻した。
- [環境省の威嚇写真](https://chushikoku.env.go.jp/blog/2013/09/1174.html)、[アカテガニの争い](https://www.youtube.com/watch?v=g24f7og18V4)の序盤と中盤で立ち上がりと対面時の腕を照合。[路上の赤いカニ](https://www.youtube.com/shorts/l0EfsSU6fLA)の約5～11秒では高い姿勢で掌を前に返し、指を下に向けている。後者は投稿名だけでは種が確定しないため補助資料。比較動作は4.2秒周期で約0.1～0.84秒に伸び上がり、2.04秒から戻る。接地解法を維持して体高を上げ、肩から手首までの距離を縮めて肘を外へ曲げ、掌の面を正面、指先を下へ回す。タイミングと角度は比較用の推定。
- **カイカムリ**　前後座標340～385の鋏脚に甲の側縁が混入。甲の外周に沿って境界を戻した。単独表示で左前脚の二股と背負い脚の板状の断片も発見。左右の鋏脚と第1歩脚の長節、後2対の折返しを左右別の支点から再構成し原写真を再投影した。歩行支持は前2対のみ。海綿自体の把持は対象外。
- **イソガニ**　左右各4本の基部が隣り合う脚と癒着し、切断輪の平均では支点が腹側と背側に大きくずれた。横座標135と320付近の断面から胸部に8つの受けを作り、各長節を固有の腕節までつないだ。先の3節は各脚の原本の形を利用。欠損とされた左側も上下に2本あるので鏡映していない。
- **トラフカラッパ**　[同種の背腹・鋏の拡大](https://foodslink.jp/syokuzaihyakka/syun/fish/トラフカラッパ.htm)と[防御の記録](https://www.juf.co.jp/video/トラフカラッパ/)を参照。[専用工程](creature-model-method/making/scripts/crabs/calappa.py)で減面後の甲の連続面8,703面を抽出し、甲だけを閉じた。腹甲と左右の口器、甲のひさしの下へ折り返す4対の脚、扇形の掌と不動指、左右別の可動指と右の基部の歯を別に造形。肩・肘・手首から順に盾を寄せる。閉鎖・開放、口元と接点は比較可能。**同一個体で鋏を開いた内面・右の歯の断面、甲の下の基節から爪先までの斜め腹面、鋏を外した口器の正面・側面と採餌動画が不足**。内側の曲率、脚の畳み方、口器の深さと見えない面の色は推定。口器の採餌運動と実荷重は未検証。

### 毛と腹面の比較

[小林・松浦の分布図 Fig.5](https://www.jstage.jst.go.jp/article/benthos1990/1993/45/1993_45_1/_pdf#page=7)と[東京都の写真](https://www.ifarc.metro.tokyo.lg.jp/topics/tokyobay/20181221-135513.html)を照合。初期は疎で、若齢では外側、成雌では可動指の根元付近まで、大型雄では内側と上面まで密生する。甲幅60 mm相当の比較用に代表例を選んだ。「毛の発達」は毛だけの比較。原本に写った毛は残る。毛の実長・本数と流速は実測値なし。表面から外向きに出てやや垂れる束とし、長さの基準は甲幅の約2～7%。指先と噛み合わせを避け、掌と可動指に別々に追従する。

幅390 px相当で同じ雄の右鋏と小球を停止して比較。両側分を1回で描画。数値は追加の三角形・頂点属性分。既存版0、**毛束カード5,310面・622 KiB**、4層シェル6,492面・761 KiB。シェルは縁が点状に散り、カードは束が立ち、面数も少なかったのでカードを標準にした。成雌のカードは2,988面、若齢例は644面。水草の固定した根と違い、動く骨の行列と毛先の変位が必要なため専用頂点シェーダーを使用。水流は本編の Flow と同じ速度成分を比較室で左右・なしから与え、掌の速度との差を平滑化する。共通の pickLevel で小さな表示では追加の毛を省く。スマートフォン実機のGPU時間・電力は未測定。

「雄」「雌・非抱卵」「雌・抱卵中」で胴体を腹面へ向ける。雌の腹節を元に、雄では左右を絞り、抱卵中は遊離縁を浮かせて胸との間から独立した粒群を見せる。[アカテガニの雌雄比較 p.14](https://www.takara.co.jp/environment/fund/pdfs/h28report_08.pdf#page=14)・[放仔個体](https://www.hama-midorinokyokai.or.jp/park/nojima/details/post-210.php)、[モクズガニの雌雄腹面](https://ameblo.jp/a-takeshita/entry-11037561341.html)（加熱後のため形のみ）・[仙台市科学館の抱卵個体](https://www.kagakukan.sendai-c.ed.jp/wp/gamoh/report/No_356)を参照。雄は原標本の取得版ではなく形状推定。原本に独立した卵塊は確認されず、外から卵が見える抱卵例を再現した。性別は飼育データと同じ F/M、繁殖情報は Lineage.eggOf の返り値を受けられる。比較室では手動設定で保存しない。

### 再制作と検査

- 使用した原本は台帳の ffish.asia / floraZia.com の取得版（CC BY 4.0）。補助写真と動画は照合専用。配布に含めない。
- [前回の手順](crab-rig-series.md#再制作)で redhand、shore、sponge を作る。box は light まで同じ。measured_parts.py の2回を calappa.py に置き換え、export で最終投影も行うため measured_source.py final を省略。Blender-Agent の repair と rig は同じ。モクズガニは再生成不要。
- 制作スクリプトの approved.py は承認2種の rig.bin と rig.webp を SHA-256 で照合。掲載スクリプトも異なる出力での上書きを止める。専用動作 TubucaWave.ts と遊泳脚の処理は保持。
- Edge で7種各900コマ。接地・関節支点・回転・閉鎖接点は許容値0.00001以内。閉鎖時の最大接点差は約9.7×10⁻⁸ wu。修正対象5種は checkTubuca(id,true) の四方向と [checkParts(id)](creature-model-method/making/scripts/crabs/check-parts.mjs) の各11部位×2姿勢を確認。複数骨にまたがる面や部位範囲の分断はなし。全角度での無干渉や解剖学的な完全性を保証する検査ではない。
- 幅390 pxで各種の表示、左右の脚、鋏の毛と小球、腹面3種、欠損と再生を確認。毛を切り替えた後も旧メッシュが残る問題を解消し、切替2周で追加描画が各1回のままであることを確認。

## 前回の記録

2026-12-14　起点は main `4e276c4`。PR #126 の[原本と分離方法](crab-tubuca.md)、#130 の[制作記録](crab-rig-series.md)、[素材台帳](model-ledger.md#カニの素材)を継承した。比較室専用。正式採用済みのサワガニ、本編、セーブ、代表甲幅と従来の倍率には変更なし。

## 比較する箇所

種名を開くと固有動作が始まる。停止後に向きを変え、左鋏のみの拡大、鋏を構える、左右の開き、歩行、走行を試す。修正した6種は工程欄の正面・側面・背面（真上）・腹面で原本から骨格設定後までを照合できる。旧版6種は `&v1` で参照できる。各欄の数は校正用の物体を除いた三角形数。

| 個体 | 原本 → 減面 → 最終 | 今回の判定 |
|---|---:|---|
| [シオマネキ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig&action=special) | 920,544 → 31,000 → 31,400 | リアル。造形はほぼ承認。眼柄・小鋏・前脚・連続招きを再確認 |
| [ガザミ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special) | 1,403,482 → 30,999 → 30,348 | リアル。左鋏と構えを再確認 |
| [モクズガニ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&action=special) | 1,273,526 → 31,000 → 31,576 | リアル。ほぼ承認。可動データ変更なし |
| [アカテガニ雌 S3](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&action=special) | 478,863 → 31,000 → 31,192 | リアル。顔の横と腕の接続を再確認。雄 AK-01 は変更なし |
| [トラフカラッパ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=special) | 1,278,842 → 31,000 → 31,174 | リアル試作。旧版不合格。防御の比較用。指と隠れた歩脚の造形は保留 |
| [カイカムリ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&action=special) | 1,143,990 → 31,000 → 28,760 | リアル試作。旧版不合格。背負い脚の左右差、隠れた基部を再確認 |
| [イソガニ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&rig&action=special) | 358,663 → 30,998 → 31,582 | リアル試作。旧版不合格。原本の8本で再分離。基部と接地を再確認 |
| [イワガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=rock&rig) | 旧作17,584 | 独自造形不合格。旧作は比較資料のみ |
| [スベスベマンジュウガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mosaic&rig) | 17,584 | クラシック承認。形状・材質・固有動作を保持 |

## 動作と部位の根拠

**シオマネキ**　前回の[台湾の雄](https://www.youtube.com/watch?v=vLpXUl18sHg)の0.35～1.8秒、8.4～11.6秒で、支持脚の伸び、腕の掲上、手首が返る頂点、速い下降を照合。[球磨川の雄](https://www.youtube.com/watch?v=aerEh_4x_bk)の0.5～7秒では休止姿勢を確認。追加で[弧邊招潮蟹](https://www.youtube.com/watch?v=esfIA86t3GY&t=28s)の28～34.72秒を0.32秒間隔で確認した。大鋏を起こしたままの姿勢が続き、明瞭な連続招きではなかった。[韓国の採餌・対峙映像](https://www.youtube.com/watch?v=gsjb08GjP_Y)では低い構えと前方の鋏を照合した。資料の動画・音声は配布していない。

[Crane の同種の記載、印刷頁46](https://research.nhm.org/pdfs/15051/15051-001.pdf#page=70)では強い招きは毎秒約0.3～1.2回、採餌中の弱い動きは1.5～3.3回。持ち上げが下降より長い。実装は短い拍と大きな拍を組み合わせ、体と小鋏が先に動き、大鋏の手首が遅れて返る。足先は接地計算に残す。3拍・2拍・4拍の強弱と休止、小鋏を見やすく持ち上げる量は今回の実機要望による演出。映像からこの拍列や左右の振幅比を実測したものではない。旧9.55秒周期は廃止。

両眼柄を各基部から左右に少し開く方向へ回転。第1歩脚を後ろへ逃がして鋏脚との間隔を取った。小鋏の可動指の接点を外縁の突起から内側の歯に変更。ガザミと共に、修復済みの同じ部位を使い、閉じた局所座標で歯の向き合う面の突き抜けを抑えた。動作中に指を伸縮させない。

**ガザミ**　旧左鋏は手首から不動指先に引いた軸と支点の距離が約0.004 wu。これでは側方の小さな誤差が開閉面を大きく回す。掌上側の蝶番に移し、不動指と可動指の接点から等距離に調整した。[水槽内の斜め側方の実物](https://sanbanze-suisou.icurus.jp/crab_2/gazami)と原本・骨格設定後の側面で、低い甲と後方へ延びる遊泳脚を比較した。原本中央の背面は標本座標の前後215～375で高さ約124→113、頂部は約133。前縁の下がりは原本にもあり、比較室の静止時には追加の前傾を与えていない。正確な水平側面の実測値は得られず、原姿勢を維持。前3対の付け根から指節までの接続を検査し、第4歩脚の遊泳板は接地の対象外とした。

**雌の腹面と S3 の顔**　[仙台市科学館の抱卵モクズガニ、図2～4](https://www.kagakukan.sendai-c.ed.jp/wp/gamoh/report/No_356)では、腹節と胸の間に暗い粒状の塊が露出する。今回のモクズガニの淡色の半円は横の節境界が連続し、周縁に毛がある。[野島公園のアカテガニの放仔と腹面](https://www.hama-midorinokyokai.or.jp/park/nojima/details/post-210.php)とも照合。S3 の丸い部分には左右を結ぶ腹節が見える。どちらも露出した卵塊と判別できる独立形状がなく、通常外観として維持した。腹部の内側の抱卵の有無は外観から断定できない。腹節を卵塊として消す切替は設けない。

S3 の旧色分けでは、顔横から掌に至る赤い鋏脚の中ほどが胴と同色だった。原本の中央の口器と左右外側の肢を分け、肩から手首までの境界を引き直した。新しい腕や顎脚の追加はない。

**旧版3種**　[トラフカラッパの写真](https://www.churaumi.okinawa/blog/1663563578/)と[カイカムリの生態](https://www.uminomori.jp/zh-CHT/umino/kani2025/)を参照。全節への筒の追加をやめ、分離した部位ごとに閉じる。固有動作の速度は比較用の推定。

- トラフカラッパは中央の口器と腹面中央を胴側に保護。腕と掌を各親関節から順に回して左右の盾を寄せる。手動開閉でも掌を原本の手首から回す。側方の甲の下に折り返した歩脚は癒着が強い。口の両側の指と掌の境界、裏側の形は暫定で、指先周辺の投影の重なりも大きい。開いた標本の内面と歩脚が見える資料が必要。歩行や把持の完成判定は保留する。
- カイカムリは長い前2対だけを床へ。後2対はすでに背側を向いており、左右の高さと折返しが違う。上面と側面で分け、根元の挙上と先端の返しを分離した。海綿の支持は未実装。
- イソガニは旧記録の「左第2歩脚が欠損」と食い違う。原本を減面した断面で横座標420、前後座標約244に高さ −5～15 と31～45の別々の脚がある。背腹から重なって見える2本を側面でたどると左にも4列ある。鏡映補完を使わず、左右各4列をそれぞれ4節に分けた。

## イワガニの保留条件

[米国国立公園局の同種STL](https://www.nps.gov/cabr/learn/nature/biomodel-library.htm)は前回測定した984,340面。腹面の癒着、脚の欠け、写真なし、個別の再配布条件が未解決。[東京大学の同種標本記録](https://umdb.um.u-tokyo.ac.jp/DDoubutu/invertebrate/decapoda/specimens/Crs-Dec-Bra-135_.html)は種の照合に利用できるが、可動3Dデータの確認には至らなかった。FreeGame3D の Pachygrapsus とイワガニは該当0。現行版の比率や共通の独自造形を再採用しない。

再構成時は[千葉県立中央博物館の実写](https://www.chiba-muse.or.jp/umihaku/shizen/iso/kokakurui/iwagani.htm)を形態照合に使う。許諾を確認した同一個体の多方向写真と寸法基準をそろえ、甲幅で正規化して甲長・甲高・前側縁の歯・眼窩間隔・左右の掌と指・歩脚各節を別に測る。カメラを合わせた多視点復元後、裏側と指間を別撮りから照合し、横すじの凹凸と体色は分けて投影する。異なる個体の写真を混ぜた自動復元や、単一方向から見えない面の推測では承認しない。現在の資料だけでは同一個体の腹面と指間の精度を保証できない。

## 再現と検査

[前回のコマンド](crab-rig-series.md#再制作)で box、sponge、shore も measured 系として処理する。[取得先一覧](crab-lab.md#六種の可動標本)の ID で取得版を選び、[ハッシュ](creature-model-method/making/scripts/crabs/measured_source.py)を確認する。シオマネキは[専用手順](crab-tubuca.md#再現)。以前の中間ファイルを使うときは source モードで原本の側面を追加し、分離を再実行して split.npz を作る。分離条件を変えた種だけ repair をやり直す。各モードは Blender-Agent の run-bg を経由する。

[ブラウザ検査](creature-model-method/making/scripts/crabs/check-tubuca.mjs)は開発サーバー上で `checkTubuca(id,true)` とすると、数値結果と共に views に各姿勢の正面・側面・後方・腹面順の画像を返す。既定は数値のみ。左右の掌の座標で接点の前後14%にある表面頂点を採り、左右幅の共通部分と上下の投影の重なりを測る。今回修正した2本は共通幅0.004 wu超、上下差の絶対値0.001 wu未満を追加条件とした。種固有の比較値であり、三角形の全交差量ではない。大きな鋏や幅広い盾の投影は拡大図と併せて判断する。

Edge で幅390 pxの9種の表示と工程画像の読込、停止・コマ送り・左鋏拡大・小球への切替を確認。修正6種各900コマ、60 Hz。接地目標・支点・閉鎖接点の差はすべて0.00001 wu未満。左指の上下投影の重なりはシオマネキ約0.00017、ガザミ約0.00034 wu。閉曲面・連結性・巻き順・面積・単一骨への所属は出力時に検査した。全角度での無干渉、実物の関節可動域、スマートフォン実機、物体の荷重・本編適用は未判定。
