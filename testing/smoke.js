import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(8000);
    await page.goto(process.env.BASE_URL || "http://localhost:3000");
    await page.locator("article").first().waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    await page.getByText("Who is the top scorer?").click();
    await page
      .locator("aside [role=status]")
      .filter({ hasText: /runs|scored/ })
      .waitFor();
    await page.getByRole("button", { name: "Scorecard", exact: true }).click();
    assert.equal(await page.locator(".batting tbody tr").count(), 11);
    await page.getByRole("button", { name: "Insights", exact: true }).click();
    await page.locator(".bars button").first().waitFor();
    const chase = await page
      .getByLabel("Choose innings")
      .locator("option")
      .evaluateAll((nodes) =>
        nodes.findIndex((n, i) => i && n.textContent.includes("Australia")),
      );
    if (chase > 0) {
      await page.getByLabel("Choose innings").selectOption({ index: chase });
      const plot = page.locator(".pace svg");
      await plot.waitFor();
      assert.ok((await plot.boundingBox()).height > 90);
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    }
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    await page.goto(new URL("/?offline=1", page.url()).href);
    await page.getByRole("button", { name: "Scorecard", exact: true }).click();
    assert.equal(await page.locator(".batting tbody tr").count(), 11);
    await page.getByRole("button", { name: "Insights", exact: true }).click();
    await page.locator(".bars button").first().waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    console.log(width, "live and offline passed");
    await page.close();
  }
} finally {
  await browser.close();
}
