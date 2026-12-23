import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { buffered } from "../shared/reserve.js";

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
  for (const mode of ["server", "database"]) {
    await page.waitForFunction(
      () => {
        const b = JSON.parse(localStorage.getItem("feed") || "[]")[0];
        return (
          b?.reserve?.length >= 3 &&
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
    if (mode === "server") await stop();
    else await mongo.stop({ doCleanup: false });
    const expected = buffered(anchor, Infinity);
    const row = page.locator("article[data-buffered]").first();
    await row.waitFor({ timeout: 15000 });
    const shown = Number(await row.getAttribute("data-buffered"));
    assert.ok(shown > anchor.seq);
    assert.equal(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("feed"))[0].seq,
      ),
      anchor.seq,
    );
    assert.ok(await page.locator(".bufferNotice").isVisible());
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
    if (mode === "server") {
      await page
        .locator('article[data-buffered="' + expected.at(-1).seq + '"]')
        .waitFor({ timeout: 45000 });
      await sleep(2700);
      assert.equal(
        await row.getAttribute("data-buffered"),
        String(expected.at(-1).seq),
      );
      await start();
    } else {
      const response = await fetch(url + "/api/ready", {
        signal: AbortSignal.timeout(15000),
      });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "3");
      assert.equal((await response.json()).status, "unavailable");
      await mongo.start();
    }
    await page.waitForFunction(
      (n) =>
        Number(document.querySelector("article[data-seq]")?.dataset.seq) > n &&
        !document.querySelector(".bufferNotice"),
      expected.at(-1).seq,
      { timeout: 55000 },
    );
    const { balls } = await (
      await fetch(url + "/api/matches/demo/balls?since=" + anchor.seq)
    ).json();
    for (const [i, planned] of expected.entries()) {
      assert.equal(balls[i].seq, planned.seq);
      assert.deepEqual(balls[i].score, planned.score);
      assert.equal(balls[i].result, planned.result);
    }
    assert.deepEqual(errors, []);
    console.log(
      mode,
      "outage reconciled",
      expected.length,
      "deliveries from",
      anchor.seq,
    );
  }
} finally {
  await browser?.close();
  await stop();
  await mongo.stop();
}
