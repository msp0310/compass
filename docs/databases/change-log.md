# Database Design Change Log

## 2026-07-09

- 初版を作成。
- 基本構造を `team > project > task` とした。
- `projects.team_id` は nullable とし、未所属プロジェクトを許可する方針にした。
- プロジェクトの進行状態は `projects.lifecycle_status`、アーカイブ状態は `projects.archived_at` に分離した。
- ガントのマイルストーンは独立テーブルではなく `tasks.type = milestone` で扱う方針にした。
- 案件単位の課題管理として `project_issues` を追加し、返信履歴と将来のGitHub Issues連携用項目を持たせた。
- PM分析向けに `task_schedule_changes` を追加した。
- 画面表示用の履歴として `activity_logs` を追加した。

## 2026-12-26

- 設計書を実装に合わせ、`tables.md` をエンティティ定義からの自動生成に変更した。
- 初版で予定していた `activity_logs`、`task_comments`、`task_links`、`task_checklist_items` などの個別テーブルは作らず、JSON列または端末内の履歴として実装している。
- `task_schedule_changes` は `ScheduleChangeLogs` として実装している。
- 案件概要（`ProjectOverviews`）とリンク集（`ProjectLinks`）を追加した。日程の編集と競合させないため、`Projects`の列にはせず独立したバージョンで保存する。
- AI連携で使う個人のアクセスキー（`PersonalAccessTokens`）を追加した。画面用の`AuthSessions`とは用途と有効期限が異なるため分ける。
