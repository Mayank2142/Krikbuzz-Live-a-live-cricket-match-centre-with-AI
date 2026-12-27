// Run with a disposable auth emulator only. No requests go to production.
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import assert from "node:assert/strict";
const emulator = "http://127.0.0.1:19099";
const project = "demo-krikbuzz";
const codes = emulator + "/emulator/v1/projects/" + project + "/oobCodes";
assert.ok((await fetch(codes)).ok);
process.env.FIREBASE_API_KEY = "demo-key";
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mongo.getUri("auth");
const { client, init, users } = await import("../database/db.js");
const { mountAuth } = await import("../backend/auth.js");
const app = express();
app.use(express.json());
mountAuth(app);
app.use((e, req, res, next) =>
  res.status(e.status || 500).json({ error: e.message }),
);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const realFetch = globalThis.fetch;
const prefix = "https://identitytoolkit.googleapis.com/";
const local = emulator + "/identitytoolkit.googleapis.com/";
globalThis.fetch = (url, opts) => {
  if (!url.startsWith(prefix)) throw Error("Unexpected provider endpoint");
  return realFetch(local + url.slice(prefix.length), opts);
};
try {
  await init();
  const api = async (path, body, status = 200, token = "") => {
    const r = await realFetch(
      "http://127.0.0.1:" + server.address().port + "/api/auth/" + path,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
      },
    );
    const data = await r.json();
    assert.equal(
      r.status,
      status,
      path + " returned " + r.status + " " + (data.error || ""),
    );
    return data;
  };
  const email = randomUUID() + "@example.test",
    password = "Safe-demo-1234!",
    newPassword = "Changed-555!";
  const account = { email, password, name: "Test", role: "admin" };
  const first = await api("signup", account);
  assert.equal(first.user.role, "fan");
  const stored = await users.findOne({ email });
  assert.ok(
    stored.firebaseId && !stored.hash && !stored.password && !stored.idToken,
  );
  await api("signup", account, 409);
  await api("login", { email, password: "invalid-pass" }, 401);
  await api("login", account);
  await api("forgot", { email: "bad" }, 400);
  assert.deepEqual(
    await api("forgot", { email: "missing-" + email }),
    await api("forgot", { email }),
  );
  const row = (await (await realFetch(codes)).json()).oobCodes.find(
    (x) => x.email === email,
  );
  assert.ok(row?.oobCode);
  const reset = async (oobCode) =>
    (
      await realFetch(local + "v1/accounts:resetPassword?key=demo-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oobCode, newPassword }),
      })
    ).status;
  assert.equal(await reset("invalid"), 400);
  assert.equal(await reset(row.oobCode), 200);
  assert.equal(await reset(row.oobCode), 400);
  await api("login", account, 401);
  const fresh = await api("login", { email, password: newPassword });
  await api("me", undefined, 401, first.token);
  await api("me", undefined, 200, fresh.token);
  for (let i = 0; i < 3; i++) await api("forgot", { email });
  await api("forgot", { email }, 429);
  console.log(
    "Emulator signup, duplicate, roles, wrong password, reset privacy, code reuse, session rotation and reset throttling passed",
  );
} finally {
  globalThis.fetch = realFetch;
  server.close();
  await client.close();
  await mongo.stop();
}
