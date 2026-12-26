import { type Page, expect, test } from "@playwright/test";

/** サンプル案件のGanttを開き、後続フェーズを持つタスクを選択します。 */
async function openGanttAndSelectPredecessor(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("compass:onboarding:pm@example.com:basic:v1", "completed");
  });
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill("pm@example.com");
  await page.getByLabel("パスワード").fill("Password123!");
  await page.getByRole("button", { name: "ログイン" }).click();
  await page
    .locator("article.portfolio-card")
    .filter({ hasText: "販売管理システム刷新" })
    .getByRole("button", { name: "Ganttへ" })
    .click();
  await page.locator('.task-table-row[data-task-id="basic-review"]').click();
}

function barLeft(page: Page, taskId: string) {
  return page
    .locator(`.timeline-canvas .gantt-bar[data-task-id="${taskId}"]`)
    .evaluate((element) => (element as HTMLElement).style.left);
}

test("後続への影響を確認してまとめてずらし、1回のUndoで元に戻せる", async ({ page }) => {
  await openGanttAndSelectPredecessor(page);
  const before = {
    api: await barLeft(page, "api-build"),
    design: await barLeft(page, "detail-design"),
    review: await barLeft(page, "basic-review"),
  };
  const dialog = page.getByRole("dialog", { name: "後続タスクへの影響" });

  await page.keyboard.press("Alt+ArrowRight");
  await expect(dialog.getByRole("list", { name: "移動する後続タスク" })).toContainText("API実装");
  await expect(dialog.getByRole("region", { name: "動かさないタスク" })).toContainText(
    "3.1 詳細設計（着手済み）",
  );

  // Escで取り消すと、元の変更も確定しません。
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await barLeft(page, "basic-review")).toBe(before.review);

  await page.keyboard.press("Alt+ArrowRight");
  await expect(dialog.getByRole("button", { name: "後続もずらす" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => barLeft(page, "basic-review")).not.toBe(before.review);
  await expect.poll(() => barLeft(page, "api-build")).not.toBe(before.api);
  expect(await barLeft(page, "detail-design")).toBe(before.design);

  await page.keyboard.press("Control+z");
  await expect.poll(() => barLeft(page, "basic-review")).toBe(before.review);
  await expect.poll(() => barLeft(page, "api-build")).toBe(before.api);
});

test("後続を動かさずに、選んだタスクだけを変更できる", async ({ page }) => {
  await openGanttAndSelectPredecessor(page);
  const reviewBefore = await barLeft(page, "basic-review");
  const apiBefore = await barLeft(page, "api-build");

  await page.keyboard.press("Alt+ArrowRight");
  await page.getByRole("button", { name: "後続は動かさない" }).click();

  await expect.poll(() => barLeft(page, "basic-review")).not.toBe(reviewBefore);
  expect(await barLeft(page, "api-build")).toBe(apiBefore);
});
