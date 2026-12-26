using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Schedule.Api.Application;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;
using Xunit;

namespace Schedule.Api.Tests;

public sealed class ProjectOverviewServiceTests
{
    private static readonly SaveProjectLinkRequest DesignLink =
        new("基本設計書", "https://example.com/design", "design", null);

    [Fact]
    public async Task PlannerSavesOverviewWithoutChangingProjectVersion()
    {
        await using var fixture = await Fixture.CreateAsync(ProjectRoles.Planner);
        var saved = await fixture.Service.SaveBodyAsync("project", new("## 目的", 0), fixture.User, default);

        Assert.Equal("## 目的", saved!.Body);
        Assert.Equal(1, saved.Version);
        Assert.Equal(1, (await fixture.Db.Projects.AsNoTracking().SingleAsync()).Version);
        var conflict = await Assert.ThrowsAsync<ScheduleConflictException>(() =>
            fixture.Service.SaveBodyAsync("project", new("古い内容", 0), fixture.User, default));
        Assert.Equal(1, conflict.CurrentVersion);
    }

    [Fact]
    public async Task MemberEditsLinksButNotOverview()
    {
        await using var fixture = await Fixture.CreateAsync(ProjectRoles.Member);
        await Assert.ThrowsAsync<ProjectAccessDeniedException>(() =>
            fixture.Service.SaveBodyAsync("project", new("変更", 0), fixture.User, default));

        var first = await fixture.Service.AddLinkAsync("project", DesignLink, fixture.User, default);
        var second = await fixture.Service.AddLinkAsync(
            "project", DesignLink with { Title = "画面遷移図" }, fixture.User, default);
        await fixture.Service.ReorderLinksAsync("project", new([second!.Id]), fixture.User, default);

        var overview = await fixture.Service.GetAsync("project", fixture.User, default);
        Assert.Equal([second.Id, first!.Id], overview!.Links.Select(link => link.Id));
        Assert.True(await fixture.Service.DeleteLinkAsync("project", first.Id, fixture.User, default));
    }

    [Fact]
    public async Task ViewerCanOnlyRead()
    {
        await using var fixture = await Fixture.CreateAsync(ProjectRoles.Viewer);
        Assert.NotNull(await fixture.Service.GetAsync("project", fixture.User, default));
        await Assert.ThrowsAsync<ProjectAccessDeniedException>(() =>
            fixture.Service.AddLinkAsync("project", DesignLink, fixture.User, default));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("file:///etc/passwd")]
    [InlineData("https://user:secret@example.com/")]
    [InlineData("example.com")]
    public async Task UnsafeUrlsAreRejected(string url)
    {
        await using var fixture = await Fixture.CreateAsync(ProjectRoles.Member);
        await Assert.ThrowsAsync<ArgumentException>(() =>
            fixture.Service.AddLinkAsync("project", DesignLink with { Url = url }, fixture.User, default));
    }

    private sealed class Fixture(SqliteConnection connection, ScheduleDbContext db) : IAsyncDisposable
    {
        public ScheduleDbContext Db { get; } = db;
        public AuthUserDto User { get; } = new("user", "member", "member@example.com", "担当者", SystemRoles.User, false);
        public ProjectOverviewService Service { get; } = new(
            db,
            new ProjectAuthorizationService(db),
            new AuditLogService(db, new HttpContextAccessor()));

        public static async Task<Fixture> CreateAsync(string projectRole)
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var db = new ScheduleDbContext(
                new DbContextOptionsBuilder<ScheduleDbContext>().UseSqlite(connection).Options);
            await db.Database.EnsureCreatedAsync();
            db.Members.Add(new MemberEntity { Id = "member", Name = "担当者" });
            db.Projects.Add(new ProjectEntity { Id = "project", Name = "案件", Workspace = "案件" });
            db.ProjectMembers.Add(new ProjectMemberEntity
            {
                ProjectId = "project",
                MemberId = "member",
                ProjectRole = projectRole
            });
            await db.SaveChangesAsync();
            return new Fixture(connection, db);
        }

        public async ValueTask DisposeAsync()
        {
            await Db.DisposeAsync();
            await connection.DisposeAsync();
        }
    }
}
