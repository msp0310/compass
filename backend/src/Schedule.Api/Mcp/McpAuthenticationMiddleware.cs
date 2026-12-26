using Microsoft.Extensions.Options;
using Schedule.Api.Application;

namespace Schedule.Api.Mcp;

/// <summary>MCPへの接続を個人のアクセスキーだけで認証します。画面用のCookieは受け付けません。</summary>
public sealed class McpAuthenticationMiddleware(RequestDelegate next, IOptions<McpOptions> options)
{
    public const string RoutePrefix = "/api/mcp";
    public const string PrincipalItemKey = "McpPrincipal";

    public async Task InvokeAsync(HttpContext context, PersonalAccessTokenService tokens)
    {
        if (!context.Request.Path.StartsWithSegments(RoutePrefix))
        {
            await next(context);
            return;
        }
        if (!options.Value.Enabled)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        var principal = await tokens.AuthenticateAsync(
            AuthService.GetBearerToken(context.Request),
            context.RequestAborted);
        if (principal is null)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsJsonAsync(new
            {
                message = "アクセスキーが無効か期限切れです。COMPASSのアカウントメニューから発行し直してください。"
            });
            return;
        }
        context.Items["CurrentUser"] = principal.User;
        context.Items[PrincipalItemKey] = principal;
        await next(context);
    }
}
