import { verifyFallback } from "./fallback.js";
import { chromium } from "playwright-core";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const server = spawn(process.execPath, ["backend/server.js"], {
  env: {
    ...process.env,
    PORT: "0",
    MONGO_URI: mongo.getUri("ui"),
    REDIS_URL: "",
    CF_ACCOUNT_ID: "",
    CF_API_TOKEN: "",
    AI_KEY: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [line] = await once(server.stdout, "data", {
    signal: AbortSignal.timeout(15000),
  });
  const url = "http://localhost:" + String(line).trim().split(" ").pop();
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const peer = await browser.newPage();
  for (const p of [page, peer]) p.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: "Current run rate?" }]] });
        this.onend();
      }
    };
  });
  await Promise.all([page.goto(url), peer.goto(url)]);
  const button = (name, p = page) =>
    p.getByRole("button", { name, exact: true });
  await button("Fan chat", peer).click();
  await button("Sign in").press("Enter");
  const dialog = page.getByRole("dialog", { name: "Sign in" });
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await button("Sign in").click();
  await button("Create a fan account").click();
  await page.getByLabel("Display name").fill("Test Fan");
  await page.getByLabel("Email").fill("qa@example.org");
  await page.getByLabel("Password").fill("test-only-password");
  await button("Join").press("Enter");
  await button("Sign out").waitFor();
  await button("Fan chat").click();
  await page.getByLabel("Chat message").fill("Great game!");
  await button("Send message").click();
  await peer.getByText("Great game!", { exact: false }).waitFor();
  await page.getByLabel("Chat message").fill("You idiot");
  await button("Send message").click();
  await page
    .getByText("Please keep chat respectful.", { exact: false })
    .waitFor();
  await button("Dismiss error").click();
  await button("Leaderboard", peer).click();
  await button("6-10").click();
  await page.getByText(/Locked in/).waitFor();
  await peer.getByText(/Test Fan/).waitFor();
  await page.reload();
  await button("Leaderboard").click();
  await page.getByText(/My predictions \(1\)/).click();
  await page.getByText(/Pick 6-10/).waitFor();
  await button("Voice question").click();
  await page.getByText(/Current run rate is/).waitFor();
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
  await button("Insights").click();
  const bar = page.locator(".bars button").first();
  await bar.click();
  await page.locator(".detail .chip").first().waitFor();
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
  await button("Scorecard").click();
  await page.locator(".batting tbody tr").first().waitFor();
  assert.equal(await page.locator(".batting tbody tr").count(), 11);
  await button("Live feed").click();
  await button("Wickets").click();
  assert.equal(await page.locator("article .chip:not(.cW)").count(), 0);
  await page.locator(".settings summary").click();
  await page.getByText(/This session/).waitFor();
  await page.getByLabel("Appearance").selectOption("dark");
  await page.locator("html[data-theme=dark]").waitFor();
  await button("Sign out everywhere").click();
  await button("Sign in").waitFor();
  assert.deepEqual(errors, []);
  await verifyFallback(browser, url);
  const stalled = await browser.newPage();
  stalled.on("pageerror", (e) => errors.push(e.message));
  let connections = 0,
    last = 0;
  await stalled.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    };
  });
  await stalled.routeWebSocket("**/ws?*", (ws) => {
    const peer = ws.connectToServer();
    if (++connections === 1)
      peer.onMessage((raw) => {
        const item = JSON.parse(raw);
        if (last) return;
        if (item.type === "ball") last = item.seq;
        ws.send(raw);
      });
  });
  await stalled.goto(url);
  await stalled
    .locator("article[data-seq]")
    .first()
    .waitFor({ timeout: 10000 });
  await stalled.waitForFunction(
    (n) =>
      Number(document.querySelector("article[data-seq]")?.dataset.seq) >= n + 2,
    last,
    { timeout: 18000 },
  );
  await stalled
    .locator(".hero .live")
    .filter({ hasText: /^● Live$/ })
    .waitFor({ timeout: 15000 });
  assert.ok(connections >= 2);
  assert.deepEqual(errors, []);
  const seqs = await stalled
    .locator("article[data-seq]")
    .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.seq)));
  assert.deepEqual(
    seqs,
    Array.from({ length: seqs.length }, (_, i) => seqs[0] - i),
  );
  console.log(
    "Stalled socket recovered in order with browser storage disabled",
  );

  console.log(
    "Mobile keyboard auth, chat fan-out, abuse rejection, prediction, leaderboard, simulated voice and logout passed",
  );
} finally {
  await browser?.close();
  server.kill();
  await mongo.stop();
}
