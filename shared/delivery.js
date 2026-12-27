// Public wire contract. Never spread a Mongo document or peer event into a
// delivery: previous versions persisted upcoming outcomes on historical rows.
const fields = [
  "type",
  "matchId",
  "seq",
  "innings",
  "over",
  "legal",
  "runs",
  "wicket",
  "result",
  "overRuns",
  "complete",
  "batter",
  "bowler",
  "score",
  "next",
  "commentary",
  "commentarySource",
  "summary",
  "summarySource",
  "time",
  "outageRound",
  "recoveryCount",
];
export function publicBall(ball) {
  const delivery = {};
  for (const key of fields)
    if (Object.hasOwn(ball, key)) delivery[key] = ball[key];
  return delivery;
}
