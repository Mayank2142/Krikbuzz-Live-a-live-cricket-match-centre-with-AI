import { test } from "node:test";
import assert from "node:assert/strict";
import { outcome, verify, firstRound, release } from "../shared/beacon.js";
const signed = {
  round: 35193196,
  signature:
    "a14be16c4491c43c6f8ceed35c2a89d99d6b3132542a704be596c3e92e844c0238978f66a5c086aac52a66a95a15f81a",
};
test("verify Quicknet signature, reject incorrect rounds and altered data", async () => {
  const event = await verify(signed.round, signed);
  assert.ok([0, 1, 2, 3, 4, 6, "W", "Nb", "Wd"].includes(event));
  await assert.rejects(verify(signed.round + 1, signed));
  await assert.rejects(
    verify(signed.round, { ...signed, signature: "a".repeat(96) }),
  );
  await assert.rejects(verify(signed.round, { ...signed, signature: null }));
});
test("no future request, alternate relay, no credentials, cancellation and total failure", async (t) => {
  const now = release(signed.round);
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  const request = async (url, opts) => {
    calls++;
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.referrerPolicy, "no-referrer");
    return { ok: calls > 1, json: async () => signed };
  };
  await assert.rejects(outcome(signed.round + 1, null, request));
  assert.equal(calls, 0);
  assert.equal(
    await outcome(signed.round, null, request),
    await verify(signed.round, signed),
  );
  assert.equal(calls, 2);
  await assert.rejects(
    outcome(signed.round, null, async () => ({ ok: false })),
  );
  await assert.rejects(outcome(signed.round, AbortSignal.abort(), request));
  assert.equal(calls, 2);
  assert.equal(firstRound(now - 3100), signed.round);
  assert.equal(firstRound(now - 3099), signed.round + 1);
});
