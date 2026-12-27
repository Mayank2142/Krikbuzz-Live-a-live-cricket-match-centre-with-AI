import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { firstRound, release, limitRounds } from "../shared/beacon.js";
import { play } from "../backend/game.js";
test("two writers reconcile a missed over once, pause picks and discard stale reads", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongo.getUri("rejoin");
  const {
    client,
    init,
    matches,
    demo,
    tick,
    advanceTick,
    balls,
    predict,
    bets,
  } = await import("../database/db.js");
  t.after(async () => {
    await client.close();
    await mongo.stop();
  });
  await init();
  const pick = { innings: 1, over: 1, bucket: "6-10" };
  await predict({ _id: 1, name: "Fan" }, pick);
  const anchor = await tick(true, "Nb");
  const round = firstRound(Date.now() - 65000);
  await matches.updateOne(demo, { $set: { due: release(round), round } });
  await assert.rejects(
    predict({ _id: 2, name: "Late" }, { ...pick, over: 2 }),
    { status: 409 },
  );
  await assert.rejects(
    advanceTick(false, async () => {
      throw Error("unreachable");
    }),
  );
  assert.equal(await balls.countDocuments(), 1);
  await assert.rejects(
    tick(false, undefined, { seq: anchor.seq, round: null }),
    { status: 409 },
  );
  assert.equal((await matches.findOne(demo)).seq, anchor.seq);
  const events = ["Wd", "W", 6, 0, 1, 0, 4, "W"];
  let state = anchor;
  for (const [i, event] of events.entries()) {
    const read = async (r) => {
      assert.equal(r, round + i);
      return event;
    };
    const saved = await advanceTick(false, read);
    state = play(state.score, state.seq + 1, event);
    assert.equal(saved.outageRound, round + i);
    assert.deepEqual(saved.score, state.score);
  }
  const bet = await bets.findOne({ user: 1 });
  assert.equal(bet.actual, 13);
  assert.equal(bet.points, 3);
  const read = async () => 0;
  let unblock;
  const waiting = new Promise((resolve) => (unblock = resolve));
  let signal;
  const ready = new Promise((resolve) => (signal = resolve));
  const slow = advanceTick(false, async () => {
    signal();
    await waiting;
    return 6;
  });
  await ready;
  const fast = await advanceTick(true, read);
  unblock();
  assert.equal(await slow, undefined);
  assert.equal(fast.result, 0);
  await matches.updateOne(demo, { $set: { recoveryCount: limitRounds - 1 } });
  const last = await advanceTick(false, read);
  assert.equal(last.recoveryCount, limitRounds);
  assert.ok(last.nextAt > Date.now());
  assert.equal(await advanceTick(false, read), undefined);
  assert.equal(await balls.countDocuments(), last.seq);
});
