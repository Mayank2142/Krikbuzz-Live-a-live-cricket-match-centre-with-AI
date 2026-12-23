import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { start, play, next, buckets } from "../backend/game.js";

test("concurrent predictions lock on a wide and settle exactly once with extras", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongo.getUri("settlement");
  const {
    resultsStore,
    client,
    init,
    balls,
    bets,
    matches,
    demo,
    predict,
    board,
    tick,
    reserve,
    users,
  } = await import("../database/db.js");
  t.after(async () => {
    await client.close();
    await mongo.stop();
  });
  await init();
  const fans = buckets.map((_, i) => ({
    _id: i + 1,
    name: "Fan " + i,
    email: i + "@example.org",
  }));
  await users.insertMany(fans);
  const guesses = buckets.map((bucket) => ({ innings: 1, over: 1, bucket }));
  const race = await Promise.allSettled(
    Array.from({ length: 5 }, () => predict(fans[0], guesses[0])),
  );
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(
    race
      .filter((r) => r.status === "rejected")
      .every((r) => r.reason.code === 11000),
  );
  await Promise.all([1, 2].map((i) => predict(fans[i], guesses[i])));
  // Freeze the start of the over without depending on simulator randomness.
  const wide = play(start(), 1, "Wd");
  await balls.insertOne({ ...wide });
  await matches.updateOne(demo, {
    $set: { seq: 1, score: wide.score, next: wide.next },
  });
  await assert.rejects(predict({ _id: 4, name: "Late" }, guesses[0]), {
    status: 409,
  });
  await predict(fans[0], { ...guesses[0], over: 2 });
  for (let i = 0; i < 60; i++) {
    const b = await tick(true);
    if (b.complete) break;
  }
  const over = await balls.find({ innings: 1, over: 1 }).toArray();
  assert.equal(over.filter((b) => b.legal).length, 6);
  const runs = over.reduce((n, b) => n + b.runs, 0);
  const expected =
    runs <= 5 ? [10, 3, 0] : runs <= 10 ? [3, 10, 3] : [0, 3, 10];
  const rank = await board();
  assert.deepEqual(
    fans.map((f) => rank.find((row) => row.name === f.name).points),
    expected,
  );
  assert.equal(await bets.countDocuments({ settled: true }), 3);
  assert.equal(await bets.countDocuments({ settled: false }), 1);
  await tick(true);
  assert.deepEqual(await board(), rank);
  const concurrent = await Promise.allSettled(
    Array.from({ length: 9 }, () => reserve(fans[0])),
  );
  assert.equal(concurrent.filter((r) => r.status === "fulfilled").length, 5);
  assert.ok(
    concurrent
      .filter((r) => r.status === "rejected")
      .every((r) => r.reason.status === 429),
  );
  await users.updateOne(
    { _id: fans[0]._id },
    { $set: { times: Array(5).fill(Date.now() - 10001) } },
  );
  await reserve(fans[0]);
  const score = start(2, 2);
  await matches.updateOne(demo, { $set: { score, next: next(score) } });
  await predict(fans[0], { ...guesses[0], innings: 2 });
  await tick(true, "Wd");
  await predict(fans[1], { ...guesses[1], innings: 2, over: 2 });
  const win = await tick(true, "Nb");
  assert.equal(win.score.ended, true);
  await init();
  assert.equal((await resultsStore.findOne({ _id: win.seq })).score.runs, 2);
  assert.equal(win.score.legalBalls, 0);
  const { squads } = await import("../backend/squads.js");
  const prior = await squads();
  assert.equal(prior.teams[1].players.length, 11);
  assert.equal(prior.teams[1].players[0].innings, 0);
  const finished = play(start(3), win.seq + 1, 6);
  finished.score.ended = true;
  await balls.insertOne(finished);
  const careers = await squads();
  assert.equal(careers.teams[0].players[0].recent.runs, 6);
  assert.equal(careers.teams[0].players[0].high, 6);
  assert.equal(
    careers.teams[0].players.filter((x) => x.role === "Bowler").length,
    5,
  );
  assert.equal(
    await bets.countDocuments({
      innings: 2,
      void: true,
      settled: true,
      points: 0,
    }),
    2,
  );
});

test("full twenty overs, successful chase and next match have continuous windows", () => {
  let s = start();
  for (let i = 0; i < 120; i++) {
    assert.equal(
      next(s).over,
      i % 6 === 0 ? i / 6 + 1 : i >= 114 ? 1 : Math.floor(i / 6) + 2,
    );
    const b = play(s, i + 1, 1);
    s = b.score;
    assert.equal(s.ended, i === 119);
    assert.equal(s.runs, i + 1);
    assert.equal(s.runRate, 6);
    assert.equal(
      s.batters.reduce((n, x) => n + x.runs, 0),
      s.runs,
    );
  }
  assert.deepEqual(next(s), { innings: 2, over: 1 });
  for (let i = 1; i <= 21; i++) s = play(s, 120 + i, 6).score;
  assert.equal(s.target, 121);
  assert.ok(s.ended);
  assert.deepEqual(next(s), { innings: 3, over: 1 });
  const b = play(s, 142, "Nb");
  assert.equal(b.score.target, null);
  assert.equal(b.score.runs, 1);
  assert.equal(b.score.legalBalls, 0);
});
