using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using ModelContextProtocol;
using Schedule.Api.Application;
using Schedule.Api.Contracts;

namespace Schedule.Api.Mcp;

/// <summary>利用者の確認、エラーの言い換え、監査、応答の形式をツール間で共通化します。</summary>
public abstract class CompassToolBase(IHttpContextAccessor httpContextAccessor, AuditLogService auditLogs)
{
    private const string NotFoundMessage = "案件が見つからないか、閲覧する権限がありません。list_projectsで案件IDを確認してください。";

    // 日本語を\uXXXXへ変換せず、空の項目を省いて、AIが読む量を抑えます。HTMLへは埋め込みません。
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    /// <summary>案件を読み取り、閲覧した事実を監査ログへ残します。存在しない案件と権限のない案件は区別させません。</summary>
    protected async Task<T> ReadProjectAsync<T>(
        string projectId,
        string action,
        Func<AuthUserDto, Task<T?>> read,
        CancellationToken cancellationToken)
        where T : class
    {
        var user = GetUser();
        var result = await ExecuteAsync(() => read(user), NotFoundMessage);
        await RecordAsync(user, action, projectId, cancellationToken);
        return result;
    }

    /// <summary>更新を許可したアクセスキーかを確認して、更新します。監査ログは更新処理側が残します。</summary>
    protected async Task<T> WriteAsync<T>(Func<AuthUserDto, Task<T?>> write)
        where T : class
    {
        if (httpContextAccessor.HttpContext?.Items[McpAuthenticationMiddleware.PrincipalItemKey]
            is not AccessTokenPrincipal { CanWrite: true } principal)
            throw new McpException("このアクセスキーは読み取り専用です。更新するには、COMPASSの「AI連携」で更新を許可したキーを発行してください。");
        return await ExecuteAsync(
            () => write(principal.User),
            "対象が見つからないか、更新する権限がありません。IDと案件内の権限を確認してください。");
    }

    private static async Task<T> ExecuteAsync<T>(Func<Task<T?>> action, string notFoundMessage)
        where T : class
    {
        try
        {
            return await action() ?? throw new McpException(notFoundMessage);
        }
        catch (ProjectAccessDeniedException)
        {
            throw new McpException(notFoundMessage);
        }
        catch (ArgumentException error)
        {
            throw new McpException(error.Message);
        }
        catch (ScheduleConflictException)
        {
            throw new McpException("他の人が案件を更新しました。最新の内容を取得し直し、変更内容を利用者に確認してからやり直してください。");
        }
    }

    protected Task RecordAsync(
        AuthUserDto user,
        string action,
        string? projectId,
        CancellationToken cancellationToken) =>
        auditLogs.RecordAsync(
            user, action, projectId is null ? "system" : "project", projectId, "project", projectId, null, cancellationToken);

    protected AuthUserDto GetUser() =>
        httpContextAccessor.HttpContext?.Items["CurrentUser"] as AuthUserDto
        ?? throw new McpException("アクセスキーを確認できませんでした。");

    protected static bool Contains(string? value, string? query) =>
        string.IsNullOrWhiteSpace(query) ||
        (value?.Contains(query.Trim(), StringComparison.OrdinalIgnoreCase) ?? false);

    protected static string Serialize<T>(T value) => JsonSerializer.Serialize(value, JsonOptions);
}
