// Shared between the server and browser. A delivery can score without advancing the over.
export function compact({
  seq,
  over,
  innings,
  runs,
  result,
  legal,
  wicket,
  batter,
  bowler,
}) {
  return { seq, over, innings, runs, result, legal, wicket, batter, bowler };
}
export const oversText = (n) => Math.floor(n / 6) + "." + (n % 6);
export function situation(s) {
  const balls = 120 - s.legalBalls;
  if (!s.target)
    return s.ended
      ? s.team + " set a target of " + (s.runs + 1)
      : balls + " balls remaining";
  const need = s.target - s.runs;
  if (!s.ended)
    return (
      "Need " +
      need +
      " off " +
      balls +
      " · Required rate " +
      ((need * 6) / balls).toFixed(2)
    );
  if (need <= 0)
    return (
      s.team +
      " won by " +
      (10 - s.wickets) +
      (s.wickets === 9 ? " wicket" : " wickets")
    );
  if (need === 1) return "Match tied";
  return "India won by " + (need - 1) + (need === 2 ? " run" : " runs");
}
export function analyse(deliveries) {
  const overs = [],
    falls = [],
    bowlers = {},
    batting = {};
  let runs = 0,
    legal = 0,
    dots = 0,
    fours = 0,
    sixes = 0,
    wides = 0,
    noBalls = 0,
    standRuns = 0,
    standBalls = 0;
  for (const b of deliveries) {
    const n = Number(b.legal);
    const over = (overs[b.over - 1] ??= {
      number: b.over,
      runs: 0,
      wickets: 0,
      balls: 0,
      events: [],
      bowler: b.bowler,
    });
    over.events.push(b.result);
    over.runs += b.runs;
    over.wickets += Number(b.wicket);
    over.balls += n;
    runs += b.runs;
    legal += n;
    over.total = runs;
    if (b.result === "Wd") wides++;
    if (b.result === "Nb") noBalls++;
    if (b.result === 0) dots++;
    const bat = (batting[b.batter] ??= { fours: 0, sixes: 0 });
    if (b.result === 4) {
      bat.fours++;
      fours++;
    }
    if (b.result === 6) {
      bat.sixes++;
      sixes++;
    }
    if (b.bowler) {
      const p = (bowlers[b.bowler] ??= {
        name: b.bowler,
        balls: 0,
        runs: 0,
        wickets: 0,
        maidens: 0,
      });
      p.balls += n;
      p.runs += b.runs;
      p.wickets += Number(b.wicket);
      if (over.balls === 6 && !over.runs) p.maidens++;
    }
    if (b.wicket) {
      falls.push({
        name: b.batter,
        score: runs + "/" + (falls.length + 1),
        at: oversText(legal),
        bowler: b.bowler,
        standRuns: runs - standRuns,
        standBalls: legal - standBalls,
      });
      standRuns = runs;
      standBalls = legal;
    }
  }
  return {
    runs,
    legal,
    overs,
    falls,
    bowling: Object.values(bowlers),
    batting,
    dots,
    fours,
    sixes,
    wides,
    noBalls,
    partnership: runs - standRuns,
    partnershipBalls: legal - standBalls,
  };
}
