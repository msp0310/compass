using Microsoft.Extensions.Options;
using Schedule.Api.Application;
using Schedule.Api.Contracts;
using Schedule.Api.Mcp;

namespace Schedule.Api.Endpoints;

/// <summary>ログイン中の利用者が、自分のアクセスキーを管理するAPIを登録します。</summary>
public static class PersonalAccessTokenEndpoints
{
    public static RouteGroupBuilder MapPersonalAccessTokenEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/auth/access-tokens");

        api.MapGet("/", async (
            HttpContext context,
            PersonalAccessTokenService tokens,
            IOptions<McpOptions> options,
            CancellationToken cancellationToken) =>
            context.Items["CurrentUser"] is AuthUserDto user
                ? Results.Ok(new PersonalAccessTokenListDto(
                    options.Value.Enabled,
                    await tokens.ListAsync(user, cancellationToken)))
                : Results.Unauthorized());

        api.MapPost("/", async (
            CreatePersonalAccessTokenRequest request,
            HttpContext context,
            PersonalAccessTokenService tokens,
            IOptions<McpOptions> options,
            CancellationToken cancellationToken) =>
        {
            if (context.Items["CurrentUser"] is not AuthUserDto user) return Results.Unauthorized();
            if (!options.Value.Enabled) return Results.NotFound();
            try
            {
                context.Response.Headers.CacheControl = "no-store";
                return Results.Ok(await tokens.CreateAsync(request, user, cancellationToken));
            }
            catch (ArgumentException error)
            {
                return Results.BadRequest(new { message = error.Message });
            }
        });

        api.MapDelete("/{tokenId}", async (
            string tokenId,
            HttpContext context,
            PersonalAccessTokenService tokens,
            CancellationToken cancellationToken) =>
        {
            if (context.Items["CurrentUser"] is not AuthUserDto user) return Results.Unauthorized();
            return await tokens.RevokeAsync(tokenId, user, cancellationToken)
                ? Results.NoContent()
                : Results.NotFound();
        });

        return api;
    }
}
