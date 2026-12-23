import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  for (const fallback of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: fallback ? 360 : 1280, height: 900 },
      reducedMotion: fallback ? "reduce" : "no-preference",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    if (fallback)
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === "webgl2" ? null : get.call(this, type, ...args);
        };
      });
    page.setDefaultTimeout(15000);
    await page.goto(process.env.BASE_URL || "http://localhost:3000");
    const button = (name) => page.getByRole("button", { name, exact: true });
    const state = fallback ? "fallback" : "ready";
    await page.locator(".kit[data-render=" + state + "]").waitFor();
    await button("Insights").click();
    await page.locator(".atlas").scrollIntoViewIfNeeded();
    await page.locator(".bowl[data-render=" + state + "]").waitFor();
    await button("Rotate right").click();
    await page.getByLabel("Camera elevation").press("ArrowUp");
    await button("Boundaries").click();
    await page.getByLabel("Filter by batter").selectOption({ index: 1 });
    const selected = await page.getByLabel("Filter by batter").inputValue();
    const innings = await page.locator(".innings h3").first().textContent();
    const old = await page.locator(".hero .over").textContent();
    await page.waitForFunction(
      (value) => document.querySelector(".hero .over")?.textContent !== value,
      old,
    );
    if (
      (await page.locator(".innings h3").first().textContent()).split(
        " · ",
      )[0] === innings.split(" · ")[0]
    ) {
      assert.equal(
        await page.getByLabel("Filter by batter").inputValue(),
        selected,
      );
      assert.equal(
        await button("Boundaries").getAttribute("aria-pressed"),
        "true",
      );
    }
    await button("Pitch map").click();
    await page.locator(".field>canvas").waitFor();
    await button("Dots").click();
    await button("Wickets").click();
    await button("Wagon wheel").click();
    await page.locator(".bowl[data-render=" + state + "]").waitFor();
    await button("Squads").click();
    await page.locator(".player").first().waitFor();
    assert.equal(await page.locator(".player").count(), 11);
    await button("Last 5 team innings").click();
    await button("Australia").click();
    assert.equal(await page.locator(".player.Australia").count(), 11);
    assert.ok(
      (
        await page.locator(".numbers span:nth-child(2) b").allTextContents()
      ).every((x) => Number(x) <= 5),
    );
    if (fallback) {
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await page.context().setOffline(true);
      await page.reload();
      await button("Squads").click();
      await page.locator(".player").first().waitFor();
      await button("Insights").click();
      await page.locator(".atlas").scrollIntoViewIfNeeded();
      await page.locator(".bowl[data-render=fallback]").waitFor();
    }
    console.log(
      state,
      "score updates, filters, wheel, pitch map and squad splits passed",
    );
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
