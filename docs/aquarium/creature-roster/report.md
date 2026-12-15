# 出会える魚 13 種の追加（2026-12-15）

通常世界で出会える生き物を増やすため、[素材台帳](../model-ledger.md#生き物の3d素材)・[カニ以外の 12 種](../creature-batch/report.md)・[共通基盤](../creature-intro/report.md)・標本室を見直し、品質基準（リアルサワガニ・メダカ・レッドビー）に届く素材が既にあり、遊びが増える種から入れた。今回は**配布キットの完成モデルを原形のまま使える魚 13 種**に絞り、造形より「出会ったときの発見」になる習性（砂に潜る・飛び出す・膨らむ・縄張り・巣穴から出入りする）を種ごとに作った。

確認先：

- 標本室（まとめて比較）：`model-lab.html?id=fish1215`。種ごとは `model-lab.html?id=<id>`
- 生き物検証場：`aquarium.html?trial=lab&species=<id>`（汽水・海水の種は水質も切り替わる。`&count=3` で数を指定）
- 比較用水槽：フィールドエディターで比較用水槽を選び、属性「小魚の種」で 13 種を選べる（標準の水槽・主水槽は変えない）
- 本編で模型だけ試す：`aquarium.html?kitfish=<id>`

id：`kawamutsu`（カワムツ）・`oikawa_male`（オイカワ雄）・`yoshinobori`（ヨシノボリ）・`kamatsuka`（カマツカ）・`shimadojou`（シマドジョウ）・`donko`（ドンコ）・`yamame`（ヤマメ）・`motsugo`（モツゴ）・`kusafugu`（クサフグ）・`bora`（ボラ）・`gonzui`（ゴンズイ）・`chinanago`（チンアナゴ）・`kyusen`（キュウセン）

![標本室の 13 種](batch-fish1215.jpg)

## 1. 洗い出し

| 区分 | 今の状態（2026-12-15） | 判断 |
|---|---|---|
| 小魚の枠 | メダカ（正式）・タカハヤ・ドジョウ（本編）・グッピーなど 4 種（比較用水槽の試作） | 渓流・川の中流・汽水・磯の魚が足りない。配布キットに同じ品質の完成モデルが 180 種近くある |
| 底の魚 | ドジョウ・ナマズ（ナマズは手続き的な旧形） | ナマズの改善は ffish 標本（約 75 万面）の軽量化が要り、今回は見送り |
| エビ・カニ・貝・昆虫 | レッドビー・テナガエビ（比較のみ）・カワニナ・トビケラ・カゲロウ・プラナリア（旧形） | テナガエビの本編の習性、水生昆虫の造形は高品質な素材が未確認。下の 6 章 |
| 水草・苔 | 本編は SDF の植物。なちゃっとの Objects Kit（CC0）に水草 13 種・苔がある | 透過の葉と揺れの描画経路が要る。次の段階（6 章） |
| 陸・住戸 | 台帳の「陸上と室内の生き物」は候補のみ | 実ファイル・許諾の確認が進んでいない |

魚を先にしたのは、(1) 原形・質感・配布元の動き（FishActor）を変えずに使える、(2) 既存の泳ぎ・群れ・逃避・採食・把持・捕食の共通処理にそのまま乗る、(3) 1 種あたり 0.6〜0.9 MB・約 5,000 三角形でメダカと同じ負荷、のため。

## 2. 素材

- 出典：なちゃっと水族館 Fish Kit（`https://cda-social.github.io/aquarium/fish/v2/<id>.glb`・`_lo.glb`・`_head.webp`・`_cover.webp`）。目録 `https://cda-social.github.io/aquarium/kit/manifest.json` のサイズと一致することを確かめた。
- 利用条件：Fish Kit は CC0（[制作手法とCC0の範囲](../creature-model-method/report.md)）。配布コード `src/vendor/creature-kit/fish-kit.js` に 13 種の体長・体高・巡航・滑空の値が既にあり、そのまま使う。
- 置き場所：`public/creature-kit/fish/`（13 種 × 4 ファイル、合計 9.4 MB）。

| id | 近景 | 遠景 | 4 ファイル計 |
|---|---|---|---|
| kawamutsu | 4,982 三角形 | 670 | 730 KB |
| oikawa_male | 5,058 | 688 | 872 KB |
| yoshinobori | 5,094 | 694 | 825 KB |
| kamatsuka | 5,014 | 666 | 725 KB |
| shimadojou | 4,900 | 666 | 684 KB |
| donko | 5,078 | 698 | 841 KB |
| yamame | 4,942 | 682 | 816 KB |
| motsugo | 4,988 | 676 | 754 KB |
| kusafugu | 4,960 | 658 | 634 KB |
| bora | 4,938 | 678 | 649 KB |
| gonzui | 4,898 | 680 | 601 KB |
| chinanago | 11,622 | 1,426 | 751 KB |
| kyusen | 5,030 | 692 | 871 KB |

画像は各 1 枚（皮とひれの透過アトラス。本編は 512 に縮小）。メダカの近景は 5,014 三角形で、同じ水準。

<details><summary>取得した版の SHA-256</summary>

```
4976991b34885610f4ef1c94e9cdcf410395a43c6b8243eb6af689ead3f81028 bora.glb
2a30bcabeb1ac5458c066283814355fab17cea21335c8577a525862c2d3645c6 bora_lo.glb
bf4b71ccda04112533e940cb3272511b8f869d75fd7463fdc5539538849c48f4 bora_cover.webp
98e4f45c20fa07827269dd5765f39c41ebb5d77bb3298d7e4c99b7fd684e060a bora_head.webp
746a2d74b26c1491afed6078a8891601438cbcc3678be80aa705c2f4f2d8d8d9 chinanago.glb
ba4ae4b7d5e5b595227263eef6cd5ec39c731e508a44ee86e1b1dee8b176e17d chinanago_lo.glb
3b1111049bb206be6f2dc8cd90675837265946e6b7388b0a6c7768ccca1775ed chinanago_cover.webp
10643c0c52b2563ae9482ddfa5a774671c277df9a29200278cbc9609188d1924 chinanago_head.webp
7e7d2df3cdf77e172f37fab980751c655171f8020eb924c0c547b9f8bb649f8d donko.glb
76a34da455f9cf48ace5bd904386ce306f086bc08fd4b4b17d48a7ea6498ec47 donko_lo.glb
4bbaa402b6d2fe77e54bfc64a4f46187b8cd22a400235b294cef8a1a01ab091a donko_cover.webp
45ba921c2cd1167348478c0673235a4746597f7afa355ec70412340664419a17 donko_head.webp
e54e25dabfb71949c8d67bcc0114bfd395f436618e80bedc0f379647dc1598bf gonzui.glb
7d5a92cdcd11133e3c2f61aad2d11acb8df12bd6d424a6f251841b132f8e58c4 gonzui_lo.glb
687ad99fd2d6f3d1547b75a8f47c89c8c35bdcb5f4d033124fb258c8c96036c5 gonzui_cover.webp
a044db7112a381f5cf12fe57ac2f5307f68e43596893012225d198e236cae226 gonzui_head.webp
dfa5358eca9d5f3d1054df2142a0a38c93a64c224541f4f016b474e1899c1d53 kamatsuka.glb
5f967bceec3112f701e99174ec70a1601841eb8148a011eb9b2ad983b62aa69b kamatsuka_lo.glb
78fd44edb93456c96538511386f6484d538550b5cc19472ceff0006d5bd9a6cc kamatsuka_cover.webp
2a29b65618e1550d3db909b9aad796b5a352b37d064eb4176c097100e05798e5 kamatsuka_head.webp
4131e37ee9e5752814689be93290621f36dff9c3d2eff35f472c21193770feb5 kawamutsu.glb
3e7437fd3d1212a384992506e3d9bd40e9b3bc1be730dcff238f42090bc1644b kawamutsu_lo.glb
65f98530a50a71580a51bd5d04ddf718bda683138482f2e4845c8c273d378d60 kawamutsu_cover.webp
49d4e85efbf2209a613f89d63c88cc5f1f134d935eef9081a3ed72045488946f kawamutsu_head.webp
fec32878b9a61517f2bc1ec3281fcd75da39d983247044400ba332f0933313a4 kusafugu.glb
76c97054128a31eb0e431cf0e4e4758f3b3549b280a6c913a2846e6b5696eeaf kusafugu_lo.glb
12e94b39dda0b082d0187452e8b9f4f73c8b049f19f11ab74c7ca6828ad4c534 kusafugu_cover.webp
0d21e3498046f7822cb7b5a36d0f40b22f7216d0a8ad1e0f8545685ee6e28e04 kusafugu_head.webp
9827fcb540b69822cf146e7b6f60953c1446a526b92d9c93441180856b1fd0e7 kyusen.glb
dff944c7de053e4b9ef381fd942c0dd7ff1e8a01d69c27fe901852d0392aa1d0 kyusen_lo.glb
4c499fb2b76d67d1cd571fbf5ebb363e170fa380ad07bb293ca199d676e3872d kyusen_cover.webp
161aa4faa6539a53bf0942c7e82edf92efda20ca002876e970ff5070df8b78b0 kyusen_head.webp
9d469576077e1af1a8775beae0a8369513b616cc3627bc3cc492ec02ab473881 motsugo.glb
3dffe24929402e5c3c40c9b860250257dba53ff9cff1f10c070adf2e36350186 motsugo_lo.glb
7584f2e827ec60c8590a1af89574c6f1ce41376feb62bc5acc431a2e4a00f68f motsugo_cover.webp
c2936c8d6a5dc4381ed9a9a49ade4ef219878d6a89d8ec28ec889a9e31bfddfb motsugo_head.webp
2ea84d16726effd20418682b78d6abd867c7f5b6857b016478024a37237ab82f oikawa_male.glb
b9ddd35e191675f57cc3869955f5504b63fd532770025fe5f8bc1f178e094f24 oikawa_male_lo.glb
fa8d0846a030cdea9b8516497362df362184abd026f5cc2d919657adf98a3e69 oikawa_male_cover.webp
9142e389cddd7230505eafb067c5ed29b5b779e1f514cc3cb41a3fea8fad8d36 oikawa_male_head.webp
f5dc04229491066ec4394057e058cba056881745a58edabe610eaa585c5b76b0 shimadojou.glb
470cd7f14d982e650e1019a15bc578d0bcde446856b20f4ec4322c7a9a4eadcc shimadojou_lo.glb
8f96670096eab05f51e91dd215fd128ec2b77dda660399b7ce82282c58e98e96 shimadojou_cover.webp
31ea76bc1f580b459143c8b65fbf2c5633bdaa4c8f82c12e4bae920f04b4fd69 shimadojou_head.webp
e7a899ce8a0ecee4957ddc3c6e0822e1148fc9abc25d8539a3ec69d8983cf79a yamame.glb
9255e7dc5ba3f2dcd4d5f0ace23c13a77af40120a6e5348d461d85bcd22d2c20 yamame_lo.glb
a95a70adb24016420f6a54e80ee6cf63dc865b0c3707b3578390eaea888820df yamame_cover.webp
8e0975984497c76f8854c2b5b1a5730bc68fcf69a702d23ee76608ed89e30021 yamame_head.webp
c6e1c7bd39f65f0a2667269a9960e3c4e35c553855763c83200e50b82f2de752 yoshinobori.glb
15a6a917c0a0b5575996d4e56c8fde0892fe63920b7a21058bd687d15512baf7 yoshinobori_lo.glb
046bf30ed7bd446598f87d7dda8c638ff1654ff609733b449bb68a0bba5ef1d0 yoshinobori_cover.webp
7a181575dbec46916748489e1efc8c742557638c335083569eddc2dd4e4ca5a4 yoshinobori_head.webp
```

</details>

## 3. 基準個体と寸法

寸法は全長（吻端から尾びれの後端）。初期のサワガニの甲幅 25 mm = 0.58 wu を共通の縮尺にし、`AquaCreatureSize.ts` の `KIT_FISH_SCALE`（模型の計測長 0.38）へ登録した。描画・当たり・泳ぐ速さ・挟める大きさ・栄養は `fishScale(種)` × 個体差（0.88〜1.12）で共通。

| 種 | 基準 | 資料の大きさ | 選んだ理由 |
|---|---|---|---|
| カワムツ | 100 mm | 成魚 10〜15 cm | 川の小魚の標準的な成魚 |
| オイカワ（雄・婚姻色） | 130 mm | 雄 12〜15 cm | 婚姻色の雄は出会って目立つ。雌は配布キットに無く未 |
| ヨシノボリ | 60 mm | 約 5〜6 cm（[長野県](https://www.pref.nagano.lg.jp/suisan/joho/sakanatachi/toyoshinobori.html)） | 配布キットは属の総称で種は未同定（`Rhinogobius sp.`） |
| カマツカ | 100 mm | 成魚 15〜20 cm（[関東地方整備局](https://www.ktr.mlit.go.jp/ktr_content/content/000941086.pdf)） | 若い個体。成魚はカニの 7 倍近くになり水槽に収まりにくい |
| シマドジョウ | 90 mm | 8〜10 cm | 種群として扱う（*Cobitis biwae* 種群） |
| ドンコ | 100 mm | 成魚 15〜20 cm 以上 | 若い個体。待ち伏せの大きさの釣り合いのため |
| ヤマメ（幼魚） | 120 mm | 成魚 20〜30 cm | パーマークの残る幼魚。渓流の水槽に入る大きさ |
| モツゴ | 70 mm | 6〜8 cm | 成魚 |
| クサフグ | 100 mm | 10〜15 cm | 小さめの成魚 |
| ボラ（幼魚） | 80 mm | 成魚 50 cm 以上 | 河口・汽水に群れで入る幼魚（オボコ） |
| ゴンズイ（幼魚） | 70 mm | 成魚 15〜20 cm | 「ゴンズイ玉」を作るのは幼魚 |
| チンアナゴ | 350 mm | 30〜40 cm、砂から出るのは体の一部（[OIST](https://www.eurekalert.org/news-releases/959402?language=japanese)） | 成魚。体の大部分は砂の中（描画も砂の下を切る） |
| キュウセン | 150 mm | 20〜25 cm | 小さめの個体 |

## 4. 習性（種ごとの動き）

泳ぎ・群れ・逃避・採食・休息は既存の `AquaSwim`（`SWIM_STYLE`）と `AquaLife` の共通処理を使い、種ごとの差は `SWIM_STYLE` の値で表した。新しく足した習性も**値で指定する共通の仕組み**にし、種ごとの分岐は作っていない（`bury`・`perch`・`territory`・`puff`・`garden`）。

| 種 | 動き（SWIM_STYLE） | 出会ったときの遊び | 資料 |
|---|---|---|---|
| カワムツ | 中層〜表層。水面に落ちた物をつつく・小さな生き物を追う | 水面の餌に集まる | 表層で落下昆虫を食べる（[Honda 釣魚図鑑](https://www.honda.co.jp/fishing/picture-book/kawamutsu/trap01/)） |
| オイカワ雄 | 速い巡航・流れに向かって定位 | 流れの中で光る婚姻色 | — |
| ヨシノボリ | 底に腹をつける。**石の上に乗る**（`perch`）・**縄張り**（`territory`：同種が近づくと追い払う） | 石の上の個体どうしの追い合い | 腹びれの吸盤で石に付く（[釣り情報](https://www.excite.co.jp/news/article/FishingJapan_009158/)） |
| カマツカ | 底を這う。**驚くと砂に潜る**（`bury` alarm）。カニが体に触れるほど近づくと**砂を巻き上げて飛び出す** | 砂の中から目だけ出す個体を探す | 驚くと砂に潜り目だけを出す（[長野県](https://www.pref.nagano.lg.jp/suisan/joho/sakanatachi/kamatsuka.html)・[神奈川県](https://www.pref.kanagawa.jp/docs/a4y/images/kamatuka.html)） |
| シマドジョウ | 底・夜行性・休むときも驚いたときも砂に潜る | 砂底を掘ると出てくる | （潜砂の程度は未確認） |
| ドンコ | 底・夜行性・物陰で待ち伏せ（ホバー長め）・大きな口で捕る | 岩陰でじっとしている大きな頭 | 岩陰で待ち伏せ（[TSURI HACK](https://tsurihack.com/5815)） |
| ヤマメ幼魚 | 流れに向かって定位・素早い突進・縄張り | 近づくと一瞬で消える | — |
| モツゴ | 中層の群れ | 小さな群れ | — |
| クサフグ | 休むときは砂に潜る。**カニがすぐ近くに来ると膨らむ**（`puff`：膨らむとゆっくりしか泳げない）。挟まれても膨らむ | 挟むと膨らむ | 砂に潜る習性（[山口大学](https://petit.lib.yamaguchi-u.ac.jp/journals/yunoca000044/v/15/i/2/item/6257)・[千葉県](https://www.pref.chiba.lg.jp/shizen/sanbanze/database/seibutsu/kusafugu.html)） |
| ボラ幼魚 | 表層の密な群れ | 水面近くの群れ | — |
| ゴンズイ幼魚 | 底近くの**とても密な群れ**（ゴンズイ玉） | 群れが一つの塊で動く | 毒棘をもつ（[魚津水族館](https://www.uozu-aquarium.jp/research/wp-content/uploads/sites/2/2009toukigonzui.pdf)）。毒は未実装 |
| チンアナゴ | **砂の巣穴から体を出し入れするだけで泳がない**（`garden`）。流れがあれば流れに向かい、ついばむ。カニが近づく・近くの仲間が引っ込むと**一斉に引っ込み**、しばらくして少しずつ出る。夜は巣穴の中。挟んで動かすとそこに巣穴を掘り直す | 近づき方で群れが引っ込む | 近づくと引っ込み、体の一部だけを出す（[OIST](https://www.eurekalert.org/news-releases/959402?language=japanese)） |
| キュウセン | 夜は砂に潜って眠る（`bury` rest・夜は底へ） | 夜に砂の中で見つかる | （夜に砂で眠る：一般的な解説のみ。未確認） |

描画：

- クサフグの膨らみは体の太さ（`girth`）をインスタンスの拡大へ渡す（長さはほぼそのまま）。
- チンアナゴは体の中心を砂の下に置き、砂の上に出ている長さだけを描く（`kvClip`：配布キットの頂点処理の後で、体の軸に沿って頭から測った長さで切る）。水槽の床を突き抜けて見えない。
- 砂に潜った魚は体を砂の中へ下げる。掘り始めは尾を振り、砂を巻き上げる（`AquaStir` の `creatureBurrow`。周りの魚が寄ってくる既存の仕組みにつながる）。

## 5. 登録

- 種：`AquaPopulation` の `FISH_KINDS`（名前・暮らせる水質）。比較用水槽の「小魚の種」（`TANK_FISH`）は**保存番号を変えないよう末尾に足した**（「入れない」は番号 5 のまま。選択肢の表示順だけ最後にした）。
- 寸法：`AquaCreatureSize` の `KIT_FISH_SCALE`。泳ぎ方：`AquaSwim` の `SWIM_STYLE`。
- 生成：`AquaDebug` の `SPAWN_DEFS`（13 種の生成を 1 か所の一覧から作る。タカハヤの専用定義を置き換えた）。生き物検証場と開発用設定ボードの「生成」で使う。
- 登録表：`AquaCreatureRoster` の `CREATURE_ROSTER`（`wave: '2026-12-15'`、状態 `trial`）。標本室（`model-lab.html`）の比較、生き物検証場の一覧、品質一覧（`StudyQuality`）に並ぶ。
- 模型の読み込み：`?kitfish=<id>`（`KIT_FISH_IDS`）。比較用水槽・生き物検証場は、置いた種の模型だけを読む（使わない種は読まない）。

## 6. 確認

ブラウザ（開発サーバー、Browser pane は非表示で描画が 4〜9 fps に落ちた状態）で、`window.__aqua` から状態を読み、カニの位置を動かして確かめた。模擬入力で、実機・スマホでは未確認。

- 型検査（`tsc --noEmit`）：エラーなし。コンソールエラーなし（検証場・標本室）。
- 標本室 `?id=fish1215`：13 種が配布の質感で並ぶ（上の画像）。
- カマツカ：驚かせると休んで砂に潜る（`burrow` 0 → 1、体が砂へ下がる）。カニを体の近くへ置くと砂を巻き上げて飛び出し、逃げる（`burst` 1）。
- チンアナゴ：巣穴から少しずつ出る（`out` 0 → 1、砂の上は約 2.4 wu）。砂の下は描かれず、斜めに立つ細い体として見える。
- クサフグ：膨らむ（太さ 1 → 1.75）、数秒保ってからゆっくり戻る。
- ヨシノボリ 3 匹：縄張りの追い払いが起きる（`chases` 2）。検証場の床は平らなので石に乗る動きは未確認。

確認中に見つけて直したこと：

1. 検証場・開発用の生成で後から出した魚が、読み込んだ配布の模型ではなく旧の小魚の形で描かれていた（描画の束を最初にいた種だけで作っていた）。読み込んだ模型の種はすべて束を作り、後から出す分の余裕（32 匹）も持たせた（`AquariumRenderer`。最初はゴンズイ 6 匹のうち 4 匹しか描かれなかった）。
2. 中層を泳ぐ大きな魚（全長が約 2 wu を超えるカワムツ・オイカワ・ヤマメ・クサフグ・キュウセン）は、生成の高さが検証場の見通しの上限を超え、「見通せる足場が見つかりません」で出せなかった。生成の高さを底から 1 までにした（`AquaDebug`）。
3. 砂に潜った大きな魚は体の中心までの距離で判定していたため、尾の上にカニが乗っても気づかなかった。潜っているときは体の軸（頭から尾）までの距離で判定し、甲の高さぶんを差し引いた。忍び寄れば触れる手前まで近づける。

## 7. 残り・未確認

- 未確認：ゴンズイ玉の見た目、キュウセンの夜の潜砂、ヨシノボリが石に乗る動き、ドンコ・シマドジョウの夜の行動、比較用水槽での 13 種それぞれの見た目（UI からの選択は型と保存番号まで確認）、スマホの負荷（1 種 約 5,000 三角形・画像 512 なのでメダカと同じ水準の見込み）。
- 本編の開発用の生成（DEV → 生成）で、その水槽に模型を読み込んでいない種を出すと旧の小魚の形で描かれる（検証場・比較用水槽では読み込む）。
- 標準の水槽・主水槽には入れていない。正式な生息環境・個体数・置き場所は担当（複数水槽・生態系）とユーザーの配置に任せる。
- 戦闘・捕食の行動（ドンコがカニを狙う、ゴンズイの毒棘など）は担当に任せる。今回は通常の採食（小さな生き物を追う）まで。
- オイカワの雌、ヨシノボリの種の同定、ヤマメ・ボラ・ゴンズイの成魚は配布キットに無い・または大きすぎるため未。
- 次の段階の候補：Objects Kit（CC0）の水草 13 種と苔（透過の葉・揺れの描画経路が要る）、テナガエビの本編の習性、ナマズ・カエル・水生昆虫の旧形の改善（高品質な素材の取得が先）。
