// One read of final snapshots per completion, shared by simultaneous visitors.
// Historical tables only include completed demo innings, never the current partial score.
import { balls } from "../database/db.js";
import { start } from "./game.js";
let cached;
export async function squads() {
  const last = await balls.findOne(
    { matchId: "demo", "score.ended": true },
    { sort: { seq: -1 }, projection: { seq: 1, innings: 1 } },
  );
  const seq = last?.seq || 0;
  if (cached?.seq === seq) return cached.value;
  const value = aggregate(seq, last?.innings || 0);
  const entry = { seq, value };
  cached = entry;
  try {
    return await value;
  } catch (e) {
    if (cached === entry) cached = null;
    throw e;
  }
}
async function aggregate(seq, innings) {
  const rows = await balls
    .aggregate([
      { $match: { matchId: "demo", "score.ended": true, seq: { $lte: seq } } },
      { $unwind: "$score.batters" },
      { $match: { "score.batters.balls": { $gt: 0 } } },
      {
        $group: {
          _id: { team: "$score.team", name: "$score.batters.name" },
          innings: { $sum: 1 },
          runs: { $sum: "$score.batters.runs" },
          balls: { $sum: "$score.batters.balls" },
          high: { $max: "$score.batters.runs" },
          recentRuns: {
            $sum: {
              $cond: [
                { $gt: ["$innings", innings - 10] },
                "$score.batters.runs",
                0,
              ],
            },
          },
          recentBalls: {
            $sum: {
              $cond: [
                { $gt: ["$innings", innings - 10] },
                "$score.batters.balls",
                0,
              ],
            },
          },
          recentHigh: {
            $max: {
              $cond: [
                { $gt: ["$innings", innings - 10] },
                "$score.batters.runs",
                null,
              ],
            },
          },
          recentInnings: {
            $sum: { $cond: [{ $gt: ["$innings", innings - 10] }, 1, 0] },
          },
        },
      },
    ])
    .toArray();
  return {
    seq,
    innings,
    teams: [1, 2].map((n) => {
      const { team, batters } = start(n);
      return {
        team,
        players: batters.map(({ name }, index) => {
          const row = rows.find(
            (x) => x._id.team === team && x._id.name === name,
          );
          return {
            name,
            role: index >= 6 ? "Bowler" : index < 2 ? "Opener" : "Batter",
            innings: row?.innings || 0,
            runs: row?.runs || 0,
            balls: row?.balls || 0,
            high: row?.high ?? null,
            recent: {
              runs: row?.recentRuns || 0,
              balls: row?.recentBalls || 0,
              high: row?.recentHigh ?? null,
              innings: row?.recentInnings || 0,
            },
          };
        }),
      };
    }),
  };
}
