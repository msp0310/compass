namespace Schedule.Api.Contracts;

/// <summary>課題を1件追加する要求です。</summary>
public sealed record AddProjectIssueRequest(
    string Title,
    string Body,
    string Type,
    string Priority,
    string? DueDate,
    IReadOnlyList<string> TaskIds);

/// <summary>課題の状態変更と返信を行う要求です。省略した項目は変更しません。</summary>
public sealed record UpdateProjectIssueRequest(string? Status, string? Reply);

/// <summary>タスクの計画日を変更する要求です。影響を確認したときの案件バージョンを指定します。</summary>
public sealed record ChangeTaskDatesRequest(
    string Start,
    string End,
    string Reason,
    bool ShiftSuccessors,
    int ScheduleVersion);

/// <summary>日程変更の対象と、合わせて動かす後続タスクです。</summary>
public sealed record TaskDateChangePreviewDto(
    int ScheduleVersion,
    TaskDateMoveDto Task,
    IReadOnlyList<TaskDateMoveDto> Successors,
    IReadOnlyList<string> NotMovedBecauseStarted,
    string ProjectRangeEnd,
    bool ExceedsProjectRange);

/// <summary>タスク1件の変更前後の日程です。</summary>
public sealed record TaskDateMoveDto(
    string TaskId,
    string Title,
    string Type,
    string BeforeStart,
    string BeforeEnd,
    string AfterStart,
    string AfterEnd,
    string? CausedBy);
