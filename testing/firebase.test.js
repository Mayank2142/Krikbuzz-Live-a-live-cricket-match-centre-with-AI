import test from "node:test";
import assert from "node:assert/strict";
import { firebase, googleIdentity } from "../backend/firebase.js";
test("Firebase identity binding, reset privacy and provider failure", async (t) => {
  const key = process.env.FIREBASE_API_KEY;
  t.after(() => {
    if (key) process.env.FIREBASE_API_KEY = key;
    else delete process.env.FIREBASE_API_KEY;
  });
  process.env.FIREBASE_API_KEY = "mock";
  const email = "test@example.org";
  const reply = (data) => async () =>
    Response.json(data, { status: data.error ? 400 : 200 });
  for (const method of ["signUp", "signInWithPassword"]) {
    assert.deepEqual(
      await firebase(method, email, "example123", async (url) =>
        Response.json(
          url.includes(":lookup")
            ? { users: [{ localId: "abc", email, passwordUpdatedAt: 123 }] }
            : { localId: "abc", email, idToken: "mock" },
        ),
      ),
      { firebaseId: "abc", passwordVersion: 123 },
    );
    await assert.rejects(
      firebase(
        method,
        email,
        "example123",
        reply({ localId: "abc", email: "other@example.org" }),
      ),
      { status: 401 },
    );
  }
  await firebase("sendOobCode", email, null, async (url, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      requestType: "PASSWORD_RESET",
      email,
    });
    return reply({ error: { message: "EMAIL_NOT_FOUND" } })();
  });
  await assert.rejects(
    firebase(
      "signInWithPassword",
      email,
      "bad",
      reply({ error: { message: "INVALID_LOGIN_CREDENTIALS" } }),
    ),
    { status: 401 },
  );
  await assert.rejects(
    firebase("signUp", email, "secret", async () => {
      throw Error();
    }),
    { status: 503 },
  );
});

test("Google exchange verifies a fresh token and a verified linked account", async (t) => {
  const key = process.env.FIREBASE_API_KEY;
  const domain = process.env.FIREBASE_AUTH_DOMAIN;
  t.after(() => {
    if (key === undefined) delete process.env.FIREBASE_API_KEY;
    else process.env.FIREBASE_API_KEY = key;
    if (domain === undefined) delete process.env.FIREBASE_AUTH_DOMAIN;
    else process.env.FIREBASE_AUTH_DOMAIN = domain;
  });
  process.env.FIREBASE_API_KEY = "fixture";
  process.env.FIREBASE_AUTH_DOMAIN = "demo-krikbuzz.firebaseapp.com";
  const authTime = Math.floor(Date.now() / 1000);
  const claims = {
    sub: "uid-fixture",
    aud: "demo-krikbuzz",
    iss: "https://securetoken.google.com/demo-krikbuzz",
    auth_time: authTime,
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  };
  const token = (payload = claims) =>
    "stub." +
    Buffer.from(JSON.stringify(payload)).toString("base64url") +
    ".stub";
  const user = {
    localId: claims.sub,
    email: "Fan@example.org",
    displayName: "Fan",
    emailVerified: true,
    validSince: String(authTime),
    providerUserInfo: [{ providerId: "google.com" }],
  };
  const request = async (url, init) => {
    assert.match(url, /accounts:lookup\?key=fixture$/);
    assert.equal(JSON.parse(init.body).idToken, token());
    return Response.json({ users: [user] });
  };
  assert.deepEqual(await googleIdentity(token(), request), {
    firebaseId: claims.sub,
    email: "fan@example.org",
    name: "Fan",
    passwordVersion: authTime * 1000,
  });
  const unexpected = async () =>
    assert.fail("Untrusted claims must be rejected before lookup");
  for (const override of [
    { aud: "wrong-project" },
    { auth_time: authTime - 400 },
    { email_verified: false },
    { firebase: { sign_in_provider: "password" } },
  ]) {
    await assert.rejects(
      googleIdentity(token({ ...claims, ...override }), unexpected),
      { status: 401 },
    );
  }
  await assert.rejects(
    googleIdentity(token(), async () => new Response(null, { status: 400 })),
    { status: 401 },
  );
  user.validSince = String(authTime + 1);
  await assert.rejects(googleIdentity(token(), request), { status: 401 });
});
