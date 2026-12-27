import test from "node:test";
import assert from "node:assert/strict";
import { languages } from "../shared/languages.js";
import { answer } from "../backend/ai.js";
import { start, play } from "../backend/game.js";
test("local language questions use the same English score and live batters", async () => {
  const s = play(start(), 1, 1).score;
  for (const [, , batting, score] of languages) {
    assert.match(
      await answer(batting + "?", s),
      /Arjun.*on strike.*Rohan.*1 run/,
    );
    assert.match(await answer(score, s), /India.*1\/0/);
  }
  assert.match(
    await answer("अभी कौन खेल रहा है", { ...s, ended: true }),
    /ended/,
  );
});
