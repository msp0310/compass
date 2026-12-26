using System.Text.Json;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;

namespace Schedule.Api.Application;

/// <summary>権限外の変更を検出するため、保存済みの内容と受信内容を比較します。</summary>
public static class SchedulePlanComparer
{
    /// <summary>計画項目が保存済みの内容と一致するかを返します。</summary>
    public static bool HasSamePlan(ProjectEntity project, SaveScheduleRequest request) =>
        CreatePlanFingerprint(project) == CreatePlanFingerprint(request);

    public static bool TaskCommentsMatch(
        IReadOnlyList<TaskEntity> tasks,
        IReadOnlyList<ScheduleTaskDto> requestedTasks)
    {
        var requestedById = requestedTasks.ToDictionary(task => task.Id);
        return tasks.All(task =>
            requestedById.TryGetValue(task.Id, out var requested) &&
            JsonEquals(ScheduleMapper.ToDto(task).Comments ?? [], requested.Comments ?? []));
    }

    /// <summary>運用データを除いた計画項目を正規化し、権限外変更の有無を比較します。</summary>
    private static string CreatePlanFingerprint(ProjectEntity project)
    {
        if (project.Calendar is null) throw new InvalidOperationException("Calendar is required.");
        return CreatePlanFingerprint(
            ScheduleMapper.ToDto(project),
            ScheduleMapper.ToDto(project.Calendar),
            project.Tasks.Select(ScheduleMapper.ToDto).ToArray());
    }

    private static string CreatePlanFingerprint(SaveScheduleRequest request) =>
        CreatePlanFingerprint(request.Project, request.Calendar, request.Tasks);

    private static string CreatePlanFingerprint(
        ProjectDto project,
        CalendarDefinitionDto calendar,
        IReadOnlyList<ScheduleTaskDto> tasks)
    {
        var normalized = new
        {
            Project = new
            {
                project.Id,
                project.TeamId,
                project.Name,
                project.Workspace,
                project.LifecycleStatus,
                MemberIds = (project.MemberIds ?? []).Order().ToArray(),
                project.RangeStart,
                project.RangeEnd,
                project.NextMilestone,
                project.Status,
                project.ArchivedAt,
                Assignments = (project.Assignments ?? []).OrderBy(item => item.Id).ToArray(),
                StaffingDemands = (project.StaffingDemands ?? []).OrderBy(item => item.Id).ToArray(),
                project.ProjectNo,
                Memberships = (project.Memberships ?? [])
                    .OrderBy(item => item.MemberId)
                    .ToArray()
            },
            Calendar = new
            {
                calendar.Id,
                calendar.Name,
                WorkWeek = calendar.WorkWeek.Order().ToArray(),
                Holidays = calendar.Holidays.OrderBy(item => item.Date).ToArray()
            },
            Tasks = tasks.OrderBy(task => task.Id).Select(task => new
            {
                task.Id,
                task.ParentId,
                task.Title,
                task.Type,
                task.Status,
                task.Start,
                task.End,
                task.Progress,
                AssigneeIds = task.AssigneeIds.Order().ToArray(),
                AssigneeAllocations = (task.AssigneeAllocations ?? [])
                    .OrderBy(item => item.MemberId)
                    .ToArray(),
                task.Color,
                task.Expanded,
                Dependencies = (task.Dependencies ?? []).Order().ToArray(),
                task.Description,
                task.EffortHours,
                task.BaselineStart,
                task.BaselineEnd,
                task.BaselineCapturedAt,
                Checklist = task.Checklist ?? [],
                Links = task.Links ?? [],
                task.ActualStart,
                task.ActualEnd
            }).ToArray()
        };
        return JsonSerializer.Serialize(normalized);
    }

    public static bool JsonEquals<T>(T left, T right) =>
        JsonSerializer.Serialize(left) == JsonSerializer.Serialize(right);
}
