import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";
import assert from "node:assert/strict";
const servers = [],
  sockets = [];
import { brokerLink } from "./broker-link.js";
let mongo, link;
async function boot() {
  const child = spawn(process.execPath, ["backend/server.js"], {
    env: {
      ...process.env,
      PORT: "0",
      AI_KEY: "",
      CF_ACCOUNT_ID: "",
      CF_API_TOKEN: "",
      REDIS_URL: link.url,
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
    link = await brokerLink();
    urls = [await boot(), await boot()];
    for (const url of urls) {
      for (let n = 0; n < 50; n++) {
        if ((await request(url, "ready")).redis === "connected") break;
        await sleep(100);
      }
      assert.equal((await request(url, "ready")).redis, "connected");
    }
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
      ws.chat = [];
      ws.on("message", (raw) => {
        const m = JSON.parse(raw);
        if (m.type === "ball") assert.ok(!("reserve" in m || "nextAt" in m));
        if (m.type === "ball")
          ws.balls.push({ seq: m.seq, time: m.time, received: Date.now() });
        if (m.type === "resync") ws.resync = true;
        if (m.type === "chat") ws.chat.push(m.text);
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
    // Both servers must enforce the same rolling limit for this fan.
    for (let i = 1; i <= 5; i++)
      await request(
        urls[i % 2],
        "matches/demo/chat",
        { text: i === 5 ? "Across replicas" : "Match update " + i },
        token,
      );
    await assert.rejects(
      request(urls[0], "matches/demo/chat", { text: "Sixth" }, token),
      { message: "429" },
    );
  }
  for (let i = 0; i < 160 && sockets.some((w) => w.balls.length < 5); i++)
    await sleep(100);
  for (const ws of sockets) {
    if (mongo)
      assert.deepEqual(ws.chat.sort(), [
        "Across replicas",
        "Match update 1",
        "Match update 2",
        "Match update 3",
        "Match update 4",
      ]);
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
  if (mongo) {
    // Simulate losing the first server after ball two, then replay on its peer.
    const cursor = sockets[0].balls[1].seq;
    sockets[0].terminate();
    const peer = new WebSocket(
      urls[1].replace(/^http/, "ws") + "/ws?matchId=demo&since=" + cursor,
    );
    sockets.push(peer);
    const seen = [];
    peer.on("message", (raw) => {
      const data = JSON.parse(raw);
      if (data.type === "ball") seen.push(data.seq);
    });
    await once(peer, "open", { signal: AbortSignal.timeout(5000) });
    const last = sockets[1].balls.at(-1).seq;
    for (let i = 0; i < 100 && !(seen.at(-1) > last); i++) await sleep(50);
    assert.ok(seen.at(-1) > last, "Replay must transition to live delivery");
    assert.deepEqual(
      seen,
      seen.map((_, i) => cursor + i + 1),
    );
    console.log("Cross-instance rate limit and ordered replay passed");
    // Disconnect only the test brokers. The hub should still repair gaps
    // from MongoDB and request a state refresh when subscriptions return.
    const observers = sockets.slice(1, -1);
    link.outage();
    await sleep(500);
    for (const url of urls)
      assert.equal((await request(url, "ready")).redis, "reconnecting");
    const cut = Math.max(...observers.map((w) => w.balls.at(-1).seq));
    for (
      let i = 0;
      i < 110 && observers.some((w) => w.balls.at(-1).seq < cut + 3);
      i++
    )
      await sleep(100);
    for (const w of observers) {
      const during = w.balls.filter((b) => b.seq > cut).slice(0, 3);
      assert.deepEqual(
        during.map((b) => b.seq),
        [cut + 1, cut + 2, cut + 3],
      );
      assert.ok(during.every((b) => b.received - b.time < 1000));
      w.resync = false;
    }
    link.restore();
    for (let i = 0; i < 100 && observers.some((w) => !w.resync); i++)
      await sleep(100);
    assert.ok(observers.every((w) => w.resync));
    for (const url of urls)
      assert.equal((await request(url, "ready")).redis, "connected");
    console.log("Redis interruption: MongoDB delivery and resync passed");
  }
} finally {
  sockets.forEach((w) => w.terminate());
  servers.forEach((s) => s.kill());
  link?.close();
  await mongo?.stop();
}
