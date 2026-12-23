import { publicBall } from "../shared/delivery.js";
import { sequence } from "./sequence.js";
import { WebSocketServer } from "ws";
import { createClient } from "redis";
import { balls, matches, demo } from "../database/db.js";
import { randomUUID } from "node:crypto";
const instance = randomUUID();
export function hub(server, isReady = () => true) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });
  let pub,
    sub,
    delay = null;
  function send(ws, data) {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 4e6) return ws.terminate();
    ws.send(JSON.stringify(data));
  }
  // An enrichment or a later commit may reach this process first.
  // Hold both until the missing delivery is read from MongoDB.
  function deliver(ws, b) {
    if (b.seq <= ws.seq) return;
    if (!ws.replaying && b.seq > ws.seq + 1 && !ws.pending.size)
      console.warn(
        JSON.stringify({
          event: "sequence_gap",
          expected: ws.seq + 1,
          received: b.seq,
        }),
      );
    ws.pending.set(b.seq, publicBall(b));
    if (ws.pending.size > 512) return ws.terminate();
    while (ws.pending.has(ws.seq + 1) && ws.readyState === 1) {
      const seq = ++ws.seq;
      send(ws, ws.pending.get(seq));
      ws.pending.delete(seq);
      for (const patch of ws.patches.get(seq) || []) send(ws, patch);
      ws.patches.delete(seq);
    }
  }
  function broadcast(data) {
    if (data.type === "update") data = publicBall(data);
    if (data.type === "ball") {
      delay = Date.now() - data.time;
      if (delay > 1000)
        console.warn(
          JSON.stringify({ event: "late_fanout", seq: data.seq, delay }),
        );
    }
    for (const ws of wss.clients) {
      if (!ws.ready) continue;
      if (data.type === "ball") deliver(ws, data);
      else if (data.type === "update" && data.seq > ws.seq) {
        const patches = ws.patches.get(data.seq) || [];
        patches.push(data);
        ws.patches.set(data.seq, patches);
        if (ws.patches.size > 512) ws.terminate();
      } else send(ws, data);
    }
  }
  wss.on("connection", async (ws, req) => {
    ws.on("error", () => {});
    if (wss.clients.size > 1000) return ws.close(1013, "Capacity reached");
    if (!isReady()) return ws.close(1013, "Storage initializing");
    try {
      const origin = req.headers.origin;
      if (origin) {
        let url;
        try {
          url = new URL(origin);
        } catch {
          return ws.close(1008);
        }
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.host !== req.headers.host
        )
          return ws.close(1008);
      }
      const q = new URL(req.url, "http://localhost").searchParams;
      const cursors = q.getAll("since");
      const seq = sequence(cursors[0]);
      if (
        q.getAll("matchId").length !== 1 ||
        q.get("matchId") !== "demo" ||
        cursors.length > 1 ||
        seq === null
      )
        return ws.close(1008);
      ws.seq = seq;
      ws.pending = new Map();
      ws.patches = new Map();
      ws.replaying = true;
      ws.ready = true;
      ws.alive = true;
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
      ws.replaying = false;
      if (ws.pending.size) void recover();
    } catch {
      ws.terminate();
    }
  });
  const ping = setInterval(() => {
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
    const live = [...wss.clients].filter((w) => w.ready && !w.replaying);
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
  const repair = setInterval(recover, 350);
  server.on("close", () => {
    clearInterval(ping);
    clearInterval(repair);
    if (pub?.isOpen) pub.destroy();
  });
  if (process.env.REDIS_URL) {
    pub = createClient({
      url: process.env.REDIS_URL,
      socket: {
        reconnectStrategy: (retries) =>
          Math.min(5000, 250 * 2 ** Math.min(retries, 5)) +
          Math.floor(Math.random() * 200),
      },
    });
    sub = pub.duplicate();
    server.on("close", () => {
      if (sub.isOpen) sub.destroy();
    });
    // Both channels reconnect independently. Announce recovery only when
    // this instance can publish as well as receive peer events.
    function resync() {
      if (pub.isReady && sub.isReady) broadcast({ type: "resync" });
    }
    pub.on("ready", resync);
    sub.on("ready", resync);
    // A disconnected broker can generate many low-level errors per second.
    let warnedAt = 0;
    for (const c of [pub, sub])
      c.on("error", () => {
        if (Date.now() - warnedAt < 30000) return;
        warnedAt = Date.now();
        console.warn(
          "Redis unavailable. Repairing delivery gaps from MongoDB.",
        );
      });
    pub.connect().catch(console.error);
    sub
      .connect()
      .then(() =>
        sub.subscribe("krikbuzz:demo", (raw) => {
          let message;
          try {
            message = JSON.parse(raw);
          } catch {
            return;
          }
          if (!message?.data?.type) return;
          const { origin, data } = message;
          if (origin !== instance) broadcast(data);
        }),
      )
      .catch(console.error);
  }
  function emit(data) {
    broadcast(data);
    if (pub?.isReady)
      pub
        .publish("krikbuzz:demo", JSON.stringify({ origin: instance, data }))
        .catch(console.error);
  }
  emit.metrics = () => ({
    clients: wss.clients.size,
    delay,
    redis: !pub
      ? "disabled"
      : pub.isReady && sub.isReady
        ? "connected"
        : "reconnecting",
  });
  emit.close = () => {
    for (const socket of wss.clients) socket.terminate();
    wss.close();
  };
  return emit;
}
