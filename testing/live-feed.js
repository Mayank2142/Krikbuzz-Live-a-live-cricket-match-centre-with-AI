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
  // The server sampled its clock between request and response. Use the
  // lower bound on client-minus-server offset for conservative latency.
  let offset = -Infinity;
  for (let i = 0; i < 4; i++) {
    const sent = Date.now();
    const r = await fetch(new URL("/api/health", origin), {
      cache: "no-store",
    });
    const time = Number(r.headers.get("x-match-time"));
    assert.ok(
      r.ok && Number.isSafeInteger(time) && time > 0,
      "Missing clock sample",
    );
    offset = Math.max(offset, sent - time);
    await r.text();
  }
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
          ws.deliveries.push({
            seq: m.seq,
            delay: Date.now() - m.time - offset,
          });
        if (m.type === "update" && m.commentary && m.seq > seq) {
          ws.lines.set(m.seq, m.commentary);
          updates.set(m.seq, m.commentary);
        }
      });
      await once(ws, "open", { signal: AbortSignal.timeout(10000) });
    }),
  );
  // All sockets must be open before the server takes the live baseline.
  // Check replay for continuity, but time only newly committed deliveries.
  const [{ seq: head }] = await api("");
  const count = head - seq + 4;
  assert.ok(count >= 4);
  for (let i = 0; i < 200; i++) {
    if (
      sockets.every((w) => w.deliveries.length >= count) &&
      [...updates.keys()].some((id) => id > head)
    )
      break;
    await delay(100);
  }
  for (const w of sockets)
    assert.deepEqual(
      w.deliveries.slice(0, count).map((b) => b.seq),
      Array.from({ length: count }, (_, i) => seq + i + 1),
    );
  const delays = sockets
    .flatMap((w) => w.deliveries.slice(count - 4, count).map((b) => b.delay))
    .sort((a, b) => a - b);
  const max = delays.at(-1);
  console.log({
    seq,
    head,
    offsetLowerBoundMs: offset,
    samples: delays.length,
    min: delays[0],
    median: delays[100],
    p95: delays[189],
    max,
  });
  assert.equal(delays.length, 200);
  assert.ok(
    delays[0] >= 0 && max < 1000,
    "Check clocks and ball delivery latency",
  );
  const update = [...updates].find(([id]) => id > head);
  assert.ok(update, "No live AI commentary update received");
  const [id, line] = update;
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
