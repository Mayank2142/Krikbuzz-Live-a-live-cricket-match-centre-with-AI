import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { facts } from "../backend/game.js";

const base = new URL(process.env.BASE_URL || "http://localhost:3000");
assert.ok(
  ["https://krikbuzz-live-t0rm.onrender.com", "http://localhost:3000"].includes(
    base.origin,
  ),
);
if (base.protocol === "https:")
  assert.equal(
    process.env.CREATE_TEST_FAN,
    "yes",
    "Set CREATE_TEST_FAN=yes to create one synthetic fan and prediction",
  );
const id = randomUUID();
const fan = {
  name: "Score check " + id.slice(0, 6),
  email: id + "@example.invalid",
  password: randomUUID(),
};
let token;
async function api(path, body, status = 200) {
  const res = await fetch(new URL("/api/" + path, base), {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify(body),
  });
  assert.equal(res.status, status, path + " returned " + res.status);
  if (status === 200) return res.json();
}
const route = "matches/demo/";
assert.equal((await api("ready")).status, "ready");
try {
  const signup = await api("auth/signup", fan);
  token = signup.token;
  assert.equal(signup.user.role, "fan");
  const login = await api("auth/login", fan);
  assert.equal(login.user.id, signup.user.id);
  token = login.token;
  await api(route + "simulate", {}, 403);
  console.log("Fan signup, login and admin restriction passed");
  await api(route + "chat", { text: "idiot" }, 422);
  const top = await api(route + "ask", { question: "Who is the top scorer?" });
  const { balls } = await api(
    route + "balls?since=" + (top.seq - 1) + "&through=" + top.seq,
  );
  assert.equal(top.answer, facts(balls[0].score).top);
  const unsupported = await api(route + "ask", {
    question: "Will India win tomorrow?",
  });
  assert.equal(unsupported.answer, facts(balls[0].score).unknown);
  console.log("Moderation, grounded answer and unsupported question passed");
  let checked = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const [m] = await api("matches");
    const pick = { ...m.next, bucket: "6-10" };
    try {
      await api(route + "predictions", pick);
    } catch (e) {
      if (e.actual === 409) continue;
      throw e;
    }
    await api(route + "predictions", pick, 409);
    for (let i = 0; i < 40; i++) {
      await wait(2000);
      const mine = await api(route + "predictions/me");
      const row = mine.recent.find(
        (x) => x.innings === pick.innings && x.over === pick.over,
      );
      if (!row?.settled) continue;
      if (row.void) break;
      const history = await api(route + "balls?since=" + m.seq);
      const over = history.balls.filter(
        (b) => b.innings === pick.innings && b.over === pick.over,
      );
      assert.equal(over.filter((b) => b.legal).length, 6);
      const total = over.reduce((sum, b) => sum + b.runs, 0);
      assert.equal(row.actual, total);
      assert.equal(row.points, total >= 6 && total <= 10 ? 10 : 3);
      const { leaderboard } = await api(route + "leaderboard");
      assert.ok(
        leaderboard.some((x) => x.name === fan.name && x.points === row.points),
      );
      checked = true;
      console.log(
        "Duplicate rejection, six legal balls, settlement and leaderboard passed",
      );
      break;
    }
    const result = await api(route + "predictions/me");
    if (checked) {
      assert.equal(result.played, 1);
      break;
    }
    assert.ok(
      result.recent.some(
        (p) => p.void && p.innings === pick.innings && p.over === pick.over,
      ),
      "Settlement timed out",
    );
  }
  assert.ok(checked, "No completed prediction verified");
} finally {
  if (token) {
    await api("auth/logout-all", {});
    await api("auth/me", undefined, 401);
  }
}
