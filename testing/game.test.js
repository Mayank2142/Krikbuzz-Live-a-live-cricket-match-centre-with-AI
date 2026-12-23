import { test } from "node:test";
import assert from "node:assert/strict";
import { play, start, next, points } from "../backend/game.js";
test("extras, free hits, strike and locking", () => {
  let s = start();
  for (let i = 1; i <= 6; i++) s = play(s, i, 1).score;
  assert.equal(s.overs, "1.0");
  assert.equal(s.strike, 1);
  assert.equal(next(s).over, 2);
  for (const event of ["Nb", "Wd"]) s = play(s, 7, event).score;
  assert.equal(s.legalBalls, 6);
  assert.equal(next(s).over, 3);
  s = play(s, 9, "W").score;
  assert.equal(s.wickets, 0);
  assert.equal(s.runs, 8);
  assert.equal(s.runRate, 6.86);
  assert.equal(play(s, 10, "W").score.wickets, 1);
});
test("all out, chase and restart", () => {
  let s = start();
  for (let i = 1; i <= 10; i++) s = play(s, i, "W").score;
  assert.ok(s.ended);
  s = play(s, 11, "Wd").score;
  assert.ok(s.ended);
  assert.equal(s.target, 1);
  assert.equal(play(s, 12, 4).score.innings, 3);
});
test("prediction cutoffs", () => {
  assert.deepEqual(
    [0, 5, 6, 10, 11].map((r) => points("0-5", r)),
    [10, 10, 3, 3, 0],
  );
  assert.equal(points("11+", 11), 10);
});

test("generated legal sequences reconcile totals across repeated games", () => {
  let seed = 24,
    s = start(),
    seq = 0;
  for (let i = 0; i < 5000; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const result = [0, 1, 2, 3, 4, 6, "W", "Wd", "Nb"][seed % 9];
    const b = play(s, ++seq, result);
    const base = s.ended ? start() : s;
    assert.equal(b.score.runs, base.runs + b.runs);
    assert.equal(b.score.legalBalls, base.legalBalls + Number(b.legal));
    assert.equal(
      b.score.batters.reduce((n, p) => n + p.balls, 0),
      b.score.legalBalls,
    );
    assert.equal(b.score.wickets, b.score.batters.filter((p) => p.out).length);
    if (!b.score.ended)
      assert.equal(b.score.batters[b.score.strike].out, false);
    s = b.score;
  }
  assert.throws(() => play(s, seq, 5));
  assert.throws(() => play(s, -1, "W"));
});
