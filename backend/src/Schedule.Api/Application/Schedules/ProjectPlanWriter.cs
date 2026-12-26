using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>案件の要員、カレンダー、タスク計画を差分反映します。保存の確定は呼び出し側が行います。</summary>
public sealed class ProjectPlanWriter(ScheduleDbContext db)
{
    /// <summary>受信したメンバー情報を新規作成または更新します。</summary>
    public async Task UpsertMembersAsync(
        IReadOnlyList<MemberDto> memberDtos,
        CancellationToken cancellationToken)
    {
        var existingMembers = await db.Members
            .Where(member => memberDtos.Select(dto => dto.Id).Contains(member.Id))
            .ToDictionaryAsync(member => member.Id, cancellationToken);

        foreach (var dto in memberDtos)
        {
            if (!existingMembers.TryGetValue(dto.Id, out var member))
            {
                db.Members.Add(ScheduleMapper.ToEntity(dto));
                continue;
            }

            member.Name = dto.Name;
            member.Initials = dto.Initials;
            member.Role = dto.Role;
            member.Color = dto.Color;
            member.CapacityHours = dto.CapacityHours;
            member.Status = dto.Status;
            member.InactiveAt = dto.InactiveAt;
            member.AvailabilityOverridesJson = ScheduleMapper.WriteJson(dto.AvailabilityOverrides);
        }
    }

    /// <summary>プロジェクトのメンバー関連を受信内容で置き換えます。</summary>
    public void ReplaceProjectMembers(
        ProjectEntity project,
        IReadOnlyList<ProjectMemberDto> memberships)
    {
        project.Members.Clear();
        foreach (var membership in memberships
                     .GroupBy(item => item.MemberId)
                     .Select(group => group.Last()))
        {
            project.Members.Add(new ProjectMemberEntity
            {
                ProjectId = project.Id,
                MemberId = membership.MemberId,
                ProjectRole = ProjectRoles.IsValid(membership.Role)
                    ? membership.Role
                    : ProjectRoles.Member
            });
        }
    }

    /// <summary>案件への要員アサイン計画を受信内容で置き換えます。</summary>
    public void ReplaceProjectAssignments(
        ProjectEntity project,
        IReadOnlyList<ProjectAssignmentDto> assignments)
    {
        var assignmentIds = assignments.Select(assignment => assignment.Id).ToHashSet();
        var existingAssignments = project.Assignments.ToDictionary(assignment => assignment.Id);
        var removedAssignments = project.Assignments
            .Where(assignment => !assignmentIds.Contains(assignment.Id))
            .ToArray();
        foreach (var removed in removedAssignments) project.Assignments.Remove(removed);
        db.ProjectAssignments.RemoveRange(removedAssignments);
        foreach (var assignment in assignments)
        {
            if (!existingAssignments.TryGetValue(assignment.Id, out var entity))
            {
                entity = new ProjectAssignmentEntity { Id = assignment.Id, ProjectId = project.Id };
                project.Assignments.Add(entity);
            }
            entity.MemberId = assignment.MemberId;
            entity.Role = assignment.Role;
            entity.StartDate = assignment.StartDate;
            entity.EndDate = assignment.EndDate;
            entity.AllocationPercent = assignment.AllocationPercent;
            entity.Status = assignment.Status;
        }
    }

    /// <summary>案件の未充足要員要求を受信内容で置き換えます。</summary>
    public void ReplaceStaffingDemands(
        ProjectEntity project,
        IReadOnlyList<StaffingDemandDto> demands)
    {
        var demandIds = demands.Select(demand => demand.Id).ToHashSet();
        var existingDemands = project.StaffingDemands.ToDictionary(demand => demand.Id);
        var removedDemands = project.StaffingDemands
            .Where(demand => !demandIds.Contains(demand.Id))
            .ToArray();
        foreach (var removed in removedDemands) project.StaffingDemands.Remove(removed);
        db.StaffingDemands.RemoveRange(removedDemands);
        foreach (var demand in demands)
        {
            if (!existingDemands.TryGetValue(demand.Id, out var entity))
            {
                entity = new StaffingDemandEntity { Id = demand.Id, ProjectId = project.Id };
                project.StaffingDemands.Add(entity);
            }
            entity.Role = demand.Role;
            entity.StartDate = demand.StartDate;
            entity.EndDate = demand.EndDate;
            entity.RequiredCount = demand.RequiredCount;
            entity.AllocationPercent = demand.AllocationPercent;
            entity.Status = demand.Status;
        }
    }

    /// <summary>プロジェクトの稼働カレンダーと休日を受信内容で更新します。</summary>
    public void ReplaceCalendar(ProjectEntity project, CalendarDefinitionDto dto)
    {
        var calendarId = project.Calendar!.Id;
        project.Calendar.Name = dto.Name;
        project.Calendar.WorkWeekJson = ScheduleMapper.WriteJson(dto.WorkWeek) ?? "[1,2,3,4,5]";
        project.Calendar.Holidays.Clear();
        foreach (var holiday in dto.Holidays)
        {
            project.Calendar.Holidays.Add(new CalendarHolidayEntity
            {
                CalendarId = calendarId,
                Date = holiday.Date,
                Name = holiday.Name
            });
        }
    }

    /// <summary>タスクをID単位で追加・更新・削除し、並び順を同期します。</summary>
    public void ReplaceTasks(ProjectEntity project, IReadOnlyList<ScheduleTaskDto> tasks)
    {
        var taskIds = tasks.Select(task => task.Id).ToHashSet();
        var existingTasks = project.Tasks.ToDictionary(task => task.Id);
        var removedTasks = project.Tasks.Where(task => !taskIds.Contains(task.Id)).ToArray();
        foreach (var removedTask in removedTasks)
        {
            project.Tasks.Remove(removedTask);
        }
        db.Tasks.RemoveRange(removedTasks);
        for (var index = 0; index < tasks.Count; index += 1)
        {
            var dto = tasks[index];
            if (!existingTasks.TryGetValue(dto.Id, out var entity))
            {
                project.Tasks.Add(ScheduleMapper.ToEntity(dto, project.Id, index));
                continue;
            }

            ApplyTask(entity, dto, index);
        }
    }

    /// <summary>1件のタスク本体と担当者・依存関係を更新します。</summary>
    private static void ApplyTask(TaskEntity entity, ScheduleTaskDto dto, int sortOrder)
    {
        entity.ParentId = dto.ParentId;
        entity.Title = dto.Title;
        entity.Type = dto.Type;
        entity.Status = dto.Status;
        entity.Start = dto.Start;
        entity.End = dto.End;
        entity.Progress = dto.Progress;
        entity.Color = dto.Color;
        entity.Expanded = dto.Expanded;
        entity.SortOrder = sortOrder;
        entity.Description = dto.Description;
        entity.EffortHours = dto.EffortHours;
        entity.ActualStart = dto.ActualStart;
        entity.ActualEnd = dto.ActualEnd;
        entity.BaselineStart = dto.BaselineStart;
        entity.BaselineEnd = dto.BaselineEnd;
        entity.BaselineCapturedAt = dto.BaselineCapturedAt;
        entity.ChecklistJson = ScheduleMapper.WriteJson(dto.Checklist);
        entity.CommentsJson = ScheduleMapper.WriteJson(dto.Comments);
        entity.LinksJson = ScheduleMapper.WriteJson(dto.Links);

        var allocations = (dto.AssigneeAllocations ?? [])
            .GroupBy(allocation => allocation.MemberId)
            .ToDictionary(group => group.Key, group => group.Last().Percent);
        var assigneeIds = dto.AssigneeIds.Distinct().ToHashSet();
        entity.Assignments.RemoveAll(assignment => !assigneeIds.Contains(assignment.MemberId));
        foreach (var assignment in entity.Assignments)
        {
            assignment.Percent = allocations.GetValueOrDefault(assignment.MemberId);
        }
        foreach (var memberId in assigneeIds.Where(memberId =>
                     entity.Assignments.All(assignment => assignment.MemberId != memberId)))
        {
            entity.Assignments.Add(new TaskAssignmentEntity
            {
                MemberId = memberId,
                Percent = allocations.GetValueOrDefault(memberId),
                TaskId = entity.Id
            });
        }

        var dependencyIds = (dto.Dependencies ?? []).Distinct().ToHashSet();
        entity.Dependencies.RemoveAll(dependency => !dependencyIds.Contains(dependency.DependsOnTaskId));
        foreach (var dependencyId in dependencyIds.Where(dependencyId =>
                     entity.Dependencies.All(dependency => dependency.DependsOnTaskId != dependencyId)))
        {
            entity.Dependencies.Add(new TaskDependencyEntity
            {
                DependsOnTaskId = dependencyId,
                TaskId = entity.Id
            });
        }
    }
}
