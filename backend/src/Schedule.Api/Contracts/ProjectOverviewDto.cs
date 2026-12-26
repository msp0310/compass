namespace Schedule.Api.Contracts;

/// <summary>案件の背景を共有する概要とリンク集のAPI契約です。未作成の概要はバージョン0で表します。</summary>
public sealed record ProjectOverviewDto(
    string ProjectId,
    string Body,
    int Version,
    string? UpdatedAt,
    string? UpdatedBy,
    IReadOnlyList<ProjectLinkDto> Links);

/// <summary>案件の関連資料や環境へのリンクです。</summary>
public sealed record ProjectLinkDto(
    string Id,
    string Title,
    string Url,
    string Category,
    string? Note,
    string CreatedBy,
    string UpdatedAt);

/// <summary>案件概要の本文を保存する要求です。</summary>
public sealed record SaveProjectOverviewRequest(string Body, int ExpectedVersion);

/// <summary>リンクを追加・更新する要求です。</summary>
public sealed record SaveProjectLinkRequest(string Title, string Url, string Category, string? Note);

/// <summary>リンクの表示順を保存する要求です。</summary>
public sealed record ReorderProjectLinksRequest(IReadOnlyList<string> LinkIds);
