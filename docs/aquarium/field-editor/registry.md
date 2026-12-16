# フィールドの物の共通登録（新しい物の足し方）— 2026-12-04

フィールドエディター（[report.md](report.md)）で扱う物は、**作る側が 1 回だけ登録**し、エディターはその登録だけを読む。
新しい物を足すときに、エディター本体（`AquaFieldEditor.ts`）・保存の形式・専用の UI を変えない。

2026-12-14 更新。編集中は変更 ID の形と登攀面を差し替えます。属性で形の変わる置き物は `variant` で同じ定義を評価します。非表示は `a.fieldVisible=false` で描画・接触を止め、一覧と属性は保持します。[端末保存・正式公開の手順](report.md)を参照してください。下記の日付つき手順は導入時の記録です。

## まず選ぶ：どの道で足すか

| 足す物 | やること | 変えるファイル |
| --- | --- | --- |
| **新しい置き物（距離関数で形を書ける静的な物）** | `defineFieldProp({...})` を 1 回呼ぶ。描画（三角形）・当たり判定・編集・JSON は自動 | `src/aquarium/AquaFieldProps.ts`（または新しいモジュールを作り、`AquaFieldProps.ts` から import） |
| 水槽台・家具・濾過槽の中身の**箱 / 円柱 / 開いた扉 / 立てかけた板** | `AquaStand` の一覧（`opaque` / `cyls` / `oriented` / `tilted`）へ足す（`put(...)`）。名前を `STAND_LABEL` に足す | `src/aquarium/AquariumStand.ts` |
| **岩・流木** | `AquariumWorld` の `rocks` / `woods` へ足す。名前を `ROCK_LABEL` に足す | `src/aquarium/AquariumWorld.ts` |
| **位置を調整値で持つ物・動く物**（設備・生活用品・物理で動く物） | その物のモジュールで `registerField({ adapter: 'live', place, liveBox, sd, ... })`。エサの袋（`AquaEquip.registerField`）と照明（`TankFixtures`）が見本 | その物のモジュールだけ |

どの道でも、ID（`種類:名前`）が付き、一覧・選択・ギズモ・数値・Undo / Redo・JSON・標準へ戻す・反映してプレイが使える。

## 置き物の登録（いちばん簡単な道）

```ts
// src/aquarium/AquaFieldProps.ts
defineFieldProp({
  id: 'prop:mug',               // 安定した ID（変えない。配置データの鍵）
  label: 'マグカップ',
  cat: '置き物',                 // 一覧の分類（省略 = 置き物）
  attrs: [                      // 固有属性：入力欄はエディターが自動で作る
    { key: 'r', label: '半径', kind: 'num', def: 0.5, min: 0.2, max: 1.2, step: 0.01, unit: 'm' },
    { key: 'color', label: '色', kind: 'color', def: 0xe8e2d4 },
  ],
  ops: { rot: [false, true, false], scale: [true, true, true], dup: true, del: true }, // 省略 = 3 軸の移動・回転・拡大・複製・削除
  shape(a) {                    // 標準の座標の形（a(key) = 属性の値。「反映してプレイ」の値）
    const r = a('r') as number, c = [12, -11.4, 21];
    return {
      box: { min: [c[0] - r, c[1] - 0.6, c[2] - r], max: [c[0] + r, c[1] + 0.6, c[2] + r] },
      sd: (x, y, z) => Math.max(Math.hypot(x - c[0], z - c[2]) - r, Math.abs(y - c[1]) - 0.6),
      color: a('color') as number,
      solid: true,              // false = 見た目だけ
    };
  },
});
```

- 見た目は同じ距離関数から `surfaceNets` で作る（`AquariumStandBuild`）ので、**描画と当たり判定は一致**する。
- 見本：`prop:fieldSample`（`?fieldsample=1` のときだけ置くテスト用の置き物。形・大きさ・丸み・色・当たり判定・メモの 6 種類の属性）。
- 実在の物を作るときは [../field-design.md](../field-design.md) の原則（人が置く理由・実物の再現・素材の出典）に従う。

## 登録の項目（`FieldEntry`。`src/aquarium/AquaField.ts`）

| 項目 | 意味 |
| --- | --- |
| `id` / `label` / `kind` / `cat` | 安定した ID・名前・種類・一覧の分類（`FIELD_CATS` の順。無い分類は最後） |
| `adapter` | 扱い方：`static`（距離関数の静的な物。編集中は影、反映で組み立て直し）・`live`（`place` でその場で動かす）・`pipe`（配管の拡張）・`group`（形の無い親） |
| `box` / `pivot` / `sd` | 標準の外接箱・基準点（省略 = 箱の中心）・当たり判定の形（static は標準の座標、live は今の座標）。画面で選ぶときの形にもなる：live は見た目と同じ形を渡す（無ければ外接箱で選ぶ。三角形の範囲を持つ static は描いている三角形で選ぶ） |
| `ops` | `move` / `rot` / `scale`（軸ごと）・`uniformXZ`（円柱）・`dup`・`del` |
| `parent` | 親の ID。通常は親から移動を引き継ぐ。`localToParent` の物は水槽の座標系で組み立て、親の移動を重ねない |
| `attrs` | 固有属性（下の表） |
| `anchors` | 接続位置（標準の座標）。`anchorOf(id, 名前)` / `fieldPoint(id, 点)` で編集後の位置になる（コード・配管・場所の基準点を追従させる） |
| `place` / `liveBox` | live だけ：配置データの変換を当てる・今の外接箱 |
| `note` | エディターに出す補足 |

組み立て側は `applyLayoutTo(一覧, ID, 登録, 変換)` を使うと、登録 → 削除 → 複製 → 変換（親の移動を含む `effXf`）をまとめてかけられる。

## 固有属性（`FieldAttr`）

| 項目 | 意味 |
| --- | --- |
| `key` | 配置データの `objects[id].a[key]` に入る |
| `kind` | `num`（スライダー + 数）・`int`・`bool`（ON/OFF）・`enum`（選択肢 `options`）・`color`・`text`・`vec3`（座標・寸法） |
| `label` / `def` / `min` / `max` / `step` / `unit` / `desc` | 名前・標準値・範囲・刻み・単位・説明 |
| `apply` | `rebuild`（標準。「反映してプレイ」で作る側が `attrOf` で読む）・`live`（変えるとすぐ `set` を呼ぶ） |
| `set` | live の書き込み先 |
| `param` | 開発用設定ボードの調整値の ID（例 `equip.lightColor`）。**名前・範囲・単位・標準値・書き込みはボードの登録から取る**（調整値の登録を再利用。属性ごとの UI・保存を書かない） |

## 配置データ（JSON）

形式は `format: aqua-field`。版 2 では照明本体と支持脚の配置を独立させる。版 1 と旧 `equip` の照明は読み込み時に変換する。

```json
{ "objects": { "prop:fieldSample": { "t": [-2, 0, 0], "a": { "shape": 1, "color": 13647936 } },
               "equip:light": { "t": [0.7, 0, 0], "s": [1.2, 1, 1], "a": { "thick": 0.35 } },
               "group:rack": { "t": [0, 0.5, 0] } } }
```

- 旧形式の `equip`（`lightX` など絶対値）は読み込むと `equip:light` / `equip:bag` の変換へ移す（`FIELD_MIGRATE`）。照明は中心 x・下面 y・幅を変換し、旧来の脚の位置・高さも個別の変換へ移す。旧属性の厚みは本体の y 倍率に変換する。袋は置き場所の差を使う。
- 水槽灯の色・強さ・照射範囲は開発用設定ボードの「調整 → 照明」で編集する。旧配置 JSON の `equip:light.a` にある `color` / `power` / `range` は、その配置でプレイするときの標準値として読み込む。開発用ボードの上書きがあれば優先する。
- トウキョウダルマガエルの出現地点も同じ登録で移動・Y回転・複製・削除できる。大きさ・性別・初期行動を属性に持つ。[カエルの配置](../frog.md)
- アカハライモリの出現地点も共通の複製・削除・移動・Y回転を使う。大きさと初期行動は配置属性で指定する。[アカハライモリの配置](../newt.md)
- 底魚の出現地点は `AquaBottomFish` が `applyLayoutTo` で登録する。XZ・向き・初期行動の属性と複製・削除は既存の配置 JSON に入る。プレイ中の位置は出現地点の安定した ID ごとに保存する。[底魚の配置](../bottom-fish.md)
- ゲームのセーブの版は [セーブの仕様](../save-format.md) を参照。可動の岩・流木は配置 JSON の安定した ID で位置・向き・吸水率を記録する。発泡スチロールは元の配置 ID と破断面を `tanks[id].props` に記録する。

## 特殊な編集を足すとき

基本の編集（移動・回転・拡大・複製・削除・属性・保存）で足りない物だけ、`adapter` を足してエディターに拡張を書く（いまは `pipe`：折れ線の点の追加・削除・内径）。
基本の編集に対応させるためだけの専用 UI・専用の保存形式・エディター内の物ごとの分岐は増やさない。

## 規模・詳細度との関係（2026-12-05）

- 登録した物に、視野外の省略・遠くの粗い段・更新の間引きの専用の処理は要らない（共通の仕組み `AquaScale.ts`。[scale-perf/report.md](../scale-perf/report.md) 7 章）。
  岩・流木・水槽台・置き物は区画で、インスタンスの物は束ごと、ほかのカニはボーンのメッシュごとに扱う。
- 粗い段は**描画だけ**。当たり判定・エディターの選択・JSON・保存は元の形のまま。エディターを開いている間は最も細かい段に固定し、区画を使わず元のメッシュを描く。
- 新しい種類の静的な大きなメッシュ・インスタンス・ボーンの物・動く生き物を作るときだけ、報告 7 章の入口（`MeshCells`・`creatureMesh`・`addBonedMesh`・`SimClock`）を使う。

## 砂・水流・砂煙りとの関係（2026-12-04）

- 通常の砂の流れ（[sand-flow-stir/report.md](../sand-flow-stir/report.md)）は当たり判定の形だけを読むので、登録した物に砂の専用の処理は要らない（上面が平らなら砂が積もり、側面・傾いた面からは落ちる）。
- 置き物が動く・落ちる・引きずられると、まわりの通常の砂を調べ直し（支えを失えば落ちる）、底質があれば砂煙り（`objectDrop`・`objectDrag`）が出る。
- 水を動かす設備（エアレーション・吐出口など）は、登録とは別に `setCurrent`（`AquaCurrent.ts`）で流れを出す。
- エアレーション（`AquaAir.registerField`）：`equip:airPump`（移動・向き y）・`equip:airStone`（置き場所 x, z・向き y）・`equip:airCup1`〜`4`（ガラスに沿った x, y）を live で登録した。
  [チューブ・電源コード](../flexible.md)の初期経路は登録した位置から引き直す。物性は共通属性に、変形は通常セーブの任意項目に記録する。[aeration/report.md](../aeration/report.md) 6 章。


## 登攀と天井歩行の許可範囲

- 接触形状のある static / live に `climbMode`（0 または省略で従来、1 で範囲内のみ、2 で禁止）、`climbAngle`（上向き面 0°、壁 90°、真下向き 180°）を共通で付ける。明示許可では 90° を超える面に `ceilingWalk` も必要。最大角度との両方を満たす面だけを使う。禁止でも通常の床への接地と物理衝突は残る。
- 棚の下半分の壁まで許可する場合の `a` は `{"climbMode":1,"climbAngle":90,"ceilingMax":[1,0.5,1]}`。緑の枠は接触点を絞る領域で、空洞や枠自体は登れない。物理で動く物は元の姿勢に戻した点で判定する。
- `catalogOnly` の原型は未配置。新規配置を押すと `clones` に一件追加する。`FieldPropDef.shape` は複製ごとの属性で実行し、その個体の描画と判定に共用する。
- 旧 JSON で `climbMode` がない場合、従来どおり次の範囲設定を天井許可に使う。

形を持つ静的な物と設備の共通属性「天井歩行を許可」は標準で OFF。底床・掘ったトンネルは「地形 → 水槽の底床・掘った穴」で設定する。許可範囲の始点と終点は外接箱に対する XYZ 比（0～1）。全体なら始点 [0, 0, 0]、終点 [1, 1, 1]。静的な物は向き・大きさを変えても同じ部分に対応し、姿勢を持つ照明はローカル座標、その他の live は現在の外接箱を使う。実際にカニが接触できる表面で有効になる。

例として、洞窟の X 方向の前半だけ許可する場合は、フィールド JSON の `objects["rock:cave"].a` を `{"ceilingWalk":true,"ceilingMax":[0.5,1,1]}` とする。「反映してプレイ」で変更を確認できる。省略時は従来の配置 JSON をそのまま読み込める。


## 岩・流木の物理（2026-12-07）

岩・流木の共通属性に「固定する」「質量」「全没時の浮力 / 自重」「吸水時の浮力の減少」「初期吸水率」「摩擦係数」がある。
「反映してプレイ」で組み立て直すと、可動の物は `AquaFieldBodies` から `PropSystem` に登録される。通常のフィールドの固定物は区画メッシュと静的SDFを使い、可動物には専用の描画範囲と、姿勢を逆変換して読む同じSDFが付く。

新しい形を可動にするときは、共通のフィールド ID、外接箱、SDF と物性を渡す。剛体の接触・把持・休止・支持の再判定には `PropSystem.addFieldBody` を使い、形と姿勢は描画や付着物にも共有する。

発泡スチロールは `AquaFoam` で初期の板を登録し、共通の移動・回転・拡大や固有属性を使う。「反映してプレイ」で形や個別の物性を適用する。破片はプレイ中の状態として保存する。[発泡スチロールの報告](../foam/report.md)

## 水槽

水槽は共通の配置図と固有属性を使う。比較用水槽は「新規配置」で初期属性の水槽を追加し、「複製」で選択中の属性を引き継ぐ。幅・奥行き・高さは内寸。水位と底床厚は底板から測る。比較用水槽の削除・移動・回転・属性の変更は「反映してプレイ」で当たり判定と生態系に反映される。メイン水槽の内寸は既存の地形を収められる範囲で指定する。

### 飼育環境とカニの配置（2026-12-15）

[水槽めぐり](../habitats.md)で追加。別の水槽の属性で、名前、陸上ケース、温度、底質、植生、ミスジマイマイ、貝殻を選ぶ。カニは1槽3か所まで。住みかは X・Z が槽内の中心0から壁±1までの比、Y は底床からの高さ。体の中心や底床に他の物がある場合は近くの空きを探す。水深・水質・底質・温度が合わない種は条件を「水槽」に表示する。種と住みかの指定が同じでも複製した水槽は別の個体を持つ。JSON 例は `src/aquarium/HabitatPlan.ts` の配置をエディターから書き出せる。主水槽の「飼育環境」は水質の指定に戻した。

## 標本を配置する

[材質保持版の制作手順](../quality.md)。対象の家具は通常の `defineFieldProp` に `model` を添える。固定でも個別の `body:` 描画範囲に分け、元の頂点色を編集中・読込中・遠景で使う。物理は従来どおり `physics` があるときだけ有効。配置行列、元の配置原点、mm倍率、可動部の順で描画する。位置・保存・開度の定義は複製しない。

[住戸の素材台帳](../model-ledger.md#現代の住戸の追加素材)を確認する。`StudyHousehold` の行に登録した模型は `StudyCatalog.placeableStudies` → `HouseholdTrial.registerHousehold` → `defineFieldProp` を通る。板は底面基準、曲面は中心基準で単位は mm。既存のワールド単位の造形を流用するときは、格子を切る前にワールド単位に変換し、出力頂点だけ mm に戻す。関節は `opening` を反映して描画・当たり・接続点 `grip` に同じ変換を適用する。実際の把持は共通の接触面判定に従う。

小物のうち質量を設定したものだけ「固定する」を解除できる。反映後は既存の剛体・把持を利用する。動く状態では静止時と登攀・支持の条件が異なる。関節のある固定模型では「取っ手の抵抗」「手を離すと閉じる」も設定できる。プレイ中の可動部は把持・描画・接触・登攀範囲が連動する。照明・流れ・水域は既存の機能付き設備を使う。

実物スキャンの物（2026-12-15。[自然物 12 点](../nature-scans/report.md)・[配置素材 50 点](../prop-scans/report.md)）は `StudyNature.scanned(id)` で形を組み、行は `StudyScanProps` のように `HouseholdRow` で足す。当たりは焼き込んだ距離の格子（`ScanMesh.gridSdf`、中空の物は壁の厚みだけ）を使い、材質・質量・浮力・摩擦は表 `SCAN_PROPS` に書けば `HouseholdTrial` の既定値へ入る。物ごとの分岐は足さない。

[道具の試し場と接続例](../workshop.md)は `aquarium.html?trial=workshop`。ひもの接続先を `prop:trial-serviceBox#grip` にすると、取っ手に追従し、ひもを張ると扉を引ける。軟質ホースの片端を `pipe:ret#outlet` にすると給水管の流れをホースの先に移す。

## 比較用の配置

ブラウザの `aquarium.html?trial=household` は [水換え中の二槽](../household/report.md) を開く。標本の細い部品・複数色を使う場合は `FieldPropShape.draw` で同じ部品から描画する。可動物は `draw` に加えて `physics` を渡すと静的な描画と衝突から外れ、`addFieldBodies` で登録される。扉と上段の `opening` は 0～100 % の初期値。「反映してプレイ」後は鋏で動かせる。

ブラウザの `aquarium.html?trial=desk` では [AquaFieldTrial](../../../src/aquarium/AquaFieldTrial.ts) が家具の登録に続いて `prop:trial-*` を追加する。机上では小物の SDF を一色の静的な接触形状にまとめる。標本室の塗り分けと実寸形状は [StudyObjects](../../../src/aquarium/StudyObjects.ts) を参照。比較槽の `trial=tide` と `trial=reef` は既存の `tank:comparison` の属性だけを変える。すべて DEV のフィールドから編集、JSON 書き出しが可能。下書きはコース別にそのタブの sessionStorage に保持。「標準へ戻す」はコースの初期値に戻る。通常セーブに取り込む機能はない。

## 遊泳比較

標本室の「比較水槽で泳ぎを見る」は `aquarium.html?trial=shoal&water=fresh&fish=home:guppy` のように本編候補の ID と水域を渡す。水域ごとに比較レイアウトの下書きを分ける。既存の `tank:comparison` と `AquaLife` の配置枠を使い、その槽に限って指定の一種を表示する。魚の指定は URL のみ。配置 JSON に新しい物を固定しない。

- 通常プレイ・PC内・複製槽・飼育比較へ候補魚は持ち込まない。比較元の水域または編集後の飼育環境に一致しない場合は空槽。代表長から算出した余白を幅・奥行き・水深で確保できない場合も空槽。
- 比較用水槽（と複製）の属性「小魚の種」（2026-12-15）は遊泳比較とは別。承認済みの配布キットの 4 種（グッピー・カージナルテトラ・カクレクマノミ・マハゼ）を数・泳ぐ高さを決めて入れ、配置 JSON の属性 `fish`（`AquaPopulation.TANK_FISH` の番号）に残る。0 は従来どおり。[記録](../nature-scans/report.md#4-比較用水槽の小魚の種)
- 観察魚の登録は標本の `school`、寸法は `STUDY_SCALE`。尾柄の基準点をそろえた二つのボーンが必要。形状の生成と描画は比較槽に限る。標本番号は並びで変わるので、記録には文字列 ID を使う。

## 取り込み素材

取り込み素材の配置は [素材ライブラリ](media.md) を参照。`prop:media` の原型を `defineFieldProp`、貼り付けを `registerStudioTool` から登録。既存の物の `a.picture0` から `a.picture5` に面ごとのハッシュ参照と表示設定を保持する。独自の位置や履歴は持たない。

## 柔軟物

[柔軟物の配置・設定](../flexible.md)。原型は `AquaFlexField.registerFlex` で登録する。追加した物の ID は `flex:材質名~番号` で、属性・初期位置は通常の `clones` を使う。ろ材・座面の軟らかい部分とエサ袋には既存 ID のまま硬さ・弾性・復元速度を追加した。

## 水草の配置

[Objects Kit の13点](../kit-plants/report.md)は KitPlants.registerKitPlants で分類「水草」に登録する。plant:kit-品種ID が未配置の原型。複製ごとの株元を基準に移動・回転・倍率と snap（下の面に植える）を保存する。noContact で硬い静的な壁を作らず、プレイ中の接触と把持は PlantField に渡す。
