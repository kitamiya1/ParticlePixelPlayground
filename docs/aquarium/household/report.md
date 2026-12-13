# 水換え中の二つの淡水槽

[主槽の底から探索](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household) ／ [床から帰る](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household&start=floor) ／ [ホースから開始](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?trial=household&start=hose) ／ [配置 JSON](placement.json)

![フィールドエディターで見たLDK。右に主槽、中央奥に白い棚、手前に三段収納、左に比較槽。](overview.jpg)

## 試し方

- **橙のマットから白い棚へ**　主槽の砂地で前進（W）。マットに向けて押し続けると脚が掛かる。途中で離して一息つける。E または Q で届く面に鋏を掛け、離して先へ進む。天板の先に青緑のマットが見えたら、縁を越えて隣の淡水槽へ。
- **比較槽の寄り道**　照明の下を抜けると素焼きのエビ筒がある。上の細い筒は内径26 mm、下の二本は44 mm。初期の衝突球の直径は約21 mm、脱皮3回相当では約29 mmになる。水中ではスペース長押しで泳ぎ、上段の口の高さに合わせる。
- **違う道で帰る**　比較槽の底から網目のある吸い口に乗り、蛇腹を伝って木の天板へ。魚網の脇のリングろ材を挟んだり、開いた引き出しの布の陰に降りたりできる。手押し球の先は主槽に続く。細いホースではドラッグで向きを合わせ、必要なら歩きに戻す。広いろ過マットも往復できる。
- **床から主槽へ**　白い棚と架台の間に入り、棚の側板に向けて押し続ける。床開始の向きなら W で天板、A で橙の端と同じ列、S で主槽へ。登りすぎたら入力を離し、マウスで見回せる。ジャンプは壁から離れる操作。
- **家具を比べる**　[外部の食器棚と既存の三段収納](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=household&id=home:cupboard&pair=home:drawers&open=60&grip=1) ／ [外部の三段棚と既存の道具箱](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=household&id=home:openShelf&pair=home:serviceBox&open=70) ／ [中央の引き出し](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html?set=household&id=home:cupboardTray&pair=home:drawers&open=80)。標本室の「水換えと家具」は24標本。同じ縮尺、開度、把持点の表示を切り替えられる。

DEV → フィールド → 水換え用品で開度を調整し「反映してプレイ」。開度は組み立て時に決まり、プレイ中に重い家具を鋏で開ける機能はない。予備のリングろ材は可動剛体。試作はメモリに保存し、配置の下書きはタブ内だけに保持する。通常セーブ・通常配置は変更しない。

## 配置の考え方

[住戸図](../apartment/report.md)の2012年頃の3LDK。飼い主が水換えを中断し、洗ったろ過マットを水槽の縁に掛けた。外側の端は水滴を受ける収納の上、内側は元の水槽に垂らす。手前の引き出しは食卓側、奥のカラーボックスはベランダ側から使う。左壁のソファ位置は試作のみ腰高の食器棚に入れ替えた。床の本とバケツを収納の外へ移し、枝分かれの流木と水草を水換えの作業範囲からよけた。標準の立て掛け板は使わない。

[食器棚の配置](cupboard.jpg) ／ [マットを登る視点](climb.jpg)

1 m = 23.2 wu。比較槽は内幅600、奥行350、高さ約310 mm、底板は床上約616 mm。二槽の水面差は約45 mm。幅550、奥行410、高さ805 mmの三段収納の上段は273 mmの64%を引き出した。幅440 mmの道具箱は左開き96°の78%。仮設ホースの通水・水質混合は未実装。既存のオーバーフロー系統は維持。編集で水槽や収納を動かしたらマット、ホース、小物も調整する。

## 素材の出典

[素材台帳](../model-ledger.md#家具生活用品設備)の2キットを `npx -y freegame3d@1 download model/room-open-shelf-kit model/room-cupboard-kit --format glb --out <取得先> --json` で取得。どちらも CC0 1.0、商用可・表記不要。Free Game 3D Assets には生成AI使用素材が含まれる。販売・公開時は各プラットフォームの規約に従って申告する。

[変換スクリプト](../tools/bake_household.py)をリポジトリ直下で `python docs/aquarium/tools/bake_household.py <取得先>` と実行する（NumPy・Pillow）。原本のハッシュを照合し、GLBのメートル単位をmmにする。選んだ家具の全三角形、面取り、法線、部品名を保持し、位置を0.1 mm刻みに量子化。元の色画像は棚が3色、食器棚が6色。UVで色と遮蔽を頂点へ焼いて共通のピクセル描画へ渡す。材質ごとの粗さと金属度は再現しない。配布物は `OSV.bin` 11,230 B、`CBW.bin` 27,202 B。衝突は板単位の箱で近似し、把手や中空部は分ける。

| 標本 ID（home: 以下） | 構造と寸法の根拠 |
| --- | --- |
| mainMat / rinseMat | 清掃時の独自寸法。幅132、厚さ18 mm。端の潰れ方と折れ目を連続した断面で表現。 |
| shrimpTubes | 素焼きのエビ用隠れ家を想定した独自寸法。長さ128 mm、肉厚5 mm。 |
| serviceTank | 比較槽のガラス、天板、脚、枠、照明の部品を共用。標本はガラス上端と水位線を表示。 |
| siphon | [ジェックスの水換え用品解説](https://www.gex-fp.co.jp/fish/blog/qa/vol-19-1/)を参照。蛇腹の外径32 mmと手押し球はこの試作用の設計値。比較槽側は底に沿う扁平な吸い口を付けた。スリットは着色で示し、内部は通れない。 |
| landingNet | [魚にやさしいネット S](https://product.gex-fp.co.jp/fish/?cid=358&m=ProductList)の幅100、全長330 mmを参考に、平たく置いた網、柄の二本芯、吊り輪を作った。既存の深い魚網と比較できる。 |
| canister | [メガパワー6090](https://product.gex-fp.co.jp/fish/index.php?cid=342&id=253&m=ProductListDetail)の吸送水の区別とろ材を参考にした独自の整備見本。本体外径166 mm、三段かご、ヘッドの取り外し量145 mmは模型用。標本室のみ。 |
| serviceBox / spareRing | 独自寸法のすのこ扉と中棚。ろ材は既存の bioRings と同じ外径・高さ16 mm、内径8 mmの一個。 |
| drawers / bucket / food | [既存台帳](../model-ledger.md#室内の道具と家具追加17点)の三段収納・バケツ・餌の容器を彩色、接触形状とともに再利用。 |

## ブラウザ検証

[試走検査](../tools/household_trial_test.js)は Vite の標準試作で実行。各行程の開始時にだけ独立したカニを置き、接地 IK と支持脚の結果を毎フレーム渡す。途中の座標変更やジャンプは使わない。通常の保存領域を変えないこと、12件の登録と描画、扉と引き出しの開閉判定、ガラスと棚板の把持可否、ろ材の持ち上げ、筒の内径を検査する。

- マット経由で主槽から比較槽水中へ進み、主槽水中へ帰還。初期と脱皮3回相当の形状で確認。後者は形状倍率の比較で、成長サイクルや能力獲得の通し試験は含まない。
- ホース往復と、床 → 棚の側面 → 天板 → 橙のマット → 主槽の復帰を確認。
- Headless Edge の実ゲームにも Playwright から通常のキー入力を送った。W で登り、停止して E でマットを把持、離して Shift＋W で比較槽へ進む。A で吸い口の列へ移り Shift＋S で主槽へ戻る。床開始では登攀中の停止と視点、天板での方向転換を確認。人手の試遊、スマートフォン実機、編集後の全経路は未確認。

旧試作では開始時から吸い口に乗り、固定方向の前後入力だけで往復を検査していた。通常歩行は前脚で次の面を探すため、検査にも同じ足場の判定を追加した。外接箱の縁で大きな個体が止まる問題は、箱を候補の絞り込みだけに使って修正。登攀時に台の下面に残るカメラは、補間による遮蔽を判定して見通せる視点を優先する。細い蛇腹では進む方向によって滑落する余地がある。
