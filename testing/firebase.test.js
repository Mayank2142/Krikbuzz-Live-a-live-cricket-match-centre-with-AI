import test from "node:test";
import assert from "node:assert/strict";
import { firebase } from "../backend/firebase.js";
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
