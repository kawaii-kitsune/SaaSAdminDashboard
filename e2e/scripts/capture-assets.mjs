import { chromium } from "@playwright/test";
import { execSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

const baseURL = process.env.E2E_BASE_URL || "http://localhost:5173";
const root = path.resolve(process.cwd(), "..");
const screenshotsDir = path.join(root, "docs", "screenshots");
const gifsDir = path.join(root, "docs", "gifs");

fs.mkdirSync(screenshotsDir, { recursive: true });
fs.mkdirSync(gifsDir, { recursive: true });

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.addStyleTag({
    content: `* { animation: none !important; transition: none !important; }`
  });

  await page.goto(baseURL);
  await page.getByLabel("Email").fill("admin@company.com");
  await page.getByLabel("Password").fill("ChangeMe123!");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Users & audit trail").waitFor();
  await page.waitForTimeout(300);

  await page.screenshot({ path: path.join(screenshotsDir, "users.png"), fullPage: true });

  await page.getByRole("button", { name: "Organizations" }).click();
  await page.getByRole("heading", { name: "Organizations", exact: true }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: path.join(screenshotsDir, "organizations.png"),
    fullPage: true
  });

  await page.getByRole("button", { name: "Insights" }).click();
  await page.getByRole("heading", { name: "Insights", exact: true }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotsDir, "insights.png"), fullPage: true });

  await page.getByRole("button", { name: "Audit Logs" }).click();
  await page.getByRole("heading", { name: "Audit logs", exact: true }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotsDir, "audit.png"), fullPage: true });

  await page.getByRole("button", { name: "Feature Flags" }).click();
  await page.getByRole("heading", { name: "Feature flags", exact: true }).waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(screenshotsDir, "flags.png"), fullPage: true });

  await browser.close();

  try {
    const gifPath = path.join(gifsDir, "overview.gif");
    const input = ["users.png", "organizations.png", "insights.png", "audit.png"]
      .map((name) => path.join(screenshotsDir, name))
      .join(" ");
    execSync(`convert -delay 120 -loop 0 ${input} ${gifPath}`);
    console.log(`GIF saved to ${gifPath}`);
  } catch (err) {
    console.warn("GIF generation skipped (ImageMagick convert required)");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
