using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>権限とバージョンを検証し、案件スケジュールの保存を確定します。</summary>
public sealed class ScheduleService(
    ScheduleDbContext db,
    ProjectAuthorizationService authorization,
    AuditLogService auditLogs,
    ScheduleQueryService queries,
    ProjectPlanWriter planWriter,
    ProjectActivityWriter activityWriter,
    TaskChangeRecorder changeRecorder)
{
    /// <summary>期待バージョンを検証し、プロジェクト単位でスケジュールを保存します。</summary>
    public async Task<SaveScheduleResponse?> SaveProjectScheduleAsync(
        string projectId,
        SaveScheduleRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        var existingProject = await db.Projects.WithScheduleDetails()
            .FirstOrDefaultAsync(project => project.Id == projectId, cancellationToken);
        if (existingProject is null || existingProject.Calendar is null)
        {
            return null;
        }

        if (request.ExpectedVersion is not null && request.ExpectedVersion != existingProject.Version)
        {
            throw new ScheduleConflictException(existingProject.Version);
        }

        if (!access.CanEditPlan)
        {
            return await SaveRestrictedActivityAsync(
                existingProject,
                request,
                access,
                user,
                cancellationToken);
        }

        var oldTasks = TaskChangeRecorder.Capture(existingProject);
        var nextVersion = existingProject.Version + 1;
        var now = DateTimeOffset.UtcNow.ToString("O");

        await planWriter.UpsertMembersAsync(request.Members, cancellationToken);
        planWriter.ReplaceProjectMembers(
            existingProject,
            request.Project.Memberships ??
                (request.Project.MemberIds ?? [])
                    .Select(memberId => new ProjectMemberDto(memberId, ProjectRoles.Member))
                    .ToArray());
        planWriter.ReplaceProjectAssignments(existingProject, request.Project.Assignments ?? []);
        planWriter.ReplaceStaffingDemands(existingProject, request.Project.StaffingDemands ?? []);
        planWriter.ReplaceCalendar(existingProject, request.Calendar);
        activityWriter.ReplaceIssues(existingProject, request.Issues ?? []);
        activityWriter.ReplaceWorkLogs(existingProject, request.WorkLogs ?? []);
        planWriter.ReplaceTasks(existingProject, request.Tasks);
        changeRecorder.Record(
            projectId,
            oldTasks,
            request.Tasks,
            now,
            user.Name,
            request.ChangeReason);

        existingProject.TeamId = request.Project.TeamId;
        existingProject.Name = request.Project.Name;
        existingProject.Workspace = request.Project.Workspace;
        existingProject.ProjectNo = string.IsNullOrWhiteSpace(request.Project.ProjectNo)
            ? null
            : request.Project.ProjectNo.Trim();
        existingProject.CustomerName = string.IsNullOrWhiteSpace(request.Project.CustomerName)
            ? null
            : request.Project.CustomerName.Trim();
        existingProject.OrderingCompanyName = string.IsNullOrWhiteSpace(request.Project.OrderingCompanyName)
            ? null
            : request.Project.OrderingCompanyName.Trim();
        existingProject.LifecycleStatus = request.Project.LifecycleStatus;
        existingProject.RangeStart = request.Project.RangeStart;
        existingProject.RangeEnd = request.Project.RangeEnd;
        existingProject.NextMilestoneTitle = request.Project.NextMilestone.Title;
        existingProject.NextMilestoneDate = request.Project.NextMilestone.Date;
        existingProject.Status = request.Project.Status;
        existingProject.ArchivedAt = request.Project.ArchivedAt;
        existingProject.Version = nextVersion;

        await SaveChangesWithConflictCheckAsync(existingProject, cancellationToken);

        await auditLogs.RecordAsync(
            user,
            "project.schedule.save",
            "project",
            projectId,
            "schedule",
            projectId,
            new { version = nextVersion, taskCount = request.Tasks.Count },
            cancellationToken);

        return await CreateSaveResponseAsync(existingProject, now, user, cancellationToken);
    }

    /// <summary>案件設定・課題・工数を変更せず、タスク計画だけを保存します。</summary>
    public async Task<SaveScheduleResponse?> SaveTaskPlanAsync(
        string projectId,
        SaveTaskPlanRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanEditPlan) throw new ProjectAccessDeniedException();

        var project = await db.Projects.WithScheduleDetails()
            .FirstOrDefaultAsync(entity => entity.Id == projectId, cancellationToken);
        if (project is null || project.Calendar is null) return null;
        if (request.ExpectedVersion is not null && request.ExpectedVersion != project.Version)
        {
            throw new ScheduleConflictException(project.Version);
        }

        var oldTasks = TaskChangeRecorder.Capture(project);
        var nextVersion = project.Version + 1;
        var now = DateTimeOffset.UtcNow.ToString("O");

        planWriter.ReplaceTasks(project, request.Tasks);
        changeRecorder.Record(
            projectId,
            oldTasks,
            request.Tasks,
            now,
            user.Name,
            request.ChangeReason);
        project.Version = nextVersion;

        await SaveChangesWithConflictCheckAsync(project, cancellationToken);

        await auditLogs.RecordAsync(
            user,
            "project.tasks.save",
            "project",
            projectId,
            "tasks",
            projectId,
            new { version = nextVersion, taskCount = request.Tasks.Count },
            cancellationToken);

        return await CreateSaveResponseAsync(project, now, user, cancellationToken);
    }

    /// <summary>担当タスクの状態・進捗・実績日だけを更新し、親行の進捗を再集計します。</summary>
    public async Task<ScheduleSnapshotDto?> UpdateTaskActualAsync(
        string projectId,
        string taskId,
        UpdateTaskActualRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanEnterActual) throw new ProjectAccessDeniedException();

        var project = await db.Projects.WithScheduleDetails()
            .FirstOrDefaultAsync(entity => entity.Id == projectId, cancellationToken);
        if (project?.Calendar is null) return null;
        if (request.ExpectedProjectVersion is not null && request.ExpectedProjectVersion != project.Version)
        {
            throw new ScheduleConflictException(project.Version);
        }

        var task = project.Tasks.FirstOrDefault(entity => entity.Id == taskId);
        if (task is null) return null;
        var unrestricted = access.Role is SystemRoles.Admin or ProjectRoles.Owner or ProjectRoles.Planner;
        if (!unrestricted && (string.IsNullOrWhiteSpace(user.MemberId) ||
            task.Assignments.All(assignment => assignment.MemberId != user.MemberId)))
        {
            throw new ProjectAccessDeniedException();
        }

        TaskActualUpdater.Apply(project, task, request);
        project.Version += 1;
        await SaveChangesWithConflictCheckAsync(project, cancellationToken);
        await auditLogs.RecordAsync(
            user,
            "task.actual.update",
            "project",
            projectId,
            "task",
            taskId,
            new { task.Status, task.Progress, task.ActualStart, task.ActualEnd },
            cancellationToken);
        return await queries.GetProjectScheduleAsync(projectId, user, cancellationToken);
    }

    /// <summary>計画を変更できない利用者について、運用データだけを制限付きで保存します。</summary>
    private async Task<SaveScheduleResponse> SaveRestrictedActivityAsync(
        ProjectEntity project,
        SaveScheduleRequest request,
        ProjectAccessDto access,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        if ((!access.CanComment && !access.CanEnterActual) ||
            !SchedulePlanComparer.HasSamePlan(project, request))
        {
            throw new ProjectAccessDeniedException();
        }

        if (access.CanComment)
        {
            activityWriter.ReplaceIssues(project, request.Issues ?? []);
            activityWriter.ApplyTaskComments(project.Tasks, request.Tasks, user);
        }
        else if (!SchedulePlanComparer.TaskCommentsMatch(project.Tasks, request.Tasks) ||
                 !SchedulePlanComparer.JsonEquals(
                     project.Issues.Select(ScheduleMapper.ToDto).OrderBy(issue => issue.Id),
                     (request.Issues ?? []).OrderBy(issue => issue.Id)))
        {
            throw new ProjectAccessDeniedException();
        }

        if (access.CanEnterActual)
        {
            activityWriter.ReplaceOwnedWorkLogs(project, request.WorkLogs ?? [], user);
        }
        else if (!SchedulePlanComparer.JsonEquals(
                     project.WorkLogs.Select(ScheduleMapper.ToDto).OrderBy(log => log.Id),
                     (request.WorkLogs ?? []).OrderBy(log => log.Id)))
        {
            throw new ProjectAccessDeniedException();
        }

        project.Version += 1;
        var now = DateTimeOffset.UtcNow.ToString("O");
        await SaveChangesWithConflictCheckAsync(project, cancellationToken);
        await auditLogs.RecordAsync(
            user,
            "project.activity.save",
            "project",
            project.Id,
            "activity",
            project.Id,
            new
            {
                version = project.Version,
                issueCount = request.Issues?.Count ?? 0,
                workLogCount = request.WorkLogs?.Count ?? 0
            },
            cancellationToken);

        return await CreateSaveResponseAsync(project, now, user, cancellationToken);
    }

    /// <summary>変更を保存し、同時更新による失敗を最新バージョン付きの競合へ変換します。</summary>
    private async Task SaveChangesWithConflictCheckAsync(
        ProjectEntity project,
        CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            var currentVersion = await db.Projects
                .AsNoTracking()
                .Where(entity => entity.Id == project.Id)
                .Select(entity => (int?)entity.Version)
                .SingleOrDefaultAsync(cancellationToken);
            throw new ScheduleConflictException(currentVersion ?? project.Version);
        }
    }

    /// <summary>保存後の最新スナップショットを読み直し、共通の応答を作成します。</summary>
    private async Task<SaveScheduleResponse> CreateSaveResponseAsync(
        ProjectEntity project,
        string savedAt,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var snapshot = await queries.GetProjectScheduleAsync(project.Id, user, cancellationToken)
            ?? throw new InvalidOperationException("Saved project disappeared.");
        return new SaveScheduleResponse(
            "remote",
            $"project-{project.Id}-v{project.Version}",
            savedAt,
            snapshot);
    }
}
