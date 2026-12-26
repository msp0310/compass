# テーブル一覧

<!-- scripts/generate-database-docs.mjs が生成します。直接編集しないでください。 -->

`npm run docs:database` でエンティティ定義から生成しています。型はC#上の型です。
列の値の種類は [enums.md](enums.md)、設計方針は [README.md](README.md) を参照してください。

## Users

ログインユーザーの永続化エンティティです。

| 列                    | 型     | NULL | 主キー |
| --------------------- | ------ | ---- | ------ |
| Id                    | string |      | ○      |
| MemberId              | string | 可   |        |
| Email                 | string |      |        |
| EmailNormalized       | string |      |        |
| Name                  | string |      |        |
| Role                  | string |      |        |
| PasswordHash          | string |      |        |
| IsActive              | bool   |      |        |
| CreatedAt             | string |      |        |
| LastLoginAt           | string | 可   |        |
| PasswordChangedAt     | string | 可   |        |
| PasswordResetRequired | bool   |      |        |

インデックス:

- 一意: `EmailNormalized`
- 一意、値がある行のみ: `MemberId`

## AuthSessions

ログインセッションのエンティティです。トークンはハッシュだけを保存します。

| 列        | 型     | NULL | 主キー |
| --------- | ------ | ---- | ------ |
| Id        | string |      | ○      |
| UserId    | string |      |        |
| TokenHash | string |      |        |
| CreatedAt | string |      |        |
| ExpiresAt | string |      |        |
| RevokedAt | string | 可   |        |

インデックス:

- 一意: `TokenHash`
- 検索: `UserId`, `ExpiresAt`

## PersonalAccessTokens

AIツールなどから本人の権限で案件を扱うためのアクセスキーです。キーはハッシュだけを保存します。

| 列         | 型     | NULL | 主キー |
| ---------- | ------ | ---- | ------ |
| Id         | string |      | ○      |
| UserId     | string |      |        |
| Name       | string |      |        |
| TokenHash  | string |      |        |
| CanWrite   | bool   |      |        |
| CreatedAt  | string |      |        |
| ExpiresAt  | string |      |        |
| LastUsedAt | string | 可   |        |
| RevokedAt  | string | 可   |        |

インデックス:

- 一意: `TokenHash`
- 検索: `UserId`

## Teams

チームマスターの永続化エンティティです。

| 列             | 型     | NULL | 主キー |
| -------------- | ------ | ---- | ------ |
| Id             | string |      | ○      |
| Name           | string |      |        |
| Code           | string |      |        |
| Description    | string |      |        |
| ExternalSource | string | 可   |        |
| ExternalId     | string | 可   |        |

インデックス:

- 一意、値がある行のみ: `ExternalSource`, `ExternalId`

## TeamMembers

チームとメンバーの多対多関係を表します。

| 列       | 型     | NULL | 主キー |
| -------- | ------ | ---- | ------ |
| TeamId   | string |      | ○      |
| MemberId | string |      | ○      |
| TeamRole | string |      |        |

## Members

担当者・ユーザー表示情報の永続化エンティティです。

| 列                        | 型      | NULL | 主キー |
| ------------------------- | ------- | ---- | ------ |
| Id                        | string  |      | ○      |
| Name                      | string  |      |        |
| EmployeeNo                | string  | 可   |        |
| Initials                  | string  |      |        |
| Role                      | string  |      |        |
| Color                     | string  |      |        |
| CapacityHours             | decimal |      |        |
| Status                    | string  | 可   |        |
| InactiveAt                | string  | 可   |        |
| AvailabilityOverridesJson | string  | 可   |        |
| ExternalSource            | string  | 可   |        |
| ExternalId                | string  | 可   |        |

インデックス:

- 一意、値がある行のみ: `EmployeeNo`
- 一意、値がある行のみ: `ExternalSource`, `ExternalId`

## Projects

チームに所属するプロジェクトの永続化エンティティです。

| 列                  | 型     | NULL | 主キー |
| ------------------- | ------ | ---- | ------ |
| Id                  | string |      | ○      |
| TeamId              | string | 可   |        |
| Name                | string |      |        |
| Workspace           | string |      |        |
| ProjectNo           | string | 可   |        |
| CustomerName        | string | 可   |        |
| OrderingCompanyName | string | 可   |        |
| ProjectTypeId       | int    | 可   |        |
| ProjectTypeName     | string | 可   |        |
| LifecycleStatus     | string | 可   |        |
| RangeStart          | string |      |        |
| RangeEnd            | string |      |        |
| NextMilestoneTitle  | string |      |        |
| NextMilestoneDate   | string |      |        |
| Status              | string | 可   |        |
| ArchivedAt          | string | 可   |        |
| Version             | int    |      |        |
| ExternalSource      | string | 可   |        |
| ExternalId          | string | 可   |        |

インデックス:

- 一意、値がある行のみ: `ExternalSource`, `ExternalId`
- 検索: `TeamId`

## ProjectIssues

プロジェクト課題の永続化エンティティです。

| 列                 | 型     | NULL | 主キー |
| ------------------ | ------ | ---- | ------ |
| Id                 | string |      | ○      |
| ProjectId          | string |      |        |
| Title              | string |      |        |
| Body               | string |      |        |
| Status             | string |      |        |
| Priority           | string |      |        |
| Type               | string |      |        |
| AssigneeIdsJson    | string |      |        |
| TaskIdsJson        | string |      |        |
| RepliesJson        | string |      |        |
| DueDate            | string | 可   |        |
| CreatedAt          | string |      |        |
| UpdatedAt          | string |      |        |
| ClosedAt           | string | 可   |        |
| GitHubRepository   | string | 可   |        |
| GitHubIssueNumber  | int    | 可   |        |
| GitHubUrl          | string | 可   |        |
| GitHubState        | string | 可   |        |
| GitHubSyncStatus   | string | 可   |        |
| GitHubLastSyncedAt | string | 可   |        |

インデックス:

- 検索: `ProjectId`, `UpdatedAt`

## ProjectMembers

プロジェクトとメンバーの多対多関係を表します。

| 列          | 型     | NULL | 主キー |
| ----------- | ------ | ---- | ------ |
| ProjectId   | string |      | ○      |
| MemberId    | string |      | ○      |
| ProjectRole | string |      |        |

インデックス:

- 検索: `MemberId`

## ProjectWorkLogs

プロジェクトの作業時間記録エンティティです。

| 列                 | 型      | NULL | 主キー |
| ------------------ | ------- | ---- | ------ |
| Id                 | string  |      | ○      |
| ProjectId          | string  |      |        |
| Date               | string  |      |        |
| MemberId           | string  |      |        |
| Hours              | decimal |      |        |
| Category           | string  |      |        |
| Summary            | string  |      |        |
| Note               | string  | 可   |        |
| TaskId             | string  | 可   |        |
| IssueId            | string  | 可   |        |
| Billable           | bool    |      |        |
| CreatedBy          | string  |      |        |
| CreatedAt          | string  |      |        |
| UpdatedAt          | string  |      |        |
| DailyReportId      | string  | 可   |        |
| DailyReportEntryId | string  | 可   |        |

インデックス:

- 検索: `ProjectId`, `Date`
- 検索: `DailyReportId`

## DailyReports

複数案件の作業実績を一日単位でまとめる日報です。

| 列           | 型     | NULL | 主キー |
| ------------ | ------ | ---- | ------ |
| Id           | string |      | ○      |
| MemberId     | string |      |        |
| Date         | string |      |        |
| Status       | string |      |        |
| Summary      | string |      |        |
| Blockers     | string | 可   |        |
| NextPlan     | string | 可   |        |
| EntriesJson  | string |      |        |
| CommentsJson | string |      |        |
| SubmittedAt  | string | 可   |        |
| CreatedAt    | string |      |        |
| UpdatedAt    | string |      |        |
| Version      | int    |      |        |

インデックス:

- 一意: `MemberId`, `Date`

## DailyReportReads

日報コメントのユーザー別既読位置です。

| 列           | 型     | NULL | 主キー |
| ------------ | ------ | ---- | ------ |
| ReportId     | string |      | ○      |
| UserId       | string |      | ○      |
| CommentCount | int    |      |        |
| ReadAt       | string |      |        |

## DailyReportReminders

未提出の日報に対するチーム内リマインドです。

| 列                | 型     | NULL | 主キー |
| ----------------- | ------ | ---- | ------ |
| Id                | string |      | ○      |
| TeamId            | string |      |        |
| Date              | string |      |        |
| RecipientMemberId | string |      |        |
| SenderUserId      | string |      |        |
| SenderName        | string |      |        |
| CreatedAt         | string |      |        |
| ReadAt            | string | 可   |        |

インデックス:

- 検索: `TeamId`, `Date`, `RecipientMemberId`
- 検索: `RecipientMemberId`, `ReadAt`

## ProjectAssignments

案件単位の要員アサイン計画です。

| 列                | 型     | NULL | 主キー |
| ----------------- | ------ | ---- | ------ |
| Id                | string |      | ○      |
| ProjectId         | string |      |        |
| MemberId          | string |      |        |
| Role              | string |      |        |
| StartDate         | string |      |        |
| EndDate           | string |      |        |
| AllocationPercent | int    |      |        |
| Status            | string |      |        |
| ExternalSource    | string | 可   |        |
| ExternalId        | string | 可   |        |

インデックス:

- 検索: `ProjectId`, `MemberId`
- 一意、値がある行のみ: `ExternalSource`, `ExternalId`

## StaffingDemands

案件側で未充足となっている要員要求です。

| 列                | 型     | NULL | 主キー |
| ----------------- | ------ | ---- | ------ |
| Id                | string |      | ○      |
| ProjectId         | string |      |        |
| Role              | string |      |        |
| StartDate         | string |      |        |
| EndDate           | string |      |        |
| RequiredCount     | int    |      |        |
| AllocationPercent | int    |      |        |
| Status            | string |      |        |

インデックス:

- 検索: `ProjectId`, `Status`

## Attachments

プロジェクト内の課題、作業ログ、コメントに紐づく添付ファイルのメタデータです。

| 列               | 型     | NULL | 主キー |
| ---------------- | ------ | ---- | ------ |
| Id               | string |      | ○      |
| ProjectId        | string |      |        |
| OwnerType        | string |      |        |
| OwnerId          | string |      |        |
| ParentId         | string | 可   |        |
| FileName         | string |      |        |
| StorageKey       | string |      |        |
| ContentType      | string |      |        |
| SizeBytes        | long   |      |        |
| Sha256           | string |      |        |
| UploadedBy       | string |      |        |
| UploadedByUserId | string |      |        |
| UploadedAt       | string |      |        |

インデックス:

- 検索: `ProjectId`, `OwnerType`, `OwnerId`

## Calendars

プロジェクトに適用する稼働カレンダーのエンティティです。

| 列           | 型     | NULL | 主キー |
| ------------ | ------ | ---- | ------ |
| Id           | string |      | ○      |
| ProjectId    | string |      |        |
| Name         | string |      |        |
| WorkWeekJson | string |      |        |

## CalendarHolidays

カレンダー上の休日エンティティです。

| 列         | 型     | NULL | 主キー |
| ---------- | ------ | ---- | ------ |
| CalendarId | string |      | ○      |
| Date       | string |      | ○      |
| Name       | string |      |        |

## Tasks

ガントチャートのタスク・フェーズ・マイルストーンエンティティです。

| 列                 | 型      | NULL | 主キー |
| ------------------ | ------- | ---- | ------ |
| Id                 | string  |      | ○      |
| ProjectId          | string  |      |        |
| ParentId           | string  | 可   |        |
| Title              | string  |      |        |
| Type               | string  |      |        |
| Status             | string  |      |        |
| Start              | string  |      |        |
| End                | string  |      |        |
| Progress           | int     |      |        |
| Color              | string  |      |        |
| Expanded           | bool    | 可   |        |
| SortOrder          | int     |      |        |
| Description        | string  | 可   |        |
| EffortHours        | decimal | 可   |        |
| ActualStart        | string  | 可   |        |
| ActualEnd          | string  | 可   |        |
| BaselineStart      | string  | 可   |        |
| BaselineEnd        | string  | 可   |        |
| BaselineCapturedAt | string  | 可   |        |
| ChecklistJson      | string  | 可   |        |
| CommentsJson       | string  | 可   |        |
| LinksJson          | string  | 可   |        |
| ExternalSource     | string  | 可   |        |
| ExternalId         | string  | 可   |        |

インデックス:

- 検索: `ProjectId`, `SortOrder`
- 検索: `ProjectId`, `Type`, `Status`

## TaskAssignments

タスクと担当者の割当エンティティです。

| 列       | 型      | NULL | 主キー |
| -------- | ------- | ---- | ------ |
| TaskId   | string  |      | ○      |
| MemberId | string  |      | ○      |
| Percent  | decimal | 可   |        |

インデックス:

- 検索: `MemberId`

## TaskDependencies

タスク間の先行依存関係エンティティです。

| 列              | 型     | NULL | 主キー |
| --------------- | ------ | ---- | ------ |
| TaskId          | string |      | ○      |
| DependsOnTaskId | string |      | ○      |

## ScheduleChangeLogs

タスクの計画変更を分析するための履歴エンティティです。

| 列          | 型     | NULL | 主キー |
| ----------- | ------ | ---- | ------ |
| Id          | string |      | ○      |
| ProjectId   | string |      |        |
| TaskId      | string |      |        |
| Field       | string |      |        |
| BeforeValue | string | 可   |        |
| AfterValue  | string | 可   |        |
| DeltaDays   | int    | 可   |        |
| ChangedAt   | string |      |        |
| ChangedBy   | string |      |        |
| Reason      | string | 可   |        |

インデックス:

- 検索: `ProjectId`, `ChangedAt`

## ImportJobs

外部ファイル取込の状態を管理するエンティティです。

| 列          | 型     | NULL | 主キー |
| ----------- | ------ | ---- | ------ |
| Id          | string |      | ○      |
| ProjectId   | string |      |        |
| Source      | string |      |        |
| FileName    | string |      |        |
| Status      | string |      |        |
| CreatedAt   | string |      |        |
| AppliedAt   | string | 可   |        |
| PayloadJson | string | 可   |        |

## AuditLogs

認証・権限・データ変更を追跡する監査ログです。

| 列         | 型     | NULL | 主キー |
| ---------- | ------ | ---- | ------ |
| Id         | string |      | ○      |
| UserId     | string |      |        |
| UserName   | string |      |        |
| Action     | string |      |        |
| ScopeType  | string |      |        |
| ScopeId    | string | 可   |        |
| TargetType | string | 可   |        |
| TargetId   | string | 可   |        |
| DetailJson | string | 可   |        |
| IpAddress  | string | 可   |        |
| CreatedAt  | string |      |        |

インデックス:

- 検索: `ScopeType`, `ScopeId`, `CreatedAt`
- 検索: `UserId`, `CreatedAt`

## ProjectOverviews

案件の目的や対象範囲などを共有する概要です。日程とは独立したバージョンで保存します。

| 列        | 型     | NULL | 主キー |
| --------- | ------ | ---- | ------ |
| ProjectId | string |      | ○      |
| Body      | string |      |        |
| Version   | int    |      |        |
| UpdatedAt | string |      |        |
| UpdatedBy | string |      |        |

## ProjectLinks

案件の関連資料や環境へのリンクです。

| 列        | 型     | NULL | 主キー |
| --------- | ------ | ---- | ------ |
| Id        | string |      | ○      |
| ProjectId | string |      |        |
| Title     | string |      |        |
| Url       | string |      |        |
| Category  | string |      |        |
| Note      | string | 可   |        |
| SortOrder | int    |      |        |
| CreatedAt | string |      |        |
| CreatedBy | string |      |        |
| UpdatedAt | string |      |        |
| UpdatedBy | string |      |        |

インデックス:

- 検索: `ProjectId`, `SortOrder`

## PjmgtIntegrationSettings

PJMGT連携の接続設定と最終実行状態です。

| 列                      | 型     | NULL | 主キー |
| ----------------------- | ------ | ---- | ------ |
| Id                      | string |      | ○      |
| BaseUrl                 | string |      |        |
| ExcludePastProjects     | bool   |      |        |
| LastConnectionCheckedAt | string | 可   |        |
| LastConnectionSucceeded | bool   | 可   |        |
| LastConnectionMessage   | string | 可   |        |
| LastSyncedAt            | string | 可   |        |
| LastSyncSummaryJson     | string | 可   |        |
