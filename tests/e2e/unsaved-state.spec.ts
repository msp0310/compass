import { type Page, expect, test } from "@playwright/test";

async function login(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("compass:onboarding:pm@example.com:basic:v1", "completed");
  });
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill("pm@example.com");
  await page.getByLabel("パスワード").fill("Password123!");
  await page.getByRole("button", { name: "ログイン" }).click();
}

test("案件を開いて画面を移動しただけでは未保存にならない", async ({ page }) => {
  await login(page);
  const syncStatus = page.getByRole("button", { name: /(保存済み|未保存) (API|\d)/ });

  await page
    .locator("article.portfolio-card")
    .filter({ hasText: "販売管理システム刷新" })
    .getByRole("button", { name: "Ganttへ" })
    .click();
  await expect(page.locator('.gantt-bar[data-task-id="basic-review"]')).toBeVisible();
  await expect(syncStatus).toHaveText(/^保存済み/);

  // チーム横断の要員計画では、同じチームの案件をまとめて遅延取得します。
  const globalNavigation = page.getByRole("complementary", { name: "全体ナビゲーション" });
  await globalNavigation.getByRole("button", { name: "分析", exact: true }).click();
  await page.getByRole("button", { name: "チーム分析", exact: true }).click();
  await expect(page.getByRole("region", { name: "チーム分析・要員計画" })).toBeVisible();
  await expect(syncStatus).toHaveText(/^保存済み/);

  // 実際に編集したときは、これまでどおり未保存になり、変更した行だけが差分に出ます。
  await page.goBack();
  await page.locator('.task-table-row[data-task-id="integration-test"]').click();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(syncStatus).toHaveText(/^未保存/);
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "保存前確認" })).toContainText("4.1 結合テスト");
  await expect(page.getByRole("dialog", { name: "保存前確認" })).not.toContainText("1.1 現行業務");
});

test("案件を追加しても、別の案件の未保存の編集が残る", async ({ page }) => {
  await login(page);
  const projectCard = page
    .locator("article.portfolio-card")
    .filter({ hasText: "販売管理システム刷新" });
  await projectCard.getByRole("button", { name: "Ganttへ" }).click();
  await page.locator('.task-table-row[data-task-id="integration-test"]').click();
  const editedBar = page.locator('.timeline-canvas .gantt-bar[data-task-id="integration-test"]');
  const labelBefore = (await editedBar.getAttribute("aria-label")) ?? "";
  await page.keyboard.press("Alt+ArrowRight");
  await expect(editedBar).not.toHaveAttribute("aria-label", labelBefore);
  const editedLabel = (await editedBar.getAttribute("aria-label")) ?? "";

  // 案件の追加は案件一覧を再取得させるため、画面が作り直されないことも確かめられます。
  await page
    .getByRole("complementary", { name: "全体ナビゲーション" })
    .getByRole("button", { name: "案件", exact: true })
    .click();
  await page.getByRole("button", { name: "プロジェクト追加" }).click();
  await page.getByLabel("プロジェクト名").fill("保存状態の確認用案件");
  await page.getByRole("button", { name: "プロジェクトを作成" }).click();
  await expect(page.getByText("プロジェクトを追加しました").first()).toBeVisible();

  await page.getByRole("combobox", { name: "プロジェクト" }).selectOption({
    label: "販売管理システム刷新",
  });
  await expect(editedBar).toHaveAttribute("aria-label", editedLabel);
  await expect(page.getByRole("button", { name: /^未保存 (API|\d)/ })).toBeVisible();
});

test("案件を追加した直後は保存済みとして扱う", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "プロジェクト追加" }).click();
  await page.getByLabel("プロジェクト名").fill("保存済み表示の確認用案件");
  await page.getByRole("button", { name: "プロジェクトを作成" }).click();

  await expect(page).toHaveURL(/\/gantt$/);
  await expect(page.getByText("プロジェクトを追加しました").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^保存済み (API|\d)/ })).toBeVisible();
});
