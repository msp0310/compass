# 保存する値の種類

DBには文字列をそのまま保存し、APIと画面でも同じ表記（camelCase）を使います。
型の定義は `frontend/src/types/schedule.ts`、権限の定義は `AuthorizationRoles.cs` にあります。

## Projects.LifecycleStatus

| 値         | 意味     |
| ---------- | -------- |
| planning   | 計画     |
| inProgress | 進行中   |
| completed  | 完了済み |

## Projects.Status

| 値       | 意味           |
| -------- | -------------- |
| active   | 利用中         |
| archived | アーカイブ済み |

## Tasks.Type

| 値        | 意味           |
| --------- | -------------- |
| summary   | サマリー       |
| phase     | フェーズ       |
| task      | タスク         |
| milestone | マイルストーン |

## Tasks.Status

| 値         | 意味   |
| ---------- | ------ |
| notStarted | 未着手 |
| inProgress | 進行中 |
| done       | 完了   |
| delayed    | 遅延   |

## ProjectAssignments.Status

| 値        | 意味       |
| --------- | ---------- |
| draft     | 仮アサイン |
| confirmed | 確定       |

## StaffingDemands.Status

| 値     | 意味   |
| ------ | ------ |
| open   | 募集中 |
| filled | 充足   |

## ProjectIssues.Status

| 値         | 意味     |
| ---------- | -------- |
| open       | 未対応   |
| inProgress | 対応中   |
| blocked    | ブロック |
| resolved   | 解決     |
| closed     | クローズ |

## ProjectIssues.Priority

| 値       | 意味 |
| -------- | ---- |
| critical | 緊急 |
| high     | 高   |
| medium   | 中   |
| low      | 低   |

## ProjectIssues.Type

| 値       | 意味   |
| -------- | ------ |
| bug      | 不具合 |
| change   | 変更   |
| question | 確認   |
| risk     | リスク |
| task     | 作業   |

## ProjectIssues.GitHubSyncStatus（同期処理は未実装）

| 値       | 意味       |
| -------- | ---------- |
| error    | エラー     |
| linked   | リンク済み |
| pending  | 同期待ち   |
| synced   | 同期済み   |
| unlinked | 未連携     |

## ProjectWorkLogs.Category

| 値          | 意味       |
| ----------- | ---------- |
| improvement | 改善       |
| incident    | 障害       |
| maintenance | 保守       |
| meeting     | 会議       |
| other       | その他     |
| support     | 問い合わせ |

## Members.Status

| 値       | 意味   |
| -------- | ------ |
| active   | 有効   |
| inactive | 休止中 |

## Attachments.OwnerType

| 値          | 意味             |
| ----------- | ---------------- |
| issue       | 課題             |
| issueReply  | 課題の返信       |
| task        | タスク           |
| taskComment | タスクのコメント |
| workLog     | 作業時間         |

## ProjectMembers.ProjectRole

| 値      | 意味                       |
| ------- | -------------------------- |
| owner   | PM相当。すべての案件操作   |
| planner | PL相当。計画の編集         |
| member  | 実績・課題・コメントの入力 |
| viewer  | 参照のみ                   |

## TeamMembers.TeamRole

| 値      | 意味         |
| ------- | ------------ |
| manager | チーム責任者 |
| member  | 所属メンバー |

## ProjectLinks.Category

| 値            | 意味   |
| ------------- | ------ |
| design        | 設計   |
| development   | 開発   |
| environment   | 環境   |
| communication | 連絡   |
| other         | その他 |

## Users.Role

| 値    | 意味           |
| ----- | -------------- |
| admin | システム管理者 |
| user  | 一般利用者     |

## DailyReports.Status

| 値        | 意味     |
| --------- | -------- |
| draft     | 下書き   |
| submitted | 提出済み |

## ScheduleChangeLogs.Field

| 値          | 意味                                               |
| ----------- | -------------------------------------------------- |
| created     | タスクの追加                                       |
| start / end | 開始日・終了日の変更。`DeltaDays` に移動日数を記録 |
| progress    | 進捗の変更                                         |
| status      | 状態の変更                                         |
| assignees   | 担当者の変更                                       |

タスクの削除は記録していません。
