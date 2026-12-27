import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext();
  const p = await context.newPage();
  await p.goto("http://localhost:3000");
  await p.waitForFunction(
    () =>
      !!navigator.serviceWorker.controller && !!localStorage.getItem("feed"),
  );
  const before = await p.evaluate(() => JSON.parse(localStorage.feed)[0].seq);
  await context.setOffline(true);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p
    .getByText(/Last confirmed demo score/)
    .first()
    .waitFor({ timeout: 8000 });
  await context.setOffline(false);
  await p.waitForFunction(
    (before) => JSON.parse(localStorage.feed)[0]?.seq > before,
    before,
    { timeout: 18000 },
  );
  console.log("Chrome offline reload restored a cached score and caught up");
} finally {
  await browser.close();
}
