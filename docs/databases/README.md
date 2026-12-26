# データベース設計

SQLiteを標準とし、設定でPostgreSQLも選べます。スキーマの正本はEF CoreのエンティティとMigrationです。

| 文書                           | 内容                                 | 更新方法                |
| ------------------------------ | ------------------------------------ | ----------------------- |
| [tables.md](tables.md)         | 全テーブルの列、主キー、インデックス | `npm run docs:database` |
| [enums.md](enums.md)           | 状態や種別として保存する値           | 手動                    |
| [change-log.md](change-log.md) | 設計判断の履歴                       | 手動                    |

`npm run docs:check` で、エンティティと `tables.md` のずれを検出できます。外部キーからEF Coreが自動作成するインデックスは `tables.md` に載りません。

## 方針

- 基本構造は `Team > Project > Task` とする。
- `Projects.TeamId` は `NULL` を許し、画面では `未所属` と表示する。仮のチームは作らない。
- 要員は、チーム所属（`TeamMembers`）、案件参画（`ProjectMembers`）、期間と配分率の計画（`ProjectAssignments`）、タスク担当（`TaskAssignments`）を分けて管理する。
- マイルストーンは独立したテーブルにせず、`Tasks.Type = milestone` で表す。
- 日付は `YYYY-MM-DD`、日時はUTCのISO 8601形式の文字列で保存する。
- 単独で検索・集計しない明細（チェックリスト、コメント、リンク、課題の返信など）は、`...Json` 列にまとめて保存する。
- `ScheduleChangeLogs` はPM分析用の変更履歴、`AuditLogs` は操作の追跡用で、目的を分ける。
- `Projects.Version` で同時更新を検出する。

## 主な関連

```mermaid
erDiagram
  Users ||--o{ AuthSessions : "ログイン"
  Members |o--o| Users : "アカウント"
  Teams ||--o{ TeamMembers : "所属"
  Members ||--o{ TeamMembers : "所属"
  Teams |o--o{ Projects : "担当"
  Projects ||--|| Calendars : "稼働日"
  Calendars ||--o{ CalendarHolidays : "休日"
  Projects ||--o{ ProjectMembers : "参画"
  Projects ||--o{ ProjectAssignments : "要員計画"
  Projects ||--o{ StaffingDemands : "不足要員"
  Projects ||--o{ Tasks : "計画"
  Tasks |o--o{ Tasks : "親子"
  Tasks ||--o{ TaskAssignments : "担当"
  Tasks ||--o{ TaskDependencies : "先行"
  Projects ||--o{ ScheduleChangeLogs : "変更履歴"
  Projects ||--o{ ProjectIssues : "課題"
  Projects ||--o{ ProjectWorkLogs : "作業時間"
  Projects ||--o| ProjectOverviews : "概要"
  Projects ||--o{ ProjectLinks : "リンク集"
  Projects ||--o{ Attachments : "添付"
  Members ||--o{ DailyReports : "日報"
  DailyReports |o--o{ ProjectWorkLogs : "実績反映"
```

論理的な関連を示しています。一部はDBの外部キー制約ではなく、アプリ側で整合性を保ちます。

## 未使用のテーブル

`ImportJobs` は初期スキーマにありますが、現在のAPIからは読み書きしていません。
