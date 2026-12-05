# 開発ルール（Claude Code・Codex など全エージェント共通）

## ビルド・検証方針（厳守）

- Android・iOS・Windows 向けのネイティブアプリのビルドは、利用者が**明示的に許可した場合に限り**実行する（ローカル・CI とも）。動作確認を理由にしたアプリビルドもしない。
- 通常の機能追加・不具合修正・操作改善・パラメータ調整では、**ブラウザ版の検証と GitHub Pages への公開だけ**で十分とする。
- CI はネイティブアプリを自動でビルドしない。`.github/workflows/app-build.yml`・`app-ios.yml` は手動実行（workflow_dispatch）だけにしてある。push・PR で自動に戻さない。
- テストは変更範囲とリスクに応じた必要最小限に限る。
- 安心のためだけの全機能検証・全プラットフォーム検証・重複ビルドは禁止。
- トークン・利用枠・作業時間の浪費を避ける。

## フィールド制作（水槽探検）

- 水槽・濾過槽・配管・設備・家具・部屋の配置を作る・直すときは、[docs/aquarium/field-design.md](docs/aquarium/field-design.md) の設計原則に従う（人間中心の配置・カニ中心の探索、実物の再現と素材の出典の記録、設備の整合性、形と体の大きさで成り立つ探索）。
- 新しい物（設備・家具・置き物・生活用品など）は原則として共通のオブジェクト登録で足す：[docs/aquarium/field-editor/registry.md](docs/aquarium/field-editor/registry.md)。基本の編集に対応させるためだけの専用 UI・専用の保存形式・エディター内の個別分岐は増やさない。
- 描画・更新の負荷は世界の大きさに比例させない。視野外・遠くの扱いは共通の仕組み（`src/aquarium/AquaScale.ts`。[docs/aquarium/scale-perf/report.md](docs/aquarium/scale-perf/report.md) 7 章）を使い、物ごとの専用の間引きや、画面の外で生き物の時間を止める処理は作らない。粗い段は描画だけ（当たり判定・保存は変えない）。
- 配置の確認・編集は開発用設定ボードの「フィールド」（フィールドエディター。[docs/aquarium/field-editor/report.md](docs/aquarium/field-editor/report.md)）。ユーザーから配置データ（JSON）を受け取ったら、同じ配置を正式なフィールドとして組み込む。
