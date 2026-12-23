import { provider, enrich } from "../backend/ai.js";
import { play, start } from "../backend/game.js";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
assert.equal(provider, "Cloudflare Workers AI");
const lines = {};
for (const event of [0, 1, 2, 3, 4, 6, "W", "Wd", "Nb"]) {
  const b = play(start(), 1, event);
  let line;
  await enrich(b, (patch) => (line = patch.commentary));
  assert.ok(line, "Missing valid commentary for " + event);
  lines[event] = line.replaceAll(b.batter, "{batter}");
}
console.log(lines);
await writeFile(
  new URL("../backend/commentary.json", import.meta.url),
  JSON.stringify(lines, null, 2) + "\n",
);
