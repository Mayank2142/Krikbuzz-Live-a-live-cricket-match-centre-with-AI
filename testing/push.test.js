import test from "node:test";
import assert from "node:assert/strict";
import { validSubscription } from "../backend/push.js";
test("only supported browser push origins with complete keys", () => {
  const keys = {
    auth: Buffer.alloc(16).toString("base64url"),
    p256dh: Buffer.alloc(65).toString("base64url"),
  };
  assert.ok(
    validSubscription({
      endpoint: "https://fcm.googleapis.com/send/test",
      keys,
    }),
  );
  for (const endpoint of [
    "https://localhost",
    "http://fcm.googleapis.com",
    "https://fcm.googleapis.com.example.com",
    "https://fcm.googleapis.com@localhost",
    "https://fcm.googleapis.com:3000",
  ])
    assert.equal(validSubscription({ endpoint, keys }), false);
  assert.equal(validSubscription({}), false);
});
