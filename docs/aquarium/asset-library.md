# 制作資産の保管と再利用

[公開分の容量と検索](https://kitamiya1.github.io/ParticlePixelPlayground/asset-library.html) ／ [標本室](https://kitamiya1.github.io/ParticlePixelPlayground/atlas.html) ／ [素材台帳](model-ledger.md) ／ [音響台帳](audio/README.md)

## 何をどこに記録するか

|正本|役割|
|---|---|
|素材台帳・各制作記録|作者、取得 URL、取得版の条件、用途、加工、根拠、ゲームへの採否。実物・取得・許諾・造形・ゲーム適用を区別する|
|標本室の StudyQuality、StudyCatalog、fieldInventory、AquaCreatureRoster|物・生き物・手続き生成の ID、品質、使用場所。手続き生成物はコードと入力を保存し、同じファイルを品目ごとに数えない|
|home/kits.json、scan_specs.json、bake_scans.py、audio/catalog.json と releases.json|原本からの切り出し、対応する部品・スキャン ID、音の用途、加工元、seed、承認・暫定状態|
|非公開の保管庫|実ファイル、元の位置、SHA-256、取得版別の補足、照合記録。生成した索引を直接編集しない|

公開一覧はブラウザビルド時の Git HEAD のみ。開発時も追跡前のファイルは出ない。Python 3.12 以上と Git を使用。公開ページはゲーム内の通信量やインストール容量を表さない。原本の有無や保管状況を公開ページから推測しない。

## 新しい素材を扱うとき

1. 既存の ID と版を検索する。元のフォルダ構成を保ち、取得物・加工途中・手続き生成入力・実行条件・作者表示・契約の証拠を確保する。鍵・トークン・ブラウザプロファイル・依存環境は入れない。音源は加工前 WAV、条件 JSON、加工版を区別する。
2. 一時出力と分けた専用フォルダを使う。既に試験回にある時は自分の登録に対して `python -I -X utf8 $gc keep <ID>` を先に行う。未登録の過去分を登録し直さない。他担当の回や共有環境を解放しない。元の位置を変えず、保管後も自動削除しない。
3. 公開できる事実は既存の台帳に一度だけ書く。配布ページと取得物に差があれば取得版を区別する。例として、旧記録で CC0 とされたシオマネキの取得 GLB は CC BY 4.0。[取得版と加工](crab-tubuca.md) を参照。参照用写真と派生物にも同じ条件を機械的に当てはめない。
4. Git から独立した許可済みの保管先を優先する。プロジェクト内では元の作業場直下の `原本素材_backup_local/vault` のみを使える。Git 除外とゴミ箱係の保護名に該当する。開発サーバー以外でも親フォルダをファイル共有しない。作業場の削除・初期化・無視ファイルの掃除より前に保管庫を確認する。
5. 登録用 JSON を非公開の場所に新規作成する。フォルダまたは単独ファイルを明示する。新しい版には新しい別名を使う。登録元は公開ツリー外に置き、保管庫の中身を再登録しない。

```json
{
  "sources": {
    "rock-v1": {
      "path": "D:/素材入力/rock-v1",
      "group": "自然物・配置スキャン",
      "defaults": {"family":"rock-v1","status":"試作","ledger":"docs/aquarium/model-ledger.md"}
    }
  },
  "details": {
    "rock-v1/source.glb": {"stage":"原本","use":"home:対象ID","recipe":"制作記録の節または手順"}
  }
}
```

`details` のキーは「別名/元の相対パス」。Git 分は `main/src/…` 等。補足欄には name、category、stage、family、source、author、url、license、terms、commercial、modify、redistribute、ai、use、recipe、status、ledger が使える。family は関連版の検索用。ファイルの同一性は完全な SHA-256 で確認する。不明欄は未確認のままにし、転用前に作者表示・商用・改変・再配布・AI 申告を用途ごとに確認する。

## 登録と照合

元の作業場からでも専用ツリーからでも、最新版のツールを実行する。PowerShell の例。取得の許可を確認して最新の origin/main を取得しておく。ローカルの変更は取り込まない。

```powershell
$tool = 'docs/aquarium/tools/asset_library.py'
$base = Split-Path (git rev-parse --path-format=absolute --git-common-dir)
$vault = Join-Path $base '原本素材_backup_local/vault'
$inputFile = Join-Path $vault '新規登録.json'
python -I -B -X utf8 $tool plan --config $inputFile
# 初回のみ
python -I -B -X utf8 $tool save --vault $vault --config $inputFile
# 追加時は直前の確定済み索引IDを付ける。旧版の元フォルダは不要
python -I -B -X utf8 $tool save --vault $vault --snapshot $prior --config $inputFile
```

- `plan` は指定分と main を読み取り、容量と不足候補を試算する。既存回の素材が計画にない場合、その素材は未登録と表示される。1 GB を超える出力は事前に場所と量を伝える。
- `save` は内容別に `objects/先頭2桁/全64桁` へ排他作成する。既存内容と新規コピーを読み戻し、違えば停止する。途中失敗の物を上書きしない。SHA-256 をファイル名にした `snapshots/*.json` の作成後に索引 ID が表示される。以前の索引も残る。並行登録はそれぞれ別の索引になるため、同じ親から分岐した際は未反映の登録を新しい索引へ追加する。
- 索引の sources が元の場所、files が登録物、issues が照合上の注意。inputs、outputs、family、use、recipe、ledger を手掛かりに軽量版や制作記録へ戻る。GLB・glTF のスキン、動き、画像数、外部参照も調べる。静的な参照、台帳、取得時のハッシュを照合する。動的な URL、圧縮ファイルの中身、Blender の外部依存、実行時の全経路まで保証しない。
- Git の範囲は現行 main の制作物、手続き生成と再制作に関わるコード・資料。ゲーム全体、一般の検証画像、ビルド、Git 履歴、共有生成環境は含めない。main 未収録は他ブランチ、他端末、クラウドに存在しないことの証明にはならない。

## 別媒体、復元、スマホ

```powershell
# $id は save が出した64桁。$backup は非公開の保管記録にある承認済みの専用フォルダ
# 世代を指定しないと、並行登録を含む全索引を確認し、未保存の内容だけを追加する
python -I -B -X utf8 $tool backup --vault $vault --backup $backup
if ($LASTEXITCODE -ne 0) { throw 'バックアップ未完了。原本を保持する' }
python -I -B -X utf8 $tool verify --vault $vault --snapshot $id --backup $backup
# $dest は新しい空きパス。控え単独から、元の相対配置で一式を再構成する
python -I -B -X utf8 $tool restore --vault $backup --snapshot $id --dest $dest --prefix rock-v1
```

登録のたびに上記を実行する。既存のファイルは読み戻して照合し、上書きや削除をしない。中断後も同じコマンドで不足分を確認できる。不一致の際は両側を残して調査する。特定の世代だけ追加する場合は backup に `--snapshot $id` を指定できる。全世代の照合後のスマホ用レポートは最新の索引を表示する。生成時刻順で最後の索引に他の分岐の全素材が入るとは限らない。

別媒体の `objects`、`snapshots` と復元用の `asset_library.py` があれば、Python 3.12 以上で Git や元の作業場を使わずに restore を実行できる。復元先は新しい場所に限る。上の `--prefix` を省くと選んだ世代を一式復元する。端末の専用保管場所とその中身は掃除・自動同期・試験出力の対象外とする。

同一ディスクのコピーは誤整理への備え。Windows では Get-Partition の DiskNumber を比較する。別ディスクでも同じ PC の盗難・火災・感染への備えは別途必要。判別できない媒体は未確認扱い。外部アップロード・契約・原本の移動や削除は事前確認する。追加時と復元前に控えも再照合する。破損時は正常な側から別の新しい場所へ復元する。

`reports` の日時付き HTML は照合時点の非公開記録。個人端末へ安全な方法でこの1枚だけ渡し、ブラウザで開く。検索、分類、工程、重複、別ディスク未確認、main 未収録で絞れる。パス・生成文・原本データは入らないがファイル名を含む。Git や Pages に置かない。最新の控えを示すには verify でも控えを明示する。
