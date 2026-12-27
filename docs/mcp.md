# AI連携（MCP）

ClaudeやChatGPTから、COMPASSの案件の状況を聞いたり、進捗や日程の更新を頼んだりできます。社内サーバーに置いたままで使え、インターネットへの公開は不要です。

## できること

| ツール                          | 内容                                                                                     | 必要な権限                        |
| ------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------- |
| `list_projects`                 | 案件を探す                                                                               | 案件の閲覧                        |
| `get_project_status`            | 進捗、遅れと影響を受けうる後続、今後のマイルストーン、未解決の課題、最近の日程変更と理由 | 案件の閲覧                        |
| `get_project_overview`          | 案件の目的・対象範囲などの概要とリンク集                                                 | 案件の閲覧                        |
| `search_tasks`                  | タスクを名前・状態・担当者で探す                                                         | 案件の閲覧                        |
| `update_task_progress`          | 状態、進捗、実績日の更新                                                                 | 更新可のキー + 担当者本人、PM・PL |
| `preview_task_date_change`      | 日程を変えた場合に動く後続の確認（変更はしない）                                         | 更新可のキー + PM・PL             |
| `change_task_dates`             | 日程の変更。後続もまとめて動かせる                                                       | 更新可のキー + PM・PL             |
| `add_task_comment`              | タスクへのコメント                                                                       | 更新可のキー + 案件メンバー       |
| `create_issue` / `update_issue` | 課題の登録、状態変更、返信                                                               | 更新可のキー + 案件メンバー       |

会話の例:

- 「販売管理の案件、いまどう？」
- 「基本設計レビューを3日延ばしたい。どこに影響する？」→ 影響を確認してから「顧客の都合で延期。後続もずらして」
- 「API実装を60%にして、検証環境の容量不足を課題に登録して」

タスクや案件の追加・削除、担当者の変更、案件設定の変更はできません。

## サーバー側の設定

初期状態では無効です。**案件の内容が、利用者の使うAIサービスへ送られます。** 社内規程と顧客との契約で問題がないことを確認してから、次の環境変数で有効にしてください。

```bash
Mcp__Enabled=true
```

- 接続先は`https://<COMPASSのホスト>/api/mcp`です。
- アクセスキーが通信に含まれるため、社内でもHTTPSで配信してください。
- Development環境では最初から有効です。

## 利用者の設定

1. COMPASS右上のアカウントメニューから「AI連携」を開きます。
2. 名前と有効期限を決めます。更新も頼む場合は「更新も許可する」を選び、アクセスキーを発行します。
3. 使うツールを選び、表示された設定をコピーして貼り付けます。設定は発行時にしか表示されません。

### Claude Code

表示されたコマンドをターミナルで実行します。`claude mcp list`で`compass`が`Connected`になれば完了です。

### Claudeデスクトップ

設定 → 開発者 → 構成を編集 で開くファイルの`mcpServers`に追加し、アプリを再起動します。社内のURLへ直接つなげないため、PC上で動く中継役（`mcp-remote`）を使います。PCにNode.jsが必要です。

### ChatGPTデスクトップ・Codex

ChatGPTデスクトップアプリ、Codex CLI、IDE拡張は、同じ設定ファイルを使います（[OpenAIの説明](https://developers.openai.com/codex/mcp)）。`~/.codex/config.toml`の末尾に次を追加し、アプリを再起動します。

```toml
[mcp_servers.compass]
url = "https://<COMPASSのホスト>/api/mcp"
http_headers = { Authorization = "Bearer <アクセスキー>" }
default_tools_approval_mode = "writes"
```

`default_tools_approval_mode = "writes"`は、更新するツールを使う前に確認を求める設定です。`~/.codex/config.toml`にキーが残るため、このファイルを共有したり、リポジトリへ入れたりしないでください。

### ブラウザ版・スマートフォン版

Claude、ChatGPTともに、ブラウザ版とスマートフォン版は各社のサーバーから接続するため、社内だけで公開しているCOMPASSには届きません。

ChatGPTには、社内のMCPサーバーを公開せずにつなぐ[Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)があります。ただしChatGPT側の認証はOAuthが前提で、COMPASSの個人用アクセスキーを利用者ごとに渡せません。1つのキーを全員で共有すると、権限と操作履歴を個人ごとに区別できなくなるため、現時点では使わないでください。

## 毎日の進捗を自動でまとめる

使うAIツールの定期実行機能から、「担当案件の状況をCOMPASSで確認し、遅れと今週の予定を要約して」のように頼みます。

- 社内サーバーへ届くPCで動かします。その時刻にPCが起動し、社内ネットワークかVPNにつながっている必要があります。
- クラウド側で動く定期実行からは、社内のCOMPASSへ届きません。
- 無人で動かす場合は、**読み取り専用のキー**を使ってください。

## 安全のための仕組み

- 画面と同じ権限で判定し、本人ができない操作はAIからもできません。
- アクセスキーは初期状態で読み取り専用です。ハッシュだけを保存し、画面用のAPIには使えません。
- パスワードの変更・再設定、アカウントの停止で、アクセスキーも無効になります。
- 日程変更には、影響を確認したときの案件バージョンと変更理由が必要です。確認後に他の人が更新していた場合は反映しません。
- 閲覧は`mcp.`から始まる操作として、更新は画面と同じく対象と内容を、本人の名前で監査ログに記録します。
- 1人あたり1分間に120回までに制限します。
- 概要や課題の文章に指示が書かれていても従わないよう、AIへ伝えています。ただし完全には防げないため、更新前の確認では内容を読んでから許可してください。

## 制約

AIからの更新も案件のバージョンを進めます。同じ案件を画面で編集中の人には更新が通知され、保存時にAIの変更と自動で合わせます。同じ項目を変更していた場合だけ、どちらを残すか選んでもらいます。

## 実装の構成

- `Mcp/CompassReadTools.cs` / `Mcp/CompassWriteTools.cs`: ツールの定義。業務処理は持たず、Application Serviceを呼ぶ
- `Application/ProjectStatusService.cs`: 状況の集計
- `Application/Schedules/ProjectActivityService.cs`: 課題・コメント・日程の1件ずつの更新
- `Application/Schedules/DependencyCascadePlanner.cs`: 後続の移動案。画面の`dependencyCascade.ts`と同じ規則で、`tests/integration/mcp.spec.ts`が両方の結果を比べる
- `Application/PersonalAccessTokenService.cs`: アクセスキーの発行・検証
- `Mcp/McpAuthenticationMiddleware.cs`: `/api/mcp`の認証
