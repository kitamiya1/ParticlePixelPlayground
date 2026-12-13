# カニの形態比較と制作手順

2026-12-13　基準は main `fbd9ac9`。[スマホでサワガニ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=sawagani) ／ [シオマネキ](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler) ／ [旧台帳](model-ledger.md)

**採否は保留。** 実物を確認し、新旧を並べて正面・背面・側面を切り替える。次に本編ピクセルで歩行と右鋏の動きを見る。左右はカニ基準。ドラッグで回転、倍率で拡大。各種の標準姿勢はページを再読み込みすると戻る。実物タブには野外写真を同じ後処理で表示する。右欄または下欄は常に通常の写真。写真とモデルは別個体で、撮影角度と倍率は一致しない。

## 基準標本

甲幅は鋏・歩脚を含めず左右の側縁間で測る。モデルでは両種とも 0.58 wu。寸法は既存の [AquaCreatureSize](../../src/aquarium/AquaCreatureSize.ts) を参照する。比較時は同じ甲幅で表示。本編で実寸にする場合は 25 mm を 0.58 wu として 35 mm に倍率 1.4 を一度だけ適用する。

- **サワガニ Geothelphusa dehaani**　[国交省](https://www.qsr.mlit.go.jp/chikugo/siryo/02-kawa/01_chikugo/teisei/sawagani.html)と[名古屋市](https://www.city.nagoya.jp/_res/projects/default_project/_page_/001/033/467/rdb2025_doubutsu_n.pdf#page=414)。渓流の雄、甲幅25 mm、甲長約20 mm。赤褐色系を選択。高い丸甲、くぼんだ眼窩、短い眼柄、甲溝、橙色の腕節、淡色の湾曲指、長い歩脚を作った。右大鋏。地域色と左右差の全体は表さない。
- **シオマネキ Tubuca arcuata**　[福岡県の雄の計測例](https://www.fihes.pref.fukuoka.jp/~kankyouseibutsu/rdb/rdb2001/17tansui.pdf#page=3)は甲幅35.2 mm、甲長21.2 mm。[愛媛県](https://www.pref.ehime.jp/reddatabook2014/detail/08_03_003570_2.html)・[三重県](https://www.pref.mie.lg.jp/common/content/000967930.pdf#page=1)も参照。干潟の雄、台帳に合わせ甲幅35 mm。前縁の張った台形、斑紋、高い眼柄、扁平な長節、朱赤の顆粒を持つ大鋏と細い採餌用の小鋏。台帳と同じ右大鋏にした。写真は左大鋏。腕振りは可動確認用で求愛動作の実測ではない。
- 甲長以外の各節の比率・色は目視近似。脚先の太さ、眼柄、鋏の歯は縮小表示で判別できるよう強調。歩脚は長節とその先の2剛体で、腕節・前節・指節間は造形上の節。眼柄は現状固定。雌、幼体、脱皮直後の色、左右反転個体は別の承認対象。

写真は Wikimedia Commons の配布縮小版。サワガニ [Alpsdake](https://commons.wikimedia.org/wiki/File:Geothelphusa_dehaani_(male).jpg) 184,387 B、シオマネキ [林孫鋒](https://commons.wikimedia.org/wiki/File:Tubuca_arcuata.jpg) 208,281 B。両方とも [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。JPEG は配布時のまま、表示時に拡縮し、ピクセル表示は減色等を施す。加工写真にも同じ条件を適用。3D形状に写真を貼り付けていない。

## 配布モデルの確認

いずれも ffish.asia / floraZia.com の [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 表示を確認。改変・商用利用可、表示義務なし。写真の条件は別。3D配布物をアプリやページには同梱しない。

| 資料 | 三角形 / 頂点 | 配布内容・検証範囲 |
| --- | ---: | --- |
| [サワガニ雄・高密度](https://sketchfab.com/3d-models/cc0-japanese-freshwater-crab-aaee9bc9d2d94b06aea231c42d8abd16) | 384,909 / 192,690 | 配布目録は Q12167-1-1_SCALED.gltf 28,536,234 B、Image_0_0.jpeg 314,392 B と Q12167-1-1_1.jpeg 37,219,734 B。最大 8016²。2材質、リグなし、動き0。変換GLBは4K 26MB / 1K 17MB |
| [サワガニ雄・可動](https://sketchfab.com/3d-models/cc0-japanese-freshwater-crab-35559c2236d04c1a80ccbe08cae863c6) | 12,774 / 6,387 | 目録は QS1726-E4-W01-1-1_animation.glb 2,181,248 B と texture2048_0.jpeg 3,207,441 B。1材質、リグあり、動き1。変換GLBは2K 3MB / 1K 2MB |
| [シオマネキ雄](https://sketchfab.com/3d-models/cc0-bowed-fiddler-crab-t-arcuata-290ed6a2d8b74bf491662aad3ecb0465) | 920,556 / 約615千 | [Objaverse の同一IDのGLB](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-045/290ed6a2d8b74bf491662aad3ecb0465.glb) を実解析。44,414,092 B、21ノード、16メッシュ、3材質、スキン0、動き0。1024² JPEG 3枚で計2,366,942 B。KHR_materials_unlit。複数のメッシュで座標範囲がほぼ重なり、分割数を部位数とは見なせない |

サワガニ2件は公式配布画面、公開ファイル目録、APIで確認。非認証のダウンロードAPIは401。保存場所を指定できないブラウザの既定保存先を使わず、GLB内部のボーン名、ウェイト、実際の開閉可否は未確認。元ファイルの目録と変換版GLBは異なる。シオマネキ解析対象の SHA-256 は `db24948874ceca6ce712bca01a00575831d877583657a6054f5fb17fe6d40b9e`。版ごとに再確認する。

次候補は同作者の [ガザミ](https://sketchfab.com/3d-models/cc0-swimming-crab-p-trituberculatus-dccae23666244795b75254b8152886cd)（約519千面、遊泳脚）、[ケフサイソガニ雄](https://sketchfab.com/3d-models/cc0-pacific-shore-crab-3683ade57a564d96b2368da713fec213)と[雌](https://sketchfab.com/3d-models/cc0-pacific-shore-crab-843a0f7b72424db282b92e112be6bdd0)（毛束と性差）、[左大鋏のサワガニ](https://sketchfab.com/3d-models/cc0-japanese-freshwater-crab-a231ecb490604b7a94d4a185ef3f08db)。CC0掲載候補、内部未解析。追加検索の [Food Shellfish Kit](https://3d.freegameui.net/models/food-shellfish-kit) は種同定と計測根拠が不足し不採用。

## 制作から承認まで

1. 分類群、和名と学名、計測部位、雌雄、成長段階、左右差、利用条件を記録する。まず正面・背面・側面の輪郭、眼間、鋏の支点、各脚の接地点を甲幅比で並べる。データがない数値を実測と混ぜない。
2. 旧 [StudyCrabs](../../src/aquarium/StudyCrabs.ts) は共通のサワガニ SDF に付属部と寸法を加える方式。新作は [Carapace](../../src/aquarium/crabLab/Carapace.ts) の種別半輪郭と背側断面、[Anatomy](../../src/aquarium/crabLab/Anatomy.ts) の脚・腕・掌・指の断面を独立に作る。[Surface](../../src/aquarium/crabLab/Surface.ts) で三角形化し、頂点色と法線を持つ TriMesh にまとめる。細い指のために全身の SDF 格子を細かくする費用を避けられる。先端や鋏の歯はシルエットに残し、細かな色むらを頂点色で表す。
3. GLBを使う場合は姿勢を固定し、甲の実幅と前方を正規化。台座を除き、甲と腹、左右の顎脚、各腕、掌＋不動指、可動指、歩脚の長節と先を関節で切る。隠れた接合面を閉じ、軸と噛み合わせを先に合わせる。輪郭と接触点を保護して部位別に再メッシュし、陰影を除いた色を転写。頂点色で読めない模様だけ小さなアトラスを試す。512² RGBA8 はミップなしで1 MiB。現行 TriMesh はUVを持たないので画像を採る時は描画側の変更も評価する。
4. +X は本人の左、+Z は前。胴0、左腕・掌・指1–3、右4–6、左右4対の脚7–22、顎脚23–24。各頂点を1本だけに所属させ、隣の骨に跨る三角形を作らない。甲や脚と異なる固有器官は部品と可動域を個別設計する。眼柄を可動化する時は25本固定の描画・残骸形式を先に版管理する。
5. 姿勢は CrabController と CrabRig。左右の grip と gripL、腕振りは armAim と手首の傾きを使用。成長で crabBodyMesh と bodyClawShape を対で更新し、非対称な指の支点・到達長は側別に再計算する。Limbs、limbMask、regenerate を通す。今回の展示には物を掴む判定、地形付き足運び、脱皮時間・栄養・抜け殻保存は含まない。
6. [形状検査](tools/crab_anatomy_test.js) を Vite 上で実行。全25骨、面の両向きの辺、有限値、関節境界、甲幅、指の到達長、脚先、全欠損・再生を標準と成長例で確認。掌が急に細くなる部位では進行方向に追従する断面が折り返したので平行断面にした。開閉だけでなく正面・側面・背面・背後、歩行と抱え込み、通常とピクセルでの識別を目視する。
7. 承認後はサワガニ科、スナガニ科を起点にワタリガニ科の遊泳脚、カラッパ科の盾状の鋏、カイカムリ科の背負い脚、クモガニ類の長脚、オウギガニ類の重い掌、イワガニ類の平たい甲など運動器の違いで順に試す。分類の全網羅や一括置換は未実施。種・性別・利き側・器官・計測根拠・試験結果を台帳に追記し、承認単位を種ごとにする。

## 本編接続前の条件

- [育成](../../src/aquarium/AquaCrabBody.ts) の倍率は種の標準形からの差に使う。旧標本のシオマネキは小鋏0.56、大鋏1.85、歩脚厚0.74で、保存時の許容範囲は鋏0.75–1.35、歩脚厚1–1.28。このまま保存用の値にすると丸められる。新作は左右それぞれの原寸を持つ。全身倍率は scaleCrabShape が側別 claws を拡縮しない点にも注意し、実寸化前に左右の到達長を検証する。
- [遺伝](../../src/aquarium/AquaGenetics.ts) の conceive は寸法、色、模様、形質を渡す。種の組み合わせと器官選択は未定義。異種間繁殖をゲーム上で許す場合は、互換性のある接合規格ごとに甲と眼、左右の腕と指、脚列をひとまとまりで選び、連続量だけを親の標準比から補間する。左大鋏と右大鋏の組合せで巨大な鋏が二つ生じないかを検査する。現実の交雑可能性を示すものではない。
- 新しい種IDと形状版は個体・卵・抜け殻・残骸へ一緒に引き継ぐ設計が必要。未指定の既存セーブは旧形のまま読み、既存種を上書きしない。物理統合時は左右の実接触、重量、障害物、支持脚、出現と復元の空間、再生後の衝突を同じ倍率で検証してから本編登録する。

## 費用と再現

| 雄1体 | 旧 三角形 | 新 三角形 | 新 頂点 | 配列容量 旧 → 新 | モデル画像 |
| --- | ---: | ---: | ---: | ---: | ---: |
| サワガニ | 29,724 | 14,148 | 7,220 | 785 → 377 KiB | 0 B |
| シオマネキ | 31,396 | 17,496 | 9,074 | 829 → 471 KiB | 0 B |

配列は位置・法線・色・補助・骨・索引の byteLength 合計。写真、共有パレット、画面バッファ、GPU実メモリは別。デスクトップ Chromium で幅390×844、描画362×300、歩行時に各条件6フレーム準備後24間隔を測定。新旧・2種・通常とピクセルの8条件とも約75 fps、中央値13.3～13.4 ms。画面更新周期付近で差は判別できない。スマホ実機や水槽全体の速度は未計測。1体1描画、背景込み2回、ピクセルはさらに後処理と拡大の計4回。新旧同時は3回と5回。標本用の共通照明に本編 PixelPipeline の aquarium55、輪郭0.75、ディザ0.4を適用。水槽内の照明・水面・屈折までは再現しない。

既存依存で `npm run dev` を起動し、`crab-lab.html` のコンソールで次を実行する。通常の型検査は `tsc --noEmit`。ブラウザ版だけの入口で、アプリ版には含めない。

```js
(await import('/docs/aquarium/tools/crab_anatomy_test.js')).checkAnatomy()
```
