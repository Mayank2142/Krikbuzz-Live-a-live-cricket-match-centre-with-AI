import WebSocket from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const origin = process.env.BASE_URL || "http://localhost:3000";
async function get(path) {
  const res = await fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(12000),
  });
  assert.ok(res.ok);
  return res.json();
}
const clients = [];
async function connect(seq) {
  const url = new URL("/ws?matchId=demo&since=" + seq, origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(url);
  const received = [];
  clients.push(ws);
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.type === "ball") received.push(m);
  });
  await once(ws, "open", { signal: AbortSignal.timeout(10000) });
  return { ws, received };
}
async function waitFor(list, n) {
  for (let i = 0; i < 200 && list.length < n; i++) await sleep(100);
  assert.ok(list.length >= n, "Timed out waiting for delivery " + n);
}
try {
  const [{ seq }] = await get("/api/matches");
  const watcher = await connect(seq);
  const fan = await connect(seq);
  await waitFor(fan.received, 1);
  const cursor = fan.received[0].seq;
  fan.ws.terminate();
  await waitFor(watcher.received, 4);
  const { balls } = await get("/api/matches/demo/balls?since=" + cursor);
  assert.ok(balls.length >= 3);
  const returned = await connect(cursor);
  await waitFor(returned.received, balls.length + 2);
  const comparable = ({ seq, runs, result, score }) => ({
    seq,
    runs,
    result,
    score,
  });
  assert.deepEqual(
    returned.received.slice(0, balls.length).map(comparable),
    balls.map(comparable),
  );
  const times = [fan.received[0], ...returned.received];
  const intervals = [];
  for (let i = 1; i < times.length; i++) {
    assert.equal(times[i].seq, cursor + i);
    intervals.push(times[i].time - times[i - 1].time);
  }
  const maxGapMs = Math.max(...intervals);
  assert.ok(
    maxGapMs <= 3000,
    "Delivery interval exceeded three seconds: " + maxGapMs,
  );
  console.log({
    replayed: balls.length,
    live: returned.received.length - balls.length,
    maxGapMs,
  });
} finally {
  for (const ws of clients) ws.terminate();
}
