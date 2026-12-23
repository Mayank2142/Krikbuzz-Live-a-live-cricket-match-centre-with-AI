import { analyse, situation } from "../shared/stats.js";
import { facts } from "./game.js";

const count = (n, label, plural = label + "s") =>
  n + " " + (n === 1 ? label : plural);
// The caller anchors the score and delivery query to the same sequence.
// A null result hands the original, general question to the intent classifier.
export async function detailAnswer(q, s, load) {
  const unknown = facts(s).unknown;
  const topic = q
    .replace(/^what(?:'s| is) (?:the )?/, "")
    .replace(/^(?:how many |show (?:me )?(?:the )?)/, "")
    .replace(/(?: so far| this innings)$/, "");
  if (
    /^(?:required (?:run )?rate|rrr|runs (?:needed|required)(?: to win)?|balls (?:remaining|left)|match situation)$/.test(
      topic,
    )
  ) {
    if (!s.target && !s.ended && !/^(balls|match)/.test(topic))
      return facts(s).target;
    return situation(s);
  }
  if (
    /^(?:who is (?:on strike|batting)|current batters|striker)$/.test(topic)
  ) {
    if (s.ended) return "This innings has ended.";
    return (
      s.batters[s.strike].name +
      " on strike, " +
      s.batters[s.partner].name +
      " at the other end."
    );
  }
  const player =
    /^(?:runs (?:did|has) ([a-z]+) (?:score|scored)|([a-z]+)(?:'s)? (?:score|stats|runs|strike rate)|stats for ([a-z]+))$/.exec(
      topic,
    );
  if (player) {
    const name = player[1] || player[2] || player[3];
    if (
      ![
        "powerplay",
        "team",
        "live",
        "current",
        "total",
        "most",
        "required",
      ].includes(name)
    ) {
      const p = s.batters.find((b) => b.name.toLowerCase() === name);
      if (!p) return unknown;
      return (
        p.name +
        " — " +
        p.runs +
        " runs off " +
        p.balls +
        " balls" +
        (p.balls
          ? ", strike rate " + ((100 * p.runs) / p.balls).toFixed(2)
          : "") +
        (p.out ? ", out." : ".")
      );
    }
  }
  const special =
    /^(?:who (?:has |has taken |has hit |hit |took )?(?:the )?(?:highest strike rate|most wickets|most sixes)|highest partnership|which was the most expensive over|most expensive over)$/.test(
      topic,
    );
  const over =
    /^(?:runs (?:in |from ))?(?:the )?(last (?:completed )?over|(?:this|current) over|over (\d{1,2}))$/.exec(
      topic,
    );
  if (
    !special &&
    !over &&
    !/^(?:boundaries|fours|sixes|dot balls|extras|wides|no[- ]balls|(?:current )?partnership|last wicket|powerplay(?: score)?)$/.test(
      topic,
    )
  )
    return null;
  if (!load) return unknown;
  const a = analyse(await load());
  if (
    a.legal !== s.legalBalls ||
    a.runs !== s.runs ||
    a.falls.length !== s.wickets
  )
    return unknown;
  if (special) return leaders(a, s, topic);
  if (over) {
    const o = over[2]
      ? a.overs[Number(over[2]) - 1]
      : over[1].startsWith("last")
        ? a.overs.findLast((o) => o.balls === 6)
        : a.overs.at(-1);
    if (!o) return "No recorded deliveries for that over.";
    return (
      "Over " +
      o.number +
      " — " +
      count(o.runs, "run") +
      ", " +
      count(o.wickets, "wicket") +
      " in " +
      count(o.balls, "legal ball") +
      "."
    );
  }
  if (topic.endsWith("partnership"))
    return s.ended
      ? "This innings has ended."
      : "Current partnership — " +
          a.partnership +
          " runs off " +
          a.partnershipBalls +
          " legal balls.";
  if (topic === "last wicket") {
    const f = a.falls.at(-1);
    return f
      ? f.name + " fell at " + f.score + " (" + f.at + " overs)."
      : "No wickets yet.";
  }
  if (topic.startsWith("powerplay")) {
    const overs = a.overs.slice(0, 6);
    return (
      "Powerplay — " +
      overs.reduce((r, o) => r + o.runs, 0) +
      "/" +
      overs.reduce((r, o) => r + o.wickets, 0) +
      " after " +
      Math.min(s.legalBalls, 36) +
      " legal balls."
    );
  }
  if (topic === "dot balls") return count(a.dots, "dot ball") + ".";
  if (["extras", "wides", "no-balls", "no balls"].includes(topic))
    return (
      count(a.wides + a.noBalls, "extra") +
      " — " +
      count(a.wides, "wide") +
      " and " +
      count(a.noBalls, "no-ball") +
      "."
    );
  return (
    count(a.fours + a.sixes, "boundary", "boundaries") +
    " — " +
    count(a.fours, "four") +
    " and " +
    count(a.sixes, "six", "sixes") +
    "."
  );
}

export function leaders(a, s, q) {
  const best = (rows, value, unit) => {
    if (!rows.length) return "No recorded figures yet.";
    const high = Math.max(...rows.map(value));
    return (
      rows
        .filter((r) => value(r) === high)
        .map((r) => r.name)
        .join(", ") +
      " — " +
      high +
      " " +
      unit +
      "."
    );
  };
  if (q.includes("strike rate"))
    return best(
      s.batters.filter((p) => p.balls),
      (p) => +((p.runs * 100) / p.balls).toFixed(2),
      "strike rate",
    );
  if (q.includes("most wickets"))
    return a.overs.some((o) => !o.bowler)
      ? facts(s).unknown
      : !s.wickets
        ? "No wickets yet."
        : best(a.bowling, (p) => p.wickets, "wickets");
  if (q.includes("most sixes"))
    return a.sixes
      ? best(
          Object.entries(a.batting).map(([name, b]) => ({ name, ...b })),
          (p) => p.sixes,
          "sixes",
        )
      : "No sixes yet.";
  if (q.includes("expensive"))
    return best(
      a.overs.map((o) => ({ ...o, name: "Over " + o.number })),
      (o) => o.runs,
      "runs",
    );
  if (q.includes("partnership"))
    return (
      "Highest partnership — " +
      Math.max(a.partnership, ...a.falls.map((f) => f.standRuns)) +
      " runs."
    );
}
