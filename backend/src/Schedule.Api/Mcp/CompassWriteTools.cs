using System.ComponentModel;
using ModelContextProtocol.Server;
using Schedule.Api.Application;
using Schedule.Api.Contracts;

namespace Schedule.Api.Mcp;

/// <summary>AIツールへ公開する更新操作です。更新を許可したアクセスキーと、画面と同じ案件権限の両方が必要です。</summary>
[McpServerToolType]
public sealed class CompassWriteTools(
    IHttpContextAccessor httpContextAccessor,
    ScheduleService schedules,
    ProjectActivityService activities,
    AuditLogService auditLogs) : CompassToolBase(httpContextAccessor, auditLogs)
{
    [McpServerTool(Name = "update_task_progress", Title = "タスクの進捗を更新", ReadOnly = false, Destructive = true, Idempotent = true, OpenWorld = false)]
    [Description("タスクの状態・進捗・実績日を更新します。担当者本人か、案件のPM・PLだけが更新できます。計画の日程は変わりません。")]
    public async Task<string> UpdateTaskProgressAsync(
        [Description("案件ID")] string projectId,
        [Description("search_tasksで調べたタスクID")] string taskId,
        [Description("状態。notStarted（未着手）、inProgress（進行中）、done（完了）、delayed（遅延）のいずれか")] string status,
        [Description("進捗率（0〜100）。完了なら100")] int progress,
        [Description("実際の開始日（YYYY-MM-DD）。省略すると今の値を残します")] string? actualStart = null,
        [Description("実際の終了日（YYYY-MM-DD）。省略すると今の値を残します")] string? actualEnd = null,
        CancellationToken cancellationToken = default)
    {
        var result = await WriteAsync(async user =>
        {
            var current = await activities.FindTaskForUpdateAsync(projectId, taskId, user, cancellationToken);
            return current is null
                ? null
                : await schedules.UpdateTaskActualAsync(
                    projectId,
                    taskId,
                    new UpdateTaskActualRequest(
                        status,
                        progress,
                        actualStart ?? current.ActualStart,
                        actualEnd ?? current.ActualEnd,
                        null),
                    user,
                    cancellationToken);
        });
        var task = result.Tasks.First(item => item.Id == taskId);
        return Serialize(new { task.Id, task.Title, task.Status, task.Progress, task.ActualStart, task.ActualEnd });
    }

    [McpServerTool(Name = "preview_task_date_change", Title = "日程変更の影響を確認", ReadOnly = true, Destructive = false, OpenWorld = false)]
    [Description("タスクの日程を変えた場合に、合わせて動かす後続タスクと新しい日程を返します。まだ変更はしません。change_task_datesの前に必ず使います。")]
    public async Task<string> PreviewTaskDateChangeAsync(
        [Description("案件ID")] string projectId,
        [Description("search_tasksで調べたタスクID")] string taskId,
        [Description("新しい開始日（YYYY-MM-DD）")] string start,
        [Description("新しい終了日（YYYY-MM-DD）")] string end,
        CancellationToken cancellationToken = default) =>
        Serialize(await WriteAsync(user =>
            activities.PreviewTaskDatesAsync(projectId, taskId, start, end, user, cancellationToken)));

    [McpServerTool(Name = "change_task_dates", Title = "タスクの日程を変更", ReadOnly = false, Destructive = true, Idempotent = false, OpenWorld = false)]
    [Description("タスクの日程を変更します。案件のPM・PLだけが使えます。preview_task_date_changeの結果を利用者に示し、後続も動かすかと変更理由の了承を得てから使ってください。")]
    public async Task<string> ChangeTaskDatesAsync(
        [Description("案件ID")] string projectId,
        [Description("タスクID")] string taskId,
        [Description("新しい開始日（YYYY-MM-DD）")] string start,
        [Description("新しい終了日（YYYY-MM-DD）")] string end,
        [Description("利用者が述べた変更理由。変更履歴に残ります")] string reason,
        [Description("影響する後続タスクも合わせて動かすか")] bool shiftSuccessors,
        [Description("preview_task_date_changeが返したscheduleVersion")] int scheduleVersion,
        CancellationToken cancellationToken = default)
    {
        var result = await WriteAsync(user => activities.ChangeTaskDatesAsync(
            projectId,
            taskId,
            new ChangeTaskDatesRequest(start, end, reason, shiftSuccessors, scheduleVersion),
            user,
            cancellationToken));
        return Serialize(new
        {
            result.ScheduleVersion,
            changed = result.Task,
            movedSuccessors = shiftSuccessors ? result.Successors : [],
            overlappingSuccessorsNotMoved = shiftSuccessors ? [] : result.Successors.Select(move => move.Title)
        });
    }

    [McpServerTool(Name = "add_task_comment", Title = "タスクにコメント", ReadOnly = false, Destructive = false, Idempotent = false, OpenWorld = false)]
    [Description("タスクへ、利用者本人の名前でコメントを追加します。")]
    public async Task<string> AddTaskCommentAsync(
        [Description("案件ID")] string projectId,
        [Description("タスクID")] string taskId,
        [Description("コメント本文（Markdown）")] string body,
        CancellationToken cancellationToken = default) =>
        Serialize(await WriteAsync(user =>
            activities.AddTaskCommentAsync(projectId, taskId, body, user, cancellationToken)));

    [McpServerTool(Name = "create_issue", Title = "課題を登録", ReadOnly = false, Destructive = false, Idempotent = false, OpenWorld = false)]
    [Description("案件に課題を登録します。")]
    public async Task<string> CreateIssueAsync(
        [Description("案件ID")] string projectId,
        [Description("課題名")] string title,
        [Description("内容（Markdown）")] string body,
        [Description("種類。bug（不具合）、change（変更）、question（確認）、risk（リスク）、task（作業）のいずれか")] string type = "task",
        [Description("優先度。critical（緊急）、high（高）、medium（中）、low（低）のいずれか")] string priority = "medium",
        [Description("期限（YYYY-MM-DD）")] string? dueDate = null,
        [Description("関連するタスクID")] string[]? taskIds = null,
        CancellationToken cancellationToken = default)
    {
        var issue = await WriteAsync(user => activities.AddIssueAsync(
            projectId,
            new AddProjectIssueRequest(title, body, type, priority, dueDate, taskIds ?? []),
            user,
            cancellationToken));
        return Serialize(new { issue.Id, issue.Title, issue.Status, issue.Priority, issue.DueDate });
    }

    [McpServerTool(Name = "update_issue", Title = "課題を更新", ReadOnly = false, Destructive = true, Idempotent = false, OpenWorld = false)]
    [Description("課題の状態を変えるか、返信を追加します。課題IDはget_project_statusで調べます。")]
    public async Task<string> UpdateIssueAsync(
        [Description("案件ID")] string projectId,
        [Description("課題ID")] string issueId,
        [Description("状態。open（未対応）、inProgress（対応中）、blocked（ブロック）、resolved（解決）、closed（クローズ）のいずれか。変えない場合は省略")] string? status = null,
        [Description("追加する返信（Markdown）。不要なら省略")] string? reply = null,
        CancellationToken cancellationToken = default)
    {
        var issue = await WriteAsync(user => activities.UpdateIssueAsync(
            projectId, issueId, new UpdateProjectIssueRequest(status, reply), user, cancellationToken));
        return Serialize(new { issue.Id, issue.Title, issue.Status, replyCount = issue.Replies.Count });
    }
}
