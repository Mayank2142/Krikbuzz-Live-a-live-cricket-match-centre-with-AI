import { client, check } from "../database/db.js";
import { createHash } from "node:crypto";
const counters = client.db().collection("usageCounters");
export async function reserveBudget(key, limit, windowMs) {
  const now = Date.now(),
    slot = Math.floor(now / windowMs);
  const _id = createHash("sha256")
    .update(key + ":" + slot)
    .digest("hex");
  const doc = await counters.findOneAndUpdate(
    { _id },
    {
      $inc: { count: 1 },
      $setOnInsert: { expires: new Date((slot + 1) * windowMs) },
    },
    { upsert: true, returnDocument: "after" },
  );
  return doc.count <= limit;
}
export const limit = (category, max) => async (req, res, next) => {
  if (!(await reserveBudget(category + ":" + req.ip, max, 60000))) {
    res.set("Retry-After", String(60 - (Math.floor(Date.now() / 1000) % 60)));
    check(false, 429, "Too many requests. Try again shortly.");
  }
  next();
};
