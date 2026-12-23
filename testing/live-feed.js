import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
const origin = new URL(process.env.BASE_URL || "http://localhost:3000");
const api = async (path) => {
  const r = await fetch(new URL("/api/matches" + path, origin), {
    signal: AbortSignal.timeout(8000),
  });
  assert.ok(r.ok);
  return r.json();
};
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
const sockets = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(origin.href);
  await page.locator("article").first().waitFor({ timeout: 10000 });
  const [{ seq }] = await api("");
  const url = new URL("/ws?matchId=demo&since=" + seq, origin);
  url.protocol = origin.protocol === "https:" ? "wss:" : "ws:";
  const updates = new Map();
  await Promise.all(
    Array.from({ length: 50 }, async () => {
      const ws = new WebSocket(url);
      sockets.push(ws);
      ws.deliveries = [];
      ws.lines = new Map();
      ws.on("message", (raw) => {
        const m = JSON.parse(raw);
        if (m.type === "ball")
          ws.deliveries.push({ seq: m.seq, delay: Date.now() - m.time });
        if (m.type === "update" && m.commentary && m.seq > seq) {
          ws.lines.set(m.seq, m.commentary);
          updates.set(m.seq, m.commentary);
        }
      });
      await once(ws, "open", { signal: AbortSignal.timeout(10000) });
    }),
  );
  for (let i = 0; i < 200; i++) {
    if (sockets.every((w) => w.deliveries.length >= 4) && updates.size) break;
    await delay(100);
  }
  for (const w of sockets)
    assert.deepEqual(
      w.deliveries.slice(0, 4).map((b) => b.seq),
      [1, 2, 3, 4].map((i) => seq + i),
    );
  const max = Math.max(
    ...sockets.flatMap((w) => w.deliveries.slice(1, 4).map((b) => b.delay)),
  );
  assert.ok(max >= 0 && max < 1000, "Check clocks and ball delivery latency");
  assert.ok(updates.size, "No AI commentary update received");
  const [id, line] = updates.entries().next().value;
  for (const w of sockets) assert.equal(w.lines.get(id), line);
  const { balls } = await api("/demo/balls?since=" + (id - 1));
  assert.equal(balls[0].seq, id);
  assert.equal(balls[0].commentary, line);
  await page
    .locator('article[data-seq="' + id + '"]')
    .getByText(line, { exact: true })
    .first()
    .waitFor({ timeout: 5000 });
  console.log({
    clients: sockets.length,
    maxMs: max,
    updates: updates.size,
    persistedAndRendered: id,
  });
} finally {
  sockets.forEach((s) => s.terminate());
  await browser.close();
}
