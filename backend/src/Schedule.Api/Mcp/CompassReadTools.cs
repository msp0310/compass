using System.ComponentModel;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using Schedule.Api.Application;
using Schedule.Api.Contracts;

namespace Schedule.Api.Mcp;

/// <summary>AIツールへ公開する読み取り専用の操作です。権限は画面と同じサービスで検証します。</summary>
[McpServerToolType]
public sealed class CompassReadTools(
    IHttpContextAccessor httpContextAccessor,
    ScheduleQueryService schedules,
    ProjectStatusService statuses,
    ProjectOverviewService overviews,
    AuditLogService auditLogs) : CompassToolBase(httpContextAccessor, auditLogs)
{
    [McpServerTool(Name = "list_projects", Title = "案件を探す", ReadOnly = true, Destructive = false, OpenWorld = false)]
    [Description("閲覧できる案件の一覧と進み具合を返します。案件名の一部から案件IDを調べるときに使います。")]
    public async Task<string> ListProjectsAsync(
        [Description("案件名・案件No.・顧客名の一部。省略すると全件")] string? query = null,
        [Description("アーカイブ済みの案件も含めるか")] bool includeArchived = false,
        CancellationToken cancellationToken = default)
    {
        var user = GetUser();
        var rows = await schedules.GetProjectSummariesAsync(user, cancellationToken);
        var matched = rows
            .Where(row => includeArchived || row.Project.Status != "archived")
            .Where(row => MatchesQuery(row.Project, query))
            .ToArray();
        await RecordAsync(user, "mcp.list_projects", null, cancellationToken);
        return Serialize(new
        {
            total = matched.Length,
            items = matched.Take(100).Select(row => new
            {
                projectId = row.Project.Id,
                name = row.Project.Workspace,
                row.Project.ProjectNo,
                row.Project.CustomerName,
                row.Project.LifecycleStatus,
                row.Project.RangeStart,
                row.Project.RangeEnd,
                row.TaskCount,
                row.CompletedTaskCount,
                row.DelayedTaskCount,
                progressPercent = row.Progress
            })
        });
    }

    [McpServerTool(Name = "get_project_status", Title = "案件の状況を見る", ReadOnly = true, Destructive = false, OpenWorld = false)]
    [Description("案件の現在の状況をまとめて返します。進捗、遅れているタスクと影響を受けうる後続、2週間以内に終わる予定のタスク、今後のマイルストーン、未解決の課題、直近2週間の日程変更と理由を含みます。")]
    public async Task<string> GetProjectStatusAsync(
        [Description("list_projectsで調べた案件ID")] string projectId,
        CancellationToken cancellationToken = default) =>
        Serialize(await ReadProjectAsync(
            projectId,
            "mcp.get_project_status",
            user => statuses.GetAsync(projectId, user, cancellationToken),
            cancellationToken));

    [McpServerTool(Name = "get_project_overview", Title = "案件の概要とリンクを見る", ReadOnly = true, Destructive = false, OpenWorld = false)]
    [Description("案件の目的・対象範囲・連絡体制などの概要（Markdown）と、設計書やリポジトリなどのリンク集を返します。")]
    public async Task<string> GetProjectOverviewAsync(
        [Description("list_projectsで調べた案件ID")] string projectId,
        CancellationToken cancellationToken = default) =>
        Serialize(await ReadProjectAsync(
            projectId,
            "mcp.get_project_overview",
            user => overviews.GetAsync(projectId, user, cancellationToken),
            cancellationToken));

    [McpServerTool(Name = "search_tasks", Title = "タスクを探す", ReadOnly = true, Destructive = false, OpenWorld = false)]
    [Description("案件のタスクを、名前・状態・担当者で絞り込んで日付順に返します。")]
    public async Task<string> SearchTasksAsync(
        [Description("list_projectsで調べた案件ID")] string projectId,
        [Description("タスク名の一部")] string? query = null,
        [Description("状態。notStarted（未着手）、inProgress（進行中）、done（完了）、delayed（遅延）のいずれか")] string? status = null,
        [Description("担当者名の一部")] string? assignee = null,
        [Description("返す最大件数（1〜200）")] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        if (status is not (null or "" or "notStarted" or "inProgress" or "done" or "delayed"))
            throw new McpException("statusはnotStarted、inProgress、done、delayedのいずれかを指定してください。");
        var snapshot = await ReadProjectAsync(
            projectId,
            "mcp.search_tasks",
            user => schedules.GetProjectScheduleAsync(projectId, user, cancellationToken),
            cancellationToken);
        var context = new ProjectStatusService.TaskContext(snapshot);
        var matched = snapshot.Tasks
            .Where(task => task.Type is "task" or "milestone")
            .Where(task => string.IsNullOrWhiteSpace(status) || task.Status == status)
            .Where(task => Contains(task.Title, query))
            .Select(context.ToStatusTask)
            .Where(task => string.IsNullOrWhiteSpace(assignee) || task.Assignees.Any(name => Contains(name, assignee)))
            .OrderBy(task => task.Start, StringComparer.Ordinal)
            .ToArray();
        return Serialize(new
        {
            total = matched.Length,
            items = matched.Take(Math.Clamp(limit, 1, 200))
        });
    }

    private static bool MatchesQuery(ProjectDto project, string? query) =>
        Contains(project.Workspace, query) || Contains(project.Name, query) ||
        Contains(project.ProjectNo, query) || Contains(project.CustomerName, query);
}
