import { chromium } from "playwright-core";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ bypassCSP: true });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  await p.goto(process.env.BASE_URL || "http://localhost:3000");
  await p.locator("article").first().waitFor();
  await p.addScriptTag({
    path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  });
  const failures = new Set();
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 880 });
    await p.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    for (const tab of [
      "Live feed",
      "Scorecard",
      "Insights",
      "Fan chat",
      "Leaderboard",
      "Squads",
    ]) {
      await p.getByRole("button", { name: tab, exact: true }).click();
      if (tab === "Insights") await p.locator(".bars button").first().waitFor();
      const size = await p.evaluate(() => document.body.scrollWidth);
      assert.equal(size, width, tab + " overflow " + width + " saw " + size);
      if (width === 390 || width === 1280) {
        const violations = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes
              .slice(0, 3)
              .map((n) => [n.target, n.failureSummary.slice(0, 165)]),
          ]),
        );
        for (const row of violations)
          failures.add(JSON.stringify([width, ...row]));
      }
    }
    console.log("Responsive views passed", width);
  }
  for (const issue of failures) console.log(issue);
  assert.deepEqual(errors, []);
  assert.equal(failures.size, 0);
} finally {
  await browser.close();
}
