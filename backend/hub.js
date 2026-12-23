import { WebSocketServer } from "ws";
import { createClient } from "redis";
import { balls, matches, demo } from "../database/db.js";
import { randomUUID } from "node:crypto";
const instance = randomUUID();
export function hub(server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  let pub;
  function send(ws, data) {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 4e6) return ws.terminate();
    ws.send(JSON.stringify(data));
  }
  function deliver(ws, b) {
    if (b.seq <= ws.seq) return;
    if (b.seq !== ws.seq + 1) return ws.terminate();
    send(ws, b);
    ws.seq = b.seq;
  }
  function broadcast(data) {
    for (const ws of wss.clients) {
      if (!ws.ready) continue;
      if (data.type !== "ball") send(ws, data);
      else if (ws.queue) ws.queue.push(data);
      else deliver(ws, data);
    }
  }
  wss.on("connection", async (ws, req) => {
    try {
      const q = new URL(req.url, "http://localhost").searchParams;
      const seq = Number(q.get("since"));
      if (q.get("matchId") !== "demo" || !Number.isSafeInteger(seq) || seq < 0)
        return ws.close(1008);
      ws.seq = seq;
      ws.queue = [];
      ws.ready = true;
      ws.alive = true;
      ws.on("error", () => {});
      ws.on("pong", () => (ws.alive = true));
      const m = await matches.findOne(demo);
      if (seq > m.seq) return ws.close(1008);
      for await (const b of balls
        .find({ matchId: "demo", seq: { $gt: seq, $lte: m.seq } })
        .sort({ seq: 1 })) {
        if (ws.readyState !== 1) return;
        deliver(ws, b);
        while (ws.bufferedAmount > 500000 && ws.readyState === 1)
          await new Promise((r) => setTimeout(r, 20));
      }
      ws.queue.forEach((b) => deliver(ws, b));
      ws.queue = null;
    } catch {
      ws.terminate();
    }
  });
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  let busy = false;
  async function recover() {
    if (busy) return;
    const live = [...wss.clients].filter((w) => w.ready && !w.queue);
    if (!live.length) return;
    busy = true;
    try {
      const low = live.reduce((n, w) => Math.min(n, w.seq), Infinity);
      for (const b of await balls
        .find({ matchId: "demo", seq: { $gt: low } })
        .sort({ seq: 1 })
        .limit(100)
        .toArray())
        for (const ws of live) deliver(ws, b);
    } catch (e) {
      console.error(e.message);
    } finally {
      busy = false;
    }
  }
  setInterval(recover, 350);
  if (process.env.REDIS_URL) {
    pub = createClient({ url: process.env.REDIS_URL });
    const sub = pub.duplicate();
    for (const c of [pub, sub]) c.on("error", (e) => console.warn(e.message));
    pub.connect().catch(console.error);
    sub
      .connect()
      .then(() =>
        sub.subscribe("krikbuzz:demo", (raw) => {
          const { origin, data } = JSON.parse(raw);
          if (origin !== instance)
            data.type === "ball" ? recover() : broadcast(data);
        }),
      )
      .catch(console.error);
  }
  return (data) => {
    broadcast(data);
    if (pub?.isReady)
      pub
        .publish("krikbuzz:demo", JSON.stringify({ origin: instance, data }))
        .catch(console.error);
  };
}
