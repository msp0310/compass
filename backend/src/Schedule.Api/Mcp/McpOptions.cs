namespace Schedule.Api.Mcp;

/// <summary>
/// AIツール連携（MCP）の設定です。
/// 案件の内容が利用者の使うAIサービスへ渡るため、サーバー管理者が明示的に有効にしたときだけ公開します。
/// </summary>
public sealed class McpOptions
{
    public const string SectionName = "Mcp";

    public bool Enabled { get; set; }
}
