namespace Schedule.Api.Contracts;

/// <summary>利用者自身のアクセスキー一覧と、AI連携が有効かどうかを表します。</summary>
public sealed record PersonalAccessTokenListDto(bool Enabled, IReadOnlyList<PersonalAccessTokenDto> Items);

/// <summary>アクセスキーの管理情報です。キー本体は含みません。</summary>
public sealed record PersonalAccessTokenDto(
    string Id,
    string Name,
    bool CanWrite,
    string CreatedAt,
    string ExpiresAt,
    string? LastUsedAt);

/// <summary>アクセスキーの発行要求です。</summary>
public sealed record CreatePersonalAccessTokenRequest(
    string Name,
    int ExpiresInDays,
    bool CanWrite = false);

/// <summary>発行直後に一度だけ返すキー本体です。</summary>
public sealed record CreatedPersonalAccessTokenDto(PersonalAccessTokenDto Item, string Token);

/// <summary>アクセスキーで認証した利用者と、そのキーに許可された操作です。</summary>
public sealed record AccessTokenPrincipal(AuthUserDto User, bool CanWrite);
