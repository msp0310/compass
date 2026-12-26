using System.Globalization;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>タスク計画の変更を、分析用の履歴として記録します。</summary>
public sealed class TaskChangeRecorder(ScheduleDbContext db)
{
    /// <summary>計画を書き換える前の比較値を取得します。</summary>
    public static IReadOnlyDictionary<string, TaskChangeState> Capture(ProjectEntity project) =>
        project.Tasks.ToDictionary(
            task => task.Id,
            task => new TaskChangeState(
                task.Start,
                task.End,
                task.Progress,
                task.Status,
                task.Assignments.Select(assignment => assignment.MemberId).Order().ToArray()));

    /// <summary>保存前後のタスクを比較し、変更履歴を記録します。</summary>
    public void Record(
        string projectId,
        IReadOnlyDictionary<string, TaskChangeState> oldTasks,
        IReadOnlyList<ScheduleTaskDto> nextTasks,
        string changedAt,
        string changedBy,
        string? changeReason)
    {
        changeReason = NormalizeChangeReason(changeReason);
        foreach (var nextTask in nextTasks)
        {
            if (!oldTasks.TryGetValue(nextTask.Id, out var oldTask))
            {
                db.ScheduleChangeLogs.Add(CreateChange(
                    projectId,
                    nextTask.Id,
                    "created",
                    null,
                    nextTask.Title,
                    null,
                    changedAt,
                    changedBy));
                continue;
            }

            AddChangeIfDifferent(projectId, nextTask.Id, "start", oldTask.Start, nextTask.Start, changedAt, changedBy, changeReason);
            AddChangeIfDifferent(projectId, nextTask.Id, "end", oldTask.End, nextTask.End, changedAt, changedBy, changeReason);
            AddChangeIfDifferent(
                projectId,
                nextTask.Id,
                "progress",
                oldTask.Progress.ToString(CultureInfo.InvariantCulture),
                nextTask.Progress.ToString(CultureInfo.InvariantCulture),
                changedAt,
                changedBy,
                null);
            AddChangeIfDifferent(projectId, nextTask.Id, "status", oldTask.Status, nextTask.Status, changedAt, changedBy, null);

            var oldAssignees = string.Join(",", oldTask.AssigneeIds);
            var nextAssignees = string.Join(",", nextTask.AssigneeIds.Order());
            AddChangeIfDifferent(projectId, nextTask.Id, "assignees", oldAssignees, nextAssignees, changedAt, changedBy, null);
        }
    }

    /// <summary>指定項目に差分がある場合だけ変更履歴を追加します。</summary>
    private void AddChangeIfDifferent(
        string projectId,
        string taskId,
        string field,
        string? before,
        string? after,
        string changedAt,
        string changedBy,
        string? reason)
    {
        if (before == after) return;
        db.ScheduleChangeLogs.Add(CreateChange(
            projectId,
            taskId,
            field,
            before,
            after,
            field is "start" or "end" ? DateDelta(before, after) : null,
            changedAt,
            changedBy,
            reason));
    }

    /// <summary>タスク変更履歴の永続化エンティティを作成します。</summary>
    private static ScheduleChangeLogEntity CreateChange(
        string projectId,
        string taskId,
        string field,
        string? before,
        string? after,
        int? deltaDays,
        string changedAt,
        string changedBy,
        string? reason = null)
    {
        return new ScheduleChangeLogEntity
        {
            Id = Guid.NewGuid().ToString("n"),
            ProjectId = projectId,
            TaskId = taskId,
            Field = field,
            BeforeValue = before,
            AfterValue = after,
            DeltaDays = deltaDays,
            ChangedAt = changedAt,
            ChangedBy = changedBy,
            Reason = reason
        };
    }

    /// <summary>空白だけの変更理由を履歴へ保存しないよう正規化します。</summary>
    private static string? NormalizeChangeReason(string? reason)
    {
        var normalized = reason?.Trim();
        return string.IsNullOrEmpty(normalized) ? null : normalized;
    }

    /// <summary>日付文字列の変更量を日数で計算します。</summary>
    private static int? DateDelta(string? before, string? after)
    {
        if (!DateOnly.TryParse(before, out var beforeDate)) return null;
        if (!DateOnly.TryParse(after, out var afterDate)) return null;
        return afterDate.DayNumber - beforeDate.DayNumber;
    }

    /// <summary>更新前の比較値をEntityの変更追跡から切り離して保持します。</summary>
    public sealed record TaskChangeState(
        string Start,
        string End,
        int Progress,
        string Status,
        IReadOnlyList<string> AssigneeIds);
}
