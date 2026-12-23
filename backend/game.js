import { randomInt } from "node:crypto";
import commentary from "./commentary.json" with { type: "json" };
export const buckets = ["0-5", "6-10", "11+"];
export const bucket = (r) => (r < 6 ? 0 : r <= 10 ? 1 : 2);
export const points = (guess, r) =>
  [10, 3, 0][Math.abs(buckets.indexOf(guess) - bucket(r))];
export const teams = ["India", "Australia"];
const names = [
  "Rohan,Arjun,Dev,Karan,Vijay,Aman,Yash,Anil,Ravi,Jay,Vir".split(","),
  "Jack,Tom,Luke,Sam,Max,Alex,Ben,Dan,Will,Harry,Josh".split(","),
];
export const start = (innings = 1, target = null) => ({
  innings,
  target,
  runs: 0,
  wickets: 0,
  legalBalls: 0,
  overs: "0.0",
  runRate: 0,
  overRuns: 0,
  strike: 0,
  partner: 1,
  batters: names[(innings - 1) % 2].map((name) => ({
    name,
    runs: 0,
    balls: 0,
    out: false,
  })),
  team: teams[(innings - 1) % 2],
  ended: false,
});
export function next(s) {
  if (!s.ended && s.legalBalls % 6 === 0 && !s.overRuns)
    return { innings: s.innings, over: s.legalBalls / 6 + 1 };
  return s.ended || s.legalBalls >= 114
    ? { innings: s.innings + 1, over: 1 }
    : { innings: s.innings, over: Math.floor(s.legalBalls / 6) + 2 };
}
export function play(
  prev,
  seq,
  event = [0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6, "W", "Wd", "Nb"][randomInt(14)],
) {
  if (
    !Object.hasOwn(commentary, event) ||
    !Number.isSafeInteger(seq) ||
    seq < 1 ||
    (typeof event === "string" && !["Wd", "Nb", "W"].includes(event))
  )
    throw new RangeError("Invalid delivery");
  const s = prev.ended
    ? start(prev.innings + 1, prev.innings % 2 ? prev.runs + 1 : null)
    : structuredClone(prev);
  const batter = s.batters[s.strike],
    over = 1 + Math.floor(s.legalBalls / 6);
  const legal = !["Wd", "Nb"].includes(event),
    wicket = event === "W" && !s.freeHit;
  const runs = legal ? Number(event) || 0 : 1;
  if (legal) {
    s.legalBalls++;
    batter.balls++;
    batter.runs += runs;
  }
  s.freeHit = event === "Nb" || (event === "Wd" && !!s.freeHit);
  if (wicket) {
    batter.dismissal = {
      bowler: names[s.innings % 2][6 + ((over - 1) % 5)],
      at: s.runs + "/" + (s.wickets + 1),
    };
    batter.out = true;
    s.wickets++;
    if (s.wickets < 10) s.strike = s.wickets + 1;
  }
  s.runs += runs;
  s.overRuns += runs;
  const complete = legal && s.legalBalls % 6 === 0,
    overRuns = s.overRuns;
  if (complete) s.overRuns = 0;
  if ((legal && runs % 2 === 1) !== complete)
    [s.strike, s.partner] = [s.partner, s.strike];
  s.overs = Math.floor(s.legalBalls / 6) + "." + (s.legalBalls % 6);
  s.runRate = s.legalBalls ? +((6 * s.runs) / s.legalBalls).toFixed(2) : 0;
  s.ended =
    s.wickets === 10 ||
    s.legalBalls === 120 ||
    !!(s.target && s.runs >= s.target);
  const result = event === "W" && !wicket ? 0 : event;

  return {
    type: "ball",
    matchId: "demo",
    seq,
    innings: s.innings,
    over,
    legal,
    runs,
    wicket,
    result,
    overRuns,
    complete,
    batter: batter.name,
    bowler: names[s.innings % 2][6 + ((over - 1) % 5)],
    score: s,
    next: next(s),
    commentary: commentary[result].replace("{batter}", batter.name),
    commentarySource: "ai-template",
    time: Date.now(),
  };
}
export function facts(s) {
  const best = Math.max(...s.batters.map((b) => b.runs));
  return {
    score:
      s.team +
      " are " +
      s.runs +
      "/" +
      s.wickets +
      " after " +
      s.overs +
      " overs.",
    top: best
      ? s.batters
          .filter((b) => b.runs === best)
          .map((b) => b.name)
          .join(", ") +
        " — " +
        best +
        " runs."
      : "No batter has scored yet.",
    rate: "Current run rate is " + s.runRate + ".",
    target: s.target
      ? "Target " +
        s.target +
        ". " +
        Math.max(0, s.target - s.runs) +
        " runs needed."
      : "No target in the first innings.",
    wickets: s.wickets + " wickets down.",
    overs: s.overs + " overs bowled.",
    unknown:
      "I can only answer questions about the current innings from recorded match data.",
  };
}
