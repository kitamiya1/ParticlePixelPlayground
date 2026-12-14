# 水槽探検の音響台帳

[試聴室](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html) ／ [本編](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html) ／ [全制作項目](../../../src/aquarium/audio/catalog.json) ／ [公開音源](../../../src/aquarium/audio/releases.json)

2026-12-14、調査起点は main の `3064272`。従来音はすべて [AquaAudio](../../../src/aquarium/AquaAudio.ts) の Web Audio 合成。試聴室では組合せや用途違いを含む41項目に整理した。代表音の制作起点は `36cf1c6`。Hugging Face の認証と公式3モデルの読取権限を確認済み。商用登録や別契約の要否は商用化前に確認する。

## [代表音の比較](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html?pilot)

4種類を各3候補、合計12件・6,631,574バイト。全件が利用者の試聴待ち。共通の既定音は変えていない。代表音の「連続再生」は同じ項目の候補1〜3を順に再生し、次の項目へ進む。水槽をループさせてからBGMを選ぶと、両方を重ねて評価できる。

|試聴|候補1・2・3の聴感と加工|推論時間の合計|割当VRAMの最大|配布サイズ|
|---|---|---:|---:|---:|
|[鋏の開閉](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html?pilot=shut)|乾いた短い音、硬い殻の響き、細い開きと強い閉じ。2つの接触音を一組にした。本編での開閉は別々に鳴る。|8.124秒|1,707 MiB|22,693 B|
|[砂の足音](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html?pilot=walk-sand)|沈む一歩、細かい粒の擦れ、表面を払う音。各137〜181ms。|2.030秒|1,707 MiB|18,996 B|
|[水槽の環境音](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html?pilot=tank)|泡の粒、勢いのある水流、穏やかな流水。冒頭と末尾を切り、突出した泡を抑え、650msを重ねて循環。各18.2〜19.33秒。|2.530秒|1,725 MiB|2,900,219 B|
|[日常のBGM](https://kitamiya1.github.io/ParticlePixelPlayground/sound-lab.html?pilot=daily)|余白のあるピアノと弦、笛の短い小品、木管と弦の柔らかな響き。候補2は前半に異音があり39.94秒以降を採用。75秒・34.26秒・75秒。|9.313秒|1,739 MiB|3,689,666 B|

RTX 2060 SUPER、CUDA FP16、1件ずつ8ステップ、分割復号。各行のシードは順に261214・261215・261216。GPUからCPUへの出力転送を含む推論計21.997秒。2モデルの初回ロード計184.31秒は別計測。PyTorch の予約領域は最大2,618 MiB。モデル取得は約110秒。原本は44.1kHzのステレオWAV。短音は32kHzモノラル、環境音は24kHzステレオのFLAC、楽曲は44.1kHzステレオMP3。ゲームで鋏を開くときは同じファイルの前半、閉じるときは後半を再生する。

## 音作りの基準

[ゲーム設計](../game-design.md)の暮らしと世代交代、[ロードマップ](../roadmap.md)の操作、飼育、捕食、設備、室内探索、写真・個体記録、[フィールド設計](../field-design.md)の配管と家具の配置を対象にした。近い鋏と脚先は乾いた小さな接触音。濡れた素材は摩擦の後ろに短い水の動きだけを残す。動きの小さい操作を強いクリックで強調しない。環境の基調、離れた設備、外の季節感を別々に聞き比べる。音楽は環境の細部が聞こえる音量で、再生終了後45〜105秒の間をあける。

台帳は ID ごとに分類、日本語名、音量系統、英語の素材記述、候補数の上限、長さの区分を持つ。効果音120、環境音19、楽曲とジングル10の計149項目。標準設定で最大425候補。候補数は生成実績を表さない。

### 置き換える従来音

[発音箇所](../../../src/aquarium/main.ts)と[試聴用の呼び分け](../../../src/aquarium/audio/legacy.ts)を参照。従来音の左右・強さ・個体差は同じ項目の再生パラメーター。

|用途|従来処理と再利用先|素材 ID|
|---|---|---|
|鋏・把持|空振り大小、つかむ、手放す、食べ物の保持、壁のノック。左右の定位、質量、握る強さを反映|shut、shutSmall、release、touch-stone / shell / wood / glass / soft / plant|
|設備・手応え|留め具、照明、餌袋の衝突・開封・粒、タップ、風量の端点。複合音はまとめて差し替え|clickOn、clickOff、switch、bagThud、bagRip、spill、dial|
|滑りと引き合い|滑り、左右のきしみ、砂の擦れと踏ん張り、引き戻し、仲間・トビケラ・ゴカイの引き抜きと抵抗|slip、creak、tug、grunt、pop、slurp、resist|
|葉・物・外敵|採餌、プラナリア切断、物の破砕、外敵の把持、威嚇、部位欠損・自切。把持の音は鋏と共用|tear、cut、crush、threat、autotomy|
|食事|葉・エビ・小魚・ゴカイ、完食、食べられない物を戻す2種|eat-leaf / crunch / soft / squish、gulp、spit、spitHeld|
|生き物・家の時間|小さな泡、仲間の着地、雄のカエル、日曜の訪問、エアポンプとエアストーン|bubble、bounce、frog、visitor、pump、air|

### 追加する音

|用途|本編の接続状況|
|---|---|
|歩行・走行・着地・登攀|砂と土、岩、ガラス、木、樹脂と管、室内床。歩幅・体格・速度に追従。既存の surfaceMaterial が区別しない砂利・金属・布は4動作ずつ計12項目が接続待ち。|
|鋏・物|空振り後の開き、接触している把持物の引きずり、直前に手放した物の落下。発泡材専用の破断は接続待ち。|
|砂・水|跳躍、掘削、すくい、盛り、こぼれ、硬い底、所持上限、潜砂、入出水、飛沫、泳ぎ始め、ひとかき、水滴。すくい・落砂・飛沫は動作の強さから推定。|
|生き物・成長|逃走、負傷、殻割れ、脱皮、抜け殻、孵化。魚・エビ・小動物の移動3項目は接続待ち。|
|室内と設備|家具、扉、引き出し、紙、袋の擦れ、家電、キー、充電台、ホース、吸盤、水換えの11項目は接続待ち。|
|操作・記録|メニュー、設定のチェック、個体記録の開閉、手動保存成功、初発見、撮影成功。共通操作の素材は他ゲームでも再利用できる。|
|環境全体|水槽、水中、部屋の昼と夜、雨、風、鳥、虫、配管、狭所、隠れ家。屋外音は時刻と天候から選ぶ。|
|個別音源|落水、ろ材、循環ポンプは既存座標とポンプ出力を参照。距離と遮蔽を毎秒4回評価。エアポンプと気泡は従来の距離・風量を使用。冷蔵庫・PCファン・ロボット掃除機は接続待ち。|
|音楽|日常、水中、室内、夜、危険の選曲と発見・成長の短音。メインテーマ、未知の場所、裏設定の場面は接続待ち。|

116項目に発音経路があり、33項目は試聴室と制作台帳だけにある。音源未登録の新イベントは無音。既存の音があるイベントは従来音を維持する。ゲーム側では [SoundBank](../../../src/audio/SoundBank.ts) が初回操作で音声の出力先を作り、[CrabSoundscape](../../../src/aquarium/audio/CrabSoundscape.ts) がカニの動作と設備を読む。動作イベントは描画処理に渡す前に参照するだけで消費しない。短音は同一IDを55ms抑制、素材の同時単発は12、ループは9、復号済みキャッシュは24MiBを目安に制限。長い楽曲はストリーム再生。音声操作は端末の消音設定に従う。

## 制作環境とライセンス

- Windows 11系ビルド26300、Ryzen 7 3700X、RAM約16GB、RTX 2060 SUPER 8GB、ドライバー596.49。調査時の空きはD約292GiB、C約72GiB。既存のPython 3.14・CUDA・MCP設定は変更していない。
- `試し/StableAudio3/venv` にPython 3.12.14、PyTorchとtorchaudio 2.7.1+cu126、[公式推論コード](https://github.com/Stability-AI/stable-audio-3/tree/4007b6f2987bcb760626c2b4ae3e3541753984e9)、NumPy 2.5.5、SciPy 1.18.1、SoundFile 0.14.0、imageio-ffmpeg 0.8.2を分離。専用モデルキャッシュは同階層の models。既存の認証は読み取りに利用し、鍵や設定ファイルを素材に含めない。
- [Stable Audio 3.0](https://stability.ai/stable-audio) の [Small SFX](https://huggingface.co/stabilityai/stable-audio-3-small-sfx) を短音と環境音、[Small Music](https://huggingface.co/stabilityai/stable-audio-3-small-music) を音楽に使用。[Medium](https://huggingface.co/stabilityai/stable-audio-3-medium) は公式構成で [Flash Attention 2](https://github.com/Dao-AILab/flash-attention#nvidia-cuda-support) が必要。このPCはTuring世代で標準対応外のため取得を保留。Audio Studio MCPと有料APIは使用していない。
- 各モデルページで本人が情報共有・ライセンスと [Gemma利用条件](https://ai.google.dev/gemma/terms) を確認する。[Community License](https://stability.ai/community-license-agreement) III、IV、定義欄と[公式のゲーム利用案内](https://kb.stability.ai/knowledge-base/stable-audio-commerical-and-usage-licensing) に従う。商用利用には[登録](https://stability.ai/community-license)が必要。本人と関連会社を含む年間売上100万米ドル未満が無償利用の目安。境界額では提供元に確認し、超過する場合は別契約を取得する。
- 出力はモデル派生物の定義から除外され、法令の許す範囲で利用者に帰属する。ゲーム同梱・配布は音声のみを対象として、第三者の権利と[利用方針](https://stability.ai/use-policy)を確認する。モデル本体・派生モデルを配布する場合の契約写し、Notice、表示義務とは分ける。公開候補にも同じ確認が必要。著作権の成立や独占性は保証されない。

## 代表音の検証と登録

リポジトリ直下のPowerShellで、本人が読み取り用トークンを端末へ入力する。チャットやコードには書かない。作業ツリーが `試し/作業の写し_日時` 内なら以下の環境の場所を `..\StableAudio3\venv\Scripts` に読み替える。

```powershell
$bin = '.\試し\StableAudio3\venv\Scripts'
& "$bin\hf.exe" auth login
& "$bin\python.exe" -B docs/aquarium/audio/produce.py plan
& "$bin\python.exe" -B docs/aquarium/audio/produce.py generate small-sfx shut walk-sand tank --count 3
& "$bin\python.exe" -B docs/aquarium/audio/produce.py generate small-music daily --count 3
```

今回の原本は `試し/回_20261214_204238/masters` と `試し/回_20261214_204451/masters` にある。公開版は [finish_pilot.py](finish_pilot.py) にこの順の回フォルダを渡して作った `試し/回_20261214_204658` の成果物。切り出し位置は今回の原本専用。再生成した場合は聴取してから位置を決め直す。残りは利用者の聴取評価を待ち、その後に対象IDと `--pilot-checked` を指定する。1回24候補まで。

各回を `試し/回_日時` に分け、編集原本は masters の浮動小数点 WAV、配布候補は game の FLAC または MP3、条件・計測結果は同名の JSON に記録する。技術検査の警告がある候補は登録しない。聴取と公開条件が確認できた候補の記録だけを `produce.py stage --cleared <個別のJSON>` に渡す。公開時には圧縮済み音声と台帳を一緒にコミットする。モデル・認証・原本・試験信号は公開しない。

試聴室の評価はブラウザごとに保存し、同じサイトの本編を開き直すと「採用」を反映する。従来音との比較は本編の「音と設定」で切り替える。別端末の評価は「評価を書き出す」で取り出せる。全員の既定にする場合は利用者の承認を受けた評価ファイルを `produce.py stage --ratings <評価JSON>` で反映し、差分を確認する。

### 検証記録

候補は音声で聴取し、BGM原案3本は全編、環境音3本はループ境界も確認。圧縮後のピークは最大−2.16 dBFS、鋏・足音の先頭余白は1.03〜1.72ms。PCブラウザと幅390pxで12件の取得、連続試聴、停止、環境音とBGMの重ね合わせ、評価の保存と解除を確認。読み込み直後は音声リクエスト0件。本編では一時的なテスト評価で鋏の開始位置と水槽ループを確認。iPhone Safari実機、長時間プレイの発熱と聴き疲れは未確認。
