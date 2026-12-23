import {
  balls,
  matches,
  demo,
  deliveriesThrough,
  check,
} from "../database/db.js";
import { analyse, situation } from "../shared/stats.js";
export async function results(before = Number.MAX_SAFE_INTEGER) {
  return balls
    .find(
      {
        matchId: "demo",
        "score.ended": true,
        innings: { $mod: [2, 0], $lt: before },
      },
      { projection: { _id: 0, innings: 1, score: 1, summary: 1, seq: 1 } },
    )
    .sort({ seq: -1 })
    .limit(12)
    .map((b) => ({
      game: b.innings / 2,
      innings: b.innings,
      seq: b.seq,
      first: b.score.target - 1,
      second: b.score.runs,
      wickets: b.score.wickets,
      result: situation(b.score),
      summary: b.summary,
    }))
    .toArray();
}
export function statsRoutes(api) {
  api.get("/results", async (req, res) => {
    const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER);
    check(Number.isSafeInteger(before) && before > 0, 400, "Invalid innings");
    res.json({ results: await results(before) });
  });
  api.get("/stats", async (req, res) => {
    const { seq, score } = await matches.findOne(demo);
    res.json({
      seq,
      innings: score.innings,
      stats: analyse(await deliveriesThrough(score.innings, seq)),
    });
  });
}
export async function compare(q, score, seq) {
  if (/^how did the previous match end\??$/i.test(q))
    return (
      (await results(score.innings + 1))[0]?.result || "No completed match yet."
    );
  const over = /^which team was ahead after (\d+|ten) overs\??$/i.exec(q)?.[1];
  if (!over) return null;
  const n = over.toLowerCase() === "ten" ? 10 : Number(over);
  if (!score.target || n < 1 || n > 20 || n * 6 > score.legalBalls)
    return "Both teams must complete that over first.";
  const [a, b] = await Promise.all(
    [score.innings - 1, score.innings].map(
      async (i) => analyse(await deliveriesThrough(i, seq)).overs[n - 1],
    ),
  );
  if (a?.balls !== 6 || b?.balls !== 6)
    return "Both teams must complete that over first.";
  return a.total === b.total
    ? "Scores were level."
    : (a.total > b.total ? "India" : "Australia") +
        " led by " +
        Math.abs(a.total - b.total) +
        " runs.";
}
