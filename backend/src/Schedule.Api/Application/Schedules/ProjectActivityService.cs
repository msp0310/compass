using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>
/// 案件全体を送り直さずに、課題・コメント・タスク日程を1件ずつ更新します。
/// 画面の古い内容で上書きされないよう、画面の保存と同じ案件バージョンを進めます。
/// </summary>
public sealed class ProjectActivityService(
    ScheduleDbContext db,
    ProjectAuthorizationService authorization,
    AuditLogService auditLogs,
    TaskChangeRecorder changeRecorder)
{
    private const int MaxTextLength = 5_000;
    private static readonly string[] IssueStatuses = ["open", "inProgress", "blocked", "resolved", "closed"];
    private static readonly string[] IssuePriorities = ["critical", "high", "medium", "low"];
    private static readonly string[] IssueTypes = ["bug", "change", "question", "risk", "task"];

    /// <summary>課題を追加します。</summary>
    public async Task<ProjectIssueDto?> AddIssueAsync(
        string projectId,
        AddProjectIssueRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanComment, cancellationToken);
        var title = RequireText(request.Title, "課題名", 200);
        var body = OptionalText(request.Body, "課題の内容");
        RequireValue(request.Type, IssueTypes, "課題の種類");
        RequireValue(request.Priority, IssuePriorities, "優先度");
        var dueDate = request.DueDate is null ? null : RequireDate(request.DueDate, "期限");
        var project = await FindProjectAsync(projectId, cancellationToken);
        if (project is null) return null;
        var taskIds = request.TaskIds.Distinct().ToArray();
        if (await db.Tasks.CountAsync(task => task.ProjectId == projectId && taskIds.Contains(task.Id), cancellationToken)
            != taskIds.Length)
            throw new ArgumentException("関連タスクが見つかりません。");

        var now = Now();
        var issue = ScheduleMapper.ToEntity(
            new ProjectIssueDto(
                $"issue-{Guid.NewGuid():N}", title, body, "open", request.Priority, request.Type,
                [], taskIds, dueDate, now, now, null, [], null),
            projectId);
        db.ProjectIssues.Add(issue);
        await SaveAsync(project, user, "issue.create", "issue", issue.Id, new { issue.Title }, cancellationToken);
        return ScheduleMapper.ToDto(issue);
    }

    /// <summary>課題の状態を変更し、必要なら返信を追加します。</summary>
    public async Task<ProjectIssueDto?> UpdateIssueAsync(
        string projectId,
        string issueId,
        UpdateProjectIssueRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanComment, cancellationToken);
        if (request.Status is null && string.IsNullOrWhiteSpace(request.Reply))
            throw new ArgumentException("状態か返信のどちらかを指定してください。");
        if (request.Status is not null) RequireValue(request.Status, IssueStatuses, "課題の状態");
        var project = await FindProjectAsync(projectId, cancellationToken);
        var issue = await db.ProjectIssues.FirstOrDefaultAsync(
            entity => entity.ProjectId == projectId && entity.Id == issueId,
            cancellationToken);
        if (project is null || issue is null) return null;

        var now = Now();
        if (request.Status is not null)
        {
            issue.Status = request.Status;
            issue.ClosedAt = request.Status is "resolved" or "closed" ? issue.ClosedAt ?? now : null;
        }
        if (!string.IsNullOrWhiteSpace(request.Reply))
        {
            var reply = new ProjectIssueReplyDto(
                $"reply-{Guid.NewGuid():N}", RequireText(request.Reply, "返信", MaxTextLength), user.Name, user.MemberId, now, null);
            issue.RepliesJson = ScheduleMapper.WriteJson(
                ScheduleMapper.ToDto(issue).Replies.Append(reply).ToArray()) ?? "[]";
        }
        issue.UpdatedAt = now;
        await SaveAsync(project, user, "issue.update", "issue", issue.Id, new { issue.Title, request.Status, Replied = request.Reply is not null }, cancellationToken);
        return ScheduleMapper.ToDto(issue);
    }

    /// <summary>タスクへコメントを追加します。投稿者はログイン利用者で固定します。</summary>
    public async Task<TaskCommentDto?> AddTaskCommentAsync(
        string projectId,
        string taskId,
        string body,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanComment, cancellationToken);
        var text = RequireText(body, "コメント", MaxTextLength);
        var project = await FindProjectAsync(projectId, cancellationToken);
        var task = await FindTaskAsync(projectId, taskId, cancellationToken);
        if (project is null || task is null) return null;

        var comment = new TaskCommentDto($"comment-{Guid.NewGuid():N}", user.Name, text, Now());
        task.CommentsJson = ScheduleMapper.WriteJson(
            (ScheduleMapper.ToDto(task).Comments ?? []).Append(comment).ToArray());
        await SaveAsync(project, user, "task.comment.add", "task", task.Id, new { task.Title }, cancellationToken);
        return comment;
    }

    /// <summary>実績の一部だけを更新するときに、残す値の元になる現在のタスクを返します。</summary>
    public async Task<ScheduleTaskDto?> FindTaskForUpdateAsync(
        string projectId,
        string taskId,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanEnterActual, cancellationToken);
        var task = await db.Tasks
            .AsNoTracking()
            .FirstOrDefaultAsync(entity => entity.ProjectId == projectId && entity.Id == taskId, cancellationToken);
        return task is null ? null : ScheduleMapper.ToDto(task);
    }

    /// <summary>日程を変更せずに、変更した場合の影響を返します。</summary>
    public async Task<TaskDateChangePreviewDto?> PreviewTaskDatesAsync(
        string projectId,
        string taskId,
        string start,
        string end,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanEditPlan, cancellationToken);
        var project = await db.Projects.WithScheduleDetails()
            .AsNoTracking()
            .FirstOrDefaultAsync(entity => entity.Id == projectId, cancellationToken);
        var change = project is null ? null : PrepareDateChange(project, taskId, start, end);
        return change is null ? null : ToPreview(project!, change);
    }

    /// <summary>
    /// 計画の編集権限を持つ利用者が、作業・マイルストーンの日程を理由付きで変更します。
    /// 確認した影響と異なる結果にならないよう、確認時の案件バージョンを必須にします。
    /// </summary>
    public async Task<TaskDateChangePreviewDto?> ChangeTaskDatesAsync(
        string projectId,
        string taskId,
        ChangeTaskDatesRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await RequireAsync(projectId, user, access => access.CanEditPlan, cancellationToken);
        var reason = RequireText(request.Reason, "変更理由", 500);
        var project = await db.Projects.WithScheduleDetails()
            .FirstOrDefaultAsync(entity => entity.Id == projectId, cancellationToken);
        if (project is null) return null;
        if (project.Version != request.ScheduleVersion) throw new ScheduleConflictException(project.Version);
        var change = PrepareDateChange(project, taskId, request.Start, request.End);
        if (change is null) return null;

        var before = TaskChangeRecorder.Capture(project);
        var taskById = project.Tasks.ToDictionary(task => task.Id);
        var updates = new List<(string Id, string Start, string End)> { (taskId, request.Start, request.End) };
        if (request.ShiftSuccessors)
            updates.AddRange(change.Plan.Moves.Select(move => (move.Before.Id, move.Start, move.End)));
        foreach (var update in updates)
        {
            taskById[update.Id].Start = update.Start;
            taskById[update.Id].End = update.End;
        }
        foreach (var update in updates)
            ParentScheduleCalculator.UpdateAncestorDates(project.Tasks, taskById[update.Id].ParentId);

        changeRecorder.Record(
            projectId,
            before,
            project.Tasks.Select(ScheduleMapper.ToDto).ToArray(),
            Now(),
            user.Name,
            reason);
        var result = ToPreview(project, change);
        await SaveAsync(
            project, user, "task.dates.change", "task", taskId,
            new { change.Edited.Title, request.Start, request.End, reason, MovedSuccessors = updates.Count - 1 },
            cancellationToken);
        return result with { ScheduleVersion = project.Version };
    }

    private sealed record DateChange(ScheduleTaskDto Edited, string Start, string End, CascadePlan Plan);

    private static DateChange? PrepareDateChange(ProjectEntity project, string taskId, string start, string end)
    {
        RequireDate(start, "開始日");
        RequireDate(end, "終了日");
        if (string.CompareOrdinal(start, end) > 0) throw new ArgumentException("終了日は開始日以降を指定してください。");
        var tasks = project.Tasks.OrderBy(task => task.SortOrder).Select(ScheduleMapper.ToDto).ToArray();
        var edited = tasks.FirstOrDefault(task => task.Id == taskId);
        if (edited is null || project.Calendar is null) return null;
        if (edited.Type is not ("task" or "milestone"))
            throw new ArgumentException("工程の日程は配下のタスクから決まるため、直接は変更できません。");
        if (edited.Type == "milestone" && start != end)
            throw new ArgumentException("マイルストーンの開始日と終了日は同じ日を指定してください。");

        // 親工程を前提とするタスクにも遅れが伝わるよう、親の期間も更新してから比較します。
        var changed = project.Tasks
            .Select(task => new TaskEntity
            {
                Id = task.Id,
                ParentId = task.ParentId,
                Type = task.Type,
                Start = task.Id == taskId ? start : task.Start,
                End = task.Id == taskId ? end : task.End
            })
            .ToArray();
        ParentScheduleCalculator.UpdateAncestorDates(changed, edited.ParentId);
        var rangeById = changed.ToDictionary(task => task.Id);
        var after = tasks
            .Select(task => task with { Start = rangeById[task.Id].Start, End = rangeById[task.Id].End })
            .ToArray();
        return new DateChange(
            edited,
            start,
            end,
            DependencyCascadePlanner.Plan(tasks, after, ScheduleMapper.ToDto(project.Calendar)));
    }

    private static TaskDateChangePreviewDto ToPreview(ProjectEntity project, DateChange change)
    {
        var titleById = project.Tasks.ToDictionary(task => task.Id, task => task.Title);
        return new TaskDateChangePreviewDto(
            project.Version,
            new TaskDateMoveDto(change.Edited.Id, change.Edited.Title, change.Edited.Type, change.Edited.Start, change.Edited.End, change.Start, change.End, null),
            change.Plan.Moves
                .Select(move => new TaskDateMoveDto(
                    move.Before.Id, move.Before.Title, move.Before.Type, move.Before.Start, move.Before.End,
                    move.Start, move.End, titleById.GetValueOrDefault(move.CauseTaskId)))
                .ToArray(),
            change.Plan.Held.Select(task => task.Title).ToArray(),
            project.RangeEnd,
            change.Plan.Moves.Any(move => string.CompareOrdinal(move.End, project.RangeEnd) > 0) ||
                string.CompareOrdinal(change.End, project.RangeEnd) > 0);
    }

    private async Task RequireAsync(
        string projectId,
        AuthUserDto user,
        Func<ProjectAccessDto, bool> isAllowed,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanView || !isAllowed(access)) throw new ProjectAccessDeniedException();
    }

    private Task<ProjectEntity?> FindProjectAsync(string projectId, CancellationToken cancellationToken) =>
        db.Projects.FirstOrDefaultAsync(project => project.Id == projectId, cancellationToken);

    private Task<TaskEntity?> FindTaskAsync(string projectId, string taskId, CancellationToken cancellationToken) =>
        db.Tasks.FirstOrDefaultAsync(task => task.ProjectId == projectId && task.Id == taskId, cancellationToken);

    private async Task SaveAsync(
        ProjectEntity project,
        AuthUserDto user,
        string action,
        string targetType,
        string targetId,
        object detail,
        CancellationToken cancellationToken)
    {
        project.Version += 1;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ScheduleConflictException(project.Version);
        }
        await auditLogs.RecordAsync(user, action, "project", project.Id, targetType, targetId, detail, cancellationToken);
    }

    private static string Now() => DateTimeOffset.UtcNow.ToString("O");

    private static string RequireText(string? value, string label, int maxLength)
    {
        var text = value?.Trim() ?? "";
        if (text.Length == 0) throw new ArgumentException($"{label}を入力してください。");
        return text.Length <= maxLength
            ? text
            : throw new ArgumentException($"{label}は{maxLength:N0}文字以内で入力してください。");
    }

    private static string OptionalText(string? value, string label) =>
        string.IsNullOrWhiteSpace(value) ? "" : RequireText(value, label, MaxTextLength);

    private static void RequireValue(string? value, string[] allowed, string label)
    {
        if (!allowed.Contains(value))
            throw new ArgumentException($"{label}は{string.Join("、", allowed)}のいずれかを指定してください。");
    }

    private static string RequireDate(string value, string label) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? value
            : throw new ArgumentException($"{label}はYYYY-MM-DD形式で指定してください。");
}
