import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const origin = new URL(process.env.BASE_URL || "http://localhost:3000");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 360, height: 810 },
  });
  const errors = [];
  let partition = false,
    relays = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (route) =>
    partition ? route.abort() : route.continue(),
  );
  await page.route("https://*.drand.sh/**", (route) => {
    const headers = route.request().headers();
    for (const key of ["authorization", "cookie", "referer"])
      if (key in headers) errors.push("Leaked header " + key);
    relays++;
    return route.continue();
  });
  await page.addInitScript(() => {
    // A fast phone clock must not start failover during regular play.
    const clock = Date.now.bind(Date);
    Date.now = () => clock() + 600000;
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(...args) {
        if (window.partitioned) throw Error("Isolated browser");
        super(...args);
        window.matchSocket = this;
      }
    };
  });
  await page.goto(origin.href, { timeout: 95000 });
  await page.waitForFunction(
    () =>
      document.querySelector(".hero .live")?.textContent.includes("Live") &&
      document.querySelector("article[data-seq]"),
  );
  const before = await page
    .locator("article[data-seq]")
    .first()
    .getAttribute("data-seq");
  await page.waitForFunction((prior) => {
    const row = JSON.parse(localStorage.getItem("feed") || "[]")[0];
    return (
      row &&
      Number(document.querySelector("article[data-seq]")?.dataset.seq) ===
        row.seq &&
      row.seq > prior &&
      !document.querySelector("[data-provisional]")
    );
  }, Number(before));
  partition = true;
  const anchor = await page.evaluate(() => {
    window.partitioned = true;
    window.matchSocket.close();
    return JSON.parse(localStorage.getItem("feed"))[0].seq;
  });
  await page.waitForFunction(
    () => document.querySelectorAll("article[data-provisional]").length >= 2,
  );
  const provisional = await page
    .locator("article[data-provisional]")
    .evaluateAll((els) => els.map((el) => Number(el.dataset.round)));
  assert.equal(provisional[0], provisional[1] + 1);
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem("feed"))[0].seq),
    anchor,
  );
  assert.ok(
    await page.getByRole("button", { name: "6-10", exact: true }).isDisabled(),
  );
  assert.ok(relays >= 2);
  partition = false;
  await page.evaluate(() => {
    window.partitioned = false;
    window.dispatchEvent(new Event("online"));
  });
  await page.waitForFunction(
    (n) =>
      !document.querySelector("[data-provisional]") &&
      Number(document.querySelector("article[data-seq]")?.dataset.seq) > n &&
      document.querySelector(".hero .live")?.textContent.includes("Live"),
    anchor,
  );
  const recovered = await page.evaluate(
    () => JSON.parse(localStorage.getItem("feed"))[0],
  );
  const response = await fetch(
    new URL(
      "/api/matches/demo/balls?since=" +
        (recovered.seq - 1) +
        "&through=" +
        recovered.seq,
      origin,
    ),
  );
  assert.deepEqual((await response.json()).balls[0].score, recovered.score);
  assert.deepEqual(errors, []);
  console.log({ anchor, provisional, confirmed: recovered.seq, relays });
} finally {
  await browser.close();
}
