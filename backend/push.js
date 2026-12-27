import { validPair } from "./vapid.js";
import * as webpush from "web-push";
import { createHash } from "node:crypto";
import { client, check } from "../database/db.js";
const store = client.db().collection("push");
const {
  VAPID_PUBLIC_KEY: publicKey,
  VAPID_PRIVATE_KEY: privateKey,
  VAPID_SUBJECT: subject,
} = process.env;
let enabled = validPair(publicKey, privateKey, subject);
if (!enabled && (privateKey || publicKey || subject))
  console.warn("Push disabled: incomplete or mismatched VAPID identity");
if (enabled) {
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  } catch {
    enabled = false;
    console.warn("Invalid VAPID settings. Push notifications disabled.");
  }
}
export function validSubscription(s) {
  try {
    const u = new URL(s.endpoint);
    return (
      typeof s.endpoint === "string" &&
      s.endpoint.length < 2048 &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        u.hostname,
      ) &&
      typeof s.keys.auth === "string" &&
      typeof s.keys.p256dh === "string" &&
      Buffer.from(s.keys.auth, "base64url").length === 16 &&
      Buffer.from(s.keys.p256dh, "base64url").length === 65
    );
  } catch {
    return false;
  }
}
export function pushRoutes(api, auth) {
  api.get("/push/key", (req, res) =>
    res.json({ publicKey: enabled ? publicKey : null }),
  );
  api.post("/push", auth, async (req, res) => {
    check(enabled, 503, "Push unavailable");
    const s = req.body;
    check(validSubscription(s), 400, "Unsupported browser push service");
    const _id = createHash("sha256").update(s.endpoint).digest("hex");
    const subscription = {
      endpoint: s.endpoint,
      keys: { auth: s.keys.auth, p256dh: s.keys.p256dh },
    };
    await store.updateOne(
      { _id },
      { $set: { user: req.user._id, subscription } },
      { upsert: true },
    );
    res.sendStatus(204);
  });
  api.delete("/push", auth, async (req, res) => {
    check(typeof req.body?.endpoint === "string", 400, "Missing endpoint");
    await store.deleteOne({
      user: req.user._id,
      "subscription.endpoint": req.body.endpoint,
    });
    res.sendStatus(204);
  });
}
export async function notify(b) {
  if (!enabled || !b.wicket) return;
  const payload = JSON.stringify({
    title: "Wicket! " + b.batter,
    body: b.commentary,
    tag: "demo-" + b.seq,
  });
  let batch = [];
  for await (const row of store.find()) {
    batch.push(
      webpush
        .sendNotification(row.subscription, payload, { TTL: 45, timeout: 5000 })
        .catch(async (e) => {
          if ([404, 410].includes(e.statusCode))
            await store.deleteOne({ _id: row._id });
          else console.warn("Push failed", e.statusCode || "network");
        }),
    );
    if (batch.length === 16) {
      await Promise.allSettled(batch);
      batch = [];
    }
  }
  await Promise.allSettled(batch);
}
