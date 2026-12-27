import { type Page, expect, test } from "@playwright/test";

type Task = {
  assigneeIds: string[];
  end: string;
  id: string;
  progress: number;
  start: string;
  status: string;
  title: string;
  type: string;
};
type Schedule = {
  members: { id: string }[];
  project: { memberships: { memberId: string; role: string }[]; version: number };
  tasks: Task[];
};
type Credentials = { email: string; password: string };

const pm: Credentials = { email: "pm@example.com", password: "Password123!" };

/** 他のテストと共有するサンプル案件を、テスト前の計画へ戻す操作です。 */
const cleanups: (() => Promise<void>)[] = [];

test.afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) {
    await cleanup();
  }
});

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 案件を開き、画面を開いた後に他の人が保存する操作を返します。 */
async function openGantt(page: Page, { email, password } = pm) {
  await page.addInitScript((user) => {
    window.localStorage.setItem(`compass:onboarding:${user}:basic:v1`, "completed");
  }, email);
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン" }).click();
  await page
    .locator("article.portfolio-card")
    .filter({ hasText: "販売管理システム刷新" })
    .getByRole("button", { name: "Ganttへ" })
    .click();
  await expect(page.locator('.task-table-row[data-task-id="integration-test"]')).toBeVisible();
  const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  const path = `/api/projects/${encodeURIComponent(projectId)}`;

  const getSchedule = async () => {
    const response = await page.request.get(`${path}/schedule`);
    return (await response.json()) as Schedule;
  };
  const request = async (method: "DELETE" | "POST" | "PUT", url: string, data?: unknown) => {
    const cookies = await page.context().cookies();
    const csrf = cookies.find((cookie) => cookie.name === "compass_csrf")?.value ?? "";
    const response = await page.request.fetch(url, {
      data,
      headers: { "X-CSRF-Token": decodeURIComponent(csrf) },
      method,
    });
    expect(response.ok(), await response.text()).toBe(true);
  };
  const saveAsOther = async (taskId: string, patch: Partial<Task>) => {
    const schedule = await getSchedule();
    await request("PUT", `${path}/tasks`, {
      changeReason: "他の人の変更",
      expectedVersion: schedule.project.version,
      tasks: schedule.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
    });
  };
  const getTask = async (taskId: string) => {
    const { tasks } = await getSchedule();
    return tasks.find((task) => task.id === taskId)!;
  };
  const restoreTasks = async (tasks: Task[]) => {
    const { project } = await getSchedule();
    await request("PUT", `${path}/tasks`, {
      changeReason: "テスト前の計画へ戻す",
      expectedVersion: project.version,
      tasks,
    });
  };
  return { getSchedule, getTask, request, restoreTasks, saveAsOther };
}

/** PMとして案件を開き、終了後に計画を戻します。 */
async function openGanttAsPm(page: Page) {
  const operations = await openGantt(page);
  const { tasks } = await operations.getSchedule();
  cleanups.push(() => operations.restoreTasks(tasks));
  return operations;
}

/** 選択したタスクを1日後ろへずらします。後続への影響は対象にしません。 */
async function shiftTask(page: Page, taskId: string) {
  await page.locator(`.task-table-row[data-task-id="${taskId}"]`).click();
  await page.keyboard.press("Alt+ArrowRight");
  const keep = page.getByRole("button", { name: "後続は動かさない" });
  await expect(keep.or(page.getByRole("button", { name: /^未保存/ })).first()).toBeVisible();
  if (await keep.isVisible()) {
    await keep.click();
  }
  await expect(page.getByRole("button", { name: /^未保存/ })).toBeVisible();
}

async function save(page: Page) {
  await page.getByRole("button", { name: "保存", exact: true }).click();
  const review = page.getByRole("dialog", { name: "保存前確認" });
  await review.getByRole("textbox", { name: /日程変更理由/ }).fill("自分の変更");
  await review.getByRole("button", { name: "確認して保存" }).click();
}

test("他の人が別のタスクを保存していても、両方の変更を残して保存できる", async ({ page }) => {
  const { getTask, saveAsOther } = await openGanttAsPm(page);
  const before = await getTask("integration-test");
  const title = `他の人が変更 ${Date.now()}`;

  await shiftTask(page, "integration-test");
  await saveAsOther("api-build", { title });
  await save(page);

  await expect(page.getByText("他の人の変更1件を取り込んで保存しました")).toBeVisible();
  await expect(page.getByRole("button", { name: /^保存済み/ })).toBeVisible();
  await expect(page.locator('.task-table-row[data-task-id="api-build"]')).toContainText(title);
  const saved = await getTask("integration-test");
  expect(saved.start).not.toBe(before.start);
  expect(await getTask("api-build")).toMatchObject({ title });
});

test("同じ日程を変更したときは、選ぶまで保存せず編集も失わない", async ({ page }) => {
  const { getTask, saveAsOther } = await openGanttAsPm(page);
  const before = await getTask("integration-test");
  const otherDates = { end: addDays(before.end, 10), start: addDays(before.start, 10) };

  await shiftTask(page, "integration-test");
  await saveAsOther("integration-test", otherDates);
  await save(page);

  const dialog = page.getByRole("dialog", { name: "同じ項目の変更を確認" });
  await expect(dialog.getByRole("group")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "この内容で保存" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(未保存|保存失敗|再送待ち)/ })).toBeVisible();
  expect(await getTask("integration-test")).toMatchObject(otherDates);

  await save(page);
  await dialog.getByRole("radio", { name: /自分の変更/ }).check();
  await dialog.getByRole("button", { name: "この内容で保存" }).click();
  await expect(page.getByRole("button", { name: /^保存済み/ })).toBeVisible();
  const saved = await getTask("integration-test");
  expect(saved.start).not.toBe(before.start);
  expect(saved.start).not.toBe(otherDates.start);
});

test("他の人の保存を知らせ、未保存の編集を残したまま取り込める", async ({ page }) => {
  const { getTask, saveAsOther } = await openGanttAsPm(page);
  const before = await getTask("integration-test");
  const title = `取り込みの確認 ${Date.now()}`;

  await shiftTask(page, "integration-test");
  await saveAsOther("api-build", { title });
  // 画面へ戻ったときに、新しい版を確認します。
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.getByRole("button", { name: "取り込む" }).click();

  await expect(page.locator('.task-table-row[data-task-id="api-build"]')).toContainText(title);
  await expect(page.getByRole("button", { name: "取り込む" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^未保存/ })).toBeVisible();
  await save(page);
  await expect(page.getByRole("button", { name: /^保存済み/ })).toBeVisible();
  const saved = await getTask("integration-test");
  expect(saved.start).not.toBe(before.start);
  expect(await getTask("api-build")).toMatchObject({ title });
});

test("日報で反映した進捗を、開いていたガントの保存で巻き戻さない", async ({ page }) => {
  const { getTask, request } = await openGanttAsPm(page);
  const progress = 10 + (Date.now() % 80);
  const navigation = page.getByRole("complementary", { name: "全体ナビゲーション" });

  await navigation.getByRole("button", { name: "日報", exact: true }).click();
  await page.getByRole("button", { name: "自分の日報", exact: true }).click();
  await page.getByRole("button", { name: "日報を作成" }).click();
  await page.getByRole("combobox", { name: "案件", exact: true }).last().selectOption({
    label: "販売管理システム刷新",
  });
  await page
    .getByRole("combobox", { name: "タスク", exact: true })
    .last()
    .selectOption("api-build");
  await page.getByRole("spinbutton", { name: "進捗" }).last().fill(String(progress));
  await page.getByRole("textbox", { name: "作業内容" }).last().fill("進捗の反映を確認");
  await page.getByRole("textbox", { name: "本日のまとめ" }).fill("進捗を更新");
  const submitted = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" && response.url().includes("/api/daily-reports/"),
  );
  await page.getByRole("button", { name: "提出して実績反映" }).click();
  const response = await submitted;
  const reportUrl = new URL(response.url()).pathname;
  cleanups.push(() => request("DELETE", reportUrl));
  await expect(page.getByText("日報を提出し、タスク実績へ反映しました。")).toBeVisible();
  expect(await getTask("api-build")).toMatchObject({ progress });

  await navigation.getByRole("button", { name: "案件", exact: true }).click();
  await page
    .locator("article.portfolio-card")
    .filter({ hasText: "販売管理システム刷新" })
    .getByRole("button", { name: "Ganttへ" })
    .click();
  await shiftTask(page, "integration-test");
  await save(page);
  await expect(page.getByRole("button", { name: /^保存済み/ })).toBeVisible();
  expect(await getTask("api-build")).toMatchObject({ progress });
});

test("メンバーの実績入力は、別のタスクの保存と重なっても反映される", async ({ browser, page }) => {
  const { getSchedule, getTask, request, saveAsOther } = await openGanttAsPm(page);
  const { members, project, tasks } = await getSchedule();
  const memberRole = new Set(
    project.memberships.filter(({ role }) => role === "member").map(({ memberId }) => memberId),
  );
  const target = tasks.find(
    (task) =>
      task.type === "task" &&
      task.status !== "done" &&
      task.id !== "api-build" &&
      task.assigneeIds.some((id) => memberRole.has(id)),
  )!;
  const memberId = target.assigneeIds.find((id) => memberRole.has(id))!;
  const email = `${memberId}@example.com`;
  const password = "Concurrent-Save-123!";
  expect(members.some((member) => member.id === memberId)).toBe(true);
  await request("PUT", `/api/auth/members/${memberId}/account`, {
    email,
    loginEnabled: true,
    password,
    permissionRole: "user",
  });
  await request("POST", `/api/auth/members/${memberId}/reset-password`, {
    password,
    passwordResetRequired: false,
  });

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await openGantt(memberPage, { email, password });
  await saveAsOther("api-build", { title: `別タスクの更新 ${Date.now()}` });
  const nextStatus = target.status === "delayed" ? "inProgress" : "delayed";
  await memberPage
    .locator(`.task-table-row[data-task-id="${target.id}"]`)
    .getByRole("combobox", { name: /の状態$/ })
    .selectOption(nextStatus);

  await expect(memberPage.getByText("タスク実績を保存しました")).toBeVisible();
  await expect(memberPage.getByRole("button", { name: /^保存済み/ })).toBeVisible();
  expect(await getTask(target.id)).toMatchObject({ status: nextStatus });
  await memberContext.close();
});
