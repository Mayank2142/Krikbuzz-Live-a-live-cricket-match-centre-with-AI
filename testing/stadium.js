import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const root = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 790 },
  });
  const p = await context.newPage(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const dev = await context.newCDPSession(p);
  await dev.send("Performance.enable");
  await p.goto(root, { timeout: 90000 });
  await p.getByText("T20 · Simulated demo").waitFor();
  await p.getByRole("button", { name: "3D demo" }).click();
  let view = p.frameLocator('iframe[title="3D delivery replay"]');
  await view.locator("#cue").waitFor();
  const first = await view.locator("#left").textContent();
  for (let i = 0; i < 14; i++) {
    await p.waitForTimeout(1000);
    let next = await view.locator("#left").textContent();
    if (next.startsWith("#") && next !== first) {
      console.log("Demo replay", first, next);
      break;
    }
    assert.ok(i < 13, "No new spectator delivery");
  }
  await p.getByRole("button", { name: "External feed" }).click();
  await p
    .getByText(/No provider configured|External feed$|Delayed · last/)
    .last()
    .waitFor();
  await p.getByRole("button", { name: "Scores", exact: true }).click();
  await p.evaluate(
    async () => await navigator.serviceWorker.ready.then(() => true),
  );
  console.log(
    "Service worker ready",
    await p.evaluate(() => Notification.permission),
  );
  const key = await p.evaluate(
    async () =>
      !!(await (await fetch("/api/matches/demo/push/key")).json()).publicKey,
  );
  console.log("Push configured:", key);
  const metrics = (await dev.send("Performance.getMetrics")).metrics;
  console.log("DOM nodes", metrics.find((x) => x.name === "Nodes")?.value);
  await p.getByRole("link", { name: "Play Cricket", exact: true }).click();
  await p.getByText(/Take guard/).waitFor();
  await p.locator("#hit").click();
  await p.getByText("Swing", { exact: true }).waitFor();
  await p.keyboard.press("Space");
  await p.waitForFunction(
    () => document.getElementById("balls").textContent === "5",
  );
  assert.equal(await p.locator("#balls").textContent(), "5");
  assert.deepEqual(errors, []);
  console.log("Chrome live and game navigation passed");
} finally {
  await browser.close();
}
