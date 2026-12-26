export type AiClient = "chatGpt" | "claudeCode" | "claudeDesktop";

export const aiClientLabels: Record<AiClient, string> = {
  claudeCode: "Claude Code",
  claudeDesktop: "Claudeデスクトップ",
  chatGpt: "ChatGPT / Codex",
};

export const aiClients = Object.keys(aiClientLabels) as AiClient[];

export const tokenLifetimes = [30, 90, 365] as const;

const authVariable = "COMPASS_AUTH";

/** 選んだAIツールに貼り付ける設定を作ります。`origin`はCOMPASSを開いているアドレスです。 */
export function buildSetupSnippet(client: AiClient, origin: string, token: string) {
  const url = `${origin}/api/mcp`;
  const authorization = `Bearer ${token}`;
  if (client === "claudeCode") {
    return `claude mcp add --transport http --scope user compass ${url} --header "Authorization: ${authorization}"`;
  }
  if (client === "chatGpt") {
    // アプリの起動方法によって環境変数を読めないことがあるため、値を直接書きます。
    // `writes`は、読み取り以外のツールを使う前に確認を求める設定です。
    return [
      "[mcp_servers.compass]",
      `url = "${url}"`,
      `http_headers = { Authorization = "${authorization}" }`,
      'default_tools_approval_mode = "writes"',
    ].join("\n");
  }
  // デスクトップアプリは社内のURLへ直接つなげないため、PC上の中継役を経由します。
  // 引数内の空白を分割するOSがあるので、認証ヘッダーの値は環境変数で渡します。
  return JSON.stringify(
    {
      mcpServers: {
        compass: {
          args: [
            "-y",
            "mcp-remote",
            url,
            "--header",
            `Authorization:\${${authVariable}}`,
            ...(url.startsWith("http://") ? ["--allow-http"] : []),
          ],
          command: "npx",
          env: { [authVariable]: authorization },
        },
      },
    },
    null,
    2,
  );
}
