import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

// This creates one disposable fan account in the instance under test.
const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launchPersistentContext("", {
  channel: "chrome",
  headless: false,
  permissions: ["notifications"],
  ignoreDefaultArgs: ["--disable-background-networking"],
});
let cleanup;
try {
  const page = await browser.newPage();
  await page.goto(base, { timeout: 90000 });
  const { token } = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Push Test Fan",
        email: id + "@example.test",
        password: "Qa_" + id,
      }),
    });
    if (!response.ok) throw Error("Signup returned " + response.status);
    return response.json();
  }, randomUUID());
  assert.ok(token);
  const sub = await page.evaluate(async (token) => {
    const reg = await navigator.serviceWorker.ready;
    const key = (await (await fetch("/api/matches/demo/push/key")).json())
      .publicKey;
    if (!key) throw Error("VAPID public key unavailable");
    const bytes = Uint8Array.from(
      atob(key.replaceAll("-", "+").replaceAll("_", "/") + "="),
      (c) => c.charCodeAt(0),
    );
    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytes,
    });
    const response = await fetch("/api/matches/demo/push", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(subscription),
    });
    if (!response.ok) {
      await subscription.unsubscribe();
      throw Error("Push registration returned " + response.status);
    }
    return subscription.toJSON();
  }, token);
  cleanup = async () => {
    const response = await browser.request.delete(
      base + "/api/matches/demo/push",
      {
        headers: { Authorization: "Bearer " + token },
        data: { endpoint: sub.endpoint },
      },
    );
    assert.equal(response.status(), 204);
  };
  const anchor = await browser.newPage();
  const baseline = await page.evaluate(
    async () => (await (await fetch("/api/matches")).json())[0].seq,
  );
  await page.close();
  const deadline = Date.now() + 125000;
  let wicket;
  while (Date.now() < deadline) {
    await delay(2500);
    const response = await browser.request.get(
      base +
        "/api/matches/demo/balls?since=" +
        baseline +
        "&through=" +
        (baseline + 70),
    );
    if (response.ok())
      wicket = (await response.json()).balls.find((ball) => ball.wicket);
    if (wicket) break;
  }
  assert.ok(wicket, "No demo wicket arrived during the test");
  await delay(2800);
  await anchor.goto(base + "/api/health");
  const tag = "demo-" + wicket.seq;
  await anchor.waitForFunction(
    async (tag) => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      return (await reg?.getNotifications({ tag }))?.length === 1;
    },
    tag,
    { timeout: 12000 },
  );
  assert.equal(
    await anchor.evaluate(async (tag) => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      for (const n of await reg.getNotifications({ tag })) n.close();
      return (await reg.pushManager.getSubscription()).unsubscribe();
    }, tag),
    true,
  );
  console.log(
    "A recorded wicket reached Chrome with the match tab closed. Removed the temporary subscription.",
  );
} finally {
  try {
    if (cleanup) await cleanup();
  } finally {
    await browser.close();
  }
}
