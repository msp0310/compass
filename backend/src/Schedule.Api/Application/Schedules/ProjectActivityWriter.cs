using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>課題、作業時間、コメントを差分反映します。保存の確定は呼び出し側が行います。</summary>
public sealed class ProjectActivityWriter(ScheduleDbContext db)
{
    /// <summary>課題をID単位で追加・更新・削除します。</summary>
    public void ReplaceIssues(ProjectEntity project, IReadOnlyList<ProjectIssueDto> issues)
    {
        var issueIds = issues.Select(issue => issue.Id).ToHashSet();
        var existingIssues = project.Issues.ToDictionary(issue => issue.Id);
        var removedIssues = project.Issues.Where(issue => !issueIds.Contains(issue.Id)).ToArray();
        foreach (var removedIssue in removedIssues)
        {
            project.Issues.Remove(removedIssue);
        }
        db.ProjectIssues.RemoveRange(removedIssues);

        foreach (var dto in issues)
        {
            if (!existingIssues.TryGetValue(dto.Id, out var entity))
            {
                project.Issues.Add(ScheduleMapper.ToEntity(dto, project.Id));
                continue;
            }

            ApplyIssue(entity, dto);
        }
    }

    /// <summary>作業時間をID単位で追加・更新・削除します。</summary>
    public void ReplaceWorkLogs(ProjectEntity project, IReadOnlyList<ProjectWorkLogDto> workLogs)
    {
        var workLogIds = workLogs.Select(workLog => workLog.Id).ToHashSet();
        var existingWorkLogs = project.WorkLogs.ToDictionary(workLog => workLog.Id);
        var removedWorkLogs = project.WorkLogs
            .Where(workLog => workLog.DailyReportId is null && !workLogIds.Contains(workLog.Id))
            .ToArray();
        foreach (var removedWorkLog in removedWorkLogs)
        {
            project.WorkLogs.Remove(removedWorkLog);
        }
        db.ProjectWorkLogs.RemoveRange(removedWorkLogs);

        foreach (var dto in workLogs)
        {
            if (!existingWorkLogs.TryGetValue(dto.Id, out var entity))
            {
                project.WorkLogs.Add(ScheduleMapper.ToEntity(dto, project.Id));
                continue;
            }

            // 日報連携の実績は日報APIを正本とし、案件画面の古い状態で上書きしません。
            if (entity.DailyReportId is not null)
            {
                continue;
            }

            ApplyWorkLog(entity, dto);
        }
    }

    /// <summary>本人が入力した作業実績だけを追加・更新・削除します。</summary>
    public void ReplaceOwnedWorkLogs(
        ProjectEntity project,
        IReadOnlyList<ProjectWorkLogDto> workLogs,
        AuthUserDto user)
    {
        if (string.IsNullOrWhiteSpace(user.MemberId)) throw new ProjectAccessDeniedException();

        var incomingById = workLogs.ToDictionary(log => log.Id);
        foreach (var existing in project.WorkLogs.Where(log =>
                     log.DailyReportId is not null || log.MemberId != user.MemberId))
        {
            if (!incomingById.TryGetValue(existing.Id, out var incoming) ||
                !SchedulePlanComparer.JsonEquals(ScheduleMapper.ToDto(existing), incoming))
            {
                throw new ProjectAccessDeniedException();
            }
        }

        var ownedIncoming = workLogs
            .Where(log => log.MemberId == user.MemberId && log.DailyReportId is null)
            .ToArray();
        if (workLogs.Any(log =>
                log.MemberId != user.MemberId &&
                project.WorkLogs.All(existing => existing.Id != log.Id)))
        {
            throw new ProjectAccessDeniedException();
        }

        var ownedIds = ownedIncoming.Select(log => log.Id).ToHashSet();
        var removed = project.WorkLogs
            .Where(log => log.MemberId == user.MemberId &&
                          log.DailyReportId is null &&
                          !ownedIds.Contains(log.Id))
            .ToArray();
        foreach (var entity in removed) project.WorkLogs.Remove(entity);
        db.ProjectWorkLogs.RemoveRange(removed);

        foreach (var dto in ownedIncoming)
        {
            var existing = project.WorkLogs.FirstOrDefault(log => log.Id == dto.Id);
            var normalized = dto with
            {
                MemberId = user.MemberId,
                CreatedBy = existing?.CreatedBy ?? user.Name,
                CreatedAt = existing?.CreatedAt ?? dto.CreatedAt
            };
            if (existing is null)
            {
                project.WorkLogs.Add(ScheduleMapper.ToEntity(normalized, project.Id));
            }
            else
            {
                ApplyWorkLog(existing, normalized);
            }
        }
    }

    /// <summary>既存コメントの改ざんを防ぎ、新しいコメントの投稿者をログイン利用者で確定します。</summary>
    public void ApplyTaskComments(
        IReadOnlyList<TaskEntity> tasks,
        IReadOnlyList<ScheduleTaskDto> requestedTasks,
        AuthUserDto user)
    {
        var requestedById = requestedTasks.ToDictionary(task => task.Id);
        foreach (var task in tasks)
        {
            if (!requestedById.TryGetValue(task.Id, out var requested))
            {
                throw new ProjectAccessDeniedException();
            }
            var existing = ScheduleMapper.ToDto(task).Comments ?? [];
            var incoming = requested.Comments ?? [];
            var existingById = existing.ToDictionary(comment => comment.Id);
            if (existing.Any(comment =>
                    incoming.All(candidate => candidate.Id != comment.Id)) ||
                incoming.Any(comment =>
                    existingById.TryGetValue(comment.Id, out var original) && original != comment))
            {
                throw new ProjectAccessDeniedException();
            }

            var normalized = incoming.Select(comment =>
                existingById.TryGetValue(comment.Id, out var original)
                    ? original
                    : comment with
                    {
                        Author = user.Name,
                        CreatedAt = DateTimeOffset.UtcNow.ToString("O")
                    }).ToArray();
            task.CommentsJson = ScheduleMapper.WriteJson(normalized) ?? "[]";
        }
    }

    /// <summary>1件の課題と将来のGitHub連携情報を更新します。</summary>
    private static void ApplyIssue(ProjectIssueEntity entity, ProjectIssueDto dto)
    {
        entity.Title = dto.Title;
        entity.Body = dto.Body;
        entity.Status = dto.Status;
        entity.Priority = dto.Priority;
        entity.Type = dto.Type;
        entity.AssigneeIdsJson = ScheduleMapper.WriteJson(dto.AssigneeIds.Distinct().ToArray()) ?? "[]";
        entity.TaskIdsJson = ScheduleMapper.WriteJson(dto.TaskIds.Distinct().ToArray()) ?? "[]";
        entity.RepliesJson = ScheduleMapper.WriteJson(dto.Replies) ?? "[]";
        entity.DueDate = dto.DueDate;
        entity.CreatedAt = dto.CreatedAt;
        entity.UpdatedAt = dto.UpdatedAt;
        entity.ClosedAt = dto.ClosedAt;
        entity.GitHubRepository = dto.Github?.Repository;
        entity.GitHubIssueNumber = dto.Github?.IssueNumber;
        entity.GitHubUrl = dto.Github?.Url;
        entity.GitHubState = dto.Github?.State;
        entity.GitHubSyncStatus = dto.Github?.SyncStatus;
        entity.GitHubLastSyncedAt = dto.Github?.LastSyncedAt;
    }

    /// <summary>1件の作業時間記録を更新します。</summary>
    private static void ApplyWorkLog(ProjectWorkLogEntity entity, ProjectWorkLogDto dto)
    {
        entity.Date = dto.Date;
        entity.MemberId = dto.MemberId;
        entity.Hours = dto.Hours;
        entity.Category = dto.Category;
        entity.Summary = dto.Summary;
        entity.Note = dto.Note;
        entity.TaskId = dto.TaskId;
        entity.IssueId = dto.IssueId;
        entity.Billable = dto.Billable;
        entity.CreatedBy = dto.CreatedBy;
        entity.CreatedAt = dto.CreatedAt;
        entity.UpdatedAt = dto.UpdatedAt;
        entity.DailyReportId = dto.DailyReportId;
        entity.DailyReportEntryId = dto.DailyReportEntryId;
    }
}
