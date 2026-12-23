import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";
import assert from "node:assert/strict";
const servers = [],
  sockets = [];
let mongo;
async function boot() {
  const child = spawn(process.execPath, ["backend/server.js"], {
    env: {
      ...process.env,
      PORT: "0",
      AI_KEY: "",
      CF_ACCOUNT_ID: "",
      CF_API_TOKEN: "",
      REDIS_URL: "redis://127.0.0.1:16379",
      MONGO_URI: mongo.getUri("scale"),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  servers.push(child);
  const [log] = await once(child.stdout, "data", {
    signal: AbortSignal.timeout(15000),
  });
  return "http://127.0.0.1:" + String(log).trim().split(" ").pop();
}
async function request(url, path, body, token) {
  const r = await fetch(url + "/api/" + path, {
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    signal: AbortSignal.timeout(8000),
  });
  assert.ok(r.ok, String(r.status));
  return r.json();
}
try {
  const clients = Number(process.env.CLIENTS || 50);
  assert.ok([50, 100, 250].includes(clients));
  if (process.env.BASE_URL)
    assert.equal(clients, 50, "Additional stress tests run locally only");
  let urls = [process.env.BASE_URL];
  if (!urls[0]) {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    urls = [await boot(), await boot()];
    await sleep(750);
  }
  const [{ seq }] = await request(urls[0], "matches");
  await Promise.all(
    Array.from({ length: clients }, async (_, i) => {
      const ws = new WebSocket(
        urls[i % urls.length].replace(/^http/, "ws") +
          "/ws?matchId=demo&since=" +
          seq,
      );
      sockets.push(ws);
      ws.balls = [];
      ws.on("message", (raw) => {
        const m = JSON.parse(raw);
        if (m.type === "ball")
          ws.balls.push({ seq: m.seq, time: m.time, received: Date.now() });
        if (m.type === "chat") ws.chat = m.text;
      });
      await once(ws, "open", { signal: AbortSignal.timeout(10000) });
    }),
  );
  if (mongo) {
    const { token } = await request(urls[0], "auth/signup", {
      name: "Scale",
      email: "scale@example.org",
      password: "TestAccount42",
    });
    await request(
      urls[0],
      "matches/demo/chat",
      { text: "Across replicas" },
      token,
    );
  }
  for (let i = 0; i < 160 && sockets.some((w) => w.balls.length < 5); i++)
    await sleep(100);
  for (const ws of sockets) {
    if (mongo) assert.equal(ws.chat, "Across replicas");
    assert.deepEqual(
      ws.balls.map((x) => x.seq),
      ws.balls.map((_, i) => seq + i + 1),
    );
    assert.ok(
      ws.balls.slice(1).every((x, i) => x.time - ws.balls[i].time <= 3000),
    );
    assert.deepEqual(
      ws.balls.slice(0, 5).map((b) => b.seq),
      [1, 2, 3, 4, 5].map((i) => seq + i),
    );
  }
  const live = sockets.flatMap((w) => w.balls.slice(1, 5));
  const delays = live.map((b) => b.received - b.time);
  delays.sort((a, b) => a - b);
  const percentile = (p) => delays[Math.ceil(delays.length * p) - 1];
  console.log({
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    clients: sockets.length,
    instances: urls.length,
    measured: delays.length,
    maxMs: Math.max(...delays),
    minMs: Math.min(...delays),
  });
  assert.ok(
    Math.max(...delays) < 1000 && Math.min(...delays) >= 0,
    "Check clock sync and delivery latency",
  );
} finally {
  sockets.forEach((w) => w.terminate());
  servers.forEach((s) => s.kill());
  await mongo?.stop();
}
