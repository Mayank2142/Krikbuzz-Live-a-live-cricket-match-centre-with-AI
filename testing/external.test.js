import test from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../backend/external.js";
const ball = (seq) => ({
  seq,
  time: Date.now(),
  kind: 1,
  runs: 1,
  score: { runs: seq, overs: "1.2", wickets: 1 },
  batter: "A",
  bowler: "B",
  commentary: "Single",
  private: "hidden",
});
test("drop duplicates, normalize order, refuse gaps and strip upstream fields", () => {
  const data = { name: "Fixture", balls: [ball(3), ball(2), ball(2)] };
  const { balls } = normalize(data, 1);
  assert.deepEqual(
    balls.map((x) => x.seq),
    [2, 3],
  );
  assert.ok(!("private" in balls[0]));
  assert.throws(() => normalize({ ...data, balls: [ball(3)] }, 1));
  assert.throws(() =>
    normalize({ ...data, balls: [{ ...ball(2), runs: -1 }] }),
  );
});
