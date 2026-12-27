import { test } from "node:test";
import assert from "node:assert/strict";
import { recoveryReader } from "../database/recovery.js";
import { firstRound, release } from "../shared/beacon.js";
test("bounded recovery reads once per released round; no skips or future reads", async () => {
  const start = firstRound(Date.now()) - 12;
  const calls = [];
  const read = async (n) => {
    calls.push(n);
    assert.ok(release(n) <= Date.now());
    await new Promise((r) => setTimeout(r, 35));
    return n;
  };
  for (const mode of ["serial", "window"]) {
    calls.length = 0;
    const f = mode === "serial" ? read : recoveryReader(read);
    const t = performance.now();
    for (let i = 0; i < 10; i++)
      assert.equal(await f(start + i, 110 + i), start + i);
    console.log(mode, Math.round(performance.now() - t), "ms");
    assert.equal(calls.length, 10);
  }
  await assert.rejects(recoveryReader(read)(firstRound(Date.now())));
});
