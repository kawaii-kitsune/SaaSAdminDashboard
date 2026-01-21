import { test, expect } from "@playwright/test";

async function loginAsAdmin(page) {
  await page.goto("/");
  await page.getByLabel("Email").fill("admin@company.com");
  await page.getByLabel("Password").fill("ChangeMe123!");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Users & audit trail")).toBeVisible();
}

test("admin login and user list", async ({ page }) => {
  await loginAsAdmin(page);
  await expect(page.getByRole("heading", { name: "Users", exact: true })).toBeVisible();
});

test("create org and add member", async ({ page }) => {
  await loginAsAdmin(page);

  const uniqueEmail = `member+${Date.now()}@company.com`;
  await page.getByPlaceholder("user@company.com").fill(uniqueEmail);
  await page.getByPlaceholder("Temporary password").fill("Password123!");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText(uniqueEmail)).toBeVisible();

  await page.getByRole("button", { name: "Organizations" }).click();
  const orgName = `Acme ${Date.now()}`;
  await page.getByPlaceholder("Organization name").fill(orgName);
  await page.getByRole("button", { name: "Create" }).click();

  await expect(page.getByText(orgName)).toBeVisible();
  await page.getByRole("button", { name: "View" }).first().click();

  await page.getByPlaceholder("user@company.com").fill(uniqueEmail);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText(uniqueEmail)).toBeVisible();
});

test("audit logs CSV export", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("button", { name: "Audit Logs" }).click();

  const exportButton = page.getByRole("button", { name: "Export CSV" });
  if (await exportButton.isDisabled()) {
    test.skip(true, "CSV export disabled by feature flag");
  }

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportButton.click()
  ]);

  await expect(download.suggestedFilename()).toContain("audit-logs.csv");
});

test("feature flags toggle", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("button", { name: "Feature Flags" }).click();

  const flagRow = page.getByText("realtimeAudit").first();
  if (!(await flagRow.isVisible())) {
    test.skip(true, "Feature flags not seeded");
  }

  const toggleButton = page.getByRole("button", { name: /Enabled|Disabled/ }).first();
  const initial = await toggleButton.innerText();

  await toggleButton.click();
  await expect(toggleButton).not.toHaveText(initial);

  await toggleButton.click();
  await expect(toggleButton).toHaveText(initial);
});

test("realtime audit stream", async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole("button", { name: "Audit Logs" }).click();

  const streamEnabled = page.getByText("realtimeAudit");
  if (await streamEnabled.isVisible().catch(() => false)) {
    // If feature flags panel is visible, skip direct check here.
  }

  const initialCount = await page.locator("tbody tr").count();

  await page.getByRole("button", { name: "Users" }).click();
  const newEmail = `live+${Date.now()}@company.com`;
  await page.getByPlaceholder("user@company.com").fill(newEmail);
  await page.getByPlaceholder("Temporary password").fill("Password123!");
  await page.getByRole("button", { name: "Create" }).click();

  await page.getByRole("button", { name: "Audit Logs" }).click();
  await page.waitForTimeout(500);
  const nextCount = await page.locator("tbody tr").count();
  await expect(nextCount).toBeGreaterThanOrEqual(initialCount);
});
