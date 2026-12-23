import assert from "node:assert/strict";
import test from "node:test";
import { filters, shot } from "../frontend/shots.js";
test("Illustration geometry stays stable through filters and replay", () => {
  const all = [0, 1, 2, 3, 4, 6, "W", "Wd", "Nb"].map((result, i) => ({
    seq: 1200 + i,
    result,
    wicket: result === "W",
    legal: !["Wd", "Nb"].includes(result),
  }));
  assert.deepEqual(
    all.filter(filters.Boundaries).map((x) => x.result),
    [4, 6],
  );
  assert.equal(all.filter(filters.Dots).length, 1);
  assert.equal(all.filter(filters.Wickets).length, 1);
  for (const b of all) {
    const path = shot(b);
    assert.deepEqual(shot({ ...b }), path);
    assert.ok(path.points.flat().every(Number.isFinite));
    assert.ok(path.points.every((p) => p[1] >= 0));
    if (b.result === 6) assert.ok(Math.hypot(...path.points.at(-1)) > 72);
    if (!b.legal || b.wicket || !b.result)
      assert.equal(path.points[0][2], -9.5);
  }
});
