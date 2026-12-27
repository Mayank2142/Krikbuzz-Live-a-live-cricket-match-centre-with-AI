import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3000";
const browser = await chromium.launchPersistentContext("", {
  permissions: ["notifications"],
  channel: "chrome",
  headless: false,
  ignoreDefaultArgs: ["--disable-background-networking"],
  args: ["--window-size=750,780"],
});
try {
  const context = browser;
  const p = await context.newPage();
  await p.goto(base, { timeout: 90000 });
  const worker = await context
    .waitForEvent("serviceworker", { timeout: 12000 })
    .catch(() => context.serviceWorkers()[0]);
  const result = await p.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const { publicKey } = await (
      await fetch("/api/matches/demo/push/key")
    ).json();
    if (!publicKey) return "Missing public key";
    const bytes = Uint8Array.from(
      atob(publicKey.replaceAll("-", "+").replaceAll("_", "/") + "="),
      (c) => c.charCodeAt(0),
    );
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const sub =
          (await reg.pushManager.getSubscription()) ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes,
          }));
        if (!sub) return "No subscription";
        const removed = await sub.unsubscribe();
        return removed
          ? "Registration and removal passed"
          : "Unable to unsubscribe";
      } catch (e) {
        if (attempt || e.name !== "AbortError")
          return [e.name, e.message.replace(/https?:\S+/g, "[service]")];
        await new Promise((done) => setTimeout(done, 1500));
      }
    }
  });
  console.log("Chrome push service", result);
  if (Array.isArray(result) && result[0] === "AbortError") {
    await p.getByRole("button", { name: "Wicket alerts" }).click();
    if (await p.locator("dialog[open]").count())
      console.log("Anonymous user prompted for login");
  }
  if (process.env.REQUIRE_PUSH)
    assert.equal(result, "Registration and removal passed");
  assert.ok(worker);
  const dev = await context.newCDPSession(p);
  const { origin } = new URL(base);

  const regId = await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Registration unavailable")),
      5000,
    );
    dev.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      let item = registrations.find((r) => r.scopeURL === origin + "/");
      if (item) {
        clearTimeout(timeout);
        resolve(item.registrationId);
      }
    });
    dev.send("ServiceWorker.enable").catch(reject);
  });
  await p.waitForLoadState();
  const tag = "qa-local-" + Date.now();
  await dev.send("ServiceWorker.deliverPushMessage", {
    origin,
    registrationId: regId,
    data: JSON.stringify({
      title: "Krikbuzz test",
      body: "Chrome worker check",
      tag,
    }),
  });
  await p.waitForFunction(
    async (tag) =>
      (await (await navigator.serviceWorker.ready).getNotifications({ tag }))
        .length === 1,
    tag,
    { timeout: 8000 },
  );
  await p.evaluate(
    async (tag) =>
      (
        await (await navigator.serviceWorker.ready).getNotifications({ tag })
      ).forEach((n) => n.close()),
    tag,
  );
  console.log("Chrome DevTools notification displayed and closed");
} finally {
  await browser.close();
}
