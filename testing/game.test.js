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
