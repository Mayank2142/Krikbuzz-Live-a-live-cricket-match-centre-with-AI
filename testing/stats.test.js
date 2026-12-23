import test from "node:test";
import assert from "node:assert/strict";
import { analyse, compact, situation } from "../shared/stats.js";
import { play, start } from "../backend/game.js";
function simulate(events) {
  let s = start();
  const deliveries = events.map((e, i) => {
    const b = play(s, i + 1, e);
    s = b.score;
    return compact(b);
  });
  return analyse(deliveries);
}
test("bowling, fall of wickets, free hits and partnerships agree", () => {
  const a = simulate(["Wd", "Nb", "W", 4, 6, "W", 1, 2, 0]);
  assert.equal(a.runs, 15);
  assert.equal(a.legal, 7);
  assert.equal(a.overs[0].runs, 15);
  assert.equal(a.overs[0].wickets, 1);
  assert.equal(a.falls[0].at, "0.4");
  assert.equal(a.falls[0].standRuns, 12);
  assert.equal(a.partnership, 3);
  assert.equal(a.partnershipBalls, 3);
  assert.equal(a.dots, 2);
  assert.equal(a.wides, 1);
  assert.equal(a.noBalls, 1);
  assert.equal(a.fours, 1);
  assert.equal(a.sixes, 1);
  assert.equal(a.bowling.length, 2);
  assert.equal(a.bowling[0].runs, 15);
});
test("rotation limits bowlers to four overs and counts completed maidens", () => {
  const a = simulate(Array(120).fill(0));
  assert.equal(a.bowling.length, 5);
  for (const p of a.bowling) {
    assert.equal(p.balls, 24);
    assert.equal(p.maidens, 4);
  }
});
test("chases distinguish ties, overshoots, singular margins and last-ball wins", () => {
  const s = { ...start(2, 121), legalBalls: 120, ended: true };
  assert.equal(situation({ ...s, runs: 120 }), "Match tied");
  assert.equal(situation({ ...s, runs: 119 }), "India won by 1 run");
  assert.equal(
    situation({ ...s, runs: 124, wickets: 9 }),
    "Australia won by 1 wicket",
  );
  assert.match(
    situation({ ...s, runs: 120, legalBalls: 119, ended: false }),
    /Required rate 6.00/,
  );
});

test("first innings, margin and legacy bowling data", () => {
  assert.equal(situation(start()), "120 balls remaining");
  assert.match(situation({ ...start(), ended: true, runs: 98 }), /99/);
  assert.equal(
    situation({ ...start(2, 120), ended: true, runs: 120 }),
    "Australia won by 10 wickets",
  );
  assert.equal(
    situation({ ...start(2, 120), ended: true, runs: 100 }),
    "India won by 19 runs",
  );
  const old = play(start(), 1, 2);
  delete old.bowler;
  assert.equal(analyse([old]).bowling.length, 0);
});
