using Schedule.Api.Application;
using Schedule.Api.Contracts;
using Xunit;

namespace Schedule.Api.Tests;

public sealed class ProjectStatusServiceTests
{
    private static readonly DateOnly Today = new(2025, 6, 10);

    [Fact]
    public void LateTasksIncludeUnfinishedDownstreamWork()
    {
        var status = Build(
        [
            Task("late", "2025-06-02", "2025-06-06", "inProgress"),
            Task("next", "2025-06-09", "2025-06-12", dependencies: ["late"]),
            Task("done", "2025-06-09", "2025-06-09", "done", dependencies: ["late"]),
            Task("phase", "2025-06-13", "2025-06-20", type: "phase", dependencies: ["next"]),
            Task("inside", "2025-06-13", "2025-06-20", parentId: "phase"),
            Task("release", "2025-06-23", "2025-06-23", type: "milestone", dependencies: ["phase"]),
            Task("unrelated", "2025-06-13", "2025-06-20")
        ]);

        var late = Assert.Single(status.LateTasks.Items);
        Assert.Equal("late", late.Task.Id);
        Assert.Equal(4, late.DaysOverdue);
        Assert.Equal(["next", "inside", "release"], late.AffectedTasks.Items.Select(task => task.Id));
        Assert.Equal("inside", status.TasksEndingSoon.Items.Single(task => task.Phase == "phase").Id);
        Assert.Equal("release", Assert.Single(status.UpcomingMilestones.Items).Id);
    }

    [Fact]
    public void ProgressComparesCompletedWorkWithPlan()
    {
        var status = Build(
        [
            Task("a", "2025-06-02", "2025-06-03", "done", progress: 100),
            Task("b", "2025-06-04", "2025-06-06", "inProgress", progress: 50),
            Task("c", "2025-06-11", "2025-06-12"),
            Task("m", "2025-06-12", "2025-06-12", type: "milestone")
        ]);

        Assert.Equal(new ProjectProgressDto(3, 1, 2, 1, 50), status.Progress);
    }

    [Fact]
    public void ListsReportTotalWhenTruncated()
    {
        var tasks = Enumerable.Range(1, 15)
            .Select(index => Task($"t{index}", "2025-06-02", "2025-06-03"))
            .ToArray();
        var status = Build(tasks);

        Assert.Equal(15, status.LateTasks.Total);
        Assert.Equal(10, status.LateTasks.Items.Count);
    }

    [Fact]
    public void CyclicDependenciesDoNotLoop()
    {
        var status = Build(
        [
            Task("a", "2025-06-02", "2025-06-03", dependencies: ["b"]),
            Task("b", "2025-06-04", "2025-06-05", dependencies: ["a"])
        ]);

        Assert.Equal(2, status.LateTasks.Total);
    }

    [Fact]
    public void RecentChangesKeepReasonsAndExcludeOldOrNonDateChanges()
    {
        var status = Build(
            [Task("a", "2025-06-11", "2025-06-12")],
            [
                Change("end", "2025-06-09T01:00:00Z", "顧客レビューの延期"),
                Change("progress", "2025-06-09T01:00:00Z", null),
                Change("end", "2025-05-01T01:00:00Z", "古い変更")
            ]);

        Assert.Equal("顧客レビューの延期", Assert.Single(status.RecentScheduleChanges.Items).Reason);
    }

    private static ProjectStatusDto Build(
        IReadOnlyList<ScheduleTaskDto> tasks,
        IReadOnlyList<ScheduleChangeLogDto>? changes = null) =>
        ProjectStatusService.Build(
            new ScheduleSnapshotDto(
                new CalendarDefinitionDto("calendar", "標準", [1, 2, 3, 4, 5], []),
                [],
                [],
                new ProjectDto(
                    "project", null, "案件", "案件", "inProgress", [], "2025-06-01", "2025-06-30",
                    new NextMilestoneDto("リリース", "2025-06-23"), "active", null, 1),
                tasks,
                []),
            changes ?? [],
            Today);

    private static ScheduleTaskDto Task(
        string id,
        string start,
        string end,
        string status = "notStarted",
        string type = "task",
        int progress = 0,
        string? parentId = null,
        IReadOnlyList<string>? dependencies = null) =>
        new(id, parentId, id, type, status, start, end, progress, [], null, "#89b7ff", null,
            dependencies, null, null, null, null, null, null, null, null);

    private static ScheduleChangeLogDto Change(string field, string changedAt, string? reason) =>
        new(Guid.NewGuid().ToString("N"), "project", "a", field, "before", "after", 2, changedAt, "担当者", reason);
}
