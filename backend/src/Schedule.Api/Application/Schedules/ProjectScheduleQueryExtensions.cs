using Microsoft.EntityFrameworkCore;
using Schedule.Api.Domain;

namespace Schedule.Api.Application;

/// <summary>読み取りと保存で共通の、案件詳細の読込範囲を定義します。</summary>
public static class ProjectScheduleQueryExtensions
{
    /// <summary>プロジェクトを関連データと一緒に読み込むクエリを作成します。</summary>
    public static IQueryable<ProjectEntity> WithScheduleDetails(this IQueryable<ProjectEntity> projects)
    {
        return projects
            .AsSplitQuery()
            .Include(project => project.Members)
            .Include(project => project.Calendar!)
                .ThenInclude(calendar => calendar.Holidays)
            .Include(project => project.Issues)
            .Include(project => project.WorkLogs)
            .Include(project => project.Assignments)
            .Include(project => project.StaffingDemands)
            .Include(project => project.Tasks)
                .ThenInclude(task => task.Assignments)
            .Include(project => project.Tasks)
                .ThenInclude(task => task.Dependencies);
    }
}
