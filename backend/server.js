import { cricketScores } from "./cricketdata.js";
import { external } from "./external.js";
import { battingGame } from "./batting.js";
import { publicBall } from "../shared/delivery.js";
import { compact, situation } from "../shared/stats.js";
import { sequence } from "./sequence.js";
import { standings, personal } from "./ranking.js";
import { randomUUID } from "node:crypto";
import { usage } from "./ai.js";
import { admin, moderationRoutes } from "./moderation.js";
import { statsRoutes, compare } from "./results.js";
import express from "express";
import helmet from "helmet";
import { limit } from "./limits.js";
import { createServer } from "node:http";
import { auth, mountAuth } from "./auth.js";
import { googleConfig } from "./firebase.js";
import { valid } from "../shared/validation.js";
import {
  init,
  client,
  jobs,
  advanceTick,
  matches,
  demo,
  balls,
  check,
  predict,
  deliveriesThrough,
  myPredictions,
  board,
  chat,
  reserve,
} from "../database/db.js";
import { hub } from "./hub.js";
import { worker } from "./worker.js";
import { reserveBudget } from "./limits.js";
import { moderate, configureAI, answer } from "./ai.js";
import { pushRoutes, notify } from "./push.js";
// Bind early on hosted instances so the platform can expose its outbound
// network ranges before the database allows the first connection.
configureAI(reserveBudget);
const hosted = process.env.NODE_ENV === "production";
let initialized = false;
if (!hosted) {
  await init();
  initialized = true;
}
const app = express(),
  server = createServer(app),
  emit = hub(server, () => initialized);
const google = googleConfig();
const authOrigin = google ? "https://" + google.authDomain : null;
app.use(
  (req, res, next) => {
    const id = randomUUID(),
      start = Date.now();
    res.set("X-Request-ID", id);
    res.on("finish", () => {
      if (res.statusCode >= 400 || Date.now() - start > 1000)
        console.warn(
          JSON.stringify({
            id,
            method: req.method,
            route: req.route?.path || "other",
            status: res.statusCode,
            ms: Date.now() - start,
          }),
        );
    });
    next();
  },
  helmet({
    ...(google
      ? { crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" } }
      : {}),
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
        ...(authOrigin
          ? {
              // Firebase's web popup resolver loads the Google API iframe client.
              "script-src": ["'self'", "https://apis.google.com"],
              "frame-src": ["'self'", authOrigin],
            }
          : {}),
        "connect-src": [
          "'self'",
          "ws:",
          "wss:",
          "https://api.drand.sh",
          "https://api3.drand.sh",
          ...(authOrigin
            ? [
                authOrigin,
                "https://identitytoolkit.googleapis.com",
                "https://securetoken.googleapis.com",
              ]
            : []),
        ],
      },
    },
  }),
  express.json({ limit: "10kb" }),
);
app.get("/api/health", (req, res) =>
  res
    .set("Cache-Control", "no-store")
    .set("X-Match-Time", String(Date.now()))
    .json({ status: "ok" }),
);
app.use("/api", (req, res, next) => {
  if (initialized) return next();
  res.set("Retry-After", "10").status(503).json({
    status: "starting",
    error: "Match storage unavailable. Retrying shortly.",
  });
});
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1)
    throw Error("Invalid proxy hop count");
  app.set("trust proxy", hops);
}
app.get("/api/ready", async (req, res) => {
  const m = await matches.findOne(demo, { projection: { due: 1 } });
  const ok = !!m && Date.now() - m.due < 5000;
  res
    .set("Cache-Control", "no-store")
    .status(ok ? 200 : 503)
    .json({
      status: ok ? "ready" : "stale",
      redis: emit.metrics().redis,
    });
});
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
mountAuth(app);
app.get("/api/admin/overview", auth, admin, async (req, res) => {
  const latest = await balls.findOne(
    { matchId: "demo" },
    { sort: { seq: -1 }, projection: { seq: 1, time: 1 } },
  );
  res.json({
    ...emit.metrics(),
    ageMs: latest ? Date.now() - latest.time : 0,
    seq: latest?.seq || 0,
    pending: await jobs.countDocuments(),
    ai: usage(),
  });
});
app.get(
  "/api/cricketdata",
  cricketScores(client.db().collection("providerScores")),
);
app.get("/api/external", external);
app.get("/api/matches", async (req, res) => {
  const { seq, score, next } = await matches.findOne(demo);
  res.json([{ id: "demo", name: "India vs Australia", seq, score, next }]);
});
const api = express.Router();
statsRoutes(api);
pushRoutes(api, auth);
moderationRoutes(app, api, emit);
app.use("/api/matches/demo", api);
api.get("/balls", async (req, res) => {
  const since = sequence(req.query.since);
  check(since !== null, 400, "Invalid sequence");
  const { seq } = await matches.findOne(demo);
  const through = sequence(req.query.through, seq);
  check(through !== null, 400, "Invalid end sequence");
  res.type("application/json");
  res.write('{"balls":[');
  let comma = "";
  for await (const b of balls
    .find({
      matchId: "demo",
      seq: { $gt: since, $lte: Math.min(through, seq) },
    })
    .sort({ seq: 1 })) {
    if (res.destroyed) return;
    if (!res.write(comma + JSON.stringify(publicBall(b))))
      await new Promise((resolve) => {
        function resume() {
          res.off("drain", resume);
          res.off("close", resume);
          resolve();
        }
        res.once("drain", resume);
        res.once("close", resume);
      });
    comma = ",";
  }
  res.end("]}");
});

api.get("/innings/:innings", async (req, res) => {
  const innings = Number(req.params.innings);
  check(Number.isSafeInteger(innings) && innings > 0, 400, "Invalid innings");
  const filter = { matchId: "demo", innings };
  const end = await balls.findOne(filter, { sort: { seq: -1 } });
  check(end, 404, "Innings unavailable");
  const deliveries = await deliveriesThrough(innings, end.seq);
  res.json({
    innings,
    seq: end.seq,
    score: end.score,
    summary: end.summary,
    deliveries: deliveries.map(compact),
  });
});
api.get("/history", async (req, res) => {
  const recent = await balls
    .find(
      { matchId: "demo", "score.ended": true },
      { projection: { _id: 0, innings: 1, seq: 1, score: 1, time: 1 } },
    )
    .sort({ seq: -1 })
    .limit(12)
    .toArray();
  res.json({
    innings: recent.map(({ score: s, innings, seq, time }) => ({
      seq,
      innings,
      time,
      team: s.team,
      runs: s.runs,
      wickets: s.wickets,
      overs: s.overs,
      result: situation(s),
    })),
  });
});
api.get("/summary", async (req, res) => {
  const latest = await balls.findOne(
    { matchId: "demo", summary: { $exists: true } },
    {
      sort: { seq: -1 },
      projection: { _id: 0, seq: 1, innings: 1, summary: 1 },
    },
  );
  res.json({ latest });
});
api.get("/leaderboard", async (req, res) =>
  res.json(await standings(req.query.scope === "game")),
);
api.get("/leaderboard/me", auth, async (req, res) =>
  res.json(await personal(req.user._id)),
);
api.get("/chat", async (req, res) =>
  res.json({
    messages: (
      await chat
        .find(
          { matchId: "demo", hidden: { $ne: true } },
          { projection: { clientId: 0 } },
        )
        .sort({ time: -1, _id: -1 })
        .limit(50)
        .toArray()
    ).reverse(),
  }),
);
api.get("/predictions/me", auth, async (req, res) =>
  res.set("Cache-Control", "no-store").json(await myPredictions(req.user._id)),
);
// Coalesce bursts of picks into one public snapshot per server, without overlapping reads.
let refreshing = false,
  dirty = false;
function refreshBoard() {
  dirty = true;
  if (refreshing) return;
  refreshing = true;
  setTimeout(async () => {
    dirty = false;
    try {
      const totals = await standings(false);
      emit({
        type: "leaderboard",
        ...totals,
        gameBoard: await board({
          innings: { $in: [totals.game * 2 - 1, totals.game * 2] },
        }),
      });
    } catch {
      console.warn("Leaderboard refresh failed");
    } finally {
      refreshing = false;
      if (dirty) refreshBoard();
    }
  }, 150);
}
api.post("/predictions", auth, async (req, res) => {
  const p = await predict(req.user, req.body || {});
  res.json(p);
  refreshBoard();
});
api.post("/chat", auth, async (req, res) => {
  const raw = req.body?.text;
  const text =
    typeof raw === "string"
      ? raw.replace(
          /[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,
          "",
        )
      : raw;
  check(
    typeof text === "string" && /[^\p{Cc}\p{Cf}\s]/u.test(text),
    400,
    "Enter a visible message.",
  );
  check(valid(text, 300), 400, "Use 1–300 characters.");
  const { clientId } = req.body;
  const author = req.user._id.toString();
  if (clientId !== undefined) {
    check(
      typeof clientId === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(clientId),
      400,
      "Invalid message id",
    );
    const existing = await chat.findOne({ author, clientId });
    if (existing) {
      check(
        !existing.hidden && existing.text === text.trim(),
        409,
        "Message id already used",
      );
      return res.json(existing);
    }
  }
  await reserve(req.user);
  const safe = await moderate(text);
  check(safe !== null, 503, "Moderation unavailable");
  check(safe, 422, "Please keep chat respectful.");
  const message = {
    type: "chat",
    name: req.user.name,
    text: text.trim(),
    time: Date.now(),
    matchId: "demo",
  };
  message.author = author;
  const record = clientId ? { ...message, clientId } : message;
  let saved;
  try {
    saved = await chat.insertOne(record);
  } catch (err) {
    if (err.code !== 11000 || !clientId) throw err;
    const retry = await chat.findOne({ author, clientId });
    check(
      retry && !retry.hidden && retry.text === text.trim(),
      409,
      "Message id already used",
    );
    return res.json(retry);
  }
  message._id = saved.insertedId;
  emit(message);
  res.json(message);
});
api.post("/ask", limit("ask", 40), async (req, res) => {
  const q = req.body?.question;
  check(valid(q, 300), 400, "Enter a short question.");
  const innings = req.body.innings;
  if (innings !== undefined)
    check(Number.isSafeInteger(innings) && innings > 0, 400, "Invalid innings");
  const chosen = innings
    ? await balls.findOne({ matchId: "demo", innings }, { sort: { seq: -1 } })
    : await matches.findOne(demo);
  check(chosen, 404, "Innings unavailable");
  const { score, seq } = chosen;
  res.json({
    innings: score.innings,
    answer:
      (await compare(q, score, seq)) ??
      (await answer(q, score, () => deliveriesThrough(score.innings, seq))),
    seq,
  });
});
const drain = worker(emit);
async function advance(force) {
  const b = await advanceTick(force);
  if (!b) return;
  emit(publicBall(b));
  notify(b).catch(() => console.warn("Push dispatch failed"));
  if (b.complete || b.score.ended || (b.over === 1 && b.score.legalBalls <= 1))
    refreshBoard();
  void drain(b.seq);
  return b;
}
api.post("/simulate", auth, async (req, res) => {
  check(req.user.role === "admin", 403, "Admin only");
  res.json(publicBall(await advance(true)));
});
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Unknown match or route" }),
);
app.get(["/game", "/game/index.html"], battingGame);
app.use(express.static("dist"));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (
    [
      "MongoServerSelectionError",
      "MongoNetworkError",
      "MongoNetworkTimeoutError",
      "MongoTopologyClosedError",
      "MongoPoolClearedError",
    ].includes(err.name)
  ) {
    return res.set("Retry-After", "3").status(503).json({
      status: "unavailable",
      error: "Match storage unavailable. Try again shortly.",
    });
  }
  if (err.code === 11000)
    return res
      .status(409)
      .json({ error: "Email or prediction already registered." });
  if (err.status === 429 && !res.hasHeader("Retry-After"))
    res.set("Retry-After", "10");
  if (err.type === "entity.parse.failed")
    return res.status(400).json({ error: "Invalid JSON" });
  if (!err.status) console.error("Request failed", err.name);
  res
    .status(err.status || 500)
    .json({ error: err.status ? err.message : "Service unavailable" });
});
let closing = false;
async function loop() {
  if (closing) return;
  let delay = 150;
  try {
    const b = await advance(false);
    if (b) delay = Math.max(50, b.nextAt - Date.now());
  } catch (e) {
    delay = 1000;
    console.warn("Delivery retry", e.name);
  }
  setTimeout(loop, delay);
}
async function startFeed() {
  if (!initialized) {
    if (!process.env.MONGO_URI) {
      console.warn("Configure MONGO_URI and restart to enable the match.");
      return;
    }
    try {
      await init();
      initialized = true;
    } catch (error) {
      // Driver messages can contain hosts or credentials. Log only a category.
      const reason =
        error.code === 18
          ? "authentication"
          : error.code === 13
            ? "permissions"
            : error.name === "MongoServerSelectionError"
              ? "connectivity"
              : "initialization";
      console.warn(
        "Match storage unavailable (" + reason + "). Retrying initialization.",
      );
      setTimeout(startFeed, 10000);
      return;
    }
  }
  const pending = setInterval(drain, 1500).unref();
  let warned = 0;
  const monitor = setInterval(async () => {
    try {
      const m = await matches.findOne(demo, { projection: { due: 1, seq: 1 } });
      if (m && m.seq !== warned && Date.now() - m.due > 700) {
        warned = m.seq;
        console.warn(JSON.stringify({ event: "stale_tick", seq: m.seq }));
      }
    } catch {
      console.warn("Database unavailable");
    }
  }, 1000).unref();
  server.once("close", () => {
    clearInterval(pending);
    clearInterval(monitor);
  });
  loop();
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    closing = true;
    emit.close();
    server.close(async () => {
      await client.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  });
startFeed();
server.listen(Number(process.env.PORT || 3000), () =>
  console.log("Krikbuzz listening on", server.address().port),
);
