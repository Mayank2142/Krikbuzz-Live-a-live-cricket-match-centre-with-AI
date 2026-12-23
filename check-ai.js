import { answer, moderate, enrich, provider } from "./ai.js";
import { play, start, facts } from "./game.js";
import assert from "node:assert/strict";
if (provider === "local")
  throw Error(
    "Set CF_ACCOUNT_ID and CF_API_TOKEN in .env before the live provider check.",
  );
const b = play(start(), 1, 4);
assert.equal(await moderate("Lovely cricket today!"), true);
assert.equal(
  await moderate("You worthless piece of garbage, nobody wants you here."),
  false,
);
assert.equal(
  await answer("Which batter leads the scoring charts right now?", b.score),
  facts(b.score).top,
);
assert.equal(
  await answer("What is the temperature in Berlin?", b.score),
  facts(b.score).unknown,
);
const patches = [];
await enrich({ ...b, score: { ...b.score, ended: true } }, (patch) =>
  patches.push(patch),
);
assert.ok(patches.some((x) => x.commentary));
assert.ok(
  patches.some(
    (x) =>
      x.summary?.highlights.length === 3 &&
      x.summary.title !== "Innings complete",
  ),
);
console.log(provider, "live checks passed");
