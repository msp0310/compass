import { type APIRequestContext, type Page, expect, test } from "@playwright/test";

const overviewPath = "/api/projects/crm-integration/overview";

async function openOverview(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("compass:onboarding:pm@example.com:basic:v1", "completed");
  });
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill("pm@example.com");
  await page.getByLabel("パスワード").fill("Password123!");
  await page.getByRole("button", { name: "ログイン" }).click();
  await expect(page.getByRole("heading", { name: "プロジェクトポートフォリオ" })).toBeVisible();
  await page.goto("/projects/crm-integration/overview");
  await expect(page.getByRole("region", { name: "リンク集" })).toBeVisible();
}

/** 画面と同じセッションで、別の人による更新を再現します。 */
async function saveOverviewByApi(request: APIRequestContext, body: string) {
  const { cookies } = await request.storageState();
  const csrf = cookies.find((cookie) => cookie.name === "compass_csrf")?.value ?? "";
  const currentResponse = await request.get(overviewPath);
  const current = (await currentResponse.json()) as { version: number };
  const response = await request.put(overviewPath, {
    data: { body, expectedVersion: current.version },
    headers: { "X-CSRF-Token": csrf },
  });
  expect(response.ok()).toBe(true);
}

test("案件概要を書き、画面を移動しても下書きが残り、競合時は上書き前に確認できる", async ({
  page,
}) => {
  await openOverview(page);
  const overview = page.getByRole("region", { name: "案件概要" });
  const editor = overview.getByRole("textbox", { name: "案件概要の本文" });

  await overview.getByRole("button", { name: "編集" }).click();
  await expect(editor).toHaveValue(/## 目的/);
  await editor.fill("## 目的\n\n顧客情報を一元化する");

  const projectNavigation = page.getByRole("navigation", { name: "案件内ナビゲーション" });
  await projectNavigation.getByRole("button", { name: "ガント" }).click();
  await projectNavigation.getByRole("button", { name: "概要" }).click();
  await expect(editor).toHaveValue(/顧客情報を一元化する/);

  await saveOverviewByApi(page.request, "先に保存された内容");
  await overview.getByRole("button", { name: "概要を保存" }).click();
  await expect(overview.getByRole("alert")).toContainText("先に更新しました");
  await expect(overview.getByRole("button", { name: "概要を保存" })).toBeDisabled();
  await overview.getByText("最新の内容を見る").click();
  await expect(overview.getByRole("alert")).toContainText("先に保存された内容");

  await overview.getByRole("button", { name: /確認したので/ }).click();
  await overview.getByRole("button", { name: "概要を保存" }).click();
  await expect(overview.getByRole("heading", { name: "目的" })).toBeVisible();
  await page.reload();
  await expect(overview).toContainText("顧客情報を一元化する");
  // 概要の保存は、日程の未保存状態に影響しません。
  await expect(page.getByRole("button", { name: /^保存済み (API|\d)/ })).toBeVisible();
});

test("リンクを追加・並べ替え・編集・削除できる", async ({ page }) => {
  await openOverview(page);
  const links = page.getByRole("region", { name: "リンク集" });

  async function addLink(title: string, url: string) {
    await links.getByRole("button", { name: "リンクを追加" }).click();
    const form = links.getByRole("form", { name: "リンクを追加" });
    await form.getByLabel("名前").fill(title);
    await form.getByLabel("URL").fill(url);
    await form.getByRole("button", { name: "追加する" }).click();
  }

  await addLink("基本設計書", "ftp://example.com/design");
  await expect(links.getByRole("alert")).toContainText("http:// または https://");
  await links.getByLabel("URL").fill("https://example.com/design");
  await links.getByRole("button", { name: "追加する" }).click();
  await expect(links.getByRole("form")).toHaveCount(0);
  await addLink("画面遷移図", "https://example.com/flow");
  await expect(links.getByRole("link")).toHaveCount(2);

  await links.getByRole("button", { name: "画面遷移図を上へ" }).click();
  await expect(links.getByRole("link").first()).toContainText("画面遷移図");

  await links.getByRole("button", { name: "基本設計書を編集" }).click();
  const form = links.getByRole("form", { name: "基本設計書を編集" });
  await form.getByLabel("メモ").fill("最新版は第3版");
  await form.getByRole("button", { name: "変更を保存" }).click();
  await expect(links).toContainText("最新版は第3版");

  await page.reload();
  await expect(links.getByRole("link").first()).toContainText("画面遷移図");
  await expect(links.getByRole("link").first()).toHaveAttribute("rel", /noopener/);

  // 別の画面へ移っても、案件メニューから同じ並び順で開けます。
  await page
    .getByRole("navigation", { name: "案件内ナビゲーション" })
    .getByRole("button", { name: "ガント" })
    .click();
  const openMenu = page
    .getByRole("navigation", { name: "案件内ナビゲーション" })
    .getByRole("button", { name: "リンク" });
  const linkMenu = page.getByRole("dialog", { name: "案件リンク" });
  await openMenu.click();
  await expect(linkMenu.getByRole("link")).toHaveText([/画面遷移図/, /基本設計書/]);
  await expect(linkMenu.getByRole("link").first()).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  await expect(linkMenu).toHaveCount(0);
  await openMenu.click();
  await linkMenu.getByRole("button", { name: "概要で追加・編集" }).click();
  await expect(linkMenu).toHaveCount(0);

  page.on("dialog", (dialog) => void dialog.accept());
  await links.getByRole("button", { name: "画面遷移図を削除" }).click();
  await expect(links.getByRole("link")).toHaveCount(1);
  await openMenu.click();
  await expect(linkMenu.getByRole("link")).toHaveText([/基本設計書/]);
});
