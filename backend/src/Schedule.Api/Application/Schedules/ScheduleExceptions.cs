namespace Schedule.Api.Application;

/// <summary>クライアントが古いバージョンを保存しようとしたことを表します。</summary>
public sealed class ScheduleConflictException(int currentVersion) : Exception("Schedule version conflict.")
{
    public int CurrentVersion { get; } = currentVersion;
}

/// <summary>案件内権限が不足している操作を表します。</summary>
public sealed class ProjectAccessDeniedException : Exception
{
}
