const kinds = new Set([
  0,
  1,
  2,
  3,
  4,
  6,
  "Bowled",
  "Caught",
  "Run out",
  "LBW",
  "Stumped",
  "Wd",
  "Nb",
  "Bye",
  "Leg bye",
  "W",
]);
const int = (x) => Number.isSafeInteger(x) && x >= 0;
function label(x) {
  if (typeof x !== "string" || !x.trim()) throw Error("Missing text");
  return x.slice(0, 260);
}
export function normalize(data, since = 0) {
  if (!Array.isArray(data.balls) || data.balls.length > 250)
    throw Error("Invalid batch");
  const ordered = new Map();
  for (const b of data.balls) {
    if (!int(b.seq) || !b.seq || !int(b.time) || b.time > Date.now() + 5000)
      throw Error("Invalid delivery");
    if (b.seq <= since || ordered.has(b.seq)) continue;
    const { runs, wickets, overs } = b.score;
    if (
      !int(runs) ||
      !int(wickets) ||
      wickets > 10 ||
      typeof overs !== "string" ||
      !/^\d+\.[0-5]$/.test(overs) ||
      !kinds.has(b.kind) ||
      !int(b.runs) ||
      (typeof b.kind === "number" && b.kind !== b.runs)
    )
      throw Error("Invalid score");
    ordered.set(b.seq, {
      seq: b.seq,
      time: b.time,
      kind: b.kind,
      runs: b.runs,
      score: { runs, wickets, overs },
      batter: label(b.batter),
      bowler: label(b.bowler),
      commentary: label(b.commentary),
    });
  }
  const balls = [...ordered.values()].sort((a, b) => a.seq - b.seq);
  let cursor = since || (balls[0]?.seq || 1) - 1;
  for (const b of balls)
    if (b.seq !== ++cursor) throw Error("Missing delivery");
  return { name: label(data.name), balls };
}
let pending = new Map();
export async function external(req, res) {
  res.set("Cache-Control", "no-store");
  if (!process.env.CRICKET_FEED_URL)
    return res.status(503).json({ error: "External feed not configured" });
  const since = Number(req.query.since || 0);
  if (!int(since)) return res.sendStatus(400);
  try {
    if (!pending.has(since)) {
      if (pending.size >= 4) return res.sendStatus(429);
      const url = new URL(process.env.CRICKET_FEED_URL);
      if (url.protocol !== "https:") throw Error();
      url.searchParams.set("since", since);
      const headers = process.env.CRICKET_FEED_TOKEN
        ? { Authorization: "Bearer " + process.env.CRICKET_FEED_TOKEN }
        : {};
      const task = fetch(url, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(4500),
      }).then(async (response) => {
        if (!response.ok) throw Error();
        let raw = "";
        for await (const chunk of response.body) {
          raw += Buffer.from(chunk).toString("latin1");
          if (raw.length > 524288) throw Error();
        }
        return normalize(
          JSON.parse(Buffer.from(raw, "latin1").toString("utf8")),
          since,
        );
      });
      pending.set(since, task);
      setTimeout(() => pending.delete(since), 5000).unref();
    }
    res.json(await pending.get(since));
  } catch {
    res.status(502).json({ error: "Feed unavailable or delivery missing" });
  }
}
