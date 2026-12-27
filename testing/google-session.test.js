import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { MongoMemoryReplSet } from "mongodb-memory-server";

test("verified Google users get app sessions and cannot claim legacy emails", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(() => mongo.stop());
  process.env.MONGO_URI = mongo.getUri("googleSignInTest");
  process.env.FIREBASE_API_KEY = "fixture";
  process.env.FIREBASE_AUTH_DOMAIN = "demo-krikbuzz.firebaseapp.com";
  const { client, init, users } = await import("../database/db.js");
  const { mountAuth } = await import("../backend/auth.js");
  t.after(() => client.close());
  await init();

  const app = express();
  app.use(express.json());
  mountAuth(app);
  app.use((error, _req, res, _next) =>
    res.status(error.status || 500).json({ error: error.message }),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/auth/";

  const authTime = Math.floor(Date.now() / 1000);
  const record = {
    localId: "verified-google-user",
    displayName: "Google Fan",
    email: "google-fan@example.test",
    emailVerified: true,
    validSince: String(authTime),
    providerUserInfo: [{ providerId: "google.com" }],
  };
  const payload = Buffer.from(
    JSON.stringify({
      aud: "demo-krikbuzz",
      iss: "https://securetoken.google.com/demo-krikbuzz",
      sub: record.localId,
      auth_time: authTime,
      email_verified: true,
      firebase: { sign_in_provider: "google.com" },
    }),
  ).toString("base64url");
  const idToken = "fixture." + payload + ".signature";
  const realFetch = fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(
      url,
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=fixture",
    );
    assert.equal(JSON.parse(options.body).idToken, idToken);
    return Response.json({ users: [record] });
  });
  const login = () =>
    realFetch(base + "google", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, role: "admin" }),
    });
  await users.insertOne({
    email: record.email,
    name: "Legacy user",
    role: "fan",
  });
  assert.equal((await login()).status, 409);
  assert.equal(await users.countDocuments({ firebaseId: record.localId }), 0);

  record.email = "new-fan@example.test";
  const responses = await Promise.all([login(), login()]);
  assert.deepEqual(
    responses.map((response) => response.status),
    [200, 200],
  );
  const [first, second] = await Promise.all(
    responses.map((response) => response.json()),
  );
  assert.equal(first.user.id, second.user.id);
  assert.equal(first.user.role, "fan");
  assert.notEqual(first.token, second.token);
  const me = await realFetch(base + "me", {
    headers: { Authorization: "Bearer " + first.token },
  });
  assert.deepEqual((await me.json()).user, first.user);
});
