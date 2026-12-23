import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { publicBall } from "../shared/delivery.js";

test("legacy records and peer data expose only public delivery fields", () => {
  const safe = {
    type: "ball",
    seq: 1,
    result: 0,
    commentary: "Dot",
    summary: ["Test"],
  };
  assert.deepEqual(
    publicBall({
      ...safe,
      reserve: [6],
      nextAt: 1000,
      privatePlan: [4],
      _id: 1,
    }),
    safe,
  );
});

test("restart discards old plans and catches up only through the locked over", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongo.getUri("recovery");
  const { client, init, matches, demo, tick, balls, predict, bets } =
    await import("../database/db.js");
  t.after(async () => {
    await client.close();
    await mongo.stop();
  });
  await init();
  const pick = { innings: 1, over: 1, bucket: "6-10" };
  await predict({ _id: 1, name: "Fan" }, pick);
  await tick(true, "Nb");
  await matches.updateOne(demo, {
    $set: { due: Date.now() - 60000, reserve: ["invalid"] },
  });
  await init();
  await assert.rejects(predict({ _id: 2, name: "Late" }, pick), {
    status: 409,
  });
  const first = await tick();
  assert.equal(first.seq, 2);
  assert.ok(!("reserve" in (await matches.findOne(demo))));
  const concurrent = await Promise.all([tick(false, "Wd"), tick(false, 0)]);
  assert.deepEqual(concurrent.map((b) => b.seq).sort(), [3, 4]);
  let last = concurrent.find((b) => b.seq === 4);
  while (!last.complete) last = await tick(false, 1);
  assert.equal(await tick(), undefined);
  assert.equal(last.over, 1);
  assert.equal((await bets.findOne({ user: 1 })).actual, last.overRuns);
  assert.equal(await balls.countDocuments({ reserve: { $exists: true } }), 0);
  assert.equal(await balls.countDocuments(), last.seq);
  await predict({ _id: 1, name: "Fan" }, { ...pick, over: 2 });
});
