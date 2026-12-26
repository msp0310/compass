import { type APIRequestContext, expect, test } from "@playwright/test";

import { planDependencyCascade } from "../../frontend/src/lib/tasks/dependencyCascade";
import { normalizeSummaryTasks } from "../../frontend/src/lib/tasks/taskSummary";
import type { CalendarDefinition, ScheduleTask } from "../../frontend/src/types/schedule";

type ToolResult = { content: { text: string }[]; isError?: boolean };

async function login(request: APIRequestContext) {
  const response = await request.post("/api/auth/login", {
    data: { email: "pm@example.com", password: "Password123!" },
  });
  expect(response.ok()).toBe(true);
  const { cookies } = await request.storageState();
  return { "X-CSRF-Token": cookies.find((item) => item.name === "compass_csrf")?.value ?? "" };
}

async function createToken(request: APIRequestContext, canWrite = false) {
  const headers = await login(request);
  const response = await request.post("/api/auth/access-tokens", {
    data: { canWrite, expiresInDays: 30, name: "結合テスト" },
    headers,
  });
  expect(response.ok()).toBe(true);
  const created = (await response.json()) as { item: { id: string }; token: string };
  return { headers, ...created };
}

function callMcp(request: APIRequestContext, token: string, method: string, params: object = {}) {
  return request.post("/api/mcp", {
    data: { id: 1, jsonrpc: "2.0", method, params },
    headers: {
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
  });
}

/** Streamable HTTPはJSONとイベントストリームのどちらでも応答できるため、両方を読み取ります。 */
async function readResult<T>(response: Awaited<ReturnType<typeof callMcp>>) {
  expect(response.ok(), await response.text()).toBe(true);
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data:"));
  const message = JSON.parse(data ? data.slice("data:".length) : text) as { result: T };
  return message.result;
}

async function callTool(
  request: APIRequestContext,
  token: string,
  name: string,
  args: object = {},
) {
  return readResult<ToolResult>(
    await callMcp(request, token, "tools/call", { arguments: args, name }),
  );
}

test("アクセスキーなし、または画面のログインだけではMCPへ接続できない", async ({ request }) => {
  await login(request);
  const response = await callMcp(request, "invalid", "tools/list");
  expect(response.status()).toBe(401);
});

test("AIツールから案件を探し、状況・概要・タスクを読み取れる", async ({ request }) => {
  const { token } = await createToken(request);
  const { tools } = await readResult<{
    tools: { annotations?: { readOnlyHint?: boolean }; name: string }[];
  }>(await callMcp(request, token, "tools/list"));
  expect(tools.map((tool) => tool.name).toSorted()).toEqual([
    "add_task_comment",
    "change_task_dates",
    "create_issue",
    "get_project_overview",
    "get_project_status",
    "list_projects",
    "preview_task_date_change",
    "search_tasks",
    "update_issue",
    "update_task_progress",
  ]);
  // AIツール側が更新前に確認を出せるよう、更新するものを正しく区別して伝えます。
  expect(
    tools
      .filter((tool) => !tool.annotations?.readOnlyHint)
      .map((tool) => tool.name)
      .toSorted(),
  ).toEqual([
    "add_task_comment",
    "change_task_dates",
    "create_issue",
    "update_issue",
    "update_task_progress",
  ]);

  const list = await callTool(request, token, "list_projects", { query: "販売管理" });
  // 日本語をエスケープせず、そのまま読める形で返します。
  expect(list.content[0].text).toContain("販売管理システム刷新");
  const { items } = JSON.parse(list.content[0].text) as { items: { projectId: string }[] };
  const [{ projectId }] = items;

  const status = await callTool(request, token, "get_project_status", { projectId });
  const summary = JSON.parse(status.content[0].text) as {
    lateTasks: { items: { affectedTasks: { total: number }; task: { title: string } }[] };
    progress: { taskCount: number };
  };
  expect(summary.progress.taskCount).toBeGreaterThan(0);
  const review = summary.lateTasks.items.find((item) => item.task.title.includes("レビュー"));
  expect(review?.affectedTasks.total).toBeGreaterThan(0);
  expect(status.content[0].text).not.toContain("@example.com");

  const overview = await callTool(request, token, "get_project_overview", { projectId });
  expect(overview.isError).toBeFalsy();
  const tasks = await callTool(request, token, "search_tasks", { projectId, query: "API" });
  expect(tasks.content[0].text).toContain("API実装");

  const missing = await callTool(request, token, "get_project_status", { projectId: "missing" });
  expect(missing.isError).toBe(true);
  expect(missing.content[0].text).toContain("案件が見つからないか");
});

test("無効にしたアクセスキーは使えず、利用履歴が監査ログに残る", async ({ request }) => {
  const { headers, item, token } = await createToken(request);
  await callTool(request, token, "list_projects");
  const revoked = await request.delete(`/api/auth/access-tokens/${item.id}`, { headers });
  expect(revoked.status()).toBe(204);
  const response = await callMcp(request, token, "tools/list");
  expect(response.status()).toBe(401);

  // アクセスキーは画面用APIの認証には使えません。
  const auditLogs = await request.get("/api/admin/audit-logs");
  expect(await auditLogs.text()).toContain("mcp.list_projects");
});

const projectId = "site-renewal";

async function getSchedule(request: APIRequestContext) {
  const response = await request.get(`/api/projects/${projectId}/schedule`);
  return (await response.json()) as {
    calendar: CalendarDefinition;
    issues: { id: string; replies: unknown[]; status: string; title: string }[];
    project: { version: number };
    tasks: ScheduleTask[];
  };
}

test("読み取り専用のキーでは更新できない", async ({ request }) => {
  const { token } = await createToken(request);
  const result = await callTool(request, token, "create_issue", {
    body: "",
    projectId,
    title: "登録されない課題",
  });
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toContain("読み取り専用");
  const { issues } = await getSchedule(request);
  expect(issues.map((issue) => issue.title)).not.toContain("登録されない課題");
});

test("会話から日程変更の影響を確認し、後続も含めて理由付きで反映できる", async ({ request }) => {
  const { token } = await createToken(request, true);
  const before = await getSchedule(request);
  const target = before.tasks.find((task) => task.id === "basic-review");
  if (!target) {
    throw new Error("サンプルのタスクが見つかりません。");
  }
  const change = { end: "2025-06-11", projectId, start: target.start, taskId: target.id };
  const previewResult = await callTool(request, token, "preview_task_date_change", change);
  const preview = JSON.parse(previewResult.content[0].text) as {
    scheduleVersion: number;
    successors: { afterEnd: string; afterStart: string; taskId: string }[];
  };

  // 画面の「後続もずらす」と同じ結果になることを、画面側の計算と直接比べます。
  const tasks = normalizeSummaryTasks(before.tasks);
  const plan = planDependencyCascade({
    after: normalizeSummaryTasks(
      tasks.map((task) => (task.id === target.id ? { ...task, end: change.end } : task)),
    ),
    before: tasks,
    calendar: before.calendar,
    calendarAware: true,
  });
  expect(plan.moves.length).toBeGreaterThan(0);
  expect(preview.successors.map((move) => [move.taskId, move.afterStart, move.afterEnd])).toEqual(
    plan.moves.map((move) => [move.taskId, move.after.start, move.after.end]),
  );
  const unchanged = await getSchedule(request);
  expect(unchanged.project.version).toBe(before.project.version);

  const reason = "顧客レビューの延期";
  const stale = await callTool(request, token, "change_task_dates", {
    ...change,
    reason,
    scheduleVersion: preview.scheduleVersion - 1,
    shiftSuccessors: true,
  });
  expect(stale.isError).toBe(true);
  expect(stale.content[0].text).toContain("他の人が案件を更新しました");

  const applied = await callTool(request, token, "change_task_dates", {
    ...change,
    reason,
    scheduleVersion: preview.scheduleVersion,
    shiftSuccessors: true,
  });
  expect(applied.isError, applied.content[0].text).toBeFalsy();
  const after = await getSchedule(request);
  expect(normalizeSummaryTasks(after.tasks).map((task) => [task.id, task.start, task.end])).toEqual(
    plan.tasks.map((task) => [task.id, task.start, task.end]),
  );
  const changes = await request.get(`/api/projects/${projectId}/changes`);
  expect(await changes.text()).toContain(reason);
});

test("会話から進捗・コメント・課題を更新できる", async ({ request }) => {
  const { token } = await createToken(request, true);
  const progress = await callTool(request, token, "update_task_progress", {
    progress: 40,
    projectId,
    status: "inProgress",
    taskId: "integration-test",
  });
  expect(progress.isError, progress.content[0].text).toBeFalsy();
  await callTool(request, token, "add_task_comment", {
    body: "AIから追加したコメント",
    projectId,
    taskId: "integration-test",
  });
  const created = await callTool(request, token, "create_issue", {
    body: "検証環境の空き容量が不足している",
    priority: "high",
    projectId,
    taskIds: ["integration-test"],
    title: "検証環境の容量不足",
  });
  const issue = JSON.parse(created.content[0].text) as { id: string };
  await callTool(request, token, "update_issue", {
    issueId: issue.id,
    projectId,
    reply: "容量を追加した",
    status: "resolved",
  });

  const schedule = await getSchedule(request);
  const task = schedule.tasks.find((item) => item.id === "integration-test");
  expect(task).toMatchObject({ progress: 40, status: "inProgress" });
  expect(task?.comments?.at(-1)).toMatchObject({
    author: "山田 健太",
    body: "AIから追加したコメント",
  });
  const saved = schedule.issues.find((item) => item.id === issue.id);
  expect(saved?.status).toBe("resolved");
  expect(saved?.replies).toHaveLength(1);

  const invalid = await callTool(request, token, "create_issue", {
    body: "",
    priority: "urgent",
    projectId,
    title: "優先度が不正",
  });
  expect(invalid.content[0].text).toContain("優先度は");
});
