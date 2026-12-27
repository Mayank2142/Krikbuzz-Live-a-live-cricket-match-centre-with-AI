const interval = 16 * 60 * 1000;
const requestTimeout = 8500;
export function snapshot(response, fetchedAt) {
  if (response.status !== "success" || !Array.isArray(response.data))
    throw Error("Invalid provider response");
  return {
    fetchedAt,
    matches: response.data
      .slice(0, 50)
      .filter(
        (m) =>
          typeof m?.id === "string" &&
          typeof m.name === "string" &&
          typeof m.status === "string",
      )
      .map((m) => ({
        id: m.id.slice(0, 90),
        name: m.name.slice(0, 180),
        status: m.status.slice(0, 280),
        ended: m.matchEnded === true,
        live: m.matchStarted === true && m.matchEnded === false,
        format: String(m.matchType || "").slice(0, 16),
        scores: (Array.isArray(m.score) ? m.score : [])
          .filter(
            (s) =>
              typeof s?.inning === "string" &&
              Number.isInteger(s.r) &&
              s.r >= 0 &&
              Number.isInteger(s.w) &&
              s.w >= 0 &&
              s.w <= 10 &&
              Number.isFinite(s.o) &&
              s.o >= 0,
          )
          .map((s) => ({
            inning: s.inning.slice(0, 100),
            runs: s.r,
            wickets: s.w,
            overs: s.o,
          })),
      }))
      .sort((a, b) => Number(b.live) - Number(a.live)),
  };
}
// Reserve attempts before contacting the provider. Failed requests also cost quota.
export function cricketScores(
  cache,
  key = process.env.CRICKETDATA_API_KEY,
  request = fetch,
) {
  const identity = { _id: "currentMatches" };
  return async (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (!key) return res.sendStatus(503);
    try {
      const now = Date.now();
      await cache.updateOne(
        identity,
        { $setOnInsert: { nextAt: 0 } },
        { upsert: true },
      );
      const slot = await cache.findOneAndUpdate(
        { ...identity, nextAt: { $lte: now } },
        { $set: { nextAt: now + interval, attempt: now } },
        { returnDocument: "after" },
      );
      if (slot) {
        try {
          const url = new URL("https://api.cricapi.com/v1/currentMatches");
          url.searchParams.set("offset", "0");
          url.searchParams.set("apikey", key);
          const response = await request(url, {
            redirect: "error",
            signal: AbortSignal.timeout(requestTimeout),
          });
          if (!response.ok) throw Error();
          const data = await response.json();
          const limit = Number(data.info?.hitsLimit),
            used = Number(data.info?.hitsToday);
          if (limit > 0 && used >= limit - 1)
            await cache.updateOne(identity, {
              $max: { nextAt: now + 86400000 },
            });
          const result = snapshot(data, Date.now());
          await cache.updateOne(
            { ...identity, attempt: now },
            { $set: { result } },
          );
        } catch {
          /* Keep the most recent verified scorecard during provider downtime. */
        }
      }
      const record = await cache.findOne(identity);
      if (!record?.result) {
        const reading = !slot && Date.now() - record?.attempt < requestTimeout;
        return res
          .set("Retry-After", reading ? "3" : "60")
          .status(reading ? 503 : 502)
          .json({ status: reading ? "refreshing" : "unavailable" });
      }
      res.json({
        ...record.result,
        delayed: record.result.fetchedAt < record.attempt,
        nextAt: record.nextAt,
      });
    } catch {
      res.sendStatus(503);
    }
  };
}
