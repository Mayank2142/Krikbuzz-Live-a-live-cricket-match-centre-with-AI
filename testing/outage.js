import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const uri = mongo.getUri("outage");
let browser,
  server,
  port = "0",
  url;
async function start() {
  server = spawn(process.execPath, ["backend/server.js"], {
    env: {
      ...process.env,
      MONGO_URI: uri,
      PORT: port,
      REDIS_URL: "",
      CF_ACCOUNT_ID: "",
      CF_API_TOKEN: "",
      AI_KEY: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [log] = await once(server.stdout, "data", {
    signal: AbortSignal.timeout(20000),
  });
  port = String(log).trim().split(" ").at(-1);
  url = "http://localhost:" + port;
}
async function stop() {
  if (!server || server.exitCode != null || server.signalCode) return;
  const closed = once(server, "exit");
  server.kill("SIGKILL");
  await closed;
}
try {
  await start();
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const page = await browser.newPage({ viewport: { width: 360, height: 810 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem("feed") || "[]").length > 0,
  );
  await page.evaluate(() => {
    const rows = JSON.parse(localStorage.getItem("feed"));
    const legacy = { ...rows[0], reserve: [4, 6], nextAt: 1 };
    localStorage.setItem(
      "feed",
      JSON.stringify([
        { ...legacy, seq: legacy.seq + 1000, buffered: true },
        legacy,
        ...rows.slice(1),
      ]),
    );
  });
  await page.reload();
  await page.waitForFunction(() => {
    const rows = JSON.parse(localStorage.getItem("feed") || "[]");
    return (
      rows.length > 0 &&
      rows.every((b) => !("reserve" in b || "nextAt" in b || "buffered" in b))
    );
  });
  for (const mode of ["server", "database", "both"]) {
    await page.waitForFunction(
      () => {
        const b = JSON.parse(localStorage.getItem("feed") || "[]")[0];
        return (
          b?.seq &&
          !b.complete &&
          !b.score.ended &&
          Date.now() - b.time < 900 &&
          document.querySelector(".hero .live")?.textContent.includes("Live")
        );
      },
      null,
      { timeout: 50000 },
    );
    const anchor = await page.evaluate(
      () => JSON.parse(localStorage.getItem("feed"))[0],
    );
    console.log("Interrupting", mode, anchor.seq);
    if (mode !== "database") await stop();
    if (mode !== "server") await mongo.servers[0].stop({ doCleanup: false });
    await page.locator(".recoveryNotice").waitFor({ timeout: 20000 });
    await page.waitForFunction(
      () => document.querySelectorAll("article[data-provisional]").length >= 2,
      null,
      { timeout: 30000 },
    );
    const staged = await page
      .locator("article[data-provisional]")
      .evaluateAll((items) =>
        items
          .map((el) => ({
            seq: Number(el.dataset.provisional),
            round: Number(el.dataset.round),
            result: el.querySelector(".chip").textContent,
          }))
          .reverse(),
      );
    console.log(
      "Signed rounds",
      staged.map((b) => b.round),
    );
    assert.equal(await page.locator("[data-buffered]").count(), 0);
    assert.ok(!("reserve" in anchor));
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("feed"))[0].seq,
      ),
      anchor.seq,
    );
    assert.ok(await page.locator(".recoveryNotice").isVisible());
    assert.ok(
      await page.getByRole("button", { name: "Ask", exact: true }).isDisabled(),
    );
    assert.ok(
      await page
        .getByRole("button", { name: "6-10", exact: true })
        .isDisabled(),
    );
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
    assert.equal(
      await page.locator("article[data-seq]").first().getAttribute("data-seq"),
      String(anchor.seq),
    );
    if (mode === "database") {
      const response = await fetch(url + "/api/ready", {
        signal: AbortSignal.timeout(15000),
      });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "3");
      assert.equal((await response.json()).status, "unavailable");
    }
    // Restart the same member without reconfiguring a running replica set.
    if (mode !== "server") await mongo.servers[0].start(true);
    if (mode !== "database") await start();
    await page.waitForFunction(
      (n) =>
        Number(document.querySelector("article[data-seq]")?.dataset.seq) > n &&
        !document.querySelector(".recoveryNotice"),
      staged.at(-1).seq,
      { timeout: 55000 },
    );
    const { balls } = await (
      await fetch(url + "/api/matches/demo/balls?since=" + anchor.seq)
    ).json();
    assert.ok(balls.length);
    for (const [i, row] of staged.entries()) {
      assert.equal(balls[i].seq, row.seq);
      assert.equal(balls[i].outageRound, row.round);
      assert.equal(String(balls[i].result), row.result);
    }
    for (const [i, ball] of balls.entries()) {
      assert.equal(ball.seq, anchor.seq + i + 1);
      assert.ok(!("reserve" in ball));
    }
    assert.deepEqual(errors, []);
    console.log(
      mode,
      "outage reconciled",
      balls.length,
      "deliveries from",
      anchor.seq,
    );
  }
} finally {
  await browser?.close();
  await stop();
  await mongo.stop();
}
