import assert from "node:assert/strict";
import WebSocket from "ws";
import { publicBall } from "../shared/delivery.js";

const base = new URL(process.env.BASE_URL || "http://localhost:3000");
async function get(path) {
  const response = await fetch(new URL("/api/matches" + path, base), {
    signal: AbortSignal.timeout(15000),
  });
  assert.ok(response.ok);
  return response.json();
}
function check(ball) {
  assert.equal(ball.type, "ball");
  assert.deepEqual(
    Object.keys(ball).sort(),
    Object.keys(publicBall(ball)).sort(),
  );
  for (const field of ["reserve", "nextAt", "buffered", "privatePlan"])
    assert.ok(!(field in ball), field);
}
const [{ seq }] = await get("");
assert.ok(seq >= 1);
const since = Math.max(0, seq - 3);
const archive = await get("/demo/balls?since=0&through=10");
assert.ok(archive.balls.length);
archive.balls.forEach(check);
const recent = await get("/demo/balls?since=" + since + "&through=" + seq);
assert.equal(recent.balls.length, seq - since);
recent.balls.forEach(check);
const url = new URL("/ws?matchId=demo&since=" + since, base);
url.protocol = base.protocol === "https:" ? "wss:" : "ws:";
const socket = new WebSocket(url);
let cursor = since;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("No live progress")), 20000);
    socket.on("error", reject);
    socket.on("close", () => {
      clearTimeout(timer);
      if (cursor < seq + 3) reject(Error("Early close"));
    });
    socket.on("message", (raw) => {
      try {
        const row = JSON.parse(raw);
        if (row.type === "update")
          assert.deepEqual(
            Object.keys(row).sort(),
            Object.keys(publicBall(row)).sort(),
          );
        if (row.type !== "ball") return;
        check(row);
        assert.equal(row.seq, ++cursor);
        if (cursor <= seq)
          assert.deepEqual(row.score, recent.balls[cursor - since - 1].score);
        if (cursor === seq + 3) {
          clearTimeout(timer);
          resolve();
        }
      } catch (e) {
        reject(e);
      }
    });
  });
  console.log("Public delivery fields and ordered replay verified", {
    archive: archive.balls.length,
    since,
    seq,
    cursor,
  });
} finally {
  socket.terminate();
}
