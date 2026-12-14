# カニ比較室の実機レビュー反映

2026-12-14 追記　[移動改訂](crab-motion.md)のカイカムリの前後歩行・背負い脚とガザミの全身遊泳は実機で暫定OK。承認済みの造形・質感・骨格・鋏の開閉と合わせて保護する。原本は `approved.py`、歩行・遊泳は `check-travel.mjs` の既定180コマ（遊泳660コマ）、背負い脚の動作は `check-tubuca.mjs` の代表姿勢で検査。暫定判定を正式承認へ繰り上げない。

[ガザミ青色版](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&color=blue&action=reverse)と[ミナミコメツキガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=soldier&action=walk)は実機暫定OK。青がやや強い点、ミナミコメツキガニの腹面と前方の一部メッシュに違和感がある点を記録。後者の動作は良好。造形・色は再調整せず保護。ガザミの潜砂は未承認。アサヒガニは雌雄の原本比較、アロークラブは素材待ち。以下は各制作時点の記録。

[追加8種の本編接続](playable-crabs.md)はすべて実機評価待ち（タスマニアキングクラブを含む）。トラフカラッパは以前の実機レビューで修正後の歩行モーションがOK。造形全体と防御姿勢は未承認。

## 実機判定と保護

2026-12-14、今回の起点は `8f720ba`。並行作業の `b03fd10` を取り込み、型検査・ブラウザ版ビルドと2種の900コマ検査を再実施。以下が現行の判定。後続の旧記録は当時の制作判断を残した。比較室専用の変更で本編・セーブ・基準甲幅を維持。

| 対象 | 判定 |
|---|---|
| リアルサワガニ | 本編に正式採用済み |
| シオマネキ雄・ガザミ雌 | 実機承認済み |
| [カイカムリ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sponge&rig&action=special) | 今回実機承認 |
| スベスベマンジュウガニ | クラシック系として承認済み |
| [タスマニアキングクラブ雄](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=giant&rig&action=special) | クラシック系の新種。独自造形。実機評価待ち |
| [イソガニ雌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&rig&action=special) | 基節改訂後のモデルと動作を実機承認。25,644面 |
| モクズガニ・アカテガニ | 腹面・抱卵の旧3案は不合格。再制作保留。モクズガニの4層シェルを維持 |
| トラフカラッパ | 修正後の歩行モーションは実機OK。造形全体と防御姿勢は未承認 |

ミナミコメツキガニを含む7種のモデルと写真を [approved.py](creature-model-method/making/scripts/crabs/approved.py) に登録。Pages のビルド前に SHA-256 を照合する。制作物の掲載時にも比較版の上書きを検査する。イソガニの動作は別に [check-tubuca.mjs](creature-model-method/making/scripts/crabs/check-tubuca.mjs) で、歩行・走行・踏ん張り2姿勢・開閉の6コマの姿勢行列を小数5桁で照合する。Pages の自動照合は素材のみ。トラフカラッパの歩行評価を理由に造形全体を保護対象へ追加していない。

### 腹面の資料と採否

[モクズガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&belly=scan)と[アカテガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&belly=scan)の初期表示は原標本由来の腹面。雌と判明しているが抱卵状態は未判定。旧雄・非抱卵雌・抱卵雌は不合格の比較資料としてのみ残す。従来の「以前の腹面」と「抱卵中」は同じ面を使っていたので統合した。飼育記録は読み書きしない。

| 必要資料 | モクズガニ *Eriocheir japonica* | アカテガニ *Chiromantes haematocheir* |
|---|---|---|
| 雄の腹面 | [佐賀県有明海漁協](https://www.jf-sariake.or.jp/page/maeumimon_mokuzugani.html)に雌雄の幅の差。雄の高精細面と側面が不足 | [QUYK-09462 M3](https://ffish.asia/f/73085) で明るい胸板、細く前へすぼまる腹部、縁の濃色を確認。正面 M2・背面 M1 も同梱。雄 S1 は原データ未取得、M3 の厚さは不明 |
| 非抱卵雌の腹面 | [雌標本](https://sketchfab.com/3d-models/8f689be8a2734d6c905050c1da06f0a1) は淡灰白色、幅広い腹節に横溝と褐色の周縁。非抱卵の裏付けが不足 | [S3 雌](https://sketchfab.com/3d-models/0422cebe7a454498b870e3aa83aa5586) は明るい地に橙の帯と斑。横溝が続く。非抱卵の裏付けが不足 |
| 抱卵雌の腹面 | [仙台市科学館 図2〜4](https://www.kagakukan.sendai-c.ed.jp/wp/gamoh/report/No_356)には胸部と腹節の間に暗い粒状の塊。標本には境界なし | [野島公園の放仔資料](https://www.hama-midorinokyokai.or.jp/park/nojima/details/post-210.php)は参考。S3 の橙斑を卵と同定できない |
| 抱卵雌の側面 | 同個体で腹節の開きと塊の厚みを測れる資料なし | 同左。M3 は別個体の雄 |
| 卵塊の拡大 | 仙台市科学館 図4で光沢のある暗褐色の密集した粒を確認。縮尺なし。[熊本県調査](https://www.pref.kumamoto.jp/uploaded/attachment/189969.pdf)では赤茶色と黒色を記録 | 粒径・密度・表面を判定できる尺度付き写真なし |

Sketchfab と [Objaverse 索引](https://huggingface.co/datasets/allenai/objaverse/blob/main/object-paths.json.gz) を照合。既存のモクズガニ雌以外に条件を満たす同種標本は見つからなかった。アカテガニ雄 S1 は同索引に未収録。[雌 S2](https://sketchfab.com/3d-models/dddb9180df394788933bdfa712cf9782) を [Objaverse](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-148/dddb9180df394788933bdfa712cf9782.glb) から取得し、Blender で4方向を照合。撮影台と一体で、腹側を正対させると台が遮る。斜めに一部が見えるだけで厚みと抱卵状態の根拠にできず、ゲーム未使用。SHA-256 `222e40195f90f178c31d9d26c0dbd49a90499a4da3136215fc78def685aa36cd`。

ffish.asia / floraZia.com の雌標本3点は取得版 CC BY 4.0、M1〜M3 も [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。外部観察写真は転載・投影していない。

- 既存2種とも共通の陰影式で胸板と腹節を作り、抱卵時には旧腹面全体へ戻していた。独立した卵塊、隠れた腹節や非抱卵時の表面を分離できないため、この方法を廃止。[新しい制作手順](creature-model-method/making/README.md#静止標本から可動モデルを作る標準手順)の資料がそろうまで新作・繁殖切替の適用は保留。
- 比較室では「標本の腹面」と旧3案を同じ倍率・光源で切り替える。正面・側面・腹面を選ぶと下の制作工程も同期する。モクズガニは元の可動データ・写真との一致を確認して側面4工程を追加。アカテガニでは向きに対応する実写も表示（別個体、側面なし、実写の遠近・照明は異なる）。Edge で2種×4表示×3方向を確認。新作との三者比較は未実施。

### トラフカラッパの歩脚

[歩行](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=walk)・[防御](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=special)。[原標本](https://sketchfab.com/3d-models/01ccc4a955334f30b3529555d27d71c6) と同じ Objaverse 取得版の撮影テクスチャを再利用。甲・鋏を含む30,592面の rig.bin は変更なし。

- 折り畳んだ脚の最近面投影は部位を限定せず、第1歩脚に鋏下縁と同系の赤褐色が広く現れた。個別の誤投影元の面番号は未確定。[calappa.py](creature-model-method/making/scripts/crabs/calappa.py) の export 工程で原本の UV を腹側から照明なしで投影し、8脚×長節・腕節・前節・指節ごとに採取範囲を指定した。長節の橙白のむら、先端寄りの黄白色と褐色の継ぎ目を参照。暗い隙間は同じ範囲内の近傍色で補った。隠れた裏側の模様と色は外挿。全体の WebP 再圧縮による微差がある。
- 共通のサワガニ歩行で歩幅倍率だけを0.14にすると、0.72 wu/s を維持するため高速化していた。実写照合後は歩行0.26 wu/s、走行0.86 wu/s（表示は¼速）、歩幅倍率0.42、脚を張る半径の倍率は前3対0.76・短い第4歩脚0.72。後脚を同じ幅にすると第4歩脚の接地目標が最大0.00471 wu届かなかった。比較中はサワガニにも同じ移動速度を指定。左右各4支点、長節と腕節の曲げ面、節長を維持し、末端への曲げの集中を緩和。防御は鋏と連動して足先を内側に最大34%引く。
- [日本水中映像の同種映像](https://www.youtube.com/watch?v=NtelxoujXfg&t=11s)（[撮影情報](https://www.juf.co.jp/video/トラフカラッパ/)）の0.90〜4.35秒を0.15秒刻み、11.00〜13.75秒を0.125秒刻みで照合。11秒台は顔の前に両鋏を寄せたまま片側の脚を張り、反対側が追い、12秒台後半は動きが小さくなる。[ダイブテリーズ](https://www.youtube.com/watch?v=NDQWjHOu4lI&t=7s) でも甲の下から脚を出す場面を確認。[美ら海水族館](https://churaumi.okinawa/sp/blog/1663563578/)の正面写真で歩脚先の黄白色と鋏の合わせ方を比較。歩行時の鋏の開きを抑え、手動操作・把持に従って開く。旧試作の毎秒約2回から減速し、一歩を広げた。遮蔽、転向、カメラ移動があり実物の周期や隠れた関節軸は厳密には測定できない。動画・写真は照合のみ。
- Edge の描画に使う骨行列・頂点を60 Hzで4秒追跡し、最初の1秒を除いて計測。同一脚の周期は毎秒11.79回から1.42〜1.43回、胴に対する足先の横移動幅は0.0391から0.1173 wu。1周期の前進量は約0.183 wu。接地は約60〜65%、足上げ0.0265〜0.0352 wu。長節の仰角変化は約19〜33°、隣接節間の角度変化は近位から28〜39°、16〜22°、32〜42°。生体の実測値ではない。
- 足先の骨より指節メッシュが6.5%長かったため、終端面の中心で接地。歩行中の最下点は床下約0.005から0.0003 wu以内に改善。支持中の速度換算誤差は1コマ0.00001 wu未満。連続描画、正面、側面、腹面、閉鎖を確認。イソガニと各900コマの支点・接地目標・閉鎖検査を実施。修正後の歩行モーションは実機OK。隠れた節の角度・歩調は試作値。

## 前回の制作記録（9a7009f からの改訂）

以下の判定・初期表示は当時のもの。

### 雌雄と抱卵

[モクズガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&belly=female)・[アカテガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&belly=female)の「以前の腹面」「雌・非抱卵」「雌・抱卵中」「雄」を同一の照明と画角で切り替える。初回は腹面を向き、以後は拡大率と角度を保つ。以前の腹面は旧版の比較対象部位だけを移植。顔や腕の旧不具合は戻さない。モクズガニは実機判定を優先して4層シェルを既定に変更。毛束カードは比較用。

原本の腹面、追加の粒がなかった `fae6d48`、`2b067be` の標本と追加処理を照合。前回は独立オブジェクトの有無で判断し、通常時にも淡色・赤斑や粒状の写真面が残った。実機で卵塊と評価された表面を抱卵時に一層だけ使う。両標本とも横に連続する腹節の境界を含み、スキャンに卵と腹節の独立した境界はない。**露出した卵一粒ずつの同定や、隠れた身体の実測復元はできない**。表示範囲は腹面の外周と深度から求めた近似。節の横筋と幅、後縁を復元の基準とした。下記の前回資料も参照。

- モクズガニの旧版と現行はモデル・写真とも同一。アカテガニ S3 は顔横の再分離で腹面の三角形分割も変わっていた。現行1,194面と旧1,158面の境界112辺の完全一致を検査し、旧版の位置・法線と写真を抽出。前回の追加粒540個を廃止。抱卵時はそれぞれ31,576面、30,778面（毛を除く）。
- 通常は非抱卵雌。胴体から該当面を描画範囲外に分け、胸板・広い雌の腹節または細く前端に向かう雄の腹節を再構成。節溝・縁・表面の色と微細な凹凸感は推定。境界でのみ写真になじませる。モクズガニ43,368面、S3は40,166面。性別と `Lineage.eggOf(id)` の返り値を受け、雄では卵を表示しない。比較室から飼育記録を書き換えない。
- 再抽出はリポジトリ直下で `python -B docs/aquarium/creature-model-method/making/scripts/crabs/ventral.py`。Git 履歴に `fae6d48` が必要。配布物は ffish.asia / floraZia.com、Objaverse 取得版 CC BY 4.0 の加工物。原本と許諾は[台帳](model-ledger.md#カニの素材)に記載。

### 鋏と歩脚

- [アカテガニの威嚇](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&action=special)　[実物写真](crab-lab.md)の M1～M3、S1 と S3 の比率を比較。手首から不動指先までの長さを甲幅の約58%・52%から66%・60%へ。掌中央をさらに厚み方向最大34%、幅方向19%増。雌標本に雄の写真を参考にした強調を加えた比較値。手首と指の接点を連動させ、肘を外へ曲げる。足先を床に置いたまま胸の中心を標準時約0.21から威嚇頂点約0.47 wu へ持ち上げる。
- [イソガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=shore&rig)　前回は胸部に8個の球状の受けを足し、鋏脚の癒着した長節が残った。今回は原本腹面の溝を標本座標に戻し、側面と左右の高さ断面を照合。右鋏脚 (178,−9,252) と第1歩脚 (159,−12,226)、左鋏脚 (284,−11,253) と第1歩脚 (303,−15,226)。残る6支点も [measured_parts.py](creature-model-method/making/scripts/crabs/measured_parts.py) に記載。胸壁の突出を戻し、基節から長節までを各肢の第1骨に所属させ、原本の腕節まで連続させた。独立可動の基節骨は増やしていない。25,644面。
- [トラフカラッパ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=box&rig&action=special)　**不合格を維持**。前版は甲以外を規則的な断面で作り、最近面投影が鋏外面の斑点を内側へ写し込んだ。原本には外面の凹凸があるため、別素材への全面交換を避けた。[calappa.py](creature-model-method/making/scripts/crabs/calappa.py) で減面前の原本を左右別に横断し、奥行きと縁の凹凸を復元。見えない内壁は凹面とし、下縁を参考に推定色を付けた。口器を基部・顎脚・先端に分け、腹面と歩脚の接続を改訂。防御時に脚を引き、肩・肘・手首の時差で鋏を寄せる。30,592面。同一個体の開いた鋏内側、甲下の関節と口器を直接観察できる資料が不足。採餌や負荷、全角度の干渉は未判定。

### 検証

既存の Blender 工程でイソガニ・トラフカラッパの対象部位を再出力。Edge の幅390 pxで腹面4状態とシェル既定を確認。アカテガニの胴体単独・正面・側面と威嚇、イソガニの胴体と10肢の単独静止・動作、トラフカラッパの開閉・接続・腹面を画像で確認した。イソガニの右側の突起とトラフカラッパの前脚が鋏へ入り込む姿勢を修正。動作変更3種を各900コマで検査し、支点・接地目標・閉鎖接点の誤差はいずれも 0.00001 wu 未満。実機再承認は未実施。

## 再レビュー

以下は `2b067be` 時点の記録。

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
