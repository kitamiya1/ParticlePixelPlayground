# カニの移動と固有動作（2026-12-14）

[カイカムリの新旧](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&gaits&camera=top) ／ [ガザミの実演](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special) ／ [アサヒガニ雌雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=ranina)

カニ比較室の現行可動標本、サワガニの「骨格を比較」、標本室の歩行試作が対象。[本編の保存なし操作](playable-crabs.md)にも7種を接続。通常プレイの出現種と保存形式は維持。サワガニ原本の配布クリップ、AK-01の確認動作、旧版は従来どおり。[実機判定](crab-review.md)はカイカムリの前後歩行と背負い脚、ガザミの全身遊泳が暫定OK。ガザミ青色版とミナミコメツキガニも暫定OK。トラフカラッパの修正後の歩行モーションは実機OK。ガザミの潜砂は未承認。7種の本編接続はすべて実機評価待ち。

## 操作と共通設定

左右はカニから見た方向。正面から見ると左脚は画面右。方向を押すと歩き出し、歩行・走行・遊泳中はそのまま向きを指定できる。左右旋回は胴と足場を動かす。「回転」は観察カメラを回す。カメラは胴に追従し、床の点を移動量だけ逆に送る。速度表示は模型座標の wu/s。走行は時間を¼速で再生する。

- [SpeciesMotion.ts](../../src/aquarium/crabLab/SpeciesMotion.ts) で方向別速度、旋回、接地対数、得意方向と遊泳を指定。斜めの合成速度を正規化する。比較室の同じ入力から体軸速度を求め、旋回を含む位置と速度を同じフレームで更新する。
- [SpecimenRig.ts](../../src/aquarium/crabLab/SpecimenRig.ts) の支点・節長、列別の開きと張り出し、屈曲、胴高を維持。[SawaganiGait.ts](../../src/aquarium/crabLab/SawaganiGait.ts) の支持点固定、離地・着地、前後の歩幅補正、足上げ、胴の傾きと接地IKを使う。周期は移動距離から求める。旋回半径は支持する足先の最大半径。背負い脚や遊泳脚の長さは含めない。
- 標本室の共通骨格版は方向と速度の比較用。実物標本固有の関節処理はカニ比較室側のみ。標本室17種のうちツチ・ツタ・ヒラタ・オオウデ・ホタル・ハリ・ハネ・ミクロはゲーム内の架空種。実物としての資料を当てず、専用の比較値を設定した。

## 比較室の実在種

数値は左から前・後・横・斜めの歩行速度、旋回は rad/s。観察できた習性と比較用の調整値を分けた。全方向の速度や関節角を生体で実測した値ではない。根拠の弱い種は既存の横歩きを維持。

| 種と資料 | 速度 | 旋回 | 根拠と固有能力の候補 |
|---|---|---:|---|
| [ミナミコメツキガニ](https://okinawa-zukan.com/detail.php?id=1457) | .57 / .24 / .18 / .38 | 1.61 | 前進中心、4対で接地。群行、砂からの採餌、回転潜砂 |
| [サワガニ](https://www.yukisoft.co.jp/nature/sawagani/index.html) | .39 / .33 / .72 / .55 | 1.65 | 渓流・湿地での移動、障害物上の接地。原本の動きが基準 |
| [モクズガニ](https://www.jstage.jst.go.jp/article/aquaculturesci1953/50/2/50_2_143/_article/-char/ja/) | .44 / .37 / .72 / .65 | 1.28 | 流れに向かう遡上。幼体の魚道実験を成体の速度に換算しない |
| [アカテガニ](https://www.pref.hiroshima.lg.jp/soshiki/47/investigation-akategani.html) | .48 / .37 / .72 / .65 | 1.74 | 陸から水際への移動と放仔。S3の威嚇は維持 |
| [シオマネキ](https://www.jf-sariake.or.jp/page/maeumimon_shiomaneki.html) | .28 / .32 / .72 / .51 | 1.85 | [既存の招き映像照合](crab-rig-series.md)、小鋏による採餌と巣穴への退避 |
| [ガザミ](https://www.youtube.com/watch?v=1MCSP-TqPMo) | .29 / .38 / .72 / .50 | 1.52 | 前3対で歩く。後1対の推進、遊泳、潜砂 |
| [トラフカラッパ](https://www.youtube.com/watch?v=NtelxoujXfg) | .15 / .19 / .26 / .22 | .86 | [実写照合済みの小刻みな横歩きと防御](crab-review.md#トラフカラッパの歩脚)。潜砂も候補 |
| [カイカムリ](https://aquarium.co.jp/picturebook/lauridromia-dehaani.html) | .43 / .34 / .17 / .29 | 1.08 | 前後主体。後2対の把持を移動と独立させる |
| [キンチャクガニ](https://aquarium.co.jp/diary/2021/11/55626) | .21 / .26 / .42 / .36 | 1.54 | [旧標本室](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?id=home:boxer) にのみ収録。イソギンチャクを保持した防御 |
| [イソガニ](https://www.seibu-la.co.jp/yatsuhigata/blog/202207121239055376.html) | .38 / .40 / .72 / .62 | 2.00 | 護岸や石の隙間への移動。承認済みの踏ん張りを維持 |
| [イワガニ](https://www.sc.niigata-u.ac.jp/sc/sadomarine/marinelife/iwagani.html) | .33 / .44 / .72 / .61 | 1.93 | 岩上の歩行、隙間への退避。造形は保留 |
| [スベスベマンジュウガニ](https://www.marinepia.or.jp/picturebook/invertebrate/entry-11454.html) | .18 / .22 / .72 / .34 | .98 | 岩陰の待機と採餌。承認済みのクラシック版を維持 |

## カイカムリ

[釣太郎の実写](https://www.youtube.com/watch?v=fwDG77OfUPE)の20〜31秒と49〜59秒、[飼育映像](https://www.youtube.com/watch?v=nASRdupUJUc)の6〜12秒・32〜42秒、[背負った野外個体](https://www.youtube.com/watch?v=MMKZ6qcHy9Q&t=369s)を比較。[京都大学白浜水族館の解説](https://www.ecochil.net/article/11068/)も参照。前後移動を主体に、対角の2本を組にして左右に小さな位相差を設けた。横は短い位置合わせ、旋回では左右の接地点を逆に送る。横歩き・旋回の全周期を遮蔽なく追える映像は得られず、速度比と遊脚率36%は比較値。前進時は重心を送る側へ軽く傾ける。

比較室の旧版でも後ろ2対は地面に降ろしていなかった。問題は入力が全種共通の横方向で、足運びの計算には後脚も含まれていたこと。今回、後ろ2対を足場の更新から外した。背負い脚を上げる動作は別に保ち、荷の生成や把持物理は未接続。「旧歩行と比較」の左は承認済み標本を従来の横歩きで再生。右だけ方向を変更する。

## ガザミ

- [すみだ水族館の映像](https://www.youtube.com/watch?v=1MCSP-TqPMo) の1〜10秒・18〜36秒で遊泳脚を上げた離底、傾き、底への復帰を確認。[水底でのガザミ](https://www.youtube.com/watch?v=tpArw7hkNHY)の1〜26秒と[すさみ町立エビとカニの水族館](https://www.youtube.com/watch?v=zh_j0UnZ_UE)のワタリガニ類の遊泳も比較。後者は同種の根拠には使わない。
- [福井市自然史博物館の解説](https://www.nature.museum.city.fukui.fukui.jp/shuppan/kenpou/39/39-39-52.pdf#page=13) にある甲より上の櫂運動、横方向・後退・方向転換を参照。[Swimmer.ts](../../src/aquarium/crabLab/Swimmer.ts) で遊泳脚の肩から先までを振り、末節の長軸回りのひねりと押し戻しを位相でずらす。速度に応じて約0.84〜3.25周期/秒と振幅を連動。横1.32、前.44、後.65、斜め.93 wu/s、低速は34%。前進速度は推定。静止中も姿勢保持の小さなストロークを残す。離底と着底の姿勢移行は各.65秒。
- 高速横泳ぎの進行側を折り、反対側を後方へ伸ばす構えは今回の指定を試作したもの。[葛西臨海水族園のタイワンガザミ](https://www.tokyo-zoo.net/zoo/kasai/nagisa/pdf/nagisa_tsushin_34.pdf#page=1)には逆の構えの記述があり、別種の説明をガザミの定則にできない。同種の映像から全速時の左右を確定できず、静止・前後進・低速では非対称を抑える。指の開閉は既存の支点ごと保持。「旧・遊泳脚のみ」で従来版を確認できる。
- [潜砂の観察](https://www.ntv.co.jp/dash/tetsuwan_new/past/2012/0708/01/04.html)を参考に、鋏と歩脚で砂をかき体を沈める比較を追加。砂床と再浮上の反復は確認用。本編の砂粒物理には接続しない。

### ガザミの体色

[海響館の青い個体](https://www.kaikyokan.com/cms/cp_sealife/h28kaninanoni/)の甲の青、鋏の濃い青と白斑、淡い縁、[浦安の図鑑](https://sanbanze-suisou.icurus.jp/crab_2/gazami)の歩脚と遊泳脚を参照。別個体の色を既存の雌標本に当てた比較用の変種で、雌雄を切り替えるものではない。原写真の明暗と色差を使い、白い斑点と赤褐色の細部への効果を弱めた。改訂ガザミだけに [色変換](../../src/aquarium/crabLab/SwimmerColor.ts)を適用。外部写真の画素は取り込まない。

[原本色](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=fast&camera=top) ／ [青色](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=fast&camera=top&color=blue)。一時停止後に色を替えてもカメラ・時刻・姿勢は維持。Edgeで原本色→青→原本色の画像が復元後にバイト一致。別個体の実測色や全速時の左右の構えの新たな生体確認ではない。

## 新規3種の選定

- **アサヒガニ**　[美ら海水族館](https://churaumi.okinawa/sp/fishbook/00000047/)の形態と[Faulkes 2006](https://faculty.utrgv.edu/zen.faulkes/Faulkes_2006_Ranina_locomotion.pdf)を照合。縦長の甲、鋸歯のある鋏、平たい脚先が見える。前後移動と後退潜砂が候補。砂上の左右交互から、砂中では左右をそろえ、P2・P3で砂を前に、P4で逆へ押す。原本は雌雄とも腹側後半の付け根に欠けと癒着があり、8脚独立の分割と裏面の写真が不足。比較室では両方の3D標本を静止状態で回転・拡大できる。仮の関節・潜砂動作は入れていない。
- **ミナミコメツキガニ**　学名指定を *Mictyris brevidactylus* から南西諸島の *Mictyris guinotae* に訂正。[比較室の前進](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=walk)・[群れ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=group&camera=top)・[採餌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=special)・[回転潜砂](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=bury)を追加。
- **アロークラブ**　[Bocas Research Station の映像](https://www.youtube.com/watch?v=Ioem84nqTKs)7〜51秒で長い歩脚を離れた支持点に置き、礁上に胴を浮かせて採餌する姿勢を確認。長脚による支持点の選択と段差越えが候補。一方向の連続移動が短く、前後・横の優位は未確定。[Smithsonianの標本記録](https://www.si.edu/object/stenorhynchus-seticornis%3Anmnhinvertebratezoology_10035418)、[CGTrader候補](https://www.cgtrader.com/3d-models/animal/other/arrow-crab-detailed-3d-model-with-elongated-body-and-pointed-head)を調査。種一致、再配布可能な取得版、細い全脚の節・支点を同時に確認できず購入・実装は保留。

### ミナミコメツキガニの制作

[原本](https://sketchfab.com/3d-models/24c2366329c64f5f9b0158cb0562b17d)は ffish.asia / floraZia.com、取得版は [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。51,406,904 B、[ハッシュ](creature-model-method/making/scripts/crabs/measured_source.py)で照合。砂と一体の910,020面から砂面を除外して26,399面に減面。切断面の閉鎖・分離・修復後は41部位、27,652面。鋏の内縁が閉鎖時に重なる箇所は接触平面を基準に先端側のみ調整。甲と両鋏、歩脚を左右別に採寸し、脚先からのつながりで重なった長節を判別した。腹側は原本の砂床に隠れ、修復面の質感に限界がある。[工程](creature-model-method/making/README.md#砂面と一体の標本ミナミコメツキガニ)。

[琉球列島の群れの研究](https://www.jstage.jst.go.jp/article/sicetr/49/1/49_18/_pdf#page=2)と西表島の[採餌](https://note.com/iriomote_mifaiyu/n/neb0af45912e2)・[回転潜砂](https://note.com/iriomote_mifaiyu/n/nb9b460e01f78)の観察記録を参照。甲幅10 mm、歩脚の前後角と支持幅はこの標本専用。3個体の群行は位相の異なる前進の比較。左右の鋏は交互に砂面と口元へ向ける。回転潜砂は体を傾けて脚をかき、一回転して沈む。回転数、拍、浮上は比較用の設定。群れの判断、砂粒の選別・衝突と摂食は本編未接続。

Edgeの6方向各180コマで接地点の最大ずれ .00142 wu、最大持ち上げ .0584 wu。閉鎖時の指先付近の投影重なりは右 .00051、左 .00071 wu。鋏と脚の検査900コマに加えて、歩行・走行の側面、腹側の分離、交互の採餌、砂中で脚を隠す処理、群れの描画を確認。390 px幅で群行5描画、ガザミ遊泳3描画。スマートフォン実機と全節の干渉は未判定。

### アサヒガニの制作

再判定では雄は胸板の後ろから脚の根元までが不連続で、雌も同じ位置に大きい空洞がある。左右の脚が重なる領域を他方の性の表面で埋めても独立した関節軸の根拠にならない。P2〜P5の基節を分けて追える腹側・斜め後ろの標本が必要。前後歩行と後退潜砂は資料の記録にとどめる。

[雄の原本](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-054/f52203070eb64785b0b4696e40871cf1.glb)と[雌の原本](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-008/dfc2d31732174dbc82a84d3237783590.glb)は ffish.asia / floraZia.com、取得版 CC BY 4.0。[原本照合と出力](creature-model-method/making/scripts/crabs/ranina.py)に各ハッシュを記録。原本は配布しない。[平野・高 1994](https://www.jstage.jst.go.jp/article/aquaculturesci1953/42/1/42_1_107/_pdf#page=4)の甲長110 mmでの推定甲幅約95〜100 mmを参考に比較甲幅を95 mmに統一。撮影個体の実測値ではない。脚を除く甲の左右最大幅を背面図で概測し、雄207・雌214標本単位を各0.58 wuに正規化した。実寸換算と比較室の表示倍率は別。

1. 雄は frogM.glb、雌は frogF.glb とし、各専用作業フォルダに対し `ranina.py 入力GLB 作業フォルダ`。校正物を除き写真と座標を保持。
2. Blender-Agent 経由で既存の `fiddler_blender.py 作業フォルダ lighten`。同じ向きの正面・側面・背面・腹面を確認し、約31,000面に減面。作業フォルダの末尾を雄 frogM、雌 frogF にして汎用標本の座標変換を選ぶ。
3. `measured_source.py 作業フォルダ light` で各原本から写真を再投影。`ranina.py 入力GLB 作業フォルダ publish` で位置・法線・面番号と WebP を出力。左右を反転せず頭側を +Z に合わせる。

## 検査記録

[check-travel.mjs](creature-model-method/making/scripts/crabs/check-travel.mjs) を Vite のブラウザから実行。改訂版9種について前進・後退・左右・左前・右旋回を各180コマで検査。接地判定中の先端の隣接フレーム間の世界座標差は最大約.0020 wu（離着地のしきい値を含む）。前進中のカイカムリでは前2対の実メッシュ末端が支持中に床へ接し、後2対は床より.33 wu以上高い。ガザミ歩行の遊泳脚も.17 wu以上離れる。

遊泳とその切り替えは660コマ。高速時の左右肩から不動指先までの距離は約.45対.29 wu、反転後は.29対.46 wu。方向の単純補間で起きた急な跳ねを、角度の補間と反転速度の制限で修正した。新旧歩行、ガザミ静止・低速・高速左右、潜砂から浮上、着底、アサヒガニの雌雄各4方向を Edge で確認。形状・色の保護6種のハッシュと対象の支点・開閉も検査。水流中の力、実負荷時の背負い、全節の接触と衝突、スマートフォン実機は未確認。
