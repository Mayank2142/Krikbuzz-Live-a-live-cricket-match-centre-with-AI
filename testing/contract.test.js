import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient } from "mongodb";
import { spawn } from "node:child_process";
import { once } from "node:events";
import WebSocket from "ws";
import { setTimeout as sleep } from "node:timers/promises";
test(
  "isolated replica set, contract, fan-out and replay",
  { timeout: 60000 },
  async (t) => {
    const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    const uri = mongo.getUri("contract"),
      db = new MongoClient(uri);
    const server = spawn(process.execPath, ["backend/server.js"], {
      env: {
        ...process.env,
        MONGO_URI: uri,
        AI_KEY: "",
        CF_ACCOUNT_ID: "",
        CF_API_TOKEN: "",
        REDIS_URL: "",
        PORT: "0",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    function checkWire(row) {
      for (const key of ["reserve", "nextAt", "privatePlan", "_id"])
        assert.ok(!Object.hasOwn(row, key), key);
    }
    const sockets = [];
    t.after(async () => {
      sockets.forEach((s) => s.terminate());
      server.kill();
      await db.close();
      await mongo.stop();
    });
    const [out] = await once(server.stdout, "data", {
      signal: AbortSignal.timeout(15000),
    });
    const host = "127.0.0.1:" + String(out).trim().split(" ").pop();
    const match = "matches/demo/";
    let token = "";
    async function api(path, data, status = 200) {
      const r = await fetch("http://" + host + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(data),
      });
      const body = await r.json();
      assert.equal(r.status, status, JSON.stringify(body));
      return body;
    }
    assert.equal((await api("health")).status, "ok");
    await api(match + "chat", { text: "hello" }, 401);
    await api(match + "predictions/me", undefined, 401);
    for (const query of [
      "since=",
      "since=-1",
      "since=1.1",
      "since=0&since=1",
      "through=1e2",
      "since=9007199254740992",
    ])
      await api(match + "balls?" + query, undefined, 400);
    const response = await fetch("http://" + host + "/api/" + match + "balls");
    assert.match(response.headers.get("content-type"), /application\/json/);
    await response.json();
    for (const suffix of [
      "&since=0&since=1",
      "&since=",
      "&matchId=other",
      "&since=-1",
    ]) {
      const invalid = new WebSocket(
        "ws://" + host + "/ws?matchId=demo" + suffix,
      );
      sockets.push(invalid);
      const [code] = await once(invalid, "close", {
        signal: AbortSignal.timeout(2500),
      });
      assert.equal(code, 1008);
    }
    const foreign = new WebSocket("ws://" + host + "/ws?matchId=demo", {
      origin: "https://foreign.invalid",
    });
    assert.equal((await once(foreign, "close"))[0], 1008);
    const account = {
      name: "Test",
      email: "fan@example.org",
      password: "Secure-Test42",
      role: "admin",
    };
    assert.equal((await api("auth/signup", account)).user.role, "fan");
    token = (await api("auth/login", account)).token;
    assert.equal((await api("auth/me")).user.role, "fan");
    const sessions = (await api("auth/sessions")).sessions;
    assert.equal(sessions.length, 2);
    assert.equal(sessions.filter((x) => x.current).length, 1);
    assert.ok(!JSON.stringify(sessions).includes(token));
    await api("auth/logout-all", {});
    await api("auth/me", undefined, 401);
    token = (await api("auth/login", account)).token;
    await api("auth/signup", { ...account, name: "\u200b" }, 400);
    await api(match + "simulate", {}, 403);
    await api(match + "ask", { question: "who is the top scorer?" }).then((x) =>
      assert.ok(x.answer),
    );
    assert.match(
      (await api(match + "ask", { question: "weather tomorrow?" })).answer,
      /only/,
    );
    await api(match + "chat", { text: "\u200B\u200F\u2060" }, 400);
    await api(match + "chat", { text: "you i\u200Bdiot" }, 422);
    const payload = { text: "great game", clientId: "abcdefgh" };
    const posted = await api(match + "chat", payload);
    assert.equal((await api(match + "chat", payload))._id, posted._id);
    await api(match + "chat/" + posted._id + "/report", {});
    await api("admin/overview", undefined, 403);
    await api("admin/reports", undefined, 403);
    for (let i = 0; i < 3; i++)
      await api(match + "chat", { text: "great game" });
    await api(match + "chat", { text: "sixth" }, 429);
    const [m] = await api("matches");
    await api(match + "innings/0", undefined, 400);
    await api(match + "innings/99999", undefined, 404);
    const archive = await api(match + "innings/" + m.score.innings);
    assert.equal(archive.deliveries.at(-1).seq, archive.seq);
    assert.equal(
      archive.deliveries.reduce((sum, x) => sum + x.runs, 0),
      archive.score.runs,
    );
    assert.ok(Array.isArray((await api(match + "history")).innings));
    const answer = await api(match + "ask", {
      question: "Current partnership?",
    });
    assert.match(answer.answer, /partnership/);
    assert.ok(answer.seq >= m.seq);
    assert.ok((await api(match + "stats")).stats.legal >= 0);
    assert.deepEqual((await api(match + "results")).results, []);
    await api(match + "results?before=-1", undefined, 400);
    await api(match + "ask", { innings: 500, question: "Score?" }, 404);
    const bet = { ...m.next, bucket: "6-10" };
    await api(match + "predictions", { ...bet, bucket: "bad" }, 400);
    await api(match + "predictions", bet);
    await api(match + "predictions", bet, 409);
    const personal = () => api(match + "predictions/me");
    const first = (await personal()).recent[0];
    assert.equal(first.bucket, bet.bucket);
    assert.equal(first.user, undefined);
    const original = token;
    token = (
      await api("auth/signup", { ...account, email: "other@example.org" })
    ).token;
    assert.deepEqual((await personal()).recent, []);
    token = original;
    const connect = (since) => {
      const ws = new WebSocket(
        "ws://" + host + "/ws?matchId=demo&since=" + since,
      );
      sockets.push(ws);
      ws.received = [];
      ws.on("message", (msg) => {
        const b = JSON.parse(msg);
        if (["ball", "update"].includes(b.type)) checkWire(b);
        if (b.type === "ball")
          ws.received.push({ seq: b.seq, ms: Date.now() - b.time });
      });
      return ws;
    };
    const clients = Array.from({ length: 50 }, () => connect(m.seq));
    await Promise.all(clients.map((w) => once(w, "open")));
    for (
      let i = 0;
      i < 100 && !clients.every((w) => w.received.length >= 3);
      i++
    )
      await sleep(100);
    const expected = [1, 2, 3].map((i) => m.seq + i);
    for (const w of clients)
      assert.deepEqual(
        w.received.slice(0, 3).map((x) => x.seq),
        expected,
      );
    const max = Math.max(
      ...clients.flatMap((w) => w.received.map((x) => x.ms)),
    );
    console.log("50 clients, max local delay (ms)", max);
    assert.ok(max < 1000);
    clients[0].terminate();
    await db
      .db()
      .collection("users")
      .updateOne({ email: account.email }, { $set: { role: "admin" } });
    const metrics = await api("admin/overview");
    assert.ok(metrics.clients >= 49);
    assert.equal(metrics.ai.provider, "local");
    const [report] = (await api("admin/reports")).reports;
    await api("admin/reports/" + report._id + "/resolve", { action: "hide" });
    assert.ok(
      !(await api(match + "chat")).messages.some((x) => x._id === posted._id),
    );
    for (let i = 0; i < 3; i++) checkWire(await api(match + "simulate", {}));
    // Simulate pre-upgrade documents in both HTTP and socket replay windows.
    const legacy = await db
      .db()
      .collection("balls")
      .updateMany(
        { seq: { $gt: m.seq, $lte: m.seq + 6 } },
        { $set: { reserve: [6, 4], nextAt: 100, privatePlan: [0] } },
      );
    assert.equal(legacy.matchedCount, 6);
    const replay = connect(m.seq + 3);
    await once(replay, "open");
    await sleep(300);
    assert.deepEqual(
      replay.received.slice(0, 3).map((x) => x.seq),
      [4, 5, 6].map((i) => m.seq + i),
    );
    const bounded = await api(
      match + "balls?since=" + m.seq + "&through=" + (m.seq + 2),
    );
    bounded.balls.forEach(checkWire);
    assert.deepEqual(
      bounded.balls.map((b) => b.seq),
      [m.seq + 1, m.seq + 2],
    );
    const { balls } = await api(match + "balls?since=" + m.seq);
    balls.forEach(checkWire);
    assert.deepEqual(
      balls.map((x) => x.seq),
      balls.map((_, i) => m.seq + i + 1),
    );
    for (let i = 0; i < 30; i++) {
      const p = await db.db().collection("predictions").findOne();
      if (p.settled) {
        const overBalls = await db
          .db()
          .collection("balls")
          .find({ innings: bet.innings, over: bet.over })
          .toArray();
        assert.equal(overBalls.filter((x) => x.legal).length, 6);
        const total = overBalls.reduce((a, x) => a + x.runs, 0);
        const stats = await api(match + "leaderboard/me");
        assert.equal(stats.rank, 1);
        assert.equal(stats.streak, Number(p.points === 10));
        assert.equal(
          (await api(match + "leaderboard?scope=game")).leaderboard[0].points,
          p.points,
        );
        const mine = await personal();
        assert.equal(mine.played, 1);
        assert.equal(mine.points, p.points);
        assert.equal(mine.recent[0].actual, total);
        assert.equal(p.points, total >= 6 && total <= 10 ? 10 : 3);
        assert.equal(
          (await api(match + "leaderboard")).leaderboard[0].points,
          p.points,
        );
        return;
      }
      await api(match + "simulate", {});
    }
    assert.fail("prediction not settled");
  },
);
