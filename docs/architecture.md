# COMPASS アーキテクチャ方針

## 情報構造

COMPASSの主な情報構造は `Team > Project > Task` です。

- チームと案件の一覧は軽量なサマリーで表示する
- Gantt、課題、作業時間、カレンダーは選択中案件の詳細を使う
- Resourceのチーム横断表示だけ、必要な案件詳細を遅延取得する
- 未所属チームは仮想レコードを作らず、`null` と表示名 `未所属` で扱う

## API取得境界

初期表示では `/api/workspace/summary` を呼び、チームと案件集計だけを取得します。
タスク本文や依存関係を含む詳細は `/api/projects/{projectId}/schedule` から取得します。
全案件の詳細をまとめて返すAPIは公開しません。案件一覧は軽量集計、タスクなどの詳細は選択した案件単位で取得します。

この境界により、案件数やタスク数が増えてもログイン直後に全案件のタスクを転送しません。

## 外部連携境界

- 画面用Cookie APIと、データ連携用の`/api/external/v1`を分離する
- 外部APIはクライアント別APIキー、スコープ、案件許可リスト、流量制限で保護する
- 案件一覧は軽量集計、タスク詳細は案件単位で取得する
- 書き込みは`ETag`と`If-Match`で案件バージョンを検証し、既存の検証・監査サービスを経由する
- MCPは固有の永続化処理を持たず、同じApplication Serviceを目的別Toolから呼び出す。個人のアクセスキーで認証し、画面と同じ権限で判定する（[詳細](mcp.md)）
- MCPの更新には、更新を許可したキーと案件権限の両方を必要とする。計画変更など影響の大きい操作は、影響の確認と変更理由を必須にする

## 保存方針

- 保存単位は選択中の案件です
- `Project.Version` を期待バージョンとDBの同時実行制御に使う
- タスクはID単位で追加・更新・削除し、全削除・全再登録を避ける
- 担当者と依存関係も差分反映する
- 不正な親ID、依存先、期間、重複タスクIDはAPI境界で400にする
- 競合は409で返し、画面が最新版を取得して両方の変更を合わせ、送り直す。同じ項目が重なったときだけ利用者が選ぶ（[設計](superpowers/specs/2026-12-27-schedule-merge-design.md)）
- メンバーの実績入力は `PATCH /api/projects/{projectId}/tasks/{taskId}/actual` へ分離し、計画日を受け付けない
- メンバーが案件全体保存を行う場合は計画フィンガープリントを照合し、課題・コメント・本人の作業時間だけを反映する
- チーム・メンバー・標準カレンダー・案件作成は専用管理APIを正本とする

## 保存処理の構成

`backend/src/Schedule.Api/Application/Schedules/` で、案件スケジュールの読み書きを次のように分けています。

| クラス                     | 責務                                                      |
| -------------------------- | --------------------------------------------------------- |
| `ScheduleQueryService`     | 案件一覧、案件詳細、変更履歴の読み取り                    |
| `ScheduleService`          | 権限とバージョンの検証、保存の確定、監査ログ              |
| `ProjectPlanWriter`        | 要員、カレンダー、タスク計画の差分反映                    |
| `ProjectActivityWriter`    | 課題、作業時間、コメントの差分反映                        |
| `TaskChangeRecorder`       | 分析用のタスク変更履歴の記録                              |
| `SchedulePlanComparer`     | 権限外の計画変更の検出                                    |
| `ProjectActivityService`   | 課題・コメント・タスク日程の1件ずつの更新（AI連携で使用） |
| `DependencyCascadePlanner` | 前提タスクの遅れに合わせた後続の移動案                    |
| `TaskActualUpdater`        | 実績の入力規則と親行への集計                              |

`...Writer`と`TaskChangeRecorder`はDbContextへ変更を積むだけで、保存の確定は`ScheduleService`だけが行います。

## 権限境界

- システム権限: `admin` / `user`
- チーム権限: `manager` / `member`
- 案件権限: `owner` / `planner` / `member` / `viewer`
- 職種 `PM / PL / SE / FE / BE / QA` は表示・要員計画用で、操作権限と混在させない
- チーム管理者だけでは案件計画を変更できず、案件 `owner` または `planner` が必要
- メンバーは担当タスクの実績、課題、コメント、本人の作業時間を更新できる

## 認証・監査

- セッションは12時間のHttpOnly Cookie、変更APIはDouble Submit CookieのCSRFトークンで保護する
- 初回・再設定後はパスワード変更を完了するまで業務APIを拒否する
- ログインはIP単位で毎分5回に制限する
- 案件、チーム、メンバー、実績変更を監査ログへ記録する

## データベース運用

標準はSQLiteです。PostgreSQLを使う場合の設定は[運用ガイド](operations.md)を参照してください。

### SQLite

起動時に次の設定を明示します。

- WALジャーナル
- 外部キー制約
- `synchronous = NORMAL`

開発用の初期アカウントとサンプル案件はDevelopment環境だけで投入します。本番の空DBでは環境変数から初期管理者を一度だけ作成し、初回ログイン後のパスワード変更を必須にします。

新規DBはEF Core Migrationで作成し、旧EnsureCreated DBは初回起動時にベースライン登録してから未適用Migrationを適用します。
新しい永続化項目を追加する場合は、Migration、既存DBの更新経路、ロールバック方針をセットで用意します。

本番コンテナは非rootで実行し、DBと添付を `/data` ボリュームへ保存します。`scripts/backup.sh` でSQLiteオンラインバックアップと添付を同じアーカイブへ退避します。

## フロントエンド性能

- Gantt行は表示範囲とオーバースキャンだけDOMへ配置する
- 階層展開は親子Mapと反復走査を使い、深い階層で再帰・全件filterを繰り返さない
- 案件切替の古いレスポンスはリクエスト世代番号で破棄する
- インライン編集は入力中に履歴・保存を更新せず、確定時にだけ反映する
- API呼び出しにはタイムアウトを設定する

## 検証基準

`dotnet test backend/ScheduleManager.sln` で権限境界を検証します。フロントは `npm run check` と `npm run build`、ブラウザーでCookieログイン、ガント表示、コンソールエラーを確認します。
