import { firebase, googleConfig, googleIdentity } from "./firebase.js";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { reserveBudget, limit } from "./limits.js";
import { client, users, sessions, check } from "../database/db.js";
import { valid } from "../shared/validation.js";
export async function auth(req, res, next) {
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
  check(
    req.user &&
      (!req.user.firebaseId ||
        session.passwordVersion === req.user.passwordVersion),
    401,
    "Please sign in.",
  );
  next();
}
const digest = (t) => createHash("sha256").update(t).digest("hex");
async function registerFirebase(email, password) {
  try {
    return await firebase("signUp", email, password);
  } catch (error) {
    // A provider account can exist after an interrupted Mongo insert.
    if (error.status !== 409) throw error;
    return firebase("signInWithPassword", email, password);
  }
}
export function mountAuth(app) {
  const random = () => randomBytes(32).toString("hex");
  const hash = promisify(scrypt);
  async function sessionFor(res, u) {
    const token = random();
    await sessions.insertOne({
      _id: digest(token),
      user: u._id,
      ...(u.firebaseId ? { passwordVersion: u.passwordVersion } : {}),
      expires: new Date(Date.now() + 604800000),
    });
    res.set("Cache-Control", "no-store").json({
      token,
      user: { id: u._id, email: u.email, role: u.role, name: u.name },
    });
  }
  async function updateVersion(u, identity) {
    check(u.firebaseId === identity.firebaseId, 401, "Invalid credentials");
    if (identity.passwordVersion === u.passwordVersion) return;
    const updated = await users.updateOne(
      {
        _id: u._id,
        firebaseId: identity.firebaseId,
        $or: [
          { passwordVersion: { $exists: false } },
          { passwordVersion: { $lte: identity.passwordVersion } },
        ],
      },
      { $set: { passwordVersion: identity.passwordVersion } },
    );
    check(updated.matchedCount, 401, "Please sign in again.");
    u.passwordVersion = identity.passwordVersion;
    await sessions.deleteMany({
      user: u._id,
      $or: [
        { passwordVersion: { $exists: false } },
        { passwordVersion: { $lt: u.passwordVersion } },
      ],
    });
  }
  app.use("/api/auth", limit("auth", 30));
  app.get("/api/auth/provider", (_req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json({
        firebase: Boolean(process.env.FIREBASE_API_KEY?.trim()),
        google: googleConfig(),
      }),
  );
  app.post("/api/auth/google", async (req, res) => {
    const identity = await googleIdentity(req.body?.idToken);
    let u = await users.findOne({ firebaseId: identity.firebaseId });
    if (!u) {
      const fan = { ...identity, role: "fan" };
      try {
        await users.insertOne(fan);
        u = fan;
      } catch (error) {
        if (error.code !== 11000) throw error;
        u = await users.findOne({ firebaseId: identity.firebaseId });
      }
    }
    check(
      u && u.email === identity.email,
      409,
      "This email is already associated with an account. Use your existing sign-in method.",
    );
    await updateVersion(u, identity);
    await sessionFor(res, u);
  });
  app.post("/api/auth/forgot", limit("reset", 6), async (req, res) => {
    const email = req.body?.email;
    check(
      valid(email, 254) && /^\S+@\S+\.\S+$/.test(email),
      400,
      "Enter a valid email.",
    );
    const key = email.trim().toLowerCase();
    if (await reserveBudget("reset-email:" + key, 3, 900000))
      await firebase("sendOobCode", key);
    res.json({ ok: true });
  });
  for (const signup of [true, false])
    app.post("/api/auth/" + (signup ? "signup" : "login"), async (req, res) => {
      const { email, password, name } = req.body || {};
      check(
        valid(email, 254) &&
          /^\S+@\S+\.\S+$/.test(email) &&
          valid(password, 256) &&
          password.length >= (signup ? 8 : 6),
        400,
        signup
          ? "Enter an email and password of at least 8 characters."
          : "Enter a valid email and password.",
      );
      const key = email.trim().toLowerCase();
      let u;
      if (signup) {
        check(
          valid(name, 40) &&
            /[^\p{Cc}\p{Cf}\s]/u.test(name) &&
            !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name),
          400,
          "Enter a display name.",
        );
        check(
          !(await users.findOne({ email: key })),
          409,
          "Email already registered.",
        );
        const salt = random();
        u = {
          email: key,
          name: name.trim(),
          role: "fan",
          ...(process.env.FIREBASE_API_KEY
            ? await registerFirebase(key, password)
            : { salt, hash: (await hash(password, salt, 64)).toString("hex") }),
        };
        await users.insertOne(u);
      } else {
        u = await users.findOne({ email: key });
        if (u?.firebaseId) {
          const identity = await firebase("signInWithPassword", key, password);
          await updateVersion(u, identity);
        } else {
          const candidate = await hash(password, u?.salt || random(), 64);
          check(
            u && timingSafeEqual(candidate, Buffer.from(u.hash, "hex")),
            401,
            "Invalid credentials",
          );
        }
      }
      await sessionFor(res, u);
    });
  app.get("/api/auth/me", auth, (req, res) => {
    const { _id: id, email, name, role } = req.user;
    res.json({ user: { id, email, name, role } });
  });
  app.get("/api/auth/sessions", auth, async (req, res) => {
    const current = digest(req.headers.authorization.slice(7));
    const rows = await sessions
      .find({ user: req.user._id, expires: { $gt: new Date() } })
      .sort({ expires: -1 })
      .toArray();
    res.json({
      sessions: rows.map((x) => ({
        current: x._id === current,
        expires: x.expires,
      })),
    });
  });
  app.post("/api/auth/logout-all", auth, async (req, res) => {
    await client.withSession((session) =>
      session.withTransaction(async () => {
        await sessions.deleteMany({ user: req.user._id }, { session });
        await client
          .db()
          .collection("push")
          .deleteMany({ user: req.user._id }, { session });
      }),
    );
    res.json({ ok: true });
  });
  app.post("/api/auth/logout", auth, async (req, res) => {
    await sessions.deleteOne({
      _id: digest(req.headers.authorization.slice(7)),
    });
    res.sendStatus(204);
  });
}
