import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import WebSocket from "ws";
test("production stays unready until storage is configured", async (t) => {
  const child = spawn(process.execPath, ["backend/server.js"], {
    env: { PATH: process.env.PATH, NODE_ENV: "production", PORT: "0" },
  });
  t.after(() => child.kill());
  const [line] = await once(child.stdout, "data", {
    signal: AbortSignal.timeout(15000),
  });
  const host = "127.0.0.1:" + String(line).trim().split(" ").pop();
  const get = (path) => fetch("http://" + host + path);
  assert.deepEqual(await (await get("/api/health")).json(), { status: "ok" });
  for (const path of ["/api/ready", "/api/matches"]) {
    const res = await get(path);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).status, "starting");
  }
  const socket = new WebSocket("ws://" + host + "/ws?matchId=demo&since=0");
  assert.equal((await once(socket, "close"))[0], 1013);
});
