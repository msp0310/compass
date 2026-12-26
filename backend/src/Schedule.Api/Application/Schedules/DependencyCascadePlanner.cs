using System.Globalization;
using Schedule.Api.Contracts;

namespace Schedule.Api.Application;

/// <summary>前提タスクの遅れに合わせて動かす後続タスクです。</summary>
public sealed record CascadeMove(ScheduleTaskDto Before, string Start, string End, string CauseTaskId);

/// <summary>後続の移動案と、実績があるため動かさないタスクです。</summary>
public sealed record CascadePlan(IReadOnlyList<CascadeMove> Moves, IReadOnlyList<ScheduleTaskDto> Held);

/// <summary>
/// 日程変更で遅れたタスクの後続について、移動案を作ります。
/// 画面の`frontend/src/lib/tasks/dependencyCascade.ts`と同じ規則です。変更するときは両方を直してください。
/// </summary>
public sealed class DependencyCascadePlanner
{
    private readonly CalendarDefinitionDto calendar;
    private readonly HashSet<string> holidays;
    private readonly Dictionary<string, ScheduleTaskDto> original;
    private readonly Dictionary<string, ScheduleTaskDto> current;
    private readonly ILookup<string, string> childrenByParent;
    private readonly ILookup<string, string> successorsByTask;
    private readonly HashSet<string> editedIds;
    private readonly Dictionary<string, string> previousEnds;
    private readonly Queue<string> queue = new();
    private readonly Dictionary<string, string> causes = [];
    private readonly Dictionary<string, ScheduleTaskDto> held = [];

    private DependencyCascadePlanner(
        IReadOnlyList<ScheduleTaskDto> before,
        IReadOnlyList<ScheduleTaskDto> after,
        CalendarDefinitionDto calendar)
    {
        this.calendar = calendar;
        holidays = calendar.Holidays.Select(holiday => holiday.Date).ToHashSet();
        original = after.ToDictionary(task => task.Id);
        current = new Dictionary<string, ScheduleTaskDto>(original);
        childrenByParent = after.Where(task => task.ParentId is not null)
            .ToLookup(task => task.ParentId!, task => task.Id);
        successorsByTask = after
            .SelectMany(task => (task.Dependencies ?? []).Select(dependency => (dependency, task.Id)))
            .ToLookup(item => item.dependency, item => item.Id);
        var beforeById = before.ToDictionary(task => task.Id);
        previousEnds = before.ToDictionary(task => task.Id, task => task.End);
        editedIds = after
            .Where(task => !beforeById.TryGetValue(task.Id, out var previous) ||
                previous.Start != task.Start || previous.End != task.End)
            .Select(task => task.Id)
            .ToHashSet();
        foreach (var task in after.Where(task =>
                     previousEnds.TryGetValue(task.Id, out var end) && IsAfter(task.End, end)))
        {
            queue.Enqueue(task.Id);
        }
    }

    /// <summary>変更前後のタスク一覧から移動案を作ります。直接変更したタスクは動かしません。</summary>
    public static CascadePlan Plan(
        IReadOnlyList<ScheduleTaskDto> before,
        IReadOnlyList<ScheduleTaskDto> after,
        CalendarDefinitionDto calendar)
    {
        var planner = new DependencyCascadePlanner(before, after, calendar);
        // 移動量は起点の遅れを超えないため、依存関係が循環していても処理は必ず終わります。
        while (planner.queue.TryDequeue(out var sourceId)) planner.PushSuccessors(sourceId);
        return new CascadePlan(
            after.Where(task => planner.causes.ContainsKey(task.Id))
                .Select(task => new CascadeMove(
                    task,
                    planner.current[task.Id].Start,
                    planner.current[task.Id].End,
                    planner.causes[task.Id]))
                .ToArray(),
            planner.held.Values.ToArray());
    }

    private void PushSuccessors(string sourceId)
    {
        var source = current[sourceId];
        var delayDays = CountWorkingDays(AddDays(previousEnds.GetValueOrDefault(sourceId, source.End), 1), source.End);
        foreach (var successorId in successorsByTask[sourceId])
        {
            var successor = current[successorId];
            if (IsAfter(successor.Start, source.End)) continue;
            var nextStart = ShiftWorkingDays(source.End, 1);
            var daysToClear = CountWorkingDays(original[successorId].Start, AddDays(nextStart, -1));
            // 元から重ねて計画された工程は、重なりを解消せず遅れた日数だけ動かします。
            var shiftDays = Math.Min(daysToClear, delayDays);
            if (shiftDays == 0) continue;
            var keepsOffset = IsGroup(successor) || daysToClear > delayDays;
            foreach (var leaf in GetMovableLeaves(successorId))
            {
                var originalLeaf = original[leaf.Id];
                var start = keepsOffset ? ShiftWorkingDays(originalLeaf.Start, shiftDays) : nextStart;
                if (!IsAfter(start, leaf.Start)) continue;
                var end = leaf.Type == "milestone"
                    ? start
                    : GetEnd(start, Math.Max(CountWorkingDays(originalLeaf.Start, originalLeaf.End), 1));
                current[leaf.Id] = leaf with { Start = start, End = end };
                causes[leaf.Id] = sourceId;
                if (IsAfter(end, leaf.End)) queue.Enqueue(leaf.Id);
                UpdateAncestors(leaf.ParentId);
            }
        }
    }

    /// <summary>工程なら配下の末端タスク、それ以外は自分自身のうち、動かせるものを返します。</summary>
    private List<ScheduleTaskDto> GetMovableLeaves(string taskId)
    {
        var leaves = new List<ScheduleTaskDto>();
        var stack = new Stack<string>([taskId]);
        while (stack.TryPop(out var id))
        {
            var task = current[id];
            if (IsGroup(task))
            {
                foreach (var childId in childrenByParent[id]) stack.Push(childId);
                continue;
            }
            if (editedIds.Contains(id)) continue;
            if (task.Status is "done" or "inProgress" || task.ActualStart is not null)
            {
                held[id] = original[id];
                continue;
            }
            leaves.Add(task);
        }
        return leaves;
    }

    private void UpdateAncestors(string? parentId)
    {
        while (parentId is not null && current.TryGetValue(parentId, out var parent))
        {
            var children = childrenByParent[parentId].Select(id => current[id]).ToArray();
            var sources = children.Where(child => child.Type != "milestone").ToArray();
            if (sources.Length == 0) sources = children;
            var start = sources.Select(child => child.Start).Min(StringComparer.Ordinal)!;
            var end = sources.Select(child => child.End).Max(StringComparer.Ordinal)!;
            if (start == parent.Start && end == parent.End) return;
            current[parentId] = parent with { Start = start, End = end };
            if (IsAfter(end, parent.End)) queue.Enqueue(parentId);
            parentId = parent.ParentId;
        }
    }

    private static bool IsGroup(ScheduleTaskDto task) => task.Type is "summary" or "phase";

    private static bool IsAfter(string left, string right) => string.CompareOrdinal(left, right) > 0;

    private bool IsWorkingDay(DateOnly date) =>
        // 稼働曜日が空のカレンダーで無限に探し続けないよう、すべて稼働日とみなします。
        (calendar.WorkWeek.Count == 0 || calendar.WorkWeek.Contains((int)date.DayOfWeek)) &&
        !holidays.Contains(ToKey(date));

    private int CountWorkingDays(string start, string end)
    {
        var count = 0;
        for (var date = Parse(start); date <= Parse(end); date = date.AddDays(1))
        {
            if (IsWorkingDay(date)) count += 1;
        }
        return count;
    }

    private string ShiftWorkingDays(string start, int days)
    {
        var date = Parse(start);
        while (days > 0)
        {
            date = date.AddDays(1);
            if (IsWorkingDay(date)) days -= 1;
        }
        return ToKey(date);
    }

    /// <summary>開始日を1日目として、指定した稼働日数の最終日を返します。</summary>
    private string GetEnd(string start, int workingDays)
    {
        var date = Parse(start);
        while (true)
        {
            if (IsWorkingDay(date) && --workingDays == 0) return ToKey(date);
            date = date.AddDays(1);
        }
    }

    private static string AddDays(string value, int days) => ToKey(Parse(value).AddDays(days));

    private static DateOnly Parse(string value) =>
        DateOnly.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string ToKey(DateOnly value) => value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
