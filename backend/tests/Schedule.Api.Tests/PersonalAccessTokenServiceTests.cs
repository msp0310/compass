using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Schedule.Api.Application;
using Schedule.Api.Contracts;
using Schedule.Api.Domain;
using Schedule.Api.Infrastructure;
using Xunit;

namespace Schedule.Api.Tests;

public sealed class PersonalAccessTokenServiceTests : IAsyncLifetime
{
    private const string Password = "Password123!";
    private readonly SqliteConnection connection = new("Data Source=:memory:");
    private ScheduleDbContext db = null!;
    private PersonalAccessTokenService service = null!;
    private readonly AuthUserDto user = new("user", null, "user@example.com", "利用者", SystemRoles.User, false);

    public async Task InitializeAsync()
    {
        await connection.OpenAsync();
        db = new ScheduleDbContext(
            new DbContextOptionsBuilder<ScheduleDbContext>().UseSqlite(connection).Options);
        await db.Database.EnsureCreatedAsync();
        db.Users.Add(new UserEntity
        {
            Id = user.Id,
            Email = user.Email,
            EmailNormalized = AuthService.NormalizeEmail(user.Email),
            Name = user.Name,
            Role = user.Role,
            PasswordHash = PasswordHasher.HashPassword(Password)
        });
        await db.SaveChangesAsync();
        service = new PersonalAccessTokenService(db, new AuditLogService(db, new HttpContextAccessor()));
    }

    public async Task DisposeAsync()
    {
        await db.DisposeAsync();
        await connection.DisposeAsync();
    }

    [Fact]
    public async Task TokenAuthenticatesOwnerAndIsStoredOnlyAsHash()
    {
        var created = await service.CreateAsync(new("ノートPC", 90), user, default);

        Assert.Equal(user.Id, (await service.AuthenticateAsync(created.Token, default))?.User.Id);
        Assert.DoesNotContain(created.Token, (await db.PersonalAccessTokens.SingleAsync()).TokenHash);
        Assert.Null(await service.AuthenticateAsync(created.Token + "0", default));
        // 画面用APIのセッションとしては使えません。
        Assert.Null(await new AuthService(db).GetUserByTokenAsync(created.Token, default));
    }

    [Fact]
    public async Task RevokedAndExpiredTokensAreRejected()
    {
        var revoked = await service.CreateAsync(new("無効化", 30), user, default);
        Assert.False(await service.RevokeAsync(revoked.Item.Id, user with { Id = "other" }, default));
        Assert.True(await service.RevokeAsync(revoked.Item.Id, user, default));
        Assert.Null(await service.AuthenticateAsync(revoked.Token, default));

        var expired = await service.CreateAsync(new("期限切れ", 30), user, default);
        var entity = await db.PersonalAccessTokens.SingleAsync(token => token.Id == expired.Item.Id);
        entity.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1).ToString("O");
        await db.SaveChangesAsync();
        Assert.Null(await service.AuthenticateAsync(expired.Token, default));
        Assert.Empty(await service.ListAsync(user, default));
    }

    [Fact]
    public async Task PasswordChangeAndDisabledAccountInvalidateTokens()
    {
        var created = await service.CreateAsync(new("変更前", 90), user, default);
        await new AuthService(db).ChangePasswordAsync(user, new(Password, "NewPassword123!"), default);
        Assert.Null(await service.AuthenticateAsync(created.Token, default));

        var next = await service.CreateAsync(new("停止前", 90), user, default);
        (await db.Users.SingleAsync()).IsActive = false;
        await db.SaveChangesAsync();
        Assert.Null(await service.AuthenticateAsync(next.Token, default));
    }
}
