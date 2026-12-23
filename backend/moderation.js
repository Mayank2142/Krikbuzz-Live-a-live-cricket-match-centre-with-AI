import { client, chat, check } from "../database/db.js";
import { auth } from "./auth.js";
import { ObjectId } from "mongodb";
export const reports = client.db().collection("reports");
export function admin(req, res, next) {
  check(req.user.role === "admin", 403, "Admin only");
  next();
}
function oid(id) {
  check(/^[\da-f]{24}$/i.test(id), 400, "Invalid id");
  return new ObjectId(id);
}
export function moderationRoutes(app, api, emit) {
  api.post("/chat/:id/report", auth, async (req, res) => {
    const message = oid(req.params.id);
    const row = await chat.findOne({
      _id: message,
      matchId: "demo",
      hidden: { $ne: true },
    });
    check(row, 404, "Message unavailable");
    await reports.updateOne(
      { message, reporter: req.user._id },
      {
        $setOnInsert: {
          created: new Date(),
          status: "pending",
          text: row.text,
          name: row.name,
        },
      },
      { upsert: true },
    );
    res.json({ ok: true });
  });
  app.get("/api/admin/reports", auth, admin, async (req, res) =>
    res.json({
      reports: await reports
        .find({ status: "pending" }, { projection: { reporter: 0 } })
        .sort({ created: 1 })
        .limit(50)
        .toArray(),
    }),
  );
  app.post("/api/admin/reports/:id/resolve", auth, admin, async (req, res) => {
    const action = req.body?.action;
    check(["hide", "dismiss"].includes(action), 400, "Choose hide or dismiss");
    const id = oid(req.params.id);
    const message = await client.withSession((session) =>
      session.withTransaction(async () => {
        const row = await reports.findOneAndUpdate(
          { _id: id, status: "pending" },
          { $set: { status: action } },
          { session },
        );
        check(row, 409, "Report unavailable");
        if (action === "hide") {
          await chat.updateOne(
            { _id: row.message },
            { $set: { hidden: true } },
            { session },
          );
          await reports.updateMany(
            { message: row.message, status: "pending" },
            { $set: { status: "hide" } },
            { session },
          );
        }
        await client
          .db()
          .collection("moderationActions")
          .insertOne(
            {
              admin: req.user._id,
              report: id,
              action,
              time: new Date(),
              reason:
                typeof req.body.reason === "string"
                  ? req.body.reason.slice(0, 200)
                  : action,
            },
            { session },
          );
        return row.message;
      }),
    );
    if (action === "hide") emit({ type: "removed", id: message });
    res.json({ ok: true });
  });
}
