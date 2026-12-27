import { firebase } from "./firebase.js";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { limit } from "./limits.js";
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
  check(req.user, 401, "Please sign in.");
  next();
}
const digest = (t) => createHash("sha256").update(t).digest("hex");
export function mountAuth(app) {
  const random = () => randomBytes(32).toString("hex");
  const hash = promisify(scrypt);
  app.use("/api/auth", limit("auth", 30));
  app.post("/api/auth/forgot", async (req, res) => {
    const email = req.body?.email;
    check(
      valid(email, 254) && /^\S+@\S+\.\S+$/.test(email),
      400,
      "Enter a valid email.",
    );
    await firebase("sendOobCode", email.trim().toLowerCase());
    res.json({ ok: true });
  });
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
            ? { firebaseId: await firebase("signUp", key, password) }
            : { salt, hash: (await hash(password, salt, 64)).toString("hex") }),
        };
        await users.insertOne(u);
      } else {
        u = await users.findOne({ email: key });
        if (u?.firebaseId) {
          check(
            (await firebase("signInWithPassword", key, password)) ===
              u.firebaseId,
            401,
            "Invalid credentials",
          );
        } else {
          const candidate = await hash(password, u?.salt || random(), 64);
          check(
            u && timingSafeEqual(candidate, Buffer.from(u.hash, "hex")),
            401,
            "Invalid credentials",
          );
        }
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
