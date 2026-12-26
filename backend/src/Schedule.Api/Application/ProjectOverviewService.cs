using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>
/// 案件概要とリンク集を管理します。
/// 日程の編集中でも競合しないよう、案件スケジュールのバージョンは更新しません。
/// </summary>
public sealed class ProjectOverviewService(
    ScheduleDbContext db,
    ProjectAuthorizationService authorization,
    AuditLogService auditLogs)
{
    private const int MaxBodyLength = 20_000;
    private const int MaxLinkCount = 100;
    private static readonly HashSet<string> LinkCategories =
        ["design", "development", "environment", "communication", "other"];

    /// <summary>概要とリンク集を取得します。案件がなければnullを返します。</summary>
    public async Task<ProjectOverviewDto?> GetAsync(
        string projectId,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanView) throw new ProjectAccessDeniedException();
        if (!await db.Projects.AnyAsync(project => project.Id == projectId, cancellationToken)) return null;

        var overview = await db.ProjectOverviews
            .AsNoTracking()
            .FirstOrDefaultAsync(entity => entity.ProjectId == projectId, cancellationToken);
        var links = await db.ProjectLinks
            .AsNoTracking()
            .Where(link => link.ProjectId == projectId)
            .OrderBy(link => link.SortOrder)
            .ThenBy(link => link.CreatedAt)
            .ToListAsync(cancellationToken);
        return new ProjectOverviewDto(
            projectId,
            overview?.Body ?? "",
            overview?.Version ?? 0,
            overview?.UpdatedAt,
            overview?.UpdatedBy,
            links.Select(ToDto).ToArray());
    }

    /// <summary>計画の編集権限を持つ利用者が、概要の本文を保存します。</summary>
    public async Task<ProjectOverviewDto?> SaveBodyAsync(
        string projectId,
        SaveProjectOverviewRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanEditPlan) throw new ProjectAccessDeniedException();
        var body = request.Body?.Trim() ?? "";
        if (body.Length > MaxBodyLength)
            throw new ArgumentException($"概要は{MaxBodyLength:N0}文字以内で入力してください。");
        if (!await db.Projects.AnyAsync(project => project.Id == projectId, cancellationToken)) return null;

        var overview = await db.ProjectOverviews
            .FirstOrDefaultAsync(entity => entity.ProjectId == projectId, cancellationToken);
        var currentVersion = overview?.Version ?? 0;
        if (request.ExpectedVersion != currentVersion) throw new ScheduleConflictException(currentVersion);
        if (overview is null)
        {
            overview = new ProjectOverviewEntity { ProjectId = projectId, Version = 0 };
            db.ProjectOverviews.Add(overview);
        }
        overview.Body = body;
        overview.Version = currentVersion + 1;
        overview.UpdatedAt = DateTimeOffset.UtcNow.ToString("O");
        overview.UpdatedBy = user.Name;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            // 初回保存が同時に行われた場合も、主キーの重複を通常の競合として扱います。
            db.ChangeTracker.Clear();
            var latestVersion = await db.ProjectOverviews
                .Where(entity => entity.ProjectId == projectId)
                .Select(entity => (int?)entity.Version)
                .FirstOrDefaultAsync(cancellationToken);
            if (latestVersion is null || latestVersion == currentVersion) throw;
            throw new ScheduleConflictException(latestVersion.Value);
        }
        await RecordAsync(user, "project.overview.save", projectId, projectId, new { overview.Version }, cancellationToken);
        return await GetAsync(projectId, user, cancellationToken);
    }

    /// <summary>リンクを末尾に追加します。</summary>
    public async Task<ProjectLinkDto?> AddLinkAsync(
        string projectId,
        SaveProjectLinkRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await EnsureCanEditLinksAsync(projectId, user, cancellationToken);
        var values = ValidateLink(request);
        if (!await db.Projects.AnyAsync(project => project.Id == projectId, cancellationToken)) return null;
        var orders = await db.ProjectLinks
            .Where(link => link.ProjectId == projectId)
            .Select(link => link.SortOrder)
            .ToListAsync(cancellationToken);
        if (orders.Count >= MaxLinkCount)
            throw new ArgumentException($"リンクは1案件につき{MaxLinkCount}件までです。");

        var now = DateTimeOffset.UtcNow.ToString("O");
        var link = new ProjectLinkEntity
        {
            Id = Guid.NewGuid().ToString("N"),
            ProjectId = projectId,
            SortOrder = orders.Count == 0 ? 0 : orders.Max() + 1,
            CreatedAt = now,
            CreatedBy = user.Name
        };
        Apply(link, values, user, now);
        db.ProjectLinks.Add(link);
        await db.SaveChangesAsync(cancellationToken);
        await RecordAsync(user, "project.link.add", projectId, link.Id, new { link.Title, link.Url }, cancellationToken);
        return ToDto(link);
    }

    /// <summary>リンクの内容を更新します。</summary>
    public async Task<ProjectLinkDto?> UpdateLinkAsync(
        string projectId,
        string linkId,
        SaveProjectLinkRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await EnsureCanEditLinksAsync(projectId, user, cancellationToken);
        var values = ValidateLink(request);
        var link = await FindLinkAsync(projectId, linkId, cancellationToken);
        if (link is null) return null;
        Apply(link, values, user, DateTimeOffset.UtcNow.ToString("O"));
        await db.SaveChangesAsync(cancellationToken);
        await RecordAsync(user, "project.link.update", projectId, link.Id, new { link.Title, link.Url }, cancellationToken);
        return ToDto(link);
    }

    /// <summary>リンクを削除します。</summary>
    public async Task<bool> DeleteLinkAsync(
        string projectId,
        string linkId,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await EnsureCanEditLinksAsync(projectId, user, cancellationToken);
        var link = await FindLinkAsync(projectId, linkId, cancellationToken);
        if (link is null) return false;
        db.ProjectLinks.Remove(link);
        await db.SaveChangesAsync(cancellationToken);
        await RecordAsync(user, "project.link.delete", projectId, link.Id, new { link.Title, link.Url }, cancellationToken);
        return true;
    }

    /// <summary>指定順に並べ替えます。並べ替え中に追加されたリンクは末尾に残します。</summary>
    public async Task ReorderLinksAsync(
        string projectId,
        ReorderProjectLinksRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        await EnsureCanEditLinksAsync(projectId, user, cancellationToken);
        var positions = (request.LinkIds ?? [])
            .Distinct()
            .Select((id, index) => (id, index))
            .ToDictionary(item => item.id, item => item.index);
        var links = await db.ProjectLinks
            .Where(link => link.ProjectId == projectId)
            .ToListAsync(cancellationToken);
        var ordered = links
            .OrderBy(link => positions.GetValueOrDefault(link.Id, int.MaxValue))
            .ThenBy(link => link.SortOrder)
            .ToArray();
        for (var index = 0; index < ordered.Length; index += 1) ordered[index].SortOrder = index;
        await db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>リンクは案件メンバーなら誰でも編集でき、参照のみの利用者は編集できません。</summary>
    private async Task EnsureCanEditLinksAsync(
        string projectId,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var access = await authorization.GetProjectAccessAsync(user, projectId, cancellationToken);
        if (!access.CanComment) throw new ProjectAccessDeniedException();
    }

    private Task<ProjectLinkEntity?> FindLinkAsync(
        string projectId,
        string linkId,
        CancellationToken cancellationToken) =>
        db.ProjectLinks.FirstOrDefaultAsync(
            link => link.ProjectId == projectId && link.Id == linkId,
            cancellationToken);

    private Task RecordAsync(
        AuthUserDto user,
        string action,
        string projectId,
        string targetId,
        object detail,
        CancellationToken cancellationToken) =>
        auditLogs.RecordAsync(user, action, "project", projectId, "overview", targetId, detail, cancellationToken);

    private static SaveProjectLinkRequest ValidateLink(SaveProjectLinkRequest request)
    {
        var title = request.Title?.Trim() ?? "";
        var url = request.Url?.Trim() ?? "";
        var note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim();
        if (title.Length is 0 or > 100) throw new ArgumentException("名前は1〜100文字で入力してください。");
        // javascript: などのURLを保存させず、認証情報を含むURLも共有させません。
        if (url.Length > 2_000 ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("http" or "https"))
            throw new ArgumentException("URLはhttp://またはhttps://から入力してください。");
        if (uri.UserInfo.Length > 0)
            throw new ArgumentException("ユーザー名やパスワードを含むURLは登録できません。");
        if (note?.Length > 200) throw new ArgumentException("メモは200文字以内で入力してください。");
        if (!LinkCategories.Contains(request.Category ?? ""))
            throw new ArgumentException("リンクの分類が不正です。");
        return new SaveProjectLinkRequest(title, url, request.Category!, note);
    }

    private static void Apply(ProjectLinkEntity link, SaveProjectLinkRequest values, AuthUserDto user, string now)
    {
        link.Title = values.Title;
        link.Url = values.Url;
        link.Category = values.Category;
        link.Note = values.Note;
        link.UpdatedAt = now;
        link.UpdatedBy = user.Name;
    }

    private static ProjectLinkDto ToDto(ProjectLinkEntity link) => new(
        link.Id,
        link.Title,
        link.Url,
        link.Category,
        link.Note,
        link.CreatedBy,
        link.UpdatedAt);
}
