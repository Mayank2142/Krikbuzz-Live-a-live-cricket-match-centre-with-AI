import assert from "node:assert/strict";

// Fail only this browser's WebSocket transport. Never disrupt the server.
export async function verifyFallback(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 800 },
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let polls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/balls?since=")) polls++;
  });
  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(...args) {
        if (!window.restoreSocket) throw new Error("Socket blocked in test");
        super(...args);
      }
    };
  });
  try {
    await page.goto(url);
    const live = page.locator(".hero .live");
    await live.filter({ hasText: "HTTP backup" }).waitFor({ timeout: 15000 });
    const seq = () =>
      page
        .locator("article[data-seq]")
        .first()
        .getAttribute("data-seq")
        .then(Number);
    const start = await seq();
    const advance = async (n) =>
      page.waitForFunction(
        (value) =>
          Number(document.querySelector("article[data-seq]")?.dataset.seq) >
          value,
        n,
        { timeout: 14000 },
      );
    await advance(start + 1);
    assert.ok(polls >= 2);
    await page.context().setOffline(true);
    await live.filter({ hasText: /offline/i }).waitFor({ timeout: 12000 });
    const frozen = await seq();
    await page.waitForTimeout(3100);
    assert.equal(await seq(), frozen);
    await page.context().setOffline(false);
    await advance(frozen);
    await live.filter({ hasText: "HTTP backup" }).waitFor();
    await page.evaluate(() => {
      window.restoreSocket = true;
      window.dispatchEvent(new Event("online"));
    });
    await live.filter({ hasText: /^● Live$/ }).waitFor({ timeout: 15000 });
    const recovered = await seq();
    await advance(recovered);
    const seqs = await page
      .locator("article[data-seq]")
      .evaluateAll((rows) => rows.map((r) => Number(r.dataset.seq)));
    assert.deepEqual(
      seqs,
      seqs.map((_, i) => seqs[0] - i),
    );
    assert.ok(seqs.includes(start));
    const requests = polls;
    await advance(seqs[0]);
    assert.equal(
      polls,
      requests,
      "HTTP polling must stop after WebSocket recovery",
    );
    assert.deepEqual(errors, []);
    console.log(
      "HTTP backup, offline score, ordered catch-up and return to WebSocket passed",
      { start, recovered },
    );
  } finally {
    await page.close();
  }
}
