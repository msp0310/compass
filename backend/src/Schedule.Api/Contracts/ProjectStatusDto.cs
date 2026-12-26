namespace Schedule.Api.Contracts;

/// <summary>案件の現在の状況を、文章で説明できる粒度にまとめた読み取り専用の結果です。</summary>
public sealed record ProjectStatusDto(
    string ProjectId,
    string ProjectName,
    string? ProjectNo,
    string LifecycleStatus,
    string AsOfDate,
    string RangeStart,
    string RangeEnd,
    int ScheduleVersion,
    ProjectProgressDto Progress,
    StatusListDto<LateTaskDto> LateTasks,
    StatusListDto<StatusTaskDto> TasksEndingSoon,
    StatusListDto<StatusTaskDto> UpcomingMilestones,
    StatusListDto<StatusIssueDto> OpenIssues,
    StatusListDto<StatusScheduleChangeDto> RecentScheduleChanges);

/// <summary>件数が多い場合に一部だけを返したことが分かる一覧です。</summary>
public sealed record StatusListDto<T>(int Total, IReadOnlyList<T> Items);

/// <summary>作業タスクだけを数えた進捗です。予定完了数は、終了予定日が基準日より前のタスク数です。</summary>
public sealed record ProjectProgressDto(
    int TaskCount,
    int CompletedCount,
    int PlannedCompletedCount,
    int InProgressCount,
    int AverageProgressPercent);

/// <summary>状況説明に必要な項目へ絞ったタスクです。</summary>
public sealed record StatusTaskDto(
    string Id,
    string Title,
    string? Phase,
    string Type,
    string Status,
    int Progress,
    string Start,
    string End,
    IReadOnlyList<string> Assignees);

/// <summary>遅れているタスクと、依存関係をたどって影響を受けうる未完了のタスクです。</summary>
public sealed record LateTaskDto(
    StatusTaskDto Task,
    int DaysOverdue,
    StatusListDto<StatusTaskDto> AffectedTasks);

/// <summary>未解決の課題です。</summary>
public sealed record StatusIssueDto(
    string Id,
    string Title,
    string Type,
    string Status,
    string Priority,
    string? DueDate,
    IReadOnlyList<string> Assignees,
    string UpdatedAt);

/// <summary>開始日または終了日の変更です。</summary>
public sealed record StatusScheduleChangeDto(
    string TaskTitle,
    string Field,
    string? Before,
    string? After,
    int? DeltaDays,
    string? Reason,
    string ChangedBy,
    string ChangedAt);
