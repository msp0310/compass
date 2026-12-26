using System.Globalization;
using Schedule.Api.Contracts;

namespace Schedule.Api.Application;

/// <summary>案件詳細と変更履歴から、現在の状況を集計します。閲覧権限は案件詳細の取得時に検証します。</summary>
public sealed class ProjectStatusService(ScheduleQueryService schedules)
{
    private const int ListLimit = 10;
    private const int SoonDays = 14;
    private static readonly TimeSpan JapanOffset = TimeSpan.FromHours(9);
    private static readonly string[] PriorityOrder = ["critical", "high", "medium", "low"];

    /// <summary>指定日時点の状況を返します。案件がなければnullを返します。</summary>
    public async Task<ProjectStatusDto?> GetAsync(
        string projectId,
        AuthUserDto user,
        CancellationToken cancellationToken,
        DateOnly? asOf = null)
    {
        var snapshot = await schedules.GetProjectScheduleAsync(projectId, user, cancellationToken);
        if (snapshot is null) return null;
        var changes = await schedules.GetChangeLogsAsync(projectId, cancellationToken);
        // サーバーの時刻設定がUTCでも、利用者が見ている日付とずれないよう日本時間で判定します。
        var today = asOf ?? DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(JapanOffset).Date);
        return Build(snapshot, changes, today);
    }

    /// <summary>DBに依存せず、案件詳細と変更履歴だけから状況を組み立てます。</summary>
    public static ProjectStatusDto Build(
        ScheduleSnapshotDto snapshot,
        IReadOnlyList<ScheduleChangeLogDto> changes,
        DateOnly today)
    {
        var context = new TaskContext(snapshot);
        var todayKey = ToKey(today);
        var soonKey = ToKey(today.AddDays(SoonDays));
        var work = snapshot.Tasks.Where(task => task.Type == "task").ToArray();
        var late = snapshot.Tasks
            .Where(task => task.Type is "task" or "milestone" && IsLate(task, todayKey))
            .OrderBy(task => task.End, StringComparer.Ordinal)
            .ToArray();
        var changedSince = today.AddDays(-SoonDays).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

        return new ProjectStatusDto(
            snapshot.Project.Id,
            snapshot.Project.Workspace,
            snapshot.Project.ProjectNo,
            snapshot.Project.LifecycleStatus ?? "planning",
            todayKey,
            snapshot.Project.RangeStart,
            snapshot.Project.RangeEnd,
            snapshot.Project.Version,
            new ProjectProgressDto(
                work.Length,
                work.Count(task => task.Status == "done"),
                work.Count(task => string.CompareOrdinal(task.End, todayKey) < 0),
                work.Count(task => task.Status == "inProgress"),
                work.Length == 0 ? 0 : Convert.ToInt32(Math.Round(work.Average(task => task.Progress)))),
            Limit(late, task => new LateTaskDto(
                context.ToStatusTask(task),
                Math.Max(0, today.DayNumber - ParseDate(task.End).DayNumber),
                Limit(context.GetAffectedTasks(task), context.ToStatusTask))),
            Limit(
                work.Where(task => task.Status != "done" && IsBetween(task.End, todayKey, soonKey))
                    .OrderBy(task => task.End, StringComparer.Ordinal)
                    .ToArray(),
                context.ToStatusTask),
            Limit(
                snapshot.Tasks
                    .Where(task => task.Type == "milestone" && task.Status != "done" &&
                        string.CompareOrdinal(task.Start, todayKey) >= 0)
                    .OrderBy(task => task.Start, StringComparer.Ordinal)
                    .ToArray(),
                context.ToStatusTask),
            Limit(
                (snapshot.Issues ?? [])
                    .Where(issue => issue.Status is not ("resolved" or "closed"))
                    .OrderBy(issue => GetPriorityRank(issue.Priority))
                    .ThenBy(issue => issue.DueDate ?? "9999", StringComparer.Ordinal)
                    .ToArray(),
                issue => new StatusIssueDto(
                    issue.Id,
                    issue.Title,
                    issue.Type,
                    issue.Status,
                    issue.Priority,
                    issue.DueDate,
                    context.GetMemberNames(issue.AssigneeIds),
                    issue.UpdatedAt)),
            Limit(
                changes
                    .Where(change => change.Field is "start" or "end" &&
                        string.CompareOrdinal(change.ChangedAt, changedSince) >= 0)
                    .OrderByDescending(change => change.ChangedAt, StringComparer.Ordinal)
                    .ToArray(),
                change => new StatusScheduleChangeDto(
                    context.GetTitle(change.TaskId),
                    change.Field,
                    change.BeforeValue,
                    change.AfterValue,
                    change.DeltaDays,
                    change.Reason,
                    change.ChangedBy,
                    change.ChangedAt),
                20));
    }

    /// <summary>画面の警告と同じく、状態が遅延か、期限を過ぎて未完了のものを遅れとみなします。</summary>
    private static bool IsLate(ScheduleTaskDto task, string todayKey) =>
        task.Status != "done" &&
        (task.Status == "delayed" || string.CompareOrdinal(task.End, todayKey) < 0);

    private static bool IsBetween(string date, string from, string to) =>
        string.CompareOrdinal(date, from) >= 0 && string.CompareOrdinal(date, to) <= 0;

    private static int GetPriorityRank(string priority)
    {
        var rank = Array.IndexOf(PriorityOrder, priority);
        return rank < 0 ? PriorityOrder.Length : rank;
    }

    private static StatusListDto<TResult> Limit<TSource, TResult>(
        IReadOnlyList<TSource> source,
        Func<TSource, TResult> convert,
        int limit = ListLimit) =>
        new(source.Count, source.Take(limit).Select(convert).ToArray());

    private static DateOnly ParseDate(string value) =>
        DateOnly.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string ToKey(DateOnly value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>IDから名前や階層をたどるための索引です。</summary>
    internal sealed class TaskContext(ScheduleSnapshotDto snapshot)
    {
        private readonly Dictionary<string, ScheduleTaskDto> taskById =
            snapshot.Tasks.ToDictionary(task => task.Id);
        private readonly Dictionary<string, string> memberNameById =
            snapshot.Members.ToDictionary(member => member.Id, member => member.Name);
        private readonly ILookup<string, ScheduleTaskDto> childrenByParent =
            snapshot.Tasks.Where(task => task.ParentId is not null).ToLookup(task => task.ParentId!);
        private readonly ILookup<string, ScheduleTaskDto> successorsByTask = snapshot.Tasks
            .SelectMany(task => (task.Dependencies ?? []).Select(dependency => (dependency, task)))
            .ToLookup(item => item.dependency, item => item.task);

        public string GetTitle(string taskId) =>
            taskById.TryGetValue(taskId, out var task) ? task.Title : "（削除されたタスク）";

        public IReadOnlyList<string> GetMemberNames(IEnumerable<string> memberIds) =>
            memberIds.Select(id => memberNameById.GetValueOrDefault(id, "（不明）")).ToArray();

        public StatusTaskDto ToStatusTask(ScheduleTaskDto task) => new(
            task.Id,
            task.Title,
            task.ParentId is not null && taskById.TryGetValue(task.ParentId, out var parent) ? parent.Title : null,
            task.Type,
            task.Status,
            task.Progress,
            task.Start,
            task.End,
            GetMemberNames(task.AssigneeIds));

        /// <summary>後続と親工程をたどり、影響を受けうる未完了の作業・マイルストーンを日付順に返します。</summary>
        public IReadOnlyList<ScheduleTaskDto> GetAffectedTasks(ScheduleTaskDto source)
        {
            var visited = new HashSet<string> { source.Id };
            var queue = new Queue<string>([source.Id]);
            var affected = new List<ScheduleTaskDto>();
            while (queue.TryDequeue(out var id))
            {
                // 工程全体を前提とするタスクもあるため、親工程の後続も対象にします。
                var parentId = taskById[id].ParentId;
                if (parentId is not null && taskById.ContainsKey(parentId) && visited.Add(parentId))
                    queue.Enqueue(parentId);
                foreach (var successor in successorsByTask[id])
                {
                    foreach (var leaf in GetLeaves(successor).Where(leaf => visited.Add(leaf.Id)))
                    {
                        if (leaf.Status == "done") continue;
                        affected.Add(leaf);
                        queue.Enqueue(leaf.Id);
                    }
                }
            }
            return affected.OrderBy(task => task.Start, StringComparer.Ordinal).ToArray();
        }

        private IEnumerable<ScheduleTaskDto> GetLeaves(ScheduleTaskDto task)
        {
            var stack = new Stack<ScheduleTaskDto>([task]);
            var seen = new HashSet<string>();
            while (stack.TryPop(out var current))
            {
                if (!seen.Add(current.Id)) continue;
                if (current.Type is "task" or "milestone") yield return current;
                foreach (var child in childrenByParent[current.Id]) stack.Push(child);
            }
        }
    }
}
