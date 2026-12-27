import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import express from "express";
import helmet from "helmet";
import { battingGame } from "../backend/batting.js";
let server;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  if (process.argv.includes("--hosted")) {
    const app = express();
    app.use(helmet());
    app.get("/game/index.html", battingGame);
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    process.env.GAME_URL =
      "http://127.0.0.1:" + server.address().port + "/game/index.html";
  }
  const p = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  p.on("pageerror", (e) => console.error(e.message));
  p.on("requestfailed", (r) => console.error(r.failure()));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (fn) => {
      window.tick = fn;
    };
  });
  await p.goto(
    process.env.GAME_URL ||
      pathToFileURL("frontend/public/game/index.html").href,
  );
  const value = (id) => p.locator("#" + id).textContent();
  assert.equal(await value("hit"), "Start over");
  assert.match(await value("cue"), /Take guard/);
  await p.evaluate(() => {
    Math.random = () => 0.5;
    window.now = performance.now();
  });
  const advance = (ms) =>
    p.evaluate((duration) => {
      while (duration > 0) {
        const step = Math.min(50, duration);
        window.tick((window.now += step));
        duration -= step;
      }
    }, ms);
  const untilChange = (label) =>
    p.evaluate((label) => {
      for (
        let i = 0;
        i < 70 && document.querySelector("#hit").textContent === label;
        i++
      )
        window.tick((window.now += 50));
    }, label);
  await p.locator("#pause").focus();
  await p.keyboard.press("Space");
  assert.equal(await p.locator("#pause").getAttribute("aria-label"), "Resume");
  assert.equal(await value("hit"), "Start over");
  await p.keyboard.press("Space");
  assert.equal(await p.locator("#pause").getAttribute("aria-label"), "Pause");
  await p.locator("#sound").click();
  await p.locator("#hit").tap();
  for (let i = 0; i < 6; i++) {
    await untilChange("Get ready");
    assert.equal(await value("hit"), "Swing");
    if (i === 0 && process.env.GAME_CAPTURE)
      await p.screenshot({ path: process.env.GAME_CAPTURE });
    if (i < 5) {
      await advance([1075, 995, 945, 910, 600][i]);
      if (i === 0) await p.keyboard.press("Space");
      else if (i === 1) await p.mouse.click(150, 350);
      else await p.locator("#hit").tap();
    }
    await untilChange("Swing");
    await untilChange("In play");
    if (i < 2) {
      assert.equal(await value("hit"), "Replay");
      await p.keyboard.press("Space");
      await untilChange("Replay");
    }
    console.log(i + 1, await value("result"), await value("score"));
    assert.equal(await value("left"), 5 - i + " left");
  }
  assert.equal(await value("score"), "13 / 2");
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.locator("#hit").click();
  assert.equal(await value("over"), "Over 2");
  await p.locator("#restart").click();
  assert.equal(await value("score"), "0 / 0");
  await p.locator("#settings").click();
  await p.selectOption("#format", "1");
  await p.selectOption("#role", "Bowl");
  await p.check("#reduce");
  await p.locator("#apply").click();
  await p.locator("#pause").click();
  await advance(1400);
  assert.equal(await value("hit"), "Get ready");
  await p.locator("#pause").click();
  for (let i = 0; i < 6; i++) {
    await untilChange("Get ready");
    assert.equal(await value("hit"), "Release");
    await advance(1020);
    await p.locator("#hit").click();
    await untilChange("Release");
    await untilChange("In play");
  }
  assert.equal(await value("hit"), "Bat now");
  await p.locator("#hit").click();
  for (let i = 0; i < 2; i++) {
    await untilChange("Get ready");
    await untilChange("Swing");
    await untilChange("In play");
  }
  assert.equal(await value("hit"), "New match");
  console.log("Super over finished");
  if (process.argv.includes("--watch")) {
    await p.goto(
      (process.env.GAME_URL ||
        pathToFileURL("frontend/public/game/index.html").href) + "?watch",
    );
    await p.waitForFunction(
      () =>
        document.querySelector("#cue").textContent ===
        "Waiting for a recorded ball",
    );
    const kinds = [
      0,
      1,
      2,
      3,
      4,
      6,
      "Bowled",
      "Caught",
      "Run out",
      "LBW",
      "Stumped",
      "Wd",
      "Nb",
      "Bye",
      "Leg bye",
    ];
    await p.evaluate(
      (kinds) =>
        window.postMessage(
          {
            deliveries: kinds.map((kind, i) => ({
              kind,
              seq: i + 1,
              runs: typeof kind === "number" ? kind : 1,
              score: { runs: i, wickets: 0, overs: "1.0" },
            })),
          },
          "*",
        ),
      kinds,
    );
    await p.waitForFunction(
      () =>
        document.querySelector("#cue").textContent ===
        "Waiting for a recorded ball",
    );
    await p.evaluate(() => (window.now = performance.now()));
    await advance(16000);
    assert.equal(await value("left"), "#15");
    console.log("15 outcome playback passed");
    await p.evaluate(() =>
      window.postMessage(
        {
          resync: true,
          deliveries: [
            {
              kind: 0,
              seq: 92,
              runs: 0,
              score: { runs: 84, wickets: 2, overs: "10.3" },
            },
          ],
        },
        location.origin,
      ),
    );
    await p.evaluate(
      () =>
        new Promise((resolve) => {
          window.addEventListener("message", () => resolve(), { once: true });
          window.postMessage(null, location.origin);
        }),
    );
    await advance(100);
    assert.equal(await value("left"), "#92");
    assert.equal(await value("score"), "84 / 2");
    console.log("Spectator recovered after a replay gap");
  }
} finally {
  server?.close();
  await browser.close();
}
