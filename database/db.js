import { recover } from "./recovery.js";
import { randomInt } from "node:crypto";
import { firstRound, release, limitRounds } from "../shared/beacon.js";
const cadence = 2300;
import { MongoClient } from "mongodb";
import { play, start, next, points, buckets } from "../backend/game.js";
export const client = new MongoClient(
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/krikbuzz?replicaSet=rs0",
  { serverSelectionTimeoutMS: 5000 },
);
const db = client.db();
export const [matches, balls, bets, users, sessions, chat] = [
  "matches",
  "balls",
  "predictions",
  "users",
  "sessions",
  "chat",
].map((k) => db.collection(k));
export const resultsStore = db.collection("matchResults");
export const jobs = db.collection("aiJobs");
export const demo = { _id: "demo" };
export function check(ok, status, message) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export async function init() {
  await Promise.all([
    db
      .collection("usageCounters")
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    db.collection("reports").createIndex({ status: 1, created: 1 }),
    db.collection("moderationActions").createIndex({ time: -1 }),
    resultsStore.createIndex({ innings: -1 }, { unique: true }),
    balls.createIndex(
      { matchId: 1, result: 1, batter: 1 },
      { partialFilterExpression: { commentarySource: "ai" } },
    ),
    jobs.createIndex({ due: 1 }),
    sessions.createIndex({ user: 1, expires: -1 }),
    users.createIndex({ email: 1 }, { unique: true }),
    users.createIndex(
      { firebaseId: 1 },
      {
        unique: true,
        partialFilterExpression: { firebaseId: { $type: "string" } },
      },
    ),
    sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    balls.createIndex({ matchId: 1, innings: 1, seq: 1 }),
    balls.createIndex(
      { matchId: 1, seq: -1 },
      { partialFilterExpression: { "score.ended": true } },
    ),
    balls.createIndex({ matchId: 1, seq: 1 }, { unique: true }),
    bets.createIndex({ matchId: 1, user: 1, innings: -1, over: -1 }),
    bets.createIndex(
      { matchId: 1, innings: 1, over: 1, user: 1 },
      { unique: true },
    ),
    db
      .collection("reports")
      .createIndex({ message: 1, reporter: 1 }, { unique: true }),
    chat.createIndex(
      { author: 1, clientId: 1 },
      {
        unique: true,
        partialFilterExpression: { clientId: { $exists: true } },
      },
    ),
    chat.createIndex({ matchId: 1, time: -1, _id: -1 }),
    balls.createIndex(
      { matchId: 1, seq: -1, innings: 1 },
      { partialFilterExpression: { summary: { $exists: true } } },
    ),
  ]);
  await backfillResults();
  await matches.updateOne(
    demo,
    {
      $setOnInsert: {
        seq: 0,
        score: start(),
        due: 0,
        next: { innings: 1, over: 1 },
      },
    },
    { upsert: true },
  );
}
const atomic = (fn) =>
  client.withSession((session) =>
    session.withTransaction(() => fn({ session }), {
      writeConcern: { w: "majority" },
    }),
  );
// Read the signed round before opening a transaction. A concurrent commit
// invalidates the read, so an event can never be applied to a later slot.
export async function advanceTick(force = false, read = recover) {
  const m = await matches.findOne(demo, {
    projection: { seq: 1, due: 1, round: 1, recoveryCount: 1 },
  });
  if (!m || (!force && Date.now() < m.due)) return;
  const recovery = m.round && release(m.round) <= Date.now();
  const event = recovery
    ? await read(m.round, m.recoveryCount || 0)
    : undefined;
  if (recovery) check(event != null, 503, "Missing signed delivery");
  const ball = await tick(force, event, {
    seq: m.seq,
    round: recovery ? m.round : null,
  });
  if (force) check(ball, 409, "Delivery already advanced. Retry.");
  return ball;
}
export async function tick(force = false, event, guard) {
  return atomic(async (opts) => {
    const m = await matches.findOneAndUpdate(
      {
        ...demo,
        ...(guard ? { seq: guard.seq } : {}),
        ...(force ? {} : { due: { $lte: Date.now() } }),
      },
      { $inc: { seq: 1, version: 1 } },
      opts,
    );
    if (!m) return;
    // Never draw a normal ball after its emergency round became public.
    check(
      !(guard && m.round && release(m.round) <= Date.now() && !guard.round),
      409,
      "Delivery switched to recovery. Retry.",
    );
    const b = play(
      m.score,
      m.seq + 1,
      event ??
        [0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6, "W", "Wd", "Nb"][randomInt(14)],
    );
    let nextAt = b.time + cadence;
    let round = firstRound(b.time);
    if (guard?.round) {
      b.outageRound = guard.round;
      b.recoveryCount = (m.recoveryCount || 0) + 1;
      if (b.recoveryCount < limitRounds && release(guard.round + 1) <= b.time) {
        round = guard.round + 1;
        nextAt = release(round);
      }
    } else if (!guard && !force && m.inOver && !b.complete && !b.score.ended) {
      nextAt = m.due + cadence;
    }
    await balls.insertOne({ ...b }, opts);
    if (b.score.ended && b.innings % 2 === 0)
      await resultsStore.insertOne(
        { _id: b.seq, seq: b.seq, innings: b.innings, score: b.score },
        opts,
      );
    await jobs.insertOne({ _id: b.seq, due: Date.now(), attempt: 0 }, opts);
    await matches.updateOne(
      demo,
      {
        $set: {
          score: b.score,
          next: b.next,
          due: nextAt,
          round: guard ? round : null,
          recoveryCount:
            guard?.round && round === guard.round + 1 ? b.recoveryCount : 0,
          inOver: !b.complete && !b.score.ended,
        },
        $unset: { reserve: "" },
      },
      opts,
    );
    const key = { matchId: "demo", innings: b.innings };
    if (b.complete)
      for (const bucket of buckets)
        await bets.updateMany(
          { ...key, over: b.over, bucket },
          {
            $set: {
              actual: b.overRuns,
              points: points(bucket, b.overRuns),
              settled: true,
            },
          },
          opts,
        );
    if (b.score.ended)
      await bets.updateMany(
        { ...key, settled: false },
        { $set: { void: true, settled: true } },
        opts,
      );
    return { ...b, nextAt };
  });
}
export function predict(user, { innings, over, bucket }) {
  check(
    Number.isInteger(innings) &&
      Number.isInteger(over) &&
      buckets.includes(bucket),
    400,
    "Invalid prediction",
  );
  return atomic(async (opts) => {
    const m = await matches.findOneAndUpdate(
      demo,
      { $inc: { version: 1 } },
      opts,
    );
    check(
      !m.round || Date.now() < m.due,
      409,
      "Waiting for the current delivery.",
    );
    const target = m.seq ? next(m.score) : m.next;
    check(
      innings === target.innings && over === target.over,
      409,
      "Prediction window closed. Try the next over.",
    );
    const bet = {
      matchId: "demo",
      user: user._id,
      name: user.name,
      innings,
      over,
      bucket,
      points: 0,
      settled: false,
    };
    await bets.insertOne(bet, opts);
    return bet;
  });
}
export async function myPredictions(user) {
  const [result] = await bets
    .aggregate([
      { $match: { matchId: "demo", user } },
      { $sort: { innings: -1, over: -1 } },
      {
        $facet: {
          recent: [
            { $limit: 12 },
            {
              $project: {
                _id: 0,
                innings: 1,
                over: 1,
                bucket: 1,
                actual: 1,
                points: 1,
                settled: 1,
                void: 1,
              },
            },
          ],
          totals: [
            { $match: { settled: true, void: { $ne: true } } },
            {
              $group: {
                _id: null,
                played: { $sum: 1 },
                points: { $sum: "$points" },
                exact: { $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] } },
              },
            },
          ],
        },
      },
    ])
    .toArray();
  const { played = 0, points = 0, exact = 0 } = result.totals[0] || {};
  return { played, points, exact, recent: result.recent };
}
export function board(scope = {}) {
  return bets
    .aggregate([
      { $match: { matchId: "demo", ...scope, void: { $ne: true } } },
      {
        $group: {
          _id: "$user",
          name: { $first: "$name" },
          points: { $sum: "$points" },
        },
      },
      { $sort: { points: -1, _id: 1 } },
      { $limit: 100 },
      { $project: { _id: 0, name: 1, points: 1 } },
    ])
    .toArray();
}
export async function reserve(user) {
  const now = Date.now();
  const result = await users.updateOne(
    {
      _id: user._id,
      $expr: {
        $lt: [
          {
            $size: {
              $filter: {
                input: { $ifNull: ["$times", []] },
                as: "t",
                cond: { $gt: ["$$t", now - 10000] },
              },
            },
          },
          5,
        ],
      },
    },
    { $push: { times: { $each: [now], $slice: -5 } } },
  );
  check(
    result.modifiedCount,
    429,
    "Five messages per ten seconds. Try again shortly.",
  );
}

export function deliveriesThrough(innings, seq) {
  return balls
    .find(
      { matchId: "demo", innings, seq: { $lte: seq } },
      {
        projection: {
          _id: 0,
          seq: 1,
          innings: 1,
          over: 1,
          batter: 1,
          bowler: 1,
          wicket: 1,
          legal: 1,
          result: 1,
          runs: 1,
        },
      },
    )
    .sort({ seq: 1 })
    .toArray();
}

export async function backfillResults() {
  const migrations = db.collection("schemaMigrations"),
    _id = "results-v1";
  if (await migrations.findOne({ _id })) return;
  for await (const b of balls
    .find(
      { matchId: "demo", "score.ended": true, innings: { $mod: [2, 0] } },
      { projection: { _id: 0, seq: 1, innings: 1, score: 1, summary: 1 } },
    )
    .sort({ seq: -1 })) {
    await resultsStore.updateOne(
      { _id: b.seq },
      { $setOnInsert: b },
      { upsert: true },
    );
  }
  await migrations.updateOne(
    { _id },
    { $setOnInsert: { time: new Date() } },
    { upsert: true },
  );
}
