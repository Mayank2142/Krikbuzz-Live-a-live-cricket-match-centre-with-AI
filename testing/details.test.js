import test from "node:test";
import assert from "node:assert/strict";
import { start, play, facts } from "../backend/game.js";
import { answer } from "../backend/ai.js";
test("recorded stats respect illegal balls, completed overs, partnerships and dismissals", async () => {
  const deliveries = [];
  let s = start();
  for (const event of [4, "Wd", 6, 0, "W", 1, 0, "Nb", 6]) {
    const b = play(s, deliveries.length + 1, event);
    deliveries.push(b);
    s = b.score;
  }
  const ask = (q) => answer(q, s, async () => deliveries);
  for (const [q, re] of [
    ["How many runs did Rohan score?", /Rohan .*10 runs off 4 balls.*out/],
    ["What’s the current partnership?", /8 runs off 3/],
    ["Runs in the last completed over?", /Over 1 .*12 runs, 1 wicket/],
    ["Runs in over 2?", /7 runs, 0 wickets in 1 legal/],
    ["Over 3?", /No recorded/],
    ["How many boundaries?", /3 boundaries .*1 four and 2 sixes/],
    ["Extras?", /2 extras .*1 wide and 1 no-ball/],
    ["Who has hit the most sixes?", /Rohan/],
    ["Who has taken the most wickets?", /Ben/],
    ["Highest partnership?", /11 runs/],
    ["Which was the most expensive over?", /Over 1/],
    ["Last wicket?", /Rohan fell at 11\/1/],
    ["Powerplay score?", /19\/1/],
    ["Who is on strike?", /Dev on strike/],
  ])
    assert.match(await ask(q), re, q);
  assert.equal(await ask("Kohli's score?"), facts(s).unknown);
  assert.equal(await answer("Extras?", s, () => []), facts(s).unknown);
  assert.match(
    await answer("Required rate?", start(2, 121)),
    /Need 121 off 120/,
  );
});
