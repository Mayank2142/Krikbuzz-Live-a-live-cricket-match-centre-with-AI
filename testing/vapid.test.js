import test from "node:test";
import assert from "node:assert/strict";
import { generateVAPIDKeys } from "web-push";
import { validPair } from "../backend/vapid.js";
test("push identity rejects mistyped, mismatched and invalid settings", () => {
  const a = generateVAPIDKeys(),
    b = generateVAPIDKeys(),
    subject = "https://example.test";
  assert.ok(validPair(a.publicKey, a.privateKey, subject));
  assert.ok(!validPair(a.publicKey, b.privateKey, subject));
  assert.ok(!validPair(a.publicKey, a.privateKey.slice(2), subject));
  assert.ok(!validPair(a.publicKey, a.privateKey, "http://invalid"));
});
