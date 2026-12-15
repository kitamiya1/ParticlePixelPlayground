# iPhone でフィールドを制作する

[写真・動画・GLB の取り込みと素材を含む公開](media.md)。新しい素材があるときは公開用 ZIP を保存して、本人が GitHub で公開依頼の末尾に添付します。添付した時点で公開されます。

[画面上で直接編集する](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?studio=1)ときは、左上の「制作・保存」から下記の制作画面を開けます。「試遊」で足場を指定し、「編集に戻る」で同じ視点から再開できます。[操作ガイド](workspace.md)

**スマホでの最短手順**　「地形」や「追加」で編集 → 「試遊」で足場をタップ → 「編集に戻る」 → 「制作・保存」 → 「名前を付けて保存・履歴・共有・正式公開」 → 「変更を確認して公開」 → 「正式公開」 → GitHub で確認番号を照合して Create。制作画面に戻り、公開状況と正式版を確認します。試遊に使った下書きは自動保存されます。名前付きの版を残す場合は公開前に保存してください。

[制作画面](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?dev=1&editor=studio) ／ [編集画面](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?dev=1&editor=1) ／ [正式版をセーブなしで確認](https://kitamiya1.github.io/ParticlePixelPlayground/aquarium.html?field=standard&nosave)

## いつもの手順

1. 編集の区切りごとに、このブラウザに自動保存します。「制作 · 保存・共有・正式公開」から案の名前を入れて「名前を付けて保存」。同名でも別の版が残ります。「履歴・複製」で復元・複製できます。復元前の下書きも残ります。
2. 「試遊する」で組み立て直します。開発用設定ボードの「フィールド」から編集を再開できます。制作リンク・試遊・個人配置は通常の進行を読み書きしません。普段のプレイ中に開発ボードを開いた場合は、制作リンクから入り直してください。
3. 「変更を確認して公開」で各項目を開いて前後を比較します。開始地点、動く物の重なり、水槽を削除した場合の影響を試遊で確かめてください。配置のメモも公開されるため私的な内容を除いてください。
4. 「正式公開」を押して確定します。接続していなければ「GitHub で確定する」から **kitamiya1** としてログインし、エディターの確認番号と一致することを確認して **Create**。大きな配置の場合のみ、画面に従って依頼文をコピーして本文に貼ります。外から届いた依頼リンクは使わないでください。直接公開に接続済みなら GitHub の画面を経ずに送信します。
5. 「前回の公開状況」からも確認できます。検査・反映・配信には時間がかかります。「公開済み」は Pages にある配置が一致した場合に表示します。「正式版を確認」は個人配置を無効にしたセーブなしの別画面です。

## 設定済みの項目

本人限定の正式公開と非公開の共有先は設定済みです。通常の正式公開には Safari で GitHub に本人としてログインします。専用トークンは不要です。停止する場合は [Actions の変数](https://github.com/kitamiya1/ParticlePixelPlayground/settings/variables/actions) で `FIELD_PUBLISH_ENABLED` を false にして [Pages の配信](https://github.com/kitamiya1/ParticlePixelPlayground/actions/workflows/pages.yml) の Run workflow を main で実行します。再開は true に戻して同様に配信します。

この許可は本人が開いた正式公開用 Issue に限り、公開検査の後で Actions が本リポジトリの Contents を書けるようにします。GitHub の権限単位はリポジトリです。書き込み先は `src/aquarium/fieldStandard.json`、`src/aquarium/fieldMedia.json` と `public/field-media/<SHA-256>.bin` に限定します。**Actions の既定権限を変更する必要はありません。**

**PC と iPhone の共有**は「ファイルに保存」で iCloud Drive などに .aqua を置き、別の端末で「ファイルから復元」できます。共有先ではファイル名を分けてください。Safari のサイトデータ削除や容量不足に備え、端末外にも残してください。

### 任意の接続

GitHub の追加権限を本人が許可する場合だけ使います。「接続と初期設定」から進みます。

| 目的 | Only select repositories で選択する対象 | Repository permissions |
| --- | --- | --- |
| 非公開で共有 | 本人の **Private** の CrabFieldDrafts だけ。新規なら main、README ありでも可 | Contents の Read and write |
| 直接公開 | ParticlePixelPlayground だけ | Issues の Read and write |

1. 「制作・保存」→「名前を付けて保存・履歴・共有・正式公開」→「接続と初期設定」→「共有に接続」→「GitHub で発行」を押します。[非公開の保存先](https://github.com/kitamiya1/CrabFieldDrafts) は作成済みです。公開設定の保存先への送信は拒否します。
2. 用途別に [Fine-grained token](https://github.com/settings/personal-access-tokens/new) を短い期限で発行します。2 用途を一緒にしないでください。Metadata の自動付与以外は表の権限だけにします。直接公開用は本リポジトリのほかの Issue も操作できるため、不要なら GitHub 画面での確定を使ってください。
3. Generate token を押して発行し、コピーして公式 Pages の元のタブに戻ります。該当する入力欄にだけ入れ「本人確認して接続」。必要に応じてパスワード管理アプリに保管します。制作画面はページのメモリでのみ保持し、再読み込み・試遊で解除されます。共有には各端末で接続してください。使用後は解除し、不要なものは [GitHub で失効](https://github.com/settings/personal-access-tokens) させます。
4. 「共有して保存」は名前を付けて端末に保存した後、非公開の保存先に新しい版を追加します。ほかの端末では「共有した案」から選びます。自動保存は端末内のみで、同時に共有した場合も個別の版になります。進行セーブや認証情報は共有しません。

## 失敗時と巻き戻し

- 「別タブ」の警告が出たら、今の案を別名保存して開き直し、履歴から選びます。自動履歴は最新24件。名前付き・復元前・競合・公開依頼の履歴は別枠です。端末容量が足りない場合は「ファイルに保存」を使います。
- main が先に進んだら停止します。最新の Pages を開き直し、差分をもう一度確認します。自動結合はしません。新しい正式配置を消さないよう注意してください。
- 送信結果が不明なら [Issues](https://github.com/kitamiya1/ParticlePixelPlayground/issues?q=is%3Aissue+author%3Akitamiya1) と [Actions](https://github.com/kitamiya1/ParticlePixelPlayground/actions/workflows/pages.yml) で確認番号を調べます。受付前なら再試行、検査失敗なら修正して再確認します。**main に反映済みで配信だけ失敗したら、Pages の Run workflow を main で実行**してください。
- 前に戻すには「正式配置の履歴」から選び、下書きへ復元 → 試遊 → 差分確認 → 正式公開。巻き戻す範囲は配置ファイルのみです。古いゲームコードやプレイヤーのセーブには戻りません。履歴は main の変更履歴で、配信失敗時の版も含みます。

## 運用と選定

- [GitHub Actions の公開リポジトリ標準ランナー](https://docs.github.com/en/actions/concepts/billing-and-usage) と既存 Pages を利用します。[本人の Issue](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue) を入口にすると常設サーバーやブラウザへの鍵の同梱が不要です。依頼の配置は検査前から公開されます。下書きは含めず、公開対象だけを送ります。gzip 前 512,000 B、圧縮後の Base64URL 63,000 文字までです。
- [GITHUB_TOKEN の push は通常の push ワークフローを起動しない](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)ため、同じ実行で検査済みの成果物を配信します。本人の数値 ID、依頼元、実行者、対象リポジトリ、main、確認した SHA を照合します。通常の push で競合を拒否し、配信直前にも main を確認します。並行開発で main の更新が多いと再確認が必要です。
- [Cloudflare D1](https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/) は無料枠でも API と認証の保守が必要です。[Supabase Free](https://supabase.com/kb/faqs/platform/free-project-pausing) は低利用時の休止があります。今回は既存の GitHub を使い、追加契約と常時稼働の保守を避けました。
- 編集 UI からは `FieldEditor.openStudio()` を呼びます。配置形式を拡張する場合は `parseLayout`、`field_publish.mjs` の許可項目、差分と `check_field_standard.mjs` を一緒に更新してください。検証は Node 24 で `node docs/aquarium/tools/field_publish_test.mjs`。
