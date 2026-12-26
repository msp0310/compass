using Schedule.Api.Application;
using Schedule.Api.Contracts;
using Xunit;

namespace Schedule.Api.Tests;

/// <summary>画面側の`tests/unit/dependency-cascade.spec.ts`と同じ規則を確認します。2025-06-02は月曜日です。</summary>
public sealed class DependencyCascadePlannerTests
{
    private static readonly CalendarDefinitionDto Calendar = new("calendar", "標準", [1, 2, 3, 4, 5], []);

    [Fact]
    public void DelayMovesSuccessorsAcrossWeekend()
    {
        var plan = Extend(
            [Task("a", "02", "03"), Task("b", "04", "05", ["a"]), Task("c", "06", "06", ["b"])], "05");
        Assert.Equal(["b:06-09:a", "c:10-10:b"], Describe(plan));
    }

    [Fact]
    public void SlackAbsorbsDelayAndShorteningDoesNotPullForward()
    {
        Assert.Empty(Extend([Task("a", "02", "03"), Task("b", "10", "11", ["a"])], "05").Moves);
        Assert.Empty(Extend([Task("a", "02", "05"), Task("b", "06", "06", ["a"])], "03").Moves);
    }

    [Fact]
    public void PlannedOverlapIsPreserved()
    {
        var plan = Extend(
            [Task("a", "02", "06"), Task("b", "04", "11", ["a"]), Task("c", "10", "12", ["b"])], "09");
        Assert.Equal(["b:05-12:a", "c:11-13:b"], Describe(plan));
    }

    [Fact]
    public void StartedTasksAreHeld()
    {
        var plan = Extend(
            [Task("a", "02", "03"), Task("b", "04", "05", ["a"], "inProgress"), Task("c", "06", "06", ["b"])], "06");
        Assert.Empty(plan.Moves);
        Assert.Equal("b", Assert.Single(plan.Held).Id);
    }

    [Fact]
    public void PhaseMovesUnstartedLeavesAndDependentsOfPhase()
    {
        var plan = Extend(
        [
            Task("a", "02", "03"),
            Task("phase", "04", "10", ["a"], type: "phase"),
            Task("p1", "04", "05", parentId: "phase"),
            Task("p2", "09", "10", parentId: "phase"),
            Task("after", "11", "11", ["phase"], type: "milestone")
        ], "04");
        Assert.Equal(["p1:05-06:a", "p2:10-11:a", "after:12-12:phase"], Describe(plan));
    }

    [Fact]
    public void CyclesAndEmptyWorkWeekTerminate()
    {
        var tasks = new[]
        {
            Task("a", "02", "03"), Task("b", "04", "05", ["a", "c"]), Task("c", "06", "06", ["b"])
        };
        Assert.Equal(["b:06-09:a", "c:10-10:b"], Describe(Extend(tasks, "05")));
        Assert.NotEmpty(Extend(tasks, "05", Calendar with { WorkWeek = [] }).Moves);
    }

    private static CascadePlan Extend(
        ScheduleTaskDto[] tasks,
        string end,
        CalendarDefinitionDto? calendar = null) =>
        DependencyCascadePlanner.Plan(
            tasks,
            tasks.Select(task => task.Id == "a" ? task with { End = $"2025-06-{end}" } : task).ToArray(),
            calendar ?? Calendar);

    private static IEnumerable<string> Describe(CascadePlan plan) =>
        plan.Moves.Select(move => $"{move.Before.Id}:{move.Start[8..]}-{move.End[8..]}:{move.CauseTaskId}");

    private static ScheduleTaskDto Task(
        string id,
        string start,
        string end,
        IReadOnlyList<string>? dependencies = null,
        string status = "notStarted",
        string type = "task",
        string? parentId = null) =>
        new(id, parentId, id, type, status, $"2025-06-{start}", $"2025-06-{end}", 0, [], null, "#89b7ff", null,
            dependencies, null, null, null, null, null, null, null, null);
}
