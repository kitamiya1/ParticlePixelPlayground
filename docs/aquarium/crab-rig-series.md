# カニの比較室　招きの改訂と5種の制作記録

最新の[実機レビュー反映・承認区分と保留事項](crab-review.md)を参照。以下の面数・承認状況・動作は各制作時点の記録。

2026-12-14。[標準手順](creature-model-method/making/README.md#静止標本から可動モデルを作る標準手順) ／ [素材台帳](model-ledger.md#カニの素材) ／ [初回の原因調査](crab-tubuca.md)

## 比較のしかた

各リンクは固有動作から始まる。「静止」「歩行」「走行」「小球をつかむ」に切り替え、鋏の構えを有効にして左右の開きも確認する。脚の付け根、左右の鋏を単独で拡大できる。下部の制作工程は正面・背面・腹面のレンダー。骨格図の線は支点の投影で、スキャン自体に骨はない。

| 種・種別の動作 | 比較に使った素材 | 原本 → 減面 → 可動版（三角形） |
|---|---|---:|
| [シオマネキ雄・招き](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=fiddler&rig&action=special) | PR #126 の承認済み43部位 | 920,544 → 31,000 → 31,400 |
| [ガザミ雌・遊泳脚](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=swimmer&rig&action=special) | 既存標本の再分離 | 1,403,482 → 30,999 → 30,348 |
| [モクズガニ雌・左右交互の採餌](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mitten&rig&action=special) | 既存標本の再分離 | 1,273,526 → 31,000 → 31,576 |
| [イワガニ・踏ん張り](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=rock&rig&action=special) | 同種STLの形態照合と実物写真から独自造形 | 17,584 |
| [アカテガニ雌・両鋏の掲上](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=redhand&rig&action=special) | 解析済みS3の再利用 | 478,863 → 31,000 → 31,182 |
| [スベスベマンジュウガニ・鋏をしまう](https://kitamiya1.github.io/ParticlePixelPlayground/crab-lab.html?species=mosaic&rig&action=special) | 実物資料から独自造形 | 17,584 |

今回の5種は依頼時に列挙された種を優先した。旧6種中のイソガニ、トラフカラッパ、カイカムリは変更していない。アカテガニ雄AK-01、サワガニ、本編の標準個体と保存処理は維持した。シオマネキの招き以外の新規動作は種の形態を確認するための試演で、実測した運動周期ではない。

## 招きの動作資料

[台湾の弧邊管招潮蟹の映像](https://www.youtube.com/watch?v=vLpXUl18sHg)をブラウザでコマごとに確認した。0.35秒では既に大鋏を上げ、0.85～1.15秒で指先が上を向く。1.3～1.8秒で顔の前に戻り、2～8秒は低い姿勢。次は8.4～9秒頃に前半身と鋏が上がり始め、9.6～10.2秒で腕を立てて掌を返し、10.4～10.8秒で指先が上がる。11.0秒には下降し、11.3～11.6秒で低い姿勢に戻る。[球磨川河口の雄](https://www.youtube.com/watch?v=aerEh_4x_bk)の0.5～7秒を休止時の鋏の向きの参考にした。[同種の垂直型ウェービングの研究](https://academic.oup.com/jcb/article-abstract/31/3/413/2419286)も参照した。映像は配布物に含めない。

[動作曲線](../../src/aquarium/crabLab/TubucaWave.ts)では開始から約2.5秒かけて頂点へ、約0.5秒で腕を戻し、約3.3秒で姿勢を戻す。周期9.55秒は映像中の2回の頂点間隔からの近似。体を先に上げ、肩・肘を伸ばし、手首を遅らせて最後に短く返す。小鋏は低く保ち、大鋏は持ち上げる間に開きを絞る。体の持ち上げは共通の威嚇姿勢入力、足先は既存の接地解法を使う。利き側は承認済みモデルの右を維持。撮影方向・個体差があるため奥行き、角度、休止時間は推定で、全個体の平均値ではない。

## 種ごとの修正

- **ガザミ**　[実物資料](https://kamo-kurage.jp/shonaizukan/gazami/)。側棘を含む甲幅150 mmを基準とした。側棘と腕が接する領域を高さで分け、右の開いた指と左の閉じた指に異なる境界を引いた。左第4歩脚の薄い遊泳板は同じ指節の外周から欠損を閉じた。歩行は前3対。遊泳板の付け根の往復と先端の返しを分けた。短い支持脚で到達距離を超えたため、比較室の体高と歩幅を縮めた。
- **モクズガニ**　[実物資料](https://ioworld.jp/guide/guide-13223)。甲幅60 mm。毛の輪郭の下にある左右の掌と白い指の方向を測り直し、指先の接触箇所を別々に設定。毛は原写真と表面形状に残す。毛一本ずつのシミュレーションは行わない。
- **アカテガニ**　[実物資料](https://www.ugui-vc.jp/zukan/detail/255/)。甲幅は既存の比較値30 mm。配布元の雄S1は台帳で未取得のため、雌S3を採用。色や左右差はこの雌の写真を優先した。両腕が甲の側面に接する。切断輪全体の平均を肘にすると鋏脚の拡大で付け根が離れたため、親子で共有する辺の位置から再計算した。指の奥行きを含めた斜めの切断面とし、左不動指の細い余分な突起を修正した。
- **イワガニ**　[米国国立公園局の同種資料](https://www.nps.gov/cabr/learn/nature/biomodel-library.htm)のSTLは984,340面、写真なし。向きと甲の比率を比較した。脚の欠損や腹面の台座状の一体化があり、[共同制作の記録](https://www.nps.gov/cabr/blogs/how-to-build-a-better-biomodel.htm)と[利用条件](https://www.nps.gov/aboutus/disclaimer.htm)から個別ファイルの再配布条件を確定できなかった。STLの面は配布に使用せず、[千葉県立中央博物館](https://www.chiba-muse.or.jp/umihaku/shizen/iso/kokakurui/iwagani.htm)を参照し、横すじのある四角い扁平な甲、赤褐色の鋏と脚を造形。甲幅35 mmは同種の最大48 mmを下回る比較用の仮定。姿勢を低くして踏ん張る。
- **スベスベマンジュウガニ**　Sketchfabの同名モデル2件はダウンロード不可で、許諾済み同種原本を確認できなかった。[千葉県立中央博物館](https://www.chiba-muse.or.jp/UMIHAKU/shizen/iso/kokakurui/subesubemanju.htm)と[マリンピア日本海](https://www.marinepia.or.jp/picturebook/invertebrate/entry-11454.html)を参照。甲幅45 mm。盛り上がった楕円の甲、淡色の虫食い状の斑、太い掌と暗い指先を造形。鋏を寄せた状態で静止する間を取った。

独自造形2種は性別を特定せず、成体相当として甲・口器・眼・腹節・歩脚・鋏脚を別に構成した。色と模様は数式で生成。写真をテクスチャとして転載していない。左右の寸法差は作例の個体差で、標本個体の実測値ではない。両種の工程欄には作成した部位と骨格設定後のみを掲載した。

## 再制作

スクリプトは[制作フォルダ](creature-model-method/making/scripts/crabs/)にある。必要環境は[シオマネキと同じ](crab-tubuca.md#再現)。作業フォルダに原本を種ID＋ `.glb` で用意する。ガザミとモクズガニは[旧版と同じ取得先](crab-lab.md#六種の可動標本)、アカテガニは[雌S3](https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-000/0422cebe7a454498b870e3aa83aa5586.glb)。いずれも ffish.asia / floraZia.com、取得版の[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)に従う。画像・メッシュを加工しており、校正物は除外。各段階で出力と Blender-Agent の成功状態を確認する。

```powershell
$s = 'docs/aquarium/creature-model-method/making/scripts/crabs'
$agent = Join-Path $HOME 'Documents/Codex/MCP-Tools/Blender-Agent.ps1'
# $work は今回の試しフォルダの絶対パス。$id は1回につき1種。
$part = Join-Path $work $id
$views = Join-Path $work 'views'
if ($id -in 'rock','mosaic') {
    python -B "$s/reference_plates.py" $part
} else {
    python -B "$s/measured_source.py" $part "$work/$id.glb"
    powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir $part $part lighten
    python -B "$s/measured_source.py" $part light
    python -B "$s/measured_parts.py" $part
    powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir $part $part repair
    python -B "$s/measured_parts.py" $part export
    python -B "$s/measured_source.py" $part final
}
powershell -NoProfile -File $agent run-bg -Factory -Script "$s/fiddler_blender.py" -OutDir "$views/$id" $part rig
python -B "$s/measured_review.py" $work $views $id
```

## 検査

各種のモデルを1体ずつ読み、共通の関節入力で歩行・走行・固有動作・閉鎖を各個体900コマ、60 Hzで検査する。支持脚の目標差、親子の支点差、回転の直交性、閉鎖時の接点差の許容値は各0.00001。遊泳脚は支持脚の目標差のみ除外する。独自造形は甲に複数の閉曲面があり、部位数と連結成分数を区別する。Vite開発サーバーの比較ページで次を実行できる。

```js
const {checkTubuca} = await import('/docs/aquarium/creature-model-method/making/scripts/crabs/check-tubuca.mjs')
for (const id of ['fiddler','swimmer','mitten','rock','redhand','mosaic']) console.log(id,await checkTubuca(id))
```

2026-12-14、Edgeで計5,400コマを検査し全種が許容値内。最大接点差は約8.2×10⁻⁸ wu。幅390 pxのレイアウト、開閉・歩行・固有動作とアカテガニの欠損再生を目視確認した。小球は接触点の目印。物体の実荷重、全姿勢での干渉、実端末の性能、本編の地形への適応は比較室の検査範囲外。
