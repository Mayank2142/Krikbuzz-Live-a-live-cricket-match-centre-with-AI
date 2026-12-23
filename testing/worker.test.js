import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryReplSet } from "mongodb-memory-server";

test("a restarted worker reuses only verified matching facts after the provider goes offline", async (t) => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = mongo.getUri("cache");
  for (const key of ["AI_KEY", "CF_ACCOUNT_ID", "CF_API_TOKEN"])
    delete process.env[key];
  const { client, init, balls, jobs, tick } = await import("../database/db.js");
  t.after(async () => {
    await client.close();
    await mongo.stop();
  });
  await init();
  const first = await tick(true, 4);
  await balls.updateOne(
    { seq: first.seq },
    { $set: { commentary: "Rohan hits four!", commentarySource: "ai" } },
  );
  await jobs.deleteOne({ _id: first.seq });
  const { worker } = await import("../backend/worker.js");
  const events = [];
  async function processBall(result) {
    const b = await tick(true, result);
    await worker((patch) => events.push(patch))();
    return balls.findOne({ seq: b.seq });
  }
  const repeat = await processBall(4);
  assert.equal(repeat.commentarySource, "ai-cache");
  assert.equal(repeat.commentary, "Rohan hits four!");
  assert.equal(events[0].seq, repeat.seq);
  assert.equal((await processBall(1)).commentarySource, "ai-template");
  assert.equal((await processBall(4)).commentarySource, "ai-template");
  await processBall(1);
  await balls.updateOne(
    { seq: first.seq },
    { $set: { commentary: "Rohan hits six!" } },
  );
  assert.equal((await processBall(4)).commentarySource, "ai-template");
  assert.equal(events.length, 1);
  assert.equal(await jobs.countDocuments(), 0);

  const earlier = await tick(true, 0);
  await balls.updateOne(
    { seq: earlier.seq },
    {
      $set: {
        commentary: "Dot ball for " + earlier.batter + "!",
        commentarySource: "ai",
      },
    },
  );
  const fresh = await tick(true, 0);

  const processed = [];
  const drain = worker((patch) => processed.push(patch.seq));
  await drain(fresh.seq);
  assert.deepEqual(processed, [fresh.seq]);
  assert.ok(await jobs.findOne({ _id: earlier.seq }));
  await drain();
  assert.equal(
    (await balls.findOne({ seq: earlier.seq })).commentarySource,
    "ai",
  );
  assert.equal(await jobs.countDocuments(), 0);
});
