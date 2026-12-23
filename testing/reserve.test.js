import { test } from "node:test";
import assert from "node:assert/strict";
import { play, start } from "../backend/game.js";
import { plan, buffered, maximum, cadence } from "../shared/reserve.js";
import { MongoMemoryReplSet } from "mongodb-memory-server";

test("buffer respects the release clock, free hits, extras, final wicket and chase", () => {
  const first = play(start(), 1, "Nb");
  const events = ["Wd", "W", 6, 0, 0, 1, 4];
  const anchor = {
    ...first,
    nextAt: 10000,
    reserve: plan(first, () => events.shift()),
  };
  assert.equal(anchor.reserve.length, 7);
  assert.deepEqual(buffered(anchor, 9999), []);
  assert.equal(buffered(anchor, 10000).length, 1);
  const rows = buffered(anchor, 10000 + cadence * 10);
  assert.equal(rows.length, 7);
  assert.equal(rows[1].wicket, false);
  assert.ok(rows.at(-1).complete);
  assert.equal(rows.at(-1).score.runs, 13);
  assert.deepEqual(plan(rows.at(-1)), []);
  assert.equal(plan(first, () => "Wd").length, maximum);
  assert.deepEqual(buffered({ ...anchor, reserve: ["invalid"] }, 20000), []);
  assert.deepEqual(
    buffered({ ...anchor, reserve: [...anchor.reserve, 6] }, 1e6),
    rows,
  );
  const chase = play(start(2, 2), 9, 1);
  assert.deepEqual(
    plan(chase, () => "Wd"),
    ["Wd"],
  );
  const nine = play({ ...start(), wickets: 9 }, 15, 0);
  assert.deepEqual(
    plan(nine, () => "W"),
    ["W"],
  );
});
test("committed schedule survives a restart, concurrent ticks and one settlement", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongo.getUri("reserve");
  const { client, init, matches, demo, tick, balls, predict, bets } =
    await import("../database/db.js");
  t.after(async () => {
    await client.close();
    await mongo.stop();
  });
  await init();
  const pick = { innings: 1, over: 1, bucket: "6-10" };
  await predict({ _id: 1, name: "Fan" }, pick);
  const first = await tick(true);
  const future = buffered(first, Infinity);
  assert.ok(future.length);
  assert.equal(await balls.countDocuments(), 1);
  await init();
  await assert.rejects(predict({ _id: 2, name: "Late" }, pick), {
    status: 409,
  });
  // Model elapsed downtime without changing any outcome.
  await matches.updateOne(demo, { $set: { due: Date.now() - 60000 } });
  const attempts = await Promise.all([tick(), tick()]);
  const saved = attempts.filter(Boolean).sort((a, b) => a.seq - b.seq);
  while (saved.length < future.length) saved.push(await tick());
  for (const [i, b] of saved.entries()) {
    assert.equal(b.seq, future[i].seq);
    assert.deepEqual(b.score, future[i].score);
    assert.equal(b.result, future[i].result);
  }
  assert.equal(await balls.countDocuments(), future.length + 1);
  const end = saved.at(-1);
  if (end.complete) {
    assert.equal(end.reserve.length, 0);
    assert.equal(await tick(), undefined);
    const bet = await bets.findOne({ user: 1 });
    assert.ok(bet.settled);
    assert.equal(bet.actual, end.overRuns);
  }
});
