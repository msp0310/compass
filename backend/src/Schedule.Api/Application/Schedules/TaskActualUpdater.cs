using System.Globalization;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;

namespace Schedule.Api.Application;

/// <summary>タスク実績の入力規則と、親行への集計規則を適用します。</summary>
public static class TaskActualUpdater
{
    /// <summary>実績項目を検証して反映し、親行の進捗を再集計します。</summary>
    public static void Apply(
        ProjectEntity project,
        TaskEntity task,
        UpdateTaskActualRequest request)
    {
        task.Status = NormalizeActualStatus(request.Status);
        task.Progress = Math.Clamp(request.Progress, 0, 100);
        task.ActualStart = NormalizeOptionalDate(request.ActualStart);
        task.ActualEnd = NormalizeOptionalDate(request.ActualEnd);
        if (task.ActualStart is not null && task.ActualEnd is not null &&
            string.CompareOrdinal(task.ActualStart, task.ActualEnd) > 0)
        {
            throw new ArgumentException("実績終了日は実績開始日以降を指定してください。");
        }

        RecalculateParentProgress(project.Tasks, task.ParentId);
    }

    private static string NormalizeActualStatus(string status)
    {
        return status.Trim() switch
        {
            "notStarted" or "inProgress" or "done" or "delayed" => status.Trim(),
            "todo" => "notStarted",
            "in_progress" => "inProgress",
            _ => throw new ArgumentException("状態の値が不正です。")
        };
    }

    private static string? NormalizeOptionalDate(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return DateOnly.TryParse(value, out var parsed)
            ? parsed.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : throw new ArgumentException("実績日はyyyy-MM-dd形式で指定してください。");
    }

    private static void RecalculateParentProgress(IReadOnlyList<TaskEntity> tasks, string? parentId)
    {
        while (!string.IsNullOrWhiteSpace(parentId))
        {
            var parent = tasks.FirstOrDefault(task => task.Id == parentId);
            if (parent is null) return;
            var children = tasks.Where(task => task.ParentId == parent.Id).ToArray();
            if (children.Length > 0)
            {
                parent.Progress = Convert.ToInt32(Math.Round(children.Average(child => child.Progress)));
                parent.Status = children.All(child => child.Status == "done")
                    ? "done"
                    : children.Any(child => child.Status is "inProgress" or "done" or "delayed")
                        ? "inProgress"
                        : "notStarted";
            }
            parentId = parent.ParentId;
        }
    }
}
