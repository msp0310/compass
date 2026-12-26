using Schedule.Api.Application;
using Schedule.Api.Contracts;

namespace Schedule.Api.Endpoints;

/// <summary>案件概要とリンク集のAPIを登録します。</summary>
public static class ProjectOverviewEndpoints
{
    public static RouteGroupBuilder MapProjectOverviewEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/projects/{projectId}/overview");

        api.MapGet("/", (
            string projectId,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
                OkOrNotFound(await overviews.GetAsync(projectId, user, cancellationToken))));

        api.MapPut("/", (
            string projectId,
            SaveProjectOverviewRequest request,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
                OkOrNotFound(await overviews.SaveBodyAsync(projectId, request, user, cancellationToken))));

        api.MapPost("/links", (
            string projectId,
            SaveProjectLinkRequest request,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
                OkOrNotFound(await overviews.AddLinkAsync(projectId, request, user, cancellationToken))));

        api.MapPut("/links/order", (
            string projectId,
            ReorderProjectLinksRequest request,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
            {
                await overviews.ReorderLinksAsync(projectId, request, user, cancellationToken);
                return Results.NoContent();
            }));

        api.MapPut("/links/{linkId}", (
            string projectId,
            string linkId,
            SaveProjectLinkRequest request,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
                OkOrNotFound(await overviews.UpdateLinkAsync(projectId, linkId, request, user, cancellationToken))));

        api.MapDelete("/links/{linkId}", (
            string projectId,
            string linkId,
            HttpContext context,
            ProjectOverviewService overviews,
            CancellationToken cancellationToken) =>
            ExecuteAsync(context, async user =>
                await overviews.DeleteLinkAsync(projectId, linkId, user, cancellationToken)
                    ? Results.NoContent()
                    : Results.NotFound()));

        return api;
    }

    private static IResult OkOrNotFound<T>(T? value) where T : class =>
        value is null ? Results.NotFound() : Results.Ok(value);

    /// <summary>ログイン確認と、業務例外からHTTP応答への変換をまとめます。</summary>
    private static async Task<IResult> ExecuteAsync(
        HttpContext context,
        Func<AuthUserDto, Task<IResult>> action)
    {
        if (context.Items["CurrentUser"] is not AuthUserDto user) return Results.Unauthorized();
        try
        {
            return await action(user);
        }
        catch (ProjectAccessDeniedException)
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }
        catch (ScheduleConflictException conflict)
        {
            return Results.Conflict(new
            {
                message = "案件概要が別の人に更新されています。",
                currentVersion = conflict.CurrentVersion
            });
        }
        catch (ArgumentException error)
        {
            return Results.BadRequest(new { message = error.Message });
        }
    }
}
