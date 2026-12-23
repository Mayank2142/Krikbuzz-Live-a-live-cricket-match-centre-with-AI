import { compact, situation } from "../shared/stats.js";
import { sequence } from "./sequence.js";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createServer } from "node:http";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import {
  init,
  tick,
  users,
  sessions,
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
import { moderate, enrich, answer } from "./ai.js";
import { pushRoutes, notify } from "./push.js";
// Bind early on hosted instances so the platform can expose its outbound
// network ranges before the database allows the first connection.
const hosted = process.env.NODE_ENV === "production";
let initialized = false;
if (!hosted) {
  await init();
  initialized = true;
}
const app = express(),
  server = createServer(app),
  emit = hub(server, () => initialized);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
        "connect-src": ["'self'", "ws:", "wss:"],
      },
    },
  }),
  express.json({ limit: "10kb" }),
);
app.get("/api/health", (req, res) => res.json({ status: "ok" }));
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
  res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "stale" });
});
const digest = (t) => createHash("sha256").update(t).digest("hex");
const random = () => randomBytes(32).toString("hex");
const hash = promisify(scrypt);
const valid = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
app.use("/api/auth", rateLimit({ windowMs: 60000, limit: 30 }));
for (const signup of [true, false])
  app.post("/api/auth/" + (signup ? "signup" : "login"), async (req, res) => {
    const { email, password, name } = req.body || {};
    check(
      valid(email, 254) &&
        /^\S+@\S+\.\S+$/.test(email) &&
        valid(password, 256) &&
        password.length >= 8,
      400,
      "Enter an email and password of at least 8 characters.",
    );
    const key = email.trim().toLowerCase();
    let u;
    if (signup) {
      check(valid(name, 40), 400, "Enter a display name.");
      const salt = random();
      u = {
        email: key,
        name: name.trim(),
        role: "fan",
        salt,
        hash: (await hash(password, salt, 64)).toString("hex"),
      };
      await users.insertOne(u);
    } else {
      u = await users.findOne({ email: key });
      const candidate = await hash(password, u?.salt || random(), 64);
      check(
        u && timingSafeEqual(candidate, Buffer.from(u.hash, "hex")),
        401,
        "Invalid credentials",
      );
    }
    const token = random();
    await sessions.insertOne({
      _id: digest(token),
      user: u._id,
      expires: new Date(Date.now() + 604800000),
    });
    res.json({
      token,
      user: { id: u._id, email: key, role: u.role, name: u.name },
    });
  });
async function auth(req, res, next) {
  const token = req.headers.authorization?.match(
    /^Bearer ([a-f0-9]{64})$/i,
  )?.[1];
  const session =
    token &&
    (await sessions.findOne({
      _id: digest(token),
      expires: { $gt: new Date() },
    }));
  req.user = session && (await users.findOne({ _id: session.user }));
  check(req.user, 401, "Please sign in.");
  next();
}
app.post("/api/auth/logout", auth, async (req, res) => {
  await sessions.deleteOne({ _id: digest(req.headers.authorization.slice(7)) });
  res.sendStatus(204);
});
app.get("/api/matches", async (req, res) => {
  const { seq, score, next } = await matches.findOne(demo);
  res.json([{ id: "demo", name: "India vs Australia", seq, score, next }]);
});
const api = express.Router();
pushRoutes(api, auth);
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
    if (!res.write(comma + JSON.stringify(b)))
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
  res.json({ leaderboard: await board() }),
);
api.get("/chat", async (req, res) =>
  res.json({
    messages: (
      await chat
        .find({ matchId: "demo" })
        .sort({ time: -1 })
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
      emit({ type: "leaderboard", leaderboard: await board() });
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
  await chat.insertOne(message);
  emit(message);
  res.json(message);
});
api.post(
  "/ask",
  rateLimit({ limit: 40, windowMs: 60000 }),
  async (req, res) => {
    const q = req.body?.question;
    check(valid(q, 300), 400, "Enter a short question.");
    const { score, seq } = await matches.findOne(demo);
    res.json({
      answer: await answer(q, score, () =>
        deliveriesThrough(score.innings, seq),
      ),
      seq,
    });
  },
);
async function advance(force) {
  const b = await tick(force);
  if (!b) return;
  emit(b);
  notify(b).catch(() => console.warn("Push dispatch failed"));
  if (b.complete || b.score.ended) refreshBoard();
  enrich(b, async (patch) => {
    await balls.updateOne({ matchId: "demo", seq: b.seq }, { $set: patch });
    emit({ type: "update", seq: b.seq, ...patch });
  }).catch(console.error);
  return b;
}
api.post("/simulate", auth, async (req, res) => {
  check(req.user.role === "admin", 403, "Admin only");
  res.json(await advance(true));
});
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Unknown match or route" }),
);
app.use(express.static("dist"));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 11000)
    return res
      .status(409)
      .json({ error: "Email or prediction already registered." });
  if (!err.status) console.error(err);
  res
    .status(err.status || 500)
    .json({ error: err.status ? err.message : "Service unavailable" });
});
async function loop() {
  let delay = 250;
  try {
    if (await advance(false)) delay = 2250;
  } catch (e) {
    console.error(e.message);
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
    } catch {
      console.warn("Match storage unavailable. Retrying initialization.");
      setTimeout(startFeed, 10000);
      return;
    }
  }
  loop();
}
startFeed();
server.listen(Number(process.env.PORT || 3000), () =>
  console.log("Krikbuzz listening on", server.address().port),
);
