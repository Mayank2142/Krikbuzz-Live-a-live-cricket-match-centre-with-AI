import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const workerReady = context.waitForEvent("serviceworker", { timeout: 10000 });
  await page.goto(process.env.BASE_URL || "http://localhost:3000");
  const worker = await workerReady;
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.close();
  assert.equal(context.pages().length, 0);
  const payload = { title: "Wicket! Rohan", body: "Out", tag: "demo-42" };
  const recorded = await worker.evaluate(async (data) => {
    let notification,
      opened,
      closed = false;
    self.registration.showNotification = async (title, options) => {
      notification = { title, ...options };
    };
    self.clients.openWindow = async (url) => {
      opened = url;
    };
    async function dispatch(type, properties) {
      const event = Object.assign(new Event(type), properties);
      const pending = [];
      event.waitUntil = (promise) => pending.push(promise);
      self.dispatchEvent(event);
      await Promise.all(pending);
    }
    await dispatch("push", { data: { json: () => data } });
    await dispatch("notificationclick", {
      notification: {
        close: () => {
          closed = true;
        },
      },
    });
    return { notification, opened, closed };
  }, payload);
  assert.deepEqual(recorded, {
    notification: { ...payload, icon: "/icon.svg" },
    opened: "/",
    closed: true,
  });
  console.log("Simulated closed-tab wicket and notification click passed");
} finally {
  await browser.close();
}
