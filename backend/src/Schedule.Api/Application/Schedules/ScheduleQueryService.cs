using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>案件一覧、案件詳細、変更履歴の読み取りを提供します。</summary>
public sealed class ScheduleQueryService(
    ScheduleDbContext db,
    ProjectAuthorizationService authorization)
{
    /// <summary>案件一覧用にチームと軽量案件集計だけを取得します。</summary>
    public async Task<WorkspaceSummaryDto> GetWorkspaceSummaryAsync(
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var teamsQuery = db.Teams
            .Include(team => team.Members)
            .AsNoTracking();
        if (!string.Equals(user.Role, SystemRoles.Admin, StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(user.MemberId))
            {
                return new WorkspaceSummaryDto([], []);
            }
            var visibleProjectIds = await authorization.GetVisibleProjectIdsAsync(user, cancellationToken)
                ?? new HashSet<string>(StringComparer.Ordinal);
            var visibleTeamIds = await db.Projects
                .AsNoTracking()
                .Where(project => project.TeamId != null && visibleProjectIds.Contains(project.Id))
                .Select(project => project.TeamId!)
                .Distinct()
                .ToListAsync(cancellationToken);
            teamsQuery = teamsQuery.Where(team =>
                team.Members.Any(member => member.MemberId == user.MemberId) ||
                visibleTeamIds.Contains(team.Id));
        }

        var teams = await teamsQuery
            .OrderBy(team => team.Code)
            .ToListAsync(cancellationToken);

        return new WorkspaceSummaryDto(
            teams.Select(ScheduleMapper.ToDto).ToArray(),
            await GetProjectSummariesAsync(user, cancellationToken));
    }

    /// <summary>
    /// 案件一覧向けの軽量な集計を取得します。
    /// Gantt詳細を必要としない画面が、全タスク本文を転送せずに表示できます。
    /// </summary>
    public async Task<IReadOnlyList<ProjectSummaryDto>> GetProjectSummariesAsync(
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var visibleProjectIds = await authorization.GetVisibleProjectIdsAsync(user, cancellationToken);
        var projectsQuery = db.Projects
            .Include(project => project.Members)
            .AsNoTracking();
        if (visibleProjectIds is not null)
        {
            projectsQuery = projectsQuery.Where(project => visibleProjectIds.Contains(project.Id));
        }

        var projects = await projectsQuery
            .OrderBy(project => project.TeamId)
            .ThenBy(project => project.Workspace)
            .Select(project => new
            {
                Project = project,
                TaskCount = project.Tasks.Count(task => task.Type == "task"),
                CompletedTaskCount = project.Tasks.Count(task => task.Type == "task" && task.Status == "done"),
                DelayedTaskCount = project.Tasks.Count(task => task.Type == "task" && task.Status == "delayed"),
                Progress = project.Tasks
                    .Where(task => task.Type == "task")
                    .Select(task => (int?)task.Progress)
                    .Average() ?? 0,
                MemberCount = project.Members.Count
            })
            .ToListAsync(cancellationToken);

        var accessMap = await authorization.GetProjectAccessMapAsync(
            user,
            projects.ToDictionary(row => row.Project.Id, row => row.Project.TeamId),
            cancellationToken);
        var result = new List<ProjectSummaryDto>(projects.Count);
        foreach (var row in projects)
        {
            result.Add(new ProjectSummaryDto(
                ScheduleMapper.ToDto(row.Project),
                row.TaskCount,
                row.CompletedTaskCount,
                row.DelayedTaskCount,
                Convert.ToInt32(Math.Round(row.Progress)),
                row.MemberCount,
                accessMap[row.Project.Id]));
        }
        return result;
    }

    /// <summary>指定プロジェクトの最新スケジュールを取得します。</summary>
    public async Task<ScheduleSnapshotDto?> GetProjectScheduleAsync(
        string projectId,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanView)
        {
            throw new ProjectAccessDeniedException();
        }

        var project = await db.Projects
            .WithScheduleDetails()
            .AsNoTracking()
            .FirstOrDefaultAsync(project => project.Id == projectId, cancellationToken);
        if (project is null || project.Calendar is null)
        {
            return null;
        }

        var memberIds = project.Members.Select(member => member.MemberId).ToHashSet();
        memberIds.UnionWith(project.Assignments.Select(assignment => assignment.MemberId));
        var taskMemberIds = project.Tasks
            .SelectMany(task => task.Assignments)
            .Select(assignment => assignment.MemberId);
        memberIds.UnionWith(taskMemberIds);
        var members = await db.Members
            .AsNoTracking()
            .Where(member => memberIds.Contains(member.Id))
            .OrderBy(member => member.Id)
            .ToListAsync(cancellationToken);
        var accountsByMemberId = await LoadMemberAccountsAsync(memberIds, cancellationToken);

        return ScheduleMapper.ToSnapshot(
            project,
            project.Calendar,
            members,
            project.Tasks.OrderBy(task => task.SortOrder).ToArray(),
            accountsByMemberId,
            access);
    }

    /// <summary>プロジェクトの直近のタスク変更履歴を新しい順で取得します。</summary>
    public async Task<IReadOnlyList<ScheduleChangeLogDto>> GetChangeLogsAsync(
        string projectId,
        CancellationToken cancellationToken)
    {
        var logs = await db.ScheduleChangeLogs
            .AsNoTracking()
            .Where(log => log.ProjectId == projectId)
            .OrderByDescending(log => log.ChangedAt)
            .Take(200)
            .ToListAsync(cancellationToken);
        return logs.Select(ScheduleMapper.ToDto).ToArray();
    }

    /// <summary>指定されたメンバーに紐づくログインアカウントをまとめて読み込みます。</summary>
    private async Task<IReadOnlyDictionary<string, UserEntity>> LoadMemberAccountsAsync(
        IEnumerable<string> memberIds,
        CancellationToken cancellationToken)
    {
        var ids = memberIds.ToHashSet();
        return await db.Users
            .AsNoTracking()
            .Where(user => user.MemberId != null && ids.Contains(user.MemberId))
            .ToDictionaryAsync(user => user.MemberId!, cancellationToken);
    }
}
