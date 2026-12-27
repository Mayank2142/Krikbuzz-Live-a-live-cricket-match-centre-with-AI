import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base, { timeout: 95000 });
  await page.waitForFunction(
    () =>
      navigator.serviceWorker.controller &&
      JSON.parse(localStorage.getItem("feed"))?.length,
    null,
    { timeout: 90000 },
  );
  if (process.env.CHECK_PROVIDER_RETRY === "1") {
    await page.route(
      "**/api/cricketdata",
      (route) =>
        route.fulfill({
          status: 503,
          headers: { "Retry-After": "3" },
          json: { status: "refreshing" },
        }),
      { times: 1 },
    );
  }
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/cricketdata" && r.ok(),
    { timeout: 65000 },
  );
  await page.getByRole("button", { name: "Current matches" }).click();
  if (process.env.CHECK_PROVIDER_RETRY === "1") {
    await page.getByText(/Fetching scorecards/).waitFor({ timeout: 5000 });
  }
  const scores = await (await response).json();
  assert.ok(scores.fetchedAt <= Date.now() + 5000);
  const matchIndex = scores.matches.findIndex(
    (match) => match.scores.length > 0,
  );
  assert.ok(matchIndex >= 0, "Provider has no scored fixtures to compare");
  const cards = page.locator(".fixtures article");
  const moreMatches = page.getByRole("button", { name: "Show more matches" });
  const match = scores.matches[matchIndex];
  await cards.first().waitFor();
  assert.equal(await cards.count(), Math.min(6, scores.matches.length));
  if (scores.matches.length > 6) {
    await moreMatches.click();
    assert.equal(await cards.count(), Math.min(12, scores.matches.length));
  }
  while ((await cards.count()) <= matchIndex) await moreMatches.click();
  await cards
    .nth(matchIndex)
    .getByRole("heading", { name: match.name })
    .waitFor();
  for (const innings of match.scores) {
    const expected =
      innings.runs + "/" + innings.wickets + " (" + innings.overs + " ov)";
    await cards
      .nth(matchIndex)
      .getByText(expected, { exact: true })
      .first()
      .waitFor();
  }
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    assert.ok(
      await page
        .locator(".fixtures")
        .evaluate(
          (grid) =>
            grid.scrollWidth <= grid.clientWidth &&
            [...grid.children].every(
              (card) => card.scrollWidth <= card.clientWidth,
            ),
        ),
      "Scorecards must fit their containers at " + width + " px",
    );
  }
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .getByText(/Last confirmed demo score/)
    .first()
    .waitFor();
  const saved = await page.evaluate(() => JSON.parse(localStorage.feed)[0].seq);
  await page.getByRole("button", { name: "Current matches" }).click();
  await cards.first().waitFor();
  while ((await cards.count()) <= matchIndex) await moreMatches.click();
  await cards
    .nth(matchIndex)
    .getByRole("heading", { name: match.name })
    .waitFor();
  await page.getByRole("button", { name: "Scores", exact: true }).click();
  await context.setOffline(false);
  await page.waitForFunction(
    (seq) => {
      const balls = JSON.parse(localStorage.feed);
      return balls[0]?.seq > seq && balls.some((ball) => ball.seq === seq + 1);
    },
    saved,
    { timeout: 30000 },
  );
  assert.deepEqual(errors, []);
  console.log(
    "Chrome verified " +
      scores.matches.length +
      " provider cards, innings totals, responsive layout, offline demo and real scorecards, and contiguous reconnection.",
  );
} finally {
  await browser.close();
}
