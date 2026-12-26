import { expect, test } from "@playwright/test";

test("アカウントメニューからアクセスキーを発行し、設定をコピーして無効にできる", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    window.localStorage.setItem("compass:onboarding:pm@example.com:basic:v1", "completed");
  });
  await page.goto("/");
  await page.getByLabel("メールアドレス").fill("pm@example.com");
  await page.getByLabel("パスワード").fill("Password123!");
  await page.getByRole("button", { name: "ログイン" }).click();
  await page.getByRole("button", { name: "アカウント" }).click();
  await page.getByRole("button", { name: "AI連携" }).click();

  const dialog = page.getByRole("dialog", { name: "AI連携" });
  await dialog.getByLabel("使う場所の名前").fill("画面テスト用PC");
  await expect(dialog.getByRole("checkbox", { name: /更新も許可する/ })).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: /更新も許可する/ }).check();
  await dialog.getByRole("button", { name: "アクセスキーを発行" }).click();

  const snippet = dialog.getByRole("textbox", { name: "貼り付ける設定" });
  await expect(snippet).toHaveValue(/^claude mcp add .*\/api\/mcp .*Bearer compass_pat_/);
  await dialog.getByRole("button", { name: "設定をコピー" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain("compass_pat_");
  await dialog.getByRole("button", { name: "ChatGPT / Codex" }).click();
  await expect(snippet).toHaveValue(/default_tools_approval_mode = "writes"/);
  await dialog.getByRole("button", { name: "Claudeデスクトップ" }).click();
  const config = JSON.parse(await snippet.inputValue()) as {
    mcpServers: { compass: { args: string[] } };
  };
  expect(config.mcpServers.compass.args).toContain("mcp-remote");

  // 閉じたあとは、キー本体を再表示できません。
  await dialog.getByRole("button", { name: "設定できたので閉じる" }).click();
  await expect(dialog).not.toContainText("compass_pat_");
  await expect(dialog).toContainText("更新も可");
  await expect(dialog).toContainText("まだ使われていません");

  page.on("dialog", (confirmation) => void confirmation.accept());
  await dialog.getByRole("button", { name: "画面テスト用PCを無効にする" }).click();
  await expect(dialog.getByText("画面テスト用PC")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
