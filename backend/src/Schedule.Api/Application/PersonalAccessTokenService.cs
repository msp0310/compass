using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;

namespace Schedule.Api.Application;

/// <summary>本人の権限で案件を扱うアクセスキーを発行・検証します。画面用セッションとは別に管理します。</summary>
public sealed class PersonalAccessTokenService(ScheduleDbContext db, AuditLogService auditLogs)
{
    /// <summary>漏えい時に検索・検知しやすいよう、キーの先頭に付ける識別子です。</summary>
    public const string TokenPrefix = "compass_pat_";
    private const int MaxActiveTokens = 10;
    private static readonly int[] AllowedLifetimes = [30, 90, 365];

    /// <summary>有効なアクセスキーを新しい順に返します。</summary>
    public async Task<IReadOnlyList<PersonalAccessTokenDto>> ListAsync(
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var tokens = await LoadActiveAsync(user.Id, cancellationToken);
        return tokens.OrderByDescending(token => token.CreatedAt).Select(ToDto).ToArray();
    }

    /// <summary>アクセスキーを発行します。キー本体は呼び出し元へ一度だけ返し、DBには残しません。</summary>
    public async Task<CreatedPersonalAccessTokenDto> CreateAsync(
        CreatePersonalAccessTokenRequest request,
        AuthUserDto user,
        CancellationToken cancellationToken)
    {
        var name = request.Name?.Trim() ?? "";
        if (name.Length is 0 or > 60) throw new ArgumentException("名前は1〜60文字で入力してください。");
        if (!AllowedLifetimes.Contains(request.ExpiresInDays))
            throw new ArgumentException("有効期限の指定が不正です。");
        if ((await LoadActiveAsync(user.Id, cancellationToken)).Count >= MaxActiveTokens)
            throw new ArgumentException($"アクセスキーは{MaxActiveTokens}個までです。使っていないキーを無効にしてください。");

        var now = DateTimeOffset.UtcNow;
        var token = TokenPrefix + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        var entity = new PersonalAccessTokenEntity
        {
            Id = Guid.NewGuid().ToString("N"),
            UserId = user.Id,
            Name = name,
            TokenHash = Hash(token),
            CanWrite = request.CanWrite,
            CreatedAt = now.ToString("O"),
            ExpiresAt = now.AddDays(request.ExpiresInDays).ToString("O")
        };
        db.PersonalAccessTokens.Add(entity);
        await db.SaveChangesAsync(cancellationToken);
        await RecordAsync(user, "access_token.create", entity, cancellationToken);
        return new CreatedPersonalAccessTokenDto(ToDto(entity), token);
    }

    /// <summary>本人のアクセスキーを無効にします。</summary>
    public async Task<bool> RevokeAsync(string tokenId, AuthUserDto user, CancellationToken cancellationToken)
    {
        var entity = await db.PersonalAccessTokens.FirstOrDefaultAsync(
            token => token.Id == tokenId && token.UserId == user.Id && token.RevokedAt == null,
            cancellationToken);
        if (entity is null) return false;
        entity.RevokedAt = DateTimeOffset.UtcNow.ToString("O");
        await db.SaveChangesAsync(cancellationToken);
        await RecordAsync(user, "access_token.revoke", entity, cancellationToken);
        return true;
    }

    /// <summary>アクセスキーを検証し、有効な利用者を返します。</summary>
    public async Task<AccessTokenPrincipal?> AuthenticateAsync(string? token, CancellationToken cancellationToken)
    {
        if (token is null || !token.StartsWith(TokenPrefix, StringComparison.Ordinal)) return null;
        var hash = Hash(token);
        var entity = await db.PersonalAccessTokens
            .Include(item => item.User)
            .FirstOrDefaultAsync(item => item.TokenHash == hash && item.RevokedAt == null, cancellationToken);
        if (entity?.User is not { IsActive: true, PasswordResetRequired: false } || IsExpired(entity)) return null;

        // 問い合わせのたびに書き込まないよう、最終利用日時は1時間単位で更新します。
        var now = DateTimeOffset.UtcNow;
        if (entity.LastUsedAt is null || Parse(entity.LastUsedAt) < now.AddHours(-1))
        {
            entity.LastUsedAt = now.ToString("O");
            await db.SaveChangesAsync(cancellationToken);
        }
        return new AccessTokenPrincipal(AuthService.MapUser(entity.User), entity.CanWrite);
    }

    private async Task<List<PersonalAccessTokenEntity>> LoadActiveAsync(
        string userId,
        CancellationToken cancellationToken)
    {
        var tokens = await db.PersonalAccessTokens
            .AsNoTracking()
            .Where(token => token.UserId == userId && token.RevokedAt == null)
            .ToListAsync(cancellationToken);
        return tokens.Where(token => !IsExpired(token)).ToList();
    }

    private Task RecordAsync(
        AuthUserDto user,
        string action,
        PersonalAccessTokenEntity token,
        CancellationToken cancellationToken) =>
        auditLogs.RecordAsync(
            user, action, "system", null, "access_token", token.Id, new { token.Name, token.ExpiresAt, token.CanWrite }, cancellationToken);

    private static bool IsExpired(PersonalAccessTokenEntity token) => Parse(token.ExpiresAt) <= DateTimeOffset.UtcNow;

    private static DateTimeOffset Parse(string value) => DateTimeOffset.Parse(value, CultureInfo.InvariantCulture);

    private static string Hash(string token) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private static PersonalAccessTokenDto ToDto(PersonalAccessTokenEntity token) =>
        new(token.Id, token.Name, token.CanWrite, token.CreatedAt, token.ExpiresAt, token.LastUsedAt);
}
