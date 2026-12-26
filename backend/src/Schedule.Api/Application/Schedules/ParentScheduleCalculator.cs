using Schedule.Api.Domain;

namespace Schedule.Api.Application;

/// <summary>子タスクの日程から、工程やサマリーの期間を求めます。画面側の集計規則と一致させます。</summary>
public static class ParentScheduleCalculator
{
    /// <summary>指定した親から最上位まで、期間を順に更新します。</summary>
    public static void UpdateAncestorDates(IReadOnlyList<TaskEntity> tasks, string? parentId)
    {
        var visited = new HashSet<string>();
        while (parentId is not null && visited.Add(parentId))
        {
            var parent = tasks.FirstOrDefault(task => task.Id == parentId);
            if (parent is null) return;
            var children = tasks.Where(task => task.ParentId == parent.Id).ToArray();
            // 作業が一つでもあれば、マイルストーンは工程の期間に含めません。
            var sources = children.Where(task => task.Type != "milestone").ToArray();
            if (sources.Length == 0) sources = children;
            parent.Start = sources.Select(task => task.Start).Min(StringComparer.Ordinal)!;
            parent.End = sources.Select(task => task.End).Max(StringComparer.Ordinal)!;
            parentId = parent.ParentId;
        }
    }
}
