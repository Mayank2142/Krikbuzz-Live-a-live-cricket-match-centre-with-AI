import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
const base = new URL(
  process.env.BASE_URL || "https://krikbuzz-live-t0rm.onrender.com",
);
const check = async (path) => {
  const res = await fetch(new URL(path, base), {
    signal: AbortSignal.timeout(90000),
  });
  console.log(path, res.status);
  return res;
};
const home = await check("/");
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /Krikbuzz Live/);
const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map(
  (m) => m[1],
);
assert.ok(assets.length >= 2);
for (const path of [...assets, "/manifest.webmanifest", "/sw.js"]) {
  const res = await check(path);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).length > 0);
}
assert.deepEqual(await (await check("/api/health")).json(), { status: "ok" });
const ready = await check("/api/ready");
const matches = await check("/api/matches");
const url = new URL("/ws?matchId=demo&since=0", base);
url.protocol = base.protocol === "https:" ? "wss:" : "ws:";
if (!ready.ok) {
  assert.equal(ready.status, 503);
  assert.equal(matches.status, 503);
  const ws = new WebSocket(url);
  try {
    const [code] = await once(ws, "close", {
      signal: AbortSignal.timeout(35000),
    });
    console.log("Storage unavailable, observed WebSocket close code", code);
    console.error(
      "Deployment blocked on match storage. Live delivery has not been verified.",
    );
    process.exitCode = 2;
  } finally {
    ws.terminate();
  }
} else {
  assert.equal((await ready.json()).status, "ready");
  const demo = (await matches.json()).find((m) => m.id === "demo");
  assert.ok(demo);
  url.searchParams.set("since", String(demo.seq));
  const ws = new WebSocket(url);
  try {
    const ball = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("No delivery received")),
        8000,
      );
      ws.on("error", reject);
      ws.on("message", (raw) => {
        const b = JSON.parse(raw);
        if (b.type === "ball") {
          clearTimeout(timer);
          resolve(b);
        }
      });
    });
    assert.equal(ball.seq, demo.seq + 1);
    const { balls } = await (
      await check("/api/matches/demo/balls?since=" + demo.seq)
    ).json();
    assert.equal(balls[0].seq, ball.seq);
    assert.deepEqual(balls[0].score, ball.score);
    console.log("Live match verified at sequence", ball.seq);
  } finally {
    ws.terminate();
  }
}
